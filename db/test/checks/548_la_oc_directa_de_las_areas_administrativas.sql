-- La OC directa de las áreas administrativas (migración 20261204420000):
-- Administración, RR. HH. y Contabilidad emiten la OC directa de su área;
-- Gerencia la aprueba, a Tesorería le llega el aviso y la paga, y el área marca
-- «Recibido» sin pasar por el conductor ni el almacén. Cada área ve solo las
-- suyas.
--
-- Cada paso con la cuenta del puesto (nunca como ADMIN) y `set local role
-- authenticated`. La cuenta de RR. HH. y la de Contabilidad van sin área, como
-- en producción: el área sale de su puesto. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000547', 'PRUEBAS OC DEL AREA S.A.C.' where not exists (select 1 from public.empresa);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  -- puesto:clave:área (vacía = sin área en la cuenta)
  foreach v in array array['ADMINISTRACION:adm:ADM', 'RECURSOS_HUMANOS:rrhh:', 'CONTABILIDAD:conta:', 'TESORERIA:teso:',
                           'GERENTE:gerente:GGE', 'COMPRADOR:compras:LOG', 'ALMACENERO:almacen:ALM', 'SUPERVISOR:supervisor:PRD'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.548@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, initcap(split_part(v, ':', 2)), 'Check 548', split_part(v, ':', 2) || '.548@prueba.local', r.id,
           (select id from public.areas where codigo = nullif(split_part(v, ':', 3), ''))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 548') = 8,
    'se crearon las ocho cuentas del check, una por puesto');
  foreach v in array array['oc_rrhh', 'oc_conta', 'oc_adm', 'oc_log', 'oc_x', 'doc1', 'doc2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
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
create or replace function pg_temp.emitir(p_oc text, p_factura boolean default false) returns uuid language sql as $$
  select public.emitir_compra_del_area(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-548-' || p_oc, 'Útiles de oficina para el área',
                                       pg_temp.lineas(), null, 'CONTADO', 0, 'PEN', p_factura, 'OFICINA')
$$;

-- Armazón, como dueño: un material del catálogo y un proveedor con RUC inventado.
do $$
declare v_m uuid;
begin
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK547', 'Papel bond de prueba 548',
          (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
          (select id from public.unidades_medida where codigo = 'UND'))
  returning id into v_m;
  perform set_config('prueba.material', v_m::text, true);
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 548'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(547000, 547200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r)
   order by r limit 1
  on conflict (tipo_documento, numero_documento) do update set activo = true;
  perform set_config('prueba.proveedor', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 548'), true);
end $$;

-- ============================================ 0. El permiso y las puertas
select test.afirmar(
  (select string_agg(r.codigo, ',' order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'compras.directa_area') = 'ADMINISTRACION,CONTABILIDAD,RECURSOS_HUMANOS',
  'hacen la OC directa de su área Administración, Contabilidad y RR. HH.; Tesorería no');
select test.afirmar(
  not has_function_privilege('anon', 'public.emitir_compra_del_area(uuid, uuid, text, text, jsonb, date, text, integer, text, boolean, text)', 'execute')
  and not has_function_privilege('anon', 'public.recibir_compra_del_area(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.compras_de_mi_area()', 'execute')
  and not has_function_privilege('anon', 'public.es_compra_de_mi_area(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_compra_del_area()', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_compra_del_area_aprobada()', 'execute'),
  'anon no ejecuta ninguna, y los disparadores no los llama la gente');

-- ============================================ 1. Cada área emite la suya
select pg_temp.como('rrhh');
set local role authenticated;
select pg_temp.emitir('oc_rrhh');
select pg_temp.emitir('oc_rrhh');   -- el mismo envío otra vez
select test.debe_fallar(format($q$select public.emitir_compra_del_area('%s', '%s', 'COT-548-oc_rrhh', 'Útiles de oficina para el área',
  '%s'::jsonb, null, 'CONTADO', 0, 'PEN', true, 'OFICINA')$q$, pg_temp.id('oc_rrhh'), pg_temp.id('proveedor'), pg_temp.lineas()),
  'el mismo id con factura ya no es el mismo envío', 'la primera vez');
reset role;
-- La aprobación y la guarda de Administración se deciden al cerrar la
-- transacción, con la sesión de quien la emitió: se cierran una por una.
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('conta');
set local role authenticated;
select pg_temp.emitir('oc_conta', true);
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('adm');
set local role authenticated;
select pg_temp.emitir('oc_adm');
reset role;
set constraints all immediate;
set constraints all deferred;

select test.afirmar(
  (select string_agg(a.codigo || ':' || c.aprobacion || ':' || c.origen || ':' || coalesce(c.recojo, '-'), ',' order by a.codigo)
     from public.ordenes_compra_materiales c join public.areas a on a.id = c.area_id
    where c.id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_conta'), pg_temp.id('oc_adm')))
  = 'ADM:POR_APROBAR:DIRECTA:-,CON:POR_APROBAR:DIRECTA:-,RRH:POR_APROBAR:DIRECTA:-',
  'cada OC nace directa, por aprobar, sin recojo y con el área de su cuenta (RR. HH. y Contabilidad por su puesto)');
select test.afirmar(
  (select count(*) from public.ordenes_compra_materiales c
    where c.id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_conta'), pg_temp.id('oc_adm'))
      and c.numero like 'OC-%' and c.codigo_interno = 'OFICINA') = 3,
  'las tres llevan su número de la serie OC-…-MW y el código OFICINA');

-- Quien no hace la OC de su área no entra.
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar('select pg_temp.emitir(''oc_x'')', 'la supervisión no hace OC de su área', 'permiso');
reset role;
select pg_temp.como('teso');
set local role authenticated;
select test.debe_fallar('select pg_temp.emitir(''oc_x'')', 'Tesorería tampoco: paga lo que se compra', 'permiso');
select test.debe_fallar('select * from public.compras_de_mi_area()', 'ni lee la lista del área', 'permiso');
reset role;
select pg_temp.como('compras');
set local role authenticated;
select test.debe_fallar('select pg_temp.emitir(''oc_x'')', 'Logística sigue con su OC directa de siempre, no con la del área', 'permiso');
select public.emitir_compra_directa(pg_temp.id('oc_log'), pg_temp.id('proveedor'), 'COT-548-L', 'Pernos para el almacén',
  pg_temp.lineas(), null, 'CONTADO', 0, 'PEN', false, 'PLANTA');
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select area_id is null from public.ordenes_compra_materiales where id = pg_temp.id('oc_log')),
  'la OC directa de Logística no lleva área');
-- Nadie pone el área a mano, ni el dueño de la tabla.
select test.debe_fallar(format($q$update public.ordenes_compra_materiales set area_id = (select id from public.areas where codigo = 'RRH') where id = '%s'$q$,
  pg_temp.id('oc_log')), 'el área no se le pone a una OC que nació sin ella', 'no cambia');

-- ============================================ 2. Cada área ve solo las suyas
do $$
declare v_puesto text; v_lista text; v_tabla text; v_lineas int;
begin
  foreach v_puesto in array array['rrhh', 'conta', 'adm'] loop
    perform pg_temp.como(v_puesto);
    set local role authenticated;
    select string_agg(x.area, ',') into v_lista from public.compras_de_mi_area() x
     where x.id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_conta'), pg_temp.id('oc_adm'), pg_temp.id('oc_log'));
    reset role;
    perform test.afirmar(v_lista = case v_puesto when 'rrhh' then 'Recursos Humanos' when 'conta' then 'Contabilidad' else 'Administración' end,
      format('%s ve en su lista solo la OC de su área (vio %s)', v_puesto, coalesce(v_lista, 'nada')));
  end loop;

  -- RR. HH. no tiene compras.ver: por la tabla lee la suya y nada más, con sus líneas.
  perform pg_temp.como('rrhh');
  set local role authenticated;
  select string_agg(c.id::text, ','), (select count(*) from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc_rrhh'))
    into v_tabla, v_lineas
    from public.ordenes_compra_materiales c
   where c.id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_conta'), pg_temp.id('oc_adm'), pg_temp.id('oc_log'));
  perform test.afirmar(v_tabla = pg_temp.id('oc_rrhh')::text and v_lineas = 1,
    'RR. HH. lee por la tabla solo su OC y su línea, no la de Logística ni la de otra área');
  perform test.afirmar((select count(*) from public.proveedores where id = pg_temp.id('proveedor')) = 1,
    'y elige el proveedor del padrón');
  perform test.afirmar((select count(*) from public.codigos_internos_para_elegir()) >= 0,
    'y la lista de códigos internos le contesta');
  reset role;

  -- La supervisión no la ve.
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.ordenes_compra_materiales where id = pg_temp.id('oc_rrhh')) = 0,
    'la supervisión no lee la OC de RR. HH.');
  reset role;

  -- Gerencia, Logística y Tesorería la ven como toda OC directa.
  foreach v_puesto in array array['gerente', 'compras', 'teso'] loop
    perform pg_temp.como(v_puesto);
    set local role authenticated;
    perform test.afirmar((select count(*) from public.ordenes_compra_materiales
                           where id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_conta'), pg_temp.id('oc_adm'))) = 3,
      format('%s sigue viendo las OC de las áreas', v_puesto));
    reset role;
  end loop;
end $$;

-- ============================================ 3. Sin aprobar no se recibe; Gerencia aprueba y pasa a Tesorería
select pg_temp.como('rrhh');
set local role authenticated;
select test.debe_fallar(format('select public.recibir_compra_del_area(%L)', pg_temp.id('oc_rrhh')),
  'sin el visto de Gerencia no se marca «Recibido»', 'espera a Gerencia');
reset role;

select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select count(*) from public.compras_para_aprobar() where id = pg_temp.id('oc_rrhh')) = 1,
  'la OC de RR. HH. le llega a Gerencia en su bandeja de aprobación');
select public.aprobar_compra(pg_temp.id('oc_rrhh'));
select public.aprobar_compra(pg_temp.id('oc_conta'));
reset role;
select test.afirmar(
  (select c.aprobacion = 'APROBADA' and c.recojo is null and c.recojo_pedido_en is null
     from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc_rrhh')),
  'aprobada, la OC del área no sale hacia el conductor');
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('teso') and n.origen_id = pg_temp.id('oc_rrhh')
      and n.titulo like 'OC de Recursos Humanos aprobada:%' and n.cuerpo like '%Va con boleta%' and n.ruta = '/tesoreria/por-pagar') = 1
  and (select count(*) from public.notificaciones n
        where n.usuario_id = pg_temp.id('teso') and n.origen_id = pg_temp.id('oc_conta') and n.cuerpo like '%Va con factura%') = 1,
  'a Tesorería le llega el aviso de cada OC de área aprobada, con boleta o con factura');
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('rrhh') and n.origen_id = pg_temp.id('oc_rrhh') and n.ruta = '/compras/mi-area'
      and n.cuerpo like '%márcala «Recibido»%') = 1
  and not exists (select 1 from public.notificaciones n where n.origen_id = pg_temp.id('oc_rrhh') and n.ruta = '/compras/gestion'),
  'a quien la emitió le dice que la marque «Recibido», y a Logística no le pide programar el recojo');

