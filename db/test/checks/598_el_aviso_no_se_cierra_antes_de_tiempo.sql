-- El aviso no se cierra antes de tiempo (migración 20270115500000; auditoría de
-- funcionamiento del 2026-12-23). Estas reglas daban por leído un aviso
-- que todavía pedía algo, o que esa persona no había leído:
--   1. la OC con una factura parcial pagada sigue por pagar: falta la siguiente;
--   2. con dos devoluciones, la nota de crédito de una no cierra el aviso de la otra;
--   3. con dos devoluciones de una OC con boleta, S/ 5 de vuelta no son los S/ 50;
--   4. la avería cerrada puede volver: el riesgo para las personas lo lee SSOMA, y
--      al jefe del área le espera hasta que quien la reportó confirme;
--   5. «Código nuevo» del taller espera a que cada área lo lea, y el de Diseño, a
--      que estén el plano y la lista de materiales;
--   6. el insumo no autorizado sigue mientras no se corrija, aunque otro del
--      mismo RQ se sustente después y espere su visto; y si Diseño amplía el
--      metrado a lo que pide, ni él ni el que espera su visto piden ya nada, hasta
--      que el metrado vuelva a lo de antes;
--   7. lo que se deshace vuelve a avisar en la revisión diaria: la venta de un
--      activo o la póliza nueva que se anulan, el plazo de un trámite que vuelve a
--      su fecha, el trámite concluido que se reabre, la renovación que se anula y
--      el pago de un tributo que se anula.
-- Y si revisar los avisos falla, lo que la persona guardaba se guarda igual.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'SUPERVISOR:MTZ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE',
                           'CONDUCTOR:LOG', 'CONTABILIDAD:CON', 'TESORERIA:TES', 'MANTENIMIENTO:MNT', 'SSOMA:SSO', 'DISENO:DIS',
                           'ADMINISTRACION:ADM', 'VENDEDOR:GCO', 'TRAMITADOR:ADM', 'REQUERIMIENTOS:REQ:requerimientos2'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.598@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 598', lower(replace(v, ':', '.')) || '.598@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || coalesce(nullif(split_part(v, ':', 3), ''), lower(split_part(v, ':', 1))), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 598') = 15,
    'se crearon las quince cuentas del check, cada una con su puesto');
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.hoy', (now() at time zone 'America/Lima')::date::text, true);
  foreach v in array array['rq', 'oc', 'ing', 'dev1', 'dev2', 'f1', 'f2', 'nc1', 'nc2', 'pago', 'pago2', 'rqb', 'ocb', 'ingb', 'dev1b', 'dev2b',
                           'pagob', 'reem1', 'reem2', 'av', 'av2', 'activo', 'soat', 'soat2', 'venta', 'final1', 'final2', 'ren1', 'ren2', 'trb', 'trr', 'trr2', 'pagot', 'tr', 'rqm', 'cli', 'ot', 'plano', 'rev', 'et1', 'et2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
-- El archivo que sube quien registra, como lo deja Storage.
create or replace function pg_temp.archivo(p_carpeta text, p_id text, p_quien text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_carpeta) || '/' || pg_temp.id(p_id) || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('notas-credito', v_ruta, pg_temp.id(p_quien), pg_temp.id(p_quien)::text, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

-- Armazón, como dueño: los materiales, una unidad, un equipo y un proveedor.
do $$
declare
  v_cat uuid := (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1);
  v_um  uuid := (select id from public.unidades_medida where codigo = 'UND');
  v_m uuid;
begin
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK598-1', 'Disco de corte de prueba 598', v_cat, v_um) returning id into v_m;
  perform set_config('prueba.m1', v_m::text, true);
  -- Dos de materia prima: lo que se mide contra el metrado del código.
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK598-2', 'Plancha de prueba 598', (select id from public.categorias_material where activo and almacen = 'MATERIA_PRIMA' order by codigo limit 1), v_um)
  returning id into v_m;
  perform set_config('prueba.m2', v_m::text, true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK598-3', 'Perfil de prueba 598', (select id from public.categorias_material where activo and almacen = 'MATERIA_PRIMA' order by codigo limit 1), v_um)
  returning id into v_m;
  perform set_config('prueba.m3', v_m::text, true);
  insert into public.equipos (codigo, descripcion, categoria_id, area_id, ubicacion, estado)
  select 'AM-04-98', 'Amoladora de prueba 598', c.id, pg_temp.id('area_mtz'), 'Nave 2', 'OPERATIVO'
    from public.equipo_categorias c where c.prefijo = 'AM-04' returning id into v_m;
  perform set_config('prueba.equipo', v_m::text, true);
  update public.areas set jefe_id = pg_temp.id('supervisor') where codigo = 'MTZ';
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  values ('CHK-598', 'CAMION', 'Volvo', 'CHK598_A', true);
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 598 S.A.C.'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(598000, 598200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores p where p.numero_documento = x.r)
   order by r limit 1;
  perform set_config('prueba.proveedor', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 598 S.A.C.'), true);
  perform set_config('prueba.ruc', (select numero_documento from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 598 S.A.C.'), true);
end $$;

-- Cuántos avisos de esa cuenta sobre ese documento siguen sin leer, y cuántos le llegaron.
create or replace function pg_temp.sin_leer(p_quien text, p_de text, p_titulo text) returns int language sql volatile as $$
  select count(*)::int from public.notificaciones
   where usuario_id = pg_temp.id(p_quien) and origen_id = pg_temp.id(p_de) and titulo like p_titulo || '%' and leida_en is null;
$$;
create or replace function pg_temp.quedan(p_quien text, p_de text, p_titulo text, p_n int, p_cuando text) returns void language plpgsql as $$
declare
  v_n int := pg_temp.sin_leer(p_quien, p_de, p_titulo);
  v_llegaron int := (select count(*) from public.notificaciones
                      where usuario_id = pg_temp.id(p_quien) and origen_id = pg_temp.id(p_de) and titulo like p_titulo || '%');
begin
  perform test.afirmar(v_llegaron > 0 and v_n = p_n,
    format('%s: a %s le quedan %s «%s…» sin leer (tiene %s de %s)', p_cuando, p_quien, p_n, p_titulo, v_n, v_llegaron));
end $$;
-- El aviso que ya manda el sistema, puesto a mano: aquí se prueba cuándo se cierra.
create or replace function pg_temp.poner(p_quien text, p_tabla text, p_de text, p_titulo text) returns void language sql volatile as $$
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  values (pg_temp.id(p_quien), p_titulo, 'Prueba 598', '/', p_tabla, pg_temp.id(p_de));
$$;
create or replace function pg_temp.subir(p_bucket text, p_ruta text) returns text language sql volatile as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, p_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}') returning name;
$$;
select set_config('prueba.caja', test.crear_caja('PEN')::text, true);

-- Un pedido de 10 discos a S/ 10, comprado, recogido y recibido en almacén.
create or replace function pg_temp.comprar_y_recibir(p_rq text, p_oc text, p_ing text, p_con_factura boolean) returns void language plpgsql as $$
declare v_linea text;
begin
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('area_mtz'), 'CHK598_A', 'Discos para la prueba 598', null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.m1'), 'cantidad', 10)));
  perform pg_temp.como('almacenero');
  perform public.rq_revisar_stock(pg_temp.id(p_rq), '[{"item": 1, "en_stock": 0}]'::jsonb, null);
  reset role;
  v_linea := (select l.id::text from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id(p_rq));
  perform pg_temp.como('comprador');
  set local role authenticated;
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.m1'), 'cantidad', 10, 'precio', 10, 'insumos', jsonb_build_array(v_linea))),
    pg_temp.id('proveedor'), 'COT-598-' || p_oc, null, 'CONTADO', 0, 'PEN', p_con_factura);
  reset role;
  set constraints all immediate;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.aprobar_compra(pg_temp.id(p_oc));
  perform pg_temp.como('comprador');
  perform public.mandar_compra_a_recojo(pg_temp.id(p_oc));
  perform public.programar_recojo(pg_temp.id(p_oc), 25, null);
  reset role;
  -- Los dos con que la 20270105100000 le dice al conductor que Gerencia ya aprobó.
  perform pg_temp.poner('conductor', 'ordenes_compra_materiales', p_oc, 'Ya puedes recoger la OC de la prueba 598');
  perform pg_temp.como('conductor');
  set local role authenticated;
  perform public.marcar_compra_en_recojo(pg_temp.id(p_oc));
  perform public.marcar_compra_recogida(pg_temp.id(p_oc));
  reset role;
  perform pg_temp.quedan('conductor', p_oc, 'Ya puedes recoger', 0, 'recogida');
  perform pg_temp.poner('conductor', 'ordenes_compra_materiales', p_oc, 'Ya puedes dejar la OC de la prueba 598');
  perform public.cerrar_avisos_cumplidos('ordenes_compra_materiales', pg_temp.id(p_oc));
  perform pg_temp.quedan('conductor', p_oc, 'Ya puedes dejar', 1, 'recogida y sin dejar');
  set local role authenticated;
  perform public.marcar_compra_dejada_almacen(pg_temp.id(p_oc));
  reset role;
  perform pg_temp.quedan('conductor', p_oc, 'Ya puedes dejar', 0, 'dejada en Almacén');
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.validar_ingresos_compra(pg_temp.id(p_oc),
    (select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', pg_temp.id(p_ing), 'cantidad', 10))
       from public.ingresos_pendientes_almacen i where i.orden_compra_id = pg_temp.id(p_oc)), null);
  reset role;
end $$;

-- 1. La factura parcial pagada no paga la OC ----------------------------------------------------
select pg_temp.comprar_y_recibir('rq', 'oc', 'ing', true);
select pg_temp.poner('tesoreria', 'ordenes_compra_materiales', 'oc', 'Falta pagar: la OC de la prueba 598');
create or replace function pg_temp.factura(p_id text, p_numero text, p_total numeric, p_parcial boolean) returns void language plpgsql as $$
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                    condicion_pago, orden_compra_id)
  values (pg_temp.id(p_id), 'FACTURA_COMPRA', 'PROVEEDOR DE PRUEBA 598 S.A.C.', current_setting('prueba.ruc'), p_numero,
          current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date, 'PEN', p_total, 'CONTADO', pg_temp.id('oc'));
  update public.adquisiciones_ordenes_compra set parcial = p_parcial where adquisicion_id = pg_temp.id(p_id);
  perform pg_temp.subir('comprobantes-financieros', 'adquisiciones/' || pg_temp.id(p_id) || '/comprobante.pdf');
  update public.adquisiciones set ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf', estado = 'REGISTRADA' where id = pg_temp.id(p_id);
  reset role;
end $$;
create or replace function pg_temp.pagar(p_pago text, p_factura text, p_monto numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_factura(pg_temp.id(p_pago), pg_temp.id(p_factura), current_setting('prueba.hoy')::date, p_monto, 'OP-' || p_pago,
    pg_temp.subir('pagos-facturas', pg_temp.id(p_factura) || '/' || pg_temp.id(p_pago) || '.pdf'), current_setting('prueba.caja')::uuid, null);
  reset role;
end $$;
select pg_temp.factura('f1', 'F001-5981', 70.80, true);
select pg_temp.pagar('pago', 'f1', 70.80);
select pg_temp.quedan('tesoreria', 'oc', 'Falta pagar', 1, 'pagada la factura parcial de S/ 70.80 de S/ 118');
select pg_temp.factura('f2', 'F001-5982', 47.20, true);
select pg_temp.quedan('tesoreria', 'oc', 'Falta pagar', 1, 'registrada la segunda');
select pg_temp.pagar('pago2', 'f2', 47.20);
select pg_temp.quedan('tesoreria', 'oc', 'Falta pagar', 0, 'pagada la OC entera');

-- 2. Dos devoluciones, una nota de crédito --------------------------------------------------------
select pg_temp.como('almacenero');
set local role authenticated;
select public.devolver_al_proveedor(pg_temp.id('dev1'), pg_temp.id('ing'), 2, 'GR-598-1', 'Dos discos llegaron partidos', false);
select public.devolver_al_proveedor(pg_temp.id('dev2'), pg_temp.id('ing'), 3, 'GR-598-2', 'Tres discos sin etiqueta', false);
reset role;
select pg_temp.quedan('contabilidad', 'oc', 'Espera la nota de crédito', 2, 'tras dos devoluciones');
select pg_temp.archivo('f1', 'nc1', 'contabilidad'), pg_temp.archivo('f2', 'nc2', 'contabilidad');
select pg_temp.como('contabilidad');
set local role authenticated;
select public.registrar_nota_credito(pg_temp.id('nc1'), pg_temp.id('f1'), 'FC01-5981', current_setting('prueba.hoy')::date, 23.60,
  'DEVOLUCION', pg_temp.id('dev1'), 'Dos discos partidos devueltos', pg_temp.id('f1') || '/' || pg_temp.id('nc1') || '.pdf');
reset role;
select test.afirmar(pg_temp.sin_leer('contabilidad', 'oc', 'Espera la nota de crédito') > 0, 'con la nota de una, la otra devolución sigue esperando la suya');
select pg_temp.como('contabilidad');
set local role authenticated;
select public.registrar_nota_credito(pg_temp.id('nc2'), pg_temp.id('f2'), 'FC01-5982', current_setting('prueba.hoy')::date, 35.40,
  'DEVOLUCION', pg_temp.id('dev2'), 'Tres discos sin etiqueta devueltos', pg_temp.id('f2') || '/' || pg_temp.id('nc2') || '.pdf');
reset role;
select pg_temp.quedan('contabilidad', 'oc', 'Espera la nota de crédito', 0, 'con las dos notas');

-- 3. Dos devoluciones de una OC con boleta, y el dinero de vuelta ----------------------------------
select pg_temp.comprar_y_recibir('rqb', 'ocb', 'ingb', false);
select pg_temp.como('tesoreria');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('pagob'), pg_temp.id('ocb'), current_setting('prueba.hoy')::date, 100, true, 'OP-598', 'B001-598',
  pg_temp.subir('pagos-compras', pg_temp.id('ocb') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.devolver_al_proveedor(pg_temp.id('dev1b'), pg_temp.id('ingb'), 2, 'GR-598-3', 'Dos discos llegaron partidos', false);
select public.devolver_al_proveedor(pg_temp.id('dev2b'), pg_temp.id('ingb'), 3, 'GR-598-4', 'Tres discos sin etiqueta', false);
reset role;
select pg_temp.quedan('tesoreria', 'ocb', 'Pide el reembolso', 2, 'tras devolver S/ 20 y S/ 30');
create or replace function pg_temp.reembolso(p_id text, p_monto numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_devolucion_compra(pg_temp.id(p_id), pg_temp.id('ocb'), current_setting('prueba.hoy')::date, p_monto, 'DEV-' || p_id,
    pg_temp.subir('pagos-compras', pg_temp.id('ocb') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null, true);
  reset role;
end $$;
select pg_temp.reembolso('reem1', 5);
select pg_temp.quedan('tesoreria', 'ocb', 'Pide el reembolso', 2, 'el proveedor devolvió S/ 5 de S/ 50');
select pg_temp.reembolso('reem2', 45);
select pg_temp.quedan('tesoreria', 'ocb', 'Pide el reembolso', 0, 'el proveedor devolvió los S/ 50');

-- 4. La avería con riesgo que vuelve -----------------------------------------------------------------
select pg_temp.como('vendedor');
set local role authenticated;
select * from public.averias_reportar(pg_temp.id('av'), pg_temp.id('equipo'), 'AVERIA', true, true, 'El cable pelado da corriente.', '[]'::jsonb);
reset role;
select pg_temp.quedan('ssoma', 'av', 'Riesgo para las personas', 1, 'reportada');
select pg_temp.quedan('supervisor', 'av', 'Avería AV-', 1, 'reportada');
select pg_temp.como('mantenimiento');
set local role authenticated;
select public.averias_atender(pg_temp.id('av'), 'Se cambia el cable.');
select public.averias_cerrar(pg_temp.id('av'), 'Se cambió el cable y se probó.', 1);
reset role;
select pg_temp.quedan('mantenimiento', 'av', 'Avería AV-', 0, 'cerrada por Mantenimiento');
select pg_temp.quedan('ssoma', 'av', 'Riesgo para las personas', 1, 'cerrada por Mantenimiento');
select pg_temp.quedan('supervisor', 'av', 'Avería AV-', 1, 'cerrada por Mantenimiento');
select pg_temp.como('vendedor');
set local role authenticated;
select * from public.averias_confirmar(pg_temp.id('av'), false, 'Sigue dando corriente al tocarla.');
reset role;
select pg_temp.quedan('mantenimiento', 'av', 'No quedó bien', 1, 'devuelta a Mantenimiento');
select pg_temp.quedan('supervisor', 'av', 'Avería AV-', 1, 'devuelta a Mantenimiento');
select pg_temp.como('mantenimiento');
set local role authenticated;
select public.averias_cerrar(pg_temp.id('av'), 'Se cambió la carcasa y se midió.', 1);
reset role;
select pg_temp.quedan('mantenimiento', 'av', 'No quedó bien', 0, 'cerrada otra vez');
select pg_temp.como('vendedor');
set local role authenticated;
select * from public.averias_confirmar(pg_temp.id('av'), true, null);
reset role;
select pg_temp.quedan('supervisor', 'av', 'Avería AV-', 0, 'confirmada por quien la reportó');
select pg_temp.quedan('ssoma', 'av', 'Riesgo para las personas', 1, 'confirmada: el riesgo lo lee SSOMA');
select pg_temp.como('vendedor');
set local role authenticated;
select * from public.averias_reportar(pg_temp.id('av2'), pg_temp.id('equipo'), 'AVERIA', true, true, 'Se reportó dos veces por error.', '[]'::jsonb);
reset role;
select pg_temp.quedan('ssoma', 'av2', 'Riesgo para las personas', 1, 'reportada la segunda');
select pg_temp.como('mantenimiento');
set local role authenticated;
select public.averias_anular(pg_temp.id('av2'), 'Es la misma falla del reporte anterior.');
reset role;
select pg_temp.quedan('ssoma', 'av2', 'Riesgo para las personas', 0, 'anulada: no había tal riesgo');

-- 5. «Código nuevo»: a cada quien, cuando ya no le falta ------------------------------------------------
do $$ begin
  -- La OT entra sin sus disparadores: aquí se prueba cuándo se cierra su aviso.
  set local session_replication_role = replica;
  insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
  values (pg_temp.id('cli'), 'RUC', '20990000598', 'QA AVISOS 598');
  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, unidad_id, tipo_trabajo, prioridad, descripcion, estado)
  select pg_temp.id('ot'), '9598-2026', pg_temp.id('cli'), s.id, (select id from public.unidades where codigo_interno = 'CHK598_A'),
         'FABRICACION', 'NORMAL', 'Furgón de la prueba 598', 'APROBADA'
    from public.sedes s order by s.codigo limit 1;
  set local session_replication_role = origin;
  perform pg_temp.poner('diseno', 'ordenes_trabajo', 'ot', 'Código nuevo con su OT');
  perform pg_temp.poner('diseno', 'ordenes_trabajo', 'ot', 'Orden 9598-2026 aprobada: falta el desglose');
  perform pg_temp.poner('supervisor', 'ordenes_trabajo', 'ot', 'Código nuevo en el taller');
  perform pg_temp.poner('administracion', 'ordenes_trabajo', 'ot', 'Falta una etapa en CHK598_A');
  perform pg_temp.poner('administracion', 'ordenes_trabajo', 'ot', 'La OT 9598-2026 no termina sola');
end $$;
select pg_temp.como('diseno');
set local role authenticated;
select pg_temp.subir('planos-codigo', pg_temp.id('plano') || '/' || pg_temp.id('rev') || '.pdf');
select public.registrar_plano_codigo(pg_temp.id('plano'), pg_temp.id('rev'), 'CHK598_A', '001', 'Estructura de prueba',
  pg_temp.id('area_mtz'), null, 'estructura.pdf', 40);
reset role;
select pg_temp.quedan('diseno', 'ot', 'Orden 9598-2026 aprobada: falta el desglose', 0, 'con el plano');
select pg_temp.quedan('diseno', 'ot', 'Código nuevo con su OT', 1, 'con el plano, sin la lista de materiales');
select pg_temp.quedan('supervisor', 'ot', 'Código nuevo en el taller', 1, 'con el plano de Maestranza');
select pg_temp.como('diseno');
set local role authenticated;
select set_config('prueba.metrado', public.guardar_material_codigo(null, 'CHK598_A', pg_temp.id('m2'), 10, null, 'Metrado de la prueba 598')::text, true);
reset role;
select pg_temp.quedan('diseno', 'ot', 'Código nuevo con su OT', 0, 'con el plano y la lista de materiales');
select pg_temp.quedan('supervisor', 'ot', 'Código nuevo en el taller', 1, 'el taller lo lee cada área');
select pg_temp.quedan('administracion', 'ot', 'Falta una etapa en CHK598_A', 1, 'con la OT sin terminar');
select pg_temp.quedan('administracion', 'ot', 'La OT 9598-2026 no termina sola', 1, 'con la OT sin terminar');

-- 6. El insumo no autorizado -------------------------------------------------------------------------------
-- El insumo no autorizado sigue mientras no se corrija, aunque otro del mismo RQ espere su visto.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rqm'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK598_A', 'Más planchas que las del metrado', null,
  jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.m2'), 'cantidad', 12),
                    jsonb_build_object('material_id', current_setting('prueba.m3'), 'cantidad', 2)));
select public.sustentar_insumos(pg_temp.id('rqm'), '[{"item": 1, "sustento": "Van dos planchas más en el refuerzo"}]');
select pg_temp.como('requerimientos2');
select public.autorizar_insumos(pg_temp.id('rqm'), '{1}', false, 'Falta ver el plano antes de pedirlas');
select pg_temp.como('requerimientos');
select public.sustentar_insumos(pg_temp.id('rqm'), '[{"item": 2, "sustento": "Los perfiles van en la parte trasera"}]');
reset role;
select pg_temp.quedan('requerimientos', 'rqm', 'No autorizado', 1, 'rechazado uno y el otro sustentado después');
select pg_temp.como('requerimientos2');
set local role authenticated;
select public.autorizar_insumos(pg_temp.id('rqm'), '{2}', true, null);
reset role;
select pg_temp.quedan('requerimientos', 'rqm', 'No autorizado', 1, 'autorizado el otro');
-- Todo el check es una transacción: el sustento de antes queda con su hora de antes.
do $$ begin
  set local session_replication_role = replica;
  update public.requerimiento_sustentos s set sustentado_en = now() - interval '1 hour', creado_en = now() - interval '1 hour'
    from public.requerimiento_lineas l where l.id = s.requerimiento_linea_id and l.requerimiento_id = pg_temp.id('rqm');
  set local session_replication_role = origin;
end $$;
select pg_temp.como('requerimientos');
set local role authenticated;
select public.sustentar_insumos(pg_temp.id('rqm'), '[{"item": 1, "sustento": "El plano corregido lleva el refuerzo con dos más"}]');
reset role;
select pg_temp.quedan('requerimientos', 'rqm', 'No autorizado', 0, 'sustentado otra vez');
-- Diseño amplía el metrado: el insumo ya entra, y nadie puede cerrar su visto decidiendo.
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 1, 'con el insumo por autorizar');
savepoint antes_de_ampliar;
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 11, null, 'Metrado de la prueba 598');
reset role;
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 1, 'con 11 en el metrado de los 12 que pide');
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 12, null, 'Metrado de la prueba 598');
reset role;
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 0, 'con el metrado ampliado a lo que pide');
-- Lo había ampliado por error y lo devuelve: vuelve a esperar el visto, y una sola vez.
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 10, null, 'Metrado de la prueba 598');
reset role;
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 1, 'con el metrado devuelto a lo de antes');
-- La persona lo lee, y Diseño baja otra vez el metrado de lo que ya no entraba: no se le reabre.
update public.notificaciones set leida_en = now() where usuario_id = pg_temp.id('requerimientos2') and origen_id = pg_temp.id('rqm');
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 9, null, 'Metrado de la prueba 598');
reset role;
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 0, 'leído, y el insumo sigue igual');
-- Lo mismo si quien pidió baja la cantidad y la vuelve a subir.
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 10, null, 'Metrado de la prueba 598');
reset role;
create or replace function pg_temp.corregir_cantidad(p_cantidad text) returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform public.corregir_requerimiento(v, pg_temp.id('rqm'), 'La cantidad del refuerzo cambió en el plano',
    pg_temp.subir('justificantes-correccion', pg_temp.id('rqm') || '/' || v || '.pdf'), 'justificante.pdf',
    jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('item', 1, 'cantidad', p_cantidad))));
  reset role;
