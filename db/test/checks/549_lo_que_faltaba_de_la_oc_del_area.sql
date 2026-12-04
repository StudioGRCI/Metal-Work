-- Lo que faltaba de la OC directa de las áreas (migración 20261204430000):
-- Administración ya no ve las OC de las otras áreas (ni sus líneas, documentos
-- ni pagos), el aviso del pago le llega al área que la emitió y la lleva a su
-- fila, los mensajes del área hablan del área, y la moneda de una OC aprobada
-- ya no cambia, para ninguna OC.
--
-- Cada paso con la cuenta del puesto (nunca como ADMIN) y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000549', 'PRUEBAS OC DEL AREA 549 S.A.C.' where not exists (select 1 from public.empresa);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  -- puesto:clave:área (vacía = sin área en la cuenta, el área sale del puesto)
  foreach v in array array['ADMINISTRACION:adm:ADM', 'RECURSOS_HUMANOS:rrhh:', 'CONTABILIDAD:conta:', 'TESORERIA:teso:',
                           'GERENTE:gerente:GGE', 'COMPRADOR:compras:LOG', 'ALMACENERO:almacen:ALM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.549@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, initcap(split_part(v, ':', 2)), 'Check 549', split_part(v, ':', 2) || '.549@prueba.local', r.id,
           (select id from public.areas where codigo = nullif(split_part(v, ':', 3), ''))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 549') = 7,
    'se crearon las siete cuentas del check, una por puesto');
  foreach v in array array['oc_rrhh', 'oc_adm', 'oc_log', 'oc_x', 'doc1', 'p1', 'p2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create or replace function pg_temp.lineas() returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 4, 'precio', 12.50))
$$;
create or replace function pg_temp.emitir(p_oc text, p_motivo text default 'Útiles de oficina para el área',
                                          p_codigo text default 'OFICINA') returns uuid language sql as $$
  select public.emitir_compra_del_area(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-549-' || p_oc, p_motivo,
                                       pg_temp.lineas(), null, 'CONTADO', 0, 'PEN', false, p_codigo)
$$;
-- Cuántas filas de cada tabla de esa OC ve la sesión: la OC, sus líneas, sus documentos y sus pagos.
create or replace function pg_temp.lo_que_ve(p_oc text) returns text language sql as $$
  select (select count(*) from public.ordenes_compra_materiales where id = pg_temp.id(p_oc)) || ':'
      || (select count(*) from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id(p_oc)) || ':'
      || (select count(*) from public.documentos_compra_material where orden_compra_id = pg_temp.id(p_oc)) || ':'
      || (select count(*) from public.pagos_orden_compra where orden_compra_id = pg_temp.id(p_oc))
$$;

-- Armazón, como dueño: un material del catálogo, un proveedor con RUC inventado y una caja.
do $$
declare v_m uuid;
begin
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK549', 'Papel bond de prueba 549',
          (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
          (select id from public.unidades_medida where codigo = 'UND'))
  returning id into v_m;
  perform set_config('prueba.material', v_m::text, true);
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 549'
    from (select '2068' || lpad(n::text, 6, '0') || d::text as r from generate_series(549000, 549200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r)
   order by r limit 1
  on conflict (tipo_documento, numero_documento) do update set activo = true;
  perform set_config('prueba.proveedor', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 549'), true);
  perform set_config('prueba.caja', test.crear_caja('PEN')::text, true);
end $$;

-- ============================================ 0. Las funciones nuevas
select test.afirmar(
  not has_function_privilege('anon', 'public.ve_las_compras_de_las_areas()', 'execute')
  and not has_function_privilege('anon', 'public.puede_ver_compra_por_su_area(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_moneda_de_la_compra_aprobada()', 'execute'),
  'anon no ejecuta las funciones nuevas, y el disparador de la moneda no lo llama la gente');

-- ============================================ 1. El área, con sus palabras
select pg_temp.como('rrhh');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.emitir('oc_x', 'abc')$q$,
  'sin decir para qué se compra no se emite', 'Cuenta para qué se compra');
select test.debe_fallar($q$select pg_temp.emitir('oc_x', 'Útiles de oficina para el área', '')$q$,
  'sin código interno tampoco, y le dice OFICINA, no PLANTA', 'OFICINA si es para tu oficina');
select test.afirmar(
  not exists (select 1 from public.ordenes_compra_materiales where id = pg_temp.id('oc_x')),
  'y no queda ninguna OC a medias');
select pg_temp.emitir('oc_rrhh');
reset role;
set constraints all immediate;
set constraints all deferred;

select pg_temp.como('adm');
set local role authenticated;
select pg_temp.emitir('oc_adm');
reset role;
set constraints all immediate;
set constraints all deferred;

select pg_temp.como('compras');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc_log'), pg_temp.id('proveedor'), 'COT-549-L', 'Pernos para el almacén',
  pg_temp.lineas(), null, 'CONTADO', 0, 'PEN', false, 'PLANTA');
reset role;
set constraints all immediate;
set constraints all deferred;

-- La boleta de RR. HH., subida por RR. HH.
select pg_temp.como('rrhh');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('documentos-compras', 'compra/' || pg_temp.id('oc_rrhh') || '/' || pg_temp.id('doc1') || '.pdf',
        pg_temp.id('rrhh')::text, '{"mimetype": "application/pdf", "size": 2048}');
insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
values (pg_temp.id('doc1'), pg_temp.id('oc_rrhh'), 'COMPROBANTE', 'boleta.pdf',
        'compra/' || pg_temp.id('oc_rrhh') || '/' || pg_temp.id('doc1') || '.pdf', 'application/pdf', 2048, pg_temp.id('rrhh'));
reset role;

-- ============================================ 2. Gerencia aprueba y Tesorería paga
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc_rrhh'));
select public.aprobar_compra(pg_temp.id('oc_adm'));
select public.aprobar_compra(pg_temp.id('oc_log'));
reset role;

select pg_temp.como('teso');
set local role authenticated;
select set_config('prueba.v1', (select pg_temp.id('oc_rrhh') || '/' || gen_random_uuid() || '.pdf'), true);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('pagos-compras', current_setting('prueba.v1'), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
select set_config('prueba.v2', (select pg_temp.id('oc_log') || '/' || gen_random_uuid() || '.pdf'), true);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('pagos-compras', current_setting('prueba.v2'), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
select public.registrar_pago_compra(pg_temp.id('p1'), pg_temp.id('oc_rrhh'), current_setting('prueba.hoy')::date, 50, true,
  'OP-549', 'b001-549', current_setting('prueba.v1'), current_setting('prueba.caja')::uuid, null);
select public.registrar_pago_compra(pg_temp.id('p2'), pg_temp.id('oc_log'), current_setting('prueba.hoy')::date, 50, true,
  'OP-549L', 'b001-550', current_setting('prueba.v2'), current_setting('prueba.caja')::uuid, null);
reset role;

-- ============================================ 3. El aviso del pago le llega al área
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('rrhh') and n.origen_id = pg_temp.id('oc_rrhh')
      and n.titulo like 'OC pagada:%' and n.cuerpo like '%márcala «Recibido»%'
      and n.ruta = '/compras/mi-area#oc-' || pg_temp.id('oc_rrhh')) = 1,
  'a RR. HH. le llega «OC pagada», que lo lleva a la fila de su OC en «Mis órdenes de compra»');
select test.afirmar(
  not exists (select 1 from public.notificaciones n
               where n.usuario_id in (pg_temp.id('compras'), pg_temp.id('adm')) and n.titulo like 'OC pagada:%'
                 and (n.origen_id in (pg_temp.id('oc_rrhh'), pg_temp.id('p1')))),
  'ni a Logística ni a Administración les llega el pago de la OC de RR. HH.');
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('compras') and n.titulo like 'OC pagada:%' and n.origen_id = pg_temp.id('p2')
      and n.ruta = '/compras/ordenes#oc-' || pg_temp.id('oc_log')) = 1,
  'el pago de la OC de Logística le sigue llegando a Logística, y lo lleva a la fila de su OC (no a la del pago)');