-- Tesorería la tiene para pagar, con su boleta.
select pg_temp.como('teso');
set local role authenticated;
select test.afirmar((select count(*) from public.compras_con_boleta_por_pagar() where id = pg_temp.id('oc_rrhh')) = 1,
  'Tesorería tiene la OC de RR. HH. en «OC con boleta por pagar»');
reset role;

-- Logística no la manda al conductor.
select pg_temp.como('compras');
set local role authenticated;
select test.debe_fallar(format('select public.mandar_compra_a_recojo(%L)', pg_temp.id('oc_rrhh')),
  'la OC del área no va al conductor', 'no va al conductor');
reset role;
select test.debe_fallar(format($q$update public.ordenes_compra_materiales set entregado_almacen_en = now(), entregado_almacen_por = '%s' where id = '%s'$q$,
  pg_temp.id('almacen'), pg_temp.id('oc_rrhh')), 'ni entra al almacén', 'no entra al almacén');

-- ============================================ 4. El comprobante, de su área
select pg_temp.como('rrhh');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('documentos-compras', 'compra/' || pg_temp.id('oc_rrhh') || '/' || pg_temp.id('doc1') || '.pdf',
        pg_temp.id('rrhh')::text, '{"mimetype": "application/pdf", "size": 2048}');
insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
values (pg_temp.id('doc1'), pg_temp.id('oc_rrhh'), 'COMPROBANTE', 'boleta.pdf',
        'compra/' || pg_temp.id('oc_rrhh') || '/' || pg_temp.id('doc1') || '.pdf', 'application/pdf', 2048, pg_temp.id('rrhh'));
