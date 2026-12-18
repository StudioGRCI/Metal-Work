-- =============================================================================
-- CONTABILIDAD CARGA EL RECIBO POR HONORARIOS QUE FALTA
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-18, textual: «Hay un extension habra veces que
-- contabilidad agregue el rxh entonces si rrhh lo deja vacio lo puede agregar
-- conta». En la tarjeta de decisión eligió «Personal y mano de obra».
--
-- Los recibos por honorarios de la casa los carga RR. HH.: los del personal que
-- cobra así, con su monto fijo (migración 20261214200000), y los de los
-- subcontratos de mano de obra (20261201500000). Cuando RR. HH. no lo cargó,
-- Contabilidad, que declara la retención de cuarta categoría, lo carga con su
-- PDF. Lo que no está cargado es lo único que puede cargar: la base ya rechaza
-- el mismo número del mismo emisor y, en el personal, dos recibos que cubran
-- los mismos días.
--
--   * Permiso nuevo `contabilidad.cargar_rxh`, del puesto CONTABILIDAD.
--   * El recibo sigue el mismo camino que el de RR. HH.: el del personal nace
--     por aprobar y Gerencia lo aprueba antes de que Tesorería lo pague; el de
--     mano de obra va a Tesorería (o espera a Gerencia si el costo del
--     subcontrato no está aprobado, como hoy).
--   * A RR. HH. le llega el aviso de que Contabilidad cargó uno, para que no lo
--     cargue otra vez, y el de que lo anuló, porque entonces vuelve a faltar. Y a quien lo cargó desde Contabilidad le llega lo que
--     Gerencia decide del suyo (en el personal el aviso iba solo a RR. HH.).
--   * Contabilidad contesta lo observado y anula **solo los recibos que cargó
--     ella**. Los de RR. HH. siguen siendo de RR. HH.
--   * Contabilidad no da de alta a nadie: ni la ficha de la persona ni el
--     subcontrato. Ve quiénes emiten con su RUC y su monto fijo (los necesita
--     para cargar), no el resto de la ficha del personal.
--
-- Las funciones que ya existen se tocan con `pg_temp.parchar` (la de la
-- 20261214200000): cambia solo la línea del permiso y los textos que decían
-- «RR. HH.», y se detiene si alguna no es la que el repositorio conoce.
-- La política de subida de Storage de los subcontratos se vuelve a escribir
-- entera, después de mirar que sea la de la 20261201500000.
-- Idempotente. Sin borrados.
-- =============================================================================

-- 0. El ayudante que parcha una función ---------------------------------------------------
-- Reemplaza en una función, de una vez, cada texto viejo por el nuevo. Si el
-- nuevo ya está, ese par ya se aplicó; si el viejo no está las veces que se
-- conocen, la función cambió y se detiene todo.
create or replace function pg_temp.parchar(p_funcion regprocedure, p_cambios text[], p_veces integer[])
returns void language plpgsql as $$
declare
  v_def   text := pg_get_functiondef(p_funcion);
  v_nueva text := v_def;
  v_n     integer;
begin
  for i in 1 .. array_length(p_veces, 1) loop
    if position(p_cambios[2 * i] in v_nueva) > 0 then
      continue;
    end if;
    v_n := (char_length(v_nueva) - char_length(replace(v_nueva, p_cambios[2 * i - 1], ''))) / char_length(p_cambios[2 * i - 1]);
    if v_n <> p_veces[i] then
      raise exception '% cambió: «%» está % veces y el repositorio la conoce %. Revisarla a mano antes de seguir.',
        p_funcion, left(p_cambios[2 * i - 1], 80), v_n, p_veces[i];
    end if;
    v_nueva := replace(v_nueva, p_cambios[2 * i - 1], p_cambios[2 * i]);
  end loop;
  if v_nueva <> v_def then
    execute v_nueva;
  end if;
end;
$$;

-- 1. El permiso, con su puesto -------------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('contabilidad.cargar_rxh', 'Contabilidad',
   'Cargar el recibo por honorarios que RR. HH. no cargó (del personal y de los subcontratos de mano de obra), y contestar o anular solo los que cargó')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'contabilidad.cargar_rxh' from public.roles r where r.codigo = 'CONTABILIDAD'
on conflict do nothing;

-- 2. Quién puede con un recibo ---------------------------------------------------------------
-- Carga un recibo del personal: RR. HH. o Contabilidad. Lo de RR. HH. pasa
-- primero, para que su mensaje de permiso siga siendo el de siempre.
create or replace function public.exigir_carga_de_rxh_personal()
returns void language plpgsql stable security definer set search_path to 'public' as $$
begin
  if public.usuario_actual() is null or public.tiene_permiso('rrhh.personal') then
    return;
  end if;
  if public.tiene_permiso('contabilidad.cargar_rxh') then
    return;
  end if;
  perform public.exigir_permiso_del_puesto('rrhh.personal');
