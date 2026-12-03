-- Almacén revisa el material que Logística dio de alta (migración 20261203110000):
-- lo corrige, lo confirma o lo une al que ya estaba quien tiene `almacen.recibir`
-- —nunca Logística ni Tesorería—, solo el que Logística dejó por revisar; la unidad no
-- cambia con movimientos ni con pedidos, el nombre y el código sí; no duplica ni repite
-- un código; y avisa a quien hizo cada orden de compra donde está lo corregido.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR', 'ALMACENERO', 'TESORERIA'] loop
    v_id := test.crear_usuario(v, 'Check 541', lower(v) || '.541@prueba.local', v);
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  -- Otro comprador: es quien hizo la orden de compra donde está el material del primero.
  perform set_config('prueba.comprador2', test.crear_usuario('COMPRADOR', 'Check 541 B', 'comprador2.541@prueba.local', 'COMPRADOR')::text, true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material where activo order by codigo limit 1), true);
  perform set_config('prueba.cat2', (select id::text from public.categorias_material where activo order by codigo desc limit 1), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where activo order by codigo limit 1), true);
  perform set_config('prueba.und2', (select id::text from public.unidades_medida where activo order by codigo desc limit 1), true);
  perform set_config('prueba.m1', gen_random_uuid()::text, true);
  perform set_config('prueba.m2', gen_random_uuid()::text, true);
  perform set_config('prueba.m3', gen_random_uuid()::text, true);
  perform set_config('prueba.m4', gen_random_uuid()::text, true);
  perform set_config('prueba.m5', gen_random_uuid()::text, true);
  perform set_config('prueba.m_otro', gen_random_uuid()::text, true);
  perform set_config('prueba.mov', gen_random_uuid()::text, true);
  perform set_config('prueba.oc', gen_random_uuid()::text, true);
  perform set_config('prueba.oc_anulada', gen_random_uuid()::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;

-- Una revisión que tiene que fallar, y por lo que dice el error.
create or replace function pg_temp.revision_falla(p_material text, p_nombre text, p_cat text, p_und text, p_codigo text, p_dice text, p_que text)
returns void language plpgsql as $$
begin
  perform test.debe_fallar(format($q$select * from public.almacen_revisar_material(%L::uuid, %L, %L::uuid, %L::uuid, %L, null)$q$,
    current_setting('prueba.' || p_material), p_nombre, current_setting('prueba.' || p_cat), current_setting('prueba.' || p_und), p_codigo),
    p_que, p_dice);
end $$;

-- El armazón: Logística da de alta cinco materiales.
set local role authenticated;
do $$
begin
  perform pg_temp.como('comprador');
  perform public.logistica_alta_material(current_setting('prueba.m1')::uuid, 'Plancha de prueba 541', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null);
  perform public.logistica_alta_material(current_setting('prueba.m2')::uuid, 'Pintura de prueba 541', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null);
  perform public.logistica_alta_material(current_setting('prueba.m3')::uuid, 'Disco de prueba 541', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null);
  perform public.logistica_alta_material(current_setting('prueba.m4')::uuid, 'Cinta de prueba 541', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null);
  perform public.logistica_alta_material(current_setting('prueba.m5')::uuid, 'Piñas de prueba 541', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null);
end $$;
reset role;

-- Lo que solo existe con datos: un material del catálogo (de Diseño), un movimiento en
-- el almacén del tercero, una orden de compra viva del otro comprador con el primero y
-- el quinto, otra anulada con el cuarto, y un código interno que pide el segundo.
insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
values (current_setting('prueba.m_otro')::uuid, 'MP-TEST-0541', 'Material de Diseño 541',
        current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid);
insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock)
values (current_setting('prueba.mov')::uuid, 'INGRESO', 3, current_setting('prueba.almacenero')::uuid, current_setting('prueba.m3')::uuid, 'SALDO_INICIAL', 'QA-541', 0);
insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, creado_por, numero)
values (current_setting('prueba.oc')::uuid, 'Proveedor 541', 'REF-541', 'DIRECTA', 'Compra directa del check 541', current_setting('prueba.comprador2')::uuid, 'OC-9541-MW');
-- La anulada nace ya anulada: anular una orden pasa por Aprobación de compras, no por un UPDATE.
insert into public.ordenes_compra_materiales (id, proveedor, referencia, origen, motivo, creado_por, numero, aprobacion, anulada_en, anulada_por, motivo_anulacion)
values (current_setting('prueba.oc_anulada')::uuid, 'Proveedor 541', 'REF-541-A', 'DIRECTA', 'Compra directa anulada del check 541', current_setting('prueba.comprador2')::uuid, 'OC-9542-MW',
        'ANULADA', now(), current_setting('prueba.comprador2')::uuid, 'Anulada en el check 541');
