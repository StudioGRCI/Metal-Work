-- El pago de la OC del área se le avisa a toda el área, y los mensajes dicen
-- quién anexó (migración 20261207100000):
--   1. El pago de la OC de RR. HH. le llega a todos los de RR. HH. que emiten
--      OC directas, no solo a quien la emitió; ni a Administración ni a Logística.
--   2. El pago de la boleta de una parte, igual.
--   3. Si en el área ya no queda nadie que emita OC, le llega a quien la emitió.
--   4. Pagar la OC con la factura anexada, registrar la boleta de una parte en Adquisiciones
--      y corregir la factura de un anexo dicen «Recursos Humanos anexó», no
--      «Logística anexó». Quien anula el anexo sigue siendo Logística.
--
-- Cada paso con la cuenta del puesto (nunca como ADMIN) y `set local role
-- authenticated`, salvo lo que en la aplicación hacen solo las funciones de la
-- base. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000552', 'PRUEBAS AVISO DEL AREA 552 S.A.C.' where not exists (select 1 from public.empresa);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  -- puesto:clave:área (vacía = sin área en la cuenta, el área sale del puesto)
  foreach v in array array['RECURSOS_HUMANOS:rrhh1:', 'RECURSOS_HUMANOS:rrhh2:RRH', 'ADMINISTRACION:adm:ADM', 'CONTABILIDAD:conta:',
                           'TESORERIA:teso:', 'GERENTE:gerente:GGE', 'COMPRADOR:compras:LOG'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.552@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, initcap(split_part(v, ':', 2)), 'Check 552', split_part(v, ':', 2) || '.552@prueba.local', r.id,
           (select id from public.areas where codigo = nullif(split_part(v, ':', 3), ''))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 552') = 7,
    'se crearon las siete cuentas del check, una por puesto');
  foreach v in array array['oc1', 'oc2', 'oc3', 'oc4', 'p1', 'p2', 'p3', 'b3', 'd4', 'f4'] loop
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
create or replace function pg_temp.emitir(p_oc text) returns uuid language sql as $$
  select public.emitir_compra_del_area(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-552-' || p_oc, 'Útiles de oficina para el área',
           jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 4, 'precio', 25)),
           null, 'CONTADO', 0, 'PEN', false, 'OFICINA')
