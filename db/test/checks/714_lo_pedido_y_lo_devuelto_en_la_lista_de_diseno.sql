-- La lista de Diseño dice lo que ya va en un requerimiento y descuenta lo que volvió
-- al proveedor (migración 20270111300000).
--
--   1. Diseño pone 4 planchas, 5 discos y 2 pernos. Nadie los pidió: pedido 0.
--   2. El área pide 4 planchas y 3 discos: la lista lo dice, y los pernos siguen en 0.
--      Lo que pide otro código no cuenta aquí.
--   3. Almacén tiene 1 plancha y Logística compra las otras 3 en otra marca: de las
--      planchas queda pedida la que Almacén tenía. Rechazada la compra, vuelven las 4.
--   4. Anulado el RQ, la lista vuelve a decir que nadie los pidió. Lo que sale deja de
--      estar pedido en el acto, con el RQ todavía abierto: de 2 sale 1 y queda pedida 1;
--      si la devuelven, vuelven a ser 2. De 4, con 1 en Almacén y 3 compradas, sale la
--      que había y ya no queda nada pedido.
--   5. Dos códigos compran 7 planchas de otra marca. Vuelven 2 al proveedor: mientras
--      las repone, siguen compradas; si no las repone, dejan de estarlo, vuelven a
--      figurar como pedidas y cada código lee lo mismo que su costeo.
--   6. Compradas otra vez, se leen las 7, no 9. La línea que vuelve entera ya no es
--      compra ni va en lugar de nada.
--   7. Lo que Almacén prestó de un código a otro y ya se pidió reponer se cuenta una vez:
--      de 8 chapas prestaron 3, y siguen siendo 8 las pedidas, no 11. Compradas las 3,
--      quedan 5, y nada cuando salen. Repuesto con lo que había en almacén, sigue pedido
--      lo mismo. Si lo prestado es la otra marca que se compró, las chapas que Almacén
--      tiene siguen pedidas.
--   8. Si lo comprado sale primero, queda pedida la que Almacén tenía. Con los RQ ya
--      entregados, uno con faltante, no queda nada pedido, y si después vuelve una al
--      proveedor la lista lee lo mismo que el costeo. Anulada la OC ya aprobada, todo
--      vuelve a estar pedido.
--
-- Cada paso con el puesto que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000046', 'PRUEBAS RQ S.A.C.' where not exists (select 1 from public.empresa);
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'GERENTE:GGE', 'CONDUCTOR:LOG', 'DISENO:DIS'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.714@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 714', lower(split_part(v, ':', 1)) || '.714@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform test.afirmar((select count(*) = 6 from public.usuarios where apellidos = 'Check 714'), 'las seis cuentas de la prueba existen');
  foreach v in array array['rqa', 'rqb', 'rqc', 'rqd', 'rqe', 'rqf', 'rqg', 'rqi', 'rqj', 'rqk', 'rql', 'rqm', 'rqn', 'repo', 'repo2', 'repo3',
                           'oc1', 'oc2', 'oc3', 'oc4', 'oc5', 'oc6', 'oc7', 'oc8', 'oc9', 'oc10', 'ing', 'ing4', 'ing6', 'ing7', 'ing9', 'ing10', 'dev', 'dev4', 'dev7',
                           'sal', 'sal2', 'sal3', 'sal7', 'sal8', 'sal9', 'sal10', 'pre', 'pre2', 'pre3'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  foreach v in array array['pla:Plancha 714', 'dis:Disco 714', 'per:Perno 714', 'cha:Chapa 714', 'otra:Plancha de otra marca 714'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    select 'CHK714-' || upper(split_part(v, ':', 1)), split_part(v, ':', 2),
           (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
           (select id from public.unidades_medida where codigo = 'UND')
    returning id into v_id;
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  insert into public.unidades (placa, tipo_vehiculo, marca, codigo_interno, activo)
  select 'CH' || x || '-714', 'CAMION', 'Volvo', 'CHK714_' || x, true from unnest(array['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N']) x;
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select r, 'PROVEEDOR DE PRUEBA 714', 'Av. Argentina 714, Lima', '999 333 714'
    from (select '20999714' || lpad(n::text, 3, '0') as r from generate_series(0, 999) n) x
   where public.ruc_es_valido(r) order by r limit 1;
  perform set_config('prueba.prov', (select id::text from public.proveedores where razon_social = 'PROVEEDOR DE PRUEBA 714'), true);
  -- Gerencia aprueba todas las compras, desde S/ 0.
  update public.regla_aprobacion_compras set activa = true, monto_desde = 0,
         rol_aprobador_id = (select id from public.roles where codigo = 'GERENTE') where unica;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid; $$;

-- El área pide: «pla:4», «dis:3». El RQ queda sin revisar.
create or replace function pg_temp.pedir(p_rq text, p_codigo text, variadic p_que text[]) returns void language plpgsql as $$
begin
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('area_mtz'), p_codigo, 'Trabajo de la prueba 714', null,
    (select jsonb_agg(jsonb_build_object('material_id', pg_temp.id(split_part(x, ':', 1)), 'cantidad', split_part(x, ':', 2)::numeric) order by n)
       from unnest(p_que) with ordinality t(x, n)));
  reset role;
end $$;
-- Almacén dice cuánto tiene de cada insumo, en el orden del RQ.
create or replace function pg_temp.hay(p_rq text, variadic p_stock numeric[]) returns void language plpgsql as $$
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.rq_revisar_stock(pg_temp.id(p_rq), (select jsonb_agg(jsonb_build_object('item', n, 'en_stock', x) order by n)
                                                       from unnest(p_stock) with ordinality t(x, n)), 'Revisado en la prueba');
  reset role;
end $$;
-- Logística compra la plancha de otra marca, para las planchas y chapas que faltan en esos RQ.
create or replace function pg_temp.comprar(p_oc text, p_cantidad numeric, variadic p_rqs text[]) returns void language plpgsql as $$
begin
  perform pg_temp.como('comprador');
  set local role authenticated;
  perform public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('otra'), 'cantidad', p_cantidad, 'precio', 10,
      'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l
                   where l.requerimiento_id in (select pg_temp.id(x) from unnest(p_rqs) x)
                     and l.material_id in (pg_temp.id('pla'), pg_temp.id('cha')) and l.orden_compra_detalle_id is null))),
    pg_temp.id('prov'), null, null, 'CONTADO', 0, 'PEN', true);
  reset role;
