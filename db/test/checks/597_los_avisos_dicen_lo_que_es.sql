-- Los avisos dicen lo que es y llevan a donde es (migración 20270115510000;
-- StudioGRCI, 2026-12-23: «valida en otro hilo las notificaciones»). Cada paso
-- con la cuenta que lo da y `set local role authenticated`:
--   * ningún aviso nace con dos puntos seguidos, y la descripción larga se corta
--     en un espacio;
--   * el código nuevo abre la OT, el plano abre su código, el requerimiento
--     anulado abre la lista que muestra los anulados, y el material corregido,
--     la orden que lo lleva;
--   * la OT terminada con la salida ya liberada no le pide a Tesorería liberarla,
--     y dice quién la dio por terminada: el taller o Administración;
--   * a Almacén, que no abre las OT, la observación le llega entera y sin enlace;
--   * si quien pidió ya no tiene cuenta, la respuesta va a su puesto;
--   * el recordatorio de lo vencido dice todo lo que sigue vencido, el último vale
--     por los anteriores, y sin nada vencido se da por leído.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000597', 'PRUEBAS 597 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA597', 'Taller prueba 597') on conflict (codigo) do nothing;
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000597', 'QA CLIENTE 597 S.A.C.');
do $$
declare v text; v_id uuid; v_sede uuid := (select id from public.sedes where codigo = 'QA597');
begin
  foreach v in array array['admin:ADMIN', 'req:REQUERIMIENTOS', 'log:COMPRADOR', 'alm:ALMACENERO', 'ger:GERENTE', 'tra:TRAMITADOR',
                           'trb:TRAMITADOR', 'jefe:SUPERVISOR', 'dis:DISENO', 'ven:VENDEDOR', 'ofi:ADMINISTRACION', 'tes:TESORERIA',
                           'rrhh:RECURSOS_HUMANOS'] loop
    v_id := test.crear_usuario(split_part(v, ':', 1), 'Check 597', split_part(v, ':', 1) || '597@demo.pe', split_part(v, ':', 2), v_sede);
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  update public.usuarios set activo = false where activo and correo not like '%597@demo.pe';
  foreach v in array array['req:REQ', 'log:LOG', 'alm:ALM', 'ger:GER', 'tra:ADM', 'trb:ADM', 'jefe:MTZ', 'dis:DIS', 'ven:GCO', 'ofi:ADM',
                           'tes:TES', 'rrhh:RRH'] loop
    update public.usuarios set area_id = (select id from public.areas where codigo = split_part(v, ':', 2))
     where id = current_setting('prueba.' || split_part(v, ':', 1))::uuid;
  end loop;
  perform set_config('prueba.mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material
                                     where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1), true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK597-PLA', 'Plancha de prueba (597)', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000597' || d, 'PROVEEDOR DE PRUEBA 597 S.A.C.', 'Av. Argentina 597, Lima', '999 597 597' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000597' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['rq', 'rq2', 'oc1', 'tr1', 'plano', 'rev', 'cot', 'ot'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- La ruta y el texto del último aviso de esa cuenta con ese título.
create or replace function pg_temp.ruta(p_quien text, p_titulo text) returns text language sql volatile as $$
  select coalesce((select ruta from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo like p_titulo || '%'
                    order by creado_en desc limit 1), 'no llegó');
$$;
create or replace function pg_temp.cuerpo(p_quien text, p_titulo text) returns text language sql volatile as $$
  select coalesce((select cuerpo from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo like p_titulo || '%'
                    order by creado_en desc limit 1), 'no llegó');
$$;
create or replace function pg_temp.igual(p_hay text, p_debe text, p_que text) returns void language plpgsql as $$
begin
  perform test.afirmar(p_hay is not distinct from p_debe, format('%s: tiene que ser «%s» y es «%s»', p_que, p_debe, p_hay));
end $$;

-- 1. El texto ---------------------------------------------------------------------------------
select test.afirmar(
  not has_function_privilege('authenticated', 'public.resumen_para_aviso(text, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.quien_sigue_con_esto(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_aviso_bien_puntuado()', 'execute'),
  'son del sistema: la gente no las llama');
