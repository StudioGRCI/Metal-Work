-- Lo que ya no va a llegar no cuenta como comprado por el código (migración
-- 20270122100000). Es la regla de lo devuelto sin reponer (20270102100000, check 622)
-- para lo que nunca llegó: si no, sus compras contaban la OC entera y otra vez la que
-- compra lo que faltó, y el IGV que no se recupera se repartía con eso. La misma OC de ese check, 7 discos a S/ 5 y 2 pernos a S/ 10
-- (S/ 55): 4 discos del código A, y 3 discos y los 2 pernos, del B. Lo que llegó trae la
-- boleta B001-6581, con S/ 4.95 de IGV que no se recupera: siempre suma eso entre los dos.
--
--   1. Llegan 5 discos y ningún perno. Mientras se esperan, la compra cuenta entera.
--   2. Los 2 discos que faltan ya no llegan: salen de B, que pidió después. A no cambia.
--   3. Los pernos tampoco: B queda con su disco.
--   4. Se compra otra vez en otra OC: los dos vuelven a lo del principio, y ni un sol más.
--   5. Vuelve además un disco que no se repone: la nota del costeo dice las dos cosas.
--   6. Con factura por el total: la nota de crédito por lo que no llegó no se descuenta
--      otra vez, y la de un descuento va entera a lo que quedó.
--   7. La cuenta es la de cada línea (`cuenta_de_la_linea_de_compra`).
--
-- Cada paso con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'CONTABILIDAD:CON'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.658@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 658', lower(replace(v, ':', '.')) || '.658@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 658') = 6, 'los seis usuarios del check, uno por puesto');
  foreach v in array array['rq_a', 'rq_b', 'rq_c', 'rq_d', 'oc', 'oc2', 'oc3', 'boleta', 'factura', 'nota', 'nota2', 'dev'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.area', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  foreach v in array array['disco', 'perno'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    values ('CHK658-' || v, 'Material 658 ' || v,
            (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
            (select id from public.unidades_medida where codigo = 'UND')) returning id into v_id;
    perform set_config('prueba.' || v, v_id::text, true);
  end loop;
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  select 'CK' || x || '-658', 'CAMION', 'Volvo', 'CHK658_' || x, true from unnest(array['A', 'B', 'C', 'D']) x;
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000658' || d, 'Proveedor de prueba 658', 'Av. Argentina 658, Lima', '999 658 658' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000658' || d) limit 1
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
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('area'), p_codigo, 'Trabajo de la prueba 658', null, p_lineas);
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
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc), p_lineas, pg_temp.id('proveedor'), 'COT-658 ' || p_oc, null, 'CONTADO', 0, 'PEN', true);
  reset role;
  set constraints all immediate;
  perform pg_temp.como('gerente');
  if exists (select 1 from public.ordenes_compra_materiales where id = pg_temp.id(p_oc) and aprobacion = 'POR_APROBAR') then
    set local role authenticated;
    perform public.aprobar_compra(pg_temp.id(p_oc));
    reset role;
  end if;
end $$;
-- El recojo, y Almacén valida lo que llegó: tantos discos, tantos pernos.
create or replace function pg_temp.recibir(p_oc text, p_discos numeric, p_pernos numeric) returns void language plpgsql as $$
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
  select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(), 'observacion', 'El resto no llegó',
                                      'cantidad', case when i.material_id = pg_temp.id('disco') then p_discos else p_pernos end)) into v_ing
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
  perform public.devolver_al_proveedor(pg_temp.id(p_dev), v_ing, p_cantidad, 'GR-658', 'Llegaron con fisuras', p_se_repone);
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
                   coalesce(sum(c.monto) filter (where c.concepto like 'IGV de la boleta B001-658_ (una parte)'), 0))
    into v from public.codigo_interno_costeo(p_codigo) c;
  reset role;
  return v;
end $$;
create or replace function pg_temp.descuento(p_codigo text) returns numeric language plpgsql as $$
declare v numeric;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select coalesce(sum(c.monto), 0) into v from public.codigo_interno_costeo(p_codigo) c where c.concepto = 'Nota de crédito FC01-658 (descuento)';
  reset role;
  return v;
end $$;
-- Logística dice que lo que falta de un material de esa OC ya no va a llegar.
create or replace function pg_temp.cerrar(p_oc text, p_material text) returns void language plpgsql as $$
begin
  perform pg_temp.como('comprador');
  set local role authenticated;
  perform public.dejar_de_esperar_lo_que_falta(d.id, 'El proveedor ya no tiene ese material')
     from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id(p_oc) and d.material_id = pg_temp.id(p_material);
  reset role;
