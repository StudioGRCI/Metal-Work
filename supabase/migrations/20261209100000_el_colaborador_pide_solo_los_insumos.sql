-- =============================================================================
-- EL COLABORADOR DE DISEÑO PIDE SOLO LOS INSUMOS
-- -----------------------------------------------------------------------------
-- Observaciones de los colaboradores de Diseño (OBSERVACIONES-COLABORADORES.pptx,
-- 2026-12-07, lámina 4; decisión de StudioGRCI del mismo día, «Ok, tus
-- recomendaciones»): «toda esta data le corresponde al área de Requerimientos
-- llenar para poder enviárselo a Logística … necesito que [los diseñadores] se
-- dediquen a diseñar». El colaborador abre la OT y elige del catálogo de
-- Almacén cada insumo con su cantidad: nada más.
--
-- Su requerimiento nace con el área Diseño y la justificación «Material para
-- la OT …», sin fecha, y Requerimientos, al validarlo, pone el área de planta
-- que lo necesita (Maestranza, Producción, Acabados…), completa la
-- justificación y, si la sabe, la fecha. Cada insumo sale del catálogo: el
-- colaborador no pide un material nuevo («con la nomenclatura que ya se tiene
-- en almacén»).
--
-- Diseño es un área del requerimiento de Administración, y
-- `emitir_requerimiento` le negaba el de operación: se le abre solo al
-- colaborador de Diseño. El área de un requerimiento no cambiaba nunca
-- (`fn_rq_guardia`): ahora cambia solo mientras es un pedido y solo dentro de
-- `completar_y_validar_pedido`, que lo valida en la misma transacción.
-- =============================================================================

-- 1. El colaborador pide el de operación con el área Diseño --------------------
-- Se cambia solo la condición del área, sobre la función que conoce el
-- repositorio (la de la migración 20261203500000).
do $$
declare
  v_oid    regprocedure := to_regprocedure('public.emitir_requerimiento(uuid, text, uuid, text, text, date, jsonb)');
  v_huella text;
  v_def    text;
  v_viejo  constant text := $t$  if v_area.requerimiento is distinct from p_tipo then$t$;
  v_nuevo  constant text := $t$  if v_area.requerimiento is distinct from p_tipo
     -- El colaborador de Diseño pide el material de una OT con el área Diseño:
     -- Requerimientos pone el área al validarlo (migración 20261209100000).
     and not (p_tipo = 'OPERACION' and v_area.codigo = 'DIS' and public.mi_rol() = 'DISENO_COLABORADOR') then$t$;
begin
  select md5(replace(p.prosrc, E'\r', '')), pg_get_functiondef(p.oid) into v_huella, v_def from pg_proc p where p.oid = v_oid;
  -- Sin el retorno de carro: un checkout de Windows lo pone en el texto de arriba.
  if position(replace(v_nuevo, E'\r', '') in replace(v_def, E'\r', '')) > 0 then
    return; -- ya está
  end if;
  if v_huella is distinct from 'dcfd7b0f60d6826d3f635a2ebe3fb4a1' then
    raise exception 'La función emitir_requerimiento no es la que conoce el repositorio (huella %): no se cambia. Avisa antes de seguir.', v_huella;
  end if;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'emitir_requerimiento: la condición del área no aparece una sola vez. Avisa antes de seguir.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $$;

-- 2. El área cambia solo al completar el pedido ---------------------------------
do $$
declare
  v_huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_huella
    from pg_proc p where p.oid = to_regprocedure('public.fn_rq_guardia()');
  -- La de la migración 20261016602000 o, al volver a correr, esta misma; si no
  -- es ninguna, alguien la cambió a mano y no se pisa.
  if v_huella is distinct from 'aea5c2cfabec5f277b2e0cf3f7175398'
     and position('metalwork.completando_pedido' in (select prosrc from pg_proc where oid = to_regprocedure('public.fn_rq_guardia()'))) = 0 then
    raise exception 'La función fn_rq_guardia no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.', v_huella;
  end if;
end $$;