end $$;
select pg_temp.corregir_cantidad('10');
select pg_temp.corregir_cantidad('12');
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 1, 'con la cantidad otra vez arriba');
-- A quien pasó a otro puesto no se le reabre: ya no puede dar el visto.
select pg_temp.corregir_cantidad('10');
set local session_replication_role = replica;
update public.usuarios set rol_id = (select id from public.roles where codigo = 'VENDEDOR'),
       area_id = (select id from public.areas where codigo = 'GCO') where id = pg_temp.id('requerimientos2');
set local session_replication_role = origin;
select pg_temp.corregir_cantidad('12');
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 0, 'con la cantidad arriba, y esa cuenta ahora en Ventas');
rollback to savepoint antes_de_ampliar;
-- El mismo aviso no sale dos veces en una transacción, y todo el check es una: el de antes queda con su hora.
update public.notificaciones set creado_en = now() - interval '1 hour' where origen_id = pg_temp.id('rqm');
select pg_temp.como('requerimientos2');
set local role authenticated;
select public.autorizar_insumos(pg_temp.id('rqm'), '{1}', false, 'Todavía falta ver el plano corregido');
reset role;
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 0, 'decidido');
select pg_temp.quedan('requerimientos', 'rqm', 'No autorizado', 1, 'rechazado otra vez');
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 12, null, 'Metrado de la prueba 598');
reset role;
select pg_temp.quedan('requerimientos', 'rqm', 'No autorizado', 0, 'con el metrado ampliado a lo que pide');
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(pg_temp.id('metrado'), 'CHK598_A', pg_temp.id('m2'), 10, null, 'Metrado de la prueba 598');
reset role;
select pg_temp.quedan('requerimientos', 'rqm', 'No autorizado', 1, 'con el metrado devuelto a lo de antes');
select pg_temp.quedan('requerimientos2', 'rqm', 'Por autorizar', 0, 'el rechazado no espera otro visto');

