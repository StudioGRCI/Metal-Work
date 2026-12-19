-- El área arma su etapa y su cronograma sin esperar a Recursos Humanos
-- (migración 20261228100000, entrega 5B del plan «áreas conectadas pero
-- independientes»): reglas 9 y 10 de «Entre áreas», en «Avisa».
--   1. Regla 9: el supervisor arma la etapa de su área por confirmar, con su
--      plazo; a Recursos Humanos le queda el pendiente. Solo la de su área, una
--      por área y código, y con sus dos fechas.
--   2. La corrige mientras siga por confirmar y arma debajo su cronograma.
--   3. Quién la ve (etapas_entre_areas): Recursos Humanos, Gerencia y el
--      supervisor; Ventas no.
--   4. Recursos Humanos la confirma al guardarla: deja de estar por confirmar, su
--      primera fecha es la de Recursos Humanos, se cierra el pendiente y el área
--      recibe el aviso. Ya no la corrige el supervisor.
--   5. La que quita Recursos Humanos cierra su pendiente y lo dice al área; la que
--      quita su propio supervisor, también lo cierra.
--   6. Regla 10: la actividad fuera del plazo se guarda y le deja un pendiente
--      por etapa a Recursos Humanos; ajustarla o ampliar el plazo lo cierra solo.
--   7. «No amplío» con su motivo: lo anota, cierra el pendiente y avisa al área.
--      Gerencia no lo hace.
--   7b. Ampliar el plazo de una etapa por confirmar (y correr la siguiente) no
--      la confirma; lo por confirmar no cuenta en el término del código hasta
--      que Recursos Humanos lo confirme, y la confirmada no vuelve al área.
--   7c. Ampliar la etapa de antes corre entera la actividad que el área guardó
--      fuera del plazo (sigue fuera y su pendiente abierto); la vista previa del
--      término no cuenta lo por confirmar.
--   8. Con las reglas en «Frena», todo vuelve a lo de antes.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:RRH', 'SUPERVISOR:MTZ', 'SUPERVISOR:ACB', 'GERENTE:GER', 'VENDEDOR:VTA'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.585@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 585', lower(replace(v, ':', '.')) || '.585@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
  end loop;
  foreach v in array array['MTZ', 'ACB'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.areas where codigo = v), true);
  end loop;
  perform set_config('prueba.codigo', 'CHK585_SR_O4_1_26/30', true);
  -- Las dos unidades de la prueba: el supervisor arma la etapa solo en el código de una unidad registrada.
  insert into public.unidades (codigo_interno, tipo_vehiculo) values ('CHK585_SR_O4_1_26/30', 'VOLQUETE'), ('CHK585_OTRO_1_26/31', 'VOLQUETE');
  -- El otro código con su OT: su entrega al cliente se pone en 7c, para ver el aviso al confirmar.
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999585011', 'CLIENTE DE PRUEBA 585 S.A.C.') returning id into v_id;
  update public.unidades set cliente_id = v_id where codigo_interno = 'CHK585_OTRO_1_26/31';
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  select v_id, u.id, true, (select id from public.sedes order by creado_en limit 1), 'Check 585 · otro', current_date + 400
    from public.unidades u where u.codigo_interno = 'CHK585_OTRO_1_26/31'
  returning id::text into v;
  perform set_config('prueba.ot_otro', v, true);
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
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
create or replace function pg_temp.dia(p_mas int) returns date language sql as $$
  select current_setting('prueba.hoy')::date + p_mas;
$$;
-- Los pendientes de una regla y un documento, por estado (se lee como postgres).
create or replace function pg_temp.pendientes(p_regla text, p_documento uuid, p_estado text) returns integer language sql as $$
  select count(*)::integer from public.pendientes_entre_areas
   where regla_codigo = p_regla and documento_tipo = 'ETAPA' and documento_id = p_documento and estado = p_estado;
