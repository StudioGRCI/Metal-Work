-- El personal que emite recibo por honorarios, con su monto fijo (migración
-- 20261214200000; observaciones de Administración, pedido 14). RR. HH. lo marca
-- en la ficha y carga el recibo de cada periodo; Gerencia lo aprueba o lo
-- observa; Tesorería paga solo el aprobado, desde la caja; lo que dice un
-- recibo no se corrige y el mismo periodo no se paga dos veces. Cada paso con el
-- rol que lo da —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:ADM', 'ADMINISTRACION:ADM', 'TESORERIA:TES', 'GERENTE:GGE', 'SUPERVISOR_GENERAL:PRD', 'ADMIN:ADM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.566@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 566', lower(replace(v, ':', '.')) || '.566@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  -- Otra persona de Tesorería, para el mismo id enviado por otra cuenta.
  v_id := gen_random_uuid();
  insert into auth.users (id, email) values (v_id, 'tesoreria2.566@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
  select v_id, 'TESORERIA2', 'Check 566', 'tesoreria2.566@prueba.local', r.id, (select id from public.areas where codigo = 'TES')
    from public.roles r where r.codigo = 'TESORERIA';
  perform set_config('prueba.tesoreria2', v_id::text, true);
  perform set_config('prueba.ruc', (select '1045566000' || d from generate_series(0, 9) d
                                     where public.ruc_es_valido('1045566000' || d) limit 1), true);
  perform set_config('prueba.ruc2', (select '1045566001' || d from generate_series(0, 9) d
                                      where public.ruc_es_valido('1045566001' || d) limit 1), true);
  perform set_config('prueba.ruc20', (select '2045566000' || d from generate_series(0, 9) d
                                       where public.ruc_es_valido('2045566000' || d) limit 1), true);
  insert into public.trabajadores (nombres, apellidos, dni, planilla, creado_por)
  values ('Rosa', 'Contadora Check', '45566001', 'ADMINISTRATIVA', current_setting('prueba.recursos_humanos')::uuid)
  returning id::text into v;
  perform set_config('prueba.persona', v, true);
  insert into public.trabajadores (nombres, apellidos, dni, planilla, creado_por)
  values ('Juan', 'Sin Ficha Check', '45566002', 'TALLER', current_setting('prueba.recursos_humanos')::uuid)
  returning id::text into v;
  perform set_config('prueba.sin_ficha', v, true);
  foreach v in array array['rec1', 'rec2', 'rec3', 'pago1', 'pago2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
select set_config('prueba.caja', test.crear_caja()::text, true);
select set_config('prueba.caja2', test.crear_caja()::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid
$$;
create or replace function pg_temp.subir(p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := p_carpeta || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('rxh-personal', v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 84000));
  return v_ruta;
end $$;
create or replace function pg_temp.rec(p_clave text) returns public.rxh_personal language sql as $$
  select * from public.rxh_personal where id = current_setting('prueba.' || p_clave)::uuid
$$;

-- ============================================ 1. Aprobar es de Gerencia, y de nadie más
do $$
begin
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'rrhh.aprobar_rxh') = array['GERENTE'],
    'aprobar los recibos del personal lo tiene Gerencia y nadie más (no queda tapiado)');
end $$;

-- ============================================ 2. La ficha: la marca RR. HH., nadie más
do $$
begin
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 1500, ''MENSUAL'', false, true)',
      pg_temp.id('persona'), current_setting('prueba.ruc')), 'Administración no marca la ficha', 'permiso');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 1500, ''MENSUAL'', false, true)',
      pg_temp.id('persona'), current_setting('prueba.ruc')), 'Gerencia aprueba, no marca la ficha', 'permiso');
  perform test.debe_fallar('insert into public.trabajador_rxh (trabajador_id, ruc, monto_fijo) values (gen_random_uuid(), ''10000000000'', 1)',
    'nadie escribe la ficha por debajo');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 1500, ''MENSUAL'', false, true)',
      pg_temp.id('persona'), current_setting('prueba.ruc20')), 'una empresa no emite RxH', 'persona natural');
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, ''10455660000'', 1500, ''MENSUAL'', false, true)',
      pg_temp.id('persona')), 'el RUC con el dígito de control mal', 'no es válido');
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 0, ''MENSUAL'', false, true)',
      pg_temp.id('persona'), current_setting('prueba.ruc')), 'el monto fijo va mayor que cero', 'monto fijo');
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('persona'), current_setting('prueba.ruc'), 1500, 'MENSUAL', false, true);
  perform test.afirmar((select monto_fijo = 1500 and activo and ruc = current_setting('prueba.ruc') from public.trabajador_rxh
                         where trabajador_id = pg_temp.id('persona')), 'RR. HH. marca la ficha con su RUC y su monto fijo');
  -- Corregir el monto fijo es volver a guardar.
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('persona'), current_setting('prueba.ruc'), 2000, 'MENSUAL', false, true);
  perform test.afirmar((select monto_fijo from public.trabajador_rxh where trabajador_id = pg_temp.id('persona')) = 2000,
    'RR. HH. corrige el monto fijo');
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 900, ''SEMANAL'', false, true)',
      pg_temp.id('sin_ficha'), current_setting('prueba.ruc')), 'un RUC es de una persona', 'ya está en la ficha');
  perform test.debe_fallar(format('delete from public.trabajador_rxh where trabajador_id = %L', pg_temp.id('persona')),
    'la ficha no se borra');
  reset role;