end;
$$;
revoke all on function public.exigir_carga_de_rxh_personal() from public, anon, authenticated;

-- Contesta o anula un recibo del personal: RR. HH. cualquiera; Contabilidad,
-- solo el que cargó ella.
create or replace function public.exigir_mano_sobre_rxh_personal(p_id uuid)
returns void language plpgsql stable security definer set search_path to 'public' as $$
begin
  if public.usuario_actual() is null or public.tiene_permiso('rrhh.personal') then
    return;
  end if;
  if public.tiene_permiso('contabilidad.cargar_rxh') then
    if exists (select 1 from public.rxh_personal r where r.id = p_id and r.registrado_por is distinct from public.usuario_actual()) then
      raise exception 'Este recibo no lo cargaste tú: lo contesta o lo anula RR. HH. Tú llevas solo los que cargaste.'
        using errcode = 'insufficient_privilege';
    end if;
    return;
  end if;
  perform public.exigir_permiso_del_puesto('rrhh.personal');
end;
$$;
revoke all on function public.exigir_mano_sobre_rxh_personal(uuid) from public, anon, authenticated;

-- Quién lo hizo, para los avisos: «RR. HH.» o «Contabilidad».
create or replace function public.rxh_quien_lo_lleva()
returns text language sql stable security definer set search_path to 'public' as $$
  select case when public.usuario_actual() is not null and not public.tiene_permiso('rrhh.personal')
                   and public.tiene_permiso('contabilidad.cargar_rxh')
              then 'Contabilidad' else 'RR. HH.' end;
$$;
revoke all on function public.rxh_quien_lo_lleva() from public, anon, authenticated;

-- Sube el recibo de un subcontrato: quien lleva su tipo, o Contabilidad si es de mano de obra.
create or replace function public.exigir_carga_de_recibo_honorarios(p_subcontrato uuid)
returns void language plpgsql stable security definer set search_path to 'public' as $$
declare v_tipo text;
begin
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('subcontratos.gestionar') or public.tiene_permiso('subcontratos.mano_obra'))
     and public.tiene_permiso('contabilidad.cargar_rxh') then
    select s.tipo into v_tipo from public.subcontratos s where s.id = p_subcontrato;
    if not found then
      raise exception 'Ese subcontrato no existe.' using errcode = 'check_violation';
    end if;
    if v_tipo = 'MANO_OBRA' then
      return;
    end if;
    raise exception 'Contabilidad carga solo los recibos de los subcontratos de mano de obra: los de este los sube Administración.'
      using errcode = 'insufficient_privilege';
  end if;
  perform public.exigir_gestion_del_subcontrato(p_subcontrato);
end;
$$;
revoke all on function public.exigir_carga_de_recibo_honorarios(uuid) from public, anon, authenticated;

-- Anula el recibo de un subcontrato: quien lleva su tipo, o Contabilidad el de mano de obra que cargó ella.
create or replace function public.exigir_anulacion_de_recibo_honorarios(p_recibo uuid)
returns void language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_tipo  text;
  v_quien uuid;
begin
  if public.usuario_actual() is not null
     and not (public.es_admin() or public.tiene_permiso('subcontratos.gestionar') or public.tiene_permiso('subcontratos.mano_obra'))
     and public.tiene_permiso('contabilidad.cargar_rxh') then
    select s.tipo, r.registrado_por into v_tipo, v_quien
      from public.recibos_honorarios r join public.subcontratos s on s.id = r.subcontrato_id where r.id = p_recibo;
    if not found then
      raise exception 'Ese recibo no existe.' using errcode = 'check_violation';
    end if;
    if v_tipo = 'MANO_OBRA' and v_quien = public.usuario_actual() then
      return;
    end if;
    raise exception 'Este recibo no lo cargaste tú: lo anula quien lleva el subcontrato.' using errcode = 'insufficient_privilege';
  end if;
  perform public.exigir_gestion_del_subcontrato((select r.subcontrato_id from public.recibos_honorarios r where r.id = p_recibo));
end;
$$;
revoke all on function public.exigir_anulacion_de_recibo_honorarios(uuid) from public, anon, authenticated;

