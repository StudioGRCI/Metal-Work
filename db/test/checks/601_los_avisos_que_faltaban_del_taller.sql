-- Los avisos que faltaban del taller y las áreas (migración 20270115520000;
-- «Ok, los 16» de StudioGRCI, 2026-12-23). La OT va en el 599 y el dinero en el 600.
--   1. Recursos Humanos anula un reporte diario: lo sabe quien lo subió o, si ya
--      no tiene cuenta, quien lleva su área; el que anula el suyo no se avisa.
--   2. El subcontrato se anula o pasa a otra área: al supervisor que lo tenía, y
--      a Gerencia si esperaba aprobar su costo. El área nueva lo sabe como antes.
--   3. La avería que es un riesgo para las personas vuelve: SSOMA lo sabe otra
--      vez, y si no hay cuenta de SSOMA, Gerencia. La que no es un riesgo, no.
--   4. El área cambia de responsable con su informe del mes abierto: al nuevo le
--      llega, al que lo era se le da por leído, y el ya enviado no se avisa.
-- Con la cuenta de cada puesto —nunca ADMIN— y `set local role authenticated`;
-- las cuentas y las áreas las pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.sedes (codigo, nombre) values ('QA601', 'Taller prueba 601') on conflict (codigo) do nothing;
do $$
declare v text; v_id uuid; v_sede uuid := (select id from public.sedes where codigo = 'QA601');
begin
  foreach v in array array['admin:ADMIN', 'ger:GERENTE', 'ofi:ADMINISTRACION', 'rrhh:RECURSOS_HUMANOS', 'mtz:SUPERVISOR', 'acb:SUPERVISOR',
                           'mnt:MANTENIMIENTO', 'ssoma:SSOMA', 'alm:ALMACENERO', 'log:COMPRADOR', 'ven:VENDEDOR'] loop
    v_id := test.crear_usuario(split_part(v, ':', 1), 'Check 601', split_part(v, ':', 1) || '601@demo.pe', split_part(v, ':', 2), v_sede);
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  update public.usuarios set activo = false where activo and correo not like '%601@demo.pe';
  foreach v in array array['ger:GGE', 'ofi:ADM', 'rrhh:RRH', 'mtz:MTZ', 'acb:ACB', 'mnt:MNT', 'ssoma:SSO', 'alm:ALM', 'log:LOG', 'ven:GCO'] loop
    update public.usuarios set area_id = (select id from public.areas where codigo = split_part(v, ':', 2))
     where id = current_setting('prueba.' || split_part(v, ':', 1))::uuid;
  end loop;
  foreach v in array array['r1', 'r2', 'r3', 'sub', 'sub_mo', 'sc', 'sc2', 'sc_mo', 'av', 'av2', 'trab'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.hoy', (now() at time zone 'America/Lima')::date::text, true);
end $$;

create function pg_temp.id(p_clave text) returns uuid language sql as $$ select current_setting('prueba.' || p_clave)::uuid $$;
create function pg_temp.txt(p_clave text) returns text language sql as $$ select current_setting('prueba.' || p_clave) $$;
create function pg_temp.hoy() returns date language sql as $$ select current_setting('prueba.hoy')::date $$;
create function pg_temp.como(p_clave text) returns void language sql as $$ select test.como_usuario(pg_temp.id(p_clave)) $$;
create function pg_temp.llegaron(p_quien text, p_titulo text) returns integer language sql volatile as $$
  select count(*)::integer from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo;
$$;
create function pg_temp.sin_leer(p_quien text, p_titulo text) returns integer language sql volatile as $$
  select count(*)::integer from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo and leida_en is null;
$$;
create function pg_temp.le_llega(p_quien text, p_titulo text, p_ruta text, p_cuerpo text) returns void language plpgsql as $$
declare v record;
begin
  select count(*) as n, max(ruta) as ruta, max(cuerpo) as cuerpo into v from public.notificaciones
   where usuario_id = pg_temp.id(p_quien) and titulo = p_titulo and leida_en is null;
  perform test.afirmar(v.n = 1 and v.ruta = p_ruta and v.cuerpo like p_cuerpo,
    format('a %s le llega una vez «%s», abre %s y dice «%s» (llegaron %s, abre %s, dice «%s»)', p_quien, p_titulo, p_ruta, p_cuerpo, v.n, v.ruta, v.cuerpo));
end $$;
create function pg_temp.no_le_llega(p_quien text, p_como text, p_por_que text) returns void language plpgsql as $$
declare v integer := (select count(*) from public.notificaciones where usuario_id = pg_temp.id(p_quien) and titulo like p_como);
begin
  perform test.afirmar(v = 0, format('%s: a %s no le llega «%s» (llegaron %s)', p_por_que, p_quien, p_como, v));
end $$;

-- 1. El reporte diario que se anula -----------------------------------------------------------------
select pg_temp.como('rrhh');
set local role authenticated;
select public.rrhh_guardar_trabajador(pg_temp.id('trab'), 'Juan', 'Habilitador 601', '70000601', 'Habilitador',
  pg_temp.id('area_mtz'), '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-60', null);
reset role;
create function pg_temp.reportar(p_reporte text, p_asunto text) returns void language plpgsql as $$
begin
  perform pg_temp.como('mtz');
  set local role authenticated;
  perform public.registrar_reporte_diario(pg_temp.id(p_reporte), pg_temp.hoy(), 'PLANTA', p_asunto, 'Se armó la base de la prueba.',
    jsonb_build_array(jsonb_build_object('descripcion', 'Armado', 'avance', 40,
      'personal', jsonb_build_array(jsonb_build_object('trabajador_id', pg_temp.txt('trab'), 'horas', 1)))), null, null);
  reset role;
end $$;
select pg_temp.reportar('r1', 'Reporte uno 601'), pg_temp.reportar('r2', 'Reporte dos 601'), pg_temp.reportar('r3', 'Reporte tres 601');
create function pg_temp.anular_reporte(p_quien text, p_reporte text) returns void language plpgsql as $$
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  perform public.anular_reporte_diario(pg_temp.id(p_reporte), 'El supervisor lo subió dos veces');
  reset role;
end $$;
select pg_temp.anular_reporte('rrhh', 'r1');
select pg_temp.le_llega('mtz', 'Reporte diario anulado: Reporte uno 601', '/reportes-diarios/' || pg_temp.txt('r1'),
  'Del ' || to_char(pg_temp.hoy(), 'DD/MM/YYYY') || ', código PLANTA. Recursos Humanos lo anuló: sus horas y su avance ya no cuentan. Motivo: El supervisor lo subió dos veces.');
select pg_temp.no_le_llega(q, 'Reporte diario anulado%', 'es del supervisor de Maestranza') from unnest(array['acb', 'rrhh']) q;
select pg_temp.anular_reporte('mtz', 'r3');
select pg_temp.no_le_llega(q, 'Reporte diario anulado: Reporte tres 601', 'lo anuló quien lo subió') from unnest(array['mtz', 'acb', 'rrhh']) q;
-- Quien lo subió ya no está: a quien lleva el área.
select pg_temp.como('admin');
update public.areas set jefe_id = pg_temp.id('acb') where codigo = 'MTZ';
update public.usuarios set activo = false where id = pg_temp.id('mtz');
select pg_temp.anular_reporte('rrhh', 'r2');
-- El reporte de otra persona no lo abre: le dice de quién era y le abre su lista.
select pg_temp.le_llega('acb', 'Reporte diario anulado: Reporte dos 601', '/reportes-diarios', '%Motivo: El supervisor lo subió dos veces. Lo subió mtz Check 601, que ya no tiene cuenta.');
select pg_temp.como('admin');
update public.usuarios set activo = true where id = pg_temp.id('mtz');
update public.areas set jefe_id = pg_temp.id('mtz') where codigo = 'MTZ';

-- 2. El subcontrato que se anula o cambia de área ------------------------------------------------------
select set_config('prueba.ruc1', (select '1071260100' || d from generate_series(0, 9) d where public.ruc_es_valido('1071260100' || d) limit 1), true),
       set_config('prueba.ruc2', (select '1071260200' || d from generate_series(0, 9) d where public.ruc_es_valido('1071260200' || d) limit 1), true);
select pg_temp.como('ofi');
set local role authenticated;
do $$ begin
  perform public.guardar_subcontratista(pg_temp.id('sub'), pg_temp.txt('ruc1'), 'Pintor de prueba 601', null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc'), pg_temp.id('sub'), 'PLANTA', 'Pintura del portón de la planta', 'PEN', 900, null, null, 'ACB');
  perform public.registrar_subcontrato(pg_temp.id('sc2'), pg_temp.id('sub'), 'PLANTA', 'Pintura de la cabina', 'PEN', 1200, null, null, 'ACB');
  perform public.corregir_subcontrato(pg_temp.id('sc2'), 'PLANTA', 'Pintura de la cabina', 1200, null, null, 'MTZ');
end $$;
reset role;
select set_config('prueba.num_sc', (select numero from public.subcontratos where id = pg_temp.id('sc')), true),
       set_config('prueba.num_sc2', (select numero from public.subcontratos where id = pg_temp.id('sc2')), true);
select pg_temp.le_llega('acb', 'Subcontrato que pasó a otra área: ' || pg_temp.txt('num_sc2'), '/subcontratos/area',
  'Pintor de prueba 601 · «Pintura de la cabina» en PLANTA. Ahora lo lleva ' || (select nombre from public.areas where codigo = 'MTZ') || ': ya no tienes que seguirlo.');
select pg_temp.no_le_llega('mtz', 'Subcontrato que pasó a otra área%', 'es el área nueva, y ya le llega el suyo');
select test.afirmar((select count(*) from public.notificaciones where usuario_id = pg_temp.id('mtz') and origen_id = pg_temp.id('sc2')) = 1,
  'a Maestranza le llega el subcontrato que ahora lleva');
select test.afirmar(pg_temp.sin_leer('acb', 'Subcontrato para tu área: ' || pg_temp.txt('num_sc2')) = 0
    and pg_temp.sin_leer('mtz', 'Subcontrato para tu área: ' || pg_temp.txt('num_sc2')) = 1,
  'y el que le decía a Acabados «para tu área» se da por leído, no el de Maestranza');
-- Vuelve a Acabados: le queda solo que lo tiene que seguir, y a Maestranza, que ya no.
savepoint vuelve;
select pg_temp.como('ofi');
set local role authenticated;
select public.corregir_subcontrato(pg_temp.id('sc2'), 'PLANTA', 'Pintura de la cabina', 1200, null, null, 'ACB');
reset role;
select test.afirmar(pg_temp.sin_leer('acb', 'Subcontrato que pasó a otra área: ' || pg_temp.txt('num_sc2')) = 0
    and pg_temp.sin_leer('acb', 'Subcontrato para tu área: ' || pg_temp.txt('num_sc2')) = 1
    and pg_temp.sin_leer('mtz', 'Subcontrato que pasó a otra área: ' || pg_temp.txt('num_sc2')) = 1
    and pg_temp.sin_leer('mtz', 'Subcontrato para tu área: ' || pg_temp.txt('num_sc2')) = 0,
  'el subcontrato volvió a su área: a cada una le queda sin leer solo el que es cierto');
rollback to savepoint vuelve;
select pg_temp.como('ofi');
set local role authenticated;
select public.anular_subcontrato(pg_temp.id('sc'), 'Se registró dos veces por error');
reset role;
select pg_temp.le_llega('acb', 'Subcontrato anulado: ' || pg_temp.txt('num_sc'), '/subcontratos/area',
  'Pintor de prueba 601 ya no hará «Pintura del portón de la planta» en PLANTA. Ya no tienes que seguirlo.');
select pg_temp.no_le_llega(q, 'Subcontrato anulado: ' || pg_temp.txt('num_sc'), 'no lo tenía') from unnest(array['mtz', 'ofi', 'ger']) q;
-- El de mano de obra con su costo por aprobar.
select pg_temp.como('rrhh');
set local role authenticated;
do $$ begin
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo'), pg_temp.txt('ruc2'), 'Soldador de prueba 601', null, null, null, null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo'), pg_temp.id('sub_mo'), 'PLANTA', 'Soldadura del piso del cajón', 'PEN', 1500, null, null, 'MTZ');
  perform public.anular_subcontrato(pg_temp.id('sc_mo'), 'Lo hará la gente de la planta');
