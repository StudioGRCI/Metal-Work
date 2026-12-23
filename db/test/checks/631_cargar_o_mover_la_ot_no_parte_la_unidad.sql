-- Cargar la OT o pasarla de unidad no deja el trabajo en otro código (migración
-- 20270103110000).
--   1. «Poner cliente» pasa la OT del taller a la unidad que el cliente ya tenía
--      con esa placa: el código con trabajo va con la OT. Si las dos unidades
--      tienen el suyo, vale el que lleva trabajo; si lo llevan las dos, no se
--      juntan y se dice qué hacer. Las otras OT del vehículo van con él o dicen qué
--      código tenían. El candado del código sigue cerrado para lo demás, también con
--      la marca puesta a mano.
--   2. Antes de cargar la OT de una cotización se pregunta por el código: el de su
--      OT anulada, el que ya tiene algo y el de otra unidad.
--   3. El código escrito con otro separador es el que ya está.
--   4. La factura de toda la cotización, registrada antes de sus OT.
--   5. «Editar OT» dice de qué OT es el código que ya tiene otra unidad.
--   6. Quién las llama.
-- Cada paso con el rol que lo da y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA631', 'Taller prueba 631') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA631' \gset
insert into public.clientes (tipo_documento, numero_documento, razon_social) values
  ('RUC', '20990000631', 'QA COMPRADOR 631'), ('RUC', '20990001631', 'QA OTRO COMPRADOR 631 S.A.C.');
