-- La ficha técnica de la unidad la ven también quienes la usan
-- ----------------------------------------------------------------------------
-- Diseño adjunta a la OT las medidas generales y las vistas de la unidad
-- (migración 20261203200000) «para que puedan crear logos y hacer trámites»
-- (observación de Diseño del 2026-12-02). Pero quien hace los trámites y quien
-- pinta los logos no abre la OT: el Tramitador no tiene `ordenes.ver`, y los
-- supervisores de área trabajan por código interno. La ficha se adjuntaba y no
-- le llegaba a nadie de los dos.
--
-- StudioGRCI lo decidió el 2026-12-03: la ven, en solo lectura, el Tramitador y
-- los supervisores de Acabados y de Producción. Solo la ficha: ni el PDF de la
-- OT ni nada más de la orden.
--
--   1. `puede_ver_ficha_tecnica()`: quién ve la ficha. Los que ya la veían por
--      abrir la OT (`ordenes.ver`), el Tramitador (`tramites.gestionar`) y el
--      supervisor de Acabados o de Producción (`codigos_internos.area` con su
--      área, como `puede_ver_dxf`). El de Maestranza no.
--   2. Una política más de lectura en `ot_adjuntos`, solo para las filas de la
--      ficha (`tipo = 'FICHA_VEHICULO'`). La de siempre (`ver_ot_adjuntos`) no
--      se toca: el PDF de la orden y los demás adjuntos siguen pidiendo ver la
--      OT. El archivo en Storage sigue a la fila (`mw_leer_adjuntos_ot` deja
--      leer el que nombra una fila que la persona ve), así que no hace falta
--      otra política allá.
--   3. `ficha_tecnica_de_unidades(unidades, códigos)`: los archivos de la ficha
--      de cada unidad, por parte. El Tramitador y el supervisor no leen
--      `ordenes_trabajo`, así que no pueden ir de la unidad o del código a su
--      OT: lo hace la función, sin devolver nada de la orden. Da la ficha de
--      una sola OT, la misma que cuenta «Lo que Diseño entrega»: la no anulada
--      con más partes, y entre iguales la que se completó primero.
--
-- No crea permisos ni toca quién adjunta o quita: eso sigue siendo de Diseño.
-- Idempotente.

-- ============================================================================
-- 1. Quién ve la ficha técnica
-- ============================================================================
create or replace function public.puede_ver_ficha_tecnica()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    public.usuario_actual() is not null and public.es_usuario_activo()
    and (
      public.es_admin()
      -- Quien abre la OT ya la veía entre sus archivos.
      or public.tiene_permiso('ordenes.ver')
      -- El Tramitador: las medidas van en los trámites de la unidad.
      or public.tiene_permiso('tramites.gestionar')
      -- Acabados pinta los logos y Producción arma sobre esas medidas.
      or (public.tiene_permiso('codigos_internos.area')
          and (public.puede_hoja_de_area((select a.id from public.areas a where a.codigo = 'ACB'))
               or public.puede_hoja_de_area((select a.id from public.areas a where a.codigo = 'PRD'))))
    ),
    false);
$$;

revoke all on function public.puede_ver_ficha_tecnica() from public, anon;
grant execute on function public.puede_ver_ficha_tecnica() to authenticated, service_role;

comment on function public.puede_ver_ficha_tecnica() is
  'Quién ve la ficha técnica de la unidad (medidas generales y vistas): quien abre la OT, el Tramitador y los supervisores de Acabados y de Producción. Migración 20261203300000.';

-- ============================================================================
-- 2. Las filas de la ficha, y con ellas su archivo
-- ============================================================================
drop policy if exists ver_ficha_tecnica_ot_adjuntos on public.ot_adjuntos;
create policy ver_ficha_tecnica_ot_adjuntos on public.ot_adjuntos
  for select to authenticated
  using (tipo = 'FICHA_VEHICULO' and (select public.puede_ver_ficha_tecnica()));

comment on policy ver_ficha_tecnica_ot_adjuntos on public.ot_adjuntos is
  'La ficha técnica de la unidad la leen también el Tramitador y los supervisores de Acabados y de Producción, que no abren la OT. Solo esas filas: el PDF de la orden sigue en ver_ot_adjuntos.';

-- ============================================================================
-- 3. La ficha de cada unidad, sin pasar por la orden
-- ============================================================================
create or replace function public.ficha_tecnica_de_unidades(p_unidades uuid[] default null, p_codigos text[] default null)
returns table (
  id uuid,
  unidad_id uuid,
  codigo text,
  parte text,
  nombre_archivo text,
  tamano_bytes bigint,
  creado_en timestamptz
)
language plpgsql
stable
security definer
rows 20
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not public.puede_ver_ficha_tecnica() then
    return;
  end if;
  return query
  with pedidas as (
    select u.id as unidad_id, public.normalizar_codigo_interno(u.codigo_interno) as codigo
      from public.unidades u
     where (p_unidades is not null and u.id = any (p_unidades))
        or (p_codigos is not null
            and public.normalizar_codigo_interno(u.codigo_interno) in (select public.normalizar_codigo_interno(c) from unnest(p_codigos) c))
  ),
  -- Cada OT no anulada de la unidad que tiene algo de la ficha, con desde cuándo está cada parte.
  por_ot as (
    select pe.unidad_id, pe.codigo, o.id as orden_id, o.creado_en as ot_en,
           min(a.creado_en) filter (where a.parte = 'MEDIDAS') as medidas_en,
           min(a.creado_en) filter (where a.parte = 'VISTAS') as vistas_en
      from pedidas pe
      join public.ordenes_trabajo o on o.unidad_id = pe.unidad_id and o.estado <> 'ANULADA'
      join public.ot_adjuntos a on a.orden_id = o.id and a.tipo = 'FICHA_VEHICULO'
     group by pe.unidad_id, pe.codigo, o.id, o.creado_en
  ),
  -- Una sola por unidad, con el mismo orden que `lo_que_debe_diseno`: las partes de dos OT no se suman.
  elegida as (
    select distinct on (x.unidad_id) x.unidad_id, x.codigo, x.orden_id
      from por_ot x
     order by x.unidad_id,
              (x.medidas_en is not null)::int + (x.vistas_en is not null)::int desc,
              case when x.medidas_en is not null and x.vistas_en is not null then greatest(x.medidas_en, x.vistas_en) end asc nulls last,
              x.ot_en desc, x.orden_id
  )
  select a.id, e.unidad_id, e.codigo, a.parte, a.nombre_archivo, a.tamano_bytes, a.creado_en
    from elegida e
    join public.ot_adjuntos a on a.orden_id = e.orden_id and a.tipo = 'FICHA_VEHICULO'
   order by e.unidad_id, a.parte, a.creado_en desc, a.id;
end;
$$;

revoke all on function public.ficha_tecnica_de_unidades(uuid[], text[]) from public, anon;
grant execute on function public.ficha_tecnica_de_unidades(uuid[], text[]) to authenticated, service_role;

comment on function public.ficha_tecnica_de_unidades(uuid[], text[]) is
  'Los archivos de la ficha técnica (medidas generales y vistas) de cada unidad, por su id o por su código interno, para quien no abre la OT: el Tramitador y los supervisores de Acabados y de Producción. No devuelve nada de la orden. Migración 20261203300000.';