-- 7. Lo que se deshace vuelve a avisar en la revisión diaria ---------------------------------------------
-- El SOAT vencido de un activo cuya venta se anuló.
create or replace function pg_temp.laborable(d date) returns date language sql as $$
  select min(x)::date from generate_series(d, d + 20, interval '1 day') x where public.es_laborable(x::date);
$$;
select pg_temp.como('administracion');
set local role authenticated;
select public.activos_guardar(pg_temp.id('activo'), true, 'VEHICULO', 'Camioneta', 'TOYOTA', 'HILUX', 2022, null, 'QA5-980', null, null, null, null, null, null, null);
select public.activos_registrar_poliza(pg_temp.id('soat'), pg_temp.id('activo'), 'SOAT', 'rimac', null, current_date - 360, current_date + 5, null, null, null, null);
reset role;
select count(*) from public.revisar_activos(pg_temp.laborable(current_date + 7));
select pg_temp.quedan('administracion', 'soat', 'Venció el SOAT', 1, 'vencido');
select pg_temp.como('administracion');
set local role authenticated;
select public.activos_registrar_transferencia(pg_temp.id('venta'), pg_temp.id('activo'), 'VENTA', current_date, 'Transportes QA SAC', '20990005980', 1000, 'PEN', null, null);
reset role;
select pg_temp.quedan('administracion', 'soat', 'Venció el SOAT', 0, 'vendido');
select pg_temp.como('administracion');
set local role authenticated;
select public.activos_anular_transferencia(pg_temp.id('venta'), 'El comprador se retiró');
reset role;
select count(*) from public.revisar_activos(pg_temp.laborable(current_date + 21));
select pg_temp.quedan('administracion', 'soat', 'Venció el SOAT', 1, 'anulada la venta');
-- Se cargó el nuevo y era el de otra camioneta: al anularlo, rige otra vez el vencido.
select pg_temp.como('administracion');
set local role authenticated;
select public.activos_registrar_poliza(pg_temp.id('soat2'), pg_temp.id('activo'), 'SOAT', 'rimac', null, current_date, current_date + 365, null, null, null, null);
reset role;
select pg_temp.quedan('administracion', 'soat', 'Venció el SOAT', 0, 'cargado el nuevo');
select pg_temp.como('administracion');
set local role authenticated;
select public.activos_anular_poliza(pg_temp.id('soat2'), 'Era el de otra camioneta');
reset role;
select count(*) from public.revisar_activos(pg_temp.laborable(current_date + 28));
select pg_temp.quedan('administracion', 'soat', 'Venció el SOAT', 1, 'anulado el nuevo');
select count(*) from public.revisar_activos(pg_temp.laborable(current_date + 35));
select pg_temp.quedan('administracion', 'soat', 'Venció el SOAT', 1, 'sin que nada cambie, no se repite');

