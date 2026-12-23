-- Lo que vuelve al proveedor y no se repone no cuenta como comprado (migración
-- 20270102100000). Una OC de 7 discos a S/ 5 y 2 pernos a S/ 10 (S/ 55): 4 discos son
-- del código A, y 3 discos y los 2 pernos, del B. Una parte llega con la boleta
-- B001-6221 por S/ 32.45, que trae S/ 4.95 de IGV. Ese IGV se pagó y no se recupera
-- (20261022210000): siempre suma S/ 4.95 entre los dos.
--
--   1. Recién llegada: A, S/ 20 de compras y S/ 1.80 de IGV; B, S/ 35 y S/ 3.15.
--   2. Vuelven 2 discos y el proveedor los repone: no cambia nada.
--   3. Al final no los repone: los 2 vuelven a la lista de Logística y salen de B.
--      Las compras de A, que no pierde ningún disco, no cambian (antes subían a
--      S/ 28), y el IGV se reparte entre los S/ 45 que quedaron: 20 y 25.
--   4. Vuelven los 2 pernos, la línea entera: B queda con su disco, y el IGV se
--      reparte entre S/ 25 (antes se perdía la parte de los pernos).
--   5. Logística compra otra vez lo devuelto en otra OC: las compras de los dos
--      vuelven a lo del principio, S/ 55 en total por lo que de verdad hay.
--   6. Una OC de un solo código, con parte devuelta antes de que llegue su boleta:
--      el IGV va entero al código. Si vuelve todo, la OC sigue a la vista, en cero,
--      y su IGV también, porque se pagó.
--   7. Con los RQ ya entregados, que no se separan para comprar otra vez: D devuelve
--      sus 4 discos y se le quitan a D, no a E. Y el descuento de S/ 5 de una nota
--      de crédito se reparte entero entre lo que quedó (antes, la parte de una línea
--      devuelta entera se perdía). Lo que E regrese después al almacén no es una
--      compra, y no mueve nada.
--   8. La cuenta es la de cada línea (`cuenta_de_la_linea_de_compra`) y nadie la
--      pide de afuera.
--
-- Cada paso con la cuenta del puesto —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'CONTABILIDAD:CON'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.622@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 622', lower(replace(v, ':', '.')) || '.622@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 622') = 6, 'los seis usuarios del check, uno por puesto');
  foreach v in array array['rq_a', 'rq_b', 'rq_c', 'rq_d', 'rq_e', 'rq_e2', 'oc', 'oc2', 'oc3', 'oc4', 'boleta', 'boleta3', 'factura', 'nota',
                           'dev1', 'dev2', 'dev3', 'dev4', 'dev5', 'dev6', 'sal_d', 'sal_e'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.area', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  foreach v in array array['disco', 'perno'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    values ('CHK622-' || v, 'Material 622 ' || v,
            (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
            (select id from public.unidades_medida where codigo = 'UND')) returning id into v_id;
    perform set_config('prueba.' || v, v_id::text, true);
  end loop;
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  select 'CK' || x || '-622', 'CAMION', 'Volvo', 'CHK622_' || x, true from unnest(array['A', 'B', 'C', 'D', 'E']) x;
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000622' || d, 'Proveedor de prueba 622', 'Av. Argentina 622, Lima', '999 622 622' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000622' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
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
-- Un RQ con su stock revisado: no hay nada de lo que pide.
create or replace function pg_temp.pedir(p_rq text, p_codigo text, p_lineas jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('area'), p_codigo, 'Trabajo de la prueba 622', null, p_lineas);
  reset role;
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.rq_revisar_stock(pg_temp.id(p_rq),
    (select jsonb_agg(jsonb_build_object('item', n, 'en_stock', 0)) from generate_series(1, jsonb_array_length(p_lineas)) n), null);
  reset role;
end $$;
-- La línea de una OC con todo lo que falta comprar de un material en los RQ dados.
create or replace function pg_temp.linea(p_material text, p_precio numeric, p_rqs text[]) returns jsonb language sql as $$
  select jsonb_build_object('material_id', current_setting('prueba.' || p_material), 'precio', p_precio,
                            'cantidad', sum(l.cantidad), 'insumos', jsonb_agg(l.id))
    from public.requerimiento_lineas l
   where l.material_id = pg_temp.id(p_material) and l.orden_compra_detalle_id is null
     and l.requerimiento_id in (select pg_temp.id(x) from unnest(p_rqs) x);
$$;
-- Logística emite la OC con factura y, si hace falta, Gerencia la aprueba.
create or replace function pg_temp.comprar(p_oc text, p_lineas jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.como('comprador');
  set local role authenticated;
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc), p_lineas, pg_temp.id('proveedor'), 'COT-622 ' || p_oc, null, 'CONTADO', 0, 'PEN', true);
  reset role;
  set constraints all immediate;
  perform pg_temp.como('gerente');
  if exists (select 1 from public.ordenes_compra_materiales where id = pg_temp.id(p_oc) and aprobacion = 'POR_APROBAR') then
    set local role authenticated;
    perform public.aprobar_compra(pg_temp.id(p_oc));
    reset role;
  end if;
