-- =============================================================================
-- EL HISTÓRICO DE CADA CLIENTE, SU CLASIFICACIÓN Y LA BÚSQUEDA DE VEHÍCULOS
-- -----------------------------------------------------------------------------
-- Entrega 8 de las observaciones de Administración (2026-12-10):
--   · Pedido 35, Vehículos: «Un buscador según cliente, que detalle, ruc DNI u
--     otro, placa, tipo de unidad, razón de ingreso o salida, […] fecha año,
--     mes semana, día. Reporte en Excel y PDF.»
--   · Pedido 37, Clientes: «Reporte de histórico por cliente cuantas unidades
--     tiene en fabricación, cuantas tuvo, etc. Fecha de primer vínculo
--     comercial y fecha de última compra.»
--   · Pedido 38, Clientes: «Clasificación: cliente frecuente – ocasional o
--     potencial.»
--
-- La clasificación se calcula sola (decisión D5 del plan, aprobada por
-- StudioGRCI con las recomendaciones el 2026-12-10):
--   · FRECUENTE: 3 o más unidades compradas en los últimos 12 meses;
--   · OCASIONAL: alguna unidad comprada, menos que eso en esos meses;
--   · POTENCIAL: tiene cotización y ninguna unidad comprada;
--   · SIN_MOVIMIENTO: ni cotización ni OT todavía.
-- «Unidad comprada» es una OT —una unidad que entró a trabajarse— que no está
-- anulada ni en borrador y no es de garantía (la garantía no se cobra); la
-- pantalla las llama así, «unidades (OT)», para que no se confundan con los
-- vehículos registrados del cliente. Los dos números de la regla (3 y 12) los
-- cambian Gerencia y Administración (`clientes.clasificacion`).
--
-- El histórico solo da cuentas y fechas, sin montos, a quien ve los clientes
-- (`clientes.ver`), y cuenta solo lo que ese puesto puede ver:
--   · las OT, con `ordenes.ver` o `cotizaciones.ver_pdf_comercial`, como la
--     ficha del cliente desde la 20261126452000 (DKS: la OT, su estado y su
--     fecha solo los ve quien ve OT). Supervisión general ve los clientes y no
--     las OT: el histórico le sale en cero y la pantalla no se lo muestra;
--   · las cotizaciones, las que la política de `cotizaciones_pdf` le deja ver:
--     Diseño o Contabilidad tienen `clientes.ver` y ninguna o solo las
--     aprobadas, y por aquí habrían sabido cuántas tiene cada cliente.
-- (Auditorías del 2026-12-12.)
--
-- La búsqueda de vehículos necesita el cliente de cada ingreso con su RUC o
-- DNI, que Requerimientos —quien registra el ingreso— no lee en la tabla de
-- clientes. `vehiculos_de_quien` se lo da solo para los ingresos que ya ve
-- (con `vehiculos.ver` o `vehiculos.registrar`), sin el resto de la ficha.
-- =============================================================================

-- 1. El permiso de la regla ------------------------------------------------------------------------

insert into public.permisos (codigo, modulo, descripcion) values
  ('clientes.clasificacion', 'Clientes', 'Cambiar cuántas unidades y en cuántos meses hacen a un cliente frecuente')
on conflict (codigo) do update set descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'clientes.clasificacion' from public.roles r where r.codigo in ('GERENTE', 'ADMINISTRACION')
on conflict do nothing;

-- 2. La regla de la clasificación: una sola fila ---------------------------------------------------

create table if not exists public.clientes_regla_clasificacion (
  id               uuid primary key default gen_random_uuid(),
  -- La auditoría guarda el id de la fila: va un uuid, y la fila única la cuida «unica».
  unica            boolean not null default true unique check (unica),
  umbral_frecuente smallint not null default 3 check (umbral_frecuente between 2 and 50),
  meses            smallint not null default 12 check (meses between 1 and 60),
  actualizado_por  uuid references public.usuarios(id) on delete restrict,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);
comment on table public.clientes_regla_clasificacion is
  'Cuántas unidades compradas (umbral_frecuente) en cuántos meses hacen a un cliente frecuente. Una sola fila; la cambia clientes.clasificacion con guardar_regla_clasificacion_clientes.';

insert into public.clientes_regla_clasificacion (unica) values (true) on conflict (unica) do nothing;

alter table public.clientes_regla_clasificacion enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'clientes_regla_clasificacion' and policyname = 'ver_regla_clasificacion') then
    create policy ver_regla_clasificacion on public.clientes_regla_clasificacion
      for select to authenticated
      using ((select public.es_admin()) or (select public.tiene_permiso('clientes.ver')));
  end if;
