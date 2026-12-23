-- Cargar la OT, o pasarla de unidad, no deja el trabajo en otro código (sigue al
-- punto 03 de la supervisión del 23/12/2026; migración 20270103100000).
--
-- El código con trabajo ya no se cambia. Pero la unidad se partía igual por otros
-- dos lados, sin que nada lo dijera:
--   * la OT del taller sin cliente recibe el suyo con «Poner cliente», y si ese
--     cliente ya tenía una unidad con esa placa, la OT pasaba a esa unidad y el
--     código, con sus requerimientos, sus horas y sus compras, se quedaba en la de
--     antes, ya desactivada;
--   * la cotización cuya OT se anuló se vuelve a cargar con un código nuevo, y lo
--     hecho queda en el de la OT anulada; o se le da un código que ya tiene lo de
--     otra. Y dado, ya no se corrige.
-- Desde aquí:
--   * «Poner cliente» lleva el código con la OT. Si las dos unidades tienen el suyo,
--     vale el que lleva trabajo; si lo llevan los dos, no las junta y dice qué hacer.
--     Las otras OT del taller de ese vehículo, si tiene, van con él;
--   * antes de cargar la OT, la base contesta qué hay que confirmar de ese código
--     (antes_de_dar_el_codigo) y la pantalla lo pregunta. Es una pregunta y no un
--     candado: solo quien carga la OT sabe si es el mismo vehículo;
--   * el código escrito con otro separador (/45 por _45) es el mismo: la carga usa el
--     que ya está, con su unidad o con su trabajo, y así lo dicen el PDF y los avisos;
--   * la factura de toda la cotización registrada antes de sus OT también se avisa al
--     cargar cada una: la unidad toma ese código y después ya no se corrige;
--   * «Editar OT» dice de qué OT es el código que ya tiene otra unidad;
--   * si lo único que lleva el código es el diseño de Trámites o la marca «No la lleva», el
--     candado dice quién lo quita: con eso, se corrige.
-- Idempotente. Si se vuelve a correr la 20270103100000, se corre después esta: aquella
-- vuelve a crear el candado sin la excepción de «Poner cliente».

-- 1. El código, como ya está escrito ---------------------------------------------------
-- La unidad se busca por sus letras y números; lo registrado, por el código tal cual. Con
-- /45 en vez de _45 la OT iba a la unidad de _45 sin que nadie dijera lo que llevaba, o
-- nacía otra unidad y lo adelantado se quedaba en _45.
-- Las tablas son las mismas de lo_que_lleva_el_codigo (lo mira el check 631).
create or replace function public.escrituras_con_trabajo(p_codigo text)
returns table (codigo text)
language plpgsql
stable security definer rows 1
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_clave constant text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_marcados text[];
begin
  if v_clave in ('', 'PLANTA', 'OFICINA', 'TODOSLOSACTIVOS') then
    return;
  end if;
  -- La marca «No la lleva» va aparte: su tabla la trae la 20270101100000, que puede entrar después.
  if to_regclass('public.codigo_areas_que_no_lleva') is not null then
    select array_agg(distinct a.codigo_interno) into v_marcados from public.codigo_areas_que_no_lleva a;
  end if;
  -- Primero las escrituras y después lo que lleva cada una: juntas, Postgres contaba todo
  -- otra vez por cada registro del código, y la carga pasaba los 8 segundos.
  return query
    with e as materialized (
            select distinct public.normalizar_codigo_interno(x.codigo) as codigo
              from (
                select r.codigo_interno::text as codigo from public.requerimientos r
                union all select c.codigo_interno from public.ordenes_compra_materiales c
                union all select s.codigo_interno from public.ordenes_servicio s
                union all select s.codigo_interno from public.subcontratos s
                union all select coalesce(m.codigo_interno, case when m.unidad_id is null then m.codigo_unidad end) from public.movimientos_materiales m
                union all select p.codigo_dueno from public.prestamos_entre_codigos p
                union all select p.codigo_destino from public.prestamos_entre_codigos p
                union all select r.codigo_interno from public.reportes_diarios r
                union all select t.codigo_interno from public.tareos t
                union all select e.codigo_interno from public.codigo_etapas e
                union all select p.codigo_interno from public.codigo_planos p
                union all select d.codigo_interno from public.codigo_dxf d
                union all select m.codigo_interno from public.codigo_materiales m
                union all select i.codigo_interno from public.calidad_inspecciones i
                union all select v.codigo_interno from public.registro_vehiculos v
                union all select f.codigo_interno from public.facturas_venta f
                union all select u.codigo_interno from public.facturas_venta_unidades u
                union all select m.codigo_interno from public.movimientos_caja m
                union all select o.codigo_interno from public.observaciones_personal o
                union all select g.codigo_interno from public.codigo_imagenes g
                union all select unnest(v_marcados)
              ) x
             where upper(regexp_replace(x.codigo, '[^A-Za-z0-9]', '', 'g')) = v_clave)
    select e.codigo
      from e
     where public.lo_que_lleva_el_codigo(e.codigo) is not null
     order by e.codigo;
