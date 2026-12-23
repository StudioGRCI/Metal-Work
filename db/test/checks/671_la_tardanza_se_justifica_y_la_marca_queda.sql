-- Recursos Humanos justifica una tardanza y la marca queda (migración
-- 20270107110000; punto 07 de la supervisión del 23/12/2026). La tardanza se decide
-- sola al marcar el ingreso, también si la persona tenía permiso, y solo se podía
-- anular la marca entera. Aquí:
--   1. Portería, Gerencia y el administrador no justifican; RR. HH. sí, con motivo.
--   2. La marca queda con su hora y sus minutos, deja de contar en el mes y guarda
--      quién, cuándo y por qué.
--   3. El mismo envío no cambia nada; otro motivo u otra persona, lo dice.
--   4. Lo que ya se había restado se devuelve en el pago siguiente.
--   5. Por debajo, la marca sigue sin corregirse: solo ese cambio, una vez.
--   6. El motivo lo lee quien lee los permisos: Portería, que marca la entrada, no.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA671', 'Taller prueba 671') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA671' \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh671@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Raúl', 'Humanos', 'rrhh2.671@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh2_id \gset
select test.crear_usuario('Pedro', 'Portón', 'porteria671@demo.pe', 'PORTERO', :'sede_id') as portero_id \gset
select test.crear_usuario('Gema', 'Gerente', 'gerencia671@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Sergio', 'General', 'general671@demo.pe', 'SUPERVISOR_GENERAL', :'sede_id') as general_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin671@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select set_config('prueba.rrhh', :'rrhh_id', true), set_config('prueba.rrhh2', :'rrhh2_id', true),
       set_config('prueba.portero', :'portero_id', true), set_config('prueba.gerente', :'gerente_id', true),
       set_config('prueba.admin', :'admin_id', true), set_config('prueba.general', :'general_id', true);
select set_config('prueba.' || k, gen_random_uuid()::text, true)
  from unnest(array['olga', 'm1', 'm2', 'm3', 'm4', 'salida', 'pago']) k;
-- Cuatro días pasados del mismo mes, desde que los descuentos se restan.
select set_config('prueba.base', (case when extract(day from (now() at time zone 'America/Lima')::date) >= 7
                                       then (now() at time zone 'America/Lima')::date
                                       else date_trunc('month', (now() at time zone 'America/Lima')::date)::date end)::text, true);
create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create or replace function pg_temp.dia(n integer) returns date language sql as $$ select current_setting('prueba.base')::date - n $$;
create or replace function pg_temp.marca(p text) returns public.asistencias language sql as $$ select * from public.asistencias where id = pg_temp.id(p) $$;
create or replace function pg_temp.motivo(p text) returns text language sql as $$ select motivo from public.tardanzas_justificadas where id = pg_temp.id(p) $$;
create or replace function pg_temp.justificar(p text, p_motivo text) returns text language sql as $$
  select format('select public.rrhh_justificar_tardanza(%L, %L)', pg_temp.id(p), p_motivo) $$;
create or replace function pg_temp.veces() returns integer language sql as $$
  select t.tardanzas from public.rrhh_tardanzas_del_mes(date_trunc('month', pg_temp.dia(1))::date) t where t.trabajador_id = pg_temp.id('olga') $$;
create or replace function pg_temp.falta() returns numeric language sql as $$
  select coalesce(sum(d.monto), 0) from public.rrhh_descuentos_por_aplicar(null) d
   where d.trabajador_id = pg_temp.id('olga') and d.concepto = 'TARDANZAS' $$;

