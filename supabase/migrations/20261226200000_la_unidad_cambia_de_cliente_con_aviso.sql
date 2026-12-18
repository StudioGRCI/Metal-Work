-- La unidad cambia de cliente con aviso a todas las áreas (entrega 3 del plan
-- «Crear las OT dentro del sistema», parte 1; Administración, 14/12/2026).
--
-- Administración lo pidió así: «cuando por ejemplo haya un cambio de una
-- carrocería que está en 90% y otro cliente lo requiera con mayor premura quiero
-- cambiarlo ahí mismo, el cual les llegue la notificación a los demás indicando
-- que Administración cambió la unidad del cliente tal por otro cliente y que
-- todas las áreas se alineen a eso».
--
-- Hasta aquí la OT pasaba a otro comprador desde «Editar OT», sin avisar a nadie,
-- y la venta del cliente que perdía la unidad quedaba cerrada (migración
-- 20261126988000, decisión de entonces: «Cerrarla: no lleva otra OT»). El plan
-- aprobado el 16/12/2026 («Ok, con las recomendaciones», decisión 3) la cambia:
-- **la venta del cliente que pierde la unidad sigue viva y espera su nueva OT**.
-- En producción no hay ninguna OT pasada a otro comprador (ot_ventas_anteriores
-- vacía), así que nada de lo ya registrado cambia de sentido.
--
--   * `ot_ventas_anteriores.la_venta_sigue`: el paso que deja viva la venta de
--     antes. `camino_de_las_salidas` (y con él `salidas_de_la_cotizacion`) no lo
--     cuenta como salida: la venta vuelve a esperar su código y su OT, su número
--     de unidad queda libre y Gerencia puede cancelarla como cualquier otra.
--   * Todo paso a otro comprador avisa (decisión 4: aviso más «Enterado» por
--     área). El aviso llega a la campana y al celular de cada puesto que trabaja
--     esa unidad: Diseño, la supervisión de cada área, Gerencia de Producción,
--     Almacén, Requerimientos, Calidad, Trámites, Ventas, Contabilidad,
--     Tesorería y Gerencia General. Cada uno marca «Enterado» una vez por puesto
--     (la supervisión, por su área), y Administración ve quién falta.
--   * Sigue la regla de hoy: con liberación de Tesorería o entrega no se cambia.
--     Con la unidad ya facturada, tampoco: Contabilidad anula primero esa
--     factura (DKS, 18/12/2026). El trámite ya abierto se queda a nombre de
--     quien era, como hasta hoy.
--     Los pagos no se trasladan solos: lo cobrado de la unidad se anula con
--     su factura, y la venta de antes sigue viva y espera su nueva OT.
--   * La venta nueva tiene que tener una unidad sin OT: eso ya lo cuida el
--     disparador de la OT (20261127210000).
--   * «Cambiar de cliente» pide solo la venta nueva, la fecha de entrega y el
--     motivo. El número de la OT y su código interno no cambian: son de la
--     carrocería física.
-- Revisada con check 576.

-- 1. La venta de antes sigue viva -------------------------------------------------

alter table public.ot_ventas_anteriores
  add column if not exists la_venta_sigue boolean not null default false;

comment on column public.ot_ventas_anteriores.la_venta_sigue is
  'La venta de antes sigue viva y espera su nueva OT (entrega 3, 2026-12-18). '
  'Falso solo en los pasos anteriores a la migración 20261226200000, que la cerraban.';

do $$
declare
  v text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v
    from pg_proc p
   where p.oid = 'public.camino_de_las_salidas(uuid,uuid)'::regprocedure;
  if v <> 'aaf8a8d834c281a9396c46f71e8f4d19' and not exists (
       select 1 from pg_proc p where p.oid = 'public.camino_de_las_salidas(uuid,uuid)'::regprocedure
          and p.prosrc like '%la_venta_sigue%') then
    raise exception 'camino_de_las_salidas cambió en esta base (md5 %): revisa antes de reemplazarla.', v;
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v
    from pg_proc p
   where p.oid = 'public.editar_ot_con_historial_base(uuid,timestamptz,jsonb,text)'::regprocedure;
  if v not in ('bc4759f5e1e54c772e115959160761a8') then
    -- Volver a correr esta migración la encuentra ya cambiada: se acepta la suya.
    if not exists (select 1 from pg_proc p
                    where p.oid = 'public.editar_ot_con_historial_base(uuid,timestamptz,jsonb,text)'::regprocedure
                      and p.prosrc like '%la_venta_sigue%') then
      raise exception 'editar_ot_con_historial_base cambió en esta base (md5 %): revisa antes de reemplazarla.', v;
    end if;
  end if;
end $$;

-- Igual que antes, sin los pasos que dejan viva la venta de antes.
create or replace function public.camino_de_las_salidas(p_cotizacion uuid, p_sin uuid)
 returns table(orden_id uuid, salio_en timestamp with time zone, anulada boolean)
 language plpgsql
 stable security definer rows 1
 set search_path to 'public'
as $function$
declare
  o      record;
  v_c    uuid;
  v_pila uuid[];
  v_n    integer;
begin
  for o in
    select t.id, t.cotizacion_pdf_id as hoy, (t.estado = 'ANULADA') as anulada, max(va.creado_en) as salio
      from public.ot_ventas_anteriores va
      join public.ordenes_trabajo t on t.id = va.orden_id
     where va.cotizacion_pdf_id = p_cotizacion
       and not va.la_venta_sigue
       and t.cotizacion_pdf_id is distinct from p_cotizacion
       and t.id is distinct from p_sin
     group by t.id, t.cotizacion_pdf_id, t.estado
  loop
    v_pila := '{}';
    for v_c in
      select x.c from (
        select va.cotizacion_pdf_id as c, va.creado_en as en, 0 as orden
          from public.ot_ventas_anteriores va where va.orden_id = o.id and not va.la_venta_sigue
        union all
        select o.hoy, 'infinity'::timestamptz, 1) x
       order by x.en, x.orden
    loop
      v_n := cardinality(v_pila);
      if v_n >= 2 and v_c is not distinct from v_pila[v_n - 1] then
        v_pila := v_pila[1:v_n - 1];
      elsif v_n = 0 or v_c is distinct from v_pila[v_n] then
        v_pila := array_append(v_pila, v_c);
      end if;
    end loop;
    if p_cotizacion = any (v_pila[1:cardinality(v_pila) - 1]) then
      orden_id := o.id;
      salio_en := o.salio;
      anulada := o.anulada;
      return next;
    end if;
  end loop;
end;
$function$;

-- 2. El cambio y quién se alineó -------------------------------------------------