insert into public.orden_compra_material_detalles (orden_compra_id, cantidad, material_id)
values (current_setting('prueba.oc')::uuid, 4, current_setting('prueba.m1')::uuid),
       (current_setting('prueba.oc')::uuid, 2, current_setting('prueba.m5')::uuid),
       (current_setting('prueba.oc_anulada')::uuid, 1, current_setting('prueba.m4')::uuid);
insert into public.codigo_materiales (codigo_interno, material_id, cantidad)
values ('CI-541', current_setting('prueba.m2')::uuid, 1);

set local role authenticated;

-- ============================================ 1. La bandeja
do $$
declare r record;
begin
  perform pg_temp.como('almacenero');
  perform test.afirmar((select count(*) from public.materiales_por_revisar() where id in
      (current_setting('prueba.m1')::uuid, current_setting('prueba.m2')::uuid, current_setting('prueba.m3')::uuid)) = 3,
    'la bandeja trae los que Logística dejó por revisar');
  perform test.afirmar(not exists (select 1 from public.materiales_por_revisar() where id = current_setting('prueba.m_otro')::uuid),
    'el material del catálogo de Diseño no entra en la bandeja');
  select * into r from public.materiales_por_revisar() where id = current_setting('prueba.m1')::uuid;
  perform test.afirmar(r.en_ordenes = 1 and not r.con_movimientos and not r.con_pedidos, 'dice que ya está en una orden de compra y que no se ha movido');
  select * into r from public.materiales_por_revisar() where id = current_setting('prueba.m3')::uuid;
  perform test.afirmar(r.con_movimientos, 'dice que el que tiene ingreso ya se movió');
  select * into r from public.materiales_por_revisar() where id = current_setting('prueba.m4')::uuid;
  perform test.afirmar(r.en_ordenes = 0, 'una orden anulada no cuenta como orden donde está');
  select * into r from public.materiales_por_revisar() where id = current_setting('prueba.m2')::uuid;
  perform test.afirmar(r.con_pedidos, 'dice que el que pide un código interno ya lo piden');
end $$;

-- ============================================ 2. Quién entra
do $$
begin
  perform pg_temp.como('comprador');
  perform test.debe_fallar($q$select * from public.materiales_por_revisar()$q$, 'Logística no ve la bandeja', 'permiso');
  perform pg_temp.revision_falla('m1', 'Plancha 541', 'cat', 'und', 'MP-541-A', 'permiso', 'Logística no revisa');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m1'), current_setting('prueba.m_otro')), 'Logística no une', 'permiso');
  perform pg_temp.como('tesoreria');
  perform pg_temp.revision_falla('m1', 'Plancha 541', 'cat', 'und', 'MP-541-A', 'permiso', 'Tesorería no revisa');
end $$;

-- ============================================ 3. Corrige lo que no se ha movido
do $$
declare r record;
begin
  perform pg_temp.como('almacenero');
  select * into r from public.almacen_revisar_material(current_setting('prueba.m1')::uuid, '  Plancha LAC   541 ',
    current_setting('prueba.cat2')::uuid, current_setting('prueba.und2')::uuid, ' mp-541-a ', 'ASTM A36');
  perform test.afirmar(r.material_id = current_setting('prueba.m1')::uuid and r.codigo = 'MP-541-A' and r.descripcion = 'Plancha LAC   541',
    'corrige nombre y código (en mayúsculas y sin espacios)');
  perform test.afirmar(r.en_ordenes = 1 and r.cambio and r.avisados = 2, 'dice que está en una orden de compra, que cambió y a cuántas personas avisó');
  perform test.afirmar((select m.categoria_id = current_setting('prueba.cat2')::uuid and m.unidad_medida_id = current_setting('prueba.und2')::uuid
                               and m.especificacion_tecnica = 'ASTM A36' and not m.revision_almacen_pendiente
                               and m.revisado_por = current_setting('prueba.almacenero')::uuid and m.revisado_en is not null
                               and m.observaciones like '%Antes: Plancha de prueba 541%'
                          from public.materiales m where m.id = current_setting('prueba.m1')::uuid),
    'queda corregido, revisado a nombre de quien lo revisó y con lo de antes anotado');
  perform test.afirmar(not exists (select 1 from public.materiales_por_revisar() where id = current_setting('prueba.m1')::uuid),
    'ya no está en la bandeja');
  -- El mismo envío otra vez: lo mismo, sin error y sin avisar de nuevo.
  select * into r from public.almacen_revisar_material(current_setting('prueba.m1')::uuid, 'Plancha LAC 541',
    current_setting('prueba.cat2')::uuid, current_setting('prueba.und2')::uuid, 'MP-541-A', 'ASTM A36');
  perform test.afirmar(r.material_id = current_setting('prueba.m1')::uuid and r.avisados = 0, 'el mismo envío repetido devuelve lo mismo');
  -- Ya revisado, con otros datos: no se corrige otra vez desde aquí.
  perform pg_temp.revision_falla('m1', 'Otro nombre 541', 'cat', 'und', 'MP-541-A', 'la primera vez que lo enviaste', 'ya revisado con otros datos');
