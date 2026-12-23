-- «Es este que ya anoté».
--
-- Tesorería anota a mano en Caja diaria lo que ve en el estado de cuenta, y a
-- veces el pago o el cobro del sistema se registra después: la factura llega
-- tarde, el cliente depositó antes de que hubiera factura. Desde el PR 436 la
-- ventana avisa que ese dinero ya está anotado, pero la única salida era reabrir
-- los cierres, anular el de a mano y volver a registrarlo. Con el día ya cuadrado
-- con el banco nadie lo hace, y el mismo dinero queda contado dos veces.
--
-- StudioGRCI, 2026-12-23 (decisión 6 del informe de la supervisión, «Ok, toma
-- todas»): un cobro que ya se anotó a mano en un día cerrado, poder decir «es
-- este que ya anoté» y no sumarlo otra vez.
--
--   1. El pago, el cobro o la devolución toma el movimiento que ya está: no deja
--      otro, y queda anotado de qué documento es (`caja_movimientos_reconocidos`).
--      Los cierres, los saldos y lo que cuadró con el banco no cambian: por eso
--      vale también para un día cerrado.
--   2. Un solo depósito puede ser de varios documentos (tres facturas en una
--      transferencia): cada uno toma su parte, y entre todos no pasan de lo que
--      dice el movimiento.
--   3. Al anular el pago, su parte se suelta y el movimiento a mano se queda: ese
--      dinero sí pasó por la cuenta.
--   4. El movimiento que ya es de un documento no se anula suelto en la caja:
--      primero se anula ese pago. Si no, el documento quedaría pagado sin nada
--      en la caja.
--   5. El egreso a mano con código interno sumaba al costeo de la unidad, y su
--      documento también. Lo que toma un documento deja de contarse por la caja:
--      igual que si se hubiera anulado el de a mano y registrado el pago.
--
-- Cómo lo dice la pantalla sin cambiar las once funciones que pagan y cobran:
-- donde va la cuenta (`p_caja`), puede ir el movimiento que se anotó a mano.
-- `caja_mover_por_pago` mira cuál de los dos es. Son identificadores al azar:
-- uno no puede ser el otro.