create table if not exists public.ot_cambios_de_cliente (
  id                    uuid primary key default gen_random_uuid(),
  orden_id              uuid not null references public.ordenes_trabajo(id),
  tipo                  text not null default 'OTRO_COMPRADOR'
                        check (tipo in ('OTRO_COMPRADOR', 'INTERCAMBIO')),
  -- El nombre del cliente tal como estaba ese día: el aviso es evidencia.
  cliente_antes_id      uuid references public.clientes(id),
  cliente_antes         text not null,
  cliente_despues_id    uuid not null references public.clientes(id),
  cliente_despues       text not null,
  cotizacion_antes_id   uuid references public.cotizaciones_pdf(id),
  cotizacion_despues_id uuid not null references public.cotizaciones_pdf(id),
  fecha_entrega_antes   date,
  fecha_entrega_despues date,
  motivo                text not null check (length(btrim(motivo)) between 5 and 1000),
  aviso                 text not null,
  creado_por            uuid not null references public.usuarios(id),
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now()
);

comment on table public.ot_cambios_de_cliente is
  'Cada vez que la unidad de una OT pasó a otro cliente, con el aviso que recibieron las áreas (migración 20261226200000).';

-- (b) La OT y el código interno buscan sus cambios por la OT, el más nuevo primero.
create index if not exists ix_ot_cambios_de_cliente_orden
  on public.ot_cambios_de_cliente (orden_id, creado_en desc);

create table if not exists public.ot_cambio_de_cliente_frentes (
  id             uuid primary key default gen_random_uuid(),
  cambio_id      uuid not null references public.ot_cambios_de_cliente(id),
  frente         text not null,
  nombre         text not null,
  enterado_por   uuid references public.usuarios(id),
  enterado_en    timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (cambio_id, frente),
  check ((enterado_por is null) = (enterado_en is null))
);

comment on table public.ot_cambio_de_cliente_frentes is
  'Los puestos que tenían que alinearse con un cambio de cliente y quién de cada uno marcó «Enterado».';

alter table public.ot_cambios_de_cliente enable row level security;
alter table public.ot_cambio_de_cliente_frentes enable row level security;

-- El PDF de la OT emitida en el sistema que se rehízo con el cliente nuevo (la
-- versión de su ficha que nació con el cambio). Vacío en la OT que vino en papel.
alter table public.ot_cambios_de_cliente
  add column if not exists pdf_adjunto_id uuid references public.ot_adjuntos(id) on delete set null;

revoke all on public.ot_cambios_de_cliente, public.ot_cambio_de_cliente_frentes from public, anon, authenticated;
-- Se escriben solo por sus funciones (`security definer`); la gente los lee. Sin
-- `grant` de escritura y con las políticas de escribir cerradas (más abajo):
-- nadie escribe por fuera, y el check 576 lo prueba con el rol real.
grant select on public.ot_cambios_de_cliente, public.ot_cambio_de_cliente_frentes to authenticated;

select public.activar_timestamps('ot_cambios_de_cliente');
select public.activar_timestamps('ot_cambio_de_cliente_frentes');
select public.activar_auditoria('ot_cambios_de_cliente');
select public.activar_auditoria('ot_cambio_de_cliente_frentes');
select public.activar_registro_de_prueba('ot_cambios_de_cliente');
select public.activar_registro_de_prueba('ot_cambio_de_cliente_frentes');

-- El puesto con que cada persona se alinea. La supervisión, por su área: cada
-- área del taller marca su «Enterado». Ventas, por vendedor: el plan pide a
-- «Ventas de los dos clientes», y un frente común lo cerraba cualquier vendedor.
create or replace function public.frente_para_alinearse(p_usuario uuid)
returns table (frente text, nombre text)
language sql
stable security definer rows 1
set search_path to 'public'
as $$
  select f.frente, f.nombre
    from public.usuarios u
    join public.roles r on r.id = u.rol_id
    left join public.areas a on a.id = u.area_id
    cross join lateral (
      select case
               when r.codigo in ('DISENO', 'DISENO_LIDER', 'DISENO_COLABORADOR') then 'DISENO'
               when r.codigo = 'SUPERVISOR' then 'SUPERVISION_' || coalesce(a.codigo, 'TALLER')
               when r.codigo = 'SUPERVISOR_GENERAL' then 'SUPERVISION_GENERAL'
               when r.codigo in ('JEFE_PRODUCCION', 'JEFE_TALLER') then 'JEFATURA_TALLER'
               when r.codigo = 'GERENTE_PRODUCCION' then 'GERENCIA_PRODUCCION'
               when r.codigo = 'ALMACENERO' then 'ALMACEN'
               when r.codigo = 'REQUERIMIENTOS' then 'REQUERIMIENTOS'
               when r.codigo = 'CALIDAD' then 'CALIDAD'
               when r.codigo = 'TRAMITADOR' then 'TRAMITES'
               -- Cada vendedor por su cuenta: se alinean los de las dos ventas.
               when r.codigo = 'VENDEDOR' then 'VENTAS:' || u.id
               when r.codigo = 'GERENTE_COMERCIAL' then 'GERENCIA_COMERCIAL'
               when r.codigo = 'CONTABILIDAD' then 'CONTABILIDAD'
               when r.codigo = 'TESORERIA' then 'TESORERIA'
               when r.codigo = 'GERENTE' then 'GERENCIA_GENERAL'
             end as frente,
             case
               when r.codigo in ('DISENO', 'DISENO_LIDER', 'DISENO_COLABORADOR') then 'Diseño'
               when r.codigo = 'SUPERVISOR' then 'Supervisión de ' || coalesce(a.nombre, 'taller')
               when r.codigo = 'SUPERVISOR_GENERAL' then 'Supervisión general'
               when r.codigo in ('JEFE_PRODUCCION', 'JEFE_TALLER') then 'Jefatura de taller'
               when r.codigo = 'GERENTE_PRODUCCION' then 'Gerencia de Producción'
               when r.codigo = 'ALMACENERO' then 'Almacén'
               when r.codigo = 'REQUERIMIENTOS' then 'Requerimientos'
               when r.codigo = 'CALIDAD' then 'Calidad'
               when r.codigo = 'TRAMITADOR' then 'Trámites'
               when r.codigo = 'VENDEDOR' then 'Ventas, ' || btrim(u.nombres || ' ' || u.apellidos)
               when r.codigo = 'GERENTE_COMERCIAL' then 'Gerencia Comercial'
               when r.codigo = 'CONTABILIDAD' then 'Contabilidad'
               when r.codigo = 'TESORERIA' then 'Tesorería'
               when r.codigo = 'GERENTE' then 'Gerencia General'
             end as nombre
    ) f
   where u.id = p_usuario and u.activo and f.frente is not null;