create or replace function public.fn_rq_guardia()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un requerimiento no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  -- El área de un pedido la pone Requerimientos al validarlo, solo dentro de
  -- `completar_y_validar_pedido` (migración 20261209100000).
  if row(new.numero, new.tipo, new.creado_por, new.creado_en)
     is distinct from row(old.numero, old.tipo, old.creado_por, old.creado_en)
     or (new.area_id is distinct from old.area_id
         and not (old.estado = 'PEDIDO'
                  and current_setting('metalwork.completando_pedido', true) is not distinct from old.id::text))
     or (row(new.codigo_interno, new.justificacion, new.fecha_requerida)
         is distinct from row(old.codigo_interno, old.justificacion, old.fecha_requerida)
         and current_setting('metalwork.corrigiendo', true) is distinct from 'requerimiento') then
    raise exception 'El requerimiento % ya se registró: si cambió, corrígelo con su justificante.', old.numero
      using errcode = 'check_violation';
  end if;
  if old.estado in ('ENTREGADO', 'ANULADO') and new.estado is distinct from old.estado then
    raise exception 'El requerimiento % ya está %: queda como evidencia.', old.numero,
      case old.estado when 'ENTREGADO' then 'entregado' else 'anulado' end using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_rq_guardia() from public, anon, authenticated;

