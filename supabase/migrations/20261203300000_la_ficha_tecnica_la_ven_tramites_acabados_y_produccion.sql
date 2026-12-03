-- La ficha técnica de la unidad la ven también quienes la usan
-- ----------------------------------------------------------------------------
-- Diseño adjunta a la OT las medidas generales y las vistas de la unidad
-- (migración 20261203200000) «para que puedan crear logos y hacer trámites»
-- (observación de Diseño del 2026-12-02). Pero quien hace los trámites y quien
-- pinta los logos no abre la OT: el Tramitador no tiene `ordenes.ver`, y los
-- supervisores de área trabajan por código interno. La ficha se adjuntaba y no
-- le llegaba a nadie de los dos.
--
-- Mientras esto se preparaba, la Supervisión de área volvió a consultar la OT
-- (migración 20261202100000, a pedido del puesto de Producción): con eso los
-- tres supervisores, también el de Maestranza, ya ven la ficha entre los
-- archivos de la orden. Lo de aquí no depende de esa consulta, que ya se quitó
-- una vez (2026-10-15): si se vuelve a quitar, Acabados y Producción conservan
-- la ficha por su área, y el Tramitador y la Gerencia de Producción, que nunca
-- abrieron la OT, la ven por lo suyo.
--
-- StudioGRCI lo decidió el 2026-12-03: la ven, en solo lectura, el Tramitador y
-- los supervisores de Acabados y de Producción; y, preguntado el mismo día si
-- «producción» era también su gerencia, respondió «Sí, también la Gerencia»: la
-- Gerencia de Producción. Solo la ficha: ni el PDF de la OT ni nada más de la
-- orden.
--
--   0. El permiso `diseno.ver_ficha_tecnica`, de solo consulta, para la
--      Gerencia de Producción. Sigue cada código en «Seguimiento por código»
--      con `codigos_internos.seguimiento`, pero ese permiso lo tienen también
--      Almacén y la Supervisión general, a quienes nadie les dio la ficha: por
--      eso va uno propio, como `diseno.ver_dxf` con los DXF.
--   1. `puede_ver_ficha_tecnica()`: quién ve la ficha. Los que ya la veían por
--      abrir la OT (`ordenes.ver`), el Tramitador (`tramites.gestionar`), el
--      supervisor de Acabados o de Producción (`codigos_internos.area` con su
--      área, como `puede_ver_dxf`) y quien tiene `diseno.ver_ficha_tecnica`.
--      El supervisor de Maestranza la ve hoy solo porque consulta la OT: por
--      su área no se le dio.
--   2. Una política más de lectura en `ot_adjuntos`, solo para las filas de la
--      ficha (`tipo = 'FICHA_VEHICULO'`) de una OT que no está anulada
--      (`puede_ver_ficha_de_orden`: el Tramitador y la Gerencia de Producción
--      no leen `ordenes_trabajo`, y la política no puede mirar el estado de la
--      OT por ellos). La de siempre
--      (`ver_ot_adjuntos`) no se toca: el PDF de la orden y los demás adjuntos
--      siguen pidiendo ver la OT. El archivo en Storage sigue a la fila
--      (`mw_leer_adjuntos_ot` deja leer el que nombra una fila que la persona
--      ve), así que no hace falta otra política allá. La fila trae el id de la
--      orden y de quien la subió, pero nada de la orden: la OT sigue sin leerse.
--   3. `ficha_tecnica_de_unidades(unidades, códigos, orden)`: los archivos de
--      la ficha de cada unidad, por parte. Quien no lee `ordenes_trabajo` no
--      puede ir de la unidad o del código a su OT: lo hace la función, sin
--      devolver nada de la orden. Da la ficha de
--      una sola OT no anulada, porque las partes de dos OT no se suman:
--        * si se pide una orden (el trámite nace de una OT) y esa OT tiene
--          ficha, la suya: son las medidas de ese trabajo;
--        * si no, la que tiene más partes, como cuenta «Lo que Diseño
--          entrega», y entre iguales la de la OT más nueva: para consultar
--          valen las medidas del último trabajo, no las del primero.
--      `de_la_orden` dice si la ficha es de la orden pedida, para que la
--      pantalla avise cuando es de otra OT de la misma unidad.
--
-- No toca quién adjunta o quita: eso sigue siendo de Diseño. Idempotente.

-- ============================================================================
-- 0. El permiso de solo consulta, y a quién se le da
-- ============================================================================
insert into public.permisos (codigo, modulo, descripcion) values
  ('diseno.ver_ficha_tecnica', 'Diseño',
   'Consultar, sin adjuntar ni quitar, la ficha técnica de la unidad: las medidas generales y las vistas que Diseño adjunta a la OT')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'diseno.ver_ficha_tecnica'
  from public.roles r
 where r.codigo = 'GERENTE_PRODUCCION'
on conflict do nothing;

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
      -- La Gerencia de Producción, que sigue cada código sin abrir la OT.
      or public.tiene_permiso('diseno.ver_ficha_tecnica')
    ),
    false);