select pg_temp.igual(public.resumen_para_aviso('  Tolva de   3 mm '), 'Tolva de 3 mm.', 'una descripción corta va entera y con su punto');
select pg_temp.igual(public.resumen_para_aviso('Tolva con compuerta neumática', 14), 'Tolva con…', 'una larga se corta en el espacio');
select pg_temp.igual(public.resumen_para_aviso('Tolvaconcompuertaneumatica', 10), 'Tolvaconc…', 'sin espacios se corta en el largo');
select pg_temp.igual(public.resumen_para_aviso(null), '', 'sin descripción no agrega nada');
do $$
declare v record;
begin
  for v in select * from (values
      ('Cliente X S.A.C.. Emite la guía.', 'Cliente X S.A.C. Emite la guía.'),
      ('¿Llegó completo?. Revísalo.', '¿Llegó completo? Revísalo.'),
      ('Falta el resto... Avisa.', 'Falta el resto... Avisa.'),
      ('Lo recogió: Juan…. No salió: 1 UND.', 'Lo recogió: Juan…. No salió: 1 UND.')) x(antes, despues) loop
    insert into public.notificaciones (usuario_id, titulo, cuerpo) values (pg_temp.id('ven'), 'Puntuación 597', v.antes);
    perform test.afirmar(exists (select 1 from public.notificaciones where titulo = 'Puntuación 597' and cuerpo = v.despues),
      format('«%s» se guarda como «%s»', v.antes, v.despues));
  end loop;
end $$;

-- 2. La venta que se vuelve OT ----------------------------------------------------------------
do $$
declare v_num text; v_ruta text;
begin
  perform test.como_usuario(pg_temp.id('ven'));
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades, forma_pago)
  values (pg_temp.id('cot'), 'QA-597', (select id from public.clientes where numero_documento = '20990000597'),
          (select id from public.tipos_carroceria where activo order by orden_secuencia, id limit 1),
          'cot.pdf', 'cot/' || pg_temp.id('cot') || '/cot.pdf', 'application/pdf', 120, pg_temp.id('ven'), 50000, 'USD', 1, 'Contado');
  reset role;
  perform test.como_usuario(pg_temp.id('ger'));
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot');
  reset role;
  perform test.como_usuario(pg_temp.id('ofi'));
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := 'ot/' || pg_temp.id('ot') || '/' || gen_random_uuid()::text || '.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, pg_temp.id('ofi')::text, '{"mimetype": "application/pdf", "size": 2048}');
  perform public.crear_ot_de_cotizacion_en_el_sistema(pg_temp.id('cot'), pg_temp.id('ot'), v_num, 'QA597 SR/1', 'SEMIRREMOLQUE',
    (now() at time zone 'America/Lima')::date + 30, v_ruta, 'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"CHASIS","detalle":"Tolva de 3 mm"}]'::jsonb, '[]'::jsonb);
  reset role;
end $$;
select pg_temp.igual(pg_temp.ruta('jefe', 'Código nuevo en el taller'), '/ordenes/' || pg_temp.id('ot'),
  'el código nuevo le abre al supervisor su OT, que ya existe, y no la lista de planos, que está vacía');
select test.afirmar(pg_temp.cuerpo('jefe', 'Código nuevo en el taller') like '%Diseño cargará sus planos y Recursos Humanos sus etapas.'
                    and pg_temp.cuerpo('dis', 'Código nuevo con su OT') like '%Carga sus planos y su lista de materiales.',
  'y dice quién carga cada cosa: las etapas las pone Recursos Humanos');

-- 3. El plano abre su código ------------------------------------------------------------------
select test.como_usuario(pg_temp.id('dis'));
set local role authenticated;
do $$ begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('planos-codigo', pg_temp.id('plano') || '/' || pg_temp.id('rev') || '.pdf', pg_temp.id('dis'), pg_temp.id('dis')::text,
          '{"mimetype": "application/pdf", "size": 81234}');
  perform public.registrar_plano_codigo(pg_temp.id('plano'), pg_temp.id('rev'), 'QA597 SR/1', '001', 'Estructura de prueba',
    pg_temp.id('mtz'), null, 'estructura.pdf', 40);
end $$;
reset role;
select pg_temp.igual((select ruta from public.notificaciones where usuario_id = pg_temp.id('jefe') and origen_id = pg_temp.id('plano')),
  '/planos?q=QA597+SR%2F1', 'el aviso del plano abre los de su código');

