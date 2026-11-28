-- Un costo cerrado no cambia de lado: el de la OT no pasa al código, ni el del
-- código a la OT.
--
-- El costo de una OT se cierra por la OT (`cerrar_costo_ot`) o por su código
-- interno (`cerrar_costeo_codigo`), nunca por los dos: desde la 20261128150000
-- la base rechaza cerrar por la OT la que se costea por su código. Pero el lado
-- de cada OT se podía cambiar después del cierre:
--
--   · Una OT sin código, cerrada por la OT, se volvía «por código» si alguien
--     le ponía código interno a su unidad, la pasaba a otra unidad con código o
--     la cambiaba a mantenimiento o garantía (que van por el código de su OT).
--     El costeo del código sumaba entonces lo de esa OT, y su costo podía
--     cerrarse otra vez en Códigos internos. Lo encontró la auditoría del PR
--     #311, reproducido en el banco con Diseño poniéndole código a la unidad
--     de una OT ya cerrada (el UPDATE afectó 1 fila). DKS pidió cerrarlo el
--     2026-11-28.
--   · Y al revés: con el costo del código cerrado, quitarle el código a la
--     unidad (o pasar a fabricación una garantía cerrada por «OT n») la dejaba
--     cerrar otra vez por la OT. Lo encontró la auditoría de este mismo cambio.
--
-- Las puertas son dos y cada una lleva su disparador, sin lista de columnas y
-- con nombre `trg_zz_` para correr después de los que pudieran reescribir la
-- fila: cambiar el código de la unidad, y cambiar el tipo de trabajo, el número
-- o la unidad de la OT. Las funciones que las usan (Editar OT, Poner cliente a
-- la OT, la ficha de la unidad) pasan por ellas. Una fabricación nueva de un
-- vehículo que ya vino a reparación no choca: la OT que carga Administración
-- con su código nace con su propia unidad (`cargar_codigo_y_ot_de_cotizacion`).
--
-- La regla es la misma de `cerrar_costo_ot` y de la aplicación
-- (`codigoDeCosteoDeLaOt`): mantenimiento y garantía por el código de su OT, las
-- demás por el de su unidad; sin código o con PLANTA, por la OT. Queda en una
-- sola función, `codigo_de_costeo_de_la_ot`, que ahora usa también
-- `cerrar_costo_ot`.
--
-- Y una OT que abrió el taller sin cliente ya no se cierra hasta tenerlo: al
-- ponerle cliente puede pasar a la unidad con código que ese cliente ya tiene
-- (un vehículo que Metal Work fabricó y vuelve a reparación), y con el costo
-- cerrado en la OT quedaría sin poder recibir su cliente nunca. Lo encontró
-- también la auditoría de este cambio. En producción no hay OT sin cliente.
--
-- `cerrar_costo_ot` leía el código de la unidad sin bloquearla: si alguien le
-- cambiaba el código a la vez, cerraba con el de antes (la auditoría lo
-- reprodujo con dos sesiones). Ahora bloquea la OT y después lee la unidad con
-- `for share`, en el mismo orden OT → unidad que Editar OT y Poner cliente, así
-- que el cierre y el cambio de código se esperan y el segundo ve al primero.
--
-- Los disparadores son `security definer` porque quien cambia la unidad (Diseño,
-- Ventas) no lee `ot_cierres_costo` ni `codigo_interno_cierres`, y sin eso la
-- guarda no vería el cierre.
--
-- No cambia datos: en producción no hay ningún cierre de costo, ni de OT ni de
-- código (0 filas en ot_cierres_costo y en codigo_interno_cierres al
-- 2026-11-28). Antes de reemplazar `cerrar_costo_ot` se compara su texto con el
-- que conoce el repositorio; `create or replace` conserva sus permisos.

do $guarda$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p
   where p.oid = 'public.cerrar_costo_ot(uuid,text)'::regprocedure;
  if v_md5 not in ('9497829153e58213448cd819b48143ce', 'd682fb105df82f7d7fcae6543545b886') then
    raise exception 'cerrar_costo_ot cambió fuera del repositorio (md5 %): revisarla antes de reemplazarla.', v_md5;
  end if;
end;
$guarda$;

