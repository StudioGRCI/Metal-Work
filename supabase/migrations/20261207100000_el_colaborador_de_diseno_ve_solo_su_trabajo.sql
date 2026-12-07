-- =============================================================================
-- EL COLABORADOR DE DISEÑO VE SOLO SU TRABAJO
-- -----------------------------------------------------------------------------
-- Observaciones de los colaboradores de Diseño (OBSERVACIONES-COLABORADORES.pptx,
-- 2026-12-07; decisión de StudioGRCI del mismo día, «Ok, tus recomendaciones»):
-- «Para el acceso del colaborador de Diseño solo debe tener Informe semanal de
-- Diseño, Órdenes de trabajo, Requerimientos y Materiales». El colaborador
-- diseña: la lista de materiales de cada código la carga el jefe de Diseño, y
-- el stock y el trayecto del material son de Requerimientos, Almacén y
-- Logística.
--
--   1. El colaborador deja `diseno.materiales` (Gestión de materiales, que se
--      le dio el 2026-12-02 con la migración 20261202100000) y `almacen.stock`
--      (Stock en almacén, desde la 20261106100000). Conserva
--      `diseno.ver_materiales`: el catálogo «Materiales», en consulta. La lista
--      de cada código la sigue cargando Diseño con `diseno.codigos`.
--   2. La lista de OT va «en función del orden de ingreso, la última OT
--      primero». Se ordenaba por la fecha de registro y, dentro del día, por el
--      número: la 2951-2026 salía antes que la 2938-2026 aunque esta se cargó
--      después. `ot_resumen` suma `creado_en`, la hora en que se cargó, para
--      ordenar por ella dentro del día. Se redefine con su
--      `security_invoker = true`: sin él correría como su dueño, por encima
--      del RLS.
--   3. En esa lista el colaborador necesita «la numeración y código interno,
--      nombre de la unidad, cliente y fechas» para registrar su informe, y no
--      tiene `clientes.ver` (y no debe: no le toca el RUC ni el teléfono).
--      `datos_de_ordenes_para_diseno` le da solo la razón social y el nombre
--      de la unidad de las OT que ve, a él y a quien prepara el informe
--      (`diseno.preparar_informe`).
--   4. Y para que la búsqueda lo encuentre por cliente, placa o código,
--      `ordenes_que_busca_diseno` le da los id de las OT que coinciden.
-- =============================================================================

-- 1. Gestión de materiales y Stock en almacén dejan de ser del colaborador ----
delete from public.roles_permisos rp
 using public.roles r
 where r.id = rp.rol_id
   and r.codigo = 'DISENO_COLABORADOR'
   and rp.permiso_codigo in ('diseno.materiales', 'almacen.stock');

do $$
begin
  if exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
              where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo in ('diseno.materiales', 'almacen.stock')) then
    raise exception 'El colaborador de Diseño sigue con Gestión de materiales o Stock en almacén: revisar roles_permisos.';
  end if;
  if not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                  where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo = 'diseno.ver_materiales') then
    raise exception 'El colaborador de Diseño perdió la consulta del catálogo Materiales (diseno.ver_materiales).';
  end if;
end $$;

-- 2. La hora en que se cargó cada OT, para ordenar la lista por ingreso ------
create or replace view public.ot_resumen
with (security_invoker = true) as
 SELECT o.id,
    o.numero,
    o.estado,
    o.prioridad,
    o.tipo_trabajo,
    o.sede_id,
    s.nombre AS sede,
    o.cliente_id,
    c.razon_social AS cliente,
    c.numero_documento AS cliente_documento,
    o.unidad_id,
    COALESCE((u.placa)::text, ('FMI '::text || u.numero_fmi)) AS placa,
    tc.nombre AS tipo_carroceria,
    o.descripcion,
    o.fecha_registro,
    o.fecha_inicio_programada,
    o.fecha_fin_programada,
    o.fecha_entrega_comprometida,
    o.fecha_inicio_real,
    o.fecha_fin_real,
    o.avance_porcentaje,
    o.horas_estimadas,
    o.horas_reales,
    ((o.horas_reales)::numeric - (o.horas_estimadas)::numeric) AS desviacion_horas,
    o.responsable_id,
    puesto_de(o.responsable_id) AS responsable,
    count(e.id) AS etapas_total,
    count(e.id) FILTER (WHERE (e.estado = 'TERMINADA'::estado_etapa_ot)) AS etapas_terminadas,
    count(e.id) FILTER (WHERE (e.estado = 'EN_PROCESO'::estado_etapa_ot)) AS etapas_en_proceso,
        CASE
            WHEN (o.estado = ANY (ARRAY['ENTREGADA'::estado_ot, 'FACTURADA'::estado_ot, 'ANULADA'::estado_ot])) THEN 0
            WHEN (o.fecha_entrega_comprometida IS NULL) THEN 0
            ELSE GREATEST((CURRENT_DATE - o.fecha_entrega_comprometida), 0)
        END AS dias_atraso,
        CASE
            WHEN (o.estado = ANY (ARRAY['ENTREGADA'::estado_ot, 'FACTURADA'::estado_ot, 'ANULADA'::estado_ot])) THEN NULL::integer
            WHEN (o.fecha_entrega_comprometida IS NULL) THEN NULL::integer
            ELSE dias_habiles_entre(CURRENT_DATE, o.fecha_entrega_comprometida)
        END AS dias_habiles_restantes,
    u.codigo_interno,
    u.numero_chasis,
    u.marca,
    u.modelo,
    o.abierta_en_taller,
    o.creado_en
   FROM (((((ordenes_trabajo o
     LEFT JOIN clientes c ON ((c.id = o.cliente_id)))
     LEFT JOIN sedes s ON ((s.id = o.sede_id)))
     LEFT JOIN unidades u ON ((u.id = o.unidad_id)))
     LEFT JOIN tipos_carroceria tc ON ((tc.id = o.tipo_carroceria_id)))
     LEFT JOIN ot_etapas e ON ((e.orden_id = o.id)))
  GROUP BY o.id, c.id, s.id, u.id, tc.id;

