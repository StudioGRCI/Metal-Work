-- El tributo que se compensa con retenciones (migración 20270116100000;
-- Contabilidad, 2026-12-23: «¿podría hacerlo yo nada más?»; StudioGRCI: «Sí,
-- Contabilidad la hace sola»). Contabilidad emite la orden con su declaración y
-- el comprobante de la compensación y queda cerrada: Gerencia se entera, no
-- decide; Tesorería no la paga y la caja no se mueve; la revisión diaria no la
-- espera; si quedó mal se anula y queda como evidencia. EsSalud y la ONP no se
-- compensan así. La orden que se paga sigue igual. Cada paso con el rol que lo
-- da —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['contabilidad:CONTABILIDAD', 'contabilidad2:CONTABILIDAD', 'gerente:GERENTE', 'tesoreria:TESORERIA',
                           'supervisor_general:SUPERVISOR_GENERAL', 'admin:ADMIN'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 1) || '.730@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, upper(split_part(v, ':', 1)), 'Check 730', split_part(v, ':', 1) || '.730@prueba.local', r.id,
           (select id from public.areas order by codigo limit 1)
      from public.roles r where r.codigo = split_part(v, ':', 2);
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  foreach v in array array['igv', 'saldo', 'renta', 'renta2', 'cuota', 'sencilla', 'pago', 'tarde'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  perform set_config('prueba.mes', ((date_trunc('month', now() at time zone 'America/Lima') - interval '1 month')::date)::text, true);
  -- Un miércoles laborable, para la revisión diaria del final.
  perform set_config('prueba.vence', (
    select g.x::date::text from generate_series(current_date + 12, current_date + 200, interval '1 day') g(x)
     where extract(isodow from g.x) = 3 and public.es_laborable(g.x::date) and public.es_laborable(g.x::date + 1)
     order by 1 limit 1), true);
end $$;
select set_config('prueba.caja', test.crear_caja()::text, true);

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
-- La llamada de la pantalla, con lo que cambia en cada prueba.
create or replace function pg_temp.compensar(p_id uuid, p_tributo text, p_periodo date, p_monto numeric, p_nota text, p_ruta text, p_corrige uuid,
                                             p_el date, p_numero text, p_ruta2 text) returns uuid language sql as $$
  select public.tributos_emitir(p_id, p_tributo, null, p_periodo, p_monto, current_setting('prueba.vence')::date, p_nota, p_ruta, p_corrige,
                                true, p_el, p_numero, p_ruta2)
$$;

-- ============================================ 1. Contabilidad la emite y queda cerrada
do $$
declare v_mes date := pg_temp.dia('mes'); v_hoy date := pg_temp.dia('hoy'); v_a text; v_b text; v_ultimo bigint; v_o public.ordenes_tributo;
begin
  select correlativo_actual into v_ultimo from public.series_documentarias where tipo = 'ORDEN_TRIBUTO';
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  v_a := pg_temp.subir(pg_temp.id('igv'));
  v_b := pg_temp.subir(pg_temp.id('igv'));
  -- Lo que falta se dice antes de gastar un número.
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, null, ''1'', %L)', pg_temp.id('igv'), v_mes, v_a, v_b),
    'sin el día en que se compensó', 'día en que se compensó');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''1'', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy + 1, v_b),
    'mañana no es un día en que se compensó', 'hoy o antes');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''1'', %L)', pg_temp.id('igv'), v_mes, v_a,
      (v_mes + interval '1 month')::date - 1, v_b), 'ni un día de antes de que terminara su mes', 'anterior a lo que se paga');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''  '', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy, v_b),
    'sin el número del comprobante', 'número que sale en el comprobante');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''1'', null)', pg_temp.id('igv'), v_mes, v_a, v_hoy),
    'sin el comprobante', 'adjuntar el archivo');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''1'', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy, v_a),
    'la declaración no hace de comprobante', 'comprobante de la compensación');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''ESSALUD'', %L, 1000, null, %L, null, %L, ''1'', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy, v_b),
    'EsSalud no se compensa con retenciones', 'otra entidad');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''ONP'', %L, 1000, null, %L, null, %L, ''1'', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy, v_b),
    'la ONP tampoco', 'otra entidad');

  perform test.afirmar(pg_temp.compensar(pg_temp.id('igv'), 'IGV', v_mes, 1000, null, v_a, null, v_hoy, ' 730-a ', v_b) = pg_temp.id('igv'),
    'Contabilidad emite la orden compensada');
  v_o := pg_temp.opt('igv');
  perform test.afirmar(v_o.estado = 'COMPENSADA' and v_o.decidida_en is null and v_o.decidida_por is null and v_o.emitida_por = pg_temp.id('contabilidad'),
    'queda cerrada, sin decisión de Gerencia y con quién la emitió');
  perform test.afirmar(v_o.compensada_el = v_hoy and v_o.compensacion_numero = '730-A' and v_o.compensacion_ruta = v_b and v_o.declaracion_ruta = v_a,
    'con el día, el número y su comprobante, aparte de la declaración');
  perform test.afirmar(v_o.numero = 'OPT-' || lpad((v_ultimo + 1)::text, 4, '0') || '-' || to_char(now(), 'YYYY'),
    'toma el número que sigue en la misma serie, y los rechazos no gastaron ninguno: ' || v_o.numero);
  -- El mismo envío repetido devuelve lo mismo; con otro número o sin compensar, lo dice.
  perform test.afirmar(pg_temp.compensar(pg_temp.id('igv'), 'IGV', v_mes, 1000, null, v_a, null, v_hoy, '730-A', v_b) = pg_temp.id('igv'),
    'la misma enviada otra vez no se emite dos veces');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''730-B'', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy, v_b),
    'con otro número de comprobante ya no es la misma', 'la primera vez que la enviaste');
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 1000, %L, null, %L, null)', pg_temp.id('igv'), v_mes, pg_temp.dia('vence'), v_a),
    'ni la que se envía para que se pague', 'la primera vez que la enviaste');
  -- El saldo que las retenciones no cubrieron va aparte, con su nota, y ese sí se paga.
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''IGV'', null, %L, 200, %L, null, %L, null)', pg_temp.id('saldo'), v_mes, pg_temp.dia('vence'),
      pg_temp.subir(pg_temp.id('saldo'))), 'el mismo mes pide decir por qué', 'ya tiene la orden');
  perform public.tributos_emitir(pg_temp.id('saldo'), 'IGV', null, v_mes, 200, pg_temp.dia('vence'), 'saldo que no cubrieron las retenciones',
    pg_temp.subir(pg_temp.id('saldo')), null);
  perform test.afirmar((pg_temp.opt('saldo')).estado = 'POR_APROBAR' and (pg_temp.opt('saldo')).compensada_el is null,
    'el saldo espera a Gerencia, como toda orden que se paga');
  -- Lo de la compensación no se mira si no se marcó.
  perform public.tributos_emitir(pg_temp.id('sencilla'), 'RENTA_QUINTA', null, v_mes, 90, pg_temp.dia('vence'), null, pg_temp.subir(pg_temp.id('sencilla')), null,
    false, v_hoy, '1', 'x');
  perform test.afirmar((pg_temp.opt('sencilla')).estado = 'POR_APROBAR' and (pg_temp.opt('sencilla')).compensacion_ruta is null, 'sin compensar es la de siempre');
  -- Nada se escribe por debajo, y sus dos archivos no se quitan.
  perform test.debe_fallar(format('update public.ordenes_tributo set compensada_el = null where id = %L', pg_temp.id('igv')), 'nadie la corrige por debajo');
  delete from storage.objects where bucket_id = 'tributos' and name in (v_a, v_b);
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'tributos' and name in (v_a, v_b)) = 2, 'ni la declaración ni el comprobante se quitan');
  perform set_config('prueba.ruta2', v_b, true);
  reset role;
  perform test.debe_fallar(format('update public.ordenes_tributo set compensacion_numero = ''OTRO'' where id = %L', pg_temp.id('igv')), 'ni la base la corrige', 'no se corrige');
  perform test.debe_fallar(format('update public.ordenes_tributo set estado = ''COMPENSADA'' where id = %L', pg_temp.id('saldo')),
    'la que espera a Gerencia no se vuelve compensada sin su comprobante', 'ck_orden_tributo');

  -- Otra cuenta de Contabilidad con el mismo id no recibe «la primera vez»: no fue ella.
  perform pg_temp.como('contabilidad2');
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''730-A'', %L)', pg_temp.id('igv'), v_mes, v_a, v_hoy, v_b),
    'otra persona con el mismo id', 'otros datos');
  reset role;
