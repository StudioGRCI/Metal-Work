-- El estado de cuenta de los contratistas (migración 20261210630000): lo que el
-- Excel de la empresa pide de cada subcontrato de mano de obra a una fecha de
-- corte. Lo pactado, la OT y el cliente del código, el avance que reporta el
-- supervisor (el de siete días antes y el del corte), lo pagado en bruto antes de
-- la semana y en ella. Entran los vigentes y los terminados que deben algo; no
-- los anulados ni los de Administración. Lo leen RR. HH. y quien consulta los
-- subcontratos; el supervisor y Requerimientos no. Cada paso con el rol que lo
-- da —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid; v_cli uuid; v_uni uuid; v_ot uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:ADM', 'ADMINISTRACION:ADM', 'TESORERIA:TES', 'SUPERVISOR:MTZ', 'REQUERIMIENTOS:REQ', 'GERENTE:GGE'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.559@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 559', lower(replace(v, ':', '.')) || '.559@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.ruc_mo', (select '1071234559' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1071234559' || d) limit 1), true);
  perform set_config('prueba.ruc_ot', (select '1040000559' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1040000559' || d) limit 1), true);
  foreach v in array array['sub_mo', 'sub_ot', 'sc_a', 'sc_b', 'sc_c', 'sc_anulado', 'sc_ot', 'rec1', 'rec2', 'pago1', 'pago2',
                               'sc_desc', 'rec_desc', 'pago_desc', 'sc_adelanto', 'rec_adelanto', 'pago_adelanto', 'rec_extra',
                               'sc_real', 'sc_reporte', 'sc_recibo', 'rec_recibo', 'sc_garantia'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.codigo', 'CHK559_SR_O4_1_26/59', true);

  -- La unidad del código, con su OT y su cliente (el armazón, como en el check 551).
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999559011', 'TRANSPORTES DE PRUEBA 559 S.A.C.') returning id into v_cli;
  insert into public.unidades (cliente_id, codigo_interno, marca)
  values (v_cli, current_setting('prueba.codigo'), 'Prueba') returning id into v_uni;
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  values (v_cli, v_uni, true, (select id from public.sedes limit 1), 'Check 559', current_date + 30) returning id into v_ot;
  perform set_config('prueba.ot', (select numero::text from public.ordenes_trabajo where id = v_ot), true);
end $$;
select set_config('prueba.caja', test.crear_caja()::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.subir(p_subcontrato text) returns text language plpgsql as $$
declare v_ruta text := current_setting('prueba.' || p_subcontrato) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('subcontratos', v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 84000));
  return v_ruta;
end $$;
-- Tesorería paga cuando Gerencia aprobó el costo (migración 20261214100000): aquí
-- se prueba el estado de cuenta, así que Gerencia aprueba todo lo que espera.
create or replace function pg_temp.gerencia_aprueba() returns void language plpgsql as $$
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  -- Lo que aprueba es lo pactado o, si los recibos lo pasan, lo que suman.
  perform public.subcontratos_decidir_costo(s.id, true,
            greatest(s.monto, coalesce((select sum(r.monto_bruto) from public.recibos_honorarios r
                                         where r.subcontrato_id = s.id and r.anulado_en is null), 0)), null)
     from public.subcontratos s where s.costo_estado = 'POR_APROBAR' and s.estado <> 'ANULADO';
  reset role;
end $$;
create or replace function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/Lima')::date $$;
-- El avance del día que reporta el supervisor de Maestranza para un subcontrato.
create or replace function pg_temp.reportar(p_dia date, p_sub text, p_avance numeric) returns void language plpgsql as $$
begin
  perform public.registrar_reportes_diarios(p_dia, 'Avance del día', 'Sin novedad', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid()::text, 'codigo_interno', current_setting('prueba.codigo'), 'personal_general', '[]'::jsonb,
      'fotos', '[]'::jsonb, 'trabajos', jsonb_build_array(jsonb_build_object('subcontrato_id', pg_temp.id(p_sub), 'avance', p_avance,
      'personal', '[]'::jsonb)))));
end $$;

-- ============================================ 1. RR. HH. registra, el taller reporta y Tesorería paga
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo'), current_setting('prueba.ruc_mo'), 'Soldador de prueba 559',
                                                  null, null, null, null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_a'), pg_temp.id('sub_mo'), current_setting('prueba.codigo'),
                                                 'Soldadura de la tolva', 'PEN', 3000, pg_temp.hoy() - 12, null, 'MTZ');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_b'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Reparación de la mesa de corte', 'PEN', 800, null, null, 'MTZ');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_c'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Pintura del galpón', 'USD', 400, null, null, 'MTZ');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_anulado'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Registrado dos veces', 'PEN', 100, null, null, 'MTZ');
  perform public.anular_subcontrato(pg_temp.id('sc_anulado'), 'Se registró dos veces por error');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec1'), pg_temp.id('sc_a'), 'E001-1', pg_temp.hoy() - 11, 'Primer avance',
                                             2000, true, pg_temp.subir('sc_a'));
  perform public.registrar_recibo_honorarios(pg_temp.id('rec2'), pg_temp.id('sc_a'), 'E001-2', pg_temp.hoy() - 3, 'Segundo avance',
                                             500, false, pg_temp.subir('sc_a'));
  reset role;

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_ot'), current_setting('prueba.ruc_ot'), 'Electricista de prueba 559',
                                        null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_ot'), pg_temp.id('sub_ot'), current_setting('prueba.codigo'),
                                       'Instalación eléctrica', 'PEN', 800, null, null, 'MTZ');
  reset role;

  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform pg_temp.reportar(pg_temp.hoy() - 7, 'sc_a', 30);
  perform pg_temp.reportar(pg_temp.hoy() - 1, 'sc_a', 70);
  reset role;

  perform pg_temp.gerencia_aprueba();
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago1'), pg_temp.id('rec1'), pg_temp.hoy() - 10, '00559001',
                                                  pg_temp.subir('sc_a'), current_setting('prueba.caja')::uuid, null);
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago2'), pg_temp.id('rec2'), pg_temp.hoy() - 2, '00559002',
                                                  pg_temp.subir('sc_a'), current_setting('prueba.caja')::uuid, null);
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_b'), 'TERMINADO');
  reset role;