$$;
create or replace function pg_temp.avisos(p_clave text, p_titulo text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = current_setting('prueba.' || p_clave)::uuid and titulo like p_titulo;
$$;
grant execute on all functions in schema pg_temp to authenticated;

select test.afirmar(
  (select bool_and(modo = 'AVISA' and gobernada and permiso_que_debe = 'rrhh.tiempos_entrega_asignar' and documento_tipo = 'ETAPA')
     from public.reglas_entre_areas where codigo in ('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD')),
  'las reglas 9 y 10 gobiernan su candado, en «Avisa», y el paso le queda a quien arma las etapas');
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where rp.permiso_codigo = 'rrhh.tiempos_entrega_asignar' and r.codigo <> 'RECURSOS_HUMANOS'),
  'el pendiente le queda solo a Recursos Humanos: Gerencia consulta y no lo ve en su «Te toca»');

-- ============================================ 1. El supervisor arma la etapa de su área
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select set_config('prueba.e1', public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('mtz'),
  'Habilitado', pg_temp.dia(2), pg_temp.dia(12))::text, true);
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('acb'), 'Pintura', pg_temp.dia(2), pg_temp.dia(5))$q$,
  'solo la de su área', 'las arma Recursos Humanos');
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('mtz'), 'Otra más', pg_temp.dia(2), pg_temp.dia(5))$q$,
  'una por área y código', 'ya tiene la etapa «Habilitado» que armó tu área por confirmar');
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, 'CHK585_OTRO_1_26/31', null, pg_temp.id('mtz'), 'Sin fechas', null, pg_temp.dia(5))$q$,
  'con sus dos fechas', 'Pon el día en que empieza');
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, 'CHK585_NO_EXISTE_1_26/99', null, pg_temp.id('mtz'), 'Habilitado', pg_temp.dia(2), pg_temp.dia(5))$q$,
  'solo en el código de una unidad registrada', 'Ninguna unidad tiene el código interno');
reset role;
select test.afirmar(
  (select por_confirmar and de_area and padre_id is null and area_id = pg_temp.id('mtz') and confirmada_en is null
     from public.codigo_etapas where id = pg_temp.id('e1')),
  'la etapa nace por confirmar, de arriba y de su área');
select test.afirmar(pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e1'), 'ABIERTO') = 1,
  'a Recursos Humanos le queda el pendiente de confirmarla');
select test.afirmar(not exists (select 1 from public.codigo_etapas where codigo_interno = 'CHK585_OTRO_1_26/31')
    and not exists (select 1 from public.pendientes_entre_areas where codigo_interno in ('CHK585_OTRO_1_26/31', 'CHK585_NO_EXISTE_1_26/99')),
  'la que no entró por falta de fechas no deja etapa ni pendiente');
select test.afirmar(pg_temp.avisos('recursos_humanos_rrh', '%siguió sin tu paso') = 1, 'Recursos Humanos recibe el aviso');

-- ============================================ 2. La corrige y arma debajo su cronograma
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.guardar_etapa_de_area(pg_temp.id('e1'), null, null, null, 'Habilitado del chasis', pg_temp.dia(2), pg_temp.dia(10));
select test.debe_fallar($q$select public.guardar_etapa_de_area(pg_temp.id('e1'), null, null, null, 'Habilitado del chasis', null, pg_temp.dia(10))$q$,
  'la etapa por confirmar no se queda sin inicio', 'Pon el día en que empieza');
select set_config('prueba.a1', public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Corte de planchas',
  pg_temp.dia(2), pg_temp.dia(5), null)::text, true);
reset role;
select test.afirmar((select nombre = 'Habilitado del chasis' and fin_plan = pg_temp.dia(10) and por_confirmar
                       from public.codigo_etapas where id = pg_temp.id('e1')),
  'el supervisor la corrige y sigue por confirmar');