end $$;

-- ============================================ 3. RR. HH. carga el recibo: espera a Gerencia
do $$
declare v_ruta text; v_otra text; v uuid;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  -- Sin la marca en la ficha, no.
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-1'', current_date, current_date - 30, current_date, 900, false, null, %L)',
      gen_random_uuid(), pg_temp.id('sin_ficha'), pg_temp.id('sin_ficha') || '/x.pdf'),
    'sin la marca en la ficha no se carga', 'márcalo en su ficha');
  v_ruta := pg_temp.subir(pg_temp.id('persona')::text);
  perform set_config('prueba.ruta1', v_ruta, true);
  v := public.rrhh_registrar_rxh_personal(pg_temp.id('rec1'), pg_temp.id('persona'), 'e001-45', current_date - 1,
         date_trunc('month', current_date)::date - 31, date_trunc('month', current_date)::date - 1, 2000, true, 'Contabilidad del mes', v_ruta);
  perform test.afirmar(v = pg_temp.id('rec1'), 'RR. HH. carga el recibo');
  perform test.afirmar((pg_temp.rec('rec1')).estado = 'POR_APROBAR' and (pg_temp.rec('rec1')).numero = 'E001-45'
                       and (pg_temp.rec('rec1')).monto_fijo = 2000 and (pg_temp.rec('rec1')).monto_neto = 1840,
    'nace por aprobar, con el monto fijo de la ficha y el neto con la retención del 8 %');
  -- El mismo envío repetido devuelve lo mismo; con otro monto, lo dice.
  perform test.afirmar(public.rrhh_registrar_rxh_personal(pg_temp.id('rec1'), pg_temp.id('persona'), 'E001-45', current_date - 1,
         date_trunc('month', current_date)::date - 31, date_trunc('month', current_date)::date - 1, 2000, true, 'Contabilidad del mes', v_ruta) = pg_temp.id('rec1'),
    'el mismo recibo enviado otra vez no se registra dos veces');
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-45'', current_date - 1, %L, %L, 2100, true, null, %L)',
      pg_temp.id('rec1'), pg_temp.id('persona'), date_trunc('month', current_date)::date - 31, date_trunc('month', current_date)::date - 1, v_ruta),
    'otro envío con el mismo id lo dice', 'la primera vez que lo enviaste');
  -- Otro recibo por los mismos días, no; el mismo número, tampoco.
  v_otra := pg_temp.subir(pg_temp.id('persona')::text);
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-46'', current_date, %L, %L, 2000, true, null, %L)',
      pg_temp.id('rec2'), pg_temp.id('persona'), date_trunc('month', current_date)::date - 10, date_trunc('month', current_date)::date + 5, v_otra),
    'el mismo periodo no se paga dos veces', 'ya tiene el recibo');
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-45'', current_date, %L, %L, 2000, true, null, %L)',
      pg_temp.id('rec2'), pg_temp.id('persona'), date_trunc('month', current_date)::date, current_date, v_otra),
    'el mismo número no entra dos veces', 'ya está cargado');
  perform test.debe_fallar(format('update public.rxh_personal set monto_bruto = 1 where id = %L', pg_temp.id('rec1')),
    'nadie corrige el recibo por debajo');
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('gerente')
                                 and n.titulo like 'Recibo por honorarios por aprobar%'),
    'a Gerencia le llega el aviso');
  perform test.afirmar(not exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('tesoreria')
                                     and n.titulo like 'Recibo por honorarios%'),
    'a Tesorería no le llega nada mientras no esté aprobado');
