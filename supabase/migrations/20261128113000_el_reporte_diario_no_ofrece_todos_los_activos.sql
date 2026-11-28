-- =============================================================================
-- EL REPORTE DIARIO NO OFRECE TODOS LOS ACTIVOS
-- -----------------------------------------------------------------------------
-- Sigue a la 20261128112000 (DKS, 2026-11-28: las horas no se cargan a TODOS
-- LOS ACTIVOS). La auditoría vio que el buscador de códigos del reporte diario
-- (rrhh_codigos_internos) junta los códigos de todos los requerimientos, y el
-- RQ de Administración «a todos» guarda justo TODOS LOS ACTIVOS: el supervisor
-- lo podía elegir, armar el reporte entero y recién al enviar le llegaba el
-- rechazo. Desde aquí la lista no lo ofrece. (El encabezado de la 112000 dice
-- que «la lista no lo ofrece»: era cierto solo para RR. HH.)
--
-- Solo lectura. Sin DROP. Idempotente.
-- =============================================================================

do $$
declare
  v_actual text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_actual
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'rrhh_codigos_internos';
  if v_actual is null then
    raise exception 'No existe la función public.rrhh_codigos_internos: esta migración la espera.';
  end if;
  if v_actual not in ('7649ddc609fc8e444cbd2faef7cc3cbc', 'b7edd0818f3fb3787272986855a7fca6') then
    raise exception 'La función public.rrhh_codigos_internos tiene en esta base un texto que el repositorio no conoce (md5 %). Revisar antes de reemplazarla.', v_actual;
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.rrhh_codigos_internos()
 RETURNS TABLE(codigo text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('rrhh.personal') or public.tiene_permiso('reporte_diario.registrar')) then
    raise exception 'No tiene permiso para consultar los códigos internos.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c from (
      select upper(btrim(r.codigo_interno)) as c from public.requerimientos r
      union select upper(btrim(o.codigo_interno)) from public.ordenes_compra_materiales o where o.codigo_interno is not null
      union select upper(btrim(u.codigo_interno)) from public.unidades u where u.codigo_interno is not null
      union select upper(btrim(v.codigo_interno)) from public.registro_vehiculos v where v.codigo_interno is not null
      union select t.codigo_interno from public.tareos t where t.anulado_en is null
      union select d.codigo_interno from public.reportes_diarios d where d.anulado_en is null
      union select public.codigo_de_la_ot(o.numero) from public.ordenes_trabajo o
              left join public.ot_garantia_terminada g on g.orden_id = o.id
             where o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and o.estado <> 'ANULADA'
               and coalesce(g.terminada_en,
                            case when o.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA') then o.actualizado_en end,
                            now()) > now() - interval '30 days'
    ) x
    where char_length(c) between 2 and 60
      -- Las horas no van a TODOS LOS ACTIVOS (20261128112000): el código del RQ
      -- de Administración «a todos» no se ofrece en el reporte diario.
      and public.normalizar_codigo_interno(c) is distinct from 'TODOS LOS ACTIVOS'
    order by c
    limit 500;
end;
$function$;
