-- =============================================================================
-- GERENCIA APRUEBA EL COSTO DEL SUBCONTRATO DE MANO DE OBRA, Y LA FOTO DEL CONTRATISTA
-- -----------------------------------------------------------------------------
-- Observaciones de Administración (NOTAS DEL SISTEMA, sección 3, pedidos 11 y
-- 13), entrega 6 del plan aprobado el 2026-12-10:
--
--   «RRHH debe generar OC en el sistema para que gerencia apruebe el costo
--    final de un trabajo.»
--   «Espacio donde se pueda visualizar RXH y foto del contratista.»
--
-- Decisión D4 del plan: no es una OC numerada nueva. El subcontrato de mano de
-- obra (SC-0001-2026), que ya registra RR. HH., pasa por la aprobación de
-- Gerencia antes de que Tesorería pague sus recibos.
--
--   * Cada subcontrato de mano de obra nuevo nace «costo por aprobar». Gerencia
--     lo aprueba por el monto que ve, o lo observa con su motivo. Si RR. HH.
--     cambia el monto de uno ya aprobado (el costo final), vuelve a Gerencia.
--     A uno observado RR. HH. le contesta corrigiendo el monto o reenviándolo
--     con su respuesta.
--   * Mientras el costo no esté aprobado, Tesorería no paga sus recibos. RR. HH.
--     sí puede subirlos: el trabajo avanza y el recibo llega. Tesorería recibe
--     el aviso del recibo cuando Gerencia aprueba, no antes.
--   * El costo que Gerencia aprueba es lo pactado o, si los recibos lo pasan, lo
--     que suman los recibos: un recibo que pasa lo aprobado lo devuelve a
--     Gerencia, y no se paga por encima de lo aprobado.
--   * Un subcontrato que lleva la aprobación de Gerencia pasa a Administración
--     con su contratista solo cerrado: costo aprobado, recibos pagados y
--     terminado. Mientras siga con Gerencia (por aprobar, observado, vigente o
--     con recibos por pagar) no pasa: esa salida dejaba pagar lo observado. El
--     registrado en RR. HH. por error, sin recibos, se anula con su motivo. El
--     que pasa a mano de obra vigente, o con recibos sin pagar, la pide; y el
--     terminado sin ella que RR. HH. reabre, también. El que pasó cerrado no
--     se reabre en Administración: el trabajo nuevo va en otro subcontrato.
--   * Los subcontratos de mano de obra registrados antes de esta regla quedan
--     sin estado de costo (sus pagos siguen como estaban), y pasan por Gerencia
--     si se les cambia el monto, si se reabren o si sus recibos pasan lo
--     pactado: entonces esperan a Gerencia todos sus recibos sin pagar, también
--     los que cabían en lo pactado.
--   * El aviso a Gerencia dice el monto que tiene que aprobar: si mientras
--     espera llega un recibo que lo sube, se le vuelve a avisar con la cifra
--     nueva. La misma decisión enviada otra vez con otra nota no se da por
--     guardada: lo dice.
--   * Los de Administración (tipo «otro») no cambian.
--   * Cada paso queda en `subcontrato_costo_historial`: quién lo pidió, quién
--     lo aprobó o lo observó, con qué monto y por qué. No se borra.
--   * El contratista lleva su foto, que sube quien lo lleva (RR. HH. o
--     Administración) y ve quien ve al contratista.
--
-- Permiso nuevo `subcontratos.aprobar_costo`, para Gerencia (en esta misma
-- migración: un permiso sin rol es una puerta tapiada).
--
-- Las tablas se escriben solo por funciones `security definer` que exigen el
-- permiso: no hay grant de escritura, así que el permiso de la acción y el de
-- la tabla no pueden desencontrarse. No redefine ninguna función existente.
-- Idempotente. Sin borrados.
-- =============================================================================

-- 1. El permiso -----------------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('subcontratos.aprobar_costo', 'Gerencia', 'Aprobar u observar el costo de los subcontratos de mano de obra antes de que Tesorería los pague')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'subcontratos.aprobar_costo' from public.roles r where r.codigo = 'GERENTE'
on conflict do nothing;

-- 2. El estado del costo en el subcontrato ---------------------------------------
alter table public.subcontratos add column if not exists costo_estado text;
alter table public.subcontratos add column if not exists costo_monto numeric(14,2);
alter table public.subcontratos add column if not exists costo_pedido_en timestamptz;
alter table public.subcontratos add column if not exists costo_decidido_por uuid
  constraint subcontratos_costo_decidido_por_fkey references public.usuarios(id) on delete restrict;
alter table public.subcontratos add column if not exists costo_decidido_en timestamptz;
alter table public.subcontratos add column if not exists costo_motivo text;

