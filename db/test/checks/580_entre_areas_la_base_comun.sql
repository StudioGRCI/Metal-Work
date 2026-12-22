-- Entre áreas: las reglas, su historial y el registro de pendientes
-- (entrega 1 del plan «áreas conectadas pero independientes», migración 20261220100000).
--
-- Cuatro cosas, con el rol real de cada puesto y nunca como administrador:
--   1. Las 38 reglas del inventario aprobado están, y la que todavía no gobierna
--      su candado sigue frenando, que es lo que hace la base.
--   2. Una regla la cambia solo el administrador, con motivo e historial, y solo
--      si ya gobierna su candado. Gerencia consulta; los demás no ven el historial.
--      Escribiendo en la tabla (una migración apurada, una corrección a mano)
--      no se cambia su modo, ni su código, que es su llave, ni, mientras deja
--      seguir, lo que la conecta a su candado: lo detiene un disparador. Y
--      la regla no pasa a dejar seguir si el pendiente no le quedaría a ningún
--      puesto, si nadie podría decir por qué sigue, o si la función que dice
--      quién ve el documento no es una sola, no contesta sí o no o puede leer
--      una tabla temporal en lugar de la de verdad.
--   3. El pendiente: quien espera dice por qué sigue, el candado lo deja seguir,
--      el área que debe recibe su aviso, que dice cuál es su paso, y lo ve, y al
--      hacerlo se cierra solo, con los días hábiles que tardó y su aviso leído.
--      Nada se borra ni se escribe a mano.
--   4. Cada puesto registra solo lo suyo: el porqué lo dice quien registra el
--      paso que espera, sobre un documento que existe y que su puesto ve, y
--      nadie escribe encima del motivo de otra cuenta. El puesto que debe el
--      paso lee el pendiente desde que el documento sigue, no el motivo que
--      alguien dio y no usó. Y lo que la tabla no deja ver tampoco sale por la
--      bitácora de auditoría.
-- El candado se prueba con una regla de este check: en esta entrega ninguna de
-- las 38 gobierna todavía el suyo.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA', 'Sistema', 'qa-580-adm@demo.pe', 'ADMIN', :'sede_id') as adm_id \gset
select test.crear_usuario('QA', 'Gerencia', 'qa-580-ger@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('QA', 'Almacen', 'qa-580-alm@demo.pe', 'ALMACENERO', :'sede_id') as alm_id \gset
select test.crear_usuario('QA', 'Almacen Dos', 'qa-580-alm2@demo.pe', 'ALMACENERO', :'sede_id') as alm2_id \gset
select test.crear_usuario('QA', 'Logistica', 'qa-580-log@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select test.crear_usuario('QA', 'Contabilidad', 'qa-580-con@demo.pe', 'CONTABILIDAD', :'sede_id') as con_id \gset
select test.crear_usuario('QA', 'Administracion', 'qa-580-admi@demo.pe', 'ADMINISTRACION', :'sede_id') as admi_id \gset
select test.crear_usuario('QA', 'Supervision', 'qa-580-sup@demo.pe', 'SUPERVISOR_GENERAL', :'sede_id') as sup_id \gset

-- Los documentos de este check viven en una tabla suya, que se va con el
-- rollback: decir por qué se sigue pide que el documento exista y que quien
-- sigue lo vea. `solo_de` hace de regla de su pantalla: el documento que la
-- lleva lo ve esa cuenta y ninguna otra.
create table public.qa_580_documentos (id uuid primary key, solo_de uuid);
select gen_random_uuid() as doc1 \gset
select gen_random_uuid() as doc2 \gset
select gen_random_uuid() as doc3 \gset
select gen_random_uuid() as doc4 \gset
select gen_random_uuid() as doc5 \gset
select gen_random_uuid() as doc6 \gset
select gen_random_uuid() as doc7 \gset
select gen_random_uuid() as doc8 \gset
select gen_random_uuid() as doc9 \gset
select gen_random_uuid() as doc_que_no_existe \gset
insert into public.qa_580_documentos (id)
values (:'doc1'), (:'doc2'), (:'doc3'), (:'doc4'), (:'doc5'), (:'doc6'), (:'doc7');
-- El octavo lo ve solo la segunda cuenta de Almacén.
insert into public.qa_580_documentos (id, solo_de) values (:'doc8', :'alm2_id');
-- La función que dice si quien llama ve el documento, como la que pone cada
-- entrega para el suyo: decide con la cuenta de la sesión, porque
-- `entre_areas_seguir` corre como dueña y el RLS no se le aplica.
-- Corre como dueña, así que su `search_path` termina en `pg_temp`: una tabla
-- temporal con el nombre de la suya no contesta por la de verdad.
create function public.qa_580_lo_ve(p_id uuid) returns boolean
language sql stable set search_path to 'public', 'pg_temp' as $$
  select exists (select 1 from public.qa_580_documentos d
                  where d.id = p_id and (d.solo_de is null or d.solo_de = public.usuario_actual()));
$$;
-- Las que no sirven para una regla. Una que recibe lo mismo pero no contesta sí o no;
create function public.qa_580_otra_forma(p_id uuid) returns text
language sql stable set search_path to 'public', 'pg_temp' as $$ select 'sí'::text; $$;
-- una que contesta varias filas;
create function public.qa_580_varias(p_id uuid) returns setof boolean
language sql stable set search_path to 'public', 'pg_temp' as $$ select true union all select false; $$;
-- dos con el mismo nombre: la llamada con el id solo no sabría cuál elegir;
create function public.qa_580_dos(p_id uuid) returns boolean
language sql stable set search_path to 'public', 'pg_temp' as $$ select true; $$;
create function public.qa_580_dos(p_id uuid, p_otro text default 'x') returns boolean
language sql stable set search_path to 'public', 'pg_temp' as $$ select true; $$;
-- y una con el `search_path` de siempre, que deja `pg_temp` delante de `public`.
create function public.qa_580_sin_pg_temp(p_id uuid) returns boolean
language sql stable set search_path to 'public' as $$ select true; $$;

-- Dos permisos de prueba: uno que no tiene ningún rol y otro que solo tiene
-- quien administra el sistema. Un pendiente a su nombre no le quedaría a nadie.
insert into public.permisos (codigo, modulo, descripcion) values
  ('qa_580.de_nadie', 'QA', 'QA: un permiso que no tiene ningún rol'),
  ('qa_580.solo_admin', 'QA', 'QA: un permiso que solo tiene quien administra el sistema');
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'qa_580.solo_admin' from public.roles r where r.codigo = 'ADMIN';

-- La premisa del check, sacada del catálogo: el paso que falta es de Logística
-- (`compras.crear`), y ni Almacén ni Contabilidad lo tienen.
select test.afirmar(
  exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
           where rp.permiso_codigo = 'compras.crear' and r.codigo = 'COMPRADOR')
  and not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                   where rp.permiso_codigo = 'compras.crear' and r.codigo in ('ALMACENERO', 'CONTABILIDAD', 'GERENTE')),
  'premisa: compras.crear lo tiene Logística, y no Almacén, Contabilidad ni Gerencia');
-- Administración también lo tiene, pero solo para la OC de su RQA (migración
-- 20261026160000): los avisos de `compras.crear` no le llegan, y lo que debe
-- Logística tampoco le toca.
select test.afirmar(
  (select count(*) = 2 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where r.codigo = 'ADMINISTRACION' and rp.permiso_codigo in ('compras.crear', 'requerimientos.administracion')),
  'premisa: Administración tiene compras.crear y requerimientos.administracion');
-- El paso que se queda esperando es de Almacén (`almacen.recibir`): solo ese
-- puesto puede decir por qué sigue.
select test.afirmar(
  exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
           where rp.permiso_codigo = 'almacen.recibir' and r.codigo = 'ALMACENERO')
  and not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                   where rp.permiso_codigo = 'almacen.recibir'
                     and r.codigo in ('COMPRADOR', 'CONTABILIDAD', 'GERENTE', 'ADMINISTRACION', 'SUPERVISOR_GENERAL')),
  'premisa: almacen.recibir lo tiene Almacén, y no Logística, Contabilidad, Gerencia, Administración ni Supervisión General');
-- Supervisión General lee la bitácora de auditoría y no ve el tablero.
select test.afirmar(
  exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
           where rp.permiso_codigo = 'auditoria.ver' and r.codigo = 'SUPERVISOR_GENERAL')
  and not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                   where rp.permiso_codigo = 'entre_areas.ver' and r.codigo = 'SUPERVISOR_GENERAL'),
  'premisa: Supervisión General tiene auditoria.ver y no entre_areas.ver');

-- 1. Las reglas del inventario -----------------------------------------------------------------------
select test.afirmar(
  (select count(*) = 38 and min(numero) = 1 and max(numero) = 38 and count(distinct codigo) = 38
     from public.reglas_entre_areas where numero <= 38),
  'están las 38 reglas del inventario, numeradas del 1 al 38');