$$;

revoke all on function public.puede_ver_ficha_tecnica() from public, anon;
grant execute on function public.puede_ver_ficha_tecnica() to authenticated, service_role;

comment on function public.puede_ver_ficha_tecnica() is
  'Quién ve la ficha técnica de la unidad (medidas generales y vistas): quien abre la OT, el Tramitador, los supervisores de Acabados y de Producción y quien tiene diseno.ver_ficha_tecnica (la Gerencia de Producción). Migración 20261203300000.';

-- ============================================================================
-- 2. Las filas de la ficha, y con ellas su archivo
-- ============================================================================
-- La ficha de una OT anulada no se consulta: quien no abre la OT no puede saber
-- que se anuló, así que lo mira esta función por él. Pide el mismo permiso, para
-- no decirle a cualquiera si una orden existe.
create or replace function public.puede_ver_ficha_de_orden(p_orden uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.puede_ver_ficha_tecnica()
     and exists (select 1 from public.ordenes_trabajo o where o.id = p_orden and o.estado <> 'ANULADA');
$$;

revoke all on function public.puede_ver_ficha_de_orden(uuid) from public, anon;
grant execute on function public.puede_ver_ficha_de_orden(uuid) to authenticated, service_role;

comment on function public.puede_ver_ficha_de_orden(uuid) is
  'Si quien pregunta ve la ficha técnica y la OT no está anulada. La usa la política ver_ficha_tecnica_ot_adjuntos. Migración 20261203300000.';

-- Sin `drop policy`: se crea si falta y, si ya está, se deja con la regla de ahora.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ot_adjuntos' and policyname = 'ver_ficha_tecnica_ot_adjuntos') then
    create policy ver_ficha_tecnica_ot_adjuntos on public.ot_adjuntos
      for select to authenticated
      using (tipo = 'FICHA_VEHICULO' and (select public.puede_ver_ficha_tecnica()) and public.puede_ver_ficha_de_orden(orden_id));
  else
    alter policy ver_ficha_tecnica_ot_adjuntos on public.ot_adjuntos
      to authenticated
      using (tipo = 'FICHA_VEHICULO' and (select public.puede_ver_ficha_tecnica()) and public.puede_ver_ficha_de_orden(orden_id));
  end if;
end $$;

comment on policy ver_ficha_tecnica_ot_adjuntos on public.ot_adjuntos is
  'La ficha técnica de la unidad la leen también el Tramitador y la Gerencia de Producción, que no abren la OT, y los supervisores de Acabados y de Producción por su área, consulten o no la OT. Solo esas filas y solo de una OT que no está anulada: el PDF de la orden sigue en ver_ot_adjuntos.';

-- ============================================================================
-- 3. La ficha de cada unidad, sin pasar por la orden
-- ============================================================================
create or replace function public.ficha_tecnica_de_unidades(p_unidades uuid[] default null, p_codigos text[] default null, p_orden uuid default null)
returns table (
  id uuid,
  unidad_id uuid,
  codigo text,
  parte text,
  nombre_archivo text,
  tamano_bytes bigint,
  creado_en timestamptz,
  de_la_orden boolean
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
  -- Una sola por unidad: las partes de dos OT no se suman. Primero la orden
  -- pedida, si tiene ficha; después la que tiene más partes, como cuenta
  -- `lo_que_debe_diseno`; entre iguales, la de la OT más nueva.
  elegida as (
    select distinct on (x.unidad_id) x.unidad_id, x.codigo, x.orden_id
      from por_ot x
     order by x.unidad_id,
              (p_orden is not null and x.orden_id = p_orden) desc,
              (x.medidas_en is not null)::int + (x.vistas_en is not null)::int desc,
              x.ot_en desc, x.orden_id
  )
  select a.id, e.unidad_id, e.codigo, a.parte, a.nombre_archivo, a.tamano_bytes, a.creado_en,
         case when p_orden is not null then e.orden_id = p_orden end
    from elegida e
    join public.ot_adjuntos a on a.orden_id = e.orden_id and a.tipo = 'FICHA_VEHICULO'
   order by e.unidad_id, a.parte, a.creado_en desc, a.id;
end;
$$;

revoke all on function public.ficha_tecnica_de_unidades(uuid[], text[], uuid) from public, anon;
grant execute on function public.ficha_tecnica_de_unidades(uuid[], text[], uuid) to authenticated, service_role;

comment on function public.ficha_tecnica_de_unidades(uuid[], text[], uuid) is
  'Los archivos de la ficha técnica (medidas generales y vistas) de cada unidad, por su id o por su código interno, para quien la consulta sin pasar por la OT: el Tramitador, los supervisores de área y la Gerencia de Producción. De una sola OT no anulada: la pedida si tiene ficha; si no, la de más partes y, entre iguales, la más nueva. No devuelve nada de la orden. Migración 20261203300000.';