end $$;

-- ============================================ 4. Tesorería no lo ve ni lo paga antes de Gerencia
do $$
declare v_voucher text;
begin
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.rxh_personal) = 0, 'Tesorería no ve el recibo por aprobar');
  perform test.afirmar((select count(*) from public.trabajador_rxh) = 0, 'Tesorería no ve las fichas (el monto fijo lo lee solo en el recibo aprobado que paga)');
  v_voucher := pg_temp.subir(pg_temp.id('persona')::text);
  perform set_config('prueba.voucher1', v_voucher, true);
  perform test.debe_fallar(format('select public.tesoreria_pagar_rxh_personal(%L, %L, current_date, null, %L, %L, null)',
      pg_temp.id('pago1'), pg_temp.id('rec1'), v_voucher, current_setting('prueba.caja')),
    'Tesorería no paga lo que Gerencia no aprobó', 'cuando Gerencia lo apruebe');
  reset role;
end $$;

-- ============================================ 5. Gerencia observa, RR. HH. contesta, Gerencia aprueba
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.gerencia_decidir_rxh_personal(%L, true, null)', pg_temp.id('rec1')),
    'RR. HH. no aprueba lo que carga', 'permiso');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.rxh_personal where id = pg_temp.id('rec1')) = 1, 'Gerencia ve el recibo');
  perform test.debe_fallar(format('select public.gerencia_decidir_rxh_personal(%L, false, ''corto'')', pg_temp.id('rec1')),
    'observar pide qué', '10 a 500');
  perform public.gerencia_decidir_rxh_personal(pg_temp.id('rec1'), false, 'El periodo no calza con el contrato de servicios.');
  perform test.afirmar((pg_temp.rec('rec1')).estado = 'OBSERVADO', 'Gerencia lo observa con su motivo');
  reset role;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.rrhh_responder_rxh_personal(pg_temp.id('rec1'), 'Es el mes completo de noviembre, como dice su contrato.');
  perform test.afirmar((pg_temp.rec('rec1')).estado = 'POR_APROBAR' and (pg_temp.rec('rec1')).decidido_en is null,
    'RR. HH. contesta y vuelve a Gerencia');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.gerencia_decidir_rxh_personal(pg_temp.id('rec1'), true, null);
  perform test.afirmar((pg_temp.rec('rec1')).estado = 'APROBADO', 'Gerencia lo aprueba');
  perform test.afirmar(public.gerencia_decidir_rxh_personal(pg_temp.id('rec1'), true, null) = pg_temp.id('rec1'),
    'la misma aprobación repetida no cambia nada');
  perform test.debe_fallar(format('select public.gerencia_decidir_rxh_personal(%L, false, ''Ya no me parece el monto.'')', pg_temp.id('rec1')),
    'lo aprobado no se observa después', 'ya está aprobado');
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('tesoreria')
                                 and n.titulo like 'Recibo por honorarios por pagar%'),
    'aprobado, a Tesorería le llega el aviso');
end $$;

