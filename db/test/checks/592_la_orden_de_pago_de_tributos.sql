-- La orden de pago de tributos (migraciones 20261230600000 y 20261230601000;
-- StudioGRCI, 2026-12-22). Contabilidad la emite con su declaración; Gerencia la
-- aprueba o la rechaza; Tesorería paga entera la aprobada, desde la caja; la
-- rechazada se vuelve a emitir; el mismo mes no se paga dos veces sin decir por
-- qué; no lleva código interno; y avisa antes de vencer a quien le toca el paso.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid; v_rol text;
begin
  foreach v in array array['contabilidad:CONTABILIDAD', 'contabilidad2:CONTABILIDAD', 'gerente:GERENTE', 'tesoreria:TESORERIA',
                           'tesoreria2:TESORERIA', 'administracion:ADMINISTRACION', 'supervisor_general:SUPERVISOR_GENERAL', 'admin:ADMIN'] loop
    v_id := gen_random_uuid();
    v_rol := split_part(v, ':', 2);
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 1) || '.592@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, upper(split_part(v, ':', 1)), 'Check 592', split_part(v, ':', 1) || '.592@prueba.local', r.id,
           (select id from public.areas order by codigo limit 1)
      from public.roles r where r.codigo = v_rol;
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  foreach v in array array['igv', 'renta', 'renta2', 'essalud', 'otro', 'saldo', 'anual', 'pago1', 'pago2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  -- El mes que se declara: el anterior.
  perform set_config('prueba.mes', ((date_trunc('month', now() at time zone 'America/Lima') - interval '1 month')::date)::text, true);
  -- Un miércoles sin feriados alrededor: viernes faltan 5; lunes, 2; martes, 1; miércoles, vence; jueves, vencida.
  perform set_config('prueba.vence', (
    select d::text from generate_series(current_date + 12, current_date + 200, interval '1 day') g(x), lateral (select g.x::date as d) s
     where extract(isodow from d) = 3
       and public.es_laborable(d - 5) and public.es_laborable(d - 2) and public.es_laborable(d - 1)
       and public.es_laborable(d) and public.es_laborable(d + 1)
     order by d limit 1), true);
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
create or replace function pg_temp.dia(p_clave text) returns date language sql as $$
  select current_setting('prueba.' || p_clave)::date
$$;
create or replace function pg_temp.subir(p_carpeta uuid) returns text language plpgsql as $$
declare v_ruta text := p_carpeta || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('tributos', v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 84000));
  return v_ruta;
end $$;
create or replace function pg_temp.opt(p_clave text) returns public.ordenes_tributo language sql as $$
  select * from public.ordenes_tributo where id = current_setting('prueba.' || p_clave)::uuid
$$;
create or replace function pg_temp.avisos(p_quien text, p_titulo text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones n where n.usuario_id = current_setting('prueba.' || p_quien)::uuid and n.titulo like p_titulo
$$;

-- ============================================ 1. Cada permiso es de su puesto, y ninguno queda tapiado
do $$
begin
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'tributos.emitir') = array['CONTABILIDAD'], 'emitir es de Contabilidad y de nadie más');
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'tributos.aprobar') = array['GERENTE'], 'aprobar es de Gerencia y de nadie más');
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'tesoreria.registrar_pagos') = array['TESORERIA'], 'pagar es de Tesorería y de nadie más');
end $$;