select test.afirmar(
  (select array_agg(n order by m) from (select modo_aprobado as m, count(*) as n from public.reglas_entre_areas
                                         where numero <= 38 group by 1) x) = array[13::bigint, 2, 20, 3],
  'lo aprobado: 13 avisan, 2 esperan, 20 siguen frenando y 3 se quitan');
select test.afirmar(
  (select array_agg(numero::integer order by numero) from public.reglas_entre_areas where modo_aprobado = 'ESPERA') = array[15, 17]
  and (select bool_and(dias_aprobados = 2) from public.reglas_entre_areas where modo_aprobado = 'ESPERA'),
  'las dos que esperan son la validación del pedido y la revisión de stock, con 2 días hábiles (decisión 2)');
select test.afirmar(
  not exists (select 1 from public.reglas_entre_areas where not gobernada and modo <> 'FRENA'),
  'la regla que todavía no gobierna su candado está en FRENA: es lo que hace la base');
-- El modo se cambia solo con su función, que deja el historial: escribirlo en
-- la tabla lo detiene un disparador, también a quien tiene todos los permisos
-- sobre ella (una migración). Y detrás del disparador sigue la regla de la
-- tabla: con la marca de la función puesta, la que no gobierna tampoco cambia.
-- Se prueba con la regla 1, que se queda en «Frena»: las que cada entrega pasa
-- a su modo aprobado (la 7, la 8 y la 33 desde la 20261221100000) ya gobiernan.
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'SE_QUITA' where numero = 1$$,
  'y no puede estar de otro modo, ni escribiendo en la tabla: el modo se cambia con su función',
  'se cambia con cambiar_regla_entre_areas');
select set_config('entre_areas.cambia_regla', 'si', true);
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'SE_QUITA' where numero = 1$$,
  'ni aunque el disparador lo dejara pasar: la que no gobierna su candado frena', 'ck_reglas_entre_areas_gobernada');
select set_config('entre_areas.cambia_regla', '', true);
-- El código es la llave de la regla: no se cambia en ningún modo, tampoco en
-- la que frena y todavía no gobierna su candado.
select test.debe_fallar(
  $$update public.reglas_entre_areas set codigo = 'QA_580_OTRO_CODIGO' where numero = 1$$,
  'y su código no se cambia: es su llave', 'es su llave');
select test.debe_fallar(
  $$insert into public.reglas_entre_areas
      (numero, codigo, grupo, nombre, espera, debe, que_dice, modo, modo_aprobado, que_pasara, entrega, gobernada,
       permiso_que_debe, paso, documento_tipo, pide_motivo)
    values (991, 'QA_NACE_AVISANDO', 'MATERIALES', 'QA: una regla que nace avisando', 'Almacén', 'Logística',
            '«QA: no debería entrar.»', 'AVISA', 'AVISA', 'QA: no debería entrar.', 3, true,
            'compras.crear', 'QA: marca la entrega.', 'ORDEN_COMPRA', false)$$,
  'una regla nace frenando: no entra ya avisando, sin su fila en el historial', 'nace frenando');
select test.afirmar(
  not exists (select 1 from public.reglas_entre_areas where modo_aprobado = 'FRENA' and modo <> 'FRENA'),
  'la firma, la plata y la evidencia siguen frenando');
select test.afirmar(
  not exists (select 1 from public.reglas_entre_areas r
               where r.modo in ('AVISA', 'ESPERA')
                 and (r.paso is null or r.documento_tipo is null
                      or not exists (select 1 from public.roles_permisos rp join public.roles ro on ro.id = rp.rol_id
                                      where rp.permiso_codigo = r.permiso_que_debe and ro.codigo <> 'ADMIN'
                                        and not (r.permiso_que_debe = 'compras.crear'
                                                 and exists (select 1 from public.roles_permisos x
                                                              where x.rol_id = rp.rol_id
                                                                and x.permiso_codigo = 'requerimientos.administracion')))
                      or (r.pide_motivo
                          and (not exists (select 1 from public.roles_permisos rp join public.roles ro on ro.id = rp.rol_id
                                            where rp.permiso_codigo = r.permiso_que_espera and ro.codigo <> 'ADMIN')
                               or to_regclass('public.' || quote_ident(r.documento_tabla)) is null
                               or (select count(*) from pg_proc f
                                    where f.pronamespace = 'public'::regnamespace and f.proname = r.funcion_que_ve) <> 1
                               or not exists (select 1 from pg_proc f
                                               where f.pronamespace = 'public'::regnamespace and f.proname = r.funcion_que_ve
                                                 and f.prokind = 'f' and f.pronargs = 1 and not f.proretset
                                                 and f.proargtypes[0] = 'uuid'::regtype and f.prorettype = 'boolean'::regtype
                                                 and exists (select 1 from unnest(coalesce(f.proconfig, '{}'::text[])) c
                                                              where c ~ '^search_path=.+,\s*"?pg_temp"?$')))))),
  'toda regla que deja seguir dice su paso, su documento y a qué puesto le queda; si pide motivo, quién puede darlo, dónde está el documento y con qué función se sabe si quien sigue lo ve (una sola, que contesta sí o no y termina su search_path en pg_temp); y cada permiso lo tiene algún puesto, no solo quien administra el sistema');
select test.afirmar(
  (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'entre_areas.ver') = array['GERENTE'],
  'entre_areas.ver lo tiene Gerencia y nadie más');

-- La regla de este check: Almacén espera a Logística, sin gobernar todavía y
-- sin decir aún cuál es el paso de Logística, de qué documento es ni quién
-- puede decir por qué sigue.
insert into public.reglas_entre_areas
  (numero, codigo, grupo, nombre, espera, debe, que_dice, modo_aprobado, que_pasara, entrega, permiso_que_debe)
values
  (990, 'QA_REGLA_580', 'MATERIALES', 'QA: Almacén espera a Logística', 'Almacén', 'Logística',
   '«QA: Logística debe marcar la entrega.»', 'AVISA', 'QA: Almacén recibe.', 3, 'compras.crear');
select codigo as regla_frena from public.reglas_entre_areas where numero = 1 \gset

select set_config('prueba.doc1', :'doc1', true);
select set_config('prueba.alm', :'alm_id', true);
select set_config('prueba.alm2', :'alm2_id', true);
select set_config('prueba.log', :'log_id', true);

-- Las funciones internas no se llaman desde la aplicación; ninguna atiende a quien no entró.
select test.afirmar(
  not has_function_privilege('authenticated', 'public.entre_areas_deja_seguir(text,text,uuid,text,text,timestamptz,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.entre_areas_cerrar(text,text,uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.entre_areas_seguir(text,text,uuid,text)', 'execute')
  and has_function_privilege('authenticated', 'public.cambiar_regla_entre_areas(text,text,integer,text)', 'execute')
  and has_function_privilege('authenticated', 'public.pendientes_entre_areas_de_mi_puesto()', 'execute')
  and not has_function_privilege('anon', 'public.pendientes_entre_areas_de_mi_puesto()', 'execute')
  and has_function_privilege('authenticated', 'public.pendientes_entre_areas_que_me_tocan()', 'execute')
  and not has_function_privilege('anon', 'public.pendientes_entre_areas_que_me_tocan()', 'execute')
  and has_function_privilege('authenticated', 'public.entre_areas_me_toca(text)', 'execute')
  and not has_function_privilege('anon', 'public.entre_areas_me_toca(text)', 'execute')
  and not has_function_privilege('anon', 'public.entre_areas_seguir(text,text,uuid,text)', 'execute'),
  'el candado y el cierre son internos; decir el motivo, cambiar la regla y contar lo propio sí se llaman, y nada atiende a quien no entró');
select test.afirmar(
  not has_table_privilege('authenticated', 'public.reglas_entre_areas', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.reglas_entre_areas_cambios', 'insert,update,delete')
  and not has_table_privilege('authenticated', 'public.pendientes_entre_areas', 'insert,update,delete')
  and not has_table_privilege('anon', 'public.reglas_entre_areas', 'select')
  and not has_table_privilege('anon', 'public.pendientes_entre_areas', 'select'),
  'las tres tablas se leen, no se escriben a mano, y quien no entró no las lee');

set local role authenticated;

-- 2. Quién cambia una regla ---------------------------------------------------------------------------
select test.como_usuario(:'alm_id');
select test.afirmar((select count(*) >= 39 from public.reglas_entre_areas),
  'Almacén lee las reglas: toda pantalla con un candado necesita saber su modo');
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'AVISA', gobernada = true where codigo = 'QA_REGLA_580'$$,
  'Almacén no cambia una regla escribiendo en la tabla', 'permission denied');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: Almacén quiere seguir')$$,
  'Almacén no cambia una regla con la función', 'solo quien administra');

select test.como_usuario(:'ger_id');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: Gerencia quiere que avise')$$,
  'Gerencia consulta las reglas y no las cambia (decisión 6)', 'solo quien administra');