-- 0. Las funciones que se reemplazan tienen que ser las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "caja_mover_por_pago(text,uuid,text,uuid,date,numeric,text,numeric,text,text,text)": ["3dd21507afff143f51e33076037b6e60", "ffdc7d75b2c4dab8a4879824e3890f8a"],
    "caja_anular_por_pago(text,uuid,text,text)": ["ece2a87eaa6df4054ea623867563f2fe", "eefb7ad894f1b14effef5bddf6a76d13"],
    "fn_caja_sin_contar_dos_veces()": ["1a3518b33ff578cfc0ba8afe4a5ef2d4", "f2aa873088320af5ad68b761a8fbbe82"],
    "anular_movimiento_caja(uuid,text)": ["8a85f0f2963473f22bb87e9688cb6c2a", "3a825b936e9d3507e092998018b269de"],
    "codigo_interno_lineas_caja(text)": ["49c16fe1636344a29779b504eb9c38d8", "9c40fffb21a6db2033ce0e1dcc13cc12"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió después o a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. De qué documento es lo anotado a mano ------------------------------------------------------------
create table if not exists public.caja_movimientos_reconocidos (
  id               uuid primary key default gen_random_uuid(),
  movimiento_id    uuid not null references public.movimientos_caja(id) on delete restrict,
  -- El pago, el cobro o la devolución que lo tomó: los mismos orígenes que deja
  -- un movimiento de caja, con el id de su pago.
  origen           text not null,
  origen_id        uuid not null,
  -- Lo que tomó, en la moneda de la cuenta.
  monto            numeric(14, 2) not null,
  -- La descripción que habría llevado su movimiento: «Pago de la OC-0001-MW · …».
  detalle          text not null,
  registrado_por   uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  anulado_por      uuid references public.usuarios(id) on delete restrict,
  anulado_en       timestamptz,
  motivo_anulacion text,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  constraint ck_caja_reconocido_datos check (
    monto > 0 and monto <= 999999999
    and origen not in ('MANUAL', 'TRANSFERENCIA')
    and char_length(btrim(detalle)) between 3 and 300),
  constraint ck_caja_reconocido_anulado check (
    (anulado_en is null and anulado_por is null and motivo_anulacion is null)
    or (anulado_en is not null and anulado_por is not null
        and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500))
);
comment on table public.caja_movimientos_reconocidos is
  'De qué pago, cobro o devolución del sistema es un movimiento que Tesorería ya había anotado a mano en la caja: el documento lo toma en vez de dejar otro. La escriben caja_mover_por_pago y caja_anular_por_pago. Migración 20270104200000.';
comment on column public.caja_movimientos_reconocidos.monto is
  'Lo que ese documento toma del movimiento, en la moneda de la cuenta: un solo depósito puede ser de varios.';
-- Un pago toma un solo movimiento mientras esté vigente.
create unique index if not exists uq_caja_reconocido_origen on public.caja_movimientos_reconocidos (origen, origen_id)
  where anulado_en is null;
-- (b) La caja diaria, la ventana del pago y el costeo preguntan por el movimiento.
create index if not exists ix_caja_reconocido_movimiento on public.caja_movimientos_reconocidos (movimiento_id);
-- Las llaves a `usuarios` no llevan índice: ni (a) ni (b) ni (c).

alter table public.caja_movimientos_reconocidos enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'caja_movimientos_reconocidos'
                    and policyname = 'ver_caja_reconocidos') then
    -- Los mismos ojos que la caja: Tesorería, que la lleva, y Gerencia, que la consulta.
    create policy ver_caja_reconocidos on public.caja_movimientos_reconocidos for select to authenticated
      using ((select public.es_admin() or public.tiene_permiso('tesoreria.caja') or public.tiene_permiso('tesoreria.ver_caja')));
  end if;
end $$;
-- Se escribe solo por las funciones de la caja: sin política ni permiso de escritura.
revoke all on public.caja_movimientos_reconocidos from public, anon, authenticated;
grant select on public.caja_movimientos_reconocidos to authenticated;

-- La auditoría copia la fila entera, y audit_log se lee con `auditoria.ver`: la
-- misma puerta que tienen cajas, movimientos_caja y cierres_caja.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'audit_log'
                    and policyname = 'caja_reconocidos_con_su_permiso') then
    create policy caja_reconocidos_con_su_permiso on public.audit_log as restrictive for select to authenticated
      using (tabla <> 'caja_movimientos_reconocidos'
             or (select public.es_admin() or public.tiene_permiso('tesoreria.caja')));
  end if;
end $$;

select public.activar_timestamps('caja_movimientos_reconocidos');
select public.activar_auditoria('caja_movimientos_reconocidos');
select public.activar_registro_de_prueba('caja_movimientos_reconocidos');
-- No se corrige ni se borra: se anula, como el movimiento.
create or replace trigger trg_caja_reconocido_guardia before update or delete on public.caja_movimientos_reconocidos
  for each row execute function public.fn_caja_registro_guardia();

-- 2. Las palabras de cada origen, en un solo sitio ------------------------------------------------------
-- Con los tres que la 20270104300000 empieza a dejar: el gasto del mes, el pago
-- de un activo y el cobro de su venta.
create or replace function public.caja_origen_entra(p_origen text)
returns boolean language sql immutable set search_path to 'public' as $$
  select p_origen in ('COBRO_FACTURA_VENTA', 'DEVOLUCION_ORDEN_COMPRA', 'REEMBOLSO_NOTA_CREDITO', 'COBRO_VENTA_ACTIVO');
$$;
comment on function public.caja_origen_entra(text) is
  'Si lo de ese origen entra a la caja (un cobro, una devolución del proveedor); si no, sale.';