-- ============================================ 3. Quién la ve
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.afirmar((select por_confirmar and armada_por_puesto is not null and not plazo_pendiente
                       from public.etapas_entre_areas(current_setting('prueba.codigo')) where etapa_id = pg_temp.id('e1')),
  'Recursos Humanos ve que está por confirmar y qué puesto la armó');
reset role;
select pg_temp.como('gerente_ger');
set local role authenticated;
select test.afirmar((select count(*) from public.etapas_entre_areas(current_setting('prueba.codigo'))) = 1, 'Gerencia la consulta');
reset role;
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.afirmar((select count(*) from public.etapas_entre_areas(current_setting('prueba.codigo'))) = 1, 'el supervisor la ve');
reset role;
select pg_temp.como('vendedor_vta');
set local role authenticated;
select test.debe_fallar($q$select * from public.etapas_entre_areas(current_setting('prueba.codigo'))$q$, 'Ventas no', 'permiso');
reset role;

-- ============================================ 4. Recursos Humanos la confirma
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Habilitado del chasis', pg_temp.id('mtz'), pg_temp.dia(2), pg_temp.dia(10), null);
reset role;
select test.afirmar(
  (select not por_confirmar and not de_area and confirmada_en is not null and confirmada_por = pg_temp.id('recursos_humanos_rrh')
          and fin_plan_inicial = pg_temp.dia(10)
     from public.codigo_etapas where id = pg_temp.id('e1')),
  'confirmada: pasa a Recursos Humanos, con quién y cuándo, y su primera fecha es la suya');
select test.afirmar(pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e1'), 'ABIERTO') = 0
    and pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e1'), 'CERRADO') = 1,
  'el pendiente se cierra solo al confirmarla');
select test.afirmar(pg_temp.avisos('supervisor_mtz', 'Etapa confirmada:%') = 1, 'el área recibe el aviso de la confirmación');
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_de_area(pg_temp.id('e1'), null, null, null, 'Otra cosa', pg_temp.dia(2), pg_temp.dia(10))$q$,
  'confirmada, ya no la corrige el supervisor', 'la corrige Recursos Humanos');
reset role;
select test.debe_fallar($q$update public.codigo_etapas set por_confirmar = true, de_area = true where id = current_setting('prueba.e1')::uuid$q$,
  'una etapa confirmada no vuelve a quedar por confirmar', 'no vuelve a quedar por confirmar');

-- ============================================ 5. La que se quita
select pg_temp.como('supervisor_acb');
set local role authenticated;
select set_config('prueba.e2', public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('acb'),
  'Pintura', pg_temp.dia(11), pg_temp.dia(14))::text, true);
reset role;
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select public.quitar_etapa_codigo(pg_temp.id('e2'));
reset role;
select test.afirmar(pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e2'), 'CERRADO') = 1
    and pg_temp.avisos('supervisor_acb', 'Etapa no confirmada:%') = 1,
  'Recursos Humanos la quita: se cierra el pendiente y el área lo sabe');
select pg_temp.como('supervisor_acb');
set local role authenticated;
select set_config('prueba.e3', public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('acb'),
  'Pintura', pg_temp.dia(11), pg_temp.dia(14))::text, true);
select public.quitar_etapa_codigo(pg_temp.id('e3'));
reset role;
select test.afirmar(pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e3'), 'CERRADO') = 1
    and pg_temp.avisos('supervisor_acb', 'Etapa no confirmada:%') = 1,
  'la que quita su propio supervisor cierra el pendiente, sin aviso de «no confirmada»');

-- ============================================ 6. Regla 10: la actividad fuera del plazo
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select set_config('prueba.a2', public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Soldadura',
  pg_temp.dia(8), pg_temp.dia(13), null)::text, true);
select set_config('prueba.a3', public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Prueba de carga',
  pg_temp.dia(12), pg_temp.dia(14), null)::text, true);
