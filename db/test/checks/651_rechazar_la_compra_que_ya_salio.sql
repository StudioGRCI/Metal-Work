-- Rechazar una compra que ya había salido (migración 20270105100000, supervisión
-- del 23/12/2026, punto 05). Logística le sube el precio a una OC aprobada y la
-- OC vuelve a «Por aprobar» con lo que ya le pasó: en la lista del conductor, con
-- él en camino, recogida, dejada, con su guía o con su factura.
--   1. Por aprobar, el conductor no sale por ella ni la marca recogida; si ya
--      había salido, termina de recogerla.
--   2. Por recoger o en camino, Gerencia la rechaza: sale del recojo y de la
--      lista, y al conductor le llega el aviso. La que nadie programó no avisa.
--   3. Recogida, dejada, con guía, con factura o con pago: no se rechaza, queda
--      como estaba y el mensaje dice la salida.
--   4. Las salidas sirven: Contabilidad anula la guía o le quita la OC a la
--      factura y se rechaza; Logística corrige, Gerencia aprueba y el conductor
--      la deja.
--   5. La señal del rechazo no abre nada más, y la guía la anula Contabilidad.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'CONTABILIDAD:CON', 'TESORERIA:TES'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.651@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 651', lower(replace(v, ':', '.')) || '.651@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK651-PLA', 'Plancha de prueba 651',
          (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
          (select id from public.unidades_medida where codigo = 'UND'))
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000651' || d, 'PROVEEDOR DE PRUEBA 651', 'Av. Argentina 651, Lima', '999 651 651' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000651' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['suelta', 'lista', 'camino', 'recogida', 'dejada', 'guia', 'factura', 'pagada', 'nueva', 'borrador', 'parte', 'g1', 'f1', 'c1', 'p1', 'f2', 'd1', 'p2'] loop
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
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
create or replace function pg_temp.emitir(p_oc text) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-651-' || p_oc, 'Planchas para el almacén, prueba 651',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('mat'), 'cantidad', 10, 'precio', 100)),
    current_setting('prueba.hoy')::date + 3, 'CONTADO', 0, 'PEN', true, 'STOCK');
$$;
create or replace function pg_temp.linea(p_oc text) returns uuid language sql security definer as $$
  select id from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id(p_oc); $$;
-- Logística le cambia el precio, como en «Corregir».
create or replace function pg_temp.precio(p_oc text, p_precio numeric) returns uuid language sql as $$
  select public.corregir_orden_compra(gen_random_uuid(), pg_temp.id(p_oc), 'El proveedor cambió el precio de la plancha', null, null,
    jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('detalle_id', pg_temp.linea(p_oc), 'precio_unitario', p_precio))));
$$;
-- Cómo quedó: aprobación, recojo, si está en la lista del conductor y cuántas líneas tiene.
create or replace function pg_temp.esta(p_oc text) returns text language sql security definer as $$
  select c.aprobacion || '/' || coalesce(c.recojo, '-')
         || case when exists (select 1 from public.programacion_recojo p where p.orden_compra_id = c.id and p.posicion is not null) then '/lista' else '' end
         || '/' || (select count(*) from public.orden_compra_material_detalles d where d.orden_compra_id = c.id)
    from public.ordenes_compra_materiales c where c.id = pg_temp.id(p_oc);
$$;
create or replace function pg_temp.avisos(p_oc text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones n
   where n.usuario_id = pg_temp.id('conductor') and n.origen_id = pg_temp.id(p_oc) and n.titulo like 'No recojas la OC-%'
     and n.cuerpo like 'Gerencia la rechazó: %' and n.ruta = '/recojos';
$$;
create or replace function pg_temp.rechazar(p_oc text) returns uuid language sql as $$
  select public.rechazar_compra(pg_temp.id(p_oc), 'El precio nuevo no va, busquen otro proveedor'); $$;

select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir(x) from unnest(array['suelta', 'lista', 'camino', 'recogida', 'dejada', 'guia', 'factura', 'pagada', 'nueva', 'borrador', 'parte']) x;
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
-- La que nunca se aprobó se rechaza como siempre.
select pg_temp.rechazar('nueva');
select test.afirmar(pg_temp.esta('nueva') = 'RECHAZADA/-/0', 'la compra que nunca se aprobó se rechaza como siempre');
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['suelta', 'lista', 'camino', 'recogida', 'dejada', 'guia', 'factura', 'pagada', 'borrador', 'parte']) x;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id(x), 40, null) from unnest(array['lista', 'camino', 'recogida', 'dejada', 'guia', 'factura', 'pagada', 'borrador', 'parte']) x;
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_en_recojo(pg_temp.id(x)) from unnest(array['camino', 'recogida', 'dejada']) x;
select public.marcar_compra_recogida(pg_temp.id(x)) from unnest(array['recogida', 'dejada']) x;
select public.marcar_compra_dejada_almacen(pg_temp.id('dejada'));
reset role;