-- ============================================ 6. Tesorería paga el neto desde la caja
do $$
declare v uuid;
begin
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.rxh_personal) = 1, 'Tesorería ve el recibo aprobado');
  -- No lee la ficha del personal: el nombre va en el recibo (lo vio el auditor: pagaba sin saber a quién).
  perform test.afirmar((select count(*) from public.trabajadores where id = pg_temp.id('persona')) = 0
                       and (select nombre from public.rxh_personal where id = pg_temp.id('rec1')) = 'CONTADORA CHECK, ROSA',
    'Tesorería no lee la ficha, pero el recibo le dice a quién paga');
  -- La cuenta de la persona: la de quien tiene un recibo aprobado sin pagar, nada más.
  reset role;
  insert into public.trabajador_cuentas (trabajador_id, banco, tipo_cuenta, numero_cuenta)
  values (pg_temp.id('persona'), 'BCP', 'AHORROS', '19100566001');
  insert into public.trabajador_cuentas (trabajador_id, banco, tipo_cuenta, numero_cuenta)
  values (pg_temp.id('sin_ficha'), 'BCP', 'AHORROS', '19100566002');
  set local role authenticated;
  perform test.afirmar((select array_agg(numero_cuenta) from public.rxh_personal_cuentas_por_pagar()) = array['19100566001'],
    'Tesorería lee la cuenta de quien tiene un recibo aprobado por pagar, y solo esa');
  v := public.tesoreria_pagar_rxh_personal(pg_temp.id('pago1'), pg_temp.id('rec1'), (now() at time zone 'America/Lima')::date,
         '00566001', current_setting('prueba.voucher1'), current_setting('prueba.caja')::uuid, null);
  perform test.afirmar(v = pg_temp.id('pago1'), 'Tesorería registra el pago');
  perform test.afirmar(public.tesoreria_pagar_rxh_personal(pg_temp.id('pago1'), pg_temp.id('rec1'), (now() at time zone 'America/Lima')::date,
         '00566001', current_setting('prueba.voucher1'), current_setting('prueba.caja')::uuid, null) = pg_temp.id('pago1'),
    'el mismo pago enviado otra vez no se registra dos veces');
  -- Con otra cuenta de la caja ya no es el mismo envío: el egreso quedó en la primera.
  perform test.debe_fallar(format('select public.tesoreria_pagar_rxh_personal(%L, %L, (now() at time zone ''America/Lima'')::date, ''00566001'', %L, %L, null)',
      pg_temp.id('pago1'), pg_temp.id('rec1'), current_setting('prueba.voucher1'), current_setting('prueba.caja2')),
    'reenviado desde otra cuenta de la caja, no se da por bueno', 'primera vez');
  reset role;
  -- Otra persona de Tesorería con el mismo id no recibe «la primera vez»: no fue ella.
  perform pg_temp.como('tesoreria2');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tesoreria_pagar_rxh_personal(%L, %L, (now() at time zone ''America/Lima'')::date, ''00566001'', %L, %L, null)',
      pg_temp.id('pago1'), pg_temp.id('rec1'), current_setting('prueba.voucher1'), current_setting('prueba.caja')),
    'otra persona con el mismo id: ya existe con otros datos', 'otros datos');
  reset role;
  perform pg_temp.como('tesoreria');
  perform test.afirmar((select monto = 1840 from public.rxh_personal_pagos where id = pg_temp.id('pago1')), 'se paga el neto');
  perform test.afirmar((select count(*) from public.movimientos_caja
                         where origen = 'PAGO_RXH_PERSONAL' and origen_id = pg_temp.id('pago1')
                           and tipo = 'EGRESO' and monto = 1840 and anulado_en is null) = 1,
    'la caja diaria deja su egreso');
  perform test.afirmar(exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('recursos_humanos')
                                 and n.titulo like 'Recibo por honorarios pagado%'),
    'a RR. HH. le llega el aviso del pago');

  -- Pagado, RR. HH. no lo anula sin que antes se anule el pago.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'rxh-personal' and name = current_setting('prueba.voucher1')) = 1,
    'RR. HH. ve el voucher');
  perform test.debe_fallar(format('select public.rrhh_anular_rxh_personal(%L, ''Se cargó con el número equivocado.'')', pg_temp.id('rec1')),
    'el recibo pagado no se anula antes que su pago', 'primero se anula ese pago');
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.tesoreria_anular_pago_rxh_personal(pg_temp.id('pago1'), 'El voucher era de otra transferencia.');
  reset role;
  perform test.afirmar((select count(*) from public.movimientos_caja
                         where origen = 'PAGO_RXH_PERSONAL' and origen_id = pg_temp.id('pago1') and anulado_en is null) = 0,
    'anulado el pago, la caja anula su egreso');

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.rrhh_anular_rxh_personal(pg_temp.id('rec1'), 'Se cargó con el número equivocado.');
  perform test.afirmar((pg_temp.rec('rec1')).anulado_en is not null, 'sin pago vigente, RR. HH. lo anula con su motivo');
  perform test.debe_fallar(format('select public.rrhh_responder_rxh_personal(%L, ''Contesto a algo anulado ya.'')', pg_temp.id('rec1')),
    'lo anulado queda como evidencia', 'anulado');
  reset role;