-- 3. El personal: ver, subir, cargar, contestar y anular ----------------------------------------
-- Contabilidad ve los recibos del personal y quiénes emiten (su RUC y su monto
-- fijo), y sube el PDF a la carpeta de la persona marcada en su ficha.
select pg_temp.parchar('public.puede_llevar_rxh_personal()'::regprocedure, array[
  E'      or public.tiene_permiso(''rrhh.ver_rxh'');',
  E'      or public.tiene_permiso(''rrhh.ver_rxh'') or public.tiene_permiso(''contabilidad.cargar_rxh'');'
], array[1]);

select pg_temp.parchar('public.rxh_personal_puede_subir(text)'::regprocedure, array[
  E'select (public.tiene_permiso(''rrhh.personal'') or public.tiene_permiso(''tesoreria.registrar_pagos''))',
  E'select (public.tiene_permiso(''rrhh.personal'') or public.tiene_permiso(''tesoreria.registrar_pagos'')\n          or public.tiene_permiso(''contabilidad.cargar_rxh''))'
], array[1]);

select pg_temp.parchar('public.rrhh_registrar_rxh_personal(uuid,uuid,text,date,date,date,numeric,boolean,text,text)'::regprocedure, array[
  E'  perform public.exigir_permiso_del_puesto(''rrhh.personal'');',
  E'  perform public.exigir_carga_de_rxh_personal();'
], array[1]);