end $$;
reset role;
select set_config('prueba.num_mo', (select numero from public.subcontratos where id = pg_temp.id('sc_mo')), true);
select pg_temp.le_llega('ger', 'Subcontrato anulado: ' || pg_temp.txt('num_mo'), '/subcontratos/' || pg_temp.txt('sc_mo'),
  'Soldador de prueba 601 · PLANTA. Su costo ya no espera tu aprobación. Motivo: Lo hará la gente de la planta.');
select pg_temp.le_llega('mtz', 'Subcontrato anulado: ' || pg_temp.txt('num_mo'), '/subcontratos/area', 'Soldador de prueba 601 ya no hará%');

-- 3. La avería que es un riesgo vuelve ------------------------------------------------------------------
do $$ declare v uuid; begin
  insert into public.equipos (codigo, descripcion, categoria_id, area_id, ubicacion, estado)
  select 'AM-04-601', 'Amoladora de prueba 601', c.id, pg_temp.id('area_mtz'), 'Nave 2', 'OPERATIVO'
    from public.equipo_categorias c where c.prefijo = 'AM-04' returning id into v;
  perform set_config('prueba.equipo', v::text, true);
  insert into public.equipos (codigo, descripcion, categoria_id, area_id, ubicacion, estado)
  select 'AM-04-602', 'Amoladora de prueba 602', c.id, pg_temp.id('area_mtz'), 'Nave 2', 'OPERATIVO'
    from public.equipo_categorias c where c.prefijo = 'AM-04' returning id into v;
  perform set_config('prueba.equipo2', v::text, true);
