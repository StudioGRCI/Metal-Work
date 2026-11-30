-- =============================================================================
-- SUPERVISIÓN DA EL V°B° DE LOS PASOS DE LA FICHA DESDE EL CÓDIGO INTERNO
-- -----------------------------------------------------------------------------
-- La sección 11 del formato de OT («Verificación y funcionamiento») lleva dos
-- vistos buenos por paso: el del jefe de producción y el del jefe de taller. En
-- el sistema son Supervisión de Producción (avance 1) y Supervisión de
-- Maestranza (avance 2), y el disparador `fn_guardar_marcas_verificacion` solo
-- los acepta de ellos.
--
-- Pero desde la 20261016120000 la supervisión no tiene `ordenes.ver`
-- (decisión de Gerencia del 2026-10-15: trabaja por código, la OT es un
-- documento de Diseño), y `ot_verificaciones` se lee y se escribe con
-- `puede_ver_orden`. Resultado: en producción nadie podía dar el V°B°. Lo
-- encontró la entrega 3 de los datos de demostración (2026-11-28).
--
-- Lo dan los dos supervisores, como en el formato impreso, sin volver a
-- abrirles la OT.
-- Lo ven y lo marcan en el seguimiento de su código («Planos y etapas» › el
-- código › Verificación), con dos funciones que hacen solo eso:
--
--   * `verificacion_del_codigo(codigo)`: los pasos de la OT del código (la que
--     nació de su cotización, como `ordenDelCodigo` en la aplicación), con el
--     puesto de quien dio cada V°B° y la columna que le toca a quien pregunta.
--     La lee la supervisión de PRD y MTZ y quien ya ve la OT.
--   * `marcar_vobo_verificacion(paso, avance, valor)`: pone o quita un V°B°.
--     Exige la misma regla que el disparador —SUPERVISOR activo del área de esa
--     columna—, y el disparador vuelve a mirarla, sella quién y cuándo y
--     rechaza la OT cerrada. Manda el disparador: si la regla cambia, cambia
--     allí y en `area_del_vobo_de_verificacion`, que la copia.
--   * `verificacion_por_marcar()`: por código, cuántos pasos esperan el V°B°
--     de quien pregunta, para el botón de Planos y etapas y «Te toca».
--
-- Y la política `ficha_diseno_delete` deja de permitir borrar un paso que ya
-- tiene un V°B°, como ya pedía `borrar_ot_verificaciones`.
--
-- Las demás políticas de `ot_verificaciones` no cambian: la supervisión sigue sin
-- leer la OT ni su ficha por la API. Administración crea los pasos y anota sus
-- observaciones como antes; Gerencia los ve en el código interno.
-- =============================================================================

-- El área cuyo V°B° da quien tiene la sesión: 'PRD', 'MTZ' o nada.
create or replace function public.area_del_vobo_de_verificacion()
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.codigo
    from public.usuarios u
    join public.roles r on r.id = u.rol_id
    join public.areas a on a.id = u.area_id
   where u.id = public.usuario_actual()
     and u.activo
     and r.codigo = 'SUPERVISOR'
     and a.codigo in ('PRD', 'MTZ')
   limit 1;
$$;

comment on function public.area_del_vobo_de_verificacion() is
  'PRD o MTZ si quien tiene la sesión es el supervisor activo que da ese V°B° de la verificación de la ficha; nada si no.';

revoke all on function public.area_del_vobo_de_verificacion() from public, anon;
grant execute on function public.area_del_vobo_de_verificacion() to authenticated;


create or replace function public.verificacion_del_codigo(p_codigo text)
returns table (
  orden_id uuid,
  orden_numero text,
  orden_estado text,
  orden_cerrada boolean,
  mi_avance smallint,
  id uuid,
  numero smallint,
  descripcion text,
  observaciones text,
  avance_1 boolean,
  avance_1_en timestamptz,
  avance_1_por uuid,
  avance_1_puesto text,
  avance_2 boolean,
  avance_2_en timestamptz,
  avance_2_por uuid,
  avance_2_puesto text
)
language plpgsql
stable
security definer
set search_path to 'public'
rows 20
as $$
declare
  v_area text;
  v_orden record;
begin
  if public.usuario_actual() is null then
    raise exception 'Inicia sesión para ver la verificación.';
  end if;

  v_area := public.area_del_vobo_de_verificacion();
  if v_area is null and not (public.es_admin() or public.tiene_permiso('ordenes.ver')) then
    raise exception 'No tienes permiso para ver la verificación de este código.'
      using errcode = 'insufficient_privilege';
  end if;

  -- La OT del código: la que nació de su cotización, la más reciente que no
  -- esté anulada. La de una garantía sobre la misma unidad no es la del código.
  select o.id, o.numero, o.estado::text as estado
    into v_orden
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
   where u.codigo_interno = p_codigo
     and o.cotizacion_pdf_id is not null
     and o.estado <> 'ANULADA'
   order by o.fecha_registro desc, o.numero desc
   limit 1;

  if v_orden.id is null then
    return;
  end if;

  -- Sin pasos todavía, una fila con la OT y el paso vacío: la pantalla dice
  -- «Administración todavía no agregó pasos» en vez de «sin OT».
  return query
  select v_orden.id,
         v_orden.numero,
         v_orden.estado,
         v_orden.estado in ('ENTREGADA', 'FACTURADA', 'ANULADA'),
         (case v_area when 'PRD' then 1 when 'MTZ' then 2 end)::smallint,
         v.id,
         v.numero,
         v.descripcion,
         v.observaciones,
         coalesce(v.avance_1, false),
         v.avance_1_en,
         v.avance_1_por,
         case when v.avance_1_por is not null then public.puesto_de(v.avance_1_por) end,
         coalesce(v.avance_2, false),
         v.avance_2_en,
         v.avance_2_por,
         case when v.avance_2_por is not null then public.puesto_de(v.avance_2_por) end
    from (select 1) uno
    left join public.ot_verificaciones v on v.orden_id = v_orden.id
   order by v.numero nulls first;