end $$;

-- A las dos personas se les avisa: a quien hizo la orden (otro comprador) y a quien dio de alta el material.
do $$
begin
  perform pg_temp.como('comprador2');
  perform test.afirmar((select count(*) from public.notificaciones n
                         where n.origen_tabla = 'materiales' and n.origen_id = current_setting('prueba.m1')::uuid
                           and n.usuario_id = current_setting('prueba.comprador2')::uuid
                           and n.titulo like 'Almacén corrigió un material%'
                           and n.cuerpo like '%OC-9541-MW%' and n.cuerpo like '%pasó de%') = 1,
    'quien hizo la orden de compra recibe el aviso, con el número de su orden y la unidad de antes y de ahora');
  perform pg_temp.como('comprador');
  perform test.afirmar((select count(*) from public.notificaciones n
                         where n.origen_tabla = 'materiales' and n.origen_id = current_setting('prueba.m1')::uuid
                           and n.usuario_id = current_setting('prueba.comprador')::uuid
                           and n.titulo like 'Almacén corrigió un material%') = 1,
    'quien dio de alta el material también recibe el aviso');
  perform pg_temp.como('almacenero');
  perform test.afirmar(not exists (select 1 from public.notificaciones n
                         where n.origen_tabla = 'materiales' and n.origen_id = current_setting('prueba.m1')::uuid
                           and n.usuario_id = current_setting('prueba.almacenero')::uuid and n.leida_en is null),
    'el aviso de «material nuevo» que Almacén tenía sin leer queda atendido');
end $$;

-- ============================================ 4. Con movimientos o pedidos, la unidad queda; lo demás se corrige
do $$
declare r record;
begin
  perform pg_temp.como('almacenero');
  perform pg_temp.revision_falla('m3', 'Disco de prueba 541', 'cat', 'und2', (select m.codigo from public.materiales m where m.id = current_setting('prueba.m3')::uuid),
    'ya tiene movimientos', 'con movimientos la unidad no cambia');
  perform pg_temp.revision_falla('m2', 'Pintura de prueba 541', 'cat', 'und2', (select m.codigo from public.materiales m where m.id = current_setting('prueba.m2')::uuid),
    'código interno', 'si ya lo piden, la unidad no cambia');
  -- El código y el nombre sí se corrigen con movimientos: es lo que Almacén quería poder hacer.
  select * into r from public.almacen_revisar_material(current_setting('prueba.m3')::uuid, 'Disco de corte 541',
    current_setting('prueba.cat2')::uuid, current_setting('prueba.und')::uuid, 'MP-541-C', 'Con su categoría corregida');
  perform test.afirmar(r.material_id = current_setting('prueba.m3')::uuid and r.codigo = 'MP-541-C' and r.cambio,
    'con movimientos se corrigen el código y el nombre');
  perform test.afirmar((select m.categoria_id = current_setting('prueba.cat2')::uuid and not m.revision_almacen_pendiente and m.unidad_medida_id = current_setting('prueba.und')::uuid
                          from public.materiales m where m.id = current_setting('prueba.m3')::uuid),
    'la categoría cambió, la unidad quedó y está revisado');
end $$;