end $$;
-- El recojo, y Almacén valida todo lo que llegó.
create or replace function pg_temp.recibir(p_oc text) returns void language plpgsql as $$
declare v_ing jsonb;
begin
  perform pg_temp.como('comprador');
  set local role authenticated;
  perform public.mandar_compra_a_recojo(pg_temp.id(p_oc));
  perform public.programar_recojo(pg_temp.id(p_oc), 25, null);
  reset role;
  perform pg_temp.como('conductor');
  set local role authenticated;
  perform public.marcar_compra_en_recojo(pg_temp.id(p_oc));
  perform public.marcar_compra_recogida(pg_temp.id(p_oc));
  perform public.marcar_compra_dejada_almacen(pg_temp.id(p_oc));
  reset role;
  select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(), 'cantidad', i.cantidad)) into v_ing
    from public.ingresos_pendientes_almacen i where i.orden_compra_id = pg_temp.id(p_oc);
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.validar_ingresos_compra(pg_temp.id(p_oc), v_ing, null);
  reset role;
end $$;
-- Almacén devuelve al proveedor parte de lo que entró de un material con una OC.
create or replace function pg_temp.devolver(p_dev text, p_oc text, p_material text, p_cantidad numeric, p_se_repone boolean) returns void language plpgsql as $$
declare v_ing uuid := (select m.id from public.movimientos_materiales m
                         join public.orden_compra_material_detalles d on d.id = m.orden_compra_detalle_id
                        where d.orden_compra_id = pg_temp.id(p_oc) and m.material_id = pg_temp.id(p_material) and m.tipo = 'INGRESO');
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.devolver_al_proveedor(pg_temp.id(p_dev), v_ing, p_cantidad, 'GR-622', 'Llegaron con fisuras', p_se_repone);
  reset role;
end $$;
-- Logística anexa a una OC la boleta de una parte, como `registrarDocumentoCompra`.
create or replace function pg_temp.anexar(p_doc text, p_oc text, p_numero text, p_monto numeric) returns void language plpgsql as $$
declare v_ruta text := 'compra/' || pg_temp.id(p_oc) || '/' || pg_temp.id(p_doc) || '.pdf';
begin
  perform pg_temp.como('comprador');
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('documentos-compras', v_ruta, auth.uid(), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                                 subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
  values (pg_temp.id(p_doc), pg_temp.id(p_oc), 'COMPROBANTE', 'boleta.pdf', v_ruta, 'application/pdf', 2048,
          public.usuario_actual(), p_numero, current_setting('prueba.hoy')::date, p_monto, true);
  reset role;
end $$;
-- «compras · líneas · IGV de las boletas» de un código en el Costeo, como lo lee Gerencia.
create or replace function pg_temp.ve(p_codigo text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select concat_ws(' · ', coalesce(sum(c.monto) filter (where c.fuente = 'COMPRAS'), 0), coalesce(sum(c.cantidad) filter (where c.fuente = 'COMPRAS'), 0),
                   coalesce(sum(c.monto) filter (where c.concepto like 'IGV de la boleta B001-622_ (una parte)'), 0))
    into v from public.codigo_interno_costeo(p_codigo) c;
  reset role;
  return v;
end $$;
create or replace function pg_temp.descuento(p_codigo text) returns numeric language plpgsql as $$
declare v numeric;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select coalesce(sum(c.monto), 0) into v from public.codigo_interno_costeo(p_codigo) c where c.concepto = 'Nota de crédito FC01-622 (descuento)';
  reset role;
  return v;
end $$;
-- Almacén entrega todo lo de un RQ de discos y lo cierra.
create or replace function pg_temp.entregar(p_sal text, p_rq text, p_cantidad numeric) returns void language plpgsql as $$
declare v_foto text; v_linea uuid := (select l.id from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id(p_rq));
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  v_foto := auth.uid()::text || '/' || pg_temp.id(p_sal) || '.jpg';
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('evidencias-almacen', v_foto, auth.uid(), auth.uid()::text, '{"mimetype": "image/jpeg", "size": 2048}');
  perform public.registrar_salida_material(pg_temp.id(p_sal), pg_temp.id('disco'), p_cantidad, null, null, 'Para el taller', 'Operario de prueba', v_foto, v_linea);
  perform public.rq_marcar_listo_en_almacen(pg_temp.id(p_rq), null);
  perform public.rq_marcar_entregado(pg_temp.id(p_rq), 'Lo recogió el operario');
  reset role;
end $$;
create or replace function pg_temp.dice(p_codigo text, p_fuente text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select string_agg(coalesce(c.detalle, '—'), ' | ') into v from public.codigo_interno_costeo(p_codigo) c where c.fuente = p_fuente;
  reset role;
  return v;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ============================================ 1. Una OC de dos códigos, recién llegada
do $$
begin
  perform pg_temp.pedir('rq_a', 'CHK622_A', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4)));
  perform pg_temp.pedir('rq_b', 'CHK622_B', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 3),
                                                             jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 2)));
  perform pg_temp.comprar('oc', jsonb_build_array(pg_temp.linea('disco', 5, array['rq_a', 'rq_b']), pg_temp.linea('perno', 10, array['rq_b'])));
  perform pg_temp.recibir('oc');
  perform pg_temp.anexar('boleta', 'oc', 'B001-6221', 32.45);
  perform test.afirmar(pg_temp.ve('CHK622_A') = '20.00 · 1 · 1.80', 'A: 4 discos y su IGV: ' || pg_temp.ve('CHK622_A'));
  perform test.afirmar(pg_temp.ve('CHK622_B') = '35.00 · 2 · 3.15', 'B: 3 discos, 2 pernos y su IGV: ' || pg_temp.ve('CHK622_B'));
  perform test.afirmar(pg_temp.dice('CHK622_A', 'COMPRAS') = '—', 'sin nada devuelto, la compra no trae nota');