reset role;
select test.afirmar(pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e1'), 'ABIERTO') = 1,
  'las dos se guardan fuera del plazo y dejan un solo pendiente, el de la etapa');
select test.afirmar(public.etapa_tiene_actividades_fuera_del_plazo(pg_temp.id('e1')), 'la etapa tiene actividades fuera del plazo');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.afirmar((select plazo_pendiente from public.etapas_entre_areas(current_setting('prueba.codigo')) where etapa_id = pg_temp.id('e1')),
  'Recursos Humanos ve que la etapa espera su decisión');
reset role;
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.guardar_actividad_cronograma(pg_temp.id('a2'), null, 'Soldadura', pg_temp.dia(8), pg_temp.dia(10), null);
reset role;
select test.afirmar(pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e1'), 'ABIERTO') = 1,
  'con una todavía fuera, el pendiente sigue');

-- ============================================ 7. Recursos Humanos no amplía
select pg_temp.como('gerente_ger');
set local role authenticated;
select test.debe_fallar($q$select public.rrhh_no_amplia_el_plazo(pg_temp.id('e1'), 'Gerencia no decide esto')$q$, 'Gerencia no decide', 'permiso');
reset role;
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select test.debe_fallar($q$select public.rrhh_no_amplia_el_plazo(pg_temp.id('e1'), 'No')$q$, 'con su motivo', 'Escribe por qué no amplías');
select public.rrhh_no_amplia_el_plazo(pg_temp.id('e1'), 'La entrega al cliente no se mueve: que la prueba vaya en el plazo.');
select test.debe_fallar($q$select public.rrhh_no_amplia_el_plazo(pg_temp.id('e1'), 'Otra vez lo mismo')$q$,
  'decidido una vez, ya no espera', 'no hay actividades fuera del plazo esperando');
reset role;
select test.afirmar(
  (select plazo_no_ampliado_en is not null and plazo_no_ampliado_por = pg_temp.id('recursos_humanos_rrh')
          and plazo_no_ampliado_motivo like 'La entrega al cliente%'
     from public.codigo_etapas where id = pg_temp.id('e1'))
  and pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e1'), 'ABIERTO') = 0
  and pg_temp.avisos('supervisor_mtz', 'Plazo sin ampliar:%') = 1,
  'queda anotado con su motivo, se cierra el pendiente y el área recibe el aviso');
select test.debe_fallar($q$update public.codigo_etapas set plazo_no_ampliado_motivo = 'x' where id = current_setting('prueba.e1')::uuid$q$,
  'el motivo va de 5 a 500 letras', 'ck_codigo_etapas_plazo_no_ampliado');

-- La mueve otra vez fuera: vuelve a esperar la decisión; Recursos Humanos amplía y se cierra solo.
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.guardar_actividad_cronograma(pg_temp.id('a3'), null, 'Prueba de carga', pg_temp.dia(12), pg_temp.dia(15), null);
reset role;
select test.afirmar(pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e1'), 'ABIERTO') = 1,
  'movida otra vez fuera del plazo, vuelve a esperar a Recursos Humanos');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select public.guardar_etapa_codigo(pg_temp.id('e1'), null, 'Habilitado del chasis', pg_temp.id('mtz'), pg_temp.dia(2), pg_temp.dia(15),
  'La prueba de carga necesita tres días más.');
reset role;
select test.afirmar(pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e1'), 'ABIERTO') = 0
    and pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e1'), 'CERRADO') = 2
    and not public.etapa_tiene_actividades_fuera_del_plazo(pg_temp.id('e1')),
  'Recursos Humanos amplía el plazo: ya nada queda fuera y el pendiente se cierra solo');

-- ============================================ 7b. Ampliar no confirma; lo provisional no mueve la entrega
select set_config('prueba.otro', 'CHK585_OTRO_1_26/31', true);
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select set_config('prueba.e4', public.guardar_etapa_de_area(null, current_setting('prueba.otro'), null, pg_temp.id('mtz'),
  'Habilitado', pg_temp.dia(2), pg_temp.dia(5))::text, true);
