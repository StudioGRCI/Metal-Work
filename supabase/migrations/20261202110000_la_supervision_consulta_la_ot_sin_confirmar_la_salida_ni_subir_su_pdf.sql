-- =============================================================================
-- LA SUPERVISIÓN CONSULTA LA OT: SIN CONFIRMAR LA SALIDA NI SUBIR SU PDF
-- -----------------------------------------------------------------------------
-- La 20261202100000 le devolvió a la Supervisión de área `ordenes.listar` y
-- `ordenes.ver`, para consultar la OT (pedido del puesto de Producción). Pero
-- varias escrituras de la OT piden `puede_ver_orden` y, además, un permiso que
-- el supervisor ya tenía por su trabajo (`produccion.actividades`): al ver la
-- OT, esas escrituras volvían a estar a su alcance por la API, aunque la
-- pantalla no las ofrezca. La auditoría del cambio las encontró, con su rol real:
--
--   * `confirmar_salida_porteria`: el supervisor confirmaba la salida física
--     de la unidad (avisar a portería que puede cruzar), que es de quien
--     coordina la entrega, y quedaba como quien la confirmó.
--   * Subir o cambiar el PDF de la OT (`ot_adjuntos` y el bucket `adjuntos-ot`).
--
-- Se cierran las dos para ese puesto. Lo demás que la consulta recupera
-- (`recibir_version_plano`, `revisar_version_plano`, `proponer_material_de_area`
-- y el gasto del área por OT) son tareas de su propia área, que ya eran suyas
-- antes del 2026-10-15; quedan como estaban y se dicen en el PR.
--
-- `es_admin()` sigue por delante: el administrador no se toca. Es idempotente.
-- Respaldo previo en migraciones-produccion/respaldo-antes-de-20261202110000-....sql.
-- =============================================================================

create or replace function public.es_supervision_de_area()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1
      from public.usuarios u
      join public.roles r on r.id = u.rol_id
     where u.id = public.usuario_actual() and u.activo and r.codigo = 'SUPERVISOR');
$$;
comment on function public.es_supervision_de_area() is
  'Si la cuenta actual es de la Supervisión de Producción, Maestranza o Acabados (rol SUPERVISOR). La usan las políticas y funciones de la OT que, aunque pida produccion.actividades, no son de ese puesto.';
revoke all on function public.es_supervision_de_area() from public, anon;
grant execute on function public.es_supervision_de_area() to authenticated;

-- 1. Confirmar la salida: se cambia solo la frase del permiso, con guarda --------
do $$
declare
  v_def   text;
  v_viejo text := $v$or public.tiene_permiso('produccion.actividades')) then$v$;
  v_nuevo text := $v$or (public.tiene_permiso('produccion.actividades') and not public.es_supervision_de_area())) then$v$;
begin
  select pg_get_functiondef('public.confirmar_salida_porteria(uuid)'::regprocedure) into v_def;
  if position(v_viejo in v_def) > 0 then
    execute replace(v_def, v_viejo, v_nuevo);
  elsif position(v_nuevo in v_def) = 0 then
    raise exception 'confirmar_salida_porteria no trae ni la frase de antes ni la de ahora: revísala a mano antes de seguir.';
  end if;
end $$;

-- 2. Subir el PDF de la OT: la política de la tabla y la del bucket ---------------
do $$
declare
  v_viejo constant text := 'tiene_permiso(''produccion.actividades''::text)';
  v_nuevo constant text := '(tiene_permiso(''produccion.actividades''::text) AND NOT es_supervision_de_area())';
  v_expr  text;
begin
  select with_check into v_expr from pg_policies
   where schemaname = 'public' and tablename = 'ot_adjuntos' and policyname = 'crear_ot_adjuntos';
  if v_expr is null then
    raise exception 'La política crear_ot_adjuntos no existe: revísala a mano antes de seguir.';
  end if;
  if position('es_supervision_de_area' in v_expr) = 0 then
    if position(v_viejo in v_expr) = 0 then
      raise exception 'crear_ot_adjuntos no trae la frase esperada: revísala a mano antes de seguir.';
    end if;
    execute format('alter policy crear_ot_adjuntos on public.ot_adjuntos with check (%s)', replace(v_expr, v_viejo, v_nuevo));
  end if;

  select with_check into v_expr from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'mw_subir_adjuntos_ot';
  if v_expr is null then
    raise exception 'La política mw_subir_adjuntos_ot no existe: revísala a mano antes de seguir.';
  end if;
  if position('es_supervision_de_area' in v_expr) = 0 then
    if position(v_viejo in v_expr) = 0 then
      raise exception 'mw_subir_adjuntos_ot no trae la frase esperada: revísala a mano antes de seguir.';
    end if;
    execute format('alter policy mw_subir_adjuntos_ot on storage.objects with check (%s)', replace(v_expr, v_viejo, v_nuevo));
  end if;
end $$;