select set_config('prueba.sede', :'sede_id', true),
       set_config('prueba.administracion', test.crear_usuario('Ana', 'Administración', 'adm631@demo.pe', 'ADMINISTRACION', :'sede_id')::text, true),
       set_config('prueba.gerente', test.crear_usuario('Gino', 'Gerente', 'ger631@demo.pe', 'GERENTE', :'sede_id')::text, true),
       set_config('prueba.ventas', test.crear_usuario('Vera', 'Ventas', 'ven631@demo.pe', 'VENDEDOR', :'sede_id')::text, true),
       set_config('prueba.contabilidad', test.crear_usuario('Celia', 'Contabilidad', 'con631@demo.pe', 'CONTABILIDAD', :'sede_id')::text, true),
       set_config('prueba.diseno', test.crear_usuario('Dora', 'Diseño', 'dis631@demo.pe', 'DISENO', :'sede_id')::text, true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000631'), true),
       set_config('prueba.otro_cliente', (select id::text from public.clientes where numero_documento = '20990001631'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia limit 1), true);
select set_config('prueba.' || k, gen_random_uuid()::text, true)
  from unnest(array['cot_a', 'cot_b', 'cot_c', 'cot_d', 'cot_e', 'ot_a1', 'ot_a1_bis', 'ot_a2', 'ot_b', 'ot_c', 'ot_d1', 'ot_e', 'factura',
    'ot_mueve_2', 'ot_mueve_anulada', 'ot_costo', 'u_costo', 'd_costo', 'ot_con_costo',
    'ot_mueve', 'ot_libre', 'ot_cambia', 'ot_dos', 'ot_con_ot', 'ot_cerrado', 'ot_sin', 'ot_de_la_placa',
    'u_mueve', 'u_libre', 'u_cambia', 'u_dos', 'u_con_ot', 'u_cerrado', 'u_sin',
    'd_mueve', 'd_libre', 'd_cambia', 'd_dos', 'd_con_ot', 'd_cerrado', 'd_sin',
    'ot_sep', 'u_sep', 'd_sep', 'ot_dos_sep', 'u_dos_sep', 'd_dos_sep', 'ot_par', 'u_par', 'd_par', 'ot_par_2', 'ot_par_suya', 'ot_libre_anulada', 'ot_ajena']) k;

create function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- «código · activa» de una unidad; y lo último del historial de una OT. Como dueño.
create function pg_temp.unidad(p_cual text) returns text language sql security definer as $$
  select coalesce(codigo_interno, 'sin código') || case when activo then ' · activa' else ' · inactiva' end
    from public.unidades where id = pg_temp.id(p_cual);
$$;
create function pg_temp.unidad_de(p_ot text) returns text language sql security definer as $$
  select u.codigo_interno from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot_' || p_ot);
$$;
create function pg_temp.historial(p_ot text) returns text language sql security definer as $$
  select descripcion from public.ot_bitacora where orden_id = pg_temp.id('ot_' || p_ot) order by creado_en desc, id desc limit 1;
$$;
-- Lo que se pregunta antes de cargar, una línea por pregunta.
create function pg_temp.pregunta(p_cot text, p_unidad integer, p_codigo text, p_ot text default null) returns text language plpgsql as $$
begin
  return (select string_agg(concat_ws(' / ', a.que, a.codigo, coalesce(a.ot, '-'), coalesce(a.lleva, '-')), ' | ')
            from public.antes_de_dar_el_codigo(pg_temp.id('cot_' || p_cot), p_unidad, p_codigo,
                   case when p_ot is null then gen_random_uuid() else pg_temp.id('ot_' || p_ot) end) a);
end $$;

-- ============================================ 1. «Poner cliente» no deja el código atrás
-- OT de antes, abiertas en el taller sin cliente (hoy el taller ya no abre OT).
-- La placa de cada una ya la tiene el cliente en otra unidad.
select test.como_usuario(pg_temp.id('administracion'));
set local session_replication_role = replica;
insert into public.unidades (id, cliente_id, placa, tipo_vehiculo, codigo_interno) values
  (pg_temp.id('u_mueve'), null, 'QA6311', 'CAMION', 'CHK631_MUEVE'),
  (pg_temp.id('d_mueve'), pg_temp.id('cliente'), 'QA6-311', 'CAMION', null),
  (pg_temp.id('u_libre'), null, 'QA6312', 'CAMION', 'CHK631_LIBRE'),
  (pg_temp.id('d_libre'), pg_temp.id('cliente'), 'QA6-312', 'CAMION', 'CHK631_LIBRE_SUYO'),
  (pg_temp.id('u_cambia'), null, 'QA6313', 'CAMION', 'CHK631_CAMBIA'),
  (pg_temp.id('d_cambia'), pg_temp.id('cliente'), 'QA6-313', 'CAMION', 'CHK631_CAMBIA_SUYO'),
  (pg_temp.id('u_dos'), null, 'QA6314', 'CAMION', 'CHK631_DOS'),
  (pg_temp.id('d_dos'), pg_temp.id('cliente'), 'QA6-314', 'CAMION', 'CHK631_DOS_SUYO'),
  (pg_temp.id('u_con_ot'), null, 'QA6315', 'CAMION', 'CHK631_CON_OT'),
  (pg_temp.id('d_con_ot'), pg_temp.id('cliente'), 'QA6-315', 'CAMION', 'CHK631_CON_OT_SUYO'),
  (pg_temp.id('u_cerrado'), null, 'QA6316', 'CAMION', 'CHK631_CERRADO'),
  (pg_temp.id('d_cerrado'), pg_temp.id('cliente'), 'QA6-316', 'CAMION', null),
  (pg_temp.id('u_sin'), null, 'QA6317', 'CAMION', null),
  (pg_temp.id('d_sin'), pg_temp.id('cliente'), 'QA6-317', 'CAMION', 'CHK631_SIN_SUYO'),
  (pg_temp.id('u_costo'), null, 'QA6319', 'CAMION', 'CHK631_COSTO'),
  (pg_temp.id('d_costo'), pg_temp.id('cliente'), 'QA6-319', 'CAMION', null),
  (pg_temp.id('u_sep'), null, 'QA6320', 'CAMION', 'CHK631_SEP_45'),
  (pg_temp.id('d_sep'), pg_temp.id('cliente'), 'QA6-320', 'CAMION', 'CHK631_SEP_SUYO'),
  (pg_temp.id('u_dos_sep'), null, 'QA6321', 'CAMION', 'CHK631_DOS_SEP'),
  (pg_temp.id('d_dos_sep'), pg_temp.id('cliente'), 'QA6-321', 'CAMION', 'CHK631_DOS_SEP_1'),
  (pg_temp.id('u_par'), null, 'QA6322', 'CAMION', 'CHK631_PAR'),
  (pg_temp.id('d_par'), pg_temp.id('cliente'), 'QA6-322', 'CAMION', null);
-- La que ese cliente ya no usaba.
update public.unidades set activo = false where id = pg_temp.id('d_sin');
insert into public.ordenes_trabajo (id, numero, sede_id, descripcion, abierta_en_taller, unidad_id)
select pg_temp.id('ot_' || x.cual), '6311' || x.n || '-2631', pg_temp.id('sede'), 'OT del taller sin cliente 631', true, pg_temp.id('u_' || x.cual)
  from unnest(array['mueve', 'libre', 'cambia', 'dos', 'con_ot', 'cerrado', 'sin', 'costo']) with ordinality x(cual, n);
insert into public.ordenes_trabajo (id, numero, sede_id, descripcion, cliente_id, unidad_id, estado)
values (pg_temp.id('ot_de_la_placa'), '63119-2631', pg_temp.id('sede'), 'La OT que ya tenía esa unidad 631', pg_temp.id('cliente'), pg_temp.id('d_con_ot'), 'APROBADA');
-- Otras dos del mismo vehículo que se mueve: una sigue abierta y sin cliente, la otra se anuló.
insert into public.ordenes_trabajo (id, numero, sede_id, descripcion, abierta_en_taller, unidad_id, estado, motivo_anulacion) values
  (pg_temp.id('ot_mueve_2'), '63161-2631', pg_temp.id('sede'), 'Otra OT del mismo vehículo 631', true, pg_temp.id('u_mueve'), 'APROBADA', null),
  (pg_temp.id('ot_mueve_anulada'), '63162-2631', pg_temp.id('sede'), 'La que se anuló 631', true, pg_temp.id('u_mueve'), 'ANULADA', 'Prueba 631'),
  (pg_temp.id('ot_libre_anulada'), '63165-2631', pg_temp.id('sede'), 'La que se anuló con el código que nadie usó 631', true, pg_temp.id('u_libre'), 'ANULADA', 'Prueba 631'),
  (pg_temp.id('ot_sep'), '63171-2631', pg_temp.id('sede'), 'Su trabajo está con otro separador 631', true, pg_temp.id('u_sep'), 'APROBADA', null),
  (pg_temp.id('ot_dos_sep'), '63166-2631', pg_temp.id('sede'), 'Los dos con trabajo, uno con otro separador 631', true, pg_temp.id('u_dos_sep'), 'APROBADA', null),
  (pg_temp.id('ot_par'), '63167-2631', pg_temp.id('sede'), 'Una de dos sin cliente 631', true, pg_temp.id('u_par'), 'APROBADA', null),
  (pg_temp.id('ot_par_2'), '63168-2631', pg_temp.id('sede'), 'La otra de dos sin cliente 631', true, pg_temp.id('u_par'), 'APROBADA', null),
  -- Sin cliente, en la unidad que ya es de uno.
  (pg_temp.id('ot_ajena'), '63169-2631', pg_temp.id('sede'), 'En la unidad de otro cliente 631', true, pg_temp.id('d_par'), 'APROBADA', null);
insert into public.ordenes_trabajo (id, numero, sede_id, descripcion, cliente_id, unidad_id, estado)
values (pg_temp.id('ot_par_suya'), '63170-2631', pg_temp.id('sede'), 'La que ya tenía la unidad sin código 631', pg_temp.id('cliente'), pg_temp.id('d_par'), 'APROBADA');
-- La OT entregada de antes, que cerró su costo en la OT.
insert into public.ordenes_trabajo (id, numero, sede_id, descripcion, cliente_id, unidad_id, estado)
values (pg_temp.id('ot_con_costo'), '63163-2631', pg_temp.id('sede'), 'La que cerró su costo 631', pg_temp.id('cliente'), pg_temp.id('d_costo'), 'ENTREGADA');
insert into public.ot_cierres_costo (orden_id, costo_pen, lineas, cerrado_por) values (pg_temp.id('ot_con_costo'), 1, '[]', gen_random_uuid());
-- La anulada no cuenta: su papel ya dice el código con que nació.
insert into public.ordenes_trabajo (numero, sede_id, descripcion, cliente_id, unidad_id, estado, motivo_anulacion)
values ('63164-2631', pg_temp.id('sede'), 'La OT anulada de esa unidad 631', pg_temp.id('cliente'), pg_temp.id('d_cambia'), 'ANULADA', 'Prueba 631');
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado)
select 'RQ-CHK-631-' || n, gen_random_uuid(), codigo, 'Prueba 631', 'POR_ATENDER'
  from unnest(array['CHK631_MUEVE', 'CHK631_CAMBIA', 'CHK631_DOS', 'CHK631_DOS_SUYO', 'CHK631_CON_OT', 'CHK631_CERRADO', 'CHK631_ADELANTADO', 'CHK631_AJENO', 'CHK631_COSTO', 'CHK631_ADELANTO_45',
    'CHK631_SEP/45', 'CHK631_DOS_SEP', 'CHK631_DOS_SEP/1']) with ordinality x(codigo, n);
