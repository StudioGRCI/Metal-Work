-- =============================================================================
-- LOS AVISOS DEL RQ FRENADO, Y EL AVISO QUE NO SE REESCRIBE
-- -----------------------------------------------------------------------------
-- Tres detalles de los avisos que venían de antes y quedaron anotados en el PR
-- #343 («No se cambió, y se dice»). DKS pidió arreglar los tres el 2026-12-03
-- («Sí, arreglar los tres»).
--
-- 1. El RQ que queda libre porque su material cambia de almacén. Un insumo de
--    accesorios o de materia prima que no está en el metrado de Diseño se pasa
--    entero y espera el visto de Requerimientos; uno de consumibles, EPP u otro
--    almacén no se mide (`metrado_por_linea`). Si Diseño pasaba el material de
--    accesorios a consumibles en el catálogo (`diseno.planos`), el RQ quedaba libre, Almacén lo veía en Atención
--    y nadie le avisaba: ningún disparador miraba la categoría. Ahora la miran
--    dos disparadores diferidos más, como los de la migración 20261203500000:
--    el material que cambia de categoría y la categoría que cambia de almacén.
--    (La categoría de un insumo ya pedido solo cambia al corregir el RQ, y
--    `corregir_requerimiento` ya avisa del que queda libre.) Cada uno
--    llama a `rq_avisar_los_que_quedan_libres` con los códigos de los RQ por
--    atender que lo piden, y esa función decide igual que hoy: «Ya puedes
--    revisar» solo al que ya no se pasa y que Almacén todavía no recibió.
--
-- 2. Logística recibía «Requerimiento anulado» de un RQ que todavía esperaba el
--    visto de Requerimientos. Mientras lo espera, Almacén no revisa su stock
--    y nada pasa a compra: a Logística nunca le llegó. Ahora el RQ por atender
--    que se pasa del metrado sin visto no le avisa a Logística al anularse,
--    aunque Almacén lo hubiera recibido antes y una corrección lo frenara
--    después (lo vio el auditor de realización). A Almacén le sigue la regla de
--    la 20261203700000: no le llega solo si nunca lo recibió. El RQ libre sigue
--    avisando a los dos.
--
-- 3. Quien recibe un aviso podía cambiarle el título, el texto, la ruta o el
--    origen por la API: `authenticated` tenía UPDATE sobre toda la tabla
--    `notificaciones` y la política solo pedía que fuera suyo. El título es la
--    marca de «a Almacén ya le llegó» («Requerimiento por revisar», «Ya puedes
--    revisar»): cambiándolo, Almacén borraba la marca y recibía el aviso otra
--    vez, o se la ponía a un RQ que nunca le llegó. Ahora solo puede escribir
--    `leida_en`, que es lo único que la pantalla escribe (marcar leído uno o
--    todos, `acciones-avisos.ts`). Los avisos los escribe la base desde
--    funciones `security definer`, que no pasan por este permiso.
--
-- Se reemplaza `anular_requerimiento` con el cuerpo que hoy está en producción
-- (el de la 20261203700000) y solo el aviso a Logística dentro de la condición.
-- Idempotente: una guarda por md5 se detiene si la función cambió desde que se
-- escribió esta migración; los disparadores se crean si no existen y los
-- permisos se revocan y se dan otra vez. Sin `drop` de nada que exista y sin
-- tocar datos. Para deshacerla: volver a correr la definición de
-- `anular_requerimiento` que guarda el respaldo de antes de aplicarla, `grant
-- update on public.notificaciones to authenticated` y, desde el SQL Editor de
-- Supabase, quitar los dos disparadores `trg_rq_libre_avisa_material` y
-- `trg_rq_libre_avisa_categoria` y la función `fn_rq_libre_avisa_por_categoria`.
-- =============================================================================

do $$
declare v text;
begin
  select md5(replace(prosrc, E'\r', '')) into v from pg_proc where oid = 'public.anular_requerimiento(uuid,text)'::regprocedure;
  if v not in ('970689f1314b1b21e2e9294eb8ac9f93', 'a94633ec205bb21e200440f4e8eb5186') then
    raise exception 'anular_requerimiento cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', v;
  end if;
end $$;

-- 1. El material o la categoría que cambian de almacén -------------------------------
-- Busca los códigos de los RQ por atender, medidos contra el metrado, a los que
-- toca el cambio, y le pasa cada uno a `rq_avisar_los_que_quedan_libres`. Esa
-- mira el RQ entero (con todo ya escrito: el disparador es diferido) y no repite
-- el aviso que Almacén ya recibió. Un cambio que frena un RQ no avisa nada: ya
-- lo dice Atención, como cuando Diseño baja el metrado.
create or replace function public.fn_rq_libre_avisa_por_categoria()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_codigo text;
begin
  for v_codigo in
    select min(r.codigo_interno)
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
      left join public.materiales m on m.id = l.material_id
     where r.estado = 'POR_ATENDER' and r.con_metrado
       and case tg_table_name
             when 'materiales' then l.material_id = new.id
             -- El almacén del insumo es el de la categoría de su material o, sin
             -- material (o con un material sin almacén), el de la del insumo.
             else m.categoria_id = new.id or l.categoria_id = new.id
           end
     group by public.normalizar_codigo_interno(r.codigo_interno)
  loop
    perform public.rq_avisar_los_que_quedan_libres(v_codigo);
  end loop;
  return null;
end;
$function$;
revoke all on function public.fn_rq_libre_avisa_por_categoria() from public, anon, authenticated;

-- Sin lista de columnas y con `when`: `after update of` mira el SET, no lo que
-- cambió (skill esquema › Trampas), y así cuesta nada cuando cambia otra cosa.
do $$
declare
  v record;