reset role;
select pg_temp.como('supervisor_acb');
set local role authenticated;
select set_config('prueba.e5', public.guardar_etapa_de_area(null, current_setting('prueba.otro'), null, pg_temp.id('acb'),
  'Pintura', pg_temp.dia(6), pg_temp.dia(9))::text, true);
reset role;
select test.afirmar(not exists (select 1 from public.codigo_termino_calculado(current_setting('prueba.otro'))),
  'lo que el área armó por confirmar no cuenta en el término del código: no mueve la entrega');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select count(*) from public.ampliar_plazo_de_etapa(pg_temp.id('e4'), null, 2, 'Llegó tarde la plancha', pg_temp.dia(5), true);
reset role;
select test.afirmar(
  (select bool_and(por_confirmar and de_area and confirmada_en is null) from public.codigo_etapas
    where id in (pg_temp.id('e4'), pg_temp.id('e5')))
  and (select fin_plan > pg_temp.dia(5) from public.codigo_etapas where id = pg_temp.id('e4'))
  and (select inicio_plan > pg_temp.dia(6) from public.codigo_etapas where id = pg_temp.id('e5')),
  'ampliar la de Maestranza la alarga y corre la de Acabados, y las dos siguen del área y por confirmar');
select test.afirmar(pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e4'), 'ABIERTO') = 1
    and pg_temp.pendientes('ETAPA_DEL_AREA_ARMADA_POR_RRHH', pg_temp.id('e5'), 'ABIERTO') = 1
    and pg_temp.avisos('supervisor_acb', 'Etapa confirmada:%') = 0,
  'sus pendientes siguen abiertos y nadie recibe «Etapa confirmada»');
select test.afirmar(not exists (select 1 from public.codigo_termino_calculado(current_setting('prueba.otro'))),
  'ampliada y corrida, siguen sin contar en el término');
-- Recursos Humanos confirma la de Maestranza: desde ahí cuenta, y el supervisor ya no la corrige.
-- Lo que Recursos Humanos ve en la pantalla, leído antes (la tabla no la lee directo).
select set_config('prueba.e4_ini', inicio_plan::text, true), set_config('prueba.e4_fin', fin_plan::text, true)
  from public.codigo_etapas where id = pg_temp.id('e4');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select public.guardar_etapa_codigo(pg_temp.id('e4'), null, 'Habilitado', pg_temp.id('mtz'),
  current_setting('prueba.e4_ini')::date, current_setting('prueba.e4_fin')::date, null);
reset role;
select test.afirmar(
  (select termino from public.codigo_termino_calculado(current_setting('prueba.otro')))
    = (select fin_plan from public.codigo_etapas where id = pg_temp.id('e4')),
  'confirmada, cuenta en el término del código; la que sigue por confirmar, no');
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_de_area(pg_temp.id('e4'), null, null, null, 'Habilitado', pg_temp.dia(2), pg_temp.dia(20))$q$,
  'confirmada por Recursos Humanos, el supervisor ya no mueve su fecha', 'la corrige Recursos Humanos');
reset role;
select test.debe_fallar($q$update public.codigo_etapas set de_area = true where id = current_setting('prueba.e4')::uuid$q$,
  'la etapa confirmada no vuelve a manos del área', 'no vuelve a quedar en manos del área');
-- Recursos Humanos no toca la etapa que el área agregó antes de esto (del área, sin estar por confirmar).
select pg_temp.como('recursos_humanos_rrh');
select test.afirmar(
  public.puede_tocar_etapa((select jsonb_populate_record(null::public.codigo_etapas,
     to_jsonb(e) || '{"por_confirmar": true}'::jsonb) from public.codigo_etapas e where e.id = pg_temp.id('e5')))
  and not public.puede_tocar_etapa((select jsonb_populate_record(null::public.codigo_etapas,
     to_jsonb(e) || '{"por_confirmar": false}'::jsonb) from public.codigo_etapas e where e.id = pg_temp.id('e5'))),
  'Recursos Humanos toca la etapa del área por confirmar, no la que el área agregó antes y es suya');