end $$;
-- Gerencia la aprueba, el conductor la recoge y Almacén la recibe entera.
create or replace function pg_temp.recibir(p_oc text, p_ing text) returns void language plpgsql as $$
declare v_ing jsonb;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.aprobar_compra(pg_temp.id(p_oc));
  reset role;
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
  select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', pg_temp.id(p_ing), 'cantidad', i.cantidad)) into v_ing
    from public.ingresos_pendientes_almacen i where i.orden_compra_id = pg_temp.id(p_oc);
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.validar_ingresos_compra(pg_temp.id(p_oc), v_ing, null);
  reset role;
end $$;
create or replace function pg_temp.devolver(p_dev text, p_ing text, p_cantidad numeric, p_se_repone boolean) returns void language plpgsql as $$
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.devolver_al_proveedor(pg_temp.id(p_dev), pg_temp.id(p_ing), p_cantidad, 'GR-714', 'Llegaron dobladas', p_se_repone);
  reset role;
end $$;

-- La foto que Almacén sube con cada salida.
create or replace function pg_temp.foto(p_sal text) returns text language plpgsql as $$
declare v_foto text := auth.uid()::text || '/' || pg_temp.id(p_sal) || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('evidencias-almacen', v_foto, auth.uid(), auth.uid()::text, '{"mimetype": "image/jpeg", "size": 2048}');
  return v_foto;
end $$;
-- Almacén entrega para la plancha o la chapa de ese RQ: la pedida, o la que diga p_material.
create or replace function pg_temp.entregar(p_sal text, p_rq text, p_cantidad numeric, p_material text default 'pla') returns void language plpgsql as $$
declare v_linea uuid := (select l.id from public.requerimiento_lineas l
                          where l.requerimiento_id = pg_temp.id(p_rq) and l.material_id in (pg_temp.id('pla'), pg_temp.id('cha')));
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.registrar_salida_material(pg_temp.id(p_sal), pg_temp.id(p_material), p_cantidad, null, null, 'Para el taller', 'Operario de prueba', pg_temp.foto(p_sal), v_linea);
  reset role;