-- Gerencia leyó de qué área es la OC que le llegó para aprobar.
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('oc_rrhh')
      and n.titulo like 'Compra por aprobar:%' and n.cuerpo like '%Directa de Recursos Humanos%') = 1
  and (select count(*) from public.notificaciones n
        where n.usuario_id = pg_temp.id('gerente') and n.origen_id = pg_temp.id('oc_log')
          and n.cuerpo like '%Directa, sin requerimiento%') = 1,
  'a Gerencia el aviso le dice «Directa de Recursos Humanos»; la de Logística sigue «Directa, sin requerimiento»');

-- ============================================ 4. Cada puesto ve solo lo suyo
do $$
declare v_puesto text; v text;
begin
  -- Administración: la suya y la de Logística, no la de RR. HH. ni nada de lo que cuelga de ella.
  perform pg_temp.como('adm');
  set local role authenticated;
  v := pg_temp.lo_que_ve('oc_rrhh');
  perform test.afirmar(v = '0:0:0:0', format('Administración no ve la OC de RR. HH. ni sus líneas, documentos ni pagos (vio %s)', v));
  v := pg_temp.lo_que_ve('oc_adm');
  perform test.afirmar(v = '1:1:0:0', format('Administración ve la OC de su área con su línea (vio %s)', v));
  v := pg_temp.lo_que_ve('oc_log');
  perform test.afirmar(v = '1:1:0:1', format('y sigue viendo la de Logística con su pago (vio %s)', v));
  perform test.afirmar(
    not exists (select 1 from public.compras_de_mi_area() x where x.id = pg_temp.id('oc_rrhh')),
    'ni la ve en «Mis órdenes de compra»');
  -- Las listas que corren como su dueño tampoco se la muestran.
  perform test.afirmar(
    not exists (select 1 from public.ordenes_compra_listado() x where x.id = pg_temp.id('oc_rrhh'))
    and exists (select 1 from public.ordenes_compra_listado() x where x.id = pg_temp.id('oc_log'))
    and exists (select 1 from public.ordenes_compra_listado() x where x.id = pg_temp.id('oc_adm')),
    'en Órdenes de compra ve la de Logística y la suya, no la de RR. HH.');
  perform test.afirmar(
    not exists (select 1 from public.plazos_de_compras(array[pg_temp.id('oc_rrhh')]))
    and not exists (select 1 from public.recorrido_de_ordenes_compra(array[pg_temp.id('oc_rrhh')]))
    and exists (select 1 from public.plazos_de_compras(array[pg_temp.id('oc_log')])),
    'ni su plazo ni su recorrido, aunque pida su id');
  perform test.afirmar(
    not exists (select 1 from public.compras_para_aprobar() x where x.id = pg_temp.id('oc_rrhh'))
    and not exists (select 1 from public.documentos_por_aprobar() x where x.id = pg_temp.id('oc_rrhh')),
    'ni en las listas de aprobación');
  perform test.afirmar(
    not exists (select 1 from public.documentos_compra_tesoreria() x where x.id = pg_temp.id('doc1')),
    'ni la boleta de RR. HH. entre los documentos de compra');
  perform test.afirmar(
    not exists (select 1 from public.codigo_interno_compras('OFICINA') x where x.id = pg_temp.id('oc_rrhh'))
    and exists (select 1 from public.codigo_interno_compras('OFICINA') x where x.id = pg_temp.id('oc_adm'))
    and not exists (select 1 from public.compras_del_area_del_codigo('OFICINA') x where x.id = pg_temp.id('oc_rrhh')),
    'ni en el costeo del código OFICINA, donde sí ve la de su área');
  reset role;

  -- RR. HH. ve la suya, con su boleta.
  perform pg_temp.como('rrhh');
  set local role authenticated;
  v := pg_temp.lo_que_ve('oc_rrhh');
  perform test.afirmar(v like '1:1:1:%', format('RR. HH. ve su OC, su línea y su boleta (vio %s)', v));
  perform test.afirmar(pg_temp.lo_que_ve('oc_adm') = '0:0:0:0', 'y no la de Administración');
  reset role;

  -- Gerencia, Contabilidad, Tesorería y Logística la ven entera.
  foreach v_puesto in array array['gerente', 'conta', 'teso', 'compras'] loop
    perform pg_temp.como(v_puesto);
    set local role authenticated;
    v := pg_temp.lo_que_ve('oc_rrhh');
    perform test.afirmar(split_part(v, ':', 1) = '1' and split_part(v, ':', 2) = '1',
      format('%s ve la OC de RR. HH. con su línea (vio %s)', v_puesto, v));
    reset role;
  end loop;
  perform pg_temp.como('teso');
  set local role authenticated;
  perform test.afirmar(pg_temp.lo_que_ve('oc_rrhh') = '1:1:1:1', 'Tesorería ve su boleta y el pago que registró');
  perform test.afirmar(
    exists (select 1 from public.ordenes_compra_listado() x where x.id = pg_temp.id('oc_rrhh'))
    and exists (select 1 from public.plazos_de_compras(array[pg_temp.id('oc_rrhh')]))
    and exists (select 1 from public.documentos_compra_tesoreria() x where x.id = pg_temp.id('doc1')),
    'y en sus listas: la OC, su plazo y la boleta');
  reset role;

  -- Almacén no: lo que compra un área no entra al almacén.
  perform pg_temp.como('almacen');
  set local role authenticated;
  v := pg_temp.lo_que_ve('oc_rrhh');
  perform test.afirmar(v = '0:0:0:0', format('Almacén no ve la OC de RR. HH. (vio %s)', v));
  perform test.afirmar(pg_temp.lo_que_ve('oc_log') like '1:1:%', 'y sigue viendo la de Logística');
  reset role;