-- ============================================ 2. Contabilidad emite: nace por aprobar, con su número
do $$
declare v_ruta text; v_otra text; v_vence date := pg_temp.dia('vence'); v_mes date := pg_temp.dia('mes'); v_ultimo bigint;
begin
  select correlativo_actual into v_ultimo from public.series_documentarias where tipo = 'ORDEN_TRIBUTO';
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  v_ruta := pg_temp.subir(pg_temp.id('igv'));
  perform set_config('prueba.ruta_igv', v_ruta, true);
  -- Lo que falta o está mal se dice antes de gastar un número.
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''MULTA'', null, %L, 1000, %L, null, %L, null)', pg_temp.id('igv'), v_mes, v_vence, v_ruta),
    'un tributo que no está en la lista', 'Elige qué tributo');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, null, 1000, %L, null, %L, null)', pg_temp.id('igv'), v_vence, v_ruta),
    'sin mes', 'mes que se declara');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1000, %L, null, %L, null)', pg_temp.id('igv'),
      (date_trunc('month', pg_temp.dia('hoy')) + interval '1 month')::date, v_vence, v_ruta), 'un mes que no empieza', 'todavía no empieza');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 0, %L, null, %L, null)', pg_temp.id('igv'), v_mes, v_vence, v_ruta),
    'monto cero', 'mayor que cero');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1000, null, null, %L, null)', pg_temp.id('igv'), v_mes, v_ruta),
    'sin vencimiento', 'en que vence');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1000, %L, null, null, null)', pg_temp.id('igv'), v_mes, v_vence),
    'sin declaración', 'adjuntar el archivo');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''OTRO'', null, %L, 1000, %L, null, %L, null)', pg_temp.id('igv'), v_mes, v_vence, v_ruta),
    'otro tributo dice cuál', 'qué tributo es');

  perform test.afirmar(public.tributos_emitir(pg_temp.id('igv'), 'IGV', 'sobra', v_mes + 14, 1000, v_vence, null, v_ruta, null) = pg_temp.id('igv'),
    'Contabilidad emite la orden');
  perform test.afirmar((pg_temp.opt('igv')).estado = 'POR_APROBAR' and (pg_temp.opt('igv')).periodo = v_mes
                       and (pg_temp.opt('igv')).detalle is null and (pg_temp.opt('igv')).monto = 1000,
    'nace por aprobar, con el primer día del mes y el monto tal cual, sin IGV encima');
  perform test.afirmar((pg_temp.opt('igv')).numero = 'OPT-' || lpad((v_ultimo + 1)::text, 4, '0') || '-' || to_char(now(), 'YYYY'),
    'toma su número de la serie: ' || (pg_temp.opt('igv')).numero);
  -- El mismo envío repetido devuelve lo mismo y no gasta otro número; con otro monto, lo dice.
  perform test.afirmar(public.tributos_emitir(pg_temp.id('igv'), 'IGV', null, v_mes, 1000, v_vence, null, v_ruta, null) = pg_temp.id('igv'),
    'la misma orden enviada otra vez no se emite dos veces');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1100, %L, null, %L, null)', pg_temp.id('igv'), v_mes, v_vence, v_ruta),
    'otro envío con el mismo id lo dice', 'la primera vez que la enviaste');
  -- El mismo mes no se paga dos veces sin decir por qué.
  v_otra := pg_temp.subir(pg_temp.id('saldo'));
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 200, %L, ''  '', %L, null)', pg_temp.id('saldo'), v_mes, v_vence, v_otra),
    'el IGV del mismo mes, otra vez', 'ya tiene la orden');
  perform public.tributos_emitir(pg_temp.id('saldo'), 'IGV', null, v_mes, 200, v_vence, 'saldo por la rectificatoria', v_otra, null);
  perform test.afirmar((pg_temp.opt('saldo')).nota = 'SALDO POR LA RECTIFICATORIA', 'con su nota sí entra, y va en mayúsculas');
  -- Un archivo ya adjunto a una orden no sirve para otra, ni el de otra carpeta.
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''ESSALUD'', null, %L, 300, %L, null, %L, null)', pg_temp.id('essalud'), v_mes, v_vence, v_ruta),
    'la declaración es de su orden', 'adjuntar el archivo');
  -- La renta anual guarda su año.
  perform public.tributos_emitir(pg_temp.id('anual'), 'RENTA_ANUAL', null, make_date(extract(year from pg_temp.dia('hoy'))::integer - 1, 3, 1), 5000, v_vence, null,
    pg_temp.subir(pg_temp.id('anual')), null);
  perform test.afirmar((pg_temp.opt('anual')).periodo = make_date(extract(year from pg_temp.dia('hoy'))::integer - 1, 12, 1), 'la renta anual es de su año');
  perform public.tributos_emitir(pg_temp.id('otro'), 'OTRO', '  senati ', v_mes, 450.5, v_vence, null, pg_temp.subir(pg_temp.id('otro')), null);
  perform test.afirmar((pg_temp.opt('otro')).detalle = 'SENATI', 'otro tributo dice cuál, en mayúsculas');
  -- Nada se escribe por debajo.
  perform test.debe_fallar(format('update public.ordenes_tributo set monto = 1 where id = %L', pg_temp.id('igv')), 'nadie corrige la orden por debajo');
  perform test.debe_fallar(format('delete from public.ordenes_tributo where id = %L', pg_temp.id('igv')), 'ni la borra');
  perform test.debe_fallar('select public.siguiente_correlativo(''ORDEN_TRIBUTO'', ''001'', null)', 'ni gasta un número a mano');
  -- La declaración anotada no se quita; la suelta, sí.
  delete from storage.objects where bucket_id = 'tributos' and name = v_ruta;
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'tributos' and name = v_ruta) = 1, 'la declaración de una orden no se quita');
  v_otra := pg_temp.subir(gen_random_uuid());
  delete from storage.objects where bucket_id = 'tributos' and name = v_otra;
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'tributos' and name = v_otra) = 0, 'la que ninguna orden nombra, sí');
  reset role;
  perform test.debe_fallar(format('update public.ordenes_tributo set monto = 1 where id = %L', pg_temp.id('igv')), 'ni la base la corrige', 'no se corrige');
  perform test.debe_fallar(format('delete from public.ordenes_tributo where id = %L', pg_temp.id('igv')), 'ni la borra', 'no se borra');
  perform test.afirmar(pg_temp.avisos('gerente', 'Tributo por aprobar: %') = 4, 'a Gerencia le llega un aviso por orden');
  perform test.afirmar(pg_temp.avisos('tesoreria', '%') = 0, 'a Tesorería, nada mientras no se apruebe');

  -- Otra cuenta con el mismo id no recibe «la primera vez»: no fue ella.
  perform pg_temp.como('contabilidad2');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1000, %L, null, %L, null)', pg_temp.id('igv'), v_mes, v_vence, v_ruta),
    'otra persona con el mismo id', 'otros datos');
  reset role;
