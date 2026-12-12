-- La evaluación de desempeño de cada jefe (pedido 31 de Administración,
-- migración 20261215100000): la hace la jefatura de cada área con el mismo
-- formato de Diseño, la recibe Recursos Humanos y la consulta Administración
-- (decisión del 2026-12-12, «Jefes evalúan; recibe RR. HH.»).
--
-- Un supervisor elige a la persona de Personal (sin leer `trabajadores`; la de
-- su área sale primero), la evalúa y la envía; otro jefe y Gerencia no la ven;
-- enviada no se corrige; Administración la ve pero no la recibe; RR. HH. la
-- devuelve (al supervisor le llega el aviso), el supervisor la reenvía y RR.
-- HH. la recibe. Gerencia evalúa a los suyos. Quien no es jefe no evalúa ni lee
-- la lista del personal. Todo con el rol real.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA','Supervisor','qa-567-sup@demo.pe','SUPERVISOR', :'sede_id') as sup_id \gset
select test.crear_usuario('QA','Logística','qa-567-log@demo.pe','COMPRADOR', :'sede_id') as taller_id \gset
select test.crear_usuario('QA','Oficina','qa-567-oficina@demo.pe','ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA','Personal','qa-567-rrhh@demo.pe','RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('QA','Gerencia','qa-567-gerencia@demo.pe','GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('QA','Operario','qa-567-op@demo.pe','OPERARIO', :'sede_id') as op_id \gset
-- El supervisor es del área que va última en el alfabeto: su gente tiene que salir primero igual.
-- El área la pone ADMIN (disparador de la cuenta).
select test.crear_usuario('QA','Admin','qa-567-admin@demo.pe','ADMIN', :'sede_id') as admin_id \gset
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas order by nombre desc limit 1) where id = :'sup_id';

insert into public.trabajadores (nombres, apellidos, dni, cargo, area_id, fecha_ingreso, creado_por)
values ('Persona', 'Check 567', '56700001', 'Soldador', (select id from public.areas order by nombre desc limit 1), date '2025-03-10', :'rrhh_id')
returning id as trab_id \gset
select set_config('prueba.e.trab', :'trab_id', true);
select set_config('prueba.e.id', gen_random_uuid()::text, true);

-- El permiso nuevo lo tienen los jefes de la decisión del 2026-12-12, y nadie más.
select test.afirmar(
  (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'evaluaciones.evaluar')
  = array['ADMINISTRACION', 'COMPRADOR', 'GERENTE', 'GERENTE_PRODUCCION', 'SUPERVISOR', 'SUPERVISOR_GENERAL'],
  'evaluaciones.evaluar lo tienen los jefes de cada área, Administración y Gerencia');
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where rp.permiso_codigo = 'evaluaciones.evaluar' and r.codigo in ('RECURSOS_HUMANOS', 'OPERARIO')),
  'Recursos Humanos y el operario no evalúan');

set local role authenticated;

-- Quien no es jefe no lee la lista del personal ni evalúa.
select test.como_usuario(:'op_id');
select test.debe_fallar($$select * from public.personal_para_evaluar()$$, 'el operario no lee la lista para evaluar', 'tu puesto no evalúa');
select test.debe_fallar($$insert into public.diseno_evaluaciones (evaluado_nombre, puesto, fecha_evaluacion, respuestas, evaluador_id)
  values ('Persona QA', 'Soldador', '2026-12-01', array_fill(3::smallint, array[20]), public.usuario_actual())$$,
  'el operario no registra evaluaciones');
select test.como_usuario(:'rrhh_id');
select test.debe_fallar($$select * from public.personal_para_evaluar()$$, 'Recursos Humanos no lee la lista para evaluar', 'tu puesto no evalúa');

-- El supervisor elige a la persona de la lista, sin DNI, aunque no lea `trabajadores`;
-- la gente de su área va primero, aunque su área sea la última del alfabeto.
select test.como_usuario(:'sup_id');
select test.afirmar(
  (select area = (select nombre from public.areas order by nombre desc limit 1) from public.personal_para_evaluar() limit 1),
  'la lista empieza por la gente del área de quien evalúa');
select test.afirmar((select count(*) = 0 from public.trabajadores), 'el supervisor no lee la tabla del personal');
select test.afirmar(
  (select nombre = 'Check 567, Persona' and cargo = 'Soldador' and fecha_ingreso = date '2025-03-10'
     from public.personal_para_evaluar() where trabajador_id = current_setting('prueba.e.trab')::uuid),
  'la lista para evaluar da nombre, cargo e ingreso de la persona');
select test.afirmar(
  not exists (select 1 from information_schema.parameters p join information_schema.routines r on r.specific_name = p.specific_name
               where r.routine_name = 'personal_para_evaluar' and p.parameter_name ilike '%dni%'),
  'la lista para evaluar no lleva el DNI');

insert into public.diseno_evaluaciones (id, trabajador_id, evaluado_nombre, puesto, area_servicio, fecha_evaluacion, respuestas,
                                        evaluador_id, evaluador_nombre)