select test.como_usuario(:'adm_id');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: todavía no gobierna su candado')$$,
  'ni el administrador cambia la regla que todavía no gobierna su candado', 'no gobierna su candado');

-- La entrega que conecta el candado marca la regla; desde ahí se puede cambiar.
reset role;
update public.reglas_entre_areas set gobernada = true, permiso_que_debe = null where codigo = 'QA_REGLA_580';
set local role authenticated;

-- Pero no puede dejar seguir sin decir a qué puesto le queda el pendiente, ni
-- con un permiso que no tiene ningún puesto: el pendiente no le llegaría a
-- nadie, y el paso se quedaría sin dueño sin que nada avise.
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: sin decir a quién le queda')$$,
  'la regla que no dice a qué puesto le queda el pendiente no puede dejar seguir', 'no dice a qué puesto le queda el pendiente');
reset role;
update public.reglas_entre_areas set permiso_que_debe = 'qa_580.de_nadie' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con un permiso que no tiene nadie')$$,
  'ni la que deja el pendiente a un permiso que no tiene ningún rol', 'no lo tiene ningún puesto: el pendiente no le quedaría a nadie');
reset role;
update public.reglas_entre_areas set permiso_que_debe = 'qa_580.solo_admin' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'ESPERA', 2, 'QA: con un permiso que solo tiene el administrador')$$,
  'ni a uno que solo tiene quien administra el sistema: no es un puesto que deba un paso', 'no lo tiene ningún puesto: el pendiente no le quedaría a nadie');
reset role;
update public.reglas_entre_areas set permiso_que_debe = 'compras.crear' where codigo = 'QA_REGLA_580';
set local role authenticated;

-- Pero no puede dejar seguir sin decir qué paso queda debiendo el área: es lo
-- que va a leer el puesto que lo debe, en su «Te toca» y en su aviso.
select test.como_usuario(:'adm_id');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: sin decir cuál es el paso')$$,
  'la regla que no dice qué paso queda debiendo no puede dejar seguir', 'no dice qué paso queda debiendo Logística');
reset role;
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'AVISA' where codigo = 'QA_REGLA_580'$$,
  'ni escribiendo en la tabla, aunque ya gobierne su candado: quedaría sin su fila en el historial',
  'se cambia con cambiar_regla_entre_areas');
select set_config('entre_areas.cambia_regla', 'si', true);
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'AVISA' where codigo = 'QA_REGLA_580'$$,
  'y detrás del disparador, la regla de la tabla: la que deja seguir dice a quién le queda y qué paso es', 'ck_reglas_entre_areas_quien_debe');
select set_config('entre_areas.cambia_regla', '', true);
update public.reglas_entre_areas set paso = 'QA: marca la entrega de la compra.' where codigo = 'QA_REGLA_580';
set local role authenticated;

-- Ni sin decir de qué documento es, quién puede decir por qué sigue y en qué
-- tabla está el documento: con eso se comprueba después quién sigue y con qué.
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: sin decir de qué documento es')$$,
  'la regla que no dice de qué documento es no puede dejar seguir', 'no dice de qué documento es');
reset role;
update public.reglas_entre_areas set documento_tipo = 'ORDEN_COMPRA' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: sin decir quién puede seguir')$$,
  'la regla que pide motivo y no dice qué puesto puede darlo no puede dejar seguir', 'no dice qué puesto puede decir por qué sigue');
reset role;
update public.reglas_entre_areas set permiso_que_espera = 'qa_580.solo_admin' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: nadie podría decir por qué sigue')$$,
  'ni la que pide el motivo a un permiso que no tiene ningún puesto', 'nadie podría hacerla seguir');
reset role;
update public.reglas_entre_areas set permiso_que_espera = 'almacen.recibir' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: sin decir dónde está el documento')$$,
  'ni la que no dice en qué tabla está su documento', 'no dice en qué tabla está su documento');
reset role;
update public.reglas_entre_areas set documento_tabla = 'qa_580_no_existe' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con una tabla que no existe')$$,
  'ni la que nombra una tabla que no existe', 'esa tabla no existe');
reset role;
update public.reglas_entre_areas set documento_tabla = 'qa_580_documentos' where codigo = 'QA_REGLA_580';
set local role authenticated;

-- Ni sin la función que dice si quien sigue ve ese documento: decir por qué se
-- sigue corre como dueña, y sin preguntar dejaría anotar un motivo sobre el
-- documento de otra área a cualquiera que tenga el permiso del paso.
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: sin decir cómo se sabe si lo ve')$$,
  'ni la que no dice con qué función se sabe si quien sigue ve su documento', 'no dice con qué función se sabe si quien sigue ve su documento');
reset role;
select set_config('entre_areas.cambia_regla', 'si', true);
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'AVISA' where codigo = 'QA_REGLA_580'$$,
  'ni en la tabla: la que pide motivo lleva también esa función', 'ck_reglas_entre_areas_quien_debe');
select set_config('entre_areas.cambia_regla', '', true);
update public.reglas_entre_areas set funcion_que_ve = 'qa_580_no_existe' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con una función que no existe')$$,
  'ni la que nombra una función que no existe', 'no existe, o no recibe el id del documento y contesta sí o no');
reset role;
update public.reglas_entre_areas set funcion_que_ve = 'qa_580_otra_forma' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con una función que no contesta sí o no')$$,
  'ni la que nombra una función que no contesta sí o no', 'no existe, o no recibe el id del documento y contesta sí o no');
reset role;
update public.reglas_entre_areas set funcion_que_ve = 'qa_580_varias' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con una función que contesta varias filas')$$,
  'ni la que contesta varias filas en vez de un sí o un no', 'no existe, o no recibe el id del documento y contesta sí o no');
-- Con dos funciones del mismo nombre, quien sigue recibiría el error del motor
-- («no es única») en vez de su respuesta.
reset role;
update public.reglas_entre_areas set funcion_que_ve = 'qa_580_dos' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con dos funciones del mismo nombre')$$,
  'ni la que nombra una función que no es la única con su nombre', 'Hay más de una función «qa_580_dos»');
-- Y con el `search_path` de siempre, una tabla temporal con el nombre de la del
-- documento contestaría por ella: la función corre como dueña.
reset role;
update public.reglas_entre_areas set funcion_que_ve = 'qa_580_sin_pg_temp' where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: con una función que puede leer una tabla temporal')$$,
  'ni la que nombra una función cuyo search_path no termina en pg_temp', 'tiene que terminar en pg_temp');
reset role;
update public.reglas_entre_areas set funcion_que_ve = 'qa_580_lo_ve' where codigo = 'QA_REGLA_580';
set local role authenticated;

select test.como_usuario(:'adm_id');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'corto')$$,
  'cambiar una regla pide el porqué', 'al menos 10 letras');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'ESPERA', null, 'QA: que espere sin decir cuántos días')$$,
  'la regla que espera lleva sus días', 'de 1 a 30');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'CUALQUIERA', null, 'QA: un modo que no existe')$$,
  'el modo es uno de los cuatro', 'Elige el modo');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_NO_EXISTE', 'AVISA', null, 'QA: una regla que no existe')$$,
  'la regla tiene que existir', 'No existe la regla');
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: el candado ya pasa por la regla');
select test.afirmar(
  (select modo = 'AVISA' and dias_de_espera is null from public.reglas_entre_areas where codigo = 'QA_REGLA_580'),
  'el administrador pasó la regla a AVISA');
-- Quién: quien administra el sistema, que es lo único que puede ser. El cargo
-- de su ficha no se copia: en una cuenta con cargo «Gerencia» el historial
-- diría que la cambió Gerencia, que solo consulta (decisión 6).
select test.afirmar(
  (select count(*) = 1 and bool_and(modo_antes = 'FRENA' and modo_despues = 'AVISA'
                                    and cambiado_por = current_setting('request.jwt.claim.sub')::uuid
                                    and cambiado_puesto = 'Administrador del sistema'
                                    and cambiado_puesto is distinct from public.puesto_de(cambiado_por)
                                    and motivo = 'QA: el candado ya pasa por la regla')
     from public.reglas_entre_areas_cambios where regla_codigo = 'QA_REGLA_580'),
  'el cambio quedó en el historial: de qué a qué, quién (el administrador del sistema, no el cargo de su ficha) y por qué');
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: otra vez lo mismo, sin cambio')$$,
  'cambiarla a lo que ya es no deja una fila vacía en el historial', 'ya está así');

-- Sin cuenta: una llamada que entra por la API no es una entrega del sistema,
-- aunque no traiga sesión. La entrega del sistema es la migración: sin sesión y
-- sin el rol de la API.
select set_config('request.jwt.claim.sub', '', true);
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'FRENA', null, 'QA: por la API y sin cuenta')$$,
  'por la API y sin cuenta no se cambia una regla', 'solo quien administra');
