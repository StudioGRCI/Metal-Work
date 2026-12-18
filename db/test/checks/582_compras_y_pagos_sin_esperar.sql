-- Entrega 3 del plan «áreas conectadas pero independientes» (migración
-- 20261225100000): dos reglas de compras dejan de frenar y pasan a «avisa».
-- Almacén recibe la compra aunque Logística no haya marcado la entrega (regla
-- 18); Gerencia aprueba la OS sin la cuenta bancaria del proveedor, y la
-- cuenta se pide recién al pagar (regla 28). La regla 24 (Tesorería paga a
-- cuenta la OC con factura) sigue en «Frena»: la sección 0 lo comprueba, y la
-- sección 3 ensaya lo que la base ya tiene para ella gobernándola aquí dentro,
-- sin que eso la dé por terminada. Cada una con el motivo de quien
-- sigue, el pendiente para el área que no dio su paso y el pendiente que se
-- cierra solo cuando esa área lo da. En «Frena», todo como antes.
-- Cada paso con el rol que lo da y `set local role authenticated`; ADMIN solo
-- para cambiar el modo de una regla, que es lo único suyo (decisión 6).
-- Termina en rollback.
begin;

-- En Supabase el bucket ya trae RLS y el permiso; el shim no.
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'COMPRADOR:LOG', 'ALMACENERO:ALM', 'GERENTE:GGE', 'CONTABILIDAD:CON',
                           'TESORERIA:TES', 'CONDUCTOR:LOG', 'ADMIN:TIC'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.582@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 582', lower(replace(v, ':', '.')) || '.582@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material
                                     where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1), true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK582-PLA', 'Plancha LAF 3 mm 4x8 (582)', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000582' || d, 'PROVEEDOR DE PRUEBA 582', 'Av. Argentina 582, Lima', '999 582 582' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000582' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000583' || d, 'SERVICIOS DE PRUEBA 582', 'Av. Colonial 582, Lima', '999 583 583' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000583' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.prov_os', v, true);
  foreach v in array array['rq', 'oc18', 'oc18b', 'oc18c', 'oc18d', 'i4', 'oc24', 'oc24b', 'os28', 'os28b',
                           'i1', 'i1b', 'i2', 'i3', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'pf', 'f24', 'f24x', 'f24y', 'f24p', 'f24c', 'd24a', 'c24a', 'c24b', 'ps1', 'ps2'] loop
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
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Una OC por insumo del RQ: tres planchas a S/ 120.50.
create or replace function pg_temp.generar(p_oc text, p_item smallint, p_con_factura boolean) returns uuid language sql as $$
  select public.emitir_compra_del_requerimiento(pg_temp.id(p_oc), pg_temp.id('rq'),
    array[p_item], pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 3, 'precio', 120.50)),
    null, 'CONTADO', 0, 'PEN', p_con_factura);
$$;
create or replace function pg_temp.linea(p_oc text) returns uuid language sql as $$
  select d.id from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id(p_oc);
$$;
create or replace function pg_temp.recibir(p_mov text, p_oc text, p_cantidad numeric default 3) returns uuid language sql as $$
  select public.registrar_recepcion_material(pg_temp.id(p_mov), pg_temp.linea(p_oc), p_cantidad, 'GR T001-582');
$$;
-- Contabilidad registra una factura de la OC, como en «Registrar comprobante».
create or replace function pg_temp.registrar_factura(p_fact text, p_oc text, p_numero text, p_moneda text, p_total numeric,
                                                    p_parcial boolean default false, p_dias_antes integer default 0)
returns uuid language plpgsql as $$
begin
  -- Lo pagado lo toma primero la factura más antigua: la fecha ordena el reparto.
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
  select pg_temp.id(p_fact), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, p_numero, current_setting('prueba.hoy')::date - p_dias_antes,
         current_setting('prueba.hoy')::date - p_dias_antes, p_moneda, p_total, 'CONTADO'
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id(p_fact) || '/comprobante.pdf', pg_temp.id('contabilidad'),
          pg_temp.id('contabilidad')::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial)
  values (pg_temp.id(p_fact), pg_temp.id(p_oc), p_parcial);
  update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf'
   where id = pg_temp.id(p_fact);
  return pg_temp.id(p_fact);
end $$;
-- El voucher, subido con la sesión de quien paga: pasa por la política del bucket.
create or replace function pg_temp.subir(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_carpeta) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, auth.uid()::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
  return v_ruta;
end $$;
create or replace function pg_temp.pagar(p_pago text, p_oc text, p_monto numeric) returns uuid language sql as $$
  select public.registrar_pago_compra(pg_temp.id(p_pago), pg_temp.id(p_oc), current_setting('prueba.hoy')::date,
    p_monto, false, 'OP-582', null, pg_temp.subir('pagos-compras', p_oc), current_setting('prueba.caja')::uuid, null);
$$;
create or replace function pg_temp.pagar_servicio(p_pago text, p_os text) returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p_os) || '/' || pg_temp.id(p_pago) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('pagos-servicio', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 900}')
  on conflict do nothing;
  return public.registrar_pago_servicio(pg_temp.id(p_pago), pg_temp.id(p_os), current_setting('prueba.hoy')::date, 100, false,
    'OP-582S', 'E001-582', v_ruta, current_setting('prueba.caja')::uuid, null);
end $$;
create or replace function pg_temp.pendiente(p_regla text, p_doc text) returns public.pendientes_entre_areas language sql as $$
  select e.* from public.pendientes_entre_areas e
   where e.regla_codigo = p_regla and e.documento_id = pg_temp.id(p_doc)
   order by e.creado_en desc limit 1;
$$;
create or replace function pg_temp.avisos(p_clave text, p_doc text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_clave) and n.origen_tabla = 'pendientes_entre_areas'
     and n.origen_id in (select e.id from public.pendientes_entre_areas e where e.documento_id = pg_temp.id(p_doc));
$$;
create or replace function pg_temp.regla(p_codigo text, p_modo text, p_motivo text) returns void language plpgsql as $$
begin
  perform pg_temp.como('admin');
  set local role authenticated;
  perform public.cambiar_regla_entre_areas(p_codigo, p_modo, null, p_motivo);
  reset role;
