-- El costo de una OT que se costea por su código se cierra en el código.
--
-- Desde el 2026-10-15 la unidad se costea por su código interno (la mano de
-- obra del reporte diario, las salidas del almacén, las OS, los gastos del
-- mes…), y desde la 20261120500000 el mantenimiento y la garantía, por el
-- código de su OT («OT 2921-2026»). Ese costo se cierra en Códigos internos
-- (`cerrar_costeo_codigo`), y el expediente de esas OT no ofrece «Cerrar el
-- costo». Pero `cerrar_costo_ot` solo miraba el estado: con un envío armado a
-- mano, Administración o Costos podían cerrar por la OT una cifra que es solo
-- lo cargado a la OT, no el costo de la unidad, y el cierre ya no se corrige
-- ni se borra (`fn_cierre_costo_inmutable`). Lo encontraron las auditorías del
-- PR #309 el 2026-11-28, reproducido en el banco con la cuenta de
-- Administración sobre una OT con código.
--
-- Ahora la base lo rechaza y dice dónde se cierra. La regla es la misma de la
-- aplicación (`codigoDeCosteoDeLaOt` y el expediente): el código de la OT si es
-- mantenimiento o garantía, el de su unidad si no; sin código o con PLANTA se
-- cierra por la OT, como siempre. La puerta de permisos es la de la
-- 20261128100000 y el evento, el de la 20261128101000.
--
-- No cambia datos: en producción no hay ningún cierre de costo de OT (0 filas
-- en ot_cierres_costo al 2026-11-28), así que ninguno quedó del lado que ahora
-- se rechaza. Antes de reemplazar la función se compara su texto con el que
-- conoce el repositorio, para no pisar un arreglo pegado a mano en producción.
-- `create or replace` conserva los permisos y el comentario se repone abajo.

do $guarda$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p
   where p.oid = 'public.cerrar_costo_ot(uuid,text)'::regprocedure;
  if v_md5 not in ('f38794673ff08a24d6d6070ddd14fba6', '9497829153e58213448cd819b48143ce') then
    raise exception 'cerrar_costo_ot cambió fuera del repositorio (md5 %): revisarla antes de reemplazarla.', v_md5;
  end if;
end;
$guarda$;

create or replace function public.cerrar_costo_ot(p_orden uuid, p_nota text default ''::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_estado text;
  v_numero text;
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

  -- El código con que se costea (el mismo que `codigoDeCosteoDeLaOt` en la
  -- aplicación): el de su OT si es mantenimiento o garantía, el de su unidad si
  -- no. PLANTA no es una unidad y no tiene costeo propio.
  select o.estado::text, o.numero,
         case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA') then public.codigo_de_la_ot(o.numero)
              else public.normalizar_codigo_interno(u.codigo_interno) end
    into v_estado, v_numero, v_codigo
    from public.ordenes_trabajo o
    left join public.unidades u on u.id = o.unidad_id
   where o.id = p_orden
     for update of o;
  if not found then
    raise exception 'La OT no existe.';
  end if;
  -- La OT que se costea por su código se cierra en Códigos internos, con todo
  -- lo del código: cerrarla aquí congelaría solo lo cargado a la OT (20261128150000).
  if v_codigo is not null and v_codigo <> 'PLANTA' then
    raise exception 'La OT % se costea por su código %: su costo se cierra en Códigos internos, no en la OT.', v_numero, v_codigo;
  end if;
  if v_estado not in ('TERMINADA', 'ENTREGADA', 'FACTURADA') then
    raise exception 'La OT % sigue en producción: el costo se cierra cuando el trabajo terminó.', v_numero;
  end if;
  if exists (select 1 from public.ot_cierres_costo c where c.orden_id = p_orden) then
    raise exception 'El costo de la OT % ya está cerrado.', v_numero;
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
  'Congela el costo en soles de una OT terminada que se costea por la OT (sin código interno, o con PLANTA). La que se costea por su código se cierra en Códigos internos (20261128150000). Lo cierra quien controla el costo (costos.controlar_ot u ordenes.editar) y además lo ve (costos.ver): Costos y Materiales y Administración (20261128100000).';