comment on column public.subcontratos.costo_estado is
  'El costo frente a Gerencia, solo en los de mano de obra: POR_APROBAR, APROBADO u OBSERVADO. Vacío en los de Administración y en los de mano de obra registrados antes de la regla (migración 20261214100000), que pasan por Gerencia si se les cambia el monto, se reabren o sus recibos pasan lo pactado.';
comment on column public.subcontratos.costo_monto is 'El monto que Gerencia aprobó u observó.';
comment on column public.subcontratos.costo_pedido_en is 'Desde cuándo espera a Gerencia.';
comment on column public.subcontratos.costo_motivo is 'Por qué Gerencia lo observó.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_subcontrato_costo') then
    alter table public.subcontratos add constraint ck_subcontrato_costo check (
      (costo_estado is null or (tipo = 'MANO_OBRA' and costo_estado in ('POR_APROBAR', 'APROBADO', 'OBSERVADO')))
      and (costo_estado is distinct from 'POR_APROBAR' or costo_pedido_en is not null)
      and (costo_estado not in ('APROBADO', 'OBSERVADO') or (costo_decidido_por is not null and costo_decidido_en is not null and costo_monto is not null))
      and (costo_estado is distinct from 'OBSERVADO' or length(btrim(coalesce(costo_motivo, ''))) >= 5)) not valid;
  end if;
end $$;

-- Por decidir y la cuenta de Gerencia buscan los que esperan.
-- Cumple (b): la aplicación filtra por esta columna.
create index if not exists ix_subcontratos_costo_por_aprobar on public.subcontratos (costo_pedido_en)
  where costo_estado = 'POR_APROBAR';

-- 3. El historial del costo ----------------------------------------------------------
create table if not exists public.subcontrato_costo_historial (
  id              uuid primary key default gen_random_uuid(),
  subcontrato_id  uuid not null constraint subcontrato_costo_historial_subcontrato_id_fkey
                    references public.subcontratos(id) on delete restrict,
  accion          text not null constraint ck_costo_historial_accion
                    check (accion in ('PEDIDO', 'APROBADO', 'OBSERVADO', 'REENVIADO')),
  monto           numeric(14,2) not null,
  moneda          text not null,
  motivo          text,
  por             uuid constraint subcontrato_costo_historial_por_fkey references public.usuarios(id) on delete restrict,
  -- La hora de cada paso, no la de la transacción: dos pasos de una misma
  -- transacción (un check) no empatan al buscar el último.
  en              timestamptz not null default clock_timestamp(),
  creado_en       timestamptz not null default clock_timestamp(),
  actualizado_en  timestamptz not null default now()
);
comment on table public.subcontrato_costo_historial is
  'Cada paso del costo de un subcontrato de mano de obra frente a Gerencia: lo pidió RR. HH. (al registrarlo, al cambiar el monto o al reenviarlo con su respuesta), Gerencia lo aprobó o lo observó. No se borra ni se corrige.';
alter table public.subcontrato_costo_historial alter column en set default clock_timestamp();
alter table public.subcontrato_costo_historial alter column creado_en set default clock_timestamp();
-- Cumple (b): la ficha del subcontrato lee su historial por esta columna.
create index if not exists ix_costo_historial_subcontrato on public.subcontrato_costo_historial (subcontrato_id, en);

alter table public.subcontrato_costo_historial enable row level security;
revoke all on public.subcontrato_costo_historial from anon, public;
grant select on public.subcontrato_costo_historial to authenticated;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subcontrato_costo_historial' and policyname = 'ver_costo_historial') then
    create policy ver_costo_historial on public.subcontrato_costo_historial for select to authenticated
      using ((select public.puede_ver_subcontratos()) or public.puede_ver_subcontrato_de_mano_obra(subcontrato_id));
  end if;
end $$;
do $$
begin
  perform public.activar_timestamps('subcontrato_costo_historial');
  perform public.activar_auditoria('subcontrato_costo_historial');
  perform public.activar_registro_de_prueba('subcontrato_costo_historial');
end $$;

create or replace function public.fn_costo_historial_no_cambia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'El historial del costo del subcontrato no se borra ni se corrige: queda como evidencia.'
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_costo_historial_no_cambia() from public, anon, authenticated;
create or replace trigger trg_costo_historial_no_cambia
  before update or delete on public.subcontrato_costo_historial
  for each row execute function public.fn_costo_historial_no_cambia();

-- 4. Cuándo se pide la aprobación ---------------------------------------------------
-- Lo que suman en bruto los recibos vigentes de un subcontrato, y el costo que
-- Gerencia aprueba: lo pactado o, si los recibos lo pasan, lo que suman. Solo
-- para las funciones de este archivo.
create or replace function public.subcontrato_recibido_bruto(p_id uuid)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select coalesce(sum(r.monto_bruto), 0) from public.recibos_honorarios r
   where r.subcontrato_id = p_id and r.anulado_en is null;