insert into public.codigo_interno_cierres (codigo, costo_pen, por_fuente, cerrado_por) values ('CHK631_CERRADO', 1, '{}', pg_temp.id('gerente'));
set local session_replication_role = origin;

set local role authenticated;
select public.poner_cliente_a_orden(pg_temp.id('ot_mueve'), pg_temp.id('cliente'));
reset role;
select test.afirmar(pg_temp.unidad_de('mueve') = 'CHK631_MUEVE' and pg_temp.unidad('d_mueve') = 'CHK631_MUEVE · activa' and pg_temp.unidad('u_mueve') = 'sin código · inactiva',
  'la OT pasa a la unidad del cliente con su código y su trabajo (quedó «' || coalesce(pg_temp.unidad_de('mueve'), 'sin código') || '», y la de antes «' || pg_temp.unidad('u_mueve') || '»)');
select test.afirmar(pg_temp.historial('mueve') = 'Se le puso el cliente: QA COMPRADOR 631. La OT pasó a la unidad QA6-311 que ese cliente ya tenía registrada, con su código CHK631_MUEVE. También pasó la OT 63161-2631, que todavía espera su cliente.',
  'y el historial lo dice (dijo «' || pg_temp.historial('mueve') || '»)');
select test.afirmar(pg_temp.unidad_de('mueve_2') = 'CHK631_MUEVE' and (select cliente_id is null from public.ordenes_trabajo where id = pg_temp.id('ot_mueve_2'))
    and pg_temp.historial('mueve_2') = 'La OT pasó a la unidad QA6-311 de QA COMPRADOR 631: es el mismo vehículo de la OT 63111-2631, a la que se le puso ese cliente.',
  'la otra OT abierta del vehículo va con él y sigue esperando su cliente (dijo «' || coalesce(pg_temp.historial('mueve_2'), 'nada') || '»)');
select test.afirmar(pg_temp.unidad_de('mueve_anulada') is null
    and pg_temp.historial('mueve_anulada') = 'El código CHK631_MUEVE de su unidad pasó, con la OT 63111-2631, a la unidad QA6-311 de QA COMPRADOR 631.',
  'la anulada se queda, y su historial dice qué código tenía (dijo «' || coalesce(pg_temp.historial('mueve_anulada'), 'nada') || '»)');
set local role authenticated;
select public.poner_cliente_a_orden(pg_temp.id('ot_mueve_2'), pg_temp.id('cliente'));
reset role;
select test.afirmar(exists (select 1 from public.ot_bitacora where orden_id = pg_temp.id('ot_mueve_2') and descripcion = 'Se le puso el cliente: QA COMPRADOR 631.'),
  'y después recibe el suyo como cualquiera');

set local role authenticated;
select public.poner_cliente_a_orden(pg_temp.id('ot_libre'), pg_temp.id('cliente'));
select public.poner_cliente_a_orden(pg_temp.id('ot_cambia'), pg_temp.id('cliente'));
select public.poner_cliente_a_orden(pg_temp.id('ot_sin'), pg_temp.id('cliente'));
reset role;
select test.afirmar(pg_temp.unidad_de('libre') = 'CHK631_LIBRE_SUYO' and pg_temp.unidad('u_libre') = 'sin código · inactiva',
  'el código que nadie usó no se lleva: vale el de la unidad del cliente, y la desactivada lo suelta (quedó «' || pg_temp.unidad('u_libre') || '»)');
select test.afirmar(pg_temp.historial('libre_anulada') = 'Su unidad dejó el código CHK631_LIBRE, sin nada registrado: el vehículo sigue, con la OT 63112-2631, en la unidad QA6-312 de QA COMPRADOR 631.',
  'y la anulada que se queda en ella dice cuál tenía (dijo «' || coalesce(pg_temp.historial('libre_anulada'), 'nada') || '»)');
select test.afirmar(pg_temp.historial('libre') like '% ya tenía registrada. Desde ahora su código es CHK631_LIBRE_SUYO; CHK631_LIBRE no tenía nada registrado.',
  'y el historial dice los dos (dijo «' || pg_temp.historial('libre') || '»)');
select test.afirmar(pg_temp.unidad_de('cambia') = 'CHK631_CAMBIA' and pg_temp.unidad('u_cambia') = 'sin código · inactiva',
  'si la unidad del cliente no usó el suyo, queda con el que lleva el trabajo (quedó «' || pg_temp.unidad_de('cambia') || '»)');
select test.afirmar(pg_temp.historial('cambia') like '% ya tenía registrada, con su código CHK631_CAMBIA. Esa unidad llevaba CHK631_CAMBIA_SUYO, sin nada registrado.',
  'y el historial lo dice (dijo «' || pg_temp.historial('cambia') || '»)');
select test.afirmar(pg_temp.unidad_de('sin') = 'CHK631_SIN_SUYO' and pg_temp.historial('sin') like '% ya tenía registrada. Su código es CHK631_SIN_SUYO.',
  'la OT sin código pasa como siempre, y dice cuál tiene ahora');