reset role;
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'FRENA', null, 'QA: una entrega del sistema la devuelve a frenar');
select test.afirmar(
  (select modo = 'FRENA' from public.reglas_entre_areas where codigo = 'QA_REGLA_580')
  and (select count(*) = 1 from public.reglas_entre_areas_cambios
        where regla_codigo = 'QA_REGLA_580' and modo_despues = 'FRENA' and cambiado_por is null and cambiado_puesto is null),
  'una migración (sin sesión y sin el rol de la API) sí la cambia, y el historial dice que no fue una persona');
set local role authenticated;
select test.como_usuario(:'adm_id');
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: y vuelve a avisar para lo que sigue');

-- Con la regla ya dejando seguir, lo que la conecta a su candado no se cambia
-- escribiendo en la tabla: la función lo comprobó al ponerle su modo, y así
-- quedaría avisando con lo que nadie miró (el pendiente a nombre de un permiso
-- que no tiene ningún puesto, una función que puede leer una tabla temporal).
-- Se prueba como lo haría una migración, sin el rol de la API, que en esa
-- tabla no escribe nunca. Cada dato, con su comprobación.
reset role;
select test.debe_fallar(
  $$update public.reglas_entre_areas set permiso_que_debe = 'qa_580.de_nadie' where codigo = 'QA_REGLA_580'$$,
  'con la regla avisando, a quién le queda el pendiente no se cambia escribiendo en la tabla', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set permiso_que_espera = 'qa_580.solo_admin' where codigo = 'QA_REGLA_580'$$,
  'ni quién puede decir por qué sigue', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set funcion_que_ve = 'qa_580_sin_pg_temp' where codigo = 'QA_REGLA_580'$$,
  'ni la función con que se sabe si quien sigue ve el documento', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set documento_tabla = 'qa_580_no_existe' where codigo = 'QA_REGLA_580'$$,
  'ni la tabla donde está el documento', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set documento_tipo = 'REQUERIMIENTO' where codigo = 'QA_REGLA_580'$$,
  'ni de qué documento es', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set pide_motivo = false where codigo = 'QA_REGLA_580'$$,
  'ni si pide un motivo', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set gobernada = false where codigo = 'QA_REGLA_580'$$,
  'ni si gobierna su candado', 'Pásala antes a FRENA');
-- La marca de la función deja pasar el cambio de modo y nada más: puesta a
-- mano, no abre lo que conecta la regla. Y su código no se cambia con ella ni
-- sin ella: su candado lo lleva escrito y con otro dejaría de encontrarla.
select set_config('entre_areas.cambia_regla', 'si', true);
select test.debe_fallar(
  $$update public.reglas_entre_areas set permiso_que_debe = 'qa_580.de_nadie' where codigo = 'QA_REGLA_580'$$,
  'ni con la marca de la función puesta a mano, que solo deja cambiar el modo', 'Pásala antes a FRENA');
select test.debe_fallar(
  $$update public.reglas_entre_areas set codigo = 'QA_REGLA_580_B' where codigo = 'QA_REGLA_580'$$,
  'ni su código, que es su llave', 'es su llave');
select set_config('entre_areas.cambia_regla', '', true);
select test.afirmar(
  (select gobernada and pide_motivo and modo = 'AVISA' and permiso_que_debe = 'compras.crear' and permiso_que_espera = 'almacen.recibir'
          and funcion_que_ve = 'qa_580_lo_ve' and documento_tabla = 'qa_580_documentos' and documento_tipo = 'ORDEN_COMPRA'
     from public.reglas_entre_areas where codigo = 'QA_REGLA_580'),
  'y la regla sigue conectada como la comprobó la función');
-- El camino que sí vale: vuelve a FRENA, se conecta de nuevo y recibe su modo
-- otra vez, que lo comprueba. Con un permiso que no tiene nadie, no pasa.
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'FRENA', null, 'QA: vuelve a frenar para conectarla de nuevo');
update public.reglas_entre_areas set permiso_que_debe = 'qa_580.de_nadie' where codigo = 'QA_REGLA_580';
select test.debe_fallar(
  $$select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: conectada con un permiso que no tiene nadie')$$,
  'frenando sí se conecta de nuevo, y al ponerle su modo la función lo vuelve a comprobar', 'no lo tiene ningún puesto');
update public.reglas_entre_areas set permiso_que_debe = 'compras.crear' where codigo = 'QA_REGLA_580';
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: conectada de nuevo, vuelve a avisar');
set local role authenticated;

select test.como_usuario(:'ger_id');
select test.afirmar((select count(*) = 5 from public.reglas_entre_areas_cambios where regla_codigo = 'QA_REGLA_580'),
  'Gerencia lee el historial de la regla, con sus cinco cambios');
select test.como_usuario(:'alm_id');
select test.afirmar((select count(*) = 0 from public.reglas_entre_areas_cambios),
  'Almacén no lee el historial de las reglas');

-- 3. El pendiente -------------------------------------------------------------------------------------
-- 3.1 Decir por qué se sigue
select test.como_usuario(:'alm_id');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', :'regla_frena', 'ORDEN_COMPRA', :'doc1', 'QA: llegó el camión'),
  'no se sigue con una regla que frena', 'todavía no se puede seguir');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', '  ya '),
  'seguir pide un motivo', 'por qué sigues sin esperar a Logística');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'orden', :'doc1', 'QA: llegó el camión'),
  'seguir pide el documento', 'con qué documento');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'REQUERIMIENTO', :'doc1', 'QA: llegó el camión'),
  'y el documento es el de la regla, no otro', 'con qué documento');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc_que_no_existe', 'QA: llegó el camión'),
  'no se dice por qué sigue un documento que no existe',
  'Ese documento no existe o no es de los que ve tu puesto: recarga la pantalla y vuelve a intentar.');
-- Ni el que existe y su puesto no ve, aunque tenga el permiso del paso. Se le
-- dice lo mismo, palabra por palabra: el mensaje no confirma que existe.
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc8', 'QA: llegó el camión'),
  'ni el que existe y no es de los que ve: tener el permiso del paso no alcanza',
  'Ese documento no existe o no es de los que ve tu puesto: recarga la pantalla y vuelve a intentar.');
-- Si después de conectar la regla aparece otra función con el nombre de la
-- suya, la pregunta ya no se puede hacer: se dice en castellano y con el nombre
-- de la regla, no con el error del motor.
reset role;
create function public.qa_580_lo_ve(p_id uuid, p_otro text default 'x') returns boolean
language sql stable set search_path to 'public', 'pg_temp' as $$ select true; $$;
set local role authenticated;
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: llegó el camión'),
  'si la función de la regla dejó de ser única, quien sigue lee qué pasó y a quién avisar, no el error del motor',
  'ya no puede comprobar su documento: avisa a quien administra el sistema');
reset role;
drop function public.qa_580_lo_ve(uuid, text);
-- Lo mismo si la función pasó a contestar varias filas o a ser un
-- procedimiento: el motor lo dice con otros dos errores, y quien sigue lee lo
-- mismo que antes.
drop function public.qa_580_lo_ve(uuid);
create function public.qa_580_lo_ve(p_id uuid) returns setof boolean
language sql stable set search_path to 'public', 'pg_temp' as $$ select true union all select false; $$;
set local role authenticated;
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: llegó el camión'),
  'si la función de la regla pasó a contestar varias filas, también lo lee en castellano',
  'ya no puede comprobar su documento: avisa a quien administra el sistema');
reset role;
drop function public.qa_580_lo_ve(uuid);
create procedure public.qa_580_lo_ve(p_id uuid)
language sql set search_path to 'public', 'pg_temp' as $$ select 1; $$;
set local role authenticated;
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: llegó el camión'),
  'y si pasó a ser un procedimiento',
  'ya no puede comprobar su documento: avisa a quien administra el sistema');
reset role;
drop procedure public.qa_580_lo_ve(uuid);
-- La de verdad vuelve a su sitio para lo que sigue.
create function public.qa_580_lo_ve(p_id uuid) returns boolean
language sql stable set search_path to 'public', 'pg_temp' as $$
  select exists (select 1 from public.qa_580_documentos d
                  where d.id = p_id and (d.solo_de is null or d.solo_de = public.usuario_actual()));
$$;
set local role authenticated;
select test.debe_fallar(
  $$insert into public.pendientes_entre_areas (regla_codigo, documento_tipo, documento_id, motivo, avanzo_por, avanzo_puesto, debe, paso, permiso_que_debe)
    values ('QA_REGLA_580', 'ORDEN_COMPRA', current_setting('prueba.doc1')::uuid, 'QA: a mano', current_setting('prueba.alm')::uuid, 'Almacén', 'Logística', 'QA: a mano', 'compras.crear')$$,
  'nadie anota un pendiente a mano', 'permission denied');

-- Cada puesto registra solo lo suyo: el porqué lo dice quien registra el paso
-- que espera. Ni Contabilidad, ni Gerencia, ni Logística, que es quien lo debe.
select test.como_usuario(:'con_id');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: Contabilidad quiere que siga'),
  'Contabilidad no registra ese paso: no puede decir por qué sigue', 'Tu puesto no registra este paso');
