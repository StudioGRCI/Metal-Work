-- =============================================================================
-- LOS CABOS SUELTOS DEL PRÉSTAMO ENTRE CÓDIGOS (supervisión del 23/12/2026, punto 06)
-- -----------------------------------------------------------------------------
--   1. Sacar con el requerimiento de quien recibe más de lo suyo cuando va en la misma línea de compra
--      que el del dueño: la pantalla proponía el préstamo y la base respondía «recarga el kardex», o lo
--      anotaba y descontaba lo prestado dos veces. La salida entera se le contaba a quien recibe, como
--      si le tocara de la compra. Ahora lo prestado le cuenta al dueño, y a quien recibe se le baja de
--      lo que espera: vale con la compra completa o corta, con el dueño listo o no, y con varios dueños.
--      Si después llega el resto de la compra, lo que quien recibe ya no necesita queda libre, y de ahí
--      Almacén puede atender el RQ de reposición.
--   2. Anular un préstamo cuyo material volvió y salió otra vez como libre dejaba separado lo que ya no
--      está. Ahora no se anula: se repone con su requerimiento.
--   3. Reponer un préstamo tomado de dos requerimientos, uno abierto y uno ya cerrado, separaba dos
--      veces lo del abierto. Ahora lo que llegó se queda en el almacén: al abierto se le separa lo suyo
--      y el resto queda libre, y el aviso lo dice.
--      Y si la reposición se compró junto con otro requerimiento, lo que llegaba de ella se separaba dos
--      veces al cerrarla: para el dueño y para ese otro. Ahora es solo del dueño.
--   4. `prestado_de_requerimientos`: cuánto de cada insumo está prestado, para que el requerimiento no
--      diga «para recoger» de lo que no está. Marcarlo listo con todo prestado ya no le
--      avisa al área que puede recogerlo.
--   5. El recorrido decía «Ya llegó todo: falta marcarlo listo para recoger» del requerimiento con todo
--      prestado, o que lo recogiera el área si ya estaba listo. Ahora dice que espera su reposición, qué
--      RQ la trae y quién lo tiene.
--
-- Va después de la 20270126103000, y antes de publicar el código: las pantallas del requerimiento leen
-- `prestado_de_requerimientos`.
-- No borra ni corrige datos. Idempotente.
-- =============================================================================

-- 0. Cambia una parte de una función, solo si es la que conoce el repositorio ----------------------
-- Cada cambio pone algo que antes no estaba: si ya está todo, no hace nada. Sin huella conocida (otra
-- migración cambia otra parte de la misma función, antes o después), basta que cada parte esté una sola vez.
create or replace function pg_temp.cambiar(p_firma text, p_conocida text, p_cambios text[]) returns void language plpgsql as $$
declare
  v_oid regprocedure := to_regprocedure('public.' || p_firma);
  v_def text;
  v_hecho boolean := true;
  i int;
begin
  if v_oid is null then raise exception 'Falta la función %.', p_firma; end if;
  v_def := replace(pg_get_functiondef(v_oid), E'\r', '');
  for i in 1 .. array_length(p_cambios, 1) loop
    v_hecho := v_hecho and position(p_cambios[i][2] in v_def) > 0;
  end loop;
  if v_hecho then return; end if;
  if p_conocida is not null and md5((select replace(p.prosrc, E'\r', '') from pg_proc p where p.oid = v_oid)) <> p_conocida then
    raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', p_firma;
  end if;
  for i in 1 .. array_length(p_cambios, 1) loop
    if array_length(string_to_array(v_def, p_cambios[i][1]), 1) <> 2 then raise exception 'No se encontró en %, una sola vez, lo que había que cambiar (%).', p_firma, i; end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  execute v_def;
end $$;