select test.afirmar(pg_temp.unidad('d_sin') = 'CHK631_SIN_SUYO · activa', 'y la unidad del cliente que estaba desactivada vuelve a estar activa');

set local role authenticated;
select test.debe_fallar(format('select public.poner_cliente_a_orden(%L, %L)', pg_temp.id('ot_dos'), pg_temp.id('cliente')),
  'con trabajo en los dos códigos no se juntan',
  'La unidad QA6-314 de QA COMPRADOR 631 tiene la misma placa y otro código, y los dos ya tienen trabajo: CHK631_DOS (1 requerimiento) y CHK631_DOS_SUYO (1 requerimiento). Si es otro vehículo, una de las dos placas está mal: la de esa unidad la corrige Ventas en Unidades; la de la unidad de esta OT, el administrador del sistema.');
select test.debe_fallar(format('select public.poner_cliente_a_orden(%L, %L)', pg_temp.id('ot_costo'), pg_temp.id('cliente')),
  'ni toma código la unidad cuya OT ya cerró su costo',
  'La unidad QA6-319 de QA COMPRADOR 631 tiene la misma placa, y su OT 63163-2631 ya cerró su costo en la OT: no puede tomar el código CHK631_COSTO. Si es otro vehículo, una de las dos placas está mal');
select test.debe_fallar(format('select public.poner_cliente_a_orden(%L, %L)', pg_temp.id('ot_cerrado'), pg_temp.id('cliente')),
  'ni se mueve el código con el costo cerrado', 'Pídele a Gerencia que reabra su costo en Códigos internos y vuelve a poner el cliente.');
reset role;
select test.afirmar(pg_temp.unidad('u_dos') = 'CHK631_DOS · activa' and pg_temp.unidad('u_costo') = 'CHK631_COSTO · activa' and pg_temp.unidad('u_cerrado') = 'CHK631_CERRADO · activa'
    and not exists (select 1 from public.ordenes_trabajo where id in (pg_temp.id('ot_dos'), pg_temp.id('ot_costo'), pg_temp.id('ot_cerrado')) and cliente_id is not null),
  'y no queda nada a medias');

-- El trabajo escrito con otro separador también cuenta.
set local role authenticated;
select public.poner_cliente_a_orden(pg_temp.id('ot_sep'), pg_temp.id('cliente'));
select test.debe_fallar(format('select public.poner_cliente_a_orden(%L, %L)', pg_temp.id('ot_dos_sep'), pg_temp.id('cliente')),
  'el trabajo con otro separador cuenta para no juntarlos', 'CHK631_DOS_SEP (1 requerimiento) y CHK631_DOS_SEP_1 (escrito CHK631_DOS_SEP/1: 1 requerimiento)');
select public.poner_cliente_a_orden(pg_temp.id('ot_par'), pg_temp.id('cliente'));
select test.debe_fallar(format('select public.poner_cliente_a_orden(%L, %L)', pg_temp.id('ot_ajena'), pg_temp.id('otro_cliente')),
  'si la unidad es de otro cliente, dice de cuál', 'La unidad QA6-322 es de QA COMPRADOR 631: la orden no puede ser de QA OTRO COMPRADOR 631 S.A.C.');
reset role;
select test.afirmar(pg_temp.unidad_de('sep') = 'CHK631_SEP_45', 'el código cuyo trabajo está con otro separador no cede (quedó «' || pg_temp.unidad_de('sep') || '»)');
select test.afirmar(pg_temp.historial('par_suya') = 'Su unidad ahora lleva el código CHK631_PAR: es el vehículo de la OT 63167-2631, que ya lo tenía.',
  'la OT que ya tenía la unidad sin código dice el que recibió (dijo «' || coalesce(pg_temp.historial('par_suya'), 'nada') || '»)');

-- Lo que el rechazo manda a hacer, funciona.
select test.como_usuario(pg_temp.id('ventas'));
set local role authenticated;
update public.unidades set placa = 'QA6-318' where id = pg_temp.id('d_dos');
reset role;
select test.como_usuario(pg_temp.id('gerente'));
set local role authenticated;
select public.reabrir_costeo_codigo('CHK631_CERRADO', 'La OT cambia de unidad (prueba 631)');
reset role;
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select public.poner_cliente_a_orden(pg_temp.id('ot_dos'), pg_temp.id('cliente'));
select public.poner_cliente_a_orden(pg_temp.id('ot_cerrado'), pg_temp.id('cliente'));
-- El código que nadie usó cede aunque su unidad ya tenga otra OT: es el mismo vehículo.
select public.poner_cliente_a_orden(pg_temp.id('ot_con_ot'), pg_temp.id('cliente'));
reset role;
select test.afirmar(pg_temp.unidad('u_dos') = 'CHK631_DOS · activa' and pg_temp.unidad('d_dos') = 'CHK631_DOS_SUYO · activa',
  'corregida la placa, cada una sigue con su código');
select test.afirmar(pg_temp.unidad_de('con_ot') = 'CHK631_CON_OT' and pg_temp.unidad('d_con_ot') = 'CHK631_CON_OT · activa', 'la unidad del cliente toma el del trabajo');
select test.afirmar(pg_temp.unidad_de('cerrado') = 'CHK631_CERRADO', 'reabierto su costo por Gerencia, el código también va con la OT');
select test.afirmar(pg_temp.unidad_de('de_la_placa') = 'CHK631_CON_OT'
    and pg_temp.historial('de_la_placa') = 'El código de su unidad pasó de CHK631_CON_OT_SUYO, sin nada registrado, a CHK631_CON_OT: es el vehículo de la OT 63115-2631, que ya tenía trabajo con ese código.',
  'y la OT que esa unidad ya tenía dice el cambio en su historial (dijo «' || coalesce(pg_temp.historial('de_la_placa'), 'nada') || '»)');

