-- Entrega 7 del plan de áreas conectadas pero independientes: las reglas a la vista.
--
-- Cada entrega que conectó una regla preparó su candado y las pantallas de sus
-- puestos para dos modos: «Frena», como estaba, y el que se aprobó en el plan.
-- En otro modo el sistema promete algo que no cumple: una regla «por confirmar»
-- en «Espera» frena para siempre, porque su candado no dice desde cuándo
-- espera; la de la entrega de la compra en «Se quita» le quitaba a Almacén el
-- «recibir sin la entrega» (auditoría de la entrega 7, 2026-12-22).
--
-- «Frena» entra siempre: si una regla vuelve a frenar, vuelve lo de antes
-- (decisión 6), también la que se aprobó frenando y alguien dejó en otro modo.
--
-- La pantalla ya ofrece solo esos dos y su acción rechaza los demás, pero la
-- regla de negocio vive en la base: por la API, la cuenta del administrador
-- podía poner cualquiera. Este disparador lo detiene cuando el cambio lo hace
-- una persona (con sesión, o por la API aunque no traiga cuenta), la misma
-- condición con que `cambiar_regla_entre_areas` exige al administrador. Una
-- entrega del sistema (una migración, sin sesión) sigue libre: es la que
-- conecta una regla nueva y la que la lleva a otro modo con su propia entrega.
--
-- Disparador propio, sin redefinir `cambiar_regla_entre_areas`: una función
-- entera pisaría lo que producción hubiera corregido en ella (skill esquema ›
-- Trampas). Sin borrar nada; idempotente.

create or replace function public.fn_regla_va_en_frena_o_en_lo_aprobado()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if (new.modo is distinct from old.modo or new.dias_de_espera is distinct from old.dias_de_espera)
     and (public.usuario_actual() is not null
          or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon'))
     and new.modo <> 'FRENA'
     and (new.modo_aprobado = 'FRENA' or new.modo <> new.modo_aprobado) then
    if new.modo_aprobado = 'FRENA' then
      raise exception 'La regla % («%») se aprobó para que siga frenando: no se cambia desde aquí.', new.numero, new.nombre
        using errcode = 'check_violation';
    end if;
    raise exception 'La regla % («%») va en «Frena» o en «%», lo aprobado en el plan: el sistema está preparado solo para esos dos. Otro modo necesita su propia entrega.',
      new.numero, new.nombre,
      case new.modo_aprobado when 'ESPERA' then 'Espera' when 'AVISA' then 'Avisa' when 'SE_QUITA' then 'Se quita' else new.modo_aprobado end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_regla_va_en_frena_o_en_lo_aprobado() is
  'Una persona pone una regla entre áreas solo en «Frena» o en su modo aprobado en el plan: para esos dos se prepararon su candado y sus pantallas. Una entrega del sistema (sin sesión y sin entrar por la API) queda libre.';
revoke all on function public.fn_regla_va_en_frena_o_en_lo_aprobado() from public, anon, authenticated;

-- Después de `trg_reglas_entre_areas_modo_con_historial` (los disparadores van
-- por orden alfabético): escribir el modo en la tabla se rechaza primero por eso.
create or replace trigger trg_reglas_entre_areas_modo_frena_o_aprobado
  before update on public.reglas_entre_areas
  for each row execute function public.fn_regla_va_en_frena_o_en_lo_aprobado();
