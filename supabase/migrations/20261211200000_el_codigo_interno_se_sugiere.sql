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
--   * la cotización que ya tuvo una OT, anulada, con su código no recibe uno
--     nuevo: se dice cuál tenía, porque puede ser el mismo vehículo (lo que
--     Diseño cargó sigue en esa unidad), y Administración decide;
--   * con la sugerencia va el código del que sale (`anterior`), para que se
--     vea qué configuración se copia.
-- Es una sugerencia: Administración la corrige antes de guardar, y la carga
-- (`cargar_codigo_y_ot_de_cotizacion`) sigue validando el código como siempre.
-- La acción que carga vuelve a pedirla al guardar el sugerido: si mientras la
-- ventana estaba abierta otra unidad tomó ese correlativo, lo rechaza y dice el
-- que sigue (sin eso, con el mismo cliente, la OT se sumaba a la unidad de otro
-- vehículo; auditoría del 2026-12-11).
--
-- Lee los códigos de todas las unidades para el correlativo, así que va como
-- `security definer` y exige el permiso de quien carga la OT (`ordenes.crear`).
-- Solo devuelve el código sugerido: ni la unidad, ni el cliente.
-- Idempotente: la función se vuelve a crear (todavía no está en producción con
-- otras columnas; `drop … if exists` deja la misma).

-- Cuándo recibió su código cada unidad -------------------------------------------
-- La guarda de abajo pregunta qué unidad tomó un código desde que se abrió la
-- ventana. El código no solo nace con la unidad: «Editar OT» y la ficha del
-- cliente se lo dan a una que ya existía, y con la fecha en que nació la unidad
-- no se veía (auditoría del 2026-12-11). Lo anota un disparador, con la hora
-- del momento: nadie lo escribe a mano. Las unidades de antes quedan vacías y
-- cuentan por su `creado_en`.
alter table public.unidades add column if not exists codigo_desde timestamptz;
comment on column public.unidades.codigo_desde is
  'Cuándo recibió la unidad su código interno actual (lo pone trg_unidad_codigo_desde). Vacío en las de antes de la migración 20261211200000: valen por creado_en.';

