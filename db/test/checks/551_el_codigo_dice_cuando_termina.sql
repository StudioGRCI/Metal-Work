-- El código dice cuándo termina y avisa si pasa la entrega al cliente
-- (migración 20261204900000, entrega 3 del plan del 2026-12-04).
--   * El término es la mayor fecha de sus etapas de arriba (la comprometida o,
--     si ya terminó, el día en que terminó); el
--     tablero y la cabecera de la OT lo dan con los días hábiles que pasa la
--     entrega al cliente.
--   * Si el término pasa la entrega, a Administración (con la OT) y a Gerencia
--     (con el código) les llega un aviso: uno por ampliación, aunque se corran
--     varias etapas; ninguno a quien hizo el cambio; ninguno de un lote de prueba.
--   * La entrega no se mueve sola; si Administración la mueve y el código la
--     sigue pasando, es otro aviso; si deja de pasarla, ninguno.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Los avisos salen al cerrar la transacción (disparadores diferidos): aquí se
-- adelantan con `set constraints all immediate`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_cli uuid; v_uni uuid; v_ot uuid; v_sede uuid := (select id from public.sedes order by creado_en limit 1);
begin
  foreach v in array array['RECURSOS_HUMANOS:RRH', 'GERENTE:GER', 'GERENTE_PRODUCCION:GOP', 'ADMINISTRACION:ADM', 'SUPERVISOR:MTZ', 'SUPERVISOR:PRD', 'TESORERIA:TES'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.550@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 550', lower(replace(v, ':', '.')) || '.550@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || case when split_part(v, ':', 1) = 'SUPERVISOR' then 'supervisor_' || lower(split_part(v, ':', 2))
                                         else lower(split_part(v, ':', 1)) end, v_id::text, true);
  end loop;
  foreach v in array array['MTZ', 'PRD'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.areas where codigo = v), true);
  end loop;

  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999550011', 'CLIENTE DE PRUEBA 550 S.A.C.') returning id into v_cli;
  -- A: la entrega al cliente en 20 días hábiles. B: igual, pero su OT es de un lote de prueba.
  insert into public.unidades (cliente_id, codigo_interno, marca) values (v_cli, 'CHK550_SR_O4_1_26/50', 'Prueba') returning id into v_uni;
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  values (v_cli, v_uni, true, v_sede, 'Check 550 · A', public.sumar_dias_habiles(current_date, 20)) returning id into v_ot;
  perform set_config('prueba.ot_a', v_ot::text, true);
  insert into public.unidades (cliente_id, codigo_interno, marca) values (v_cli, 'CHK550_B', 'Prueba') returning id into v_uni;
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  values (v_cli, v_uni, true, v_sede, 'Check 550 · B', public.sumar_dias_habiles(current_date, 20)) returning id into v_ot;
  insert into public.pruebas_lotes (id, motivo) values ('55000000-0000-4000-8000-00000000a0a0', 'Check 550');
  insert into public.pruebas_filas (lote_id, tabla, fila_id) values ('55000000-0000-4000-8000-00000000a0a0', 'ordenes_trabajo', v_ot);
  -- C: la vista previa con una etapa terminada. D: una OT sin código, que
  -- «Editar OT» le da (CHK550_D) y después corrige (CHK550_E); los dos códigos
  -- ya tienen etapas que terminan después de su entrega (Diseño trabaja antes).
  insert into public.unidades (cliente_id, codigo_interno, marca) values (v_cli, 'CHK550_C', 'Prueba') returning id into v_uni;
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  values (v_cli, v_uni, true, v_sede, 'Check 550 · C', public.sumar_dias_habiles(current_date, 20)) returning id into v_ot;
  perform set_config('prueba.ot_c', v_ot::text, true);
  insert into public.unidades (cliente_id, codigo_interno, marca) values (v_cli, null, 'Prueba') returning id into v_uni;
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  values (v_cli, v_uni, true, v_sede, 'Check 550 · D', public.sumar_dias_habiles(current_date, 10)) returning id into v_ot;
  perform set_config('prueba.ot_d', v_ot::text, true);
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
  values ('CHK550_D', 1, 'Ensamblaje', current_setting('prueba.prd')::uuid, current_date + 1, public.sumar_dias_habiles(current_date, 15),
          current_setting('prueba.recursos_humanos')::uuid),
         ('CHK550_E', 1, 'Ensamblaje', current_setting('prueba.prd')::uuid, current_date + 1, public.sumar_dias_habiles(current_date, 16),
          current_setting('prueba.recursos_humanos')::uuid);
  perform set_config('prueba.d1', (select id::text from public.codigo_etapas where codigo_interno = 'CHK550_D'), true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.habil(p_n int) returns date language sql as $$
  select public.sumar_dias_habiles(current_date, p_n);
$$;
-- Los avisos «pasa la entrega» que recibió una cuenta.
create or replace function pg_temp.avisos(p_clave text, p_codigo text default 'CHK550_SR_O4_1_26/50') returns integer language sql as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = current_setting('prueba.' || p_clave)::uuid and n.titulo like 'El código ' || p_codigo || ' %entrega prometida%';
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ============================================ 1. RR. HH. reparte: el código termina antes de la entrega
select pg_temp.como('recursos_humanos');
set local role authenticated;
select set_config('prueba.e1', public.guardar_etapa_codigo(null, 'CHK550_SR_O4_1_26/50', 'Habilitado', pg_temp.id('mtz'),
  pg_temp.habil(1), pg_temp.habil(8))::text, true);
select set_config('prueba.e2', public.guardar_etapa_codigo(null, 'CHK550_SR_O4_1_26/50', 'Ensamblaje', pg_temp.id('prd'),
  pg_temp.habil(9), pg_temp.habil(18))::text, true);
select set_config('prueba.b1', public.guardar_etapa_codigo(null, 'CHK550_B', 'Habilitado', pg_temp.id('mtz'),
  pg_temp.habil(1), pg_temp.habil(18))::text, true);
set constraints all immediate;
set constraints all deferred;
reset role;

select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select termino = pg_temp.habil(18) and dias_pasa_entrega is null and fecha_entrega = pg_temp.habil(20) and semaforo = 'VERDE'
     from public.tiempos_de_entrega_codigos_con_termino('CHK550_SR_O4_1_26/50')),
  'el tablero da el término (la fecha comprometida de Ensamblaje), no pasa la entrega y va «A tiempo»');