end $$;

-- ============================================ 0. Lo que quedó al aplicar
select test.afirmar(
  (select count(*) = 2 and bool_and(modo = 'AVISA' and gobernada and pide_motivo) from public.reglas_entre_areas
    where codigo in ('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'CUENTA_BANCARIA_PARA_APROBAR')),
  'las reglas 18 y 28 avisan, gobiernan su candado y piden un motivo');
select test.afirmar(
  (select count(*) = 2 and bool_and(c.cambiado_por is null and c.modo_antes = 'FRENA' and c.modo_despues = 'AVISA')
     from public.reglas_entre_areas_cambios c
    where c.regla_codigo in ('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'CUENTA_BANCARIA_PARA_APROBAR')),
  'cada una con su fila en el historial, como entrega del sistema');
-- La 24 (pago a cuenta) sigue frenando en esta entrega y nadie la pasa a «Avisa»:
-- una regla que no gobierna su candado solo puede frenar.
select test.afirmar(
  (select modo = 'FRENA' and not gobernada from public.reglas_entre_areas where codigo = 'FACTURA_REGISTRADA_PARA_PAGAR')
  and not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR'),
  'la regla 24 sigue en «Frena», sin gobernar su candado');
select test.debe_fallar($$ select pg_temp.regla('FACTURA_REGISTRADA_PARA_PAGAR', 'AVISA', 'Check 582: ensayo') $$,
  'ni el administrador la pasa a «Avisa» en esta entrega', 'todavía no gobierna su candado');
select test.afirmar(
  (select array_agg(r.codigo || ':' || r.permiso_que_espera || ':' || r.permiso_que_debe || ':' || r.documento_tipo || ':' || r.funcion_que_ve
                    order by r.numero)
     from public.reglas_entre_areas r where r.numero in (18, 28))
  = array['ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA:almacen.recibir:compras.crear:ORDEN_COMPRA:ve_la_orden_de_compra',
          'CUENTA_BANCARIA_PARA_APROBAR:compras.configurar_aprobacion:compras.crear:ORDEN_SERVICIO:ve_la_orden_de_servicio'],
  'quién sigue, a quién le queda, de qué documento y con qué se comprueba que lo ve');
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where r.codigo = 'GERENTE' and rp.permiso_codigo in ('compras.crear', 'adquisiciones.registrar', 'almacen.recibir',
                                                                     'tesoreria.registrar_pagos')),
  'a Gerencia no le queda ningún pendiente ni da los pasos de otra área: consulta y aprueba');
do $$
declare f text;
begin
  foreach f in array array['public.ve_la_orden_de_compra(uuid)', 'public.ve_la_orden_de_servicio(uuid)',
                           'public.dar_por_revisada_la_recepcion(uuid)', 'public.compras_con_factura_sin_registrar()'] loop
    perform test.afirmar(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'),
                         'anon no llama ' || f || '; una sesión sí');
  end loop;
  foreach f in array array['public.fn_recepcion_compra_entregada()', 'public.fn_compra_recojo()',
                           'public.fn_entre_areas_factura_registrada()', 'public.fn_os_aprobada_con_cuenta()',
                           'public.fn_pago_servicio_con_cuenta()', 'public.fn_entre_areas_cuenta_del_proveedor()'] loop
    perform test.afirmar(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'),
                         f || ' lo llama el sistema, no la gente');
  end loop;
end $$;

-- ============================================ 1. Un RQ con seis OC aprobadas
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq'), pg_temp.id('area_mtz'),
  'PLA_SR_O4_1_26/22', 'Armado del chasis de la plataforma 22', null,
  (select jsonb_agg(jsonb_build_object('descripcion', 'Insumo ' || n, 'cantidad', 3,
          'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat')))
     from generate_series(1, 6) n));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.metrado_autorizado();
select public.rq_marcar_sin_stock(pg_temp.id('rq'), 'No hay nada de esto');
reset role;
-- Las cuatro de la regla 18 van con boleta; las dos de la regla 24, con factura.
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.generar('oc18', 1::smallint, false), pg_temp.generar('oc18b', 2::smallint, false),
       pg_temp.generar('oc18c', 3::smallint, false), pg_temp.generar('oc24', 4::smallint, true),
       pg_temp.generar('oc24b', 5::smallint, true), pg_temp.generar('oc18d', 6::smallint, false);
set constraints all immediate;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['oc18', 'oc18b', 'oc18c', 'oc18d', 'oc24', 'oc24b']) x;
reset role;
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);

-- ============================================ 2. Regla 18: Almacén recibe sin la entrega marcada
select test.afirmar((select bool_and(recojo = 'POR_RECOGER' and entregado_almacen_en is null) from public.ordenes_compra_materiales
                      where id in (pg_temp.id('oc18'), pg_temp.id('oc18b'), pg_temp.id('oc18c'), pg_temp.id('oc18d'))),
  'aprobadas, las compras de Logística salen solas a recojo, sin entrega a Almacén: así esperan hoy');
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select count(*) from public.lineas_por_recibir_sin_entrega() $$,
  'lo que Almacén puede recibir sin la entrega es suyo', 'Solo Almacén recibe');
reset role;
-- La OC que no pidió aprobación (bajo el monto, o con la regla de aprobación
-- apagada) también espera la entrega: Almacén la ve igual (lo vio el auditor).
do $$
begin
  set local session_replication_role = replica;
  update public.ordenes_compra_materiales set aprobacion = 'NO_REQUERIDA' where id = pg_temp.id('oc18c');
  set local session_replication_role = origin;
  perform pg_temp.como('almacenero');
  execute 'set local role authenticated';
  if not exists (select 1 from public.lineas_por_recibir_sin_entrega() where orden_compra_id = pg_temp.id('oc18c')) then
    raise exception 'FALLA: Almacén no ve para recibir la OC que no pidió aprobación';
  end if;
  execute 'reset role';
  raise notice '  ok · la OC que no pidió aprobación también se recibe sin la entrega';
  raise exception 'deshacer' using errcode = 'ZZ582';
