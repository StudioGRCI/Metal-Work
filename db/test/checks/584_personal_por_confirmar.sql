-- Entrega 5A del plan «áreas conectadas pero independientes» (migración
-- 20261227500000): Portería y Supervisión no esperan a que Recursos Humanos
-- registre a una persona.
--
--   0. Las reglas 30 y 11 avisan, sin motivo escrito, gobiernan su candado y
--      tienen su fila en el historial.
--   1. Regla 30: Portería marca el ingreso y la salida de la persona sin ficha
--      «por confirmar»; el mismo envío otra vez es la misma marca; el pendiente
--      y el aviso le llegan a RR. HH. Quien ya está en el personal no se
--      registra de nuevo. Nada pasa a `asistencias`.
--   2. Regla 11: el supervisor pone en su reporte a la persona por confirmar
--      (nueva o de la lista); el reporte con solo ella entra, sus horas no van
--      al reporte con ficha ni al tareo, y tienen su tope de 16 en el día.
--   3. Quién ve qué: la bandeja de RR. HH., las tablas, y nadie escribe directo.
--   4. RR. HH. confirma: sin ficha de taller no pasan sus horas; con ella, sus
--      marcas pasan a `asistencias` con la hora de la puerta y quien la marcó,
--      sus horas entran al reporte y al tareo, y los pendientes se cierran. La
--      línea del reporte anulado no pasa. Confirmar otra vez es lo mismo.
--   5. RR. HH. descarta con su motivo: lo marcado queda sin pasar, y Portería
--      ya no la marca. El administrador mira, pero no confirma.
--   6. Portería anula su marca por confirmar de hoy, la salida antes que el ingreso.
--   6b. Lo que encontraron los auditores: quien tiene ficha fuera del taller
--      entra al reporte por confirmar (la puerta, no); el descarte dice por qué
--      no pasan sus horas; la línea que pasaría de 16 horas no frena la
--      confirmación; y repetirla dice que ya estaba.
--   7. Vuelta a «Frena»: todo frena como antes, con el mensaje de siempre (con
--      el nombre de la persona), y la corrección de un reporte observado
--      conserva a quien ya iba en él.
--
-- Cada paso con el puesto que lo da y `set local role authenticated`; ADMIN
-- solo para el armazón y para cambiar el modo de una regla. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA584', 'Taller prueba 584') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA584' \gset
select test.crear_usuario('Ada', 'Admin', 'admin584@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh584@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Pepe', 'Portero', 'por584@demo.pe', 'PORTERO', :'sede_id') as por_id \gset
select test.crear_usuario('Gema', 'Gerencia', 'ger584@demo.pe', 'GERENTE', :'sede_id') as ger_id \gset
select test.crear_usuario('Lía', 'Logística', 'log584@demo.pe', 'COMPRADOR', :'sede_id') as log_id \gset
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'MTZ' where u.activo limit 1),
  test.crear_usuario('Mario', 'Maestranza', 'sup.mtz584@demo.pe', 'SUPERVISOR', :'sede_id')) as sup_id \gset
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'sup_id';