end $$;
-- Entran chapas al almacén, sin dueño.
create or replace function pg_temp.entran_chapas(p_cantidad numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.id('cha'), p_cantidad, 'INGRESO_GENERAL', 'Ingreso de la prueba', 10, 'PEN', null);
  reset role;
end $$;
-- Almacén presta chapas (u otro material) de un código a la unidad H, y Requerimientos pide reponerlas.
create or replace function pg_temp.prestar(p_sal text, p_dueno text, p_cantidad numeric, p_material text default 'cha') returns void language plpgsql as $$
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.registrar_prestamo_entre_codigos(pg_temp.id(p_sal), pg_temp.id(p_material), p_cantidad, null, 'CHK714_H', 'Salida urgente para la H',
    'Operario de prueba', pg_temp.foto(p_sal), null, jsonb_build_array(jsonb_build_object('codigo', p_dueno, 'cantidad', p_cantidad)), 'La H sale hoy y la suya no llega');
  reset role;
end $$;
create or replace function pg_temp.reponer(p_rq text, p_sal text) returns void language plpgsql as $$
declare v_prestamo uuid := (select id from public.prestamos_entre_codigos where movimiento_id = pg_temp.id(p_sal));
begin
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform public.registrar_rq_de_reposicion(v_prestamo, pg_temp.id(p_rq), pg_temp.id('area_mtz'), 'Reposición de lo prestado a la H', null);
  reset role;
end $$;
create or replace function pg_temp.listo(p_rq text) returns void language plpgsql as $$
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.rq_marcar_listo_en_almacen(pg_temp.id(p_rq), null);
  reset role;
end $$;