create or replace function public.caja_origen_en_palabras(p_origen text)
returns text language sql immutable set search_path to 'public' as $$
  select case p_origen
    when 'PAGO_ADQUISICION' then 'pago de una factura de compra'
    when 'PAGO_ORDEN_SERVICIO' then 'pago de una orden de servicio'
    when 'PAGO_ORDEN_COMPRA' then 'pago de una OC con boleta'
    when 'PAGO_PARTE_BOLETA' then 'pago de la boleta de una parte de una OC'
    when 'PAGO_RECIBO_HONORARIOS' then 'pago de un recibo por honorarios'
    when 'PAGO_RXH_PERSONAL' then 'pago del recibo por honorarios de una persona de la casa'
    when 'PAGO_TRIBUTO' then 'pago de una orden de tributos'
    when 'PAGO_PLANILLA_DIARIA' then 'pago de la planilla diaria'
    when 'GASTO_DEL_MES' then 'pago de un gasto del mes'
    when 'PAGO_ACTIVO' then 'pago de un activo de la empresa'
    when 'COBRO_VENTA_ACTIVO' then 'cobro de la venta de un activo'
    when 'DEVOLUCION_ORDEN_COMPRA' then 'devolución del proveedor de una OC con boleta'
    when 'REEMBOLSO_NOTA_CREDITO' then 'devolución del proveedor por una nota de crédito'
    when 'COBRO_FACTURA_VENTA' then 'cobro de una factura de venta'
    else 'movimiento del sistema' end;
$$;
comment on function public.caja_origen_en_palabras(text) is
  'Cómo se nombra, en los avisos de la caja, el pago o el cobro que dejó un movimiento.';

-- «el cobro», «la devolución», «el pago».
create or replace function public.caja_origen_nombre(p_origen text)
returns text language sql immutable set search_path to 'public' as $$
  select case when p_origen in ('DEVOLUCION_ORDEN_COMPRA', 'REEMBOLSO_NOTA_CREDITO') then 'la devolución'
              when public.caja_origen_entra(p_origen) then 'el cobro' else 'el pago' end;
$$;
comment on function public.caja_origen_nombre(text) is
  'Qué es lo de ese origen, con su artículo: el pago, el cobro o la devolución.';

-- 3. Cuánto es en la moneda de la cuenta ------------------------------------------------------------------
-- Lo que hacía caja_mover_por_pago, aparte para que lo anotado a mano pase por la misma cuenta.
create or replace function public.caja_monto_en_la_cuenta(p_caja public.cajas, p_monto numeric, p_moneda text, p_monto_cuenta numeric,
                                                          p_entra boolean, out monto numeric, out cambio numeric)
language plpgsql immutable set search_path to 'public' as $$
begin
  if p_caja.moneda = p_moneda then
    monto := p_monto;
    return;
  end if;
  if p_monto_cuenta is null or p_monto_cuenta <= 0 or p_monto_cuenta > 999999999
     or p_monto_cuenta <> round(p_monto_cuenta, 2) then
    raise exception 'La cuenta % es en %: escribe cuánto % en %, como dice el estado de cuenta.',
      p_caja.nombre, case when p_caja.moneda = 'USD' then 'dólares' else 'soles' end,
      case when p_entra then 'entró' else 'salió' end,
      case when p_caja.moneda = 'USD' then 'dólares' else 'soles' end using errcode = 'check_violation';
  end if;
  monto := p_monto_cuenta;
  cambio := round(case when p_caja.moneda = 'PEN' then p_monto_cuenta / p_monto else p_monto / p_monto_cuenta end, 4);
  -- Un dólar fuera de S/ 2 a S/ 6 es un monto mal escrito, no un cambio.
  if cambio not between 2 and 6 then
    raise exception 'Con esos montos el dólar sale a S/ %: revisa cuánto % la cuenta.', round(cambio, 3),
      case when p_entra then 'entró a' else 'salió de' end using errcode = 'check_violation';
  end if;
end;
$$;
comment on function public.caja_monto_en_la_cuenta(public.cajas, numeric, text, numeric, boolean) is
  'Lo que un pago o un cobro mueve en la moneda de su cuenta y, si es otra que la del documento, a qué cambio.';