begin
  for v in select * from (values
             ('trg_rq_libre_avisa_material', 'public.materiales', 'old.categoria_id is distinct from new.categoria_id'),
             ('trg_rq_libre_avisa_categoria', 'public.categorias_material', 'old.almacen is distinct from new.almacen')
           ) t(nombre, tabla, cuando) loop
    if not exists (select 1 from pg_trigger where tgname = v.nombre and tgrelid = v.tabla::regclass) then
      execute format('create constraint trigger %I after update on %s deferrable initially deferred '
                     'for each row when (%s) execute function public.fn_rq_libre_avisa_por_categoria()',
                     v.nombre, v.tabla, v.cuando);
    end if;
  end loop;
end $$;

-- 2. «Requerimiento anulado» no le llega a Logística del RQ frenado -------------------
CREATE OR REPLACE FUNCTION public.anular_requerimiento(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rq public.requerimientos%rowtype;
        v_frenado boolean;
        v_espera_visto boolean;
begin
  if not (public.es_admin() or public.tiene_permiso('requerimientos.emitir') or public.tiene_permiso('requerimientos.administracion') or public.tiene_permiso('requerimientos.area')) then
    raise exception 'No tienes permiso: los requerimientos los anula quien los registra.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  perform public.rq_exigir_del_area(v_rq.tipo, 'ANULAR', v_rq.area_id, v_rq.creado_por);
  -- El mismo envío repetido (la respuesta se perdió) devuelve lo de antes; el
  -- que anuló otra persona, u otro motivo, no: el motivo escrito no quedaría.
  if v_rq.estado = 'ANULADO' then
    if v_rq.anulado_por = public.usuario_actual() and v_rq.motivo_anulacion = btrim(p_motivo) then
      return p_id;
    end if;
    raise exception 'El requerimiento % ya estaba anulado, con el motivo de quien lo anuló: recarga la pantalla.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if v_rq.estado not in ('PEDIDO', 'POR_ATENDER', 'SIN_STOCK') then
    raise exception 'El requerimiento % ya está %: ya no se anula.', v_rq.numero, lower(replace(v_rq.estado, '_', ' '))
      using errcode = 'check_violation';
  end if;
  -- Lo que salió y volvió entero no cuenta: es lo entregado de la vista.
  if exists (select 1 from public.v_rq_lineas_para_salida v where v.requerimiento_id = p_id and v.entregado > 0) then
    raise exception 'Del requerimiento % ya salió material del kardex: ya no se anula. Si lo demás ya no hace falta, pídele a Almacén que lo deje listo y lo entregue con faltante.',
      v_rq.numero using errcode = 'check_violation';
  end if;
  -- Antes de anularlo: ¿espera el visto sin que Almacén lo haya recibido nunca? (20261203700000)
  -- Y si espera el visto, aunque Almacén ya lo tuviera: no pudo pasar a compra (20261203800000).
  v_espera_visto := v_rq.estado = 'POR_ATENDER' and public.insumos_fuera_de_metrado(p_id) is not null;
  v_frenado := v_espera_visto and public.rq_almacen_todavia_no_lo_recibe(v_rq);
  update public.requerimientos
     set estado = 'ANULADO', anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  -- El pedido que Requerimientos no valida se rechaza: queda anulado con su
  -- motivo, y a quien lo pidió le llega por qué. Si lo anula quien lo pidió, a
  -- Requerimientos (`fn_rq_avisar` lo manda allí mientras es un pedido).
  if v_rq.estado = 'PEDIDO' then
    if v_rq.creado_por is distinct from public.usuario_actual() then
      perform public.fn_rq_avisar(v_rq, 'Pedido rechazado: ' || v_rq.numero, btrim(p_motivo), 'EMISOR');
    else
      perform public.fn_rq_avisar(v_rq, 'Pedido anulado: ' || v_rq.numero, btrim(p_motivo), 'REQUERIMIENTOS');
    end if;
    return p_id;
  end if;
  -- A Logística no le llega del RQ que espera el visto: nunca pasó a compra
  -- (20261203800000).
  if not v_espera_visto then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento anulado: ' || v_rq.numero, btrim(p_motivo), 'LOGISTICA');
  end if;
  -- A Almacén no le llega del RQ que espera el visto y que nunca le llegó.
  if not v_frenado then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento anulado: ' || v_rq.numero, btrim(p_motivo), 'ALMACEN');
  end if;
  return p_id;
end;
$function$;

-- 3. Del aviso, quien lo recibe solo marca si lo leyó --------------------------------
-- Revocar el UPDATE de la tabla quita también el de cada columna; después se da
-- solo el de `leida_en`. La política `marcar_notificaciones` no cambia.
revoke update on public.notificaciones from public, anon, authenticated;
grant update (leida_en) on public.notificaciones to authenticated;

-- Los permisos de `anular_requerimiento` no cambian: `create or replace` los conserva.
do $$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.anular_requerimiento(uuid,text)'::regprocedure)
     <> 'a94633ec205bb21e200440f4e8eb5186' then
    raise exception 'anular_requerimiento no quedó como esta migración la escribe.';
  end if;
  if exists (select 1 from information_schema.column_privileges
              where table_schema = 'public' and table_name = 'notificaciones' and privilege_type = 'UPDATE'
                and grantee in ('authenticated', 'anon', 'PUBLIC') and column_name <> 'leida_en')
     or not has_column_privilege('authenticated', 'public.notificaciones', 'leida_en', 'UPDATE') then
    raise exception 'El permiso de escribir avisos no quedó solo en leida_en.';
  end if;
end $$;
