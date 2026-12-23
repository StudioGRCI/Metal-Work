-- La unidad de un material con saldo no se cambia, y Almacén la confirma (2026-12-23).
--
-- La supervisión del código del 23/12/2026 encontró que «110 KG» podía pasar a
-- «110 CAJA» sin que nadie contara nada. La unidad es lo que ata el saldo: si
-- cambia con material adentro, la cantidad queda igual y dice otra cosa, y con
-- ella el kardex, el RQ que lo tiene separado y su precio. Pasaba por tres lados:
--
--   · Diseño, con «Corregir» o «Retirar» en Materiales, sin que la pantalla
--     dijera que había stock. Retirado, lo que hay en el estante desaparece de
--     Stock, Inventario y Valorización, y el RQ que lo tenía listo ya no sale.
--   · La planilla de ingresos y la revisión de stock de un RQ, que cambiaban la
--     unidad «por confirmar» de un material ya contado: miraban si tenía
--     movimientos, y un conteo no es un movimiento.
--
-- Y al revés, a Almacén no se le daba dónde confirmar la unidad: el ingreso y el
-- conteo del kardex escondían los materiales con la unidad por confirmar, y al
-- escribir su nombre con otra unidad nacía un código repetido.
--
-- Desde ahora:
--
--   · `lo_que_ata_la_unidad` es la única regla: la unidad no cambia con saldo,
--     con movimientos en el kardex, ni con un RQ o una OC abiertos en la unidad
--     de hoy. Contada por error, se corrige: un conteo de 0 deja el saldo en 0.
--   · Un disparador se la aplica a quien cambia la tabla directo (Diseño y el
--     administrador), que además no retira un material con saldo, pedido en un RQ
--     o una OC abiertos, ni con un préstamo entre códigos por reponer, y no
--     confirma la unidad de lo que ya está contado: eso es de Almacén. Volverlo a
--     poner en uso sigue libre: así se deshace la unión de un repetido.
--   · Almacén confirma la unidad al registrar un ingreso
--     (`registrar_ingreso_con_unidad`) o un conteo (`registrar_conteo_con_unidad`).
--   · Si Almacén la cambia y el material está en la lista de una unidad en
--     trabajo, Diseño recibe un aviso para revisar la cantidad: sus «20 UND» se
--     leerían «20 KG» sin que nadie se lo dijera.
--   · `materiales.unidad_desde` guarda desde cuándo se cuenta en la de hoy. El
--     precio que Logística fijó antes era por la otra y deja de valer
--     (`20270106120000`): S/ 5 por UND no son S/ 5 por KG.
--   · La planilla y la revisión de un RQ siguen la misma regla. Y un insumo
--     pedido en otra unidad que la confirmada ya no se da por revisado: como
--     ahora Almacén la confirma al contar, un RQ de antes podía quedar en la otra.
--   · El material escrito a mano que ya está en el catálogo con la unidad por
--     confirmar es ese y no uno nuevo; si hay varios con el mismo nombre, se
--     pide elegir.
--
-- Nada se corrige hacia atrás: no toca ningún material, movimiento ni conteo.
-- Idempotente. Los permisos no cambian: Diseño corrige el catálogo
-- (`diseno.planos`) y Almacén recibe y cuenta (`almacen.recibir`).

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "registrar_ingreso_material_libre(uuid,uuid,text,uuid,numeric,text,text,numeric,text)": ["68f51e540f6e3cc013a17b33cd792132", "c29b4909267b20cb9c369db975361608"],
    "registrar_ingreso_planilla_libre(uuid,uuid,uuid,text,uuid,numeric,text,text,numeric,text,timestamptz)": ["c80d9e4744f358c4208222d4b023c052", "f0e037153f62d115a3713647be2165d1"],
    "rq_revisar_stock(uuid,jsonb,text)": ["a053b622d62d805a914bcf5d44eb037c", "042a841ca1ccdb4d2566c4475457df1c"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

alter table public.materiales add column if not exists unidad_desde timestamptz;
comment on column public.materiales.unidad_desde is
  'Desde cuándo se cuenta en la unidad de hoy; null si nunca cambió. La pone el disparador trg_material_en_uso, y los precios de Logística de antes no valen.';

-- 1. La regla: qué ata a un material ----------------------------------------------------------------

-- Los RQ y las OC que todavía esperan ese material, con la unidad en que lo
-- piden. La línea de un RQ guarda la suya; la de una OC no: es la del RQ que
-- compra o, en una compra directa, la que tenga hoy el material.
-- `p_sin_rq` deja fuera un RQ y lo que se compró para él: el que se está revisando.
create or replace function public.pedidos_abiertos_del_material(p_material uuid, p_sin_rq uuid default null)
returns table(numero text, unidad_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select r.numero, l.unidad_medida_id
    from public.requerimiento_lineas l
    join public.requerimientos r on r.id = l.requerimiento_id
   where l.material_id = p_material and r.estado not in ('ENTREGADO', 'ANULADO')
     and r.id is distinct from p_sin_rq
  union
  select public.nombre_de_oc(c.numero, c.referencia), coalesce(l.unidad_medida_id, m.unidad_medida_id)
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    join public.materiales m on m.id = d.material_id
    left join public.requerimiento_lineas l on l.orden_compra_detalle_id = d.id
    cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
   where d.material_id = p_material
     and c.anulada_en is null and c.recibida_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and k.neto + k.sin_reponer < d.cantidad::numeric
     and (p_sin_rq is null or l.requerimiento_id is distinct from p_sin_rq);
$function$;
comment on function public.pedidos_abiertos_del_material(uuid, uuid) is
  'Los RQ y las OC abiertos que esperan ese material, con la unidad en que lo piden. Interna.';
revoke all on function public.pedidos_abiertos_del_material(uuid, uuid) from public, anon, authenticated;

-- Por qué ese material no puede pasar a esa unidad; null si puede. Una sola
-- regla para Diseño, el ingreso, el conteo, la planilla y la revisión de un RQ.
create or replace function public.lo_que_ata_la_unidad(p_material uuid, p_unidad uuid, p_sin_rq uuid default null)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_m       public.materiales%rowtype;
  v_unidad  text;
  v_saldo   numeric;
  v_pedidos text;
begin
  select * into v_m from public.materiales where id = p_material;
  if not found or p_unidad is null or v_m.unidad_medida_id = p_unidad then
    return null;
  end if;
  select codigo into v_unidad from public.unidades_medida where id = v_m.unidad_medida_id;
  v_saldo := public.saldo_material_interno(p_material);
  if v_saldo <> 0 then
    return format('hay %s %s en el almacén', trim_scale(v_saldo), v_unidad);
  end if;
  if exists (select 1 from public.movimientos_materiales x where x.material_id = p_material) then
    return format('ya tiene movimientos en el kardex, contados en %s', v_unidad);
  end if;
  select string_agg(distinct p.numero, ', ' order by p.numero) into v_pedidos
    from public.pedidos_abiertos_del_material(p_material, p_sin_rq) p where p.unidad_id is distinct from p_unidad;
  if v_pedidos is not null then
    return format('está pedido en %s con otra unidad', v_pedidos);
  end if;
  return null;
end;
$function$;
comment on function public.lo_que_ata_la_unidad(uuid, uuid, uuid) is
  'Por qué ese material no puede pasar a esa unidad (saldo, movimientos o pedidos abiertos; el RQ `p_sin_rq` no cuenta), dicho para la pantalla; null si puede. Interna.';
revoke all on function public.lo_que_ata_la_unidad(uuid, uuid, uuid) from public, anon, authenticated;

-- 2. Quien cambia el catálogo directo ---------------------------------------------------------------

-- Lo que el disparador necesita saber, para quien puede cambiar la tabla. El
-- disparador corre como quien llama y no lee el saldo ni los RQ de otras áreas:
-- los pregunta aquí. Sin el permiso de la política, se niega.
create or replace function public.por_que_sigue_el_material(p_material uuid, p_unidad uuid, p_retirar boolean)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_saldo   numeric;
  v_unidad  text;
  v_actual  uuid;
  v_pedidos text;
begin
  perform public.exigir_permiso('diseno.planos');
  select um.codigo, um.id into v_unidad, v_actual
    from public.materiales m join public.unidades_medida um on um.id = m.unidad_medida_id where m.id = p_material;
  v_saldo := public.saldo_material_interno(p_material);
  if not coalesce(p_retirar, false) then
    -- La misma unidad es confirmarla: lo que ya está contado lo confirma Almacén.
    if p_unidad = v_actual then
      return case when v_saldo <> 0 then format('hay %s %s en el almacén', trim_scale(v_saldo), v_unidad) end;
    end if;
    return public.lo_que_ata_la_unidad(p_material, p_unidad);
  end if;
  select string_agg(distinct p.numero, ', ' order by p.numero) into v_pedidos
    from public.pedidos_abiertos_del_material(p_material) p;
  return nullif(concat_ws(' y ',
    case when v_saldo <> 0 then format('hay %s %s en el almacén', trim_scale(v_saldo), v_unidad) end,
    'está pedido en ' || v_pedidos,
    case when exists (select 1 from public.prestamos_entre_codigos x
                       where x.material_id = p_material and x.estado in ('PENDIENTE', 'REPOSICION_PEDIDA'))
         then 'tiene un préstamo entre códigos por reponer' end), '');
end;
$function$;
comment on function public.por_que_sigue_el_material(uuid, uuid, boolean) is
  'Por qué ese material no se retira, no pasa a esa unidad o no se confirma en la suya, para el disparador trg_material_en_uso. Pide el permiso de la política editar_materiales.';
revoke all on function public.por_que_sigue_el_material(uuid, uuid, boolean) from public, anon;
grant execute on function public.por_que_sigue_el_material(uuid, uuid, boolean) to authenticated;

-- Sin `security definer` a propósito: las funciones de la base que unen
-- repetidos, reciben o revisan corren como dueñas y llevan su propia regla.
create or replace function public.fn_material_en_uso()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_porque text;
begin
  -- Desde cuándo se cuenta así: nadie la escribe a mano. Uno nuevo no la trae.
  if tg_op = 'INSERT' then
    new.unidad_desde := null;
    return new;
  end if;
  new.unidad_desde := case when new.unidad_medida_id is distinct from old.unidad_medida_id then now() else old.unidad_desde end;
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if old.activo and not new.activo then
    v_porque := public.por_que_sigue_el_material(old.id, null, true);
    if v_porque is not null then
      raise exception 'No se retira «%»: %. Se retira cuando no quede saldo ni nada pedido.', old.descripcion, v_porque
        using errcode = 'check_violation';
    end if;
  end if;
  if new.unidad_medida_id is distinct from old.unidad_medida_id then
    v_porque := public.por_que_sigue_el_material(old.id, new.unidad_medida_id, false);
    if v_porque is not null then
      raise exception 'La unidad de «%» no se cambia: %.%', old.descripcion, v_porque,
        case when old.unidad_pendiente then ' La confirma Almacén al contarlo o al recibirlo.'
             else ' Se cambia cuando no tenga saldo, movimientos ni pedidos en ella; si no, va como otro material.' end
        using errcode = 'check_violation';
    end if;
  elsif old.unidad_pendiente and not new.unidad_pendiente then
    v_porque := public.por_que_sigue_el_material(old.id, old.unidad_medida_id, false);
    if v_porque is not null then
      raise exception 'La unidad de «%» la confirma Almacén al contarlo o al recibirlo: %.', old.descripcion, v_porque
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$function$;
comment on function public.fn_material_en_uso() is
  'Disparador: anota desde cuándo se cuenta en la unidad de hoy, y quien edita el catálogo no retira un material con saldo o pedido, ni le cambia la unidad a lo que ya está contado o pedido en ella, ni confirma la de lo que tiene saldo (la confirma Almacén).';
revoke all on function public.fn_material_en_uso() from public, anon, authenticated;

create or replace trigger trg_material_en_uso
  before update of activo, unidad_medida_id, unidad_pendiente, unidad_desde on public.materiales
  for each row
  when (old.activo is distinct from new.activo or old.unidad_medida_id is distinct from new.unidad_medida_id
        or old.unidad_pendiente is distinct from new.unidad_pendiente or old.unidad_desde is distinct from new.unidad_desde)
  execute function public.fn_material_en_uso();
create or replace trigger trg_material_nuevo
  before insert on public.materiales
  for each row
  when (new.unidad_desde is not null and current_user in ('authenticated', 'anon'))
  execute function public.fn_material_en_uso();

-- 3. Almacén confirma la unidad ---------------------------------------------------------------------

-- La única que escribe la unidad que Almacén dice. Si es otra y el material está
-- en la lista de un código con una OT abierta o sin OT todavía (la cuenta de
-- `unir_repetidos_interno`), o en la de una OT abierta, Diseño lo sabe.
create or replace function public.poner_unidad_del_material(p_material uuid, p_unidad uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_m       public.materiales%rowtype;
  v_antes   text;
  v_nueva   text;
  v_codigos text[];
  v_ots     text[];
begin
  select * into v_m from public.materiales where id = p_material for update;
  update public.materiales set unidad_medida_id = p_unidad, unidad_pendiente = false where id = p_material;
  if v_m.unidad_medida_id = p_unidad then
    return;
  end if;
  select array_agg(distinct x.codigo_interno order by x.codigo_interno) into v_codigos
    from public.codigo_materiales x
    cross join lateral (
      select count(*) filter (where o.estado::text <> 'ANULADA') as suyas,
             count(*) filter (where o.estado::text not in ('ENTREGADA', 'FACTURADA', 'ANULADA')) as abiertas
        from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
       where public.normalizar_codigo_interno(u.codigo_interno) = public.normalizar_codigo_interno(x.codigo_interno)) c
   where x.material_id = p_material and x.quitado_en is null and (c.abiertas > 0 or c.suyas = 0);
  select array_agg(distinct 'la OT ' || o.numero order by 'la OT ' || o.numero) into v_ots
    from public.ot_materiales x join public.ordenes_trabajo o on o.id = x.orden_id
   where x.material_id = p_material and o.estado::text not in ('ENTREGADA', 'FACTURADA', 'ANULADA');
  if v_codigos is null and v_ots is null then
    return;
  end if;
  select codigo into v_antes from public.unidades_medida where id = v_m.unidad_medida_id;
  select codigo into v_nueva from public.unidades_medida where id = p_unidad;
  perform public.avisar_a_diseno(
    left('Revisa una cantidad: «' || v_m.descripcion, 180) || '» va en ' || v_nueva,
    left('Almacén la cuenta en ' || v_nueva || ' y figuraba en ' || v_antes || '. Está en la lista de materiales de '
         || array_to_string(coalesce(v_codigos, '{}') || coalesce(v_ots, '{}'), ', '), 440) || ': revisa si la cantidad sigue bien.',
    case when cardinality(v_codigos) = 1
         then '/diseno/codigo?vista=materiales&codigo=' || replace(replace(v_codigos[1], '/', '%2F'), ' ', '+')
         else '/materiales?buscar=' || replace(replace(v_m.codigo, '/', '%2F'), ' ', '+') end,
    'materiales', p_material);
end;
$function$;
comment on function public.poner_unidad_del_material(uuid, uuid) is
  'Escribe la unidad que Almacén confirma y, si es otra que la provisional, avisa a Diseño cuando el material está en una lista en trabajo. No mira si puede: eso es de quien la llama. Interna.';
revoke all on function public.poner_unidad_del_material(uuid, uuid) from public, anon, authenticated;

-- La unidad con que Almacén lo cuenta queda confirmada. Si es otra que la
-- provisional, solo cuando nada está contado ni pedido en la de antes.
create or replace function public.confirmar_unidad_del_material(p_material uuid, p_unidad uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_m      public.materiales%rowtype;
  v_antes  text;
  v_nueva  text;
  v_porque text;
begin
  select * into v_m from public.materiales where id = p_material and activo for update;
  if not found then
    raise exception 'El material no está activo.' using errcode = 'check_violation';
  end if;
  select codigo into v_nueva from public.unidades_medida where id = p_unidad and (activo or id = v_m.unidad_medida_id);
  if not found then
    raise exception 'Elige la unidad en que se cuenta el material.' using errcode = 'check_violation';
  end if;
  select codigo into v_antes from public.unidades_medida where id = v_m.unidad_medida_id;
  if not v_m.unidad_pendiente then
    if v_m.unidad_medida_id <> p_unidad then
      raise exception '«%» ya se cuenta en %: vuelve a cargar la pantalla.', v_m.descripcion, v_antes using errcode = 'check_violation';
    end if;
    return;
  end if;
  v_porque := public.lo_que_ata_la_unidad(p_material, p_unidad);
  if v_porque is not null then
    raise exception '«%» no puede pasar de % a %: %.%', v_m.descripcion, v_antes, v_nueva, v_porque,
      -- Con solo conteos hay salida: contarlo en 0 y volver a contarlo en la buena.
      case when public.saldo_material_interno(p_material) <> 0
                and not exists (select 1 from public.movimientos_materiales x where x.material_id = p_material)
           then format(' Si de verdad va en %s, registra primero un conteo de 0 y después vuelve a registrarlo en %s.', v_nueva, v_nueva)
           else format(' Regístralo en %s.', v_antes) end
      using errcode = 'check_violation';
  end if;
  perform public.poner_unidad_del_material(p_material, p_unidad);
end;
$function$;
comment on function public.confirmar_unidad_del_material(uuid, uuid) is
  'La unidad con que Almacén cuenta un material queda confirmada; la cambia solo si nada está contado ni pedido en la provisional. Interna.';
revoke all on function public.confirmar_unidad_del_material(uuid, uuid) from public, anon, authenticated;

-- El ingreso de un material del catálogo con la unidad por confirmar.
create or replace function public.registrar_ingreso_con_unidad(
  p_id uuid, p_material uuid, p_unidad uuid, p_cantidad numeric, p_origen text, p_documento text, p_precio numeric, p_moneda text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_unidad uuid;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_origen is null or p_origen not in ('SALDO_INICIAL', 'INGRESO_GENERAL') then
    raise exception 'La unidad se confirma con un ingreso general o un saldo inicial.' using errcode = 'check_violation';
  end if;
  -- El mismo envío otra vez: el ingreso ya entró y la unidad ya quedó.
  if exists (select 1 from public.movimientos_materiales where id = p_id) then
    select m.unidad_medida_id into v_unidad
      from public.movimientos_materiales x join public.materiales m on m.id = x.material_id where x.id = p_id;
    if v_unidad is distinct from p_unidad then
      raise exception 'Ese ingreso ya quedó registrado la primera vez que lo enviaste, con otra unidad: recarga la pantalla para ver cómo quedó.'
        using errcode = 'unique_violation';
    end if;
  else
    perform public.confirmar_unidad_del_material(p_material, p_unidad);
  end if;
  return public.registrar_ingreso_almacen(p_id, p_material, p_cantidad, p_origen, p_documento, p_precio, p_moneda, null);
end;
$function$;
comment on function public.registrar_ingreso_con_unidad(uuid, uuid, uuid, numeric, text, text, numeric, text) is
  'Ingreso de Almacén que confirma la unidad del material. Pide almacen.recibir.';
revoke all on function public.registrar_ingreso_con_unidad(uuid, uuid, uuid, numeric, text, text, numeric, text) from public, anon;
grant execute on function public.registrar_ingreso_con_unidad(uuid, uuid, uuid, numeric, text, text, numeric, text) to authenticated;

-- El conteo de un material con la unidad por confirmar. Contar 0 no confirma
-- nada: no hay con qué decir cómo se cuenta, y es el paso para corregir la
-- unidad de lo que se contó mal.
create or replace function public.registrar_conteo_con_unidad(
  p_id uuid, p_material uuid, p_unidad uuid, p_cantidad_fisica numeric, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_unidad uuid;
begin
  perform public.exigir_permiso('almacen.recibir');
  if coalesce(p_cantidad_fisica, 0) > 0 then
    if exists (select 1 from public.conteos_inventario where id = p_id) then
      select m.unidad_medida_id into v_unidad
        from public.conteos_inventario x join public.materiales m on m.id = x.material_id where x.id = p_id;
      if v_unidad is distinct from p_unidad then
        raise exception 'Ese conteo ya quedó registrado la primera vez que lo enviaste, con otra unidad: recarga la pantalla para ver cómo quedó.'
          using errcode = 'unique_violation';
      end if;
    else
      perform public.confirmar_unidad_del_material(p_material, p_unidad);
    end if;
  end if;
  return public.registrar_conteo_almacen(p_id, p_material, p_cantidad_fisica, p_motivo);
end;
$function$;
comment on function public.registrar_conteo_con_unidad(uuid, uuid, uuid, numeric, text) is
  'Conteo físico que confirma la unidad del material (un conteo de 0 no la confirma). Pide almacen.recibir y ser de Almacén.';
revoke all on function public.registrar_conteo_con_unidad(uuid, uuid, uuid, numeric, text) from public, anon;
grant execute on function public.registrar_conteo_con_unidad(uuid, uuid, uuid, numeric, text) to authenticated;

-- El material escrito a mano que ya está en el catálogo: en su unidad, o esperando que se confirme.
create or replace function public.registrar_ingreso_material_libre(p_id uuid, p_material_nuevo uuid, p_descripcion text, p_unidad uuid, p_cantidad numeric, p_origen text, p_documento text, p_precio numeric, p_moneda text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_descripcion text := upper(regexp_replace(btrim(coalesce(p_descripcion, '')), '\s+', ' ', 'g'));
  v_material uuid;
  v_categoria uuid;
  v_iguales integer;
  v_codigos text;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_id is null or p_material_nuevo is null or length(v_descripcion) not between 3 and 200 then
    raise exception 'Escribe el nombre del material (de 3 a 200 letras).' using errcode = 'check_violation';
  end if;
  if p_origen is null or p_origen not in ('SALDO_INICIAL', 'INGRESO_GENERAL') then
    raise exception 'Un material escrito a mano entra como ingreso general o saldo inicial.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.unidades_medida where id = p_unidad and activo) then
    raise exception 'Elige la unidad en que se cuenta el material.' using errcode = 'check_violation';
  end if;

  -- Reintento del mismo envío: el ingreso ya entró.
  if exists (select 1 from public.movimientos_materiales where id = p_id) then
    select x.material_id into v_material
      from public.movimientos_materiales x join public.materiales m on m.id = x.material_id
     where x.id = p_id and m.unidad_medida_id = p_unidad
       and public.unaccent(public.nombre_de_material(m.descripcion)) = public.unaccent(v_descripcion);
    if v_material is null then
      raise exception 'Ese ingreso ya quedó registrado la primera vez que lo enviaste, con otro material o con otra unidad: recarga la pantalla para ver cómo quedó.'
        using errcode = 'unique_violation';
    end if;
    return public.registrar_ingreso_almacen(p_id, v_material, p_cantidad, p_origen, p_documento, p_precio, p_moneda, null);
  end if;

  -- El mismo nombre con la misma unidad es el mismo material, aunque se escriba
  -- sin tildes: no se duplica.
  select id into v_material from public.materiales
   where activo and not unidad_pendiente and unidad_medida_id = p_unidad
     and public.unaccent(public.nombre_de_material(descripcion)) = public.unaccent(v_descripcion)
   order by creado_en limit 1;

  -- El que espera su unidad también es ese, en la unidad que sea: el ingreso la
  -- confirma. Con varios del mismo nombre no se elige por quien escribe.
  if v_material is null then
    select count(*), string_agg(codigo, ', ' order by codigo), (array_agg(id))[1]
      into v_iguales, v_codigos, v_material
      from public.materiales
     where activo and unidad_pendiente
       and public.unaccent(public.nombre_de_material(descripcion)) = public.unaccent(v_descripcion);
    if v_iguales > 1 then
      raise exception 'Hay % materiales «%» en el catálogo con la unidad por confirmar (%): elige de la lista el que es.',
        v_iguales, v_descripcion, v_codigos using errcode = 'check_violation';
    end if;
    if v_iguales = 1 then
      perform public.confirmar_unidad_del_material(v_material, p_unidad);
    end if;
  end if;

  if v_material is null then
    select id into v_categoria from public.categorias_material where codigo = 'ALM_POR_CLASIFICAR';
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, activo, creado_por, observaciones)
    values (p_material_nuevo, 'PROV-' || upper(left(replace(p_material_nuevo::text, '-', ''), 10)), v_descripcion,
            v_categoria, p_unidad, true, public.usuario_actual(),
            'Dado de alta por Almacén al registrar un ingreso; falta clasificarlo.')
    on conflict (id) do nothing;
    v_material := p_material_nuevo;
  end if;

  return public.registrar_ingreso_almacen(p_id, v_material, p_cantidad, p_origen, p_documento, p_precio, p_moneda, null);
end;
$function$;

-- 4. La planilla y la revisión de stock de un RQ también miran el saldo ------------------------------
create or replace function public.registrar_ingreso_planilla_libre(p_id uuid, p_material uuid, p_material_nuevo uuid, p_descripcion text, p_unidad uuid, p_cantidad numeric, p_origen text, p_documento text, p_precio numeric, p_moneda text, p_fecha timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_descripcion text := upper(regexp_replace(btrim(coalesce(p_descripcion, '')), '\s+', ' ', 'g'));
  v_material uuid;
  v_categoria uuid;
  v_actual public.materiales%rowtype;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_id is null then
    raise exception 'La fila de la planilla no tiene identificador. Vuelve a cargarla.' using errcode = 'check_violation';
  end if;

  -- Reintento de la misma fila: el ingreso ya entró, se devuelve el mismo.
  select material_id into v_material from public.movimientos_materiales where id = p_id;
  if found then
    return public.registrar_ingreso_planilla(p_id, v_material, p_cantidad, p_origen, p_documento, p_precio, p_moneda, p_fecha);
  end if;

  if p_unidad is not null and not exists (select 1 from public.unidades_medida where id = p_unidad and activo) then
    raise exception 'La unidad escrita en la planilla no está registrada.' using errcode = 'check_violation';
  end if;

  if p_material is not null then
    select * into v_actual from public.materiales where id = p_material and activo for update;
    if not found then
      raise exception 'El material elegido ya no está activo. Vuelve a cargar la planilla.' using errcode = 'check_violation';
    end if;
    v_material := p_material;
  else
    if p_material_nuevo is null or length(v_descripcion) not between 3 and 200 then
      raise exception 'Escribe la descripción del material (de 3 a 200 letras).' using errcode = 'check_violation';
    end if;
    if p_unidad is null then
      raise exception 'Indica la unidad en que se cuenta el material nuevo.' using errcode = 'check_violation';
    end if;
    -- El mismo nombre con la misma unidad es el mismo material: no se duplica.
    select id into v_material from public.materiales
     where activo and unidad_medida_id = p_unidad
       and upper(regexp_replace(btrim(descripcion), '\s+', ' ', 'g')) = v_descripcion
     order by creado_en limit 1;
    if v_material is null then
      select id into v_categoria from public.categorias_material where codigo = 'ALM_POR_CLASIFICAR';
      insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, activo, creado_por, observaciones)
      values (p_material_nuevo, 'PROV-' || upper(left(replace(p_material_nuevo::text, '-', ''), 10)), v_descripcion,
              v_categoria, p_unidad, true, public.usuario_actual(),
              'Dado de alta por Almacén al cargar la planilla; falta clasificarlo.')
      on conflict (id) do nothing;
      v_material := p_material_nuevo;
    end if;
    select * into v_actual from public.materiales where id = v_material for update;
  end if;

  -- Contarlo confirma la unidad que seguía provisional, y no la cambia si algo
  -- ya está contado o pedido en ella (`lo_que_ata_la_unidad`).
  if v_actual.unidad_pendiente then
    perform public.confirmar_unidad_del_material(v_material, coalesce(p_unidad, v_actual.unidad_medida_id));
  elsif p_unidad is not null and p_unidad <> v_actual.unidad_medida_id then
    raise exception 'El material % se cuenta en otra unidad. Corrige la unidad en la planilla o déjala vacía.', v_actual.codigo
      using errcode = 'check_violation';
  end if;

  return public.registrar_ingreso_planilla(p_id, v_material, p_cantidad, p_origen, p_documento, p_precio, p_moneda, p_fecha);
end;
$function$;

create or replace function public.rq_revisar_stock(p_id uuid, p_lineas jsonb, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq       public.requerimientos%rowtype;
  v_yo       uuid := public.usuario_actual();
  v_nota     text := nullif(btrim(coalesce(p_nota, '')), '');
  v_total    int;
  v_faltan   int;
  v_detalle  text;
  v_area     text;
  v_malo     int;
  v_linea    record;
  v_elegido  text;
  v_material public.materiales%rowtype;
  v_unidad   text;
  -- Logística lo compró antes de esta revisión (regla 17): se anota lo que
  -- había, sin cambiar dónde está el RQ.
  v_tarde    boolean;
  v_porque   text;
begin
  perform public.exigir_permiso('almacen.recibir');
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe.'; end if;
  if v_rq.estado = 'ANULADO' then
    raise exception 'El requerimiento % se anuló: ya no se revisa.', v_rq.numero using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_nota, '')) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' then
    raise exception 'Anota cuánto hay de cada insumo.' using errcode = 'check_violation';
  end if;

  select count(*) into v_total from public.requerimiento_lineas where requerimiento_id = p_id;
  -- Cada insumo una vez, todos los del RQ, con una cantidad de 0 a lo pedido.
  select count(*) into v_malo
    from (select (x->>'item') as item, (x->>'en_stock') as en_stock from jsonb_array_elements(p_lineas) x) e
    left join public.requerimiento_lineas l
      on l.requerimiento_id = p_id and l.item = case when e.item ~ '^[0-9]{1,3}$' then e.item::int end
   where l.id is null
      or case when e.en_stock ~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then e.en_stock::numeric > l.cantidad else true end;
  if v_malo > 0 then
    raise exception 'Revisa lo que anotaste: cada insumo va de 0 a la cantidad pedida, con hasta tres decimales.'
      using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_lineas) <> v_total
     or (select count(distinct x->>'item') from jsonb_array_elements(p_lineas) x) <> v_total then
    raise exception 'Anota cuánto hay de cada insumo del requerimiento %, una vez cada uno.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) x
              where nullif(x->>'material_id', '') is not null
                and x->>'material_id' !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
    raise exception 'Vuelve a elegir el material de los insumos nuevos.' using errcode = 'check_violation';
  end if;

  -- Regla 15: el pedido que Requerimientos no validó en sus días pasa a
  -- Almacén sin validar, con el motivo que Almacén acaba de dar
  -- (`entre_areas_seguir`). La validación queda pendiente.
  if v_rq.estado = 'PEDIDO' then
    if v_rq.area_id is null
       or exists (select 1 from public.areas a where a.id = v_rq.area_id and a.requerimiento is distinct from v_rq.tipo) then
      raise exception 'El pedido % llegó sin el área que lo necesita: Requerimientos la elige al validarlo.', v_rq.numero
        using errcode = 'check_violation';
    end if;
    if not public.entre_areas_deja_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', p_id, v_rq.numero,
                                          v_rq.codigo_interno, v_rq.creado_en) then
      raise exception 'El pedido % pasa a Almacén cuando Requerimientos lo valida.', v_rq.numero using errcode = 'check_violation';
    end if;
    perform set_config('metalwork.pedido_sin_validar', p_id::text, true);
    update public.requerimientos set estado = 'POR_ATENDER' where id = p_id;
    perform set_config('metalwork.pedido_sin_validar', '', true);
    select * into v_rq from public.requerimientos where id = p_id;
  end if;

  -- Solo el que se compró sin la revisión con esta regla (su pendiente sigue
  -- abierto): un RQ de antes, comprado sin revisión, no se revisa ahora.
  v_tarde := v_rq.estado = 'EN_ATENCION' and v_rq.revision_stock_en is null
             and exists (select 1 from public.pendientes_entre_areas p
                          where p.regla_codigo = 'STOCK_REVISADO_PARA_COMPRAR' and p.documento_tipo = 'REQUERIMIENTO'
                            and p.documento_id = p_id and p.estado = 'ABIERTO');

  -- Lo que se pasa del metrado sigue frenando (regla 16) también en la revisión
  -- tardía: el disparador del metrado solo mira el paso de «Por atender».
  if v_tarde then
    v_detalle := public.insumos_fuera_de_metrado(p_id);
    if v_detalle is not null then
      raise exception 'En el requerimiento %, % del metrado y espera el visto de Requerimientos: lo revisas cuando Requerimientos lo autorice o Diseño amplíe el metrado.',
        v_rq.numero, v_detalle using errcode = 'check_violation';
    end if;
  end if;

  if v_rq.estado <> 'POR_ATENDER' and not v_tarde then
    -- Un reintento con lo mismo que ya se anotó devuelve el mismo RQ.
    if not exists (
         select 1 from public.requerimiento_lineas l
          join jsonb_array_elements(p_lineas) x on (x->>'item')::int = l.item
         where l.requerimiento_id = p_id and l.cantidad_en_stock is distinct from (x->>'en_stock')::numeric) then
      return p_id;
    end if;
    raise exception 'El requerimiento % ya pasó la revisión de stock.', v_rq.numero using errcode = 'check_violation';
  end if;

  -- Los materiales, bloqueados en orden: un conteo a la vez que la revisión
  -- dejaba 20 UND contadas leídas como 20 KG.
  perform 1 from public.materiales m
    where m.id in (select l.material_id from public.requerimiento_lineas l where l.requerimiento_id = p_id
                   union
                   select d.material_id from public.requerimiento_lineas l
                     join public.orden_compra_material_detalles d on d.id = l.orden_compra_detalle_id where l.requerimiento_id = p_id
                   union
                   select nullif(x->>'material_id', '')::uuid from jsonb_array_elements(p_lineas) x)
    order by m.id for update;

  -- Cada insumo con su material del catálogo, antes de anotar el stock.
  for v_linea in
    select l.*, nullif(x->>'material_id', '')::uuid as elegido, um.codigo as unidad_codigo
      from public.requerimiento_lineas l
      join jsonb_array_elements(p_lineas) x on (x->>'item')::int = l.item
      left join public.unidades_medida um on um.id = l.unidad_medida_id
     where l.requerimiento_id = p_id
     order by l.item
  loop
    if v_linea.material_id is null and v_linea.material_nuevo then
      if v_linea.elegido is not null then
        select * into v_material from public.materiales where id = v_linea.elegido and activo;
        if not found then
          raise exception 'El material que elegiste para el insumo % ya no está activo. Elige otro o deja que se dé de alta.', v_linea.item
            using errcode = 'check_violation';
        end if;
        if not v_material.unidad_pendiente and v_material.unidad_medida_id <> v_linea.unidad_medida_id then
          select codigo into v_unidad from public.unidades_medida where id = v_material.unidad_medida_id;
          raise exception '«%» se cuenta en % y el insumo % se pidió en %: elige otro material o deja que se dé de alta como nuevo.',
            v_material.descripcion, coalesce(v_unidad, 'otra unidad'), v_linea.item, coalesce(v_linea.unidad_codigo, 'otra unidad')
            using errcode = 'check_violation';
        end if;
      else
        -- Lo que Logística ya compró sin esta revisión va con el material de su
        -- línea de compra, si se cuenta en la misma unidad: no se da de alta otro.
        select m.* into v_material
          from public.orden_compra_material_detalles d
          join public.materiales m on m.id = d.material_id
         where v_tarde and d.id = v_linea.orden_compra_detalle_id and m.activo
           and (m.unidad_pendiente or m.unidad_medida_id = v_linea.unidad_medida_id);
        if not found then
          -- El mismo nombre en la misma unidad es el mismo material: no se duplica.
          select * into v_material from public.materiales m
           where m.activo and m.unidad_medida_id = v_linea.unidad_medida_id
             and public.nombre_de_material(m.descripcion) = public.nombre_de_material(v_linea.descripcion)
           order by m.unidad_pendiente, m.creado_en limit 1;
        end if;
        if not found then
          v_material.id := gen_random_uuid();
          insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo,
                                         creado_por, observaciones)
          values (v_material.id, 'PROV-' || upper(left(replace(v_material.id::text, '-', ''), 10)), btrim(v_linea.descripcion),
                  v_linea.categoria_id, v_linea.unidad_medida_id, false, true, v_yo,
                  left('Dado de alta por Almacén desde el requerimiento ' || v_rq.numero || '; falta revisar su código.', 500));
          select * into v_material from public.materiales where id = v_material.id;
        end if;
      end if;
      update public.requerimiento_lineas set material_id = v_material.id where id = v_linea.id;
    elsif v_linea.elegido is not null and v_linea.elegido is distinct from v_linea.material_id then
      raise exception 'El insumo % ya tiene su material del catálogo: no se cambia en la revisión.', v_linea.item
        using errcode = 'check_violation';
    else
      select * into v_material from public.materiales where id = v_linea.material_id;
    end if;

    -- El insumo y el material se cuentan en lo mismo: si no, 20 UND contadas
    -- pasaban a leerse como los 20 KG del pedido. Lo que ya se compró sin esta
    -- revisión (regla 17) y tiene su unidad confirmada se anota como siempre.
    if v_material.id is not null and v_material.unidad_medida_id <> v_linea.unidad_medida_id then
      select codigo into v_unidad from public.unidades_medida where id = v_material.unidad_medida_id;
      if not v_material.unidad_pendiente and not v_tarde then
        raise exception 'El insumo % se pidió en % y «%» (%) se cuenta en %: así no se puede revisar. Pide que lo anulen y lo registren en %.',
          v_linea.item, coalesce(v_linea.unidad_codigo, 'otra unidad'), v_material.descripcion, v_material.codigo, v_unidad, v_unidad
          using errcode = 'check_violation';
      end if;
      -- Lo que ata la unidad, sin contar este mismo RQ ni lo comprado para él.
      v_porque := case when v_material.unidad_pendiente
                       then public.lo_que_ata_la_unidad(v_material.id, v_linea.unidad_medida_id, p_id) end;
      if v_porque is not null then
        raise exception 'El insumo % se pidió en % y «%» (%) sigue en %: %.%',
          v_linea.item, coalesce(v_linea.unidad_codigo, 'otra unidad'), v_material.descripcion, v_material.codigo, v_unidad, v_porque,
          case when v_linea.elegido is not null then ' Elige otro material o deja que se dé de alta como nuevo.'
               else format(' Pide que lo anulen y lo registren en %s.', v_unidad) end
            || case when public.saldo_material_interno(v_material.id) <> 0
                         and not exists (select 1 from public.movimientos_materiales x where x.material_id = v_material.id)
                    then format(' O, si de verdad va en %s, registra antes un conteo de 0 en el kardex.', coalesce(v_linea.unidad_codigo, 'la otra unidad'))
                    else '' end
          using errcode = 'check_violation';
      end if;
    end if;

    -- Revisarlo confirma la unidad que seguía provisional, como al contarlo.
    if v_material.id is not null and v_material.unidad_pendiente then
      perform public.poner_unidad_del_material(v_material.id, v_linea.unidad_medida_id);
    end if;
    v_material := null;
  end loop;

  update public.requerimiento_lineas l
     set cantidad_en_stock = (x->>'en_stock')::numeric, stock_revisado_en = now(), stock_revisado_por = v_yo
    from jsonb_array_elements(p_lineas) x
   where l.requerimiento_id = p_id and l.item = (x->>'item')::int;

  -- Regla 17, revisión tardía: el RQ sigue en compra. Si Almacén tenía parte,
  -- Logística lo sabe para revisar si la orden compra de más.
  if v_tarde then
    update public.requerimientos
       set revision_stock_en = now(), revision_stock_por = v_yo, nota_almacen = coalesce(v_nota, nota_almacen)
     where id = p_id;
    select string_agg(rtrim(to_char(l.cantidad_en_stock, 'FM999999990.999'), '.') || ' ' || coalesce(um.codigo, '') || ' ' || l.descripcion,
                      '; ' order by l.item)
      into v_detalle
      from public.requerimiento_lineas l
      left join public.unidades_medida um on um.id = l.unidad_medida_id
     where l.requerimiento_id = p_id and l.cantidad_en_stock > 0;
    if v_detalle is not null then
      perform public.fn_rq_avisar(v_rq, 'Almacén tenía parte: ' || v_rq.numero,
        left('Almacén revisó el stock después de tu compra y tenía ' || v_detalle
             || '. Revisa si la orden compra de más.' || coalesce(' · ' || v_nota, ''), 500),
        'LOGISTICA');
    end if;
    return p_id;
  end if;

  select count(*) filter (where l.cantidad_en_stock < l.cantidad),
         string_agg(case when l.cantidad_en_stock < l.cantidad then
                      rtrim(to_char(l.cantidad - l.cantidad_en_stock, 'FM999999990.999'), '.') || ' ' || coalesce(um.codigo, '') || ' ' || l.descripcion
                    end, '; ' order by l.item)
    into v_faltan, v_detalle
    from public.requerimiento_lineas l
    left join public.unidades_medida um on um.id = l.unidad_medida_id
   where l.requerimiento_id = p_id;

  if v_faltan = 0 then
    update public.requerimientos
       set estado = 'LISTO_EN_ALMACEN', revision_stock_en = now(), revision_stock_por = v_yo,
           listo_en_almacen_en = now(), listo_en_almacen_por = v_yo, nota_almacen = v_nota
     where id = p_id;
    select nombre into v_area from public.areas where id = v_rq.area_id;
    perform public.fn_rq_avisar(v_rq, 'Listo en almacén: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' puede recogerlo · ' || v_rq.codigo_interno, 'AREA');
    perform public.fn_rq_avisar(v_rq, 'Listo en almacén: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' ya puede recogerlo.', 'EMISOR');
  else
    update public.requerimientos
       set estado = 'SIN_STOCK', revision_stock_en = now(), revision_stock_por = v_yo, nota_almacen = v_nota
     where id = p_id;
    perform public.fn_rq_avisar(v_rq, 'Requerimiento por comprar: ' || v_rq.numero,
      left(case when not exists (select 1 from public.requerimiento_lineas x
                                     where x.requerimiento_id = p_id and x.cantidad_en_stock > 0)
                then 'Almacén no tiene nada. ' else 'Almacén tiene parte. ' end
           || 'Hay que comprar ' || v_faltan || ' de ' || v_total || case when v_total = 1 then ' insumo' else ' insumos' end
           || ' · ' || v_rq.codigo_interno || ': ' || v_detalle || coalesce(' · ' || v_nota, ''), 500),
      'LOGISTICA');
  end if;
  return p_id;
end;
$function$;
