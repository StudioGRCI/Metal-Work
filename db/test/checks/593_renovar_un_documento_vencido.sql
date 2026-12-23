-- Renovar un documento que ya venció (migración 20261230700000). La fecha
-- límite de una renovación es el día en que vence su documento: si ya venció,
-- es anterior al día en que se presenta, y el trámite tiene que poder
-- registrarse, presentarse, observarse y cerrarse igual, contado como vencido
-- hasta que se cierre. Con la cuenta del Tramitador y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA593', 'Taller prueba 593') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA593' \gset
select test.crear_usuario('Ada', 'Admin', 'admin593@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Tita', 'Trámites', 'tra593@demo.pe', 'TRAMITADOR', :'sede_id') as tra_id \gset
select test.crear_usuario('Beto', 'Trámites', 'trb593@demo.pe', 'TRAMITADOR', :'sede_id') as trb_id \gset
select test.crear_usuario('Gera', 'Gerencia', 'ger593@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select id as tipo_soat from public.tramite_tipos where nombre = 'SOAT' \gset

select set_config('prueba.tra', :'tra_id', true), set_config('prueba.trb', :'trb_id', true), set_config('prueba.ger', :'ger_id', true),
       set_config('prueba.antiguo', gen_random_uuid()::text, true), set_config('prueba.final_antiguo', gen_random_uuid()::text, true),
       set_config('prueba.del_antiguo', gen_random_uuid()::text, true),
       set_config('prueba.tipo_soat', :'tipo_soat', true),
       set_config('prueba.directo', gen_random_uuid()::text, true), set_config('prueba.despues', gen_random_uuid()::text, true),
       set_config('prueba.viejo', gen_random_uuid()::text, true), set_config('prueba.final_viejo', gen_random_uuid()::text, true),
       set_config('prueba.nuevo', gen_random_uuid()::text, true), set_config('prueba.final_nuevo', gen_random_uuid()::text, true),
       set_config('prueba.final_despues', gen_random_uuid()::text, true);
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.hoy() returns date language sql as $$
  select (now() at time zone 'America/Lima')::date;
$$;
create or replace function pg_temp.visto(p_clave text) returns timestamptz language sql volatile as $$
  select actualizado_en from public.tramites_visibles(pg_temp.id(p_clave));
$$;
create or replace function pg_temp.subir(p_tramite text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_tramite)::text || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('tramites', v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  return v_ruta;
end;
$$;

-- 0. La regla que lo impedía ya no está en ninguna de las tres, y lo demás sigue --------
select test.afirmar(
  pg_get_constraintdef((select oid from pg_constraint where conname = 'ck_tramite_datos')) !~ 'fecha_limite'
  and position('no puede ser anterior a la fecha en que se presentó.' in
        pg_get_functiondef('public.tramites_registrar(uuid, uuid, uuid, uuid, text, text, text, date, date, text)'::regprocedure)
        || pg_get_functiondef('public.tramites_actualizar(uuid, text, text, text, text, date, date, text, timestamptz)'::regprocedure)) = 0,
  'la fecha límite puede ser anterior al día en que se presenta');
select test.debe_fallar(format($q$insert into public.tramites (numero, tipo_id, tipo_nombre, se_renueva, ambito, entidad, asunto, estado, registrado_por)
    values ('TR-CHK-593', %L, 'SOAT', true, 'EMPRESA', 'Rímac', 'abc', 'POR_INICIAR', %L)$q$, :'tipo_soat', :'tra_id'),
  'el asunto corto sigue sin entrar', 'ck_tramite_datos');

set local role authenticated;
select test.como_usuario(pg_temp.id('tra'));

do $$
declare
  v record;
begin
  -- 1. El documento venció y el trámite se registra ya presentado --------------------
  perform * from public.tramites_registrar(pg_temp.id('directo'), pg_temp.id('tipo_soat'), null, null,
    'Renovación del SOAT de la camioneta 593', null, '593-1', pg_temp.hoy(), pg_temp.hoy() - 10, null);
  select * into v from public.tramites_visibles(pg_temp.id('directo'));
  perform test.afirmar(v.estado = 'EN_TRAMITE' and v.fecha_inicio = pg_temp.hoy() and v.fecha_limite = pg_temp.hoy() - 10
      and v.vencido and v.dias_para_limite = -10 and v.puede_actualizar and v.puede_concluir,
    'el del documento vencido se registra «En trámite», contado como vencido');

  -- 2. O se registra sin presentar y se presenta después, tarde ----------------------
  perform * from public.tramites_registrar(pg_temp.id('despues'), pg_temp.id('tipo_soat'), null, null,
    'Renovación del SOAT del montacargas 593', null, null, null, pg_temp.hoy() - 10, null);
  perform public.tramites_actualizar(pg_temp.id('despues'), 'EN_TRAMITE', 'Renovación del SOAT del montacargas 593', 'Rímac',
    '593-2', pg_temp.hoy() - 1, pg_temp.hoy() - 10, null, pg_temp.visto('despues'));
  perform public.tramites_actualizar(pg_temp.id('despues'), 'OBSERVADO', 'Renovación del SOAT del montacargas 593', 'Rímac',
    '593-2', pg_temp.hoy() - 1, pg_temp.hoy() - 10, 'Falta la copia de la tarjeta', pg_temp.visto('despues'));
  select * into v from public.tramites_visibles(pg_temp.id('despues'));
  perform test.afirmar(v.estado = 'OBSERVADO' and v.vencido, 'el vencido se presenta y se observa');
  perform public.tramites_concluir(pg_temp.id('final_despues'), pg_temp.id('despues'), pg_temp.subir('despues'), 'soat.pdf',
    pg_temp.hoy(), pg_temp.hoy() + 365);
  select * into v from public.tramites_visibles(pg_temp.id('despues'));
  perform test.afirmar(v.estado = 'CONCLUIDO' and v.vigente_hasta = pg_temp.hoy() + 365 and not v.vencido,
    'y se cierra con su documento nuevo: ya no está vencido');

  -- 3. «Renovar ahora» sobre un documento que ya venció, hasta el final ---------------
  perform * from public.tramites_registrar(pg_temp.id('viejo'), pg_temp.id('tipo_soat'), null, null,
    'SOAT del camión de reparto 593', null, null, pg_temp.hoy() - 400, null, null);
  perform public.tramites_concluir(pg_temp.id('final_viejo'), pg_temp.id('viejo'), pg_temp.subir('viejo'), 'soat-viejo.pdf',
    pg_temp.hoy() - 380, pg_temp.hoy() - 15);
  perform test.afirmar((select puede_renovar from public.tramites_visibles(pg_temp.id('viejo'))), 'el concluido con el documento vencido ofrece renovarlo');
  perform * from public.tramites_renovar(pg_temp.id('viejo'), pg_temp.id('nuevo'));
  select * into v from public.tramites_visibles(pg_temp.id('nuevo'));
  perform test.afirmar(v.estado = 'POR_INICIAR' and v.fecha_limite = pg_temp.hoy() - 15 and v.vencido,
    'su renovación nace con la fecha en que venció');
  perform public.tramites_actualizar(pg_temp.id('nuevo'), 'EN_TRAMITE', v.asunto, v.entidad, '593-3',
    pg_temp.hoy(), v.fecha_limite, null, v.actualizado_en);
  perform public.tramites_concluir(pg_temp.id('final_nuevo'), pg_temp.id('nuevo'), pg_temp.subir('nuevo'), 'soat-nuevo.pdf',
    pg_temp.hoy(), pg_temp.hoy() + 365);
  perform test.afirmar((select estado = 'CONCLUIDO' and not vencido from public.tramites_visibles(pg_temp.id('nuevo'))),
    'la renovación del vencido se presenta y se cierra sin tocar su fecha límite');

  -- 4. Lo que la regla sí cuidaba sigue cuidado ---------------------------------------
  perform test.debe_fallar(format($q$select * from public.tramites_registrar(%L, %L, null, null, 'SOAT de la camioneta', null, null, %L, %L, null)$q$,
      gen_random_uuid(), pg_temp.id('tipo_soat'), pg_temp.hoy() + 1, pg_temp.hoy() - 10),
    'presentarlo en el futuro sigue sin entrar', 'no puede ser futura');
  perform test.debe_fallar(format($q$select public.tramites_actualizar(%L, 'EN_TRAMITE', 'Renovación del SOAT de la camioneta 593', 'Rímac', null, null, %L, null, %L)$q$,
      pg_temp.id('directo'), pg_temp.hoy() - 10, pg_temp.visto('directo')),
    '«En trámite» sigue pidiendo la fecha en que se presentó', 'Pon la fecha en que se presentó');

  -- 5. Y el año mal tecleado, que esa regla atajaba de paso -----------------------------
  perform test.debe_fallar(format($q$select * from public.tramites_registrar(%L, %L, null, null, 'SOAT de la camioneta', null, null, %L, '0026-12-10', null)$q$,
      gen_random_uuid(), pg_temp.id('tipo_soat'), pg_temp.hoy()),
    'el año 0026 no entra al registrar', 'revisa el año');
  perform test.debe_fallar(format($q$select public.tramites_actualizar(%L, 'EN_TRAMITE', 'Renovación del SOAT de la camioneta 593', 'Rímac', '593-1', %L, '0026-12-10', null, %L)$q$,
      pg_temp.id('directo'), pg_temp.hoy(), pg_temp.visto('directo')),
    'ni al actualizar', 'revisa el año');
  -- La renovación de un documento vencido hace más de diez años trae esa fecha sin que nadie la escriba: se lleva igual.
  perform * from public.tramites_registrar(pg_temp.id('antiguo'), pg_temp.id('tipo_soat'), null, null,
    'SOAT del tractor antiguo 593', null, null, pg_temp.hoy() - 5000, null, null);
  perform public.tramites_concluir(pg_temp.id('final_antiguo'), pg_temp.id('antiguo'), pg_temp.subir('antiguo'), 'soat-antiguo.pdf',
    pg_temp.hoy() - 4900, pg_temp.hoy() - 4500);
  perform * from public.tramites_renovar(pg_temp.id('antiguo'), pg_temp.id('del_antiguo'));
  select * into v from public.tramites_visibles(pg_temp.id('del_antiguo'));
  perform public.tramites_actualizar(pg_temp.id('del_antiguo'), 'EN_TRAMITE', v.asunto, v.entidad, null,
    pg_temp.hoy(), v.fecha_limite, null, v.actualizado_en);
  perform test.afirmar((select estado = 'EN_TRAMITE' and fecha_limite = pg_temp.hoy() - 4500 from public.tramites_visibles(pg_temp.id('del_antiguo'))),
    'la renovación del vencido hace doce años se presenta con la fecha de su documento');
end;
$$;

-- 6. Gerencia lo consulta vencido y no lo toca -------------------------------------------
select test.como_usuario(pg_temp.id('ger'));
select test.afirmar((select vencido and not puede_actualizar and not puede_concluir from public.tramites_visibles(pg_temp.id('directo'))),
  'Gerencia lo ve vencido, sin botones');
select test.debe_fallar(format($q$select * from public.tramites_registrar(%L, %L, null, null, 'SOAT de la camioneta', null, null, %L, %L, null)$q$,
    gen_random_uuid(), pg_temp.id('tipo_soat'), pg_temp.hoy(), pg_temp.hoy() - 10),
  'Gerencia no registra', 'No tienes permiso');

reset role;

-- 7. El aviso de la renovación, al otro Tramitador, dice que el documento venció ----------
select test.afirmar(
  (select cuerpo like '%El documento del TR-% venció el ' || to_char(pg_temp.hoy() - 15, 'DD/MM/YYYY') || '. La abrió Tita Trámites%'
     from public.notificaciones where usuario_id = pg_temp.id('trb') and origen_id = pg_temp.id('nuevo') and titulo like 'Renovación abierta: %'),
  'el aviso de la renovación dice «venció el», no «vale hasta el»');
rollback;
