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
-- la OT …», y Requerimientos, al validarlo, pone el área que lo necesita
-- (Maestranza, Producción, Acabados…) y completa la justificación.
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
  -- La de la migración 20261015162000 o, al volver a correr, esta misma; si no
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
-- o se corrige con su justificante. Puede quedarse con Diseño o pasar a un
-- área de operación. Lo demás —el permiso, el pedido ya validado o anulado,
-- los avisos a quien lo pidió y a Almacén— lo hace `validar_requerimiento`,
-- en la misma transacción.
create or replace function public.completar_y_validar_pedido(p_id uuid, p_area_id uuid, p_justificacion text, p_nota text)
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
    if v_rq.area_id = p_area_id and v_rq.justificacion = v_just then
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
  if not found or (v_area.requerimiento is distinct from v_rq.tipo and v_area.id <> v_rq.area_id) then
    select string_agg(nombre, ', ' order by orden_secuencia) into v_areas
      from public.areas where activo and requerimiento = v_rq.tipo;
    raise exception 'Elige el área que necesita los insumos: %, o déjalo en %.', coalesce(v_areas, 'un área de planta'), v_de_antes.nombre
      using errcode = 'check_violation';
  end if;
  if char_length(v_just) not between 10 and 1000 then
    raise exception 'Explica para qué se necesita, en al menos 10 caracteres: Almacén y quien compra lo leen para priorizar.'
      using errcode = 'check_violation';
  end if;

  perform set_config('metalwork.completando_pedido', p_id::text, true);
  perform set_config('metalwork.corrigiendo', 'requerimiento', true);
  update public.requerimientos set area_id = v_area.id, justificacion = v_just
   where id = p_id and row(area_id, justificacion) is distinct from row(v_area.id, v_just);
  perform set_config('metalwork.completando_pedido', '', true);
  perform set_config('metalwork.corrigiendo', '', true);

  return public.validar_requerimiento(p_id, p_nota);
end;
$function$;

revoke all on function public.completar_y_validar_pedido(uuid, uuid, text, text) from public, anon;
grant execute on function public.completar_y_validar_pedido(uuid, uuid, text, text) to authenticated;