-- Lo que lee la pantalla de Diseño: «Disco 714: pedido 3 · Plancha 714: pedido 4», sin lo que no se pidió ni se compró.
create or replace function pg_temp.lista(p_codigo text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como('diseno');
  set local role authenticated;
  select coalesce(string_agg(m.material || ':' || case when m.pedido > 0 then ' pedido ' || trim_scale(m.pedido) else '' end
                             || case when m.comprado > 0 then ' comprado ' || trim_scale(m.comprado) else '' end
                             || case when m.salido > 0 then ' salió ' || trim_scale(m.salido) else '' end, ' · ' order by m.material)
                    filter (where m.pedido > 0 or m.comprado > 0 or m.salido > 0), 'nada')
    into v from public.codigo_interno_materiales_comparados(p_codigo) m;
  reset role;
  return v;
end $$;
create or replace function pg_temp.reemplazos(p_codigo text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como('diseno');
  set local role authenticated;
  select coalesce(string_agg(trim_scale(p.cantidad)::text, ' · '), 'nada') into v from public.codigo_interno_reemplazos_de_material(p_codigo) p;
  reset role;
  return v;
end $$;
-- Las compras del código en el Costeo, que son todas de planchas a S/ 10.
create or replace function pg_temp.planchas_en_costeo(p_codigo text) returns numeric language plpgsql as $$
declare v numeric;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select coalesce(sum(c.monto), 0) / 10 into v from public.codigo_interno_costeo(p_codigo) c where c.fuente = 'COMPRAS';
  reset role;
  return v;
end $$;

-- La aprobación de cada OC se decide al cerrar la transacción; aquí, en el acto.
set constraints all immediate;

-- ============================================ 1. Diseño pone su lista; nadie la pidió
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(null, 'CHK714_A', pg_temp.id('pla'), 4, null, null);
select public.guardar_material_codigo(null, 'CHK714_A', pg_temp.id('dis'), 5, null, null);
select public.guardar_material_codigo(null, 'CHK714_A', pg_temp.id('per'), 2, null, null);
select public.guardar_material_codigo(null, 'CHK714_B', pg_temp.id('pla'), 4, null, null);
select public.guardar_material_codigo(null, 'CHK714_C', pg_temp.id('pla'), 3, null, null);
select public.guardar_material_codigo(null, 'CHK714_D', pg_temp.id('per'), 9, null, null);
select public.guardar_material_codigo(null, 'CHK714_E', pg_temp.id('pla'), 2, null, null);
select public.guardar_material_codigo(null, 'CHK714_F', pg_temp.id('pla'), 4, null, null);
reset role;
select test.afirmar(pg_temp.lista('CHK714_A') = 'nada', 'sin RQ, nada está pedido');

-- ============================================ 2. El área pide una parte
select pg_temp.pedir('rqa', 'CHK714_A', 'pla:4', 'dis:3');
select pg_temp.pedir('rqd', 'CHK714_D', 'per:9');
select test.afirmar(pg_temp.lista(' chk714_a ') = 'Disco 714: pedido 3 · Plancha 714: pedido 4',
  'la lista dice lo que va en el RQ; los pernos que pidió otro código no son suyos: ' || pg_temp.lista(' chk714_a '));

-- ============================================ 3. La compra saca de lo pedido lo que cubre
select pg_temp.hay('rqa', 1, 0);
select pg_temp.comprar('oc1', 3, 'rqa');
select test.afirmar(pg_temp.lista('CHK714_A') = 'Disco 714: pedido 3 · Plancha 714: pedido 1 · Plancha de otra marca 714: comprado 3',
  'de las planchas queda pedida la que Almacén tenía: ' || pg_temp.lista('CHK714_A'));
select pg_temp.como('gerente');
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc1'), 'La otra marca no sirve para el piso');
reset role;
select test.afirmar(pg_temp.lista('CHK714_A') = 'Disco 714: pedido 3 · Plancha 714: pedido 4', 'rechazada la compra, vuelven a estar solo pedidas');

-- ============================================ 4. El RQ que ya no trae nada
select test.afirmar(pg_temp.lista('CHK714_D') = 'Perno 714: pedido 9', 'los pernos de D están pedidos: ' || pg_temp.lista('CHK714_D'));
select pg_temp.como('requerimientos');
set local role authenticated;
select public.anular_requerimiento(pg_temp.id('rqd'), 'Se pidió por error');
reset role;
select test.afirmar(pg_temp.lista('CHK714_D') = 'nada', 'anulado su RQ, los pernos de D no los pide nadie: ' || pg_temp.lista('CHK714_D'));

-- El de E está entero en Almacén: pedido hasta que sale, y lo que sale ya no lo está.
select pg_temp.como('almacenero');
set local role authenticated;
select public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.id('pla'), 3, 'INGRESO_GENERAL', 'Ingreso de la prueba', 10, 'PEN', null);
reset role;
select pg_temp.pedir('rqe', 'CHK714_E', 'pla:2');
select pg_temp.hay('rqe', 2);
select test.afirmar(pg_temp.lista('CHK714_E') = 'Plancha 714: pedido 2', 'lo que Almacén tiene separado sigue pedido hasta que sale: ' || pg_temp.lista('CHK714_E'));
select pg_temp.entregar('sal', 'rqe', 1);
select test.afirmar(pg_temp.lista('CHK714_E') = 'Plancha 714: pedido 1 salió 1', 'salió una y falta la otra, no dos: ' || pg_temp.lista('CHK714_E'));
select pg_temp.como('almacenero');
set local role authenticated;
select public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.id('pla'), 1, 'DEVOLUCION', 'Devuelta en la prueba', null, 'PEN', pg_temp.id('sal'));
reset role;
select test.afirmar(pg_temp.lista('CHK714_E') = 'Plancha 714: pedido 2', 'devuelta, vuelven a faltar las dos: ' || pg_temp.lista('CHK714_E'));
select pg_temp.entregar('sal2', 'rqe', 2);
select test.afirmar(pg_temp.lista('CHK714_E') = 'Plancha 714: salió 2', 'salieron las dos y su RQ sigue abierto: ya no está pedido: ' || pg_temp.lista('CHK714_E'));
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_marcar_listo_en_almacen(pg_temp.id('rqe'), null);
select public.rq_marcar_entregado(pg_temp.id('rqe'), 'Lo recogió el operario');
reset role;
select test.afirmar(pg_temp.lista('CHK714_E') = 'Plancha 714: salió 2', 'y entregado, dice lo mismo: ' || pg_temp.lista('CHK714_E'));