-- ============================================ 5. Lo que se rechaza
do $$
begin
  perform pg_temp.como('almacenero');
  perform pg_temp.revision_falla('m2', 'material de diseño 541', 'cat', 'und', 'MP-541-B', 'No se duplica', 'un nombre que ya tiene otro en la misma unidad');
  perform pg_temp.revision_falla('m2', 'Pintura de prueba 541', 'cat', 'und', 'mp-test-0541', 'ya lo tiene otro material', 'un código que ya tiene otro');
  perform pg_temp.revision_falla('m2', 'Pintura de prueba 541', 'cat', 'und', 'M P', 'código lleva', 'un código con espacio');
  perform pg_temp.revision_falla('m2', 'ab', 'cat', 'und', 'MP-541-B', 'Escribe cómo se llama', 'un nombre corto');
  perform test.debe_fallar(format($q$select * from public.almacen_revisar_material(%L::uuid, 'Pintura de prueba 541', %L::uuid, %L::uuid, 'MP-541-B', null)$q$,
    current_setting('prueba.m2'), gen_random_uuid(), current_setting('prueba.und')), 'sin categoría', 'Elige la categoría');
  perform test.debe_fallar(format($q$select * from public.almacen_revisar_material(%L::uuid, 'Pintura de prueba 541', %L::uuid, %L::uuid, 'MP-541-B', null)$q$,
    current_setting('prueba.m2'), current_setting('prueba.cat'), gen_random_uuid()), 'sin unidad', 'Elige la unidad');
  -- El material de Diseño no se toca desde aquí: no es de los que Logística dio de alta.
  perform pg_temp.revision_falla('m_otro', 'Material de Diseño 541', 'cat', 'und', 'MP-TEST-0541', 'no es de los que Logística dio de alta', 'un material del catálogo de Diseño');
  perform test.afirmar((select m.descripcion from public.materiales m where m.id = current_setting('prueba.m2')::uuid) = 'Pintura de prueba 541',
    'ninguno de esos intentos tocó el material');
  -- Y tampoco desde la tabla: el catálogo sigue siendo de Diseño.
  update public.materiales set descripcion = 'Cambiado a mano 541' where id = current_setting('prueba.m2')::uuid;
  perform test.afirmar((select m.descripcion from public.materiales m where m.id = current_setting('prueba.m2')::uuid) = 'Pintura de prueba 541',
    'Almacén no corrige el catálogo por la tabla (el UPDATE no toca nada)');
end $$;

-- ============================================ 6. Los códigos de la codificación real llevan Ñ
do $$
declare r record;
begin
  perform pg_temp.como('almacenero');
  select * into r from public.almacen_revisar_material(current_setting('prueba.m4')::uuid, 'Cinta de prueba 541',
    current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, 'ae-et-ac-pñ-00016', null);
  perform test.afirmar(r.codigo = 'AE-ET-AC-PÑ-00016' and r.en_ordenes = 0 and r.avisados = 0,
    'un código con Ñ entra, y sin órdenes vivas no avisa a nadie (una orden anulada no cuenta)');
end $$;

-- ============================================ 7. «Es el mismo que…»
reset role;
update public.materiales set unidad_medida_id = current_setting('prueba.und2')::uuid where id = current_setting('prueba.m_otro')::uuid;
set local role authenticated;
do $$
begin
  perform pg_temp.como('almacenero');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m5'), current_setting('prueba.m_otro')), 'otra unidad no se une', 'otra unidad');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m5'), current_setting('prueba.m5')), 'consigo mismo no se une', 'Elige el material');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m5'), current_setting('prueba.m2')), 'con uno que también está por revisar no se une', 'también está por revisar');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m3'), current_setting('prueba.m_otro')), 'uno ya revisado no se une', 'ya no está por revisar');
end $$;
reset role;
update public.materiales set unidad_medida_id = current_setting('prueba.und')::uuid where id = current_setting('prueba.m_otro')::uuid;
set local role authenticated;
do $$
declare r record;
begin
  perform pg_temp.como('almacenero');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m2'), current_setting('prueba.m_otro')), 'uno que ya piden no se une', 'no se puede unir');
  select * into r from public.almacen_unir_material(current_setting('prueba.m5')::uuid, current_setting('prueba.m_otro')::uuid);
  perform test.afirmar(r.material_id = current_setting('prueba.m_otro')::uuid and r.en_ordenes = 1 and r.avisados = 2,
    'une al que ya estaba y avisa a las dos personas');
  perform test.afirmar((select d.material_id = current_setting('prueba.m_otro')::uuid from public.orden_compra_material_detalles d
                         where d.orden_compra_id = current_setting('prueba.oc')::uuid and d.cantidad = 2),
    'la línea de la orden de compra ahora apunta al material del catálogo');
  perform test.afirmar((select not m.activo and not m.revision_almacen_pendiente and m.observaciones like '%lo unió a «Material de Diseño 541»%'
                          from public.materiales m where m.id = current_setting('prueba.m5')::uuid),
    'el provisional queda dado de baja, con la nota de a cuál se unió, y no se borra');
  perform test.afirmar(not exists (select 1 from public.materiales_por_revisar() where id = current_setting('prueba.m5')::uuid),
    'ya no está en la bandeja');
  perform test.debe_fallar(format($q$select * from public.almacen_unir_material(%L::uuid, %L::uuid)$q$,
    current_setting('prueba.m5'), current_setting('prueba.m_otro')), 'unir dos veces', 'ya no está por revisar');
end $$;

reset role;
rollback;