end $$;

-- ============================================ 2. A Gerencia se le cuenta; a Tesorería, nada; la caja no se mueve
do $$
declare v_a text;
begin
  perform test.afirmar(pg_temp.avisos('gerente', 'Tributo compensado: %') = 1 and pg_temp.avisos('gerente', 'Tributo por aprobar: %') = 2,
    'a Gerencia le llega que se compensó, y solo las otras dos por aprobar');
  perform test.afirmar((select n.cuerpo like '%retenciones%' and n.cuerpo like '%ni espera tu aprobación%' and n.ruta = '/tributos?orden=' || pg_temp.id('igv') || '#opt-' || pg_temp.id('igv')
                          from public.notificaciones n where n.usuario_id = pg_temp.id('gerente') and n.titulo like 'Tributo compensado: %'),
    'el aviso dice que no espera nada de Gerencia y abre la orden');
  perform test.afirmar(pg_temp.avisos('tesoreria', '%') = 0, 'a Tesorería no le llega nada');
  perform test.afirmar((select count(*) from public.movimientos_caja where origen = 'PAGO_TRIBUTO') = 0
                       and (select count(*) from public.ordenes_tributo_pagos where orden_id = pg_temp.id('igv')) = 0, 'no hay pago ni egreso en la caja');

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo where estado = 'COMPENSADA') = 1
                       and (select count(*) from storage.objects where bucket_id = 'tributos' and name = current_setting('prueba.ruta2')) = 1,
    'Gerencia ve la orden y abre su comprobante');
  perform test.debe_fallar(format('select public.tributos_decidir(%L, true, null)', pg_temp.id('igv')), 'Gerencia no la aprueba', 'ya está compensada');
  perform test.debe_fallar(format('select public.tributos_decidir(%L, false, ''No calza con la declaración.'')', pg_temp.id('igv')), 'ni la rechaza', 'ya está compensada');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1, null, ''x'', null, %L, ''1'', ''y'')', gen_random_uuid(), pg_temp.dia('mes'), pg_temp.dia('hoy')),
    'ni compensa', 'emite y las anula Contabilidad');
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo where estado = 'COMPENSADA') = 1, 'Tesorería la ve, en consulta');
  perform test.debe_fallar(format('select public.tributos_pagar(%L, %L, %L, ''1'', ''x'', %L, null)', pg_temp.id('pago'), pg_temp.id('igv'), pg_temp.dia('hoy'), pg_temp.id('caja')),
    'pero no la paga', 'compensó la orden');
  perform test.debe_fallar(format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (''tributos'', %L, %L, ''{}'')',
      pg_temp.id('igv') || '/' || gen_random_uuid() || '.pdf', pg_temp.id('tesoreria')), 'ni le sube una constancia');
  perform test.debe_fallar(format('select public.tributos_anular(%L, ''No salió dinero de la caja.'')', pg_temp.id('igv')), 'ni la anula', 'Contabilidad');
  reset role;

  perform pg_temp.como('supervisor_general');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_tributo) = 0
                       and (select count(*) from storage.objects where bucket_id = 'tributos') = 0, 'quien no lleva tributos no la ve ni abre sus archivos');
  reset role;
  perform pg_temp.como('admin');
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1, null, ''x'', null, %L, ''1'', ''y'')', gen_random_uuid(), pg_temp.dia('mes'), pg_temp.dia('hoy')),
    'el administrador tampoco compensa', 'Contabilidad');
  reset role;