-- El candado sigue cerrado, también con la marca del sistema puesta a mano.
select test.afirmar(coalesce(current_setting('metalwork.codigo_de_unidad', true), '') = '', 'la marca de «Poner cliente» no queda puesta');
select test.como_usuario(pg_temp.id('diseno'));
select set_config('metalwork.codigo_de_unidad', pg_temp.id('d_mueve')::text, true);
set local role authenticated;
select test.debe_fallar(format('update public.unidades set codigo_interno = %L where id = %L', 'CHK631_OTRO', pg_temp.id('d_mueve')),
  'Diseño no cambia el código con trabajo aunque ponga la marca', 'ya no se cambia porque tiene trabajo registrado');
reset role;
select set_config('metalwork.codigo_de_unidad', '', true);

-- ============================================ 2. Antes de cargar la OT se pregunta
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;
create function pg_temp.cargar(p_cot text, p_ot text, p_codigo text, p_numero text, p_unidad integer default null) returns uuid
language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', 'ot/' || pg_temp.id('ot_' || p_ot) || '/orden.pdf', current_setting('prueba.administracion'), '{"mimetype": "application/pdf", "size": 100}');
  return public.cargar_codigo_y_ot_de_cotizacion(pg_temp.id('cot_' || p_cot), pg_temp.id('ot_' || p_ot), p_codigo, p_numero, 'SEMIRREMOLQUE',
    (now() at time zone 'America/Lima')::date + 30, 'ot/' || pg_temp.id('ot_' || p_ot) || '/orden.pdf', 'orden.pdf', 100, p_unidad => p_unidad);
end $$;

select test.como_usuario(pg_temp.id('ventas'));
set local role authenticated;
insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
select pg_temp.id('cot_' || c.cual), 'QA-631-' || c.cual, pg_temp.id(c.cliente), pg_temp.id('carroceria'), 'cot.pdf', 'cot/' || pg_temp.id('cot_' || c.cual) || '/cot.pdf',
       'application/pdf', 120, pg_temp.id('ventas'), 9000, 'PEN', c.unidades
  from (values ('a', 'cliente', 2), ('b', 'cliente', 1), ('c', 'otro_cliente', 1), ('d', 'cliente', 2), ('e', 'cliente', 1)) c(cual, cliente, unidades);
reset role;
insert into public.cotizaciones_pdf_igv (cotizacion_id, version, incluye_igv, confirmado_por)
values (pg_temp.id('cot_d'), 1, true, pg_temp.id('ventas')) on conflict (cotizacion_id) do update set incluye_igv = excluded.incluye_igv;
select test.como_usuario(pg_temp.id('gerente'));
set local role authenticated;
update public.cotizaciones_pdf set estado = 'APROBADA' where numero in ('QA-631-a', 'QA-631-b', 'QA-631-c', 'QA-631-d', 'QA-631-e');
reset role;

-- La unidad 1 se carga, se trabaja, y Gerencia anula su OT.
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.pregunta('a', 1, 'CHK631_A1') is null, 'un código nuevo que nadie usó no se pregunta');
select pg_temp.cargar('a', 'a1', 'CHK631_A1', '63121-2631', 1);
select pg_temp.cargar('b', 'b', 'CHK631_B', '63123-2631');
select pg_temp.cargar('c', 'c', 'CHK631_C', '63124-2631');
reset role;
set local session_replication_role = replica;
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado)
values ('RQ-CHK-631-A1', gen_random_uuid(), 'CHK631_A1', 'Prueba 631', 'POR_ATENDER'), ('RQ-CHK-631-A2', gen_random_uuid(), 'CHK631_A1', 'Prueba 631', 'POR_ATENDER');
set local session_replication_role = origin;
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_A2') is null, 'la OT vigente de la unidad 1 no tiene que ver con la 2');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_A1') is null, 'el código de otra unidad de la misma cotización no se pregunta');
select test.debe_fallar($q$select pg_temp.cargar('a', 'a2', 'CHK631_A1', '63122-2631', 2)$q$, 'lo rechaza la carga', 'cada unidad lleva su propio código');
reset role;
select test.como_usuario(pg_temp.id('gerente'));
set local role authenticated;
update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'La OT salió con un dato mal (prueba 631)' where id = pg_temp.id('ot_a1');
reset role;

select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.pregunta('a', 1, 'chk631_a9') = 'ANULADA / CHK631_A1 / 63121-2631 / 2 requerimientos',
  'con otro código que el de su OT anulada, se pregunta por el de antes (dijo «' || coalesce(pg_temp.pregunta('a', 1, 'chk631_a9'), 'nada') || '»)');
select test.afirmar(pg_temp.pregunta('a', null, 'CHK631_A9') like 'ANULADA / CHK631_A1 /%', 'también sin decir la unidad: toma la primera que espera');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_A9') is null, 'la unidad 2 nunca tuvo otra OT');
select test.afirmar(pg_temp.pregunta('a', 1, 'CHK631_A1') is null, 'con el mismo código no hay nada que preguntar: la OT vuelve a su unidad');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_A1') = 'DE_OTRA_OT / CHK631_A1 / 63121-2631 (anulada) / 2 requerimientos',
  'ese código en otra unidad de la cotización sí se pregunta (dijo «' || coalesce(pg_temp.pregunta('a', 2, 'CHK631_A1'), 'nada') || '»)');
select test.afirmar(pg_temp.pregunta('a', 2, 'chk631/a1') = pg_temp.pregunta('a', 2, 'CHK631_A1') and pg_temp.pregunta('a', 1, 'chk631/a1') is null,
  'y escrito con otro separador contesta lo mismo');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_ADELANTADO') = 'SIN_UNIDAD / CHK631_ADELANTADO / - / 1 requerimiento',
  'el código que todavía no es de una unidad y ya tiene algo');
select test.afirmar(pg_temp.pregunta('a', 1, 'CHK631_ADELANTADO') = 'ANULADA / CHK631_A1 / 63121-2631 / 2 requerimientos | SIN_UNIDAD / CHK631_ADELANTADO / - / 1 requerimiento',
  'y las dos cosas a la vez');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_B') = 'DE_OTRA_OT / CHK631_B / 63123-2631 / -',
  'el código de otra OT del mismo cliente (dijo «' || coalesce(pg_temp.pregunta('a', 2, 'CHK631_B'), 'nada') || '»)');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_LIBRE_SUYO') = 'DE_OTRA_OT / CHK631_LIBRE_SUYO / 63112-2631 / -', 'también el de una OT sin cotización');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_DOS_SUYO') = 'DE_OTRA_OT / CHK631_DOS_SUYO / - / 1 requerimiento', 'y el de una unidad suya sin OT que ya tiene algo');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_C') is null, 'el de otro cliente no se pregunta');
