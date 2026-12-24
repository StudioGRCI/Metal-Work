-- =============================================================================
-- LO QUE SE PRESTA A OTRO CÓDIGO YA SALIÓ DEL ALMACÉN (supervisión del 23/12/2026, punto 06)
-- -----------------------------------------------------------------------------
-- Una línea de compra trae 10 discos, 5 para el requerimiento de un código y 5 para
-- el de otro. Almacén le presta a un tercero los 5 del segundo y, después, vuelven 3
-- al proveedor. Quedan 2 en el almacén, y «Stock en almacén» decía 5 separados para
-- el primero; a su requerimiento le decía que le llegó todo, y si estaba listo,
-- que pase a recogerlo.
--
-- El reparto de lo que llegó (`reparto_de_la_linea_de_compra`) cuenta primero lo que
-- ya se le entregó a cada insumo, y lo prestado no lo miraba: a quien se le prestó lo
-- suyo le quitaba lo devuelto, aunque de lo suyo no quedaba nada que devolver.
--
-- Ahora lo prestado cuenta como lo entregado: de esa compra ya salió. Lo que vuelve
-- al proveedor sale de lo que sigue en el almacén, y a ese requerimiento se le dice
-- (deja de estar listo, y si el proveedor no lo repone, vuelve a «por comprar»). A
-- quien se le prestó se le repone con su requerimiento de reposición, como siempre.
--
--   1. `prestado_de_la_linea_de_compra`: cuánto se prestó de lo de cada insumo.
--   2. `reparto_de_la_linea_de_compra` y `en_mano_de_la_linea_de_compra` lo cuentan.
--   3. Lo que Almacén puede devolver de una compra tampoco cuenta lo prestado, y el
--      aviso que lo impide lo dice.
--
-- Lo que esta cuenta no arregla, y ya pasaba antes:
--   · La base no guarda de qué compra salió lo que estaba libre. Si la compra trajo de más, lo que sobra
--     sale siempre con el préstamo (primero sale lo libre), y lo que después vuelve al proveedor puede
--     dejar separado ese tanto de más. Lo mismo si el otro código regresa una parte y vuelve a salir.
--   · Si lo que vuelve al proveedor es de la compra de la reposición, ya cerrada, al dueño no se le quita.
--   · Si Almacén completó un requerimiento con su stock sin anotarlo, lo que se le preste cuenta como de
--     la compra, igual que cuando lo recoge.
-- En los tres casos «Stock en almacén» lo muestra: «Se separó N más de lo que hay».
--
-- No borra ni corrige datos: son cuentas que se hacen al leer. Idempotente.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
do $$
declare
  conocidas constant jsonb := '{
    "reparto_de_la_linea_de_compra(uuid,numeric,boolean,timestamptz)": ["594519861d4b1a2462d65868e18cedac", "f39b8cdd8ef047741ea8026e42196968"],
    "en_mano_de_la_linea_de_compra(uuid)": ["a3238f587dbe3b8258b8514b4244e4f5", "57418949f57e0f3f99c1425a6ce75263"],
    "devolver_al_proveedor(uuid,uuid,numeric,text,text,boolean)": ["24d9185438b744188524940ad513aa49", "0455928a0495f0e424a1deb805bfcf31"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: primero la 20270122100500 (lo que ya no va a llegar).', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Cuánto se prestó de lo de cada insumo ---------------------------------------------------------
create or replace function public.prestado_de_la_linea_de_compra(p_detalle uuid, p_hasta timestamptz)
returns table(linea_id uuid, fuera numeric, fuera_antes numeric, ya_repuesto numeric, fuera_seguro numeric)
language plpgsql
stable
rows 5
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  with x as (
    -- `cuanto`: lo que el otro no ha regresado; si regresa entero, no hay nada prestado. `al_reponer`:
    -- lo mismo, mirado cuando se le repuso (lo que regrese después ya no cuenta). Repuesto, si la
    -- reposición volvió a ser suya: con su requerimiento ya cerrado, sale con el de reposición.
    -- `seguro`: si con lo prestado salió también algo libre, no se sabe qué regresó; para lo que se
    -- puede devolver al proveedor se cuenta que lo primero que regresó es lo prestado.
    select p.id, y.linea, p.registrado_en, p.registrado_en < k.llego as antes_de_llegar,
           least(y.cantidad, greatest(s.fuera - y.antes, 0)) as cuanto,
           least(y.cantidad, greatest(s.al_reponer - y.antes, 0)) as al_reponer,
           least(y.cantidad, greatest(s.fuera - (m.cantidad::numeric - y.total) - y.antes, 0)) as seguro,
           case when p.repuesto_en <= coalesce(p_hasta, p.repuesto_en) then p.repuesto_en end as repuesto_en,
           coalesce(p.repuesto_en <= coalesce(p_hasta, p.repuesto_en)
                    and (r.estado <> 'ENTREGADO' or r.entregado_en >= p.repuesto_en), false) as repuesto,
           coalesce(l.cantidad_en_stock, 0)::numeric as en_stock
      from public.orden_compra_material_detalles d
     cross join lateral (select min(m.registrado_en) as llego from public.movimientos_materiales m
                          where m.orden_compra_detalle_id = d.id and m.tipo = 'INGRESO') k
      join public.prestamos_entre_codigos p on p.material_id = d.material_id and p.estado <> 'ANULADO'
                                           and (p_hasta is null or p.registrado_en <= p_hasta)
                                           -- Solo los que tomaron de un insumo de esta línea: del mismo
                                           -- material puede haber cientos.
                                           and p.lineas @> any (array(select jsonb_build_array(jsonb_build_object('linea', t.id))
                                                                        from public.requerimiento_lineas t where t.orden_compra_detalle_id = p_detalle))
      join public.movimientos_materiales m on m.id = p.movimiento_id
     cross join lateral (
       select greatest(m.cantidad::numeric - coalesce(sum(v.cantidad::numeric), 0), 0) as fuera,
              greatest(m.cantidad::numeric - coalesce(sum(v.cantidad::numeric)
                       filter (where p.repuesto_en is null or v.registrado_en <= p.repuesto_en), 0), 0) as al_reponer
         from public.movimientos_materiales v
        where v.devolucion_de = m.id and v.tipo = 'INGRESO' and (p_hasta is null or v.registrado_en <= p_hasta)) s
     -- Lo que sigue fuera de esa salida se reparte entre todo lo que prestó, de uno o de varios códigos.
     cross join lateral (
       select w.id, w.linea, w.cantidad, sum(w.cantidad) over () as total,
              coalesce(sum(w.cantidad) over (order by w.codigo_dueno, w.n rows between unbounded preceding and 1 preceding), 0) as antes
         from (select e.id, e.codigo_dueno, j.n, (j.v ->> 'linea')::uuid as linea, (j.v ->> 'cantidad')::numeric as cantidad
                 from public.prestamos_entre_codigos e
                cross join lateral jsonb_array_elements(e.lineas) with ordinality j(v, n)
                where e.movimiento_id = p.movimiento_id and e.estado <> 'ANULADO') w) y
      join public.requerimiento_lineas l on y.id = p.id and l.id = y.linea and l.orden_compra_detalle_id = d.id
      join public.requerimientos r on r.id = l.requerimiento_id
     where d.id = p_detalle
       -- Si salió con un requerimiento de esta misma compra, ya se cuenta como entregado a ese.
       and not exists (select 1 from public.requerimiento_lineas o
                        where o.id = m.requerimiento_linea_id and o.orden_compra_detalle_id = d.id)
  ), z as (
    -- Al reponerle, cuánto de esta compra había salido por ese insumo: lo entregado y lo prestado
    -- hasta ahí, menos lo que Almacén le puso de su stock. Eso no vuelve a esta compra: lo repuesto
    -- llegó por otro lado. Se mira en ese momento, porque lo que recoge después puede ser de lo
    -- repuesto. Lo que se prestó antes de que esta compra llegara no era de ella.
    select x.linea,
           greatest(coalesce((select sum(greatest(m.cantidad::numeric - coalesce((select sum(v.cantidad::numeric) from public.movimientos_materiales v
                                                                                   where v.devolucion_de = m.id and v.tipo = 'INGRESO'
                                                                                     and (p_hasta is null or v.registrado_en <= p_hasta)), 0), 0))
                                from public.movimientos_materiales m
                               where m.requerimiento_linea_id = x.linea and m.tipo = 'SALIDA' and m.registrado_en < x.repuesto_en), 0)
                    + (select sum(o.al_reponer) from x o
                        where o.linea = x.linea and not o.antes_de_llegar and o.registrado_en < x.repuesto_en
                          and (o.repuesto_en is null or o.repuesto_en >= x.repuesto_en))
                    - greatest(x.en_stock - (select coalesce(sum(o.al_reponer), 0) from x o where o.linea = x.linea and o.antes_de_llegar), 0), 0) as salio
      from x where x.repuesto and not x.antes_de_llegar
  )
  select x.linea,
         coalesce(sum(x.cuanto) filter (where not x.repuesto), 0),
         coalesce(sum(x.cuanto) filter (where not x.repuesto and x.antes_de_llegar), 0),
         coalesce((select max(z.salio) from z where z.linea = x.linea), 0),
         coalesce(sum(x.seguro) filter (where not x.repuesto and not x.antes_de_llegar), 0)
    from x
   group by x.linea;
end;
$function$;
comment on function public.prestado_de_la_linea_de_compra(uuid, timestamptz) is
  'De cada insumo de esa línea de OC, lo que se le prestó a otro código: cuánto sigue fuera del almacén, cuánto de eso salió antes de que llegara la compra, si ya se le repuso, cuánto de esta compra había salido por él hasta ese momento; y cuánto sigue fuera de seguro, después de que llegara. Con `p_hasta`, como estaba en ese momento. La usan `reparto_de_la_linea_de_compra` y `en_mano_de_la_linea_de_compra` (migración 20270126103000).';
revoke all on function public.prestado_de_la_linea_de_compra(uuid, timestamptz) from public, anon, authenticated;

-- 2. El reparto y lo que queda en la mano ----------------------------------------------------------
create or replace function public.reparto_de_la_linea_de_compra(p_detalle uuid, p_neto numeric, p_antes boolean, p_hasta timestamptz)
returns table(linea_id uuid, requerimiento_id uuid, falta numeric, entregado numeric, llegado numeric)
language plpgsql
stable
set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  with p as (
    -- Casi nunca hay nada prestado de ese material, y entonces no se llama: esta cuenta se hace por
    -- cada línea de OC al pintar «Stock en almacén».
    select x.linea_id, x.fuera - x.fuera_antes as fuera, x.fuera_antes, x.ya_repuesto, q.material_id as material
      from (select d.id, d.material_id from public.orden_compra_material_detalles d
             where d.id = p_detalle
               and exists (select 1 from public.prestamos_entre_codigos e where e.material_id = d.material_id and e.estado <> 'ANULADO')) q
     cross join lateral public.prestado_de_la_linea_de_compra(q.id, p_hasta) x
  ), l as (
    select l.id, l.requerimiento_id, r.estado = 'ENTREGADO' and coalesce(r.entregado_en <= p_hasta, true) as cerrado,
           r.estado = 'LISTO_EN_ALMACEN' as listo, r.creado_en, r.numero, l.item,
           greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta,
           -- Lo que Almacén le prestó a otro código de lo suyo también salió ya: lo que vuelve al
           -- proveedor sale de lo que sigue en el almacén, que es de los demás. Lo prestado antes de que
           -- la compra llegara no era de ella: solo gasta lo que Almacén le puso de su stock.
           least(greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0),
                 -- Si se compró otro material, lo prestado de él no gasta lo que Almacén puso del pedido.
                 case when p.material <> l.material_id
                      then coalesce(p.fuera, 0) + greatest(coalesce(v.salio, 0) - coalesce(l.cantidad_en_stock, 0), 0)
                      else greatest(coalesce(v.salio, 0) + coalesce(p.fuera, 0)
                                    - greatest(coalesce(l.cantidad_en_stock, 0) - coalesce(p.fuera_antes, 0), 0), 0) end)::numeric as entregado,
           coalesce(p.ya_repuesto, 0) as ya_repuesto, coalesce(v.vuelto, 0) as vuelto, l.devuelto_sin_reponer, l.sin_llegar
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
      left join p on p.linea_id = l.id
      -- Lo que salió para el insumo sin lo que volvió, y si volvió algo.
      cross join lateral (
        select sum(greatest(m.cantidad::numeric - d.vuelto, 0)) as salio, sum(d.vuelto) as vuelto
          from public.movimientos_materiales m
          cross join lateral (select coalesce(sum(x.cantidad::numeric), 0) as vuelto from public.movimientos_materiales x
                               where x.devolucion_de = m.id and x.tipo = 'INGRESO' and (p_hasta is null or x.registrado_en <= p_hasta)) d
         where m.requerimiento_linea_id = l.id and m.tipo = 'SALIDA' and (p_hasta is null or m.registrado_en <= p_hasta)) v
     where l.orden_compra_detalle_id = p_detalle and r.estado <> 'ANULADO'
  ), v as (
    -- Tampoco, casi siempre, regresó nadie nada.
    select x.linea_id, x.regreso, x.se_fue
      from (select p_detalle as detalle from l where l.vuelto > 0 and l.falta > l.entregado limit 1) q
     cross join lateral public.lo_que_regreso_y_se_fue(q.detalle, case when p_antes then p_neto end, p_hasta) x
  ), partes as (
    -- Lo que a cada insumo le falta recoger. Primero, lo que se le prestó a otro código y ya se le
    -- repuso: de esta compra le llegó (si su requerimiento ya se cerró, no se le guarda). Lo demás, en
    -- cuatro: lo que regresó y sigue en el almacén (si su requerimiento está listo, lo espera), lo que
    -- nunca recogió, lo que regresó y se fue al proveedor, y lo que ya se le dijo que no tendrá. Los
    -- ya entregados, en el mismo orden, después de todos los que esperan.
    select l.id, l.creado_en, l.numero, l.item, x.turno + case when l.cerrado then 4 else 0 end as turno,
           case x.turno when 0 then q.repuesto
                        when 1 then case when l.listo or l.cerrado then y.regreso - y.se_fue - z.de_lo_que_sigue else 0 end
                        when 3 then y.se_fue - z.de_lo_que_se_fue
                        when 4 then z.de_lo_que_se_fue + z.de_lo_que_no_recogio + z.de_lo_que_sigue
                        else l.falta - l.entregado - q.repuesto - y.se_fue - z.de_lo_que_no_recogio
                             - case when l.listo or l.cerrado then y.regreso - y.se_fue else 0 end end as cuanto
      from l
      left join v on v.linea_id = l.id
      cross join lateral (select case when l.cerrado then 0 else greatest(least(l.falta, l.ya_repuesto) - l.entregado, 0) end as repuesto) q
      cross join lateral (select least(l.falta - l.entregado - q.repuesto, coalesce(v.regreso, 0)) as regreso,
                                 least(l.falta - l.entregado - q.repuesto, coalesce(v.regreso, 0), coalesce(v.se_fue, 0)) as se_fue) y
      cross join lateral public.de_donde_se_quedo_sin(l.devuelto_sin_reponer, l.sin_llegar, y.se_fue, l.falta - l.entregado - q.repuesto - y.regreso, y.regreso - y.se_fue) z
      cross join (values (0), (1), (2), (3), (4)) x(turno)
  ), c as (
    select p.id, p.cuanto,
           coalesce(sum(p.cuanto) over (order by p.turno, p.creado_en, p.numero, p.item
                                        rows between unbounded preceding and 1 preceding), 0) as antes
      from partes p
  )
  select l.id, l.requerimiento_id, l.falta, l.entregado,
         l.entregado + (select sum(least(c.cuanto, greatest(greatest(coalesce(p_neto, 0) - (select sum(y.entregado) from l y), 0) - c.antes, 0)))
                          from c where c.id = l.id)
    from l;