-- La guía, la factura y el pago, puestos como quedan en el sistema. La OC pagada
-- a cuenta que vuelve a esperar a Gerencia es rara (el total ya no puede subir):
-- se arma a mano, y basta con que el rechazo la reconozca.
insert into public.guias_remision_compra (id, orden_compra_id, numero, fecha_emision, nombre_archivo, ruta, tamano_bytes, cargada_por)
values (pg_temp.id('g1'), pg_temp.id('guia'), 'T001-651', current_setting('prueba.hoy')::date, 'guia.pdf',
        'compra/' || pg_temp.id('guia') || '/' || pg_temp.id('g1') || '.pdf', 900, pg_temp.id('contabilidad'));
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id('f1') || '/comprobante.pdf', pg_temp.id('contabilidad'),
        pg_temp.id('contabilidad')::text, '{"mimetype": "application/pdf", "size": 2048}'),
       ('justificantes-correccion', pg_temp.id('f1') || '/' || pg_temp.id('c1') || '.pdf', pg_temp.id('contabilidad'),
        pg_temp.id('contabilidad')::text, '{"mimetype": "application/pdf", "size": 2048}');
select pg_temp.como('contabilidad');
set local role authenticated;
insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
select pg_temp.id('f1'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-651', current_setting('prueba.hoy')::date,
       current_setting('prueba.hoy')::date, 'PEN', 1180, 'CONTADO'
  from public.proveedores p where p.id = pg_temp.id('proveedor');
insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values (pg_temp.id('f1'), pg_temp.id('factura'), false);
update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf' where id = pg_temp.id('f1');
set constraints all immediate;
set constraints all deferred;
reset role;

-- ============================================ 1. Logística sube el precio: todas vuelven a Gerencia
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.precio(x, 120) from unnest(array['suelta', 'lista', 'camino', 'recogida', 'dejada', 'guia', 'factura', 'pagada', 'borrador', 'parte']) x;
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(
  pg_temp.esta('suelta') = 'POR_APROBAR/POR_RECOGER/1' and pg_temp.esta('lista') = 'POR_APROBAR/POR_RECOGER/lista/1'
  and pg_temp.esta('camino') = 'POR_APROBAR/EN_RECOJO/lista/1' and pg_temp.esta('recogida') = 'POR_APROBAR/RECOGIDO/lista/1',
  'corregidas, vuelven a «Por aprobar» sin salir del recojo: así estaban');
select pg_temp.como('conductor');
set local role authenticated;
select test.debe_fallar($$ select public.marcar_compra_en_recojo(pg_temp.id('lista')) $$,
  'el conductor no sale por la que volvió a esperar a Gerencia', 'recógela cuando esté aprobada');
select test.debe_fallar($$ select public.marcar_compra_recogida_con_fotos(pg_temp.id('lista'), '[]') $$,
  'ni la marca recogida sin haber salido', 'espera la aprobación de Gerencia');
reset role;

-- ============================================ 2. Por recoger o en camino: se rechaza y sale del recojo
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.rechazar(x) from unnest(array['suelta', 'lista', 'camino']) x;
reset role;
select test.afirmar(
  pg_temp.esta('suelta') = 'RECHAZADA/-/0' and pg_temp.esta('lista') = 'RECHAZADA/-/0' and pg_temp.esta('camino') = 'RECHAZADA/-/0',
  'rechazadas, salen del recojo y de la lista del conductor');
select test.afirmar(
  (select bool_and(jsonb_array_length(c.lineas_rechazadas) = 1 and c.recojo_pedido_en is not null and c.motivo_rechazo is not null)
     from public.ordenes_compra_materiales c where c.id in (pg_temp.id('suelta'), pg_temp.id('lista'), pg_temp.id('camino')))
  and (select en_recojo_en is not null from public.ordenes_compra_materiales where id = pg_temp.id('camino')),
  'con lo que pedían, su motivo y las horas del recojo como evidencia');
select test.afirmar(pg_temp.avisos('lista') = 1 and pg_temp.avisos('camino') = 1 and pg_temp.avisos('suelta') = 0,
  'al conductor le llega «No recojas la OC» de las dos que tenía, y no de la que nadie le programó');
select pg_temp.como('conductor');
set local role authenticated;
select test.afirmar(
  not exists (select 1 from public.compras_en_gestion() where id in (pg_temp.id('suelta'), pg_temp.id('lista'), pg_temp.id('camino'))),
  'y ya no las ve en sus recojos');
select test.debe_fallar($$ select public.marcar_compra_en_recojo(pg_temp.id('lista')) $$, 'ni desde una pantalla vieja sale por ella', 'no está mandada a recojo');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(pg_temp.rechazar('lista') = pg_temp.id('lista') and pg_temp.avisos('lista') = 1,
  'rechazar otra vez la rechazada no cambia ni avisa nada');

-- ============================================ 3. Lo que ya no se puede deshacer no se rechaza
select test.debe_fallar($$ select pg_temp.rechazar('recogida') $$,
  'la que el conductor ya tiene no se rechaza, y dice la salida', 'no se rechaza con el material en camino. Tu motivo no se guardó: si lo que cambió no va, pídele a Logística que la corrija y después apruébala');
select test.debe_fallar($$ select pg_temp.rechazar('dejada') $$, 'la que ya se dejó en Almacén tampoco', 'ya se dejó en Almacén: no se rechaza');
select test.debe_fallar($$ select pg_temp.rechazar('guia') $$, 'con su guía vigente, la anula antes Contabilidad', 'Pídele a Contabilidad que anule antes la guía, en Adquisiciones');
select test.debe_fallar($$ select pg_temp.rechazar('factura') $$, 'con la factura registrada, Contabilidad le quita antes la OC', 'corrija antes la factura y le quite esta OC');
reset role;
select test.afirmar(
  pg_temp.esta('recogida') = 'POR_APROBAR/RECOGIDO/lista/1' and pg_temp.esta('dejada') like 'POR_APROBAR/DEJADO%/1'
  and pg_temp.esta('guia') = 'POR_APROBAR/POR_RECOGER/lista/1' and pg_temp.esta('factura') = 'POR_APROBAR/POR_RECOGER/lista/1',
  'y quedan como estaban, con sus líneas');
do $$
begin
  set local session_replication_role = replica;
  insert into public.pagos_orden_compra (id, orden_compra_id, fecha_pago, moneda, monto, cancela, operacion, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (pg_temp.id('p1'), pg_temp.id('pagada'), current_setting('prueba.hoy')::date, 'PEN', 500, false, 'OP-651',
          pg_temp.id('pagada') || '/x.pdf', 'application/pdf', 900, pg_temp.id('tesoreria'));
  -- La factura que Contabilidad dejó en borrador, y la boleta de una parte que Logística anexó.
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, estado, registrado_por)
  select pg_temp.id('f2'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-652', current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, 'PEN', 1416, 'CONTADO', 'BORRADOR', pg_temp.id('contabilidad')
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial) values (pg_temp.id('f2'), pg_temp.id('borrador'), false);
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (pg_temp.id('d1'), pg_temp.id('parte'), 'COMPROBANTE', 'boleta.pdf', pg_temp.id('parte') || '/' || pg_temp.id('d1') || '.pdf',
          'application/pdf', 2048, pg_temp.id('comprador'), 'B001-651', current_setting('prueba.hoy')::date, 300, true);
  set local session_replication_role = origin;
end $$;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.rechazar('pagada') $$, 'ni la que Tesorería ya pagó', 'ya le registró un pago');
select test.debe_fallar($$ select pg_temp.rechazar('borrador') $$,
  'con la factura en borrador, que no se corrige, solo queda que Logística corrija la compra', 'tiene en borrador la factura F001-652');