-- 3. Requerimientos completa y valida el pedido ---------------------------------
-- Solo el pedido cuya área no es de su tipo (el del colaborador, con Diseño):
-- el de una supervisión ya dice qué área lo necesita, y se valida como siempre
-- o se corrige con su justificante. El área es una de planta, y la
-- justificación no se deja como la escribió el sistema. Lo demás —el permiso,
-- el pedido ya validado o anulado, los avisos a quien lo pidió y a Almacén— lo
-- hace `validar_requerimiento`, en la misma transacción.
create or replace function public.completar_y_validar_pedido(p_id uuid, p_area_id uuid, p_justificacion text,
                                                             p_fecha_requerida date, p_nota text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rq       public.requerimientos%rowtype;
  v_de_antes public.areas%rowtype;
  v_area     public.areas%rowtype;
  v_just     text := btrim(coalesce(p_justificacion, ''));
  v_areas    text;
begin
  if not (public.es_admin() or public.tiene_permiso('requerimientos.validar')) then
    raise exception 'No tienes permiso: el pedido de material de un área lo valida Requerimientos.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'El requerimiento no existe.';
  end if;
  -- Ya validado, anulado o pasado a Almacén: si es el mismo envío repetido,
  -- `validar_requerimiento` lo reconoce; si no, dice por qué no.
  if v_rq.validado_en is not null or v_rq.estado <> 'PEDIDO' then
    if v_rq.area_id = p_area_id and v_rq.justificacion = v_just and v_rq.fecha_requerida is not distinct from p_fecha_requerida then
      return public.validar_requerimiento(p_id, p_nota);
    end if;
    perform public.validar_requerimiento(p_id, p_nota);
    raise exception 'El pedido % ya quedó validado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  select * into v_de_antes from public.areas where id = v_rq.area_id;
  if v_de_antes.requerimiento is not distinct from v_rq.tipo then
    raise exception 'El pedido % ya dice qué área lo necesita (%): valídalo como siempre o corrígelo con su justificante.',
      v_rq.numero, v_de_antes.nombre using errcode = 'check_violation';
  end if;
  select * into v_area from public.areas where id = p_area_id and activo;
  if not found or v_area.requerimiento is distinct from v_rq.tipo then
    select string_agg(nombre, ', ' order by orden_secuencia) into v_areas
      from public.areas where activo and requerimiento = v_rq.tipo;
    raise exception 'Elige el área que necesita los insumos: %.', coalesce(v_areas, 'un área de planta')
      using errcode = 'check_violation';
  end if;
  if char_length(v_just) not between 10 and 1000 then
    raise exception 'Explica para qué se necesita, en al menos 10 caracteres: Almacén y quien compra lo leen para priorizar.'
      using errcode = 'check_violation';
  end if;
  if v_just = btrim(v_rq.justificacion) then
    raise exception 'Completa para qué se necesita: «%» lo puso el sistema. Almacén y quien compra lo leen para priorizar.', v_rq.justificacion
      using errcode = 'check_violation';
  end if;
  if p_fecha_requerida is not null and p_fecha_requerida < (now() at time zone 'America/Lima')::date then
    raise exception 'La fecha en que se necesita no puede ser anterior a hoy.' using errcode = 'check_violation';
  end if;

  perform set_config('metalwork.completando_pedido', p_id::text, true);
  perform set_config('metalwork.corrigiendo', 'requerimiento', true);
  update public.requerimientos set area_id = v_area.id, justificacion = v_just, fecha_requerida = p_fecha_requerida
   where id = p_id;
  perform set_config('metalwork.completando_pedido', '', true);
  perform set_config('metalwork.corrigiendo', '', true);

  return public.validar_requerimiento(p_id, p_nota);
end;
$function$;

revoke all on function public.completar_y_validar_pedido(uuid, uuid, text, date, text) from public, anon;
grant execute on function public.completar_y_validar_pedido(uuid, uuid, text, date, text) to authenticated;

-- 4. El pedido sin su área no se valida a secas ----------------------------------
-- Una pestaña de antes de este cambio, o la API, validaba el pedido de Diseño
-- sin ponerle el área: `validar_requerimiento` lo rechaza y pide recargar.
-- `completar_y_validar_pedido` la llama con el área ya puesta. Se agrega la
-- regla antes del cambio de estado, sobre la función que conoce el
-- repositorio (la de la migración 20261203400000).
do $$
declare
  v_oid    regprocedure := to_regprocedure('public.validar_requerimiento(uuid, text)');
  v_huella text;
  v_def    text;
  v_viejo  constant text := $t$  update public.requerimientos
     set estado = 'POR_ATENDER', validado_en = now()$t$;
  v_nuevo  constant text := $t$  -- El del colaborador de Diseño llega con Diseño: Requerimientos le pone el
  -- área de planta al validarlo (`completar_y_validar_pedido`, migración 20261209100000).
  if exists (select 1 from public.areas a where a.id = v_rq.area_id and a.requerimiento is distinct from v_rq.tipo) then
    raise exception 'El pedido % llegó sin el área que lo necesita: recarga la pantalla y elígela al validarlo.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  update public.requerimientos
     set estado = 'POR_ATENDER', validado_en = now()$t$;
begin
  select md5(replace(p.prosrc, E'\r', '')), pg_get_functiondef(p.oid) into v_huella, v_def from pg_proc p where p.oid = v_oid;
  if position('llegó sin el área que lo necesita' in v_def) > 0 then
    return; -- ya está
  end if;
  if v_huella is distinct from '7a8c1ce80994f481c9a8bec09ff24da3' then
    raise exception 'La función validar_requerimiento no es la que conoce el repositorio (huella %): no se cambia. Avisa antes de seguir.', v_huella;
  end if;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'validar_requerimiento: el cambio de estado no aparece una sola vez. Avisa antes de seguir.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $$;

-- 5. El colaborador pide del catálogo de Almacén --------------------------------
-- Cada insumo con su material del catálogo: la pantalla ya no le ofrece «Pedirlo
-- como material nuevo», y la base lo rechaza también por la API. Lo que escribe
-- igual que uno del catálogo, `emitir_requerimiento` ya lo reconoce como ese.
create or replace function public.fn_el_colaborador_pide_del_catalogo()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if new.material_id is null and public.usuario_actual() is not null and public.mi_rol() = 'DISENO_COLABORADOR' then
    raise exception 'Elige cada insumo del catálogo de Almacén: si no lo encuentras, pregunta a Requerimientos.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_el_colaborador_pide_del_catalogo() from public, anon, authenticated;

-- `create or replace trigger`: un DROP cuelga la Management API (skill `datos`).
-- Su nombre lo pone después de `trg_el_colaborador_solo_toca_sus_rq` (los
-- disparadores corren por orden alfabético): en un RQ ya registrado, lo que
-- se le dice es que no lo toca.
create or replace trigger trg_rq_linea_el_colaborador_pide_del_catalogo
  before insert on public.requerimiento_lineas
  for each row execute function public.fn_el_colaborador_pide_del_catalogo();