select test.afirmar((select count(*) from public.documentos_compra_material where orden_compra_id = pg_temp.id('oc_rrhh')) = 1
                    and (select count(*) from storage.objects where name like 'compra/' || pg_temp.id('oc_rrhh') || '/%') = 1,
  'RR. HH. adjunta la boleta de su OC y la vuelve a leer');
select test.debe_fallar(format($q$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('documentos-compras', 'compra/%s/%s.pdf', '%s', '{"size": 10}')$q$,
  pg_temp.id('oc_conta'), pg_temp.id('doc2'), pg_temp.id('rrhh')), 'ni sube un PDF a la OC de otra área', 'row-level security');
reset role;
select pg_temp.como('adm');
set local role authenticated;
select test.debe_fallar(format($q$insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
  values ('%s', '%s', 'COMPROBANTE', 'otra.pdf', 'compra/%s/%s.pdf', 'application/pdf', 10, '%s')$q$,
  pg_temp.id('doc2'), pg_temp.id('oc_rrhh'), pg_temp.id('oc_rrhh'), pg_temp.id('doc2'), pg_temp.id('adm')),
  'Administración no adjunta a la OC de RR. HH.', 'permiso');
reset role;

-- ============================================ 5. «Recibido», una vez y solo por su área
select pg_temp.como('conta');
set local role authenticated;
select test.debe_fallar(format('select public.recibir_compra_del_area(%L)', pg_temp.id('oc_rrhh')),
  'Contabilidad no marca «Recibido» la OC de RR. HH.', 'no es de tu área');