select test.debe_fallar($q$select pg_temp.cargar('a', 'a2', 'CHK631_C', '63122-2631', 2)$q$, 'lo rechaza la carga', 'ya es de una unidad de QA OTRO COMPRADOR 631 S.A.C.');
select test.afirmar(pg_temp.pregunta('a', 1, 'CHK631_COSTO') is null, 'ni el de la OT del taller sin cliente, que la carga manda a «Poner cliente»');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_PAR') like 'DE\_OTRA\_OT / CHK631\_PAR / %',
  'el de la unidad del cliente que tiene una OT todavía sin cliente sí se pregunta: la carga no lo rechaza (dijo «' || coalesce(pg_temp.pregunta('a', 2, 'CHK631_PAR'), 'nada') || '»)');
select test.afirmar(pg_temp.pregunta('a', 1, ' ') is null and pg_temp.pregunta('a', 1, 'PLANTA') is null, 'ni el vacío ni PLANTA: los rechaza la carga');

-- Lo registrado con otro separador se dice, con cómo está escrito.
reset role;
savepoint con_dos_escrituras;
set local session_replication_role = replica;
update public.requerimientos set codigo_interno = 'CHK631/A1' where codigo_interno = 'CHK631_A1';
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado)
values ('RQ-CHK-631-OTRO', gen_random_uuid(), 'CHK631_ADELANTO/45', 'Prueba 631', 'POR_ATENDER');
set local session_replication_role = origin;
set local role authenticated;
select test.afirmar(pg_temp.pregunta('a', 1, 'CHK631_A9') = 'ANULADA / CHK631_A1 / 63121-2631 / escrito CHK631/A1: 2 requerimientos',
  'el de la OT anulada con su trabajo en otra escritura (dijo «' || coalesce(pg_temp.pregunta('a', 1, 'CHK631_A9'), 'nada') || '»)');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_A1') = 'DE_OTRA_OT / CHK631_A1 / 63121-2631 (anulada) / escrito CHK631/A1: 2 requerimientos', 'y si se da a otra unidad');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_ADELANTO_45') = 'SIN_UNIDAD / CHK631_ADELANTO_45 / - / 1 requerimiento, y escrito CHK631_ADELANTO/45: 1 requerimiento',
  'y el que está de dos formas y no es de ninguna unidad (dijo «' || coalesce(pg_temp.pregunta('a', 2, 'CHK631_ADELANTO_45'), 'nada') || '»)');
reset role;
rollback to savepoint con_dos_escrituras;
set local role authenticated;

-- La OT vuelve a la unidad de su código, aunque se escriba con otro separador: el trabajo sigue ahí.
select pg_temp.cargar('a', 'a1_bis', 'CHK631/A1', '63125-2631', 1);
select test.afirmar(pg_temp.pregunta('a', 1, 'CHK631_ADELANTADO', 'a1_bis') is null, 'el mismo envío otra vez no pregunta: la OT ya está');
reset role;
select test.afirmar((select o.unidad_id = a.unidad_id from public.ordenes_trabajo o, public.ordenes_trabajo a where o.id = pg_temp.id('ot_a1_bis') and a.id = pg_temp.id('ot_a1')),
  'con el código de la anulada, la OT nueva queda en la misma unidad');
select test.afirmar(pg_temp.unidad_de('a1_bis') = 'CHK631_A1' and not exists (select 1 from public.notificaciones n
    where n.origen_id in (pg_temp.id('ot_a1_bis'), pg_temp.id('cot_a')) and concat_ws(' ', n.titulo, n.cuerpo, n.ruta) ~ 'CHK631(/|%2F)A1'),
  'con el código como estaba, y sus avisos llevan a él');

-- ============================================ 3. El código escrito con otro separador
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.pregunta('a', 2, 'chk631/b') = 'DE_OTRA_OT / CHK631_B / 63123-2631 / -', 'pregunta por la misma unidad y dice el código como está');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631 DOS-SUYO') = 'DE_OTRA_OT / CHK631_DOS_SUYO / - / 1 requerimiento', 'también si esa unidad no tiene OT, y con lo que lleva');
select test.afirmar(pg_temp.pregunta('a', 2, 'CHK631_ADELANTO/45') = 'SIN_UNIDAD / CHK631_ADELANTO_45 / - / 1 requerimiento',
  'y por lo que se adelantó antes de que hubiera unidad (dijo «' || coalesce(pg_temp.pregunta('a', 2, 'CHK631_ADELANTO/45'), 'nada') || '»)');
select test.afirmar(public.como_se_escribe_el_codigo(' chk631_nadie/9 ') = 'CHK631_NADIE/9' and public.como_se_escribe_el_codigo('CHK631_ADELANTO_45') = 'CHK631_ADELANTO_45',
  'el que nadie tiene queda como se escribió');
select pg_temp.cargar('e', 'e', 'CHK631_ADELANTO/45', '63126-2631');
reset role;
select test.afirmar(pg_temp.unidad_de('e') = 'CHK631_ADELANTO_45' and public.lo_que_lleva_el_codigo(pg_temp.unidad_de('e')) is not null,
  'la OT nace con el código que ya tenía trabajo, no con otro igual (quedó «' || pg_temp.unidad_de('e') || '»)');
select test.afirmar((select count(*) > 0 and bool_and(concat_ws(' ', n.titulo, n.cuerpo, n.ruta) ~ 'CHK631_ADELANTO_45' and concat_ws(' ', n.titulo, n.cuerpo, n.ruta) !~ 'ADELANTO(/|%2F)45')
                       from public.notificaciones n where n.origen_id in (pg_temp.id('ot_e'), pg_temp.id('cot_e')) and concat_ws(' ', n.titulo, n.cuerpo, n.ruta) ~ 'CHK631'),
  'y los avisos llevan a ese código');