end $$;

-- ============================================ 3. Quien no emite no emite; quien no decide no decide
do $$
declare v_ruta text;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1, %L, null, ''x'', null)', gen_random_uuid(), pg_temp.dia('mes'), pg_temp.dia('vence')),
    'Gerencia no emite', 'emite y las anula Contabilidad');
  perform test.debe_fallar(format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''tributos'', %L, %L, ''{}'')',
      pg_temp.id('igv') || '/' || gen_random_uuid() || '.pdf', pg_temp.id('gerente')), 'ni sube archivos');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_decidir(%L, true, null)', pg_temp.id('igv')), 'Contabilidad no aprueba lo que emite', 'Gerencia');
  reset role;
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo) >= 4, 'Tesorería ve las que vienen, para juntar el dinero');
  perform test.debe_fallar(format('select public.tributos_decidir(%L, true, null)', pg_temp.id('igv')), 'Tesorería no aprueba', 'Gerencia');
  perform test.debe_fallar(format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''tributos'', %L, %L, ''{}'')',
      pg_temp.id('igv') || '/' || gen_random_uuid() || '.pdf', pg_temp.id('tesoreria')), 'ni sube la constancia de una sin aprobar');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''1'', ''x'', %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), pg_temp.dia('hoy'), pg_temp.id('caja')),
    'ni la paga', 'cuando Gerencia la apruebe');
  reset role;
end $$;

