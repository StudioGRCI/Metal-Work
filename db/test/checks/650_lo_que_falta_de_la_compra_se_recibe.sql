-- Lo que falta de una compra que trajo el conductor también se recibe (migración
-- 20270105100000, supervisión del 23/12/2026, punto 05). El conductor la deja,
-- Almacén valida que llegaron 150 de 200 y, cuando llegan los otros 50, los
-- anota en «Control de compras» contra la misma OC, sin otro motivo y aunque la
-- regla 18 esté en «Frena». Antes no salían en ninguna pantalla.
--   1. Lo dejado y sin validar sale solo en «Ingresos por validar»: en las dos
--      partes se recibiría dos veces.
--   2. Validado en parte, se ofrece lo que falta; pasarse no entra; llega en dos
--      viajes y la OC queda completa en el control y en su recorrido.
--   3. Validada en cero, se recibe entera después.
--   4. Lo que espera reposición no entra por aquí.
--   5. Solo Almacén la lee; la que está con el conductor sigue sin ofrecerse.
-- Con la cuenta de cada puesto —ADMIN solo para mover la regla, que es lo suyo—
-- y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'ADMIN:TIC'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.650@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 650', lower(replace(v, ':', '.')) || '.650@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  select c, d, (select id from public.categorias_material where activo and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
         (select id from public.unidades_medida where codigo = 'UND')
    from (values ('CHK650-PER', 'Perno de prueba 650'), ('CHK650-TUB', 'Tubo de prueba 650')) x(c, d);
  perform set_config('prueba.per', (select id::text from public.materiales where codigo = 'CHK650-PER'), true);
  perform set_config('prueba.tub', (select id::text from public.materiales where codigo = 'CHK650-TUB'), true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000650' || d, 'PROVEEDOR DE PRUEBA 650', 'Av. Argentina 650, Lima', '999 650 650' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000650' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['oc', 'oc0', 'ocr', 'occ', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'dev', 'rep'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid; $$;
-- Una OC directa con un solo material.
create or replace function pg_temp.emitir(p_oc text, p_material text, p_cantidad numeric) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), 'COT-650-' || p_oc, 'Material para el almacén, prueba 650',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id(p_material), 'cantidad', p_cantidad, 'precio', 2.5)),
    (now() at time zone 'America/Lima')::date + 3, 'CONTADO', 0, 'PEN', true, 'STOCK');
$$;
-- La línea y lo que Almacén valida, leídos como dueño para armar cada llamada.
create or replace function pg_temp.linea(p_oc text) returns uuid language sql security definer as $$
  select id from public.orden_compra_material_detalles where orden_compra_id = pg_temp.id(p_oc); $$;
create or replace function pg_temp.ingreso(p_oc text) returns uuid language sql security definer as $$
  select id from public.ingresos_pendientes_almacen where orden_compra_id = pg_temp.id(p_oc); $$;
create or replace function pg_temp.validar(p_oc text, p_mov text, p_cantidad numeric, p_nota text) returns void language sql as $$
  select public.validar_ingresos_compra(pg_temp.id(p_oc), jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'id', pg_temp.ingreso(p_oc), 'movimiento_id', pg_temp.id(p_mov), 'cantidad', p_cantidad, 'observacion', p_nota))), 'T001-650');
$$;
create or replace function pg_temp.recibir(p_mov text, p_oc text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_recepcion_material(pg_temp.id(p_mov), pg_temp.linea(p_oc), p_cantidad, 'T001-651');
$$;
-- Lo que «Control de compras» ofrece para recibir de una OC: «lo que falta/ya recibida», o «nada».
create or replace function pg_temp.ofrece(p_oc text) returns text language sql as $$
  select coalesce((select string_agg(l.pendiente::numeric(12, 0) || '/' || l.ya_recibida, ',')
                     from public.lineas_por_recibir_sin_entrega() l where l.orden_compra_id = pg_temp.id(p_oc)), 'nada');
$$;
create or replace function pg_temp.por_validar(p_oc text) returns bigint language sql as $$
  select count(*) from public.ingresos_por_validar() i where i.orden_compra_id = pg_temp.id(p_oc); $$;
create or replace function pg_temp.control(p_oc text) returns text language sql as $$
  select material from public.control_de_compras_almacen(null, null) where id = pg_temp.id(p_oc); $$;

-- Logística emite cuatro OC, Gerencia las aprueba, Logística las programa y el
-- conductor deja tres; la cuarta sigue con él.
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('oc', 'per', 200), pg_temp.emitir('oc0', 'per', 25), pg_temp.emitir('ocr', 'tub', 10), pg_temp.emitir('occ', 'tub', 4);
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id(x)) from unnest(array['oc', 'oc0', 'ocr', 'occ']) x;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.programar_recojo(pg_temp.id(x), 30, null) from unnest(array['oc', 'oc0', 'ocr', 'occ']) x;
reset role;
select pg_temp.como('conductor');
set local role authenticated;
select public.marcar_compra_en_recojo(pg_temp.id(x)) from unnest(array['oc', 'oc0', 'ocr', 'occ']) x;
select public.marcar_compra_recogida(pg_temp.id(x)) from unnest(array['oc', 'oc0', 'ocr', 'occ']) x;
select public.marcar_compra_dejada_almacen(pg_temp.id(x)) from unnest(array['oc', 'oc0', 'ocr']) x;
reset role;