exception when sqlstate 'ZZ582' then null;
end $$;
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar((select count(*) = 1 and bool_and(linea = pg_temp.linea('oc18') and pendiente > 0 and descripcion <> 'Material sin nombre')
                       from public.lineas_por_recibir_sin_entrega() where orden_compra_id = pg_temp.id('oc18')),
  'Almacén ve la línea de la compra que espera entrega, con lo que falta y su nombre');
select test.debe_fallar($$ select pg_temp.recibir('i1', 'oc18') $$,
  'sin decir por qué, Almacén sigue esperando la entrega de Logística', 'Logística debe marcar la entrega');
select test.debe_fallar($$ select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc18'), 'ya') $$,
  'el motivo dice algo', 'por qué sigues sin esperar');
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc18'),
  'El proveedor trajo las planchas a la planta');
select test.afirmar(pg_temp.recibir('i1', 'oc18', 1) = pg_temp.id('i1'), 'con su motivo, Almacén recibe lo que llegó: una de tres');
select test.afirmar(
  (select count(*) = 1 and bool_and(ya_recibida and pendiente = 2)
     from public.lineas_por_recibir_sin_entrega() where orden_compra_id = pg_temp.id('oc18')),
  'recibida en parte, la compra sigue en la lista con lo que falta, ya sin pedir motivo');
select test.afirmar(pg_temp.recibir('i1b', 'oc18', 2) = pg_temp.id('i1b'), 'y lo que llega después entra sin otro motivo');
select test.afirmar(not exists (select 1 from public.lineas_por_recibir_sin_entrega() where orden_compra_id = pg_temp.id('oc18')),
  'recibida entera, sale de lo que se puede recibir sin la entrega');
reset role;
select test.afirmar(
  (select entregado_almacen_en is not null and entregado_almacen_por = pg_temp.id('almacenero')
     from public.ordenes_compra_materiales where id = pg_temp.id('oc18')),
  'la recepción da la entrega por hecha, por quien recibió: la OC queda entregada a Almacén');
select test.afirmar(
  (select estado = 'ABIERTO' and avanzo_por = pg_temp.id('almacenero') and motivo = 'El proveedor trajo las planchas a la planta'
     from pg_temp.pendiente('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'oc18')),
  'a Logística le queda un pendiente abierto, con el motivo de Almacén');
select test.afirmar(pg_temp.avisos('comprador', 'oc18') = 1 and pg_temp.avisos('gerente', 'oc18') = 0,
  'y le llega el aviso a Logística, no a Gerencia');
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($$ select public.dar_por_revisada_la_recepcion(pg_temp.id('oc18')) $$,
  'Almacén no da por revisado lo que le toca a Logística', 'Solo Logística');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.dar_por_revisada_la_recepcion(pg_temp.id('oc18')) $$,
  'ni Gerencia, que consulta', 'Solo Logística');
select test.afirmar((select count(*) = 1 from public.pendientes_entre_areas where documento_id = pg_temp.id('oc18')),
  'Gerencia sí ve el pendiente');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(public.dar_por_revisada_la_recepcion(pg_temp.id('oc18')) = 1, 'Logística la da por revisada');
select test.afirmar(public.dar_por_revisada_la_recepcion(pg_temp.id('oc18')) = 0, 'y otra vez no cierra nada más');
reset role;
select test.afirmar(
  (select estado = 'CERRADO' from pg_temp.pendiente('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'oc18'))
  and (select count(*) = 0 from public.notificaciones n where n.usuario_id = pg_temp.id('comprador') and n.leida_en is null
         and n.origen_tabla = 'pendientes_entre_areas'
         and n.origen_id = (select id from pg_temp.pendiente('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'oc18'))),
  'el pendiente queda cerrado y su aviso, leído');

-- 2.2 La compra sin área sale sola a recojo. Si el proveedor la trae antes de
-- que el conductor salga, Almacén la recibe y sale de la lista del conductor;
-- con el conductor en camino, la entrega la marca él al dejarla.
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id('oc18c'), 60, null);
select public.programar_recojo(pg_temp.id('oc18b'), 40, null);
reset role;
select test.afirmar((select array_agg(orden_compra_id order by posicion) from public.programacion_recojo
                      where orden_compra_id in (pg_temp.id('oc18b'), pg_temp.id('oc18c')))
                    = array[pg_temp.id('oc18c'), pg_temp.id('oc18b')],
  'las dos están en la lista del conductor');
update public.notificaciones set leida_en = now() where usuario_id = pg_temp.id('conductor');
select pg_temp.como('almacenero');
set local role authenticated;
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc18c'),
  'El proveedor la trajo antes del recojo');
select test.afirmar(pg_temp.recibir('i2', 'oc18c') = pg_temp.id('i2'), 'Almacén recibe la que esperaba recojo');
reset role;
select test.afirmar(
  (select recojo is null and recojo_pedido_en is not null and entregado_almacen_por = pg_temp.id('almacenero')
     from public.ordenes_compra_materiales where id = pg_temp.id('oc18c'))
  and (select posicion is null from public.programacion_recojo where orden_compra_id = pg_temp.id('oc18c'))
  and (select posicion = 1 from public.programacion_recojo where orden_compra_id = pg_temp.id('oc18b')),
  'sale del recojo y de la lista del conductor, que se vuelve a numerar; el pedido de recojo y su programación quedan como evidencia');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('conductor') and leida_en is null
      and titulo like 'Recojo retirado de tu lista: %' and origen_id = pg_temp.id('oc18c')),
  'y el conductor recibe el aviso de no salir a recogerla');
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_recogida(pg_temp.id('oc18b'));
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc18b'),
  'Ya la vimos llegar en la camioneta');
select test.debe_fallar($$ select pg_temp.recibir('i3', 'oc18b') $$,
  'con el conductor en camino, la entrega la marca él', 'está con el conductor');
select test.afirmar(not exists (select 1 from public.lineas_por_recibir_sin_entrega() where orden_compra_id = pg_temp.id('oc18b')),
  'la que el conductor ya recogió no se ofrece para recibir');
reset role;

-- 2.3 Vuelve a «Frena»: vuelve lo de antes.
select pg_temp.regla('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'FRENA', 'Check 582: Almacén vuelve a esperar la entrega.');
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc18d'), 'Llegó sin aviso de Logística') $$,
  'en «Frena» no se sigue con un motivo', 'todavía no se puede seguir');
select test.debe_fallar($$ select pg_temp.recibir('i4', 'oc18d') $$,
  'y Almacén espera la entrega, como antes', 'Logística debe marcar la entrega');
reset role;
select pg_temp.regla('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'AVISA', 'Check 582: vuelve a avisar.');

-- 2.4 La OC anulada ya no espera nada: el motivo que nadie llegó a usar se suelta.
select pg_temp.como('almacenero');
set local role authenticated;
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc18d'),
  'El proveedor avisó que la trae mañana');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc18d'), 'El proveedor ya no tiene las planchas');
reset role;
select test.afirmar((select estado = 'SIN_USAR' from pg_temp.pendiente('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'oc18d')),
  'la OC anulada suelta el motivo de Almacén: no queda nada abierto a su nombre');

-- ============================================ 3. Regla 24: Tesorería paga a cuenta antes de la factura
-- Queda en «Frena» en esta entrega (sección 0). Lo que la base ya tiene para
-- cuando se entregue se prueba aquí gobernándola dentro de esta transacción,
-- como la gobernaba la migración. Antes, lo que vale en esta entrega: Tesorería
-- no paga a cuenta la OC con factura ni con un motivo.
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24'),
  'El proveedor no despacha sin el adelanto') $$, 'con la regla 24 en «Frena», ningún motivo deja seguir', 'todavía no se puede seguir');
select test.debe_fallar($$ select pg_temp.pagar('p0', 'oc24', 100) $$,
  'y la OC con factura se paga por su factura, como antes', 'va con factura');
reset role;
update public.reglas_entre_areas
   set gobernada = true, pide_motivo = true, permiso_que_debe = 'adquisiciones.registrar',
       paso = 'Registra la factura de la compra.', documento_tipo = 'ORDEN_COMPRA', documento_tabla = 'ordenes_compra_materiales',
       permiso_que_espera = 'tesoreria.registrar_pagos', funcion_que_ve = 've_la_orden_de_compra'
 where codigo = 'FACTURA_REGISTRADA_PARA_PAGAR';
select pg_temp.regla('FACTURA_REGISTRADA_PARA_PAGAR', 'AVISA', 'Check 582: se ensaya el pago a cuenta.');
select set_config('prueba.total24', public.total_orden_compra(pg_temp.id('oc24'))::text, true);
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select * from public.compras_con_factura_sin_registrar() $$,
  'Logística no lleva los pagos', 'No tienes permiso');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select array_agg(id order by numero) from public.compras_con_factura_sin_registrar()
    where id in (select pg_temp.id(x) from unnest(array['oc18', 'oc24', 'oc24b']) x))
  = (select array_agg(id order by numero) from public.ordenes_compra_materiales where id in (pg_temp.id('oc24'), pg_temp.id('oc24b'))),
  'Tesorería ve las OC con factura aprobadas que esperan su registro, no las de boleta');
