-- La garantía sin esperar (migración 20261229700000, entrega 6B del plan
-- «áreas conectadas pero independientes»). Reglas 4 y 5 de «Entre áreas» en
-- «Avisa»: Ventas registra el reclamo con la unidad «por confirmar» y Diseño
-- la confirma en Unidades; Calidad anota la causa antes de que Administración
-- dé por terminada la garantía, y el reclamo se cierra solo al terminarla.
-- Cada paso con su cuenta y `set local role authenticated`; el armazón lo pone
-- el administrador. Con las reglas de vuelta en «Frena», lo de antes (eso lo
-- prueba entero el check 495). Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA588', 'Taller prueba 588') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA588' \gset
select test.crear_usuario('Ada', 'Admin', 'admin588@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Vico', 'Ventas', 'ven588@demo.pe', 'VENDEDOR', :'sede_id') as ven_id \gset
select test.crear_usuario('Dina', 'Diseño', 'dis588@demo.pe', 'DISENO', :'sede_id') as dis_id \gset
select test.crear_usuario('Alma', 'Administración', 'adm588@demo.pe', 'ADMINISTRACION', :'sede_id') as adm_id \gset
select test.crear_usuario('Cali', 'Calidad', 'cal588@demo.pe', 'CALIDAD', :'sede_id') as cal_id \gset
select test.crear_usuario('Gera', 'Gerencia', 'ger588@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('Teo', 'Tesoro', 'tes588@demo.pe', 'TESORERIA', :'sede_id') as tes_id \gset

select test.como_usuario(:'admin_id');
-- Las otras cuentas de estos puestos se apagan: los avisos tienen que ir a las del check.
update public.usuarios u set activo = false
 where u.id not in (:'ven_id', :'dis_id', :'adm_id', :'cal_id', :'ger_id') and u.activo
   and u.rol_id in (select id from public.roles where codigo in ('VENDEDOR', 'GERENTE_COMERCIAL', 'DISENO', 'DISENO_LIDER',
                                                                  'ADMINISTRACION', 'CALIDAD', 'GERENTE'));
insert into public.clientes (tipo_documento, numero_documento, razon_social)
values ('RUC', '20990000588', 'QA CLIENTE 588') returning id as cliente_id \gset
insert into public.clientes (tipo_documento, numero_documento, razon_social)
values ('RUC', '20990001588', 'QA OTRO CLIENTE 588') returning id as otro_cliente_id \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK588_A_26/70', 'QA7-588', 'CAMION') returning id as unidad_a \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'cliente_id', 'CHK588_B_26/71', 'QB7-588', 'CAMION') returning id as unidad_b \gset
insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
values (:'otro_cliente_id', 'CHK588_C_26/72', 'QC7-588', 'CAMION') returning id as unidad_otra \gset
create or replace function pg_temp.orden(p_numero text, p_unidad uuid) returns uuid language sql as $$
  insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  select p_numero, u.cliente_id, p_unidad, (select id from public.sedes where codigo = 'QA588'),
         'GARANTIA'::public.tipo_trabajo_ot, 'NORMAL', 'Prueba 588 de garantía', 'APROBADA'
    from public.unidades u where u.id = p_unidad
  returning id;
$$;
select pg_temp.orden('9588-2026', :'unidad_a') as gar_a \gset
select pg_temp.orden('9589-2026', :'unidad_b') as gar_b1 \gset
select pg_temp.orden('9590-2026', :'unidad_b') as gar_b2 \gset
select pg_temp.orden('9591-2026', :'unidad_b') as gar_b3 \gset

select set_config('prueba.ven', :'ven_id', true), set_config('prueba.dis', :'dis_id', true),
       set_config('prueba.adm', :'adm_id', true), set_config('prueba.cal', :'cal_id', true),
       set_config('prueba.ger', :'ger_id', true), set_config('prueba.tes', :'tes_id', true),
       set_config('prueba.cliente', :'cliente_id', true), set_config('prueba.otro_cliente', :'otro_cliente_id', true),
       set_config('prueba.unidad_a', :'unidad_a', true), set_config('prueba.unidad_b', :'unidad_b', true),
       set_config('prueba.unidad_otra', :'unidad_otra', true),
       set_config('prueba.gar_a', :'gar_a', true), set_config('prueba.gar_b1', :'gar_b1', true),
       set_config('prueba.gar_b2', :'gar_b2', true), set_config('prueba.gar_b3', :'gar_b3', true),
       set_config('prueba.rg1', gen_random_uuid()::text, true), set_config('prueba.rg2', gen_random_uuid()::text, true),
       set_config('prueba.rg3', gen_random_uuid()::text, true), set_config('prueba.rg4', gen_random_uuid()::text, true),
       set_config('prueba.rg5', gen_random_uuid()::text, true), set_config('prueba.rg6', gen_random_uuid()::text, true),
       set_config('prueba.rg7', gen_random_uuid()::text, true);
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Los avisos del reclamo y los del pendiente que una cuenta recibió.
create or replace function pg_temp.avisos(p_cuenta text, p_reclamo text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = pg_temp.id(p_cuenta) and origen_tabla = 'garantia_reclamos' and origen_id = pg_temp.id(p_reclamo);
$$;
create or replace function pg_temp.pendiente(p_regla text, p_reclamo text) returns public.pendientes_entre_areas language sql as $$
  select p.* from public.pendientes_entre_areas p
   where p.regla_codigo = p_regla and p.documento_tipo = 'RECLAMO_GARANTIA' and p.documento_id = pg_temp.id(p_reclamo)
   order by p.creado_en desc limit 1;
$$;
create or replace function pg_temp.avisos_del_pendiente(p_cuenta text, p_regla text, p_reclamo text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_cuenta) and n.origen_tabla = 'pendientes_entre_areas'
     and n.origen_id = (pg_temp.pendiente(p_regla, p_reclamo)).id;
$$;
reset role;

-- 0. Lo que la migración dejó ----------------------------------------------------
select test.afirmar(
  (select count(*) from public.reglas_entre_areas
    where (codigo, modo, gobernada, pide_motivo, permiso_que_debe, documento_tipo) in
          (('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'AVISA', true, false, 'diseno.unidades', 'RECLAMO_GARANTIA'),
           ('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'AVISA', true, false, 'garantias.atender', 'RECLAMO_GARANTIA'))) = 2,
  'las reglas 4 y 5 avisan, sin motivo escrito, y le quedan a Diseño y a Administración');
select test.afirmar(
  (select count(*) from public.reglas_entre_areas_cambios
    where regla_codigo in ('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA') and modo_despues = 'AVISA') = 2,
  'cada cambio quedó en el historial de la regla, con su motivo');
select test.afirmar(
  not has_function_privilege('anon', 'public.garantias_confirmar_unidad(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.garantias_unidades_por_confirmar()', 'execute')
  and not has_function_privilege('anon', 'public.garantias_registrar(uuid,uuid,text,text,text,jsonb,uuid,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.garantias_cerrar_con_su_causa(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.fn_ot_garantia_cierra_el_reclamo()', 'execute'),
  'anon no ejecuta las funciones nuevas, y lo interno no se llama por la API');

-- 1. Ventas registra con la unidad «por confirmar» --------------------------------
select test.como_usuario(:'ven_id');
set local role authenticated;
do $$
declare r record; r2 record;
begin
  perform test.debe_fallar(format($q$select * from public.garantias_registrar(%L, null, 'La tolva gotea por la junta', null, null, '[]', %L, 'AB')$q$,
      gen_random_uuid(), current_setting('prueba.cliente')),
    'la unidad se describe', '3 a 200');
  perform test.debe_fallar(format($q$select * from public.garantias_registrar(%L, null, 'La tolva gotea por la junta', null, null, '[]', null, 'Volquete azul ABC-123')$q$,
      gen_random_uuid()),
    'sin cliente no entra', 'Elige el cliente');
  perform test.debe_fallar(format($q$select * from public.garantias_registrar(%L, null, 'La tolva gotea por la junta', null, null, '[]', %L, null)$q$,
      gen_random_uuid(), current_setting('prueba.cliente')),
    'sin unidad y sin describirla, lo de siempre', 'Elige la unidad de la lista');
  select * into r from public.garantias_registrar(pg_temp.id('rg1'), null, 'La tolva gotea por la junta de la compuerta', 'Chofer Luis', '999 000 111',
    '[]', pg_temp.id('cliente'), '  Volquete   azul, placa  ABC-123 ');
  perform test.afirmar(r.reclamo = pg_temp.id('rg1') and r.numero_reclamo ~ '^RG-' and r.unidad_por_confirmar and r.aviso_administracion,
    'entra con su número, «unidad por confirmar», y le llega a Administración');
  select * into r2 from public.garantias_registrar(pg_temp.id('rg1'), null, 'La tolva gotea por la junta de la compuerta', 'Chofer Luis', '999 000 111',
    '[]', pg_temp.id('cliente'), '  Volquete   azul, placa  ABC-123 ');
  perform test.afirmar(r2.numero_reclamo = r.numero_reclamo, 'el mismo envío repetido no da otro número');
  perform test.debe_fallar(format($q$select * from public.garantias_registrar(%L, null, 'La tolva gotea por la junta de la compuerta', 'Chofer Luis', '999 000 111', '[]', %L, 'Volquete rojo')$q$,
      current_setting('prueba.rg1'), current_setting('prueba.cliente')),
    'con otra unidad descrita, dice que ya quedó', 'la primera vez');
  perform test.afirmar((select situacion = 'UNIDAD_POR_CONFIRMAR' and unidad_id is null and unidad_por_confirmar = 'Volquete azul, placa ABC-123'
                               and cliente = 'QA CLIENTE 588' and puede_anular and not puede_enlazar
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'Ventas lo ve con la unidad como la describió, esperando a Diseño, y puede anularlo');
  perform test.debe_fallar(format('update public.garantia_reclamos set unidad_por_confirmar = %L where id = %L', 'otra', current_setting('prueba.rg1')),
    'Ventas no lo corrige por debajo', 'permission denied');
  perform test.debe_fallar(format('select * from public.garantias_confirmar_unidad(%L, %L)', current_setting('prueba.rg1'), current_setting('prueba.unidad_a')),
    'Ventas no confirma la unidad', 'Diseño');
end $$;
reset role;

select test.afirmar((select estado = 'ABIERTO' and permiso_que_debe = 'diseno.unidades' and debe = 'Diseño'
                            and avanzo_por = pg_temp.id('ven') and documento_nombre like 'Reclamo RG-%QA CLIENTE 588'
                            and motivo like '%«Volquete azul, placa ABC-123»%'
                       from pg_temp.pendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'rg1')),
  'a Diseño le queda el pendiente, con lo que Ventas escribió');
select test.afirmar(pg_temp.avisos_del_pendiente('dis', 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'rg1') = 1
                    and pg_temp.avisos('adm', 'rg1') = 1,
  'a Diseño le llega el pendiente y a Administración el reclamo, una vez cada uno');
select test.afirmar((select unidad_id is null and cliente_id = pg_temp.id('cliente') from public.garantia_reclamos where id = pg_temp.id('rg1')),
  'el reclamo queda con el cliente que eligió Ventas y sin unidad');

-- 2. Administración espera la unidad para la OT; Tesorería no ve nada ----------------
select test.como_usuario(:'adm_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select not puede_enlazar and puede_no_procede and puede_anular
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'Administración no abre la OT de la unidad por confirmar, pero sí puede decir que no procede');
  perform test.debe_fallar(format('select * from public.garantias_enlazar_ot(%L, %L)', current_setting('prueba.rg1'), current_setting('prueba.gar_a')),
    'la OT no se enlaza con la unidad por confirmar', 'está por confirmar');
  perform test.afirmar((select count(*) from public.garantias_ots_para_enlazar(pg_temp.id('rg1'))) = 0,
    'y no se le ofrece ninguna OT');
end $$;
reset role;
select test.como_usuario(:'tes_id');
set local role authenticated;
do $$ begin
  perform test.debe_fallar('select * from public.garantias_unidades_por_confirmar()', 'Tesorería no ve las unidades por confirmar', 'Diseño');
  perform test.afirmar((select count(*) from public.pendientes_entre_areas where documento_tipo = 'RECLAMO_GARANTIA') = 0,
    'ni sus pendientes');
end $$;
reset role;

-- 3. Diseño la confirma en Unidades -----------------------------------------------
select test.como_usuario(:'dis_id');
set local role authenticated;
do $$
declare r record;
begin
  perform test.afirmar((select count(*) from public.garantias_reclamos_visibles(null)) = 0,
    'Diseño no ve los reclamos enteros');
  perform test.afirmar((select puede_confirmar and cliente = 'QA CLIENTE 588' and unidad_escrita = 'Volquete azul, placa ABC-123'
                               and trae = 'Chofer Luis' and registro = 'Vico Ventas'
                          from public.garantias_unidades_por_confirmar() where reclamo = pg_temp.id('rg1')),
    'Diseño ve el cliente y lo que Ventas escribió de la unidad, y puede confirmarla');
  perform test.afirmar((select count(*) from public.pendientes_entre_areas
                         where documento_id = pg_temp.id('rg1') and regla_codigo = 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA') = 1,
    'y ve su pendiente');
  perform test.debe_fallar(format('select * from public.garantias_confirmar_unidad(%L, %L)', current_setting('prueba.rg1'), current_setting('prueba.unidad_otra')),
    'una unidad de otro cliente no es la del reclamo', 'es de otro cliente');
  perform test.debe_fallar(format('select * from public.garantias_confirmar_unidad(%L, %L)', current_setting('prueba.rg1'), gen_random_uuid()),
    'una unidad que no existe tampoco', 'Ventas la agrega en la ficha del cliente');
  select * into r from public.garantias_confirmar_unidad(pg_temp.id('rg1'), pg_temp.id('unidad_a'));
  perform test.afirmar(r.reclamo = pg_temp.id('rg1') and r.unidad = 'QA7-588', 'Diseño confirma la unidad');
  select * into r from public.garantias_confirmar_unidad(pg_temp.id('rg1'), pg_temp.id('unidad_a'));
  perform test.afirmar(r.reclamo = pg_temp.id('rg1'), 'el mismo pedido repetido entra');
  perform test.debe_fallar(format('select * from public.garantias_confirmar_unidad(%L, %L)', current_setting('prueba.rg1'), current_setting('prueba.unidad_b')),
    'ya confirmada, no se cambia', 'ya está confirmada');
  perform test.afirmar(not exists (select 1 from public.garantias_unidades_por_confirmar() where reclamo = pg_temp.id('rg1')),
    'y sale de la bandeja de Diseño');
end $$;
reset role;
select test.afirmar((select unidad_id = pg_temp.id('unidad_a') and unidad_confirmada_por = pg_temp.id('dis') and unidad_confirmada_en is not null
                            and unidad_por_confirmar = 'Volquete azul, placa ABC-123'
                       from public.garantia_reclamos where id = pg_temp.id('rg1')),
  'el reclamo queda con su unidad, quién la confirmó y lo que escribió Ventas');
select test.afirmar((select estado = 'CERRADO' and cerrado_por = pg_temp.id('dis')
                       from pg_temp.pendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'rg1')),
  'el pendiente se cerró solo, con Diseño');
select test.afirmar(pg_temp.avisos('adm', 'rg1') = 2 and pg_temp.avisos('ven', 'rg1') = 1,
  'a Administración le llega que ya puede abrir la OT, y a Ventas que la unidad está confirmada');
select test.debe_fallar(format('update public.garantia_reclamos set unidad_id = %L where id = %L', current_setting('prueba.unidad_b'), current_setting('prueba.rg1')),
  'la unidad confirmada no se cambia por debajo', 'no se corrige');

select test.como_usuario(:'ger_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select situacion = 'POR_ABRIR_OT' and placa = 'QA7-588' and unidad_confirmo = 'Dina Diseño'
                               and not (puede_enlazar or puede_no_procede or puede_causa or puede_anular or puede_causa_antes)
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'Gerencia lo consulta: con su unidad, quién la confirmó, y sin botones');
  perform test.debe_fallar(format('select * from public.garantias_confirmar_unidad(%L, %L)', current_setting('prueba.rg1'), current_setting('prueba.unidad_a')),
    'Gerencia no confirma la unidad', 'Diseño');
end $$;
reset role;

-- 4. Lo por confirmar que se anula o no procede ya no espera a Diseño ---------------
select test.como_usuario(:'ven_id');
set local role authenticated;
select reclamo from public.garantias_registrar(pg_temp.id('rg2'), null, 'La puerta lateral no ajusta bien', null, null, '[]', :'cliente_id', 'Furgón blanco');
select reclamo from public.garantias_registrar(pg_temp.id('rg3'), null, 'El piso de la tolva se dobló', null, null, '[]', :'cliente_id', 'Volquete rojo');
select public.garantias_anular(pg_temp.id('rg2'), 'Se registró dos veces el mismo reclamo');
reset role;
select test.como_usuario(:'adm_id');
set local role authenticated;
select public.garantias_no_procede(pg_temp.id('rg3'), 'El daño es de un choque, no del trabajo');
reset role;
select test.afirmar((select estado from pg_temp.pendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'rg2')) = 'CERRADO'
                    and (select estado from pg_temp.pendiente('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'rg3')) = 'CERRADO',
  'anulado o «No procede», el pendiente de Diseño se cierra');
select test.como_usuario(:'dis_id');
set local role authenticated;
do $$ begin
  perform test.debe_fallar(format('select * from public.garantias_confirmar_unidad(%L, %L)', current_setting('prueba.rg2'), current_setting('prueba.unidad_b')),
    'la unidad de un reclamo anulado ya no se confirma', 'está anulado');
  perform test.afirmar(not exists (select 1 from public.garantias_unidades_por_confirmar() where reclamo in (pg_temp.id('rg2'), pg_temp.id('rg3'))),
    'y no queda en la bandeja');
end $$;
reset role;

-- 5. Calidad anota la causa antes de que la garantía esté terminada ----------------
select test.como_usuario(:'adm_id');
set local role authenticated;
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg1'), :'gar_a');
reset role;
select test.como_usuario(:'cal_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select situacion = 'EN_TALLER' and not puede_causa and puede_causa_antes
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'con el taller trabajando, Calidad no la debe, pero puede anotarla');
  perform test.afirmar(public.garantias_anotar_causa(pg_temp.id('rg1'), 'FABRICACION', ' La junta se selló con poco cordón ') = pg_temp.id('rg1'),
    'Calidad anota la causa cuando la conoce');
  perform test.afirmar(public.garantias_anotar_causa(pg_temp.id('rg1'), 'FABRICACION', 'La junta se selló con poco cordón') = pg_temp.id('rg1'),
    'el mismo pedido repetido entra');
  perform test.debe_fallar(format('select public.garantias_anotar_causa(%L, %L, %L)', current_setting('prueba.rg1'), 'MATERIAL', 'La junta vino fallada de fábrica'),
    'anotada, no se cambia', 'ya está anotada');
  perform test.afirmar((select estado = 'CON_OT' and situacion = 'CAUSA_ANOTADA' and causa = 'FABRICACION' and causa_anoto = 'Cali Calidad'
                               and causa_anoto_puesto is not null and cerrado_en is null and not puede_causa_antes
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'el reclamo sigue abierto con la causa anotada, esperando a Administración');
end $$;
reset role;
select test.afirmar((select estado = 'ABIERTO' and permiso_que_debe = 'garantias.atender' and debe = 'Administración'
                            and avanzo_por = pg_temp.id('cal') and documento_nombre like 'Reclamo RG-% · OT 9588-2026'
                       from pg_temp.pendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'rg1')),
  'a Administración le queda el pendiente de dar la garantía por terminada');
select test.afirmar(pg_temp.avisos_del_pendiente('adm', 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'rg1') = 1,
  'y le llega una vez');
select test.debe_fallar(format('update public.garantia_reclamos set causa = %L where id = %L', 'MATERIAL', current_setting('prueba.rg1')),
  'la causa anotada no se cambia por debajo', 'ya está anotada');

select test.como_usuario(:'adm_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select situacion = 'CAUSA_ANOTADA' and not (puede_enlazar or puede_no_procede or puede_anular)
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'Administración lo ve con la causa anotada, sin enlazar ni anular');
end $$;
-- Administración da la garantía por terminada: el reclamo se cierra con la causa de Calidad.
select public.dar_por_terminada_la_garantia(:'gar_a', 'Junta sellada de nuevo');
reset role;
select test.afirmar((select estado = 'CERRADO' and causa = 'FABRICACION' and causa_detalle = 'La junta se selló con poco cordón'
                            and causa_anotada_por = pg_temp.id('cal') and cerrado_por = pg_temp.id('adm')
                       from public.garantia_reclamos where id = pg_temp.id('rg1')),
  'al darla por terminada, el reclamo se cierra con la causa que anotó Calidad');
select test.afirmar((select estado = 'CERRADO' and cerrado_por = pg_temp.id('adm')
                       from pg_temp.pendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'rg1')),
  'y el pendiente de Administración se cerró solo');
select test.afirmar(
  (select count(*) from public.notificaciones where usuario_id = pg_temp.id('ven') and origen_id = pg_temp.id('rg1') and titulo like '%se cerró con su causa') = 1
  and (select count(*) from public.notificaciones where usuario_id = pg_temp.id('cal') and origen_id = pg_temp.id('rg1') and titulo like '%con la causa que anotaste') = 1
  and (select count(*) from public.notificaciones where usuario_id = pg_temp.id('cal') and origen_id = pg_temp.id('rg1') and titulo like 'Anota la causa%') = 0,
  'a Ventas le llega que se cerró, a Calidad que se cerró con su causa, y no que la anote otra vez');
select test.como_usuario(:'ger_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select situacion = 'CERRADO' and causa_anoto = 'Cali Calidad' and cerro = 'Alma Administración'
                          from public.garantias_reclamos_visibles(pg_temp.id('rg1'))),
    'Gerencia ve quién anotó la causa y quién la cerró');
end $$;
reset role;

-- 6. La OT de garantía que termina por su estado también lo cierra -----------------
select test.como_usuario(:'ven_id');
set local role authenticated;
select reclamo from public.garantias_registrar(pg_temp.id('rg4'), :'unidad_b', 'La baranda lateral se soltó', null, null, '[]');
reset role;
select test.como_usuario(:'adm_id');
set local role authenticated;
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg4'), :'gar_b1');
reset role;
select test.como_usuario(:'cal_id');
set local role authenticated;
select public.garantias_anotar_causa(pg_temp.id('rg4'), 'MONTAJE', 'Los pernos de la baranda quedaron sin ajustar');
reset role;
select test.como_usuario(:'admin_id');
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = :'gar_b1';
update public.ordenes_trabajo set estado = 'TERMINADA' where id = :'gar_b1';
reset role;
select test.afirmar((select estado = 'CERRADO' and causa = 'MONTAJE' from public.garantia_reclamos where id = pg_temp.id('rg4'))
                    and (select estado from pg_temp.pendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'rg4')) = 'CERRADO',
  'la OT de garantía terminada por su estado cierra el reclamo y el pendiente');

-- 7. La OT se anula con la causa anotada: no «No procede»; se anula o se enlaza otra --
select test.como_usuario(:'ven_id');
set local role authenticated;
select reclamo from public.garantias_registrar(pg_temp.id('rg5'), :'unidad_b', 'El guardafango trasero vibra', null, null, '[]');
reset role;
select test.como_usuario(:'adm_id');
set local role authenticated;
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg5'), :'gar_b2');
reset role;
select test.como_usuario(:'cal_id');
set local role authenticated;
select public.garantias_anotar_causa(pg_temp.id('rg5'), 'MATERIAL', 'La platina del soporte vino delgada');
reset role;
select test.como_usuario(:'admin_id');
update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Se abrió con el número equivocado' where id = :'gar_b2';
reset role;
select test.como_usuario(:'adm_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select situacion = 'OT_ANULADA' and puede_enlazar and not puede_no_procede and puede_anular
                          from public.garantias_reclamos_visibles(pg_temp.id('rg5'))),
    'con su OT anulada y la causa anotada: se le enlaza otra o se anula, pero no «No procede»');
  perform test.debe_fallar(format('select public.garantias_no_procede(%L, %L)', current_setting('prueba.rg5'), 'No era una garantía del taller'),
    'con la causa anotada, no se cierra como «No procede»', 'ya anotó la causa');
end $$;
select public.dar_por_terminada_la_garantia(:'gar_b3', 'Guardafango ajustado antes del enlace');
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg5'), :'gar_b3');
reset role;
select test.afirmar((select estado = 'CERRADO' and causa = 'MATERIAL' from public.garantia_reclamos where id = pg_temp.id('rg5'))
                    and (select estado from pg_temp.pendiente('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'rg5')) = 'CERRADO',
  'enlazada a una OT ya terminada, se cierra con la causa que estaba anotada');

-- 8. Con las reglas de vuelta en «Frena», lo de antes ---------------------------------
-- Sin sesión, como la migración: la regla la cambia quien administra el sistema.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
select public.cambiar_regla_entre_areas('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'FRENA', null, 'Check 588: vuelve a frenar.');
select public.cambiar_regla_entre_areas('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'FRENA', null, 'Check 588: vuelve a frenar.');
select test.como_usuario(:'ven_id');
set local role authenticated;
do $$ begin
  perform test.debe_fallar(format($q$select * from public.garantias_registrar(%L, null, 'El techo del furgón gotea', null, null, '[]', %L, 'Furgón gris')$q$,
      current_setting('prueba.rg6'), current_setting('prueba.cliente')),
    'con la regla 4 en «Frena», la unidad por confirmar no entra', 'Elige la unidad de la lista: si no está, regístrala primero en Unidades.');
  perform test.afirmar(not exists (select 1 from public.garantia_reclamos where id = pg_temp.id('rg6')),
    'y no queda nada a medias');
end $$;
select reclamo from public.garantias_registrar(pg_temp.id('rg7'), :'unidad_a', 'El techo del furgón gotea', null, null, '[]');
reset role;
select pg_temp.orden('9592-2026', :'unidad_a') as gar_a2 \gset
select test.como_usuario(:'adm_id');
set local role authenticated;
select numero_ot from public.garantias_enlazar_ot(pg_temp.id('rg7'), :'gar_a2');
reset role;
select test.como_usuario(:'cal_id');
set local role authenticated;
do $$ begin
  perform test.afirmar((select situacion = 'EN_TALLER' and not puede_causa_antes from public.garantias_reclamos_visibles(pg_temp.id('rg7'))),
    'con la regla 5 en «Frena», Calidad no tiene botón antes de terminar');
  perform test.debe_fallar(format('select public.garantias_anotar_causa(%L, %L, %L)', current_setting('prueba.rg7'), 'FABRICACION', 'El sello del techo quedó corto'),
    'y la causa espera la garantía terminada, como antes', 'todavía no está terminada');
end $$;
reset role;

-- Auditoría de 6B. La carrera entre «Anotar la causa» y «Dar por terminada»:
-- las dos toman la OT antes que el reclamo, para que una espere a la otra y el
-- reclamo no quede abierto con su causa y la garantía terminada. Se probó con
-- dos sesiones en una base desechable (un check en una sola transacción no
-- puede); aquí se vigila que el orden siga en el texto de la función.
do $$
declare
  v text := (select p.prosrc from pg_proc p where p.oid = 'public.garantias_anotar_causa(uuid, text, text)'::regprocedure);
begin
  perform test.afirmar(strpos(v, 'for share') > 0
      and strpos(v, 'for share') < strpos(v, 'from public.garantia_reclamos where id = p_reclamo for update'),
    'garantias_anotar_causa toma la OT antes que el reclamo');
  perform test.afirmar((select p.prosrc like '%for update;%' from pg_proc p where p.proname = 'fn_garantia_terminada_avisa_a_calidad'),
    'el aviso de la garantía terminada toma el reclamo con for update');
  perform test.afirmar((select p.prosrc like '%for update loop%' from pg_proc p where p.proname = 'fn_ot_garantia_cierra_el_reclamo'),
    'el cierre por el estado de la OT toma el reclamo con for update');
end $$;

-- El pendiente de la regla 5 se le debe a garantias.atender, y su paso
-- («Dar por terminada la garantía») pide ordenes.editar: todo puesto activo con
-- el primero tiene que tener el segundo, o el pendiente quedaría con quien no
-- puede cerrarlo.
do $$ begin
  perform test.afirmar(not exists (
      select 1 from public.roles_permisos rp
       where rp.permiso_codigo = 'garantias.atender'
         and not exists (select 1 from public.roles_permisos rp2
                          where rp2.rol_id = rp.rol_id and rp2.permiso_codigo = 'ordenes.editar')),
    'quien recibe el pendiente de la regla 5 puede dar por terminada la garantía');
end $$;

select test.afirmar(true, 'fin del check 588');
rollback;