select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.por', :'por_id', true);
select set_config('prueba.sup', :'sup_id', true);
do $$
declare v text;
begin
  foreach v in array array['juan', 'luis_t', 'pedro_t', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'ra', 'rb', 'rc', 'rd', 're',
                         'rf', 'rg', 'rh', 'ri', 'rj', 'carla_t', 'sara_t'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.txt(p_clave text) returns text language sql as $$
  select current_setting('prueba.' || p_clave);
$$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- La persona por confirmar con ese nombre (sin RLS: lo mira la prueba).
create or replace function pg_temp.persona(p_nombre text) returns uuid
language sql security definer set search_path to 'public' as $$
  select p.id from public.personas_por_confirmar p where p.nombres || ' ' || p.apellidos = p_nombre order by p.creado_en desc limit 1;
$$;
create or replace function pg_temp.pendiente(p_regla text, p_persona uuid) returns public.pendientes_entre_areas
language sql security definer set search_path to 'public' as $$
  select e.* from public.pendientes_entre_areas e
   where e.regla_codigo = p_regla and e.documento_tipo = 'PERSONA' and e.documento_id = p_persona
   order by e.creado_en desc limit 1;
$$;
create or replace function pg_temp.avisos_rrhh(p_persona uuid, p_leidos boolean default null) returns integer
language sql security definer set search_path to 'public' as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = current_setting('prueba.rrhh')::uuid and n.origen_tabla = 'pendientes_entre_areas'
     and (p_leidos is null or (n.leida_en is not null) = p_leidos)
     and n.origen_id in (select e.id from public.pendientes_entre_areas e where e.documento_id = p_persona);
$$;
create or replace function pg_temp.regla(p_codigo text, p_modo text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform public.cambiar_regla_entre_areas(p_codigo, p_modo, null, 'Prueba del check 584: ' || p_modo || ' por un rato.');
  reset role;
end $$;
select set_config('prueba.admin', :'admin_id', true);
-- Un código del reporte con un trabajo y la gente que se le pase.
create or replace function pg_temp.codigo(p_id text, p_codigo text, p_personal jsonb, p_trabajo text default 'Armado del cajón')
returns jsonb language sql as $$
  select jsonb_build_object('id', current_setting('prueba.' || p_id), 'codigo_interno', p_codigo,
    'trabajos', jsonb_build_array(jsonb_build_object('descripcion', p_trabajo, 'avance', 30, 'personal', p_personal)),
    'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb);
$$;
create or replace function pg_temp.reportar_sql(p_id text, p_codigo text, p_personal jsonb, p_trabajo text default 'Armado del cajón')
returns text language sql as $$
  select format('select public.registrar_reportes_diarios(%L::date, ''Avance del día'', ''Lo que se avanzó'', %L::jsonb, ''Seguir con el armado.'')',
                current_setting('prueba.hoy'), jsonb_build_array(pg_temp.codigo(p_id, p_codigo, p_personal, p_trabajo)));
$$;

-- RR. HH. registra a Juan, de Maestranza, con su costo: él sí está en la lista.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('juan'), 'Juan', 'Habilitador', '70000584', 'Habilitador',
  (select id from public.areas where codigo = 'MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-84', null);
select public.rrhh_guardar_costo_trabajador(pg_temp.id('juan'), 2400);
reset role;

-- ============================================ 0. Las reglas
select test.afirmar((select count(*) from public.reglas_entre_areas
                      where codigo in ('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO')
                        and modo = 'AVISA' and gobernada and not pide_motivo and permiso_que_debe = 'rrhh.personal'
                        and documento_tipo = 'PERSONA' and documento_tabla = 'personas_por_confirmar') = 2,
  'las reglas 30 y 11 avisan, sin motivo escrito, y le dejan el pendiente a RR. HH.');
select test.afirmar((select count(distinct regla_codigo) from public.reglas_entre_areas_cambios
                      where regla_codigo in ('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO')) = 2,
  'cada una tiene su fila en el historial');

-- ============================================ 1. Regla 30: Portería marca por confirmar
select test.como_usuario(:'por_id');
set local role authenticated;
select test.afirmar((select persona from public.marcar_asistencia_por_confirmar(pg_temp.id('m1'), null, '  Pedro  ', 'Nuevo   Ríos', 'INGRESO', null)) is not null,
  'Portería marca el ingreso de Pedro, que no tiene ficha, por confirmar');
reset role;
select set_config('prueba.pedro', pg_temp.persona('Pedro Nuevo Ríos')::text, true);
select test.afirmar(pg_temp.id('pedro') is not null, 'Pedro queda registrado por confirmar, con su nombre sin los espacios de más');
select test.afirmar((pg_temp.pendiente('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', pg_temp.id('pedro'))).estado = 'ABIERTO'
                    and (pg_temp.pendiente('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', pg_temp.id('pedro'))).motivo like 'Portería marcó%',
  'el pendiente queda abierto para RR. HH., con lo que dice la puerta');
select test.afirmar(pg_temp.avisos_rrhh(pg_temp.id('pedro'), false) = 1, 'a RR. HH. le llega un aviso');
select test.como_usuario(:'por_id');
set local role authenticated;
select test.afirmar((select marca from public.marcar_asistencia_por_confirmar(pg_temp.id('m1'), null, 'pedro', 'nuevo rios', 'INGRESO', null)) = pg_temp.id('m1'),
  'el mismo envío otra vez (el nombre escrito igual, sin tildes ni mayúsculas) es la misma marca');
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, %L, null, null, ''INGRESO'', null)', pg_temp.txt('m2'), pg_temp.txt('pedro')),
  'el ingreso de hoy no se marca dos veces', 'ya marcó su ingreso hoy');
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, null, ''Ríos'', ''Pedro Nuevo'', ''INGRESO'', null)', pg_temp.txt('m2')),
  'escrito en otro orden es la misma persona, y tampoco', 'ya marcó su ingreso hoy');
