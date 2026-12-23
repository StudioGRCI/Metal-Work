-- Lo que salió con un código que después se unió a otro también se devuelve
-- (migración 20270106110000).
--
--   1. Las entregas para devolver: las del material y las de sus códigos unidos,
--      con lo que falta por volver, sin las devueltas enteras ni las de otro.
--   2. Son todas: con más de 100 salidas del almacén, la más vieja sigue ahí.
--   3. La devolución entra al código que quedó, con el precio con que salió; no
--      pasa de lo entregado, ni entra a otro material, ni a otra unidad.
--   4. Quién entra: Almacén. Logística y Supervisión no.
--
-- Con la cuenta de Almacén y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(pg_temp.id(p)); end $$;
create function pg_temp.saldo(p text) returns numeric language sql as $$
  select existencia::numeric from public.v_existencias_materiales where material_id = pg_temp.id(p) $$;
create function pg_temp.devolver(p_id text, p_material text, p_salida text, p_cantidad numeric) returns uuid language sql as $$
  select public.registrar_ingreso_almacen(pg_temp.id(p_id), pg_temp.id(p_material), p_cantidad, 'DEVOLUCION', 'Vuelve del taller 661', null, 'PEN', pg_temp.id(p_salida)) $$;

do $$
declare v text; v_id uuid; v_cat uuid; v_und uuid; v_kg uuid;
begin
  foreach v in array array['ALMACENERO:alm:ALM', 'COMPRADOR:log:LOG', 'SUPERVISOR:sup:MTZ'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.661@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 661', split_part(v, ':', 2) || '.661@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 3))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  select id into v_und from public.unidades_medida where codigo = 'UND';
  select id into v_kg from public.unidades_medida where codigo = 'KG';
  select id into v_cat from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1;
  -- `nieto` se unió a `viejo` y `viejo` a `queda`; `kilos` también, pero se cuenta en KG.
  foreach v in array array['queda', 'viejo', 'nieto', 'kilos', 'otro'] loop
    v_id := gen_random_uuid();
    perform set_config('prueba.' || v, v_id::text, true);
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
    values (v_id, 'CHK661-' || upper(v), 'Disco ' || v || ' del check 661', v_cat, case when v = 'kilos' then v_kg else v_und end);
  end loop;
  foreach v in array array['s_viejo', 's_nieto', 's_kilos', 's_otro', 's_queda', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, cantidad_de_stock, precio_unitario, moneda, registrado_en)
select gen_random_uuid(), 'INGRESO', 500, pg_temp.id('alm'), pg_temp.id(m), 'SALDO_INICIAL', 'QA-661', 0, 7, 'PEN', now() - interval '60 days'
  from unnest(array['queda', 'viejo', 'nieto', 'kilos', 'otro']) m;
-- La del código viejo es la más antigua; después salieron 120 veces otros materiales.
insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, recibido_por_nombre, codigo_unidad, precio_unitario, moneda, registrado_en)
values (pg_temp.id('s_viejo'), 'SALIDA', 4, pg_temp.id('alm'), pg_temp.id('viejo'), 'SALIDA_GENERAL', 'Corte 661', 'Operario de prueba', 'CHK661_SR_1', 7, 'PEN', now() - interval '50 days'),
       (pg_temp.id('s_nieto'), 'SALIDA', 3, pg_temp.id('alm'), pg_temp.id('nieto'), 'SALIDA_GENERAL', 'Corte 661', 'Operario de prueba', 'CHK661_SR_1', 7, 'PEN', now() - interval '49 days'),
       (pg_temp.id('s_kilos'), 'SALIDA', 2, pg_temp.id('alm'), pg_temp.id('kilos'), 'SALIDA_GENERAL', 'Corte 661', 'Operario de prueba', 'CHK661_SR_1', 7, 'PEN', now() - interval '48 days'),
       (pg_temp.id('s_queda'), 'SALIDA', 5, pg_temp.id('alm'), pg_temp.id('queda'), 'SALIDA_GENERAL', 'Corte 661', 'Operario de prueba', 'CHK661_SR_1', 7, 'PEN', now() - interval '47 days'),
       (pg_temp.id('s_otro'), 'SALIDA', 2, pg_temp.id('alm'), pg_temp.id('otro'), 'SALIDA_GENERAL', 'Corte 661', 'Operario de prueba', 'CHK661_SR_1', 7, 'PEN', now() - interval '46 days');
insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia, recibido_por_nombre, codigo_unidad, registrado_en)
select gen_random_uuid(), 'SALIDA', 1, pg_temp.id('alm'), pg_temp.id('otro'), 'SALIDA_GENERAL', 'Salida ' || n, 'Operario de prueba', 'CHK661_SR_1', now() - interval '40 days' + n * interval '1 hour'
  from generate_series(1, 120) n;

-- ============================================ 1 y 2. La lista
select pg_temp.como('alm');
set local role authenticated;
select test.afirmar(public.mi_rol() = 'ALMACENERO' and not public.es_admin(), '1. devuelve con la cuenta de Almacén');
select test.afirmar((select array_agg(e.id) from public.entregas_para_devolver(pg_temp.id('queda')) e) = array[pg_temp.id('s_queda')],
  '1. antes de unir, solo las suyas');
