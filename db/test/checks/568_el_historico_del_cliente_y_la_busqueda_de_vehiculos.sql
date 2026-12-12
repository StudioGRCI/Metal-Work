-- El histórico de cada cliente, su clasificación y el cliente de cada vehículo
-- (pedidos 35, 37 y 38 de Administración, migración 20261216100000).
--
-- Con tres clientes armados a mano: uno con tres unidades este año (frecuente),
-- uno con una sola y su garantía (ocasional) y uno que solo cotizó (potencial).
-- Las cuentas se escriben aquí a mano, con lo que NO entra: la OT anulada, la de
-- borrador y la garantía no cuentan como compra. Después, quién lee cada cosa
-- con el rol real: el vendedor ve el histórico; Requerimientos, que registra el
-- ingreso, ve el cliente de cada vehículo y no el histórico; el vendedor no ve
-- el cliente de los vehículos; la regla la cambian solo Gerencia y Administración.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA','Ventas','qa-568-ven@demo.pe','VENDEDOR', :'sede_id') as ven_id \gset
select test.crear_usuario('QA','Requerimientos','qa-568-req@demo.pe','REQUERIMIENTOS', :'sede_id') as req_id \gset
select test.crear_usuario('QA','Oficina','qa-568-adm@demo.pe','ADMINISTRACION', :'sede_id') as adm_id \gset
select test.crear_usuario('QA','Gerencia','qa-568-ger@demo.pe','GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('QA','Supervision','qa-568-sup@demo.pe','SUPERVISOR_GENERAL', :'sede_id') as sup_id \gset
select id as carroceria_id from public.tipos_carroceria where activo order by orden_secuencia limit 1 \gset

select gen_random_uuid() as c_frec \gset
select gen_random_uuid() as c_ocas \gset
select gen_random_uuid() as c_pot \gset
select gen_random_uuid() as u_frec \gset
select gen_random_uuid() as u_ocas \gset
select gen_random_uuid() as veh_id \gset
select gen_random_uuid() as veh_libre \gset

-- El permiso de la regla lo tienen Gerencia y Administración, y nadie más.
select test.afirmar(
  (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'clientes.clasificacion') = array['ADMINISTRACION', 'GERENTE'],
  'clientes.clasificacion lo tienen Gerencia y Administración');
select test.afirmar((select umbral_frecuente = 3 and meses = 12 from public.clientes_regla_clasificacion where unica),
  'la regla nace con 3 unidades en 12 meses (D5)');

-- Armazón: clientes, unidades, OT y cotizaciones sin pasar por sus reglas.
set local session_replication_role = replica;
insert into public.clientes (id, tipo_documento, numero_documento, razon_social) values
  (:'c_frec', 'RUC', '20990000568', 'QA FRECUENTE 568 S.A.C.'),
  (:'c_ocas', 'DNI', '56800001', 'QA OCASIONAL 568'),
  (:'c_pot', 'RUC', '20990001568', 'QA POTENCIAL 568 S.A.C.');
insert into public.unidades (id, cliente_id, placa, codigo_interno, marca, modelo, tipo_vehiculo) values
  (:'u_frec', :'c_frec', 'QAF-568', 'QA_FR_568', 'VOLVO', 'FMX', 'VOLQUETE'),
  (:'u_ocas', :'c_ocas', 'QAO-568', 'QA_OC_568', 'HINO', '500', 'CAMION');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro, motivo_anulacion) values
  -- Frecuente: tres compradas en los últimos meses (una en proceso, dos entregadas), más una anulada y una en borrador que no cuentan.
  ('95681-2099', :'c_frec', :'u_frec', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 568', 'EN_PROCESO', current_date - 10, null),
  ('95682-2099', :'c_frec', :'u_frec', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 568', 'ENTREGADA', current_date - 60, null),
  ('95683-2099', :'c_frec', :'u_frec', :'sede_id', 'REPARACION', 'NORMAL', 'QA 568', 'FACTURADA', current_date - 200, null),
  ('95684-2099', :'c_frec', :'u_frec', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 568', 'ANULADA', current_date - 5, 'QA anulada'),
  ('95685-2099', :'c_frec', :'u_frec', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 568', 'BORRADOR', current_date - 3, null),
  -- Ocasional: una comprada hace dos años y su garantía, que no es compra.
  ('95686-2099', :'c_ocas', :'u_ocas', :'sede_id', 'FABRICACION', 'NORMAL', 'QA 568', 'ENTREGADA', current_date - 700, null),
  ('95687-2099', :'c_ocas', :'u_ocas', :'sede_id', 'GARANTIA', 'NORMAL', 'QA 568', 'TERMINADA', current_date - 30, null);
insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, estado, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, creado_en,
                                    motivo_anulacion, anulado_por, anulado_en)
select g.id, g.numero, g.cliente, :'carroceria_id', g.estado::public.estado_cotizacion_pdf, 'qa-568.pdf', 'cot/' || g.id || '/qa-568.pdf', 'application/pdf', 120, :'ven_id',
       now() - g.hace, g.motivo, case when g.motivo is null then null else :'ven_id'::uuid end, case when g.motivo is null then null else now() end
  from (values
    (gen_random_uuid(), 'QA-568-1', :'c_frec'::uuid, 'APROBADA', interval '400 days', null),
    (gen_random_uuid(), 'QA-568-2', :'c_pot'::uuid, 'POR_REVISAR', interval '20 days', null),
    (gen_random_uuid(), 'QA-568-3', :'c_pot'::uuid, 'ANULADA', interval '900 days', 'QA anulada')
  ) as g(id, numero, cliente, estado, hace, motivo);
-- Un vehículo de la unidad del frecuente y uno de cochera, sin unidad.
-- El del frecuente entra con su OT en proceso: Supervisión general no ve su número.
insert into public.registro_vehiculos (id, placa, unidad, empresa, motivo, ingreso_por, ingreso_en, unidad_id, orden_id) values
  (:'veh_id', 'QAF-568', 'VOLVO FMX', 'ESCRITO AL ENTRAR', 'FABRICACION', :'req_id', now() - interval '2 days', :'u_frec',
   (select id from public.ordenes_trabajo where numero = '95681-2099')),
  (:'veh_libre', 'QAC-568', 'Tracto', 'TERCERO DE COCHERA', 'COCHERA', :'req_id', now() - interval '1 day', null, null);
set local session_replication_role = origin;

select set_config('prueba.frec', :'c_frec', true);
select set_config('prueba.ocas', :'c_ocas', true);
select set_config('prueba.pot', :'c_pot', true);
select set_config('prueba.veh', :'veh_id', true);
select set_config('prueba.libre', :'veh_libre', true);

set local role authenticated;

-- 1. El vendedor lee el histórico, con las cuentas escritas a mano ---------------------------------
select test.como_usuario(:'ven_id');
select test.afirmar(
  (select row(unidades_en_fabricacion, unidades_entregadas, unidades_total, unidades_recientes, garantias, cotizaciones, ultima_compra, clasificacion)
     = row(1, 2, 3, 3, 0, 1, current_date - 10, 'FRECUENTE')
     from public.clientes_historial() where cliente_id = current_setting('prueba.frec')::uuid),
  'frecuente: 1 en proceso + 2 entregadas = 3 este año; la anulada y el borrador no cuentan; última compra hace 10 días');
select test.afirmar(
  (select primer_vinculo = (now() at time zone 'America/Lima')::date - 400
     from public.clientes_historial() where cliente_id = current_setting('prueba.frec')::uuid),
  'el primer vínculo es su primera cotización, que va antes que la primera OT');
select test.afirmar(
  (select row(unidades_total, unidades_recientes, garantias, clasificacion) = row(1, 0, 1, 'OCASIONAL')
     from public.clientes_historial() where cliente_id = current_setting('prueba.ocas')::uuid),
  'ocasional: una compra hace dos años; la garantía va aparte y no es compra');
select test.afirmar(
  (select row(unidades_total, cotizaciones, ultima_compra, clasificacion) is not distinct from row(0, 1, null::date, 'POTENCIAL')
     from public.clientes_historial() where cliente_id = current_setting('prueba.pot')::uuid),
  'potencial: una cotización vigente (la anulada no cuenta) y ninguna OT');
select test.afirmar(
  (select unidades_en_el_periodo = 2 from public.clientes_historial(current_date - 90, current_date)
    where cliente_id = current_setting('prueba.frec')::uuid),
  'en el periodo de los últimos 90 días caen 2 de sus 3 compras');
select test.afirmar(
  (select count(*) = 2 from public.clientes_historial(null, null, array[current_setting('prueba.pot')::uuid, current_setting('prueba.ocas')::uuid])),
  'con p_clientes, solo esos clientes');
-- La regla no la cambia el vendedor.
select test.debe_fallar($$select public.guardar_regla_clasificacion_clientes(2::smallint, 12::smallint)$$,
  'el vendedor no cambia la regla', 'clientes.clasificacion');
select test.debe_fallar($$update public.clientes_regla_clasificacion set umbral_frecuente = 2$$,
  'nadie cambia la regla por fuera de su función', 'permission denied');
-- Y no ve de quién es cada vehículo: no ve el registro de vehículos.
select test.debe_fallar(format('select * from public.vehiculos_de_quien(array[%L]::uuid[])', current_setting('prueba.veh')),
  'el vendedor no lee el cliente de los vehículos', 'ingreso de vehículos');

-- 2. Requerimientos ve el cliente de cada vehículo y no el histórico -------------------------------
select test.como_usuario(:'req_id');
select test.afirmar(
  (select row(cliente, tipo_documento, documento, tipo_vehiculo, orden_numero) = row('QA FRECUENTE 568 S.A.C.', 'RUC', '20990000568', 'VOLQUETE', '95681-2099')
     from public.vehiculos_de_quien(array[current_setting('prueba.veh')::uuid])),
  'Requerimientos lee el cliente, su RUC y el tipo de la unidad del vehículo');
select test.afirmar(
  (select cliente is null from public.vehiculos_de_quien(array[current_setting('prueba.libre')::uuid])),
  'el de cochera sin unidad no tiene cliente registrado: la pantalla muestra lo escrito al entrar');
select test.debe_fallar($$select * from public.clientes_historial()$$,
  'Requerimientos no lee el histórico de los clientes', 'permiso para ver los clientes');
select test.debe_fallar($$select * from public.vehiculos_de_quien(array(select gen_random_uuid() from generate_series(1, 2001)))$$,
  'no más de 2000 ingresos a la vez', 'demasiados');

-- 2b. Supervisión general ve los clientes, y ni sus OT ni sus cotizaciones: el histórico no se las cuenta
select test.como_usuario(:'sup_id');
select test.afirmar(
  (select count(*) = 0 from public.cotizaciones_pdf where cliente_id = current_setting('prueba.pot')::uuid),
  'Supervisión general no lee las cotizaciones del potencial en la tabla');
select test.afirmar(
  (select row(cotizaciones, primer_vinculo, clasificacion) is not distinct from row(0, null::date, null::text)
     from public.clientes_historial() where cliente_id = current_setting('prueba.pot')::uuid),
  'y el histórico tampoco se las cuenta: ni cuántas, ni desde cuándo, ni que es potencial');
select test.afirmar(
  (select count(*) = 0 from public.ordenes_trabajo where cliente_id = current_setting('prueba.frec')::uuid),
  'Supervisión general no lee las OT del frecuente en la tabla');
select test.afirmar(
  (select row(unidades_en_fabricacion, unidades_entregadas, unidades_total, cotizaciones, ultima_compra, clasificacion)
     is not distinct from row(0, 0, 0, 0, null::date, null::text)
     from public.clientes_historial() where cliente_id = current_setting('prueba.frec')::uuid),
  'y el histórico tampoco le cuenta sus OT: ni cuántas, ni en qué van, ni la última compra (decisión de la 20261126452000); sin ellas no se clasifica: vacío, no «sin movimiento»');
select test.afirmar(
  (select cliente is not null and orden_numero is null from public.vehiculos_de_quien(array[current_setting('prueba.veh')::uuid])),
  'del vehículo ve el cliente, que es su trabajo, y no el número de la OT');

-- 3. Administración y Gerencia cambian la regla, y la clasificación la sigue -----------------------
select test.como_usuario(:'adm_id');
select public.guardar_regla_clasificacion_clientes(4::smallint, 12::smallint);
select test.afirmar(
  (select clasificacion = 'OCASIONAL' from public.clientes_historial() where cliente_id = current_setting('prueba.frec')::uuid),
  'con 4 unidades por año, el de 3 pasa a ocasional');
select test.afirmar(
  (select actualizado_por = public.usuario_actual() from public.clientes_regla_clasificacion where unica),
  'la regla dice quién la cambió');
select test.debe_fallar($$select public.guardar_regla_clasificacion_clientes(1::smallint, 12::smallint)$$,
  'un cliente frecuente compra al menos 2', 'entre 2 y 50');
select test.debe_fallar($$select public.guardar_regla_clasificacion_clientes(3::smallint, 0::smallint)$$,
  'el periodo es de al menos un mes', 'de 1 a 60');
select test.como_usuario(:'ger_id');
select public.guardar_regla_clasificacion_clientes(3::smallint, 6::smallint);
select test.afirmar(
  (select row(unidades_recientes, clasificacion) = row(2, 'OCASIONAL') from public.clientes_historial()
    where cliente_id = current_setting('prueba.frec')::uuid),
  'con 3 en 6 meses, la de hace 200 días ya no cuenta: 2 recientes, ocasional');

reset role;
rollback;
