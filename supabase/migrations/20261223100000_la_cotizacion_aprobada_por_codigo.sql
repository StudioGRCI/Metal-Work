-- La cotización aprobada, sin lo comercial, para quien trabaja por código.
--
-- Plan de las OT en el sistema, entrega 2 (Administración, 14/12/2026: «la
-- cotización aprobada quiero que se una con la OT, se visualice en planta sin
-- el precio final ni forma de pago»). La 20261222100000 la puso en la OT, pero
-- Almacén, Requerimientos, la Supervisión general, la Gerencia de Producción y
-- el Tramitador no abren la OT: siguen cada unidad por su código interno
-- (decisión de Gerencia del 2026-10-15, migraciones 20261016110000 y
-- 20261016120000). StudioGRCI eligió el 2026-12-17 «Sí, en su pantalla por
-- código»: cada uno la ve donde ya trabaja, sin abrirle la OT.
--
-- Lo que se da es lo de la planta y nada más: qué cotización se aprobó, la
-- versión que vale, cuándo y qué puesto la aprobó, si hay una corrección por
-- revisar o rechazada, la carrocería, cuántas unidades y cuál es esta, la OT,
-- la entrega comprometida, la ficha técnica de la OT y sus accesorios. Nunca
-- el precio, la moneda, el IGV, la forma de pago, el PDF, la OC ni el cliente:
-- esta función no los lee. La regla de la versión que vale es la misma de
-- `cotizacion_aprobada_de_la_ot` (la última aprobada mientras una corrección
-- espera o fue rechazada).
--
-- Quién la pide:
--   · `codigos_internos.seguimiento`: Almacén, la Supervisión general, la
--     Gerencia de Producción y Gerencia, en «Seguimiento por código»;
--   · `codigos_internos.area`: los supervisores de área, en la misma pantalla
--     (ya la veían en la OT);
--   · `codigos_internos.gasto`: Requerimientos, en «Gasto por código»;
--   · `tramites.gestionar`: el Tramitador, en el trámite de una unidad, y solo
--     para el código de una unidad que tiene algún trámite.
-- Sin ninguno de esos, no devuelve nada.
--
-- `security definer` porque esos puestos no leen `cotizaciones_pdf`,
-- `ordenes_trabajo`, `ot_ficha_tecnica` ni `ot_accesorios`; por eso devuelve
-- solo estas columnas y mira adentro quién llama. No crea tablas ni toca datos.
-- Idempotente.

create or replace function public.cotizacion_aprobada_del_codigo(p_codigo text)
returns table (
  orden_numero text,
  cotizacion_numero text,
  version integer,
  aprobada_en timestamptz,
  aprobada_por text,
  estado_de_la_correccion text,
  cantidad_unidades integer,
  numero_de_unidad integer,
  carroceria text,
  fecha_entrega date,
  ficha jsonb,
  accesorios jsonb
)
language plpgsql stable security definer set search_path to 'public' rows 1
as $function$
declare
  -- La misma normalización que `ordenes_de_codigo_interno`.
  v_codigo constant text := upper(regexp_replace(btrim(coalesce(p_codigo, '')), '\s+', ' ', 'g'));
begin
  if v_codigo = '' then
    return;
  end if;
  if not (
    public.es_admin()
    or public.tiene_permiso('codigos_internos.seguimiento')
    or public.tiene_permiso('codigos_internos.area')
    or public.tiene_permiso('codigos_internos.gasto')
    or (
      public.tiene_permiso('tramites.gestionar')
      and exists (
        select 1
          from public.tramites t
          join public.unidades u on u.id = t.unidad_id
         where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '\s+', ' ', 'g')) = v_codigo
      )
    )
  ) then
    return;
  end if;

  return query
  select o.numero,
         c.numero,
         case when c.estado = 'APROBADA' then c.version else a.version end,
         case when c.estado = 'APROBADA' then c.revisado_en else a.rechazado_en end,
         public.puesto_de(case when c.estado = 'APROBADA' then c.revisado_por else a.rechazado_por end),
         case when c.estado = 'APROBADA' then null else c.estado::text end,
         c.cantidad_unidades::integer,
         o.numero_de_unidad::integer,
         tc.nombre,
         o.fecha_entrega_comprometida,
         coalesce((
           select jsonb_agg(jsonb_build_object('seccion', f.seccion, 'etiqueta', f.etiqueta, 'detalle', f.detalle)
                            order by f.orden_seccion, f.orden_linea)
             from public.ot_ficha_tecnica f
            where f.orden_id = o.id
         ), '[]'::jsonb),
         coalesce((
           select jsonb_agg(jsonb_build_object('cantidad', x.cantidad, 'unidad', x.unidad, 'descripcion', x.descripcion,
                                               'incluye_el_accesorio', x.incluye_el_accesorio)
                            order by x.orden)
             from public.ot_accesorios x
            where x.orden_id = o.id
         ), '[]'::jsonb)
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
    join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
    left join public.tipos_carroceria tc on tc.id = c.tipo_carroceria_id
    left join lateral (
      select v.version, v.rechazado_en, v.rechazado_por
        from public.cotizaciones_pdf_versiones v
       where v.cotizacion_id = c.id and v.estado_al_archivar = 'APROBADA'
       order by v.version desc
       limit 1
    ) a on true
   where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '\s+', ' ', 'g')) = v_codigo
     and o.estado <> 'ANULADA'
     and c.estado <> 'ANULADA'
     and (c.estado = 'APROBADA' or a.version is not null)
   -- Con varias, la última: la misma OT del código que da `codigo_interno_de_cotizacion`.
   order by o.creado_en desc, o.numero desc
   limit 1;
end;
$function$;

comment on function public.cotizacion_aprobada_del_codigo(text) is
  'La cotización aprobada de la unidad de un código interno, sin lo comercial, para quien trabaja por código sin abrir la OT (Almacén, Requerimientos, Supervisión general, Gerencia de Producción, Tramitador, los supervisores de área y Gerencia): número, versión que vale, cuándo y qué puesto la aprobó, si hay una corrección por revisar o rechazada, carrocería, unidades, la OT, la entrega comprometida, la ficha técnica y los accesorios. Nunca precio, moneda, IGV, forma de pago, PDF, OC ni cliente. Una fila o ninguna. Migración 20261223100000.';

revoke all on function public.cotizacion_aprobada_del_codigo(text) from public, anon;
grant execute on function public.cotizacion_aprobada_del_codigo(text) to authenticated;