select test.afirmar((select persona from public.marcar_asistencia_por_confirmar(pg_temp.id('m2'), pg_temp.id('pedro'), null, null, 'SALIDA', 'Se fue temprano')) = pg_temp.id('pedro'),
  'su salida se marca eligiéndolo de la lista');
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, null, ''Juan'', ''Habilitador'', ''INGRESO'', null)', pg_temp.txt('m3')),
  'quien ya está en el personal no se registra de nuevo', 'ya está en el personal de Recursos Humanos');
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, null, ''P'', ''Nuevo'', ''INGRESO'', null)', pg_temp.txt('m3')),
  'sin nombre de verdad no entra', 'Escribe los nombres y los apellidos');
select test.debe_fallar('insert into public.personas_por_confirmar (nombres, apellidos, origen) values (''Otra'', ''Persona'', ''PORTERIA'')',
  'Portería no escribe la tabla directo', 'permission denied');
select test.debe_fallar(format('update public.asistencias_por_confirmar set hora = ''07:00'' where id = %L', pg_temp.txt('m1')),
  'ni corrige la hora de una marca', 'permission denied');
reset role;
select test.afirmar((select count(*) from public.asistencias_por_confirmar where persona_id = pg_temp.id('pedro') and anulado_en is null) = 2,
  'Pedro tiene su ingreso y su salida por confirmar');
select test.afirmar(not exists (select 1 from public.asistencias a where a.id in (pg_temp.id('m1'), pg_temp.id('m2'))),
  'y nada de eso está en las marcas del personal (tardanzas, descuentos, planilla)');
select test.debe_fallar(format('update public.asistencias_por_confirmar set hora = ''07:00'' where id = %L', pg_temp.txt('m1')),
  'la marca no se corrige ni saltando los permisos', 'no se corrige');
select test.debe_fallar(format('delete from public.personas_por_confirmar where id = %L', pg_temp.txt('pedro')),
  'ni la persona se borra', 'no se borra');

-- ============================================ 2. Regla 11: el reporte con la persona por confirmar
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('ra', 'CHK584_SR_A_1_26/40',
      jsonb_build_array(jsonb_build_object('nombres', 'Luis', 'apellidos', 'Provisional', 'horas', 6))))
    , 'Seguir con el armado.') = array[pg_temp.id('ra')],
  'el supervisor sube su reporte con solo Luis, que no está en la lista, por confirmar');
reset role;
select set_config('prueba.luis', pg_temp.persona('Luis Provisional')::text, true);
select test.afirmar((select count(*) from public.reporte_diario_por_confirmar where reporte_id = pg_temp.id('ra') and persona_id = pg_temp.id('luis') and horas = 6) = 1,
  'sus 6 horas quedan por confirmar en el reporte');
select test.afirmar((select count(*) from public.reporte_diario_personal where reporte_id = pg_temp.id('ra')) = 0
                    and not exists (select 1 from public.tareos t join public.reporte_diario_personal l on l.id = t.reporte_linea_id where l.reporte_id = pg_temp.id('ra')),
  'y no entran al reporte con ficha ni al tareo: el costeo no las ve');
select test.afirmar((select origen from public.personas_por_confirmar where id = pg_temp.id('luis')) = 'REPORTE_DIARIO'
                    and (select area_id from public.personas_por_confirmar where id = pg_temp.id('luis')) = (select id from public.areas where codigo = 'MTZ'),
  'Luis queda por confirmar desde el reporte, con el área de su supervisor');
select test.afirmar((pg_temp.pendiente('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', pg_temp.id('luis'))).estado = 'ABIERTO'
                    and (pg_temp.pendiente('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', pg_temp.id('luis'))).codigo_interno = 'CHK584_SR_A_1_26/40',
  'el pendiente de la regla 11 queda abierto para RR. HH., con el código del reporte');
select test.como_usuario(:'sup_id');
set local role authenticated;
-- Pedro, el de la puerta, también ayudó: se elige de la lista. Juan va con su ficha.
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('rb', 'CHK584_SR_B_1_26/41',
      jsonb_build_array(jsonb_build_object('persona_id', pg_temp.txt('pedro'), 'horas', 4),
                        jsonb_build_object('trabajador_id', pg_temp.txt('juan'), 'horas', 4),
                        jsonb_build_object('persona_id', pg_temp.txt('luis'), 'horas', 8))))
    , 'Seguir con el armado.') = array[pg_temp.id('rb')],
  'otro reporte con Pedro y Luis de la lista por confirmar y Juan con su ficha');
select test.debe_fallar(pg_temp.reportar_sql('rc', 'CHK584_SR_C_1_26/42',
    jsonb_build_array(jsonb_build_object('persona_id', pg_temp.txt('luis'), 'horas', 3))),
  'Luis ya suma 14 h hoy: con 3 más pasaría de 16', 'pasaría de 16 horas');