end $$;

-- ============================================ 3. La que Gerencia rechazó puede volver compensada; la cuota, desde su mes
do $$
declare v_mes date := pg_temp.dia('mes'); v_hoy date := pg_temp.dia('hoy'); v_este date := date_trunc('month', pg_temp.dia('hoy'))::date;
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_emitir(pg_temp.id('renta'), 'RENTA_MENSUAL', null, v_mes, 700, pg_temp.dia('vence'), null, pg_temp.subir(pg_temp.id('renta')), null);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tributos_decidir(pg_temp.id('renta'), false, 'Eso se compensa con las retenciones.');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''RENTA_MENSUAL'', %L, 700, null, %L, null, %L, ''1'', %L)', pg_temp.id('renta2'), v_mes,
      pg_temp.subir(pg_temp.id('renta2')), v_hoy, pg_temp.subir(pg_temp.id('renta2'))), 'sin decir si la reemplaza no sale', 'Gerencia rechazó la orden');
  perform pg_temp.compensar(pg_temp.id('renta2'), 'RENTA_MENSUAL', v_mes, 700, null, pg_temp.subir(pg_temp.id('renta2')), pg_temp.id('renta'), v_hoy, '730-C',
    pg_temp.subir(pg_temp.id('renta2')));
  perform test.afirmar((pg_temp.opt('renta2')).estado = 'COMPENSADA' and (pg_temp.opt('renta2')).corrige_a = pg_temp.id('renta'), 'la rechazada vuelve ya compensada');
  -- La cuota se paga en su mes: el día de la compensación también puede ser de ese mes.
  perform test.debe_fallar(format('select public.tributos_emitir(%L, ''FRACCIONAMIENTO'', null, %L, 50, %L, null, %L, null, true, %L, ''1'', %L)', pg_temp.id('cuota'), v_este,
      pg_temp.dia('vence'), pg_temp.subir(pg_temp.id('cuota')), v_este - 1, pg_temp.subir(pg_temp.id('cuota'))), 'la cuota no se compensa antes de su mes', 'anterior a lo que se paga');
  perform pg_temp.compensar(pg_temp.id('cuota'), 'FRACCIONAMIENTO', v_este, 50, null, pg_temp.subir(pg_temp.id('cuota')), null, v_hoy, ' 730-c', pg_temp.subir(pg_temp.id('cuota')));
  perform test.afirmar((pg_temp.opt('cuota')).estado = 'COMPENSADA', 'y dentro de su mes, sí; un comprobante puede cubrir dos tributos');
  reset role;
  perform test.afirmar((select n.cuerpo like '%El mismo número de comprobante ya está en la ' || (pg_temp.opt('renta2')).numero || '%' from public.notificaciones n
                         where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('cuota')),
    'pero a Gerencia se le dice que ese número ya estaba en otra');
  perform test.afirmar((select n.cuerpo not like '%mismo número de comprobante%' from public.notificaciones n
                         where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('renta2')), 'y de la primera, nada de eso');
  perform test.afirmar((select n.cuerpo like '%Reemplaza a la ' || (pg_temp.opt('renta')).numero || '%' from public.notificaciones n
                         where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('renta2')), 'y a Gerencia se le dice a cuál reemplaza');