$$;
-- Lo que hace el navegador con la sesión de quien sube: `{carpeta}/{archivo}.pdf`.
create or replace function pg_temp.subir(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_carpeta) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;
-- El área anexa a su OC un comprobante, como `registrarDocumentoCompra`.
create or replace function pg_temp.anexar(p_doc text, p_oc text, p_tipo text, p_numero text, p_parte numeric default null)
returns uuid language plpgsql as $$
declare v_ruta text := 'compra/' || pg_temp.id(p_oc) || '/' || pg_temp.id(p_doc) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('documentos-compras', v_ruta, auth.uid(), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (pg_temp.id(p_doc), pg_temp.id(p_oc), p_tipo, 'comprobante.pdf', v_ruta, 'application/pdf', 2048,
          public.usuario_actual(), p_numero, current_setting('prueba.hoy')::date, p_parte, case when p_parte is null then null else true end);
  return pg_temp.id(p_doc);
end $$;
create or replace function pg_temp.avisos(p_clave text, p_titulo text, p_origen text) returns bigint language sql as $$
  select count(*) from public.notificaciones
   where usuario_id = pg_temp.id(p_clave) and titulo like p_titulo || '%' and origen_id = pg_temp.id(p_origen)
$$;

-- Armazón, como dueño: un material del catálogo, un proveedor con RUC inventado y una caja.
do $$
declare v_m uuid;
begin
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK552', 'Tóner de prueba 552',
          (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
          (select id from public.unidades_medida where codigo = 'UND'))
  returning id into v_m;
  perform set_config('prueba.material', v_m::text, true);
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 552'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(552000, 552200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r)
   order by r limit 1
  on conflict (tipo_documento, numero_documento) do update set activo = true;
  perform set_config('prueba.proveedor', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 552'), true);
  perform set_config('prueba.ruc', (select numero_documento from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 552'), true);
  perform set_config('prueba.caja', test.crear_caja('PEN')::text, true);
end $$;

-- ============================================ 0. Las funciones nuevas
select test.afirmar(
  not has_function_privilege('authenticated', 'public.area_del_usuario(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.area_del_usuario(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.notificar_al_area_de_la_compra(uuid, text, text, text, text, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.notificar_al_area_de_la_compra(uuid, text, text, text, text, uuid, uuid)', 'execute'),
  'nadie llama desde la API al área de otra cuenta ni al aviso del área: solo las funciones de la base');
select test.afirmar(
  public.area_del_usuario(pg_temp.id('rrhh1')) = (select id from public.areas where codigo = 'RRH')
  and public.area_del_usuario(pg_temp.id('rrhh2')) = (select id from public.areas where codigo = 'RRH')
  and public.area_del_usuario(pg_temp.id('adm')) = (select id from public.areas where codigo = 'ADM'),
  'el área de la cuenta sale de su ficha o, si no tiene, de su puesto');

-- ============================================ 1. RR. HH. emite tres OC y Gerencia las aprueba
select pg_temp.como('rrhh1');
set local role authenticated;
select test.afirmar(public.area_que_compra() = (select id from public.areas where codigo = 'RRH'),
  'area_que_compra sigue diciendo el área de quien entra');
select pg_temp.emitir('oc1');
select pg_temp.emitir('oc3');
select pg_temp.emitir('oc4');
reset role;
set constraints all immediate;
set constraints all deferred;

select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc1'));
select public.aprobar_compra(pg_temp.id('oc3'));
select public.aprobar_compra(pg_temp.id('oc4'));
reset role;

-- ============================================ 2. El pago le llega a toda el área
select pg_temp.como('teso');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('p1'), pg_temp.id('oc1'), current_setting('prueba.hoy')::date, 40, false,
  'OP-552', 'b001-552', pg_temp.subir('pagos-compras', 'oc1'), current_setting('prueba.caja')::uuid, null);
reset role;
select test.afirmar(
  pg_temp.avisos('rrhh1', 'Pago a cuenta de una OC: ', 'oc1') = 1 and pg_temp.avisos('rrhh2', 'Pago a cuenta de una OC: ', 'oc1') = 1,
  'el pago de la OC de RR. HH. le llega a quien la emitió y a su compañero del área');
select test.afirmar(
  (select bool_and(ruta = '/compras/mi-area#oc-' || pg_temp.id('oc1')) from public.notificaciones
    where origen_id = pg_temp.id('oc1') and titulo like 'Pago a cuenta de una OC:%'),
  'y a los dos los lleva a la fila de la OC en «Mis órdenes de compra»');
select test.afirmar(
  pg_temp.avisos('adm', 'Pago a cuenta', 'oc1') + pg_temp.avisos('compras', 'Pago a cuenta', 'oc1')
  + pg_temp.avisos('compras', 'Pago a cuenta', 'p1') + pg_temp.avisos('teso', 'Pago a cuenta', 'oc1') = 0,
  'ni a Administración, ni a Logística, ni a Tesorería, que lo registró');

-- ============================================ 3. La boleta de una parte, igual
select pg_temp.como('rrhh1');
set local role authenticated;
select pg_temp.anexar('b3', 'oc3', 'COMPROBANTE', 'B001-5523', 60);
reset role;
select pg_temp.como('teso');
set local role authenticated;
select public.registrar_pago_parte_con_boleta(pg_temp.id('p3'), pg_temp.id('b3'), current_setting('prueba.hoy')::date, 60,
  'OP-5523', pg_temp.subir('pagos-compras', 'oc3'), current_setting('prueba.caja')::uuid, null);
reset role;
select test.afirmar(
  pg_temp.avisos('rrhh1', 'Boleta de una parte pagada: ', 'oc3') = 1 and pg_temp.avisos('rrhh2', 'Boleta de una parte pagada: ', 'oc3') = 1
  and pg_temp.avisos('adm', 'Boleta de una parte', 'oc3') + pg_temp.avisos('compras', 'Boleta de una parte', 'p3') = 0,
  'el pago de la boleta de una parte le llega a los dos de RR. HH., y no a Administración ni a Logística');

-- Contabilidad no la registra otra vez en Adquisiciones, y el mensaje dice quién la anexó.
select pg_temp.como('conta');
set local role authenticated;
select test.debe_fallar(format($q$ insert into public.adquisiciones (tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision,
                                                                   fecha_vencimiento, moneda, total, condicion_pago)
                                   values ('FACTURA_COMPRA', 'Proveedor de prueba 552', '%s', 'B001-5523', current_date, current_date,
                                           'PEN', 60, 'CONTADO') $q$, current_setting('prueba.ruc')),
  'la boleta de una parte no entra a Adquisiciones, y dice que la anexó Recursos Humanos',
  'es la boleta de una parte que Recursos Humanos anexó a la');
reset role;

-- ============================================ 4. Los mensajes de Tesorería y Adquisiciones dicen quién anexó
select pg_temp.como('rrhh1');
set local role authenticated;
select pg_temp.anexar('d4', 'oc4', 'FACTURA', 'F001-5524');
reset role;
select pg_temp.como('teso');
set local role authenticated;
-- La OC del área ya está en Tesorería al aprobarse (`pasar_compra_a_tesoreria` no la
-- toca): lo que Tesorería ve es el rechazo del pago directo.
select test.debe_fallar($$ select public.registrar_pago_compra(gen_random_uuid(), pg_temp.id('oc4'), current_setting('prueba.hoy')::date,
                                    10, false, 'OP-5524', null, pg_temp.subir('pagos-compras', 'oc4'), current_setting('prueba.caja')::uuid, null) $$,
  'con la factura que anexó el área, Tesorería no la paga directo, y el mensaje dice Recursos Humanos',
  'Recursos Humanos anexó a la');
select test.afirmar((select comprobante_en_camino = 'F001-5524' and comprobante_en_camino_origen = 'LOGISTICA'
                       from public.compras_con_boleta_por_pagar() where id = pg_temp.id('oc4')),
  'y su lista en Cuentas por pagar dice qué factura entregó el proveedor');
reset role;

-- Corregir de número la factura que solo su número liga al anexo: dice quién la anexó,
-- y que el anexo lo anula Logística. La fila entra registrada con los disparadores
-- apagados, como en el check 421.
set local session_replication_role = replica;
insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                  condicion_pago, estado, ruta_storage)
values (pg_temp.id('f4'), 'FACTURA_COMPRA', 'Proveedor de prueba 552', current_setting('prueba.ruc'), 'F001-5524',
        current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date, 'PEN', 100, 'CONTADO', 'REGISTRADA',
        'adquisiciones/' || pg_temp.id('f4') || '/comprobante.pdf');
set local session_replication_role = origin;
-- Sin `set local role`: la corrección de una factura registrada la hace la función de
-- corregir (`metalwork.corrigiendo`), por encima del RLS, que a la fila registrada no
-- la deja tocar directo (con el rol, el update afecta cero filas y no llega al disparador).
select pg_temp.como('conta');
select test.debe_fallar($$ do $x$ begin
                             perform set_config('metalwork.corrigiendo', 'factura', true);
                             update public.adquisiciones set numero_documento = 'F001-55249' where id = pg_temp.id('f4');
                           end $x$ $$,
  'la factura del anexo del área no se corrige de número, y dice que la anexó Recursos Humanos',
  'que Recursos Humanos anexó a la');
select test.debe_fallar($$ do $x$ begin
                             perform set_config('metalwork.corrigiendo', 'factura', true);
                             update public.adquisiciones set numero_documento = 'F001-55249' where id = pg_temp.id('f4');
                           end $x$ $$,
  'y que el anexo lo anula Logística', 'que Logística anule ese anexo');

-- ============================================ 5. Sin nadie del área que emita OC, le llega a quien la emitió
-- rrhh2 deja la empresa y rrhh1 pasa a Logística en su ficha: en RR. HH. no queda nadie.
-- Es armazón (en la aplicación lo hace la administración de cuentas): sin disparadores.
set local session_replication_role = replica;
update public.usuarios set activo = false where id = pg_temp.id('rrhh2');
update public.usuarios set area_id = (select id from public.areas where codigo = 'LOG') where id = pg_temp.id('rrhh1');
set local session_replication_role = origin;
select test.afirmar(
  not exists (select 1 from public.usuarios u
               where u.activo and public.area_del_usuario(u.id) = (select id from public.areas where codigo = 'RRH')
                 and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.directa_area')),
  'en RR. HH. ya no queda nadie que emita OC directas');
select pg_temp.como('teso');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('p2'), pg_temp.id('oc1'), current_setting('prueba.hoy')::date, 60, true,
  'OP-5522', 'b001-552', pg_temp.subir('pagos-compras', 'oc1'), current_setting('prueba.caja')::uuid, null);
reset role;
select test.afirmar(
  pg_temp.avisos('rrhh1', 'OC pagada: ', 'oc1') = 1 and pg_temp.avisos('rrhh2', 'OC pagada: ', 'oc1') = 0,
  'el pago le llega a quien la emitió, aunque ya esté en otra área; al que salió, no');

rollback;
