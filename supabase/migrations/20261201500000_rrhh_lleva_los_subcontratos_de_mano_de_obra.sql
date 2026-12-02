-- =============================================================================
-- RR. HH. LLEVA LOS SUBCONTRATOS DE MANO DE OBRA; ADMINISTRACIÓN, LOS DEMÁS TERCEROS
-- -----------------------------------------------------------------------------
-- DKS lo pidió el 2026-12-01: «cámbialo a Recursos Humanos, pero ahora es un
-- subcontrato especial, de mano de obra, para la gestión de producción» (los
-- soldadores y los demás oficios que el taller contrata por fuera para un
-- código interno). Eligió el reparto «RR. HH. mano de obra; Administración el
-- resto» y aprobó las cuatro recomendaciones del plan:
--   1. El recibo por honorarios de mano de obra lo sube RR. HH.; Tesorería lo
--      paga igual que hoy (subcontratos.pagar no cambia).
--   2. Administración, Gerencia y Contabilidad consultan los de mano de obra
--      (ya ven todos, por subcontratos.gestionar / subcontratos.ver); no los
--      registran.
--   3. La planilla «Subcontratos» de RR. HH. queda como registro.
--   4. Los subcontratos ya registrados quedan como «otro»: no se reclasifican solos.
--      Quien lleva a un subcontratista lo puede pasar a la otra oficina, a mano y con
--      su motivo (pasar_subcontratista_de_tipo): él y sus subcontratos vigentes.
--
-- Lo que ya existía y NO cambia: el subcontrato lleva su código interno y su
-- área; el supervisor del área lo ve sin montos y reporta su avance en el
-- reporte diario; cada recibo suma al costo del código; Tesorería paga.
--
-- Lo que cambia, en la base:
--   * Cada subcontratista y cada subcontrato lleva un TIPO: 'OTRO' (todo lo
--     que ya hay) o 'MANO_OBRA'. El tipo lo fija quien lo registra; solo cambia por
--     pasar_subcontratista_de_tipo, con motivo.
--   * Permiso nuevo `subcontratos.mano_obra` (RR. HH.). Quien lo tiene da de
--     alta al subcontratista de mano de obra, registra, corrige, termina y
--     anula SOLO los subcontratos de mano de obra, sube sus recibos y su
--     contrato. Quien tiene `subcontratos.gestionar` (Administración) hace lo
--     mismo SOLO con los de tipo «otro». Un subcontrato solo acepta a un
--     subcontratista de su mismo tipo.
--   * RR. HH. lee solo lo de mano de obra: el subcontratista, el subcontrato,
--     sus recibos, sus pagos, su contrato y los archivos. Lo de Administración
--     no lo ve.
--
-- EL PERMISO QUE EXIGE LA ACCIÓN Y EL QUE ACEPTA LA POLÍTICA CALZAN. Las tablas
-- se escriben solo por funciones (sin grant de escritura), y cada función exige
-- el permiso del TIPO del subcontrato que toca. Quien no lo tiene recibe el
-- error de permiso, no un «listo» sin efecto.
--
-- Nada se borra ni se reemplaza por otra firma: las funciones de Administración
-- conservan su firma y ahora llaman a una interna que lleva el tipo.
-- =============================================================================