-- 4. A Almacén la observación le llega en el aviso, entera: no abre las OT -------------------------
select set_config('prueba.larga', 'Falta el candado' || repeat(', y el pasador de la puerta', 60) || ': lo último que se dice', true);
select test.como_usuario(pg_temp.id('ger'));
set local role authenticated;
select public.levantar_observacion_ot(pg_temp.id('ot'), (select id from public.areas where codigo = 'ALM'), current_setting('prueba.larga'));
select public.levantar_observacion_ot(pg_temp.id('ot'), pg_temp.id('mtz'), 'El chasis no lleva el refuerzo');
reset role;
select test.afirmar(pg_temp.ruta('jefe', 'Observación en la orden') like '/ordenes/' || pg_temp.id('ot') || '%',
  'a Maestranza le llega con su OT');
select pg_temp.igual((select coalesce(ruta, 'sin enlace') || ' · ' || cuerpo from public.notificaciones
                       where usuario_id = pg_temp.id('alm') and titulo like 'Observación en la orden%'),
  format('sin enlace · Para %s: %s. Cuando esté, avísale a %s, que la da por resuelta.',
         (select nombre from public.areas where codigo = 'ALM'), current_setting('prueba.larga'), public.puesto_de(pg_temp.id('ger'))),
  'a Almacén le llega la observación y a quién responderle, sin un enlace que no abre');

-- Administración recibe dos: el de entregar, que se llama solo «Orden … terminada», es el que se mira.
-- Por su texto: los avisos de esta prueba nacen con la misma hora, y su lugar en la tabla no dice cuál es el último.
create or replace function pg_temp.la_terminada_dice(p_como text) returns integer language sql volatile as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = pg_temp.id('ofi') and titulo ~ '^Orden [^ ]+ terminada$' and cuerpo like p_como;
$$;

-- 5. Terminada con la salida ya liberada -------------------------------------------------------
do $$
declare v_antes integer;
begin
  perform test.como_usuario(pg_temp.id('admin'));
  -- La OT ya está en el taller: cómo llegó ahí no es de esta prueba.
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot');
  perform set_config('session_replication_role', 'origin', true);
  update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot');
  perform test.afirmar(pg_temp.ruta('tes', 'Orden % terminada: falta liberar la salida') = '/ordenes/' || pg_temp.id('ot'),
    'la primera vez, Tesorería tiene que liberar la salida');
  perform pg_temp.igual(pg_temp.cuerpo('tes', 'Orden % terminada: falta liberar la salida'),
    'El taller la dio por terminada. Confirma que el cliente está al día para que la unidad pueda salir.', 'la que terminó el taller');
  -- La que termina porque Administración la dio por terminada, como la pone el sistema.
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot');
  update public.notificaciones set creado_en = creado_en - interval '1 hour' where usuario_id = pg_temp.id('tes');
  perform set_config('session_replication_role', 'origin', true);
  perform set_config('metalwork.estado_por_lo_registrado', pg_temp.id('ot')::text, true);
  update public.ordenes_trabajo set estado = 'TERMINADA', estado_segun = 'TRABAJO_TERMINADO' where id = pg_temp.id('ot');
  perform set_config('metalwork.estado_por_lo_registrado', '', true);
  perform pg_temp.igual(pg_temp.cuerpo('tes', 'Orden % terminada: falta liberar la salida'),
    'Administración la dio por terminada. Confirma que el cliente está al día para que la unidad pueda salir.', 'la que terminó Administración');
  perform test.afirmar(pg_temp.la_terminada_dice('Lista para entregar cuando Tesorería libere la salida.') = 2 and pg_temp.la_terminada_dice('%') = 2,
    'y Administración espera a Tesorería');
  perform test.como_usuario(pg_temp.id('tes'));
  set local role authenticated;
  insert into public.liberaciones_tesoreria (orden_id) values (pg_temp.id('ot'));
  reset role;
  perform test.afirmar(not exists (select 1 from public.notificaciones where usuario_id = pg_temp.id('tes') and leida_en is null
                                      and titulo like 'Orden % terminada: falta liberar la salida'), 'liberada, su aviso se cierra');
  select count(*) into v_antes from public.notificaciones where usuario_id = pg_temp.id('tes');
  perform test.como_usuario(pg_temp.id('admin'));
  perform set_config('session_replication_role', 'replica', true);
  update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot');
  perform set_config('session_replication_role', 'origin', true);
  update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot');
  perform test.afirmar((select count(*) from public.notificaciones where usuario_id = pg_temp.id('tes')) = v_antes,
    'si vuelve al taller y termina otra vez, a Tesorería no se le pide liberarla de nuevo');
  perform test.afirmar(pg_temp.la_terminada_dice('Tesorería ya liberó la salida%') = 1 and pg_temp.la_terminada_dice('%') = 3,
    'y a Administración se le dice que ya está liberada');