-- El plazo de un trámite que se cambió por error y volvió a su fecha.
create or replace function pg_temp.plazo(p_dias int) returns void language plpgsql as $$
declare v_visto timestamptz := (select actualizado_en from public.tramites where id = pg_temp.id('tr'));
begin
  perform pg_temp.como('tramitador');
  set local role authenticated;
  perform public.tramites_actualizar(pg_temp.id('tr'), 'POR_INICIAR', 'SOAT de la camioneta 598', 'Rímac', null, null,
                                     current_setting('prueba.hoy')::date + p_dias, null, v_visto);
  reset role;
end $$;
select pg_temp.como('tramitador');
set local role authenticated;
select * from public.tramites_registrar(pg_temp.id('tr'), (select id from public.tramite_tipos where nombre = 'SOAT'), null, null,
  'SOAT de la camioneta 598', 'Rímac', null, current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date + 3, null);
reset role;
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date));
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 1, 'a tres días de su plazo');
select pg_temp.plazo(60);
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 0, 'con el plazo cambiado por error');
select pg_temp.plazo(3);
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date));
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 1, 'con su plazo de antes');
-- También si de la fecha equivocada se avisó: queda solo el de la fecha que vale.
select pg_temp.plazo(6);
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date));
select pg_temp.plazo(3);
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 0, 'el de la fecha equivocada ya no está');
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date));
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 1, 'con su plazo otra vez');

