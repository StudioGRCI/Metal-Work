-- Quitar un plano deja sus materiales en la lista de la OT, sin plano (migración
-- 20270111300000). Antes, con un material anotado, la llave vaciaba también la OT de la
-- línea y no se podía quitar. Lo que sigue sin poderse quitar dice por qué: el plano con
-- PDF, el que tiene piezas de antes, el que tiene un material ya pedido, el que dejaría
-- el mismo material en dos líneas y los de una OT cerrada. Y la lista dice de qué etapa
-- es cada material. Como Diseño, con `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cli uuid; v_ot uuid := gen_random_uuid();
begin
  v_id := gen_random_uuid();
  insert into auth.users (id, email) values (v_id, 'diseno.715@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
  select v_id, 'DISENO', 'Check 715', 'diseno.715@prueba.local', r.id, (select id from public.areas where codigo = 'DIS')
    from public.roles r where r.codigo = 'DISENO';
  perform set_config('prueba.diseno', v_id::text, true);
  perform test.afirmar(exists (select 1 from public.usuarios where apellidos = 'Check 715'), 'la cuenta de Diseño de la prueba existe');
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999715001', 'CLIENTE DE PRUEBA 715 S.A.C.') returning id into v_cli;
  insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  values (v_ot, '9715-2099', v_cli, (select id from public.sedes order by nombre limit 1), 'FABRICACION', 'NORMAL', 'Check 715 · quitar un plano', 'APROBADA');
  perform set_config('prueba.ot', v_ot::text, true);
  foreach v in array array['piso', 'techo', 'puerta', 'marco', 'viga', 'tolva', 'caja', 'autor', 'e1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  foreach v in array array['pla:Plancha de prueba 715', 'per:Perno de prueba 715', 'dis:Disco de prueba 715'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    select 'CHK715-' || upper(split_part(v, ':', 1)), split_part(v, ':', 2),
           (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
           (select id from public.unidades_medida where codigo = 'UND')
    returning id into v_id;
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
end $$;
create or replace function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid; $$;
-- «PISO: Plancha 4 · sin plano: Perno 2»
create or replace function pg_temp.lista() returns text language sql as $$
  select coalesce(string_agg(coalesce(p.numero_plano, 'sin plano') || ': ' || split_part(mat.descripcion, ' ', 1) || ' ' || trim_scale(m.cantidad), ' · '
                             order by p.numero_plano nulls last, mat.descripcion), 'vacía')
    from public.ot_materiales m join public.materiales mat on mat.id = m.material_id left join public.ot_planos p on p.id = m.plano_id
   where m.orden_id = pg_temp.id('ot');
$$;
create or replace function pg_temp.quitar(p text) returns text language sql as $$ select format('delete from public.ot_planos where id = %L', pg_temp.id(p)); $$;

-- ============================================ Diseño arma siete planos y su lista
do $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.diseno'), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.diseno'), 'role', 'authenticated')::text, true);
end $$;
set local role authenticated;
select public.guardar_etapas_libres(pg_temp.id('ot'),
  jsonb_build_array(jsonb_build_object('id', pg_temp.id('e1'), 'nombre', 'Armado', 'area_id', (select id from public.areas where codigo = 'PRD'), 'peso_pct', 40)), '[]', null);
insert into public.ot_equipo_diseno (id, orden_id, nombre, funcion, creado_por) values (pg_temp.id('autor'), pg_temp.id('ot'), 'PERSONA DE PRUEBA 715', 'RESPONSABLE', auth.uid());
insert into public.ot_planos (id, orden_id, etapa_id, integrante_diseno_id, numero_plano, nombre)
select pg_temp.id(x), pg_temp.id('ot'), pg_temp.id('e1'), pg_temp.id('autor'), upper(x), initcap(x) from unnest(array['piso', 'techo', 'puerta', 'marco', 'viga', 'tolva', 'caja']) x;
insert into public.ot_materiales (orden_id, plano_id, etapa_id, material_id, cantidad, area_destino, creado_por)
select pg_temp.id('ot'), pg_temp.id(split_part(x, ':', 1)), pg_temp.id('e1'), pg_temp.id(split_part(x, ':', 2)), split_part(x, ':', 3)::numeric, 'PRD', auth.uid()
  from unnest(array['piso:pla:4', 'piso:per:2', 'techo:per:8', 'puerta:dis:1']) x;
select test.afirmar(pg_temp.lista() = 'PISO: Perno 2 · PISO: Plancha 4 · PUERTA: Disco 1 · TECHO: Perno 8', 'la lista de la OT, por plano: ' || pg_temp.lista());
select test.afirmar((select count(*) = 4 and bool_and(v.etapa = 'Armado' and v.area = (select nombre from public.areas where codigo = 'PRD'))
                       from public.v_ot_materiales v where v.orden_id = pg_temp.id('ot')),
  'cada línea dice su etapa, aunque la haya puesto Diseño: ' || (select string_agg(coalesce(v.etapa, '—') || ' de ' || coalesce(v.area, '—'), ', ') from public.v_ot_materiales v where v.orden_id = pg_temp.id('ot')));

-- ============================================ 1. Se quita y sus materiales se quedan
delete from public.ot_planos where id = pg_temp.id('piso');
select test.afirmar(pg_temp.lista() = 'PUERTA: Disco 1 · TECHO: Perno 8 · sin plano: Perno 2 · sin plano: Plancha 4',
  'quitado el plano, sus materiales siguen en la OT, sin plano: ' || pg_temp.lista());
select test.afirmar((select count(*) = 4 from public.ot_materiales where orden_id = pg_temp.id('ot') and etapa_id = pg_temp.id('e1')), 'y cada uno conserva su OT y su etapa');

-- ============================================ 2. El mismo material no queda en dos líneas
select test.debe_fallar(pg_temp.quitar('techo'), 'el perno del techo ya está suelto: se dice cuál es',
  'El material «Perno de prueba 715» está en el plano TECHO (8 UND) y también en la lista sin plano (2 UND). En la pestaña Materiales deja una sola línea con el total y vuelve a quitar el plano.');
delete from public.ot_materiales where orden_id = pg_temp.id('ot') and plano_id is null and material_id = pg_temp.id('per');
update public.ot_materiales set cantidad = 10 where plano_id = pg_temp.id('techo');
delete from public.ot_planos where id = pg_temp.id('techo');
select test.afirmar(pg_temp.lista() = 'PUERTA: Disco 1 · sin plano: Perno 10 · sin plano: Plancha 4', 'con una sola línea por el total, el plano sí se quita: ' || pg_temp.lista());
reset role;

-- ============================================ 3. Lo que sigue sin poderse quitar, y por qué
-- El pedido a Almacén desde la OT y el PDF en Storage se arman a mano, y las piezas, que
-- hoy ya no se registran, como quedaron las de antes: aquí solo importa que existan.
do $$
declare v_rq uuid := gen_random_uuid();
begin
  insert into public.requerimientos_materiales (id, orden_id, area_destino, solicitado_por)
  values (v_rq, pg_temp.id('ot'), 'PRD', pg_temp.id('diseno'));
  insert into public.requerimiento_material_detalles (requerimiento_id, ot_material_id, cantidad_solicitada)
  select v_rq, m.id, m.cantidad from public.ot_materiales m
   where m.plano_id = pg_temp.id('puerta') or (m.orden_id = pg_temp.id('ot') and m.plano_id is null and m.material_id = pg_temp.id('per'));
  insert into public.ot_plano_versiones (id, plano_id, area_id, revision, nombre_archivo, ruta_storage, creado_por)
  values (gen_random_uuid(), pg_temp.id('marco'), (select id from public.areas where codigo = 'PRD'), 1, 'marco.pdf', 'planos/715/marco.pdf', pg_temp.id('diseno'));
  set local session_replication_role = replica;
  insert into public.ot_piezas (orden_id, plano_id, numero_pieza, nombre, mtz_inicio)
  values (pg_temp.id('ot'), pg_temp.id('viga'), 'V-1', 'Viga de prueba', current_date), (pg_temp.id('ot'), pg_temp.id('tolva'), 'T-1', 'Tolva de prueba', null);
  set local session_replication_role = origin;
end $$;
set local role authenticated;
select test.debe_fallar(pg_temp.quitar('puerta'), 'el plano con un material ya pedido no se quita',
  'El plano PUERTA («Puerta») no se puede quitar: su material «Disco de prueba 715» ya está en un requerimiento. Si el plano cambió, corrígelo o adjunta una nueva versión.');
-- El perno suelto ya se pidió: no se junta con el de la caja, que pasa a otro plano.
insert into public.ot_materiales (orden_id, plano_id, etapa_id, material_id, cantidad, area_destino, creado_por)
values (pg_temp.id('ot'), pg_temp.id('caja'), pg_temp.id('e1'), pg_temp.id('per'), 3, 'PRD', auth.uid());
select test.debe_fallar(pg_temp.quitar('caja'), 'ni el que repite un material que ya se pidió sin plano',
  'El material «Perno de prueba 715» está en el plano CAJA (3 UND) y también en la lista sin plano (10 UND), que ya está en un requerimiento y no se cambia. En la pestaña Materiales pasa lo de este plano a otro (si no hay, agrégalo) y vuelve a quitarlo.');
update public.ot_materiales set plano_id = pg_temp.id('puerta') where plano_id = pg_temp.id('caja');
delete from public.ot_planos where id = pg_temp.id('caja');
select test.afirmar(pg_temp.lista() = 'PUERTA: Disco 1 · PUERTA: Perno 3 · sin plano: Perno 10 · sin plano: Plancha 4', 'pasado a la puerta, la caja sí se quita: ' || pg_temp.lista());
select test.debe_fallar(pg_temp.quitar('marco'), 'ni el que ya tiene PDF',
  'El plano MARCO («Marco») ya tiene PDF y no se puede quitar. Una corrección se adjunta como nueva versión del mismo plano.');
select test.debe_fallar(pg_temp.quitar('viga'), 'ni el que el taller ya empezó',
  'El plano VIGA («Viga») ya tiene trabajo reportado por el taller y no se puede quitar.');
select test.debe_fallar(pg_temp.quitar('tolva'), 'ni el que tiene piezas de antes',
  'El plano TOLVA («Tolva») tiene piezas registradas y no se puede quitar.');
reset role;
select test.afirmar((select count(*) = 4 from public.ot_planos where orden_id = pg_temp.id('ot')), 'los cuatro siguen ahí');

-- La OT se entregó con la pantalla de Diseño todavía abierta.
do $$
begin
  set local session_replication_role = replica;
  delete from public.ot_piezas where plano_id = pg_temp.id('tolva');
  update public.ordenes_trabajo set estado = 'ENTREGADA' where id = pg_temp.id('ot');
  set local session_replication_role = origin;
end $$;
set local role authenticated;
select test.debe_fallar(pg_temp.quitar('tolva'), 'ni ninguno de una OT cerrada', 'La orden 9715-2099 ya está cerrada: sus planos no se quitan.');
reset role;

-- ============================================ 4. La etapa, igual: sola su columna
select test.afirmar((select bool_and(pg_get_constraintdef(oid) ~ ('SET NULL \(' || replace(conname, 'fk_ot_material_', '') || '_id\)$')) and count(*) = 2
                       from pg_constraint where conrelid = 'public.ot_materiales'::regclass and conname in ('fk_ot_material_plano', 'fk_ot_material_etapa')),
  'las dos llaves del material vacían solo su columna, nunca la OT');

rollback;
