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
-- renovación. Lo demás de la función queda como estaba. No toca ningún dato.
-- Idempotente. Check 720 y herramientas/banco/probar-clave-cierra-sesiones.mjs.
-- =============================================================================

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
end;
$$;

comment on function public.cambiar_clave_personal(uuid, text) is
  'Asigna una contraseña nueva a una persona y cierra las sesiones que tenga abiertas en cualquier aparato. Solo administración.';