end;
$$;

comment on function public.verificacion_del_codigo(text) is
  'Los pasos de verificación de la OT de un código interno, con el puesto de cada V°B° y la columna que le toca a quien pregunta (mi_avance). La leen Supervisión de Producción y de Maestranza, sin ordenes.ver, y quien ve la OT.';

revoke all on function public.verificacion_del_codigo(text) from public, anon;
grant execute on function public.verificacion_del_codigo(text) to authenticated;


create or replace function public.marcar_vobo_verificacion(p_paso uuid, p_avance smallint, p_valor boolean)
returns uuid
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_area text := public.area_del_vobo_de_verificacion();
  v_id uuid;
begin
  if public.usuario_actual() is null then
    raise exception 'Inicia sesión para marcar el visto bueno.';
  end if;
  if p_avance not in (1, 2) then
    raise exception 'Ese visto bueno no existe en la verificación.';
  end if;
  if v_area is distinct from (case p_avance when 1 then 'PRD' else 'MTZ' end) then
    raise exception 'Solo Supervisión del área correspondiente puede marcar este visto bueno.'
      using errcode = 'insufficient_privilege';
  end if;

  -- El disparador vuelve a mirar el puesto, sella quién y cuándo, y rechaza
  -- la OT cerrada y el V°B° de antes sin autor.
  if p_avance = 1 then
    update public.ot_verificaciones set avance_1 = p_valor where id = p_paso returning id into v_id;
  else
    update public.ot_verificaciones set avance_2 = p_valor where id = p_paso returning id into v_id;
  end if;

  if v_id is null then
    raise exception 'Ese paso de verificación ya no existe: vuelve a cargar la pantalla.';
  end if;
  return v_id;
end;
$$;

comment on function public.marcar_vobo_verificacion(uuid, smallint, boolean) is
  'Pone o quita el V°B° de un paso de la verificación de la ficha: el avance 1 lo da Supervisión de Producción y el 2, Supervisión de Maestranza (mismo criterio que fn_guardar_marcas_verificacion).';

revoke all on function public.marcar_vobo_verificacion(uuid, smallint, boolean) from public, anon;
grant execute on function public.marcar_vobo_verificacion(uuid, smallint, boolean) to authenticated;


-- Lo que le falta marcar a cada supervisor, por código: el botón «Verificación»
-- de Planos y etapas solo sale donde hay pasos y dice cuántos esperan su V°B°,
-- y «Te toca» lo cuenta. La verificación llega cuando el trabajo del área ya
-- terminó y el código está en «Terminados»: sin esta cuenta nadie lo veía.
-- La OT de cada código es la misma que elige `verificacion_del_codigo`.
create or replace function public.verificacion_por_marcar()
returns table (codigo text, pasos integer, por_marcar integer)
language plpgsql
stable
security definer
set search_path to 'public'
rows 20
as $$
#variable_conflict use_column
declare
  v_area text := public.area_del_vobo_de_verificacion();
begin
  if v_area is null then
    return;
  end if;
  return query
  with ot_del_codigo as (
    select distinct on (u.codigo_interno) u.codigo_interno as cod, o.id as orden_id, o.estado
      from public.ordenes_trabajo o
      join public.unidades u on u.id = o.unidad_id
     where u.codigo_interno is not null
       and o.cotizacion_pdf_id is not null
       and o.estado <> 'ANULADA'
     order by u.codigo_interno, o.fecha_registro desc, o.numero desc
  )
  select c.cod,
         count(v.id)::integer,
         (count(v.id) filter (where case v_area when 'PRD' then not v.avance_1 else not v.avance_2 end))::integer
    from ot_del_codigo c
    join public.ot_verificaciones v on v.orden_id = c.orden_id
   where c.estado not in ('ENTREGADA', 'FACTURADA')
   group by c.cod;
end;
$$;

comment on function public.verificacion_por_marcar() is
  'Por código, cuántos pasos de verificación tiene su OT abierta y cuántos esperan el V°B° de quien pregunta (Supervisión de Producción o de Maestranza); vacío para los demás.';

revoke all on function public.verificacion_por_marcar() from public, anon;
grant execute on function public.verificacion_por_marcar() to authenticated;


-- Un paso con V°B° es evidencia: no se borra. `borrar_ot_verificaciones` ya lo
-- exigía, pero `ficha_diseno_delete` (20261001222000) es otra política
-- permisiva y la dejaba sin efecto: Administración podía borrar por la API un
-- paso con los dos vistos buenos (lo vio la auditoría de este cambio).
alter policy ficha_diseno_delete on public.ot_verificaciones
  using (
    (public.es_admin() or public.tiene_permiso('ordenes.editar'))
    and public.puede_ver_orden(orden_id)
    and not avance_1
    and not avance_2
    and exists (
      select 1 from public.ordenes_trabajo o
       where o.id = ot_verificaciones.orden_id
         and o.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA')
    )
  );