-- 4. El documento toma lo que ya está anotado ----------------------------------------------------------------
create or replace function public.caja_tomar_lo_anotado(p_origen text, p_origen_id uuid, p_tipo text, p_movimiento uuid,
                                                        p_monto numeric, p_moneda text, p_monto_cuenta numeric, p_descripcion text)
returns uuid language plpgsql set search_path to 'public' as $$
declare
  v_caja   public.cajas%rowtype;
  v_mov    public.movimientos_caja%rowtype;
  v_entra  boolean := p_tipo = 'INGRESO';
  v_cosa   text := public.caja_origen_nombre(p_origen);
  v_monto  numeric;
  v_tomado numeric;
  v_otro   text;
  v_que    text;
begin
  -- Primero la cuenta y después el movimiento, como anular_movimiento_caja: si
  -- no, se anula aquí mientras se toma en otra pantalla.
  select c.* into v_caja from public.cajas c
   where c.id = (select m.caja_id from public.movimientos_caja m where m.id = p_movimiento) for update;
  if not found then
    raise exception 'Esa cuenta no existe: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_mov from public.movimientos_caja where id = p_movimiento for update;
  v_que := lower(v_mov.tipo) || ' del ' || public.caja_texto_fecha(v_mov.fecha) || ' en ' || v_caja.nombre;
  if v_mov.origen <> 'MANUAL' then
    raise exception 'El % no lo anotaste a mano: lo dejó otro pago o cobro del sistema. Elige la cuenta y regístralo aparte.', v_que
      using errcode = 'check_violation';
  end if;
  if v_mov.anulado_en is not null then
    raise exception 'El % ya está anulado en la caja: vuelve a cargar la pantalla y elige la cuenta.', v_que
      using errcode = 'check_violation';
  end if;
  if v_mov.tipo <> p_tipo then
    raise exception 'El % no puede ser %: uno entra y el otro sale.', v_que, v_cosa using errcode = 'check_violation';
  end if;

  select monto into v_monto from public.caja_monto_en_la_cuenta(v_caja, p_monto, p_moneda, p_monto_cuenta, v_entra);
  select coalesce(sum(r.monto), 0), min(r.detalle) into v_tomado, v_otro
    from public.caja_movimientos_reconocidos r where r.movimiento_id = v_mov.id and r.anulado_en is null;
  -- El que ya es entero de otro documento, aparte: «es de S/ 80.00 y el pago es de S/ 80.00: no es el mismo» no se entendía.
  if v_tomado >= v_mov.monto then
    raise exception 'El % ya es de «%». Si % es otro, elige la cuenta y regístralo aparte.', v_que, v_otro, v_cosa
      using errcode = 'check_violation';
  end if;
  if v_monto > v_mov.monto - v_tomado then
    raise exception 'El % es de %, y % es de %: no es el mismo. Elige la cuenta y regístralo aparte, o corrige el monto.',
      v_que, public.caja_texto_monto(v_mov.monto, v_caja.moneda) ||
      case when v_tomado = 0 then ''
           else ', de los que quedan ' || public.caja_texto_monto(v_mov.monto - v_tomado, v_caja.moneda)
                || ' porque lo demás ya es de «' || v_otro || '»' end,
      v_cosa, public.caja_texto_monto(v_monto, v_caja.moneda) using errcode = 'check_violation';
  end if;

  insert into public.caja_movimientos_reconocidos (movimiento_id, origen, origen_id, monto, detalle)
  values (v_mov.id, p_origen, p_origen_id, v_monto, left(regexp_replace(btrim(p_descripcion), '\s+', ' ', 'g'), 300));
  return v_mov.id;
end;
$$;
comment on function public.caja_tomar_lo_anotado(text, uuid, text, uuid, numeric, text, numeric, text) is
  'Un pago, un cobro o una devolución del sistema toma el movimiento que Tesorería ya anotó a mano, en vez de dejar otro. La llama caja_mover_por_pago, no la gente.';