-- ============================================ 4. Gerencia rechaza; Contabilidad la vuelve a emitir
do $$
declare v_vence date := pg_temp.dia('vence'); v_mes date := pg_temp.dia('mes');
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_emitir(pg_temp.id('renta'), 'RENTA_MENSUAL', null, v_mes, 700, v_vence, null, pg_temp.subir(pg_temp.id('renta')), null);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'tributos' and name = (pg_temp.opt('renta')).declaracion_ruta) = 1,
    'Gerencia abre la declaración');
  perform test.debe_fallar(format('select public.tributos_decidir(%L, false, ''mal'')', pg_temp.id('renta')), 'rechazar pide el motivo', '10 a 500');
  perform public.tributos_decidir(pg_temp.id('renta'), false, 'El monto no es el de la declaración.');
  perform test.afirmar((pg_temp.opt('renta')).estado = 'RECHAZADA', 'Gerencia la rechaza con su motivo');
  perform test.afirmar(public.tributos_decidir(pg_temp.id('renta'), false, 'El monto no es el de la declaración.') = pg_temp.id('renta'),
    'el mismo rechazo repetido no cambia nada');
  perform test.debe_fallar(format('select public.tributos_decidir(%L, true, null)', pg_temp.id('renta')), 'lo rechazado no se aprueba después', 'ya está rechazada');
  reset role;
  perform test.debe_fallar(format('update public.ordenes_tributo set estado = ''APROBADA'', motivo_rechazo = null where id = %L', pg_temp.id('renta')),
    'ni por debajo', 'esa decisión no se cambia');
  perform test.afirmar(pg_temp.avisos('contabilidad', 'Gerencia rechazó la orden %') = 1 and pg_temp.avisos('contabilidad2', 'Gerencia rechazó la orden %') = 1,
    'a Contabilidad le llega el rechazo');

  -- La nueva dice a cuál rechazada reemplaza, sin pedir nota; callada, se le pregunta.
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''RENTA_MENSUAL'', null, %L, 720, %L, null, %L, null)', pg_temp.id('renta2'), v_mes, v_vence,
      pg_temp.subir(pg_temp.id('renta2'))), 'sin decir si la reemplaza no sale', 'Gerencia rechazó la orden');
  perform public.tributos_emitir(pg_temp.id('renta2'), 'RENTA_MENSUAL', null, v_mes, 720, v_vence, null, pg_temp.subir(pg_temp.id('renta2')), pg_temp.id('renta'));
  perform test.afirmar((pg_temp.opt('renta2')).corrige_a = pg_temp.id('renta'), 'la nueva nombra a la rechazada');
  perform test.afirmar(public.tributos_emitir(pg_temp.id('renta2'), 'RENTA_MENSUAL', null, v_mes, 720, v_vence, null,
      (pg_temp.opt('renta2')).declaracion_ruta, pg_temp.id('renta')) = pg_temp.id('renta2'), 'el mismo envío repetido no emite otra');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''RENTA_MENSUAL'', null, %L, 720, %L, null, %L, null)', pg_temp.id('renta2'), v_mes, v_vence,
      (pg_temp.opt('renta2')).declaracion_ruta), 'y sin decir a cuál reemplaza ya no es el mismo', 'la primera vez');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''RENTA_MENSUAL'', null, %L, 730, %L, ''otra'', %L, %L)', pg_temp.id('essalud'), v_mes, v_vence,
      pg_temp.subir(pg_temp.id('essalud')), pg_temp.id('renta')), 'la rechazada se reemplaza una sola vez', 'ya se volvió a emitir');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''ESSALUD'', null, %L, 730, %L, null, %L, %L)', pg_temp.id('essalud'), v_mes, v_vence,
      pg_temp.subir(pg_temp.id('essalud')), pg_temp.id('igv')), 'solo se reemplaza una rechazada', 'ya no está rechazada');
  reset role;
end $$;