reset role;
select test.afirmar(pg_temp.avisos('gerente') + pg_temp.avisos('administracion') = 0, 'mientras no pasa la entrega, nadie recibe aviso');

-- ============================================ 2. RR. HH. amplía Habilitado: Ensamblaje se corre y el código pasa la entrega
select pg_temp.como('recursos_humanos');
set local role authenticated;
select public.ampliar_plazo_de_etapa(pg_temp.id('e1'), null, 5, 'Llegó tarde el chasis del cliente', pg_temp.habil(8), true);
-- Y una segunda etapa en el mismo envío no repite el aviso: el término es uno.
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar((select fin_plan from public.codigo_etapas where id = pg_temp.id('e2')) = pg_temp.habil(23),
  'la ampliación corrió Ensamblaje cinco días hábiles');

select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select termino = pg_temp.habil(23) and dias_pasa_entrega = 3 and semaforo = 'AMBAR' and etapas_vencidas + etapas_por_vencer = 0
     from public.tiempos_de_entrega_codigos_con_termino('CHK550_SR_O4_1_26/50')),
  'el término se corrió con la ampliación, pasa la entrega por 3 días hábiles y el código va en ámbar aunque sus etapas vayan a tiempo');
reset role;
select test.afirmar(pg_temp.avisos('administracion') = 1 and pg_temp.avisos('gerente') = 1 and pg_temp.avisos('gerente_produccion') = 1,
  'a Administración, a Gerencia y a Gerencia de Producción les llega un aviso, uno solo aunque se corrieron dos etapas');
select test.afirmar(pg_temp.avisos('recursos_humanos') = 0 and pg_temp.avisos('supervisor_mtz') = 0 and pg_temp.avisos('supervisor_prd') = 0 and pg_temp.avisos('tesoreria') = 0,
  'a Recursos Humanos (que amplió), al supervisor y a Tesorería no');
