-- =============================================================================
-- LOS CABOS SUELTOS DEL PRÉSTAMO ENTRE CÓDIGOS (supervisión del 23/12/2026, punto 06)
-- -----------------------------------------------------------------------------
--   1. Sacar con el requerimiento de quien recibe más de lo suyo, cuando va en la misma línea de compra
--      que el del dueño y todavía falta llegar una parte: la pantalla proponía el préstamo y la base
--      respondía «recarga el kardex», o lo anotaba y descontaba lo prestado dos veces. No hace falta
--      prestar: lo que falta llegar de esa compra es del dueño. La base lo dice («MISMA_COMPRA») y la
--      pantalla registra la salida sin préstamo.
--   2. Anular un préstamo cuyo material volvió y salió otra vez como libre dejaba separado lo que ya no
--      está. Ahora no se anula: se repone con su requerimiento.
--   3. Reponer un préstamo tomado de dos requerimientos, uno abierto y uno ya cerrado, separaba dos
--      veces lo del abierto. Ahora lo que llegó se queda en el almacén: al abierto se le separa lo suyo
--      y el resto queda libre, y el aviso lo dice.
--   4. `prestado_de_requerimientos`: cuánto de cada insumo está prestado, para que el requerimiento no
--      diga «para recoger» de lo que no está.
--   5. El recorrido decía «Ya llegó todo: falta marcarlo listo para recoger» del requerimiento con algo
--      prestado, o que lo recoja el área si ya estaba listo. Ahora dice que espera su reposición, y a quién le toca pedirla.
--
-- No borra ni corrige datos. Idempotente.
-- =============================================================================

-- 0. Cambia una parte de una función, solo si es la que conoce el repositorio ----------------------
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
  if md5((select replace(p.prosrc, E'\r', '') from pg_proc p where p.oid = v_oid)) <> p_conocida then
    raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', p_firma;
  end if;
  for i in 1 .. array_length(p_cambios, 1) loop
    if position(p_cambios[i][1] in v_def) = 0 then raise exception 'No se encontró en % lo que había que cambiar (%).', p_firma, i; end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  execute v_def;
end $$;

-- 1. No se presta lo que cubre la misma compra ----------------------------------------------------
select pg_temp.cambiar('registrar_prestamo_entre_codigos(uuid,uuid,numeric,uuid,text,text,text,text,uuid,jsonb,text)',
  'bd425b4317fbedc53ee13c479f193fae', array[
  array[$t$  v_lineas jsonb;
  v_l record;$t$, $t$  v_lineas jsonb;
  v_de_antes jsonb;
  v_l record;$t$],
  array[$t$  -- La salida, con todas sus reglas; el accesorio$t$, $t$  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) into v_de_antes from public.separado_de_cada_linea(array[p_material]) s;

  -- La salida, con todas sus reglas; el accesorio$t$],
  -- El reintento de una salida que ya entró así, sin préstamo.
  array[$t$    raise exception 'Este préstamo ya quedó registrado la primera vez$t$, $t$    if not exists (select 1 from public.prestamos_entre_codigos p where p.movimiento_id = p_id) then
      raise exception 'Esa salida ya entró sin préstamo: recarga la pantalla.' using errcode = 'check_violation', hint = 'MISMA_COMPRA';
    end if;
    raise exception 'Este préstamo ya quedó registrado la primera vez$t$],
  array[$t$  -- Cada dueño: que tenga separado eso, y de qué líneas de sus RQ se toma.
$t$, $t$  -- Si quien recibe y el dueño van en la misma línea de compra y falta llegar una parte, la salida ya
  -- movió el reparto: lo que se lleva de más le cuenta a él, y lo que falta llegar es del dueño
  -- (20270126104000). Un accesorio no sale sin préstamo, y ahí se presta como siempre.
  if not v_acc and p_requerimiento_linea is not null
     and (select coalesce(sum(greatest(a.cantidad - coalesce(d.cantidad, 0), 0)), 0)
            from jsonb_to_recordset(v_de_antes) as a(linea uuid, material_id uuid, cantidad numeric)
            left join public.separado_de_cada_linea(array[p_material]) d on d.linea = a.linea and d.material_id = a.material_id
           where a.linea <> p_requerimiento_linea) >= v_total then
    raise exception 'No hace falta prestar: lo que sale de más lo cubre lo que falta llegar de la misma compra. Registra la salida sin préstamo.'
      using errcode = 'check_violation', hint = 'MISMA_COMPRA';
  end if;

  -- Cada dueño: que tenga separado eso, y de qué líneas de sus RQ se toma.
$t$]]);

-- 2. No se anula si lo que volvió ya no está -------------------------------------------------------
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
    raise exception 'Lo que % devolvió ya salió otra vez del almacén: para separárselo de nuevo a % faltan %. No se anula: se repone con su RQ de reposición.',
      v_p.codigo_destino, v_p.codigo_dueno, trim_scale(v_quedaria - coalesce(v_de_mas, 0)) using errcode = 'check_violation';
  end if;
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
$t$]]);

-- 4. Lo prestado de cada insumo, para el requerimiento ---------------------------------------------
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
    select l.requerimiento_id as rq, l.id as linea, sum(x.cantidad) as cantidad, bool_or(p.estado = 'PENDIENTE') as falta_pedir
      from public.prestamos_entre_codigos p
      cross join lateral jsonb_to_recordset(p.lineas) as x(linea uuid, cantidad numeric)
      join public.requerimiento_lineas l on l.id = x.linea
     where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA') and l.requerimiento_id = any(p_ids)
     group by l.requerimiento_id, l.id
  ),
  -- `queda`: al RQ listo le queda algo por recoger además de lo prestado.
  prestados as (
    select z.rq, bool_or(z.falta_pedir) as falta_pedir,
           exists (select 1 from public.v_rq_lineas_para_salida v left join prestadas y on y.linea = v.linea_id
                    where v.requerimiento_id = z.rq and v.pendiente > coalesce(y.cantidad, 0)) as queda
      from prestadas z
     group by z.rq
  ),
  -- El único paso sin columna: el RQ listo$t$],
  array[$t$             when q.estado = 'LISTO_EN_ALMACEN' then coalesce(q.area, 'El área que lo pidió')
$t$, $t$             when (g.rq is not null or q.estado = 'LISTO_EN_ALMACEN' and not z.queda) and z.falta_pedir then 'Requerimientos'
             when q.estado = 'LISTO_EN_ALMACEN' and not z.queda then 'Almacén'
             when q.estado = 'LISTO_EN_ALMACEN' then coalesce(q.area, 'El área que lo pidió')
$t$],
  array[$t$             when q.estado = 'LISTO_EN_ALMACEN' then 'RECOJO_DEL_AREA'
$t$, $t$             when z.rq is not null and (g.rq is not null or q.estado = 'LISTO_EN_ALMACEN' and not z.queda)
               then case when z.falta_pedir then 'PRESTADO_POR_PEDIR' else 'PRESTADO' end
             when q.estado = 'LISTO_EN_ALMACEN' then 'RECOJO_DEL_AREA'
$t$],
  array[$t$      left join salidas x on x.rq = q.id
$t$, $t$      left join salidas x on x.rq = q.id
      left join prestados z on z.rq = q.id
$t$]]);
