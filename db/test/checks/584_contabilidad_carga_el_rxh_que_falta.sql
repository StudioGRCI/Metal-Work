-- Contabilidad carga el recibo por honorarios que RR. HH. no cargó (migración
-- 20261227100000; StudioGRCI, 2026-12-18: «si rrhh lo deja vacio lo puede
-- agregar conta», del personal y de mano de obra). Carga lo que falta y
-- nada más: el mismo número o el mismo periodo no entran dos veces; contesta y
-- anula solo lo que cargó ella; los de Administración no son suyos; RR. HH.
-- recibe el aviso y Contabilidad, lo que Gerencia decide del suyo. Cada paso con
-- el rol real —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:RRH', 'CONTABILIDAD:CON', 'GERENTE:GGE', 'ADMINISTRACION:ADM', 'TESORERIA:TES', 'ADMIN:ADM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.584@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 584', lower(replace(v, ':', '.')) || '.584@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.ruc', (select '1045584000' || d from generate_series(0, 9) d
                                     where public.ruc_es_valido('1045584000' || d) limit 1), true);
  perform set_config('prueba.ruc_mo', (select '1045584001' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1045584001' || d) limit 1), true);
  perform set_config('prueba.ruc_otro', (select '1045584002' || d from generate_series(0, 9) d
                                          where public.ruc_es_valido('1045584002' || d) limit 1), true);
  insert into public.trabajadores (nombres, apellidos, dni, planilla, creado_por)
  values ('Rosa', 'Asistente Check', '45584001', 'ADMINISTRATIVA', current_setting('prueba.recursos_humanos')::uuid)
  returning id::text into v;
  perform set_config('prueba.persona', v, true);
  foreach v in array array['rec_rrhh', 'rec_conta', 'rec_conta2', 'sub_mo', 'sc_mo', 'sub_otro', 'sc_otro', 'rh_conta', 'rh_rrhh'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid
$$;
create or replace function pg_temp.subir(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := p_carpeta || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 84000));
  return v_ruta;
end $$;
create or replace function pg_temp.avisos(p_usuario text, p_titulo text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = current_setting('prueba.' || p_usuario)::uuid and titulo like p_titulo
$$;

-- ============================================ 1. El permiso lo tiene Contabilidad, y nadie más
do $$
begin
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'contabilidad.cargar_rxh') = array['CONTABILIDAD'],
    'cargar el RxH que falta lo tiene Contabilidad y nadie más (no queda tapiado)');
end $$;

-- ============================================ 2. El personal: RR. HH. marca la ficha y carga un mes
do $$
declare v_ruta text;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('persona'), current_setting('prueba.ruc'), 1500, 'MENSUAL', false, true);
  v_ruta := pg_temp.subir('rxh-personal', pg_temp.id('persona')::text);
  perform public.rrhh_registrar_rxh_personal(pg_temp.id('rec_rrhh'), pg_temp.id('persona'), 'E001-10', current_date - 40,
    current_date - 70, current_date - 41, 1500, false, null, v_ruta);
  reset role;
end $$;