end $$;
-- Contabilidad registra una nota de crédito contra la factura.
create or replace function pg_temp.nota(p_nota text, p_numero text, p_monto numeric, p_tipo text) returns void language plpgsql as $$
declare v_ruta text := pg_temp.id('factura') || '/' || pg_temp.id(p_nota) || '.pdf';
begin
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('notas-credito', v_ruta, auth.uid(), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  perform public.registrar_nota_credito(pg_temp.id(p_nota), pg_temp.id('factura'), p_numero, current_setting('prueba.hoy')::date, p_monto,
    p_tipo, null, 'Lo que dice la nota del proveedor', v_ruta);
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

-- ============================================ 1. Llega una parte, y el resto se espera
do $$
begin
  perform pg_temp.pedir('rq_a', 'CHK658_A', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4)));
  perform pg_temp.pedir('rq_b', 'CHK658_B', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 3),
                                                             jsonb_build_object('material_id', pg_temp.id('perno'), 'cantidad', 2)));
  perform pg_temp.comprar('oc', jsonb_build_array(pg_temp.linea('disco', 5, array['rq_a', 'rq_b']), pg_temp.linea('perno', 10, array['rq_b'])));
  perform pg_temp.recibir('oc', 5, 0);
  perform pg_temp.anexar('boleta', 'oc', 'B001-6581', 32.45);
  perform test.afirmar(pg_temp.ve('CHK658_A') = '20.00 · 1 · 1.80' and pg_temp.ve('CHK658_B') = '35.00 · 2 · 3.15',
    'mientras se espera, la compra cuenta entera: ' || pg_temp.ve('CHK658_A') || ' / ' || pg_temp.ve('CHK658_B'));
  perform test.afirmar(pg_temp.dice('CHK658_B', 'COMPRAS') = '—', 'y sin ninguna nota');
end $$;

-- ============================================ 2. Los discos que faltan ya no llegan
do $$
begin
  perform pg_temp.cerrar('oc', 'disco');
  perform test.afirmar(pg_temp.ve('CHK658_A') = '20.00 · 1 · 2.20', 'A tiene sus 4 discos: ' || pg_temp.ve('CHK658_A'));
  perform test.afirmar(pg_temp.ve('CHK658_B') = '25.00 · 2 · 2.75', 'B, 1 disco y los pernos que espera: ' || pg_temp.ve('CHK658_B'));
  perform test.afirmar(pg_temp.dice('CHK658_B', 'COMPRAS') = 'Sin lo que ya no va a llegar', 'y dice por qué: ' || pg_temp.dice('CHK658_B', 'COMPRAS'));
  perform test.afirmar(pg_temp.dice('CHK658_B', 'MATERIALES')
      = 'Pagó IGV que no se recupera: 55.56 % va a este código, lo de la OC que es suyo, sin lo que volvió al proveedor o no llegó',
    'el IGV también: ' || pg_temp.dice('CHK658_B', 'MATERIALES'));
end $$;

-- ============================================ 3. Los pernos, de los que no llegó ninguno
do $$
begin
  perform pg_temp.cerrar('oc', 'perno');
  perform test.afirmar(pg_temp.ve('CHK658_A') = '20.00 · 1 · 3.96' and pg_temp.ve('CHK658_B') = '5.00 · 1 · 0.99',
    'B queda con su disco: ' || pg_temp.ve('CHK658_A') || ' / ' || pg_temp.ve('CHK658_B'));
end $$;

-- ============================================ 4. Se compra otra vez
do $$
begin
  perform pg_temp.comprar('oc2', jsonb_build_array(pg_temp.linea('disco', 5, array['rq_a', 'rq_b']), pg_temp.linea('perno', 10, array['rq_b'])));
  perform test.afirmar(pg_temp.ve('CHK658_A') = '20.00 · 1 · 3.96' and pg_temp.ve('CHK658_B') = '35.00 · 3 · 0.99',
    'lo que faltó se paga una sola vez: ' || pg_temp.ve('CHK658_A') || ' / ' || pg_temp.ve('CHK658_B'));
  -- Requerimientos ve lo mismo en las compras del código.
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform test.afirmar((select sum(c.monto) = 35 and count(*) = 2 from public.codigo_interno_compras('CHK658_B') c),
    'y Requerimientos ve esas dos OC por S/ 35');
  reset role;