-- «Editar OT» sí corrige el separador de su propia unidad mientras nadie lo use.
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(public.como_se_escribe_el_codigo('CHK631/B', pg_temp.id('ot_b')) = 'CHK631/B' and public.como_se_escribe_el_codigo('CHK631/B') = 'CHK631_B',
  'el de la propia OT se puede corregir');
select test.afirmar(public.como_se_escribe_el_codigo('CHK631/AJENO', pg_temp.id('ot_b')) = 'CHK631_AJENO', 'y el que se adelantó, como está');
reset role;
-- A quien no carga ni edita la OT no le dice nada: le devuelve lo suyo.
select test.como_usuario(pg_temp.id('ventas'));
set local role authenticated;
select test.afirmar(public.como_se_escribe_el_codigo('CHK631/B') = 'CHK631/B', 'Ventas no se entera de que ese código existe');
reset role;
-- Lo que lleva se cuenta una vez por escritura, no una por cada registro: con doscientos,
-- la pregunta pasaba los 8 segundos y la OT no se podía cargar.
select set_config('session_replication_role', 'replica', true);
insert into public.requerimientos (numero, area_id, codigo_interno, justificacion, estado, creado_por)
select 'RQ-631-M' || k, (select id from public.areas limit 1), case when k <= 60 then 'CHK631_MUCHO_1' else 'CHK631/MUCHO/1' end, 'Prueba 631 con mucho', 'POR_ATENDER', pg_temp.id('administracion')
  from generate_series(1, 100) k;
select set_config('session_replication_role', 'origin', true);
set local track_functions = 'all';
create temp table cuantas on commit drop as
  select coalesce((select calls from pg_stat_xact_user_functions where funcname = 'lo_que_lleva_el_codigo'), 0) as antes,
         public.decir_lo_del_codigo('CHK631_MUCHO_1') as dice, 0::bigint as despues;
update cuantas set despues = (select calls from pg_stat_xact_user_functions where funcname = 'lo_que_lleva_el_codigo');
select test.afirmar(dice = '60 requerimientos, y escrito CHK631/MUCHO/1: 40 requerimientos' and despues - antes <= 4,
  format('cien registros en dos escrituras se cuentan en %s vueltas («%s»)', despues - antes, dice)) from cuantas;
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(public.lo_que_ya_tiene_el_codigo_nuevo(pg_temp.id('ot_b'), 'CHK631_MUCHO_1') = '60 requerimientos, y escrito CHK631/MUCHO/1: 40 requerimientos',
  '«Editar OT» también dice lo que está escrito con otro separador');
reset role;
-- El diseño de Trámites y la marca «No la lleva» también se encuentran con otro separador;
-- la tabla de la marca puede llegar después (20270101100000): sin ella se dice lo demás.
select set_config('session_replication_role', 'replica', true);
insert into public.codigo_imagenes (codigo_interno, ruta, mime_type, tamano_bytes) values ('CHK631_DISENO', 'prueba-631.jpg', 'image/jpeg', 1);
insert into public.codigo_areas_que_no_lleva (codigo_interno, area_id, motivo) values ('CHK631/DISENO', (select id from public.areas limit 1), 'Prueba 631 no lleva');
select set_config('session_replication_role', 'origin', true);
select test.afirmar(public.decir_lo_del_codigo('CHK631_DISENO') = '1 diseño de Trámites, y escrito CHK631/DISENO: 1 área marcada «No la lleva»',
  'el diseño y la marca también se dicen (dijo «' || coalesce(public.decir_lo_del_codigo('CHK631_DISENO'), '') || '»)');
select test.afirmar(public.traba_del_codigo('CHK631_DISENO') like '%: 1 diseño de Trámites. % Se puede corregir si Trámites quita el diseño.'
    and public.traba_del_codigo('CHK631/DISENO') like '% Se puede corregir si Recursos Humanos quita la marca.'
    and public.traba_del_codigo('CHK631_MUCHO_1') like '%la unidad saldría vacía.',
  'si solo tiene eso, el rechazo dice quién lo quita; con trabajo, no ofrece nada');
alter table public.codigo_areas_que_no_lleva rename to codigo_areas_que_no_lleva_631;
select test.afirmar(public.decir_lo_del_codigo('CHK631_DISENO') = '1 diseño de Trámites', 'sin la tabla de la marca, se dice el diseño');
alter table public.codigo_areas_que_no_lleva_631 rename to codigo_areas_que_no_lleva;
-- La tabla que guarda dos códigos: el préstamo, en cada punta, y la salida que solo lo dice en su destino.
select set_config('session_replication_role', 'replica', true);
insert into public.prestamos_entre_codigos (material_id, cantidad, codigo_dueno, codigo_destino, movimiento_id, de_accesorios, motivo)
values (gen_random_uuid(), 1, 'CHK631/DUENO', 'CHK631/DESTINO', gen_random_uuid(), false, 'Prueba 631 del préstamo');
insert into public.movimientos_materiales (id, tipo, origen, cantidad, material_id, documento_referencia, recibido_por_nombre, codigo_unidad)
values (gen_random_uuid(), 'SALIDA', 'SALIDA_GENERAL', 1, gen_random_uuid(), 'VALE-631', 'Persona de prueba', 'CHK631/VALE');
select set_config('session_replication_role', 'origin', true);
select test.afirmar((select string_agg(coalesce((select string_agg(e.codigo, ',') from public.escrituras_con_trabajo(c) e), 'nada'), ' ' order by c)
    from unnest(array['CHK631_DESTINO', 'CHK631_DUENO', 'CHK631_VALE']) c) = 'CHK631/DESTINO CHK631/DUENO CHK631/VALE',
  'el préstamo se encuentra por sus dos puntas, y la salida por su destino');