revoke all on function public.caja_origen_entra(text) from public, anon, authenticated;
revoke all on function public.caja_origen_en_palabras(text) from public, anon, authenticated;
revoke all on function public.caja_origen_nombre(text) from public, anon, authenticated;
revoke all on function public.caja_monto_en_la_cuenta(public.cajas, numeric, text, numeric, boolean) from public, anon, authenticated;
revoke all on function public.caja_tomar_lo_anotado(text, uuid, text, uuid, numeric, text, numeric, text) from public, anon, authenticated;

-- 5. Mover la caja por un pago ------------------------------------------------------------------------------------
create or replace function public.caja_mover_por_pago(p_origen text, p_origen_id uuid, p_tipo text, p_caja uuid, p_fecha date, p_monto numeric, p_moneda text, p_monto_cuenta numeric, p_descripcion text, p_codigo text, p_operacion text)
 returns uuid
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_caja    public.cajas%rowtype;
  v_monto   numeric;
  v_cambio  numeric;
  v_id      uuid;
  v_cobro   boolean := p_tipo = 'INGRESO';
  v_cosa    text := public.caja_origen_nombre(p_origen);
  v_cierre  date;
begin
  -- Quien paga desde una cuenta tiene que poder verla: hoy los dos permisos
  -- son de Tesorería, y si mañana otro puesto paga, no mueve a ciegas la caja.
  perform public.exigir_permiso('tesoreria.caja');
  if p_caja is null then
    raise exception '%', case when v_cobro then 'Elige la cuenta a la que entró ' || v_cosa || '.'
                              else 'Elige la cuenta de la que salió ' || v_cosa || '.' end
      using errcode = 'check_violation';
  end if;
  select * into v_caja from public.cajas where id = p_caja for update;
  if not found then
    -- No es una cuenta: es el movimiento que ya se anotó a mano («Es este que ya anoté»).
    return public.caja_tomar_lo_anotado(p_origen, p_origen_id, p_tipo, p_caja, p_monto, p_moneda, p_monto_cuenta, p_descripcion);
  end if;
  if not v_caja.activa then
    raise exception 'La cuenta % está desactivada: elige otra.', v_caja.nombre using errcode = 'check_violation';
  end if;

  -- Antes del saldo inicial: ese dinero ya está en el saldo con que empezó la cuenta.
  if p_fecha < v_caja.fecha_inicio then return null; end if;

  -- Un día cerrado ya cuadró con el banco: el pago va con un día posterior.
  select max(fecha) into v_cierre from public.cierres_caja where caja_id = p_caja and anulado_en is null;
  if v_cierre is not null and p_fecha <= v_cierre then
    raise exception 'La cuenta % está cerrada hasta el %: registra % con un día posterior, o reabre ese cierre en Caja diaria.',
      v_caja.nombre, public.caja_texto_fecha(v_cierre), v_cosa
      using errcode = 'check_violation';
  end if;

  -- El día tiene que estar abierto (y no ser futuro).
  v_caja := public.caja_dia_abierto(p_caja, p_fecha);

  select monto, cambio into v_monto, v_cambio
    from public.caja_monto_en_la_cuenta(v_caja, p_monto, p_moneda, p_monto_cuenta, v_cobro);

  insert into public.movimientos_caja (caja_id, fecha, tipo, monto, descripcion, codigo_interno, operacion,
                                       tipo_cambio, origen, origen_id)
  values (p_caja, p_fecha, p_tipo, v_monto,
          left(regexp_replace(btrim(p_descripcion), '\s+', ' ', 'g'), 300),
          left(public.normalizar_codigo_interno(p_codigo), 60),
          nullif(left(btrim(coalesce(p_operacion, '')), 60), ''),
          v_cambio, p_origen, p_origen_id)
  returning id into v_id;
  return v_id;
end;
$function$;
comment on function public.caja_mover_por_pago(text, uuid, text, uuid, date, numeric, text, numeric, text, text, text) is
  'Deja en la cuenta elegida el movimiento de un pago, un cobro o una devolución del sistema. Si en p_caja va un movimiento que Tesorería ya anotó a mano, no deja otro: lo toma. La llaman las funciones de pago, cobro y devolución, no la gente.';

