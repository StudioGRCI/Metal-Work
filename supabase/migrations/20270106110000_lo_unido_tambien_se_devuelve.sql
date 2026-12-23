-- Lo que salió con un código que después se unió a otro también se devuelve (2026-12-23).
--
-- Dos cosas de la supervisión del código del 23/12/2026, que son la misma lista:
--
--   · El taller sacó 4 con un código, Almacén unió ese código a otro en
--     «Repetidos» y a los días vuelven 2. Con el código viejo la base decía «El
--     material no está activo» y con el que quedó, «Selecciona la entrega
--     original de este material»: no había cómo devolverlo sin deshacer la unión.
--   · «Registrar ingreso» ofrecía para devolver las últimas 100 salidas de todo
--     el almacén, también las ya devueltas enteras. La 101 no aparecía.
--
-- Desde ahora la devolución acepta la entrega de un código unido al material, si
-- los dos se cuentan en la misma unidad (2 KG no entran como 2 UND), y
-- `entregas_para_devolver` da las del material elegido, con las de sus códigos
-- unidos, sin las devueltas enteras y con lo que falta por volver de cada una.
--
-- Y el precio de un ingreso admite diez decimales, como el de una OC y el de la
-- Valorización (20261203510000), en vez de cuatro: el formulario pregunta si va
-- con IGV o sin IGV, y sin el 18 % casi nunca cabe en cuatro. Obligar a escribirlo
-- «sin IGV» con dos decimales es lo que hacía entrar precios con el IGV adentro.
--
-- No toca datos. Idempotente. El permiso es el de siempre, `almacen.recibir`.

do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.registrar_ingreso_almacen(uuid,uuid,numeric,text,text,numeric,text,uuid)');
  if huella is null then
    raise exception 'Falta la función registrar_ingreso_almacen: esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('48dc54593464828449c26b3c41ad680b', 'dd95f15128f2cb1981a81715feb38482') then
    raise exception 'La función registrar_ingreso_almacen no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- El material y los códigos que se unieron a él, también a través de otro, con
-- la misma unidad. La unión que se deshizo (`POR_VER`) no cuenta.
create or replace function public.materiales_unidos_a(p_material uuid)
returns table(id uuid)
language sql
stable
security definer
set search_path to 'public'
as $function$
  with recursive suyos(id, unidad, vuelta) as (
    select m.id, m.unidad_medida_id, 0 from public.materiales m where m.id = p_material
    union all
    select r.repetido_id, s.unidad, s.vuelta + 1
      from suyos s
      join public.materiales_repetidos r on r.queda_id = s.id and r.estado = 'UNIDO'
      join public.materiales m on m.id = r.repetido_id and m.unidad_medida_id = s.unidad
     where s.vuelta < 20
  )
  select distinct s.id from suyos s;
$function$;
comment on function public.materiales_unidos_a(uuid) is
  'El material y los códigos repetidos que terminaron unidos a él, en su misma unidad. Interna.';
revoke all on function public.materiales_unidos_a(uuid) from public, anon, authenticated;

create or replace function public.entregas_para_devolver(p_material uuid)
returns table(id uuid, fecha timestamptz, codigo text, destino text, recibio text, documento text, entregado numeric, devuelto numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  perform public.exigir_permiso('almacen.recibir');
  return query
  select m.id, m.registrado_en, mat.codigo, m.codigo_unidad, m.recibido_por_nombre, m.documento_referencia,
         m.cantidad::numeric, d.devuelto
    from public.movimientos_materiales m
    join public.materiales mat on mat.id = m.material_id
    cross join lateral (
      select coalesce(sum(x.cantidad::numeric), 0) as devuelto
        from public.movimientos_materiales x where x.devolucion_de = m.id) d
   where m.tipo in ('DESPACHO', 'SALIDA')
     and m.material_id in (select u.id from public.materiales_unidos_a(p_material) u)
     and d.devuelto < m.cantidad::numeric
   order by m.registrado_en desc, m.id;
end;
$function$;
comment on function public.entregas_para_devolver(uuid) is
  'Las entregas de ese material (y de los códigos unidos a él) que todavía pueden volver al almacén, con lo que ya volvió de cada una. Pide almacen.recibir.';
revoke all on function public.entregas_para_devolver(uuid) from public, anon;
grant execute on function public.entregas_para_devolver(uuid) to authenticated;

create or replace function public.registrar_ingreso_almacen(p_id uuid, p_material uuid, p_cantidad numeric, p_origen text, p_documento text, p_precio numeric, p_moneda text, p_devolucion uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_existente public.movimientos_materiales%rowtype; v_original public.movimientos_materiales%rowtype; v_devuelto numeric;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_id is null or p_cantidad is null or p_cantidad<=0 or p_cantidad<>round(p_cantidad,3)
     or p_origen is null or p_origen not in ('SALDO_INICIAL','INGRESO_GENERAL','DEVOLUCION')
     or length(btrim(coalesce(p_documento,''))) not between 2 and 100
     or (p_precio is not null and (p_precio<0 or p_precio<>round(p_precio,10))) or p_moneda is null or p_moneda not in ('PEN','USD') then
    raise exception 'Indica material, cantidad, origen, documento y precio válidos.';
  end if;
  perform 1 from public.materiales where id=p_material and activo for update;
  if not found then raise exception 'El material no está activo.'; end if;
  if p_origen='DEVOLUCION' then
    -- La entrega puede ser de un código que después se unió a este: vuelve al que quedó.
    select * into v_original from public.movimientos_materiales where id=p_devolucion and tipo in ('DESPACHO','SALIDA')
      and material_id in (select x.id from public.materiales_unidos_a(p_material) x) for update;
    if not found then raise exception 'Selecciona la entrega original de este material.'; end if;
    p_precio:=v_original.precio_unitario;
    p_moneda:=coalesce(v_original.moneda,p_moneda);
  elsif p_devolucion is not null then raise exception 'Solo una devolución puede vincularse a una entrega.';
  end if;
  select * into v_existente from public.movimientos_materiales where id=p_id;
  if found then
    if v_existente.registrado_por=public.usuario_actual() and v_existente.material_id=p_material and v_existente.cantidad=p_cantidad
      and v_existente.origen=p_origen and v_existente.documento_referencia=btrim(p_documento)
      and v_existente.precio_unitario is not distinct from p_precio and v_existente.moneda=p_moneda
      and v_existente.devolucion_de is not distinct from p_devolucion then return p_id; end if;
    raise exception 'El ingreso ya existe con otros datos. Recarga antes de volver a intentar.';
  end if;
  if p_origen='DEVOLUCION' then
    select coalesce(sum(cantidad),0) into v_devuelto from public.movimientos_materiales where devolucion_de=p_devolucion;
    if v_devuelto+p_cantidad>v_original.cantidad then raise exception 'La devolución supera lo entregado en la salida original.'; end if;
  end if;
  insert into public.movimientos_materiales(id,tipo,material_id,cantidad,origen,documento_referencia,registrado_por,precio_unitario,moneda,devolucion_de)
    values(p_id,'INGRESO',p_material,p_cantidad,p_origen,btrim(p_documento),public.usuario_actual(),p_precio,p_moneda,p_devolucion);
  return p_id;
end $function$;