end $$;

-- ============================================ 7. Quien no lo lleva no lo ve, tampoco en la auditoría
do $$
begin
  perform pg_temp.como('supervisor_general');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.rxh_personal) = 0, 'Supervisión general no ve los recibos');
  perform test.afirmar((select count(*) from public.audit_log where tabla in ('trabajador_rxh', 'rxh_personal', 'rxh_personal_pagos')) = 0,
    'ni su copia en la auditoría, aunque lea la auditoría');
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'rxh-personal') = 0, 'ni sus archivos');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''rxh-personal'', %L, %L, ''{}'')',
      pg_temp.id('persona') || '/' || gen_random_uuid() || '.pdf', pg_temp.id('administracion')),
    'Administración no sube al bucket del personal');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar('select * from public.rxh_personal_cuentas_por_pagar()',
    'la cuenta bancaria de la persona no la lee Gerencia', 'permiso');
  perform test.afirmar((select count(*) from public.audit_log where tabla = 'rxh_personal') > 0,
    'Gerencia, que lo aprueba, sí lee su auditoría');
  reset role;
  -- Dejar de emitir no borra nada.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.rrhh_guardar_rxh_trabajador(pg_temp.id('persona'), null, null, null, null, false);
  perform test.afirmar((select not activo and monto_fijo = 2000 from public.trabajador_rxh where trabajador_id = pg_temp.id('persona')),
    'dejar de emitir la marca inactiva y conserva lo que tenía');
  perform test.debe_fallar(format('select public.rrhh_registrar_rxh_personal(%L, %L, ''E001-47'', current_date, current_date, current_date, 2000, true, null, %L)',
      pg_temp.id('rec3'), pg_temp.id('persona'), pg_temp.subir(pg_temp.id('persona')::text)),
    'sin la marca, ya no se carga', 'márcalo en su ficha');
  reset role;
end $$;

-- ============================================ 8. El administrador mira; Administración consulta
do $$
begin
  perform pg_temp.como('admin');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.rxh_personal) > 0, 'el administrador ve los recibos');
  perform test.debe_fallar(format('select public.rrhh_guardar_rxh_trabajador(%L, %L, 1500, ''MENSUAL'', false, true)',
      pg_temp.id('sin_ficha'), current_setting('prueba.ruc2')),
    'el administrador no marca la ficha: lo de RR. HH. lo cambia RR. HH.', 'no lo cambia');
  perform test.debe_fallar(format('select public.rrhh_anular_rxh_personal(%L, ''Prueba del administrador'')', pg_temp.id('rec1')),
    'ni anula un recibo', 'no lo cambia');
  perform test.debe_fallar(format('select public.gerencia_decidir_rxh_personal(%L, true, null)', pg_temp.id('rec1')),
    'ni lo aprueba: eso es de Gerencia', 'no lo decide');
  perform test.debe_fallar(format('select public.tesoreria_anular_pago_rxh_personal(%L, ''Prueba del administrador'')', pg_temp.id('pago1')),
    'ni anula el pago de Tesorería', 'no lo cambia');
  perform test.debe_fallar(format('select public.tesoreria_pagar_rxh_personal(%L, %L, current_date, null, %L, %L, null)',
      gen_random_uuid(), pg_temp.id('rec1'), current_setting('prueba.voucher1'), current_setting('prueba.caja')),
    'ni paga: eso es de Tesorería', 'no lo paga');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.rxh_personal) > 0 and (select count(*) from public.rxh_personal_pagos) > 0,
    'Administración, que pidió el reporte, consulta los recibos y sus pagos');
  perform test.debe_fallar(format('select public.rrhh_anular_rxh_personal(%L, ''Prueba de Administración'')', pg_temp.id('rec1')),
    'sin cargar ni anular nada', 'permiso');
  reset role;
end $$;

\echo 566 el personal con recibo por honorarios: ok
rollback;
