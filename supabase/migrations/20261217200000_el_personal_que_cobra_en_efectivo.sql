-- Al personal que cobra en efectivo.
--
-- La ficha de la persona (RR. HH. › Personal) pedía siempre banco, tipo y número
-- de cuenta: a quien la empresa le paga en efectivo no había cómo registrarlo, y
-- RR. HH. tenía que inventarse una cuenta o dejarlo sin ficha. DKS lo pidió el
-- 2026-12-16: la opción «Efectivo», y con ella el recordatorio de hacerle firmar a
-- la persona una constancia del pago (nombre, DNI y teléfono escritos de su puño)
-- para tener cómo responder ante una denuncia en SUNAFIL.
--
-- 1. `trabajador_cuentas` dice también que se le paga en efectivo: `tipo_cuenta =
--    'EFECTIVO'`, sin banco, número ni CCI. Se queda en la misma tabla (y no en una
--    columna de `trabajadores`) porque «dónde se le paga» ya vive aquí, la lee solo
--    RR. HH. y la tienen en cuenta las funciones que dan la cuenta a Tesorería
--    (`planilla_diaria_cuentas`, `rxh_personal_cuentas_por_pagar`) y las que dicen
--    a quién le falta la cuenta en la planilla: quien cobra en efectivo tiene su
--    fila y ya no sale como «sin cuenta». Ninguna cambia: dan `tipo_cuenta` y la
--    pantalla dice «Efectivo».
-- 2. `rrhh_guardar_trabajador` acepta `EFECTIVO` y entonces no pide banco ni cuenta
--    (y borra los de antes si la persona pasa de cuenta a efectivo). Mismo permiso
--    que tenía (`exigir_permiso_del_puesto('rrhh.personal')`), misma firma.
--
-- Idempotente: volver a correrla deja lo mismo.

-- 1. La regla de la fila ------------------------------------------------------------------
alter table public.trabajador_cuentas alter column banco drop not null;
alter table public.trabajador_cuentas alter column numero_cuenta drop not null;

alter table public.trabajador_cuentas drop constraint if exists ck_trabajador_cuenta;
-- Cada rama lleva su `is not null`: con columnas que aceptan nulo, `char_length(null)`
-- da nulo y un CHECK nulo pasa.
alter table public.trabajador_cuentas add constraint ck_trabajador_cuenta check (
  (tipo_cuenta = 'EFECTIVO'
     and banco is null and numero_cuenta is null and cci is null)
  or (tipo_cuenta in ('AHORROS', 'CORRIENTE', 'SUELDO', 'CTS')
     and banco is not null and char_length(btrim(banco)) between 2 and 60
     and numero_cuenta is not null and numero_cuenta ~ '^[0-9-]{6,30}$'
     and (cci is null or cci ~ '^[0-9]{20}$'))
);

comment on column public.trabajador_cuentas.tipo_cuenta is
  'AHORROS, CORRIENTE, SUELDO o CTS: la cuenta donde se le deposita. EFECTIVO: se le paga en efectivo, sin banco, número ni CCI; quien paga le hace firmar una constancia con su nombre, DNI y teléfono.';

-- 2. Guardar la ficha ---------------------------------------------------------------------
-- La función entera se reemplaza: si producción la cambió a mano, la migración se
-- detiene en vez de pisar ese arreglo (skill `esquema`, «Redefinir una función que
-- producción pudo cambiar a mano»).
do $$
declare v_md5 text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_md5
    from pg_proc p
   where p.oid = 'public.rrhh_guardar_trabajador(uuid, text, text, text, text, uuid, time, time, text, text, text, text)'::regprocedure;
  -- La de producción antes de esta migración, y la de esta migración.
  if v_md5 not in ('2c2aefefbd19b15bd28cede50002aa5a', 'a4ed64dad96c9f85ca4d98bebcc91b85') then
    raise exception 'rrhh_guardar_trabajador tiene un cuerpo que el repositorio no conoce (md5 %): alguien la cambió a mano. Revisa ese cambio antes de reemplazarla.', v_md5;
  end if;
end $$;