end $$;

-- 6. El requerimiento, la compra y el material corregido ----------------------------------------
select test.como_usuario(pg_temp.id('req'));
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id(c), pg_temp.id('mtz'), 'CHK597-UNO', 'Armado de la prueba 597', null,
  jsonb_build_array(jsonb_build_object('descripcion', 'Insumo de prueba', 'cantidad', 3,
          'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat'))))
  from unnest(array['rq', 'rq2']) c;
select public.anular_requerimiento(pg_temp.id('rq2'), 'Ya no hace falta');
reset role;
select pg_temp.igual((select ruta from public.notificaciones where usuario_id = pg_temp.id('alm') and origen_id = pg_temp.id('rq2')
                         and titulo like 'Requerimiento anulado: %'), '/requerimientos/atencion?vista=todos',
  'el requerimiento anulado abre la lista donde se ve');
select test.como_usuario(pg_temp.id('alm'));
set local role authenticated;
select test.metrado_autorizado();
select public.rq_marcar_sin_stock(pg_temp.id('rq'), 'No hay nada de esto');
reset role;
select test.como_usuario(pg_temp.id('log'));
set local role authenticated;
select public.emitir_compra_del_requerimiento(pg_temp.id('oc1'), pg_temp.id('rq'), array[1::smallint], pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 3, 'precio', 120.50)),
    null, 'CONTADO', 0, 'PEN', false);
set constraints all immediate;
reset role;
select test.como_usuario(pg_temp.id('ger'));
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc1'));
reset role;
select test.como_usuario(pg_temp.id('alm'));
select public.avisar_material_corregido(pg_temp.id('mat'), 'Almacén corrigió un material de tus órdenes', 'Cambió su nombre.');
select pg_temp.igual(pg_temp.ruta('log', 'Almacén corrigió un material'), '/compras/ordenes#oc-' || pg_temp.id('oc1'),
  'el material corregido abre la orden que lo lleva');
select test.como_usuario(pg_temp.id('ger'));
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc1'), 'El proveedor ya no tiene la plancha');
reset role;
select test.afirmar((select bool_and(cuerpo ~ 'El proveedor ya no tiene la plancha(\.|$)') and count(*) > 0 from public.notificaciones
                      where origen_id = pg_temp.id('oc1') and cuerpo like '%El proveedor ya no tiene la plancha%'),
  'el motivo de la anulación termina con su punto antes de lo que sigue');

-- 7. Quien pidió ya no está: responde a su puesto -----------------------------------------------
select test.como_usuario(pg_temp.id('trb'));
set local role authenticated;
do $$ begin
  perform * from public.tramites_registrar(pg_temp.id('tr1'), (select id from public.tramite_tipos where nombre = 'SOAT'), null, null,
    'SOAT de la camioneta de reparto', 'Aseguradora', null, (now() at time zone 'America/Lima')::date - 1, null, null);
  perform public.tramites_pedir_anulacion(pg_temp.id('tr1'), 'Se registró dos veces por error.');
end $$;
reset role;
select test.como_usuario(pg_temp.id('admin'));
update public.usuarios set activo = false where id = pg_temp.id('trb');
select test.como_usuario(pg_temp.id('ger'));
set local role authenticated;
select * from public.tramites_resolver_anulacion(pg_temp.id('tr1'), true, null,
  (select anulacion_pedida_en from public.tramites_visibles(pg_temp.id('tr1'))));
reset role;
select test.afirmar(pg_temp.ruta('tra', 'Se anuló el trámite') = '/tramites/' || pg_temp.id('tr1')
                    and pg_temp.ruta('trb', 'Se anuló el trámite') = 'no llegó',
  'el otro Tramitador recibe la respuesta, y la cuenta apagada no');