-- El de F: una en Almacén y tres por comprar. Al salir la que había, no queda nada pedido.
select pg_temp.pedir('rqf', 'CHK714_F', 'pla:4');
select pg_temp.hay('rqf', 1);
select pg_temp.comprar('oc5', 3, 'rqf');
select test.afirmar(pg_temp.lista('CHK714_F') = 'Plancha 714: pedido 1 · Plancha de otra marca 714: comprado 3', 'de F queda pedida la que hay en Almacén: ' || pg_temp.lista('CHK714_F'));
select pg_temp.entregar('sal3', 'rqf', 1);
select test.afirmar(pg_temp.lista('CHK714_F') = 'Plancha 714: salió 1 · Plancha de otra marca 714: comprado 3', 'salió la que había: las otras tres ya se compraron: ' || pg_temp.lista('CHK714_F'));

-- ============================================ 5. Lo que vuelve al proveedor
select pg_temp.pedir('rqb', 'CHK714_B', 'pla:4');
select pg_temp.hay('rqb', 0);
select pg_temp.pedir('rqc', 'CHK714_C', 'pla:3');
select pg_temp.hay('rqc', 0);
select pg_temp.comprar('oc2', 7, 'rqb', 'rqc');
select pg_temp.recibir('oc2', 'ing');
select pg_temp.devolver('dev', 'ing', 2, true);
select test.afirmar(pg_temp.lista('CHK714_B') = 'Plancha de otra marca 714: comprado 4' and pg_temp.lista('CHK714_C') = 'Plancha de otra marca 714: comprado 3',
  'lo que el proveedor va a reponer sigue comprado: ' || pg_temp.lista('CHK714_B') || ' / ' || pg_temp.lista('CHK714_C'));

select pg_temp.como('almacenero');
set local role authenticated;
select public.dejar_de_esperar_reposicion(pg_temp.id('dev'), 'El proveedor ya no tiene esa plancha');
reset role;
select test.afirmar(
  (select sum(m.comprado) = 5 and sum(m.pedido) = 2 from (select pg_temp.como('diseno')) s, unnest(array['CHK714_B', 'CHK714_C']) c,
          public.codigo_interno_materiales_comparados(c) m),
  'de las 7, dos volvieron: se leen 5 compradas y 2 otra vez pedidas: ' || pg_temp.lista('CHK714_B') || ' / ' || pg_temp.lista('CHK714_C'));
select test.afirmar(pg_temp.planchas_en_costeo(c) = (select sum(m.comprado) from (select pg_temp.como('diseno')) s, public.codigo_interno_materiales_comparados(c) m),
  c || ': la lista lee lo mismo que el costeo') from unnest(array['CHK714_B', 'CHK714_C']) c;
select test.afirmar(pg_temp.reemplazos('CHK714_B') = trim_scale(pg_temp.planchas_en_costeo('CHK714_B'))::text
    and pg_temp.reemplazos('CHK714_C') = trim_scale(pg_temp.planchas_en_costeo('CHK714_C'))::text,
  'y lo que va en lugar de la plancha, también: ' || pg_temp.reemplazos('CHK714_B') || ' / ' || pg_temp.reemplazos('CHK714_C'));

-- ============================================ 6. Comprado otra vez, y la línea que vuelve entera
select pg_temp.comprar('oc3', 2, 'rqb', 'rqc');
select test.afirmar(pg_temp.lista('CHK714_B') = 'Plancha de otra marca 714: comprado 4' and pg_temp.lista('CHK714_C') = 'Plancha de otra marca 714: comprado 3',
  'compradas otra vez, son 7 y no 9: ' || pg_temp.lista('CHK714_B') || ' / ' || pg_temp.lista('CHK714_C'));

select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_material_codigo(null, 'CHK714_D', pg_temp.id('pla'), 6, null, null);
reset role;
select pg_temp.pedir('rqa2', 'CHK714_D', 'pla:6') from (select set_config('prueba.rqa2', gen_random_uuid()::text, true)) s;
select pg_temp.hay('rqa2', 0);
select pg_temp.comprar('oc4', 6, 'rqa2');
select pg_temp.recibir('oc4', 'ing4');
select test.afirmar(pg_temp.reemplazos('CHK714_D') = '6', 'las 6 de D van en lugar de la plancha: ' || pg_temp.reemplazos('CHK714_D'));
select pg_temp.devolver('dev4', 'ing4', 6, false);
select test.afirmar(pg_temp.lista('CHK714_D') = 'Plancha 714: pedido 6' and pg_temp.reemplazos('CHK714_D') = 'nada',
  'vueltas las 6 sin reposición, no son compra ni reemplazo: vuelven a estar pedidas: ' || pg_temp.lista('CHK714_D') || ' / ' || pg_temp.reemplazos('CHK714_D'));