select test.como_usuario(:'ger_id');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: Gerencia quiere que siga'),
  'Gerencia consulta: tampoco', 'Tu puesto no registra este paso');
select test.como_usuario(:'log_id');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: Logística se da por avisada'),
  'ni Logística, que es quien debe el paso', 'Tu puesto no registra este paso');
-- Se mira sin el filtro de nadie: con la sesión de Logística, que no lee los
-- motivos sin usar, la tabla se vería vacía aunque algo hubiera quedado.
reset role;
select test.afirmar(
  not exists (select 1 from public.pendientes_entre_areas),
  'y ninguno de esos intentos dejó nada anotado');
set local role authenticated;

select test.como_usuario(:'alm_id');
select pendiente as p1, ya_seguia as p1_ya
  from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', '  QA: llegó el camión y hay que descargar  ') \gset
select test.afirmar(not :'p1_ya'::boolean, 'y la función dice que ese documento todavía no había seguido');
select test.afirmar(
  (select estado = 'AUTORIZADO' and motivo = 'QA: llegó el camión y hay que descargar' and abierto_en is null
          and avanzo_por = current_setting('prueba.alm')::uuid and avanzo_puesto = public.puesto_de(avanzo_por)
          and debe = 'Logística' and paso = 'QA: marca la entrega de la compra.' and permiso_que_debe = 'compras.crear'
     from public.pendientes_entre_areas where id = :'p1'),
  'el motivo quedó anotado, con el puesto de quien sigue, a quién se le va a deber y qué paso; el documento todavía no siguió');
-- Corregir el motivo antes de seguir no deja dos filas. (La función va en su
-- propia sentencia: la que la llama no ve lo que la función acaba de escribir.)
select pendiente as p1_otra_vez, ya_seguia as p1_ya
  from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: llegó el camión') \gset
select test.afirmar(
  :'p1_otra_vez' = :'p1' and not :'p1_ya'::boolean
  and (select count(*) = 1 and bool_and(motivo = 'QA: llegó el camión') from public.pendientes_entre_areas
        where regla_codigo = 'QA_REGLA_580' and documento_id = :'doc1'),
  'decirlo otra vez corrige el mismo motivo');

-- Otra cuenta del mismo puesto dice el suyo con el mismo documento: queda
-- aparte. No escribe encima del motivo ni del nombre de la primera, que después
-- tiene que poder seguir con lo que dijo.
select test.como_usuario(:'alm2_id');
select pendiente as p1_de_otra
  from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: lo dice la otra cuenta de Almacén') \gset
select test.afirmar(
  :'p1_de_otra' <> :'p1'
  and (select count(*) = 1 and bool_and(avanzo_por = current_setting('prueba.alm2')::uuid and estado = 'AUTORIZADO')
         from public.pendientes_entre_areas),
  'la otra cuenta de Almacén deja su propio motivo, y solo ve el suyo');
select test.como_usuario(:'alm_id');
select test.afirmar(
  (select count(*) = 1 and bool_and(id = :'p1' and motivo = 'QA: llegó el camión' and estado = 'AUTORIZADO'
                                    and avanzo_por = current_setting('prueba.alm')::uuid)
     from public.pendientes_entre_areas),
  'el motivo de la primera sigue siendo el suyo, con su nombre: nadie lo pisó');

-- El puesto que debería el paso todavía no lee nada: el documento no siguió, y
-- el motivo que alguien dio y no usó no dejó nada a su nombre.
select test.como_usuario(:'log_id');
select test.afirmar(
  public.entre_areas_me_toca('compras.crear')
  and (select count(*) = 0 from public.pendientes_entre_areas)
  and (select c.me_tocan = 0 from public.pendientes_entre_areas_de_mi_puesto() c)
  and not exists (select 1 from public.pendientes_entre_areas_que_me_tocan()),
  'Logística, que debería el paso, no lee los motivos que nadie usó todavía: el documento no siguió y no le toca nada');

select test.como_usuario(:'con_id');
select test.afirmar((select count(*) = 0 from public.pendientes_entre_areas),
  'Contabilidad, que ni sigue ni debe, no ve el pendiente');

-- 3.2 El candado: lo llama la función que antes frenaba, con la sesión de quien avanza.
reset role;
select test.como_usuario(:'con_id');
select test.afirmar(
  not public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'OC-QA-580'),
  'el motivo de Almacén no le sirve a otra cuenta: a Contabilidad el candado la frena');
select test.como_usuario(:'alm_id');
select test.afirmar(
  not public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc2', 'OC-QA-580-B'),
  'sin haber dicho por qué, el candado frena como siempre');
select test.afirmar(
  not public.entre_areas_deja_seguir(:'regla_frena', 'ORDEN_COMPRA', :'doc1', 'OC-QA-580'),
  'la regla que frena, frena');
select test.debe_fallar(
  format('select public.entre_areas_deja_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'REQUERIMIENTO', :'doc1', 'OC-QA-580'),
  'el candado nombra el documento de su regla: con otro, se detiene y lo dice', 'no dijo qué documento sigue');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', '  OC-QA-580  ', ' QA_COD_580 ',
                                      now() - interval '9 days') as siguio \gset
select test.afirmar(:'siguio'::boolean, 'con el motivo dicho, el candado deja seguir a la primera cuenta, aunque otra haya dicho el suyo después');
select test.afirmar(
  (select estado = 'ABIERTO' and abierto_en is not null and documento_nombre = 'OC-QA-580' and codigo_interno = 'QA_COD_580'
          and esperaba_desde is not null and cerrado_en is null and motivo = 'QA: llegó el camión'
          and avanzo_por = current_setting('prueba.alm')::uuid
     from public.pendientes_entre_areas where id = :'p1'),
  'el pendiente quedó abierto, con el nombre del documento, su código interno y el motivo de quien siguió');
-- A quién le llega: a toda cuenta activa con el permiso del paso que falta (como
-- `avisar_a_permiso`), menos a quien siguió. Se cuenta contra el catálogo.
select count(*) as deben from public.usuarios u
 where u.activo and u.id <> :'alm_id'
   and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.crear')
   and not exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.administracion') \gset
select test.afirmar(
  (select count(*) = :deben and count(*) >= 1
          and bool_or(n.usuario_id = current_setting('prueba.log')::uuid)
          and not bool_or(n.usuario_id in (:'alm_id', :'alm2_id', :'ger_id', :'con_id', :'admi_id', :'sup_id'))
          and bool_and(n.leida_en is null)
          and bool_and(n.ruta = '/entre-areas' and n.titulo = 'OC-QA-580 siguió sin tu paso'
                       and n.cuerpo = 'QA: marca la entrega de la compra. ' || public.puesto_de(current_setting('prueba.alm')::uuid)
                                      || ' siguió sin esperar a Logística: «QA: llegó el camión».')
     from public.notificaciones n where n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = :'p1'),
  'el aviso le llegó a Logística: primero su paso, después el puesto de quien siguió y su motivo; a Almacén, Gerencia, Contabilidad, Administración y Supervisión, no');
-- A quien le llega el aviso es a quien le toca, y a nadie más: la regla del
-- aviso (`avisar_a_permiso`) y la de «Te toca» (`entre_areas_me_toca`) son dos
-- funciones y tienen que decir lo mismo de cada cuenta activa.
select set_config('prueba.p1', :'p1', true);
do $$
declare
  u record;
  v_toca   boolean;
  v_aviso  boolean;
  v_vistas integer := 0;
begin
  for u in select id, correo from public.usuarios where activo and id <> current_setting('prueba.alm')::uuid loop
    perform test.como_usuario(u.id);
    v_toca := public.entre_areas_me_toca('compras.crear');
    v_aviso := exists (select 1 from public.notificaciones n
                        where n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = current_setting('prueba.p1')::uuid
                          and n.usuario_id = u.id);
    if v_toca is distinct from v_aviso then
      raise exception 'A % le % el pendiente y el aviso % le llegó: las dos reglas se separaron.',
        u.correo, case when v_toca then 'toca' else 'no toca' end, case when v_aviso then 'sí' else 'no' end;
    end if;
    v_vistas := v_vistas + 1;
  end loop;
  perform test.afirmar(v_vistas >= 5, 'a cada cuenta activa le toca el pendiente si y solo si le llegó su aviso (' || v_vistas || ' cuentas)');
end $$;
select test.como_usuario(:'alm_id');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'OC-QA-580') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and (select count(*) = :deben from public.notificaciones where origen_tabla = 'pendientes_entre_areas' and origen_id = :'p1')
  and (select count(*) filter (where estado = 'ABIERTO') = 1 from public.pendientes_entre_areas
        where regla_codigo = 'QA_REGLA_580' and documento_id = :'doc1'),
  'seguir otra vez con el mismo documento no pide otro motivo ni repite el aviso');