select test.debe_fallar($$ select pg_temp.rechazar('parte') $$, 'con la boleta de una parte, Logística la anula antes',
  'Pídele a Logística que la anule antes; o que corrija la compra');
reset role;
do $$
begin
  set local session_replication_role = replica;
  insert into public.pagos_parte_con_boleta (id, documento_compra_id, orden_compra_id, fecha_pago, moneda, monto, operacion, archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
  values (pg_temp.id('p2'), pg_temp.id('d1'), pg_temp.id('parte'), current_setting('prueba.hoy')::date, 'PEN', 300, 'OP-652',
          pg_temp.id('d1') || '/x.pdf', 'application/pdf', 900, pg_temp.id('tesoreria'));
  set local session_replication_role = origin;
end $$;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.rechazar('parte') $$, 'y ya pagada, después de que Tesorería anule ese pago',
  'que la anule antes, cuando Tesorería anule lo que le pagó');
reset role;

-- ============================================ 4. Las salidas que dice el mensaje sirven
select pg_temp.como('contabilidad');
set local role authenticated;
select public.anular_guia_remision(pg_temp.id('g1'), 'Gerencia no aprueba el precio nuevo');
select public.corregir_factura_compra(pg_temp.id('c1'), pg_temp.id('f1'), 'La factura no es de esta orden de compra',
  pg_temp.id('f1') || '/' || pg_temp.id('c1') || '.pdf', 'correo.pdf', '{"ordenes": []}'::jsonb);
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.rechazar('guia'), pg_temp.rechazar('factura');
select test.afirmar(pg_temp.esta('guia') = 'RECHAZADA/-/0' and pg_temp.esta('factura') = 'RECHAZADA/-/0' and pg_temp.avisos('guia') = 1,
  'anulada la guía y quitada la OC de la factura, Gerencia las rechaza y el conductor recibe su aviso');