-- ============================================ 7. Lo prestado a otro código
select pg_temp.como('diseno');
set local role authenticated;
-- (de sobra, para que la reposición no espere el visto por pasarse del metrado)
select public.guardar_material_codigo(null, x, pg_temp.id('cha'), 20, null, null) from unnest(array['CHK714_G', 'CHK714_I', 'CHK714_J', 'CHK714_K', 'CHK714_L', 'CHK714_M', 'CHK714_N']) x;
reset role;
select pg_temp.entran_chapas(5);
select pg_temp.pedir('rqn', 'CHK714_N', 'cha:8');
select pg_temp.hay('rqn', 5);
select pg_temp.comprar('oc10', 3, 'rqn');
select pg_temp.recibir('oc10', 'ing10');
select pg_temp.prestar('pre3', 'CHK714_N', 3, 'otra');
select pg_temp.reponer('repo3', 'pre3');
select test.afirmar(pg_temp.lista('CHK714_N') = 'Chapa 714: pedido 5 · Plancha de otra marca 714: pedido 3 comprado 3',
  'prestadas las 3 de otra marca, las 5 chapas que Almacén le tiene siguen pedidas: ' || pg_temp.lista('CHK714_N'));

select pg_temp.entran_chapas(8);
select pg_temp.pedir('rqg', 'CHK714_G', 'cha:8');
select pg_temp.hay('rqg', 8);
select pg_temp.prestar('pre', 'CHK714_G', 3);
select test.afirmar(pg_temp.lista('CHK714_G') = 'Chapa 714: pedido 8', 'prestadas 3 y sin pedir su reposición, a G le siguen faltando las 8: ' || pg_temp.lista('CHK714_G'));
select pg_temp.reponer('repo', 'pre');
select test.afirmar(pg_temp.lista('CHK714_G') = 'Chapa 714: pedido 8', 'pedida la reposición, son 8 y no 11: ' || pg_temp.lista('CHK714_G'));
select pg_temp.hay('repo', 0);
select pg_temp.comprar('oc6', 3, 'repo');
select test.afirmar(pg_temp.lista('CHK714_G') = 'Chapa 714: pedido 5 · Plancha de otra marca 714: comprado 3',
  'compradas las 3 que se prestaron, quedan pedidas las 5 que Almacén tiene: ' || pg_temp.lista('CHK714_G'));
select pg_temp.recibir('oc6', 'ing6');
select pg_temp.listo('repo');
select test.afirmar((select p.estado = 'REPUESTO' from public.prestamos_entre_codigos p where p.movimiento_id = pg_temp.id('pre'))
                    and pg_temp.lista('CHK714_G') = 'Chapa 714: pedido 5 · Plancha de otra marca 714: comprado 3',
  'y repuesto el préstamo, la lista dice lo mismo: ' || pg_temp.lista('CHK714_G'));
select pg_temp.entregar('sal10', 'rqg', 5, 'cha');
select test.afirmar(pg_temp.lista('CHK714_G') = 'Chapa 714: salió 5 · Plancha de otra marca 714: comprado 3',
  'salidas las 5 que quedaban, las 3 prestadas ya no se esperan por su RQ: ' || pg_temp.lista('CHK714_G'));

select pg_temp.entran_chapas(2);
select pg_temp.pedir('rqi', 'CHK714_I', 'cha:2');
select pg_temp.hay('rqi', 2);
select pg_temp.prestar('pre2', 'CHK714_I', 1);
select pg_temp.reponer('repo2', 'pre2');
select test.afirmar(pg_temp.lista('CHK714_I') = 'Chapa 714: pedido 2', 'de las 2 de I se prestó una y se pidió otra vez: son 2: ' || pg_temp.lista('CHK714_I'));
select pg_temp.entran_chapas(1);
select pg_temp.hay('repo2', 1);
select test.afirmar((select p.estado = 'REPUESTO' from public.prestamos_entre_codigos p where p.movimiento_id = pg_temp.id('pre2'))
                    and pg_temp.lista('CHK714_I') = 'Chapa 714: pedido 2',
  'repuesta con una que entró al almacén, a I le siguen faltando sus 2: ' || pg_temp.lista('CHK714_I'));