end $$;
-- Se cambia solo con la función, que lleva quién y cuándo.
revoke all on public.clientes_regla_clasificacion from public, anon, authenticated;
grant select on public.clientes_regla_clasificacion to authenticated;

select public.activar_timestamps('clientes_regla_clasificacion');
select public.activar_auditoria('clientes_regla_clasificacion');
select public.activar_registro_de_prueba('clientes_regla_clasificacion');

create or replace function public.guardar_regla_clasificacion_clientes(p_umbral smallint, p_meses smallint)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('clientes.clasificacion');
  if p_umbral is null or p_umbral not between 2 and 50 then
    raise exception 'Un cliente frecuente compra entre 2 y 50 unidades en el periodo.' using errcode = 'check_violation';
  end if;
  if p_meses is null or p_meses not between 1 and 60 then
    raise exception 'El periodo de la clasificación va de 1 a 60 meses.' using errcode = 'check_violation';
  end if;
  update public.clientes_regla_clasificacion
     set umbral_frecuente = p_umbral, meses = p_meses, actualizado_por = public.usuario_actual()
   where unica;
  -- Sin la fila, la pantalla diría «guardado» sin haber guardado nada.
  if not found then
    raise exception 'No se encontró la regla de la clasificación: avisa a quien administra el sistema.' using errcode = 'no_data_found';
  end if;
end;
$$;
revoke all on function public.guardar_regla_clasificacion_clientes(smallint, smallint) from public, anon;
grant execute on function public.guardar_regla_clasificacion_clientes(smallint, smallint) to authenticated;

-- 3. El histórico de cada cliente ------------------------------------------------------------------

-- p_clientes: solo esos (los de una página de la lista, o la ficha de uno). Sin él, todos: la
-- aplicación los lee de mil en mil, ordenados por cliente_id.
create or replace function public.clientes_historial(p_desde date default null, p_hasta date default null, p_clientes uuid[] default null)
returns table (
  cliente_id               uuid,
  unidades_en_fabricacion  integer,
  unidades_entregadas      integer,
  unidades_total           integer,
  unidades_en_el_periodo   integer,
  unidades_recientes       integer,
  garantias                integer,
  cotizaciones             integer,
  primer_vinculo           date,
  ultima_compra            date,
  clasificacion            text
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_umbral smallint;
  v_meses  smallint;
begin
  if not (public.es_admin() or public.tiene_permiso('clientes.ver')) then
    raise exception 'No tienes permiso para ver los clientes.' using errcode = 'insufficient_privilege';
  end if;
  select r.umbral_frecuente, r.meses into v_umbral, v_meses from public.clientes_regla_clasificacion r where r.unica;
  v_umbral := coalesce(v_umbral, 3);
  v_meses := coalesce(v_meses, 12);

  return query
  with ot as (
    select o.cliente_id,
           o.estado::text as estado,
           o.tipo_trabajo::text as tipo,
           coalesce(o.fecha_registro, (o.creado_en at time zone 'America/Lima')::date) as dia
      from public.ordenes_trabajo o
     where o.cliente_id is not null
       and (p_clientes is null or o.cliente_id = any (p_clientes))
       and o.estado not in ('ANULADA', 'BORRADOR')
       -- Las OT, solo para quien las ve (la misma condición que unidades_del_cliente_con_su_entrega).
       and (public.es_admin() or public.tiene_permiso('ordenes.ver') or public.tiene_permiso('cotizaciones.ver_pdf_comercial'))
  ), compras as (
    select ot.cliente_id,
           count(*) filter (where ot.estado in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'PAUSADA', 'CONTROL_CALIDAD', 'TERMINADA'))::int as en_fabricacion,
           count(*) filter (where ot.estado in ('ENTREGADA', 'FACTURADA'))::int as entregadas,
           count(*)::int as total,
           count(*) filter (where (p_desde is null or ot.dia >= p_desde) and (p_hasta is null or ot.dia <= p_hasta))::int as en_el_periodo,
           count(*) filter (where ot.dia > (now() at time zone 'America/Lima')::date - make_interval(months => v_meses))::int as recientes,
           min(ot.dia) as primera,
           max(ot.dia) as ultima
      from ot
     where ot.tipo <> 'GARANTIA'
     group by ot.cliente_id
  ), gar as (
    select ot.cliente_id, count(*)::int as n from ot where ot.tipo = 'GARANTIA' group by ot.cliente_id
  ), cot as (
    select c.cliente_id, count(*)::int as n, min((c.creado_en at time zone 'America/Lima')::date) as primera
      from public.cotizaciones_pdf c
     where c.cliente_id is not null and c.estado::text <> 'ANULADA'
       and (p_clientes is null or c.cliente_id = any (p_clientes))
       -- La misma condición que la política ver_cotizaciones_pdf: solo las que quien pregunta ve.
       and (public.es_admin()
            or public.tiene_permiso('cotizaciones.ver_pdf_comercial')
            or (public.tiene_permiso('tesoreria.ver_documentos')
                and exists (select 1 from public.cotizaciones_pdf_liberaciones_tesoreria l where l.cotizacion_pdf_id = c.id))
            or (public.tiene_permiso('cotizaciones.ver_aprobadas') and public.cotizacion_fue_aprobada(c.id)))
     group by c.cliente_id
  )
  select cl.id,
         coalesce(co.en_fabricacion, 0),
         coalesce(co.entregadas, 0),
         coalesce(co.total, 0),
         coalesce(co.en_el_periodo, 0),
         coalesce(co.recientes, 0),
         coalesce(g.n, 0),
         coalesce(ct.n, 0),
         nullif(least(coalesce(co.primera, 'infinity'::date), coalesce(ct.primera, 'infinity'::date)), 'infinity'::date),
         co.ultima,
         case
           -- Sin ver OT no hay con qué clasificar: «sin movimiento» afirmaría algo falso.
           when not (public.es_admin() or public.tiene_permiso('ordenes.ver') or public.tiene_permiso('cotizaciones.ver_pdf_comercial')) then null
           when coalesce(co.recientes, 0) >= v_umbral then 'FRECUENTE'
           when coalesce(co.total, 0) > 0 then 'OCASIONAL'
           when coalesce(ct.n, 0) > 0 then 'POTENCIAL'
           else 'SIN_MOVIMIENTO'
         end
    from public.clientes cl
    left join compras co on co.cliente_id = cl.id
    left join gar g on g.cliente_id = cl.id
    left join cot ct on ct.cliente_id = cl.id
   where p_clientes is null or cl.id = any (p_clientes);