select test.afirmar(
  (select n.ruta = '/ordenes/' || current_setting('prueba.ot_a') and n.cuerpo like '%la pasa por 3 días hábiles.%'
          and n.titulo = 'El código CHK550_SR_O4_1_26/50 pasa la entrega prometida por 3 días hábiles'
          and n.cuerpo like '%CLIENTE DE PRUEBA 550 S.A.C.%' and n.cuerpo like '%«Editar OT»%'
     from public.notificaciones n where n.usuario_id = pg_temp.id('administracion') and n.titulo like 'El código %entrega prometida%'),
  'el de Administración abre la OT y dice por cuántos días hábiles pasa, a qué cliente y dónde se mueve');
select test.afirmar(
  (select n.ruta = '/rrhh/tiempos-de-entrega/codigo?codigo=CHK550_SR_O4_1_26%2F50'
     from public.notificaciones n where n.usuario_id = pg_temp.id('gerente') and n.titulo like 'El código %entrega prometida%'),
  'el de Gerencia abre el código en el tablero');
select test.afirmar((select fecha_entrega_comprometida from public.ordenes_trabajo where id = pg_temp.id('ot_a')) = pg_temp.habil(20),
  'la entrega al cliente no se movió sola');

-- ============================================ 3. La cabecera de la OT
select pg_temp.como('administracion');
set local role authenticated;
select test.afirmar(
  (select codigo = 'CHK550_SR_O4_1_26/50' and termino = pg_temp.habil(23) and dias_pasa_entrega = 3
     from public.termino_del_codigo_de_la_ot(pg_temp.id('ot_a'))),
  'Administración ve en la OT el término del código y que pasa su entrega por 3 días hábiles');
reset role;
select pg_temp.como('gerente_produccion');
set local role authenticated;
select test.afirmar(not public.puede_ver_orden(pg_temp.id('ot_a'))
                    and (select count(*) from public.termino_del_codigo_de_la_ot(pg_temp.id('ot_a'))) = 0,
  'Gerencia de Producción, que no ve la OT, no lee su término por ella (lo ve en el tablero)');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(not has_function_privilege('authenticated', 'public.codigo_termino_calculado(text)', 'execute')
                    and not has_function_privilege('authenticated', 'public.avisar_si_el_codigo_pasa_la_entrega(text)', 'execute'),
  'el cálculo y el aviso no se llaman desde la sesión');
select test.debe_fallar($q$select * from public.tiempos_de_entrega_codigos_con_termino('CHK550_SR_O4_1_26/50')$q$,
  'Tesorería no lee el tablero', null);
reset role;

-- ============================================ 4. Administración mueve la entrega
-- A una fecha que el código ya no pasa: ningún aviso.
select pg_temp.como('administracion');
set local role authenticated;
update public.ordenes_trabajo set fecha_entrega_comprometida = pg_temp.habil(25) where id = pg_temp.id('ot_a');
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar((select fecha_entrega_comprometida from public.ordenes_trabajo where id = pg_temp.id('ot_a')) = pg_temp.habil(25),
  'Administración movió la entrega (su política la deja)');
select test.afirmar(pg_temp.avisos('gerente') = 1, 'mover la entrega después del término no avisa');
-- A una que el código sigue pasando: otro aviso, a Gerencia y no a Administración, que la movió.
select pg_temp.como('administracion');
set local role authenticated;
update public.ordenes_trabajo set fecha_entrega_comprometida = pg_temp.habil(21) where id = pg_temp.id('ot_a');
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.avisos('gerente') = 2 and pg_temp.avisos('administracion') = 1,
  'si la entrega nueva también queda antes del término, Gerencia recibe otro aviso y Administración, que la movió, no');
select test.afirmar(
  (select n.cuerpo like '%la pasa por 2 días hábiles.%' from public.notificaciones n
    where n.usuario_id = pg_temp.id('gerente') and n.titulo like 'El código %entrega prometida%' order by n.creado_en desc limit 1),
  'el aviso nuevo cuenta desde la entrega nueva');

-- ============================================ 5. El mismo término y la misma entrega no repiten
select pg_temp.como('recursos_humanos');
set local role authenticated;
select public.guardar_etapa_codigo(pg_temp.id('e2'), 'CHK550_SR_O4_1_26/50', 'Ensamblaje', pg_temp.id('prd'),
  pg_temp.habil(14), pg_temp.habil(22), 'Se adelanta un día');
select public.guardar_etapa_codigo(pg_temp.id('e2'), 'CHK550_SR_O4_1_26/50', 'Ensamblaje', pg_temp.id('prd'),
  pg_temp.habil(14), pg_temp.habil(23), 'Vuelve a su fecha');
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.avisos('gerente') = 2,
  'acortar y volver al mismo término con la misma entrega, dentro del mismo envío, no repite el aviso');