end $$;

-- ============================================ 2. Lo que RR. HH. descarga al corte de hoy
do $$
declare r record; v_n integer;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_a');
  perform test.afirmar(r.subcontratista = 'Soldador de prueba 559' and r.monto = 3000 and r.moneda = 'PEN' and r.estado = 'VIGENTE'
      and r.ot = current_setting('prueba.ot') and r.cliente = 'TRANSPORTES DE PRUEBA 559 S.A.C.'
      and r.descripcion = 'Soldadura de la tolva' and r.numero ~ '^SC-[0-9]{4}-[0-9]{4}$',
    'el subcontrato vigente va con su OT y su cliente: ' || coalesce(r.ot, '—') || ' · ' || coalesce(r.cliente, '—'));
  perform test.afirmar(r.avance_antes = 30 and r.avance_corte = 70 and r.ultimo_reporte = pg_temp.hoy() - 1,
    'el avance de hace siete días y el de hoy, como los reportó el supervisor: ' || coalesce(r.avance_antes::text, '—') || ' y '
      || coalesce(r.avance_corte::text, '—'));
  perform test.afirmar(r.pagado_antes = 2000 and r.pagado_semana = 500,
    'lo pagado va en bruto (con la retención), antes de la semana y en ella: ' || r.pagado_antes || ' y ' || r.pagado_semana);

  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_b');
  perform test.afirmar(r.estado = 'TERMINADO' and r.avance_corte = 100 and r.avance_antes is null and r.ot is null,
    'el terminado que todavía debe entra al 100 % el día que terminó, sin OT porque es de PLANTA');
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_c');
  perform test.afirmar(r.moneda = 'USD' and r.monto = 400 and r.avance_corte is null,
    'el de dólares va en dólares, y sin reportes su avance va vacío, no en 0');

  select count(*) into v_n from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e
   where e.subcontrato_id in (pg_temp.id('sc_anulado'), pg_temp.id('sc_ot'));
  perform test.afirmar(v_n = 0, 'ni el anulado ni el subcontrato de Administración');

  -- Al corte de hace siete días: el avance de ese día y el pago de esa semana.
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy() - 7) e where e.subcontrato_id = pg_temp.id('sc_a');
  perform test.afirmar(r.avance_corte = 30 and r.avance_antes is null and r.pagado_antes = 0 and r.pagado_semana = 2000,
    'a otro corte, lo de ese corte: ' || coalesce(r.avance_corte::text, '—') || ' · ' || r.pagado_antes || ' · ' || r.pagado_semana);
  select count(*) into v_n from public.estado_de_cuenta_contratistas(pg_temp.hoy() - 7) e
   where e.subcontrato_id in (pg_temp.id('sc_b'), pg_temp.id('sc_c'));
  perform test.afirmar(v_n = 0, 'lo registrado después del corte no está');

  perform test.debe_fallar('select * from public.estado_de_cuenta_contratistas(null)', 'sin fecha de corte lo dice',
    'Indica la fecha de corte');
  reset role;
