-- =============================================================================
-- LA CUENTA DADA DE BAJA SABE QUE ESTÁ DE BAJA
-- -----------------------------------------------------------------------------
-- Supervisión del 2026-12-23. A quien se dio de baja, al entrar se le decía «tu
-- cuenta todavía no tiene un perfil, pídele al administrador que te dé de alta».
-- La cuenta de baja no lee nada del sistema, tampoco su propia ficha, y la
-- pantalla no distinguía «de baja» de «sin perfil».
--
-- Esta función contesta solo eso, sí o no, y solo sobre la cuenta que pregunta:
-- no recibe a quién mirar. Lo que la cuenta de baja puede leer no cambia.
--
-- No toca ningún dato. Idempotente. Check 721.
-- =============================================================================

create or replace function public.mi_cuenta_esta_de_baja()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.usuarios where id = public.usuario_actual() and not activo
  );
$$;

comment on function public.mi_cuenta_esta_de_baja() is
  'Si la cuenta de la sesión está dada de baja. El RLS le esconde su propia ficha, y el ingreso pregunta aquí qué decirle.';

revoke all on function public.mi_cuenta_esta_de_baja() from public, anon;
grant execute on function public.mi_cuenta_esta_de_baja() to authenticated;