-- ============================================ 5. Aprobada, Tesorería la paga entera desde la caja
do $$
declare v_ruta text; v_hoy date := pg_temp.dia('hoy');
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tributos_decidir(pg_temp.id('igv'), true, null);
  perform test.afirmar((pg_temp.opt('igv')).estado = 'APROBADA', 'Gerencia la aprueba');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''1'', ''x'', %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, pg_temp.id('caja')),
    'Gerencia no paga', 'los paga Tesorería');
  reset role;
  perform test.afirmar(pg_temp.avisos('tesoreria', 'Tributo por pagar: %') = 1, 'aprobada, a Tesorería le llega el aviso');

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  v_ruta := pg_temp.subir(pg_temp.id('igv'));
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''  '', %L, %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, v_ruta, pg_temp.id('caja')),
    'sin número de operación', 'número de operación');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00590'', %L, %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy + 1, v_ruta, pg_temp.id('caja')),
    'mañana no es un día de pago', 'día del pago');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00590'', %L, null, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, v_ruta),
    'sin la cuenta de la que salió', 'Elige la cuenta');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00590'', %L, %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy,
      (pg_temp.opt('igv')).declaracion_ruta, pg_temp.id('caja')), 'la declaración no es la constancia', 'vuelve a adjuntarlo');
  perform test.afirmar(public.tributos_pagar(pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, ' 00590 ', v_ruta, pg_temp.id('caja'), null) = pg_temp.id('pago1'),
    'Tesorería registra el pago');
  perform test.afirmar(public.tributos_pagar(pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, '00590', v_ruta, pg_temp.id('caja'), null) = pg_temp.id('pago1'),
    'el mismo pago enviado otra vez no se registra dos veces');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00590'', %L, %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, v_ruta, pg_temp.id('caja2')),
    'reenviado desde otra cuenta, no se da por bueno', 'primera vez');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00591'', %L, %L, null)', pg_temp.id('pago2'), pg_temp.id('igv'), v_hoy,
      pg_temp.subir(pg_temp.id('igv')), pg_temp.id('caja')), 'no se paga dos veces', 'ya está pagada');
  perform test.debe_fallar(format('select public.tributos_anular(%L, ''Se emitió por error.'')', pg_temp.id('igv')), 'Tesorería no anula la orden', 'Contabilidad');
  reset role;
  perform pg_temp.como('tesoreria2');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00590'', %L, %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, v_ruta, pg_temp.id('caja')),
    'otra persona con el mismo id', 'otros datos');
  reset role;
  perform test.afirmar((select count(*) from public.movimientos_caja
                         where origen = 'PAGO_TRIBUTO' and origen_id = pg_temp.id('pago1') and caja_id = pg_temp.id('caja')
                           and tipo = 'EGRESO' and monto = 1000 and operacion = '00590' and codigo_interno is null and anulado_en is null) = 1,
    'la caja diaria deja su egreso, sin código interno: no es costo de ninguna unidad');
  perform test.afirmar(pg_temp.avisos('contabilidad', 'Tributo pagado: %') = 1, 'a Contabilidad le llega el aviso del pago');

  -- Contabilidad abre la constancia, y no anula la orden mientras el pago siga vigente.
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'tributos' and name = v_ruta) = 1, 'Contabilidad ve la constancia');
  perform test.afirmar((select count(*) from public.movimientos_caja where origen = 'PAGO_TRIBUTO') = 0, 'pero no la caja');
  perform test.debe_fallar(format('select public.tributos_anular(%L, ''Se emitió por error.'')', pg_temp.id('igv')),
    'la pagada no se anula antes que su pago', 'primero se anula ese pago');
  perform test.debe_fallar(format('select public.tributos_anular_pago(%L, ''Se pagó por error.'')', pg_temp.id('pago1')), 'ni anula el pago', 'Tesorería');
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_anular_pago(%L, ''corto'')', pg_temp.id('pago1')), 'anular pide el motivo', '10 a 500');
  perform public.tributos_anular_pago(pg_temp.id('pago1'), 'La constancia era de otra operación.');
  perform test.afirmar(public.tributos_anular_pago(pg_temp.id('pago1'), 'La constancia era de otra operación.') = pg_temp.id('pago1'),
    'la misma anulación repetida no cambia nada');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00590'', %L, %L, null)', pg_temp.id('pago1'), pg_temp.id('igv'), v_hoy, v_ruta, pg_temp.id('caja')),
    'el pago anulado no vuelve con el mismo envío', 'después se anuló');
  perform public.tributos_pagar(pg_temp.id('pago2'), pg_temp.id('igv'), v_hoy, '00592', pg_temp.subir(pg_temp.id('igv')), pg_temp.id('caja'), null);
  perform test.afirmar((select count(*) from public.ordenes_tributo_pagos where orden_id = pg_temp.id('igv') and anulado_en is null) = 1,
    'anulado el pago, se registra el bueno');
  reset role;
  perform test.afirmar((select count(*) from public.movimientos_caja where origen = 'PAGO_TRIBUTO' and origen_id = pg_temp.id('pago1') and anulado_en is null) = 0,
    'la caja anuló el egreso del primero');
  -- El egreso anotado a mano igual al del sistema lo nombra bien.
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_movimiento_caja(%L, %L, %L, ''EGRESO'', 1000, ''IGV del mes'', null, ''00592'', null)',
      gen_random_uuid(), pg_temp.id('caja'), v_hoy), 'el mismo egreso a mano se cuenta una vez', 'pago de una orden de tributos');
  reset role;