-- ============================================ 6. El lote de prueba no avisa
select pg_temp.como('recursos_humanos');
set local role authenticated;
select public.ampliar_plazo_de_etapa(pg_temp.id('b1'), null, 5, 'Prueba del lote', pg_temp.habil(18), true);
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.avisos('gerente', 'CHK550_B') = 0 and pg_temp.avisos('administracion', 'CHK550_B') = 0,
  'la OT de un lote de prueba no avisa aunque su código pase la entrega');

-- ============================================ 7. La etapa terminada cuenta con el día en que terminó
-- Ensamblaje termina antes de la entrega: el código deja de pasarla. Las fechas
-- reales se ponen sin disparadores (aquí se prueba la cuenta, no quién las marca)
-- y el aviso se llama como lo haría el disparador.
select pg_temp.como('recursos_humanos');
set local session_replication_role = replica;
update public.codigo_etapas set inicio_real = pg_temp.habil(14), fin_real = pg_temp.habil(19) where id = pg_temp.id('e2');
set local session_replication_role = origin;
select public.avisar_si_el_codigo_pasa_la_entrega('CHK550_SR_O4_1_26/50');
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(
  (select termino = pg_temp.habil(19) and dias_pasa_entrega is null and semaforo = 'VERDE'
     from public.tiempos_de_entrega_codigos_con_termino('CHK550_SR_O4_1_26/50')),
  'con Ensamblaje terminado antes de la entrega, el término es su día de término y el código vuelve a ir a tiempo');
reset role;
select test.afirmar(
  (select tipo from public.tiempos_entrega_avisos where codigo = 'CHK550_SR_O4_1_26/50' order by creado_en desc, id desc limit 1) = 'TERMINO_YA_NO_PASA',
  'queda anotado que dejó de pasar la entrega');

-- ============================================ 8. Si vuelve a pasarla, avisa otra vez
select pg_temp.como('recursos_humanos');
set local session_replication_role = replica;
update public.codigo_etapas set inicio_real = null, fin_real = null where id = pg_temp.id('e2');
set local session_replication_role = origin;
select public.avisar_si_el_codigo_pasa_la_entrega('CHK550_SR_O4_1_26/50');
select test.afirmar(pg_temp.avisos('gerente') = 3,
  'el mismo término con la misma entrega avisa otra vez si en medio dejó de pasarla');


-- ============================================ 9. La vista previa de «Ampliar plazo» cuenta el término como el tablero
-- Habilitado tenía la fecha comprometida más lejana pero terminó antes: el
-- término es el de Ensamblaje. Ampliar Ensamblaje corre el término, y la vista
-- previa tiene que decirlo (antes decía «no cambia cuándo termina»).
select pg_temp.como('recursos_humanos');
set local role authenticated;
select set_config('prueba.c1', public.guardar_etapa_codigo(null, 'CHK550_C', 'Habilitado', pg_temp.id('mtz'),
  pg_temp.habil(1), pg_temp.habil(25))::text, true);
select set_config('prueba.c2', public.guardar_etapa_codigo(null, 'CHK550_C', 'Ensamblaje', pg_temp.id('prd'),
  pg_temp.habil(3), pg_temp.habil(15))::text, true);
set constraints all immediate;
set constraints all deferred;
reset role;
set local session_replication_role = replica;
update public.codigo_etapas set inicio_real = current_date, fin_real = pg_temp.habil(2) where id = pg_temp.id('c1');
set local session_replication_role = origin;
select public.avisar_si_el_codigo_pasa_la_entrega('CHK550_C');
select test.afirmar((select termino from public.codigo_termino_calculado('CHK550_C')) = pg_temp.habil(15)
                    and pg_temp.avisos('gerente', 'CHK550_C') = 1,
  'Habilitado al 25 pasaba la entrega (un aviso); terminado, el término es el de Ensamblaje y ya no la pasa');
select pg_temp.como('recursos_humanos');
set local role authenticated;
select test.afirmar(
  (select fin_antes = pg_temp.habil(15) and fin_despues = pg_temp.habil(23)
     from public.ampliar_plazo_de_etapa(pg_temp.id('c2'), null, 8, null, pg_temp.habil(15), false) where como = 'CODIGO'),
  'la vista previa dice que el código terminaba con Ensamblaje y que pasa a terminar ocho días hábiles después');
