-- Lo que compra un área suma al costo de su código (migración 20270123100000).
-- La OC directa de Administración, Recursos Humanos o Contabilidad no pasa por el
-- almacén, y no entraba al costo de la unidad en ningún momento.
--
--   1. Con boleta: emitida no suma; desde que Gerencia la aprueba suma entera, y
--      pagarla y recibirla no la vuelve a sumar.
--   2. Con factura suma sin el IGV. La rechazada y la anulada no suman. La directa
--      de Logística, que sí pasa por el almacén, sigue sin sumar por la OC.
--   3. En dólares, al cambio del día en que Gerencia la aprobó. Sin ese cambio no
--      suma, y ese día le sale a Contabilidad entre los que esperan el suyo.
--   4. Quién ve qué: Administración ve cuánto costó lo de Recursos Humanos y qué
--      área lo compró, sin el proveedor ni el número; lo suyo, completo. Quien no
--      ve códigos internos no recibe la cuenta. La línea «COMPRAS», que lista todas
--      las OC, tampoco da el proveedor ni el número ajenos. A Requerimientos, que no
--      ve costos, su gasto por código no le trae ni la línea ni la cuenta. La lista
--      dice cuántas esperan a Gerencia, y cuánto son.
--   5. Lo devuelto se resta: la nota de crédito por lo devuelto, sin IGV, y con
--      boleta la devolución que dejó la OC pagada con menos o que la devolvió entera;
--      si después la OC vuelve a deber lo que falta, cuesta entera otra vez.
--      Anulada la nota, vuelve. Si después llega su factura, manda la factura. La nota
--      por lo que Almacén devolvió de otra OC de la misma factura no la toca. El
--      descuento y el IGV de la boleta de una parte van con la compra, no en Materiales.
--   6. El cierre del costeo la congela con su nombre.
--   7. PLANTA: es gasto operativo del área que compró. OFICINA y TODOS LOS ACTIVOS:
--      se restan en los resultados de Metal Work.
--   8. Lo anotado a mano en la caja que tomó el pago de esa OC no la suma otra vez.
--   9. Si el área le cambia el código mientras Gerencia la mira, la aprobación no
--      entra y dice de cuál a cuál pasó; vista de nuevo, suma al que tiene ahora.
--  10. La OC que Contabilidad le quita a una factura deja de llevar su parte de la
--      nota de crédito, y las que quedan la toman entera; devuelta a la factura, la
--      vuelve a llevar. Sin ninguna OC, lo de la caja que pagó esa factura vuelve a
--      valer. Y la factura que tomó lo pagado a cuenta de la OC de otra unidad no le
--      da a esa unidad nada de su descuento (migración 20270130100000).
--
-- Cada paso con la cuenta del puesto (nunca como ADMIN) y `set local role
-- authenticated`. Las cifras, a mano. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000624', 'PRUEBAS 624 S.A.C.' where not exists (select 1 from public.empresa);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  -- puesto:clave:área (vacía = sin área en la cuenta, el área sale del puesto)
  foreach v in array array['ADMINISTRACION:adm:ADM', 'RECURSOS_HUMANOS:rrhh:', 'CONTABILIDAD:conta:', 'TESORERIA:teso:',
                           'GERENTE:gerente:GGE', 'COMPRADOR:compras:LOG', 'ALMACENERO:almacen:ALM', 'REQUERIMIENTOS:req:REQ'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.624@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, initcap(split_part(v, ':', 2)), 'Check 624', split_part(v, ':', 2) || '.624@prueba.local', r.id,
           (select id from public.areas where codigo = nullif(split_part(v, ':', 3), ''))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) from public.usuarios where apellidos = 'Check 624') = 8,
    'se crearon las ocho cuentas del check, una por puesto');
  foreach v in array array['oc_adm', 'oc_rrhh', 'oc_rech', 'oc_anu', 'oc_usd', 'oc_log', 'oc_b', 'oc_planta', 'oc_ofi', 'oc_todos',
                           'pago', 'dev', 'f1', 'nc1', 'nc2', 'oc_espera', 'oc_espera_usd', 'oc_d2', 'oc_d3', 'oc_nota', 'oc_nota_log', 'oc_parte',
                           'oc_d4', 'pd4', 'dd4', 'dd4b', 'oc_d5', 'pd5', 'dd5', 'dd5b', 'fd5',
                           'pd2', 'pd3', 'dd2', 'dd2b', 'dd3', 'fd1', 'fd3', 'nd3', 'fn', 'nn', 'nl', 'dev_alm', 'boleta', 'nplanta', 'fplanta',
                           'oc_mira', 'oc_q1', 'oc_q2', 'oc_q3', 'fq', 'nq', 'pq', 'cq1', 'cq2', 'cq3', 'oc_q4', 'oc_q5', 'pq4', 'fq5', 'nq5'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);

  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  select right('CK' || x, 3) || '-624', 'CAMION', 'Volvo', 'CHK624_' || x, true from unnest(array['A', 'B', 'C', 'D', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']) x;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK624', 'Servicio de prueba 624',
          (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
          (select id from public.unidades_medida where codigo = 'UND'))
  returning id into v_id;
  perform set_config('prueba.material', v_id::text, true);
  insert into public.proveedores (id, numero_documento, razon_social)
  select gen_random_uuid(), r, 'PROVEEDOR DE PRUEBA 624'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(624000, 624200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r) order by r limit 1;
  perform set_config('prueba.proveedor', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 624'), true);
  perform set_config('prueba.ruc', (select numero_documento from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 624'), true);
  perform set_config('prueba.caja', test.crear_caja('PEN', current_date - 40)::text, true);

  -- El cambio de hoy y el de ayer, distintos: se nota cuál se usó.
  insert into public.tipos_de_cambio (fecha, compra, venta, registrado_por)
  values (current_setting('prueba.hoy')::date, 3.75, 3.80, current_setting('prueba.conta')::uuid),
         (current_setting('prueba.hoy')::date - 1, 3.65, 3.70, current_setting('prueba.conta')::uuid)
  on conflict (fecha) do update set compra = excluded.compra, venta = excluded.venta;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
-- El área emite su OC con su sesión.
create or replace function pg_temp.emitir(p_quien text, p_oc text, p_codigo text, p_cantidad numeric, p_precio numeric,
                                          p_factura boolean default false, p_moneda text default 'PEN') returns void language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  perform public.emitir_compra_del_area(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-624-' || p_oc, 'Compra de prueba del área ' || p_oc,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', p_cantidad, 'precio', p_precio)),
    null, 'CONTADO', 0, p_moneda, p_factura, p_codigo);
  reset role;
  set constraints all immediate;
  set constraints all deferred;
end $$;
create or replace function pg_temp.aprobar(p_oc text) returns void language plpgsql as $$
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.aprobar_compra(pg_temp.id(p_oc));
  reset role;
  set constraints all immediate;
  set constraints all deferred;
end $$;
create or replace function pg_temp.subir(p_bucket text, p_carpeta text) returns text language plpgsql as $$
declare v_ruta text := pg_temp.id(p_carpeta) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;
-- El costo que ve Gerencia en «Códigos internos», con su sesión.
create or replace function pg_temp.costo(p_codigo text, p_quien text default 'gerente') returns numeric language plpgsql as $$
declare v numeric;
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  select k.costo_pen into v from public.codigos_internos_costo(p_codigo) k where k.codigo = p_codigo;
  reset role;
  return coalesce(v, 0);
end $$;

-- Los pasos de Tesorería y de Contabilidad, cada uno con su sesión.
create or replace function pg_temp.pagar(p_pago text, p_oc text, p_monto numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('teso');
  set local role authenticated;
  perform public.registrar_pago_compra(pg_temp.id(p_pago), pg_temp.id(p_oc), current_setting('prueba.hoy')::date, p_monto, true,
    'OP-624-' || p_pago, 'B001-624' || p_pago, pg_temp.subir('pagos-compras', p_oc), pg_temp.id('caja'), null);
  reset role;
end $$;
create or replace function pg_temp.devolver(p_dev text, p_oc text, p_monto numeric, p_deja_pagada boolean) returns void language plpgsql as $$
begin
  perform pg_temp.como('teso');
  set local role authenticated;
  perform public.registrar_devolucion_compra(pg_temp.id(p_dev), pg_temp.id(p_oc), current_setting('prueba.hoy')::date, p_monto,
    'DEV-624-' || p_dev, pg_temp.subir('pagos-compras', p_oc), pg_temp.id('caja'), null, p_deja_pagada);
  reset role;
end $$;
create or replace function pg_temp.factura(p_factura text, p_numero text, p_total numeric, p_ocs text[]) returns void language plpgsql as $$
begin
  perform pg_temp.como('conta');
  set local role authenticated;
  insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                    condicion_pago, orden_compra_id)
  values (pg_temp.id(p_factura), 'FACTURA_COMPRA', 'PROVEEDOR DE PRUEBA 624', current_setting('prueba.ruc'), p_numero,
          current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date, 'PEN', p_total, 'CONTADO', pg_temp.id(p_ocs[1]));
  insert into public.adquisiciones_ordenes_compra (adquisicion_id, orden_compra_id)
  select pg_temp.id(p_factura), pg_temp.id(x) from unnest(p_ocs[2:]) x;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id(p_factura) || '/comprobante.pdf', auth.uid()::text,
          '{"mimetype": "application/pdf", "size": 2048}');
  update public.adquisiciones set ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf', estado = 'REGISTRADA'
   where id = pg_temp.id(p_factura);
  reset role;
  set constraints all immediate;
  set constraints all deferred;
end $$;
create or replace function pg_temp.nota(p_nota text, p_factura text, p_numero text, p_monto numeric, p_tipo text, p_devolucion uuid default null)
returns void language plpgsql as $$
begin
  perform pg_temp.como('conta');
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('notas-credito', pg_temp.id(p_factura) || '/' || pg_temp.id(p_nota) || '.pdf', auth.uid()::text,
          '{"mimetype": "application/pdf", "size": 2048}');
  perform public.registrar_nota_credito(pg_temp.id(p_nota), pg_temp.id(p_factura), p_numero, current_setting('prueba.hoy')::date, p_monto,
    p_tipo, p_devolucion, 'Nota de crédito de la prueba 624', pg_temp.id(p_factura) || '/' || pg_temp.id(p_nota) || '.pdf');
  reset role;
end $$;
-- Lo que una OC suma en el costeo que ve Gerencia, en una fuente.
create or replace function pg_temp.de_la_oc(p_codigo text, p_oc text, p_fuente text default 'COMPRAS_AREA') returns numeric language plpgsql as $$
declare v numeric;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select sum(l.monto) into v from public.codigo_interno_costeo(p_codigo) l where l.fuente = p_fuente and l.referencia_id = pg_temp.id(p_oc);
  reset role;
  return coalesce(v, 0);
end $$;

-- ============================================ 0. Puertas
select test.afirmar(
  not has_function_privilege('anon', 'public.codigos_internos_compras_area()', 'execute')
  and has_function_privilege('authenticated', 'public.codigos_internos_compras_area()', 'execute')
  and not has_function_privilege('authenticated', 'public.codigo_interno_lineas_compra_area(text)', 'execute')
  and not has_function_privilege('anon', 'public.codigo_interno_lineas_compra_area(text)', 'execute'),
  'las líneas no las llama la gente; la cuenta de la lista, solo con sesión');

-- ============================================ 1. Con boleta: desde que Gerencia la aprueba
select pg_temp.emitir('adm', 'oc_adm', 'CHK624_A', 4, 12.50);
select test.afirmar(pg_temp.costo('CHK624_A') = 0, 'emitida, esperando a Gerencia, no suma');
select pg_temp.aprobar('oc_adm');
select test.afirmar(pg_temp.costo('CHK624_A') = 50, 'aprobada, suma entera: S/ 50');

select pg_temp.como('teso');
set local role authenticated;
select public.registrar_pago_compra(pg_temp.id('pago'), pg_temp.id('oc_adm'), current_setting('prueba.hoy')::date, 50, true,
  'OP-624', 'B001-624', pg_temp.subir('pagos-compras', 'oc_adm'), pg_temp.id('caja'), null);
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 50, 'pagarla no la suma otra vez');
select pg_temp.como('adm');
set local role authenticated;
select public.recibir_compra_del_area(pg_temp.id('oc_adm'));
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 50, 'recibirla tampoco');