end $$;

-- ============================================ 6. Contabilidad anula, y queda como evidencia
do $$
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_anular(%L, ''corto'')', pg_temp.id('saldo')), 'anular pide el motivo', '10 a 500');
  perform public.tributos_anular(pg_temp.id('saldo'), 'La rectificatoria salió sin saldo.');
  perform test.afirmar((pg_temp.opt('saldo')).anulada_en is not null and (pg_temp.opt('saldo')).anulada_por = pg_temp.id('contabilidad'),
    'Contabilidad la anula, con quién y cuándo');
  perform test.debe_fallar(format('select public.tributos_anular(%L, ''Otro motivo distinto.'')', pg_temp.id('saldo')), 'anulada no se vuelve a anular', 'ya está anulada');
  reset role;
  perform test.debe_fallar(format('update public.ordenes_tributo set motivo_anulacion = ''Otro motivo distinto.'' where id = %L', pg_temp.id('saldo')),
    'la anulada queda como evidencia', 'queda como evidencia');
  perform test.afirmar(pg_temp.avisos('gerente', 'Orden de tributos anulada: %') = 1, 'Gerencia, que la esperaba, se entera');
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_decidir(%L, true, null)', pg_temp.id('saldo')), 'la anulada ya no se decide', 'anuló la orden');
  reset role;
end $$;

-- ============================================ 7. Quien no la lleva no la ve; el administrador mira
do $$
begin
  perform pg_temp.como('supervisor_general');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo) = 0 and (select count(*) from public.ordenes_tributo_pagos) = 0,
    'Supervisión general no ve las órdenes ni sus pagos');
  perform test.afirmar((select count(*) from public.audit_log where tabla in ('ordenes_tributo', 'ordenes_tributo_pagos')) = 0,
    'ni su copia en la auditoría');
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'tributos') = 0, 'ni sus archivos');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo) = 0, 'Administración tampoco: son de Contabilidad, Gerencia y Tesorería');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.audit_log where tabla = 'ordenes_tributo') > 0, 'Gerencia, que las aprueba, sí lee su auditoría');
  perform test.debe_fallar('select * from public.orden_tributo_avisos', 'los avisos los escribe y los lee solo el sistema');
  reset role;
  perform pg_temp.como('admin');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo) > 0, 'el administrador las ve');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1, %L, null, ''x'', null)', gen_random_uuid(), pg_temp.dia('mes'), pg_temp.dia('vence')),
    'pero no emite', 'Contabilidad');
  perform test.debe_fallar(format('select public.tributos_decidir(%L, true, null)', pg_temp.id('otro')), 'ni decide', 'Gerencia');
  perform test.debe_fallar(format('select public.tributos_anular_pago(%L, ''Prueba del administrador'')', pg_temp.id('pago2')), 'ni toca el pago', 'Tesorería');
  reset role;
end $$;