end $$;

-- ============================================ 2 y 3. Vuelven 2 discos: los repone, y después no
do $$
begin
  perform pg_temp.devolver('dev1', 'oc', 'disco', 2, true);
  perform test.afirmar(pg_temp.ve('CHK622_A') = '20.00 · 1 · 1.80' and pg_temp.ve('CHK622_B') = '35.00 · 2 · 3.15',
    'lo que el proveedor repone sigue siendo de la compra: ' || pg_temp.ve('CHK622_A') || ' / ' || pg_temp.ve('CHK622_B'));

  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.dejar_de_esperar_reposicion(pg_temp.id('dev1'), 'El proveedor ya no tiene ese disco');
  reset role;
  perform test.afirmar((select sum(l.cantidad) = 2 and bool_and(r.codigo_interno = 'CHK622_B')
                          from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
                         where l.recompra_por = pg_temp.id('dev1')),
    'los 2 discos vuelven a la lista de Logística, en el RQ de B');
  perform test.afirmar(pg_temp.ve('CHK622_A') = '20.00 · 1 · 2.20', 'A no carga con lo que se devolvió: ' || pg_temp.ve('CHK622_A'));
  perform test.afirmar(pg_temp.ve('CHK622_B') = '25.00 · 2 · 2.75', 'B queda con 1 disco y los pernos: ' || pg_temp.ve('CHK622_B'));
  perform test.afirmar(pg_temp.dice('CHK622_B', 'COMPRAS') = 'Sin lo devuelto al proveedor que no se repone', 'y la compra lo dice');
  perform test.afirmar(pg_temp.dice('CHK622_B', 'MATERIALES')
      = 'Pagó IGV que no se recupera: 55.56 % va a este código, lo de la OC que es suyo, sin lo devuelto al proveedor',
    'el IGV también: ' || pg_temp.dice('CHK622_B', 'MATERIALES'));
end $$;

-- ============================================ 4. Vuelve una línea entera
do $$
begin
  perform pg_temp.devolver('dev2', 'oc', 'perno', 2, false);
  perform test.afirmar(pg_temp.ve('CHK622_A') = '20.00 · 1 · 3.96' and pg_temp.ve('CHK622_B') = '5.00 · 1 · 0.99',
    'sin los pernos, B queda con su disco y las compras de A igual: ' || pg_temp.ve('CHK622_A') || ' / ' || pg_temp.ve('CHK622_B'));
end $$;