-- La otra cuenta, que también había dicho por qué: el documento ya siguió, así
-- que pasa, pero no abre un segundo pendiente ni manda otro aviso.
select test.como_usuario(:'alm2_id');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'OC-QA-580') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and (select count(*) filter (where estado = 'ABIERTO') = 1 and count(*) filter (where estado = 'AUTORIZADO') = 1
         from public.pendientes_entre_areas where regla_codigo = 'QA_REGLA_580' and documento_id = :'doc1')
  and (select estado = 'AUTORIZADO' from public.pendientes_entre_areas where id = :'p1_de_otra')
  and (select count(*) = :deben from public.notificaciones n
        where n.origen_tabla = 'pendientes_entre_areas'
          and n.origen_id in (select id from public.pendientes_entre_areas where documento_id = :'doc1')),
  'con el pendiente ya abierto, la otra cuenta pasa sin abrir otro: un solo pendiente y un solo aviso por documento');
select test.como_usuario(:'alm_id');
-- El pendiente guarda el paso como se dijo al seguir: si la regla lo redacta
-- distinto después, lo que quedó debiendo este documento no cambia.
update public.reglas_entre_areas set paso = 'QA: el paso, dicho de otra forma.' where codigo = 'QA_REGLA_580';
select test.afirmar(
  (select paso = 'QA: marca la entrega de la compra.' from public.pendientes_entre_areas where id = :'p1'),
  'el pendiente guarda el paso que se debía cuando el documento siguió, aunque la regla lo redacte distinto después');
update public.reglas_entre_areas set paso = 'QA: marca la entrega de la compra.' where codigo = 'QA_REGLA_580';