select test.afirmar(
  (select pagado = 0 and total = current_setting('prueba.total24')::numeric and not cancelada and siguio_motivo is null
     from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24')),
  'con su total con IGV y nada pagado');
select test.debe_fallar($$ select pg_temp.pagar('p1', 'oc24', 100) $$,
  'sin motivo, la OC con factura espera a Contabilidad', 'va con factura');
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24'),
  'El proveedor no despacha sin el adelanto');
select test.afirmar(pg_temp.pagar('p1', 'oc24', 100) = pg_temp.id('p1'), 'con su motivo, Tesorería paga a cuenta');
select test.afirmar(pg_temp.pagar('p2', 'oc24', 50) = pg_temp.id('p2'),
  'y el segundo pago a cuenta no pide otro motivo: el pendiente sigue abierto');
select test.afirmar(
  (select pagado = 150 and not cancelada and siguio_motivo = 'El proveedor no despacha sin el adelanto' and siguio_puesto is not null
     from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24')),
  'la lista dice lo pagado a cuenta y por qué se siguió');
reset role;
select test.afirmar(
  (select count(*) = 2 and bool_and(descripcion like 'Pago a cuenta de la %') from public.movimientos_caja
    where origen = 'PAGO_ORDEN_COMPRA' and origen_id in (pg_temp.id('p1'), pg_temp.id('p2')) and anulado_en is null),
  'cada pago sale de la caja una vez, como pago a cuenta');
select test.afirmar(
  (select estado = 'ABIERTO' and avanzo_por = pg_temp.id('tesoreria') from pg_temp.pendiente('FACTURA_REGISTRADA_PARA_PAGAR', 'oc24'))
  and pg_temp.avisos('contabilidad', 'oc24') = 1 and pg_temp.avisos('comprador', 'oc24') = 0,
  'a Contabilidad le queda registrar la factura, con su aviso');

-- 3.2 Contabilidad registra la factura: ya trae descontado lo pagado.
-- La que no puede tomar lo pagado a cuenta no se registra: con ella, la OC se
-- pagaría dos veces.
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar(
  public.factura_que_no_toma_lo_pagado_a_cuenta(array[pg_temp.id('oc24')], null, 'PEN', 100) like '%márcala como parcial%'
  and public.factura_que_no_toma_lo_pagado_a_cuenta(array[pg_temp.id('oc24')], null, 'USD', 1000) like '%moneda de la OC%'
  and public.factura_que_no_toma_lo_pagado_a_cuenta(array[pg_temp.id('oc24')], array[pg_temp.id('oc24')], 'PEN', 100) is null
  and public.factura_que_no_toma_lo_pagado_a_cuenta(array[pg_temp.id('oc24')], null, 'PEN', 150) is null,
  'antes de crear la factura, Contabilidad sabe si podrá tomar lo pagado a cuenta: sin borrador trabado');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select public.factura_que_no_toma_lo_pagado_a_cuenta(array[pg_temp.id('oc24')], null, 'PEN', 100) $$,
  'y es de Contabilidad', 'permiso');