-- Olga, de la oficina: S/ 2,400, y cada dos tardanzas el 5 % (S/ 120).
do $$
declare v uuid;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  v := public.rrhh_guardar_trabajador(pg_temp.id('olga'), 'Olga', 'Prueba 671', '70671001', 'Asistente',
         (select id from public.areas where codigo = 'ADM'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000671', null);
  v := public.rrhh_guardar_remuneracion_trabajador(pg_temp.id('olga'), 2400);
  v := public.rrhh_guardar_planilla_trabajador(pg_temp.id('olga'), 'ADMINISTRATIVA');
  perform public.rrhh_guardar_regla_tardanza(5, 2, 5);
  reset role;
end $$;
-- Tres tardanzas, un ingreso a tiempo y una salida, puestos como el dueño de la
-- tabla (la portería marca solo hoy).
insert into public.asistencias (id, trabajador_id, fecha, tipo, marcado_en, hora, tardanza_minutos, es_tardanza, registrado_por)
values (pg_temp.id('m1'), pg_temp.id('olga'), pg_temp.dia(4), 'INGRESO', now(), '10:30', 150, true, pg_temp.id('portero')),
       (pg_temp.id('m2'), pg_temp.id('olga'), pg_temp.dia(3), 'INGRESO', now(), '08:20', 20, true, pg_temp.id('portero')),
       (pg_temp.id('m3'), pg_temp.id('olga'), pg_temp.dia(2), 'INGRESO', now(), '08:00', 0, false, pg_temp.id('portero')),
       (pg_temp.id('m4'), pg_temp.id('olga'), pg_temp.dia(1), 'INGRESO', now(), '08:15', 15, true, pg_temp.id('portero')),
       (pg_temp.id('salida'), pg_temp.id('olga'), pg_temp.dia(4), 'SALIDA', now(), '17:00', 0, false, pg_temp.id('portero'));

-- ------------------------------------------------- 1. Quién sí y quién no
do $$
begin
  perform pg_temp.como('portero');
  set local role authenticated;
  perform test.debe_fallar(pg_temp.justificar('m1', 'Tenía permiso por la mañana'), 'la portería no justifica una tardanza', 'rrhh.personal');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(pg_temp.justificar('m1', 'Tenía permiso por la mañana'), 'Gerencia consulta, no la justifica', 'rrhh.personal');
  reset role;
  perform pg_temp.como('admin');
  set local role authenticated;
  perform test.debe_fallar(pg_temp.justificar('m1', 'Tenía permiso por la mañana'), 'el administrador tampoco', 'el administrador lo ve, pero no lo cambia');
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.rrhh_justificar_tardanza(uuid, text)', 'execute'), 'ni nadie sin sesión');
end $$;

-- ------------------------------------------------- 2. RR. HH. paga con el descuento y después justifica
do $$
declare v_antes public.asistencias; v public.asistencias;
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.afirmar(pg_temp.veces() = 3 and pg_temp.falta() = 120, format('tres tardanzas en el mes: un grupo de dos, S/ 120; da %s y %s', pg_temp.veces(), pg_temp.falta()));
  perform public.rrhh_registrar_pago_oficina(pg_temp.id('pago'), pg_temp.id('olga'), pg_temp.dia(4), pg_temp.dia(1), 700, 0, null);
  perform test.afirmar((select monto from public.oficina_pagos where id = pg_temp.id('pago')) = 580 and pg_temp.falta() = 0, 'el pago le resta los S/ 120');

  perform test.debe_fallar(pg_temp.justificar('m1', 'corto'), 'justificar pide el motivo', '10 a 500');
  perform test.debe_fallar(pg_temp.justificar('m3', 'Llegó a tiempo ese día'), 'lo que no es tardanza no se justifica', 'no cuenta como tardanza');
  perform test.debe_fallar(pg_temp.justificar('salida', 'Salió a su hora ese día'), 'una salida tampoco', 'no cuenta como tardanza');
  perform test.debe_fallar(format('select public.rrhh_justificar_tardanza(%L, ''Una marca que no existe'')', gen_random_uuid()),
    'ni una marca que no está', 'no está');

  v_antes := pg_temp.marca('m1');
  perform test.afirmar(public.rrhh_justificar_tardanza(pg_temp.id('m1'), '  Tenía permiso   por la mañana ') = pg_temp.id('m1'), 'RR. HH. justifica la del permiso');
  v := pg_temp.marca('m1');
  perform test.afirmar(v.hora = v_antes.hora and v.tardanza_minutos = 150 and v.marcado_en = v_antes.marcado_en and v.registrado_por = v_antes.registrado_por
                       and v.anulado_en is null and not v.es_tardanza,
    'la marca queda con su hora y sus minutos, sin contar como tardanza');
  perform test.afirmar(v.tardanza_justificada_por = pg_temp.id('rrhh') and v.tardanza_justificada_en is not null and pg_temp.motivo('m1') = 'Tenía permiso por la mañana',
    'y guarda quién, cuándo y por qué');
  perform test.afirmar(pg_temp.veces() = 2 and pg_temp.falta() = 0, 'quedan dos tardanzas: el mismo descuento, nada que devolver');

  -- 3. El mismo envío y otro.
  perform test.afirmar(public.rrhh_justificar_tardanza(pg_temp.id('m1'), 'Tenía permiso por la mañana') = pg_temp.id('m1'), 'el mismo envío repetido no cambia nada');
  perform test.debe_fallar(pg_temp.justificar('m1', 'Otro motivo escrito después'), 'con otro motivo, lo dice', 'la primera vez que lo enviaste');
  reset role;
  perform pg_temp.como('rrhh2');
  set local role authenticated;
  perform test.debe_fallar(pg_temp.justificar('m1', 'Tenía permiso por la mañana'), 'otra persona de RR. HH. ve que ya está', 'Otra persona de Recursos Humanos');
  perform test.afirmar(pg_temp.motivo('m1') = 'Tenía permiso por la mañana', 'el motivo es el de la primera vez');
  -- 4. Con otra menos, el grupo se deshace y lo restado vuelve.
  perform public.rrhh_justificar_tardanza(pg_temp.id('m2'), 'Llegó tarde por el paro de transporte');
  perform test.afirmar(pg_temp.veces() = 1 and pg_temp.falta() = -120, format('con una sola tardanza, los S/ 120 se devuelven en el pago siguiente; da %s', pg_temp.falta()));
  reset role;
  perform test.afirmar((select count(*) from public.audit_log where tabla = 'asistencias' and registro_id = pg_temp.id('m1') and accion = 'UPDATE') = 1,
    'la auditoría guarda el cambio');
end $$;

-- ------------------------------------------------- 5. Por debajo, solo ese cambio
do $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform test.debe_fallar(format('update public.asistencias set es_tardanza = false where id = %L', pg_temp.id('m4')), 'nadie escribe la marca por la API', 'permission denied');
  reset role;
  perform test.debe_fallar(format('update public.asistencias set es_tardanza = false where id = %L', pg_temp.id('m4')),
    'dejar de contarla sin decir por qué no entra', 'no se corrige');
  perform test.debe_fallar(format('insert into public.tardanzas_justificadas (id, motivo) values (%1$L, ''Con la hora cambiada''); '
      || 'update public.asistencias set es_tardanza = false, hora = ''08:00'', tardanza_justificada_por = %2$L, tardanza_justificada_en = now() where id = %1$L',
      pg_temp.id('m4'), pg_temp.id('rrhh')), 'justificar no cambia la hora', 'no se corrige');
  perform test.debe_fallar(format('insert into public.tardanzas_justificadas (id, motivo) values (%1$L, ''Llegó a tiempo ese día''); '
      || 'update public.asistencias set tardanza_justificada_por = %2$L, tardanza_justificada_en = now() where id = %1$L',
      pg_temp.id('m3'), pg_temp.id('rrhh')), 'lo que no llegó tarde no se justifica por debajo', 'Solo se justifica');
  perform test.debe_fallar(format('update public.asistencias set es_tardanza = false, tardanza_justificada_por = %L, tardanza_justificada_en = now() where id = %L',
      pg_temp.id('rrhh'), pg_temp.id('m4')), 'sin motivo no entra', 'se justifica con su motivo');
  perform test.debe_fallar(format('update public.tardanzas_justificadas set motivo = ''Otro motivo escrito después'' where id = %L', pg_temp.id('m1')),
    'el motivo no se reescribe', 'ya está justificada');
  perform test.debe_fallar(format('delete from public.tardanzas_justificadas where id = %L', pg_temp.id('m1')), 'ni se borra', 'ya está justificada');
  perform test.debe_fallar(format('update public.asistencias set es_tardanza = true where id = %L', pg_temp.id('m1')), 'ni vuelve a contar', 'no se corrige');
  perform test.debe_fallar(format('delete from public.asistencias where id = %L', pg_temp.id('m1')), 'ni se borra', 'no se borra');

  -- La justificada todavía se anula, y la anulada ya no se justifica.
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform public.anular_asistencia(pg_temp.id('m2'), 'Se marcó a otra persona por error');
  perform test.afirmar((pg_temp.marca('m2')).anulado_en is not null and pg_temp.motivo('m2') is not null, 'una marca justificada se anula y conserva su motivo');
  perform public.anular_asistencia(pg_temp.id('m4'), 'Se marcó a otra persona por error');
  perform test.debe_fallar(pg_temp.justificar('m4', 'Tenía permiso por la mañana'), 'una marca anulada no se justifica', 'está anulada');
  perform test.debe_fallar(pg_temp.justificar('m2', 'Llegó tarde por el paro de transporte'), 'el envío repetido no dice que quedó lo que después se anuló', 'después la marca se anuló');
  reset role;
end $$;

-- ------------------------------------------------- 6. El motivo es de Recursos Humanos: puede ser de salud
do $$
declare k text; n integer;
begin
  perform pg_temp.como('portero');
  set local role authenticated;
  perform test.afirmar((pg_temp.marca('m1')).tardanza_minutos = 150, 'Portería ve la marca que tomó');
  select count(*) into n from public.tardanzas_justificadas;
  perform test.afirmar(n = 0, format('pero no por qué se justificó: ve %s', n));
  reset role;
  -- Quien lee la auditoría tampoco lo encuentra ahí.
  perform pg_temp.como('general');
  set local role authenticated;
  perform test.afirmar(public.tiene_permiso('auditoria.ver') and exists (select 1 from public.audit_log), 'Supervisión General lee la auditoría');
  perform test.afirmar((select count(*) from public.tardanzas_justificadas) = 0
                       and not exists (select 1 from public.audit_log a where a.tabla = 'tardanzas_justificadas' or a::text like '%Tenía permiso por la mañana%'),
    'y no el motivo: ni en su tabla ni en la auditoría');
  reset role;
  foreach k in array array['rrhh', 'gerente'] loop
    perform pg_temp.como(k);
    set local role authenticated;
    perform test.afirmar(pg_temp.motivo('m1') = 'Tenía permiso por la mañana', format('%s sí lo lee', k));
    perform test.debe_fallar(format('insert into public.tardanzas_justificadas (id, motivo) values (%L, ''Escrito a mano por la API'')', pg_temp.id('m3')),
      'y nadie lo escribe por la API', 'permission denied');
    perform test.debe_fallar(format('update public.tardanzas_justificadas set motivo = ''Escrito a mano por la API'' where id = %L', pg_temp.id('m1')),
      'ni lo cambia', 'permission denied');
    reset role;
  end loop;
  perform test.afirmar(not has_table_privilege('anon', 'public.tardanzas_justificadas', 'select'), 'sin sesión no se lee');
end $$;

\echo 671 la tardanza se justifica y la marca queda: ok
rollback;