-- El código con que se costea una OT, o null si se costea por la OT.
create or replace function public.codigo_de_costeo_de_la_ot(p_tipo_trabajo text, p_numero text, p_codigo_unidad text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select nullif(
    case when p_tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') then public.codigo_de_la_ot(p_numero)
         else public.normalizar_codigo_interno(p_codigo_unidad) end,
    'PLANTA');
$$;
comment on function public.codigo_de_costeo_de_la_ot(text, text, text) is
  'El código interno con que se costea una OT (y en el que se cierra su costo), o null si se costea y se cierra por la OT: mantenimiento y garantía por el código de su OT, las demás por el de su unidad; sin código o con PLANTA, por la OT. La regla de codigoDeCosteoDeLaOt en la aplicación. Migración 20261128160000.';
revoke all on function public.codigo_de_costeo_de_la_ot(text, text, text) from public, anon, authenticated;

create or replace function public.cerrar_costo_ot(p_orden uuid, p_nota text default ''::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_estado text;
  v_numero text;
  v_tipo text;
  v_unidad uuid;
  v_cliente uuid;
  v_codigo_unidad text;
  v_sin_precio integer;
  v_sin_cambio integer;
  v_costo numeric;
  v_lineas jsonb;
  v_id uuid := gen_random_uuid();
  v_codigo text;
begin
  -- Decide quien controla el costo de la OT y, además, lo ve: no se firma una
  -- cifra que no se puede revisar (20261128100000).
  if not (public.es_admin()
          or ((public.tiene_permiso('costos.controlar_ot') or public.tiene_permiso('ordenes.editar'))
              and public.tiene_permiso('costos.ver'))) then
    raise exception 'No tienes permiso para cerrar el costo de la OT.'
      using errcode = 'insufficient_privilege';
  end if;

  select o.estado::text, o.numero, o.tipo_trabajo::text, o.unidad_id, o.cliente_id
    into v_estado, v_numero, v_tipo, v_unidad, v_cliente
    from public.ordenes_trabajo o
   where o.id = p_orden
     for update;
  if not found then
    raise exception 'La OT no existe.';
  end if;
  -- Después de la OT, la unidad, y bloqueada: un cambio de código a la vez se
  -- espera y se ve (20261128160000).
  select u.codigo_interno into v_codigo_unidad
    from public.unidades u
   where u.id = v_unidad
     for share;
  -- La OT que se costea por su código se cierra en Códigos internos, con todo
  -- lo del código: cerrarla aquí congelaría solo lo cargado a la OT (20261128150000).
  v_codigo := public.codigo_de_costeo_de_la_ot(v_tipo, v_numero, v_codigo_unidad);
  if v_codigo is not null then
    raise exception 'La OT % se costea por su código %: su costo se cierra en Códigos internos, no en la OT.', v_numero, v_codigo;
  end if;
  if v_estado not in ('TERMINADA', 'ENTREGADA', 'FACTURADA') then
    raise exception 'La OT % sigue en producción: el costo se cierra cuando el trabajo terminó.', v_numero;
  end if;
  if exists (select 1 from public.ot_cierres_costo c where c.orden_id = p_orden) then
    raise exception 'El costo de la OT % ya está cerrado.', v_numero;
  end if;
  -- La OT que abrió el taller sin cliente puede pasar, al ponérselo, a la unidad
  -- con código que ese cliente ya tiene: hasta saber de quién es, no se sabe de
  -- qué lado se cierra (20261128160000).
  if v_cliente is null then
    raise exception 'La OT % todavía no tiene cliente: ponle su cliente antes de cerrar el costo.', v_numero
      using errcode = 'check_violation';
  end if;

  select count(*) filter (where s.fuente = 'MATERIALES_SIN_PRECIO'),
         count(*) filter (where s.moneda = 'USD' and s.monto_pen is null),
         coalesce(sum(s.monto_pen), 0),
         coalesce(jsonb_agg(jsonb_build_object(
           'fuente', s.fuente, 'fecha', s.fecha, 'concepto', s.concepto, 'moneda', s.moneda,
           'monto', s.monto, 'tipo_cambio', s.tipo_cambio, 'monto_pen', s.monto_pen)
           order by s.fuente, s.fecha), '[]'::jsonb)
    into v_sin_precio, v_sin_cambio, v_costo, v_lineas
    from public.costeo_ot_en_soles(p_orden) s;

  if v_sin_precio > 0 then
    raise exception 'La OT % tiene % despacho(s) sin precio: valorízalos antes de cerrar el costo.', v_numero, v_sin_precio;
  end if;
  if v_sin_cambio > 0 then
    raise exception 'La OT % tiene % línea(s) en dólares sin tipo de cambio de su fecha: regístralo en Tipo de cambio.', v_numero, v_sin_cambio;
  end if;

  insert into public.ot_cierres_costo (id, orden_id, costo_pen, lineas, nota, cerrado_por, cerrado_en)
  values (v_id, p_orden, v_costo, v_lineas, coalesce(btrim(p_nota), ''), public.usuario_actual(), now());

  -- La bitácora la lee todo el que ve la OT; la cifra, solo quien ve el costo
  -- (en ot_cierres_costo). El evento dice que se cerró, no en cuánto.
  perform public.ot_registrar_evento_interna(
    p_orden, 'DOCUMENTO',
    'Costo de la OT cerrado',
    jsonb_build_object('cierre', v_id),
    null, public.usuario_actual());

  return v_id;
end;
$function$;

comment on function public.cerrar_costo_ot(uuid, text) is
  'Congela el costo en soles de una OT terminada que se costea por la OT (sin código interno, o con PLANTA). La que se costea por su código se cierra en Códigos internos (20261128150000). Lo cierra quien controla el costo (costos.controlar_ot u ordenes.editar) y además lo ve (costos.ver): Costos y Materiales y Administración (20261128100000). Bloquea la OT y después su unidad, para que un cambio de código a la vez no se cruce, y espera a que la OT tenga cliente (20261128160000).';

-- La unidad: no toma un código si una de sus OT ya tiene el costo cerrado en la
-- OT, ni deja un código cuyo costo ya está cerrado.
create or replace function public.fn_unidad_con_costo_cerrado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_antes text := nullif(public.normalizar_codigo_interno(old.codigo_interno), 'PLANTA');
  v_despues text := nullif(public.normalizar_codigo_interno(new.codigo_interno), 'PLANTA');
  v_numero text;
begin
  if v_antes is not distinct from v_despues then
    return new;
  end if;
  if v_despues is not null then
    select o.numero into v_numero
      from public.ordenes_trabajo o
      join public.ot_cierres_costo c on c.orden_id = o.id
     where o.unidad_id = new.id
       and o.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
     order by o.numero
     limit 1;
    if v_numero is not null then
      raise exception 'La OT % de esta unidad ya tiene el costo cerrado en la OT: la unidad no puede tomar el código %.', v_numero, v_despues
        using errcode = 'check_violation';
    end if;
  end if;
  if v_antes is not null
     and exists (select 1 from public.codigo_interno_cierres k where k.codigo = v_antes and k.reabierto_en is null) then
    raise exception 'El costo del código % ya está cerrado: la unidad no cambia de código mientras siga cerrado.', v_antes
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_unidad_con_costo_cerrado() is
  'La unidad no toma un código interno si una de sus OT ya tiene el costo cerrado en la OT, ni deja un código con el costo cerrado (sin reabrir): ese costo se cerraría otra vez del otro lado. Migración 20261128160000.';
revoke all on function public.fn_unidad_con_costo_cerrado() from public, anon, authenticated;

create or replace trigger trg_zz_unidades_costo_cerrado
  before update on public.unidades
  for each row execute function public.fn_unidad_con_costo_cerrado();

-- La OT: con el costo cerrado, no cambia de lado por su tipo de trabajo, su
-- número ni su unidad.
create or replace function public.fn_ot_con_costo_cerrado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_codigo_nueva text;
  v_codigo_vieja text;
  v_antes text;
  v_despues text;
begin
  if new.tipo_trabajo is not distinct from old.tipo_trabajo
     and new.unidad_id is not distinct from old.unidad_id
     and new.numero is not distinct from old.numero then
    return new;
  end if;
  -- La fila de la OT ya está bloqueada: la unidad va después, como en cerrar_costo_ot.
  select u.codigo_interno into v_codigo_nueva from public.unidades u where u.id = new.unidad_id for share;
  if new.unidad_id is not distinct from old.unidad_id then
    v_codigo_vieja := v_codigo_nueva;
  else
    select u.codigo_interno into v_codigo_vieja from public.unidades u where u.id = old.unidad_id for share;
  end if;
  v_antes := public.codigo_de_costeo_de_la_ot(old.tipo_trabajo::text, old.numero, v_codigo_vieja);
  v_despues := public.codigo_de_costeo_de_la_ot(new.tipo_trabajo::text, new.numero, v_codigo_nueva);
  if v_antes is not distinct from v_despues then
    return new;
  end if;
  if v_despues is not null
     and exists (select 1 from public.ot_cierres_costo c where c.orden_id = new.id) then
    raise exception 'La OT % ya tiene el costo cerrado en la OT: no puede pasar a un tipo de trabajo ni a una unidad que se costean por código.', new.numero
      using errcode = 'check_violation';
  end if;
  if v_antes is not null
     and exists (select 1 from public.codigo_interno_cierres k where k.codigo = v_antes and k.reabierto_en is null) then
    raise exception 'El costo del código % ya está cerrado: la OT % no sale de él mientras siga cerrado.', v_antes, old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_ot_con_costo_cerrado() is
  'La OT con el costo cerrado no cambia de lado: la cerrada en la OT no pasa a un código interno, y la de un código con el costo cerrado (sin reabrir) no sale de él. Mira el tipo de trabajo, el número y la unidad. Migración 20261128160000.';
revoke all on function public.fn_ot_con_costo_cerrado() from public, anon, authenticated;

create or replace trigger trg_zz_ordenes_trabajo_costo_cerrado
  before update on public.ordenes_trabajo
  for each row execute function public.fn_ot_con_costo_cerrado();
