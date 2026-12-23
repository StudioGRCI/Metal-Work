-- Tesorería paga los sueldos de la oficina, y salen solos de la caja.
--
-- Recursos Humanos registra cada sueldo de la oficina (20261020120000) y con eso
-- entra al costeo, pero el depósito no salía de ninguna cuenta: Tesorería lo
-- anotaba a mano en Caja diaria, o se quedaba sin anotar y el día no cuadraba
-- con el banco.
--
-- StudioGRCI, 2026-12-23 (decisión 7 del informe de la supervisión, «Ok, toma
-- todas»): lo que sale solo de la cuenta en Caja diaria «vale para los sueldos de
-- oficina que registra Recursos Humanos». Se hace como los recibos por honorarios
-- del personal (20261214200000): cada puesto lo suyo.
--
--   1. RR. HH. registra el sueldo como hoy. Desde esta migración, el que tiene
--      algo que depositar le llega a Tesorería, «por pagar», con su aviso; si ya
--      se depositó (los meses que faltan registrar), RR. HH. lo dice y no le llega.
--      Tampoco le llega el de quien cobra con recibo por honorarios: ese se paga por
--      su recibo, y un día no se paga por los dos lados.
--   2. Tesorería pone de qué cuenta salió, qué día, la operación y cuánto se
--      depositó: menos que el sueldo si se retuvo AFP, ONP o renta de quinta.
--      Recién ahí sale de la caja (`PAGO_OFICINA`), con las reglas de los demás
--      pagos: el día cerrado, la cuenta en dólares y «Es este que ya anoté»
--      (20270104200000).
--   3. A RR. HH. le llega el aviso de que se pagó. El sueldo pagado no se anula
--      hasta que Tesorería anule su pago, como el recibo por honorarios. El que
--      RR. HH. anula sin pagarse le llega a Tesorería: «ya no se paga».
--   4. Los sueldos registrados antes no se vuelven a pagar: ya se depositaron.
--      Quedan como estaban y Tesorería no los ve.
--   5. El costeo no cambia: sigue contando el sueldo que registró RR. HH., con sus
--      aportes, se haya depositado o no.
--
-- Cuánto gana cada persona de la oficina lo leen solo RR. HH. y quien lo paga. Por
-- eso el movimiento de la caja, que Gerencia consulta, no dice de quién es, ni
-- repite el motivo con que se anuló, que lo puede decir; y la tabla del pago no se copia a `audit_log`, como `oficina_pagos`. Quién pagó,
-- quién anuló y cuándo queda en su fila, que no se borra ni se corrige.
--
-- Idempotente. Sin borrados. Check 645.

-- 0. Lo que tiene que estar antes ----------------------------------------------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "fn_oficina_pago_guardia()": ["d4f6c504ab329746aafbac778f7135ad", "f57626be887feca891875dea7710a66e"],
    "rrhh_registrar_pago_oficina(uuid,uuid,date,date,numeric,numeric,text)": ["9c35202414ebd26febddd5c2250d103e", "95b5889b41d41f0d1552a6c3bb630fa7"],
    "caja_origen_en_palabras(text)": ["23dd6a2300feb9abe6894d931eb17cb3", "d05ff155df6f70a1372c5a4aa57f8538"]
  }';
  firma text;
  huella text;
begin
  if to_regprocedure('public.caja_es_la_misma(text,uuid,uuid,numeric,text,numeric)') is null then
    raise exception 'A la base le faltan las migraciones 20270104200000 y 20270104300000: aplícalas antes.';
  end if;
  if to_regprocedure('public.dias_que_paga_un_recibo()') is null then
    raise exception 'A la base le faltan las migraciones de la planilla (20270107100000 a 20270107140000): aplícalas antes.';
  end if;
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió después o a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Cómo se paga cada sueldo --------------------------------------------------------------------------------
-- Los de antes quedan vacíos: no se anotó, y no le llegan a Tesorería.
alter table public.oficina_pagos add column if not exists como_se_paga text;
alter table public.oficina_pagos alter column como_se_paga set default 'TESORERIA';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.oficina_pagos'::regclass and conname = 'ck_oficina_pago_como_se_paga') then
    alter table public.oficina_pagos add constraint ck_oficina_pago_como_se_paga
      check (como_se_paga in ('TESORERIA', 'YA_DEPOSITADO', 'RECIBO'));
  end if;
end $$;
comment on column public.oficina_pagos.como_se_paga is
  'Cómo le llega ese sueldo a la persona. TESORERIA: lo deposita Tesorería (`oficina_pagos_tesoreria`). YA_DEPOSITADO: RR. HH. dijo que ya se había depositado. RECIBO: lo paga su recibo por honorarios y aquí va solo para el costeo. Vacío: de antes de la 20270124100000, no se anotó.';

-- 1b. RR. HH. dice si ese sueldo ya se depositó ------------------------------------------------------------------
-- A RR. HH. le faltan por registrar meses que ya se depositaron (la pantalla los
-- pide desde octubre), y el que se registró mal se anula y se hace de nuevo. Sin
-- decirlo, todos le llegarían a Tesorería por pagar y saldrían dos veces.
--
-- Y a quien cobra con recibo por honorarios Tesorería ya le paga por su recibo: su
-- pago de la oficina es solo para el costeo (20270107100000) y no le llega.
create or replace function public.oficina_dias_del_recibo(p_trabajador uuid, p_desde date, p_hasta date)
returns integer language sql stable set search_path to 'public' as $$
  select count(*)::integer from generate_series(0, least(p_hasta - p_desde, 400)) n
   where exists (select 1 from public.dias_que_paga_un_recibo() r
                  where r.trabajador_id = p_trabajador and p_desde + n between r.desde and r.hasta);