select public.ampliar_plazo_de_etapa(pg_temp.id('c2'), null, 8, 'Falta material del cliente', pg_temp.habil(15), true);
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar((select termino from public.codigo_termino_calculado('CHK550_C')) = pg_temp.habil(23)
                    and pg_temp.avisos('gerente', 'CHK550_C') = 2,
  'y lo que dijo es lo que pasó: el término se corrió y volvió a pasar la entrega, con otro aviso');

-- ============================================ 10. «Editar OT» le da el código a la OT, y lo corrige
select pg_temp.como('administracion');
set local role authenticated;
select public.editar_ot_con_historial(o.id, o.actualizado_en, jsonb_build_object(
    'descripcion', o.descripcion, 'prioridad', o.prioridad, 'fecha_entrega_comprometida', o.fecha_entrega_comprometida::text,
    'codigo_interno', 'CHK550_D', 'marca', 'Prueba', 'modelo', '', 'unidad_version', u.actualizado_en, 'cotizacion_nueva_id', ''),
    'Se le da su código (check 550)')
  from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot_d');
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.avisos('gerente', 'CHK550_D') = 1 and pg_temp.avisos('administracion', 'CHK550_D') = 0,
  'dar a la OT un código cuyo término pasa su entrega avisa a Gerencia (no a Administración, que lo dio)');
-- Con una etapa vigente el código ya no se corrige (migración 20270103100000): la
-- etapa se quedaría en el de antes. Recursos Humanos la quita, y entonces sí.
select pg_temp.como('administracion');
set local role authenticated;
select test.debe_fallar($q$select public.editar_ot_con_historial(o.id, o.actualizado_en, jsonb_build_object(
    'descripcion', o.descripcion, 'prioridad', o.prioridad, 'fecha_entrega_comprometida', o.fecha_entrega_comprometida::text,
    'codigo_interno', 'CHK550_E', 'marca', 'Prueba', 'modelo', '', 'unidad_version', u.actualizado_en, 'cotizacion_nueva_id', ''),
    'El código estaba mal escrito (check 550)')
  from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot_d')$q$,
  'el código con una etapa vigente no se corrige', 'tiene trabajo registrado: 1 etapa.');
reset role;
select pg_temp.como('recursos_humanos');
set local role authenticated;
select public.quitar_etapa_codigo(pg_temp.id('d1'));
set constraints all immediate;
set constraints all deferred;
reset role;
select pg_temp.como('administracion');
set local role authenticated;
select public.editar_ot_con_historial(o.id, o.actualizado_en, jsonb_build_object(
    'descripcion', o.descripcion, 'prioridad', o.prioridad, 'fecha_entrega_comprometida', o.fecha_entrega_comprometida::text,
    'codigo_interno', 'CHK550_E', 'marca', 'Prueba', 'modelo', '', 'unidad_version', u.actualizado_en, 'cotizacion_nueva_id', ''),
    'El código estaba mal escrito (check 550)')
  from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot_d');
set constraints all immediate;
set constraints all deferred;
reset role;
select test.afirmar(pg_temp.avisos('gerente', 'CHK550_E') = 1,
  'corregir el código a otro que también pasa la entrega avisa por el nuevo');
select test.afirmar(
  (select tipo from public.tiempos_entrega_avisos where codigo = 'CHK550_D' order by creado_en desc, id desc limit 1) = 'TERMINO_YA_NO_PASA',
  'y el de antes, que ya no tiene etapas ni OT, queda anotado como que dejó de pasarla');


-- ============================================ 11. La OT que se anula deja de pasar la entrega
-- CHK550_C pasaba la entrega (sección 9). Su única OT se anula: el código sale
-- del tablero y lo anotado dice que ya no la pasa.
update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Prueba 550: orden repetida' where id = pg_temp.id('ot_c');
set constraints all immediate;
set constraints all deferred;
select test.afirmar(
  (select tipo from public.tiempos_entrega_avisos where codigo = 'CHK550_C' order by creado_en desc, id desc limit 1) = 'TERMINO_YA_NO_PASA',
  'anular la OT anota que el código ya no pasa la entrega');

rollback;
