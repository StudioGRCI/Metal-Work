-- =============================================================================
-- CAMBIARLE LA CLAVE A ALGUIEN CIERRA SUS SESIONES
-- -----------------------------------------------------------------------------
-- Supervisión del 2026-12-23 (segu0). La clave de una persona se cambia casi
-- siempre porque se perdió el celular o porque alguien más la sabe, y cambiarla
-- no sacaba a nadie: la sesión ya abierta en el otro aparato se renueva sola,
-- sin fecha de vencimiento, y para cortarla había que dar de baja la cuenta.
-- StudioGRCI, 2026-12-23 (decisión 22 del informe): al cambiarle la clave a
-- alguien, sale de todos sus aparatos y vuelve a entrar con la nueva.
--
-- Vale también para el administrador que cambia la suya: sale y entra otra vez.
-- La sesión es de Supabase (`auth.sessions`), que borra con ella sus pases de
-- renovación. Los avisos al celular (`aparatos_de_avisos`) se sueltan también,
-- como al salir: seguían llegando a la pantalla bloqueada del celular perdido.
-- La persona los vuelve a activar en el suyo.
--
-- El límite: el pase que ya tenía el aparato sigue leyendo directo por la API
-- hasta que vence (una hora, si no se cambió en Supabase). Las pantallas del
-- sistema preguntan por la sesión en cada pedido y se cierran en el acto.
--
-- Lo demás de la función queda como estaba. Al aplicarla no toca ningún dato.
-- Idempotente. Check 720 y herramientas/banco/probar-clave-cierra-sesiones.mjs.
-- =============================================================================

-- La guarda: la función que se reemplaza es la que conoce el repositorio.
do $$
declare
  v_huella text;
begin
  select md5(replace(prosrc, E'\r', '')) into v_huella
    from pg_proc where oid = 'public.cambiar_clave_personal(uuid, text)'::regprocedure;
  if v_huella not in ('290dfc303d9b11cb6ed370a34772e45b', '63a3241b145f5f5eaa0cad183d7456b6') then
    raise exception 'cambiar_clave_personal no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.', v_huella;
  end if;
end $$;

create or replace function public.cambiar_clave_personal(p_usuario uuid, p_clave text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('usuarios.gestionar');

  if not exists (select 1 from public.usuarios where id = p_usuario) then
    raise exception 'No existe esa persona en el sistema';
  end if;

  update auth.users
     set encrypted_password = public.cifrar_clave(p_clave)
   where id = p_usuario;

  perform public.completar_cuenta_acceso(p_usuario);

  delete from auth.sessions where user_id = p_usuario;
  delete from public.aparatos_de_avisos where usuario_id = p_usuario;
end;
$$;

comment on function public.cambiar_clave_personal(uuid, text) is
  'Asigna una contraseña nueva a una persona y cierra las sesiones que tenga abiertas en cualquier aparato, también los avisos al celular. Solo el administrador del sistema (usuarios.gestionar).';
