-- =============================================================================
-- TODOS LOS ACTIVOS, ESCRITO DE CUALQUIER FORMA, TAMPOCO LLEVA HORAS
-- -----------------------------------------------------------------------------
-- Auditoría de la 20261128112000 (2026-11-28): el disparador comparaba con
-- normalizar_codigo_interno, que junta espacios y pasa a mayúsculas, pero deja
-- pasar «TODOS_LOS_ACTIVOS», «TODOS-LOS-ACTIVOS» o el espacio duro que trae un
-- texto copiado. Esas horas quedaban en un código suelto que no es de nadie.
--
-- Ahora compara solo letras y números, como ya lo hacen el requerimiento y el
-- kardex al vetar códigos. Lo demás no cambia: solo al escribir o cambiar el
-- código, y una fila que ya lo tuviera se puede seguir anulando.
--
-- Producción no tiene tareos ni reportes diarios con ninguna de esas formas
-- (consultado el 2026-11-28).
--
-- Sin DROP. Idempotente. Guarda md5: la función tiene que ser la de la 112000 o
-- esta.
-- =============================================================================

do $$
declare v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'fn_horas_no_a_todos_los_activos';
  if v_md5 is null or v_md5 not in ('c83783a7997423f18db05f7085c47d6b', '6e0a442763fda92e35a287749240c38a') then
    raise exception 'fn_horas_no_a_todos_los_activos no es la que esta migración espera (md5 %): revisar antes de aplicar', v_md5;
  end if;
end $$;

create or replace function public.fn_horas_no_a_todos_los_activos()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if regexp_replace(upper(coalesce(new.codigo_interno, '')), '[^A-Z0-9]', '', 'g') <> 'TODOSLOSACTIVOS' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and regexp_replace(upper(coalesce(old.codigo_interno, '')), '[^A-Z0-9]', '', 'g') = 'TODOSLOSACTIVOS' then
    return new;
  end if;
  raise exception 'Las horas no se cargan a TODOS LOS ACTIVOS: van a la unidad en que se trabajó, a PLANTA si fueron para el taller en general, o a OFICINA.'
    using errcode = 'check_violation';
end;
$$;

comment on function public.fn_horas_no_a_todos_los_activos() is
  'Disparador de tareos y reportes_diarios: las horas no se cargan a TODOS LOS ACTIVOS, escrito de cualquier forma, que solo reparte lo que sale del almacén (DKS, 2026-11-28; 20261128112000 y 20261128113500).';
revoke all on function public.fn_horas_no_a_todos_los_activos() from public, anon, authenticated;