end $$;
-- La reporta Ventas, la cierra Mantenimiento y Ventas dice que no quedó bien.
create function pg_temp.vuelve(p_averia text, p_equipo text, p_riesgo boolean) returns text language plpgsql as $$
begin
  perform pg_temp.como('ven');
  set local role authenticated;
  perform * from public.averias_reportar(pg_temp.id(p_averia), pg_temp.id(p_equipo), 'AVERIA', true, p_riesgo, 'La guarda está suelta.', '[]'::jsonb);
  reset role;
  perform pg_temp.como('mnt');
  set local role authenticated;
  perform public.averias_atender(pg_temp.id(p_averia), 'Se ajusta la guarda.');
  perform public.averias_cerrar(pg_temp.id(p_averia), 'Se ajustó la guarda y se probó.', 1);
  reset role;
  perform pg_temp.como('ven');
  set local role authenticated;
  perform * from public.averias_confirmar(pg_temp.id(p_averia), false, 'La guarda se volvió a soltar');
  reset role;
  return (select numero from public.averias where id = pg_temp.id(p_averia));
end $$;
select set_config('prueba.num_av', pg_temp.vuelve('av', 'equipo', true), true);
select pg_temp.le_llega('ssoma', 'Riesgo para las personas: la avería ' || pg_temp.txt('num_av') || ' no quedó bien', '/averias/' || pg_temp.txt('av'),
  'AM-04-601 Amoladora de prueba 601. La guarda se volvió a soltar. Volvió a Mantenimiento.');