reset role;
select pg_temp.como('rrhh');
set local role authenticated;
select public.recibir_compra_del_area(pg_temp.id('oc_rrhh'));
select public.recibir_compra_del_area(pg_temp.id('oc_rrhh'));   -- el mismo toque otra vez
select test.afirmar(
  (select x.recibida_en is not null and x.receptor = 'Rrhh Check 548' and x.comprobantes = 1 and not x.pagada
     from public.compras_de_mi_area() x where x.id = pg_temp.id('oc_rrhh')),
  'queda recibida, con quién la recibió y su boleta; todavía sin pagar');
reset role;
select test.debe_fallar(format($q$update public.ordenes_compra_materiales set recibida_en = now() - interval '1 day' where id = '%s'$q$,
  pg_temp.id('oc_rrhh')), 'lo recibido no se corrige, ni por el dueño de la tabla', 'no se corrige');
select test.debe_fallar(format($q$update public.ordenes_compra_materiales set recibida_en = now(), recibida_por = '%s' where id = '%s'$q$,
  pg_temp.id('conta'), pg_temp.id('oc_conta')), '«Recibido» se marca solo por su función', 'Mis órdenes de compra');

select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar(format($q$select public.anular_orden_compra('%s', 'Ya no se necesita esta compra')$q$, pg_temp.id('oc_rrhh')),
  'la OC que el área ya recibió no se anula', 'no se anula');
select test.afirmar(
  (select x.impide like '%ya la recibió Recursos Humanos%' from public.compras_que_se_pueden_anular() x where x.id = pg_temp.id('oc_rrhh')),
  'y Gerencia la ve entre las que ya no se anulan, con el porqué');
reset role;

-- ============================================ 6. Lo que encontró la auditoría del 2026-12-04
-- «Recibido» es su llegada: con la fecha prometida vencida no queda atrasada para siempre.
update public.ordenes_compra_materiales set fecha_estimada = current_date - 5 where id = pg_temp.id('oc_rrhh');
select test.afirmar(
  (select p.completa_en is not null and p.llego_en is not null
     from public.plazos_de_compras_calculados(array[pg_temp.id('oc_rrhh')]) p),
  'la OC recibida por el área cuenta como llegada completa en su plazo');
select test.afirmar(
  (select p.completa_en is null from public.plazos_de_compras_calculados(array[pg_temp.id('oc_conta')]) p),
  'la que el área no recibió todavía no cuenta como llegada');