select test.debe_fallar(pg_temp.reportar_sql('rc', 'CHK584_SR_C_1_26/42',
    jsonb_build_array(jsonb_build_object('persona_id', pg_temp.txt('pedro'), 'horas', 1),
                      jsonb_build_object('nombres', 'Pedro', 'apellidos', 'Nuevo Ríos', 'horas', 1))),
  'la misma persona dos veces en el trabajo no entra, aunque se escriba', 'dos veces en el mismo trabajo');
select test.debe_fallar(pg_temp.reportar_sql('rc', 'CHK584_SR_C_1_26/42',
    jsonb_build_array(jsonb_build_object('nombres', 'Juan', 'apellidos', 'Habilitador', 'horas', 1))),
  'quien está en la lista se elige de la lista', 'ya está en el personal de Recursos Humanos');
-- Un reporte con Pedro que después se anula: esa línea no pasará.
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('rd', 'CHK584_SR_D_1_26/43',
      jsonb_build_array(jsonb_build_object('persona_id', pg_temp.txt('pedro'), 'horas', 2))))
    , 'Seguir con el armado.') = array[pg_temp.id('rd')],
  'un tercer reporte con Pedro por confirmar');
select public.anular_reporte_diario(pg_temp.id('rd'), 'Se subió con el código que no era.');
reset role;
select test.afirmar((select count(*) from public.reporte_diario_personal where reporte_id = pg_temp.id('rb')) = 1
                    and (select count(*) from public.reporte_diario_por_confirmar where reporte_id = pg_temp.id('rb')) = 2,
  'en ese reporte Juan va con su ficha y los dos por confirmar esperan aparte');
select test.afirmar((pg_temp.pendiente('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', pg_temp.id('pedro'))).estado = 'ABIERTO'
                    and (pg_temp.pendiente('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', pg_temp.id('pedro'))).estado = 'ABIERTO',
  'Pedro tiene un pendiente por la puerta y otro por el reporte');

-- ============================================ 3. Quién ve qué
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select test.afirmar((select count(*) from public.personas_por_confirmar_de_rrhh() where id in (pg_temp.id('pedro'), pg_temp.id('luis'))) = 2,
  'RR. HH. ve a los dos en su bandeja');
select test.afirmar((select marcas = 2 and lineas = 1 and horas = 4 and reportes = 1 from public.personas_por_confirmar_de_rrhh() where id = pg_temp.id('pedro')),
  'de Pedro: dos marcas y 4 h en un reporte vigente (la del anulado no cuenta)');
select test.afirmar((select marcas = 0 and lineas = 2 and horas = 14 and reportes = 2 from public.personas_por_confirmar_de_rrhh() where id = pg_temp.id('luis')),
  'de Luis: 14 h en dos reportes');
reset role;
select test.como_usuario(:'ger_id');
set local role authenticated;
select test.afirmar((select count(*) from public.personas_por_confirmar_de_rrhh() where id in (pg_temp.id('pedro'), pg_temp.id('luis'))) = 2,
  'Gerencia consulta la bandeja de RR. HH.');
reset role;
select test.como_usuario(:'log_id');
set local role authenticated;
select test.afirmar((select count(*) from public.personas_por_confirmar where id in (pg_temp.id('pedro'), pg_temp.id('luis'))) = 0
                    and (select count(*) from public.asistencias_por_confirmar where persona_id = pg_temp.id('pedro')) = 0,
  'Logística no ve a las personas por confirmar ni sus marcas');
select test.debe_fallar('select * from public.personas_por_confirmar_de_rrhh()', 'ni abre la bandeja de RR. HH.', 'permiso');
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, null, ''Otra'', ''Persona'', ''INGRESO'', null)', pg_temp.txt('m3')),
  'ni marca en la puerta', 'permiso');
reset role;
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.afirmar((select count(*) from public.personas_por_confirmar where id in (pg_temp.id('pedro'), pg_temp.id('luis'))) = 2,
  'el supervisor ve a las personas por confirmar para elegirlas en su reporte');
select test.afirmar((select count(*) from public.reporte_diario_por_confirmar where reporte_id = pg_temp.id('rb')) = 2,
  'y las horas por confirmar de su reporte');
select test.debe_fallar(format('select * from public.confirmar_persona_por_confirmar(%L, %L)', pg_temp.txt('luis'), pg_temp.txt('juan')),
  'el supervisor no confirma', 'permiso');
reset role;