-- 1. Lo prestado le cuenta al dueño, no a quien lo recibe --------------------------------------------
select pg_temp.cambiar('reparto_de_la_linea_de_compra(uuid,numeric,boolean,timestamptz)', 'f39b8cdd8ef047741ea8026e42196968', array[
  -- Quien recibe: lo que le prestaron no es de esta compra, ni lo espera ya de ella.
  array[$t$           greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta,
$t$, $t$           g.pedido, greatest(g.pedido - coalesce(v.recibido, 0), least(g.pedido, g.gastado))::numeric as falta,
$t$],
  array[$t$           least(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0),
                 -- Si se compró otro material, lo prestado de él no gasta lo que Almacén puso del pedido.
                 case when p.material <> l.material_id
                      then coalesce(p.fuera, 0) + greatest(coalesce(v.salio, 0) - coalesce(l.cantidad_en_stock, 0), 0)
                      else greatest(coalesce(v.salio, 0) + coalesce(p.fuera, 0)
                                    - greatest(coalesce(l.cantidad_en_stock, 0) - coalesce(p.fuera_antes, 0), 0), 0) end)::numeric as entregado,
$t$, $t$           least(g.pedido, g.gastado)::numeric as entregado, greatest(g.gastado - g.pedido, 0)::numeric as de_mas,
$t$],
  array[$t$coalesce(v.vuelto, 0) as vuelto, l.devuelto_sin_reponer$t$, $t$coalesce(v.vuelto, 0) as vuelto, coalesce(v.ajeno, 0) as ajeno, l.devuelto_sin_reponer$t$],
  array[$t$      -- Lo que salió para el insumo sin lo que volvió, y si volvió algo.
      cross join lateral (
        select sum(greatest(m.cantidad::numeric - d.vuelto, 0)) as salio, sum(d.vuelto) as vuelto
$t$, $t$      cross join (select d.material_id from public.orden_compra_material_detalles d where d.id = p_detalle) u
      -- Lo que salió para el insumo sin lo que volvió ni lo que le prestó otro código (`recibido`), y si
      -- volvió algo (`ajeno`, de lo prestado).
      cross join lateral (
        select sum(greatest(m.cantidad::numeric - d.vuelto, 0) - o.recibido) as salio, sum(d.vuelto) as vuelto,
               sum(greatest(m.cantidad::numeric - d.vuelto, 0) - o.recibido) filter (where m.material_id = u.material_id) as del_comprado,
               sum(o.recibido) as recibido, sum(o.prestado - o.recibido) as ajeno
$t$],
  array[$t$and (p_hasta is null or x.registrado_en <= p_hasta)) d
         where m.requerimiento_linea_id = l.id$t$, $t$and (p_hasta is null or x.registrado_en <= p_hasta)) d
          cross join lateral (select y.n as prestado, least(y.n, greatest(m.cantidad::numeric - d.vuelto, 0)) as recibido
                                from (select coalesce(sum(e.cantidad), 0) as n from public.prestamos_entre_codigos e
                                       where e.movimiento_id = m.id and e.estado <> 'ANULADO') y) o
         where m.requerimiento_linea_id = l.id$t$],
  array[$t$ and (p_hasta is null or m.registrado_en <= p_hasta)) v
     where l.orden_compra_detalle_id$t$, $t$ and (p_hasta is null or m.registrado_en <= p_hasta)) v
      -- `gastado`: lo que ya no es de esta compra por el insumo: recogido o prestado, y lo del RQ de una
      -- reposición, que se cierra sin salida porque lo suyo pasó a ser del que lo prestó.
      cross join lateral (
        select greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0) as pedido,
               -- Si se compró otro material, lo que Almacén puso del pedido no se gasta con él.
               case when u.material_id <> l.material_id
                    then coalesce(p.fuera, 0) + coalesce(v.del_comprado, 0)
                         + greatest(coalesce(v.salio, 0) - coalesce(v.del_comprado, 0) + o.repuso - coalesce(l.cantidad_en_stock, 0), 0)
                    else greatest(coalesce(v.salio, 0) + o.repuso + coalesce(p.fuera, 0)
                                  - greatest(coalesce(l.cantidad_en_stock, 0) - coalesce(p.fuera_antes, 0), 0), 0) end as gastado
          from (select case when r.estado = 'ENTREGADO' and coalesce(r.entregado_en <= p_hasta, true)
                             and exists (select 1 from public.prestamos_entre_codigos e where e.requerimiento_reposicion_id = r.id and e.estado = 'REPUESTO')
                            then coalesce(l.sin_salida_al_entregar, 0)::numeric else 0 end as repuso) o) g
     where l.orden_compra_detalle_id$t$],
  -- El dueño que después recoge lo suyo lo saca de lo que dejó libre quien recibió su préstamo: también salió.
  array[$t$(select sum(y.entregado) from l y)$t$, $t$(select sum(y.entregado) + least(sum(y.de_mas), sum(y.pedido - y.falta)) from l y)$t$],
  array[$t$      cross join lateral (select least(l.falta - l.entregado - q.repuesto, coalesce(v.regreso, 0)) as regreso,
                                 least(l.falta - l.entregado - q.repuesto, coalesce(v.regreso, 0), coalesce(v.se_fue, 0)) as se_fue) y
$t$, $t$      cross join lateral (select least(l.falta - l.entregado - q.repuesto, greatest(coalesce(v.regreso, 0) - l.ajeno, 0)) as regreso,
                                 least(l.falta - l.entregado - q.repuesto, greatest(coalesce(v.regreso, 0) - l.ajeno, 0), coalesce(v.se_fue, 0)) as se_fue) y
$t$],
  array[$t$  select l.id, l.requerimiento_id, l.falta, l.entregado,
         l.entregado + (select$t$, $t$  select l.id, l.requerimiento_id, l.pedido, l.entregado + l.pedido - l.falta,
         l.entregado + l.pedido - l.falta + (select$t$]]);