-- 6. Anular el pago ---------------------------------------------------------------------------------------------------
create or replace function public.caja_anular_por_pago(p_origen text, p_origen_id uuid, p_motivo text, p_que text)
 returns void
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_mov     public.movimientos_caja%rowtype;
  v_caja    public.cajas%rowtype;
  v_cierre  date;
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_este    text := case when p_que = 'devolución' then 'Esta devolución' else 'Este ' || p_que end;
  v_del     text := case when p_que = 'devolución' then 'de la devolución' else 'del ' || p_que end;
begin
  -- Lo que ya estaba anotado a mano se suelta y se queda en la caja, con su día
  -- como estaba: ese dinero sí pasó por la cuenta.
  if exists (select 1 from public.caja_movimientos_reconocidos r
              where r.origen = p_origen and r.origen_id = p_origen_id and r.anulado_en is null) then
    perform public.exigir_permiso('tesoreria.caja');
    update public.caja_movimientos_reconocidos
       set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
     where origen = p_origen and origen_id = p_origen_id and anulado_en is null;
  end if;

  for v_mov in
    select m.* from public.movimientos_caja m
     where m.origen = p_origen and m.origen_id = p_origen_id and m.anulado_en is null
       and m.tipo = case when public.caja_origen_entra(p_origen) then 'INGRESO' else 'EGRESO' end
     order by m.caja_id
  loop
    -- El mismo permiso que pide moverla: quien no lleva la caja no la toca, ni al anular.
    perform public.exigir_permiso('tesoreria.caja');
    select * into v_caja from public.cajas where id = v_mov.caja_id for update;
    if not v_caja.activa then
      raise exception '% está en la cuenta %, que está desactivada: actívala para anularlo.', v_este, v_caja.nombre
        using errcode = 'check_violation';
    end if;
    select max(fecha) into v_cierre from public.cierres_caja where caja_id = v_mov.caja_id and anulado_en is null;
    if v_cierre is null or v_mov.fecha > v_cierre then
      update public.movimientos_caja
         set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
       where id = v_mov.id;
    else
      -- Su día ya cuadró con el banco y no se toca: el extorno entra hoy.
      if v_hoy <= v_cierre then
        raise exception '% está en la cuenta % el %, y la cuenta ya está cerrada hasta hoy: reabre el cierre de hoy para anularlo.',
          v_este, v_caja.nombre, public.caja_texto_fecha(v_mov.fecha) using errcode = 'check_violation';
      end if;
      insert into public.movimientos_caja (caja_id, fecha, tipo, monto, descripcion, codigo_interno, operacion,
                                           tipo_cambio, origen, origen_id)
      values (v_mov.caja_id, v_hoy, case when v_mov.tipo = 'EGRESO' then 'INGRESO' else 'EGRESO' end, v_mov.monto,
              left('Anulación ' || v_del || ' del ' || public.caja_texto_fecha(v_mov.fecha) || ': ' || v_mov.descripcion, 300),
              v_mov.codigo_interno, null, v_mov.tipo_cambio, v_mov.origen, v_mov.origen_id);
    end if;
  end loop;
end;
$function$;
comment on function public.caja_anular_por_pago(text, uuid, text, text) is
  'Anula, con el motivo del pago, del cobro o de la devolución, su movimiento de caja; si su día ya se cerró, deja hoy el extorno; si había tomado uno anotado a mano, lo suelta y ese se queda. La llaman las funciones de anular.';

-- 7. El mismo número de operación, anotado a mano y por el sistema ---------------------------------------------------------
create or replace function public.fn_caja_sin_contar_dos_veces()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_otro  record;
  v_dueno text;
  v_cosa  text;