end;
$$;
comment on function public.escrituras_con_trabajo(text) is
  'Las formas en que ese código está escrito en lo registrado (las mismas letras y números, con cualquier separador), solo las que llevan algo vigente. Interna. Migración 20270103110000.';
revoke all on function public.escrituras_con_trabajo(text) from public, anon, authenticated;

-- «1 requerimiento, y escrito X/45: 2 requerimientos»: lo del código tal cual y, aparte, lo
-- que está con otro separador, que tampoco es de otro vehículo. Sin nada, nulo.
create or replace function public.decir_lo_del_codigo(p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
begin
  return (select string_agg(case when e.codigo = v_codigo then '' else format('escrito %s: ', e.codigo) end
                              || public.decir_lo_registrado(public.lo_que_lleva_el_codigo(e.codigo)),
                            ', y ' order by e.codigo <> v_codigo, e.codigo)
            from public.escrituras_con_trabajo(v_codigo) e);
end;
$$;
comment on function public.decir_lo_del_codigo(text) is
  'Lo registrado con ese código en palabras, también lo que está escrito con otro separador; nulo si no hay nada. Interna. Migración 20270103110000.';
revoke all on function public.decir_lo_del_codigo(text) from public, anon, authenticated;

-- A quien no carga ni edita OT le devuelve lo que escribió, sin decir nada de lo que hay.
create or replace function public.como_se_escribe_el_codigo(p_codigo text, p_orden uuid default null)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  v_clave constant text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_esta text;
begin
  if v_clave in ('', 'PLANTA', 'OFICINA', 'TODOSLOSACTIVOS')
     or not (public.es_admin() or public.tiene_permiso('ordenes.crear') or public.tiene_permiso('ordenes.editar')) then
    return v_codigo;
  end if;
  -- El de otra unidad (la de esa OT no: ella sí puede corregir su separador).
  select public.normalizar_codigo_interno(u.codigo_interno) into v_esta
    from public.unidades u
   where upper(regexp_replace(coalesce(u.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g')) = v_clave
     and u.id is distinct from (select o.unidad_id from public.ordenes_trabajo o where o.id = p_orden)
   limit 1;
  if v_esta is not null then
    return v_esta;
  end if;
  if public.lo_que_lleva_el_codigo(v_codigo) is not null then
    return v_codigo;
  end if;
  select e.codigo into v_esta
    from public.escrituras_con_trabajo(v_codigo) e
     -- El de la unidad de esa OT es el que se está corrigiendo.
   where e.codigo is distinct from (select public.normalizar_codigo_interno(u.codigo_interno)
                                      from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = p_orden)
   order by e.codigo
   limit 1;
  return coalesce(v_esta, v_codigo);
end;
$$;
comment on function public.como_se_escribe_el_codigo(text, uuid) is
  'El código como ya está escrito en su unidad o en lo registrado, aunque se escriba con otro separador; si nadie lo tiene, el escrito. Con la OT que se edita, sin contar su propia unidad. Migración 20270103110000.';
revoke all on function public.como_se_escribe_el_codigo(text, uuid) from public, anon;
grant execute on function public.como_se_escribe_el_codigo(text, uuid) to authenticated;

-- La carga usa ese: la unidad, el mensaje y los avisos a Diseño, al taller y a Ventas
-- dicen el mismo código. Y espera a quien le está poniendo el cliente a la OT de esa
-- unidad: la OT nueva entraba en la que el otro desactivaba. Si mientras esperaba el código
-- pasó a otra unidad de ese cliente, no dice «elige otro», que lo partiría: al recargar se
-- pregunta por lo que lleva. Solo esas líneas: la función es larga y otras migraciones la
-- tocan.
do $escrito$
declare
  v_def text := replace(pg_get_functiondef('public.cargar_codigo_y_ot_de_cotizacion'::regproc), E'\r', '');
  v_cambio record;
begin
  for v_cambio in
    select * from (values
      ('v_codigo   constant text := public.normalizar_codigo_interno(p_codigo_interno);',
       'v_codigo   constant text := public.como_se_escribe_el_codigo(p_codigo_interno);'),
      (E'   order by (u.cliente_id is not null) desc, u.creado_en desc\n   limit 1;',
       E'   order by (u.cliente_id is not null) desc, u.creado_en desc\n   limit 1\n     for update;'),
      (E'  if v_unidad is null then\n    select coalesce(cl.razon_social, ''otro cliente'') into v_ajena',
       E'  if v_unidad is null then\n    if exists (select 1 from public.unidades u\n                where upper(regexp_replace(coalesce(u.codigo_interno, ''''), ''[^A-Za-z0-9]'', '''', ''g'')) = v_clave\n                  and (u.cliente_id = v_cot.cliente_id or u.cliente_id is null)) then\n      raise exception ''El código interno % acaba de pasar a otra unidad de este cliente: recarga la pantalla y vuelve a cargar la OT.'', v_codigo\n        using errcode = ''check_violation'';\n    end if;\n    select coalesce(cl.razon_social, ''otro cliente'') into v_ajena')) c(vieja, nueva)
  loop
    continue when position(v_cambio.nueva in v_def) > 0;
    if (length(v_def) - length(replace(v_def, v_cambio.vieja, ''))) / length(v_cambio.vieja) <> 1 then
      raise exception 'cargar_codigo_y_ot_de_cotizacion cambió: no se encontró «%».', btrim(v_cambio.vieja);
    end if;
    v_def := replace(v_def, v_cambio.vieja, v_cambio.nueva);
  end loop;
  execute v_def;
end;
$escrito$;

-- 2. Qué hay que confirmar antes de darle un código a la unidad de una cotización ------
--   ANULADA     la unidad ya tuvo una OT, que se anuló, y su código (otro) lleva algo;
--   SIN_UNIDAD  el código todavía no es de ninguna unidad y ya lleva algo;
--   DE_OTRA_OT  el código es de otra unidad (de este cliente o de nadie), con su OT o con algo.
-- Lo que la carga rechaza (el código de otro cliente, el de otra unidad de la misma
-- cotización, PLANTA) no sale: lo dice ella con sus palabras. El que tiene la forma del
-- número de una OT lo rechaza el disparador de la unidad, aunque aquí se haya preguntado.
create or replace function public.antes_de_dar_el_codigo(p_cotizacion uuid, p_unidad integer, p_codigo text, p_orden uuid)
returns table (que text, codigo text, ot text, lleva text)
language plpgsql
stable security definer rows 3
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_codigo constant text := public.como_se_escribe_el_codigo(p_codigo);
  v_clave constant text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_cot record;
  v_suya record;
  v_n integer := p_unidad;
  v_lleva text;
  v_ot text;
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para cargar el código y la OT de una cotización.' using errcode = '42501';
  end if;
  -- El mismo envío otra vez: la OT ya entró, no hay nada que confirmar.
  if v_clave in ('', 'PLANTA') or exists (select 1 from public.ordenes_trabajo o where o.id = p_orden) then
    return;
  end if;
  select c.id, c.cliente_id, c.cantidad_unidades into v_cot
    from public.cotizaciones_pdf c where c.id = p_cotizacion and c.estado = 'APROBADA';
  if not found then
    return;
  end if;
  if v_n is null then
    select min(k) into v_n
      from generate_series(1, v_cot.cantidad_unidades) k
     where not exists (select 1 from public.ordenes_trabajo o
                        where o.cotizacion_pdf_id = p_cotizacion and o.estado <> 'ANULADA' and coalesce(o.numero_de_unidad, 1) = k);
  end if;

  -- La unidad que ya tiene ese código, comparado como lo compara la carga.
  select u.id, u.cliente_id, u.codigo_interno into v_suya
    from public.unidades u
   where upper(regexp_replace(coalesce(u.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g')) = v_clave
   limit 1;
  if v_suya.id is not null and (
       v_suya.cliente_id <> v_cot.cliente_id
       or exists (select 1 from public.ordenes_trabajo o
                   where o.unidad_id = v_suya.id and o.estado <> 'ANULADA'
                     and (o.cotizacion_pdf_id = p_cotizacion or (v_suya.cliente_id is null and o.cliente_id is null)))) then
    return;
  end if;

  return query
    select 'ANULADA'::text, a.codigo, a.numero, public.decir_lo_del_codigo(a.codigo)
      from (select distinct on (x.id) public.normalizar_codigo_interno(x.codigo_interno) as codigo, o.numero::text as numero
              from public.ordenes_trabajo o
              join public.unidades x on x.id = o.unidad_id
             where o.cotizacion_pdf_id = p_cotizacion and o.estado = 'ANULADA' and coalesce(o.numero_de_unidad, 1) = v_n
               and x.id is distinct from v_suya.id
               and (x.cliente_id is null or x.cliente_id = v_cot.cliente_id)
               and not exists (select 1 from public.ordenes_trabajo v where v.unidad_id = x.id and v.estado <> 'ANULADA')
             order by x.id, o.actualizado_en desc) a
     where public.decir_lo_del_codigo(a.codigo) is not null
     order by a.numero;

  v_lleva := public.decir_lo_del_codigo(v_codigo);
  if v_suya.id is null then
    if v_lleva is not null then
      return query select 'SIN_UNIDAD'::text, v_codigo, null::text, v_lleva;
    end if;
    return;
  end if;

  -- Su OT vigente o, sin ninguna, la última que se anuló.
  select o.numero || case when o.estado = 'ANULADA' then ' (anulada)' else '' end into v_ot
    from public.ordenes_trabajo o
   where o.unidad_id = v_suya.id
   order by (o.estado = 'ANULADA'), o.creado_en desc
   limit 1;
  -- El código de la OT anulada de esta misma unidad de la cotización: a eso vuelve.
  if (v_ot is null or v_ot like '% (anulada)')
     and (v_lleva is null
          or exists (select 1 from public.ordenes_trabajo o
                      where o.unidad_id = v_suya.id and o.cotizacion_pdf_id = p_cotizacion and coalesce(o.numero_de_unidad, 1) = v_n)) then
    return;
  end if;
  return query select 'DE_OTRA_OT'::text, v_codigo, v_ot, v_lleva;
end;
$$;
comment on function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) is
  'Lo que hay que confirmar antes de cargar la OT de una cotización con ese código: el de su OT anulada (ANULADA), lo que ya tiene un código sin unidad (SIN_UNIDAD) o que ya es de otra unidad (DE_OTRA_OT). Sin filas, nada. Pide ordenes.crear. Migración 20270103110000.';
revoke all on function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) from public, anon;
grant execute on function public.antes_de_dar_el_codigo(uuid, integer, text, uuid) to authenticated;

-- 3. «Poner cliente» lleva el código con la OT -----------------------------------------
-- El candado del código con trabajo deja pasar solo ese paso: la marca la pone la
-- función en su transacción, y con la sesión de la gente (la API) no vale.
create or replace trigger trg_unidad_con_trabajo_conserva_su_codigo
  before update or delete on public.unidades
  for each row
  when (coalesce(current_setting('metalwork.codigo_de_unidad', true), '') <> old.id::text
        or current_user in ('authenticated', 'anon', 'service_role'))
  execute function public.fn_unidad_con_trabajo_conserva_su_codigo();

-- Se reemplaza entera: si producción no tiene ni la de antes ni esta, se detiene.
do $guarda$
declare
  v_def text := pg_get_functiondef('public.poner_cliente_a_orden(uuid,uuid)'::regprocedure);
begin
  if md5(replace((select prosrc from pg_proc where oid = 'public.poner_cliente_a_orden(uuid,uuid)'::regprocedure), E'\r', '')) <> '2ed45cb9be3b7cdaa4da990e99e5b3d2'
     and position('20270103110000' in v_def) = 0 then
    raise exception 'poner_cliente_a_orden cambió fuera de las migraciones: revisa su texto antes de reemplazarla.';
  end if;
end;
$guarda$;

create or replace function public.poner_cliente_a_orden(p_orden uuid, p_cliente uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
-- El código va con la OT (20270103110000).
declare
  v_orden   record;
  v_unidad  record;
  v_misma   record;
  v_nombre  text;
  v_texto   text;
  v_datos   jsonb;
  v_codigo  text;   -- el de la unidad de la OT
  v_suyo    text;   -- el de la unidad que el cliente ya tenía
  v_lleva   text;
  v_otra    text;
  v_ot      record;
  v_pasa    boolean := false;  -- la OT pasa a esa unidad
  v_dice    text := '.';
  v_quedan  text;   -- lo que se anota en las OT que no pasan
  v_pasaron text[] := '{}';
  v_unidades uuid[];
begin
  perform public.exigir_permiso('ordenes.editar');

  -- Las OT del vehículo y después sus unidades, siempre en el mismo orden: dos personas
  -- que les ponen el cliente a la vez a dos OT suyas se esperan, y no se traban.
  select array_agg(u.id) into v_unidades
    from public.ordenes_trabajo o
    join public.unidades t on t.id = o.unidad_id
    join public.unidades u
      on u.id = t.id
         or (t.cliente_id is null and u.cliente_id = p_cliente
             and upper(regexp_replace(u.placa, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(t.placa, '[^A-Za-z0-9]', '', 'g')))
   where o.id = p_orden;
  perform 1 from public.ordenes_trabajo o where o.id = p_orden or o.unidad_id = any (v_unidades) order by o.id for update;
  perform 1 from public.unidades u where u.id = any (v_unidades) order by u.id for update;

  select o.id, o.numero, o.cliente_id, o.unidad_id, o.estado into v_orden
    from public.ordenes_trabajo o where o.id = p_orden
     for update;
  if v_orden.id is null then
    raise exception 'No se encontró la orden.' using errcode = 'foreign_key_violation';
  end if;
  if v_orden.cliente_id is not null then
    raise exception 'La orden % ya tiene cliente.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado in ('ENTREGADA', 'FACTURADA', 'ANULADA') then
    raise exception 'La orden % ya está cerrada.', v_orden.numero using errcode = 'check_violation';
  end if;

  select c.razon_social into v_nombre from public.clientes c where c.id = p_cliente and c.activo;
  if v_nombre is null then
    raise exception 'Elige el cliente de la lista.' using errcode = 'foreign_key_violation';
  end if;

  if v_orden.unidad_id is not null then
    select u.id, u.cliente_id, u.placa, u.codigo_interno into v_unidad
      from public.unidades u where u.id = v_orden.unidad_id
       for update;

    if v_unidad.cliente_id is not null and v_unidad.cliente_id <> p_cliente then
      raise exception 'La unidad % es de %: la orden no puede ser de %.', coalesce(v_unidad.placa, v_unidad.codigo_interno, 'de esta OT'),
        (select c.razon_social from public.clientes c where c.id = v_unidad.cliente_id), rtrim(v_nombre, '.')
        using errcode = 'check_violation';
    end if;

    if v_unidad.cliente_id is null then
      select u.id, u.placa, u.codigo_interno into v_misma
        from public.unidades u
       where u.cliente_id = p_cliente
         and v_unidad.placa is not null
         and upper(regexp_replace(coalesce(u.placa, ''), '[^A-Za-z0-9]', '', 'g'))
             = upper(regexp_replace(v_unidad.placa, '[^A-Za-z0-9]', '', 'g'))
       order by u.activo desc, u.creado_en desc, u.id
       limit 1
         for update;

      -- Los disparadores de la unidad de la OT y del cliente de la unidad
      -- reconocen este camino por sus marcas (20261127183500).
      v_pasa := v_misma.id is not null;
      if v_pasa then
        -- PLANTA no es el código de una unidad.
        v_codigo := nullif(public.normalizar_codigo_interno(v_unidad.codigo_interno), 'PLANTA');
        v_suyo := nullif(public.normalizar_codigo_interno(v_misma.codigo_interno), 'PLANTA');
        v_lleva := public.decir_lo_del_codigo(v_codigo);

        if v_codigo is null then
          if v_suyo is not null then
            v_dice := format('. Su código es %s.', v_suyo);
          end if;
        elsif v_suyo is not null and v_lleva is null then
          -- Nadie usó el de la OT: vale el de la unidad del cliente. La que se desactiva lo
          -- suelta: con él, una OT nueva caería en ella.
          v_dice := format('. Desde ahora su código es %s; %s no tenía nada registrado.', v_suyo, v_codigo);
          if not exists (select 1 from public.codigo_interno_cierres k where k.codigo = v_codigo and k.reabierto_en is null) then
            update public.unidades set codigo_interno = null where id = v_unidad.id;
            v_quedan := format('Su unidad dejó el código %s, sin nada registrado: el vehículo sigue, con la OT %s, en la unidad %s de %s.',
              v_codigo, v_orden.numero, v_misma.placa, rtrim(v_nombre, '.'));
          end if;
        else
          -- El código va con la OT, y la unidad del cliente lo recibe.
          v_otra := public.decir_lo_del_codigo(v_suyo);
          if v_otra is not null then
            raise exception 'La unidad % de % tiene la misma placa y otro código, y los dos ya tienen trabajo: % (%) y % (%). Si es otro vehículo, una de las dos placas está mal: la de esa unidad la corrige Ventas en Unidades; la de la unidad de esta OT, el administrador del sistema. Después vuelves a poner el cliente. Si es el mismo vehículo, no se juntan solos: avísale al administrador del sistema.',
              v_misma.placa, v_nombre, v_codigo, v_lleva, v_suyo, v_otra
              using errcode = 'check_violation';
          end if;
          if exists (select 1 from public.codigo_interno_cierres k where k.codigo = v_codigo and k.reabierto_en is null) then
            raise exception 'El costo del código % ya está cerrado, y al poner el cliente ese código pasa a la unidad % que ese cliente ya tenía. Pídele a Gerencia que reabra su costo en Códigos internos y vuelve a poner el cliente.', v_codigo, v_misma.placa
              using errcode = 'check_violation';
          end if;
          -- Su OT que cerró el costo por la OT, sin código, no deja que la unidad tome uno.
          select o.numero into v_otra
            from public.ordenes_trabajo o
            join public.ot_cierres_costo k on k.orden_id = o.id
           where o.unidad_id = v_misma.id and o.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
           order by o.numero limit 1;
          if v_otra is not null then
            raise exception 'La unidad % de % tiene la misma placa, y su OT % ya cerró su costo en la OT: no puede tomar el código %. Si es otro vehículo, una de las dos placas está mal: la de esa unidad la corrige Ventas en Unidades; la de la unidad de esta OT, el administrador del sistema. Después vuelves a poner el cliente. Si es el mismo vehículo, avísale al administrador del sistema.',
              v_misma.placa, v_nombre, v_otra, v_codigo
              using errcode = 'check_violation';
          end if;
          perform set_config('metalwork.codigo_de_unidad', v_unidad.id::text, true);
          update public.unidades set codigo_interno = null where id = v_unidad.id;
          perform set_config('metalwork.codigo_de_unidad', '', true);
          update public.unidades set codigo_interno = v_unidad.codigo_interno where id = v_misma.id;
          v_dice := format(', con su código %s.', v_codigo)
                    || case when v_suyo is null then '' else format(' Esa unidad llevaba %s, sin nada registrado.', v_suyo) end;
          v_quedan := format('El código %s de su unidad pasó, con la OT %s, a la unidad %s de %s.',
            v_codigo, v_orden.numero, v_misma.placa, rtrim(v_nombre, '.'));
          -- Las OT que esa unidad ya tenía también cambian de código: su historial lo dice.
          for v_ot in select o.id from public.ordenes_trabajo o where o.unidad_id = v_misma.id and o.estado <> 'ANULADA' loop
            perform public.ot_registrar_evento(v_ot.id, 'COMENTARIO',
              case when v_suyo is null
                then format('Su unidad ahora lleva el código %s: es el vehículo de la OT %s, que ya lo tenía.', v_codigo, v_orden.numero)
                else format('El código de su unidad pasó de %s, sin nada registrado, a %s: es el vehículo de la OT %s, que ya tenía trabajo con ese código.', v_suyo, v_codigo, v_orden.numero)
              end,
              jsonb_build_object('codigo_antes', v_suyo, 'codigo', v_codigo));
          end loop;
        end if;

        -- El vehículo pasa entero: también sus otras OT del taller que esperan cliente. Se
        -- quedaban en la unidad que se desactiva, y ahora sin su código.
        for v_ot in
          select o.id, o.numero from public.ordenes_trabajo o
           where o.unidad_id = v_unidad.id and o.cliente_id is null
             and (o.id = p_orden or o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA'))
           order by o.id
             for update
        loop
          perform set_config('metalwork.unidad_de_ot', v_ot.id::text, true);
          update public.ordenes_trabajo set unidad_id = v_misma.id where id = v_ot.id;
          perform set_config('metalwork.unidad_de_ot', '', true);
          if v_ot.id <> p_orden then
            v_pasaron := v_pasaron || v_ot.numero::text;
            perform public.ot_registrar_evento(v_ot.id, 'COMENTARIO',
              format('La OT pasó a la unidad %s de %s: es el mismo vehículo de la OT %s, a la que se le puso ese cliente.', v_misma.placa, v_nombre, v_orden.numero),
              jsonb_build_object('unidad_antes', v_unidad.id, 'unidad_id', v_misma.id));
          end if;
        end loop;
        -- Las que se quedan (la anulada, la ya entregada) dicen qué código tenían.
        if v_quedan is not null then
          for v_ot in select o.id from public.ordenes_trabajo o where o.unidad_id = v_unidad.id loop
            perform public.ot_registrar_evento(v_ot.id, 'COMENTARIO', v_quedan,
              jsonb_build_object('codigo', v_codigo, 'unidad_id', v_misma.id));
          end loop;
        end if;
        update public.unidades set activo = false where id = v_unidad.id;
        update public.unidades set activo = true where id = v_misma.id and not activo;
      else
        perform set_config('metalwork.cliente_de_unidad', v_unidad.id::text, true);
        update public.unidades set cliente_id = p_cliente where id = v_unidad.id;
        perform set_config('metalwork.cliente_de_unidad', '', true);
      end if;
    end if;
  end if;

  -- El disparador del cliente de la OT reconoce este camino por la marca (20261127160000).
  perform set_config('metalwork.cliente_de_ot', p_orden::text, true);
  update public.ordenes_trabajo set cliente_id = p_cliente where id = p_orden;
  perform set_config('metalwork.cliente_de_ot', '', true);

  v_texto := format('Se le puso el cliente: %s.', rtrim(v_nombre, '.'));
  v_datos := jsonb_build_object('cliente_id', p_cliente);
  if v_pasa then
    v_texto := v_texto || format(' La OT pasó a la unidad %s que ese cliente ya tenía registrada', v_misma.placa) || v_dice
      || case cardinality(v_pasaron)
           when 0 then ''
           when 1 then format(' También pasó la OT %s, que todavía espera su cliente.', v_pasaron[1])
           else format(' También pasaron las OT %s, que todavía esperan su cliente.', array_to_string(v_pasaron, ', '))
         end;
    v_datos := v_datos || jsonb_build_object('unidad_antes', v_unidad.id, 'unidad_id', v_misma.id);
  end if;
  perform public.ot_registrar_evento(p_orden, 'COMENTARIO', v_texto, v_datos);
end;
$function$;
comment on function public.poner_cliente_a_orden(uuid, uuid) is
  'Administración le pone el cliente a la OT del taller. Si ese cliente ya tenía una unidad con esa placa, la OT pasa a ella con su código. Pide ordenes.editar. Migraciones 20261127183500 y 20270103110000.';
revoke all on function public.poner_cliente_a_orden(uuid, uuid) from public, anon;
grant execute on function public.poner_cliente_a_orden(uuid, uuid) to authenticated;

-- 4. La factura de toda la cotización, registrada antes de sus OT -----------------------
-- unidades_libres_ya_facturadas cuenta solo la factura de una unidad: con ella se elige
-- cuál es. La de toda la cotización no ayuda a elegir, pero también toma el código de
-- cada unidad al cargar su OT, y con la factura ese código ya no se corrige.
create or replace function public.unidades_libres_con_factura_de_todas(p_ids uuid[])
returns table (cotizacion uuid, numero_de_unidad integer)
language plpgsql
stable security definer rows 10
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    return;
  end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 500 then
    return;
  end if;
  return query
    select distinct f.cotizacion_pdf_id, p.numero_de_unidad::integer
      from public.facturas_venta f
      join public.facturas_venta_unidades p on p.factura_id = f.id
     where f.cotizacion_pdf_id = any(p_ids) and f.anulada_en is null and p.codigo_interno is null
       and exists (select 1 from public.facturas_venta_unidades x where x.factura_id = f.id and x.id <> p.id)
       and not exists (select 1 from public.ordenes_trabajo o
                        where o.cotizacion_pdf_id = f.cotizacion_pdf_id and o.estado <> 'ANULADA'
                          and coalesce(o.numero_de_unidad, 1) = p.numero_de_unidad)
     order by 1, 2;
end;
$$;
comment on function public.unidades_libres_con_factura_de_todas(uuid[]) is
  'De esas cotizaciones, las unidades sin OT que esperan código en una factura de toda la cotización (registrada antes de sus OT): al cargar su OT lo toman. Sin ordenes.crear, nada. Migración 20270103110000.';
revoke all on function public.unidades_libres_con_factura_de_todas(uuid[]) from public, anon;
grant execute on function public.unidades_libres_con_factura_de_todas(uuid[]) to authenticated;

-- 5. «Editar OT» dice de quién es el código que ya tiene otra unidad -------------------
create or replace function public.de_quien_es_el_codigo(p_codigo text, p_menos uuid)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v record;
begin
  select public.normalizar_codigo_interno(u.codigo_interno) as codigo, u.placa, cl.razon_social as cliente,
         (select o.numero || case when o.estado = 'ANULADA' then ' (anulada)' else '' end
            from public.ordenes_trabajo o where o.unidad_id = u.id
           order by (o.estado = 'ANULADA'), o.creado_en desc limit 1) as ot
    into v
    from public.unidades u
    left join public.clientes cl on cl.id = u.cliente_id
   where u.id is distinct from p_menos
     and upper(regexp_replace(coalesce(u.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g'))
         = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'))
   limit 1;
  return format('El código %s ya identifica otra unidad: %s%s%s',
    coalesce(v.codigo, public.normalizar_codigo_interno(p_codigo)),
    case when v.ot is not null then 'la de la OT ' || v.ot
         when v.placa is not null then 'la de placa ' || v.placa
         else 'una que todavía no tiene placa ni OT' end,
    coalesce(', de ' || case when v.ot is null and v.placa is not null then v.cliente else rtrim(v.cliente, '.') end, ''),
    case when v.ot is null and v.placa is not null then ', que no tiene OT.' else '.' end);
end;
$$;
comment on function public.de_quien_es_el_codigo(text, uuid) is
  'El rechazo de «Editar OT» cuando el código ya es de otra unidad: de qué OT o placa, y de qué cliente. Interna. Migración 20270103110000.';
revoke all on function public.de_quien_es_el_codigo(text, uuid) from public, anon, authenticated;

-- Esa frase, y que el código nuevo se guarde como ya está escrito, como en la carga: la
-- pantalla ya lo manda así, y por la API entraba con otro separador. Solo eso: la función
-- es larga y otras migraciones también la tocan.
do $mensaje$
declare
  v_def text := replace(pg_get_functiondef('public.editar_ot_con_historial_base(uuid,timestamptz,jsonb,text)'::regprocedure), E'\r', '');
  v_cambio record;
begin
  for v_cambio in
    select * from (values
      ($t$raise exception 'Ese código interno ya identifica otra unidad.';$t$,
       $t$raise exception '%', public.de_quien_es_el_codigo(p_datos->>'codigo_interno', u.id);$t$),
      ($t$    raise exception 'Los datos de la unidad cambiaron. Recarga antes de guardar.';
  end if;
$t$,
       $t$    raise exception 'Los datos de la unidad cambiaron. Recarga antes de guardar.';
  end if;
  if public.normalizar_codigo_interno(p_datos->>'codigo_interno') is distinct from public.normalizar_codigo_interno(u.codigo_interno) then
    p_datos := p_datos || jsonb_build_object('codigo_interno', coalesce(public.como_se_escribe_el_codigo(p_datos->>'codigo_interno', o.id), ''));
  end if;
$t$)) c(vieja, nueva)
  loop
    continue when position(v_cambio.nueva in v_def) > 0;
    if (length(v_def) - length(replace(v_def, v_cambio.vieja, ''))) / length(v_cambio.vieja) <> 1 then
      raise exception 'editar_ot_con_historial_base cambió: no se encontró «%».', btrim(v_cambio.vieja);
    end if;
    v_def := replace(v_def, v_cambio.vieja, v_cambio.nueva);
  end loop;
  execute v_def;
end;
$mensaje$;

-- Lo que «Editar OT» confirma antes de dar un código cuenta también lo escrito con otro
-- separador, como la carga. El candado del código que ya se tiene sigue siendo por el
-- código tal cual: a eso se corrige el que quedó con otro separador.
create or replace function public.lo_que_ya_tiene_el_codigo_nuevo(p_orden uuid, p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('ordenes.editar');
  if not public.puede_ver_orden(p_orden)
     or exists (select 1 from public.unidades u
                 where upper(regexp_replace(coalesce(u.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g'))
                       = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'))) then
    return null;
  end if;
  return public.decir_lo_del_codigo(p_codigo);
end;
$$;

-- El diseño lo quita Trámites y la marca «No la lleva», Recursos Humanos: si el código no
-- lleva nada más, el rechazo dice que con eso se puede corregir.
create or replace function public.traba_del_codigo(p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_lleva constant text[] := public.lo_que_lleva_el_codigo(p_codigo);
  v_otros integer;
  v_diseno boolean;
  v_marca boolean;
begin
  if coalesce(cardinality(v_lleva), 0) = 0 then
    return null;
  end if;
  select count(*) filter (where x !~ '(de Trámites|«No la lleva»)$'), bool_or(x ~ 'de Trámites$'), bool_or(x ~ '«No la lleva»$')
    into v_otros, v_diseno, v_marca from unnest(v_lleva) x;
  return format('El código %s ya no se cambia porque tiene trabajo registrado: %s. Con otro código, ese trabajo quedaría en el anterior y la unidad saldría vacía.',
                public.normalizar_codigo_interno(p_codigo), public.decir_lo_registrado(v_lleva))
         || case when v_otros > 0 then ''
                 when v_diseno and v_marca then ' Se puede corregir si Trámites quita el diseño y Recursos Humanos, la marca.'
                 when v_diseno then ' Se puede corregir si Trámites quita el diseño.'
                 else ' Se puede corregir si Recursos Humanos quita la marca.' end;
end;
$$;