-- ============================================ 2. Con factura, sin IGV; la rechazada, la anulada y la de Logística
select pg_temp.emitir('rrhh', 'oc_rrhh', 'CHK624_A', 10, 10, true);
select pg_temp.aprobar('oc_rrhh');
select test.afirmar(pg_temp.costo('CHK624_A') = 150, 'la de factura suma sin su IGV: S/ 100 de S/ 118');

select pg_temp.emitir('adm', 'oc_rech', 'CHK624_A', 3, 10);
select pg_temp.como('gerente');
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc_rech'), 'No hace falta para esta unidad');
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 150, 'la rechazada no suma');

select pg_temp.emitir('adm', 'oc_anu', 'CHK624_A', 4, 10);
select pg_temp.aprobar('oc_anu');
select test.afirmar(pg_temp.costo('CHK624_A') = 190, 'aprobada, suma sus S/ 40');
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc_anu'), 'El proveedor ya no la atiende');
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 150, 'anulada, deja de sumar');

select pg_temp.como('compras');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc_log'), pg_temp.id('proveedor'), 'COT-624-L', 'Pernos para la unidad',
  jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 7, 'precio', 10)),
  null, 'CONTADO', 0, 'PEN', false, 'CHK624_A');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.aprobar('oc_log');
select test.afirmar(pg_temp.costo('CHK624_A') = 150, 'la directa de Logística sigue sumando cuando sale del almacén, no por la OC');