-- El trámite que se concluyó con el documento equivocado, y el documento cuya renovación se anula.
create or replace function pg_temp.concluir(p_tramite text, p_archivo text, p_vigente int) returns void language plpgsql as $$
declare v_visto timestamptz := (select actualizado_en from public.tramites where id = pg_temp.id(p_tramite));
begin
  perform pg_temp.como('tramitador');
  set local role authenticated;
  if (select v.estado from public.tramites_visibles(pg_temp.id(p_tramite)) v) = 'POR_INICIAR' then
    perform public.tramites_actualizar(pg_temp.id(p_tramite), 'EN_TRAMITE', 'SOAT de la camioneta 598', 'Rímac', null, current_setting('prueba.hoy')::date,
                                       current_setting('prueba.hoy')::date + 3, null, v_visto);
  end if;
  perform public.tramites_concluir(pg_temp.id(p_archivo), pg_temp.id(p_tramite),
    pg_temp.subir('tramites', pg_temp.id(p_tramite) || '/' || gen_random_uuid() || '.pdf'), 'soat.pdf',
    current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date + p_vigente);
  reset role;
end $$;
select pg_temp.concluir('tr', 'final1', 300);
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 0, 'concluido');
select pg_temp.como('tramitador');
set local role authenticated;
select public.tramites_retirar_archivo(pg_temp.id('final1'), 'Es el documento de otra camioneta');
reset role;
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date));
select pg_temp.quedan('tramitador', 'tr', 'Por vencer', 1, 'reabierto al retirar el documento');
select pg_temp.concluir('tr', 'final2', 5);
create or replace function pg_temp.renovar_y_anular(p_nuevo text) returns void language plpgsql as $$
begin
  perform pg_temp.como('tramitador');
  set local role authenticated;
  perform public.tramites_renovar(pg_temp.id('tr'), pg_temp.id(p_nuevo));
  perform public.tramites_pedir_anulacion(pg_temp.id(p_nuevo), 'La camioneta se va a vender');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.tramites_resolver_anulacion(pg_temp.id(p_nuevo), true, null, (select anulacion_pedida_en from public.tramites where id = pg_temp.id(p_nuevo)));
  reset role;