-- ============================================ 8. Avisa antes de vencer a quien le toca el paso, sin repetir
-- Quedan sin pagar: «renta2», «anual» y «otro» (por aprobar). «otro» se aprueba y
-- «essalud» se rechaza, para que cada una espere a un área distinta.
do $$
declare v_vence date := pg_temp.dia('vence'); v_mes date := pg_temp.dia('mes'); v_n integer; v_antes bigint; v_dia date;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_emitir(pg_temp.id('essalud'), 'ESSALUD', null, v_mes, 300, v_vence, null, pg_temp.subir(pg_temp.id('essalud')), null);
  perform public.tributos_anular(pg_temp.id('anual'), 'Se declara en marzo, no ahora.');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tributos_decidir(pg_temp.id('otro'), true, null);
  perform public.tributos_decidir(pg_temp.id('essalud'), false, 'Falta la planilla del mes.');
  perform test.debe_fallar('select * from public.revisar_tributos()', 'la revisión la corre el sistema, no la gente');
  reset role;

  select ordenes into v_n from public.revisar_tributos(v_vence - 6) where tipo = 'POR_VENCER';
  perform test.afirmar(v_n = 0, 'a 6 días todavía no avisa');
  select ordenes into v_n from public.revisar_tributos(v_vence - 5) where tipo = 'POR_VENCER';
  perform test.afirmar(v_n = 3, 'a 5 días avisa de las tres sin pagar, y no de la pagada, la anulada ni la reemplazada: ' || v_n);
  perform test.afirmar(pg_temp.avisos('gerente', 'Vence en 5 días: %') = 1 and pg_temp.avisos('tesoreria', 'Vence en 5 días: %') = 1
                       and pg_temp.avisos('contabilidad', 'Vence en 5 días: %') = 1,
    'la que espera aprobación, a Gerencia; la aprobada, a Tesorería; la rechazada, a Contabilidad');
  select ordenes into v_n from public.revisar_tributos(v_vence - 5) where tipo = 'POR_VENCER';
  perform test.afirmar(v_n = 0, 'el mismo día no repite');
  select count(*) into v_antes from public.notificaciones where origen_tabla = 'ordenes_tributo' and titulo like 'Vence%';
  select max(d::date) into v_dia from generate_series(v_vence - 5, v_vence, interval '1 day') g(d) where not public.es_laborable(d::date);
  perform public.revisar_tributos(v_dia);
  perform test.afirmar((select count(*) from public.notificaciones where origen_tabla = 'ordenes_tributo' and titulo like 'Vence%') = v_antes,
    'un día no laborable no avisa');
  perform public.revisar_tributos(v_vence - 2);
  perform public.revisar_tributos(v_vence - 1);
  perform public.revisar_tributos(v_vence);
  perform test.afirmar(pg_temp.avisos('tesoreria', 'Vence en 2 días: %') = 1 and pg_temp.avisos('tesoreria', 'Vence mañana: %') = 1
                       and pg_temp.avisos('tesoreria', 'Vence hoy: %') = 1, 'el lunes dice los días que faltan; después, mañana y hoy');
  select ordenes into v_n from public.revisar_tributos(v_vence + 1) where tipo = 'VENCIDA';
  perform test.afirmar(v_n = 3 and pg_temp.avisos('tesoreria', 'Venció sin pagarse: %') = 1 and pg_temp.avisos('gerente', 'Venció sin pagarse: %') = 1
                       and pg_temp.avisos('contabilidad', 'Venció sin pagarse: %') = 3,
    'vencida, a quien le toca y a Contabilidad, una vez por orden');
  select ordenes into v_n from public.revisar_tributos(v_vence + 2) where tipo = 'VENCIDA';
  perform test.afirmar(v_n = 0, 'y no lo repite cada día');
end $$;