-- ============================================ 8. Lo comprado que sale, y la OC aprobada que se anula
select pg_temp.entran_chapas(1);
select pg_temp.pedir('rqm', 'CHK714_M', 'cha:4');
select pg_temp.hay('rqm', 1);
select pg_temp.comprar('oc9', 3, 'rqm');
select pg_temp.recibir('oc9', 'ing9');
select pg_temp.entregar('sal9', 'rqm', 3, 'otra');
select test.afirmar(pg_temp.lista('CHK714_M') = 'Chapa 714: pedido 1 · Plancha de otra marca 714: comprado 3 salió 3',
  'salieron primero las 3 compradas: falta la chapa que Almacén tenía: ' || pg_temp.lista('CHK714_M'));

select pg_temp.pedir('rqj', 'CHK714_J', 'cha:4');
select pg_temp.hay('rqj', 0);
select pg_temp.pedir('rqk', 'CHK714_K', 'cha:3');
select pg_temp.hay('rqk', 0);
select pg_temp.comprar('oc7', 7, 'rqj', 'rqk');
select pg_temp.recibir('oc7', 'ing7');
select pg_temp.entregar('sal7', 'rqj', 4, 'otra');
select pg_temp.entregar('sal8', 'rqk', 1, 'otra');
select pg_temp.listo(x) from unnest(array['rqj', 'rqk']) x;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_marcar_entregado(pg_temp.id('rqj'), 'Lo recogió el operario');
select public.rq_entregar_con_faltante(pg_temp.id('rqk'), 'Lo recogió el operario', 'El taller ya no necesita las otras dos');
reset role;
select test.afirmar(pg_temp.lista('CHK714_J') = 'Plancha de otra marca 714: comprado 4 salió 4' and pg_temp.lista('CHK714_K') = 'Plancha de otra marca 714: comprado 3 salió 1',
  'entregados los dos, uno con faltante, no queda nada pedido: ' || pg_temp.lista('CHK714_J') || ' / ' || pg_temp.lista('CHK714_K'));
select pg_temp.devolver('dev7', 'ing7', 1, false);
select test.afirmar(pg_temp.planchas_en_costeo(c) = (select sum(m.comprado) from (select pg_temp.como('diseno')) s, public.codigo_interno_materiales_comparados(c) m)
                    and (select sum(m.pedido) = 0 from (select pg_temp.como('diseno')) s, public.codigo_interno_materiales_comparados(c) m),
  c || ': una volvió al proveedor y la lista lee lo mismo que el costeo: ' || pg_temp.lista(c)) from unnest(array['CHK714_J', 'CHK714_K']) c;

select pg_temp.entran_chapas(1);
select pg_temp.pedir('rql', 'CHK714_L', 'cha:3');
select pg_temp.hay('rql', 1);
select pg_temp.comprar('oc8', 2, 'rql');
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc8'));
reset role;
select test.afirmar(pg_temp.lista('CHK714_L') = 'Chapa 714: pedido 1 · Plancha de otra marca 714: comprado 2', 'aprobada la OC, falta la que Almacén tiene: ' || pg_temp.lista('CHK714_L'));
select pg_temp.como('gerente');
set local role authenticated;
select public.anular_orden_compra(pg_temp.id('oc8'), 'El proveedor ya no tiene la plancha');
reset role;
select test.afirmar(pg_temp.lista('CHK714_L') = 'Chapa 714: pedido 3', 'anulada, vuelven a estar pedidas las 3: ' || pg_temp.lista('CHK714_L'));

-- ============================================ 9. Quién lo ve
select pg_temp.como('conductor');
set local role authenticated;
select test.debe_fallar($q$select * from public.codigo_interno_materiales_comparados('CHK714_A')$q$,
  'el conductor no ve lo que Diseño carga por código', 'No tienes permiso para ver los planos');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.codigo_interno_materiales_comparados(text)', 'execute')
                    and has_function_privilege('authenticated', 'public.codigo_interno_materiales_comparados(text)', 'execute')
                    and not has_function_privilege('authenticated', 'public.codigo_interno_compra_por_insumo(text)', 'execute'),
  'vuelta a crear, la función conserva sus permisos y la cuenta interna sigue cerrada');

rollback;