-- Lo que debe cada puesto, contado contra el catálogo: los pendientes abiertos
-- cuyo permiso tiene su rol, sin lo de `compras.crear` para quien lleva
-- `requerimientos.administracion`. Es lo que su «Te toca» tiene que decir.
select count(*) filter (where d.cuenta = :'log_id') as debe_log,
       count(*) filter (where d.cuenta = :'alm_id') as debe_alm,
       count(*) filter (where d.cuenta = :'ger_id') as debe_ger,
       count(*) filter (where d.cuenta = :'con_id') as debe_con,
       count(*) filter (where d.cuenta = :'admi_id') as debe_admi
  from (select u.id as cuenta
          from public.pendientes_entre_areas p
          join public.usuarios u on u.id in (:'log_id', :'alm_id', :'ger_id', :'con_id', :'admi_id')
         where p.estado = 'ABIERTO'
           and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = p.permiso_que_debe)
           and not (p.permiso_que_debe = 'compras.crear'
                    and exists (select 1 from public.roles_permisos rp
                                 where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.administracion'))) d \gset

set local role authenticated;
select pendiente as p1_otra_vez, ya_seguia as p1_ya
  from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: otro motivo después') \gset
select test.afirmar(
  :'p1_otra_vez' = :'p1' and :'p1_ya'::boolean
  and (select motivo = 'QA: llegó el camión' from public.pendientes_entre_areas where id = :'p1')
  and not exists (select 1 from public.pendientes_entre_areas where motivo = 'QA: otro motivo después'),
  'con el pendiente ya abierto, el motivo que quedó no se cambia, y la función lo dice (ya seguía) para que la pantalla no lo dé por anotado');

-- Quién lo ve, con su rol: quien siguió, quien debe y Gerencia. Y las dos
-- cuentas de «Te toca»: lo que debe el puesto y lo que hizo seguir la cuenta.
select test.afirmar((select count(*) = 1 from public.pendientes_entre_areas where id = :'p1'),
  'Almacén ve el pendiente que dejó');
select test.afirmar(
  (select c.me_tocan = :debe_alm and c.hice_seguir = 1 from public.pendientes_entre_areas_de_mi_puesto() c)
  and not public.tiene_permiso('compras.crear')
  and not exists (select 1 from public.pendientes_entre_areas_que_me_tocan() where pendiente = :'p1'),
  'a Almacén, que lo hizo seguir, no le cuenta como suyo; le cuenta como lo que hizo seguir y espera a otra área');
select test.como_usuario(:'alm2_id');
select test.afirmar(
  (select c.me_tocan = 0 and c.hice_seguir = 0 from public.pendientes_entre_areas_de_mi_puesto() c)
  and (select count(*) = 1 and bool_and(id = :'p1_de_otra') from public.pendientes_entre_areas),
  'a la otra cuenta de Almacén, que dijo por qué y no llegó a seguir, no le cuenta nada, y sigue viendo solo lo suyo');
-- El documento que solo ve esta cuenta: ella sí puede decir por qué sigue.
select pendiente as p8, ya_seguia as p8_ya
  from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc8', 'QA: este documento sí lo ve') \gset
select test.afirmar(
  not :'p8_ya'::boolean
  and (select estado = 'AUTORIZADO' and avanzo_por = current_setting('prueba.alm2')::uuid
         from public.pendientes_entre_areas where id = :'p8'),
  'la cuenta que sí ve el documento deja su motivo sobre él');
-- Dada de baja, deja de leer lo que hizo seguir: las otras ramas de la política
-- ya pedían la cuenta activa dentro de su función, y esta no.
reset role;
select test.como_usuario(:'adm_id');
update public.usuarios set activo = false where id = :'alm2_id';
select test.como_usuario(:'alm2_id');
set local role authenticated;
select test.afirmar((select count(*) = 0 from public.pendientes_entre_areas),
  'la cuenta dada de baja ya no lee los motivos que dejó');
reset role;
select test.como_usuario(:'adm_id');
update public.usuarios set activo = true where id = :'alm2_id';
select test.como_usuario(:'alm2_id');
set local role authenticated;
select test.afirmar(
  (select count(*) = 2 and bool_and(avanzo_por = current_setting('prueba.alm2')::uuid) from public.pendientes_entre_areas),
  'y vuelta a activar, vuelve a leer los suyos');
select test.como_usuario(:'log_id');
select test.afirmar(
  (select count(*) = 1 and bool_and(id = :'p1' and estado = 'ABIERTO' and permiso_que_debe = 'compras.crear')
     from public.pendientes_entre_areas where documento_id = :'doc1')
  and (select count(*) = 0 from public.pendientes_entre_areas where estado not in ('ABIERTO', 'CERRADO')),
  'Logística ve lo que le quedó debiendo a Almacén, y no los motivos que otras cuentas dieron y no llegaron a usar');
select test.afirmar(
  (select c.me_tocan = :debe_log and c.hice_seguir = 0 from public.pendientes_entre_areas_de_mi_puesto() c) and :debe_log >= 1,
  'y su «Te toca» lo cuenta: es el puesto que debe el paso');
select test.afirmar(
  (select count(*) = :debe_log and bool_or(pendiente = :'p1') from public.pendientes_entre_areas_que_me_tocan()),
  'cuáles le tocan son los mismos que cuenta, y entre ellos está el que dejó Almacén');
select test.debe_fallar(
  format('update public.pendientes_entre_areas set estado = %L, cerrado_en = now() where id = %L', 'CERRADO', :'p1'),
  'Logística no cierra su pendiente a mano: se cierra al hacer su paso', 'permission denied');
select test.como_usuario(:'ger_id');
select test.afirmar((select count(*) = 1 from public.pendientes_entre_areas where id = :'p1'),
  'Gerencia ve el pendiente');
select test.afirmar(
  (select c.me_tocan = :debe_ger and c.hice_seguir = 0 from public.pendientes_entre_areas_de_mi_puesto() c)
  and not public.tiene_permiso('compras.crear'),
  'Gerencia lo consulta y no lo cuenta como suyo');
select test.como_usuario(:'con_id');
select test.afirmar((select count(*) = 0 from public.pendientes_entre_areas),
  'Contabilidad sigue sin verlo');
select test.afirmar(
  (select c.me_tocan = :debe_con and c.hice_seguir = 0 from public.pendientes_entre_areas_de_mi_puesto() c)
  and not public.tiene_permiso('compras.crear'),
  'y no le cuenta');
-- Administración tiene `compras.crear`, pero el paso es de Logística: ni lo ve ni le cuenta.
select test.como_usuario(:'admi_id');
select test.afirmar(public.tiene_permiso('compras.crear') and not public.entre_areas_me_toca('compras.crear')
                    and public.entre_areas_me_toca('requerimientos.administracion'),
  'a Administración no le toca lo de compras.crear, que es de Logística; lo de su propio permiso, sí');
select test.afirmar((select count(*) = 0 from public.pendientes_entre_areas),
  'Administración no ve el pendiente que debe Logística');
select test.afirmar(
  (select c.me_tocan = :debe_admi and c.hice_seguir = 0 from public.pendientes_entre_areas_de_mi_puesto() c) and :debe_admi = 0
  and not exists (select 1 from public.pendientes_entre_areas_que_me_tocan()),
  'y su «Te toca» no lo cuenta');

-- La bitácora de auditoría copia la fila entera (el motivo, quién siguió, por
-- qué cambió una regla): lo que la tabla no deja ver tampoco sale por ahí.
-- Supervisión General lee la bitácora (`auditoria.ver`) y no ve el tablero.
select test.como_usuario(:'sup_id');
select test.afirmar(
  public.tiene_permiso('auditoria.ver') and not public.tiene_permiso('entre_areas.ver')
  and (select count(*) >= 1 from public.audit_log where tabla = 'reglas_entre_areas'),
  'Supervisión General lee la bitácora: ve los cambios de las reglas, que lee cualquier cuenta');
select test.afirmar(
  (select count(*) = 0 from public.pendientes_entre_areas)
  and (select count(*) = 0 from public.reglas_entre_areas_cambios)
  and (select count(*) = 0 from public.audit_log where tabla in ('pendientes_entre_areas', 'reglas_entre_areas_cambios')),
  'pero no ve los pendientes ni el historial de las reglas, ni en sus tablas ni en la bitácora');
select test.como_usuario(:'ger_id');
select test.afirmar(
  (select count(*) >= 2 from public.audit_log where tabla = 'pendientes_entre_areas')
  and (select count(*) >= 3 from public.audit_log where tabla = 'reglas_entre_areas_cambios'),
  'Gerencia, que ve el tablero y lee la bitácora, sí los ve en la bitácora');
select test.como_usuario(:'alm_id');
select test.afirmar(
  (select count(*) = 0 from public.audit_log),
  'Almacén, que no lee la bitácora, no ve ahí nada: lo suyo lo ve en el tablero');

-- 3.3 El motivo vence: no sirve para seguir media hora después.
select test.como_usuario(:'alm_id');
select pendiente as p3 from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc3', 'QA: motivo que se quedó viejo') \gset
reset role;
update public.pendientes_entre_areas set autorizado_en = now() - interval '31 minutes' where id = :'p3';
select test.afirmar(
  not public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc3', 'OC-QA-580-C'),
  'un motivo dicho hace más de media hora ya no deja seguir: se dice de nuevo');

-- 3.4 El área hace su paso: el pendiente se cierra solo.
select test.como_usuario(:'log_id');
select public.entre_areas_cerrar('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1') as cerrados \gset
select test.afirmar(:cerrados = 1, 'al hacer Logística su paso se cierra un pendiente');
select test.afirmar(
  (select estado = 'CERRADO' and cerrado_por = current_setting('prueba.log')::uuid
          and cerrado_puesto = public.puesto_de(cerrado_por) and cerrado_en is not null
          and dias_habiles_que_tardo = public.dias_habiles_entre((esperaba_desde at time zone 'America/Lima')::date,
                                                                (now() at time zone 'America/Lima')::date)
          and dias_habiles_que_tardo between 1 and 9
     from public.pendientes_entre_areas where id = :'p1'),
  'quedó cerrado, con el puesto de quien lo cerró y los días hábiles que tardó (a lo más los 9 de calendario)');
-- El aviso ya está atendido: no se queda en la campana como si el paso faltara.
select test.afirmar(
  (select count(*) = :deben and bool_and(n.leida_en is not null)
     from public.notificaciones n where n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = :'p1'),
  'al cerrarse el pendiente, su aviso queda leído para todos los que lo recibieron');
select test.afirmar(
  (select estado = 'SIN_USAR' and abierto_en is null from public.pendientes_entre_areas where id = :'p1_de_otra'),
  'y el motivo que dio la otra cuenta y no llegó a usar queda como «sin usar»');
select test.afirmar(public.entre_areas_cerrar('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1') = 0,
  'cerrarlo otra vez no cierra nada');
select test.afirmar(public.entre_areas_cerrar('QA_REGLA_580', 'ORDEN_COMPRA', :'doc_que_no_existe') = 0
                    and public.entre_areas_cerrar('QA_NO_EXISTE', 'ORDEN_COMPRA', :'doc1') = 0,
  'y cerrar lo que no tiene pendiente no detiene el paso de quien lo hace: no hace nada');
set local role authenticated;
select test.afirmar((select c.me_tocan = :debe_log - 1 from public.pendientes_entre_areas_de_mi_puesto() c),
  'cerrado, deja de contarle a Logística');
select test.afirmar(
  (select count(*) = 1 and bool_and(id = :'p1' and estado = 'CERRADO') from public.pendientes_entre_areas where documento_id = :'doc1')
  and (select count(*) = 0 from public.pendientes_entre_areas where estado not in ('ABIERTO', 'CERRADO')),
  'Logística sigue viendo el que cerró, que queda como evidencia, y no el motivo de la otra cuenta, que quedó sin usar');
select test.como_usuario(:'alm_id');
select test.afirmar((select c.hice_seguir = 0 from public.pendientes_entre_areas_de_mi_puesto() c),
  'y a Almacén deja de contarle como lo que hizo seguir');
reset role;
select test.como_usuario(:'log_id');
-- El motivo que se dio y no se usó: el paso llegó antes.
select public.entre_areas_cerrar('QA_REGLA_580', 'ORDEN_COMPRA', :'doc3') as cerrados \gset
select test.afirmar(
  :cerrados = 0
  and (select estado = 'SIN_USAR' and abierto_en is null from public.pendientes_entre_areas where id = :'p3'),
  'el motivo que nadie llegó a usar queda como «sin usar», no como pendiente');
-- Con el anterior cerrado, el mismo documento puede dejar otro pendiente.
set local role authenticated;
select test.como_usuario(:'alm_id');
select pendiente as p1_nuevo, ya_seguia as p1_ya
  from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc1', 'QA: segunda llegada') \gset
select test.afirmar(
  :'p1_nuevo' <> :'p1' and not :'p1_ya'::boolean
  and (select estado = 'AUTORIZADO' from public.pendientes_entre_areas where id = :'p1_nuevo')
  and (select estado = 'CERRADO' from public.pendientes_entre_areas where id = :'p1'),
  'cerrado el primero, el mismo documento puede dejar otro pendiente, y el cerrado queda como estaba');

-- 3.5 La regla que espera: frena hasta cumplir sus días hábiles.
-- Aquí se prueba lo que hace cada modo, no cuál se aprobó: la regla de prueba
-- se aprueba en el que toca, porque una persona la pone solo en «Frena» o en lo
-- aprobado (migración 20261230200000, check 590).
reset role;
update public.reglas_entre_areas set modo_aprobado = 'ESPERA', dias_aprobados = 2 where codigo = 'QA_REGLA_580';
set local role authenticated;
select test.como_usuario(:'adm_id');
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'ESPERA', 2, 'QA: ahora espera dos días hábiles');
select test.como_usuario(:'alm_id');
select pendiente as p4 from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc4', 'QA: pasaron los días') \gset
select pendiente as p5 from public.entre_areas_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc5', 'QA: todavía no pasan') \gset
reset role;
-- Esperando vale lo mismo que avisando: lo que la conecta a su candado no se
-- cambia escribiendo en la tabla.
select test.debe_fallar(
  $$update public.reglas_entre_areas set permiso_que_debe = 'qa_580.de_nadie' where codigo = 'QA_REGLA_580'$$,
  'con la regla esperando, a quién le queda el pendiente tampoco se cambia escribiendo en la tabla', 'Pásala antes a FRENA');
-- El día más cercano que ya cumple 2 días hábiles y el que lleva 1, con el
-- calendario de la empresa: el check vale igual un lunes que un domingo.
select (max(d)::date::text || ' 12:00:00-05')::timestamptz as hace_2_habiles
  from generate_series((now() at time zone 'America/Lima')::date - 25, (now() at time zone 'America/Lima')::date, interval '1 day') d
 where public.dias_habiles_entre(d::date, (now() at time zone 'America/Lima')::date) >= 2 \gset
select (max(d)::date::text || ' 12:00:00-05')::timestamptz as hace_1_habil
  from generate_series((now() at time zone 'America/Lima')::date - 25, (now() at time zone 'America/Lima')::date, interval '1 day') d
 where public.dias_habiles_entre(d::date, (now() at time zone 'America/Lima')::date) = 1 \gset
select test.afirmar(
  not public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc5', 'OC-QA-580-E', null, now()),
  'la regla que espera frena el día en que nace la espera, aunque se diga por qué');
select test.afirmar(
  not public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc5', 'OC-QA-580-E', null, :'hace_1_habil'),
  'con un día hábil de espera todavía frena');
select test.afirmar(
  not public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc5', 'OC-QA-580-E'),
  'sin saber desde cuándo espera, frena');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc4', 'OC-QA-580-D', null, :'hace_2_habiles') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and (select estado = 'ABIERTO' from public.pendientes_entre_areas where id = :'p4')
  and (select estado = 'AUTORIZADO' from public.pendientes_entre_areas where id = :'p5'),
  'a los 2 días hábiles deja seguir, con su motivo, y queda el pendiente; el que no cumplió sus días sigue sin abrirse');