-- Lo que compra un área no viene al almacén: Gerencia no lo ve «en camino» al aprobar otra.
-- (la OC directa de Logística, con el mismo material, sí cuenta: va al almacén)
select test.afirmar(
  not exists (select 1 from public.en_camino_por_material() c
                join public.ordenes_compra_materiales o on o.id in (pg_temp.id('oc_rrhh'), pg_temp.id('oc_conta'), pg_temp.id('oc_adm'))
               where c.material_id = pg_temp.id('material')
                 and (position(public.nombre_de_oc(o.numero, o.referencia) in coalesce(c.ocs, '')) > 0
                      or position(public.nombre_de_oc(o.numero, o.referencia) in coalesce(c.ocs_por_aprobar, '')) > 0)),
  'las OC de las áreas no cuentan como material en camino ni por aprobar');

-- Aprobada, Administración no le cambia la moneda ni el pago (tiene `compras.crear` por su RQA).
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc_adm'));
reset role;
select pg_temp.como('adm');
set local role authenticated;
select test.debe_fallar(format($q$select public.fijar_condicion_pago_compra('%s', 'CONTADO', 0, 'USD')$q$, pg_temp.id('oc_adm')),
  'Administración no pasa a dólares su OC ya aprobada', 'ya la aprobó Gerencia');
reset role;
select test.afirmar((select moneda = 'PEN' from public.ordenes_compra_materiales where id = pg_temp.id('oc_adm')),
  'y la OC sigue en soles');

-- Anulada, el aviso lleva al área a su pantalla.
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc_conta'), 'Ya no se necesitan los archivadores');
reset role;
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('conta') and n.origen_id = pg_temp.id('oc_conta')
      and n.titulo like 'Compra anulada:%' and n.ruta = '/compras/mi-area') = 1,
  'el aviso de la anulación lleva a Contabilidad a «Mis órdenes de compra»');

-- Rechazada, también.
select pg_temp.como('rrhh');
set local role authenticated;
select pg_temp.emitir('oc_x');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('gerente');
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc_x'), 'No hace falta este mes');
reset role;
select test.afirmar(
  (select count(*) from public.notificaciones n
    where n.usuario_id = pg_temp.id('rrhh') and n.origen_id = pg_temp.id('oc_x')
      and n.titulo like 'Compra rechazada:%' and n.ruta = '/compras/mi-area') = 1,
  'el aviso del rechazo lleva a RR. HH. a «Mis órdenes de compra»');

-- ============================================ 7. Segunda vuelta de la auditoría
-- El recorrido de la OC del área: Gerencia la aprueba y el área la recibe, sin
-- conductor, guía ni almacén.
select pg_temp.como('rrhh');
select set_config('prueba.oc_y', gen_random_uuid()::text, true);
set local role authenticated;
select pg_temp.emitir('oc_y');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select string_agg(r.paso || ':' || r.situacion || ':' || coalesce(r.puesto, ''), ' > ' order by r.orden)
     from public.recorrido_de_ordenes_compra(array[pg_temp.id('oc_y')]) r)
  = 'EMISION:HECHO:' || (select public.puesto_de(pg_temp.id('rrhh'))) || ' > APROBACION:AHORA:Gerencia > RECIBIDA_EN_EL_AREA:PENDIENTE:',
  'por aprobar, lo que sigue es que la reciba el área, nada del conductor ni del almacén');
select test.afirmar(
  (select string_agg(r.paso || ':' || r.situacion || ':' || coalesce(r.puesto, ''), ' > ' order by r.orden)
     from public.recorrido_de_ordenes_compra(array[pg_temp.id('oc_adm')]) r)
  like '%APROBACION:HECHO:% > RECIBIDA_EN_EL_AREA:AHORA:' || (select a.nombre from public.areas a where a.codigo = 'ADM'),
  'aprobada, le toca a su área marcarla «Recibido»');
select test.afirmar(
  (select bool_and(r.paso in ('EMISION', 'APROBACION', 'RECIBIDA_EN_EL_AREA') and r.situacion = 'HECHO')
          and bool_or(r.paso = 'RECIBIDA_EN_EL_AREA')
     from public.recorrido_de_ordenes_compra(array[pg_temp.id('oc_rrhh')]) r),
  'recibida, la cierra su «Recibido»: sin «Completa · Almacén» ni pasos por delante');
reset role;