-- ============================================ 7c. Ampliar la etapa de antes corre entera la actividad fuera del plazo
-- Acabados guarda en su etapa por confirmar una actividad que se pasa del plazo
-- (regla 10) y otra que cabe. Recursos Humanos amplía la de Maestranza, que va
-- antes: la vista previa no cuenta lo provisional, la actividad de fuera se
-- corre entera (sigue fuera y su pendiente sigue abierto) y la de dentro sigue dentro.
select set_config('prueba.e5_ini', inicio_plan::text, true), set_config('prueba.e5_fin', fin_plan::text, true)
  from public.codigo_etapas where id = pg_temp.id('e5');
select pg_temp.como('supervisor_acb');
set local role authenticated;
select set_config('prueba.a_fuera', public.guardar_actividad_cronograma(null, pg_temp.id('e5'), 'Fondeo largo',
  current_setting('prueba.e5_ini')::date, current_setting('prueba.e5_fin')::date + 6, null)::text, true);
select set_config('prueba.a_dentro', public.guardar_actividad_cronograma(null, pg_temp.id('e5'), 'Lijado',
  current_setting('prueba.e5_ini')::date, current_setting('prueba.e5_ini')::date, null)::text, true);
reset role;
select test.afirmar(pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e5'), 'ABIERTO') = 1,
  'la actividad que se pasa del plazo de Acabados entra y le deja el pendiente a Recursos Humanos');
select set_config('prueba.af_ini', inicio_plan::text, true), set_config('prueba.af_fin', fin_plan::text, true)
  from public.codigo_etapas where id = pg_temp.id('a_fuera');
select set_config('prueba.e4_fin', fin_plan::text, true) from public.codigo_etapas where id = pg_temp.id('e4');
-- La vista previa: el código termina donde termina lo confirmado, no donde termina lo provisional.
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select set_config('prueba.previa_fin', fin_despues::text, true), set_config('prueba.previa_antes', fin_antes::text, true)
  from public.ampliar_plazo_de_etapa(pg_temp.id('e4'), null, 2, null, current_setting('prueba.e4_fin')::date, false)
 where como = 'CODIGO';
reset role;
select test.afirmar(
  current_setting('prueba.previa_antes')::date = current_setting('prueba.e4_fin')::date
  and current_setting('prueba.previa_fin')::date = public.sumar_dias_habiles(current_setting('prueba.e4_fin')::date, 2),
  'la vista previa de ampliar cuenta el término sin lo por confirmar, como el tablero y el aviso de la entrega');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select count(*) from public.ampliar_plazo_de_etapa(pg_temp.id('e4'), null, 2, 'Falta una plancha', current_setting('prueba.e4_fin')::date, true);
reset role;
select set_config('prueba.n', public.dias_habiles_entre(current_setting('prueba.e4_fin')::date, fin_plan)::text, true)
  from public.codigo_etapas where id = pg_temp.id('e4');
select test.afirmar(
  (select a.fin_plan = greatest(public.sumar_dias_habiles(current_setting('prueba.af_fin')::date, current_setting('prueba.n')::int), a.inicio_plan)
          and a.inicio_plan = public.sumar_dias_habiles(public.sumar_dias_habiles(current_setting('prueba.af_ini')::date, 0), current_setting('prueba.n')::int)
          and a.fin_plan > p.fin_plan
     from public.codigo_etapas a join public.codigo_etapas p on p.id = a.padre_id
    where a.id = pg_temp.id('a_fuera')),
  'la actividad que estaba fuera del plazo se corre entera, sin recortarla: sigue fuera');