reset role;
select pg_temp.como('contabilidad');
select test.debe_fallar($$ select pg_temp.registrar_factura('f24x', 'oc24', 'F001-583', 'USD', 1000) $$,
  'la factura en otra moneda no toma el pago a cuenta: no se registra', 'F001-583 va en dólares');
select test.debe_fallar($$ select pg_temp.registrar_factura('f24y', 'oc24', 'F001-584', 'PEN', 100) $$,
  'ni la que cubre la OC entera por menos de lo pagado', 'no va por menos de lo pagado');
select test.afirmar(not exists (select 1 from public.adquisiciones where id in (pg_temp.id('f24x'), pg_temp.id('f24y'))),
  'y no queda nada de ellas');
-- La factura que cubre solo una parte toma lo que alcanza; el resto sigue a cuenta.
select test.afirmar(pg_temp.registrar_factura('f24p', 'oc24', 'F001-585', 'PEN', 100, true, 1) = pg_temp.id('f24p'),
  'la factura de una parte de la OC, por menos de lo pagado, sí se registra');
reset role;
select test.afirmar(
  (select count(*) = 1 and sum(monto) = 100 and bool_and(pago_orden_compra_id = pg_temp.id('p1'))
     from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24p') and anulado_en is null),
  'toma los S/ 100 del primer pago a cuenta');
select test.afirmar(
  (select estado = 'ABIERTO' from pg_temp.pendiente('FACTURA_REGISTRADA_PARA_PAGAR', 'oc24'))
  and pg_temp.avisos('contabilidad', 'oc24') = 1,
  'y los S/ 50 que sobran siguen a cuenta: Contabilidad sigue debiendo la factura del resto');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select facturas_parciales = 'F001-585' and tomado = 100 and pagado = 150
     from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24')),
  'Tesorería sigue viendo la OC, con su factura parcial y lo que tomó');
select test.afirmar(pg_temp.pagar('p6', 'oc24', 20) = pg_temp.id('p6'),
  'y puede seguir pagando a cuenta lo que espera la factura del resto');
reset role;
select test.afirmar(
  (select sum(monto) = 100 from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24p') and anulado_en is null)
  and (select estado = 'ABIERTO' from pg_temp.pendiente('FACTURA_REGISTRADA_PARA_PAGAR', 'oc24')),
  'la factura parcial, ya tomada entera, no toma más; el pendiente sigue abierto');
-- Lo que la factura parcial cubre ya no se paga a cuenta: se paga por ella. Sin
-- este tope, la OC se volvía a pagar entera a cuenta y la plata salía dos veces.
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select facturado = 100 and por_pagar = current_setting('prueba.total24')::numeric - 100 - 70 and factura_otra_moneda is null
     from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24')),
  'a cuenta queda su total menos lo facturado y menos lo pagado que ninguna factura tomó');
reset role;
-- El caso del pago doble: la factura parcial queda debiendo una parte, que se
-- paga en «Facturas por pagar», y después el pago a cuenta de lo que ella ya
-- cobró no entra aunque no pase del total de la OC. Se ensaya y se deshace.
do $$
declare
  v_err text;
  v_cc  record;
  v_t   numeric := current_setting('prueba.total24')::numeric;
begin
  begin
    perform pg_temp.como('tesoreria');
    execute 'set local role authenticated';
    -- Sin el primer pago, la parcial toma lo que queda libre (70) y le faltan 30:
    -- a la OC le falta su total menos los 70 pagados, y los 30 los toma primero la parcial.
    perform public.anular_pago_compra(pg_temp.id('p1'), 'Ensayo del tope con la factura parcial');
    select facturado, por_pagar, parciales_deben into v_cc from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24');
    if not (v_cc.facturado = 100 and v_cc.parciales_deben = 30 and v_cc.por_pagar = v_t - 70) then
      raise exception 'FALLA: sin el primer pago, a cuenta falta su total menos lo pagado, con lo que debe la parcial (%)', row_to_json(v_cc);
    end if;
    -- Tesorería paga esos 30 por la factura, en «Facturas por pagar».
    perform public.registrar_pago_factura(pg_temp.id('pf'), pg_temp.id('f24p'), current_setting('prueba.hoy')::date, 30,
      'OP-582-F', pg_temp.subir('pagos-facturas', 'f24p'), current_setting('prueba.caja')::uuid, null);
    select facturado, por_pagar, parciales_deben into v_cc from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24');
    if not (v_cc.parciales_deben = 0 and v_cc.por_pagar = v_t - 100) then
      raise exception 'FALLA: pagada la parcial por su factura, a cuenta queda su total menos lo pagado por los dos caminos (%)', row_to_json(v_cc);
    end if;
    -- Sin nada libre a cuenta, el pendiente se cerró: el pago nuevo pide su motivo otra vez.
    perform public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24'), 'El proveedor pide otro adelanto');
    begin
      perform pg_temp.pagar('p7', 'oc24', v_t - 90);
      raise exception 'FALLA: el pago a cuenta de lo que cubre la factura parcial entró';
    exception when check_violation then
      get stacked diagnostics v_err = message_text;
      if v_err not like '%a cuenta se puede pagar hasta%' then
        raise exception 'FALLA: el pago a cuenta de más cayó por otra cosa: %', v_err;
      end if;
    end;
    raise notice '  ok · pagar a cuenta lo que ya cubre la factura parcial no entra, aunque no pase del total de la OC';
    raise exception 'deshacer' using errcode = 'ZZ582';
  exception when sqlstate 'ZZ582' then null;
  end;
end $$;
select test.afirmar(
  (select anulado_en is null from public.pagos_orden_compra where id = pg_temp.id('p1'))
  and not exists (select 1 from public.pagos_orden_compra where id = pg_temp.id('p7')),
  'el ensayo no deja nada: el primer pago sigue y el de más no existe');