-- ============================================ 3. En dólares, al cambio del día en que se aprobó
select pg_temp.emitir('conta', 'oc_usd', 'CHK624_A', 2, 10, false, 'USD');
select pg_temp.aprobar('oc_usd');
select test.afirmar(pg_temp.costo('CHK624_A') = 226, 'US$ 20 aprobados hoy, a 3.80: S/ 76');
set local session_replication_role = replica;
update public.ordenes_compra_materiales set aprobado_en = aprobado_en - interval '1 day' where id = pg_temp.id('oc_usd');
set local session_replication_role = origin;
select test.afirmar(pg_temp.costo('CHK624_A') = 224, 'aprobados ayer, a 3.70: S/ 74');

-- Sin el cambio de ese día (ni de los nueve de antes), espera: sale en la lista de Contabilidad.
create temp table cambios on commit drop as select * from public.tipos_de_cambio;
alter table public.tipos_de_cambio disable trigger user;
delete from public.tipos_de_cambio;
select test.afirmar(pg_temp.costo('CHK624_A') = 150, 'sin tipo de cambio, los dólares no suman: no se adivinan');
select pg_temp.como('conta');
set local role authenticated;
select test.afirmar(
  (select d.gastos >= 1 from public.dias_sin_cambio() d where d.fecha = current_setting('prueba.hoy')::date - 1),
  'y Contabilidad ve que ese día espera su cambio');
reset role;
insert into public.tipos_de_cambio select * from cambios;
alter table public.tipos_de_cambio enable trigger user;
select test.afirmar(pg_temp.costo('CHK624_A') = 224, 'con el cambio otra vez, vuelven a sumar');