select pg_temp.no_le_llega('ger', 'Riesgo para las personas: % no quedó bien', 'hay quien reciba el riesgo');
select test.afirmar((select count(*) = 2 and count(*) filter (where leida_en is null) = 1 from public.notificaciones
                       where usuario_id = pg_temp.id('ssoma') and origen_id = pg_temp.id('av') and titulo like 'Riesgo para las personas: %'),
  'es el mismo riesgo: el nuevo reemplaza al de cuando se reportó');
select pg_temp.como('admin');
update public.usuarios set activo = false where id = pg_temp.id('ssoma');
select set_config('prueba.num_av2', pg_temp.vuelve('av2', 'equipo2', true), true);
select pg_temp.le_llega('ger', 'Riesgo para las personas: la avería ' || pg_temp.txt('num_av2') || ' no quedó bien', '/averias/' || pg_temp.txt('av2'),
  '% Volvió a Mantenimiento. No hay cuenta de SSOMA que reciba el riesgo.');
select pg_temp.como('admin');
update public.usuarios set activo = true where id = pg_temp.id('ssoma');
savepoint sin_riesgo;
select set_config('prueba.av', gen_random_uuid()::text, true);
do $$ declare v uuid; begin
  insert into public.equipos (codigo, descripcion, categoria_id, area_id, ubicacion, estado)
  select 'AM-04-603', 'Amoladora de prueba 603', c.id, pg_temp.id('area_mtz'), 'Nave 2', 'OPERATIVO'
    from public.equipo_categorias c where c.prefijo = 'AM-04' returning id into v;
  perform set_config('prueba.equipo', v::text, true);