reset role;
-- La recogida: Logística vuelve al precio aprobado, Gerencia aprueba y el conductor la deja.
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.precio('recogida', 100);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('recogida'));
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_dejada_almacen(pg_temp.id('recogida'));
reset role;
select test.afirmar(pg_temp.esta('recogida') like 'APROBADA/DEJADO%/1', 'corregida y aprobada, el conductor deja la que traía');

-- La que ya estaba en camino cuando cambió el precio se termina de recoger.
select pg_temp.como('comprador');
set local role authenticated;
select set_config('prueba.encamino', gen_random_uuid()::text, true);
select pg_temp.emitir('encamino');
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('encamino'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id('encamino'), 40, null);
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_en_recojo(pg_temp.id('encamino'));
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.precio('encamino', 120);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_recogida(pg_temp.id('encamino'));
select test.afirmar(pg_temp.esta('encamino') = 'POR_APROBAR/RECOGIDO/lista/1',
  'si el precio cambió con el conductor en camino, termina de recogerla');
select test.debe_fallar($$ select public.marcar_compra_dejada_almacen(pg_temp.id('encamino')) $$,
  'y la deja cuando Gerencia la apruebe', 'espera la aprobación');
reset role;

-- ============================================ 5. La señal no abre nada más, y la guía es de Contabilidad
select test.debe_fallar($$ update public.ordenes_compra_materiales set recojo = null where id = pg_temp.id('pagada') $$,
  'sin rechazarla, una compra no sale del recojo', 'no puede pasar de POR_RECOGER a sin recojo');
do $$
begin
  perform set_config('metalwork.rechazando_oc', pg_temp.id('pagada')::text, true);
  perform test.debe_fallar(format('update public.ordenes_compra_materiales set recojo = null where id = %L', pg_temp.id('pagada')),
    'ni con la señal puesta, si no queda rechazada', 'no puede pasar de POR_RECOGER a sin recojo');
  perform set_config('metalwork.rechazando_oc', '', true);