-- 3. El cliente y la unidad de cada OT para la lista del colaborador -------
-- Solo la razón social y lo que nombra la unidad (placa o FMI, código, chasis,
-- marca y modelo), y solo de las OT que quien llama ve (`puede_ver_orden`).
-- Ni RUC, ni teléfono, ni correo, ni los datos técnicos de la unidad.
create or replace function public.datos_de_ordenes_para_diseno(p_ordenes uuid[])
 returns table(orden_id uuid, cliente text, placa text, codigo_interno text, numero_chasis text, marca text, modelo text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select o.id,
         c.razon_social::text,
         coalesce(u.placa::text, 'FMI ' || u.numero_fmi::text),
         u.codigo_interno::text,
         u.numero_chasis::text,
         u.marca::text,
         u.modelo::text
    from public.ordenes_trabajo o
    left join public.clientes c on c.id = o.cliente_id
    left join public.unidades u on u.id = o.unidad_id
   where o.id = any(p_ordenes)
     and (public.es_admin() or public.tiene_permiso('diseno.preparar_informe'))
     and public.puede_ver_orden(o.id)
$function$;

comment on function public.datos_de_ordenes_para_diseno(uuid[]) is
  'El cliente (solo la razón social) y el nombre de la unidad de cada OT, para la lista de OT de quien prepara el informe semanal de Diseño, que no tiene clientes.ver. Nada más del cliente ni de la unidad.';

revoke all on function public.datos_de_ordenes_para_diseno(uuid[]) from public, anon;
grant execute on function public.datos_de_ordenes_para_diseno(uuid[]) to authenticated;

-- 4. Buscar su OT por cliente, placa o código ------------------------------
-- La lista busca en `ot_resumen`, y para el colaborador el cliente y la unidad
-- llegan vacíos ahí: buscar «TRANSPORTES ANDINOS» le respondía «Ninguna orden
-- coincide» con la OT a la vista. Cada expresión (una por palabra, como las
-- arma la pantalla) tiene que estar en el número, el trabajo, el cliente, la
-- placa (o el FMI si no tiene placa, como `ot_resumen`), el código o el
-- chasis. Sin las anuladas, como la lista. Las 100 más recientes por ingreso:
-- los id viajan en la dirección de la consulta, que pasa de 8 KB con 200.
create or replace function public.ordenes_que_busca_diseno(p_expresiones text[])
 returns table(orden_id uuid)
 language sql
 stable security definer
 rows 100
 set search_path to 'public'
as $function$
  select b.id
    from (
      select o.id, o.fecha_registro, o.creado_en, o.numero
        from public.ordenes_trabajo o
        left join public.clientes c on c.id = o.cliente_id
        left join public.unidades u on u.id = o.unidad_id
       where (public.es_admin() or public.tiene_permiso('diseno.preparar_informe'))
         and cardinality(p_expresiones) between 1 and 10
         and o.estado <> 'ANULADA'
         and not exists (select 1 from unnest(p_expresiones) as e(x) where char_length(e.x) > 200)
         and not exists (
           select 1 from unnest(p_expresiones) as e(x)
            where not (   o.numero::text ~* e.x
                       or coalesce(o.descripcion, '') ~* e.x
                       or coalesce(c.razon_social::text, '') ~* e.x
                       or coalesce(u.placa::text, '') ~* e.x
                       or (u.placa is null and coalesce('FMI ' || u.numero_fmi::text, '') ~* e.x)
                       or coalesce(u.codigo_interno::text, '') ~* e.x
                       or coalesce(u.numero_chasis::text, '') ~* e.x))
      offset 0
    ) b
   where public.puede_ver_orden(b.id)
   order by b.fecha_registro desc, b.creado_en desc, b.numero desc
   limit 100
$function$;

comment on function public.ordenes_que_busca_diseno(text[]) is
  'Las OT no anuladas (hasta 100, la última cargada primero) donde cada expresión aparece en el número, el trabajo, el cliente o la unidad, para la búsqueda de quien prepara el informe semanal de Diseño, que no lee clientes ni unidades. Solo devuelve id de OT que ve.';

revoke all on function public.ordenes_que_busca_diseno(text[]) from public, anon;
grant execute on function public.ordenes_que_busca_diseno(text[]) to authenticated;