do $$
declare v_viejo numeric := (select existencia::numeric from public.v_existencias_materiales where material_id = pg_temp.id('viejo'));
begin
  perform public.almacen_unir_repetidos(pg_temp.id('nieto'), pg_temp.id('viejo'), pg_temp.saldo('nieto') + v_viejo, pg_temp.saldo('nieto'), v_viejo);
  perform public.almacen_unir_repetidos(pg_temp.id('viejo'), pg_temp.id('queda'), pg_temp.saldo('viejo') + pg_temp.saldo('queda'), pg_temp.saldo('viejo'), pg_temp.saldo('queda'));
end $$;
reset role;
-- El par en KG entra a mano: la pantalla no une dos unidades distintas por su cuenta.
insert into public.materiales_repetidos (repetido_id, queda_id, estado, saldo_repetido, saldo_queda, saldo_final, resuelto_por, resuelto_en)
values (pg_temp.id('kilos'), pg_temp.id('queda'), 'UNIDO', 0, 0, 0, pg_temp.id('alm'), now());
select pg_temp.como('alm');
set local role authenticated;
select test.afirmar((select array_agg(e.id order by e.fecha desc) from public.entregas_para_devolver(pg_temp.id('queda')) e)
                    = array[pg_temp.id('s_queda'), pg_temp.id('s_nieto'), pg_temp.id('s_viejo')],
  '1. unidos, también las de los códigos que se retiraron; las de KG no');
select test.afirmar((select e.codigo = 'CHK661-VIEJO' and e.entregado = 4 and e.devuelto = 0 and e.destino = 'CHK661_SR_1' and e.recibio = 'Operario de prueba'
                       from public.entregas_para_devolver(pg_temp.id('queda')) e where e.id = pg_temp.id('s_viejo')),
  '1. cada una dice con qué código salió, cuánto, a qué unidad y quién lo recibió');
select test.afirmar((select count(*) = 121 and (array_agg(e.id order by e.fecha))[1] = pg_temp.id('s_otro') from public.entregas_para_devolver(pg_temp.id('otro')) e),
  '2. con 121 salidas están todas, también la más vieja');

-- ============================================ 3. La devolución
do $$
declare v_antes numeric := pg_temp.saldo('queda'); v public.movimientos_materiales%rowtype;
begin
  perform pg_temp.devolver('d1', 'queda', 's_viejo', 2);
  perform pg_temp.devolver('d1', 'queda', 's_viejo', 2);
  select * into v from public.movimientos_materiales where id = pg_temp.id('d1');
  perform test.afirmar(pg_temp.saldo('queda') = v_antes + 2 and v.material_id = pg_temp.id('queda') and v.devolucion_de = pg_temp.id('s_viejo') and v.precio_unitario = 7,
                       '3. vuelven 2 al que quedó, al precio con que salieron, una sola vez');
  perform test.afirmar((select e.devuelto = 2 and e.entregado = 4 from public.entregas_para_devolver(pg_temp.id('queda')) e where e.id = pg_temp.id('s_viejo')),
                       '3. y la lista dice que faltan 2');
end $$;
select test.debe_fallar($$select pg_temp.devolver('d2', 'queda', 's_viejo', 3)$$, '3. no vuelve más de lo que salió', 'supera lo entregado');
do $$
begin
  perform pg_temp.devolver('d3', 'queda', 's_viejo', 2);
  perform pg_temp.devolver('d4', 'queda', 's_nieto', 1);
  perform test.afirmar(not exists (select 1 from public.entregas_para_devolver(pg_temp.id('queda')) e where e.id = pg_temp.id('s_viejo')),
                       '3. la devuelta entera ya no se ofrece');
end $$;
select test.debe_fallar($$select pg_temp.devolver('d5', 'queda', 's_kilos', 1)$$, '3. 1 KG no entra como 1 UND', 'Selecciona la entrega original');
select test.debe_fallar($$select pg_temp.devolver('d5', 'queda', 's_otro', 1)$$, '3. ni lo de otro material', 'Selecciona la entrega original');
reset role;
-- La unión deshecha ya no cuenta.
update public.materiales_repetidos set estado = 'POR_VER', resuelto_en = null, resuelto_por = null where repetido_id = pg_temp.id('nieto');
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar($$select pg_temp.devolver('d6', 'queda', 's_nieto', 1)$$, '3. deshecha la unión, vuelve a su propio código', 'Selecciona la entrega original');
reset role;

-- ============================================ 4. Quién entra
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar(format('select * from public.entregas_para_devolver(%L)', pg_temp.id('queda')), '4. Logística no devuelve al almacén', 'almacen.recibir');
reset role;
select pg_temp.como('sup');
set local role authenticated;
select test.debe_fallar(format('select * from public.entregas_para_devolver(%L)', pg_temp.id('queda')), '4. Supervisión tampoco', 'almacen.recibir');
select test.debe_fallar(format('select * from public.materiales_unidos_a(%L)', pg_temp.id('queda')), '4. la de los códigos unidos es interna', 'permission denied');
reset role;

rollback;