$$;

revoke all on function public.frente_para_alinearse(uuid) from public, anon, authenticated;

-- Quién ve un cambio: la oficina que edita la OT, quien la ve y cada puesto que
-- tenía que alinearse (Almacén, Requerimientos y Trámites no ven la OT, pero
-- trabajan la unidad por su código).
create or replace function public.puede_ver_cambio_de_cliente(p_cambio uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select public.es_admin()
      or public.tiene_permiso('ordenes.editar')
      or exists (select 1 from public.ot_cambios_de_cliente c
                  where c.id = p_cambio
                    and (c.creado_por = public.usuario_actual()
                         -- Quien abre la OT sin `clientes.ver` no ve su cliente: tampoco en el cambio.
                         or (public.puede_ver_orden(c.orden_id) and public.tiene_permiso('clientes.ver'))))
      or exists (select 1 from public.ot_cambio_de_cliente_frentes f
                   join public.frente_para_alinearse(public.usuario_actual()) m on m.frente = f.frente
                  where f.cambio_id = p_cambio);
$$;

revoke all on function public.puede_ver_cambio_de_cliente(uuid) from public, anon;
grant execute on function public.puede_ver_cambio_de_cliente(uuid) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'ot_cambios_de_cliente' and policyname = 'ver_cambios_de_cliente') then
    create policy ver_cambios_de_cliente on public.ot_cambios_de_cliente
      for select to authenticated using (public.puede_ver_cambio_de_cliente(id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public'
                  and tablename = 'ot_cambio_de_cliente_frentes' and policyname = 'ver_frentes_del_cambio') then
    create policy ver_frentes_del_cambio on public.ot_cambio_de_cliente_frentes
      for select to authenticated using (public.puede_ver_cambio_de_cliente(cambio_id));
  end if;
end $$;

-- Y las de escribir, explícitas y cerradas (skill seguridad: las cuatro en la
-- misma migración): solo escriben sus funciones, que pasan por encima del RLS.
do $$
declare
  t text;
  accion text;
begin
  foreach t in array array['ot_cambios_de_cliente', 'ot_cambio_de_cliente_frentes'] loop
    foreach accion in array array['insert', 'update', 'delete'] loop
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t
                      and policyname = 'nadie_' || accion || '_por_fuera') then
        execute format('create policy %I on public.%I for %s to authenticated %s',
          'nadie_' || accion || '_por_fuera', t, accion,
          case accion when 'insert' then 'with check (false)'
                      when 'update' then 'using (false) with check (false)'
                      else 'using (false)' end);
      end if;
    end loop;
  end loop;
end $$;

-- 3. El paso a otro comprador -----------------------------------------------------

-- Lo que traba el cambio, dicho antes de escribir nada (la ventana lo muestra
-- en vez de pedir fecha y motivo) y otra vez al cambiar. Sigue la regla de hoy:
-- con liberación de Tesorería o entrega no se cambia, y con la unidad ya
-- facturada tampoco: Contabilidad anula primero. Y si la unidad está en
-- otra OT viva (una garantía, una reparación), el cliente es de la unidad y
-- cambiaría también para esa: se resuelve antes. El trámite no traba: queda a
-- nombre de quien era (`tramites.cliente_id` está congelado a propósito,
-- 20261126997100), y el aviso le llega a Trámites como a las demás áreas.
create or replace function public.traba_del_cambio_de_cliente(p_orden uuid)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  o public.ordenes_trabajo%rowtype;
  v_otras text;
  v_facturas text;
  v_cuantas integer;
  v_de_toda boolean;
begin
  -- Los mismos dos permisos que el cambio: la liberación y la entrega no las lee
  -- quien solo edita la OT.
  perform public.exigir_permiso('ordenes.editar');
  perform public.exigir_permiso('cotizaciones.ver_pdf_comercial');
  -- La OT que no ve, no la cuenta.
  if not public.puede_ver_orden(p_orden) then return null; end if;
  select * into o from public.ordenes_trabajo where id = p_orden;
  if not found then return null; end if;
  if exists (select 1 from public.liberaciones_tesoreria where orden_id = o.id)
     or exists (select 1 from public.ot_entregas where orden_id = o.id) then
    return 'Esta OT ya tiene liberación o entrega registrada. Resuelve esos documentos antes de cambiar de cliente.';
  end if;
  -- La unidad ya facturada al cliente de ahora (un adelanto, por ejemplo): la
  -- factura va primero (DKS, 18/12/2026: «No, Contabilidad anula primero»). Una
  -- factura repartida por unidades traba solo si nombra la unidad de esta OT.
  if o.cotizacion_pdf_id is not null then
    select string_agg(f.numero, ', ' order by f.numero), count(*),
           bool_or(exists (select 1 from public.facturas_venta_unidades p
                            where p.factura_id = f.id and p.numero_de_unidad <> coalesce(o.numero_de_unidad, 1)))
      into v_facturas, v_cuantas, v_de_toda
      from public.facturas_venta f
     where f.cotizacion_pdf_id = o.cotizacion_pdf_id and f.anulada_en is null
       and (not exists (select 1 from public.facturas_venta_unidades p where p.factura_id = f.id)
            or exists (select 1 from public.facturas_venta_unidades p
                        where p.factura_id = f.id and p.numero_de_unidad = coalesce(o.numero_de_unidad, 1)));
    if v_facturas is not null then
      -- El adelanto suele estar cobrado, y Contabilidad no anula una factura
      -- con cobros: se dice quién va primero para que la oficina no dé vueltas.
      return format('La unidad ya está facturada a su cliente de ahora (%s). Contabilidad anula primero %s (si Tesorería ya registró su cobro, Tesorería lo anula antes); después se cambia de cliente.%s',
                    v_facturas,
                    case when v_cuantas = 1 then 'esa factura' else 'esas facturas' end,
                    case when not v_de_toda then ''
                         when v_cuantas = 1 then ' Es de varias unidades de la venta: anularla deja sin factura también a las otras.'
                         else ' Alguna es de varias unidades de la venta: anularla deja sin factura también a las otras.' end);
    end if;
  end if;
  if o.unidad_id is not null then
    select string_agg(t.numero::text, ', ' order by t.numero) into v_otras
      from public.ordenes_trabajo t
     where t.unidad_id = o.unidad_id and t.id <> o.id and t.estado <> 'ANULADA';
    if v_otras is not null then
      return format('La unidad también está en la OT %s, y el cliente es de la unidad: cambiaría para las dos. Resuelve esa OT antes de cambiar de cliente.', v_otras);
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.traba_del_cambio_de_cliente(uuid) from public, anon;
grant execute on function public.traba_del_cambio_de_cliente(uuid) to authenticated;