begin
  if new.operacion is null or new.origen = 'TRANSFERENCIA' then return new; end if;
  select m.id, m.fecha, m.origen into v_otro
    from public.movimientos_caja m
   where m.caja_id = new.caja_id and m.tipo = new.tipo and m.monto = new.monto and m.anulado_en is null
     and m.origen <> 'TRANSFERENCIA' and (m.origen = 'MANUAL') <> (new.origen = 'MANUAL')
     and lower(btrim(m.operacion)) = lower(btrim(new.operacion))
   limit 1;
  if not found then return new; end if;
  if new.origen = 'MANUAL' then
    raise exception 'Ese % ya está en la caja: lo dejó el % con la operación % el %. Los pagos y cobros del sistema entran solos.',
      lower(new.tipo), public.caja_origen_en_palabras(v_otro.origen),
      btrim(new.operacion), public.caja_texto_fecha(v_otro.fecha) using errcode = 'check_violation';
  end if;
  v_cosa := public.caja_origen_nombre(new.origen);
  -- Si ese movimiento ya es de otro documento, no puede ser este: el número está mal escrito.
  select min(r.detalle) into v_dueno from public.caja_movimientos_reconocidos r
   where r.movimiento_id = v_otro.id and r.anulado_en is null;
  if v_dueno is not null then
    raise exception 'La operación % ya está anotada a mano en esa cuenta el %, con el mismo monto, y es de «%»: revisa el número de operación.',
      btrim(new.operacion), public.caja_texto_fecha(v_otro.fecha), v_dueno using errcode = 'check_violation';
  end if;
  raise exception 'En esa cuenta ya está anotado a mano un % del mismo monto con la operación % el %: es %. Elige «Es este que ya anoté», debajo de la cuenta, y la caja no lo suma otra vez; si no te sale, anúlalo en Caja diaria y vuelve a registrar % aquí.',
    lower(new.tipo), btrim(new.operacion), public.caja_texto_fecha(v_otro.fecha),
    case v_cosa when 'la devolución' then 'esta misma devolución' when 'el cobro' then 'este mismo cobro' else 'este mismo pago' end,
    v_cosa using errcode = 'check_violation';
end;
$function$;