-- ============================================ 4. Quién ve qué
-- Dos más del código que Gerencia todavía no mira: una con factura y una en dólares.
select pg_temp.emitir('rrhh', 'oc_espera', 'CHK624_A', 5, 10, true);
select pg_temp.emitir('conta', 'oc_espera_usd', 'CHK624_A', 3, 10, false, 'USD');
select test.afirmar(pg_temp.costo('CHK624_A') = 224, 'las que esperan a Gerencia no suman');
do $$
declare r record; v jsonb; v_numero text;
begin
  perform pg_temp.como('adm');
  set local role authenticated;
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS_AREA' and l.referencia_id = pg_temp.id('oc_rrhh');
  perform test.afirmar(r.monto = 100 and r.concepto = 'Compra de Recursos Humanos' and r.documento is null
    and r.detalle not ilike '%proveedor%' and r.detalle not ilike '%compra de prueba%',
    format('Administración ve cuánto costó lo de Recursos Humanos, sin el proveedor, el motivo ni el número (vio %s)', to_jsonb(r)));
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS_AREA' and l.referencia_id = pg_temp.id('oc_adm');
  perform test.afirmar(r.monto = 50 and r.documento = (select c.numero from public.ordenes_compra_materiales c where c.id = pg_temp.id('oc_adm'))
    and r.detalle like '%PROVEEDOR DE PRUEBA 624%' and r.detalle like '%Con boleta',
    format('lo suyo lo ve completo (vio %s)', to_jsonb(r)));
  perform test.afirmar((select k.costo_pen from public.codigos_internos_costo('CHK624_A') k) = 224, 'y el mismo costo que Gerencia');
  -- La lista: la parte nueva, y las partes cuadran con el costo.
  perform test.afirmar((select (compras, pen, usd) = (3, 150::numeric, 20::numeric) from public.codigos_internos_compras_area() where codigo = 'CHK624_A'),
    'la lista dice que tres compras de las áreas suman S/ 150 y US$ 20');
  perform test.afirmar((select (por_aprobar, por_aprobar_pen, por_aprobar_usd) = (2, 50::numeric, 30::numeric)
                          from public.codigos_internos_compras_area() where codigo = 'CHK624_A'),
    'y que dos esperan a Gerencia: S/ 50, sin el IGV, y US$ 30');
  select x into v from jsonb_array_elements(public.codigos_internos_lista()->'compras_area') x where x->>'codigo' = 'CHK624_A';
  perform test.afirmar(v = '{"codigo": "CHK624_A", "compras": 3, "pen": 150.00, "usd": 20.00, "ajustes": 0, "en_dolares": 1,
                             "por_aprobar": 2, "por_aprobar_pen": 50.00, "por_aprobar_usd": 30.00}'::jsonb,
    'y viaja con la lista: ' || coalesce(v::text, 'nada'));
  -- La línea «COMPRAS» lista todas las OC: la ajena dice qué área compró, y nada más.
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS' and l.referencia_id = pg_temp.id('oc_rrhh');
  perform test.afirmar(r.monto = 100 and r.concepto = 'Compra de Recursos Humanos' and r.documento is null and r.detalle is null,
    format('en la lista de compras, la de Recursos Humanos va sin proveedor ni número (vio %s)', to_jsonb(r)));
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS' and l.referencia_id = pg_temp.id('oc_adm');
  perform test.afirmar(r.concepto = 'PROVEEDOR DE PRUEBA 624' and r.documento is not null, 'y la suya, completa');
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS' and l.referencia_id = pg_temp.id('oc_log');
  perform test.afirmar(r.concepto = 'PROVEEDOR DE PRUEBA 624' and r.documento is not null, 'la de Logística, que no es de un área, también');
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS_AREA' and l.referencia_id = pg_temp.id('oc_rrhh');
  perform test.afirmar(r.documento is not null and r.detalle like '%PROVEEDOR DE PRUEBA 624%' and r.detalle like '%Sin IGV',
    'Gerencia, que aprueba las de todas las áreas, ve el proveedor y el número');
  select * into r from public.codigo_interno_costeo('CHK624_A') l where l.fuente = 'COMPRAS' and l.referencia_id = pg_temp.id('oc_rrhh');
  perform test.afirmar(r.concepto = 'PROVEEDOR DE PRUEBA 624' and r.documento is not null, 'también en la lista de compras');
  reset role;

  perform pg_temp.como('req');
  set local role authenticated;
  perform test.afirmar(not exists (select 1 from public.codigo_interno_gasto('CHK624_A') g where g.fuente = 'COMPRAS_AREA'),
    'el gasto por código de Requerimientos no trae lo que compró un área');
  perform test.afirmar(
    (select count(*) = 1 and bool_and(g.referencia_id = pg_temp.id('oc_log')) from public.codigo_interno_gasto('CHK624_A') g where g.fuente = 'COMPRAS'),
    'ni la línea de su orden de compra, aunque vaya sin número: solo la de Logística');
  perform test.afirmar(
    (select g.compras = 1 and g.compras_pen = 70 and g.compras_usd = 0 from public.codigos_internos_gasto() g where g.codigo = 'CHK624_A'),
    'y su cuenta de compras solo dice la de Logística: las de las áreas no las ve');
  select string_agg(distinct x.numero, '|') into v_numero
    from (select g.documento as numero from public.codigo_interno_gasto('CHK624_A') g where g.fuente = 'COMPRAS') x;
  perform test.afirmar(v_numero = (select public.nombre_de_oc(c.numero, c.referencia) from public.ordenes_compra_materiales c
                                    where c.id = pg_temp.id('oc_log')),
    format('ni su lista: trae solo el número de la de Logística (vio %s)', v_numero));
  reset role;
end $$;
select pg_temp.como('almacen');
set local role authenticated;
select test.debe_fallar('select * from public.codigos_internos_compras_area()', 'Almacén no recibe la cuenta de las compras de las áreas', 'permiso');
select test.debe_fallar('select * from public.codigo_interno_lineas_compra_area(null)', 'ni las líneas, que no las llama nadie', 'permission denied');
reset role;

-- ============================================ 5. Lo devuelto se resta
-- La factura de la OC de Recursos Humanos, registrada por Contabilidad.
select pg_temp.como('conta');
set local role authenticated;
insert into public.adquisiciones (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
                                  condicion_pago, orden_compra_id)
values (pg_temp.id('f1'), 'FACTURA_COMPRA', 'PROVEEDOR DE PRUEBA 624', current_setting('prueba.ruc'), 'F001-6241',
        current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date, 'PEN', 118, 'CONTADO', pg_temp.id('oc_rrhh'));
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('comprobantes-financieros', 'adquisiciones/' || pg_temp.id('f1') || '/comprobante.pdf', auth.uid()::text,
        '{"mimetype": "application/pdf", "size": 2048}');
update public.adquisiciones set ruta_storage = 'adquisiciones/' || id || '/comprobante.pdf', estado = 'REGISTRADA' where id = pg_temp.id('f1');
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 224, 'registrar su factura no mueve el costo');

select pg_temp.como('conta');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'notas-credito', pg_temp.id('f1') || '/' || pg_temp.id(x) || '.pdf', auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}'
  from unnest(array['nc1', 'nc2']) x;
select public.registrar_nota_credito(pg_temp.id('nc1'), pg_temp.id('f1'), 'FC01-624', current_setting('prueba.hoy')::date, 23.60,
  'DEVOLUCION', null, 'Dos unidades devueltas al proveedor', pg_temp.id('f1') || '/' || pg_temp.id('nc1') || '.pdf');
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 204, 'la nota de crédito de S/ 23.60 por lo devuelto resta S/ 20, sin IGV');
select pg_temp.como('conta');
set local role authenticated;
select public.registrar_nota_credito(pg_temp.id('nc2'), pg_temp.id('f1'), 'FC01-646', current_setting('prueba.hoy')::date, 11.80,
  'DESCUENTO', null, 'Descuento por pronto pago acordado', pg_temp.id('f1') || '/' || pg_temp.id('nc2') || '.pdf');
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 194, 'el descuento de S/ 11.80 resta S/ 10, una sola vez');
select pg_temp.como('conta');
set local role authenticated;
select public.anular_nota_credito(pg_temp.id('nc1'), 'El proveedor la emitió por error');
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 214, 'anulada la nota de lo devuelto, vuelven sus S/ 20');