$$;
revoke all on function public.subcontrato_recibido_bruto(uuid) from public, anon, authenticated;

create or replace function public.subcontrato_costo_a_aprobar(p_id uuid)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select greatest(s.monto, public.subcontrato_recibido_bruto(s.id)) from public.subcontratos s where s.id = p_id;
$$;
revoke all on function public.subcontrato_costo_a_aprobar(uuid) from public, anon, authenticated;

-- El aviso se guarda hasta 500 letras (`avisar_a_permiso`) y una nota de 500
-- con su encabezado se cortaba a media palabra: en el aviso va hasta 300, con
-- «…»; entera queda en el historial del costo.
create or replace function public.recortar_para_aviso(p_texto text)
returns text language sql immutable set search_path to 'public' as $$
  select case when char_length(p_texto) > 300 then rtrim(left(p_texto, 299)) || '…' else p_texto end;
$$;
revoke all on function public.recortar_para_aviso(text) from public, anon, authenticated;

-- Antes de escribir el subcontrato: el de mano de obra nace por aprobar; el que
-- cambia de monto vuelve a Gerencia; el que pasa a Administración la suelta; el
-- que pasa a mano de obra estando vigente la pide. El estado lo ponen solo las
-- funciones de este archivo (`metalwork.costo`), nunca un UPDATE suelto.
create or replace function public.fn_subcontrato_costo()
returns trigger language plpgsql set search_path to 'public' as $$
declare v_traba text;
begin
  if coalesce(current_setting('metalwork.costo', true), '') = 'si' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.tipo = 'MANO_OBRA' then
      new.costo_estado := 'POR_APROBAR';
      new.costo_pedido_en := now();
    else
      new.costo_estado := null;
      new.costo_pedido_en := null;
    end if;
    new.costo_monto := null; new.costo_decidido_por := null; new.costo_decidido_en := null; new.costo_motivo := null;
    return new;
  end if;

  if row(new.costo_estado, new.costo_monto, new.costo_pedido_en, new.costo_decidido_por, new.costo_decidido_en, new.costo_motivo)
     is distinct from row(old.costo_estado, old.costo_monto, old.costo_pedido_en, old.costo_decidido_por, old.costo_decidido_en, old.costo_motivo) then
    raise exception 'La aprobación del costo del subcontrato % la da Gerencia desde su ficha.', old.numero
      using errcode = 'check_violation';
  end if;

  -- El que sigue con Gerencia no sale de ella pasándolo a Administración
  -- (`pasar_subcontratista_de_tipo`, el único camino por el que cambia el tipo):
  -- ahí sus recibos, los de ahora y los que vengan, se pagarían sin que Gerencia
  -- los viera. Pasa cerrado: costo aprobado, recibos pagados y terminado (su
  -- aprobación queda en el historial). Antes no pasaba ni así, y el contratista
  -- con un trabajo pagado no volvía nunca a Administración. Los de antes de la
  -- regla (sin estado de costo) pasan como antes. La pantalla del pase nombra
  -- los que traban con las mismas razones (`porQueNoPasaAAdministracion`).
  if coalesce(current_setting('metalwork.pasando_tipo', true), '') = 'si'
     and old.tipo = 'MANO_OBRA' and new.tipo <> 'MANO_OBRA' and old.estado <> 'ANULADO'
     and old.costo_estado is not null then
    v_traba := case
      when old.costo_estado = 'POR_APROBAR' then 'espera que Gerencia apruebe su costo'
      when old.costo_estado = 'OBSERVADO' then 'tiene su costo observado por Gerencia'
      when exists (select 1 from public.recibos_honorarios r
                    where r.subcontrato_id = old.id and r.anulado_en is null
                      and not exists (select 1 from public.pagos_recibo_honorarios g
                                       where g.recibo_id = r.id and g.anulado_en is null)) then 'tiene recibos por pagar'
      when old.estado = 'VIGENTE' then 'sigue vigente'
    end;
    if v_traba is not null then
      raise exception 'El subcontrato % %: pasa a Administración cerrado, con su costo aprobado por Gerencia, sus recibos pagados y terminado. Si se registró en RR. HH. por error y no tiene recibos, anúlalo con su motivo.',
        old.numero, v_traba using errcode = 'check_violation';
    end if;
  end if;

  -- El que pasó cerrado a Administración con la aprobación de Gerencia en su
  -- historial no se reabre allí: recibiría recibos por encima de lo aprobado sin
  -- que Gerencia los viera. El trabajo nuevo va en un subcontrato nuevo.
  if old.tipo <> 'MANO_OBRA' and new.tipo <> 'MANO_OBRA'
     and old.estado = 'TERMINADO' and new.estado = 'VIGENTE'
     and exists (select 1 from public.subcontrato_costo_historial h where h.subcontrato_id = old.id) then
    raise exception 'El subcontrato % lo aprobó Gerencia cuando lo llevaba RR. HH. y pasó cerrado: no se reabre. Si hay trabajo nuevo, regístralo en un subcontrato nuevo.',
      old.numero using errcode = 'check_violation';
  end if;

  if new.tipo <> 'MANO_OBRA' then
    new.costo_estado := null; new.costo_pedido_en := null; new.costo_monto := null;
    new.costo_decidido_por := null; new.costo_decidido_en := null; new.costo_motivo := null;
  elsif new.estado <> 'ANULADO'
        and ((old.tipo <> 'MANO_OBRA'
              and (new.estado = 'VIGENTE'
                   or exists (select 1 from public.recibos_honorarios r
                               where r.subcontrato_id = new.id and r.anulado_en is null
                                 and not exists (select 1 from public.pagos_recibo_honorarios g
                                                  where g.recibo_id = r.id and g.anulado_en is null))))
             or new.monto is distinct from old.monto
             -- El terminado sin la aprobación (llegó de Administración, o es de
             -- antes de la regla) que se reabre vuelve a pagar recibos: la pide.
             or (old.estado = 'TERMINADO' and new.estado = 'VIGENTE' and old.costo_estado is null)) then
    new.costo_estado := 'POR_APROBAR';
    new.costo_pedido_en := now();
    new.costo_motivo := null;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_subcontrato_costo() from public, anon, authenticated;