create or replace function public.fn_unidad_codigo_desde()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  -- El mismo código con otros separadores no es otro código: conserva su hora
  -- (la guarda compara sin separadores, y lo rechazaba en falso).
  if tg_op = 'INSERT'
     or upper(regexp_replace(coalesce(new.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g'))
        is distinct from upper(regexp_replace(coalesce(old.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g')) then
    new.codigo_desde := case when nullif(btrim(new.codigo_interno), '') is not null then clock_timestamp() end;
  else
    new.codigo_desde := old.codigo_desde;
  end if;
  return new;
end $$;
revoke all on function public.fn_unidad_codigo_desde() from public, anon, authenticated;
create or replace trigger trg_unidad_codigo_desde
  before insert or update on public.unidades
  for each row execute function public.fn_unidad_codigo_desde();

drop function if exists public.codigos_internos_sugeridos(uuid[]);
create function public.codigos_internos_sugeridos(p_cotizaciones uuid[])
returns table (cotizacion uuid, sugerido text, inicio text, anio text, siguiente integer, de_donde text, anterior text, calculado_en timestamptz)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_anio text := to_char(now() at time zone 'America/Lima', 'YY');
  v_siguiente integer;
  -- siglas _ CM|SR [_ categoría] _ número _ año (/ o _) correlativo. El
  -- correlativo, hasta seis cifras: uno escrito con ceros de más no corre la
  -- serie del año ni se sale del entero.
  c_forma constant text := '^([A-Z]{2,4})_(CM|SR)(?:_([NO0])([1-4]))?_0*([0-9]{1,2})_([0-9]{2})[/_]([0-9]{1,6})$';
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
  -- El último código bien formado de una unidad de esa carrocería: la de la OT,
  -- o la de su cotización si la OT no la dice. Cuentan también las OT que no
  -- nacieron de una cotización (las de antes del circuito del 2026-10-27).
  anterior as (
    select distinct on (p.id) p.id, regexp_match(u.codigo_interno, c_forma) as m, u.codigo_interno as codigo
      from pedidas p
      join public.ordenes_trabajo o on o.estado <> 'ANULADA'
      left join public.cotizaciones_pdf c2 on c2.id = o.cotizacion_pdf_id
      join public.unidades u on u.id = o.unidad_id
     where coalesce(o.tipo_carroceria_id, c2.tipo_carroceria_id) = p.tipo_carroceria_id
       and u.codigo_interno ~ c_forma
     order by p.id, coalesce(u.codigo_desde, u.creado_en) desc, u.id
  ),
  -- El código que tuvo la OT anulada de esta misma cotización, si tuvo una.
  -- La cotización que todavía espera y ya tiene otra OT vigente con código
  -- (otra unidad de las varias) no cuenta: esa unidad ya está cargada.
  suya_anulada as (
    select distinct on (p.id) p.id, u.codigo_interno as codigo
      from pedidas p
      join public.ordenes_trabajo o on o.cotizacion_pdf_id = p.id and o.estado = 'ANULADA'
      join public.unidades u on u.id = o.unidad_id
     where nullif(btrim(u.codigo_interno), '') is not null
       and not exists (select 1 from public.ordenes_trabajo o2
                        where o2.cotizacion_pdf_id = p.id and o2.estado <> 'ANULADA' and o2.unidad_id = u.id)
     order by p.id, o.actualizado_en desc, o.id
  ),
  partes as (
    select p.id,
           case
             when s.codigo is not null then null
             when a.m is not null then
               a.m[1] || '_' || a.m[2]
               || case when a.m[3] is not null then '_' || replace(a.m[3], '0', 'O') || a.m[4] else '' end
               || '_' || a.m[5]
             else null
           end as base,
           -- Sin código anterior, lo que el catálogo sí dice: siglas, CM o SR y la categoría.
           case when s.codigo is null and a.m is null and tc.codigo ~ '^[A-Z]{2,4}$' and tc.tipo_unidad is not null then
             tc.codigo || '_' || case tc.tipo_unidad::text when 'SEMIRREMOLQUE' then 'SR' else 'CM' end
             || coalesce('_' || tc.categoria_vehicular::text, '')
           end as inicio,
           case when s.codigo is not null then 'SU_OT_ANULADA'
                when a.m is not null then 'ANTERIOR'
                when tc.codigo ~ '^[A-Z]{2,4}$' and tc.tipo_unidad is not null then 'CATALOGO'
                else 'NINGUNO' end as de_donde,
           coalesce(s.codigo, a.codigo) as anterior
      from pedidas p
      left join suya_anulada s on s.id = p.id
      left join anterior a on a.id = p.id
      left join public.tipos_carroceria tc on tc.id = p.tipo_carroceria_id
  )
  select pt.id, case when pt.base is not null then pt.base || '_' || v_anio || '/' || v_siguiente end,
         pt.inicio, v_anio, v_siguiente, pt.de_donde, pt.anterior, clock_timestamp()
    from partes pt;
end $$;

comment on function public.codigos_internos_sugeridos(uuid[]) is
  'El código interno que se sugiere al cargar la OT de cada cotización: las partes del último código de esa carrocería (en `anterior`), el año de hoy y el correlativo que sigue, y cuándo se calculó (`calculado_en`, para preguntar al guardar qué unidad nació después). La cotización cuya OT se anuló no recibe uno nuevo: `anterior` dice el que tenía (SU_OT_ANULADA). Solo con ordenes.crear (migración 20261211200000).';

revoke all on function public.codigos_internos_sugeridos(uuid[]) from public, anon;
grant execute on function public.codigos_internos_sugeridos(uuid[]) to authenticated;

-- Al guardar, si el código ya no está libre --------------------------------------
-- La ventana dice cuándo se calculó la sugerencia con la que se abrió. Si una
-- unidad que recibió su código después (nació, o se lo dieron con «Editar OT»)
-- tiene el código que se guarda (comparado sin
-- separadores, como lo compara la carga) o el mismo correlativo del año con
-- otra carrocería, otra pestaña o cuenta lo tomó mientras la ventana estaba
-- abierta: la acción no carga (con el mismo cliente, la carga sumaba la OT a la
-- unidad de otro vehículo). Las unidades de antes no cuentan: un código viejo
-- del cliente se le suma como siempre. Contesta quién lo tiene, si es de esta
-- misma cotización, si a la cotización le quedan unidades sin OT y el
-- correlativo que sigue ahora. Auditorías del 2026-12-11.
-- Entre esta pregunta y la carga quedan segundos sin candado: dos envíos en el
-- mismo instante no los ve.
drop function if exists public.codigo_interno_tomado(text, uuid);
drop function if exists public.codigo_interno_tomado(text, uuid, timestamptz);
create function public.codigo_interno_tomado(p_codigo text, p_cotizacion uuid, p_desde timestamptz)
returns table (tomado_por text, de_esta_cotizacion boolean, le_quedan_unidades boolean, siguiente integer)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  c_forma constant text := '^([A-Z]{2,4})_(CM|SR)(?:_([NO0])([1-4]))?_0*([0-9]{1,2})_([0-9]{2})[/_]([0-9]{1,6})$';
  v_codigo text := upper(btrim(coalesce(p_codigo, '')));
  v_clave text := upper(regexp_replace(v_codigo, '[^A-Za-z0-9]', '', 'g'));
  -- El año y el correlativo de lo escrito, con cualquier separador.
  m text[] := regexp_match(v_codigo, '[^A-Z0-9]([0-9]{2})[^A-Z0-9]+([0-9]{1,6})[^A-Z0-9]*$');
  v_anio text := to_char(now() at time zone 'America/Lima', 'YY');
begin
  if not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'No tienes permiso para cargar el código y la OT de una cotización.' using errcode = '42501';
  end if;
  if p_desde is null or v_clave = '' then
    return;
  end if;

  return query
  with tomada as (
    select u.id, u.codigo_interno
      from public.unidades u
     where coalesce(u.codigo_desde, u.creado_en) > p_desde
       and (upper(regexp_replace(coalesce(u.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g')) = v_clave
            or (m is not null
                and (regexp_match(u.codigo_interno, c_forma))[6] = m[1]
                and (regexp_match(u.codigo_interno, c_forma))[7]::integer = m[2]::integer))
     order by coalesce(u.codigo_desde, u.creado_en) desc
     limit 1
  )
  select t.codigo_interno,
         exists (select 1 from public.ordenes_trabajo o
                  where o.unidad_id = t.id and o.cotizacion_pdf_id = p_cotizacion and o.estado <> 'ANULADA'),
         -- Como `ordenes_faltantes`: las OT que pasaron a otro comprador tampoco esperan.
         (select coalesce(c.cantidad_unidades, 1) > (select count(*) from public.ordenes_trabajo o
                                                       where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA')
                                                    + cardinality(public.ordenes_que_salieron_de_la_cotizacion(c.id, null))
            from public.cotizaciones_pdf c where c.id = p_cotizacion),
         (select coalesce(max((regexp_match(u.codigo_interno, c_forma))[7]::integer), 0) + 1
            from public.unidades u
           where u.codigo_interno ~ c_forma and (regexp_match(u.codigo_interno, c_forma))[6] = v_anio)
    from tomada t;
end $$;

comment on function public.codigo_interno_tomado(text, uuid, timestamptz) is
  'Si una unidad que recibió su código después de p_desde (codigo_desde, o creado_en en las de antes) ya tiene el código que se va a guardar (sin separadores) o su correlativo del año, cuál; si es de esta cotización y si le quedan unidades; y el correlativo que sigue. La usa cargarCodigoYOt. Solo con ordenes.crear (migración 20261211200000).';
revoke all on function public.codigo_interno_tomado(text, uuid, timestamptz) from public, anon;
grant execute on function public.codigo_interno_tomado(text, uuid, timestamptz) to authenticated;