end $$;

-- ============================================ 5. Y uno de los que llegó se devuelve
do $$
begin
  perform pg_temp.devolver('dev', 'oc', 'disco', 1, false);
  perform test.afirmar(pg_temp.ve('CHK658_A') = '20.00 · 1 · 4.95' and pg_temp.ve('CHK658_B') = '30.00 · 2 · 0',
    'el disco devuelto sale de B, y el IGV va a quien se quedó con la compra: ' || pg_temp.ve('CHK658_A') || ' / ' || pg_temp.ve('CHK658_B'));
  perform test.afirmar(pg_temp.dice('CHK658_A', 'COMPRAS') = 'Sin lo que no llegó ni lo devuelto al proveedor que no se repone',
    'la nota dice las dos cosas: ' || pg_temp.dice('CHK658_A', 'COMPRAS'));
end $$;

-- ============================================ 6. Con la factura por el total
do $$
declare v_ruta text;
begin
  perform pg_temp.pedir('rq_c', 'CHK658_C', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 4)));
  perform pg_temp.pedir('rq_d', 'CHK658_D', jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('disco'), 'cantidad', 6)));
  perform pg_temp.comprar('oc3', jsonb_build_array(pg_temp.linea('disco', 10, array['rq_c', 'rq_d'])));
  perform pg_temp.recibir('oc3', 8, 0);
  -- La factura cobra los 10 discos: S/ 118. No llegaron 2, y la nota por ellos es de S/ 23.60.
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total, condicion_pago, orden_compra_id)
  select pg_temp.id('factura'), 'FACTURA_COMPRA', p.razon_social, p.numero_documento, 'F001-658', current_setting('prueba.hoy')::date,
         current_setting('prueba.hoy')::date, 'PEN', 118, 'CONTADO', pg_temp.id('oc3')
    from public.proveedores p where p.id = pg_temp.id('proveedor');
  v_ruta := 'adquisiciones/' || pg_temp.id('factura') || '/comprobante.pdf';
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('comprobantes-financieros', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  update public.adquisiciones set ruta_storage = v_ruta, estado = 'REGISTRADA' where id = pg_temp.id('factura');
  reset role;
  perform pg_temp.cerrar('oc3', 'disco');
  perform pg_temp.nota('nota', 'FC02-658', 23.60, 'NO_LLEGO');
  perform test.afirmar(pg_temp.ve('CHK658_C') = '40.00 · 1 · 0' and pg_temp.ve('CHK658_D') = '40.00 · 1 · 0'
      and pg_temp.dice('CHK658_D', 'MATERIALES') is null,
    'lo que no llegó se descuenta una vez, con nota o sin ella: ' || pg_temp.ve('CHK658_C') || ' / ' || pg_temp.ve('CHK658_D'));
  -- S/ 11.80 de descuento, S/ 10 sin IGV, sobre lo que quedó: 4 discos de cada uno.
  perform pg_temp.nota('nota2', 'FC01-658', 11.80, 'DESCUENTO');
  perform test.afirmar(pg_temp.descuento('CHK658_C') = -5 and pg_temp.descuento('CHK658_D') = -5,
    'el descuento va entero a lo que quedó: ' || pg_temp.descuento('CHK658_C') || ' / ' || pg_temp.descuento('CHK658_D'));
  perform test.afirmar(pg_temp.dice('CHK658_D', 'MATERIALES') like '% que va a este código, más su parte de lo que volvió al proveedor o no llegó',
    'y lo dice: ' || pg_temp.dice('CHK658_D', 'MATERIALES'));
end $$;

-- ============================================ 7. La cuenta
select test.afirmar(
  (select count(*) = 3 from public.compras_devueltas_sin_reponer() v
     join public.orden_compra_material_detalles d on d.id = v.detalle_id
    where d.orden_compra_id in (pg_temp.id('oc'), pg_temp.id('oc2'), pg_temp.id('oc3')))
  and not exists (
    select 1 from public.orden_compra_material_detalles d
      cross join lateral public.cuenta_de_la_linea_de_compra(d.id) k
      left join public.compras_devueltas_sin_reponer() v on v.detalle_id = d.id
     where coalesce(v.cantidad, 0) <> k.sin_reponer),
  'lo que el costeo no cuenta es, línea por línea, lo mismo que cuenta la compra');

rollback;