end $$;

-- ============================================ 4b. Almacén, Logística y Gerencia
-- Almacén no la espera: no sale en su Control de compras ni le anota la factura.
select pg_temp.como('almacen');
set local role authenticated;
select test.afirmar(
  not exists (select 1 from public.control_de_compras_almacen(null, null) x where x.id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_adm')))
  and exists (select 1 from public.control_de_compras_almacen(null, null) x where x.id = pg_temp.id('oc_log')),
  'en el Control de compras de Almacén está la OC de Logística y no las de las áreas');
select test.debe_fallar(format($q$select public.anotar_documentos_recibidos('%s', null, 'F001-549', null, null, now())$q$, pg_temp.id('oc_rrhh')),
  'Almacén no le anota la factura a la OC de RR. HH.', 'no pasa por Almacén');
reset role;

-- Gerencia sigue viéndola en sus listas.
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  exists (select 1 from public.ordenes_compra_listado() x where x.id = pg_temp.id('oc_rrhh'))
  and exists (select 1 from public.codigo_interno_compras('OFICINA') x where x.id = pg_temp.id('oc_rrhh'))
  and exists (select 1 from public.compras_para_aprobar() x where x.id = pg_temp.id('oc_rrhh'))
  and exists (select 1 from public.recorrido_de_ordenes_compra(array[pg_temp.id('oc_rrhh')])),
  'Gerencia ve la OC de RR. HH. en Órdenes de compra, en Aprobación y su recorrido');