select pg_temp.cambiar('prestado_de_la_linea_de_compra(uuid,timestamptz)', 'd2dddbf0efd67582fbbf740b212c0b01', array[
  array[$t$     where d.id = p_detalle
       -- Si salió con un requerimiento de esta misma compra, ya se cuenta como entregado a ese.
       and not exists (select 1 from public.requerimiento_lineas o
                        where o.id = m.requerimiento_linea_id and o.orden_compra_detalle_id = d.id)
$t$, $t$     where d.id = p_detalle
       -- También si salió con un requerimiento de esta misma compra: a ese no se le cuenta (20270126104000).
$t$],
  -- Lo que salió con su requerimiento pero le prestó otro no era de esta compra: al reponerle lo que él
  -- prestó no se le guarda otra vez.
  array[$t$           greatest(coalesce((select sum(greatest(m.cantidad::numeric - coalesce((select sum(v.cantidad::numeric) from public.movimientos_materiales v
                                                                                   where v.devolucion_de = m.id and v.tipo = 'INGRESO'
                                                                                     and (p_hasta is null or v.registrado_en <= p_hasta)), 0), 0))
$t$, $t$           greatest(coalesce((select sum(greatest(m.cantidad::numeric - coalesce((select sum(v.cantidad::numeric) from public.movimientos_materiales v
                                                                                   where v.devolucion_de = m.id and v.tipo = 'INGRESO'
                                                                                     and (p_hasta is null or v.registrado_en <= p_hasta)), 0)
                                                        - (select coalesce(sum(e.cantidad), 0) from public.prestamos_entre_codigos e
                                                            where e.movimiento_id = m.id and e.estado <> 'ANULADO'), 0))
$t$]]);

select pg_temp.cambiar('en_mano_de_la_linea_de_compra(uuid)', '57418949f57e0f3f99c1425a6ce75263', array[
  array[$t$           case when l.material_id <> k.material then coalesce(p.fuera_seguro, 0) else 0 end as de_otro
$t$, $t$           case when l.material_id <> k.material then coalesce(p.fuera_seguro, 0) else 0 end as de_otro,
           coalesce(sum(n.recibida), 0) as recibido
$t$],
  array[$t$        select greatest(m.cantidad::numeric - coalesce((select sum(d.cantidad::numeric) from public.movimientos_materiales d
                                                          where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0), 0) as neta) n on true
$t$, $t$        -- Lo que le prestó otro código se cuenta en el dueño, contando que lo primero que volvió es eso.
        select least(q.neta, m.cantidad::numeric - q.prestado) as neta, least(q.neta, q.prestado) as recibida
          from (select greatest(m.cantidad::numeric - coalesce((select sum(d.cantidad::numeric) from public.movimientos_materiales d
                                                                  where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0), 0) as neta,
                       (select least(coalesce(sum(e.cantidad), 0), m.cantidad::numeric) from public.prestamos_entre_codigos e
                         where e.movimiento_id = m.id and e.estado <> 'ANULADO') as prestado) q) n on true
$t$],
  -- Quien prestó lo suyo y después recoge se lleva más de lo que pidió. Eso de más salió de esta compra solo
  -- si alguien de ella recibió un préstamo y dejó libre lo suyo; si no, salió de otro lado.
  array[$t$  select greatest(k.neto - coalesce((select sum(least(s.falta, s.de_otro + greatest(s.despues - greatest(s.en_stock - s.antes, 0), 0))) from s), 0), 0)
    from k$t$, $t$  select greatest(k.neto - coalesce((select sum(least(g.falta, g.gastado)) + least(sum(greatest(g.gastado - g.falta, 0)), sum(g.recibido))
                                      from (select s.falta, s.recibido, s.de_otro + greatest(s.despues - greatest(s.en_stock - s.antes, 0), 0) as gastado from s) g), 0), 0)
    from k$t$]]);

select pg_temp.cambiar('registrar_prestamo_entre_codigos(uuid,uuid,numeric,uuid,text,text,text,text,uuid,jsonb,text)',
  'bd425b4317fbedc53ee13c479f193fae', array[
  array[$t$  v_lineas jsonb;
  v_l record;$t$, $t$  v_lineas jsonb;
  v_de_antes jsonb;
  v_l record;$t$],
  array[$t$  -- La salida, con todas sus reglas; el accesorio$t$, $t$  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) into v_de_antes from public.separado_de_cada_linea(array[p_material]) s;

  -- La salida, con todas sus reglas; el accesorio$t$],
  -- Hasta que el préstamo se anota, la salida le cuenta entera a quien recibe y mueve el reparto.
  array[$t$    -- Las líneas, de la más antigua a la más nueva.
$t$, $t$    -- Las líneas, de la más antigua a la más nueva, como estaban antes de la salida (20270126104000).
$t$],
  array[$t$      select s.linea, s.cantidad from public.separado_de_cada_linea(array[p_material]) s
$t$, $t$      select s.linea, s.cantidad
        from jsonb_to_recordset(v_de_antes) as s(linea uuid, material_id uuid, codigo text, numero text, cantidad numeric)
$t$]]);

-- 2. No se anula si lo que volvió ya no está -------------------------------------------------------
-- Repuesto o anulado, el requerimiento del dueño que ya estaba listo vuelve a tener qué recoger, y nadie
-- más se lo dice: marcarlo listo con todo prestado no avisó. El mismo aviso de antes,
-- si sigue sin leer, se da por leído: queda uno.
create or replace function public.avisar_que_volvio_lo_prestado(p_lineas jsonb) returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_rq public.requerimientos%rowtype;
  v_titulo text;
  v_cuerpo text;
begin
  for v_rq in
    select r.* from public.requerimientos r
     where r.estado = 'LISTO_EN_ALMACEN'
       and r.id in (select l.requerimiento_id from jsonb_array_elements(p_lineas) x
                      join public.requerimiento_lineas l on l.id = (x->>'linea')::uuid
                      join public.v_rq_lineas_para_salida v on v.linea_id = l.id
                       -- Fuera de lo que le siga prestado a otro.
                       and v.pendiente > (select coalesce(sum(y.cantidad), 0) from public.prestamos_entre_codigos p
                                           cross join lateral jsonb_to_recordset(p.lineas) as y(linea uuid, cantidad numeric)
                                           where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA') and y.linea = l.id))
  loop
    v_titulo := 'Listo en almacén: ' || v_rq.numero;
    v_cuerpo := format('Volvió lo que Almacén había prestado a otro código: %s ya puede recogerlo · %s',
                       coalesce((select a.nombre from public.areas a where a.id = v_rq.area_id), 'El área'), v_rq.codigo_interno);
    update public.notificaciones n set leida_en = now()
     where n.origen_id = v_rq.id and n.titulo = v_titulo and n.cuerpo = v_cuerpo and n.leida_en is null and n.creado_en < now()
       -- A quien lo hace no le llega otro (`fn_rq_avisar`): el que tenía se queda.
       and n.usuario_id is distinct from public.usuario_actual();
    perform public.fn_rq_avisar(v_rq, v_titulo, v_cuerpo, x.a) from (values ('AREA'), ('EMISOR')) x(a);
  end loop;
end;
$function$;
comment on function public.avisar_que_volvio_lo_prestado(jsonb) is
  'Avisa a quien pidió, y al supervisor de su área, que su requerimiento listo ya tiene qué recoger: volvió lo que Almacén había prestado a otro código. La llaman `prestamo_cerrar_con_su_rq` y `anular_prestamo_entre_codigos` (migración 20270126104000).';
revoke all on function public.avisar_que_volvio_lo_prestado(jsonb) from public, anon, authenticated;

select pg_temp.cambiar('anular_prestamo_entre_codigos(uuid,text)', '23ebad528dfd8539ee3fc5126063170d', array[
  array[$t$  v_devuelto numeric;
begin$t$, $t$  v_devuelto numeric;
  v_de_mas numeric;
  v_quedaria numeric;
begin$t$],
  array[$t$  update public.prestamos_entre_codigos
     set estado = 'ANULADO'$t$, $t$  select greatest(s.separado + s.reservado_ot - s.existencia, 0) into v_de_mas from public.stock_libre_en_almacen(array[v_p.material_id]) s;
  update public.prestamos_entre_codigos
     set estado = 'ANULADO'$t$],
  array[$t$   where id = p_id;
  return p_id;
end$t$, $t$   where id = p_id;
  -- Lo que volvió quedó libre y pudo salir otra vez: separarlo de nuevo sería separar lo que no hay.
  select greatest(s.separado + s.reservado_ot - s.existencia, 0) into v_quedaria from public.stock_libre_en_almacen(array[v_p.material_id]) s;
  if coalesce(v_quedaria, 0) > coalesce(v_de_mas, 0) then
    raise exception 'Lo que % devolvió ya no está libre: salió otra vez o es de otro requerimiento. Para separárselo de nuevo a % faltan %. No se anula: se repone con su RQ de reposición.',
      v_p.codigo_destino, v_p.codigo_dueno, trim_scale(v_quedaria - coalesce(v_de_mas, 0)) using errcode = 'check_violation';
  end if;
  perform public.avisar_que_volvio_lo_prestado(v_p.lineas);
  return p_id;
end$t$]]);

-- 3. Reponer lo de un requerimiento abierto y otro ya cerrado --------------------------------------
select pg_temp.cambiar('prestamo_cerrar_con_su_rq(uuid)', '4f6e562d266ed60f8cea067a7882639c', array[
  array[$t$  v_vivas boolean := true;
begin$t$, $t$  v_vivas boolean := true;
  v_cerrados numeric;
begin$t$],
  array[$t$    -- ¿Siguen abiertas las líneas del dueño a las que se les tomó?
    v_vivas := not exists (
      select 1 from jsonb_array_elements(v_p.lineas) x
        join public.requerimiento_lineas l on l.id = (x->>'linea')::uuid
        join public.requerimientos r on r.id = l.requerimiento_id
       where r.estado in ('ENTREGADO', 'ANULADO'));
$t$, $t$    -- ¿Siguen abiertas las líneas del dueño a las que se les tomó? Si solo algunas, a esas se les separa
    -- lo suyo y el resto queda libre: con el RQ de reposición listo se separaría dos veces.
    select coalesce(sum((x->>'cantidad')::numeric), 0) into v_cerrados
      from jsonb_array_elements(v_p.lineas) x
      join public.requerimiento_lineas l on l.id = (x->>'linea')::uuid
      join public.requerimientos r on r.id = l.requerimiento_id
     where r.estado in ('ENTREGADO', 'ANULADO');
    v_vivas := v_cerrados = 0 or v_cerrados < (select sum((x->>'cantidad')::numeric) from jsonb_array_elements(v_p.lineas) x);
$t$],
  array[$t$    v_texto := case when v_vivas
$t$, $t$    v_texto := case when v_vivas and v_cerrados > 0
      then format('Repuso lo que Almacén prestó de %s a %s (%s de «%s»). Todo se quedó en el almacén: %s separados para %s y %s libres, porque el otro RQ de %s ya se cerró. Si todavía los necesita, pídelos en un RQ.',
                  v_p.codigo_dueno, v_p.codigo_destino, trim_scale(v_p.cantidad), v_p.descripcion,
                  trim_scale(v_p.cantidad - v_cerrados), v_p.codigo_dueno, trim_scale(v_cerrados), v_p.codigo_dueno)
      when v_vivas
$t$],
  array[$t$    v_n := v_n + 1;
$t$, $t$    perform public.avisar_que_volvio_lo_prestado(v_p.lineas);
    v_n := v_n + 1;
$t$]]);

-- 4. Lo prestado de cada insumo, para el requerimiento ---------------------------------------------
-- Sin huella: la 20270122120000 (el insumo comprado a medias) le agrega otra parte.
select pg_temp.cambiar('rq_marcar_listo_en_almacen(uuid,text)', null, array[
  array[$t$  select nombre into v_area from public.areas where id = v_rq.area_id;
$t$, $t$  -- Con todo lo suyo prestado a otro código no hay nada que recoger, y no se dice que lo recojan
  -- (20270126104000). Marcarlo listo sirve para entregarlo con faltante, si ya no hace falta.
  if exists (select 1 from public.requerimiento_lineas l join public.prestamos_entre_codigos p on p.lineas @> jsonb_build_array(jsonb_build_object('linea', l.id))
              where l.requerimiento_id = p_id and p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA'))
     and not exists (select 1 from public.v_rq_lineas_para_salida v
                      where v.requerimiento_id = p_id
                        and v.pendiente > (select coalesce(sum(x.cantidad), 0) from public.prestamos_entre_codigos p
                                            cross join lateral jsonb_to_recordset(p.lineas) as x(linea uuid, cantidad numeric)
                                            where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA') and x.linea = v.linea_id)) then
    return p_id;
  end if;
  select nombre into v_area from public.areas where id = v_rq.area_id;
$t$]]);

create or replace function public.prestado_de_requerimientos(p_ids uuid[])
returns table(requerimiento_id uuid, item integer, prestado numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  -- Lo mismo que `entregado_de_requerimientos`: quién lo lee y de qué RQ.
  if not public.puede_ver_requerimientos() then
    raise exception 'No tienes permiso para ver los requerimientos.' using errcode = 'insufficient_privilege';
  end if;
  p_ids := public.rq_que_leo(p_ids);
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Pide lo prestado de hasta 500 requerimientos a la vez.' using errcode = 'check_violation';
  end if;
  return query
  select l.requerimiento_id, l.item::integer, sum(x.cantidad)
    from public.prestamos_entre_codigos p
   cross join lateral jsonb_to_recordset(p.lineas) as x(linea uuid, cantidad numeric)
    join public.requerimiento_lineas l on l.id = x.linea
   where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA') and l.requerimiento_id = any(p_ids)
   group by l.requerimiento_id, l.item
   order by l.requerimiento_id, l.item;
end;
$function$;
comment on function public.prestado_de_requerimientos(uuid[]) is
  'Cuánto de cada insumo le prestó Almacén a otro código y todavía no se repone. Solo trae los insumos con algo prestado (migración 20270126104000).';
revoke all on function public.prestado_de_requerimientos(uuid[]) from public, anon;
grant execute on function public.prestado_de_requerimientos(uuid[]) to authenticated;

-- 5. El recorrido dice que espera la reposición ----------------------------------------------------
select pg_temp.cambiar('recorrido_de_requerimientos(uuid[])', '7a26570ea5e77d70acde8a4a6298edcf', array[
  array[$t$  -- El único paso sin columna: el RQ listo$t$, $t$  -- Lo que Almacén le prestó a otro código y no se repone: había llegado, pero no está (20270126104000).
  prestadas as (
    select l.requerimiento_id as rq, l.id as linea, p.id as prestamo, x.cantidad, p.estado = 'PENDIENTE' as falta_pedir,
           case when p.estado = 'PENDIENTE' then p.registrado_en else coalesce(p.enlazado_en, p.registrado_en) end as desde,
           z.id as repone, z.numero, z.estado
      from public.prestamos_entre_codigos p
      cross join lateral jsonb_to_recordset(p.lineas) as x(linea uuid, cantidad numeric)
      join public.requerimiento_lineas l on l.id = x.linea
      left join public.requerimientos z on z.id = p.requerimiento_reposicion_id
     where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA') and l.requerimiento_id = any(p_ids)
  ),
  -- El RQ al que no le queda nada por recoger fuera de lo prestado: el préstamo sin RQ de reposición
  -- va primero, y después el que se pidió antes. Lo tiene quien tenga ese RQ, según su propio
  -- recorrido (Gerencia, el conductor, Almacén…). Si a ese también le prestaron lo suyo no se sigue
  -- la cadena, y quien no lo lee por ser de otra área sabe solo si se compra o lo tiene Almacén.
  prestados as (
    select u.rq, u.falta_pedir, u.desde, case when not u.falta_pedir then u.numero end as reposicion,
           case when u.falta_pedir then 'Requerimientos'
                else coalesce(
                  case when u.estado not in ('LISTO_EN_ALMACEN', 'ENTREGADO', 'ANULADO')
                             and not exists (select 1 from public.requerimiento_lineas l
                                               join public.prestamos_entre_codigos p on p.lineas @> jsonb_build_array(jsonb_build_object('linea', l.id))
                                              where l.requerimiento_id = u.repone and p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA'))
                       then (select h.puesto from public.recorrido_de_requerimientos(array[u.repone]) h where h.situacion = 'AHORA' limit 1) end,
                  case when u.estado = 'PEDIDO' then 'Requerimientos'
                       when u.estado in ('SIN_STOCK', 'EN_ATENCION') then 'Logística' else 'Almacén' end) end as puesto
      from (
        select distinct on (y.rq) y.*
          from prestadas y
         where exists (select 1 from public.v_rq_lineas_para_salida v where v.requerimiento_id = y.rq and v.pendiente > 0)
           and not exists (select 1 from public.v_rq_lineas_para_salida v
                            where v.requerimiento_id = y.rq
                              and v.pendiente > (select coalesce(sum(o.cantidad), 0) from prestadas o where o.linea = v.linea_id))
         order by y.rq, y.falta_pedir desc, y.desde, y.prestamo) u
  ),
  -- El único paso sin columna: el RQ listo$t$],
  array[$t$             when q.estado = 'LISTO_EN_ALMACEN' then coalesce(q.area, 'El área que lo pidió')
$t$, $t$             when z.rq is not null and (g.rq is not null or q.estado = 'LISTO_EN_ALMACEN') then z.puesto
             when q.estado = 'LISTO_EN_ALMACEN' then coalesce(q.area, 'El área que lo pidió')
$t$],
  array[$t$             when q.estado = 'LISTO_EN_ALMACEN' then 'RECOJO_DEL_AREA'
$t$, $t$             when z.rq is not null and (g.rq is not null or q.estado = 'LISTO_EN_ALMACEN')
               then case when z.falta_pedir then 'PRESTADO_POR_PEDIR' else 'PRESTADO' end
             when q.estado = 'LISTO_EN_ALMACEN' then 'RECOJO_DEL_AREA'
$t$],
  array[$t$             when q.estado = 'LISTO_EN_ALMACEN' then q.listo_en_almacen_en
$t$, $t$             when z.rq is not null and (g.rq is not null or q.estado = 'LISTO_EN_ALMACEN') then z.desde
             when q.estado = 'LISTO_EN_ALMACEN' then q.listo_en_almacen_en
$t$],
  array[$t$           case when q.estado in ('SIN_STOCK', 'EN_ATENCION') and not coalesce(f.falta_sustento, false)$t$,
        $t$           case when z.rq is not null and (g.rq is not null or q.estado = 'LISTO_EN_ALMACEN')
                     and not coalesce(f.falta_sustento, false) and not coalesce(f.espera_diseno, false) then z.reposicion
                when q.estado in ('SIN_STOCK', 'EN_ATENCION') and not coalesce(f.falta_sustento, false)$t$],
  array[$t$      left join salidas x on x.rq = q.id
$t$, $t$      left join salidas x on x.rq = q.id
      left join prestados z on z.rq = q.id
$t$]]);