end $$;
select pg_temp.renovar_y_anular('ren1');
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date + 8));
select pg_temp.quedan('tramitador', 'tr', 'Venció el documento', 1, 'vencido y con su renovación anulada');
select pg_temp.renovar_y_anular('ren2');
select pg_temp.quedan('tramitador', 'tr', 'Venció el documento', 0, 'se abrió otra renovación');
select count(*) from public.revisar_tramites(pg_temp.laborable(current_setting('prueba.hoy')::date + 15));
select pg_temp.quedan('tramitador', 'tr', 'Venció el documento', 1, 'anulada también esa');

-- La orden de tributos cuyo pago se anula, y la rechazada cuya corrección se anula.
create or replace function pg_temp.tributo(p_id text, p_detalle text, p_corrige text) returns void language plpgsql as $$
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform public.tributos_emitir(pg_temp.id(p_id), 'OTRO', p_detalle, (date_trunc('month', current_setting('prueba.hoy')::date) - interval '1 month')::date, 100,
    current_setting('prueba.hoy')::date + 1, null, pg_temp.subir('tributos', pg_temp.id(p_id) || '/' || gen_random_uuid() || '.pdf'),
    case when p_corrige is not null then pg_temp.id(p_corrige) end);
  reset role;
end $$;
select pg_temp.tributo('trb', 'QA 598 PAGO', null);
select pg_temp.tributo('trr', 'QA 598 CORRIGE', null);
select pg_temp.como('gerente');
set local role authenticated;
select public.tributos_decidir(pg_temp.id('trb'), true, null);
select public.tributos_decidir(pg_temp.id('trr'), false, 'El monto no es el de la declaración');
reset role;
select count(*) from public.revisar_tributos(pg_temp.laborable(current_setting('prueba.hoy')::date + 2));
select pg_temp.quedan('tesoreria', 'trb', 'Venció sin pagarse', 1, 'aprobada y vencida');
select pg_temp.quedan('contabilidad', 'trr', 'Venció sin pagarse', 1, 'rechazada y vencida');
select pg_temp.como('tesoreria');
set local role authenticated;
select public.tributos_pagar(pg_temp.id('pagot'), pg_temp.id('trb'), current_setting('prueba.hoy')::date, 'OP-T598',
  pg_temp.subir('tributos', pg_temp.id('trb') || '/' || gen_random_uuid() || '.pdf'), current_setting('prueba.caja')::uuid, null);
