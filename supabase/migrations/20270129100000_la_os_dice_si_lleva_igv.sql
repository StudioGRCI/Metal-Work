-- =============================================================================
-- LA ORDEN DE SERVICIO DICE SI LLEVA IGV
-- -----------------------------------------------------------------------------
-- El flete o el arenado de caja chica se paga en efectivo, sin comprobante, y el
-- proveedor del RUS o el que da recibo por honorarios tampoco cobra IGV. El
-- sistema le sumaba el 18 % a toda orden de servicio: un flete de S/ 100 salía en
-- S/ 118 en Control de compras, en Aprobación y en Tesorería, y no calzaba con lo
-- pagado. Al cerrar el Excel (28/12/2026) esa cifra es la única que queda.
--
-- Decisión de Gerencia (23/12/2026): Logística marca en la orden si lleva IGV.
-- Marcada, todo sigue como hasta hoy. Sin marcar:
--   · el total es el monto, sin 18 %, en Control de compras, en Adquisiciones, en
--     Aprobación y en lo que Tesorería paga;
--   · no hay detracción: es de los servicios gravados con IGV. La orden queda «no
--     sujeta» y el motivo lo pone la base;
--   · la que ya cobró su monto está pagada, aunque el pago se registrara a cuenta;
--   · su boleta o recibo no «falta»: en la caja chica puede no haber.
--
-- Lo marca y lo corrige Logística (`compras.crear`), también con la orden ya
-- conforme o pagada: la mayoría se descubre al rendir la caja chica. Contabilidad
-- sigue corrigiendo solo la detracción. Dos límites:
--   · No queda por debajo de lo que Tesorería ya pagó o depositó.
--   · La que Gerencia aprobó sin IGV no pasa a llevarlo: costaría más de lo que
--     aprobó. La que aprobó con IGV y se desmarcó por error sí se vuelve a marcar.
--
-- Las órdenes de antes quedan con IGV, que es como se emitieron. Las firmas de
-- antes de `emitir_orden_servicio` y `corregir_orden_servicio` se quedan para las
-- pantallas abiertas antes de este cambio: emiten con IGV y no lo cambian.
-- Idempotente. El total en soles se vuelve a calcular: la columna es de la base y
-- no guarda nada que no salga de otras dos.
-- =============================================================================

-- Si alguien cambió estas funciones a mano en producción, no se pisa: se dice.
do $$
declare
  v_f record;
begin
  for v_f in
    select p.oid::regprocedure::text as firma, p.prosrc, md5(replace(p.prosrc, E'\r', '')) as huella
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.oid::regprocedure::text in (
         'emitir_orden_servicio(uuid,uuid,uuid,uuid,text,text,text,date,date,text,numeric,text,integer,text,text)',
         'corregir_orden_servicio(uuid,text,text,text)', 'que_cambio_en_el_servicio(uuid,jsonb)', 'fn_os_guardia()')
  loop
    if v_f.huella not in ('2b495b0d3fb22e7f412b0cae3053c835', '1e229d4151cd41518699a111a5ff752a',
                          '7c1e561ea2757d6dfe6448a7275ca80e', '95c4a2a087f1e2aa537876b8ad726ca4')
       and strpos(v_f.prosrc, 'lleva_igv') = 0 then
      raise exception 'La función % no es la que conoce el repositorio (huella %): mira qué cambió antes de reemplazarla.', v_f.firma, v_f.huella;
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Lo que se guarda
-- -----------------------------------------------------------------------------
alter table public.ordenes_servicio
  add column if not exists lleva_igv boolean not null default true,
  add column if not exists aprobada_con_igv boolean;

comment on column public.ordenes_servicio.lleva_igv is
  'Falso si el proveedor no cobra IGV (caja chica sin comprobante, boleta del RUS, recibo por honorarios): el total es el monto y no hay detracción. Lo marca Logística.';
comment on column public.ordenes_servicio.aprobada_con_igv is
  'Si llevaba IGV cuando Gerencia la aprobó. Vacío en las que no se aprobaron y en las de antes de esta columna, que lo llevaban.';

-- Sin IGV no hay detracción.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ck_os_sin_igv_sin_detraccion'
                   and conrelid = 'public.ordenes_servicio'::regclass) then
    alter table public.ordenes_servicio add constraint ck_os_sin_igv_sin_detraccion
      check (lleva_igv or detraccion_afecta is not true);
  end if;
end $$;

-- El total en soles, con lo que de verdad lleva. `detraccion_monto` no cambia: solo
-- se calcula en la afecta, que lleva IGV.
do $$ begin
  if not exists (select 1 from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
                  where d.adrelid = 'public.ordenes_servicio'::regclass and a.attname = 'total_con_igv_pen'
                    and pg_get_expr(d.adbin, d.adrelid) ~ 'lleva_igv') then
    alter table public.ordenes_servicio drop column if exists total_con_igv_pen;
    alter table public.ordenes_servicio add column total_con_igv_pen numeric(14, 2)
      generated always as (round(monto_pen * case when lleva_igv then 1.18 else 1 end, 2)) stored;
  end if;
