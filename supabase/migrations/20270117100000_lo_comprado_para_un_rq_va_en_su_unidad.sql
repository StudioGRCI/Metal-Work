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
--   · La pantalla manda, en cada línea, la unidad en que se leía la cantidad. Si
--     cambió con la ventana abierta (Almacén lo contó, otra compra la puso), la
--     orden no sale: 110 KG no se emiten como 110 UND. Sin ese dato, como antes.
--   · Con una orden viva de 3 UND para un RQ que lo pidió en KG, Diseño podía
--     pasar a KG ese material ya confirmado, y la orden se leía 3 KG. Una orden
--     cuenta en la unidad del material (`pedidos_abiertos_del_material`).
--   · «Ya hay un pedido de este material» decía 110 UND de un RQ de 110 KG: ahora
--     cada pedido va con su unidad (`abiertos_del_material`).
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

-- Corregir una función por su trozo (la misma ayuda de 20270115520000, por su firma).
create or replace function pg_temp.corregir_por_firma(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $$
declare
  v_def   text := replace(pg_get_functiondef(to_regprocedure(p_firma)), E'\r', '');
  v_veces integer;
begin
  if v_def is null then
    raise exception 'A la base le falta la función %: revísala antes de aplicar esta migración.', p_firma;
  end if;
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_veces := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_veces <> 1 then
    raise exception 'La función % de la base no es la que conoce el repositorio (el trozo «%…» está % veces): revísala antes de aplicar esta migración.',
      p_firma, left(p_viejo, 60), v_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$$;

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
  v_esta   text;
  v_salida boolean;
  v_porque text;
begin
  -- `no key`: dos compras a la vez del mismo material ya lo tienen tomado por su
  -- llave al guardar la línea; con `for update` se esperarían una a la otra.
  select m.* into v_m
    from public.orden_compra_material_detalles d join public.materiales m on m.id = d.material_id
   where d.id = new.orden_compra_detalle_id
     for no key update of m;
  if not found or not v_m.unidad_pendiente or v_m.unidad_medida_id = new.unidad_medida_id then
    return null;
  end if;
  select codigo into v_esta from public.unidades_medida where id = v_m.unidad_medida_id;
  -- Dos RQ del mismo material en una línea: 4 KG y 2 UND no son 6 de nada.
  select string_agg(distinct u.codigo, ' y en ' order by u.codigo), bool_or(u.id = v_m.unidad_medida_id) into v_unidad, v_salida
    from public.requerimiento_lineas l join public.unidades_medida u on u.id = l.unidad_medida_id
   where l.orden_compra_detalle_id = new.orden_compra_detalle_id having count(distinct u.id) > 1;
  if v_unidad is not null then
    raise exception 'En esta orden «%» (%) se pidió en %, y su unidad está por confirmar: pide a Almacén que confirme en qué se cuenta%.',
      v_m.descripcion, v_m.codigo, v_unidad, case when v_salida then ', o deja en la orden solo lo pedido en ' || v_esta else '' end
      using errcode = 'check_violation';
  end if;
  select numero into v_rq from public.requerimientos where id = new.requerimiento_id;
  v_porque := public.lo_que_ata_la_unidad(v_m.id, new.unidad_medida_id);
  if v_porque is not null then
    select codigo into v_unidad from public.unidades_medida where id = new.unidad_medida_id;
    raise exception 'El insumo % del % se pidió en % y «%» (%) sigue en %: %. %',
      new.item, v_rq, v_unidad, v_m.descripcion, v_m.codigo, v_esta, v_porque,
      -- Lo pedido en la otra la confirma al atenderse; lo contado, al volver a contarlo.
      case when v_porque like 'está pedido%'
           then 'Elige otro material o espera a que Almacén atienda ese pedido: ahí queda en qué se cuenta. Si ya no va, pide que lo anulen.'
           else 'Elige otro material o pide a Almacén que confirme en qué se cuenta.' end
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

-- 3. La cantidad vale en la unidad en que se escribió --------------------------
-- La ventana de la orden puede llevar abierta desde antes de que la unidad
-- cambiara. Cada línea trae `unidad`, el código que se leía al lado de la
-- cantidad; la que no lo trae (lo que no pasa por la pantalla) no se revisa.
create or replace function public.exigir_la_unidad_de_la_pantalla(p_lineas jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cambiaron text;
begin
  -- Primero se toman, en orden, y después se leen: quien la esté cambiando termina antes.
  perform 1 from public.materiales m
    where m.id in (select (x->>'material_id')::uuid from jsonb_array_elements(p_lineas) x where x ? 'unidad')
    order by m.id for share;
  -- La pantalla lee de aquí la unidad de cada uno (`unidadesDelRechazo`): si cambia el texto, cambia allá.
  select string_agg(format('«%s» (%s) se cuenta en %s', m.descripcion, m.codigo, u.codigo)
                    || coalesce(' y aquí la cantidad estaba en ' || (x->>'unidad'), ''), '; ' order by m.descripcion, m.codigo) into v_cambiaron
    from jsonb_array_elements(p_lineas) x
    join public.materiales m on m.id = (x->>'material_id')::uuid
    join public.unidades_medida u on u.id = m.unidad_medida_id
   where x ? 'unidad' and u.codigo is distinct from x->>'unidad';
  if v_cambiaron is not null then
    raise exception 'La orden no salió: %. Escribe otra vez la cantidad y el precio.', v_cambiaron using errcode = 'check_violation';
  end if;
end;
$function$;
comment on function public.exigir_la_unidad_de_la_pantalla(jsonb) is
  'La orden no sale si el material ya no se cuenta en la unidad que la pantalla mostraba al lado de la cantidad (`unidad` en cada línea). Interna: la llaman las que emiten.';
revoke all on function public.exigir_la_unidad_de_la_pantalla(jsonb) from public, anon, authenticated;

-- La directa y la del área pasan por esta; la de los RQ le quita `unidad` a las
-- líneas y la revisa al final, cuando el insumo ya puso la suya.
select pg_temp.corregir_por_firma('public.emitir_compra_directa(uuid,uuid,text,text,jsonb,date,text,integer,text)',
$v$   order by x.material_id;
  return p_id;
$v$,
$n$   order by x.material_id;
  perform public.exigir_la_unidad_de_la_pantalla(p_detalles);
  return p_id;
$n$);
select pg_temp.corregir_por_firma('public.emitir_compra_de_requerimientos(uuid,jsonb,uuid,text,date,text,integer,text,boolean)',
$v$
  -- Cada RQ que esperaba su compra pasa a «En compra» (avisa a Almacén).
$v$,
$n$  if not v_ya then
    perform public.exigir_la_unidad_de_la_pantalla(p_lineas);
  end if;

  -- Cada RQ que esperaba su compra pasa a «En compra» (avisa a Almacén).
$n$);
-- El reintento de la que ya había salido no se revisa: decir que no salió sería falso.
select pg_temp.corregir_por_firma('public.emitir_compra_de_requerimientos(uuid,jsonb,uuid,text,date,text,integer,text,boolean)',
$v$  v_rq       record;
begin
$v$,
$n$  v_rq       record;
  v_ya       boolean := exists (select 1 from public.ordenes_compra_materiales where id = p_id);
begin
$n$);

-- 4. Una orden cuenta en la unidad del material --------------------------------
-- Tomaba la del insumo aunque el material ya estuviera confirmado en otra. La
-- del insumo solo manda mientras la suya está por confirmar.
select pg_temp.corregir_por_firma('public.pedidos_abiertos_del_material(uuid,uuid)',
$v$public.nombre_de_oc(c.numero, c.referencia), coalesce(l.unidad_medida_id, m.unidad_medida_id)
$v$,
$n$public.nombre_de_oc(c.numero, c.referencia),
         case when m.unidad_pendiente then coalesce(l.unidad_medida_id, m.unidad_medida_id) else m.unidad_medida_id end
$n$);

-- 5. Lo abierto del material dice su unidad ------------------------------------
-- La caja «Ya hay un pedido…» le ponía la del material: un RQ de 110 KG se leía
-- «110 UND». El requerimiento va en la que pidió; la orden, en la del material.
-- Devuelve una columna más, así que se vuelve a crear, con el mismo permiso.
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.abiertos_del_material(uuid[])');
  if huella is null or huella not in ('73b71168fd29da45b2fbf3a1d3dbb6ff', 'e48ac257cd651d0eb2dc222bfe29ed8e') then
    raise exception 'abiertos_del_material no es la que se esperaba (%): alguien la cambió después. Revisar antes de aplicar.', huella;
  end if;
end $$;

drop function if exists public.abiertos_del_material(uuid[]);
create function public.abiertos_del_material(p_materiales uuid[])
returns table (material uuid, tipo text, documento uuid, numero text, codigo_interno text, cantidad numeric, estado text, unidad text)
language plpgsql
stable
rows 20
set search_path to 'public'
as $function$
begin
  if cardinality(coalesce(p_materiales, '{}'::uuid[])) = 0 then
    return;
  end if;
  if cardinality(p_materiales) > 200 then
    raise exception 'Se pregunta por hasta 200 materiales a la vez.' using errcode = 'check_violation';
  end if;
  return query
  (select l.material_id, 'REQUERIMIENTO'::text, r.id, r.numero, r.codigo_interno,
          (l.cantidad - coalesce(l.cantidad_en_stock, 0))::numeric, r.estado, u.codigo
     from public.requerimiento_lineas l
     join public.requerimientos r on r.id = l.requerimiento_id
     join public.unidades_medida u on u.id = l.unidad_medida_id
    where l.material_id = any (p_materiales)
      and r.estado in ('POR_ATENDER', 'SIN_STOCK', 'EN_ATENCION')
      and coalesce(l.cantidad_en_stock, 0) < l.cantidad
      and (l.orden_compra_id is null
           or exists (select 1 from public.ordenes_compra_materiales c
                       where c.id = l.orden_compra_id and c.aprobacion in ('RECHAZADA', 'ANULADA')))
    order by r.creado_en
    limit 50)
  union all
  (select d.material_id, 'ORDEN_COMPRA'::text, c.id, public.nombre_de_oc(c.numero, c.referencia), c.codigo_interno,
          v.cantidad_pendiente::numeric, c.aprobacion, u.codigo
     from public.v_orden_compra_material_pendiente v
     join public.orden_compra_material_detalles d on d.id = v.id
     join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
     join public.materiales m on m.id = d.material_id
     join public.unidades_medida u on u.id = m.unidad_medida_id
    where d.material_id = any (p_materiales)
      and c.aprobacion in ('APROBADA', 'NO_REQUERIDA')
      and v.cantidad_pendiente > 0
    order by c.creado_en
    limit 50);
end;
$function$;
comment on function public.abiertos_del_material(uuid[]) is
  'El RQ abierto que todavía pide ese material sin compra viva, y la OC aprobada que todavía no termina de llegar, cada uno en su unidad. Con el RLS de quien llama. La usan la compra directa, «Llegó material» y el ingreso general para unirse a ellos.';
revoke all on function public.abiertos_del_material(uuid[]) from public, anon;
grant execute on function public.abiertos_del_material(uuid[]) to authenticated;
