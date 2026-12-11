-- El código interno se sugiere al cargar la OT (observaciones de Administración,
-- pedido 9; decisión D2 del 2026-12-11: «Sí, es así»).
--
-- Administración escribía a mano el código de cada unidad nueva, como
-- VSC_SR_O4_6_26/65: las siglas de la carrocería, CM (carrocería montada) o
-- SR (semirremolque), la categoría vehicular (N2, N3, O3, O4), el número que
-- lleva esa configuración, el año en dos cifras y, tras la barra, el
-- correlativo del año. A mano salían «04» con cero en lugar de «O4», o el
-- correlativo con guion bajo en vez de barra (CIV_CM_N2_1_26_51), y el
-- correlativo había que buscarlo en la lista.
--
-- Esta función arma la sugerencia para cada cotización que espera su código:
--   * las partes antes del año, del último código que se le dio a una unidad
--     de la misma carrocería (la configuración que la casa usa de verdad: la
--     cotización de «Cisterna · agua» lleva CIV, no CIA), con la categoría
--     escrita con letra;
--   * si esa carrocería nunca tuvo código, de su catálogo (siglas de dos a
--     cuatro letras, CM o SR, categoría) sale solo el comienzo: sin el número
--     de la configuración no se inventa nada, y se dice el correlativo que sigue;
--   * el año, el de hoy en Lima, y el correlativo, el mayor de ese año más uno.
-- Es una sugerencia: Administración la corrige antes de guardar, y la carga
-- (`cargar_codigo_y_ot_de_cotizacion`) sigue validando el código como siempre.
--
-- Lee los códigos de todas las unidades para el correlativo, así que va como
-- `security definer` y exige el permiso de quien carga la OT (`ordenes.crear`).
-- Solo devuelve el código sugerido: ni la unidad, ni el cliente.
-- Idempotente: create or replace.

create or replace function public.codigos_internos_sugeridos(p_cotizaciones uuid[])
returns table (cotizacion uuid, sugerido text, inicio text, anio text, siguiente integer, de_donde text)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_anio text := to_char(now() at time zone 'America/Lima', 'YY');
  v_siguiente integer;
  -- siglas _ CM|SR [_ categoría] _ número _ año (/ o _) correlativo
  c_forma constant text := '^([A-Z]{2,4})_(CM|SR)(?:_([NO0])([1-4]))?_0*([0-9]{1,2})_([0-9]{2})[/_]([0-9]+)$';
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para cargar el código y la OT de una cotización.' using errcode = '42501';
  end if;

  select coalesce(max((regexp_match(u.codigo_interno, c_forma))[7]::integer), 0) + 1
    into v_siguiente
    from public.unidades u
   where u.codigo_interno ~ c_forma
     and (regexp_match(u.codigo_interno, c_forma))[6] = v_anio;

  return query
  with pedidas as (
    select c.id, c.tipo_carroceria_id from public.cotizaciones_pdf c
     where c.id = any(coalesce(p_cotizaciones, '{}'::uuid[]))
  ),
  -- El último código bien formado de una unidad de esa carrocería.
  anterior as (
    select distinct on (p.id) p.id, regexp_match(u.codigo_interno, c_forma) as m
      from pedidas p
      join public.cotizaciones_pdf c2 on c2.tipo_carroceria_id = p.tipo_carroceria_id
      join public.ordenes_trabajo o on o.cotizacion_pdf_id = c2.id and o.estado <> 'ANULADA'
      join public.unidades u on u.id = o.unidad_id
     where u.codigo_interno ~ c_forma
     order by p.id, u.creado_en desc, u.id
  ),
  partes as (
    select p.id,
           case
             when a.m is not null then
               a.m[1] || '_' || a.m[2]
               || case when a.m[3] is not null then '_' || replace(a.m[3], '0', 'O') || a.m[4] else '' end
               || '_' || a.m[5]
             else null
           end as base,
           -- Sin código anterior, lo que el catálogo sí dice: siglas, CM o SR y la categoría.
           case when a.m is null and tc.codigo ~ '^[A-Z]{2,4}$' and tc.tipo_unidad is not null then
             tc.codigo || '_' || case tc.tipo_unidad::text when 'SEMIRREMOLQUE' then 'SR' else 'CM' end
             || coalesce('_' || tc.categoria_vehicular::text, '')
           end as inicio,
           case when a.m is not null then 'ANTERIOR'
                when tc.codigo ~ '^[A-Z]{2,4}$' and tc.tipo_unidad is not null then 'CATALOGO'
                else 'NINGUNO' end as de_donde
      from pedidas p
      left join anterior a on a.id = p.id
      left join public.tipos_carroceria tc on tc.id = p.tipo_carroceria_id
  )
  select pt.id, case when pt.base is not null then pt.base || '_' || v_anio || '/' || v_siguiente end,
         pt.inicio, v_anio, v_siguiente, pt.de_donde
    from partes pt;
end $$;

comment on function public.codigos_internos_sugeridos(uuid[]) is
  'El código interno que se sugiere al cargar la OT de cada cotización: las partes del último código de esa carrocería, el año de hoy y el correlativo que sigue. Solo con ordenes.crear.';

revoke all on function public.codigos_internos_sugeridos(uuid[]) from public, anon;
grant execute on function public.codigos_internos_sugeridos(uuid[]) to authenticated;
