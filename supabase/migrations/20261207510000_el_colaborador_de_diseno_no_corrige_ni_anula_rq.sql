-- =============================================================================
-- EL COLABORADOR DE DISEÑO PIDE, NO CORRIGE NI ANULA
-- -----------------------------------------------------------------------------
-- Observaciones de los colaboradores de Diseño (OBSERVACIONES-COLABORADORES.pptx,
-- 2026-12-07, láminas 3 y 4; decisión de StudioGRCI del mismo día, «Ok, tus
-- recomendaciones»): el colaborador pide el material de cada OT y no lo edita
-- ni lo anula; si algo cambió, registra otro requerimiento, y Requerimientos lo
-- revisa al validarlo. Desde la migración 20261106100000 corregía y anulaba los
-- que registró él (`fn_el_colaborador_solo_toca_sus_rq`).
--
-- Ahora el colaborador toca un requerimiento y sus insumos solo dentro de la
-- transacción que lo registra (`creado_en = now()`): emitirlo escribe la
-- cabecera y los insumos en una sola llamada, y esa sigue entrando. Corregirlo
-- o anularlo después, por la pantalla o por la API, lo rechaza la base. El
-- sustento de lo que se pasa del metrado no pasa por aquí: va a
-- `requerimiento_sustentos`, y lo sigue escribiendo.
-- =============================================================================

create or replace function public.fn_el_colaborador_solo_toca_sus_rq()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_dueno uuid;
  v_creado timestamptz;
begin
  if public.usuario_actual() is null or public.mi_rol() is distinct from 'DISENO_COLABORADOR' then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'requerimientos' then
    v_dueno := old.creado_por;
    v_creado := old.creado_en;
  else
    select r.creado_por, r.creado_en into v_dueno, v_creado
      from public.requerimientos r where r.id = coalesce(new.requerimiento_id, old.requerimiento_id);
  end if;
  if v_dueno is distinct from public.usuario_actual() then
    raise exception 'Ese requerimiento lo registró otra persona: tú no lo corriges ni lo anulas.'
      using errcode = 'insufficient_privilege';
  end if;
  -- Solo mientras se registra: `now()` es la hora de la transacción que lo emite.
  if v_creado is distinct from now() then
    raise exception 'Tú no corriges ni anulas requerimientos: si algo cambió, añade otro requerimiento. Requerimientos lo revisa al validarlo.'
      using errcode = 'insufficient_privilege';
  end if;
  return coalesce(new, old);
end;
$function$;

revoke all on function public.fn_el_colaborador_solo_toca_sus_rq() from public, anon, authenticated;