end $$;

-- ============================================ 3b. Lo que ya había salido para pagarse no se compensa callado
do $$
declare v_mes date := pg_temp.dia('mes'); v_hoy date := pg_temp.dia('hoy');
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  -- «sencilla» es la retención de quinta, que espera a Gerencia.
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''RENTA_QUINTA'', %L, 90, null, %L, null, %L, ''730-E'', %L)', pg_temp.id('tarde'), v_mes,
      pg_temp.subir(pg_temp.id('tarde')), v_hoy, pg_temp.subir(pg_temp.id('tarde'))), 'si el mismo mes sigue por pagar, pide anular esa primero', 'anúlala primero');
  perform pg_temp.compensar(pg_temp.id('tarde'), 'RENTA_QUINTA', v_mes, 40, 'otra parte', pg_temp.subir(pg_temp.id('tarde')), null, v_hoy, '730-E', pg_temp.subir(pg_temp.id('tarde')));
  reset role;
  perform test.afirmar((select n.cuerpo like '%La orden ' || (pg_temp.opt('sencilla')).numero || ' del mismo tributo y mes sigue por pagar%' from public.notificaciones n
                         where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('tarde')), 'con su nota sale, y a Gerencia se le dice cuál sigue por pagar');
end $$;

-- ============================================ 4. Si quedó mal, se anula y queda como evidencia
do $$
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.tributos_anular(%L, ''corto'')', pg_temp.id('igv')), 'anular pide el motivo', '10 a 500');
  perform public.tributos_anular(pg_temp.id('igv'), 'El comprobante era de otro mes.');
  perform test.afirmar((pg_temp.opt('igv')).anulada_en is not null and (pg_temp.opt('igv')).estado = 'COMPENSADA' and (pg_temp.opt('igv')).compensacion_numero = '730-A',
    'Contabilidad la anula sola, y conserva lo que decía');
  perform test.debe_fallar(format('select pg_temp.compensar(%L, ''IGV'', %L, 1000, null, %L, null, %L, ''730-A'', %L)', pg_temp.id('igv'), pg_temp.dia('mes'),
      (pg_temp.opt('igv')).declaracion_ruta, pg_temp.dia('hoy'), (pg_temp.opt('igv')).compensacion_ruta), 'la anulada no vuelve con el mismo envío', 'después se anuló');
  reset role;
  perform test.debe_fallar(format('delete from public.ordenes_tributo where id = %L', pg_temp.id('igv')), 'y no se borra', 'no se borra');
  perform test.afirmar((select count(*) from public.notificaciones n where n.usuario_id = pg_temp.id('gerente') and n.titulo = 'Orden de tributos anulada: ' || (pg_temp.opt('igv')).numero
                          and n.cuerpo like '%ya no cuenta como compensada%') = 1, 'a Gerencia le llega que ya no cuenta');
  perform test.afirmar(pg_temp.avisos('tesoreria', '%') = 0, 'y a Tesorería, nada');
end $$;

-- ============================================ 5. La revisión diaria no espera la compensada
do $$
declare v_vence date := pg_temp.dia('vence'); v_n integer;
begin
  perform public.revisar_tributos(v_vence);
  perform public.revisar_tributos(v_vence + 1);
  select count(distinct origen_id) into v_n from public.notificaciones where origen_tabla = 'ordenes_tributo' and titulo like 'Venc%';
  perform test.afirmar(v_n = 2, 'avisa del saldo y de la quinta, que siguen sin pagarse, y de ninguna compensada: ' || v_n);
end $$;

-- ============================================ 6. Quién puede llamarla
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid, boolean, date, text, text)', 'execute')
    and has_function_privilege('authenticated', 'public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid, boolean, date, text, text)', 'execute'),
    'la función nueva la llama la gente con sesión, no quien no entró');
end $$;

\echo 730 el tributo compensado con retenciones: ok
rollback;