-- Con boleta: de los S/ 50 pagados el proveedor devuelve 20 y Tesorería dice que así queda pagada.
select pg_temp.como('teso');
set local role authenticated;
select public.registrar_devolucion_compra(pg_temp.id('dev'), pg_temp.id('oc_adm'), current_setting('prueba.hoy')::date,
  20, 'DEV-624', pg_temp.subir('pagos-compras', 'oc_adm'), pg_temp.id('caja'), null, true);
reset role;
select test.afirmar(pg_temp.costo('CHK624_A') = 194, 'con boleta, los S/ 20 devueltos se restan');
select test.afirmar(
  (select sum(l.monto) from public.codigo_interno_lineas('CHK624_A', true) l
    where l.fuente = 'COMPRAS_AREA' and l.referencia_id = pg_temp.id('oc_adm')) = 30,
  'la OC queda en los S/ 30 que costó');
select test.afirmar(pg_temp.de_la_oc('CHK624_A', 'oc_rrhh') = 90
                    and not exists (select 1 from public.codigo_interno_lineas('CHK624_A', true) l
                                     where l.fuente = 'MATERIALES' and l.concepto like 'Nota de crédito%'),
  'el descuento va con su compra, no en «Materiales»: S/ 100 menos S/ 10');

-- Con boleta, el proveedor devuelve todo: la compra no costó nada, de una vez o en dos.
select pg_temp.emitir('adm', 'oc_d2', 'CHK624_C', 10, 10);
select pg_temp.aprobar('oc_d2');
select pg_temp.pagar('pd2', 'oc_d2', 100);
select pg_temp.devolver('dd2', 'oc_d2', 40, false);
select test.afirmar(pg_temp.costo('CHK624_C') = 100, 'devolvió S/ 40 y la OC debe lo que falta: sigue costando S/ 100');
select pg_temp.devolver('dd2b', 'oc_d2', 60, null);
select test.afirmar(pg_temp.costo('CHK624_C') = 0, 'devolvió también los otros S/ 60: la compra devuelta entera no suma');
-- Y si lo devolvió porque lo va a facturar, la factura manda: se le debe a él.
select pg_temp.factura('fd1', 'F001-6242', 100, array['oc_d2']);
select test.afirmar(pg_temp.costo('CHK624_C') = 100, 'llegó su factura por los S/ 100: vuelve a costar S/ 100');

-- La misma devolución, dicha en Tesorería y después en la nota de crédito de su factura, se resta una vez.
select pg_temp.emitir('adm', 'oc_d3', 'CHK624_D', 10, 10);
select pg_temp.aprobar('oc_d3');
select pg_temp.pagar('pd3', 'oc_d3', 100);
select pg_temp.devolver('dd3', 'oc_d3', 20, true);
select test.afirmar(pg_temp.costo('CHK624_D') = 80, 'devolvió S/ 20 y con eso queda pagada: S/ 80');
select pg_temp.factura('fd3', 'F001-6243', 100, array['oc_d3']);
select test.afirmar(pg_temp.costo('CHK624_D') = 100, 'con la factura por S/ 100, manda la factura');
select pg_temp.nota('nd3', 'fd3', 'FC01-6243', 20, 'DEVOLUCION');
select test.afirmar(pg_temp.costo('CHK624_D') = 80, 'y su nota de crédito por esos S/ 20 los resta una sola vez');

-- Vale lo último que dijo Tesorería: con otra devolución la OC vuelve a deber, y la unidad costó lo pactado.
select pg_temp.emitir('rrhh', 'oc_d4', 'CHK624_D', 10, 10);
select pg_temp.aprobar('oc_d4');
select pg_temp.pagar('pd4', 'oc_d4', 100);
select pg_temp.devolver('dd4', 'oc_d4', 20, true);
select test.afirmar(pg_temp.de_la_oc('CHK624_D', 'oc_d4') = 80, 'devolvió S/ 20 y con eso queda pagada: S/ 80');
select pg_temp.devolver('dd4b', 'oc_d4', 30, false);
select test.afirmar(pg_temp.de_la_oc('CHK624_D', 'oc_d4') = 100, 'devolvió otros S/ 30 y la OC debe lo que falta: vuelve a costar S/ 100');

-- Con su factura por menos, manda la factura: devolver lo pagado de más no la vuelve a encarecer.
select pg_temp.emitir('rrhh', 'oc_d5', 'CHK624_D', 10, 10);
select pg_temp.aprobar('oc_d5');
select pg_temp.pagar('pd5', 'oc_d5', 100);
select pg_temp.devolver('dd5', 'oc_d5', 20, true);
select pg_temp.factura('fd5', 'F001-6249', 70, array['oc_d5']);
select test.afirmar(pg_temp.de_la_oc('CHK624_D', 'oc_d5') = 80, 'llegó su factura por S/ 70, con S/ 10 pagados de más: S/ 80 hasta que vuelvan');
select pg_temp.devolver('dd5b', 'oc_d5', 10, null);
select test.afirmar(pg_temp.de_la_oc('CHK624_D', 'oc_d5') = 70, 'volvieron esos S/ 10: cuesta lo facturado, S/ 70');
-- La lista no adivina por los importes si hubo una devolución: se lo dice la base.
do $$ begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((select (compras, ajustes, en_dolares) = (3, 2, 0) from public.codigos_internos_compras_area() where codigo = 'CHK624_D'),
    'la lista dice que las tres compras del código llevan dos ajustes, y ninguna es en dólares');
  reset role;
end $$;

-- Una factura con la OC de un área y otra de Logística: la nota por lo que Almacén devolvió es de la de Logística.
select pg_temp.emitir('rrhh', 'oc_nota', 'CHK624_C', 10, 10, true);
select pg_temp.aprobar('oc_nota');
select pg_temp.como('compras');
set local role authenticated;
select public.emitir_compra_directa(pg_temp.id('oc_nota_log'), pg_temp.id('proveedor'), 'COT-624-NL', 'Planchas para la unidad',
  jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 10, 'precio', 10)),
  null, 'CONTADO', 0, 'PEN', true, 'CHK624_C');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.aprobar('oc_nota_log');