$$;
revoke all on function public.oficina_dias_del_recibo(uuid, date, date) from public, anon, authenticated;
comment on function public.oficina_dias_del_recibo(uuid, date, date) is
  'Cuántos de esos días le paga a esa persona su recibo por honorarios (`dias_que_paga_un_recibo`): no los deposita también el sueldo de la oficina.';

-- La función es la de la 20270107120000, con ese dato y con los días de su recibo.
create or replace function public.rrhh_registrar_pago_oficina(
  p_id uuid, p_trabajador_id uuid, p_desde date, p_hasta date, p_monto numeric, p_aportes numeric, p_nota text, p_ya_depositado boolean
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_nota   text := nullif(btrim(coalesce(p_nota, '')), '');
  v_w      public.trabajadores;
  v_previo public.oficina_pagos;
  v_cruce  public.oficina_pagos;
  v_diaria record;
  v_d      record;
  v_libre  numeric;
  v_aplica numeric;
  v_desc   numeric := 0;
  v_filas  jsonb := '[]'::jsonb;
  v_f      jsonb;
  v_ya     boolean := coalesce(p_ya_depositado, false);
  v_recibo integer;
  v_rxh    record;
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  -- El mismo envío que llega dos veces a la vez se atiende uno después del otro.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  v_recibo := public.oficina_dias_del_recibo(p_trabajador_id, p_desde, p_hasta);
  -- El reintento del mismo pago devuelve el que ya entró, sin duplicarlo. Con el
  -- mismo id y otros datos no es el mismo envío: decir que sí dejaba guardado el
  -- monto de antes. Lo que se escribió es lo guardado más lo que se le restó.
  select * into v_previo from public.oficina_pagos where id = p_id;
  if found then
    if v_previo.registrado_por is distinct from public.usuario_actual() then
      raise exception 'Ese pago ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_previo.anulado_en is not null then
      raise exception 'Ese pago ya se anuló: regístralo de nuevo si corresponde.' using errcode = 'check_violation';
    end if;
    if v_previo.trabajador_id = p_trabajador_id and v_previo.desde = p_desde and v_previo.hasta = p_hasta
       and v_previo.monto + coalesce((select sum(d.monto) from public.descuentos_del_pago d where d.oficina_pago_id = p_id), 0) = round(p_monto, 2)
       and v_previo.aportes = round(coalesce(p_aportes, 0), 2)
       and v_previo.nota is not distinct from v_nota
       and v_previo.como_se_paga = (case when v_ya then 'YA_DEPOSITADO' when v_recibo = p_hasta - p_desde + 1 then 'RECIBO' else 'TESORERIA' end) then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó y, si está mal, anúlalo.'
      using errcode = 'check_violation';
  end if;

  -- La llave de la planilla diaria, antes que la ficha y en el mismo orden que el
  -- recibo por honorarios: ni un descuento lo toman dos pagos a la vez, ni un día se
  -- paga por dos lados, ni los dos registros se quedan esperando uno al otro.
  perform pg_advisory_xact_lock(hashtextextended('planilla_diaria', 0));
  -- Bloquear la ficha: dos registros a la vez de la misma persona no se cruzan sin verse.
  select * into v_w from public.trabajadores where id = p_trabajador_id for update;
  if not found then raise exception 'Elige a la persona a quien se le pagó.' using errcode = 'check_violation'; end if;
  if v_w.planilla is distinct from 'ADMINISTRATIVA' then
    raise exception '% % es de planilla de taller: su costo entra por las horas que carga a cada unidad. Si es de la oficina, cámbiale la planilla en Personal.',
      v_w.nombres, v_w.apellidos using errcode = 'check_violation';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Pon desde qué día y hasta qué día paga: el último día no puede ir antes del primero.' using errcode = 'check_violation';
  end if;
  if p_desde < date '2020-01-01' or p_hasta - p_desde > 61 then
    raise exception 'Un pago cubre como mucho dos meses, desde 2020.' using errcode = 'check_violation';
  end if;
  if p_desde > v_hoy + 31 then
    raise exception 'El pago no puede empezar más de un mes adelante.' using errcode = 'check_violation';
  end if;
  -- Dentro del periodo de ahora, o entero dentro de uno anterior (si volvió a entrar).
  if not exists (select 1 from public.trabajador_periodos q
                  where q.trabajador_id = p_trabajador_id and (q.ingreso is null or p_desde >= q.ingreso) and p_hasta <= q.baja) then
    if v_w.fecha_ingreso is not null and p_desde < v_w.fecha_ingreso then
      raise exception '% % entró el %: el pago no puede empezar antes.', v_w.nombres, v_w.apellidos,
        to_char(v_w.fecha_ingreso, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
    if v_w.fecha_baja is not null and p_hasta > v_w.fecha_baja then
      raise exception '% % dejó de trabajar el %: el pago no puede pasar de ese día.', v_w.nombres, v_w.apellidos,
        to_char(v_w.fecha_baja, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 100000 then
    raise exception 'Escribe el sueldo de esos días, en soles, mayor que cero y hasta S/ 100 000.' using errcode = 'check_violation';
  end if;
  if coalesce(p_aportes, 0) < 0 or coalesce(p_aportes, 0) > 100000 then
    raise exception 'Los aportes van en soles, de cero a S/ 100 000.' using errcode = 'check_violation';
  end if;
  if v_nota is not null and char_length(v_nota) not between 2 and 200 then
    raise exception 'La nota va de 2 a 200 caracteres.' using errcode = 'check_violation';
  end if;
  -- Dos pagos del mismo día lo contarían dos veces en el costeo.
  select * into v_cruce from public.oficina_pagos p
   where p.trabajador_id = p_trabajador_id and p.anulado_en is null
     and p.desde <= p_hasta and p.hasta >= p_desde
   order by p.desde limit 1;
  if found then
    raise exception 'Ya hay un pago de % % del % al % que cruza esas fechas: corrige las fechas o anula ese pago.',
      v_w.nombres, v_w.apellidos, to_char(v_cruce.desde, 'DD/MM/YYYY'), to_char(v_cruce.hasta, 'DD/MM/YYYY')
      -- check_violation y no unique_violation: mensajeDeError cambia este último por un texto genérico.
      using errcode = 'check_violation';
  end if;
  -- Ni lo que ya le pagó la planilla diaria cuando era del taller.
  select p.numero, min(d.fecha) as desde, max(d.fecha) as hasta into v_diaria
    from public.planilla_diaria_detalle d
    join public.planilla_diaria_personas pp on pp.id = d.persona_id
    join public.planillas_diarias p on p.id = pp.planilla_id
   where d.trabajador_id = p_trabajador_id and p.anulado_en is null and d.concepto <> 'EXTRAS'
     and d.fecha between p_desde and p_hasta
   group by p.id, p.numero order by max(d.fecha) desc limit 1;
  if found then
    raise exception '% % ya cobra % en la planilla diaria %: el pago de la oficina no paga los mismos días. Regístralo sin ellos (en dos pagos, si quedan en medio) o, si esa planilla está mal, que se anule antes.',
      v_w.nombres, v_w.apellidos,
      case when v_diaria.desde = v_diaria.hasta then 'el ' || to_char(v_diaria.desde, 'DD/MM/YYYY')
           else 'días del ' || to_char(v_diaria.desde, 'DD/MM/YYYY') || ' al ' || to_char(v_diaria.hasta, 'DD/MM/YYYY') end,
      v_diaria.numero using errcode = 'check_violation';
  end if;
  -- Lo que ya paga su recibo por honorarios no se deposita también como sueldo: entero, queda solo
  -- para el costeo; una parte, se registra aparte. Se mira otra vez, ya con la llave del recibo.
  v_recibo := public.oficina_dias_del_recibo(p_trabajador_id, p_desde, p_hasta);
  if not v_ya and v_recibo between 1 and p_hasta - p_desde then
    raise exception 'A % % su recibo por honorarios ya le paga %: esos días van en otro pago, solo para el costeo. Registra los demás sin ellos (en dos pagos, si quedan en medio): los deposita Tesorería.',
      v_w.nombres, v_w.apellidos,
      (select string_agg(case when d.desde = d.hasta then 'el ' || public.caja_texto_fecha(d.desde)
                              else 'del ' || public.caja_texto_fecha(d.desde) || ' al ' || public.caja_texto_fecha(d.hasta) end, ' y ' order by d.desde)
         from (select greatest(x.periodo_desde, p_desde) as desde, least(x.periodo_hasta, p_hasta) as hasta from public.rxh_personal x
                where x.trabajador_id = p_trabajador_id and x.anulado_en is null and x.periodo_desde <= p_hasta and x.periodo_hasta >= p_desde) d)
      using errcode = 'check_violation';
  end if;
  -- Ni se da por depositado lo que paga un recibo ya cargado: Tesorería lo pagaría otra vez. Con la ficha
  -- marcada y sin recibo todavía sí se puede: es el sueldo de antes de que empezara a emitirlos.
  if v_ya then
    select x.numero, greatest(x.periodo_desde, p_desde) as desde, least(x.periodo_hasta, p_hasta) as hasta into v_rxh
      from public.rxh_personal x
     where x.trabajador_id = p_trabajador_id and x.anulado_en is null and x.periodo_desde <= p_hasta and x.periodo_hasta >= p_desde
     order by x.periodo_desde limit 1;
    if found then
      raise exception 'A % % su recibo por honorarios % le paga del % al %: esos días no van como ya depositados. Regístralos en otro pago, que va solo para el costeo; si de verdad se le depositó el sueldo, que se anule antes ese recibo.',
        v_w.nombres, v_w.apellidos, v_rxh.numero, public.caja_texto_fecha(v_rxh.desde), public.caja_texto_fecha(v_rxh.hasta) using errcode = 'check_violation';
    end if;
  end if;

  -- Lo que hay por restar o devolver hasta el último día que paga. Al que va solo para el costeo no se le resta
  -- nada, tampoco lo de antes de que emitiera recibos: nadie deposita ese pago, y la tardanza se daría por cobrada.
  -- Ni al que tiene la ficha marcada, aunque ya se le haya depositado: `descuentos_pendientes` lo deja fuera.
  v_libre := round(p_monto, 2);
  for v_d in
    select d.* from public.descuentos_pendientes(p_hasta) d
     where d.trabajador_id = p_trabajador_id and v_recibo = 0
     order by d.monto > 0, d.fecha, d.concepto
  loop
    v_aplica := v_d.monto;
    if v_aplica > 0 then v_aplica := least(v_aplica, v_libre); end if;
    continue when v_aplica = 0;
    v_libre := v_libre - v_aplica;
    v_desc := v_desc + v_aplica;
    v_filas := v_filas || jsonb_build_object(
      'concepto', v_d.concepto, 'fecha', v_d.fecha, 'tardanzas', v_d.tardanzas, 'porcentaje', v_d.porcentaje,
      'base', v_d.base, 'monto', v_aplica, 'detalle', v_d.detalle,
      'regla_cada', v_d.regla_cada, 'regla_porcentaje', v_d.regla_porcentaje,
      'horas', case when v_d.horas is not null then round(v_d.horas * v_aplica / v_d.monto, 2) end);
  end loop;

  insert into public.oficina_pagos (id, trabajador_id, desde, hasta, monto, aportes, nota, como_se_paga)
  values (p_id, p_trabajador_id, p_desde, p_hasta, round(p_monto, 2) - v_desc, round(coalesce(p_aportes, 0), 2), v_nota,
          case when v_ya then 'YA_DEPOSITADO' when v_recibo > 0 then 'RECIBO' else 'TESORERIA' end);
  for v_f in select e from jsonb_array_elements(v_filas) e loop
    insert into public.descuentos_del_pago (trabajador_id, concepto, fecha, horas, tardanzas, porcentaje, base, monto, detalle,
                                            oficina_pago_id, regla_cada, regla_porcentaje)
    values (p_trabajador_id, v_f->>'concepto', (v_f->>'fecha')::date, (v_f->>'horas')::numeric, (v_f->>'tardanzas')::smallint,
            (v_f->>'porcentaje')::numeric, (v_f->>'base')::numeric, (v_f->>'monto')::numeric, left(v_f->>'detalle', 300), p_id,
            (v_f->>'regla_cada')::smallint, (v_f->>'regla_porcentaje')::numeric);
  end loop;
  return p_id;
end;
$$;
revoke all on function public.rrhh_registrar_pago_oficina(uuid, uuid, date, date, numeric, numeric, text, boolean) from public, anon;
grant execute on function public.rrhh_registrar_pago_oficina(uuid, uuid, date, date, numeric, numeric, text, boolean) to authenticated;
-- La de antes, para la pestaña abierta desde antes del cambio: lo paga Tesorería.
create or replace function public.rrhh_registrar_pago_oficina(
  p_id uuid, p_trabajador_id uuid, p_desde date, p_hasta date, p_monto numeric, p_aportes numeric, p_nota text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
begin
  return public.rrhh_registrar_pago_oficina(p_id, p_trabajador_id, p_desde, p_hasta, p_monto, p_aportes, p_nota, false);
end;
$$;

-- 1c. El depósito -------------------------------------------------------------------------------------------------
create table if not exists public.oficina_pagos_tesoreria (
  id                uuid primary key default gen_random_uuid(),
  pago_id           uuid not null references public.oficina_pagos(id) on delete restrict,
  fecha_pago        date not null,
  -- Lo que se depositó: el sueldo menos lo que se le retuvo a la persona.
  monto             numeric(12, 2) not null,
  operacion         text,
  registrado_por    uuid not null default public.usuario_actual() references public.usuarios(id) on delete restrict,
  anulado_por       uuid references public.usuarios(id) on delete restrict,
  anulado_en        timestamptz,
  motivo_anulacion  text,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint ck_oficina_pago_tesoreria check (
    monto > 0 and monto <= 100000
    and (operacion is null or char_length(btrim(operacion)) between 1 and 60)),
  constraint ck_oficina_pago_tesoreria_anulado check (
    (anulado_en is null and anulado_por is null and motivo_anulacion is null)
    or (anulado_en is not null and anulado_por is not null
        and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 300))
);
comment on table public.oficina_pagos_tesoreria is
  'El depósito de un sueldo de la oficina, que registra Tesorería: su día, su importe y su operación; la cuenta está en su movimiento de la caja (`PAGO_OFICINA`). Uno vigente por sueldo. No se borra: se anula. No va a audit_log: dice cuánto cobra una persona. Migración 20270124100000.';
-- (b) Los pagos de un sueldo, también los anulados; sirve a la llave.
create index if not exists ix_oficina_pagos_tesoreria_pago on public.oficina_pagos_tesoreria (pago_id);
create unique index if not exists uq_oficina_pago_tesoreria_vigente
  on public.oficina_pagos_tesoreria (pago_id) where anulado_en is null;
select public.activar_timestamps('oficina_pagos_tesoreria');
select public.activar_registro_de_prueba('oficina_pagos_tesoreria');

-- 2. Quién la ve: RR. HH., quien paga y el administrador, que mira --------------------------------------------
alter table public.oficina_pagos_tesoreria enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'oficina_pagos_tesoreria'
                                             and policyname = 'ver_oficina_pagos_tesoreria') then
    create policy ver_oficina_pagos_tesoreria on public.oficina_pagos_tesoreria for select to authenticated
      using ((select public.es_admin()) or (select public.tiene_permiso('rrhh.personal'))
             or (select public.tiene_permiso('tesoreria.registrar_pagos')));
  end if;
end $$;
-- Se escribe solo por las funciones de abajo.
revoke all on public.oficina_pagos_tesoreria from public, anon, authenticated;
grant select on public.oficina_pagos_tesoreria to authenticated;

-- 3. Lo que no se borra ni se corrige por debajo ----------------------------------------------------------------
create or replace function public.fn_oficina_pago_tesoreria_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_cambian constant text[] := array['anulado_por', 'anulado_en', 'motivo_anulacion', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un pago no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulado_en is not null then
    raise exception 'Ese pago está anulado: queda como evidencia.' using errcode = 'check_violation';
  end if;
  if (to_jsonb(new) - v_cambian) is distinct from (to_jsonb(old) - v_cambian) then
    raise exception 'Lo que dice un pago no se corrige: anúlalo con su motivo y regístralo de nuevo.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_oficina_pago_tesoreria_guardia() from public, anon, authenticated;
create or replace trigger trg_oficina_pago_tesoreria_guardia
  before update or delete on public.oficina_pagos_tesoreria
  for each row execute function public.fn_oficina_pago_tesoreria_guardia();

-- El sueldo que Tesorería ya depositó no se anula por debajo de su pago.
create or replace function public.fn_oficina_pago_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un pago de la oficina no se borra: se anula, con motivo.' using errcode = 'check_violation';
  end if;
  if old.anulado_en is not null then
    raise exception 'Ese pago ya está anulado: queda como estaba.' using errcode = 'check_violation';
  end if;
  if new.anulado_en is not null
     and exists (select 1 from public.oficina_pagos_tesoreria t where t.pago_id = old.id and t.anulado_en is null) then
    raise exception 'Tesorería ya pagó este sueldo: pídele que anule su pago, con su motivo, y después se anula aquí.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Desde el otro lado: un recibo por honorarios no paga los días de un sueldo que ya
-- se depositó o que va a depositar Tesorería. Lo carga RR. HH. o Contabilidad, y el
-- registro del recibo ya toma la llave que toma el del sueldo.
create or replace function public.fn_rxh_personal_sin_sueldo_de_la_oficina()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_sueldo public.oficina_pagos;
  v_pagado date;
begin
  select o.* into v_sueldo from public.oficina_pagos o
   where o.trabajador_id = new.trabajador_id and o.anulado_en is null and o.como_se_paga in ('TESORERIA', 'YA_DEPOSITADO') and o.monto > 0
     and o.desde <= new.periodo_hasta and o.hasta >= new.periodo_desde
   order by o.desde limit 1;
  if not found then return new; end if;
  if v_sueldo.como_se_paga = 'YA_DEPOSITADO' then
    raise exception 'Su sueldo del % al % ya se le depositó, según lo que registró Recursos Humanos en un pago de la oficina: el recibo no paga los mismos días. Pon un periodo que no los incluya o, si no se depositó, que Recursos Humanos anule antes ese pago.',
      public.caja_texto_fecha(v_sueldo.desde), public.caja_texto_fecha(v_sueldo.hasta) using errcode = 'check_violation';
  end if;
  select t.fecha_pago into v_pagado from public.oficina_pagos_tesoreria t where t.pago_id = v_sueldo.id and t.anulado_en is null;
  if v_pagado is not null then
    raise exception 'Tesorería ya le depositó el % su sueldo del % al %, en un pago de la oficina: el recibo no paga los mismos días. Pon un periodo que no los incluya o, si ese depósito estuvo mal, que Tesorería lo anule antes.',
      public.caja_texto_fecha(v_pagado), public.caja_texto_fecha(v_sueldo.desde), public.caja_texto_fecha(v_sueldo.hasta) using errcode = 'check_violation';
  end if;
  raise exception 'Su sueldo del % al % espera que Tesorería lo deposite, en un pago de la oficina: el recibo no paga los mismos días. Pon un periodo que no los incluya o que Recursos Humanos anule antes ese pago; con el recibo cargado se registra de nuevo, solo para el costeo.',
    public.caja_texto_fecha(v_sueldo.desde), public.caja_texto_fecha(v_sueldo.hasta) using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_rxh_personal_sin_sueldo_de_la_oficina() from public, anon, authenticated;
create or replace trigger trg_rxh_personal_sin_sueldo_de_la_oficina
  before insert on public.rxh_personal
  for each row execute function public.fn_rxh_personal_sin_sueldo_de_la_oficina();

-- 4. El origen nuevo en la caja --------------------------------------------------------------------------------------
-- La lista de la 20270104300000, con uno más.
alter table public.movimientos_caja drop constraint if exists ck_movimiento_caja_origen;
alter table public.movimientos_caja add constraint ck_movimiento_caja_origen check (
  origen in ('MANUAL', 'TRANSFERENCIA', 'PAGO_ADQUISICION', 'PAGO_ORDEN_SERVICIO', 'PAGO_ORDEN_COMPRA',
             'PAGO_RECIBO_HONORARIOS', 'PAGO_PLANILLA_DIARIA', 'COBRO_FACTURA_VENTA', 'DEVOLUCION_ORDEN_COMPRA',
             'REEMBOLSO_NOTA_CREDITO', 'PAGO_PARTE_BOLETA', 'PAGO_RXH_PERSONAL', 'PAGO_TRIBUTO',
             'GASTO_DEL_MES', 'PAGO_ACTIVO', 'COBRO_VENTA_ACTIVO', 'PAGO_OFICINA')
  and ((origen = 'MANUAL') = (origen_id is null))
);

create or replace function public.caja_origen_en_palabras(p_origen text)
returns text language sql immutable set search_path to 'public' as $$
  select case p_origen
    when 'PAGO_ADQUISICION' then 'pago de una factura de compra'
    when 'PAGO_ORDEN_SERVICIO' then 'pago de una orden de servicio'
    when 'PAGO_ORDEN_COMPRA' then 'pago de una OC con boleta'
    when 'PAGO_PARTE_BOLETA' then 'pago de la boleta de una parte de una OC'
    when 'PAGO_RECIBO_HONORARIOS' then 'pago de un recibo por honorarios'
    when 'PAGO_RXH_PERSONAL' then 'pago del recibo por honorarios de una persona de la casa'
    when 'PAGO_TRIBUTO' then 'pago de una orden de tributos'
    when 'PAGO_PLANILLA_DIARIA' then 'pago de la planilla diaria'
    when 'PAGO_OFICINA' then 'pago de un sueldo de la oficina'
    when 'GASTO_DEL_MES' then 'pago de un gasto del mes'
    when 'PAGO_ACTIVO' then 'pago de un activo de la empresa'
    when 'COBRO_VENTA_ACTIVO' then 'cobro de la venta de un activo'
    when 'DEVOLUCION_ORDEN_COMPRA' then 'devolución del proveedor de una OC con boleta'
    when 'REEMBOLSO_NOTA_CREDITO' then 'devolución del proveedor por una nota de crédito'
    when 'COBRO_FACTURA_VENTA' then 'cobro de una factura de venta'
    else 'movimiento del sistema' end;
$$;

-- 5. A Tesorería le llega el sueldo por pagar ---------------------------------------------------------------------------
-- El que los descuentos dejaron en cero y el que ya se depositó no se pagan, y no
-- avisan. Si RR. HH. anula el que esperaba, Tesorería se entera: quien ya leyó el
-- primer aviso lo podía depositar igual. Un aviso que falla no tumba el registro.
create or replace function public.fn_oficina_pago_avisa_a_tesoreria()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.como_se_paga is distinct from 'TESORERIA' or new.monto <= 0 then return null; end if;
  begin
    if tg_op = 'INSERT' then
      if new.anulado_en is not null then return null; end if;
      perform public.notificar_a_permiso('tesoreria.registrar_pagos',
        'Sueldo de la oficina por pagar: ' || public.rxh_nombre_de(new.trabajador_id),
        'Del ' || public.caja_texto_fecha(new.desde) || ' al ' || public.caja_texto_fecha(new.hasta)
          || ' · Lo registró Recursos Humanos: pon de qué cuenta salió, qué día y cuánto se depositó.',
        '/tesoreria/sueldos-oficina', 'oficina_pagos', new.id, public.usuario_actual());
    elsif new.anulado_en is not null and old.anulado_en is null then
      -- Sin pagarse: ya no hay qué pagar, ni para RR. HH. lo de un pago anterior anulado.
      perform public.oficina_pago_ya_no_espera(new.id), public.oficina_pago_ya_no_dice(new.id);
      perform public.notificar_a_permiso('tesoreria.registrar_pagos',
        'Sueldo de la oficina anulado: ' || public.rxh_nombre_de(new.trabajador_id),
        'Del ' || public.caja_texto_fecha(new.desde) || ' al ' || public.caja_texto_fecha(new.hasta)
          || ' · Ya no se paga. Recursos Humanos: ' || public.resumen_para_aviso(new.motivo_anulacion),
        '/tesoreria/sueldos-oficina', 'oficina_pagos', new.id, public.usuario_actual());
    end if;
  exception when others then
    raise warning 'No se pudo avisar del sueldo %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- El aviso que pide pagar se da por leído, para todos los que lo recibieron, cuando
-- ya no hay qué pagar. No se borra. El que otra transacción está marcando ahora
-- mismo se deja pasar, como `cerrar_avisos_cumplidos` (20270115500000).
create or replace function public.oficina_pago_ya_no_espera(p_pago uuid)
returns void language sql security definer set search_path to 'public' as $$
  update public.notificaciones n set leida_en = now()
    from (select x.id from public.notificaciones x
           where x.origen_tabla = 'oficina_pagos' and x.origen_id = p_pago and x.leida_en is null
             and x.titulo like 'Sueldo de la oficina por pagar: %'
             for update skip locked) y
   where n.id = y.id;
$$;
-- Lo que RR. HH. leyó del pago deja de ser cierto con el siguiente: pagado, anulado
-- y vuelto a pagar dejaba tres sin leer, y uno decía que seguía por pagar.
create or replace function public.oficina_pago_ya_no_dice(p_pago uuid)
returns void language sql security definer set search_path to 'public' as $$
  update public.notificaciones n set leida_en = now()
    from (select x.id from public.notificaciones x
           where x.origen_tabla = 'oficina_pagos' and x.origen_id = p_pago and x.leida_en is null
             and (x.titulo like 'Sueldo de la oficina pagado: %' or x.titulo like 'Pago anulado: sueldo de %')
             for update skip locked) y
   where n.id = y.id;
$$;
revoke all on function public.oficina_pago_ya_no_dice(uuid) from public, anon, authenticated;
revoke all on function public.oficina_pago_ya_no_espera(uuid) from public, anon, authenticated;
revoke all on function public.fn_oficina_pago_avisa_a_tesoreria() from public, anon, authenticated;
create or replace trigger trg_oficina_pago_avisa_a_tesoreria
  after insert or update on public.oficina_pagos
  for each row execute function public.fn_oficina_pago_avisa_a_tesoreria();

-- 6. Lo que Tesorería tiene por pagar y lo que pagó ------------------------------------------------------------------------
-- La tabla del sueldo la lee solo RR. HH.: trae sus aportes, su nota y lo de antes.
-- A Tesorería se le da lo que necesita para depositar, y la cuenta de la persona
-- solo mientras está por pagar (como `rxh_personal_cuentas_por_pagar`), sin el
-- atajo del administrador, que ve la lista sin las cuentas.
create or replace function public.tesoreria_sueldos_de_la_oficina()
returns table (id uuid, nombre text, cargo text, desde date, hasta date, monto numeric, registrado_en timestamptz,
               pagado boolean, banco text, tipo_cuenta text, numero_cuenta text, cci text)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
declare
  v_paga boolean := public.tiene_permiso('tesoreria.registrar_pagos');
begin
  if not (v_paga or public.es_admin()) then
    raise exception 'No tienes permiso para ver los sueldos de la oficina por pagar.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select o.id, public.rxh_nombre_de(o.trabajador_id), t.cargo::text, o.desde, o.hasta, o.monto, o.creado_en,
           p.id is not null, c.banco, c.tipo_cuenta, c.numero_cuenta, c.cci
      from public.oficina_pagos o
      join public.trabajadores t on t.id = o.trabajador_id
      left join public.oficina_pagos_tesoreria p on p.pago_id = o.id and p.anulado_en is null
      left join public.trabajador_cuentas c on c.trabajador_id = o.trabajador_id and p.id is null and v_paga
     where o.como_se_paga = 'TESORERIA' and o.anulado_en is null and o.monto > 0
     -- Los por pagar primero: la API corta en mil filas, y lo que espera no se puede quedar fuera.
     order by (p.id is not null), o.hasta desc, o.id;
end;
$$;
revoke all on function public.tesoreria_sueldos_de_la_oficina() from public, anon;
grant execute on function public.tesoreria_sueldos_de_la_oficina() to authenticated;

-- Cuántos esperan: la cuenta del menú y de «Te toca», que se pide en cada pantalla.
create or replace function public.tesoreria_sueldos_por_pagar()
returns integer language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.tiene_permiso('tesoreria.registrar_pagos') then return 0; end if;
  return (select count(*)::integer from public.oficina_pagos o
           where o.como_se_paga = 'TESORERIA' and o.anulado_en is null and o.monto > 0
             and not exists (select 1 from public.oficina_pagos_tesoreria p where p.pago_id = o.id and p.anulado_en is null));
end;
$$;
revoke all on function public.tesoreria_sueldos_por_pagar() from public, anon;
grant execute on function public.tesoreria_sueldos_por_pagar() to authenticated;

-- 7. Tesorería lo paga -------------------------------------------------------------------------------------------------------
create or replace function public.tesoreria_pagar_sueldo_oficina(
  p_id uuid, p_pago_id uuid, p_fecha_pago date, p_monto numeric, p_operacion text, p_caja uuid, p_monto_cuenta numeric
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_sueldo public.oficina_pagos%rowtype;
  v_ya     public.oficina_pagos_tesoreria%rowtype;
  v_op     text := nullif(btrim(coalesce(p_operacion, '')), '');
begin
  perform public.exigir_permiso_del_puesto('tesoreria.registrar_pagos');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  -- El mismo envío repetido: el mismo id, de la misma persona y con lo mismo.
  select * into v_ya from public.oficina_pagos_tesoreria where id = p_id;
  if found then
    if v_ya.registrado_por is distinct from v_yo then
      raise exception 'Ese pago ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_ya.anulado_en is not null then
      raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste, y después se anuló: recarga la pantalla para ver cómo quedó.'
        using errcode = 'check_violation';
    end if;
    if v_ya.pago_id = p_pago_id and v_ya.fecha_pago = p_fecha_pago and v_ya.monto = p_monto
       and v_ya.operacion is not distinct from v_op
       and public.caja_es_la_misma('PAGO_OFICINA', p_id, p_caja, p_monto, 'PEN', p_monto_cuenta) then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;

  -- El sueldo primero: si RR. HH. lo está anulando en otra pantalla, esto espera y lo ve.
  select * into v_sueldo from public.oficina_pagos where id = p_pago_id for update;
  if not found then
    raise exception 'Ese sueldo no existe: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_sueldo.anulado_en is not null then
    raise exception 'Recursos Humanos anuló este sueldo: no se paga. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_sueldo.como_se_paga is distinct from 'TESORERIA' then
    raise exception 'Este sueldo ya se depositó antes, o lo paga su recibo por honorarios, según lo que registró Recursos Humanos: no se paga otra vez.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.oficina_pagos_tesoreria where pago_id = p_pago_id and anulado_en is null) then
    raise exception 'Este sueldo ya está pagado. Si el pago salió mal, anúlalo y regístralo de nuevo.' using errcode = 'check_violation';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy then
    raise exception 'Elige el día en que se depositó: no puede ser después de hoy.' using errcode = 'check_violation';
  end if;
  if p_fecha_pago < v_sueldo.desde - 31 then
    raise exception 'Este sueldo paga desde el %: el depósito no puede ser de más de un mes antes. Revisa el día.',
      public.caja_texto_fecha(v_sueldo.desde) using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto <> round(p_monto, 2) then
    raise exception 'Escribe cuánto se depositó, en soles, mayor que cero y con hasta dos decimales.' using errcode = 'check_violation';
  end if;
  if p_monto > v_sueldo.monto then
    raise exception 'El sueldo de esos días es de %: no se deposita más. Si le toca más, Recursos Humanos anula este registro y lo hace de nuevo.',
      public.caja_texto_monto(v_sueldo.monto, 'PEN') using errcode = 'check_violation';
  end if;
  if v_op is not null and char_length(v_op) > 60 then
    raise exception 'El número de operación pasa de 60 caracteres.' using errcode = 'check_violation';
  end if;

  insert into public.oficina_pagos_tesoreria (id, pago_id, fecha_pago, monto, operacion, registrado_por)
  values (p_id, p_pago_id, p_fecha_pago, p_monto, v_op, v_yo);

  -- Sin el nombre: Gerencia consulta la caja, y cuánto gana cada persona de la oficina lo lee solo RR. HH.
  perform public.caja_mover_por_pago('PAGO_OFICINA', p_id, 'EGRESO', p_caja, p_fecha_pago, p_monto, 'PEN', p_monto_cuenta,
    'Pago de un sueldo de la oficina, del ' || public.caja_texto_fecha(v_sueldo.desde) || ' al ' || public.caja_texto_fecha(v_sueldo.hasta),
    null, v_op);

  -- El depósito ya se hizo: un aviso que falla no lo deja sin registrar.
  begin
    perform public.oficina_pago_ya_no_espera(p_pago_id), public.oficina_pago_ya_no_dice(p_pago_id);
    perform public.notificar_a_permiso('rrhh.personal', 'Sueldo de la oficina pagado: ' || public.rxh_nombre_de(v_sueldo.trabajador_id),
      'Del ' || public.caja_texto_fecha(v_sueldo.desde) || ' al ' || public.caja_texto_fecha(v_sueldo.hasta)
        || ' · Tesorería lo depositó el ' || public.caja_texto_fecha(p_fecha_pago) || '.',
      '/rrhh/pagos-oficina?mes=' || to_char(v_sueldo.hasta, 'YYYY-MM'), 'oficina_pagos', p_pago_id, v_yo);
  exception when others then
    raise warning 'No se pudo avisar del pago %: %', p_id, sqlerrm;
  end;
  return p_id;
end;
$$;
revoke all on function public.tesoreria_pagar_sueldo_oficina(uuid, uuid, date, numeric, text, uuid, numeric) from public, anon;
grant execute on function public.tesoreria_pagar_sueldo_oficina(uuid, uuid, date, numeric, text, uuid, numeric) to authenticated;

create or replace function public.tesoreria_anular_pago_sueldo_oficina(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_pago   public.oficina_pagos_tesoreria%rowtype;
  v_sueldo public.oficina_pagos%rowtype;
begin
  perform public.exigir_permiso_del_puesto('tesoreria.registrar_pagos');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 300 then
    raise exception 'Cuenta por qué se anula, en 10 a 300 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_pago from public.oficina_pagos_tesoreria where id = p_id for update;
  if not found then raise exception 'Ese pago no existe: vuelve a cargar la pantalla.' using errcode = 'check_violation'; end if;
  if v_pago.anulado_en is not null then return p_id; end if;
  -- El motivo queda en el pago: el de la caja lo lee Gerencia, y puede decir de quién es el sueldo.
  perform public.caja_anular_por_pago('PAGO_OFICINA', p_id, 'Se anuló su pago en Sueldos de la oficina.', 'pago');
  update public.oficina_pagos_tesoreria
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  select * into v_sueldo from public.oficina_pagos where id = v_pago.pago_id;
  begin
    perform public.oficina_pago_ya_no_dice(v_sueldo.id);
    perform public.notificar_a_permiso('rrhh.personal', 'Pago anulado: sueldo de ' || public.rxh_nombre_de(v_sueldo.trabajador_id),
      'Del ' || public.caja_texto_fecha(v_sueldo.desde) || ' al ' || public.caja_texto_fecha(v_sueldo.hasta)
        || ' · Tesorería anuló su pago y el sueldo vuelve a quedar por pagar. Motivo: ' || public.resumen_para_aviso(p_motivo),
      '/rrhh/pagos-oficina?mes=' || to_char(v_sueldo.hasta, 'YYYY-MM'), 'oficina_pagos', v_sueldo.id, public.usuario_actual());
  exception when others then
    raise warning 'No se pudo avisar de la anulación del pago %: %', p_id, sqlerrm;
  end;
  return p_id;
end;
$$;
revoke all on function public.tesoreria_anular_pago_sueldo_oficina(uuid, text) from public, anon;
grant execute on function public.tesoreria_anular_pago_sueldo_oficina(uuid, text) to authenticated;