-- ============================================ 5. Se compra otra vez
do $$
begin
  perform pg_temp.comprar('oc2', jsonb_build_array(pg_temp.linea('disco', 5, array['rq_a', 'rq_b']), pg_temp.linea('perno', 10, array['rq_b'])));
  perform test.afirmar(pg_temp.ve('CHK622_A') = '20.00 · 1 · 3.96' and pg_temp.ve('CHK622_B') = '35.00 · 3 · 0.99',
    'con la otra OC, las compras vuelven a sumar lo que de verdad hay: ' || pg_temp.ve('CHK622_A') || ' / ' || pg_temp.ve('CHK622_B'));
  -- Requerimientos ve lo mismo en las compras del código.
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform test.afirmar((select sum(c.monto) = 35 and count(*) = 2 from public.codigo_interno_compras('CHK622_B') c),
    'y Requerimientos ve esas dos OC por S/ 35');
  reset role;
end $$;

-- ============================================ 6. La OC de un solo código que vuelve entera
do $$
begin
  perform pg_temp.pedir('rq_c', 'CHK622_C', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 6)));
  perform pg_temp.comprar('oc3', jsonb_build_array(pg_temp.linea('perno', 10, array['rq_c'])));
  perform pg_temp.recibir('oc3');
  perform test.afirmar(pg_temp.ve('CHK622_C') = '60.00 · 1 · 0', 'C compró 6 pernos: ' || pg_temp.ve('CHK622_C'));
  -- Vuelven 4 y después llega la boleta de una parte, por S/ 35.40: S/ 5.40 de IGV.
  perform pg_temp.devolver('dev3', 'oc3', 'perno', 4, false);
  perform pg_temp.anexar('boleta3', 'oc3', 'B001-6222', 35.40);
  perform test.afirmar(pg_temp.ve('CHK622_C') = '20.00 · 1 · 5.40' and pg_temp.dice('CHK622_C', 'MATERIALES') = 'Pagó IGV que no se recupera: todo va a este código',
    'quedan 2, y el IGV de la boleta no se pierde: ' || pg_temp.ve('CHK622_C'));
  perform pg_temp.devolver('dev4', 'oc3', 'perno', 2, false);
  perform test.afirmar(pg_temp.ve('CHK622_C') = '0.00 · 1 · 5.40'
      and pg_temp.dice('CHK622_C', 'COMPRAS') = 'Sin lo devuelto al proveedor que no se repone',
    'devueltos todos, la OC sigue a la vista, en cero y con su nota: ' || pg_temp.ve('CHK622_C'));
end $$;