-- ============================================ 3. Contabilidad ve quiénes emiten y carga el mes que falta
do $$
declare v_ruta text; v uuid;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.trabajador_rxh where trabajador_id = pg_temp.id('persona')) = 1,
    'Contabilidad ve la ficha del RxH (RUC y monto fijo), que necesita para cargar');
  perform test.afirmar((select count(*) from public.trabajadores where id = pg_temp.id('persona')) = 0,
    'pero no lee la ficha del personal');
  perform test.afirmar((select apellidos from public.rxh_personal_quienes_emiten() where trabajador_id = pg_temp.id('persona')) = 'Asistente Check',
    'el nombre de quien emite le llega por su función');
  perform test.afirmar((select count(*) from public.rxh_personal where id = pg_temp.id('rec_rrhh')) = 1,
    'Contabilidad ve el recibo que cargó RR. HH.');
  -- No da de alta a nadie.
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 1500, ''MENSUAL'', false, true)',
      pg_temp.id('persona'), current_setting('prueba.ruc')), 'Contabilidad no marca la ficha', 'permiso');
  -- Lo que RR. HH. ya cargó no entra otra vez: ni el mismo número ni el mismo periodo.
  v_ruta := pg_temp.subir('rxh-personal', pg_temp.id('persona')::text);
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-10'', current_date - 5, current_date - 30, current_date - 1, 1500, false, null, %L)',
      gen_random_uuid(), pg_temp.id('persona'), v_ruta), 'el mismo número no entra dos veces', 'ya está cargado');
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-11'', current_date - 5, current_date - 50, current_date - 20, 1500, false, null, %L)',
      gen_random_uuid(), pg_temp.id('persona'), v_ruta), 'el periodo que ya tiene recibo no se paga dos veces', 'ya tiene el recibo');
  -- El mes que RR. HH. dejó vacío, sí.
  v := public.rrhh_registrar_rxh_personal(pg_temp.id('rec_conta'), pg_temp.id('persona'), 'E001-11', current_date - 5,
         current_date - 40, current_date - 11, 1500, false, 'Mes que faltaba', v_ruta);
  perform test.afirmar(v = pg_temp.id('rec_conta'), 'Contabilidad carga el recibo que faltaba');
  reset role;
  perform test.afirmar((select estado = 'POR_APROBAR' and registrado_por = pg_temp.id('contabilidad') from public.rxh_personal
                         where id = pg_temp.id('rec_conta')), 'nace por aprobar, como el de RR. HH., a nombre de Contabilidad');
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Contabilidad cargó el recibo E001-11') = 1,
    'a RR. HH. le llega que Contabilidad lo cargó');
  perform test.afirmar(pg_temp.avisos('gerente', 'Recibo por honorarios por aprobar:%') >= 1,
    'y a Gerencia, que lo espera para aprobar');

  -- Sobre el de RR. HH. no tiene mano.
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_anular_rxh_personal(%L, ''Lo cargó mal, se vuelve a cargar'')', pg_temp.id('rec_rrhh')),
    'Contabilidad no anula el que cargó RR. HH.', 'no lo cargaste tú');
  reset role;

  -- El administrador sigue sin cargar: carga el puesto, no el atajo de es_admin().
  perform pg_temp.como('admin');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-14'', current_date, current_date - 120, current_date - 100, 1500, false, null, %L)',
      gen_random_uuid(), pg_temp.id('persona'), pg_temp.id('persona') || '/x.pdf'), 'el administrador no carga recibos del personal', 'el administrador lo ve');
  reset role;
end $$;

-- ============================================ 4. Gerencia lo observa: le llega a Contabilidad, que contesta
do $$
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.gerencia_decidir_rxh_personal(pg_temp.id('rec_conta'), false, 'El periodo no calza con el del recibo físico');
  perform public.gerencia_decidir_rxh_personal(pg_temp.id('rec_rrhh'), false, 'Falta la firma en el recibo físico');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_responder_rxh_personal(%L, ''Ya está firmado, revisado con el recibo'')', pg_temp.id('rec_rrhh')),
    'Contabilidad no contesta lo observado del recibo de RR. HH.', 'no lo cargaste tú');
  reset role;
  perform test.afirmar(pg_temp.avisos('contabilidad', 'Gerencia observó el recibo E001-10') = 0,
    'lo que Gerencia decide del recibo de RR. HH. no le llega a Contabilidad');
  perform test.afirmar(pg_temp.avisos('contabilidad', 'Gerencia observó el recibo E001-11') = 1,
    'a Contabilidad le llega la observación del recibo que cargó');

  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.rrhh_responder_rxh_personal(pg_temp.id('rec_conta'), 'El periodo es el correcto, revisado con el recibo');
  reset role;
  perform test.afirmar((select estado from public.rxh_personal where id = pg_temp.id('rec_conta')) = 'POR_APROBAR',
    'Contabilidad contesta y el recibo vuelve a Gerencia');
  perform test.afirmar(pg_temp.avisos('gerente', 'Contabilidad contestó: recibo E001-11') = 1,
    'el aviso a Gerencia dice que contestó Contabilidad');

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.gerencia_decidir_rxh_personal(pg_temp.id('rec_conta'), true, null);
  reset role;
  perform test.afirmar(pg_temp.avisos('contabilidad', 'Gerencia aprobó el recibo E001-11') = 1,
    'y la aprobación también le llega');
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Gerencia observó el recibo E001-11') = 1
                       and pg_temp.avisos('recursos_humanos', 'Gerencia aprobó el recibo E001-11') = 1,
    'RR. HH. sigue recibiendo lo de siempre');
