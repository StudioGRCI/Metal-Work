-- =============================================================================
-- LO QUE YA ESTABA ELEGIDO SE QUEDA AL CORREGIR OTRO DATO
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-23: «has un supervisor del código y estructura de base de
-- datos y que analice los errores y mande a hilos arreglar cada punto».
--
-- Dos correcciones pedían volver a elegir lo que no se estaba corrigiendo:
--
--   · Administración corrige el modelo del vehículo de una OT cuyo responsable
--     ya no trabaja aquí (su cuenta está de baja). La base exigía un responsable
--     activo aunque fuera el mismo de antes, y la pantalla no lo ofrecía: la OT
--     se guardaba sin responsable, sin decirlo.
--   · Diseño corrige la cantidad de un material de la lista de un código que
--     después se dio de baja del catálogo, o que sale de un plano que se anuló.
--     Había que cambiar el material, y el plano se perdía sin decirlo.
--
-- Desde ahora el que ya estaba se queda. El que se elige nuevo tiene que estar
-- vigente, como siempre: nada de lo dado de baja se puede volver a elegir en otra
-- OT ni en otra línea.
--
-- No cambia tablas, permisos ni datos. Idempotente. Check 760.
-- =============================================================================

-- Si producción tiene otra versión de estas funciones, se detiene en vez de pisarla.
do $$
declare v record;
begin
  for v in
    select p.proname, md5(replace(p.prosrc, E'\r', '')) as huella, p.prosrc like '%is distinct from v_orden.responsable_id%'
           or p.prosrc like '%is distinct from v_linea.material_id%' as ya_va
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('editar_resumen_ot_administracion', 'guardar_material_codigo')
  loop
    if not v.ya_va and v.huella not in ('06b2a2c82b66f5c5ff465aeefd0c9c9d', 'c98cb66de83ffc2cd9f87d4855aa9239') then
      raise exception 'La función % no es la que conoce el repositorio: revísala antes de reemplazarla.', v.proname;
    end if;
  end loop;
end $$;

-- 1. El responsable de la OT -----------------------------------------------------

CREATE OR REPLACE FUNCTION public.editar_resumen_ot_administracion(p_orden uuid, p_version timestamp with time zone, p_version_unidad timestamp with time zone, p_marca text, p_modelo text, p_anio integer, p_responsable uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_orden public.ordenes_trabajo%rowtype;
  v_unidad public.unidades%rowtype;
  v_antes jsonb;
  v_despues jsonb;
begin
  if not exists (
    select 1 from public.usuarios u join public.roles r on r.id = u.rol_id
     where u.id = public.usuario_actual() and u.activo and r.codigo = 'ADMINISTRACION'
  ) then raise exception 'Solo Administración puede editar vehículo y responsable.' using errcode = 'insufficient_privilege'; end if;
  perform public.exigir_permiso('ordenes.editar');
  if length(btrim(coalesce(p_motivo,''))) not between 5 and 500
    or length(btrim(coalesce(p_marca,''))) > 80
    or length(btrim(coalesce(p_modelo,''))) > 80
    or (p_anio is not null and p_anio not between 1950 and 2100) then
    raise exception 'Revisa el vehículo, el año y el motivo del cambio.' using errcode = 'check_violation';
  end if;
  select * into v_orden from public.ordenes_trabajo where id = p_orden for update;
  if not found or not public.puede_ver_orden(p_orden) then
    raise exception 'La OT no existe o está fuera de tu alcance.' using errcode = 'insufficient_privilege';
  end if;
  if v_orden.estado in ('ENTREGADA','FACTURADA','ANULADA') then
    raise exception 'La OT está cerrada.' using errcode = 'check_violation';
  end if;
  if v_orden.actualizado_en is distinct from p_version then
    raise exception 'La OT cambió. Recarga antes de guardar.' using errcode = 'check_violation';
  end if;
  if v_orden.unidad_id is null then
    raise exception 'Esta OT todavía no tiene una unidad vinculada.' using errcode = 'check_violation';
  end if;
  select * into v_unidad from public.unidades where id = v_orden.unidad_id for update;
  if v_unidad.actualizado_en is distinct from p_version_unidad then
    raise exception 'El vehículo cambió. Recarga antes de guardar.' using errcode = 'check_violation';
  end if;
  -- El que ya estaba se queda aunque su cuenta se haya dado de baja: solo se mira al que se elige.
  if p_responsable is not null and p_responsable is distinct from v_orden.responsable_id and not exists (
    select 1 from public.usuarios where id = p_responsable and activo and not es_operario
  ) then raise exception 'El responsable elegido no está activo.' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.ordenes_trabajo where unidad_id = v_unidad.id and id <> p_orden)
     and (v_unidad.marca is distinct from nullif(btrim(p_marca),'')
       or v_unidad.modelo is distinct from nullif(btrim(p_modelo),'')
       or v_unidad.anio is distinct from p_anio) then
    raise exception 'La unidad pertenece a otra OT; edita sus datos desde el registro de unidades.'
      using errcode = 'check_violation';
  end if;
  v_antes := jsonb_build_object('marca',v_unidad.marca,'modelo',v_unidad.modelo,
    'anio',v_unidad.anio,'responsable_id',v_orden.responsable_id);
  v_despues := jsonb_build_object('marca',nullif(btrim(p_marca),''),
    'modelo',nullif(btrim(p_modelo),''),'anio',p_anio,'responsable_id',p_responsable);
  if v_antes = v_despues then raise exception 'No hay cambios para guardar.' using errcode = 'check_violation'; end if;
  update public.unidades set marca = nullif(btrim(p_marca),''),
    modelo = nullif(btrim(p_modelo),''), anio = p_anio where id = v_unidad.id;
  update public.ordenes_trabajo set responsable_id = p_responsable where id = p_orden;
  perform public.ot_registrar_evento_interna(p_orden,'COMENTARIO',
    'Administración corrigió vehículo y/o responsable. Motivo: ' || btrim(p_motivo),
    jsonb_build_object('edicion_resumen',true,'antes',v_antes,'despues',v_despues,'motivo',btrim(p_motivo)));
  return p_orden;