-- 8. Anular el movimiento a mano ------------------------------------------------------------------------------------------------
create or replace function public.anular_movimiento_caja(p_id uuid, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_mov   public.movimientos_caja%rowtype;
  v_pata  record;
  v_caja  public.cajas%rowtype;
  v_doc   record;
begin
  perform public.exigir_permiso('tesoreria.caja');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_mov from public.movimientos_caja where id = p_id;
  if not found then raise exception 'Ese movimiento no existe.' using errcode = 'check_violation'; end if;
  if v_mov.anulado_en is not null then return p_id; end if;
  if v_mov.origen not in ('MANUAL', 'TRANSFERENCIA') then
    raise exception 'Este movimiento lo dejó un pago o un cobro del sistema: se anula anulando ese pago o ese cobro.'
      using errcode = 'check_violation';
  end if;

  -- El que ya es de un documento: con la cuenta bloqueada, para que otra pantalla no lo tome mientras se anula. Antes de
  -- mirar si su día está abierto, o mandaría a reabrir un cierre para nada.
  if v_mov.origen = 'MANUAL' then
    perform 1 from public.cajas where id = v_mov.caja_id for update;
    select r.detalle, r.origen, (count(*) over ())::integer as cuantos into v_doc
      from public.caja_movimientos_reconocidos r
     where r.movimiento_id = p_id and r.anulado_en is null
     order by r.creado_en, r.id limit 1;
    if found then
      raise exception 'Este % es de «%»%: anula primero % y después este.', lower(v_mov.tipo), v_doc.detalle,
        case when v_doc.cuantos = 1 then '' when v_doc.cuantos = 2 then ' y de otro documento'
             else ' y de otros ' || (v_doc.cuantos - 1) || ' documentos' end,
        case when v_doc.cuantos > 1 then 'esos registros' else public.caja_origen_nombre(v_doc.origen) end
        using errcode = 'check_violation';
    end if;
  end if;

  -- Cada cuenta que toca, bloqueada, activa y con su día abierto, siempre en el mismo orden.
  for v_pata in
    select m.caja_id, m.fecha from public.movimientos_caja m
     where m.anulado_en is null
       and (m.id = p_id or (v_mov.origen = 'TRANSFERENCIA' and m.origen = 'TRANSFERENCIA' and m.origen_id = v_mov.origen_id))
     order by m.caja_id
  loop
    v_caja := public.caja_dia_abierto(v_pata.caja_id, v_pata.fecha);
    if not v_caja.activa then
      raise exception 'La cuenta % está desactivada: actívala para anular este movimiento.', v_caja.nombre
        using errcode = 'check_violation';
    end if;
  end loop;

  update public.movimientos_caja
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where anulado_en is null
     and (id = p_id or (v_mov.origen = 'TRANSFERENCIA' and origen = 'TRANSFERENCIA' and origen_id = v_mov.origen_id));
  return p_id;
end;
$function$;
comment on function public.anular_movimiento_caja(uuid, text) is
  'Tesorería anula con su motivo un movimiento manual o una transferencia entera, en un día abierto y en cuentas activas. El que ya tomó un pago o un cobro no: primero se anula ese. Exige tesoreria.caja.';

-- 9. El costeo de la unidad ---------------------------------------------------------------------------------------------------------
create or replace function public.codigo_interno_lineas_caja(p_codigo text)
 returns table(codigo text, fuente text, fecha date, concepto text, detalle text, cantidad numeric, unidad text, horas numeric, precio_unitario numeric, moneda text, monto numeric, sin_precio integer, documento text, referencia_id uuid)
 language plpgsql
 stable
 set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  -- Un egreso de una cuenta en dólares con su propio tipo de cambio entra en
  -- soles a ese cambio, el pactado, y no al del día de Tesorería.
  -- Lo que ya es de un documento (caja_movimientos_reconocidos) lo cuenta ese
  -- documento: aquí queda lo que le falte al movimiento, si le falta.
  select public.normalizar_codigo_interno(m.codigo_interno), 'CAJA'::text, m.fecha,
         m.descripcion::text,
         (c.nombre || case when x.al_cambio then ' · US$ ' || to_char(q.queda, 'FM999999990.00')
                                                 || ' a ' || trim(trailing '.' from to_char(m.tipo_cambio, 'FM990.9999')) else '' end
                   || case when q.queda < m.monto then ' · de ' || public.caja_texto_monto(m.monto, c.moneda::text)
                                                       || ', lo demás ya está en su documento' else '' end)::text,
         1::numeric, 'egreso'::text, null::numeric,
         x.monto, x.moneda, x.monto, 0, m.operacion::text, m.id
    from public.movimientos_caja m
    join public.cajas c on c.id = m.caja_id
    cross join lateral (
      select m.monto - coalesce((select sum(r.monto) from public.caja_movimientos_reconocidos r
                                  where r.movimiento_id = m.id and r.anulado_en is null), 0) as queda) q
    cross join lateral (select c.moneda::text = 'USD' and m.tipo_cambio is not null as al_cambio) a
    cross join lateral (
      select a.al_cambio,
             case when a.al_cambio then round(q.queda * m.tipo_cambio, 2) else q.queda end as monto,
             case when a.al_cambio then 'PEN' else c.moneda::text end as moneda) x
   where m.tipo = 'EGRESO' and m.origen = 'MANUAL' and m.anulado_en is null and q.queda > 0
     and public.normalizar_codigo_interno(m.codigo_interno) is not null
     and (public.normalizar_codigo_interno(p_codigo) is null
          or public.normalizar_codigo_interno(m.codigo_interno) = public.normalizar_codigo_interno(p_codigo));
end;
$function$;
comment on function public.codigo_interno_lineas_caja(text) is
  'Los egresos que Tesorería escribió a mano en la caja diaria con el código interno (o todos), como líneas del costeo, en la moneda de su cuenta; los de una cuenta en dólares con tipo de cambio propio, en soles a ese cambio. Sin los anulados, sin los que deja un pago del sistema y sin lo que un pago ya tomó como suyo, que ya están contados por su documento. No pide permiso: la llama codigo_interno_lineas.';