end $$;

-- ============================================ 5. Anula el suyo, con su motivo
do $$
declare v_ruta text;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  v_ruta := pg_temp.subir('rxh-personal', pg_temp.id('persona')::text);
  perform public.rrhh_registrar_rxh_personal(pg_temp.id('rec_conta2'), pg_temp.id('persona'), 'E001-12', current_date - 1,
    current_date - 10, current_date - 1, 1500, false, null, v_ruta);
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec_conta2'), 'Se cargó con el periodo equivocado');
  reset role;
  perform test.afirmar((select anulado_en is not null and anulado_por = pg_temp.id('contabilidad') from public.rxh_personal
                         where id = pg_temp.id('rec_conta2')), 'Contabilidad anula el que cargó ella, con su motivo');
  perform test.afirmar(pg_temp.avisos('gerente', 'Recibo anulado: E001-12') = 1
                       and (select cuerpo like '%Contabilidad lo anuló:%' from public.notificaciones
                             where usuario_id = pg_temp.id('gerente') and titulo = 'Recibo anulado: E001-12'),
    'y Gerencia deja de esperarlo, sabiendo quién lo anuló');
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Contabilidad anuló el recibo E001-12') = 1,
    'a RR. HH. le llega que Contabilidad lo anuló: el periodo vuelve a faltar');

  -- Tesorería y Administración siguen sin cargar.
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-13'', current_date, current_date, current_date, 1500, false, null, %L)',
      gen_random_uuid(), pg_temp.id('persona'), pg_temp.id('persona') || '/x.pdf'), 'Administración no carga recibos del personal', 'permiso');
  reset role;
end $$;

-- ============================================ 6. Mano de obra: carga el de un subcontrato de RR. HH.
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo'), current_setting('prueba.ruc_mo'), 'Luis Soldador Check', null, null, null, null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo'), pg_temp.id('sub_mo'), 'PLANTA', 'Soldadura de la tolva del furgón', 'PEN', 3000, null, null, 'PRD');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_otro'), current_setting('prueba.ruc_otro'), 'Taller Externo Check', null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_otro'), pg_temp.id('sub_otro'), 'PLANTA', 'Torneado de los ejes del volquete', 'PEN', 2000, null, null, 'PRD');
  reset role;
end $$;

