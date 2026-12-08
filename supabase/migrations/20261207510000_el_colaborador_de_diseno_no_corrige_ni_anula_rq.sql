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
--
-- Y el aviso «No autorizado» que le deja Requerimientos ya no le dice «corrige
-- o anula»: le dice que sustente otra vez o que añada otro requerimiento.
-- =============================================================================

-- La función del disparador se reemplaza solo si es la que dejó la migración
-- 20261106100000 (o esta misma, al volver a correrla): si alguien la cambió a
-- mano, se detiene en vez de pisarla.
do $$
declare
  v_huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_huella
    from pg_proc p where p.oid = to_regprocedure('public.fn_el_colaborador_solo_toca_sus_rq()');
  if v_huella is distinct from 'ccfb76dde866d88e57ef9ddd6a7fa61b'
     and v_huella is distinct from '8231d5a32ab4bbc3ca63bcbd315302b3' then
    raise exception 'La función fn_el_colaborador_solo_toca_sus_rq no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.', v_huella;
  end if;
end $$;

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

-- El aviso «No autorizado» al colaborador -------------------------------------
-- `autorizar_insumos` (la de la migración 20261203400000, que la reescribió) le
-- decía a quien pidió «Corrige la cantidad o el material con su justificante,
-- o anula el requerimiento». El colaborador ya no puede: se le dice qué sí.
-- Se cambia solo esa frase, sobre la función que conoce el repositorio.
do $$
declare
  v_oid    regprocedure := to_regprocedure('public.autorizar_insumos(uuid, smallint[], boolean, text)');
  v_huella text;
  v_def    text;
  v_viejo  constant text := $t$case when p_autoriza then '' else ' Corrige la cantidad o el material con su justificante, o anula el requerimiento.' end$t$;
  v_nuevo  constant text := $t$case when p_autoriza then ''
                     when exists (select 1 from public.usuarios u join public.roles r on r.id = u.rol_id
                                   where u.id = v_rq.creado_por and r.codigo = 'DISENO_COLABORADOR')
                       then ' Sustenta otra vez o, si la cantidad era otra, añade otro requerimiento.'
                     else ' Corrige la cantidad o el material con su justificante, o anula el requerimiento.' end$t$;
begin
  select md5(replace(p.prosrc, E'\r', '')), pg_get_functiondef(p.oid) into v_huella, v_def from pg_proc p where p.oid = v_oid;
  -- Sin el retorno de carro: un checkout de Windows lo pone en el texto de arriba.
  if position(replace(v_nuevo, E'\r', '') in replace(v_def, E'\r', '')) > 0 then
    return; -- ya está
  end if;
  if v_huella is distinct from 'a40df8e5014cc09660fe2606c525a5a4' then
    raise exception 'La función autorizar_insumos no es la que conoce el repositorio (huella %): no se cambia. Avisa antes de seguir.', v_huella;
  end if;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'autorizar_insumos: la frase del aviso no aparece una sola vez. Avisa antes de seguir.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $$;

-- Lo que pide el colaborador es material de una OT ------------------------------
-- La pantalla solo le ofrece «Añadir requerimiento» dentro de una OT, con su
-- código. Por la API podía registrar el gasto operativo del área
-- (`emitir_requerimiento_del_area`) o un RQ que no es de operación: la base lo
-- rechaza al registrarlo (segunda auditoría de la entrega 2). Que el código sea
-- de una OT viva no se exige aquí: su RQ nace como pedido y Requerimientos lo
-- valida antes de que llegue a Almacén.
create or replace function public.fn_el_colaborador_pide_para_una_ot()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if public.usuario_actual() is not null and public.mi_rol() = 'DISENO_COLABORADOR'
     and (new.para_el_area or new.tipo is distinct from 'OPERACION'
          or public.codigo_sin_metrado(new.codigo_interno)) then
    raise exception 'Tú pides el material de una OT: ábrela en Requerimientos y usa «Añadir requerimiento».'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_el_colaborador_pide_para_una_ot() from public, anon, authenticated;

-- `create or replace trigger`: un DROP cuelga la Management API (skill `datos`).
create or replace trigger trg_el_colaborador_pide_para_una_ot
  before insert on public.requerimientos
  for each row execute function public.fn_el_colaborador_pide_para_una_ot();