-- El aviso del pendiente que sigue abierto no se toca al cerrar otro.
select test.afirmar(
  (select count(*) = :deben and bool_and(n.leida_en is null)
     from public.notificaciones n where n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = :'p4'),
  'el aviso del pendiente que sigue abierto está sin leer: cerrar uno no da por leído el de otro');

-- 3.6 La regla que se quita y la que no pide motivo escrito.
select test.debe_fallar(
  $$update public.reglas_entre_areas set modo = 'SE_QUITA', dias_de_espera = null where codigo = 'QA_REGLA_580'$$,
  'tampoco la regla que ya deja seguir cambia de modo escribiendo en la tabla', 'se cambia con cambiar_regla_entre_areas');
update public.reglas_entre_areas set modo_aprobado = 'SE_QUITA', dias_aprobados = null where codigo = 'QA_REGLA_580';
select test.como_usuario(:'adm_id');
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'SE_QUITA', null, 'QA: el paso deja de pedirse');
select test.como_usuario(:'alm_id');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'ORDEN_COMPRA', :'doc6', 'OC-QA-580-F') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and not exists (select 1 from public.pendientes_entre_areas where documento_id = :'doc6'),
  'la regla que se quita deja seguir sin motivo y sin dejar pendiente');
-- El dato «por confirmar»: no pide motivo, así que no lleva quién puede darlo,
-- la tabla del documento ni la función que dice quién lo ve. Su pendiente lo
-- deja el candado.
update public.reglas_entre_areas
   set pide_motivo = false, documento_tipo = 'PERSONA', documento_tabla = null, permiso_que_espera = null,
       funcion_que_ve = null, modo_aprobado = 'AVISA'
 where codigo = 'QA_REGLA_580';
select test.como_usuario(:'adm_id');
select public.cambiar_regla_entre_areas('QA_REGLA_580', 'AVISA', null, 'QA: el dato por confirmar avisa');
select test.como_usuario(:'alm_id');
select test.debe_fallar(
  format('select public.entre_areas_seguir(%L, %L, %L, %L)', 'QA_REGLA_580', 'PERSONA', :'doc7', 'QA: un motivo que nadie pidió'),
  'la regla que no pide motivo no acepta uno: se registra con su botón de siempre', 'no pide un motivo');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'PERSONA', :'doc7', 'QA PERSONA 580') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and (select estado = 'ABIERTO' and motivo = 'Registrado por confirmar' and avanzo_por = current_setting('prueba.alm')::uuid
              and debe = 'Logística' and paso = 'QA: marca la entrega de la compra.' and permiso_que_debe = 'compras.crear'
         from public.pendientes_entre_areas where documento_id = :'doc7'),
  'el dato «por confirmar» deja su pendiente sin pedir que se escriba el motivo, con a quién le queda y qué paso');
select test.afirmar(
  (select count(*) >= 1 and bool_and(n.cuerpo = 'QA: marca la entrega de la compra. ' || public.puesto_de(current_setting('prueba.alm')::uuid)
                                                || ' siguió sin esperar a Logística: «Registrado por confirmar».')
     from public.notificaciones n
     join public.pendientes_entre_areas p on p.id = n.origen_id
    where n.origen_tabla = 'pendientes_entre_areas' and p.documento_id = :'doc7'),
  'y su aviso dice el paso y que se registró por confirmar');
select test.como_usuario(:'alm2_id');
select public.entre_areas_deja_seguir('QA_REGLA_580', 'PERSONA', :'doc7', 'QA PERSONA 580') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and (select count(*) = 1 from public.pendientes_entre_areas where documento_id = :'doc7'),
  'otra cuenta que registra con el mismo dato por confirmar pasa, y no deja un segundo pendiente');

-- El aviso guarda 200 letras de título y 500 de cuerpo. Con el paso, el nombre
-- y el motivo más largos que admite la base no cabe entero: se acortan el nombre
-- y el motivo, con «…», y la frase termina como siempre. En el pendiente quedan
-- completos.
select test.como_usuario(:'alm_id');
select rpad('QA: marca la entrega de la compra, con su guía y su factura, ', 199, 'y avisa ') || '.' as paso_largo \gset
select rpad('QA: llegó el camión y el transportista no espera, ', 300, 'hay que descargar ya ') as motivo_largo \gset
select rpad('QA PERSONA 580 ', 200, 'de nombre muy largo ') as nombre_largo \gset
update public.reglas_entre_areas set paso = :'paso_largo' where codigo = 'QA_REGLA_580';
select public.entre_areas_deja_seguir('QA_REGLA_580', 'PERSONA', :'doc9', :'nombre_largo', null, null, :'motivo_largo') as siguio \gset
select test.afirmar(
  :'siguio'::boolean
  and char_length(:'paso_largo') = 200 and char_length(:'motivo_largo') = 300 and char_length(:'nombre_largo') = 200
  and (select estado = 'ABIERTO' and motivo = btrim(:'motivo_largo') and documento_nombre = btrim(:'nombre_largo') and paso = :'paso_largo'
         from public.pendientes_entre_areas where documento_id = :'doc9'),
  'con el paso, el nombre y el motivo más largos que admite la base, el pendiente los guarda enteros');
select test.afirmar(
  (select count(*) >= 1
          and bool_and(char_length(n.cuerpo) = 500 and right(n.cuerpo, 3) = '…».'
                       and left(n.cuerpo, 200) = :'paso_largo'
                       and n.cuerpo like '% siguió sin esperar a Logística: «QA: llegó el camión%'
                       and char_length(n.titulo) = 200 and right(n.titulo, 20) = '… siguió sin tu paso'
                       and left(n.titulo, 15) = 'QA PERSONA 580 ')
     from public.notificaciones n
     join public.pendientes_entre_areas p on p.id = n.origen_id
    where n.origen_tabla = 'pendientes_entre_areas' and p.documento_id = :'doc9'),
  'y su aviso cabe en lo que guarda un aviso sin perder el final: el nombre y el motivo se acortan con «…» y la frase cierra sus comillas');
-- Logística hace ese paso: lo que Almacén hizo seguir vuelve a ser lo de antes.
update public.reglas_entre_areas set paso = 'QA: marca la entrega de la compra.' where codigo = 'QA_REGLA_580';
select test.como_usuario(:'log_id');
select test.afirmar(public.entre_areas_cerrar('QA_REGLA_580', 'PERSONA', :'doc9') = 1,
  'y al hacer Logística su paso, ese pendiente se cierra como cualquier otro');
select test.como_usuario(:'alm_id');

-- 3.7 Nada se borra, ni por fuera de la aplicación.
select test.debe_fallar(
  format('delete from public.pendientes_entre_areas where id = %L', :'p1'),
  'un pendiente no se borra', 'no se borran');
select test.debe_fallar(
  $$delete from public.reglas_entre_areas_cambios where regla_codigo = 'QA_REGLA_580'$$,
  'el historial de una regla no se borra', 'no se borran');
select test.debe_fallar(
  $$delete from public.reglas_entre_areas where codigo = 'QA_REGLA_580'$$,
  'una regla no se borra', 'no se borran');
-- Ni se vacían de una vez: `truncate` no pasa por el disparador de cada fila.
select test.debe_fallar(
  $$truncate public.pendientes_entre_areas$$,
  'el registro de pendientes no se vacía de una vez', 'no se borran');
select test.debe_fallar(
  $$truncate public.reglas_entre_areas_cambios$$,
  'ni el historial de las reglas', 'no se borran');
select test.debe_fallar(
  $$truncate public.reglas_entre_areas cascade$$,
  'ni las reglas, con todo lo que cuelga de ellas', 'no se borran');

-- 4. Lo que usa la pantalla ---------------------------------------------------------------------------
set local role authenticated;
select test.como_usuario(:'alm_id');
select test.afirmar(
  (select array_agg(d.dias order by d.posicion)
     from public.dias_habiles_en_espera_de(array[now(), null, now() - interval '10 days']::timestamptz[]) d)
  = array[0, null,
          public.dias_habiles_entre(((now() - interval '10 days') at time zone 'America/Lima')::date,
                                    (now() at time zone 'America/Lima')::date)],
  'los días hábiles salen en el orden pedido: hoy son 0, sin hora no hay días, y hace 10 días cuenta solo los laborables');
select test.afirmar(
  (select d.dias between 1 and 10 from public.dias_habiles_en_espera_de(array[now() - interval '10 days']::timestamptz[]) d),
  'diez días de calendario no dan más de diez días hábiles ni menos de uno');
-- Las dos cuentas de Almacén al final: no debe nada, y lo que hizo seguir y
-- sigue abierto son el pendiente de la regla que esperó y el dato por confirmar.
select test.afirmar(
  (select c.me_tocan = 0 and c.hice_seguir = 2 from public.pendientes_entre_areas_de_mi_puesto() c)
  and (select count(*) = 2 from public.pendientes_entre_areas
        where estado = 'ABIERTO' and avanzo_por = current_setting('prueba.alm')::uuid),
  'la cuenta de lo que Almacén hizo seguir es la de sus pendientes abiertos: dos');

reset role;
rollback;