create or replace function public.editar_ot_con_historial_base(p_orden uuid, p_version timestamp with time zone, p_datos jsonb, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  o public.ordenes_trabajo%rowtype;
  u public.unidades%rowtype;
  c public.cotizaciones_pdf%rowtype;
  antes jsonb;
  despues jsonb;
  detalle text;
  nuevo_cliente uuid;
  v_cambio uuid;
  v_cliente_antes text;
  v_cliente_despues text;
  v_quien text;
  v_aviso text;
  v_titulo text;
  v_fecha date;
  v_traba text;
begin
  if public.usuario_actual() is null then raise exception 'Inicia sesión.'; end if;
  perform public.exigir_permiso('ordenes.editar');
  if not public.puede_ver_orden(p_orden) then raise exception 'No puedes editar esta orden.'; end if;
  if length(btrim(coalesce(p_motivo,''))) not between 5 and 1000 then
    raise exception 'Explica el motivo del cambio (5 a 1000 caracteres).';
  end if;
  if jsonb_typeof(p_datos) <> 'object' or p_datos is null then raise exception 'Datos incompletos.'; end if;
  if exists(select 1 from jsonb_object_keys(p_datos) k where k not in
    ('descripcion','prioridad','fecha_entrega_comprometida','codigo_interno','marca','modelo','unidad_version','cotizacion_nueva_id')) then
    raise exception 'El cambio contiene campos no permitidos.';
  end if;
  if length(btrim(coalesce(p_datos->>'descripcion',''))) not between 5 and 5000
    or coalesce(p_datos->>'prioridad','') not in ('BAJA','NORMAL','ALTA','URGENTE')
    or coalesce(p_datos->>'fecha_entrega_comprometida','') !~ '^\d{4}-\d{2}-\d{2}$'
    or length(coalesce(p_datos->>'codigo_interno','')) > 40
    or (nullif(btrim(coalesce(p_datos->>'codigo_interno','')),'') is not null
        and regexp_replace(btrim(p_datos->>'codigo_interno'), '[^A-Za-z0-9]', '', 'g') = '')
    or length(coalesce(p_datos->>'marca','')) > 80 or length(coalesce(p_datos->>'modelo','')) > 80 then
    raise exception 'Revisa descripción, prioridad, fecha y datos del chasis.';
  end if;

  select * into o from public.ordenes_trabajo where id=p_orden for update;
  if not found then raise exception 'No se encontró la orden.'; end if;
  if o.actualizado_en is distinct from p_version then
    raise exception 'La OT cambió mientras la editabas. Recarga y revisa antes de guardar.';
  end if;
  if o.estado in ('ENTREGADA','FACTURADA','ANULADA') then raise exception 'La OT ya está cerrada.'; end if;
  select * into u from public.unidades where id=o.unidad_id for update;
  if u.id is not null and u.actualizado_en is distinct from (p_datos->>'unidad_version')::timestamptz then
    raise exception 'Los datos de la unidad cambiaron. Recarga antes de guardar.';
  end if;

  antes := jsonb_build_object('descripcion',o.descripcion,'prioridad',o.prioridad,
    'fecha_entrega_comprometida',o.fecha_entrega_comprometida,
    'codigo_interno',u.codigo_interno,'marca',u.marca,'modelo',u.modelo,
    'cliente',(select razon_social from public.clientes where id=o.cliente_id),
    'cliente_id',o.cliente_id,'cotizacion_pdf_id',o.cotizacion_pdf_id,
    'unidad',coalesce(o.numero_de_unidad,1));
  nuevo_cliente := o.cliente_id;

  if nullif(p_datos->>'cotizacion_nueva_id','') is not null then
    perform public.exigir_permiso('cotizaciones.ver_pdf_comercial');
    select * into c from public.cotizaciones_pdf
     where id=(p_datos->>'cotizacion_nueva_id')::uuid for update;
    if not found or c.estado <> 'APROBADA' then raise exception 'Elige una nueva cotización aprobada.'; end if;
    if c.cliente_id is not distinct from o.cliente_id then raise exception 'La nueva venta debe corresponder a otro cliente.'; end if;
    if c.tipo_carroceria_id is distinct from o.tipo_carroceria_id then raise exception 'La nueva cotización debe ser de la misma carrocería.'; end if;
    if not exists(select 1 from public.clientes where id=c.cliente_id and activo) then raise exception 'El nuevo cliente no está activo.'; end if;
    -- La venta de antes, quieta mientras se cambia: una factura que Contabilidad
    -- registra a la vez no se cuela después de la traba (registrar la factura
    -- toma la venta «for share»).
    if o.cotizacion_pdf_id is not null then
      perform 1 from public.cotizaciones_pdf where id = o.cotizacion_pdf_id for update;
    end if;
    v_traba := public.traba_del_cambio_de_cliente(o.id);
    if v_traba is not null then raise exception '%', v_traba; end if;
    -- La traba dice también la factura de la unidad: Contabilidad la anula primero.
    nuevo_cliente := c.cliente_id;
  end if;

  if u.id is not null and (
    nuevo_cliente is distinct from o.cliente_id
    or coalesce(u.codigo_interno,'') is distinct from btrim(coalesce(p_datos->>'codigo_interno',''))
    or coalesce(u.marca,'') is distinct from btrim(coalesce(p_datos->>'marca',''))
    or coalesce(u.modelo,'') is distinct from btrim(coalesce(p_datos->>'modelo',''))
  ) then
    -- Una OT anulada de la misma unidad no traba el paso a otro comprador: está
    -- congelada con su cliente, y la unidad que se volvió a emitir es la que
    -- avanza en el taller. Sí traba cambiar el código, la marca o el modelo.
    if exists(select 1 from public.ordenes_trabajo t where t.unidad_id=u.id and t.id<>o.id
               and (t.estado <> 'ANULADA'
                    or coalesce(u.codigo_interno,'') is distinct from btrim(coalesce(p_datos->>'codigo_interno',''))
                    or coalesce(u.marca,'') is distinct from btrim(coalesce(p_datos->>'marca',''))
                    or coalesce(u.modelo,'') is distinct from btrim(coalesce(p_datos->>'modelo','')))) then
      raise exception 'La unidad tiene otras OT. No se pueden cambiar sus datos compartidos desde esta orden.';
    end if;
    if exists(select 1 from public.unidades where id<>u.id
      and upper(regexp_replace(btrim(coalesce(codigo_interno,'')), '[^A-Za-z0-9]', '', 'g')) =
          upper(regexp_replace(btrim(coalesce(p_datos->>'codigo_interno','')), '[^A-Za-z0-9]', '', 'g'))
      and nullif(btrim(p_datos->>'codigo_interno'),'') is not null) then
      raise exception 'Ese código interno ya identifica otra unidad.';
    end if;
    -- El disparador del cliente de la unidad reconoce este camino por la marca (20261127183500).
    perform set_config('metalwork.cliente_de_unidad', u.id::text, true);
    update public.unidades set
      codigo_interno=nullif(upper(btrim(p_datos->>'codigo_interno')),''),
      marca=nullif(btrim(p_datos->>'marca'),''), modelo=nullif(btrim(p_datos->>'modelo'),''),
      cliente_id=case when nuevo_cliente is distinct from o.cliente_id then nuevo_cliente else cliente_id end
    where id=u.id;
    perform set_config('metalwork.cliente_de_unidad', '', true);
  end if;

  if c.id is not null then
    -- La venta de antes sigue viva y espera su nueva OT (20261226200000).
    insert into public.ot_ventas_anteriores(orden_id,cliente_id,cotizacion_pdf_id,datos,creado_por,la_venta_sigue)
    values(o.id,o.cliente_id,o.cotizacion_pdf_id,antes,public.usuario_actual(),true);
    -- El disparador de la OT reconoce el traspaso por esta marca (20261127003000).
    perform set_config('metalwork.traspaso_de_ot', o.id::text, true);
  end if;

  update public.ordenes_trabajo set
    descripcion=btrim(p_datos->>'descripcion'),
    prioridad=(p_datos->>'prioridad')::public.prioridad_ot,
    fecha_entrega_comprometida=(p_datos->>'fecha_entrega_comprometida')::date,
    cliente_id=nuevo_cliente,
    cotizacion_pdf_id=coalesce(c.id,o.cotizacion_pdf_id)
  where id=o.id;
  perform set_config('metalwork.traspaso_de_ot', '', true);

  select jsonb_build_object('descripcion',ot.descripcion,'prioridad',ot.prioridad,
    'fecha_entrega_comprometida',ot.fecha_entrega_comprometida,
    'codigo_interno',un.codigo_interno,'marca',un.marca,'modelo',un.modelo,
    'cliente',cl.razon_social,'cliente_id',ot.cliente_id,'cotizacion_pdf_id',ot.cotizacion_pdf_id,
    'unidad',coalesce(ot.numero_de_unidad,1))
    into despues from public.ordenes_trabajo ot
    left join public.unidades un on un.id=ot.unidad_id
    left join public.clientes cl on cl.id=ot.cliente_id where ot.id=o.id;
  if antes=despues then raise exception 'No hay cambios para guardar.'; end if;
  select string_agg(format('%s: %s → %s',k,coalesce(antes->>k,'Sin dato'),coalesce(despues->>k,'Sin dato')),E'\n')
    into detalle from jsonb_object_keys(despues) k
   where antes->k is distinct from despues->k and k not in ('cliente_id','cotizacion_pdf_id');
  perform public.ot_registrar_evento_interna(o.id,'COMENTARIO',
    'Edición de OT. Motivo: '||btrim(p_motivo)||E'\n'||coalesce(detalle,''),
    jsonb_build_object('edicion_ot',true,'antes',antes,'despues',despues,'motivo',btrim(p_motivo)));

  -- El aviso a todas las áreas que trabajan la unidad, y su «Enterado».
  if c.id is not null then
    v_cliente_antes := coalesce(antes->>'cliente', 'sin cliente');
    v_cliente_despues := despues->>'cliente';
    v_fecha := (despues->>'fecha_entrega_comprometida')::date;
    select r.nombre into v_quien
      from public.usuarios us join public.roles r on r.id = us.rol_id
     where us.id = public.usuario_actual();
    v_titulo := format('La OT %s cambió de cliente', o.numero);
    -- La razón social suele terminar en punto («S.A.»): no se le pone otro.
    v_aviso := format('%s cambió la unidad de la OT %s%s de %s a %s Motivo: %s',
                 coalesce(v_quien, 'Administración'), o.numero,
                 case when nullif(despues->>'codigo_interno', '') is not null
                      then format(' (código %s)', despues->>'codigo_interno') else '' end,
                 v_cliente_antes, public.con_punto_final(v_cliente_despues), public.con_punto_final(btrim(p_motivo)))
               || case when v_fecha is distinct from o.fecha_entrega_comprometida
                       then format(' Nueva fecha de entrega: %s.', to_char(v_fecha, 'DD/MM/YYYY')) else '' end
               || case when o.cotizacion_pdf_id is not null
                       then format(' La venta de %s sigue vigente y espera su nueva OT.', v_cliente_antes)
                       else '' end;

    insert into public.ot_cambios_de_cliente(
      orden_id, tipo, cliente_antes_id, cliente_antes, cliente_despues_id, cliente_despues,
      cotizacion_antes_id, cotizacion_despues_id, fecha_entrega_antes, fecha_entrega_despues,
      motivo, aviso, creado_por)
    values (o.id, 'OTRO_COMPRADOR', o.cliente_id, v_cliente_antes, c.cliente_id, v_cliente_despues,
      o.cotizacion_pdf_id, c.id, o.fecha_entrega_comprometida, v_fecha,
      btrim(p_motivo), v_aviso, public.usuario_actual())
    returning id into v_cambio;

    insert into public.ot_cambio_de_cliente_frentes (cambio_id, frente, nombre)
    select distinct on (f.frente) v_cambio, f.frente, f.nombre
      from public.usuarios us
      cross join lateral public.frente_para_alinearse(us.id) f
     where us.activo and us.id <> public.usuario_actual()
       and (f.frente not like 'VENTAS:%'
            or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id in (o.cotizacion_pdf_id, c.id)))
     order by f.frente;

    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select us.id, v_titulo, v_aviso, '/avisos/cambio-de-cliente/' || v_cambio, 'ot_cambios_de_cliente', v_cambio
      from public.usuarios us
     where us.activo and us.id <> public.usuario_actual()
       and exists (select 1 from public.frente_para_alinearse(us.id) f
                    where f.frente not like 'VENTAS:%'
                       or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id in (o.cotizacion_pdf_id, c.id)));

    perform set_config('metalwork.ultimo_cambio_de_cliente', v_cambio::text, true);
  end if;
  return o.id;