select pg_temp.parchar('public.rrhh_responder_rxh_personal(uuid,text)'::regprocedure, array[
  E'  perform public.exigir_permiso_del_puesto(''rrhh.personal'');',
  E'  perform public.exigir_mano_sobre_rxh_personal(p_id);',
  E'''RR. HH. contestó: recibo '' || v_rec.numero',
  E'public.rxh_quien_lo_lleva() || '' contestó: recibo '' || v_rec.numero'
], array[1, 1]);

select pg_temp.parchar('public.rrhh_anular_rxh_personal(uuid,text)'::regprocedure, array[
  E'  perform public.exigir_permiso_del_puesto(''rrhh.personal'');',
  E'  perform public.exigir_mano_sobre_rxh_personal(p_id);',
  E''' · RR. HH. lo anuló: ''',
  E''' · '' || public.rxh_quien_lo_lleva() || '' lo anuló: ''',
  E''' · ya no se paga. RR. HH.: ''',
  E''' · ya no se paga. '' || public.rxh_quien_lo_lleva() || '': '''
], array[1, 1, 1]);

-- Gerencia decide igual; el texto ya no supone que lo anuló RR. HH.
select pg_temp.parchar('public.gerencia_decidir_rxh_personal(uuid,boolean,text)'::regprocedure, array[
  E'''RR. HH. anuló el recibo %: ya no se decide.''',
  E'''El recibo % está anulado: ya no se decide.''',
  E'RR. HH. lo lee para contestarte.',
  E'quien lo cargó lo lee para contestarte.'
], array[1, 1]);

-- Tesorería tampoco supone quién lo anuló.
select pg_temp.parchar('public.tesoreria_pagar_rxh_personal(uuid,uuid,date,text,text,uuid,numeric)'::regprocedure, array[
  E'''RR. HH. anuló el recibo %: no se paga.''',
  E'''El recibo % está anulado: no se paga.'''
], array[1]);

-- Quiénes emiten, con su nombre: Contabilidad no lee la ficha del personal
-- (`trabajadores`), y sin el nombre no sabría a quién le carga el recibo. Lo
-- mismo que da `trabajador_rxh`, más el nombre y el cargo; con el permiso de esa tabla.
create or replace function public.rxh_personal_quienes_emiten()
returns table (trabajador_id uuid, nombres text, apellidos text, cargo text)
language sql stable security definer set search_path to 'public' as $$
  select t.id, t.nombres, t.apellidos, t.cargo
    from public.trabajador_rxh f join public.trabajadores t on t.id = f.trabajador_id
   where public.puede_llevar_rxh_personal();
$$;
revoke all on function public.rxh_personal_quienes_emiten() from public, anon;
grant execute on function public.rxh_personal_quienes_emiten() to authenticated;

-- 4. Los avisos ---------------------------------------------------------------------------------
-- A RR. HH., el recibo del personal que cargó Contabilidad.
create or replace function public.fn_rxh_personal_aviso_de_contabilidad()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.rxh_quien_lo_lleva() = 'Contabilidad' then
    perform public.notificar_a_permiso('rrhh.personal', 'Contabilidad cargó el recibo ' || new.numero,
      new.nombre || ' · del ' || to_char(new.periodo_desde, 'DD/MM/YYYY') || ' al ' || to_char(new.periodo_hasta, 'DD/MM/YYYY')
        || '. Ya no hace falta cargarlo; espera la aprobación de Gerencia.',
      '/rrhh/recibos-por-honorarios?ver=por-aprobar#rxh-' || new.id, 'rxh_personal', new.id, new.registrado_por);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_rxh_personal_aviso_de_contabilidad() from public, anon, authenticated;
create or replace trigger trg_rxh_personal_aviso_de_contabilidad
  after insert on public.rxh_personal
  for each row execute function public.fn_rxh_personal_aviso_de_contabilidad();

-- A quien lo cargó sin ser de RR. HH., lo que Gerencia decidió del suyo: el aviso
-- de `gerencia_decidir_rxh_personal` va solo a RR. HH.
create or replace function public.fn_rxh_personal_decision_a_quien_cargo()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if old.estado = 'POR_APROBAR' and new.estado in ('APROBADO', 'OBSERVADO')
     and not exists (select 1 from public.usuarios u join public.roles_permisos rp on rp.rol_id = u.rol_id
                      where u.id = new.registrado_por and rp.permiso_codigo = 'rrhh.personal') then
    perform public.notificar_a_usuario(new.registrado_por,
      case when new.estado = 'APROBADO' then 'Gerencia aprobó el recibo ' else 'Gerencia observó el recibo ' end || new.numero,
      new.nombre || ' · ' || case when new.estado = 'APROBADO' then 'pasa a Tesorería para su pago.' else coalesce(new.observacion, '') end,
      '/rrhh/recibos-por-honorarios?ver=' || case when new.estado = 'APROBADO' then 'por-pagar' else 'observados' end || '#rxh-' || new.id,
      'rxh_personal', new.id, new.decidido_por);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_rxh_personal_decision_a_quien_cargo() from public, anon, authenticated;
create or replace trigger trg_rxh_personal_decision_a_quien_cargo
  after update on public.rxh_personal
  for each row execute function public.fn_rxh_personal_decision_a_quien_cargo();

-- A RR. HH., el recibo de mano de obra que cargó Contabilidad.
create or replace function public.fn_recibo_mano_obra_aviso_de_contabilidad()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_sc  public.subcontratos%rowtype;
  v_sub text;
begin
  select * into v_sc from public.subcontratos where id = new.subcontrato_id;
  if v_sc.tipo = 'MANO_OBRA' and public.rxh_quien_lo_lleva() = 'Contabilidad'
     and not public.tiene_permiso('subcontratos.mano_obra') then
    select nombre into v_sub from public.subcontratistas where id = new.subcontratista_id;
    perform public.notificar_a_permiso('subcontratos.mano_obra', 'Contabilidad cargó el recibo ' || new.numero,
      coalesce(v_sub, '') || ' · ' || v_sc.numero || ' · ' || v_sc.codigo_interno || '. Ya no hace falta cargarlo.',
      '/rrhh/subcontratos/' || v_sc.id, 'recibos_honorarios', new.id, new.registrado_por);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_recibo_mano_obra_aviso_de_contabilidad() from public, anon, authenticated;
create or replace trigger trg_recibo_mano_obra_aviso_de_contabilidad
  after insert on public.recibos_honorarios
  for each row execute function public.fn_recibo_mano_obra_aviso_de_contabilidad();

-- A RR. HH., el recibo que Contabilidad anuló: el periodo (o el recibo del
-- subcontrato) vuelve a faltar, y el aviso «ya no hace falta cargarlo» dejó de
-- ser cierto. Lo anulado por RR. HH. no se le avisa a RR. HH.; en el personal,
-- se le avisa a Contabilidad si era uno que cargó ella.
create or replace function public.fn_rxh_personal_anulado_por_contabilidad()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if old.anulado_en is null and new.anulado_en is not null and public.rxh_quien_lo_lleva() = 'Contabilidad' then
    perform public.notificar_a_permiso('rrhh.personal', 'Contabilidad anuló el recibo ' || new.numero,
      new.nombre || ' · el periodo del ' || to_char(new.periodo_desde, 'DD/MM/YYYY') || ' al '
        || to_char(new.periodo_hasta, 'DD/MM/YYYY') || ' vuelve a faltar. Motivo: ' || coalesce(new.motivo_anulacion, ''),
      '/rrhh/recibos-por-honorarios?ver=anulados#rxh-' || new.id, 'rxh_personal', new.id, new.anulado_por);
  elsif old.anulado_en is null and new.anulado_en is not null and new.anulado_por is distinct from new.registrado_por
     and not exists (select 1 from public.usuarios u join public.roles_permisos rp on rp.rol_id = u.rol_id
                      where u.id = new.registrado_por and rp.permiso_codigo = 'rrhh.personal') then
    -- Y a quien lo cargó desde Contabilidad, el suyo que anuló RR. HH.
    perform public.notificar_a_usuario(new.registrado_por, 'RR. HH. anuló el recibo ' || new.numero,
      new.nombre || ' · ' || coalesce(new.motivo_anulacion, ''),
      '/rrhh/recibos-por-honorarios?ver=anulados#rxh-' || new.id, 'rxh_personal', new.id, new.anulado_por);
  end if;
  return null;
end;
$$;
revoke all on function public.fn_rxh_personal_anulado_por_contabilidad() from public, anon, authenticated;
create or replace trigger trg_rxh_personal_anulado_por_contabilidad
  after update of anulado_en on public.rxh_personal
  for each row execute function public.fn_rxh_personal_anulado_por_contabilidad();

create or replace function public.fn_recibo_mano_obra_anulado_por_contabilidad()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_sc public.subcontratos%rowtype;
begin
  if old.anulado_en is null and new.anulado_en is not null
     and public.tiene_permiso('contabilidad.cargar_rxh') and not public.tiene_permiso('subcontratos.mano_obra') then
    select * into v_sc from public.subcontratos where id = new.subcontrato_id;
    if v_sc.tipo = 'MANO_OBRA' then
      perform public.notificar_a_permiso('subcontratos.mano_obra', 'Contabilidad anuló el recibo ' || new.numero,
        v_sc.numero || ' · ' || v_sc.codigo_interno || ': vuelve a faltar. Motivo: ' || coalesce(new.motivo_anulacion, ''),
        '/rrhh/subcontratos/' || v_sc.id, 'recibos_honorarios', new.id, new.anulado_por);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.fn_recibo_mano_obra_anulado_por_contabilidad() from public, anon, authenticated;
create or replace trigger trg_recibo_mano_obra_anulado_por_contabilidad
  after update of anulado_en on public.recibos_honorarios
  for each row execute function public.fn_recibo_mano_obra_anulado_por_contabilidad();

-- 5. La mano de obra: cargar y anular ------------------------------------------------------------
select pg_temp.parchar('public.registrar_recibo_honorarios(uuid,uuid,text,date,text,numeric,boolean,text)'::regprocedure, array[
  E'  perform public.exigir_gestion_del_subcontrato(p_subcontrato_id);',
  E'  perform public.exigir_carga_de_recibo_honorarios(p_subcontrato_id);'
], array[1]);

select pg_temp.parchar('public.anular_recibo_honorarios(uuid,text)'::regprocedure, array[
  E'  perform public.exigir_gestion_del_subcontrato((select r.subcontrato_id from public.recibos_honorarios r where r.id = p_id));',
  E'  perform public.exigir_anulacion_de_recibo_honorarios(p_id);'
], array[1]);

-- Storage: Contabilidad sube el recibo de un subcontrato de mano de obra. La
-- política es la de la 20261201500000 con una puerta más; si la de la base es
-- otra, se detiene en vez de pisarla.
do $$
declare
  v_actual text;
begin
  select pg_get_expr(polwithcheck, polrelid) into v_actual from pg_policy
   where polname = 'subcontratos_subir' and polrelid = 'storage.objects'::regclass;
  if v_actual is null then
    raise exception 'Falta la política subcontratos_subir: esta base no tiene las migraciones anteriores.';
  end if;
  if position('contabilidad.cargar_rxh' in v_actual) > 0 then
    return;
  end if;
  if position('subcontratos.mano_obra' in v_actual) = 0 or position('subcontratos.gestionar' in v_actual) = 0
     or position('subcontratos.pagar' in v_actual) = 0 then
    raise exception 'La política subcontratos_subir no es la que conoce el repositorio: no se reemplaza. Avisa antes de seguir.';
  end if;
  alter policy subcontratos_subir on storage.objects with check (
    bucket_id = 'subcontratos' and owner_id = (select auth.uid())::text
    and exists (select 1 from public.subcontratos s
                 where s.id::text = split_part(objects.name, '/', 1) and s.estado <> 'ANULADO'
                   and ((select public.es_admin() or public.tiene_permiso('subcontratos.pagar'))
                        or (s.tipo = 'OTRO' and (select public.tiene_permiso('subcontratos.gestionar')))
                        or (s.tipo = 'MANO_OBRA' and (select public.tiene_permiso('subcontratos.mano_obra')))
                        or (s.tipo = 'MANO_OBRA' and (select public.tiene_permiso('contabilidad.cargar_rxh'))))));
end $$;