select pg_temp.factura('fn', 'F001-6244', 236, array['oc_nota', 'oc_nota_log']);
select test.afirmar(pg_temp.de_la_oc('CHK624_C', 'oc_nota') = 100, 'la OC del área suma S/ 100, sin IGV');
-- La devolución de Almacén, sembrada: lo que se prueba es a quién le toca la nota.
set local session_replication_role = replica;
insert into public.notas_credito_compra (id, adquisicion_id, numero, proveedor, fecha_emision, moneda, monto, tipo, devolucion_id, motivo,
                                         archivo_ruta, archivo_mime, archivo_tamano, registrado_por)
values (pg_temp.id('nl'), pg_temp.id('fn'), 'FC01-6245', 'PROVEEDOR DE PRUEBA 624', current_setting('prueba.hoy')::date, 'PEN', 59, 'DEVOLUCION',
        pg_temp.id('dev_alm'), 'Lo que Almacén devolvió de la OC de Logística', 'x/y.pdf', 'application/pdf', 2048, pg_temp.id('conta'));
set local session_replication_role = origin;
select test.afirmar(pg_temp.de_la_oc('CHK624_C', 'oc_nota') = 100, 'la nota por lo que Almacén devolvió no le resta a la OC del área');
select pg_temp.nota('nn', 'fn', 'FC01-6244', 23.60, 'DESCUENTO');
select test.afirmar(pg_temp.de_la_oc('CHK624_C', 'oc_nota') = 90,
  'el descuento de S/ 23.60 en toda la factura (10 %) le resta S/ 10 a cada OC');
select test.afirmar((select sum(l.monto) = -10 from public.codigo_interno_lineas('CHK624_C', true) l
                      where l.fuente = 'MATERIALES' and l.concepto like 'Nota de crédito FC01-6244%'),
  'y el de la OC de Logística sigue en «Materiales»');

-- La boleta de una parte de una OC con factura trae un IGV que no se recupera: va con la compra del área.
select pg_temp.emitir('conta', 'oc_parte', 'CHK624_D', 20, 10, true);
select pg_temp.aprobar('oc_parte');
select test.afirmar(pg_temp.de_la_oc('CHK624_D', 'oc_parte') = 200, 'la OC de S/ 236 suma S/ 200, sin IGV');
select pg_temp.como('conta');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('documentos-compras', 'compra/' || pg_temp.id('oc_parte') || '/' || pg_temp.id('boleta') || '.pdf', auth.uid()::text,
        '{"mimetype": "application/pdf", "size": 2048}');
insert into public.documentos_compra_material (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes,
                                               subido_por, numero_documento, fecha_emision, monto_de_la_parte, parte_trae_igv)
values (pg_temp.id('boleta'), pg_temp.id('oc_parte'), 'COMPROBANTE', 'boleta.pdf',
        'compra/' || pg_temp.id('oc_parte') || '/' || pg_temp.id('boleta') || '.pdf', 'application/pdf', 2048, public.usuario_actual(),
        'B001-6246', current_setting('prueba.hoy')::date, 118, true);
reset role;
select test.afirmar(pg_temp.de_la_oc('CHK624_D', 'oc_parte') = 218, 'su boleta de S/ 118 trae S/ 18 de IGV que no se recuperan: S/ 218');
select test.afirmar(not exists (select 1 from public.codigo_interno_lineas('CHK624_D', true) l where l.fuente = 'MATERIALES'),
  'y nada de eso va en «Materiales»');
-- Administración ve esos ajustes de otra área sin el número de la nota, de la boleta ni el proveedor.
do $$
declare v text;
begin
  perform pg_temp.como('adm');
  set local role authenticated;
  select string_agg(concat_ws(' ', l.concepto, l.detalle, l.documento), ' / ') into v
    from (values ('CHK624_C', 'oc_nota'), ('CHK624_D', 'oc_parte')) x(codigo, oc)
    cross join lateral public.codigo_interno_costeo(x.codigo) l
   where l.referencia_id = pg_temp.id(x.oc);
  perform test.afirmar(v like '%Descuento del proveedor%' and v like '%IGV de una boleta, que no se recupera%'
                       and v !~* 'FC01|B001|OC-|PROVEEDOR DE PRUEBA',
    format('Administración ve el ajuste y de qué área es, sin números ni proveedor (vio %s)', v));
  reset role;
end $$;

-- ============================================ 6. El cierre
select pg_temp.emitir('adm', 'oc_b', 'CHK624_B', 6, 10);
select pg_temp.aprobar('oc_b');
select pg_temp.como('gerente');
set local role authenticated;
select public.cerrar_costeo_codigo('CHK624_B', 'Unidad entregada para la prueba 624') is not null as cerrado;
reset role;
select test.afirmar(
  (select z.costo_pen = 60 and z.por_fuente = '{"COMPRAS_AREA": 60.00}'::jsonb from public.codigo_interno_cierres z where z.codigo = 'CHK624_B'),
  'el cierre congela los S/ 60 y dice que son de la compra de un área');

-- ============================================ 7. PLANTA, OFICINA y TODOS LOS ACTIVOS
-- Lo que ya daban antes de estas compras (la base puede traer otras).
create temp table antes on commit drop as
select 'PLANTA' as que, coalesce(sum(g.soles) filter (where g.suma), 0) as soles
  from public.gasto_operativo_lineas_calculado(current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date) g
union all
select r.tipo || ':' || r.clave, r.soles from public.resultados_metal_work(current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date) r
 where (r.tipo, r.clave) in (('OFICINA', 'COMPRAS_AREA'), ('SIN_REPARTIR', 'TODOS_LOS_ACTIVOS'));