end;
$function$;

-- «Cambiar de cliente»: solo la venta nueva, la fecha de entrega y el motivo. Lo
-- demás de la OT se queda como está.
create or replace function public.cambiar_cliente_de_la_ot(
  p_orden uuid, p_version timestamptz, p_cotizacion uuid, p_fecha_entrega date, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  o public.ordenes_trabajo%rowtype;
  u public.unidades%rowtype;
  d public.ot_cambios_de_cliente%rowtype;
begin
  if public.usuario_actual() is null then raise exception 'Inicia sesión.'; end if;
  perform public.exigir_permiso('ordenes.editar');
  perform public.exigir_permiso('cotizaciones.ver_pdf_comercial');
  if p_cotizacion is null then raise exception 'Elige la cotización aprobada del nuevo cliente.'; end if;
  if p_fecha_entrega is null then raise exception 'Pon la fecha de entrega al nuevo cliente.'; end if;
  if not public.puede_ver_orden(p_orden) then raise exception 'No se encontró la orden.'; end if;
  select * into o from public.ordenes_trabajo where id = p_orden for update;
  if not found then raise exception 'No se encontró la orden.'; end if;

  -- La unidad al 90 % recibe avances mientras la ventana está abierta, y cada
  -- uno mueve la versión de la OT: eso no traba el cambio, porque lo demás se lee
  -- aquí. Lo que sí importa es otro cambio de cliente después de abrirla.
  select * into d from public.ot_cambios_de_cliente
   where orden_id = p_orden and creado_en > p_version
   order by creado_en desc limit 1;
  if found then
    if d.creado_por = public.usuario_actual() and d.cotizacion_despues_id = p_cotizacion
       and d.fecha_entrega_despues is not distinct from p_fecha_entrega and d.motivo = btrim(coalesce(p_motivo, '')) then
      return d.id;  -- el mismo envío, con la respuesta perdida: ya quedó la primera vez
    end if;
    raise exception 'La OT % ya cambió de cliente (a %) después de que abriste la pantalla. Recarga y revisa antes de cambiarla otra vez.',
      o.numero, d.cliente_despues;
  end if;
  select * into u from public.unidades where id = o.unidad_id;

  perform set_config('metalwork.ultimo_cambio_de_cliente', '', true);
  perform public.editar_ot_con_historial_base(p_orden, o.actualizado_en, jsonb_build_object(
    'descripcion', o.descripcion,
    'prioridad', o.prioridad::text,
    'fecha_entrega_comprometida', p_fecha_entrega::text,
    'codigo_interno', coalesce(u.codigo_interno, ''),
    'marca', coalesce(u.marca, ''),
    'modelo', coalesce(u.modelo, ''),
    'unidad_version', u.actualizado_en,
    'cotizacion_nueva_id', p_cotizacion::text), p_motivo);
  return nullif(current_setting('metalwork.ultimo_cambio_de_cliente', true), '')::uuid;
end;
$$;

revoke all on function public.cambiar_cliente_de_la_ot(uuid, timestamptz, uuid, date, text) from public, anon;
grant execute on function public.cambiar_cliente_de_la_ot(uuid, timestamptz, uuid, date, text) to authenticated;

-- 4. «Enterado» -------------------------------------------------------------------

create or replace function public.marcar_enterado_del_cambio(p_cambio uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
  v_frente text;
  v_nombre text;
  v_fila public.ot_cambio_de_cliente_frentes%rowtype;
  c public.ot_cambios_de_cliente%rowtype;
begin
  if v_yo is null then raise exception 'Inicia sesión.'; end if;
  select f.frente, f.nombre into v_frente, v_nombre from public.frente_para_alinearse(v_yo) f;
  -- El cambio se toma: si los dos últimos marcan a la vez, el segundo espera y
  -- ve la marca del primero, y quien hizo el cambio recibe su aviso.
  select * into c from public.ot_cambios_de_cliente where id = p_cambio for update;
  if not found then raise exception 'No se encontró el cambio de cliente.'; end if;
  if exists (select 1 from public.ordenes_trabajo where id = c.orden_id and estado = 'ANULADA') then
    raise exception 'La OT de este cambio se anuló: ya no hace falta marcar «Enterado».';
  end if;
  if exists (select 1 from public.ot_cambios_de_cliente d where d.orden_id = c.orden_id and d.creado_en > c.creado_en) then
    raise exception 'La unidad volvió a cambiar de cliente después de este aviso: marca «Enterado» en el cambio vigente.';
  end if;
  select * into v_fila from public.ot_cambio_de_cliente_frentes
   where cambio_id = p_cambio and frente = v_frente for update;
  if v_frente is null or not found then
    raise exception 'Tu puesto no está entre las áreas que se alinean con este cambio.';
  end if;

  -- Lo que es de esta persona se da por leído, lo haya marcado ella u otro de su puesto.
  update public.notificaciones set leida_en = now()
   where usuario_id = v_yo and origen_tabla = 'ot_cambios_de_cliente' and origen_id = p_cambio
     and leida_en is null;

  if v_fila.enterado_en is not null then
    return v_nombre;  -- ya lo marcó alguien de su puesto: queda como estaba
  end if;
  update public.ot_cambio_de_cliente_frentes
     set enterado_por = v_yo, enterado_en = now()
   where id = v_fila.id;

  -- Cuando se alineó el último, quien hizo el cambio se entera.
  if not exists (select 1 from public.ot_cambio_de_cliente_frentes
                  where cambio_id = p_cambio and enterado_en is null) then
    perform public.notificar_a_usuario(
      c.creado_por,
      format('Todas las áreas se alinearon con el cambio de la OT %s',
             (select numero from public.ordenes_trabajo where id = c.orden_id)),
      format('Las áreas marcaron «Enterado»: la unidad ya es de %s para todos.', c.cliente_despues),
      '/avisos/cambio-de-cliente/' || p_cambio, 'ot_cambios_de_cliente', p_cambio, v_yo);
  end if;
  return v_nombre;
end;
$$;

revoke all on function public.marcar_enterado_del_cambio(uuid) from public, anon;
grant execute on function public.marcar_enterado_del_cambio(uuid) to authenticated;

-- 5. Lo que leen las pantallas ----------------------------------------------------

-- Los cambios de una OT, de un código interno o uno solo, con quién se alineó.
-- Sin precio ni forma de pago: solo lo que dice el aviso.
create or replace function public.cambios_de_cliente(p_orden uuid default null, p_codigo text default null, p_cambio uuid default null)
returns table (
  id uuid, tipo text, orden_id uuid, orden_numero text, codigo_interno text,
  cliente_antes text, cliente_despues text, cotizacion_antes text, cotizacion_despues text,
  fecha_entrega_antes date, fecha_entrega_despues date, motivo text, aviso text,
  hecho_por text, hecho_por_puesto text, creado_en timestamptz,
  frentes jsonb, mi_frente text, me_toca boolean, ve_la_ot boolean, pdf_pendiente boolean,
  vigente boolean, vigente_id uuid, ot_anulada boolean)
language plpgsql
stable security definer rows 3
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
  v_mi text;
begin
  if v_yo is null then return; end if;
  if p_orden is null and nullif(btrim(coalesce(p_codigo, '')), '') is null and p_cambio is null then return; end if;
  select f.frente into v_mi from public.frente_para_alinearse(v_yo) f;
  return query
  select c.id, c.tipo, c.orden_id, o.numero::text, un.codigo_interno::text,
         c.cliente_antes, c.cliente_despues, qa.numero::text, qd.numero::text,
         c.fecha_entrega_antes, c.fecha_entrega_despues, c.motivo, c.aviso,
         btrim(us.nombres || ' ' || us.apellidos), r.nombre::text, c.creado_en,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'frente', f.frente, 'nombre', f.nombre,
                     'enterado_en', f.enterado_en,
                     'enterado_por', case when ue.id is not null then btrim(ue.nombres || ' ' || ue.apellidos) end)
                     order by f.enterado_en is not null, f.nombre)
                     from public.ot_cambio_de_cliente_frentes f
                     left join public.usuarios ue on ue.id = f.enterado_por
                    where f.cambio_id = c.id), '[]'::jsonb),
         (select f.nombre from public.ot_cambio_de_cliente_frentes f where f.cambio_id = c.id and f.frente = v_mi),
         -- Le toca solo el cambio vigente: el último de una OT que no se anuló.
         exists (select 1 from public.ot_cambio_de_cliente_frentes f
                  where f.cambio_id = c.id and f.frente = v_mi and f.enterado_en is null)
           and o.estado <> 'ANULADA'
           and not exists (select 1 from public.ot_cambios_de_cliente d
                            where d.orden_id = c.orden_id and d.creado_en > c.creado_en),
         public.puede_ver_orden(c.orden_id),
         -- El PDF de la OT emitida en el sistema todavía dice el cliente de antes.
         c.pdf_adjunto_id is null
           and exists (select 1 from public.ot_emitidas_en_sistema e where e.orden_id = c.orden_id)
           and o.estado <> 'ANULADA'
           and not exists (select 1 from public.ot_cambios_de_cliente d
                            where d.orden_id = c.orden_id and d.creado_en > c.creado_en),
         o.estado <> 'ANULADA'
           and not exists (select 1 from public.ot_cambios_de_cliente d
                            where d.orden_id = c.orden_id and d.creado_en > c.creado_en),
         (select d.id from public.ot_cambios_de_cliente d
           where d.orden_id = c.orden_id order by d.creado_en desc limit 1),
         o.estado = 'ANULADA'
    from public.ot_cambios_de_cliente c
    join public.ordenes_trabajo o on o.id = c.orden_id
    left join public.unidades un on un.id = o.unidad_id
    left join public.cotizaciones_pdf qa on qa.id = c.cotizacion_antes_id
    left join public.cotizaciones_pdf qd on qd.id = c.cotizacion_despues_id
    left join public.usuarios us on us.id = c.creado_por
    left join public.roles r on r.id = us.rol_id
   where (p_cambio is null or c.id = p_cambio)
     and (p_orden is null or c.orden_id = p_orden)
     and (nullif(btrim(coalesce(p_codigo, '')), '') is null
          -- Como lo distingue la unidad: solo letras y números, sin mayúsculas.
          or upper(regexp_replace(btrim(coalesce(un.codigo_interno, '')), '[^A-Za-z0-9]', '', 'g'))
             = upper(regexp_replace(btrim(p_codigo), '[^A-Za-z0-9]', '', 'g')))
     and public.puede_ver_cambio_de_cliente(c.id)
   order by c.creado_en desc;