end $$;

-- ============================================ 2a. La garantía de la unidad no le cambia la OT
-- La garantía y el mantenimiento van por el número de su OT (20261120500000): al
-- abrirlas, el trabajo de fabricación sigue con la suya, y el contratado para la
-- garantía encuentra la de él (20270102100000).
savepoint la_garantia_de_la_unidad;
do $$
declare r record;
begin
  insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, creado_en)
  select '55999-2027', u.cliente_id, u.id, (select id from public.sedes limit 1), 'GARANTIA', 'NORMAL', 'Garantía del check 559', now() + interval '1 minute'
    from public.unidades u where u.codigo_interno = current_setting('prueba.codigo');
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_garantia'), pg_temp.id('sub_mo'), 'OT 55999-2027',
                                                 'Resoldar la tolva por garantía', 'PEN', 300, null, null, 'MTZ');
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_a');
  perform test.afirmar(r.ot = current_setting('prueba.ot') and r.cliente = 'TRANSPORTES DE PRUEBA 559 S.A.C.',
    'con una garantía abierta después, el trabajo de fabricación sigue en su OT: ' || coalesce(r.ot, '—'));
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_garantia');
  perform test.afirmar(r.ot = '55999-2027' and r.cliente = 'TRANSPORTES DE PRUEBA 559 S.A.C.',
    'y el de la garantía, cargado al número de su OT, dice esa y su cliente: ' || coalesce(r.ot, '—') || ' · ' || coalesce(r.cliente, '—'));
  reset role;

  -- La unidad que solo entró por mantenimiento no tiene una OT que se costee con
  -- su código: el trabajo sale sin OT, pero con el cliente de la unidad.
  set local session_replication_role = replica;
  update public.ordenes_trabajo set tipo_trabajo = 'MANTENIMIENTO' where numero = current_setting('prueba.ot');
  set local session_replication_role = origin;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_a');
  perform test.afirmar(r.ot is null and r.cliente = 'TRANSPORTES DE PRUEBA 559 S.A.C.',
    'sin una OT que se costee con el código, el cliente es el de la unidad: ' || coalesce(r.ot, '—') || ' · ' || coalesce(r.cliente, '—'));
  reset role;
end $$;
rollback to savepoint la_garantia_de_la_unidad;

-- ============================================ 2b. El costo es el del costeo: terminado, lo facturado
do $$
declare r record; v_n integer;
begin
  -- Terminado con descuento hace dos semanas: pactado 1000, facturado y pagado 900.
  -- Adelanto: empieza en cinco días y ya se le pagó un recibo ayer.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_desc'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Soldadura con descuento', 'PEN', 1000, pg_temp.hoy() - 20, null, 'MTZ');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec_desc'), pg_temp.id('sc_desc'), 'E001-3', pg_temp.hoy() - 16, 'Todo',
                                             900, false, pg_temp.subir('sc_desc'));
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_adelanto'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Trabajo que empieza la otra semana', 'PEN', 1200, pg_temp.hoy() + 5, null, 'MTZ');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec_adelanto'), pg_temp.id('sc_adelanto'), 'E001-4', pg_temp.hoy() - 2, 'Adelanto',
                                             300, false, pg_temp.subir('sc_adelanto'));
  -- Un adicional: el recibo pasa lo pactado del primero (3000 + 800 de más).
  perform public.registrar_recibo_honorarios(pg_temp.id('rec_extra'), pg_temp.id('sc_a'), 'E001-5', pg_temp.hoy(), 'Adicional',
                                             1300, false, pg_temp.subir('sc_a'));
  reset role;
  perform pg_temp.gerencia_aprueba();
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago_desc'), pg_temp.id('rec_desc'), pg_temp.hoy() - 15, '00559003',
                                                  pg_temp.subir('sc_desc'), current_setting('prueba.caja')::uuid, null);
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago_adelanto'), pg_temp.id('rec_adelanto'), pg_temp.hoy() - 1, '00559004',
                                                  pg_temp.subir('sc_adelanto'), current_setting('prueba.caja')::uuid, null);
  reset role;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_desc'), 'TERMINADO');
  reset role;
  -- Terminó hace doce días (el armazón: la función sella el día de hoy).
  update public.subcontratos set terminado_en = now() - interval '12 days' where id = pg_temp.id('sc_desc');

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  select count(*) into v_n from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_desc');
  perform test.afirmar(v_n = 0, 'el terminado con descuento, ya pagado lo facturado, no queda debiendo los 100 que no se facturaron');
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy() - 12) e where e.subcontrato_id = pg_temp.id('sc_desc');
  perform test.afirmar(r.monto = 900 and r.avance_corte = 100 and r.pagado_semana = 900,
    'la semana en que terminó, sale con lo facturado (900) y no con lo pactado: ' || coalesce(r.monto::text, 'no sale'));
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy() - 13) e where e.subcontrato_id = pg_temp.id('sc_desc');
  perform test.afirmar(r.monto = 1000, 'el día antes de terminar seguía con lo pactado: ' || coalesce(r.monto::text, 'no sale'));
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_adelanto');
  perform test.afirmar(r.monto = 1200 and r.pagado_semana = 300,
    'el adelanto pagado antes del inicio pactado sale, con lo pagado: ' || coalesce(r.pagado_semana::text, 'no sale'));
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_a');
  perform test.afirmar(r.monto = 3800, 'con el adicional, el costo es lo facturado (3800), no un sobregiro sobre 3000: ' || r.monto);
  select * into r from public.estado_de_cuenta_contratistas(pg_temp.hoy() - 1) e where e.subcontrato_id = pg_temp.id('sc_a');
  perform test.afirmar(r.monto = 3000, 'el recibo de hoy no cambia el corte de ayer: ' || r.monto);
  reset role;