grant select on antes to authenticated;
select pg_temp.emitir('adm', 'oc_planta', 'PLANTA', 7, 10);
select pg_temp.aprobar('oc_planta');
select pg_temp.emitir('rrhh', 'oc_ofi', 'OFICINA', 8, 10);
select pg_temp.aprobar('oc_ofi');
select pg_temp.emitir('conta', 'oc_todos', 'TODOS LOS ACTIVOS', 9, 10);
select pg_temp.aprobar('oc_todos');
do $$
declare r record; v_hoy date := current_setting('prueba.hoy')::date;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select * into r from public.gasto_operativo(v_hoy, v_hoy) g where g.referencia_id = pg_temp.id('oc_planta');
  perform test.afirmar(r.grupo = 'COMPRAS_AREA' and r.area = 'Administración' and r.soles = 70 and r.suma,
    format('lo que Administración compró para PLANTA es gasto operativo suyo (vio %s)', to_jsonb(r)));
  perform test.afirmar(
    (select count(*) from public.gasto_operativo(v_hoy, v_hoy) g where g.referencia_id = pg_temp.id('oc_planta')) = 1
    and (select sum(g.soles) filter (where g.suma) from public.gasto_operativo(v_hoy, v_hoy) g)
        = 70 + (select a.soles from antes a where a.que = 'PLANTA'),
    'una sola vez, y el total del día sube S/ 70');
  reset role;
  -- El descuento de esa compra baja el gasto de la misma área: no se va a «Materiales», que es de otra.
  perform pg_temp.factura('fplanta', 'F001-6247', 70, array['oc_planta']);
  perform pg_temp.nota('nplanta', 'fplanta', 'FC01-6247', 7, 'DESCUENTO');
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(
    (select count(*) = 2 and sum(g.soles) = 63 and bool_and(g.area = 'Administración' and g.grupo = 'COMPRAS_AREA')
       from public.gasto_operativo(v_hoy, v_hoy) g where g.referencia_id = pg_temp.id('oc_planta')),
    'el descuento de S/ 7 le baja el gasto a Administración, en el mismo grupo: S/ 63');
  perform test.afirmar(
    (select x.soles from public.resultados_metal_work(v_hoy, v_hoy) x where x.tipo = 'OFICINA' and x.clave = 'COMPRAS_AREA')
      = 80 + coalesce((select a.soles from antes a where a.que = 'OFICINA:COMPRAS_AREA'), 0),
    'lo de OFICINA se resta en los resultados, en su propio grupo');
  perform test.afirmar(
    (select x.soles from public.resultados_metal_work(v_hoy, v_hoy) x where x.tipo = 'SIN_REPARTIR' and x.clave = 'TODOS_LOS_ACTIVOS')
      = 90 + coalesce((select a.soles from antes a where a.que = 'SIN_REPARTIR:TODOS_LOS_ACTIVOS'), 0),
    'y lo de TODOS LOS ACTIVOS también');
  reset role;
end $$;

-- ============================================ 8. Lo anotado a mano en la caja (desde la 20270104200000)
do $$
begin
  if to_regprocedure('public.caja_su_documento_suma_al_costeo(text, uuid)') is not null then
    perform test.afirmar(public.caja_su_documento_suma_al_costeo('PAGO_ORDEN_COMPRA', pg_temp.id('pago')),
      'el pago de la OC de un área ya lo cuenta su OC: la caja no lo suma otra vez');
  end if;
end $$;

-- ============================================ 9. El código que cambia mientras Gerencia mira
select pg_temp.emitir('adm', 'oc_mira', 'CHK624_MIRA', 4, 10);
select pg_temp.como('adm');
set local role authenticated;
select public.corregir_orden_compra(gen_random_uuid(), pg_temp.id('oc_mira'), 'Era para la otra unidad, no para esta', null, null,
  '{"codigo_interno": "CHK624_OTRA", "lineas": []}'::jsonb);
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc_mira'), true, null, '{"monto": 40, "moneda": "PEN", "codigo": "CHK624_MIRA"}') $$,
  'no se aprueba lo que se vio para otra unidad', 'el código interno pasó de CHK624_MIRA a CHK624_OTRA');
select test.debe_fallar($$ select public.decidir_compra_segun_lo_visto(pg_temp.id('oc_mira'), true, null, '{"monto": 40, "moneda": "PEN", "codigo": ""}') $$,
  'ni la que se vio sin código', 'el código interno pasó de ninguno a CHK624_OTRA');
reset role;
select test.afirmar((select aprobacion = 'POR_APROBAR' from public.ordenes_compra_materiales where id = pg_temp.id('oc_mira')),
  'sigue esperando a Gerencia');
select pg_temp.como('gerente');
set local role authenticated;
select public.decidir_compra_segun_lo_visto(pg_temp.id('oc_mira'), true, null, '{"monto": 40, "moneda": "PEN", "codigo": "CHK624_OTRA"}');
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.costo('CHK624_OTRA') = 40 and coalesce(pg_temp.costo('CHK624_MIRA'), 0) = 0,
  'vista con su código de ahora, suma S/ 40 a ese y nada al de antes');

-- ============================================ 10. La OC que ya no es de la factura
-- Una factura de S/ 354 con tres OC de S/ 118: una de Recursos Humanos y dos de Logística, cada una para su unidad.
create or replace function pg_temp.emitir_logistica(p_oc text, p_codigo text) returns void language plpgsql as $$
begin
  perform pg_temp.como('compras');
  set local role authenticated;
  perform public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-624-' || p_oc, 'Planchas para la unidad',
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.material'), 'cantidad', 10, 'precio', 10)),
    null, 'CONTADO', 0, 'PEN', true, p_codigo);
  reset role;
  set constraints all immediate;
  set constraints all deferred;