end;
$$;

revoke all on function public.cambios_de_cliente(uuid, text, uuid) from public, anon;
grant execute on function public.cambios_de_cliente(uuid, text, uuid) to authenticated;

-- Lo que le falta marcar a mi puesto, para «Te toca»: cuántos cambios y el más
-- antiguo, adonde lleva el enlace. Abrir el aviso lo da por leído, y sin esto a
-- quien no marcó «Enterado» no le quedaba nada pendiente.
create or replace function public.cambios_de_cliente_por_enterarme()
returns table (cantidad integer, primero uuid)
language sql
stable security definer rows 1
set search_path to 'public'
as $$
  select count(*)::integer,
         (array_agg(f.cambio_id order by c.creado_en))[1]
    from public.ot_cambio_de_cliente_frentes f
    join public.ot_cambios_de_cliente c on c.id = f.cambio_id
    join public.ordenes_trabajo o on o.id = c.orden_id
    join public.frente_para_alinearse(public.usuario_actual()) m on m.frente = f.frente
   where f.enterado_en is null
     -- Solo el cambio vigente: el último de una OT que no se anuló.
     and o.estado <> 'ANULADA'
     and not exists (select 1 from public.ot_cambios_de_cliente d
                      where d.orden_id = c.orden_id and d.creado_en > c.creado_en);