end $$;
select pg_temp.no_le_llega('ssoma', '%' || pg_temp.vuelve('av', 'equipo', false) || '%', 'no es un riesgo para las personas');
rollback to savepoint sin_riesgo;

-- 4. El área cambia de responsable con su informe abierto -----------------------------------------------------
select pg_temp.como('admin');
insert into public.areas (codigo, nombre, orden_secuencia, jefe_id)
values ('QSC', 'Área de prueba 601', (select max(orden_secuencia) + 1 from public.areas), pg_temp.id('alm'));
select set_config('prueba.area', (select id::text from public.areas where codigo = 'QSC'), true);
select pg_temp.como('rrhh');
set local role authenticated;
select public.rrhh_registrar_objetivo_area(gen_random_uuid(), pg_temp.id('area'), 'FUNCION', 'Recibir y entregar los materiales con su documento',
  null, null, null, null, null, public.mes_en_curso_lima());
reset role;
select set_config('prueba.informe', (select id::text from public.informes_mensuales where area_id = pg_temp.id('area')), true);
select test.afirmar(pg_temp.sin_leer('alm', 'Tu informe mensual ya está abierto') = 1, 'al responsable le llega su informe');
select pg_temp.como('admin');
update public.areas set jefe_id = pg_temp.id('log') where id = pg_temp.id('area');
select pg_temp.le_llega('log', 'Tu informe mensual ya está abierto', '/mi-informe/' || pg_temp.txt('informe'),
  'Área de prueba 601 · %. Vence el %. Ahora te toca a ti; lo que ya estaba escrito sigue ahí.');
select test.afirmar(pg_temp.sin_leer('alm', 'Tu informe mensual ya está abierto') = 0, 'y al que lo era se le da por leído: ya no lo puede abrir');
-- Enviado, el cambio de responsable ya no le pide nada a nadie.
do $$ begin
  set local session_replication_role = replica;
  update public.informes_mensuales set estado = 'ENVIADO', enviado_en = now(), enviado_por = pg_temp.id('log'), dias_de_atraso = 0 where id = pg_temp.id('informe');
  set local session_replication_role = origin;
end $$;
update public.areas set jefe_id = pg_temp.id('ven') where id = pg_temp.id('area');
select pg_temp.no_le_llega('ven', 'Tu informe mensual%', 'ya está enviado');

rollback;