end $$;
-- Contabilidad corrige qué OC cobra la factura, con su justificante.
create or replace function pg_temp.corregir_ocs(p_correccion text, p_total numeric, p_ocs text[]) returns void language plpgsql as $$
declare v_ruta text := pg_temp.id('fq') || '/' || pg_temp.id(p_correccion) || '.pdf';
begin
  perform pg_temp.como('conta');
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('justificantes-correccion', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  perform public.corregir_factura_compra(pg_temp.id(p_correccion), pg_temp.id('fq'), 'La factura no cobra las mismas órdenes', v_ruta, 'nota.pdf',
    jsonb_build_object('total', p_total, 'ordenes', to_jsonb(array(select pg_temp.id(x) from unnest(p_ocs) x))));
  reset role;
  set constraints all immediate;
  set constraints all deferred;
end $$;
-- Cuánto le toca de la nota a cada una, en el costeo de su unidad que ve Gerencia.
create or replace function pg_temp.de_la_nota() returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select string_agg(coalesce((select sum(l.monto) from public.codigo_interno_costeo('CHK624_' || c) l
                               where l.concepto like 'Nota de crédito FC01-6250%'), 0)::numeric(12, 2)::text, ' ' order by c) into v
    from unnest(array['Q1', 'Q2', 'Q3']) c;
  reset role;
  return v;
end $$;
select pg_temp.emitir('rrhh', 'oc_q1', 'CHK624_Q1', 10, 10, true);
select pg_temp.aprobar('oc_q1');
select pg_temp.emitir_logistica('oc_q2', 'CHK624_Q2'), pg_temp.emitir_logistica('oc_q3', 'CHK624_Q3');
select pg_temp.aprobar('oc_q2'), pg_temp.aprobar('oc_q3');
select pg_temp.factura('fq', 'F001-6250', 354, array['oc_q1', 'oc_q2', 'oc_q3']);
select pg_temp.nota('nq', 'fq', 'FC01-6250', 35.40, 'DESCUENTO');
select test.afirmar(pg_temp.de_la_nota() = '-10.00 -10.00 -10.00', format('la nota de S/ 35.40 es el 10 %%: S/ 10 a cada OC (vio %s)', pg_temp.de_la_nota()));
select pg_temp.corregir_ocs('cq1', 236, array['oc_q1', 'oc_q3']);
select test.afirmar(pg_temp.de_la_nota() = '-15.00 0.00 -15.00',
  format('la de Logística que Contabilidad quitó ya no lleva descuento, y las otras dos lo toman entero (vio %s)', pg_temp.de_la_nota()));
select pg_temp.corregir_ocs('cq2', 236, array['oc_q2', 'oc_q3']);
select test.afirmar(pg_temp.de_la_nota() = '0.00 -15.00 -15.00',
  format('lo mismo con la del área; y la que vuelve a la factura lo lleva otra vez (vio %s)', pg_temp.de_la_nota()));
select test.afirmar(pg_temp.costo('CHK624_Q1') = 100, 'la unidad de la OC del área cuesta sus S/ 100 completos');
-- Lo anotado en la caja que tomó el pago de esa factura, sembrado: se prueba si alguien más lo suma.
set local session_replication_role = replica;
insert into public.pagos_adquisicion (id, adquisicion_id, fecha, monto, referencia, registrado_por)
values (pg_temp.id('pq'), pg_temp.id('fq'), current_setting('prueba.hoy')::date, 10, 'OP-624-pq', pg_temp.id('teso'));
set local session_replication_role = origin;
select test.afirmar(public.caja_su_documento_suma_al_costeo('PAGO_ADQUISICION', pg_temp.id('pq')), 'con sus OC, el pago de la factura ya lo cuentan ellas');
select pg_temp.corregir_ocs('cq3', 236, array[]::text[]);
select test.afirmar(pg_temp.de_la_nota() = '0.00 0.00 0.00', format('sin ninguna OC, la nota no le toca a nadie (vio %s)', pg_temp.de_la_nota()));
select test.afirmar(not public.caja_su_documento_suma_al_costeo('PAGO_ADQUISICION', pg_temp.id('pq')),
  'y ya nadie más suma ese pago: vale lo anotado en la caja');
-- Tesorería pagó a cuenta la OC de una unidad y ese pago lo tomó la factura de otra: el descuento es de la otra.
select pg_temp.emitir_logistica('oc_q4', 'CHK624_Q4'), pg_temp.emitir_logistica('oc_q5', 'CHK624_Q5');
select pg_temp.aprobar('oc_q4'), pg_temp.aprobar('oc_q5');
select pg_temp.factura('fq5', 'F001-6251', 118, array['oc_q5']);
select pg_temp.como('teso');
set local role authenticated;
select public.entre_areas_seguir('FACTURA_REGISTRADA_PARA_PAGAR', 'ORDEN_COMPRA', pg_temp.id('oc_q4'), 'El proveedor no despacha sin el adelanto');
select public.registrar_pago_compra(pg_temp.id('pq4'), pg_temp.id('oc_q4'), current_setting('prueba.hoy')::date, 118, false, 'OP-624-pq4', null,
  pg_temp.subir('pagos-compras', 'oc_q4'), pg_temp.id('caja'), null);
reset role;
set constraints all immediate;
set constraints all deferred;
-- Que lo tome la factura de la otra, sembrado: el sistema reparte el adelanto entre todas las del proveedor.
set local session_replication_role = replica;
insert into public.pagos_adquisicion (adquisicion_id, fecha, monto, referencia, registrado_por, pago_orden_compra_id)
select pg_temp.id('fq5'), current_setting('prueba.hoy')::date, 1, 'OP-624-toma', pg_temp.id('teso'), pg_temp.id('pq4')
 where not exists (select 1 from public.pagos_adquisicion x
                    where x.adquisicion_id = pg_temp.id('fq5') and x.pago_orden_compra_id = pg_temp.id('pq4') and x.anulado_en is null);
set local session_replication_role = origin;
select pg_temp.nota('nq5', 'fq5', 'FC01-6251', 11.80, 'DESCUENTO');
do $$
declare v text;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select string_agg(coalesce((select sum(l.monto) from public.codigo_interno_costeo('CHK624_' || c) l
                               where l.concepto like 'Nota de crédito FC01-6251%'), 0)::numeric(12, 2)::text, ' ' order by c) into v
    from unnest(array['Q4', 'Q5']) c;
  reset role;
  perform test.afirmar(v = '0.00 -10.00', format('la que solo prestó su adelanto no lleva descuento (vio %s)', v));
end $$;
select test.afirmar(not has_function_privilege('authenticated', 'public.compras_que_cobra_la_factura(public.adquisiciones)', 'execute')
  and not has_function_privilege('anon', 'public.compras_que_cobra_la_factura(public.adquisiciones)', 'execute'), 'la función nueva no se llama desde fuera');

rollback;