-- 8. El recordatorio de lo vencido ---------------------------------------------------------------
do $$
declare
  v_d0 date := (select min(d)::date from generate_series(current_date + 40, current_date + 60, interval '1 day') d
                 where extract(isodow from d) = 2 and public.es_laborable(d::date) and public.es_laborable(d::date + 1) and public.es_laborable(d::date + 2)
                   and public.es_laborable(d::date - 1));
  v_a uuid := gen_random_uuid(); v_b uuid := gen_random_uuid(); r record;
begin
  -- Lo que ya hubiera vencido en la base no entra en esta cuenta.
  perform set_config('session_replication_role', 'replica', true);
  update public.codigo_etapas set inicio_real = coalesce(inicio_real, current_date), fin_real = current_date where fin_real is null and quitada_en is null;
  perform set_config('session_replication_role', 'origin', true);
  -- El color de la etapa sale del día de hoy; la fecha de la revisión solo dice cuándo toca recordar.
  insert into public.codigo_etapas (id, codigo_interno, orden, nombre, area_id, fin_plan, creado_por)
  values (v_a, 'CHK597_V', 1, 'Primera', pg_temp.id('mtz'), current_date - 2, pg_temp.id('dis'));
  perform * from public.revisar_tiempos_de_entrega(v_d0);
  -- La segunda recién se avisa al día siguiente: a los dos días de la primera, a ella todavía no le toca.
  insert into public.codigo_etapas (id, codigo_interno, orden, nombre, area_id, fin_plan, creado_por)
  values (v_b, 'CHK597_V', 2, 'Segunda', pg_temp.id('mtz'), current_date - 1, pg_temp.id('dis'));
  perform * from public.revisar_tiempos_de_entrega(v_d0 + 1);
  perform test.afirmar(not exists (select 1 from public.notificaciones where titulo like 'Sigue%'), 'todavía no toca recordar ninguna');
  perform * from public.revisar_tiempos_de_entrega(v_d0 + 2);
  perform test.afirmar(pg_temp.cuerpo('jefe', 'Siguen vencidas: 2 etapas') like '%CHK597_V%'
                       and pg_temp.ruta('jefe', 'Siguen vencidas: 2 etapas') = '/planos?q=CHK597_V',
    'el recordatorio dice las dos que siguen vencidas, no solo la que cumplió dos días, y abre su código');
  perform test.afirmar(pg_temp.cuerpo('jefe', 'Siguen vencidas') like '%Recursos Humanos cambie la fecha%', 'y quién puede cambiar la fecha');
  select coalesce(sum(avisos), 0) as n into r from public.revisar_tiempos_de_entrega(v_d0 + 2);
  perform test.afirmar(r.n = 0, 'la misma revisión otra vez el mismo día no repite nada');
  -- Terminadas las dos, en la revisión siguiente el recordatorio se da por leído.
  perform set_config('session_replication_role', 'replica', true);
  update public.codigo_etapas set inicio_real = current_date, fin_real = current_date where id in (v_a, v_b);
  perform set_config('session_replication_role', 'origin', true);
  perform * from public.revisar_tiempos_de_entrega((select min(d)::date from generate_series(v_d0 + 3, v_d0 + 12, interval '1 day') d where public.es_laborable(d::date)));
  perform test.afirmar(not exists (select 1 from public.notificaciones where titulo like 'Sigue%' and leida_en is null),
    'sin nada vencido, el recordatorio de antes se da por leído');
end $$;

-- 9. El que vuelve a quedar sin leer también sale al celular --------------------------------------
-- El envío va por pg_net, que la prueba no tiene: se mira que el disparador esté y cuándo corre.
select test.afirmar(
  (select pg_get_triggerdef(oid) ~* 'after update of leida_en' and pg_get_triggerdef(oid) ~* 'old\.leida_en is not null'
          and pg_get_triggerdef(oid) ~* 'new\.leida_en is null' and pg_get_triggerdef(oid) ~ 'fn_aviso_al_celular'
     from pg_trigger where tgrelid = 'public.notificaciones'::regclass and tgname = 'trg_aviso_reabierto_al_celular'),
  'el aviso leído que vuelve a quedar sin leer se manda otra vez al celular, y marcarlo leído no manda nada');

rollback;
