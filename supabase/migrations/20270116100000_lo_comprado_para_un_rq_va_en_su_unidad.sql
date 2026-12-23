-- Lo que se compra para un RQ va en la unidad en que se pidió (2026-12-23).
--
-- Un RQ pide 110 KG de un material que en el catálogo figura en UND «por
-- confirmar». Si Almacén lo revisa, esa revisión lo pasa a KG. Pero pasados los
-- 2 días hábiles Logística lo compra sin la revisión (regla 17), y ahí la orden
-- salía en UND: el proveedor leía «110 UND», Almacén recibía 110 KG y el kardex
-- sumaba 110 UND, con la unidad confirmada en la que nadie pidió
-- (`fn_entre_areas_unidad_al_recibir`). Con movimientos ya no se corrige.
--
-- Desde ahora, al enlazar el insumo con su línea de compra, el material que
-- sigue por confirmar pasa a la unidad del insumo. Sigue por confirmar: la
-- confirma Almacén al recibirlo, como antes, y ya es la buena.
--
--   · Con algo contado o pedido en la otra unidad (`lo_que_ata_la_unidad`), la
--     orden no sale y dice por qué: 5 UND contadas no se leen 5 KG. Es lo mismo
--     que ya responde la revisión de Almacén. Queda elegir otro material.
--   · Si el material está en la lista de una unidad en trabajo, Diseño recibe el
--     mismo aviso que cuando la cambia Almacén.
--   · Con la unidad ya confirmada no cambia nada: se compra en ella.
--
-- Nada se corrige hacia atrás: en producción no hay ninguna compra de un
-- material con la unidad por confirmar. Idempotente. Los permisos no cambian.

-- 0. La guarda: la función que se redefine es la que el repositorio conoce -----
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.poner_unidad_del_material(uuid,uuid)');
  if huella is null or huella not in ('38656a4ce57ff33f853945c507ec3b66', '5277d36e6f179a3c089f906d655c00ea') then
    raise exception 'poner_unidad_del_material no es la que se esperaba (%): alguien la cambió después. Revisar antes de aplicar.', huella;
  end if;
end $$;

-- 1. El aviso a Diseño, aparte: ahora lo dan Almacén y la compra ---------------
-- Si el material está en la lista de un código con una OT abierta o sin OT
-- todavía (la cuenta de `unir_repetidos_interno`), o en la de una OT abierta.
create or replace function public.avisar_a_diseno_de_la_unidad(p_material uuid, p_antes uuid, p_quien text)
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
  select * into v_m from public.materiales where id = p_material;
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
  select codigo into v_antes from public.unidades_medida where id = p_antes;
  select codigo into v_nueva from public.unidades_medida where id = v_m.unidad_medida_id;
  perform public.avisar_a_diseno(
    left('Revisa una cantidad: «' || v_m.descripcion, 180) || '» va en ' || v_nueva,
    left(format(p_quien, v_nueva) || ' y figuraba en ' || v_antes || '. Está en la lista de materiales de '
         || array_to_string(coalesce(v_codigos, '{}') || coalesce(v_ots, '{}'), ', '), 440) || ': revisa si la cantidad sigue bien.',
    case when cardinality(v_codigos) = 1
         then '/diseno/codigo?vista=materiales&codigo=' || replace(replace(v_codigos[1], '/', '%2F'), ' ', '+')
         else '/materiales?buscar=' || replace(replace(v_m.codigo, '/', '%2F'), ' ', '+') end,
    'materiales', p_material);
end;
$function$;
comment on function public.avisar_a_diseno_de_la_unidad(uuid, uuid, text) is
  'Avisa a Diseño que un material cambió de unidad cuando está en una lista en trabajo. p_quien dice quién la cambió, con %s donde va la unidad. Interna.';
revoke all on function public.avisar_a_diseno_de_la_unidad(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.poner_unidad_del_material(p_material uuid, p_unidad uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_antes uuid;
begin
  select unidad_medida_id into v_antes from public.materiales where id = p_material for update;
  update public.materiales set unidad_medida_id = p_unidad, unidad_pendiente = false where id = p_material;
  if v_antes <> p_unidad then
    perform public.avisar_a_diseno_de_la_unidad(p_material, v_antes, 'Almacén la cuenta en %s');
  end if;
end;
$function$;

-- 2. El insumo enlazado a su compra pone la unidad ----------------------------
-- Después de la fila y no antes: así `lo_que_ata_la_unidad` ya ve enlazados
-- todos los insumos de la orden, y lo pedido en esta unidad no la ata.
create or replace function public.fn_rq_linea_unidad_al_comprar()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_m      public.materiales%rowtype;
  v_rq     text;
  v_unidad text;
  v_porque text;
begin
  select m.* into v_m
    from public.orden_compra_material_detalles d join public.materiales m on m.id = d.material_id
   where d.id = new.orden_compra_detalle_id
     for update of m;
  if not found or not v_m.unidad_pendiente or v_m.unidad_medida_id = new.unidad_medida_id then
    return null;
  end if;
  -- Dos RQ del mismo material en una línea: 4 KG y 2 UND no son 6 de nada.
  select string_agg(distinct u.codigo, ' y en ' order by u.codigo) into v_unidad
    from public.requerimiento_lineas l join public.unidades_medida u on u.id = l.unidad_medida_id
   where l.orden_compra_detalle_id = new.orden_compra_detalle_id having count(distinct u.id) > 1;
  if v_unidad is not null then
    raise exception 'En esta orden «%» (%) se pidió en %, y su unidad está por confirmar: pide a Almacén que confirme en qué se cuenta.',
      v_m.descripcion, v_m.codigo, v_unidad using errcode = 'check_violation';
  end if;
  select numero into v_rq from public.requerimientos where id = new.requerimiento_id;
  v_porque := public.lo_que_ata_la_unidad(v_m.id, new.unidad_medida_id);
  if v_porque is not null then
    select codigo into v_unidad from public.unidades_medida where id = new.unidad_medida_id;
    raise exception 'El insumo % del % se pidió en % y «%» (%) sigue en %: %. Elige otro material o pide a Almacén que confirme en qué se cuenta.',
      new.item, v_rq, v_unidad, v_m.descripcion, v_m.codigo,
      (select codigo from public.unidades_medida where id = v_m.unidad_medida_id), v_porque
      using errcode = 'check_violation';
  end if;
  update public.materiales set unidad_medida_id = new.unidad_medida_id where id = v_m.id;
  perform public.avisar_a_diseno_de_la_unidad(v_m.id, v_m.unidad_medida_id, 'Logística la compra en %s, como la pidió el ' || v_rq || ',');
  return null;
end;
$function$;
comment on function public.fn_rq_linea_unidad_al_comprar() is
  'Disparador: el material con la unidad por confirmar que se compra para un RQ pasa a la unidad en que se pidió, y sigue por confirmar hasta que Almacén lo reciba. Si algo está contado o pedido en la otra, la compra no sale.';
revoke all on function public.fn_rq_linea_unidad_al_comprar() from public, anon, authenticated;

create or replace trigger trg_rq_linea_unidad_al_comprar
  after update of orden_compra_detalle_id on public.requerimiento_lineas
  for each row
  when (new.orden_compra_detalle_id is not null and new.orden_compra_detalle_id is distinct from old.orden_compra_detalle_id)
  execute function public.fn_rq_linea_unidad_al_comprar();