-- ============================================ 4. RR. HH. confirma
select test.como_usuario(:'rrhh_id');
set local role authenticated;
-- La ficha de Luis, primero en la planilla administrativa.
select public.rrhh_guardar_trabajador(pg_temp.id('luis_t'), 'Luis', 'Provisional', '70001584', 'Ayudante',
  (select id from public.areas where codigo = 'MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-1-84', null);
select public.rrhh_guardar_planilla_trabajador(pg_temp.id('luis_t'), 'ADMINISTRATIVA');
select test.debe_fallar(format('select * from public.confirmar_persona_por_confirmar(%L, %L)', pg_temp.txt('luis'), pg_temp.txt('luis_t')),
  'sin ficha de taller sus horas no pasan', 'corrige primero su ficha');
select public.rrhh_guardar_planilla_trabajador(pg_temp.id('luis_t'), 'TALLER');
select public.rrhh_guardar_costo_trabajador(pg_temp.id('luis_t'), 3000);
select test.afirmar((select lineas_pasadas = 2 and marcas_pasadas = 0 and ya_estaban = 0 from public.confirmar_persona_por_confirmar(pg_temp.id('luis'), pg_temp.id('luis_t'))),
  'con la ficha de taller, RR. HH. confirma a Luis: sus dos líneas pasan');
select test.afirmar((select count(*) from public.confirmar_persona_por_confirmar(pg_temp.id('luis'), pg_temp.id('luis_t')) where lineas_pasadas = 0 and repetida) = 1,
  'confirmarlo otra vez con la misma ficha no pasa nada dos veces, y dice que ya estaba');
select test.debe_fallar(format('select * from public.confirmar_persona_por_confirmar(%L, %L)', pg_temp.txt('luis'), pg_temp.txt('juan')),
  'ni se confirma con otra ficha', 'Ya se confirmó con otra ficha');
reset role;
select test.afirmar((select sum(horas) from public.reporte_diario_personal where trabajador_id = pg_temp.id('luis_t')) = 14
                    and (select count(*) from public.reporte_diario_por_confirmar where persona_id = pg_temp.id('luis') and linea_id is not null) = 2,
  'sus 14 h quedan en los reportes con su ficha, y cada línea por confirmar dice en cuál quedó');
select test.afirmar((select count(*) from public.tareos t join public.reporte_diario_personal l on l.id = t.reporte_linea_id
                      where l.trabajador_id = pg_temp.id('luis_t') and t.anulado_en is null and t.costo > 0) = 2,
  'y entran al tareo con su costo: recién ahí llegan al costeo');
select test.afirmar((pg_temp.pendiente('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', pg_temp.id('luis'))).estado = 'CERRADO',
  'el pendiente de Luis se cierra solo');

select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('pedro_t'), 'Pedro', 'Nuevo Ríos', '70002584', 'Ayudante',
  (select id from public.areas where codigo = 'MTZ'), '23:58', '23:59', 'Banco de Pruebas', 'AHORROS', '191-0000000-2-84', null);
select test.afirmar((select marcas_pasadas = 2 and lineas_pasadas = 1 and ya_estaban = 0 from public.confirmar_persona_por_confirmar(pg_temp.id('pedro'), pg_temp.id('pedro_t'))),
  'RR. HH. confirma a Pedro: sus dos marcas y su línea vigente pasan');
reset role;
select test.afirmar((select count(*) from public.asistencias a
                      join public.asistencias_por_confirmar m on m.asistencia_id = a.id
                     where a.trabajador_id = pg_temp.id('pedro_t') and a.registrado_por = pg_temp.id('por')
                       and a.marcado_en = m.marcado_en and a.hora = m.hora and a.anulado_en is null) = 2,
  'sus marcas quedan en el personal con la hora de la puerta y quien la marcó');
select test.afirmar((select count(*) from public.asistencias where trabajador_id = pg_temp.id('pedro_t') and not es_tardanza) = 2,
  'y la tardanza sale de su horario (entra a las 23:58: no llegó tarde)');
select test.afirmar((select sin_pasar from public.reporte_diario_por_confirmar where reporte_id = pg_temp.id('rd')) = 'El reporte se anuló antes de confirmarla.'
                    and not exists (select 1 from public.reporte_diario_personal where reporte_id = pg_temp.id('rd')),
  'la línea del reporte anulado no pasa, y dice por qué');
select test.afirmar((pg_temp.pendiente('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', pg_temp.id('pedro'))).estado = 'CERRADO'
                    and (pg_temp.pendiente('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', pg_temp.id('pedro'))).estado = 'CERRADO'
                    and pg_temp.avisos_rrhh(pg_temp.id('pedro'), false) = 0,
  'los dos pendientes de Pedro se cierran y sus avisos quedan leídos');