create or replace trigger trg_subcontrato_costo
  before insert or update on public.subcontratos
  for each row execute function public.fn_subcontrato_costo();

-- Después: anota el pedido en el historial y avisa a Gerencia. Lo que hacen las
-- funciones de abajo lo anotan ellas, con su motivo.
create or replace function public.fn_subcontrato_costo_pedido()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_nombre text; v_monto numeric;
begin
  if coalesce(current_setting('metalwork.costo', true), '') = 'si' then
    return null;
  end if;
  if new.costo_estado = 'POR_APROBAR'
     and (tg_op = 'INSERT' or old.costo_estado is distinct from 'POR_APROBAR' or new.monto is distinct from old.monto) then
    v_monto := public.subcontrato_costo_a_aprobar(new.id);
    insert into public.subcontrato_costo_historial (subcontrato_id, accion, monto, moneda, por, motivo)
    values (new.id, 'PEDIDO', v_monto, new.moneda, public.usuario_actual(),
            case when tg_op = 'UPDATE' and new.monto is distinct from old.monto then
                   'El monto cambió de ' || public.subcontrato_monto_en_texto(old.monto, old.moneda) || ' a ' || public.subcontrato_monto_en_texto(new.monto, new.moneda) || '.'
                 when tg_op = 'UPDATE' and old.tipo is distinct from new.tipo then
                   'Pasó de Administración a RR. HH.'
                 when tg_op = 'UPDATE' and old.estado = 'TERMINADO' and new.estado = 'VIGENTE' then
                   'Se reabrió.'
            end);
    select s.nombre into v_nombre from public.subcontratistas s where s.id = new.subcontratista_id;
    perform public.avisar_a_permiso('subcontratos.aprobar_costo',
      'Costo por aprobar: ' || new.numero,
      format('%s · %s por «%s» (%s).', v_nombre, public.subcontrato_monto_en_texto(v_monto, new.moneda),
             left(new.descripcion, 140), new.codigo_interno),
      '/subcontratos/' || new.id, 'subcontratos', new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_subcontrato_costo_pedido() from public, anon, authenticated;

-- «S/ 3,500.00» o «US$ 800.00», para los avisos y el historial.
create or replace function public.subcontrato_monto_en_texto(p_monto numeric, p_moneda text)
returns text language sql immutable set search_path to 'public' as $$
  select case when p_moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(p_monto, 'FM999,999,990.00');
$$;
revoke all on function public.subcontrato_monto_en_texto(numeric, text) from public, anon, authenticated;

create or replace trigger trg_subcontrato_costo_pedido
  after insert or update on public.subcontratos
  for each row execute function public.fn_subcontrato_costo_pedido();

-- 5. Tesorería no paga lo que Gerencia no aprobó --------------------------------------
create or replace function public.fn_pago_espera_el_costo()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_sc public.subcontratos%rowtype;
begin
  select s.* into v_sc from public.subcontratos s
    join public.recibos_honorarios r on r.subcontrato_id = s.id
   where r.id = new.recibo_id;
  if v_sc.costo_estado = 'POR_APROBAR' then
    raise exception 'Gerencia todavía no aprueba el costo del subcontrato %: el recibo se paga cuando lo apruebe.', v_sc.numero
      using errcode = 'check_violation';
  elsif v_sc.costo_estado = 'OBSERVADO' then
    raise exception 'Gerencia observó el costo del subcontrato %: RR. HH. tiene que responderle antes de que se pague.', v_sc.numero
      using errcode = 'check_violation';
  elsif v_sc.costo_estado = 'APROBADO' and public.subcontrato_recibido_bruto(v_sc.id) > v_sc.costo_monto then
    raise exception 'Los recibos del subcontrato % suman % y Gerencia aprobó %: vuelve a pedir su aprobación.', v_sc.numero,
      public.subcontrato_monto_en_texto(public.subcontrato_recibido_bruto(v_sc.id), v_sc.moneda),
      public.subcontrato_monto_en_texto(v_sc.costo_monto, v_sc.moneda) using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_pago_espera_el_costo() from public, anon, authenticated;
create or replace trigger trg_pago_espera_el_costo
  before insert on public.pagos_recibo_honorarios
  for each row execute function public.fn_pago_espera_el_costo();

-- El recibo que hace pasar lo aprobado devuelve el costo a Gerencia, con la
-- suma de los recibos como costo a aprobar. Lo mismo el que pasa lo pactado en
-- uno de mano de obra de antes de la regla (sin estado de costo): desde ahí
-- todos sus recibos sin pagar esperan a Gerencia, también los que cabían en lo
-- pactado, porque Gerencia aprueba el costo entero. Y si ya esperaba
-- a Gerencia, el recibo que sube lo que hay que aprobar se lo vuelve a avisar
-- con la cifra nueva, para que el aviso no quede con la de antes.
create or replace function public.fn_recibo_pasa_lo_aprobado()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_sc public.subcontratos%rowtype; v_recibido numeric; v_tope numeric; v_nombre text; v_motivo text;
begin
  select * into v_sc from public.subcontratos where id = new.subcontrato_id for update;
  if v_sc.tipo is distinct from 'MANO_OBRA' or v_sc.estado = 'ANULADO' or v_sc.costo_estado = 'OBSERVADO' then
    return null;
  end if;
  v_recibido := public.subcontrato_recibido_bruto(v_sc.id);
  v_tope := case v_sc.costo_estado
              when 'APROBADO' then v_sc.costo_monto
              when 'POR_APROBAR' then greatest(v_sc.monto, v_recibido - new.monto_bruto)
              else v_sc.monto end;
  if v_recibido <= v_tope then
    return null;
  end if;
  v_motivo := format('El recibo %s hace que los recibos sumen %s, más de los %s %s.', new.numero,
                     public.subcontrato_monto_en_texto(v_recibido, v_sc.moneda), public.subcontrato_monto_en_texto(v_tope, v_sc.moneda),
                     case v_sc.costo_estado when 'APROBADO' then 'que Gerencia aprobó'
                                            when 'POR_APROBAR' then 'que esperaban tu aprobación'
                                            else 'pactados' end);
  perform set_config('metalwork.costo', 'si', true);
  if v_sc.costo_estado is distinct from 'POR_APROBAR' then
    update public.subcontratos set costo_estado = 'POR_APROBAR', costo_pedido_en = now(), costo_motivo = null where id = v_sc.id;
  end if;
  insert into public.subcontrato_costo_historial (subcontrato_id, accion, monto, moneda, motivo, por)
  values (v_sc.id, 'PEDIDO', v_recibido, v_sc.moneda, replace(v_motivo, 'que esperaban tu aprobación', 'que esperaban la aprobación de Gerencia'),
          public.usuario_actual());
  perform set_config('metalwork.costo', '', true);
  select s.nombre into v_nombre from public.subcontratistas s where s.id = v_sc.subcontratista_id;
  perform public.avisar_a_permiso('subcontratos.aprobar_costo',
    'Costo por aprobar: ' || v_sc.numero,
    format('%s · %s', v_nombre, replace(v_motivo, 'que Gerencia aprobó', 'que aprobaste')),
    '/subcontratos/' || v_sc.id, 'subcontratos', v_sc.id);
  return null;
end;
$$;
revoke all on function public.fn_recibo_pasa_lo_aprobado() from public, anon, authenticated;
create or replace trigger trg_recibo_pasa_lo_aprobado
  after insert on public.recibos_honorarios
  for each row execute function public.fn_recibo_pasa_lo_aprobado();

-- `registrar_recibo_honorarios` (migración 20261201500000) avisa a Tesorería de
-- cada recibo nuevo. El de un subcontrato que espera a Gerencia no lo puede
-- pagar todavía: ese aviso no se da, y Tesorería recibe el suyo cuando Gerencia
-- aprueba (`subcontratos_decidir_costo`). Se hace aquí para no reescribir esa
-- función, que producción ya tiene.
create or replace function public.fn_aviso_de_recibo_que_espera()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.origen_tabla = 'recibos_honorarios' and new.titulo like 'Recibo por honorarios por pagar:%'
     and exists (select 1 from public.recibos_honorarios r join public.subcontratos s on s.id = r.subcontrato_id
                  where r.id = new.origen_id and s.estado <> 'ANULADO' and s.costo_estado in ('POR_APROBAR', 'OBSERVADO')) then
    return null;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_aviso_de_recibo_que_espera() from public, anon, authenticated;
create or replace trigger trg_aviso_de_recibo_que_espera
  before insert on public.notificaciones
  for each row when (new.origen_tabla = 'recibos_honorarios')
  execute function public.fn_aviso_de_recibo_que_espera();

-- 6. Gerencia aprueba u observa -------------------------------------------------------
-- `p_monto` es el que Gerencia vio: si cambió mientras miraba, no se aprueba
-- otro. El mismo envío otra vez (la respuesta se perdió) devuelve lo de antes;
-- otra decisión sobre lo ya decidido dice que ya quedó.
create or replace function public.subcontratos_decidir_costo(p_id uuid, p_aprobar boolean, p_monto numeric, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_sc     public.subcontratos%rowtype;
  v_motivo text := nullif(btrim(regexp_replace(coalesce(p_motivo, ''), '\s+', ' ', 'g')), '');
  v_estado text := case when p_aprobar then 'APROBADO' else 'OBSERVADO' end;
  v_nombre text;
  v_a_aprobar numeric;
begin
  if v_yo is null or not public.es_usuario_activo()
     or not (public.es_admin() or public.tiene_permiso('subcontratos.aprobar_costo')) then
    raise exception 'El costo de los subcontratos de mano de obra lo aprueba Gerencia.' using errcode = 'insufficient_privilege';
  end if;
  if p_aprobar is null or p_monto is null then
    raise exception 'Falta decir si apruebas el costo y por cuánto.' using errcode = 'check_violation';
  end if;
  if not p_aprobar and (v_motivo is null or length(v_motivo) < 5 or length(v_motivo) > 500) then
    raise exception 'Escribe por qué observas el costo (de 5 a 500 letras): RR. HH. lo lee para responderte.' using errcode = 'check_violation';
  end if;
  if p_aprobar and length(v_motivo) > 500 then
    raise exception 'La nota para RR. HH. va hasta 500 letras.' using errcode = 'check_violation';
  end if;

  select * into v_sc from public.subcontratos where id = p_id for update;
  if not found or v_sc.tipo <> 'MANO_OBRA' then
    raise exception 'Ese subcontrato de mano de obra no existe.' using errcode = 'check_violation';
  end if;
  if v_sc.estado = 'ANULADO' then
    raise exception 'El subcontrato % está anulado: ya no se aprueba.', v_sc.numero using errcode = 'check_violation';
  end if;

  -- El mismo envío otra vez: la misma decisión, de la misma persona, por el
  -- mismo monto y con la misma nota o el mismo motivo (el del historial). Con
  -- otra nota no se da por guardada: lo dice (skill `seguridad`, «el mismo
  -- envío es todo lo que el envío lleva»).
  if v_sc.costo_estado = v_estado and v_sc.costo_decidido_por = v_yo and v_sc.costo_monto = p_monto then
    if (select h.motivo from public.subcontrato_costo_historial h
         where h.subcontrato_id = p_id and h.accion = v_estado
         order by h.en desc, h.creado_en desc limit 1) is not distinct from v_motivo then
      return p_id;
    end if;
    raise exception 'El costo del subcontrato % ya quedó % la primera vez que lo enviaste, con otra %: recarga la pantalla.',
      v_sc.numero, case when p_aprobar then 'aprobado' else 'observado' end, case when p_aprobar then 'nota' else 'observación' end
      using errcode = 'check_violation';
  end if;
  if v_sc.costo_estado is distinct from 'POR_APROBAR' then
    raise exception '%', case
      when v_sc.costo_estado = 'APROBADO' then format('El costo del subcontrato %s ya quedó aprobado por %s: recarga la pantalla.', v_sc.numero, public.subcontrato_monto_en_texto(v_sc.costo_monto, v_sc.moneda))
      when v_sc.costo_estado = 'OBSERVADO' then format('El costo del subcontrato %s ya quedó observado: espera la respuesta de RR. HH.', v_sc.numero)
      else format('El subcontrato %s no espera la aprobación de su costo.', v_sc.numero) end
      using errcode = 'check_violation';
  end if;
  v_a_aprobar := public.subcontrato_costo_a_aprobar(p_id);
  if v_a_aprobar <> p_monto then
    raise exception 'El costo del subcontrato % cambió a % mientras lo mirabas: recarga la pantalla y revísalo otra vez.',
      v_sc.numero, public.subcontrato_monto_en_texto(v_a_aprobar, v_sc.moneda) using errcode = 'check_violation';
  end if;

  perform set_config('metalwork.costo', 'si', true);
  update public.subcontratos
     set costo_estado = v_estado, costo_monto = p_monto, costo_decidido_por = v_yo, costo_decidido_en = now(),
         costo_motivo = case when p_aprobar then null else v_motivo end
   where id = p_id;
  insert into public.subcontrato_costo_historial (subcontrato_id, accion, monto, moneda, motivo, por)
  values (p_id, v_estado, p_monto, v_sc.moneda, v_motivo, v_yo);
  perform set_config('metalwork.costo', '', true);

  select s.nombre into v_nombre from public.subcontratistas s where s.id = v_sc.subcontratista_id;
  perform public.avisar_a_permiso('subcontratos.mano_obra',
    case when p_aprobar then 'Costo aprobado: ' else 'Costo observado: ' end || v_sc.numero,
    case when p_aprobar
      then format('Gerencia aprobó %s para %s: Tesorería ya puede pagar sus recibos.', public.subcontrato_monto_en_texto(p_monto, v_sc.moneda), v_nombre)
           || coalesce(' Nota: ' || public.recortar_para_aviso(v_motivo), '')
      else format('Gerencia observó %s de %s: %s', public.subcontrato_monto_en_texto(p_monto, v_sc.moneda), v_nombre, public.recortar_para_aviso(v_motivo)) end,
    '/rrhh/subcontratos/' || p_id, 'subcontratos', p_id);
  if p_aprobar and exists (select 1 from public.recibos_honorarios r where r.subcontrato_id = p_id and r.anulado_en is null
                             and not exists (select 1 from public.pagos_recibo_honorarios g where g.recibo_id = r.id and g.anulado_en is null)) then
    perform public.avisar_a_permiso('subcontratos.pagar',
      'Recibos por pagar: ' || v_sc.numero,
      format('Gerencia aprobó el costo de %s: sus recibos ya se pueden pagar.', v_nombre),
      '/tesoreria/recibos-por-honorarios', 'subcontratos', p_id);
  end if;
  return p_id;
end;
$$;
revoke all on function public.subcontratos_decidir_costo(uuid, boolean, numeric, text) from public, anon;
grant execute on function public.subcontratos_decidir_costo(uuid, boolean, numeric, text) to authenticated;

-- 7. RR. HH. responde a la observación ----------------------------------------------
-- Si el monto estaba bien, lo reenvía con su respuesta; si no, lo corrige con
-- «Corregir», que lo vuelve a mandar solo.
create or replace function public.subcontratos_reenviar_costo(p_id uuid, p_respuesta text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo   uuid := public.usuario_actual();
  v_sc   public.subcontratos%rowtype;
  v_resp text := nullif(btrim(regexp_replace(coalesce(p_respuesta, ''), '\s+', ' ', 'g')), '');
  v_ult  public.subcontrato_costo_historial%rowtype;
  v_nombre text;
begin
  perform public.exigir_gestion_del_subcontrato(p_id);
  if v_resp is null or length(v_resp) < 5 or length(v_resp) > 500 then
    raise exception 'Escribe tu respuesta a Gerencia (de 5 a 500 letras).' using errcode = 'check_violation';
  end if;
  select * into v_sc from public.subcontratos where id = p_id for update;
  if not found or v_sc.tipo <> 'MANO_OBRA' then
    raise exception 'Ese subcontrato de mano de obra no existe.' using errcode = 'check_violation';
  end if;
  if v_sc.costo_estado = 'POR_APROBAR' then
    select * into v_ult from public.subcontrato_costo_historial
     where subcontrato_id = p_id order by en desc, creado_en desc limit 1;
    if v_ult.accion = 'REENVIADO' and v_ult.por = v_yo then
      if v_ult.motivo = v_resp then
        return p_id;
      end if;
      raise exception 'Tu respuesta sobre el subcontrato % ya quedó enviada a Gerencia la primera vez que lo enviaste, con otro texto: recarga la pantalla.', v_sc.numero
        using errcode = 'check_violation';
    end if;
  end if;
  if v_sc.costo_estado is distinct from 'OBSERVADO' or v_sc.estado = 'ANULADO' then
    raise exception 'El costo del subcontrato % no está observado: no hay nada que responder. Recarga la pantalla.', v_sc.numero
      using errcode = 'check_violation';
  end if;

  perform set_config('metalwork.costo', 'si', true);
  update public.subcontratos
     set costo_estado = 'POR_APROBAR', costo_pedido_en = now()
   where id = p_id;
  insert into public.subcontrato_costo_historial (subcontrato_id, accion, monto, moneda, motivo, por)
  values (p_id, 'REENVIADO', public.subcontrato_costo_a_aprobar(p_id), v_sc.moneda, v_resp, v_yo);
  perform set_config('metalwork.costo', '', true);

  select s.nombre into v_nombre from public.subcontratistas s where s.id = v_sc.subcontratista_id;
  perform public.avisar_a_permiso('subcontratos.aprobar_costo',
    'Costo por aprobar: ' || v_sc.numero,
    format('RR. HH. respondió tu observación sobre %s (%s): %s', v_nombre,
           public.subcontrato_monto_en_texto(public.subcontrato_costo_a_aprobar(p_id), v_sc.moneda), public.recortar_para_aviso(v_resp)),
    '/subcontratos/' || p_id, 'subcontratos', p_id);
  return p_id;
end;
$$;
revoke all on function public.subcontratos_reenviar_costo(uuid, text) from public, anon;
grant execute on function public.subcontratos_reenviar_costo(uuid, text) to authenticated;

-- 8. La foto del contratista ---------------------------------------------------------
alter table public.subcontratistas add column if not exists foto_ruta text;
comment on column public.subcontratistas.foto_ruta is
  'La foto del contratista en el bucket `subcontratistas` (`{subcontratista}/{archivo}`). La sube quien lo lleva.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('subcontratistas', 'subcontratistas', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.foto_de_subcontratista_anotada(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.subcontratistas where foto_ruta = p_ruta);
$$;
revoke all on function public.foto_de_subcontratista_anotada(text) from public, anon;
grant execute on function public.foto_de_subcontratista_anotada(text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'subcontratistas_subir') then
    create policy subcontratistas_subir on storage.objects for insert to authenticated
      with check (bucket_id = 'subcontratistas'
                  and owner_id = (select auth.uid())::text
                  and exists (select 1 from public.subcontratistas s
                               where s.id::text = split_part(objects.name, '/', 1)
                                 and ((select public.es_admin())
                                      or (s.tipo = 'MANO_OBRA' and (select public.tiene_permiso('subcontratos.mano_obra')))
                                      or (s.tipo = 'OTRO' and (select public.tiene_permiso('subcontratos.gestionar'))))));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'subcontratistas_ver') then
    -- La política de `subcontratistas` decide quién ve al contratista, y con él su foto.
    create policy subcontratistas_ver on storage.objects for select to authenticated
      using (bucket_id = 'subcontratistas'
             and ((owner_id = (select auth.uid())::text and not public.foto_de_subcontratista_anotada(objects.name))
                  or exists (select 1 from public.subcontratistas s where s.foto_ruta = objects.name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'subcontratistas_quitar_suelto') then
    create policy subcontratistas_quitar_suelto on storage.objects for delete to authenticated
      using (bucket_id = 'subcontratistas'
             and owner_id = (select auth.uid())::text
             and not public.foto_de_subcontratista_anotada(objects.name));
  end if;
end $$;

-- Pone (o cambia) la foto. Devuelve la que tenía antes, para que quien la subió
-- la quite: la que ninguna fila nombra solo la ve y la quita su dueño.
create or replace function public.subcontratistas_poner_foto(p_id uuid, p_ruta text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare
  v_s public.subcontratistas%rowtype;
begin
  select * into v_s from public.subcontratistas where id = p_id for update;
  if not found then
    raise exception 'Ese contratista no está en el padrón.' using errcode = 'check_violation';
  end if;
  perform public.exigir_gestion_de_subcontrato(v_s.tipo);
  if v_s.foto_ruta = p_ruta then
    return null;
  end if;
  perform public.archivo_subido_por_mi('subcontratistas', p_ruta, p_id, array['image/jpeg', 'image/png', 'image/webp']);
  update public.subcontratistas set foto_ruta = p_ruta where id = p_id;
  return v_s.foto_ruta;
end;
$$;
revoke all on function public.subcontratistas_poner_foto(uuid, text) from public, anon;
grant execute on function public.subcontratistas_poner_foto(uuid, text) to authenticated;

-- 9. Lo que espera a Gerencia, para su cuenta y «Por decidir» -------------------------
create or replace function public.subcontratos_costo_por_aprobar()
returns integer language sql stable security definer set search_path to 'public' as $$
  select case when public.es_admin() or public.tiene_permiso('subcontratos.aprobar_costo')
    then (select count(*)::integer from public.subcontratos where costo_estado = 'POR_APROBAR' and estado <> 'ANULADO')
    else 0 end;
$$;
revoke all on function public.subcontratos_costo_por_aprobar() from public, anon;
grant execute on function public.subcontratos_costo_por_aprobar() to authenticated;
