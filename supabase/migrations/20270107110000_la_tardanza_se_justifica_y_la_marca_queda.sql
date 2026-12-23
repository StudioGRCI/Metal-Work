-- =============================================================================
-- RECURSOS HUMANOS JUSTIFICA UNA TARDANZA, Y LA MARCA QUEDA
-- (supervisión del 23/12/2026, punto 07)
-- -----------------------------------------------------------------------------
-- La tardanza se decide sola cuando Portería marca el ingreso, aunque la persona
-- tuviera permiso para llegar más tarde ese día, y contaba para el 5 % que se
-- resta del pago. La guardia no deja corregir una marca y la única salida era
-- anularla: si el día ya pasó, la marca no se puede volver a hacer y la persona
-- quedaba sin su ingreso en la asistencia.
--
-- Ahora Recursos Humanos la justifica con su motivo: la hora y los minutos quedan
-- como se marcaron, deja de contar como tardanza y se guarda quién la justificó,
-- cuándo y por qué. Si ya se le había restado, el pago siguiente lo devuelve
-- solo, como cuando se anula una marca. Es el único cambio que una marca acepta,
-- una sola vez.
--
-- Idempotente. No cambia ninguna marca que ya existe.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "fn_asistencia_guardia()": ["ac27c0da6f9b470d573bcf6401c2720a", "c11a1e386f764385bf13f648e4a560be"]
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

-- 1. Quién, cuándo y por qué ------------------------------------------------------------------------
alter table public.asistencias
  add column if not exists tardanza_justificada_por uuid references public.usuarios (id) on delete restrict,
  add column if not exists tardanza_justificada_en timestamptz,
  add column if not exists tardanza_motivo text;
comment on column public.asistencias.tardanza_justificada_por is
  'Quién de Recursos Humanos justificó la tardanza. Con esto puesto, la marca queda y ya no cuenta como tardanza.';
comment on column public.asistencias.tardanza_motivo is 'Por qué se justificó la tardanza, en 10 a 500 caracteres.';

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.asistencias'::regclass and conname = 'ck_asistencia_justificada') then
    alter table public.asistencias add constraint ck_asistencia_justificada check (
      (tardanza_justificada_por is null and tardanza_justificada_en is null and tardanza_motivo is null)
      or (tardanza_justificada_por is not null and tardanza_justificada_en is not null and tardanza_motivo is not null
          and tipo = 'INGRESO' and not es_tardanza and char_length(btrim(tardanza_motivo)) between 10 and 500));
  end if;
end $$;

-- 2. La guardia acepta ese cambio y ninguno más -----------------------------------------------------
create or replace function public.fn_asistencia_guardia()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_justifica boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Una marca de asistencia no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulado_en is not null then
    raise exception 'Esa marca está anulada: queda como evidencia.' using errcode = 'check_violation';
  end if;
  -- Justificar es dejar de contarla como tardanza y decir quién, cuándo y por qué,
  -- todo junto y una sola vez; no se justifica y se anula en el mismo cambio.
  v_justifica := row(new.tardanza_justificada_por, new.tardanza_justificada_en, new.tardanza_motivo)
     is distinct from row(old.tardanza_justificada_por, old.tardanza_justificada_en, old.tardanza_motivo);
  if v_justifica and old.tardanza_justificada_en is not null then
    raise exception 'Esa tardanza ya está justificada: su motivo queda como se escribió.' using errcode = 'check_violation';
  end if;
  if v_justifica and not (old.es_tardanza and not new.es_tardanza and new.anulado_en is null) then
    raise exception 'Solo se justifica una marca que llegó tarde.' using errcode = 'check_violation';
  end if;
  if row(new.trabajador_id, new.fecha, new.tipo, new.marcado_en, new.hora, new.tardanza_minutos, new.descuento, new.registrado_por)
     is distinct from row(old.trabajador_id, old.fecha, old.tipo, old.marcado_en, old.hora, old.tardanza_minutos, old.descuento, old.registrado_por)
     or (new.es_tardanza is distinct from old.es_tardanza and not v_justifica) then
    raise exception 'Una marca ya hecha no se corrige: anúlala con su motivo y vuelve a marcar.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_asistencia_guardia() from public, anon, authenticated;

-- 3. Justificar -------------------------------------------------------------------------------------
create or replace function public.rrhh_justificar_tardanza(p_marca uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_marca  public.asistencias%rowtype;
  v_motivo text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  select * into v_marca from public.asistencias where id = p_marca for update;
  if not found then
    raise exception 'Esa marca no está. Recarga la pantalla.' using errcode = 'check_violation';
  end if;
  if v_marca.tardanza_justificada_en is not null then
    -- El mismo envío repetido no cambia nada; otro motivo no reemplaza al primero.
    if v_marca.tardanza_justificada_por = public.usuario_actual() then
      if v_marca.tardanza_motivo = v_motivo then return p_marca; end if;
      raise exception 'Esta tardanza ya quedó justificada la primera vez que lo enviaste, con el motivo de esa vez: recarga la pantalla para verlo.'
        using errcode = 'check_violation';
    end if;
    raise exception 'Otra persona de Recursos Humanos ya justificó esa tardanza. Recarga la pantalla para ver su motivo.'
      using errcode = 'check_violation';
  end if;
  if v_marca.anulado_en is not null then
    raise exception 'Esa marca está anulada: ya no cuenta como tardanza.' using errcode = 'check_violation';
  end if;
  if not v_marca.es_tardanza then
    raise exception 'Esa marca no cuenta como tardanza: no hay nada que justificar.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_motivo, '')) not between 10 and 500 then
    raise exception 'Cuenta por qué se justifica, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  update public.asistencias
     set es_tardanza = false, tardanza_justificada_por = public.usuario_actual(), tardanza_justificada_en = now(), tardanza_motivo = v_motivo
   where id = p_marca;
  return p_marca;
end;
$$;
revoke all on function public.rrhh_justificar_tardanza(uuid, text) from public, anon;
grant execute on function public.rrhh_justificar_tardanza(uuid, text) to authenticated;
comment on function public.rrhh_justificar_tardanza(uuid, text) is
  'Recursos Humanos justifica una tardanza con su motivo: la marca queda con su hora y deja de contar para el descuento del mes. Lo que ya se restó se devuelve en el pago siguiente.';