-- Recibida, queda cerrada: Logística no la corrige ni vuelve a Gerencia.
select pg_temp.como('compras');
set local role authenticated;
select test.debe_fallar(format($q$select public.corregir_orden_compra(gen_random_uuid(), '%s', 'Llegó una caja menos', null, null, '{"lineas": []}'::jsonb)$q$,
  pg_temp.id('oc_rrhh')), 'Logística no corrige la OC que el área ya recibió', 'no la corriges');
reset role;
select test.debe_fallar(format($q$update public.ordenes_compra_materiales set aprobacion = 'POR_APROBAR' where id = '%s'$q$,
  pg_temp.id('oc_rrhh')), 'la recibida no vuelve a Gerencia por ningún camino, ni por el dueño de la tabla', 'queda cerrada');

-- Aprobada, Administración tampoco le corrige cantidad ni precio.
select pg_temp.como('adm');
set local role authenticated;
select test.debe_fallar(format($q$select public.corregir_orden_compra(gen_random_uuid(), '%s', 'Eran seis', null, null, jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('detalle_id', (select d.id from public.orden_compra_material_detalles d where d.orden_compra_id = '%s' limit 1), 'cantidad', 6))))$q$,
  pg_temp.id('oc_adm'), pg_temp.id('oc_adm')), 'Administración no corrige la OC de su área ya aprobada', 'ya no se corrige');
reset role;

-- ============================================ 8. Tercera vuelta: Logística consulta la OC del área
select pg_temp.como('compras');
set local role authenticated;
select test.debe_fallar(format($q$select public.corregir_orden_compra(gen_random_uuid(), '%s', 'Eran seis unidades', null, null, '{"lineas": []}'::jsonb)$q$,
  pg_temp.id('oc_adm')), 'Logística no corrige la OC aprobada de Administración', 'no la corriges');
select test.debe_fallar(format($q$select public.fijar_condicion_pago_compra('%s', 'CREDITO', 30, 'USD')$q$, pg_temp.id('oc_rrhh')),
  'ni le cambia moneda y pago a la que RR. HH. ya recibió', 'ya la aprobó Gerencia');
select test.debe_fallar(format($q$select public.fijar_condicion_pago_compra('%s', 'CREDITO', 30, 'USD')$q$, pg_temp.id('oc_adm')),
  'ni a la aprobada que el área todavía no recibe', 'ya la aprobó Gerencia');
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('documentos-compras', 'compra/' || pg_temp.id('oc_adm') || '/' || pg_temp.id('doc2') || '.pdf',
        pg_temp.id('compras')::text, '{"mimetype": "application/pdf", "size": 10}');
select test.debe_fallar(format($q$insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
  values ('%s', '%s', 'COMPROBANTE', 'otra.pdf', 'compra/%s/%s.pdf', 'application/pdf', 10, '%s')$q$,
  pg_temp.id('doc2'), pg_temp.id('oc_adm'), pg_temp.id('oc_adm'), pg_temp.id('doc2'), pg_temp.id('compras')),
  'ni le adjunta comprobantes: los adjunta el área', 'lo adjunta el área');
reset role;
select test.afirmar((select moneda = 'PEN' and condicion_pago = 'CONTADO' from public.ordenes_compra_materiales where id = pg_temp.id('oc_rrhh')),
  'la recibida sigue en soles y al contado');

-- Contabilidad elige el código interno de la lista (la rama nueva de la lista es para ella: RR. HH. ya entraba por su permiso).
select pg_temp.como('conta');
set local role authenticated;
select test.afirmar((select count(*) from public.codigos_internos_para_elegir() where codigo = 'OFICINA') >= 0,
  'la lista de códigos internos le contesta a Contabilidad');
reset role;

-- Códigos internos sabe que la OC con el código OFICINA es de un área.
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select count(*) from public.compras_del_area_del_codigo('OFICINA') x
    where x.id = pg_temp.id('oc_rrhh') and x.area = 'Recursos Humanos' and x.recibida_en is not null) = 1
  and not exists (select 1 from public.compras_del_area_del_codigo('OFICINA') x where x.id = pg_temp.id('oc_log')),
  'Gerencia ve en el código la OC de RR. HH. recibida por su área, y no la de Logística');
reset role;
select pg_temp.como('teso');
set local role authenticated;
select test.debe_fallar($q$select * from public.compras_del_area_del_codigo('OFICINA')$q$,
  'sin el permiso de códigos internos no la lee', 'codigos_internos');
reset role;

rollback;