end;
$function$;

-- 2. El material y el plano de la lista del código -------------------------------

CREATE OR REPLACE FUNCTION public.guardar_material_codigo(p_id uuid, p_codigo text, p_material uuid, p_cantidad numeric, p_plano uuid, p_observacion text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo     uuid := public.usuario_actual();
  v_codigo text;
  v_linea  public.codigo_materiales%rowtype;
  v_obs    text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_id     uuid;
begin
  -- diseno-materiales-2026-12-02
  if not public.tiene_permiso('diseno.codigos') then
    perform public.exigir_permiso('diseno.materiales');
  end if;
  if p_id is not null then
    select * into v_linea from public.codigo_materiales where id = p_id for update;
    if not found or v_linea.quitado_en is not null then
      raise exception 'Esa línea ya no está en la lista. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    v_codigo := v_linea.codigo_interno;
  else
    v_codigo := public.exigir_codigo_de_unidad(p_codigo);
  end if;

  -- El material y el plano que la línea ya tenía se quedan aunque se hayan dado de baja o
  -- anulado: solo se mira el que se elige ahora.
  if p_material is null or (p_material is distinct from v_linea.material_id
     and not exists (select 1 from public.materiales m where m.id = p_material and m.activo)) then
    raise exception 'Elige el material del catálogo.' using errcode = 'check_violation';
  end if;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > 999999 then
    raise exception 'Escribe la cantidad, más de cero.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_obs, '')) > 500 then
    raise exception 'La observación pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  if p_plano is not null and p_plano is distinct from v_linea.plano_id and not exists (select 1 from public.codigo_planos p
                                           where p.id = p_plano and p.codigo_interno = v_codigo and p.anulado_en is null) then
    raise exception 'Ese plano no está vigente en el código %: elige otro o déjalo sin plano.', v_codigo using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.codigo_materiales m
              where m.codigo_interno = v_codigo and m.material_id = p_material and m.plano_id is not distinct from p_plano
                and m.quitado_en is null and m.id is distinct from p_id) then
    raise exception 'Ese material ya está en la lista %: corrige su cantidad.',
      case when p_plano is null then 'sin plano' else 'del mismo plano' end using errcode = 'check_violation';
  end if;

  if p_id is null then
    insert into public.codigo_materiales (codigo_interno, material_id, cantidad, plano_id, observacion, creado_por)
    values (v_codigo, p_material, round(p_cantidad, 3), p_plano, v_obs, v_yo)
    returning id into v_id;
  else
    update public.codigo_materiales
       set material_id = p_material, cantidad = round(p_cantidad, 3), plano_id = p_plano, observacion = v_obs, actualizado_por = v_yo
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$function$;