create or replace function public.rrhh_guardar_trabajador(
  p_id uuid, p_nombres text, p_apellidos text, p_dni text, p_cargo text, p_area_id uuid,
  p_hora_entrada time, p_hora_salida time, p_banco text, p_tipo_cuenta text, p_numero_cuenta text, p_cci text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_dni      text := regexp_replace(coalesce(p_dni, ''), '\s', '', 'g');
  v_efectivo boolean := p_tipo_cuenta = 'EFECTIVO';
  v_banco    text := btrim(coalesce(p_banco, ''));
  v_cta      text := regexp_replace(coalesce(p_numero_cuenta, ''), '\s', '', 'g');
  v_cci      text := nullif(regexp_replace(coalesce(p_cci, ''), '\s', '', 'g'), '');
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario de la persona.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_nombres, ''))) not between 2 and 80
     or char_length(btrim(coalesce(p_apellidos, ''))) not between 2 and 80 then
    raise exception 'Escribe los nombres y los apellidos (de 2 a 80 caracteres cada uno).' using errcode = 'check_violation';
  end if;
  if v_dni !~ '^[0-9]{8}$' then
    raise exception 'El DNI lleva 8 dígitos.' using errcode = 'check_violation';
  end if;
  if p_cargo is not null and char_length(btrim(p_cargo)) not between 2 and 80 then
    raise exception 'El cargo va de 2 a 80 caracteres.' using errcode = 'check_violation';
  end if;
  if p_area_id is not null and not exists (select 1 from public.areas where id = p_area_id and activo) then
    raise exception 'Elige un área vigente.' using errcode = 'check_violation';
  end if;
  if p_hora_entrada is null or p_hora_salida is null or p_hora_salida <= p_hora_entrada then
    raise exception 'La hora de salida tiene que ser posterior a la de entrada.' using errcode = 'check_violation';
  end if;
  if p_tipo_cuenta is null or p_tipo_cuenta not in ('AHORROS', 'CORRIENTE', 'SUELDO', 'CTS', 'EFECTIVO') then
    raise exception 'Elige cómo se le paga: en efectivo, o el tipo de cuenta (ahorros, corriente, sueldo o CTS).' using errcode = 'check_violation';
  end if;
  if not v_efectivo then
    if char_length(v_banco) not between 2 and 60 then
      raise exception 'Escribe el banco donde se le paga.' using errcode = 'check_violation';
    end if;
    if v_cta !~ '^[0-9-]{6,30}$' then
      raise exception 'El número de cuenta lleva solo dígitos y guiones (de 6 a 30).' using errcode = 'check_violation';
    end if;
    if v_cci is not null and v_cci !~ '^[0-9]{20}$' then
      raise exception 'El CCI lleva 20 dígitos.' using errcode = 'check_violation';
    end if;
  end if;
  if exists (select 1 from public.trabajadores where dni = v_dni and id <> p_id) then
    raise exception 'Ya hay una persona registrada con el DNI %.', v_dni using errcode = 'unique_violation';
  end if;

  insert into public.trabajadores (id, nombres, apellidos, dni, cargo, area_id, hora_entrada, hora_salida)
  values (p_id, btrim(p_nombres), btrim(p_apellidos), v_dni, nullif(btrim(coalesce(p_cargo, '')), ''), p_area_id,
          p_hora_entrada, p_hora_salida)
  on conflict (id) do update
     set nombres = excluded.nombres, apellidos = excluded.apellidos, dni = excluded.dni, cargo = excluded.cargo,
         area_id = excluded.area_id, hora_entrada = excluded.hora_entrada, hora_salida = excluded.hora_salida;

  -- En efectivo no se guarda banco ni cuenta: lo que hubiera antes se va.
  insert into public.trabajador_cuentas (trabajador_id, banco, tipo_cuenta, numero_cuenta, cci)
  values (p_id,
          case when v_efectivo then null else v_banco end,
          p_tipo_cuenta,
          case when v_efectivo then null else v_cta end,
          case when v_efectivo then null else v_cci end)
  on conflict (trabajador_id) do update
     set banco = excluded.banco, tipo_cuenta = excluded.tipo_cuenta, numero_cuenta = excluded.numero_cuenta, cci = excluded.cci;
  return p_id;
end;
$$;
revoke all on function public.rrhh_guardar_trabajador(uuid, text, text, text, text, uuid, time, time, text, text, text, text) from public, anon;
grant execute on function public.rrhh_guardar_trabajador(uuid, text, text, text, text, uuid, time, time, text, text, text, text) to authenticated;