-- ============================================ 9. Por otra parte del mismo mes, y las cuotas
-- La nueva no reemplaza sola a la rechazada que sigue esperando, haya o no otra
-- vigente de ese mes: puede ser por los intereses (auditoría, 2026-12-22).
do $$
declare v_vence date := pg_temp.dia('vence'); v_mes date := (pg_temp.dia('mes') - interval '1 month')::date;
  v_base uuid := gen_random_uuid(); v_saldo uuid := gen_random_uuid(); v_interes uuid := gen_random_uuid(); v_saldo2 uuid := gen_random_uuid();
  v_cuota uuid := gen_random_uuid(); v_mora uuid := gen_random_uuid(); v_cuota2 uuid := gen_random_uuid(); v_ruta text;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_emitir(v_base, 'ONP', null, v_mes, 1000, v_vence, null, pg_temp.subir(v_base), null);
  perform public.tributos_emitir(v_saldo, 'ONP', null, v_mes, 200, v_vence, 'saldo', pg_temp.subir(v_saldo), null);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tributos_decidir(v_saldo, false, 'El saldo no es ese monto.');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_emitir(v_interes, 'ONP', null, v_mes, 35, v_vence, 'intereses', pg_temp.subir(v_interes), null);
  perform test.afirmar((select corrige_a from public.ordenes_tributo where id = v_interes) is null,
    'los intereses no reemplazan solos al saldo rechazado');
  perform public.tributos_emitir(v_saldo2, 'ONP', null, v_mes, 190, v_vence, 'saldo', pg_temp.subir(v_saldo2), v_saldo);
  perform test.afirmar((select corrige_a from public.ordenes_tributo where id = v_saldo2) = v_saldo, 'y el saldo todavía se vuelve a emitir');
  -- La principal rechazada y sin otra vigente: los intereses tampoco la reemplazan solos.
  perform public.tributos_emitir(v_cuota, 'ESSALUD', null, v_mes, 1000, v_vence, null, pg_temp.subir(v_cuota), null);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tributos_decidir(v_cuota, false, 'El monto no calza con la planilla.');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  v_ruta := pg_temp.subir(v_mora);
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''ESSALUD'', null, %L, 12, %L, null, %L, null)', v_mora, v_mes, v_vence, v_ruta),
    'sin nota ni decir a cuál reemplaza, se le pregunta', 'Gerencia rechazó la orden');
  perform public.tributos_emitir(v_mora, 'ESSALUD', null, v_mes, 12, v_vence, 'intereses', v_ruta, null);
  perform test.afirmar((select corrige_a from public.ordenes_tributo where id = v_mora) is null, 'con su nota, sale aparte');
  perform public.tributos_emitir(v_cuota2, 'ESSALUD', null, v_mes, 990, v_vence, 'monto corregido', pg_temp.subir(v_cuota2), v_cuota);
  perform test.afirmar((select corrige_a from public.ordenes_tributo where id = v_cuota2) = v_cuota, 'y la principal se vuelve a emitir');
  -- Aprobada y anulada con la ventana de Tesorería abierta: la constancia sube y
  -- el motivo lo dice la función, no Storage («No tienes permiso»).
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tributos_decidir(v_mora, true, null);
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_anular(v_mora, 'Los intereses van con la principal.');
  reset role;
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  v_ruta := pg_temp.subir(v_mora);
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''00592'', %L, %L, null)', gen_random_uuid(), v_mora, pg_temp.dia('hoy'), v_ruta, pg_temp.id('caja')),
    'la que se acaba de anular no se paga y dice por qué', 'Contabilidad anuló la orden');
  reset role;
  perform test.afirmar((select n.cuerpo like '%Nota: INTERESES%' and n.ruta = '/tributos?orden=' || v_interes || '#opt-' || v_interes
                          from public.notificaciones n where n.usuario_id = pg_temp.id('gerente') and n.origen_id = v_interes),
    'el aviso a Gerencia lleva la nota y abre la orden');
end $$;

-- El mes y el vencimiento: lo que se declara vence después de su mes; la cuota, desde él.
do $$
declare v_id uuid := gen_random_uuid(); v_ruta text;
  v_este date := date_trunc('month', pg_temp.dia('hoy'))::date; v_sig date := (date_trunc('month', pg_temp.dia('hoy')) + interval '1 month')::date;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  v_ruta := pg_temp.subir(v_id);
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''RENTA_QUINTA'', null, %L, 10, %L, null, %L, null)', v_id, v_este, v_sig - 1, v_ruta),
    'lo que se declara no vence en su propio mes', 'termina su mes');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''RENTA_QUINTA'', null, %L, 10, %L, null, %L, null)', v_id, v_sig, v_sig + 40, v_ruta),
    'ni se declara el mes que no empieza', 'todavía no empieza');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''FRACCIONAMIENTO'', null, %L, 10, %L, null, %L, null)', v_id,
      (v_sig + interval '1 month')::date, v_sig + 40, v_ruta), 'la cuota, a lo más del mes siguiente', 'el siguiente');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''FRACCIONAMIENTO'', null, %L, 10, %L, null, %L, null)', v_id, v_sig, v_sig - 1, v_ruta),
    'y no vence antes de su mes', 'en el mes que se paga');
  perform public.tributos_emitir(v_id, 'FRACCIONAMIENTO', null, v_sig, 10, v_sig + 1, null, v_ruta, null);
  perform test.afirmar((select periodo from public.ordenes_tributo where id = v_id) = v_sig, 'la cuota del mes siguiente se emite antes de que empiece');
  reset role;
end $$;

\echo 592 la orden de pago de tributos: ok
rollback;
