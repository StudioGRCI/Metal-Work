-- =============================================================================
-- LA PLANILLA DEL MES QUE SE CREÓ MAL SE QUITA, Y LA DE TALLER CIERRA EN SOLES
-- (supervisión del 23/12/2026, punto 07)
-- -----------------------------------------------------------------------------
-- Creada en dólares o con el mes equivocado, la planilla no se podía corregir,
-- borrar ni anular, y la correcta no entraba: hay una sola por tipo y mes. Para
-- salir del paso se podía cerrar, y ahí el mes quedaba dado por cerrado sin que
-- su costo llegara a ningún código.
--
--   * El borrador sin personas se quita (`quitar_planilla_en_borrador`): solo
--     Recursos Humanos. No es un documento numerado ni tiene nada adentro, y la
--     auditoría guarda su copia, como con la persona que se quita de un borrador
--     (20261022100000).
--   * La planilla de taller que no está en soles no se cierra.
--
-- La pantalla deja de ofrecer dólares y meses que no han llegado. Idempotente. No
-- toca datos.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "cerrar_planilla(uuid)": ["aac7d246bad6ac324d0cff68da148202", "67d05bd724b21d18f37fa20a0005b6da"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Cerrar -----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cerrar_planilla(p_planilla uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_planilla public.planillas;
begin
  perform public.exigir_permiso_del_puesto('rrhh.gestionar_planillas');
  select * into v_planilla from public.planillas where id = p_planilla and estado = 'BORRADOR' for update;
  if not found then raise exception 'La planilla no existe o ya está cerrada.'; end if;
  -- El ajuste de la mano de obra solo toma la de taller en soles, y cerrada en
  -- dólares el mes quedaba dado por cerrado sin que su costo llegara a los códigos.
  if v_planilla.tipo = 'TALLER' and v_planilla.moneda <> 'PEN' then
    raise exception 'La planilla de taller va en soles: en dólares su costo no llega a los códigos. Quita a las personas, quita la planilla y créala de nuevo en soles.'
      using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.planilla_personas where planilla_id = p_planilla) then
    raise exception 'Agrega al menos una persona o subcontrato.';
  end if;
  update public.planillas set estado = 'CERRADA', cerrado_por = public.usuario_actual(), cerrado_en = now()
   where id = p_planilla returning id into v_id;
  return v_id;
end $function$;

-- 2. Quitar un borrador vacío -----------------------------------------------------------------------
create or replace function public.quitar_planilla_en_borrador(p_planilla uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_estado text;
begin
  perform public.exigir_permiso_del_puesto('rrhh.gestionar_planillas');
  -- Con la fila tomada, nadie le agrega una persona mientras se quita.
  select estado into v_estado from public.planillas where id = p_planilla for update;
  if not found then
    raise exception 'Esa planilla ya no está. Recarga la página.' using errcode = 'check_violation';
  end if;
  if v_estado <> 'BORRADOR' then
    raise exception 'La planilla ya está cerrada: su costo ya se repartió y no se quita.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.planilla_personas where planilla_id = p_planilla) then
    raise exception 'La planilla tiene personas: quítalas primero y después quita la planilla.' using errcode = 'check_violation';
  end if;
  delete from public.planillas where id = p_planilla;
  return p_planilla;
end;
$$;
revoke all on function public.quitar_planilla_en_borrador(uuid) from public, anon;
grant execute on function public.quitar_planilla_en_borrador(uuid) to authenticated;
comment on function public.quitar_planilla_en_borrador(uuid) is
  'Recursos Humanos quita una planilla del mes en borrador y sin personas, para crearla de nuevo bien. La copia queda en la auditoría.';