select test.como_usuario(:'por_id');
set local role authenticated;
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, %L, null, null, ''INGRESO'', null)', pg_temp.txt('m3'), pg_temp.txt('pedro')),
  'confirmado, Portería ya lo marca en la lista del personal', 'Búscala en la lista y márcala ahí');
reset role;

-- ============================================ 5. RR. HH. descarta
select test.como_usuario(:'por_id');
set local role authenticated;
select persona from public.marcar_asistencia_por_confirmar(pg_temp.id('m3'), null, 'Visita', 'Del Proveedor', 'INGRESO', null);
reset role;
select set_config('prueba.visita', pg_temp.persona('Visita Del Proveedor')::text, true);
select test.como_usuario(:'admin_id');
set local role authenticated;
select test.debe_fallar(format('select public.descartar_persona_por_confirmar(%L, ''No es del personal de la planta.'')', pg_temp.txt('visita')),
  'el administrador mira, pero no descarta', 'el administrador lo ve, pero no lo cambia');
select test.debe_fallar(format('select * from public.confirmar_persona_por_confirmar(%L, %L)', pg_temp.txt('visita'), pg_temp.txt('juan')),
  'ni confirma', 'el administrador lo ve, pero no lo cambia');
reset role;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select test.debe_fallar(format('select public.descartar_persona_por_confirmar(%L, ''No es'')', pg_temp.txt('visita')),
  'descartar pide su motivo', 'Cuenta por qué no es del personal');
select test.afirmar(public.descartar_persona_por_confirmar(pg_temp.id('visita'), 'Es una visita del proveedor, no del personal.') = pg_temp.id('visita'),
  'RR. HH. la descarta con su motivo');
select test.afirmar(public.descartar_persona_por_confirmar(pg_temp.id('visita'), 'Es una visita del proveedor, no del personal.') = pg_temp.id('visita'),
  'descartarla otra vez no hace nada');
select test.afirmar((select count(*) from public.personas_por_confirmar_de_rrhh() where id = pg_temp.id('visita')) = 0,
  'y sale de su bandeja');
reset role;
select test.afirmar((pg_temp.pendiente('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', pg_temp.id('visita'))).estado = 'CERRADO'
                    and (select count(*) from public.asistencias_por_confirmar where persona_id = pg_temp.id('visita') and asistencia_id is null and anulado_en is null) = 1,
  'su pendiente se cierra y su marca queda como evidencia, sin pasar');
select test.debe_fallar(format('update public.personas_por_confirmar set motivo_descarte = ''Otro motivo distinto del primero.'' where id = %L', pg_temp.txt('visita')),
  'el motivo del descarte no se cambia después, ni saltando los permisos', 'no se corrige');
select test.debe_fallar(format('update public.personas_por_confirmar set confirmada_por = null where id = %L', pg_temp.txt('pedro')),
  'ni quién confirmó', 'no se corrige');
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.afirmar((select count(*) from public.personas_por_confirmar where id in (pg_temp.id('visita'), pg_temp.id('pedro'))) = 0,
  'la supervisión ya no ve a quien RR. HH. descartó o confirmó: solo a quien sigue por confirmar');
reset role;
select test.como_usuario(:'por_id');
set local role authenticated;
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, %L, null, null, ''SALIDA'', null)', pg_temp.txt('m4'), pg_temp.txt('visita')),
  'descartada, Portería ya no la marca', 'Recursos Humanos la descartó');

-- ============================================ 6. Portería anula su marca por confirmar
select persona from public.marcar_asistencia_por_confirmar(pg_temp.id('m4'), null, 'Ana', 'Equivocada', 'INGRESO', null);
select persona from public.marcar_asistencia_por_confirmar(pg_temp.id('m5'), null, 'Ana', 'Equivocada', 'SALIDA', null);
select test.debe_fallar(format('select public.anular_asistencia_por_confirmar(%L, ''Se marcó a quien no era.'')', pg_temp.txt('m4')),
  'el ingreso no se anula con la salida puesta', 'Primero anula la salida');
select test.afirmar(public.anular_asistencia_por_confirmar(pg_temp.id('m5'), 'Se marcó a quien no era.') = pg_temp.id('m5')
                    and public.anular_asistencia_por_confirmar(pg_temp.id('m4'), 'Se marcó a quien no era.') = pg_temp.id('m4'),
  'Portería anula la salida y después el ingreso, con su motivo');
select test.debe_fallar(format('select public.anular_asistencia_por_confirmar(%L, ''Se marcó a quien no era.'')',
    (select m.id from public.asistencias_por_confirmar m where m.persona_id = pg_temp.id('pedro') limit 1)),
  'la que ya pasó al personal se anula allá', 'ya pasó al personal');
reset role;