end $$;

-- ============================================ 2c. El trabajo que empezó antes de su inicio pactado
do $$
declare v_n integer; v text;
begin
  -- Los tres se pactan para dentro de tres días, pero el trabajo ya empezó:
  -- uno con el inicio real que marca el supervisor, otro con avance reportado y
  -- otro con un recibo emitido sin pagar todavía.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_real'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Empezó antes: inicio real', 'PEN', 1500, pg_temp.hoy() + 3, null, 'MTZ');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_reporte'), pg_temp.id('sub_mo'), current_setting('prueba.codigo'),
                                                 'Empezó antes: avance reportado', 'PEN', 1500, pg_temp.hoy() + 3, null, 'MTZ');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_recibo'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Empezó antes: recibo emitido', 'PEN', 1500, pg_temp.hoy() + 3, null, 'MTZ');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec_recibo'), pg_temp.id('sc_recibo'), 'E001-6', pg_temp.hoy() - 1, 'Primer avance',
                                             450, false, pg_temp.subir('sc_recibo'));
  reset role;
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform public.marcar_fechas_reales_subcontrato(pg_temp.id('sc_real'), pg_temp.hoy() - 4, null);
  perform pg_temp.reportar(pg_temp.hoy() - 1, 'sc_reporte', 30);
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  foreach v in array array['sc_real', 'sc_reporte', 'sc_recibo'] loop
    select count(*) into v_n from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id(v);
    perform test.afirmar(v_n = 1, v || ': el trabajo que empezó antes de su inicio pactado sale al corte de hoy');
    select count(*) into v_n from public.estado_de_cuenta_contratistas(pg_temp.hoy() - 5) e where e.subcontrato_id = pg_temp.id(v);
    perform test.afirmar(v_n = 0, v || ': antes de que empezara no sale');
  end loop;
  reset role;
end $$;

-- ============================================ 3. Quién lo lee
do $$
declare v text; v_n integer;
begin
  -- Administración y Tesorería consultan todos los subcontratos: también lo leen.
  foreach v in array array['administracion', 'tesoreria'] loop
    perform pg_temp.como(v);
    set local role authenticated;
    select count(*) into v_n from public.estado_de_cuenta_contratistas(pg_temp.hoy()) e where e.subcontrato_id = pg_temp.id('sc_a');
    perform test.afirmar(v_n = 1, v || ' lo lee');
    reset role;
  end loop;
  -- El supervisor ve el subcontrato sin montos, y Requerimientos no lo ve: el estado de cuenta, tampoco.
  foreach v in array array['supervisor', 'requerimientos'] loop
    perform pg_temp.como(v);
    set local role authenticated;
    perform test.debe_fallar(format('select * from public.estado_de_cuenta_contratistas(%L)', pg_temp.hoy()),
      v || ' no lo lee', 'No tiene el permiso para ver el estado de cuenta');
    reset role;
  end loop;
end $$;

do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.estado_de_cuenta_contratistas(date)', 'execute'),
    'anon no la ejecuta');
end $$;

rollback;