$$;

revoke all on function public.cambios_de_cliente_por_enterarme() from public, anon;
grant execute on function public.cambios_de_cliente_por_enterarme() to authenticated;

-- 6. El PDF de la OT con el cliente nuevo -------------------------------------------
-- Diseño y la supervisión leen el PDF de la OT en su visor. En la OT emitida en el
-- sistema ese PDF lo arma el sistema con su ficha, y decía el cliente y la fecha de
-- entrega de antes: el cambio saca una versión nueva, con la misma ficha y los
-- mismos accesorios, como «Corregir la ficha» pero también con el taller empezado
-- (es justo el caso de la unidad al 90 %). La aplicación arma el PDF con la OT ya
-- cambiada y esta función lo deja como el que vale. La OT que vino en papel
-- conserva su PDF: es el documento con que se registró.
create or replace function public.pdf_del_cambio_de_cliente(
  p_cambio uuid, p_version smallint, p_ruta_pdf text, p_nombre_pdf text, p_tamano_pdf bigint)
returns smallint
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c          public.ot_cambios_de_cliente%rowtype;
  v_ot       record;
  v_actual   smallint;
  v_adjunto  uuid;
  v_ficha    jsonb;
  v_acc      jsonb;
  v_motivo   text;
  v_huella   text := md5('cambio-de-cliente|' || coalesce(p_cambio::text, ''));