values (current_setting('prueba.e.id')::uuid, current_setting('prueba.e.trab')::uuid, 'Check 567, Persona', 'Soldador', 'Maestranza',
        '2026-12-01', array_fill(4::smallint, array[20]), public.usuario_actual(), 'QA Supervisor');
select test.afirmar(
  (select estado = 'BORRADOR' and trabajador_id = current_setting('prueba.e.trab')::uuid and area_servicio = 'Maestranza'
     from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'el supervisor registra la evaluación de su gente, en borrador y con la persona de Personal');

-- Otro jefe, Administración (con el borrador), Recursos Humanos y Gerencia no la ven.
select test.como_usuario(:'taller_id');
select test.afirmar((select count(*) = 0 from public.diseno_evaluaciones), 'otro jefe (Logística) no ve la evaluación ajena');
update public.diseno_evaluaciones set comentarios = 'Cambio ajeno' where id = current_setting('prueba.e.id')::uuid;
select test.como_usuario(:'oficina_id');
select test.afirmar((select count(*) = 0 from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'Administración no ve un borrador');

-- El supervisor la envía; enviada no la corrige.
select test.como_usuario(:'sup_id');
select test.afirmar((select comentarios = '' from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'el cambio del otro jefe no entró');
update public.diseno_evaluaciones set estado = 'ENVIADA' where id = current_setting('prueba.e.id')::uuid;
select test.afirmar((select estado = 'ENVIADA' and enviada_en is not null from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'el supervisor envía su evaluación');
select test.debe_fallar($$update public.diseno_evaluaciones set comentarios = 'Tarde' where id = current_setting('prueba.e.id')::uuid$$,
  'enviada no se corrige', 'está cerrada');
select test.debe_fallar($$delete from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid$$,
  'enviada no se borra', 'constancia');

select test.como_usuario(:'gerente_id');
select test.afirmar((select count(*) = 0 from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'Gerencia no ve la evaluación de otro jefe');

-- Administración la consulta: la ve, pero no la recibe ni la devuelve.
select test.como_usuario(:'oficina_id');
select test.afirmar((select count(*) = 1 from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'Administración ve la evaluación enviada');
update public.diseno_evaluaciones set estado = 'RECIBIDA' where id = current_setting('prueba.e.id')::uuid;
select test.afirmar((select estado = 'ENVIADA' from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'Administración no la recibe: la recibe RR. HH.');

-- Recursos Humanos la ve y la devuelve; al supervisor le llega el aviso.
select test.como_usuario(:'rrhh_id');
select test.afirmar((select count(*) = 1 from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'Recursos Humanos ve la evaluación enviada');
update public.diseno_evaluaciones set estado = 'OBSERVADA', observacion = 'Falta el comentario del jefe.'
 where id = current_setting('prueba.e.id')::uuid;
select test.afirmar((select estado = 'OBSERVADA' and observada_por = public.usuario_actual() from public.diseno_evaluaciones
                      where id = current_setting('prueba.e.id')::uuid), 'Recursos Humanos la devuelve');

-- El supervisor la corrige y la reenvía; RR. HH. la recibe.
select test.como_usuario(:'sup_id');
update public.diseno_evaluaciones set comentarios = 'Cumple con su trabajo.' where id = current_setting('prueba.e.id')::uuid;
update public.diseno_evaluaciones set estado = 'ENVIADA' where id = current_setting('prueba.e.id')::uuid;
select test.como_usuario(:'rrhh_id');
update public.diseno_evaluaciones set estado = 'RECIBIDA' where id = current_setting('prueba.e.id')::uuid;
select test.afirmar((select estado = 'RECIBIDA' and recibida_por = public.usuario_actual() and comentarios = 'Cumple con su trabajo.'
                       from public.diseno_evaluaciones where id = current_setting('prueba.e.id')::uuid),
  'corregida, reenviada y recibida por Recursos Humanos');

-- Gerencia evalúa a los suyos y solo ve la suya.
select test.como_usuario(:'gerente_id');
insert into public.diseno_evaluaciones (evaluado_nombre, puesto, area_servicio, fecha_evaluacion, respuestas, evaluador_id, evaluador_nombre)
values ('Jefe QA', 'Supervisor', 'Producción', '2026-12-02', array_fill(4::smallint, array[20]), public.usuario_actual(), 'QA Gerencia');
select test.afirmar((select count(*) = 1 from public.diseno_evaluaciones), 'Gerencia registra la suya y ve solo esa');

reset role;
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.origen_id = current_setting('prueba.e.id')::uuid
             and n.usuario_id = :'rrhh_id' and n.titulo like 'Evaluación de desempeño por recibir%'),
  'a Recursos Humanos le llegó el aviso de la evaluación por recibir');
select test.afirmar(
  not exists (select 1 from public.notificaciones n where n.origen_id = current_setting('prueba.e.id')::uuid
                 and n.usuario_id = :'oficina_id'),
  'a Administración ya no le llega el aviso');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.origen_id = current_setting('prueba.e.id')::uuid
             and n.usuario_id = :'sup_id' and n.titulo like 'Evaluación devuelta para corregir%'),
  'al supervisor le llegó el aviso de la devuelta');

rollback;