end;
$function$;
revoke all on function public.reparto_de_la_linea_de_compra(uuid, numeric, boolean, timestamptz) from public, anon, authenticated;

create or replace function public.en_mano_de_la_linea_de_compra(p_detalle uuid)
returns numeric
language sql
stable
set search_path to 'public'
as $function$
  with k as (
    select k.neto,
           (select min(m.registrado_en) from public.movimientos_materiales m
             where m.orden_compra_detalle_id = p_detalle and m.tipo = 'INGRESO') as llego,
           (select d.material_id from public.orden_compra_material_detalles d where d.id = p_detalle) as material
      from public.cuenta_de_la_linea_de_compra(p_detalle) k
  ), s as (
    select greatest(l.cantidad - coalesce(l.cantidad_en_stock, 0), 0)::numeric as falta,
           coalesce(l.cantidad_en_stock, 0)::numeric as en_stock,
           coalesce(sum(n.neta) filter (where m.registrado_en < k.llego), 0) + coalesce(p.fuera_antes, 0) as antes,
           coalesce(sum(n.neta) filter (where m.registrado_en >= k.llego), 0) + case when l.material_id <> k.material then 0 else coalesce(p.fuera_seguro, 0) end as despues,
           case when l.material_id <> k.material then coalesce(p.fuera_seguro, 0) else 0 end as de_otro
      from k
      join public.requerimiento_lineas l on l.orden_compra_detalle_id = p_detalle
      join public.requerimientos r on r.id = l.requerimiento_id and r.estado <> 'ANULADO'
      -- Lo que se le prestó a otro código y todavía no se repone también salió.
      left join public.prestado_de_la_linea_de_compra(p_detalle, null) p on p.linea_id = l.id
      -- Solo lo que salió del material de la OC: lo entregado con otro no salió de ella.
      left join public.movimientos_materiales m on m.requerimiento_linea_id = l.id and m.tipo = 'SALIDA'
                                               and m.material_id = k.material
      left join lateral (
        select greatest(m.cantidad::numeric - coalesce((select sum(d.cantidad::numeric) from public.movimientos_materiales d
                                                          where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0), 0) as neta) n on true
     group by l.id, l.material_id, l.cantidad, l.cantidad_en_stock, k.material, p.fuera_antes, p.fuera_seguro
  )
  select greatest(k.neto - coalesce((select sum(least(s.falta, s.de_otro + greatest(s.despues - greatest(s.en_stock - s.antes, 0), 0))) from s), 0), 0)
    from k
$function$;
revoke all on function public.en_mano_de_la_linea_de_compra(uuid) from public, anon, authenticated;

-- 3. El aviso que impide devolver de más también habla de lo prestado -------------------------------
do $$
declare
  v_def text := pg_get_functiondef('public.devolver_al_proveedor(uuid,uuid,numeric,text,text,boolean)'::regprocedure);
  v_antes constant text := 'lo que ya se entregó a sus RQ vuelve primero como devolución del taller.';
  v_ahora constant text := 'lo que ya se entregó a sus RQ o se prestó a otro código vuelve primero como devolución del taller.';
begin
  if position(v_ahora in v_def) = 0 then
    if position(v_antes in v_def) = 0 then
      raise exception 'No se encontró el aviso de devolver_al_proveedor: no se cambia.';
    end if;
    execute replace(v_def, v_antes, v_ahora);
  end if;
end $$;