-- La factura parcial de varias OC no se cruza con un pago a cuenta: la base la
-- reparte en proporción al total de cada OC, no por lo que de verdad trae de
-- cada una, y repartido así el pago salía dos veces o la factura del resto no se
-- podía registrar. Se cierra desde los dos lados. Se ensaya y se deshace.
-- `p_ocs`: las OC a las que Contabilidad la enlaza como parcial.
create or replace function pg_temp.registrar_comun(p_ocs text[] default array['oc24', 'oc24b']) returns void language plpgsql as $f$
begin
  perform pg_temp.como('contabilidad');
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id('f24c') || '/comprobante.pdf', pg_temp.id('contabilidad'),
          pg_temp.id('contabilidad')::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048))
  on conflict do nothing;
  execute 'set local role authenticated';
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
  select pg_temp.id('f24c'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-586', current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, 'PEN', 100, 'CONTADO'
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id, parcial)
  select pg_temp.id('f24c'), pg_temp.id(x), true from unnest(p_ocs) x;
  update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf'
   where id = pg_temp.id('f24c');
  execute 'reset role';
end $f$;
-- Logística anexa a la OC `p_oc` la factura F001-586 (su PDF y su número).
create or replace function pg_temp.anexar_comun(p_oc text default 'oc24') returns void language plpgsql as $f$
declare v_ruta text := 'compra/' || pg_temp.id(p_oc) || '/' || pg_temp.id('d24a') || '.pdf';
begin
  perform pg_temp.como('comprador');
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('documentos-compras', v_ruta, pg_temp.id('comprador')::text, '{"mimetype": "application/pdf", "size": 2048}')
  on conflict do nothing;
  execute 'set local role authenticated';
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 numero_documento, fecha_emision)
  values (pg_temp.id('d24a'), pg_temp.id(p_oc), 'FACTURA', 'factura.pdf', v_ruta, 'application/pdf', 2048,
          'F001-586', current_setting('prueba.hoy')::date);
  execute 'reset role';
end $f$;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar(
  public.factura_que_no_toma_lo_pagado_a_cuenta(array[pg_temp.id('oc24'), pg_temp.id('oc24b')], array[pg_temp.id('oc24')], 'PEN', 100)
    like '%parcial de varias OC no le puede descontar ese pago%anule el pago a cuenta%',
  'antes de crearla, Contabilidad sabe que la parcial de varias OC no toma lo pagado a cuenta');
reset role;
do $$
declare
  v_err text;
  v_x   record;
  v_n   numeric;
begin
  -- Con la OC pagada a cuenta, la factura parcial de varias OC no se registra.
  begin
    begin
      perform pg_temp.registrar_comun();
      raise exception 'FALLA: la factura parcial de varias OC se registró con una OC pagada a cuenta';
    exception when check_violation then
      get stacked diagnostics v_err = message_text;
      if v_err not like '%F001-586 (también de la OC-%) va como parcial%anule el pago a cuenta%' then
        raise exception 'FALLA: la factura parcial de varias OC cayó por otra cosa: %', v_err;
      end if;
    end;
    raise notice '  ok · la factura parcial de varias OC no se registra si alguna se pagó a cuenta';
    raise exception 'deshacer' using errcode = 'ZZ582';
  exception when sqlstate 'ZZ582' then null;
  end;
  -- Lo que pasa cuando Logística anexa a la OC pagada a cuenta la factura de
  -- otra OC (y la factura registrada sin OC, o con el total de dos OC para una)
  -- queda para la entrega propia de la regla 24: en esta, la regla frena.
  -- La parcial que ya tomó lo pagado a cuenta se anexa a otra OC sin que nada se mueva.
  begin
    perform pg_temp.registrar_comun(array['oc24']);
    select coalesce(sum(monto), 0) into v_n from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24c') and anulado_en is null;
    perform set_config('prueba.tomo', v_n::text, true);
    perform pg_temp.anexar_comun('oc24b');
    if public.factura_parcial_comun(pg_temp.id('oc24')) is not null
       or (select coalesce(sum(monto), 0) from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24c') and anulado_en is null)
          <> current_setting('prueba.tomo')::numeric
       or current_setting('prueba.tomo')::numeric <= 0 then
      raise exception 'FALLA: el anexo a otra OC cambió lo que la parcial tomó de lo pagado a cuenta';
    end if;
    raise notice '  ok · y la parcial que ya tomó lo pagado a cuenta se anexa a otra OC sin moverlo';
    raise exception 'deshacer' using errcode = 'ZZ582';
  exception when sqlstate 'ZZ582' then null;
  end;
  -- Y al revés: registrada sin pagos a cuenta, ya no se paga a cuenta ninguna de sus OC.
  begin
    perform pg_temp.como('tesoreria');
    execute 'set local role authenticated';
    for v_x in select id from public.pagos_orden_compra where orden_compra_id = pg_temp.id('oc24') and anulado_en is null loop
      perform public.anular_pago_compra(v_x.id, 'Ensayo de la factura de varias OC');
    end loop;
    execute 'reset role';
    perform pg_temp.registrar_comun();
    perform pg_temp.como('tesoreria');
    execute 'set local role authenticated';
    select factura_comun, factura_comun_id, por_pagar into v_x from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24b');
    if v_x.factura_comun not like 'F001-586 (también de la %' or v_x.factura_comun_id is distinct from pg_temp.id('f24c') then
      raise exception 'FALLA: la fila de Tesorería no dice la factura parcial de varias OC: %', row_to_json(v_x);
    end if;
    perform public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24b'), 'El proveedor pide adelanto');
    begin
      perform pg_temp.pagar('p8', 'oc24b', 50);
      raise exception 'FALLA: se pagó a cuenta una OC con factura parcial de varias OC';
    exception when check_violation then
      get stacked diagnostics v_err = message_text;
      if v_err not like '%no se puede repartir entre las OC%' then
        raise exception 'FALLA: el pago a cuenta cayó por otra cosa: %', v_err;
      end if;
    end;
    raise notice '  ok · y con ella registrada, Tesorería no paga a cuenta sus OC: se pagan por sus facturas';
    raise exception 'deshacer' using errcode = 'ZZ582';
  exception when sqlstate 'ZZ582' then null;
  end;
end $$;
select test.afirmar(not exists (select 1 from public.adquisiciones where id = pg_temp.id('f24c'))
                    and not exists (select 1 from public.pagos_orden_compra where id in (pg_temp.id('p7'), pg_temp.id('p8')))
                    and not exists (select 1 from public.documentos_compra_material where id = pg_temp.id('d24a')),
  'el ensayo de la factura de dos OC no deja nada');
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_compra(pg_temp.id('p6'), 'Se registró para probar el pago del resto');
reset role;
select pg_temp.como('contabilidad');
insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago)
select pg_temp.id('f24'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-582', current_setting('prueba.hoy')::date,
       current_setting('prueba.hoy')::date, 'PEN', current_setting('prueba.total24')::numeric - 100, 'CONTADO'
  from public.proveedores p where p.id = pg_temp.id('proveedor');
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id('f24') || '/comprobante.pdf', pg_temp.id('contabilidad'),
        pg_temp.id('contabilidad')::text, jsonb_build_object('mimetype', 'application/pdf', 'size', 2048));