reset role;
select pg_temp.tributo('trr2', 'QA 598 CORRIGE', 'trr');
select pg_temp.quedan('tesoreria', 'trb', 'Venció sin pagarse', 0, 'pagada');
select pg_temp.quedan('contabilidad', 'trr', 'Venció sin pagarse', 0, 'vuelta a emitir');
select pg_temp.como('tesoreria');
set local role authenticated;
select public.tributos_anular_pago(pg_temp.id('pagot'), 'La constancia es de otra orden');
select pg_temp.como('contabilidad');
select public.tributos_anular(pg_temp.id('trr2'), 'Se emitió con el mes equivocado');
reset role;
select count(*) from public.revisar_tributos(pg_temp.laborable(current_setting('prueba.hoy')::date + 9));
select pg_temp.quedan('tesoreria', 'trb', 'Venció sin pagarse', 1, 'anulado su pago');
select pg_temp.quedan('contabilidad', 'trr', 'Venció sin pagarse', 1, 'anulada la que la corregía');

-- Dos correcciones de un RQ: cada una dice su motivo, y la segunda no se lleva la primera.
select test.afirmar(public.familia_del_aviso('requerimientos', 'Requerimiento corregido: RQ-1') is null, 'cada corrección se lee');

-- «Falta cerrar la etapa» espera a esa etapa, no a otra del mismo código: cerrada o quitada, ya no pide nada.
do $$ begin
  set local session_replication_role = replica;
  insert into public.codigo_etapas (id, codigo_interno, orden, nombre, area_id, inicio_real, creado_por)
  values (pg_temp.id('et1'), 'CHK598_A', 1, 'Armado', pg_temp.id('area_mtz'), current_date, pg_temp.id('diseno')),
         (pg_temp.id('et2'), 'CHK598_A', 2, 'Pintura', pg_temp.id('area_mtz'), current_date, pg_temp.id('diseno'));
  set local session_replication_role = origin;
  perform pg_temp.poner('supervisor', 'codigo_etapas', 'et1', 'Falta cerrar la etapa Armado de CHK598_A');
  perform pg_temp.poner('supervisor', 'codigo_etapas', 'et2', 'Falta cerrar la etapa Pintura de CHK598_A');
  perform public.cerrar_avisos_cumplidos('codigo_etapas', pg_temp.id('et1'));
  perform public.cerrar_avisos_cumplidos('codigo_etapas', pg_temp.id('et2'));