end $$;
select test.afirmar(
  not has_function_privilege('authenticated', 'public.fn_compra_recojo()', 'execute')
  and not has_function_privilege('anon', 'public.rechazar_compra(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.rechazar_compra(uuid, text)', 'execute'),
  'los permisos de las funciones quedan como estaban');
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.rechazar('encamino') $$, 'Logística no rechaza', 'Solo el puesto que aprueba');
reset role;
-- Gerencia anula una con guía: el mensaje nombra a quien la puede anular.
select pg_temp.como('comprador');
set local role authenticated;
select set_config('prueba.conguia', gen_random_uuid()::text, true);
select pg_temp.emitir('conguia');
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('conguia'));
reset role;
insert into public.guias_remision_compra (orden_compra_id, numero, fecha_emision, nombre_archivo, ruta, tamano_bytes, cargada_por)
values (pg_temp.id('conguia'), 'T001-652', current_setting('prueba.hoy')::date, 'guia.pdf',
        'compra/' || pg_temp.id('conguia') || '/guia.pdf', 900, pg_temp.id('contabilidad'));
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_orden_compra(pg_temp.id('conguia'), 'El proveedor no tiene el material') $$,
  'para anular la OC con guía, la guía la anula Contabilidad', 'que Contabilidad anule la guía antes, en Adquisiciones');
reset role;
select test.afirmar(
  (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'compras.guia_remision') = array['CONTABILIDAD'],
  'y Contabilidad es quien tiene ese permiso');

-- ============================================ 6. Aprobada otra vez, el conductor se entera; y el anexo de la rechazada
create or replace function pg_temp.le_dicen(p_quien text, p_oc text, p_titulo text, p_cuerpo text) returns bigint language sql security definer as $$
  select count(*) from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_quien) and n.origen_id = pg_temp.id(p_oc) and n.titulo like p_titulo and n.cuerpo like p_cuerpo;
$$;
select set_config('prueba.vuelve', gen_random_uuid()::text, true), set_config('prueba.d2', gen_random_uuid()::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('vuelve');
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('vuelve'));
reset role;
select test.afirmar(pg_temp.le_dicen('conductor', 'vuelve', 'Ya puedes%', '%') = 0
  and pg_temp.le_dicen('comprador', 'vuelve', 'Compra aprobada: OC-%', '%Prográmala en Gestión de compras%') = 1,
  'la primera vez que se aprueba, Logística la programa y al conductor todavía no se le dice nada');
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id('vuelve'), 40, null);
select pg_temp.precio('vuelve', 120);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('vuelve')), public.aprobar_compra(pg_temp.id('encamino'));
reset role;
select test.afirmar(pg_temp.le_dicen('conductor', 'vuelve', 'Ya puedes recoger la OC-%', '%Gerencia ya aprobó%') = 1
  and pg_temp.le_dicen('conductor', 'encamino', 'Ya puedes dejar la OC-%', '%Gerencia ya aprobó%') = 1,
  'aprobada otra vez, al conductor le llega que ya puede recoger la de su lista y dejar la que trae');
select test.afirmar(pg_temp.le_dicen('comprador', 'vuelve', 'Compra aprobada: OC-%', '%ya la tiene en su lista%') = 1
  and pg_temp.le_dicen('comprador', 'vuelve', 'Compra aprobada: OC-%', '%Prográmala%') = 1,
  'y a Logística ya no se le pide programarla otra vez');
-- Corregida de nuevo y rechazada con una factura anexada: Contabilidad la sigue viendo por registrar.
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.precio('vuelve', 130);
set constraints all immediate;
set constraints all deferred;
reset role;
do $$
begin
  set local session_replication_role = replica;
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 subido_por, numero_documento, fecha_emision)
  values (pg_temp.id('d2'), pg_temp.id('vuelve'), 'FACTURA', 'factura.pdf', pg_temp.id('vuelve') || '/' || pg_temp.id('d2') || '.pdf',
          'application/pdf', 2048, pg_temp.id('comprador'), 'F001-653', current_setting('prueba.hoy')::date);
  set local session_replication_role = origin;
end $$;
select pg_temp.como('gerente');
set local role authenticated;
select pg_temp.rechazar('vuelve');
reset role;
select test.afirmar(pg_temp.esta('vuelve') = 'RECHAZADA/-/0'
  and pg_temp.le_dicen('comprador', 'vuelve', 'Compra rechazada: OC-%', '%Tiene anexada la factura F001-653: anúlala en Adquisiciones%') = 1
  and pg_temp.le_dicen('comprador', 'lista', 'Compra rechazada: OC-%', '%Tiene anexada%') = 0,
  'la rechazada con una factura anexada le pide a Logística que la anule; la que no tiene, no');
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(public.anular_documento_compra(pg_temp.id('d2'), 'Gerencia rechazó la orden de compra') is not null,
  'y Logística la puede anular');
reset role;

rollback;