-- ============================================ 7. Con los RQ ya entregados
do $$
declare v_ruta text;
begin
  perform pg_temp.pedir('rq_d', 'CHK622_D', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4)));
  perform pg_temp.pedir('rq_e', 'CHK622_E', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 3)));
  perform pg_temp.pedir('rq_e2', 'CHK622_E', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 2)));
  perform pg_temp.comprar('oc4', jsonb_build_array(pg_temp.linea('disco', 5, array['rq_d', 'rq_e']), pg_temp.linea('perno', 10, array['rq_e2'])));
  perform pg_temp.recibir('oc4');
  perform pg_temp.entregar('sal_d', 'rq_d', 4);
  perform pg_temp.entregar('sal_e', 'rq_e', 3);

  -- La factura de la OC, por S/ 64.90, y una nota de crédito que descuenta S/ 5.90 (S/ 5 sin IGV).
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id)
  select pg_temp.id('factura'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-622', current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, 'PEN', 64.90, 'CONTADO', pg_temp.id('oc4')
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  v_ruta := 'adquisiciones/' || pg_temp.id('factura') || '/comprobante.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('comprobantes-financieros', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  update public.adquisiciones set ruta_storage = v_ruta, estado = 'REGISTRADA' where id = pg_temp.id('factura');
  v_ruta := pg_temp.id('factura') || '/' || pg_temp.id('nota') || '.pdf';
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('notas-credito', v_ruta, auth.uid(), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  perform public.registrar_nota_credito(pg_temp.id('nota'), pg_temp.id('factura'), 'FC01-622', current_setting('prueba.hoy')::date, 5.90,
    'DESCUENTO', null, 'Descuento por volumen acordado', v_ruta);
  reset role;
  perform test.afirmar(pg_temp.ve('CHK622_D') = '20.00 · 1 · 0' and pg_temp.ve('CHK622_E') = '35.00 · 2 · 0',
    'D, 4 discos; E, 3 discos y 2 pernos: ' || pg_temp.ve('CHK622_D') || ' / ' || pg_temp.ve('CHK622_E'));
  perform test.afirmar(pg_temp.descuento('CHK622_D') = -1.82 and pg_temp.descuento('CHK622_E') = -3.18,
    'el descuento de S/ 5, como la compra: ' || pg_temp.descuento('CHK622_D') || ' / ' || pg_temp.descuento('CHK622_E'));

  -- El taller devuelve los 4 discos de D, y Almacén los manda de vuelta al proveedor.
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.id('disco'), 4, 'DEVOLUCION', 'Vuelven del taller', null, 'PEN', pg_temp.id('sal_d'));
  reset role;
  perform pg_temp.devolver('dev5', 'oc4', 'disco', 4, false);
  perform test.afirmar((select r.estado = 'ENTREGADO' and l.cantidad = 4 and l.orden_compra_detalle_id is not null
                          from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id where r.id = pg_temp.id('rq_d')),
    'el RQ entregado sigue en la línea de la OC con todo lo que pidió');
  perform test.afirmar(pg_temp.ve('CHK622_D') = '0.00 · 1 · 0' and pg_temp.ve('CHK622_E') = '35.00 · 2 · 0',
    'lo devuelto se le quita a D, no a E: ' || pg_temp.ve('CHK622_D') || ' / ' || pg_temp.ve('CHK622_E'));
  perform test.afirmar(pg_temp.descuento('CHK622_D') = 0 and pg_temp.descuento('CHK622_E') = -5,
    'y el descuento va entero a lo que quedó: ' || pg_temp.descuento('CHK622_D') || ' / ' || pg_temp.descuento('CHK622_E'));

  -- Una hora después, el taller regresa al almacén 2 discos que le sobraron a E.
  set local session_replication_role = replica;
  update public.movimientos_materiales m set registrado_en = m.registrado_en - interval '1 hour'
   where m.id in (pg_temp.id('sal_d'), pg_temp.id('sal_e'), pg_temp.id('dev5')) or m.devolucion_de = pg_temp.id('sal_d');
  set local session_replication_role = origin;
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.id('disco'), 2, 'DEVOLUCION', 'Sobraron en el taller', null, 'PEN', pg_temp.id('sal_e'));
  reset role;
  perform test.afirmar(pg_temp.ve('CHK622_D') = '0.00 · 1 · 0' and pg_temp.ve('CHK622_E') = '35.00 · 2 · 0'
      and pg_temp.descuento('CHK622_D') = 0 and pg_temp.descuento('CHK622_E') = -5,
    'lo que vuelve al almacén no cambia lo que se compró para cada uno: ' || pg_temp.ve('CHK622_D') || ' / ' || pg_temp.ve('CHK622_E'));

  -- Vuelven también los 2 pernos, la línea entera, de un RQ que sigue abierto.
  perform pg_temp.devolver('dev6', 'oc4', 'perno', 2, false);
  perform test.afirmar(pg_temp.ve('CHK622_E') = '15.00 · 1 · 0' and pg_temp.descuento('CHK622_E') = -5,
    'sin los pernos, el descuento no se pierde: ' || pg_temp.ve('CHK622_E') || ' / ' || pg_temp.descuento('CHK622_E'));
end $$;

-- ============================================ 8. La cuenta
select test.afirmar(
  (select count(*) from public.compras_devueltas_sin_reponer() v
     join public.orden_compra_material_detalles d on d.id = v.detalle_id
    where d.orden_compra_id in (pg_temp.id('oc'), pg_temp.id('oc2'), pg_temp.id('oc3'), pg_temp.id('oc4'))) = 5
  and not exists (
    select 1 from public.orden_compra_material_detalles d
      cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
      left join public.compras_devueltas_sin_reponer() v on v.detalle_id = d.id
     where coalesce(v.cantidad, 0) <> k.sin_reponer),
  'lo devuelto que no se repone es, línea por línea, lo mismo que cuenta la compra');
select test.afirmar(not has_function_privilege('authenticated', 'public.compras_devueltas_sin_reponer()', 'execute')
                    and not has_function_privilege('anon', 'public.compras_devueltas_sin_reponer()', 'execute')
                    and not has_function_privilege('authenticated', 'public.insumos_que_quedan_tras_devolver()', 'execute')
                    and not has_function_privilege('anon', 'public.insumos_que_quedan_tras_devolver()', 'execute'),
  'esa cuenta es interna: se lee por el costeo, con su permiso');

rollback;