-- Las tablas de una cuenta y de la otra son las mismas.
select test.afirmar((
  with t as (
    select p.proname, m[1] as tabla from pg_proc p, lateral regexp_matches(p.prosrc, '(?:from|join) public\.(\w+)', 'g') m
     where p.pronamespace = 'public'::regnamespace and p.proname in ('escrituras_con_trabajo', 'lo_que_lleva_el_codigo'))
  select string_agg(distinct tabla, ', ') from t
   where proname = 'lo_que_lleva_el_codigo' and tabla <> 'reporte_diario_personal'
     and tabla not in (select tabla from t where proname = 'escrituras_con_trabajo')) is null,
  'escrituras_con_trabajo mira las mismas tablas que lo_que_lleva_el_codigo');

-- ============================================ 4. La factura de toda la cotización
select set_config('prueba.factura_ruta', pg_temp.id('factura') || '/' || gen_random_uuid() || '.pdf', true);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('facturas-venta', current_setting('prueba.factura_ruta'), current_setting('prueba.contabilidad'), '{"mimetype": "application/pdf", "size": 900}');
select test.como_usuario(pg_temp.id('contabilidad'));
set local role authenticated;
select public.registrar_factura_venta_de_unidad(pg_temp.id('factura'), pg_temp.id('cot_d'), 'E001-63101', (now() at time zone 'America/Lima')::date,
  (now() at time zone 'America/Lima')::date + 30, 'PEN', 9000, null, current_setting('prueba.factura_ruta'), 'f.pdf', 0);
select test.afirmar(not exists (select 1 from public.unidades_libres_con_factura_de_todas(array[pg_temp.id('cot_d')])), 'Contabilidad no carga la OT: no se lo dice');
reset role;
create function pg_temp.con_factura() returns text language sql as $$
  select string_agg(numero_de_unidad::text, ',' order by numero_de_unidad)
    from public.unidades_libres_con_factura_de_todas(array[pg_temp.id('cot_a'), pg_temp.id('cot_d')]);
$$;
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.afirmar(pg_temp.con_factura() = '1,2' and not exists (select 1 from public.unidades_libres_ya_facturadas(array[pg_temp.id('cot_d')])),
  'las dos unidades esperan su OT con la factura ya hecha, y eso no ayuda a elegir cuál es');
select pg_temp.cargar('d', 'd1', 'CHK631_D1', '63127-2631', 1);
select test.afirmar(pg_temp.con_factura() = '2', 'cargada la 1, solo la 2');
reset role;
select test.afirmar((select codigo_interno = 'CHK631_D1' from public.facturas_venta_unidades where factura_id = pg_temp.id('factura') and numero_de_unidad = 1)
    and public.lo_que_lleva_el_codigo('CHK631_D1') = array['1 factura de venta'],
  'y la factura tomó su código: después ya no se corrige');

-- ============================================ 5. «Editar OT» dice de quién es el código
create function pg_temp.editar(p_ot text, p_codigo text) returns uuid language plpgsql as $$
declare v record;
begin
  select o.id, o.actualizado_en, o.descripcion, o.prioridad, o.fecha_entrega_comprometida, u.marca, u.modelo, u.actualizado_en as u_ver
    into v from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot_' || p_ot);
  return public.editar_ot_con_historial(v.id, v.actualizado_en, jsonb_build_object('descripcion', v.descripcion, 'prioridad', v.prioridad,
    'fecha_entrega_comprometida', v.fecha_entrega_comprometida::text, 'codigo_interno', p_codigo, 'marca', coalesce(v.marca, ''), 'modelo', coalesce(v.modelo, ''),
    'unidad_version', v.u_ver), 'El código estaba mal escrito (prueba 631)');
end $$;
select test.como_usuario(pg_temp.id('administracion'));
set local role authenticated;
select test.debe_fallar($q$select pg_temp.editar('b', 'chk631-c')$q$, '«Editar OT» dice de qué OT es', 'El código CHK631_C ya identifica otra unidad: la de la OT 63124-2631, de QA OTRO COMPRADOR 631 S.A.C.');
select test.debe_fallar($q$select pg_temp.editar('b', 'CHK631_DOS_SUYO')$q$, 'o de qué placa, si no tiene OT', 'El código CHK631_DOS_SUYO ya identifica otra unidad: la de placa QA6-318, de QA COMPRADOR 631, que no tiene OT.');
-- Por la API también queda como ya está escrito.
select pg_temp.editar('b', 'chk631/ajeno');
reset role;
select test.afirmar(pg_temp.unidad_de('b') = 'CHK631_AJENO', '«Editar OT» guarda el código como ya está escrito (quedó «' || pg_temp.unidad_de('b') || '»)');

-- ============================================ 6. Quién las llama
select test.como_usuario(pg_temp.id('ventas'));
set local role authenticated;
select test.debe_fallar($q$select pg_temp.pregunta('a', 1, 'CHK631_A9')$q$, 'Ventas no carga la OT: no pregunta', 'No tienes permiso');
reset role;
select test.como_usuario(pg_temp.id('diseno'));
set local role authenticated;
select test.debe_fallar($q$select pg_temp.pregunta('a', 1, 'CHK631_A9')$q$, 'ni Diseño', 'No tienes permiso');
reset role;
select test.afirmar(has_function_privilege('authenticated', 'public.antes_de_dar_el_codigo(uuid,integer,text,uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.como_se_escribe_el_codigo(text,uuid)', 'execute')
    and not has_function_privilege('anon', 'public.como_se_escribe_el_codigo(text,uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.unidades_libres_con_factura_de_todas(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.unidades_libres_con_factura_de_todas(uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.antes_de_dar_el_codigo(uuid,integer,text,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.de_quien_es_el_codigo(text,uuid)', 'execute')
    and not has_function_privilege('anon', 'public.de_quien_es_el_codigo(text,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.escrituras_con_trabajo(text)', 'execute')
    and not has_function_privilege('authenticated', 'public.decir_lo_del_codigo(text)', 'execute')
    and not has_function_privilege('anon', 'public.poner_cliente_a_orden(uuid,uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.poner_cliente_a_orden(uuid,uuid)', 'execute'),
  'solo con sesión, y las que cuentan y nombran son del sistema');

rollback;