set local role authenticated;
insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id) values (pg_temp.id('f24'), pg_temp.id('oc24'));
update public.adquisiciones set estado = 'REGISTRADA', ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf'
 where id = pg_temp.id('f24');
reset role;
select test.afirmar(
  (select count(*) = 1 and sum(monto) = 50 and bool_and(pago_orden_compra_id = pg_temp.id('p2') and referencia like 'Pago a cuenta de la %')
     from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24') and anulado_en is null)
  and (select sum(monto) = 100 from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24p') and anulado_en is null),
  'la factura que completa la OC toma los S/ 50 que quedaban a cuenta, sin mover la caja otra vez');
select test.afirmar(
  not exists (select 1 from public.movimientos_caja m join public.pagos_adquisicion a on a.id = m.origen_id
               where a.adquisicion_id in (pg_temp.id('f24'), pg_temp.id('f24p'))),
  'el dinero salió una vez, con el pago a cuenta');
select test.afirmar((select estado = 'CERRADO' from pg_temp.pendiente('FACTURA_REGISTRADA_PARA_PAGAR', 'oc24')),
  'con la OC facturada entera se cierra el pendiente de Contabilidad');
-- Corregir la factura tampoco abre el doble pago: la conciliación del final lo mira.
select pg_temp.como('contabilidad');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'justificantes-correccion', pg_temp.id('f24') || '/' || pg_temp.id(x) || '.pdf', pg_temp.id('contabilidad')::text,
       '{"mimetype": "application/pdf", "size": 3072}'::jsonb
  from unnest(array['c24a', 'c24b']) x;
select test.debe_fallar(format($q$ select public.corregir_factura_compra(%L, %L, 'La factura es en dólares: se leyó mal la moneda',
                                                                         %L, 'factura.pdf', '{"moneda": "USD"}'::jsonb) $q$,
                               pg_temp.id('c24a'), pg_temp.id('f24'), pg_temp.id('f24') || '/' || pg_temp.id('c24a') || '.pdf'),
  'la corrección a otra moneda no deja suelto lo pagado a cuenta', 'F001-582 va en dólares');
select test.debe_fallar(format($q$ select public.corregir_factura_compra(%L, %L, 'El total de la factura se leyó mal',
                                                                         %L, 'factura.pdf', '{"total": 20}'::jsonb) $q$,
                               pg_temp.id('c24b'), pg_temp.id('f24'), pg_temp.id('f24') || '/' || pg_temp.id('c24b') || '.pdf'),
  'ni la que baja la factura por debajo de lo pagado, con la OC ya facturada entera', 'no va por menos de lo pagado');
reset role;
select test.afirmar(
  (select moneda = 'PEN' and total = current_setting('prueba.total24')::numeric - 100 from public.adquisiciones where id = pg_temp.id('f24'))
  and (select sum(monto) = 50 from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24') and anulado_en is null),
  'y la factura queda como estaba, con lo pagado a cuenta tomado');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.compras_con_factura_sin_registrar() where id = pg_temp.id('oc24')),
  'y la OC sale de la lista: lo que falte se paga por la factura');
select test.debe_fallar($$ select pg_temp.pagar('p3', 'oc24', 10) $$,
  'ya no se paga otra vez directo', 'ya registró el comprobante');
select public.anular_pago_compra(pg_temp.id('p2'), 'El banco devolvió la transferencia');
reset role;
select test.afirmar(
  not exists (select 1 from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24') and anulado_en is null)
  and (select sum(monto) = 100 from public.pagos_adquisicion where adquisicion_id = pg_temp.id('f24p') and anulado_en is null),
  'anular un pago a cuenta lo suelta de la factura: vuelve a deberse');

-- 3.3 Vuelve a «Frena».
select pg_temp.regla('FACTURA_REGISTRADA_PARA_PAGAR', 'FRENA', 'Check 582: la OC con factura vuelve a esperar a Contabilidad.');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24b'), 'El proveedor pide adelanto') $$,
  'en «Frena» no se sigue con un motivo', 'todavía no se puede seguir');
select test.debe_fallar($$ select pg_temp.pagar('p4', 'oc24b', 50) $$,
  'y la OC con factura se paga por la factura, como antes', 'va con factura');
reset role;
select pg_temp.regla('FACTURA_REGISTRADA_PARA_PAGAR', 'AVISA', 'Check 582: vuelve a avisar.');

-- 3.4 Si el pago a cuenta se anula, Contabilidad ya no tiene nada que descontar;
-- si se anula la OC, nada que registrar.
select pg_temp.como('tesoreria');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24b'),
  'El proveedor pide la mitad por adelantado');
select test.afirmar(pg_temp.pagar('p5', 'oc24b', 50) = pg_temp.id('p5'), 'Tesorería paga a cuenta la otra OC');
reset role;
select test.afirmar((select estado = 'ABIERTO' from pg_temp.pendiente('FACTURA_REGISTRADA_PARA_PAGAR', 'oc24b'))
                    and pg_temp.avisos('contabilidad', 'oc24b') = 1,
  'con su pendiente para Contabilidad');
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.anular_orden_compra(pg_temp.id('oc24b'), 'El servicio de corte se hará en la planta') $$,
  'la OC pagada a cuenta no se anula: el motivo dice cómo se libera, sin devolución', 'Tesorería anula ese pago a cuenta');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_compra(pg_temp.id('p5'), 'La transferencia salió a otra cuenta');