end;
$$;
comment on function public.clientes_historial(date, date, uuid[]) is
  'Por cliente (o solo los de p_clientes): unidades (OT) en fabricación, entregadas y en total (OT que no están anuladas, en borrador ni son de garantía), las del periodo, las de los últimos meses de la regla, garantías, cotizaciones que quien pregunta puede ver, primer vínculo, última compra y su clasificación. Sin montos. Con clientes.ver; las OT cuentan solo con ordenes.ver o cotizaciones.ver_pdf_comercial, y sin ellos la clasificación sale vacía.';
revoke all on function public.clientes_historial(date, date, uuid[]) from public, anon;
grant execute on function public.clientes_historial(date, date, uuid[]) to authenticated;

-- 4. El cliente de cada ingreso de vehículo --------------------------------------------------------

create or replace function public.vehiculos_de_quien(p_ids uuid[])
returns table (registro_id uuid, cliente text, tipo_documento text, documento text, orden_numero text, tipo_vehiculo text)
language plpgsql
stable
security definer
set search_path to 'public'
rows 300
as $$
begin
  if not (public.es_admin() or public.tiene_permiso('vehiculos.ver') or public.tiene_permiso('vehiculos.registrar')) then
    raise exception 'No tienes permiso para ver el ingreso de vehículos.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(cardinality(p_ids), 0) > 2000 then
    raise exception 'Son demasiados ingresos a la vez: elige un periodo más corto.' using errcode = 'program_limit_exceeded';
  end if;
  return query
  select v.id,
         cl.razon_social,
         cl.tipo_documento::text,
         cl.numero_documento,
         -- El número de la OT, a quien ve OT o registra el ingreso (que ya la elige al entrar).
         case when public.es_admin() or public.tiene_permiso('ordenes.ver') or public.tiene_permiso('cotizaciones.ver_pdf_comercial')
                   or public.tiene_permiso('vehiculos.registrar') then o.numero end,
         coalesce(u.tipo_vehiculo::text, uo.tipo_vehiculo::text)
    from public.registro_vehiculos v
    left join public.unidades u on u.id = v.unidad_id
    left join public.ordenes_trabajo o on o.id = v.orden_id
    left join public.unidades uo on uo.id = o.unidad_id
    left join public.clientes cl on cl.id = coalesce(u.cliente_id, o.cliente_id, uo.cliente_id)
   where v.id = any (p_ids);
end;
$$;
comment on function public.vehiculos_de_quien(uuid[]) is
  'El cliente (razón social y RUC o DNI), la OT y el tipo de vehículo de cada ingreso que pide quien ve el registro de vehículos. Para buscarlos y para su reporte (pedido 35 de Administración). El número de la OT, solo a quien ve OT o registra el ingreso; a los demás, vacío.';
revoke all on function public.vehiculos_de_quien(uuid[]) from public, anon;
grant execute on function public.vehiculos_de_quien(uuid[]) to authenticated;