select test.afirmar(
  pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e5'), 'ABIERTO') = 1
  and public.etapa_tiene_actividades_fuera_del_plazo(pg_temp.id('e5'))
  and (select a.fin_plan <= p.fin_plan and a.inicio_plan >= p.inicio_plan
         from public.codigo_etapas a join public.codigo_etapas p on p.id = a.padre_id where a.id = pg_temp.id('a_dentro')),
  'su pendiente sigue abierto para que Recursos Humanos decida, y la que cabía sigue dentro');
select test.afirmar(
  (select termino from public.codigo_termino_calculado(current_setting('prueba.otro')))
    = (select fin_plan from public.codigo_etapas where id = pg_temp.id('e4')),
  'después de ampliar, el término sigue sin contar la etapa por confirmar de Acabados');
-- El disparador nuevo: confirmada la de Acabados, cuenta en el término y, como
-- pasa la entrega al cliente, a Gerencia le llega el aviso; por confirmar, no.
select set_config('prueba.e5_ini', inicio_plan::text, true), set_config('prueba.e5_fin', fin_plan::text, true)
  from public.codigo_etapas where id = pg_temp.id('e5');
update public.ordenes_trabajo set fecha_entrega_comprometida = (select fin_plan from public.codigo_etapas where id = pg_temp.id('e4'))
 where id = pg_temp.id('ot_otro');
set constraints all immediate;
set constraints all deferred;
create or replace function pg_temp.avisos_entrega() returns integer language sql as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = current_setting('prueba.gerente_ger')::uuid
     and n.titulo like 'El código ' || current_setting('prueba.otro') || ' %entrega prometida%';
$$;
select test.afirmar(pg_temp.avisos_entrega() = 0 and current_setting('prueba.e5_fin')::date
    > (select fecha_entrega_comprometida from public.ordenes_trabajo where id = pg_temp.id('ot_otro')),
  'la etapa por confirmar de Acabados termina después de la entrega y nadie recibe el aviso todavía');
select pg_temp.como('recursos_humanos_rrh');
set local role authenticated;
select public.guardar_etapa_codigo(pg_temp.id('e5'), null, 'Pintura', pg_temp.id('acb'),
  current_setting('prueba.e5_ini')::date, current_setting('prueba.e5_fin')::date, null);
reset role;
set constraints all immediate;
select test.afirmar(
  (select termino from public.codigo_termino_calculado(current_setting('prueba.otro'))) = current_setting('prueba.e5_fin')::date
  and pg_temp.pendientes('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', pg_temp.id('e5'), 'ABIERTO') = 1,
  'confirmada la de Acabados, cuenta en el término; confirmarla no decide el plazo de su actividad');
select test.afirmar(pg_temp.avisos_entrega() = 1,
  'al confirmarla, el código pasa la entrega y a Gerencia le llega el aviso (el disparador de la confirmación)');
set constraints all deferred;

-- ============================================ 8. Con «Frena», como antes
-- Sin sesión, como la migración: la regla la cambia quien administra el sistema.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
select public.cambiar_regla_entre_areas('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'FRENA', null, 'Check 585: vuelve a frenar.');
select public.cambiar_regla_entre_areas('PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'FRENA', null, 'Check 585: vuelve a frenar.');
select pg_temp.como('supervisor_acb');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('acb'), 'Pintura', pg_temp.dia(11), pg_temp.dia(14))$q$,
  'con «Frena» el supervisor no arma la etapa de su área', 'las arma Recursos Humanos');
reset role;
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_actividad_cronograma(null, pg_temp.id('e1'), 'Se pasa', pg_temp.dia(14), pg_temp.dia(17), null)$q$,
  'con «Frena» la actividad fuera del plazo no se guarda', 'pide a Recursos Humanos que amplíe');
reset role;

select 'ok · 585 el área arma su etapa por confirmar y su cronograma fuera del plazo' as resultado;
rollback;
