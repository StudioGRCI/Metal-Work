-- El acta mal registrada se anula (migración 20270120100000; punto 01 de la
-- supervisión del 2026-12-23, hallazgo «orde5»):
--   * la anula Administración, con su motivo, mientras la OT no esté facturada;
--     Gerencia recibe el aviso, y nadie más la anula ni la cambia por la tabla;
--   * con la unidad todavía en la planta la OT vuelve a «Terminada», como estaba
--     antes del acta, y ya no se factura; la que se cerró a mano no la arrastra el
--     avance;
--   * con la unidad ya entregada sigue «Entregada» y espera el acta correcta, que
--     nace con la fecha de esa entrega, el aviso a portería y la constancia (menos
--     la constancia que también estaba mal);
--   * la garantía y el mantenimiento, con la regla 7 quitada, no piden otra acta;
--   * con la factura de la unidad ya registrada, los avisos lo dicen;
--   * si el vehículo figura en el registro, dónde está lo dice él y no quien anula;
--   * el acta anulada conserva su número y no se cambia más;
--   * todo lo que lee el acta en la base mira la vigente (sección final: una
--     función nueva que la lea sin decir `anulada_en` hace fallar esta prueba).
-- Cada paso con la cuenta del puesto que lo da y `set local role authenticated`.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000613', 'PRUEBAS 613 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA613', 'Taller prueba 613') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA613' \gset
select test.crear_usuario('Ada', 'Admin', 'admin613@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente613@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas613@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina613@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Olivia', 'Oficina', 'oficina2_613@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina2_id \gset
select test.crear_usuario('Reni', 'Requerimientos', 'req613@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset
select test.crear_usuario('Teo', 'Tesoro', 'tesoreria613@demo.pe', 'TESORERIA', :'sede_id') as tes_id \gset
select test.como_usuario(:'admin_id');
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000613', 'QA CLIENTE DE LA OT 613');

select set_config('prueba.admin', :'admin_id', true), set_config('prueba.gerente', :'gerente_id', true),
       set_config('prueba.ventas', :'ventas_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.oficina2', :'oficina2_id', true), set_config('prueba.req', :'req_id', true),
       set_config('prueba.tes', :'tes_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000613'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);

create function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create function pg_temp.txt(p_clave text) returns text language sql as $$
  select current_setting('prueba.' || p_clave);
$$;
create function pg_temp.como(p_clave text) returns void language sql as $$
  select test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
$$;
create function pg_temp.cierre() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end $$;
create function pg_temp.ot(p_clave text) returns public.ordenes_trabajo language sql as $$
  select t from public.ordenes_trabajo t where t.id = current_setting('prueba.' || p_clave)::uuid;
$$;
create function pg_temp.emitir(p_clave text, p_codigo text) returns void language plpgsql as $$
declare
  v_cot  uuid := gen_random_uuid();
  v_ot   uuid := gen_random_uuid();
  v_num  text;
  v_ruta text;
begin
  perform pg_temp.como('ventas');
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (v_cot, 'QA-613-' || p_clave, pg_temp.id('cliente'), pg_temp.id('carroceria'),
          'cot.pdf', 'cot/' || v_cot || '/cot.pdf', 'application/pdf', 120, pg_temp.id('ventas'), 9000, 'PEN', 1);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  reset role;
  perform pg_temp.como('oficina');
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := 'ot/' || v_ot || '/' || gen_random_uuid()::text || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, pg_temp.txt('oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_de_cotizacion_en_el_sistema(v_cot, v_ot, v_num, p_codigo, 'SEMIRREMOLQUE', null, v_ruta,
    'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"}]'::jsonb,
    '[{"descripcion":"Porta llantas","cantidad":"1","unidad":"unid","incluye":true}]'::jsonb);
  perform pg_temp.cierre();
  reset role;
  perform set_config('prueba.' || p_clave, v_ot::text, true);
  perform set_config('prueba.num_' || p_clave, v_num, true);
  perform set_config('prueba.cod_' || p_clave, public.normalizar_codigo_interno(p_codigo), true);
end $$;
select set_config('prueba.todo_ingreso', (select jsonb_object_agg(codigo, jsonb_build_object('ingreso', 'CONFORME'))::text
                                            from public.control_vehicular_items), true),
       set_config('prueba.todo_salida', (select jsonb_object_agg(codigo, jsonb_build_object('salida', 'CONFORME'))::text
                                           from public.control_vehicular_items), true);
create function pg_temp.foto(p_registro text, p_momento text) returns jsonb language plpgsql as $$
declare v_ruta text := current_setting('prueba.req') || '/' || current_setting('prueba.' || p_registro) || '/' || p_momento
                       || '/' || gen_random_uuid() || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fotos-vehiculos', v_ruta, current_setting('prueba.req'), '{"mimetype": "image/jpeg", "size": 150000}');
  return jsonb_build_array(v_ruta);
end $$;
create function pg_temp.entra_el_vehiculo(p_reg text, p_codigo text) returns void language plpgsql as $$
begin
  perform set_config('prueba.' || p_reg, gen_random_uuid()::text, true);
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_ingreso_vehiculo(pg_temp.id(p_reg), null, null, p_codigo, '', '', 'FABRICACION', null,
    'Llega para su carrocería', pg_temp.foto(p_reg, 'ingreso'));
  perform pg_temp.cierre();
  reset role;
end $$;
create function pg_temp.ficha(p_reg text) returns void language plpgsql as $$
declare
  v_pdf text := pg_temp.txt(p_reg) || '/' || gen_random_uuid() || '.pdf';
begin
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.guardar_ficha_vehiculo(pg_temp.id(p_reg), 'CERRAR_INGRESO', jsonb_build_object(
    'marca', 'Volvo', 'conductor_ingreso', 'Juan Prueba', 'dni_ingreso', '00000000', 'fecha_ingreso', current_date,
    'combustible_ingreso', '1/2', 'items', pg_temp.txt('todo_ingreso')::jsonb));
  perform public.guardar_ficha_vehiculo(pg_temp.id(p_reg), 'CERRAR_SALIDA', jsonb_build_object(
    'conductor_salida', 'Ana Prueba', 'dni_salida', '11111111', 'fecha_salida', current_date, 'combustible_salida', '1/4',
    'items', pg_temp.txt('todo_salida')::jsonb));
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fichas-vehiculos', v_pdf, pg_temp.txt('req'), '{"mimetype": "application/pdf", "size": 350000}');
  perform public.adjuntar_ficha_vehiculo_firmada(pg_temp.id(p_reg), v_pdf, 'ficha.pdf');
  reset role;
end $$;
create function pg_temp.sale(p_reg text) returns void language plpgsql as $$
declare
  v_rev uuid := gen_random_uuid();
begin
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.solicitar_revision_salida(v_rev, pg_temp.id(p_reg), 'Revisar si el cliente pagó');
  reset role;
  perform pg_temp.como('tes');
  set local role authenticated;
  perform public.responder_revision_salida(v_rev, 'ATENDIDA', 'Está al día');
  reset role;
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_salida_vehiculo(pg_temp.id(p_reg), null, 'Sale de la planta', pg_temp.foto(p_reg, 'salida'));
  perform pg_temp.cierre();
  reset role;
end $$;
-- Administración da por terminada la OT (su código no tiene etapas) y Tesorería la libera.
create function pg_temp.terminada_y_liberada(p_ot text) returns void language plpgsql as $$
begin
  perform pg_temp.como('oficina');
  set local role authenticated;
  perform public.dar_por_terminada_la_ot(pg_temp.id(p_ot), 'El taller la terminó y no reportó los últimos días');
  perform pg_temp.cierre();
  reset role;
  perform pg_temp.como('tes');
  set local role authenticated;
  insert into public.liberaciones_tesoreria (orden_id, liberado_por, observacion)
  values (pg_temp.id(p_ot), pg_temp.id('tes'), 'Canceló el saldo');
  perform pg_temp.cierre();
  reset role;
end $$;
-- El acta, como la registra el formulario de Administración.
create function pg_temp.acta(p_clave text, p_ot text, p_garantia integer) returns void language plpgsql as $$
declare v_id uuid;
begin
  perform pg_temp.como('oficina');
  set local role authenticated;
  insert into public.ot_entregas (orden_id, recibe_nombre, recibe_documento, garantia_meses, conforme)
  values (pg_temp.id(p_ot), 'Cliente de prueba', '00000000', p_garantia, true) returning id into v_id;
  perform pg_temp.cierre();
  reset role;
  perform set_config('prueba.' || p_clave, v_id::text, true);
end $$;
create function pg_temp.a(p_clave text) returns public.ot_entregas language sql as $$
  select e from public.ot_entregas e where e.id = current_setting('prueba.' || p_clave)::uuid;
$$;
create function pg_temp.anular(p_quien text, p_acta text, p_motivo text, p_ya boolean, p_constancia boolean default false)
returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  v := public.anular_acta_de_conformidad(pg_temp.id(p_acta), p_motivo, p_ya, p_constancia) ->> 'estado';
  perform pg_temp.cierre();
  reset role;
  return v;
end $$;
create function pg_temp.no_puede(p_quien text, p_sql text, p_mensaje text, p_contiene text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  perform test.debe_fallar(p_sql, p_mensaje, p_contiene);
  reset role;
end $$;
create function pg_temp.sql_anular(p_acta text, p_motivo text, p_ya text) returns text language sql as $$
  select format('select public.anular_acta_de_conformidad(%L, %L, %s)', pg_temp.txt(p_acta), p_motivo, p_ya);
$$;
-- La revisión de cada hora, que pone al día las OT que nadie tocó.
create function pg_temp.la_hora() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  perform public.ot_poner_al_dia_todas();
  perform pg_temp.cierre();
end $$;
-- En la vida real cada paso es de otro momento; aquí todos nacen con la misma hora.
create function pg_temp.fue_hace(p_acta text, p_dias integer) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  -- Las que se anularon antes, antes: sin esto, cuál fue la última quedaba al azar.
  update public.ot_entregas e set anulada_en = e.anulada_en - interval '1 minute'
   where e.anulada_en is not null and e.id <> pg_temp.id(p_acta)
     and e.orden_id = (select x.orden_id from public.ot_entregas x where x.id = pg_temp.id(p_acta));
  update public.ot_entregas
     set creado_en = creado_en - make_interval(days => p_dias), fecha_entrega = fecha_entrega - p_dias,
         anulada_en = anulada_en - interval '1 minute',
         salida_confirmada_en = salida_confirmada_en - make_interval(days => p_dias)
   where id = pg_temp.id(p_acta);
  update public.ot_salidas set creado_en = creado_en - make_interval(days => p_dias) where entrega_id = pg_temp.id(p_acta);
  set local session_replication_role = origin;
end $$;
-- Los avisos sin leer de una persona sobre una OT.
create function pg_temp.avisos(p_quien text, p_ot text, p_titulo text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_quien) and n.origen_id = pg_temp.id(p_ot) and n.leida_en is null and n.titulo like p_titulo;
$$;

-- A. El acta en la OT de al lado: la unidad sigue en la planta -----------------------------------------
select pg_temp.emitir('ot_a', 'SR-6131-26');
select pg_temp.terminada_y_liberada('ot_a');
select test.afirmar((pg_temp.ot('ot_a')).estado = 'TERMINADA' and (pg_temp.ot('ot_a')).estado_segun = 'TRABAJO_TERMINADO',
  'A: la OT quedó terminada por Administración');
select pg_temp.acta('a1', 'ot_a', 12);
select test.afirmar((pg_temp.ot('ot_a')).estado = 'ENTREGADA' and (pg_temp.ot('ot_a')).estado_segun = 'ACTA' and (pg_temp.a('a1')).ot_venia_de = 'TRABAJO_TERMINADO',
  'A: el acta entrega la OT y recuerda de dónde venía');
select test.afirmar(pg_temp.avisos('oficina2', 'ot_a', 'Orden % entregada: falta facturar') = 1, 'A: a la otra cuenta de Administración le avisa que falta facturar');

-- Quién no la anula: ni quien vende, ni quien libera, ni Gerencia (consulta), ni nadie por la tabla.
select pg_temp.no_puede(q, pg_temp.sql_anular('a1', 'Se registró en la orden de al lado', 'false'), 'A: ' || q || ' no anula el acta', 'permiso')
  from unnest(array['ventas', 'tes', 'gerente', 'req']) q;
select pg_temp.no_puede('oficina', format('update public.ot_entregas set anulada_en = now() where id = %L', pg_temp.txt('a1')),
  'A: ni Administración la anula por la tabla', 'permission denied');
select pg_temp.no_puede('oficina', format('insert into public.ot_entregas (orden_id, recibe_nombre, ot_venia_de) values (%L, ''X'', ''A_MANO'')', pg_temp.txt('ot_a')),
  'A: de dónde venía la OT lo anota la base', 'permission denied');
select test.afirmar(not has_function_privilege('anon', 'public.anular_acta_de_conformidad(uuid, text, boolean, boolean)', 'execute')
                and not has_function_privilege('anon', 'public.ot_donde_esta_su_unidad(uuid)', 'execute'), 'A: sin sesión no se llama');
select pg_temp.no_puede('oficina', pg_temp.sql_anular('a1', 'corto', 'false'), 'A: pide el motivo', 'de 10 a 500 caracteres');
select pg_temp.no_puede('oficina', pg_temp.sql_anular('a1', 'Se registró en la orden de al lado', 'null'),
  'A: sin vehículo registrado, pide decir si la unidad ya se entregó', 'ya se entregó al cliente');
select pg_temp.no_puede('oficina', format('select public.anular_acta_de_conformidad(gen_random_uuid(), %L, false)', 'Se registró en la orden de al lado'),
  'A: el acta que no existe lo dice', 'No se encontró el acta');

select pg_temp.como('oficina');
set local role authenticated;
select test.afirmar(public.ot_donde_esta_su_unidad(pg_temp.id('ot_a')) = 'SIN_REGISTRO', 'A: ningún vehículo entró por esta OT');
reset role;
select test.afirmar(pg_temp.anular('oficina', 'a1', '  Se registró   en la orden de al lado. ', false) = 'TERMINADA', 'A: la OT vuelve a «Terminada»');
select test.afirmar((pg_temp.ot('ot_a')).estado = 'TERMINADA' and (pg_temp.ot('ot_a')).estado_segun = 'TRABAJO_TERMINADO'
                and (pg_temp.ot('ot_a')).estado_segun_detalle = format('Se anuló su acta de conformidad %s: Se registró en la orden de al lado.', (pg_temp.a('a1')).numero),
  'A: queda terminada como estaba, y dice por qué');
select test.afirmar((pg_temp.a('a1')).anulada_por = pg_temp.id('oficina') and (pg_temp.a('a1')).anulada_en is not null and not (pg_temp.a('a1')).unidad_ya_entregada
                and (pg_temp.a('a1')).motivo_anulacion = 'Se registró en la orden de al lado.' and (pg_temp.a('a1')).numero <> '',
  'A: el acta conserva su número y dice quién, cuándo y por qué');
select test.afirmar(exists (select 1 from public.ot_bitacora b where b.orden_id = pg_temp.id('ot_a') and b.usuario_id = pg_temp.id('oficina')
                               and b.descripcion = format('Acta %s anulada: Se registró en la orden de al lado.', (pg_temp.a('a1')).numero)),
  'A: queda en el historial de la OT');
-- Los avisos: a Gerencia, y a quien también registra el acta le vuelve su pendiente.
select test.afirmar(pg_temp.avisos('gerente', 'ot_a', 'Acta % anulada') = 1, 'A: Gerencia recibe el aviso');
select test.afirmar((select n.cuerpo like 'Era de la OT % de QA CLIENTE DE LA OT 613. Motivo: Se registró en la orden de al lado. La OT vuelve a «Terminada».'
                       from public.notificaciones n where n.usuario_id = pg_temp.id('gerente') and n.titulo like 'Acta % anulada'), 'A: con la OT, el cliente y el motivo');
select test.afirmar(pg_temp.avisos('oficina2', 'ot_a', 'Orden % entregada: falta facturar') = 0
                and pg_temp.avisos('oficina2', 'ot_a', 'Orden % terminada') = 1, 'A: ya no falta facturar, y vuelve a faltar el acta');
select test.afirmar(pg_temp.avisos('oficina', 'ot_a', 'Acta % anulada') = 0, 'A: a quien la anuló no se le avisa lo que hizo');
-- Sin acta vigente no se factura.
select pg_temp.no_puede('oficina', format('update public.ordenes_trabajo set estado = ''ENTREGADA'' where id = %L', pg_temp.txt('ot_a')),
  'A: a mano no se entrega con un acta anulada', 'sin acta de conformidad');
-- La misma respuesta perdida, y lo que no es lo mismo.
select test.afirmar(pg_temp.anular('oficina', 'a1', 'Se registró en la orden de al lado.', false) = 'TERMINADA', 'A: el mismo envío repetido no falla');
select pg_temp.no_puede('oficina', pg_temp.sql_anular('a1', 'Otro motivo, escrito después', 'false'), 'A: con otro motivo dice que ya quedó', 'la primera vez que lo enviaste');
select pg_temp.no_puede('oficina', pg_temp.sql_anular('a1', 'Se registró en la orden de al lado.', 'true'), 'A: con otra respuesta también', 'la primera vez que lo enviaste');
select pg_temp.no_puede('oficina2', pg_temp.sql_anular('a1', 'Se registró en la orden de al lado.', 'false'), 'A: a otra persona le dice que ya está', 'ya la anuló otra persona');
-- Queda como evidencia, también para el dueño de la base; y su aviso y su constancia no se registran.
select test.debe_fallar(format('update public.ot_entregas set recibe_nombre = ''Otro'' where id = %L', pg_temp.txt('a1')), 'A: anulada no se cambia', 'queda como evidencia');
select test.debe_fallar(format('update public.ot_entregas set anulada_en = null, anulada_por = null, motivo_anulacion = null, unidad_ya_entregada = null, constancia_tambien_mal = null where id = %L', pg_temp.txt('a1')),
  'A: ni se le quita la anulación', 'queda como evidencia');
select pg_temp.no_puede('oficina', format('select public.confirmar_salida_porteria(%L)', pg_temp.txt('a1')), 'A: no se avisa a portería con ella', 'está anulada');
select pg_temp.no_puede('oficina', format('select public.registrar_salida_fisica(%L, ''La retiró el cliente con su DNI'')', pg_temp.txt('a1')),
  'A: ni se deja su constancia', 'está anulada');
-- El término que dio Administración se sigue pudiendo deshacer, y la OT admite otra acta.
select pg_temp.fue_hace('a1', 0);
select pg_temp.acta('a2', 'ot_a', 12);
select test.afirmar((pg_temp.ot('ot_a')).estado = 'ENTREGADA' and (pg_temp.a('a2')).fecha_entrega = current_date
                and (pg_temp.a('a2')).salida_confirmada_en is null and (pg_temp.a('a2')).numero <> (pg_temp.a('a1')).numero,
  'A: la entrega de verdad lleva otra acta, con otro número, la fecha de hoy y sin aviso a portería');
select pg_temp.no_puede('oficina', format('insert into public.ot_entregas (orden_id, recibe_nombre) values (%L, ''X'')', pg_temp.txt('ot_a')),
  'A: dos vigentes no caben', 'uq_ot_entregas_orden');
select test.afirmar(pg_temp.anular('oficina', 'a2', 'Tampoco era esta orden, era la siguiente', false) = 'TERMINADA', 'A: la segunda también se anula');
select pg_temp.como('oficina');
set local role authenticated;
select public.deshacer_el_termino_de_la_ot(pg_temp.id('ot_a'), 'No estaba terminada');
select pg_temp.cierre();
reset role;
select test.afirmar((pg_temp.ot('ot_a')).estado = 'APROBADA', 'A: y el término que dio Administración se deshace');

-- B. El acta con un error y la unidad ya entregada, sin vehículo registrado --------------------------
select pg_temp.emitir('ot_b', 'SR-6132-26');
select pg_temp.terminada_y_liberada('ot_b');
select pg_temp.acta('b1', 'ot_b', 1);
select pg_temp.como('oficina');
set local role authenticated;
select public.confirmar_salida_porteria(pg_temp.id('b1'));
select public.registrar_salida_fisica(pg_temp.id('b1'), 'La retiró el cliente, se verificó su DNI') as salida_b \gset
select pg_temp.cierre();
reset role;
select pg_temp.fue_hace('b1', 9);
select test.afirmar(pg_temp.anular('oficina', 'b1', 'La garantía es de 12 meses y se puso 1', true) = 'ENTREGADA', 'B: la OT sigue entregada');
select test.afirmar((pg_temp.ot('ot_b')).estado = 'ENTREGADA' and (pg_temp.ot('ot_b')).estado_segun = 'SALIDA_DEL_VEHICULO'
                and (pg_temp.ot('ot_b')).estado_segun_detalle = format('Su acta %s se anuló, pero la unidad ya se entregó el %s.',
                      (pg_temp.a('b1')).numero, to_char((pg_temp.a('b1')).fecha_entrega, 'DD/MM/YYYY')), 'B: y dice con qué acta se entregó');
select pg_temp.la_hora();
select test.afirmar((pg_temp.ot('ot_b')).estado = 'ENTREGADA' and (pg_temp.ot('ot_b')).estado_segun = 'SALIDA_DEL_VEHICULO', 'B: la revisión de cada hora no la mueve');
select test.afirmar(pg_temp.avisos('oficina2', 'ot_b', 'Orden % entregada: falta el acta') = 1
                and pg_temp.avisos('oficina2', 'ot_b', 'Orden % entregada: falta facturar') = 0, 'B: falta el acta, todavía no se factura');
select pg_temp.no_puede('oficina', format('update public.ordenes_trabajo set estado = ''FACTURADA'' where id = %L', pg_temp.txt('ot_b')),
  'B: sin acta vigente no se factura', 'no tiene acta de conformidad');
select test.afirmar((select f.fecha_entrega is null from public.ot_fechas_clave f where f.orden_id = pg_temp.id('ot_b')), 'B: las fechas clave no leen la anulada');
select pg_temp.acta('b2', 'ot_b', 12);
select test.afirmar((pg_temp.a('b2')).fecha_entrega = (pg_temp.a('b1')).fecha_entrega
                and (pg_temp.a('b2')).garantia_vence = ((pg_temp.a('b1')).fecha_entrega + interval '12 months')::date,
  'B: la correcta lleva la fecha de la entrega y de ahí corre la garantía');
select test.afirmar((pg_temp.a('b2')).salida_confirmada_en = (pg_temp.a('b1')).salida_confirmada_en
                and (pg_temp.a('b2')).salida_confirmada_por = pg_temp.id('oficina')
                and (select count(*) = 1 and bool_and(s.constancia = 'La retiró el cliente, se verificó su DNI')
                       from public.ot_salidas s where s.entrega_id = pg_temp.id('b2') and s.creado_en < now() - interval '8 days')
                and (select count(*) = 1 from public.ot_salidas s where s.id = :'salida_b' and s.entrega_id = pg_temp.id('b1')),
  'B: con el aviso a portería y la constancia que ya estaban, y la anulada conserva los suyos');
select test.afirmar((pg_temp.ot('ot_b')).estado = 'ENTREGADA' and (pg_temp.ot('ot_b')).estado_segun = 'ACTA'
                and (pg_temp.ot('ot_b')).estado_segun_detalle like '%' || (pg_temp.a('b2')).numero || '%', 'B: la OT vuelve a salir de su acta');
select test.afirmar((pg_temp.a('b2')).ot_venia_de = 'TRABAJO_TERMINADO', 'B: y todavía sabe de dónde venía');
select test.afirmar(pg_temp.avisos('oficina2', 'ot_b', 'Orden % entregada: falta el acta') = 0
                and pg_temp.avisos('oficina2', 'ot_b', 'Orden % entregada: falta facturar') = 1, 'B: ya no falta el acta, ahora se factura');
select pg_temp.como('oficina');
set local role authenticated;
update public.ordenes_trabajo set estado = 'FACTURADA' where id = pg_temp.id('ot_b');
select pg_temp.cierre();
reset role;
select test.afirmar((pg_temp.ot('ot_b')).estado = 'FACTURADA', 'B: con su acta vigente se factura');
select pg_temp.no_puede('oficina', pg_temp.sql_anular('b2', 'Se quiere cambiar después de facturar', 'true'), 'B: facturada no se anula', 'ya está facturada');

-- La constancia también estaba mal (nombra a quien no retiró la unidad): el acta correcta nace sin ella, y se registra otra.
select pg_temp.emitir('ot_f', 'SR-6136-26');
select pg_temp.terminada_y_liberada('ot_f');
select pg_temp.acta('f1', 'ot_f', 12);
select pg_temp.como('oficina');
set local role authenticated;
select public.confirmar_salida_porteria(pg_temp.id('f1'));
select public.registrar_salida_fisica(pg_temp.id('f1'), 'La retiró otra persona, que no era del cliente');
select pg_temp.cierre();
reset role;
select pg_temp.fue_hace('f1', 2);
select test.afirmar(pg_temp.anular('oficina', 'f1', 'Se puso a otra persona en el acta y en la constancia', true, true) = 'ENTREGADA'
                and (pg_temp.a('f1')).constancia_tambien_mal, 'F: quien anula dice que la constancia también está mal');
select pg_temp.no_puede('oficina', format('select public.anular_acta_de_conformidad(%L, %L, true, false)', pg_temp.txt('f1'), 'Se puso a otra persona en el acta y en la constancia'),
  'F: y con otra respuesta sobre la constancia no es el mismo envío', 'la primera vez que lo enviaste');
select pg_temp.acta('f2', 'ot_f', 12);
select test.afirmar((pg_temp.a('f2')).salida_confirmada_en = (pg_temp.a('f1')).salida_confirmada_en
                and not exists (select 1 from public.ot_salidas s where s.entrega_id = pg_temp.id('f2'))
                and exists (select 1 from public.ot_salidas s where s.entrega_id = pg_temp.id('f1')),
  'F: la correcta conserva el aviso a portería y no copia la constancia mala');
select pg_temp.como('oficina');
set local role authenticated;
select public.registrar_salida_fisica(pg_temp.id('f2'), 'La retiró el cliente, se verificó su DNI');
select pg_temp.cierre();
reset role;
select test.afirmar((select s.constancia from public.ot_salidas s where s.entrega_id = pg_temp.id('f2')) = 'La retiró el cliente, se verificó su DNI',
  'F: y se registra la buena');
-- Se nota tarde: la primera se anuló sin decirlo y la constancia mala pasó a la segunda. Marcada ahí, no vuelve
-- en la tercera con la copia que quedó en la primera, y la buena se guarda de verdad.
select pg_temp.emitir('ot_n', 'SR-6143-26');
select pg_temp.terminada_y_liberada('ot_n');
select pg_temp.acta('n1', 'ot_n', 1);
select pg_temp.como('oficina');
set local role authenticated;
select public.confirmar_salida_porteria(pg_temp.id('n1'));
select public.registrar_salida_fisica(pg_temp.id('n1'), 'La retiró otra persona, que no era del cliente');
select pg_temp.cierre();
reset role;
select pg_temp.fue_hace('n1', 4);
select pg_temp.anular('oficina', 'n1', 'La garantía es de 12 meses y se puso 1', true);
select pg_temp.fue_hace('n1', 0);
select pg_temp.acta('n2', 'ot_n', 12);
select test.afirmar((select s.constancia from public.ot_salidas s where s.entrega_id = pg_temp.id('n2')) = 'La retiró otra persona, que no era del cliente',
  'F: sin decir que estaba mal, la constancia pasa a la segunda');
select pg_temp.anular('oficina', 'n2', 'La constancia nombra a quien no retiró la unidad', true, true);
select pg_temp.fue_hace('n2', 0);
select pg_temp.acta('n3', 'ot_n', 12);
select test.afirmar((pg_temp.a('n3')).salida_confirmada_en = (pg_temp.a('n1')).salida_confirmada_en
                and not exists (select 1 from public.ot_salidas s where s.entrega_id = pg_temp.id('n3')),
  'F: marcada en la segunda, la tercera no la trae de la primera');
select pg_temp.como('oficina');
set local role authenticated;
select public.registrar_salida_fisica(pg_temp.id('n3'), 'La retiró el cliente, se verificó su DNI');
select pg_temp.cierre();
reset role;
select test.afirmar((select s.constancia from public.ot_salidas s where s.entrega_id = pg_temp.id('n3')) = 'La retiró el cliente, se verificó su DNI',
  'F: y la buena queda guardada');
select pg_temp.anular('oficina', 'n3', 'El cliente pidió corregir su nombre', true);
select pg_temp.fue_hace('n3', 0);
select pg_temp.acta('n4', 'ot_n', 12);
select test.afirmar((select s.constancia from public.ot_salidas s where s.entrega_id = pg_temp.id('n4')) = 'La retiró el cliente, se verificó su DNI',
  'F: y es la que pasa a la siguiente');
-- Un acta sin la conformidad del cliente no admite constancia: tampoco la copia.
select test.afirmar(pg_temp.anular('oficina', 'f2', 'El cliente no dio su conformidad', true) = 'ENTREGADA'
                and (pg_temp.a('f2')).constancia_tambien_mal is false, 'F: sin decirlo, la constancia estaba bien');
select pg_temp.fue_hace('f2', 0);
select pg_temp.como('oficina');
set local role authenticated;
insert into public.ot_entregas (orden_id, recibe_nombre, conforme, observaciones) values (pg_temp.id('ot_f'), 'Cliente de prueba', false, 'Faltó una luz');
select pg_temp.cierre();
reset role;
select test.afirmar((select e.salida_confirmada_en is not null and not exists (select 1 from public.ot_salidas s where s.entrega_id = e.id)
                       from public.ot_entregas e where e.orden_id = pg_temp.id('ot_f') and e.anulada_en is null), 'F: la que no tiene su conformidad nace sin constancia');

-- Que se entregó lo dijo quien anula: el vehículo de una garantía anulada de la misma unidad no lo desdice.
select pg_temp.emitir('ot_p', 'SR-6144-26');
select pg_temp.terminada_y_liberada('ot_p');
select pg_temp.acta('p1', 'ot_p', 1);
select pg_temp.fue_hace('p1', 5);
select pg_temp.emitir('ot_q', 'SR-6145-26');
select pg_temp.entra_el_vehiculo('reg_q', 'SR-6145-26');
set local session_replication_role = replica;
update public.ordenes_trabajo set tipo_trabajo = 'GARANTIA', estado = 'ANULADA', motivo_anulacion = 'Garantía de prueba', unidad_id = (pg_temp.ot('ot_p')).unidad_id
 where id = pg_temp.id('ot_q');
update public.registro_vehiculos set creado_en = creado_en - interval '1 day', orden_id = pg_temp.id('ot_q'), enlazado_en = null where id = pg_temp.id('reg_q');
set local session_replication_role = origin;
select pg_temp.como('oficina');
select test.afirmar(public.ot_donde_esta_su_unidad(pg_temp.id('ot_p')) = 'SIN_REGISTRO', 'B: el vehículo de la garantía no es de esta OT');
select test.afirmar(pg_temp.anular('oficina', 'p1', 'La garantía es de 12 meses y se puso 1', true) = 'ENTREGADA'
                and (pg_temp.a('p1')).lo_dijo_su_vehiculo is false, 'B: lo dice quien anula, y queda anotado');
select pg_temp.fue_hace('p1', 0);
set local session_replication_role = replica;
update public.registro_vehiculos set anulado_en = now(), anulado_por = pg_temp.id('req'), motivo_anulacion = 'Se registró por error' where id = pg_temp.id('reg_q');
set local session_replication_role = origin;
select pg_temp.la_hora();
select test.afirmar((pg_temp.ot('ot_p')).estado = 'ENTREGADA', 'B: anulado el vehículo de la garantía, la OT sigue entregada');

-- Lo último que dijo una persona vale aunque después lo haya dicho un vehículo cargado por error: se anula ese
-- registro, y la OT sigue entregada con su fecha.
select pg_temp.acta('p2', 'ot_p', 12);
select pg_temp.entra_el_vehiculo('reg_p', 'SR-6144-26');
set local session_replication_role = replica;
update public.registro_vehiculos set orden_id = pg_temp.id('ot_p') where id = pg_temp.id('reg_p');
set local session_replication_role = origin;
select pg_temp.como('oficina');
select test.afirmar(public.ot_donde_esta_su_unidad(pg_temp.id('ot_p')) = 'EN_PLANTA', 'B: con el vehículo equivocado, la unidad figura en la planta');
select pg_temp.anular('oficina', 'p2', 'El cliente pidió corregir su nombre', null);
select test.afirmar((pg_temp.a('p2')).lo_dijo_su_vehiculo and not (pg_temp.a('p2')).unidad_ya_entregada, 'B: y lo dice él');
select pg_temp.fue_hace('p2', 0);
set local session_replication_role = replica;
update public.registro_vehiculos set anulado_en = now(), anulado_por = pg_temp.id('req'), motivo_anulacion = 'Era el de otra OT' where id = pg_temp.id('reg_p');
set local session_replication_role = origin;
select pg_temp.la_hora();
select pg_temp.acta('p3', 'ot_p', 12);
select test.afirmar((pg_temp.ot('ot_p')).estado = 'ENTREGADA' and (pg_temp.a('p3')).fecha_entrega = (pg_temp.a('p1')).fecha_entrega,
  'B: anulado ese registro, vale lo que dijo quien anuló la primera, con su fecha');

-- La que se dijo entregada y no lo estaba: la segunda acta también se anula, y la OT vuelve a donde estaba.
select pg_temp.emitir('ot_e', 'SR-6135-26');
select pg_temp.terminada_y_liberada('ot_e');
select pg_temp.acta('e1', 'ot_e', 1);
select pg_temp.anular('oficina', 'e1', 'La garantía es de 12 meses y se puso 1', true);
select pg_temp.fue_hace('e1', 0);
select pg_temp.acta('e2', 'ot_e', 12);
select test.afirmar(pg_temp.anular('oficina', 'e2', 'La unidad no se entregó, sigue en la planta', false) = 'TERMINADA', 'B: la última acta anulada es la que dice dónde está la unidad');
select pg_temp.la_hora();
select test.afirmar((pg_temp.ot('ot_e')).estado = 'TERMINADA' and (pg_temp.ot('ot_e')).estado_segun = 'TRABAJO_TERMINADO', 'B: y la revisión de cada hora no la entrega otra vez');

-- C. El vehículo figura en el registro: dónde está lo dice él --------------------------------------
select pg_temp.emitir('ot_c', 'SR-6133-26');
select pg_temp.entra_el_vehiculo('reg_c', 'SR-6133-26');
select pg_temp.terminada_y_liberada('ot_c');
select pg_temp.acta('c1', 'ot_c', 12);
select test.afirmar(public.ot_donde_esta_su_unidad(pg_temp.id('ot_c')) = 'EN_PLANTA', 'C: el vehículo está en la planta');
select test.afirmar(pg_temp.anular('oficina', 'c1', 'La firmó quien no recibe la unidad', true) = 'TERMINADA'
                and not (pg_temp.a('c1')).unidad_ya_entregada, 'C: aunque quien anula diga que se entregó, el vehículo sigue adentro');
select pg_temp.fue_hace('c1', 0);
select pg_temp.acta('c2', 'ot_c', 12);
select pg_temp.ficha('reg_c');
select pg_temp.sale('reg_c');
select pg_temp.como('oficina');
select test.afirmar(public.ot_donde_esta_su_unidad(pg_temp.id('ot_c')) = 'SALIO', 'C: el vehículo salió');
select test.afirmar(pg_temp.anular('oficina', 'c2', 'El documento de quien recibe está mal escrito', null) = 'ENTREGADA'
                and (pg_temp.a('c2')).unidad_ya_entregada and (pg_temp.a('c2')).lo_dijo_su_vehiculo, 'C: con el vehículo afuera sigue entregada, sin preguntar nada');
select test.afirmar((pg_temp.ot('ot_c')).estado_segun_detalle = format('El vehículo salió de la planta el %s.', to_char(now() at time zone 'America/Lima', 'DD/MM/YYYY')),
  'C: con las palabras de siempre');
select pg_temp.fue_hace('c2', 0);
select pg_temp.acta('c3', 'ot_c', 12);
select test.afirmar((pg_temp.ot('ot_c')).estado_segun = 'ACTA' and (pg_temp.a('c3')).fecha_entrega = (now() at time zone 'America/Lima')::date,
  'C: la correcta lleva la fecha en que salió');

-- Que se entregó lo dijo el registro del vehículo; si después ese registro se anula, ya no lo dice nadie.
select test.afirmar(pg_temp.anular('oficina', 'c3', 'Otra vez, el documento está mal escrito', null) = 'ENTREGADA', 'C: anulada la de la salida');
select pg_temp.fue_hace('c3', 0);
set local session_replication_role = replica;
update public.registro_vehiculos set creado_en = creado_en - interval '1 day' where id = pg_temp.id('reg_c');
set local session_replication_role = origin;
savepoint con_su_salida;
select pg_temp.como('req');
set local role authenticated;
select public.anular_registro_vehiculo(pg_temp.id('reg_c'), 'Se registró en la unidad que no era');
select pg_temp.cierre();
reset role;
select test.afirmar((pg_temp.ot('ot_c')).estado = 'TERMINADA', 'C: anulado el registro que la entregó, la OT vuelve a «Terminada»');
select pg_temp.la_hora();
select test.afirmar((pg_temp.ot('ot_c')).estado = 'TERMINADA', 'C: y ahí se queda');
rollback to savepoint con_su_salida;

-- El vehículo entró después de registrar el acta: su aviso y su constancia no son de esa salida.
select pg_temp.emitir('ot_k', 'SR-6142-26');
select pg_temp.terminada_y_liberada('ot_k');
select pg_temp.acta('k1', 'ot_k', 12);
select pg_temp.como('oficina');
set local role authenticated;
select public.confirmar_salida_porteria(pg_temp.id('k1'));
select public.registrar_salida_fisica(pg_temp.id('k1'), 'La retiró el cliente, se verificó su DNI');
select test.afirmar(not public.ot_acta_anterior_a_su_vehiculo(pg_temp.id('ot_k')), 'C: sin vehículo, lo hecho con el acta pasa a la correcta');
select pg_temp.cierre();
reset role;
select pg_temp.fue_hace('k1', 3);
select pg_temp.entra_el_vehiculo('reg_k', 'SR-6142-26');
set local session_replication_role = replica;
update public.registro_vehiculos set orden_id = pg_temp.id('ot_k') where id = pg_temp.id('reg_k');
set local session_replication_role = origin;
select pg_temp.ficha('reg_k');
select pg_temp.sale('reg_k');
select test.afirmar(pg_temp.anular('oficina', 'k1', 'El documento de quien recibe está mal escrito', null) = 'ENTREGADA', 'C: el que entró después del acta también salió');
select pg_temp.fue_hace('k1', 0);
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(public.ot_acta_anterior_a_su_vehiculo(pg_temp.id('ot_k')), 'C: quien ve la OT lee que ese aviso y esa constancia no pasan');
reset role;
select pg_temp.acta('k2', 'ot_k', 12);
select test.afirmar((pg_temp.a('k2')).salida_confirmada_en is null and not exists (select 1 from public.ot_salidas s where s.entrega_id = pg_temp.id('k2')),
  'C: y no pasan');

-- El vehículo que entró con una OT que Gerencia anuló y que otra reemplaza: está en la planta por la nueva.
select pg_temp.emitir('ot_g0', 'SR-6137-26');
select pg_temp.entra_el_vehiculo('reg_g', 'SR-6137-26');
select pg_temp.como('gerente');
set local role authenticated;
update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Check 613: se emitió con otros datos' where id = pg_temp.id('ot_g0');
select pg_temp.cierre();
reset role;
select pg_temp.emitir('ot_g', 'SR-6137-26');
select test.afirmar((pg_temp.ot('ot_g0')).estado = 'ANULADA' and (pg_temp.ot('ot_g')).unidad_id = (pg_temp.ot('ot_g0')).unidad_id
                and (select r.orden_id = pg_temp.id('ot_g0') and r.salida_en is null from public.registro_vehiculos r where r.id = pg_temp.id('reg_g')),
  'C: el vehículo entró con la OT que se anuló, y otra la reemplaza');
select test.afirmar(public.ot_donde_esta_su_unidad(pg_temp.id('ot_g')) = 'EN_PLANTA', 'C: para la que la reemplaza, el vehículo está en la planta');
select pg_temp.terminada_y_liberada('ot_g');
select pg_temp.acta('g1', 'ot_g', 12);
select test.afirmar(pg_temp.anular('oficina', 'g1', 'La firmó quien no recibe la unidad', null) = 'TERMINADA' and not (pg_temp.a('g1')).unidad_ya_entregada,
  'C: y su acta se anula sin preguntar dónde está');

-- D. La que se dio por terminada a mano no la arrastra el avance ------------------------------------
select pg_temp.emitir('ot_d', 'SR-6134-26');
set local session_replication_role = replica;
update public.ordenes_trabajo set estado = 'TERMINADA', estado_segun = 'A_MANO', fecha_inicio_real = now(), fecha_fin_real = now() where id = pg_temp.id('ot_d');
set local session_replication_role = origin;
select pg_temp.como('tes');
set local role authenticated;
insert into public.liberaciones_tesoreria (orden_id, liberado_por, observacion) values (pg_temp.id('ot_d'), pg_temp.id('tes'), 'Canceló el saldo');
reset role;
select pg_temp.acta('d1', 'ot_d', 12);
select test.afirmar(pg_temp.anular('oficina', 'd1', 'Se registró en la orden de al lado', false) = 'TERMINADA', 'D: vuelve a «Terminada»');
select pg_temp.la_hora();
select test.afirmar((pg_temp.ot('ot_d')).estado = 'TERMINADA' and (pg_temp.ot('ot_d')).estado_segun = 'A_MANO', 'D: y ahí se queda, aunque el taller no haya reportado nada');

-- G. La garantía, con la regla 7 quitada: solo cambia de estado y nadie le debe un acta --------------
select pg_temp.emitir('ot_h', 'SR-6139-26');
set local session_replication_role = replica;
update public.ordenes_trabajo set tipo_trabajo = 'GARANTIA' where id = pg_temp.id('ot_h');
set local session_replication_role = origin;
select test.afirmar((select g.modo = 'SE_QUITA' from public.reglas_entre_areas g where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT'), 'G: la regla 7 está quitada');
-- La garantía se da por terminada a mano (el armazón, como en el check 588).
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_h');
update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot_h');
select pg_temp.cierre();
reset role;
select test.afirmar((pg_temp.ot('ot_h')).estado = 'TERMINADA', 'G: la garantía quedó terminada');
select pg_temp.como('tes');
set local role authenticated;
insert into public.liberaciones_tesoreria (orden_id, liberado_por, observacion) values (pg_temp.id('ot_h'), pg_temp.id('tes'), 'No se cobra');
reset role;
select pg_temp.acta('h1', 'ot_h', 1);
select test.afirmar(pg_temp.anular('oficina', 'h1', 'La garantía es de 12 meses y se puso 1', true) = 'ENTREGADA', 'G: sigue entregada');
select test.afirmar(pg_temp.avisos('oficina2', 'ot_h', '%falta el acta%') = 0 and pg_temp.avisos('oficina2', 'ot_h', '%terminada%') = 0,
  'G: a nadie le queda un acta por registrar');
select test.afirmar((select n.cuerpo like '%esta OT no necesita otra acta.' and n.cuerpo not like '%falta%' from public.notificaciones n
                      where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('ot_h') and n.titulo like 'Acta % anulada'), 'G: y Gerencia lo lee así');
select pg_temp.como('oficina');
set local role authenticated;
select test.afirmar(public.anular_acta_de_conformidad(pg_temp.id('h1'), 'La garantía es de 12 meses y se puso 1', true) = '{"estado": "ENTREGADA", "pide_acta": false}'::jsonb,
  'G: el mismo envío repetido contesta lo mismo, y dice que no falta otra');
reset role;

-- H. La factura de la unidad se registró antes que el acta correcta ----------------------------------
select pg_temp.emitir('ot_i', 'SR-6140-26');
select pg_temp.terminada_y_liberada('ot_i');
select pg_temp.acta('i1', 'ot_i', 1);
set local session_replication_role = replica;
with f as (
  insert into public.facturas_venta (codigo_interno, cotizacion_pdf_id, cotizacion_numero, cliente_id, cliente, numero, fecha_emision, fecha_vencimiento,
                                     moneda, total, ruta_storage, nombre_archivo, tamano_bytes, registrado_por)
  select 'SR-6140-26', o.cotizacion_pdf_id, 'QA-613-ot_i', o.cliente_id, 'QA CLIENTE DE LA OT 613', 'F613-1', current_date, current_date,
         'PEN', 9000, 'factura/613.pdf', '613.pdf', 100, pg_temp.id('oficina')
    from public.ordenes_trabajo o where o.id = pg_temp.id('ot_i') returning id)
insert into public.facturas_venta_unidades (factura_id, numero_de_unidad, de_unidades, codigo_interno, monto)
select f.id, (pg_temp.ot('ot_i')).numero_de_unidad, 1, 'SR-6140-26', 9000 from f;
set local session_replication_role = origin;
select test.afirmar(pg_temp.anular('oficina', 'i1', 'La garantía es de 12 meses y se puso 1', true) = 'ENTREGADA', 'H: con la factura registrada y la OT sin marcar, el acta todavía se anula');
select test.afirmar((select n.cuerpo like '%su factura ya está registrada: registra el acta correcta, sin ella la orden no se marca como facturada.' from public.notificaciones n
                      where n.usuario_id = pg_temp.id('oficina2') and n.origen_id = pg_temp.id('ot_i') and n.titulo like 'Orden % entregada: falta el acta')
                and (select n.cuerpo like '%La factura de la unidad ya está registrada.' from public.notificaciones n
                      where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('ot_i') and n.titulo like 'Acta % anulada'), 'H: los avisos dicen que la factura ya está');
select pg_temp.fue_hace('i1', 0);
select pg_temp.acta('i2', 'ot_i', 12);
select test.afirmar(pg_temp.avisos('oficina2', 'ot_i', 'Orden % entregada: márcala como facturada') = 1
                and pg_temp.avisos('oficina2', 'ot_i', 'Orden % entregada: falta facturar') = 0, 'H: con la correcta, lo que falta es marcarla');
-- El motivo largo va resumido en el aviso; entero, en el acta.
select pg_temp.emitir('ot_j', 'SR-6141-26');
select pg_temp.terminada_y_liberada('ot_j');
select pg_temp.acta('j1', 'ot_j', 1);
select test.afirmar(pg_temp.anular('oficina', 'j1', repeat('El motivo es largo y se explica con detalle. ', 10), false) = 'TERMINADA', 'H: un motivo largo también la anula');
select test.afirmar(char_length((pg_temp.a('j1')).motivo_anulacion) > 400
                and (select bool_and(char_length(n.cuerpo) < 420) from public.notificaciones n where n.origen_id = pg_temp.id('ot_j') and n.titulo like 'Acta % anulada'),
  'H: el motivo largo va resumido en los avisos y entero en el acta');

-- E. Todo lo que lee el acta dice si le importa la vigente ------------------------------------------
do $$
declare
  v_lista text;
  -- Las que no la buscan por su OT: el borrado que siempre rechaza y el disparador
  -- que recibe la fila y manda a mirar la OT. Y la que pregunta por la última, esté
  -- anulada o no.
  sin_mirar constant text[] := array['fn_documento_numerado_no_se_borra', 'fn_avisos_cumplidos', 'ot_acta_anterior_a_su_vehiculo'];
begin
  select string_agg(p.proname, ', ' order by p.proname) into v_lista
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.prosrc like '%ot_entregas%' and p.prosrc not like '%anulada_en%' and p.proname <> all (sin_mirar);
  perform test.afirmar(v_lista is null, 'E: leen el acta sin mirar si está anulada: ' || coalesce(v_lista, 'ninguna'));
  select string_agg(c.relname, ', ') into v_lista from pg_class c
   where c.relkind in ('v', 'm') and c.relnamespace = 'public'::regnamespace
     and pg_get_viewdef(c.oid) like '%ot_entregas%' and pg_get_viewdef(c.oid) not like '%anulada_en%';
  perform test.afirmar(v_lista is null, 'E: vistas que leen el acta sin mirar si está anulada: ' || coalesce(v_lista, 'ninguna'));
end $$;

rollback;