-- 0. Antes de reemplazar nada --------------------------------------------------------------
-- Esta migración vuelve a definir funciones que ya existen. Se mira que cada una sea la
-- que el repositorio conoce (su texto antes o después de este cambio, sin los `\r` de un
-- pegado desde Windows). Si alguna se cambió a mano en la base, se detiene en vez de
-- pisar ese cambio sin que nadie lo vea.
do $$
declare
  conocidas constant jsonb := '{
    "adjuntar_contrato_subcontrato(uuid,uuid,text,text)": ["bfbf4f75c39dc77802c42298736b8b15", "20e027c68d7546807e8e9dbb61e66e29"],
    "anular_pago_recibo_honorarios(uuid,text)": ["6f7ced3520ba0fe873b3daa1fd2ca52f", "ba5a0cdb2891587d57e0258fe2ce2b41"],
    "anular_recibo_honorarios(uuid,text)": ["5447b37572d4e37ed7d0a08523fc1a88", "fa834844fd44d651fd74e9bebd4c6fc0"],
    "anular_subcontrato(uuid,text)": ["eeb08ef75a60813a0f3c397450265792", "4b9d645809094d437f329a0a2938ea00"],
    "cambiar_estado_subcontrato(uuid,text)": ["7eab847403f7101b6bbd1b2ee9d576e2", "75dd33c13c1947e6aae1e9764c7b8945"],
    "corregir_subcontrato(uuid,text,text,numeric,date,date,text)": ["bb5f5b363ca21325e7b1dcc0ce0b6624", "e7da1bf805440f5a18e9fd29fcfbbae1"],
    "fn_subcontrato_guardia()": ["aed10aaf23de85231bf0ea85d053c95d", "14cbb0c0fd14f1caf63ea18b84a9435a"],
    "guardar_subcontratista(uuid,text,text,text,text,text,text,boolean)": ["46f7fdbcfdd1d668f1605e0d91898b45", "15c55499b918ccf561684006edfaccb9"],
    "registrar_pago_recibo_honorarios(uuid,uuid,date,text,text,uuid,numeric)": ["e8c051e3408b46dfed90657bdc376ad8", "d3efeefa2160333510673dc6b310b201"],
    "registrar_recibo_honorarios(uuid,uuid,text,date,text,numeric,boolean,text)": ["4610aa9540281a7c903f02a47c652489", "8293384d5d755ebd33776e3bac2c6f97"],
    "registrar_subcontrato(uuid,uuid,text,text,text,numeric,date,date,text)": ["da2f9df149963d09e28c2c933ec4241e", "4143d82701b2b342b8c693561e8de528"],
    "subcontratos_codigos_internos()": ["c62b74d06eac8273c4dacd59e444b8df", "c8e14a3c31fef98ed373ef1f50eef2d7"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. El permiso, con su rol ---------------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('subcontratos.mano_obra', 'Recursos Humanos',
   'Llevar los subcontratos de mano de obra (soldadores y demás oficios): el padrón, el subcontrato por código interno, sus recibos por honorarios y su contrato; ver solo lo de mano de obra')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'subcontratos.mano_obra' from public.roles r where r.codigo = 'RECURSOS_HUMANOS'
on conflict do nothing;

-- 2. El tipo ------------------------------------------------------------------------------
-- Con valor por omisión 'OTRO': todo lo que ya existe queda como estaba.
alter table public.subcontratistas add column if not exists tipo text not null default 'OTRO';
alter table public.subcontratos    add column if not exists tipo text not null default 'OTRO';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ck_subcontratista_tipo') then
    alter table public.subcontratistas add constraint ck_subcontratista_tipo check (tipo in ('OTRO', 'MANO_OBRA'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ck_subcontrato_tipo') then
    alter table public.subcontratos add constraint ck_subcontrato_tipo check (tipo in ('OTRO', 'MANO_OBRA'));
  end if;
end $$;
comment on column public.subcontratistas.tipo is
  'MANO_OBRA: lo lleva Recursos Humanos (soldadores y demás oficios para producción). OTRO: lo lleva Administración. Lo fija quien lo da de alta; solo cambia con pasar_subcontratista_de_tipo, que lo pasa de una oficina a la otra con su motivo.';
comment on column public.subcontratos.tipo is
  'MANO_OBRA: lo lleva Recursos Humanos. OTRO: lo lleva Administración. Es el del subcontratista: solo cambia junto con el suyo (pasar_subcontratista_de_tipo).';

-- El tipo del subcontratista y el del subcontrato cambian solo por
-- pasar_subcontratista_de_tipo (la sección 9), que levanta esta puerta dentro de
-- su propia transacción. El del subcontrato lo vigila la guarda de abajo.
create or replace function public.fn_subcontratista_tipo_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.tipo is distinct from old.tipo and coalesce(current_setting('metalwork.pasando_tipo', true), '') <> 'si' then
    raise exception 'El tipo del subcontratista no cambia así: pásalo con «Pasar a …» y su motivo (es de %).',
      case when old.tipo = 'MANO_OBRA' then 'mano de obra (Recursos Humanos)' else 'Administración' end
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_subcontratista_tipo_guardia() from public, anon, authenticated;
create or replace trigger trg_subcontratista_tipo_guardia
  before update on public.subcontratistas
  for each row execute function public.fn_subcontratista_tipo_guardia();

create or replace function public.fn_subcontrato_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un subcontrato no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.estado = 'ANULADO' then
    raise exception 'El subcontrato % está anulado: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  if row(new.numero, new.subcontratista_id, new.moneda,
         case when coalesce(current_setting('metalwork.pasando_tipo', true), '') = 'si' then old.tipo else new.tipo end, new.creado_por, new.creado_en)
     is distinct from row(old.numero, old.subcontratista_id, old.moneda, old.tipo, old.creado_por, old.creado_en) then
    raise exception 'El número, el subcontratista, la moneda y el tipo del subcontrato % no cambian: anúlalo y registra otro.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_subcontrato_guardia() from public, anon, authenticated;

-- 3. Quién ve y quién gestiona cada tipo ---------------------------------------------------
-- puede_ver_subcontratos() sigue siendo «ve todos» (Administración, Tesorería,
-- Gerencia, Contabilidad). RR. HH. ve solo los de mano de obra: lo dicen estas
-- funciones, que las políticas llaman después de la anterior para que Postgres
-- la saque una vez (no depende de la fila).
create or replace function public.puede_ver_subcontrato_de_mano_obra(p_subcontrato uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.tiene_permiso('subcontratos.mano_obra')
     and exists (select 1 from public.subcontratos s where s.id = p_subcontrato and s.tipo = 'MANO_OBRA');
$$;
revoke all on function public.puede_ver_subcontrato_de_mano_obra(uuid) from public, anon;
grant execute on function public.puede_ver_subcontrato_de_mano_obra(uuid) to authenticated;

create or replace function public.puede_ver_recibo_de_mano_obra(p_recibo uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.tiene_permiso('subcontratos.mano_obra')
     and exists (select 1 from public.recibos_honorarios r join public.subcontratos s on s.id = r.subcontrato_id
                  where r.id = p_recibo and s.tipo = 'MANO_OBRA');
$$;
revoke all on function public.puede_ver_recibo_de_mano_obra(uuid) from public, anon;
grant execute on function public.puede_ver_recibo_de_mano_obra(uuid) to authenticated;

-- El permiso que pide gestionar un subcontrato de ese tipo.
create or replace function public.exigir_gestion_de_subcontrato(p_tipo text)
returns void language plpgsql stable security definer set search_path to 'public' as $$
begin
  if coalesce(p_tipo, 'OTRO') = 'MANO_OBRA' then
    perform public.exigir_permiso('subcontratos.mano_obra');
  else
    perform public.exigir_permiso('subcontratos.gestionar');
  end if;
end;
$$;
revoke all on function public.exigir_gestion_de_subcontrato(text) from public, anon, authenticated;

-- Lo mismo, según el tipo del subcontrato que se toca. Si no existe, deja pasar a
-- quien gestiona alguno de los dos tipos y la función dirá «no existe»; a quien
-- no gestiona ninguno lo detiene aquí, como antes.
create or replace function public.exigir_gestion_del_subcontrato(p_subcontrato uuid)
returns void language plpgsql stable security definer set search_path to 'public' as $$
declare v_tipo text;
begin
  select s.tipo into v_tipo from public.subcontratos s where s.id = p_subcontrato;
  if not found then
    if public.usuario_actual() is not null
       and not (public.es_admin() or public.tiene_permiso('subcontratos.gestionar') or public.tiene_permiso('subcontratos.mano_obra')) then
      perform public.exigir_permiso('subcontratos.gestionar');
    end if;
    return;
  end if;
  perform public.exigir_gestion_de_subcontrato(v_tipo);
end;
$$;
revoke all on function public.exigir_gestion_del_subcontrato(uuid) from public, anon, authenticated;

-- 4. Las políticas de lectura -----------------------------------------------------------------
alter policy ver_subcontratistas on public.subcontratistas using (
  (select public.puede_ver_subcontratos())
  or (tipo = 'MANO_OBRA' and (select public.tiene_permiso('subcontratos.mano_obra'))));
alter policy ver_subcontratos on public.subcontratos using (
  (select public.puede_ver_subcontratos())
  or (tipo = 'MANO_OBRA' and (select public.tiene_permiso('subcontratos.mano_obra'))));
alter policy ver_recibos_honorarios on public.recibos_honorarios using (
  (select public.puede_ver_subcontratos())
  or public.puede_ver_subcontrato_de_mano_obra(subcontrato_id));
alter policy ver_pagos_recibo_honorarios on public.pagos_recibo_honorarios using (
  (select public.puede_ver_subcontratos())
  or public.puede_ver_recibo_de_mano_obra(recibo_id));
alter policy ver_subcontrato_contratos on public.subcontrato_contratos using (
  (select public.puede_ver_subcontratos())
  or public.puede_ver_subcontrato_de_mano_obra(subcontrato_id));

-- Storage: RR. HH. sube el recibo y el contrato de un subcontrato de mano de obra
-- (la ruta es {subcontrato}/{archivo}) y los ve cuando una fila de mano de obra los nombra.
-- Tesorería (voucher) sube a los dos tipos; Administración, solo a los de «otro»; RR. HH., solo a los de mano de obra.
alter policy subcontratos_subir on storage.objects with check (
  bucket_id = 'subcontratos' and owner_id = (select auth.uid())::text
  and exists (select 1 from public.subcontratos s
               where s.id::text = split_part(objects.name, '/', 1) and s.estado <> 'ANULADO'
                 and ((select public.es_admin() or public.tiene_permiso('subcontratos.pagar'))
                      or (s.tipo = 'OTRO' and (select public.tiene_permiso('subcontratos.gestionar')))
                      or (s.tipo = 'MANO_OBRA' and (select public.tiene_permiso('subcontratos.mano_obra'))))));
alter policy subcontratos_ver on storage.objects using (
  bucket_id = 'subcontratos'
  and ((owner_id = (select auth.uid())::text and not public.subcontrato_ruta_adjunta(objects.name))
       or ((select public.puede_ver_subcontratos())
           and (exists (select 1 from public.recibos_honorarios r where r.archivo_ruta = objects.name)
                or exists (select 1 from public.pagos_recibo_honorarios p where p.voucher_ruta = objects.name)
                or exists (select 1 from public.subcontrato_contratos c where c.archivo_ruta = objects.name)))
       or ((select public.tiene_permiso('subcontratos.mano_obra'))
           and (exists (select 1 from public.recibos_honorarios r where r.archivo_ruta = objects.name
                           and public.puede_ver_subcontrato_de_mano_obra(r.subcontrato_id))
                or exists (select 1 from public.pagos_recibo_honorarios p where p.voucher_ruta = objects.name
                           and public.puede_ver_recibo_de_mano_obra(p.recibo_id))
                or exists (select 1 from public.subcontrato_contratos c where c.archivo_ruta = objects.name
                           and public.puede_ver_subcontrato_de_mano_obra(c.subcontrato_id))))));

-- 5. El padrón: un solo cuerpo, dos puertas ----------------------------------------------------
create or replace function public.guardar_subcontratista_de_tipo(
  p_tipo text, p_id uuid, p_ruc text, p_nombre text, p_telefono text, p_banco text, p_numero_cuenta text, p_cci text, p_activo boolean
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_ruc     text := regexp_replace(coalesce(p_ruc, ''), '\s', '', 'g');
  v_nombre  text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_banco   text := nullif(btrim(coalesce(p_banco, '')), '');
  v_cuenta  text := nullif(regexp_replace(coalesce(p_numero_cuenta, ''), '[\s-]', '', 'g'), '');
  v_cci     text := nullif(regexp_replace(coalesce(p_cci, ''), '[\s-]', '', 'g'), '');
  v_otro    public.subcontratistas%rowtype;
  v_propio  public.subcontratistas%rowtype;
  v_lleva   text;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del subcontratista.' using errcode = 'check_violation';
  end if;
  if v_ruc !~ '^[0-9]{11}$' or not public.ruc_es_valido(v_ruc) then
    raise exception 'Ese RUC no es válido: son 11 dígitos y el último es de control. Cópialo del recibo.' using errcode = 'check_violation';
  end if;
  if v_ruc !~ '^1' then
    raise exception 'Quien emite recibos por honorarios es una persona natural: su RUC empieza con 10. Una empresa (RUC 20) va como proveedor de Logística.'
      using errcode = 'check_violation';
  end if;
  if char_length(v_nombre) not between 2 and 160 then
    raise exception 'Escribe el nombre completo, como sale en el recibo.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(btrim(p_telefono), '')) > 40 then
    raise exception 'El teléfono pasa de 40 caracteres.' using errcode = 'check_violation';
  end if;
  if (v_cuenta is not null or v_cci is not null) and v_banco is null then
    raise exception 'Escribe el banco de la cuenta.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_banco, '')) > 80 then
    raise exception 'El nombre del banco pasa de 80 caracteres.' using errcode = 'check_violation';
  end if;
  if v_cuenta is not null and v_cuenta !~ '^[0-9]{6,30}$' then
    raise exception 'El número de cuenta va solo con dígitos (de 6 a 30).' using errcode = 'check_violation';
  end if;
  if v_cci is not null and v_cci !~ '^[0-9]{20}$' then
    raise exception 'El CCI tiene 20 dígitos.' using errcode = 'check_violation';
  end if;

  -- Cada tipo corrige solo lo suyo: el padrón de la otra área no se toca ni se revela.
  select * into v_propio from public.subcontratistas where id = p_id;
  if found and v_propio.tipo <> p_tipo then
    raise exception 'Ese subcontratista lo lleva %: no lo puedes corregir aquí; si no es de esa oficina, quien lo lleva lo pasa con «Pasar a …».',
      case when v_propio.tipo = 'MANO_OBRA' then 'Recursos Humanos' else 'Administración' end using errcode = 'check_violation';
  end if;
  select * into v_otro from public.subcontratistas where ruc = v_ruc and id <> p_id;
  if found then
    if v_otro.tipo = p_tipo then
      raise exception 'El RUC % ya está en el padrón, como %.', v_ruc, v_otro.nombre using errcode = 'unique_violation';
    end if;
    v_lleva := case when v_otro.tipo = 'MANO_OBRA' then 'Recursos Humanos' else 'Administración' end;
    raise exception 'El RUC % ya está en el padrón de %. Pídele a % que lo pase a tu oficina, desde su padrón, con «Pasar a …».', v_ruc, v_lleva, v_lleva using errcode = 'unique_violation';
  end if;

  insert into public.subcontratistas (id, ruc, nombre, telefono, banco, numero_cuenta, cci, activo, tipo)
  values (p_id, v_ruc, v_nombre, nullif(btrim(coalesce(p_telefono, '')), ''), v_banco, v_cuenta, v_cci, coalesce(p_activo, true), p_tipo)
  on conflict (id) do update
     set ruc = excluded.ruc, nombre = excluded.nombre, telefono = excluded.telefono, banco = excluded.banco,
         numero_cuenta = excluded.numero_cuenta, cci = excluded.cci, activo = excluded.activo;
  return p_id;
end;
$$;
revoke all on function public.guardar_subcontratista_de_tipo(text, uuid, text, text, text, text, text, text, boolean) from public, anon, authenticated;

-- Administración: el de siempre, para los terceros que no son mano de obra.
create or replace function public.guardar_subcontratista(
  p_id uuid, p_ruc text, p_nombre text, p_telefono text, p_banco text, p_numero_cuenta text, p_cci text, p_activo boolean
) returns uuid language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.exigir_permiso('subcontratos.gestionar');
  return public.guardar_subcontratista_de_tipo('OTRO', p_id, p_ruc, p_nombre, p_telefono, p_banco, p_numero_cuenta, p_cci, p_activo);
end;
$$;
comment on function public.guardar_subcontratista(uuid, text, text, text, text, text, text, boolean) is
  'Administración da de alta o corrige un subcontratista que no es de mano de obra (RUC de persona natural, nombre y cuenta), o lo da de baja. Exige subcontratos.gestionar.';
revoke all on function public.guardar_subcontratista(uuid, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.guardar_subcontratista(uuid, text, text, text, text, text, text, boolean) to authenticated;

-- Recursos Humanos: el subcontratista de mano de obra (soldadores y demás oficios).
create or replace function public.guardar_subcontratista_mano_obra(
  p_id uuid, p_ruc text, p_nombre text, p_telefono text, p_banco text, p_numero_cuenta text, p_cci text, p_activo boolean
) returns uuid language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.exigir_permiso('subcontratos.mano_obra');
  return public.guardar_subcontratista_de_tipo('MANO_OBRA', p_id, p_ruc, p_nombre, p_telefono, p_banco, p_numero_cuenta, p_cci, p_activo);
end;
$$;
comment on function public.guardar_subcontratista_mano_obra(uuid, text, text, text, text, text, text, boolean) is
  'Recursos Humanos da de alta o corrige un subcontratista de mano de obra, o lo da de baja. Exige subcontratos.mano_obra.';
revoke all on function public.guardar_subcontratista_mano_obra(uuid, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.guardar_subcontratista_mano_obra(uuid, text, text, text, text, text, text, boolean) to authenticated;

-- 6. Registrar el subcontrato: un solo cuerpo, dos puertas ---------------------------------------
create or replace function public.registrar_subcontrato_de_tipo(
  p_tipo text, p_id uuid, p_subcontratista_id uuid, p_codigo_interno text, p_descripcion text, p_moneda text, p_monto numeric,
  p_fecha_inicio date, p_fecha_fin date, p_area text
) returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_sub     public.subcontratistas%rowtype;
  v_actual  public.subcontratos%rowtype;
  v_codigo  text := public.normalizar_codigo_interno(p_codigo_interno);
  v_area    uuid;
  v_numero  text;
begin
  if p_id is null then raise exception 'Vuelve a abrir el formulario del subcontrato.' using errcode = 'check_violation'; end if;
  perform public.subcontrato_datos_validos(p_codigo_interno, p_descripcion, p_monto, p_fecha_inicio, p_fecha_fin);
  if p_moneda is null or p_moneda not in ('PEN', 'USD') then raise exception 'Elige la moneda de lo pactado.' using errcode = 'check_violation'; end if;
  v_area := public.subcontrato_area(p_area);
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_actual from public.subcontratos where id = p_id;
  if found then
    if v_actual.creado_por is distinct from public.usuario_actual() then
      raise exception 'Este subcontrato ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    -- El reintento del mismo formulario no registra otro. Con algo cambiado ya
    -- no es el mismo envío: el primero quedó y lo nuevo no se guarda.
    if v_actual.subcontratista_id = p_subcontratista_id and v_actual.tipo = p_tipo
       and v_actual.monto = p_monto and v_actual.moneda = p_moneda and v_actual.area_id is not distinct from v_area
       and v_actual.codigo_interno = v_codigo and v_actual.descripcion = btrim(p_descripcion)
       and v_actual.fecha_inicio is not distinct from p_fecha_inicio and v_actual.fecha_fin is not distinct from p_fecha_fin then
      return p_id;
    end if;
    raise exception 'Este subcontrato ya quedó registrado como % la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.',
      v_actual.numero;
  end if;
  select * into v_sub from public.subcontratistas where id = p_subcontratista_id for share;
  if not found then raise exception 'Elige un subcontratista del padrón.' using errcode = 'check_violation'; end if;
  if v_sub.tipo <> p_tipo then
    raise exception 'Ese subcontratista lo lleva %: elige uno de tu padrón.',
      case when v_sub.tipo = 'MANO_OBRA' then 'Recursos Humanos' else 'Administración' end using errcode = 'check_violation';
  end if;
  if not v_sub.activo then raise exception '% está dado de baja en el padrón: reactívalo o elige otro.', v_sub.nombre using errcode = 'check_violation'; end if;
  v_numero := public.siguiente_correlativo('SUBCONTRATO', '001', null);
  insert into public.subcontratos (id, numero, subcontratista_id, codigo_interno, descripcion, moneda, monto, fecha_inicio, fecha_fin, area_id, tipo)
  values (p_id, v_numero, p_subcontratista_id, v_codigo, btrim(p_descripcion), p_moneda, p_monto, p_fecha_inicio, p_fecha_fin, v_area, p_tipo);
  perform public.avisar_area_del_subcontrato(v_area,
    'Subcontrato para tu área: ' || v_numero,
    format('%s hará «%s» en %s.', v_sub.nombre, left(btrim(p_descripcion), 140), v_codigo),
    p_id);
  return p_id;
end; $function$;
revoke all on function public.registrar_subcontrato_de_tipo(text, uuid, uuid, text, text, text, numeric, date, date, text) from public, anon, authenticated;

-- Administración: la firma de siempre.
create or replace function public.registrar_subcontrato(p_id uuid, p_subcontratista_id uuid, p_codigo_interno text, p_descripcion text, p_moneda text, p_monto numeric, p_fecha_inicio date, p_fecha_fin date, p_area text)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
begin
  perform public.exigir_permiso('subcontratos.gestionar');
  return public.registrar_subcontrato_de_tipo('OTRO', p_id, p_subcontratista_id, p_codigo_interno, p_descripcion, p_moneda, p_monto,
                                              p_fecha_inicio, p_fecha_fin, p_area);
end; $function$;
revoke all on function public.registrar_subcontrato(uuid, uuid, text, text, text, numeric, date, date, text) from public, anon;
grant execute on function public.registrar_subcontrato(uuid, uuid, text, text, text, numeric, date, date, text) to authenticated;

-- Recursos Humanos: el subcontrato de mano de obra.
create or replace function public.registrar_subcontrato_mano_obra(p_id uuid, p_subcontratista_id uuid, p_codigo_interno text, p_descripcion text, p_moneda text, p_monto numeric, p_fecha_inicio date, p_fecha_fin date, p_area text)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
begin
  perform public.exigir_permiso('subcontratos.mano_obra');
  return public.registrar_subcontrato_de_tipo('MANO_OBRA', p_id, p_subcontratista_id, p_codigo_interno, p_descripcion, p_moneda, p_monto,
                                              p_fecha_inicio, p_fecha_fin, p_area);
end; $function$;
comment on function public.registrar_subcontrato_mano_obra(uuid, uuid, text, text, text, numeric, date, date, text) is
  'Recursos Humanos registra un subcontrato de mano de obra para un código interno y un área; avisa al supervisor del área. Exige subcontratos.mano_obra.';
revoke all on function public.registrar_subcontrato_mano_obra(uuid, uuid, text, text, text, numeric, date, date, text) from public, anon;
grant execute on function public.registrar_subcontrato_mano_obra(uuid, uuid, text, text, text, numeric, date, date, text) to authenticated;

-- 7. Corregir, terminar, anular, recibos y contrato: el permiso del tipo del subcontrato ---------------
create or replace function public.corregir_subcontrato(
  p_id uuid, p_codigo_interno text, p_descripcion text, p_monto numeric, p_fecha_inicio date, p_fecha_fin date, p_area text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_sc    public.subcontratos%rowtype;
  v_area  uuid;
  v_nombre text;
begin
  perform public.exigir_gestion_del_subcontrato(p_id);
  perform public.subcontrato_datos_validos(p_codigo_interno, p_descripcion, p_monto, p_fecha_inicio, p_fecha_fin);
  select * into v_sc from public.subcontratos where id = p_id for update;
  if not found then raise exception 'Ese subcontrato no existe.' using errcode = 'check_violation'; end if;
  if v_sc.estado <> 'VIGENTE' then
    raise exception 'El subcontrato % está %: ya no se corrige.', v_sc.numero,
      case when v_sc.estado = 'ANULADO' then 'anulado' else 'terminado (reábrelo si hace falta)' end using errcode = 'check_violation';
  end if;
  v_area := case when nullif(btrim(coalesce(p_area, '')), '') is null then v_sc.area_id else public.subcontrato_area(p_area) end;
  update public.subcontratos
     set codigo_interno = public.normalizar_codigo_interno(p_codigo_interno), descripcion = btrim(p_descripcion),
         monto = p_monto, fecha_inicio = p_fecha_inicio, fecha_fin = p_fecha_fin, area_id = v_area
   where id = p_id;
  -- La otra área se entera de que ahora le toca.
  if v_area is not null and v_area is distinct from v_sc.area_id then
    select s.nombre into v_nombre from public.subcontratistas s where s.id = v_sc.subcontratista_id;
    perform public.avisar_area_del_subcontrato(v_area,
      'Subcontrato para tu área: ' || v_sc.numero,
      format('%s hará «%s» en %s.', v_nombre, left(btrim(p_descripcion), 140), public.normalizar_codigo_interno(p_codigo_interno)),
      p_id);
  end if;
  return p_id;
end;
$$;
revoke all on function public.corregir_subcontrato(uuid, text, text, numeric, date, date, text) from public, anon;
grant execute on function public.corregir_subcontrato(uuid, text, text, numeric, date, date, text) to authenticated;

create or replace function public.cambiar_estado_subcontrato(p_id uuid, p_estado text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_sc public.subcontratos%rowtype;
begin
  perform public.exigir_gestion_del_subcontrato(p_id);
  if p_estado is null or p_estado not in ('VIGENTE', 'TERMINADO') then
    raise exception 'El subcontrato se da por terminado o se reabre.' using errcode = 'check_violation';
  end if;
  select * into v_sc from public.subcontratos where id = p_id for update;
  if not found then raise exception 'Ese subcontrato no existe.' using errcode = 'check_violation'; end if;
  if v_sc.estado = 'ANULADO' then
    raise exception 'El subcontrato % está anulado: queda como evidencia.', v_sc.numero using errcode = 'check_violation';
  end if;
  if v_sc.estado = p_estado then return p_id; end if;
  if p_estado = 'TERMINADO' then
    update public.subcontratos set estado = 'TERMINADO', terminado_por = public.usuario_actual(), terminado_en = now() where id = p_id;
  else
    update public.subcontratos set estado = 'VIGENTE', terminado_por = null, terminado_en = null where id = p_id;
  end if;
  return p_id;
end;
$$;
revoke all on function public.cambiar_estado_subcontrato(uuid, text) from public, anon;
grant execute on function public.cambiar_estado_subcontrato(uuid, text) to authenticated;

create or replace function public.anular_subcontrato(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_sc public.subcontratos%rowtype;
begin
  perform public.exigir_gestion_del_subcontrato(p_id);
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_sc from public.subcontratos where id = p_id for update;
  if not found then raise exception 'Ese subcontrato no existe.' using errcode = 'check_violation'; end if;
  if v_sc.estado = 'ANULADO' then return p_id; end if;
  if exists (select 1 from public.recibos_honorarios where subcontrato_id = p_id and anulado_en is null) then
    raise exception 'El subcontrato % tiene recibos por honorarios vigentes: anúlalos primero, o dalo por terminado.', v_sc.numero
      using errcode = 'check_violation';
  end if;
  update public.subcontratos
     set estado = 'ANULADO', terminado_por = null, terminado_en = null,
         anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  return p_id;
end;
$$;
revoke all on function public.anular_subcontrato(uuid, text) from public, anon;
grant execute on function public.anular_subcontrato(uuid, text) to authenticated;

create or replace function public.anular_recibo_honorarios(p_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_rec public.recibos_honorarios%rowtype;
begin
  perform public.exigir_gestion_del_subcontrato((select r.subcontrato_id from public.recibos_honorarios r where r.id = p_id));
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rec from public.recibos_honorarios where id = p_id for update;
  if not found then raise exception 'Ese recibo no existe.' using errcode = 'check_violation'; end if;
  if v_rec.anulado_en is not null then return p_id; end if;
  if exists (select 1 from public.pagos_recibo_honorarios where recibo_id = p_id and anulado_en is null) then
    raise exception 'Tesorería ya pagó el recibo %: para anularlo, primero Tesorería anula su pago.', v_rec.numero
      using errcode = 'check_violation';
  end if;
  update public.recibos_honorarios
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  return p_id;
end;
$$;
revoke all on function public.anular_recibo_honorarios(uuid, text) from public, anon;
grant execute on function public.anular_recibo_honorarios(uuid, text) to authenticated;

create or replace function public.registrar_recibo_honorarios(p_id uuid, p_subcontrato_id uuid, p_numero text, p_fecha_emision date, p_concepto text, p_monto_bruto numeric, p_retencion boolean, p_ruta text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_sc      public.subcontratos%rowtype;
  v_sub     public.subcontratistas%rowtype;
  v_obj     storage.objects%rowtype;
  v_numero  text := upper(regexp_replace(coalesce(p_numero, ''), '\s', '', 'g'));
  v_neto    numeric;
begin
  perform public.exigir_gestion_del_subcontrato(p_subcontrato_id);
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del recibo.' using errcode = 'check_violation';
  end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo y por quién lo anotó; otro envío con el mismo id, no.
  if exists (select 1 from public.recibos_honorarios where id = p_id) then
    if exists (select 1 from public.recibos_honorarios
               where id = p_id and archivo_ruta = p_ruta and registrado_por = public.usuario_actual()) then
      return p_id;
    end if;
    raise exception 'Este recibo ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  select * into v_sc from public.subcontratos where id = p_subcontrato_id for update;
  if not found then raise exception 'Ese subcontrato no existe.' using errcode = 'check_violation'; end if;
  if v_sc.estado <> 'VIGENTE' then
    raise exception 'El subcontrato % está %: no recibe recibos.', v_sc.numero,
      case when v_sc.estado = 'ANULADO' then 'anulado' else 'terminado (reábrelo si falta un recibo)' end using errcode = 'check_violation';
  end if;
  if v_numero !~ '^[A-Z0-9]{1,4}-[0-9]{1,8}$' then
    raise exception 'Escribe el número del recibo como sale en él: la serie, un guion y el número, por ejemplo E001-25.'
      using errcode = 'check_violation';
  end if;
  if p_fecha_emision is null or p_fecha_emision > v_hoy or p_fecha_emision < v_hoy - 365 then
    raise exception 'Elige la fecha de emisión del recibo: de hoy hacia atrás, dentro del último año.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(btrim(p_concepto), '')) > 300 then
    raise exception 'El concepto pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  if p_monto_bruto is null or p_monto_bruto <= 0 or p_monto_bruto > 999999999 or p_monto_bruto <> round(p_monto_bruto, 2) then
    raise exception 'Escribe el monto bruto del recibo (el total de honorarios), en dos decimales.' using errcode = 'check_violation';
  end if;
  if p_retencion is null then
    raise exception 'Indica si el recibo lleva retención del 8 %%: lo dice el mismo recibo.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.recibos_honorarios
              where subcontratista_id = v_sc.subcontratista_id and numero = v_numero and anulado_en is null) then
    raise exception 'El recibo % de este subcontratista ya está registrado.', v_numero using errcode = 'unique_violation';
  end if;
  v_obj := public.subcontrato_archivo(p_subcontrato_id, p_ruta);

  insert into public.recibos_honorarios (id, subcontrato_id, subcontratista_id, numero, fecha_emision, concepto, moneda,
                                         monto_bruto, retencion_porcentaje, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (p_id, p_subcontrato_id, v_sc.subcontratista_id, v_numero, p_fecha_emision, nullif(btrim(coalesce(p_concepto, '')), ''),
          v_sc.moneda, p_monto_bruto, case when p_retencion then 8 else 0 end,
          p_ruta, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo)
  returning monto_neto into v_neto;

  select * into v_sub from public.subcontratistas where id = v_sc.subcontratista_id;
  perform public.notificar_a_permiso('subcontratos.pagar', 'Recibo por honorarios por pagar: ' || v_numero,
    v_sub.nombre || ' · ' || v_sc.numero || ' · ' || v_sc.codigo_interno || ' · neto '
      || case when v_sc.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_neto, 'FM999G999G990D00'),
    '/tesoreria/recibos-por-honorarios', 'recibos_honorarios', p_id, v_yo);
  return p_id;
end;
$$;
revoke all on function public.registrar_recibo_honorarios(uuid, uuid, text, date, text, numeric, boolean, text) from public, anon;
grant execute on function public.registrar_recibo_honorarios(uuid, uuid, text, date, text, numeric, boolean, text) to authenticated;

create or replace function public.adjuntar_contrato_subcontrato(p_id uuid, p_subcontrato_id uuid, p_ruta text, p_nombre text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sc     public.subcontratos%rowtype;
  v_obj    storage.objects%rowtype;
  v_nombre text := nullif(left(btrim(coalesce(p_nombre, '')), 200), '');
begin
  perform public.exigir_gestion_del_subcontrato(p_subcontrato_id);
  if p_id is null then
    raise exception 'Vuelve a adjuntar el contrato.' using errcode = 'check_violation';
  end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo y por quién lo anotó; otro envío con el mismo id, no.
  if exists (select 1 from public.subcontrato_contratos where id = p_id) then
    if exists (select 1 from public.subcontrato_contratos
               where id = p_id and archivo_ruta = p_ruta and subido_por = public.usuario_actual()) then
      return p_id;
    end if;
    raise exception 'Ese contrato ya quedó adjuntado con otro archivo: recarga la pantalla para verlo.' using errcode = 'check_violation';
  end if;
  select * into v_sc from public.subcontratos where id = p_subcontrato_id for update;
  if not found then raise exception 'Ese subcontrato no existe. Recarga la pantalla.' using errcode = 'check_violation'; end if;
  if v_sc.estado = 'ANULADO' then
    raise exception 'El subcontrato % está anulado: queda como evidencia y ya no recibe contratos.', v_sc.numero using errcode = 'check_violation';
  end if;
  v_obj := public.subcontrato_archivo(p_subcontrato_id, p_ruta);
  insert into public.subcontrato_contratos (id, subcontrato_id, archivo_ruta, archivo_nombre, archivo_mime, archivo_tamano)
  values (p_id, p_subcontrato_id, p_ruta, v_nombre, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer);
  return p_id;
end;
$$;
revoke all on function public.adjuntar_contrato_subcontrato(uuid, uuid, text, text) from public, anon;
grant execute on function public.adjuntar_contrato_subcontrato(uuid, uuid, text, text) to authenticated;

-- Los códigos internos para elegir al registrar: los pide quien registra, de cualquiera de los dos tipos.
create or replace function public.subcontratos_codigos_internos()
returns table (codigo text) language plpgsql stable security definer set search_path to 'public' as $$
begin
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('subcontratos.gestionar') or public.tiene_permiso('subcontratos.mano_obra')) then
    perform public.exigir_permiso('subcontratos.gestionar');
  end if;
  return query
    select c from (
      select public.normalizar_codigo_interno(r.codigo_interno) as c from public.requerimientos r
      union select public.normalizar_codigo_interno(o.codigo_interno) from public.ordenes_compra_materiales o
      union select public.normalizar_codigo_interno(s.codigo_interno) from public.ordenes_servicio s
      union select public.normalizar_codigo_interno(u.codigo_interno) from public.unidades u
      union select public.normalizar_codigo_interno(v.codigo_interno) from public.registro_vehiculos v
      union select public.normalizar_codigo_interno(t.codigo_interno) from public.tareos t where t.anulado_en is null
      union select x.codigo_interno from public.subcontratos x
    ) z
    where char_length(c) between 2 and 60
    order by c
    limit 500;
end;
$$;
revoke all on function public.subcontratos_codigos_internos() from public, anon;
grant execute on function public.subcontratos_codigos_internos() to authenticated;

-- 8. El avance que Producción reporta, para quien lleva la mano de obra -----------------------------
-- El supervisor reporta el avance del subcontrato en el reporte diario
-- (migración 20261020100000). RR. HH. lo ve en su pantalla sin leer los reportes
-- diarios: esta función le da, de cada subcontrato de mano de obra que no está
-- anulado, el último avance reportado, el día del último reporte y cuántos
-- reportes lo llevan. Terminado, 100. Solo de los suyos.
create or replace function public.subcontratos_de_mano_obra_con_avance()
returns table (id uuid, avance numeric, ultimo_reporte date, reportes integer)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  perform public.exigir_permiso('subcontratos.mano_obra');
  return query
  with suyos as (
    select s.id, s.estado, s.codigo_interno
      from public.subcontratos s
     where s.tipo = 'MANO_OBRA' and s.estado <> 'ANULADO'
  ), avance as (
    select e.subcontrato_id, e.avance, e.ultima_fecha, e.reportes
      from (select distinct public.normalizar_codigo_interno(codigo_interno) as codigo from suyos) c
      cross join lateral public.codigo_interno_actividades_estado(c.codigo) e
     where e.subcontrato_id is not null
  )
  select s.id,
         case when s.estado = 'TERMINADO' then 100::numeric else a.avance end,
         a.ultima_fecha, coalesce(a.reportes, 0)
    from suyos s
    left join avance a on a.subcontrato_id = s.id;
end;
$$;
revoke all on function public.subcontratos_de_mano_obra_con_avance() from public, anon;
grant execute on function public.subcontratos_de_mano_obra_con_avance() to authenticated;
comment on function public.subcontratos_de_mano_obra_con_avance() is
  'De cada subcontrato de mano de obra sin anular: el último avance que el área reportó en el reporte diario, el día del último reporte y cuántos reportes lo llevan (terminado, 100). Exige subcontratos.mano_obra.';

-- 9. Pasar un subcontratista de una oficina a la otra, a mano --------------------------------------
-- Los soldadores que ya estaban en el padrón de Administración quedaron como «otro»
-- (decisión 4). Para que RR. HH. pueda llevarlos, quien lo lleva hoy lo pasa, con su
-- motivo: pasan él y sus subcontratos que siguen en pie (vigentes o terminados).
-- Los anulados quedan como evidencia en la oficina que los anuló. Los recibos y los
-- pagos siguen a su subcontrato; Tesorería paga igual. Repetir lo ya hecho no hace nada.
create or replace function public.pasar_subcontratista_de_tipo(p_id uuid, p_tipo text, p_motivo text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_s      public.subcontratistas%rowtype;
  v_n      integer;
  v_destino text;
begin
  if p_tipo is null or p_tipo not in ('MANO_OBRA', 'OTRO') then
    raise exception 'Elige a qué oficina se pasa: Recursos Humanos (mano de obra) o Administración.' using errcode = 'check_violation';
  end if;
  select * into v_s from public.subcontratistas where id = p_id for update;
  if not found then raise exception 'Ese subcontratista no existe.' using errcode = 'check_violation'; end if;
  -- Lo pasa quien lo lleva hoy: el permiso es el de su tipo actual.
  -- Repetir un pase que ya entró (la respuesta se perdió): ya está en el destino, y quien lo
  -- hizo ya no lleva a ese subcontratista. Contesta lo mismo, sin tocar nada ni pedir el permiso
  -- del tipo de ahora; basta que lleve alguno de los dos tipos.
  if v_s.tipo = p_tipo
     and (public.es_admin() or public.tiene_permiso('subcontratos.gestionar') or public.tiene_permiso('subcontratos.mano_obra')) then
    return p_id;
  end if;
  perform public.exigir_gestion_de_subcontrato(v_s.tipo);
  if v_s.tipo = p_tipo then return p_id; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se pasa, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;

  perform set_config('metalwork.pasando_tipo', 'si', true);
  update public.subcontratistas set tipo = p_tipo where id = p_id;
  update public.subcontratos set tipo = p_tipo where subcontratista_id = p_id and estado <> 'ANULADO' and tipo <> p_tipo;
  get diagnostics v_n = row_count;
  perform set_config('metalwork.pasando_tipo', 'no', true);

  v_destino := case when p_tipo = 'MANO_OBRA' then 'Recursos Humanos' else 'Administración' end;
  perform public.notificar_a_permiso(
    case when p_tipo = 'MANO_OBRA' then 'subcontratos.mano_obra' else 'subcontratos.gestionar' end,
    'Subcontratista pasado a ' || v_destino || ': ' || v_s.nombre,
    'RUC ' || v_s.ruc || ' · ' || v_n || ' subcontrato(s) en pie. Motivo: ' || btrim(p_motivo),
    case when p_tipo = 'MANO_OBRA' then '/rrhh/subcontratos?vista=subcontratistas' else '/subcontratos?vista=subcontratistas' end,
    'subcontratistas', p_id, public.usuario_actual());
  return p_id;
end;
$$;
comment on function public.pasar_subcontratista_de_tipo(uuid, text, text) is
  'Quien lleva a un subcontratista (RR. HH. si es de mano de obra, Administración si no) lo pasa a la otra oficina con su motivo: pasan él y sus subcontratos vigentes o terminados. Avisa a la oficina que lo recibe.';
revoke all on function public.pasar_subcontratista_de_tipo(uuid, text, text) from public, anon;
grant execute on function public.pasar_subcontratista_de_tipo(uuid, text, text) to authenticated;

-- 10. El aviso del pago va a quien lleva el recibo -------------------------------------------------
-- «Recibo por honorarios pagado» y «Pago anulado» iban siempre a Administración
-- (subcontratos.gestionar). Con un recibo de mano de obra, quien lo sube y lo sigue es
-- RR. HH.: el aviso va al permiso de su tipo y lleva a la pantalla de su tipo. Solo cambia
-- el destino del aviso; el resto de las dos funciones queda como estaba. Si el texto ya
-- está cambiado (volver a correr la migración), no se toca; si no es el que se espera, se
-- detiene en vez de dejar el aviso mal dirigido sin que nadie lo vea.
do $$
declare
  v_def   text;
  v_nuevo text;
begin
  -- registrar_pago_recibo_honorarios (con la caja): v_sc ya tiene el subcontrato.
  v_def := pg_get_functiondef('public.registrar_pago_recibo_honorarios(uuid, uuid, date, text, text, uuid, numeric)'::regprocedure);
  if position('subcontratos.mano_obra' in v_def) = 0 then
    v_nuevo := replace(v_def,
      $a$perform public.notificar_a_permiso('subcontratos.gestionar', 'Recibo por honorarios pagado: '$a$,
      $a$perform public.notificar_a_permiso(case when v_sc.tipo = 'MANO_OBRA' then 'subcontratos.mano_obra' else 'subcontratos.gestionar' end, 'Recibo por honorarios pagado: '$a$);
    v_nuevo := replace(v_nuevo,
      $a$'/subcontratos/' || v_sc.id, 'recibos_honorarios', p_recibo_id, v_yo);$a$,
      $a$case when v_sc.tipo = 'MANO_OBRA' then '/rrhh/subcontratos/' else '/subcontratos/' end || v_sc.id, 'recibos_honorarios', p_recibo_id, v_yo);$a$);
    if v_nuevo = v_def or position('v_sc.tipo' in v_nuevo) = 0 then
      raise exception 'registrar_pago_recibo_honorarios no tiene el aviso que se esperaba: no se cambia. Avisa antes de seguir.';
    end if;
    execute v_nuevo;
  end if;

  -- anular_pago_recibo_honorarios: busca el tipo del subcontrato del recibo.
  v_def := pg_get_functiondef('public.anular_pago_recibo_honorarios(uuid, text)'::regprocedure);
  if position('subcontratos.mano_obra' in v_def) = 0 then
    v_nuevo := replace(v_def,
      $a$perform public.notificar_a_permiso('subcontratos.gestionar', 'Pago anulado: recibo '$a$,
      $a$perform public.notificar_a_permiso(case when exists (select 1 from public.subcontratos s where s.id = v_rec.subcontrato_id and s.tipo = 'MANO_OBRA') then 'subcontratos.mano_obra' else 'subcontratos.gestionar' end, 'Pago anulado: recibo '$a$);
    v_nuevo := replace(v_nuevo,
      $a$'/subcontratos/' || v_rec.subcontrato_id, 'recibos_honorarios', v_rec.id, public.usuario_actual());$a$,
      $a$case when exists (select 1 from public.subcontratos s where s.id = v_rec.subcontrato_id and s.tipo = 'MANO_OBRA') then '/rrhh/subcontratos/' else '/subcontratos/' end || v_rec.subcontrato_id, 'recibos_honorarios', v_rec.id, public.usuario_actual());$a$);
    if v_nuevo = v_def or position('subcontratos.mano_obra' in v_nuevo) = 0 then
      raise exception 'anular_pago_recibo_honorarios no tiene el aviso que se esperaba: no se cambia. Avisa antes de seguir.';
    end if;
    execute v_nuevo;
  end if;
end $$;
