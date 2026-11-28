-- =============================================================================
-- LAS HORAS NO SE CARGAN A TODOS LOS ACTIVOS
-- -----------------------------------------------------------------------------
-- DKS, 2026-11-28 («No dejar cargar horas ahí»), tras la auditoría de la
-- 20261128110000.
--
-- TODOS LOS ACTIVOS es el código del requerimiento de Administración que va
-- para todas las unidades: lo que sale del almacén con él se reparte en partes
-- iguales entre los códigos que trabajaron ese mes. Las horas no: la mano de obra
-- cargada a TODOS LOS ACTIVOS se quedaba en ese código, no llegaba a ninguna
-- unidad, y el reporte de Resultados solo podía restarla como «sin repartir».
-- RR. HH. podía escribirlo como código nuevo al cargar horas, aunque la lista no
-- lo ofrece, y el reporte diario lo aceptaba igual.
--
-- Desde aquí, una carga de horas (tareos) y un reporte diario no aceptan TODOS
-- LOS ACTIVOS: las horas van a la unidad en que se trabajó, a PLANTA si fueron
-- para el taller en general, o a OFICINA. Lo mira un disparador en cada tabla,
-- así ninguna entrada se lo salta (la ventana de RR. HH., el reporte diario y el
-- tareo que nace del reporte). Solo al escribir o cambiar el código: una fila
-- que ya lo tuviera se puede seguir anulando.
--
-- Producción no tiene tareos ni reportes diarios con TODOS LOS ACTIVOS
-- (consultado el 2026-11-28).
--
-- Sin DROP. Idempotente.
-- =============================================================================

create or replace function public.fn_horas_no_a_todos_los_activos()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if public.normalizar_codigo_interno(new.codigo_interno) is distinct from 'TODOS LOS ACTIVOS' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and public.normalizar_codigo_interno(old.codigo_interno) is not distinct from 'TODOS LOS ACTIVOS' then
    return new;
  end if;
  raise exception 'Las horas no se cargan a TODOS LOS ACTIVOS: van a la unidad en que se trabajó, a PLANTA si fueron para el taller en general, o a OFICINA.'
    using errcode = 'check_violation';
end;
$$;

comment on function public.fn_horas_no_a_todos_los_activos() is
  'Disparador de tareos y reportes_diarios: las horas no se cargan a TODOS LOS ACTIVOS, que solo reparte lo que sale del almacén (DKS, 2026-11-28; 20261128112000).';
revoke all on function public.fn_horas_no_a_todos_los_activos() from public, anon, authenticated;

create or replace trigger trg_tareos_no_a_todos_los_activos
  before insert or update of codigo_interno on public.tareos
  for each row execute function public.fn_horas_no_a_todos_los_activos();

create or replace trigger trg_reportes_diarios_no_a_todos_los_activos
  before insert or update of codigo_interno on public.reportes_diarios
  for each row execute function public.fn_horas_no_a_todos_los_activos();