end $$;
select pg_temp.quedan('supervisor', 'et1', 'Falta cerrar la etapa', 1, 'con la etapa abierta');
update public.codigo_etapas set fin_real = current_date where id = pg_temp.id('et1');
select pg_temp.quedan('supervisor', 'et1', 'Falta cerrar la etapa', 0, 'con la etapa cerrada');
select pg_temp.quedan('supervisor', 'et2', 'Falta cerrar la etapa', 1, 'con la otra etapa todavía abierta');
update public.codigo_etapas set quitada_en = now(), quitada_por = pg_temp.id('diseno') where id = pg_temp.id('et2');
select pg_temp.quedan('supervisor', 'et2', 'Falta cerrar la etapa', 0, 'con la etapa quitada');

-- «Código nuevo en el taller» se va con la unidad ya terminada.
do $$ begin
  set local session_replication_role = replica;
  update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot');
  set local session_replication_role = origin;
end $$;
select public.cerrar_avisos_cumplidos('ordenes_trabajo', pg_temp.id('ot'));
select pg_temp.quedan('supervisor', 'ot', 'Código nuevo en el taller', 0, 'con la OT terminada');
select pg_temp.quedan('administracion', 'ot', 'Falta una etapa en CHK598_A', 0, 'con la OT terminada');
select pg_temp.quedan('administracion', 'ot', 'La OT 9598-2026 no termina sola', 0, 'con la OT terminada');

-- Si revisar los avisos falla, lo que la persona guardaba se guarda igual.
create or replace function public.cerrar_avisos_cumplidos(p_tabla text, p_id uuid) returns integer language plpgsql security definer set search_path to 'public' as $$
begin raise exception 'Falla puesta por el check 598'; end $$;
select pg_temp.como('administracion');
set local role authenticated;
select public.activos_dar_de_baja(pg_temp.id('activo'), 'Se malogró el motor y no se repara');
reset role;
select test.afirmar((select estado <> 'EN_USO' from public.activos where id = pg_temp.id('activo')), 'el activo se dio de baja aunque sus avisos no se pudieron revisar');

rollback;