do $$
declare v_ruta text; v uuid;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  -- No da de alta subcontratos ni subcontratistas.
  perform test.debe_fallar(format('select public.registrar_subcontrato_mano_obra(%L, %L, ''PLANTA'', ''Soldadura de las barandas'', ''PEN'', 1000, null, null, ''PRD'')',
      gen_random_uuid(), pg_temp.id('sub_mo')), 'Contabilidad no registra subcontratos', 'permiso');
  -- El de Administración no es suyo: ni el archivo sube.
  perform test.debe_fallar(format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''subcontratos'', %L, %L, ''{"mimetype":"application/pdf","size":84000}'')',
      pg_temp.id('sc_otro') || '/' || gen_random_uuid() || '.pdf', pg_temp.id('contabilidad')),
    'Contabilidad no sube archivos a un subcontrato de Administración');
  reset role;
  -- El archivo, sembrado como si hubiera subido, para ver que la función también lo rechaza.
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('subcontratos', pg_temp.id('sc_otro') || '/' || pg_temp.id('rh_conta') || '.pdf', pg_temp.id('contabilidad')::text,
          jsonb_build_object('mimetype', 'application/pdf', 'size', 84000));
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_recibo_honorarios(%L, %L, ''E001-70'', current_date, null, 500, false, %L)',
      gen_random_uuid(), pg_temp.id('sc_otro'), pg_temp.id('sc_otro') || '/' || pg_temp.id('rh_conta') || '.pdf'),
    'ni registra el recibo de un subcontrato de Administración', 'solo los recibos de los subcontratos de mano de obra');

  -- El de mano de obra, sí.
  v_ruta := pg_temp.subir('subcontratos', pg_temp.id('sc_mo')::text);
  v := public.registrar_recibo_honorarios(pg_temp.id('rh_conta'), pg_temp.id('sc_mo'), 'e001-30', current_date, 'Primer avance', 1800, true, v_ruta);
  perform test.afirmar(v = pg_temp.id('rh_conta'), 'Contabilidad carga el recibo de mano de obra que faltaba');
  perform test.afirmar((select monto_neto = 1656 and registrado_por = pg_temp.id('contabilidad') from public.recibos_honorarios
                         where id = pg_temp.id('rh_conta')), 'con su retención y a su nombre');
  perform test.debe_fallar(format('select public.registrar_recibo_honorarios(%L, %L, ''E001-30'', current_date, null, 1800, true, %L)',
      gen_random_uuid(), pg_temp.id('sc_mo'), pg_temp.subir('subcontratos', pg_temp.id('sc_mo')::text)),
    'el mismo recibo no entra dos veces', 'ya está registrado');
  reset role;
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Contabilidad cargó el recibo E001-30') = 1,
    'a RR. HH. le llega que Contabilidad cargó el de mano de obra');

  -- RR. HH. carga otro; Contabilidad no lo anula, el suyo sí.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', pg_temp.id('sc_mo')::text);
  perform public.registrar_recibo_honorarios(pg_temp.id('rh_rrhh'), pg_temp.id('sc_mo'), 'E001-31', current_date, null, 600, false, v_ruta);
  reset role;
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Contabilidad cargó el recibo E001-31') = 0,
    'lo que carga RR. HH. no se le avisa como de Contabilidad');
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.anular_recibo_honorarios(%L, ''Se cargó con otro monto'')', pg_temp.id('rh_rrhh')),
    'Contabilidad no anula el recibo que subió RR. HH.', 'no lo cargaste tú');
  perform public.anular_recibo_honorarios(pg_temp.id('rh_conta'), 'Se cargó con el monto equivocado');
  reset role;
  perform test.afirmar((select anulado_por = pg_temp.id('contabilidad') from public.recibos_honorarios where id = pg_temp.id('rh_conta')),
    'el suyo lo anula, con su motivo');
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Contabilidad anuló el recibo E001-30') = 1,
    'y a RR. HH. le llega que vuelve a faltar');
end $$;

-- ============================================ 7. RR. HH. sigue como siempre
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec_rrhh'), 'Se reemplaza por el recibo corregido');
  perform test.afirmar((select anulado_por = pg_temp.id('recursos_humanos') from public.rxh_personal where id = pg_temp.id('rec_rrhh')),
    'RR. HH. anula cualquiera de los recibos del personal, como antes');
  reset role;
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'Contabilidad anuló el recibo E001-10') = 0,
    'lo que anula RR. HH. no se le avisa como de Contabilidad');
  perform test.afirmar(pg_temp.avisos('contabilidad', 'RR. HH. anuló el recibo E001-10') = 0,
    'ni a Contabilidad, que no lo cargó');

  -- RR. HH. anula uno que cargó Contabilidad: a ella le llega.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec_conta'), 'El recibo físico vino con otro periodo');
  reset role;
  perform test.afirmar(pg_temp.avisos('contabilidad', 'RR. HH. anuló el recibo E001-11') = 1,
    'a Contabilidad le llega que RR. HH. anuló el que cargó ella');
end $$;

rollback;