-- ============================================ 6b. Lo que encontraron los auditores
-- Carla tiene ficha, pero en la planilla administrativa: no está en la lista del supervisor.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('carla_t'), 'Carla', 'Oficina', '70003584', 'Asistente',
  (select id from public.areas where codigo = 'MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-3-84', null);
select public.rrhh_guardar_planilla_trabajador(pg_temp.id('carla_t'), 'ADMINISTRATIVA');
reset role;
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('rf', 'CHK584_SR_F_1_26/45',
      jsonb_build_array(jsonb_build_object('nombres', 'Carla', 'apellidos', 'Oficina', 'horas', 3),
                        jsonb_build_object('nombres', 'Olga', 'apellidos', 'Observada', 'horas', 9),
                        jsonb_build_object('nombres', 'Elmer', 'apellidos', 'Descartado', 'horas', 2))))
    , 'Seguir con el armado.') = array[pg_temp.id('rf')],
  'Carla, con ficha fuera del taller, entra al reporte por confirmar: en la lista del supervisor no está');
reset role;
select test.como_usuario(:'por_id');
set local role authenticated;
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, null, ''Carla'', ''Oficina'', ''INGRESO'', null)', pg_temp.txt('m6')),
  'en la puerta, en cambio, se la busca en todo el personal', 'ya está en el personal de Recursos Humanos');
reset role;
select set_config('prueba.olga', pg_temp.persona('Olga Observada')::text, true);
select set_config('prueba.elmer', pg_temp.persona('Elmer Descartado')::text, true);
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.descartar_persona_por_confirmar(pg_temp.id('elmer'), 'Vino un día a ver el taller, no es del personal.');
reset role;
select test.afirmar((select sin_pasar from public.reporte_diario_por_confirmar where persona_id = pg_temp.id('elmer'))
                      = 'Recursos Humanos la descartó: Vino un día a ver el taller, no es del personal.',
  'descartado Elmer, su línea del reporte dice por qué no pasó');
-- Sara: 8 h por confirmar; después RR. HH. le hace su ficha y el supervisor le pone 10 h con ella.
select test.como_usuario(:'sup_id');
set local role authenticated;
select public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('rh', 'CHK584_SR_H_1_26/46',
      jsonb_build_array(jsonb_build_object('nombres', 'Sara', 'apellidos', 'Tope', 'horas', 8)))), 'Seguir con el armado.');
reset role;
select set_config('prueba.sara', pg_temp.persona('Sara Tope')::text, true);
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('sara_t'), 'Sara', 'Tope', '70004584', 'Ayudante',
  (select id from public.areas where codigo = 'MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-4-84', null);
select public.rrhh_guardar_planilla_trabajador(pg_temp.id('sara_t'), 'TALLER');
reset role;
select test.como_usuario(:'sup_id');
set local role authenticated;
select public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('ri', 'CHK584_SR_I_1_26/47',
      jsonb_build_array(jsonb_build_object('trabajador_id', pg_temp.txt('sara_t'), 'horas', 10)))), 'Seguir con el armado.');
reset role;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select test.afirmar((select lineas_pasadas = 0 and no_pasaron = 1 and not repetida
                       from public.confirmar_persona_por_confirmar(pg_temp.id('sara'), pg_temp.id('sara_t'))),
  'confirmar a Sara no se frena por la línea que pasaría de 16 horas: esa no pasa, y se cuenta');
reset role;
select test.afirmar((select sin_pasar like '%pasaría de 16 horas%' from public.reporte_diario_por_confirmar where persona_id = pg_temp.id('sara'))
                    and (select trabajador_id from public.personas_por_confirmar where id = pg_temp.id('sara')) = pg_temp.id('sara_t')
                    and (select coalesce(sum(horas), 0) from public.reporte_diario_personal where trabajador_id = pg_temp.id('sara_t')) = 10,
  'su línea dice por qué no pasó, Sara queda confirmada y en el día suma solo sus 10 h');