begin
  if public.usuario_actual() is null then raise exception 'Inicia sesión.'; end if;
  perform public.exigir_permiso('ordenes.editar');
  perform public.exigir_permiso('cotizaciones.ver_pdf_comercial');
  select * into c from public.ot_cambios_de_cliente where id = p_cambio;
  if not found then raise exception 'No se encontró el cambio de cliente.'; end if;

  -- La OT se toma, como en «Corregir la ficha»: dos versiones a la vez no se pisan.
  select o.id, o.numero, o.estado::text as estado into v_ot
    from public.ordenes_trabajo o where o.id = c.orden_id for update;
  if not exists (select 1 from public.ot_emitidas_en_sistema where orden_id = c.orden_id) then
    raise exception 'La OT % vino en papel: su PDF es el documento con que se registró y no se rehace.', v_ot.numero
      using errcode = 'check_violation';
  end if;
  if v_ot.estado = 'ANULADA' then
    raise exception 'La OT % está anulada: su PDF ya no cambia.', v_ot.numero using errcode = 'check_violation';
  end if;
  perform 1 from public.ot_cambios_de_cliente where id = p_cambio for update;
  select * into c from public.ot_cambios_de_cliente where id = p_cambio;

  -- El mismo envío otra vez (la respuesta se perdió): la versión ya es la de este cambio.
  if c.pdf_adjunto_id is not null then
    if exists (select 1 from public.ot_ficha_correcciones f
                where f.orden_id = c.orden_id and f.version = p_version and f.huella = v_huella) then
      raise exception 'El PDF de la OT % con el cliente nuevo ya quedó guardado la primera vez que lo enviaste.', v_ot.numero
        using errcode = 'unique_violation';
    end if;
    raise exception 'El PDF de la OT % ya se rehízo con el cliente nuevo.', v_ot.numero using errcode = 'unique_violation';
  end if;
  if exists (select 1 from public.ot_cambios_de_cliente d where d.orden_id = c.orden_id and d.creado_en > c.creado_en) then
    raise exception 'La OT % cambió de cliente otra vez después: su PDF sale con el último cambio.', v_ot.numero
      using errcode = 'serialization_failure';
  end if;
  select coalesce(max(f.version), 1) into v_actual from public.ot_ficha_correcciones f where f.orden_id = c.orden_id;
  if p_version is distinct from (v_actual + 1)::smallint then
    raise exception 'Mientras se armaba el PDF, la ficha de la OT % pasó a la versión %: vuelve a intentar.', v_ot.numero, v_actual
      using errcode = 'serialization_failure';
  end if;
  if p_ruta_pdf is null or p_ruta_pdf not like 'ot/' || c.orden_id || '/%'
     or not exists (select 1 from storage.objects s
                     where s.bucket_id = 'adjuntos-ot' and s.name = p_ruta_pdf and s.owner_id = (auth.uid())::text) then
    raise exception 'El PDF con el cliente nuevo no llegó en su sitio: vuelve a intentar.' using errcode = 'check_violation';
  end if;

  -- La ficha y los accesorios no cambian: la versión guarda los mismos como «antes».
  select coalesce(jsonb_agg(jsonb_build_object('seccion', f.seccion, 'etiqueta', f.etiqueta, 'detalle', f.detalle)
                            order by f.orden_seccion, f.orden_linea), '[]'::jsonb)
    into v_ficha from public.ot_ficha_tecnica f where f.orden_id = c.orden_id;
  select coalesce(jsonb_agg(jsonb_build_object('descripcion', a.descripcion, 'cantidad', a.cantidad, 'unidad', a.unidad,
                                               'incluye', a.incluye_el_accesorio) order by a.orden), '[]'::jsonb)
    into v_acc from public.ot_accesorios a where a.orden_id = c.orden_id;

  perform set_config('mw.ficha_de_la_ot', c.orden_id::text, true);
  insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
  values (c.orden_id, 'ORDEN', coalesce(nullif(btrim(p_nombre_pdf), ''), 'orden.pdf'), p_ruta_pdf, 'application/pdf',
          p_tamano_pdf, public.usuario_actual())
  returning id into v_adjunto;
  perform set_config('mw.ficha_de_la_ot', '', true);

  v_motivo := left(format('Cambio de cliente: de %s a %s. %s', c.cliente_antes, c.cliente_despues,
                          public.con_punto_final(btrim(c.motivo))), 500);
  insert into public.ot_ficha_correcciones (orden_id, version, motivo, ficha_anterior, accesorios_anteriores, adjunto_id, corregida_por, huella)
  values (c.orden_id, p_version, v_motivo, v_ficha, v_acc, v_adjunto, public.usuario_actual(), v_huella);
  update public.ot_cambios_de_cliente set pdf_adjunto_id = v_adjunto where id = p_cambio;

  perform public.ot_registrar_evento_interna(c.orden_id, 'DOCUMENTO',
    format('PDF de la OT rehecho con el cliente nuevo (versión %s): %s.', p_version, c.cliente_despues),
    jsonb_build_object('version', p_version, 'adjunto_id', v_adjunto, 'cambio_id', p_cambio), null, public.usuario_actual());
  return p_version;
end;
$$;

revoke all on function public.pdf_del_cambio_de_cliente(uuid, smallint, text, text, bigint) from public, anon;
grant execute on function public.pdf_del_cambio_de_cliente(uuid, smallint, text, text, bigint) to authenticated;

comment on function public.pdf_del_cambio_de_cliente(uuid, smallint, text, text, bigint) is
  'Deja como vigente el PDF de la OT emitida en el sistema rehecho con el cliente nuevo de un cambio de cliente: versión nueva de su ficha, sin cambiar la ficha (migración 20261226200000).';

-- 7. Los avisos que mandaban al botón de antes --------------------------------------
-- «Editar OT / cambiar cliente» ahora es «Editar OT», que ya no cambia el cliente,
-- y «Cambiar de cliente». Las funciones que lo nombraban en su mensaje se rehacen
-- con su propio texto de hoy, cambiando solo ese nombre: así no se pisa nada que
-- producción haya cambiado en ellas. Son cinco (en la base del banco):
-- enganchar_ot_a_su_cotizacion, fn_cotizacion_con_ot_conserva_su_cliente,
-- fn_ot_a_otra_venta_toma_la_unidad_libre, fn_ot_cliente_cambia_solo_por_su_camino
-- y fn_unidad_con_ot_conserva_su_cliente. Su texto final no está en el
-- repositorio: una guarda md5 que las redefina después tiene que aceptar el texto
-- de antes y el de después de este reemplazo.
do $$
declare
  f record;
  v_def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosrc like '%«Editar OT / cambiar cliente»%'
  loop
    v_def := pg_get_functiondef(f.oid);
    v_def := replace(v_def, 'con «Editar OT / cambiar cliente», pasándola a', 'con «Cambiar de cliente» en la OT, que la pasa a');
    v_def := replace(v_def, '«Editar OT / cambiar cliente»', '«Cambiar de cliente» en la OT');
    execute v_def;
  end loop;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prosrc like '%Editar OT / cambiar cliente%') then
    raise exception 'Quedó una función que nombra «Editar OT / cambiar cliente».';
  end if;
end $$;