reset role;

-- Logística la consulta: no le fija pago ni moneda, ni por aprobar.
select pg_temp.como('rrhh');
select set_config('prueba.oc_v', gen_random_uuid()::text, true);
set local role authenticated;
select pg_temp.emitir('oc_v');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('compras');
set local role authenticated;
select test.debe_fallar(format($q$select public.fijar_condicion_pago_compra('%s', 'CREDITO', 45, 'USD')$q$, pg_temp.id('oc_v')),
  'Logística no le fija pago ni moneda a la OC de RR. HH. por aprobar', 'las fijó el área');
reset role;
select test.afirmar((select condicion_pago = 'CONTADO' and moneda = 'PEN' from public.ordenes_compra_materiales where id = pg_temp.id('oc_v')),
  'y queda como la emitió RR. HH.');

-- ============================================ 5. La moneda de la OC aprobada no cambia, para ninguna
-- Una OC directa de Logística aprobada y todavía sin pago (la pagada ya tenía su guarda).
select pg_temp.como('compras');
select set_config('prueba.oc_w', gen_random_uuid()::text, true);
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc_w'), pg_temp.id('proveedor'), 'COT-549-W', 'Pernos para el almacén',
  pg_temp.lineas(), null, 'CONTADO', 0, 'PEN', false, 'PLANTA');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc_w'));
reset role;
select pg_temp.como('compras');
set local role authenticated;
select test.debe_fallar(format($q$select public.fijar_condicion_pago_compra('%s', 'CONTADO', 0, 'USD')$q$, pg_temp.id('oc_w')),
  'Logística no pasa a dólares su OC directa ya aprobada', 'la moneda ya no cambia');
select public.fijar_condicion_pago_compra(pg_temp.id('oc_w'), 'CREDITO', 30, 'PEN');
reset role;
select test.afirmar((select moneda = 'PEN' and condicion_pago = 'CREDITO' from public.ordenes_compra_materiales where id = pg_temp.id('oc_w')),
  'sigue en soles; la condición de pago sí la ajusta, como antes');
select test.debe_fallar(format($q$update public.ordenes_compra_materiales set moneda = 'USD' where id = '%s'$q$, pg_temp.id('oc_w')),
  'ni el dueño de la tabla le cambia la moneda', 'la moneda ya no cambia');

-- Por aprobar, sí se corrige la moneda: Gerencia todavía no la vio.
select pg_temp.como('compras');
select set_config('prueba.oc_z', gen_random_uuid()::text, true);
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc_z'), pg_temp.id('proveedor'), 'COT-549-Z', 'Pernos para el almacén',
  pg_temp.lineas(), null, 'CONTADO', 0, 'PEN', false, 'PLANTA');
select public.fijar_condicion_pago_compra(pg_temp.id('oc_z'), 'CONTADO', 0, 'USD');
reset role;
select test.afirmar((select moneda = 'USD' from public.ordenes_compra_materiales where id = pg_temp.id('oc_z')),
  'la OC por aprobar sí cambia de moneda');

rollback;