-- Un lote de prueba donde se confirma a alguien se limpia entero: lo confirmado
-- (la ficha, la marca pasada) nace después que lo por confirmar.
-- Con cuentas de prueba propias: después de limpiar, una cuenta de prueba sin lote ya no crea nada.
select test.crear_usuario('Pía', 'Portera Lote', 'porlote584@demo.pe', 'PORTERO', :'sede_id') as por_lote \gset
select test.crear_usuario('Raúl', 'Humanos Lote', 'rrhhlote584@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_lote \gset
insert into public.pruebas_cuentas (usuario_id, motivo) values (:'por_lote', 'check 584'), (:'rrhh_lote', 'check 584');
select public.pruebas_abrir('check 584: confirmar dentro de un lote', array[:'por_lote'::uuid, :'rrhh_lote'::uuid]) as lote \gset
select set_config('prueba.lote', :'lote', true);
select set_config('prueba.lote_t', gen_random_uuid()::text, true);
select set_config('prueba.lote_m', gen_random_uuid()::text, true);
select test.como_usuario(:'por_lote');
set local role authenticated;
select persona from public.marcar_asistencia_por_confirmar(pg_temp.id('lote_m'), null, 'Lalo', 'De Lote', 'INGRESO', null);
reset role;
select set_config('prueba.lalo', pg_temp.persona('Lalo De Lote')::text, true);
select test.como_usuario(:'rrhh_lote');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('lote_t'), 'Lalo', 'De Lote', '70005584', 'Ayudante',
  (select id from public.areas where codigo = 'MTZ'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-5-84', null);
select marcas_pasadas from public.confirmar_persona_por_confirmar(pg_temp.id('lalo'), pg_temp.id('lote_t'));
reset role;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  perform public.pruebas_limpiar(current_setting('prueba.lote')::uuid);
  perform test.afirmar(
    not exists (select 1 from public.personas_por_confirmar where id = pg_temp.id('lalo'))
    and not exists (select 1 from public.asistencias_por_confirmar where id = pg_temp.id('lote_m'))
    and not exists (select 1 from public.trabajadores where id = pg_temp.id('lote_t')),
    'el lote de prueba con una confirmación se limpia entero: persona, marca y ficha');
end $$;

-- RR. HH. observa el reporte de Olga: el supervisor lo corrige más abajo, con la regla en Frena.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.observar_reporte_diario(pg_temp.id('rf'), 'RRHH', 'Revisa las horas de Carla: no cuadran con la puerta.');
reset role;

-- ============================================ 7. Vuelta a «Frena»
select pg_temp.regla('PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'FRENA');
select pg_temp.regla('FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', 'FRENA');
select test.como_usuario(:'por_id');
set local role authenticated;
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, null, ''Nadia'', ''Frenada'', ''INGRESO'', null)', pg_temp.txt('m6')),
  'con la regla 30 en Frena, la persona sin ficha no se marca, con el mensaje de siempre',
  'Esa persona no está en el personal activo: pídele a Recursos Humanos que la registre.');
select test.debe_fallar(format('select * from public.marcar_asistencia_por_confirmar(%L, %L, null, null, ''SALIDA'', null)',
    pg_temp.txt('m6'), (select p.id from public.personas_por_confirmar p where p.nombres = 'Ana')),
  'ni la que ya estaba por confirmar', 'pídele a Recursos Humanos que la registre');
reset role;
select test.afirmar(pg_temp.persona('Nadia Frenada') is null, 'y no queda registrada');
select test.como_usuario(:'sup_id');
set local role authenticated;
select test.debe_fallar(pg_temp.reportar_sql('re', 'CHK584_SR_E_1_26/44',
    jsonb_build_array(jsonb_build_object('nombres', 'Nadia', 'apellidos', 'Frenada', 'horas', 2))),
  'con la regla 11 en Frena, el reporte no lleva a la persona por confirmar, y dice a quién',
  'Nadia Frenada no tiene ficha de taller, y hoy el reporte diario lleva solo al personal de la lista de Recursos Humanos');
select test.afirmar(public.registrar_reporte_corregido(pg_temp.id('rf'), pg_temp.id('rg'), pg_temp.txt('hoy')::date, 'CHK584_SR_F_1_26/45',
    'Avance del día', 'Lo que se avanzó, corregido',
    jsonb_build_array(jsonb_build_object('descripcion', 'Armado del cajón', 'avance', 30,
      'personal', jsonb_build_array(jsonb_build_object('persona_id', pg_temp.txt('olga'), 'horas', 9)))),
    '[]'::jsonb, '[]'::jsonb, 'Seguir con el armado.') = pg_temp.id('rg'),
  'la corrección del reporte observado conserva a Olga, que ya iba en él, aunque la regla frene (y sus 9 h no se cuentan dos veces)');
select test.afirmar(public.registrar_reportes_diarios(pg_temp.txt('hoy')::date, 'Avance del día', 'Lo que se avanzó',
    jsonb_build_array(pg_temp.codigo('re', 'CHK584_SR_E_1_26/44',
      jsonb_build_array(jsonb_build_object('trabajador_id', pg_temp.txt('juan'), 'horas', 2))))
    , 'Seguir con el armado.') = array[pg_temp.id('re')],
  'con su gente de la lista sigue como siempre');
reset role;

rollback;