reset role;
select test.afirmar(
  (select estado = 'CERRADO' from pg_temp.pendiente('FACTURA_REGISTRADA_PARA_PAGAR', 'oc24b'))
  and not exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('contabilidad') and n.leida_en is null
                   and n.origen_tabla = 'pendientes_entre_areas'
                   and n.origen_id in (select e.id from public.pendientes_entre_areas e where e.documento_id = pg_temp.id('oc24b'))),
  'anulado el único pago a cuenta, el pendiente de Contabilidad se cierra y su aviso queda leído');
select pg_temp.como('tesoreria');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc24b'),
  'El proveedor vuelve a pedir el adelanto');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc24b'), 'El servicio de corte se hará en la planta');
reset role;
select test.afirmar(
  (select count(*) filter (where estado = 'SIN_USAR') = 1 and count(*) filter (where estado in ('AUTORIZADO', 'ABIERTO')) = 0
     from public.pendientes_entre_areas where regla_codigo = 'FACTURA_REGISTRADA_PARA_PAGAR' and documento_id = pg_temp.id('oc24b')),
  'la OC anulada suelta el motivo que Tesorería no llegó a usar');

-- ============================================ 4. Regla 28: Gerencia aprueba la OS sin la cuenta
insert into public.ordenes_servicio (id, numero, proveedor_id, proveedor, codigo_interno, descripcion, moneda, monto,
                                     aprobacion, estado, creado_por)
select pg_temp.id(x), 'OS-QA-' || x, pg_temp.id('prov_os'), 'SERVICIOS DE PRUEBA 582', 'QA-582', 'Arenado de la tolva de prueba',
       'PEN', 1000, 'POR_APROBAR', 'EMITIDA', pg_temp.id('comprador')
  from unnest(array['os28', 'os28b']) x;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.aprobar_orden_servicio(pg_temp.id('os28')) $$,
  'sin motivo, la OS sin cuenta espera a Logística', 'no tiene una cuenta bancaria');
select public.entre_areas_seguir('CUENTA_BANCARIA_PARA_APROBAR', 'ORDEN_SERVICIO', pg_temp.id('os28'),
  'El arenado no puede esperar; la cuenta llega esta semana');
select test.afirmar(public.aprobar_orden_servicio(pg_temp.id('os28')) = pg_temp.id('os28'), 'con su motivo, Gerencia aprueba');
reset role;
select test.afirmar(
  (select estado = 'ABIERTO' and avanzo_por = pg_temp.id('gerente') from pg_temp.pendiente('CUENTA_BANCARIA_PARA_APROBAR', 'os28'))
  and pg_temp.avisos('comprador', 'os28') = 1,
  'a Logística le queda registrar la cuenta, con su aviso');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar_servicio('ps1', 'os28') $$,
  'la cuenta se pide al pagar', 'no se puede pagar todavía');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda)
values (pg_temp.id('prov_os'), 'Banco de la Nación', '00-000-582582', 'SERVICIOS DE PRUEBA 582', 'PEN');
reset role;
select test.afirmar((select estado = 'ABIERTO' from pg_temp.pendiente('CUENTA_BANCARIA_PARA_APROBAR', 'os28')),
  'la cuenta de detracciones no es la del pago: el pendiente sigue');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.pagar_servicio('ps1', 'os28') $$,
  'y el pago lo dice', 'solo para la detracción');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular, moneda)
values (pg_temp.id('prov_os'), 'BCP', '191-0000582-0-58', 'SERVICIOS DE PRUEBA 582', 'PEN');
reset role;
select test.afirmar((select estado = 'CERRADO' from pg_temp.pendiente('CUENTA_BANCARIA_PARA_APROBAR', 'os28')),
  'con la cuenta registrada se cierra el pendiente de Logística');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(pg_temp.pagar_servicio('ps1', 'os28') = pg_temp.id('ps1'), 'y Tesorería paga la OS');
reset role;

-- 4.2 Vuelve a «Frena»: la OS sin cuenta no se aprueba.
update public.proveedor_cuentas set activo = false where proveedor_id = pg_temp.id('prov_os');
select pg_temp.regla('CUENTA_BANCARIA_PARA_APROBAR', 'FRENA', 'Check 582: Gerencia vuelve a esperar la cuenta.');
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('CUENTA_BANCARIA_PARA_APROBAR', 'ORDEN_SERVICIO', pg_temp.id('os28b'), 'Es urgente para la tolva') $$,
  'en «Frena» no se sigue con un motivo', 'todavía no se puede seguir');
select test.debe_fallar($$ select public.aprobar_orden_servicio(pg_temp.id('os28b')) $$,
  'y la OS sin cuenta espera, como antes', 'no tiene una cuenta bancaria');
reset role;
select pg_temp.regla('CUENTA_BANCARIA_PARA_APROBAR', 'AVISA', 'Check 582: vuelve a avisar.');

-- 4.3 La OS anulada ya no espera la cuenta de su proveedor.
select pg_temp.como('gerente');
set local role authenticated;
select public.entre_areas_seguir('CUENTA_BANCARIA_PARA_APROBAR', 'ORDEN_SERVICIO', pg_temp.id('os28b'),
  'El trabajo empieza el lunes; la cuenta llega antes');
select test.afirmar(public.aprobar_orden_servicio(pg_temp.id('os28b')) = pg_temp.id('os28b'), 'Gerencia aprueba la segunda OS');
reset role;
select test.afirmar((select estado = 'ABIERTO' from pg_temp.pendiente('CUENTA_BANCARIA_PARA_APROBAR', 'os28b')),
  'y a Logística le queda la cuenta');
select pg_temp.como('comprador');
set local role authenticated;
select public.avanzar_orden_servicio(pg_temp.id('os28b'), 'ANULADA', 'El proveedor no puede hacer el trabajo');
reset role;
select test.afirmar((select estado = 'CERRADO' from pg_temp.pendiente('CUENTA_BANCARIA_PARA_APROBAR', 'os28b')),
  'anulada la OS, la cuenta de su proveedor ya no se debe: el pendiente se cierra');

rollback;