-- ============================================ 1. Dejada y sin validar: solo en «Ingresos por validar»
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar(pg_temp.por_validar('oc') = 1 and pg_temp.ofrece('oc') = 'nada',
  'lo que el conductor dejó y espera validarse sale solo en el kardex, no también para recibir');
select test.debe_fallar($$ select pg_temp.recibir('m2', 'oc', 5) $$,
  'y la base tampoco lo recibe por la otra puerta', 'valídala en el kardex');
select test.afirmar(pg_temp.ofrece('occ') = 'nada', 'la que sigue con el conductor no se ofrece');

-- ============================================ 2. Llegaron 150 de 200
select pg_temp.validar('oc', 'm1', 150, 'Llegaron 150; faltan 50 para el lunes');
select test.afirmar(pg_temp.control('oc') = 'PARCIAL' and pg_temp.por_validar('oc') = 0,
  'validada en parte, el control dice que llegó una parte y ya no espera validarse');
select test.afirmar(pg_temp.ofrece('oc') = '50/true',
  'Almacén ve los 50 que faltan para recibirlos, sin que se le pida otro motivo');
select test.debe_fallar($$ select pg_temp.recibir('m2', 'oc', 51) $$, 'más de lo que falta no entra', 'supera lo pendiente');
reset role;
-- La regla 18 vuelve a «Frena»: la compra ya se entregó, lo que falta entra igual.
select pg_temp.como('admin');
set local role authenticated;
select public.cambiar_regla_entre_areas('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'FRENA', null, 'Check 650: prueba con la regla frenando');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar(pg_temp.recibir('m2', 'oc', 30) = pg_temp.id('m2') and pg_temp.ofrece('oc') = '20/true',
  'con la regla en «Frena» entran 30 y quedan 20 por recibir');
reset role;
select pg_temp.como('admin');
set local role authenticated;
select public.cambiar_regla_entre_areas('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'AVISA', null, 'Check 650: vuelve a como estaba');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar(pg_temp.recibir('m3', 'oc', 20) = pg_temp.id('m3') and pg_temp.ofrece('oc') = 'nada' and pg_temp.control('oc') = 'LLEGO',
  'llegan los otros 20: no queda nada por recibir y el control dice «Llegó»');
reset role;
select test.afirmar(
  (select count(*) = 3 and sum(m.cantidad) = 200 and bool_and(m.precio_unitario = 2.5)
     from public.movimientos_materiales m where m.orden_compra_detalle_id = pg_temp.linea('oc') and m.tipo = 'INGRESO'),
  'los tres ingresos quedan en la misma línea de la OC, con el precio de la compra');
select test.afirmar(
  not exists (select 1 from public.pendientes_entre_areas e where e.documento_id = pg_temp.id('oc')),
  'recibir lo que faltaba no le deja a Logística un pendiente por la entrega: ya estaba marcada');
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar(
  (select bool_or(paso = 'COMPLETA' and situacion = 'HECHO') and not bool_or(situacion = 'AHORA')
     from public.recorrido_de_ordenes_compra(array[pg_temp.id('oc')])),
  'y para Logística la OC queda completa: nadie la tiene pendiente');
select test.debe_fallar($$ select count(*) from public.lineas_por_recibir_sin_entrega() $$,
  'Logística no lee lo que Almacén puede recibir', 'Solo Almacén recibe');
reset role;

-- ============================================ 3. En el camión no vino nada: se valida en cero
select pg_temp.como('almacenero');
set local role authenticated;
select pg_temp.validar('oc0', 'm4', 0, 'No vino nada en el camión');
select test.afirmar(pg_temp.control('oc0') = 'OBSERVADO' and pg_temp.ofrece('oc0') = '25/true',
  'validada en cero, queda observada y se ofrecen los 25');
select test.afirmar(pg_temp.recibir('m5', 'oc0', 25) = pg_temp.id('m5') and pg_temp.control('oc0') = 'LLEGO',
  'cuando llegan entran enteros y la OC queda en «Llegó»');

-- ============================================ 4. Lo que espera reposición entra por su devolución
select pg_temp.validar('ocr', 'm6', 8, 'Llegaron 8; faltan 2');
select public.devolver_al_proveedor(pg_temp.id('dev'), pg_temp.id('m6'), 3, 'GR-650', 'Llegaron abollados', true);
select test.afirmar(pg_temp.ofrece('ocr') = '2/true',
  'devueltos 3 que el proveedor repone, se ofrecen los 2 que faltaban y no los 3 de la reposición');
select test.debe_fallar($$ select pg_temp.recibir('m7', 'ocr', 3) $$, 'la reposición no se recibe como compra', 'supera lo pendiente');
select public.recibir_reposicion(pg_temp.id('rep'), pg_temp.id('dev'), 3, 'T001-652');
select test.afirmar(pg_temp.recibir('m7', 'ocr', 2) = pg_temp.id('m7') and pg_temp.control('ocr') = 'LLEGO',
  'con la reposición y lo que faltaba, la OC queda en «Llegó»');
reset role;

rollback;