end $$;

comment on column public.ordenes_servicio.total_con_igv_pen is
  'Lo que cuesta la orden en soles: el monto por 1.18 si lleva IGV; el monto, si no. En dólares, con el tipo de cambio del día de emisión: una estimación.';

-- Lo que cuesta la orden en su moneda. La única regla del 18 % de la OS: la usan el
-- saldo de Tesorería, la corrección, Adquisiciones y Control de compras.
create or replace function public.total_del_servicio(p_monto numeric, p_lleva_igv boolean)
returns numeric
language sql
immutable
set search_path to 'public'
as $$
  select round(p_monto * case when p_lleva_igv then 1.18 else 1 end, 2);
$$;
comment on function public.total_del_servicio(numeric, boolean) is
  'El total de una orden de servicio en su moneda: el monto por 1.18 si lleva IGV; el monto, si no. Es la misma regla de ordenes_servicio.total_con_igv_pen.';
revoke all on function public.total_del_servicio(numeric, boolean) from public, anon, authenticated;

-- Pagada es la que un pago de Tesorería canceló. Sin IGV no hay detracción que esperar:
-- también la que ya cobró su monto. Pagada «a cuenta» por S/ 100 de los S/ 118, al
-- quitarle el IGV quedaba «en parte» y sin nada que pagarle. El pago no se toca: si el
-- IGV se quitó por error, se vuelve a marcar y la orden vuelve a deber lo que falta.
create or replace function public.servicio_pagado(p_orden_servicio uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  return exists (select 1 from public.pagos_orden_servicio g
                  where g.orden_servicio_id = p_orden_servicio and g.anulado_en is null and g.cancela)
      or exists (select 1 from public.ordenes_servicio s
                  where s.id = p_orden_servicio and not s.lleva_igv
                    and (select sum(g.monto) from public.pagos_orden_servicio g
                          where g.orden_servicio_id = s.id and g.anulado_en is null and g.destino = 'PROVEEDOR')
                        >= public.total_del_servicio(s.monto, false));
end;
$$;
comment on function public.servicio_pagado(uuid) is
  'Si a la orden de servicio ya no se le debe nada: un pago la canceló o, sin IGV, el proveedor ya cobró su monto.';
revoke all on function public.servicio_pagado(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. La guardia de la orden
-- -----------------------------------------------------------------------------
create or replace function public.fn_os_guardia()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  -- Las columnas calculadas también: en un disparador BEFORE todavía no tienen
  -- su valor nuevo.
  c_detraccion constant text[] := array['detraccion_afecta', 'detraccion_codigo', 'detraccion_porcentaje',
                                        'detraccion_minimo', 'detraccion_motivo', 'detraccion_monto',
                                        'lleva_igv', 'aprobada_con_igv', 'total_con_igv_pen', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Una orden de servicio no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if new.numero is distinct from old.numero or new.creado_por is distinct from old.creado_por
     or new.creado_en is distinct from old.creado_en then
    raise exception 'El número y el autor de la orden de servicio no cambian.' using errcode = 'check_violation';
  end if;
  if old.estado = 'ANULADA' then
    raise exception 'La orden de servicio % ya está anulada: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  -- El tipo de cambio que se registró o corrigió después pone el monto en soles
  -- (20261126626000): solo eso, y solo desde las funciones que ponen la marca.
  if current_setting('metalwork.completando_monto_pen', true) = 'si'
     and (new.monto_pen is not null or new.fecha_cambio is not null or old.fecha_cambio is not null)
     and (to_jsonb(new) - array['monto_pen', 'total_con_igv_pen', 'detraccion_monto', 'fecha_cambio', 'actualizado_en'])
         = (to_jsonb(old) - array['monto_pen', 'total_con_igv_pen', 'detraccion_monto', 'fecha_cambio', 'actualizado_en']) then
    return new;
  end if;
  -- Con conformidad queda como evidencia, salvo el IGV, que Logística corrige, y la
  -- detracción, que Contabilidad puede corregir hasta que se pague.
  if old.estado = 'CONFORME'
     and (to_jsonb(new) - c_detraccion) is distinct from (to_jsonb(old) - c_detraccion) then
    raise exception 'La orden de servicio % ya está conforme: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  if old.aprobacion = 'RECHAZADA' and new.estado <> 'ANULADA' then
    raise exception 'La orden de servicio % fue rechazada. Emite otra.', old.numero using errcode = 'check_violation';
  end if;
  -- Con qué IGV la aprobó Gerencia lo anota la base, no quien escribe. La que se aprobó antes
  -- de esta columna lo llevaba, y se anota al primer cambio: así, si se lo quitan, se dice.
  new.aprobada_con_igv := case when new.aprobacion = 'APROBADA' and old.aprobacion <> 'APROBADA' then new.lleva_igv
                               when old.aprobacion = 'APROBADA' then coalesce(old.aprobada_con_igv, old.lleva_igv)
                               else old.aprobada_con_igv end;
  -- Lo que Gerencia aprobó no se cambia por debajo.
  if old.aprobacion <> 'POR_APROBAR'
     and row(new.proveedor_id, new.orden_id, new.descripcion, new.moneda, new.monto, new.condicion_pago, new.dias_credito)
         is distinct from row(old.proveedor_id, old.orden_id, old.descripcion, old.moneda, old.monto, old.condicion_pago, old.dias_credito) then
    raise exception 'La orden de servicio % ya fue decidida por Gerencia: anúlala y emite otra si cambió.', old.numero
      using errcode = 'check_violation';
  end if;
  -- Quitarle el IGV la abarata; ponérselo a la que se aprobó sin él la encarece.
  if old.aprobacion = 'APROBADA' and new.lleva_igv and not old.lleva_igv and not coalesce(old.aprobada_con_igv, true) then
    -- La conforme ya no se anula: decir «anúlala» no tenía cómo hacerse.
    raise exception 'Gerencia aprobó la % sin IGV, y con IGV costaría más de lo que aprobó: %.', old.numero,
      case when old.estado = 'CONFORME' then 'ya está conforme y queda así. Si el proveedor cobró el IGV, emite otra orden por la diferencia'
           else 'anúlala y emite otra' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Emitir
-- -----------------------------------------------------------------------------
create or replace function public.emitir_orden_servicio(
  p_id uuid, p_proveedor_id uuid, p_orden_id uuid, p_area_id uuid, p_codigo_interno text, p_descripcion text,
  p_referencia text, p_fecha_inicio date, p_fecha_fin date, p_moneda text, p_monto numeric, p_condicion text,
  p_dias integer, p_detraccion text, p_motivo_detraccion text, p_lleva_igv boolean)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_proveedor public.proveedores%rowtype;
  v_actual    public.ordenes_servicio%rowtype;
  v_regla     public.regla_aprobacion_compras%rowtype;
  v_det       record;
  v_numero    text;
  v_tc        numeric;
  v_pen       numeric;
begin
  perform public.exigir_permiso('compras.crear');
  if p_id is null or char_length(btrim(coalesce(p_descripcion, ''))) not between 10 and 1000 then
    raise exception 'Describe el servicio en al menos 10 caracteres: qué se hace, a qué pieza o unidad.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_codigo_interno, ''))) not between 2 and 60 then
    raise exception 'Escribe el código interno de la unidad (de 2 a 60 caracteres). Si no es para una unidad, escribe PLANTA.'
      using errcode = 'check_violation';
  end if;
  if p_lleva_igv is null then
    raise exception 'Indica si la orden lleva IGV.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto < 0 or p_monto > 999999999 or p_monto <> round(p_monto, 2)
     or p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Indica % y la moneda.', case when p_lleva_igv then 'el monto sin IGV' else 'el monto' end
      using errcode = 'check_violation';
  end if;
  if p_condicion is null or p_condicion not in ('CONTADO', 'CREDITO') or p_dias is null
     or (p_condicion = 'CONTADO' and p_dias <> 0) or (p_condicion = 'CREDITO' and p_dias not between 1 and 365) then
    raise exception 'Indica el plazo de pago válido.' using errcode = 'check_violation';
  end if;
  if p_fecha_inicio is not null and p_fecha_fin is not null and p_fecha_fin < p_fecha_inicio then
    raise exception 'La fecha de término no puede ser anterior a la de inicio.' using errcode = 'check_violation';
  end if;
  if nullif(btrim(p_referencia), '') is not null and char_length(btrim(p_referencia)) not between 2 and 100 then
    raise exception 'La referencia del proveedor va de 2 a 100 caracteres.' using errcode = 'check_violation';
  end if;
  if p_lleva_igv then
    select * into v_det from public.detraccion_elegida(p_detraccion, p_motivo_detraccion);
  else
    if nullif(btrim(coalesce(p_detraccion, '')), '') is not null then
      raise exception 'Sin IGV no hay detracción: quita el tipo, o marca «Lleva IGV».' using errcode = 'check_violation';
    end if;
    select false as afecta, null::text as codigo, null::numeric as porcentaje, null::numeric as minimo,
           'La orden no lleva IGV.'::text as motivo into v_det;
  end if;
  select * into v_proveedor from public.proveedores where id = p_proveedor_id;
  if not found then
    raise exception 'Elige un proveedor del padrón.' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_actual from public.ordenes_servicio where id = p_id;
  if found then
    if v_actual.creado_por is distinct from public.usuario_actual() then
      raise exception 'Esta orden de servicio ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    -- Un reintento de la misma orden la devuelve. Con algo cambiado ya no es el
    -- mismo envío: el primero quedó y lo nuevo no se guarda.
    if v_actual.proveedor_id = p_proveedor_id
       and v_actual.descripcion = btrim(p_descripcion) and v_actual.monto = p_monto and v_actual.moneda = p_moneda
       and v_actual.lleva_igv = p_lleva_igv
       and v_actual.orden_id is not distinct from p_orden_id and v_actual.area_id is not distinct from p_area_id
       and v_actual.codigo_interno = btrim(p_codigo_interno)
       and v_actual.referencia is not distinct from nullif(btrim(p_referencia), '')
       and v_actual.fecha_inicio is not distinct from p_fecha_inicio and v_actual.fecha_fin is not distinct from p_fecha_fin
       and v_actual.condicion_pago = p_condicion and v_actual.dias_credito = p_dias
       and v_actual.detraccion_afecta is not distinct from v_det.afecta
       and v_actual.detraccion_codigo is not distinct from v_det.codigo
       and v_actual.detraccion_motivo is not distinct from v_det.motivo then
      return p_id;
    end if;
    raise exception 'Esta orden de servicio ya quedó registrada como % la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.',
      v_actual.numero;
  end if;
  if not v_proveedor.activo then
    raise exception 'El proveedor % está dado de baja. Reactívalo en Proveedores o elige otro.', v_proveedor.razon_social;
  end if;
  if p_orden_id is not null and not exists (
      select 1 from public.ordenes_trabajo where id = p_orden_id and estado::text not in ('ANULADA', 'BORRADOR')) then
    raise exception 'La OT elegida no está vigente. Quítala o elige otra.' using errcode = 'check_violation';
  end if;
  if p_area_id is not null and not exists (select 1 from public.areas where id = p_area_id) then
    raise exception 'El área elegida no existe.' using errcode = 'check_violation';
  end if;

  if p_moneda = 'USD' then
    v_tc := public.tipo_cambio_venta(current_date);
    v_pen := case when v_tc is null then null else round(p_monto * v_tc, 2) end;
  else
    v_pen := p_monto;
  end if;

  v_numero := public.siguiente_correlativo('ORDEN_SERVICIO', '001', null);
  insert into public.ordenes_servicio
    (id, numero, proveedor_id, proveedor, orden_id, area_id, codigo_interno, descripcion, referencia, fecha_inicio, fecha_fin,
     moneda, monto, monto_pen, lleva_igv, condicion_pago, dias_credito, detraccion_afecta, detraccion_codigo, detraccion_porcentaje,
     detraccion_minimo, detraccion_motivo, creado_por)
  values
    (p_id, v_numero, p_proveedor_id, v_proveedor.razon_social, p_orden_id, p_area_id, btrim(p_codigo_interno),
     btrim(p_descripcion), nullif(btrim(p_referencia), ''), p_fecha_inicio, p_fecha_fin, p_moneda, p_monto, v_pen, p_lleva_igv,
     p_condicion, p_dias, v_det.afecta, v_det.codigo, v_det.porcentaje, v_det.minimo, v_det.motivo,
     public.usuario_actual());

  select * into v_regla from public.regla_aprobacion_compras where unica;
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id, 'Servicio por aprobar: ' || v_numero,
         v_proveedor.razon_social || ' · ' || btrim(p_codigo_interno) || ' · '
           || coalesce('S/ ' || to_char(v_pen, 'FM999G999G990D00'), p_moneda || ' sin tipo de cambio'),
         '/compras/aprobacion', 'ordenes_servicio', p_id
    from public.usuarios u
   where u.activo and u.rol_id = v_regla.rol_aprobador_id and u.id is distinct from public.usuario_actual();
  return p_id;
end;
$$;
revoke all on function public.emitir_orden_servicio(uuid, uuid, uuid, uuid, text, text, text, date, date, text, numeric, text, integer, text, text, boolean)
  from public, anon;
grant execute on function public.emitir_orden_servicio(uuid, uuid, uuid, uuid, text, text, text, date, date, text, numeric, text, integer, text, text, boolean)
  to authenticated;

-- La de la pantalla de antes: toda orden llevaba IGV.
create or replace function public.emitir_orden_servicio(
  p_id uuid, p_proveedor_id uuid, p_orden_id uuid, p_area_id uuid, p_codigo_interno text, p_descripcion text,
  p_referencia text, p_fecha_inicio date, p_fecha_fin date, p_moneda text, p_monto numeric, p_condicion text,
  p_dias integer, p_detraccion text, p_motivo_detraccion text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c_lleva_igv constant boolean := true;
begin
  return public.emitir_orden_servicio(p_id, p_proveedor_id, p_orden_id, p_area_id, p_codigo_interno, p_descripcion,
    p_referencia, p_fecha_inicio, p_fecha_fin, p_moneda, p_monto, p_condicion, p_dias, p_detraccion, p_motivo_detraccion,
    c_lleva_igv);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Corregir
-- -----------------------------------------------------------------------------
create or replace function public.corregir_orden_servicio(
  p_id uuid, p_codigo_interno text, p_detraccion text, p_motivo_detraccion text, p_lleva_igv boolean)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_logistica boolean := public.es_admin() or public.tiene_permiso('compras.crear');
  v_contable  boolean := public.tiene_permiso('compras.detraccion');
  v_os        public.ordenes_servicio%rowtype;
  v_det       record;
  v_codigo    text := nullif(btrim(coalesce(p_codigo_interno, '')), '');
  v_tipo      text := nullif(btrim(coalesce(p_detraccion, '')), '');
  v_igv       boolean;
  v_pagada    boolean := false;
  v_cuenta    boolean;
  v_nueva     public.ordenes_servicio%rowtype;
  v_toca      numeric;
  v_pagado    numeric;
  v_signo     text;
begin
  if not (v_logistica or v_contable) then
    raise exception 'No tienes permiso para corregir la orden de servicio.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_os from public.ordenes_servicio where id = p_id for update;
  if not found then raise exception 'La orden de servicio no existe.'; end if;
  if v_os.estado = 'ANULADA' or v_os.aprobacion = 'RECHAZADA' then
    raise exception 'La orden de servicio % está %: queda como evidencia.', v_os.numero,
      case when v_os.estado = 'ANULADA' then 'anulada' else 'rechazada' end using errcode = 'check_violation';
  end if;
  v_signo := case when v_os.moneda = 'USD' then 'US$ ' else 'S/ ' end;

  if v_codigo is not null and v_codigo is distinct from v_os.codigo_interno then
    if not v_logistica then
      raise exception 'No tienes permiso para corregir el código interno de la orden de servicio.' using errcode = 'insufficient_privilege';
    end if;
    if v_os.estado = 'CONFORME' then
      raise exception 'La orden de servicio % ya tiene conformidad: su código interno no cambia.', v_os.numero
        using errcode = 'check_violation';
    end if;
    if char_length(v_codigo) not between 2 and 60 then
      raise exception 'Escribe el código interno de la unidad (de 2 a 60 caracteres). Si no es para una unidad, escribe PLANTA.'
        using errcode = 'check_violation';
    end if;
    update public.ordenes_servicio set codigo_interno = v_codigo where id = p_id;
  end if;

  -- Si lleva IGV lo dice Logística, que es quien trata con el proveedor.
  v_igv := coalesce(p_lleva_igv, v_os.lleva_igv);
  if v_igv <> v_os.lleva_igv and not v_logistica then
    raise exception 'No tienes permiso para cambiar si la orden de servicio lleva IGV.' using errcode = 'insufficient_privilege';
  end if;

  if not v_igv then
    -- Lo que ya estaba guardado no es un cambio.
    if v_tipo is not null and (v_os.lleva_igv or v_tipo <> 'NO_SUJETA'
                               or btrim(coalesce(p_motivo_detraccion, '')) is distinct from v_os.detraccion_motivo) then
      -- La pantalla no lo ofrece: llega de una abierta antes de que se lo quitaran.
      raise exception 'Sin IGV no hay detracción: recarga la pantalla para ver cómo quedó la %.', v_os.numero
        using errcode = 'check_violation';
    end if;
    if v_os.lleva_igv then
      if exists (select 1 from public.pagos_orden_servicio
                  where orden_servicio_id = p_id and destino = 'DETRACCION' and anulado_en is null) then
        raise exception 'La % ya tiene depositada su detracción, y sin IGV no hay detracción: Tesorería tiene que anular ese pago antes de quitarle el IGV.', v_os.numero
          using errcode = 'check_violation';
      end if;
      -- Pagada entera también se corrige: la de caja chica se descubre al rendirla. Pero no
      -- puede costar menos de lo que el proveedor ya cobró. Aquí va exacto, sin el margen de
      -- S/ 1 que se da al pagar: en un pasaje de S/ 5, ese margen es el IGV entero.
      select coalesce(sum(monto), 0) into v_pagado from public.pagos_orden_servicio
       where orden_servicio_id = p_id and destino = 'PROVEEDOR' and anulado_en is null;
      v_toca := public.total_del_servicio(v_os.monto, false);
      if v_pagado > v_toca then
        raise exception 'Sin IGV la % cuesta %, y Tesorería ya le pagó % al proveedor: % de más. Si de verdad cobró eso, déjala con IGV: así calza con lo pagado. Si no, Tesorería anula ese pago y registra el que fue.',
          v_os.numero, v_signo || to_char(v_toca, 'FM999G999G990D00'), v_signo || to_char(v_pagado, 'FM999G999G990D00'),
          v_signo || to_char(v_pagado - v_toca, 'FM999G999G990D00')
          using errcode = 'check_violation';
      end if;
      update public.ordenes_servicio
         set lleva_igv = false, detraccion_afecta = false, detraccion_codigo = null, detraccion_porcentaje = null,
             detraccion_minimo = null, detraccion_motivo = 'La orden no lleva IGV.'
       where id = p_id;
    end if;
    return p_id;
  end if;

  -- La que pasa a llevar IGV dice en el mismo paso si lleva detracción.
  if v_tipo is not null or not v_os.lleva_igv then
    select * into v_det from public.detraccion_elegida(p_detraccion, p_motivo_detraccion);
    -- Lo que cambia cuánto va a cada parte: el motivo de la «no sujeta», no.
    v_cuenta := not v_os.lleva_igv or v_det.afecta is distinct from v_os.detraccion_afecta
                or v_det.codigo is distinct from v_os.detraccion_codigo;
    if v_cuenta or v_det.motivo is distinct from v_os.detraccion_motivo then
      -- Depositada la detracción, o pagada la orden, ya no cambia cuánto va a cada
      -- parte: el saldo del proveedor volvería a pedir lo que ya se depositó. El
      -- motivo de la «no sujeta» sí se corrige.
      if v_cuenta and public.servicio_con_el_cambio_fijo(p_id) then
        raise exception 'La % ya tiene depositada su detracción o ya está pagada: Tesorería tiene que anular ese pago antes de corregirla.', v_os.numero
          using errcode = 'check_violation';
      end if;
      v_pagada := not v_os.lleva_igv and public.servicio_pagado(p_id);
      update public.ordenes_servicio
         set lleva_igv = true,
             detraccion_afecta = v_det.afecta, detraccion_codigo = v_det.codigo,
             detraccion_porcentaje = case when v_det.codigo is not distinct from v_os.detraccion_codigo
                                          then v_os.detraccion_porcentaje else v_det.porcentaje end,
             detraccion_minimo = case when v_det.codigo is not distinct from v_os.detraccion_codigo
                                      then v_os.detraccion_minimo else v_det.minimo end,
             detraccion_motivo = v_det.motivo
       where id = p_id
      returning * into v_nueva;
      -- Lo que ya se le pagó a cuenta tampoco puede pasar de lo que le tocaría con la
      -- detracción nueva (la misma cuenta y el mismo margen que al pagar): si el
      -- proveedor ya cobró el total, depositarla después sería pagar de más.
      if v_cuenta then
        select coalesce(sum(monto), 0) into v_pagado from public.pagos_orden_servicio
         where orden_servicio_id = p_id and destino = 'PROVEEDOR' and anulado_en is null;
        -- En dólares y sin su tipo de cambio, el monto de la detracción está vacío y parecería
        -- que todo le toca al proveedor: se cuenta con el porcentaje, y se espera al cambio.
        if v_nueva.detraccion_afecta and v_nueva.total_con_igv_pen is null then
          v_toca := round(public.total_del_servicio(v_nueva.monto, true) * (1 - v_nueva.detraccion_porcentaje / 100), 2);
          if v_pagado > v_toca + 1.00 then
            raise exception 'Tesorería ya le pagó % al proveedor de la %, y sin el tipo de cambio del % no se sabe cuánto va a la detracción. Cuando lo registren Contabilidad o Administración, vuelve a corregirla.',
              v_signo || to_char(v_pagado, 'FM999G999G990D00'), v_os.numero,
              to_char(coalesce(v_nueva.fecha_cambio, public.fecha_de_lima(v_nueva.creado_en)), 'DD/MM/YYYY')
              using errcode = 'check_violation';
          end if;
        else
          v_toca := public.total_del_servicio(v_nueva.monto, true)
                    - coalesce(case when v_nueva.moneda = 'PEN' then v_nueva.detraccion_monto
                                    else round(v_nueva.detraccion_monto * v_nueva.monto / nullif(v_nueva.monto_pen, 0), 2) end, 0);
          if v_pagado > v_toca + 1.00 then
            raise exception 'Con esa detracción al proveedor le tocarían % por la %, y Tesorería ya le pagó %: % de más. Cuando el proveedor los devuelva, Tesorería anula ese pago, se corrige la orden y se registra lo que de verdad le quedó.',
              v_signo || to_char(v_toca, 'FM999G999G990D00'), v_os.numero, v_signo || to_char(v_pagado, 'FM999G999G990D00'),
              v_signo || to_char(v_pagado - v_toca, 'FM999G999G990D00')
              using errcode = 'check_violation';
          end if;
        end if;
      end if;
      -- Sin IGV estaba pagada y con él vuelve a deber: el aviso de su comprobante, que se
      -- había cerrado, sale otra vez (el mismo de `fn_avisa_comprobante_de_la_os`).
      if v_pagada and not public.servicio_pagado(p_id) then
        perform public.notificar_a_permiso('tesoreria.pagar_servicios', 'Comprobante de servicio por pagar: ' || v_os.numero,
                  v_os.proveedor || ' · ' || initcap(d.tipo) || ' ' || d.numero, '/tesoreria/pagos-de-servicio',
                  'documentos_orden_servicio', d.id, public.usuario_actual())
           from public.documentos_orden_servicio d
          where d.orden_servicio_id = p_id and d.anulado_en is null and d.numero is not null
            and d.tipo in ('FACTURA', 'BOLETA', 'RECIBO');
      end if;
    end if;
  end if;
  return p_id;
end;
$$;
revoke all on function public.corregir_orden_servicio(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.corregir_orden_servicio(uuid, text, text, text, boolean) to authenticated;

-- La de la pantalla de antes no sabe del IGV: no lo cambia.
create or replace function public.corregir_orden_servicio(
  p_id uuid, p_codigo_interno text, p_detraccion text, p_motivo_detraccion text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c_lleva_igv constant boolean := null;
begin
  return public.corregir_orden_servicio(p_id, p_codigo_interno, p_detraccion, p_motivo_detraccion, c_lleva_igv);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Lo que cambió mientras Gerencia la miraba
-- -----------------------------------------------------------------------------
create or replace function public.que_cambio_en_el_servicio(p_id uuid, p_visto jsonb)
returns text
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_os     public.ordenes_servicio%rowtype;
  v_fecha  date;
  v_cambio text[] := array[]::text[];
  v_sin    boolean := false;
begin
  select * into v_os from public.ordenes_servicio where id = p_id;

  -- «» es que se vio sin código.
  if p_visto ? 'codigo' and btrim(coalesce(p_visto->>'codigo', '')) is distinct from btrim(coalesce(v_os.codigo_interno, '')) then
    v_cambio := v_cambio || format('el código interno pasó de %s a %s',
      coalesce(nullif(btrim(p_visto->>'codigo'), ''), 'ninguno'), coalesce(nullif(btrim(v_os.codigo_interno), ''), 'ninguno'));
  end if;

  -- Quitarle el IGV le quita también la detracción: se dice una vez.
  if p_visto ? 'lleva_igv' and (p_visto->>'lleva_igv')::boolean is distinct from v_os.lleva_igv then
    v_sin := not v_os.lleva_igv;
    v_cambio := v_cambio || case when v_sin then 'ahora no lleva IGV ni detracción' else 'ahora lleva IGV' end;
  end if;

  if not v_sin
     and p_visto ? 'detraccion' and ((p_visto #>> '{detraccion,afecta}')::boolean is distinct from v_os.detraccion_afecta
                                 or p_visto #>> '{detraccion,codigo}' is distinct from v_os.detraccion_codigo
                                 or p_visto #>> '{detraccion,motivo}' is distinct from v_os.detraccion_motivo) then
    v_cambio := v_cambio || case
      when v_os.detraccion_afecta is null then 'ahora falta definir su detracción'
      when v_os.detraccion_afecta then format('ahora lleva la detracción %s, del %s %%', v_os.detraccion_codigo, trim_scale(v_os.detraccion_porcentaje))
      -- La pantalla de antes no manda si lleva IGV.
      when not v_os.lleva_igv then 'ahora no lleva IGV ni detracción'
      when (p_visto #>> '{detraccion,afecta}')::boolean is false then 'cambió el motivo por el que no está sujeta a detracción'
      else 'ahora no está sujeta a detracción' end;
  end if;

  if p_visto ? 'fecha' then
    v_fecha := public.fecha_prometida_de_compra(null, p_id);
    if (p_visto->>'fecha')::date is distinct from v_fecha then
      v_cambio := v_cambio || format('la entrega pasó %s %s',
        coalesce('del ' || to_char((p_visto->>'fecha')::date, 'DD/MM/YYYY'), 'de no tener fecha'),
        coalesce('al ' || to_char(v_fecha, 'DD/MM/YYYY'), 'a no tenerla'));
    end if;
  end if;
  return nullif(array_to_string(v_cambio, '; '), '');
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Lo que solo suma el total, o lo nombra
-- -----------------------------------------------------------------------------
create or replace function pg_temp.corregir(p_funcion text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $$
declare
  f record;
  v_veces integer;
  v_con integer := 0;
  v_def text;
begin
  for f in select replace(pg_get_functiondef(p.oid), E'\r', '') as def from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname = p_funcion loop
    if position(p_nuevo in f.def) > 0 then
      return;
    end if;
    v_veces := (length(f.def) - length(replace(f.def, p_viejo, ''))) / length(p_viejo);
    v_con := v_con + v_veces;
    if v_veces = 1 then
      v_def := f.def;
    end if;
  end loop;
  if v_con <> 1 then
    raise exception 'La función % de la base no es la que conoce el repositorio (el trozo «%…» está % veces): revísala antes de aplicar esta migración.',
      p_funcion, left(p_viejo, 60), v_con;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$$;

-- Lo que Tesorería paga.
select pg_temp.corregir('saldos_de_servicios',
  'round(s.monto * 1.18, 2) as total', 'public.total_del_servicio(s.monto, s.lleva_igv) as total');
-- Qué orden ya está pagada: la misma respuesta en Tesorería, en su globo del menú, en el
-- Dashboard, en Adquisiciones, en los avisos y al anular.
select pg_temp.corregir('saldos_de_servicios',
  'coalesce(p.cancela, false)', 'p.id is not null and public.servicio_pagado(b.id)');
select pg_temp.corregir('saldos_de_servicios',
$v$ as detraccion,
             bool_or(g.cancela) as cancela
        from public.pagos_orden_servicio g
$v$,
$n$ as detraccion
        from public.pagos_orden_servicio g
$n$);
select pg_temp.corregir('servicios_por_pagar',
  'coalesce(bool_or(g.cancela) filter (where g.anulado_en is null), false)', 'public.servicio_pagado(s.id)');
select pg_temp.corregir('servicios_pendientes_de_pago',
$v$not exists (select 1 from public.pagos_orden_servicio g
                              where g.orden_servicio_id = s.id and g.anulado_en is null and g.cancela)$v$,
  'not public.servicio_pagado(s.id)');
select pg_temp.corregir('registrar_pago_servicio',
$v$exists (select 1 from public.pagos_orden_servicio
              where orden_servicio_id = p_orden_servicio and anulado_en is null and cancela)$v$,
  'public.servicio_pagado(p_orden_servicio)');
-- Sin IGV, el pago a cuenta que completa el monto la deja pagada: el aviso a Logística lo dice.
select pg_temp.corregir('registrar_pago_servicio',
  $v$case when v_cancela then 'Servicio pagado: '$v$,
  $n$case when public.servicio_pagado(p_orden_servicio) then 'Servicio pagado: '$n$);
select pg_temp.corregir('cerrar_avisos_cumplidos',
$v$exists (select 1 from public.pagos_orden_servicio p
                    where p.orden_servicio_id = s.id and p.anulado_en is null and p.cancela) as pagada$v$,
  'public.servicio_pagado(s.id) as pagada');
select pg_temp.corregir('avanzar_orden_servicio',
  'select bool_or(g.cancela) into v_pagada', 'select case when count(*) > 0 then public.servicio_pagado(p_id) end into v_pagada');
-- Adquisiciones.
select pg_temp.corregir('trazabilidad_de_compras',
  's.moneda, round(s.monto * 1.18, 2), false', 's.moneda, public.total_del_servicio(s.monto, s.lleva_igv), false');
select pg_temp.corregir('trazabilidad_de_compras',
  $v$when ps.cancela then 'PAGADA'$v$, $n$when ps.n > 0 and public.servicio_pagado(s.id) then 'PAGADA'$n$);
select pg_temp.corregir('trazabilidad_de_compras',
$v$select count(*) as n, coalesce(bool_or(x.cancela), false) as cancela,
             jsonb_agg(jsonb_build_object('id', x.id,$v$,
$n$select count(*) as n,
             jsonb_agg(jsonb_build_object('id', x.id,$n$);
-- Su boleta o recibo no se pide: en la caja chica puede no haber. Si está, se dice que está; y si
-- Tesorería anotó su número al pagar, es que lo hay: se pide su PDF, en las dos pantallas.
select pg_temp.corregir('documentos_de_las_compras',
  'coalesce(s.detraccion_afecta, false) as afecta, s.detraccion_monto, s.monto_pen',
  'coalesce(s.detraccion_afecta, false) as afecta, s.detraccion_monto, s.monto_pen, s.lleva_igv');
select pg_temp.corregir('documentos_de_las_compras',
$v$      ) d on true
  ),
  -- 6. La detracción de la OS afecta$v$,
$n$      ) d on true
     -- Sin IGV puede no haber ninguno: no se pide.
     where s.lleva_igv or d.hay or a.numeros is not null
  ),
  -- 6. La detracción de la OS afecta$n$);
select pg_temp.corregir('control_documental_de_servicios',
  $v$public.documento_de_la_os(s.id, 'COMPROBANTE'),$v$,
  $n$case when not s.lleva_igv and public.documento_de_la_os(s.id, 'COMPROBANTE') = 'FALTA'
                   and not exists (select 1 from public.pagos_orden_servicio g
                                    where g.orden_servicio_id = s.id and g.anulado_en is null and g.comprobante_proveedor is not null)
              then 'NO_APLICA'
              else public.documento_de_la_os(s.id, 'COMPROBANTE') end,$n$);
-- Control de compras, con el texto de la 20270128100000.
select pg_temp.corregir('control_de_compras_almacen',
  'round(s.monto * 1.18, 2)', 'public.total_del_servicio(s.monto, s.lleva_igv)');
-- Los documentos del código interno.
select pg_temp.corregir('codigo_interno_documentos',
  $v$|| ' sin IGV · ' || s.descripcion$v$,
  $n$|| case when s.lleva_igv then ' sin IGV · ' else ', no lleva IGV · ' end || s.descripcion$n$);
-- «El proveedor no cobra IGV» ya no es un motivo de la detracción: se desmarca «Lleva IGV».
select pg_temp.corregir('detraccion_elegida',
  'por ejemplo: el proveedor no cobra IGV.', 'por ejemplo: SUNAT no le pone detracción a este servicio.');

notify pgrst, 'reload schema';
