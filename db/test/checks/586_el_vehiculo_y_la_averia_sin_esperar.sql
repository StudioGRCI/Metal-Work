-- El vehículo y la avería sin esperar a otra área (migración 20261229500000,
-- entrega 5C del plan «áreas conectadas pero independientes»): reglas 14 y 35
-- de «Entre áreas», en «Avisa».
--   1. Regla 14: Requerimientos registra a fabricación el vehículo que llega sin
--      código interno ni OT, con su placa o su chasis: queda «OT por enlazar» y
--      a Administración le queda el pendiente. No sale ni va al arenado así, y la
--      placa de un vehículo con OT en el taller entra por su código.
--   2. Administración carga la OT de una unidad con esa placa: el ingreso se
--      enlaza solo, se cierra el pendiente y Requerimientos recibe el aviso.
--   3. Si no calza solo, Administración lo enlaza desde Vehículos con el código;
--      Requerimientos no. Un reintento devuelve lo mismo. Lo enlazado no vuelve.
--   4. El ingreso anulado cierra su pendiente.
--   5. Regla 35: quien reporta una avería de un equipo que no está en el padrón
--      lo escribe, con su área: queda «por confirmar» y a Mantenimiento le queda
--      el pendiente. Mantenimiento no lo atiende ni lo cierra sin confirmarlo.
--   6. Mantenimiento confirma el equipo del padrón: el reporte pasa a ese equipo,
--      el equipo se para si la avería detiene el trabajo, se cierra el pendiente
--      y se le avisa a quien reportó. Una vez; Ventas no lo hace.
--   7. El reporte anulado cierra su pendiente; el reporte de siete datos sigue.
--   8. Con las reglas en «Frena», todo vuelve a lo de antes.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

-- Storage como en Supabase: la foto del ingreso pasa por su política.
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ:req', 'ADMINISTRACION:ADM:adm', 'MANTENIMIENTO:MNT:mnt', 'GERENTE:GER:ger',
                           'VENDEDOR:VTA:vta', 'OPERARIO:MTZ:ope'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 3) || '.586@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 586', split_part(v, ':', 3) || '.586@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 3), v_id::text, true);
  end loop;
  perform set_config('prueba.mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.prd', (select id::text from public.areas where codigo = 'PRD'), true);
  -- Los responsables de Maestranza y Producción, para el aviso del área: la
  -- cuenta de Supervisión del área si ya hay una (una por área), o una nueva.
  foreach v in array array['MTZ:jmtz', 'PRD:jprd'] loop
    select u.id into v_id from public.usuarios u join public.roles r on r.id = u.rol_id
     where r.codigo = 'SUPERVISOR' and u.activo and u.area_id = (select id from public.areas where codigo = split_part(v, ':', 1))
     limit 1;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (id, email) values (v_id, split_part(v, ':', 2) || '.586@prueba.local');
      insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
      select v_id, 'SUPERVISOR', 'Check 586', split_part(v, ':', 2) || '.586@prueba.local', r.id,
             (select id from public.areas where codigo = split_part(v, ':', 1))
        from public.roles r where r.codigo = 'SUPERVISOR';
    end if;
    update public.areas set jefe_id = v_id where codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
    v_id := null;
  end loop;
  -- Un vehículo con su código y su OT en el taller: su placa no entra «por enlazar».
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999586011', 'CLIENTE DE PRUEBA 586 S.A.C.') returning id into v_id;
  perform set_config('prueba.cliente', v_id::text, true);
  insert into public.unidades (codigo_interno, tipo_vehiculo, placa, cliente_id)
  values ('CHK586_CON_OT_1_26/39', 'VOLQUETE', 'CHK587', v_id);
  insert into public.ordenes_trabajo (cliente_id, unidad_id, abierta_en_taller, sede_id, descripcion, fecha_entrega_comprometida)
  select v_id, u.id, true, (select id from public.sedes order by creado_en limit 1), 'Check 586 · con OT', current_date + 400
    from public.unidades u where u.codigo_interno = 'CHK586_CON_OT_1_26/39';
  -- El padrón de Mantenimiento: uno en uso y uno de baja.
  insert into public.equipos (codigo, descripcion, categoria_id, area_id, ubicacion, estado)
  select v.codigo, v.descripcion, c.id, (select id from public.areas where codigo = 'MTZ'), 'Patio', 'OPERATIVO'
    from (values ('AM-04-81', 'Compresora de prueba 586'), ('AM-04-82', 'Amoladora de prueba 586'),
                 ('AM-04-83', 'Esmeril de prueba 586')) v(codigo, descripcion)
   cross join public.equipo_categorias c where c.prefijo = 'AM-04';
  update public.equipos set activo = false, baja_motivo = 'Se quemó el motor, no tiene arreglo.' where codigo = 'AM-04-83';
  foreach v in array array['AM-04-81', 'AM-04-82', 'AM-04-83'] loop
    perform set_config('prueba.' || replace(lower(v), '-', '_'), (select id::text from public.equipos where codigo = v), true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.sin_sesion() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.pendientes(p_regla text, p_tipo text, p_documento uuid, p_estado text) returns integer language sql as $$
  select count(*)::integer from public.pendientes_entre_areas
   where regla_codigo = p_regla and documento_tipo = p_tipo and documento_id = p_documento and estado = p_estado;
$$;
-- La foto del ingreso, en la carpeta de Requerimientos.
create or replace function pg_temp.foto(p_registro text) returns jsonb language plpgsql as $$
declare v_ruta text := current_setting('prueba.req') || '/' || current_setting('prueba.' || p_registro) || '/ingreso/'
                       || gen_random_uuid() || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fotos-vehiculos', v_ruta, current_setting('prueba.req'), '{"mimetype": "image/jpeg", "size": 150000}');
  return jsonb_build_array(v_ruta);
end $$;
-- Requerimientos registra a fabricación, con placa o chasis y sin código.
create or replace function pg_temp.entra_por_enlazar(p_reg text, p_placa text, p_chasis text) returns void language plpgsql as $$
begin
  perform set_config('prueba.' || p_reg, gen_random_uuid()::text, true);
  perform public.registrar_ingreso_vehiculo(pg_temp.id(p_reg), p_placa, p_chasis, null, 'Volquete para su tolva',
    'TRANSPORTES PRUEBA 586 S.A.C.', 'FABRICACION', null, 'Llega antes de que carguen su OT', pg_temp.foto(p_reg), null);
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- El pendiente le queda al área que da el paso, no a quien solo consulta.
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where (rp.permiso_codigo = 'ordenes.crear' and r.codigo not in ('ADMINISTRACION', 'ADMIN'))
                  or (rp.permiso_codigo = 'averias.atender' and r.codigo not in ('MANTENIMIENTO', 'ADMIN'))),
  'el enlace le queda a Administración y el equipo a Mantenimiento: Gerencia consulta y no los ve en su «Te toca»');

-- ============================================ 1. El vehículo entra «OT por enlazar»
select pg_temp.como('req');
set local role authenticated;
select pg_temp.entra_por_enlazar('v1', 'chk-586', null);
select test.afirmar(
  (select ot_por_enlazar and orden_id is null and codigo_interno is null and unidad_id is null and placa = 'CHK586'
     from public.registro_vehiculos where id = pg_temp.id('v1')),
  'entra a fabricación con su placa, sin código ni OT: «OT por enlazar»');
select test.debe_fallar($q$select public.registrar_salida_al_arenado(pg_temp.id('v1'), null, 'Al arenado', '[]'::jsonb)$q$,
  'por enlazar no sale al arenado', 'OT por enlazar');
select test.debe_fallar($q$select pg_temp.entra_por_enlazar('v1b', 'CHK586', null)$q$,
  'la misma placa no entra dos veces', 'ya está en la planta');
select test.debe_fallar($q$select pg_temp.entra_por_enlazar('v1c', 'CHK587', null)$q$,
  'la placa de un vehículo con OT en el taller entra por su código', 'elígelo en «Código interno»');
select test.debe_fallar($q$select public.registrar_ingreso_vehiculo(gen_random_uuid(), null, null, null, 'Volquete', '', 'FABRICACION', null, 'Sin nada', '[]'::jsonb, null)$q$,
  'sin placa ni chasis no entra por enlazar', 'Elige el código interno');
reset role;
-- Lo que le falta para salir es interno: lo lee la lista de Vehículos.
select test.afirmar(public.vehiculo_lo_que_falta_para_salir(pg_temp.id('v1'), true) like '%OT por enlazar%Administración%',
  'lo que le falta para salir dice que Administración enlaza su OT');
select test.afirmar(pg_temp.pendientes('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', pg_temp.id('v1'), 'ABIERTO') = 1,
  'a Administración le queda el pendiente');

-- Quién ve el pendiente: Administración y Gerencia sí; Ventas no.
do $$
declare v_adm int; v_ger int; v_vta int;
begin
  perform pg_temp.como('adm');
  set local role authenticated;
  select count(*) into v_adm from public.pendientes_entre_areas where documento_id = pg_temp.id('v1');
  reset role;
  perform pg_temp.como('ger');
  set local role authenticated;
  select count(*) into v_ger from public.pendientes_entre_areas where documento_id = pg_temp.id('v1');
  reset role;
  perform pg_temp.como('vta');
  set local role authenticated;
  select count(*) into v_vta from public.pendientes_entre_areas where documento_id = pg_temp.id('v1');
  reset role;
  perform test.afirmar(v_adm = 1 and v_ger = 1 and v_vta = 0, format('Administración %s, Gerencia %s, Ventas %s', v_adm, v_ger, v_vta));
end $$;

-- ============================================ 2. Administración carga la OT y se enlaza solo
-- La OT nace en las funciones de Administración, que corren por encima del RLS;
-- aquí, por debajo y con su sesión, como ellas.
select pg_temp.como('adm');
insert into public.unidades (codigo_interno, tipo_vehiculo, placa, cliente_id)
values ('CHK586_AUTO_1_26/40', 'VOLQUETE', 'CHK586', pg_temp.id('cliente'));
insert into public.ordenes_trabajo (cliente_id, unidad_id, sede_id, descripcion, fecha_entrega_comprometida)
select pg_temp.id('cliente'), u.id, (select id from public.sedes order by creado_en limit 1), 'Check 586 · auto', current_date + 400
  from public.unidades u where u.codigo_interno = 'CHK586_AUTO_1_26/40';
select test.afirmar(
  (select not r.ot_por_enlazar and r.codigo_interno = 'CHK586_AUTO_1_26/40' and r.orden_id = o.id and r.unidad_id = o.unidad_id
          and r.enlazado_en is not null and r.enlazado_por = pg_temp.id('adm')
     from public.registro_vehiculos r join public.ordenes_trabajo o on o.descripcion = 'Check 586 · auto'
    where r.id = pg_temp.id('v1')),
  'al cargar la OT de la unidad con esa placa, el ingreso queda con su código y su OT');
select test.afirmar(pg_temp.pendientes('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', pg_temp.id('v1'), 'CERRADO') = 1
                    and pg_temp.pendientes('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', pg_temp.id('v1'), 'ABIERTO') = 0,
  'y su pendiente se cerró solo');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('req') and origen_id = pg_temp.id('v1')
                                                      and titulo = 'OT enlazada: vehículo de placa CHK586'),
  'Requerimientos recibe el aviso');
select test.afirmar(public.vehiculo_lo_que_falta_para_salir(pg_temp.id('v1'), true) not like '%por enlazar%',
  'y ya sale como los demás, con su avance y Tesorería');
select test.debe_fallar($q$update public.registro_vehiculos set ot_por_enlazar = true, orden_id = null, enlazado_en = null, enlazado_por = null where id = pg_temp.id('v1')$q$,
  'lo enlazado no vuelve a «por enlazar»', 'una sola vez');

-- ============================================ 3. Administración lo enlaza desde Vehículos
select pg_temp.como('req');
set local role authenticated;
select pg_temp.entra_por_enlazar('v2', null, 'chs586xyz');
reset role;
select pg_temp.como('adm');
insert into public.unidades (codigo_interno, tipo_vehiculo, cliente_id)
values ('CHK586_MANUAL_1_26/41', 'VOLQUETE', pg_temp.id('cliente')), ('CHK586_SIN_OT_1_26/42', 'VOLQUETE', pg_temp.id('cliente'));
-- Otra unidad con su OT, pero con otro chasis: es otro vehículo.
insert into public.unidades (codigo_interno, tipo_vehiculo, numero_chasis, cliente_id)
values ('CHK586_OTRO_1_26/46', 'VOLQUETE', 'CHS586OTRO', pg_temp.id('cliente'));
insert into public.ordenes_trabajo (cliente_id, unidad_id, sede_id, descripcion, fecha_entrega_comprometida)
select pg_temp.id('cliente'), u.id, (select id from public.sedes order by creado_en limit 1), 'Check 586 · ' || u.codigo_interno, current_date + 400
  from public.unidades u where u.codigo_interno in ('CHK586_MANUAL_1_26/41', 'CHK586_OTRO_1_26/46');
select test.afirmar((select ot_por_enlazar from public.registro_vehiculos where id = pg_temp.id('v2')),
  'sin placa ni chasis en la unidad, no se adivina: sigue por enlazar');

select pg_temp.como('req');
set local role authenticated;
select test.debe_fallar($q$select * from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v2'), 'CHK586_MANUAL_1_26/41')$q$,
  'Requerimientos no lo enlaza', 'lo enlaza Administración');
select test.debe_fallar($q$select * from public.vehiculos_codigos_para_enlazar()$q$,
  'ni lee los códigos para enlazar', 'lo enlaza Administración');
reset role;

select pg_temp.como('adm');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 from public.vehiculos_codigos_para_enlazar() c where c.codigo_interno = 'CHK586_MANUAL_1_26/41' and c.orden_numero is not null)
  and not exists (select 1 from public.vehiculos_codigos_para_enlazar() c where c.codigo_interno = 'CHK586_SIN_OT_1_26/42'),
  'Administración ve los códigos con su OT, y no el que no la tiene');
select test.debe_fallar($q$select * from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v2'), 'CHK586_SIN_OT_1_26/42')$q$,
  'el código sin OT no se enlaza', 'no tiene una OT de fabricación en el taller');
select test.debe_fallar($q$select * from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v2'), 'CHK586_AUTO_1_26/40')$q$,
  'ni el de un vehículo que ya está en la planta', 'ya está en la planta');
select test.debe_fallar($q$select * from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v2'), 'CHK586_OTRO_1_26/46')$q$,
  'ni el de una unidad con otro chasis: es otro vehículo', 'no es la suya');
do $$
declare r record; r2 record;
begin
  select * into r from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v2'), 'chk586 manual 1 26/41');
  perform test.afirmar(r.codigo_interno = 'CHK586_MANUAL_1_26/41' and r.orden_numero is not null,
    format('Administración lo enlaza con el código (%s, OT %s)', r.codigo_interno, r.orden_numero));
  select * into r2 from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v2'), 'CHK586_MANUAL_1_26/41');
  perform test.afirmar(r2.orden_numero = r.orden_numero, 'el reintento devuelve lo mismo');
end $$;
reset role;
select test.afirmar(pg_temp.pendientes('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', pg_temp.id('v2'), 'CERRADO') = 1,
  'y el pendiente se cerró');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('req') and origen_id = pg_temp.id('v2')
                                                      and titulo = 'OT enlazada: vehículo de chasis CHS586XYZ'),
  'con su aviso a Requerimientos');

-- ============================================ 3b. Solo con la OT que sigue en el taller
-- (lo vieron los auditores de la 5C): el vehículo que vuelve con la placa de una
-- OT ya entregada no se enlaza con ella, ni sola ni a mano; la unidad con una OT
-- de mantenimiento abierta va por esa; y la unidad con OT pero sin código entra
-- por enlazar y se enlaza cuando Administración le da su código.
select pg_temp.como('adm');
insert into public.unidades (codigo_interno, tipo_vehiculo, placa, cliente_id)
values ('CHK586_VIEJA_1_26/43', 'VOLQUETE', 'CHK589', pg_temp.id('cliente')),
       ('CHK586_MANT_1_26/44', 'VOLQUETE', null, pg_temp.id('cliente')),
       (null, 'VOLQUETE', 'CHK590', pg_temp.id('cliente'));
insert into public.ordenes_trabajo (cliente_id, unidad_id, sede_id, descripcion, fecha_entrega_comprometida)
select pg_temp.id('cliente'), u.id, (select id from public.sedes order by creado_en limit 1), 'Check 586 · ' || coalesce(u.codigo_interno, u.placa), current_date + 400
  from public.unidades u where u.codigo_interno in ('CHK586_VIEJA_1_26/43', 'CHK586_MANT_1_26/44') or u.placa = 'CHK590';
insert into public.ordenes_trabajo (cliente_id, unidad_id, sede_id, descripcion, fecha_entrega_comprometida, tipo_trabajo)
select pg_temp.id('cliente'), u.id, (select id from public.sedes order by creado_en limit 1), 'Check 586 · mantenimiento', current_date + 400, 'MANTENIMIENTO'
  from public.unidades u where u.codigo_interno = 'CHK586_MANT_1_26/44';
-- La OT vieja ya se entregó (solo la fecha y el estado, sin pasar por sus disparadores).
set local session_replication_role = replica;
update public.ordenes_trabajo set estado = 'ENTREGADA' where descripcion = 'Check 586 · CHK586_VIEJA_1_26/43';
set local session_replication_role = origin;

select pg_temp.como('req');
set local role authenticated;
select pg_temp.entra_por_enlazar('v5', 'CHK589', null);
select pg_temp.entra_por_enlazar('v6', null, 'chs586mant');
select pg_temp.entra_por_enlazar('v7', 'CHK590', null);
select test.afirmar(
  (select count(*) = 3 from public.registro_vehiculos where id in (pg_temp.id('v5'), pg_temp.id('v6'), pg_temp.id('v7')) and ot_por_enlazar),
  'la placa de una OT entregada y la de una unidad con OT pero sin código entran por enlazar');
select test.debe_fallar($q$select pg_temp.entra_por_enlazar('v8', 'CHK587', null)$q$,
  'la de una unidad con código y OT en el taller sigue pidiendo su código', 'CHK586_CON_OT_1_26/39');
reset role;

select pg_temp.como('adm');
update public.unidades set numero_chasis = 'CHS589VIEJA' where codigo_interno = 'CHK586_VIEJA_1_26/43';
select test.afirmar((select ot_por_enlazar from public.registro_vehiculos where id = pg_temp.id('v5')),
  'con la OT entregada no se enlaza solo, aunque la unidad cambie');
update public.unidades set numero_chasis = 'CHS586MANT' where codigo_interno = 'CHK586_MANT_1_26/44';
select test.afirmar((select ot_por_enlazar from public.registro_vehiculos where id = pg_temp.id('v6')),
  'con una OT de mantenimiento abierta tampoco');
set local role authenticated;
select test.afirmar(
  not exists (select 1 from public.vehiculos_codigos_para_enlazar() c
               where c.codigo_interno in ('CHK586_VIEJA_1_26/43', 'CHK586_MANT_1_26/44')),
  'la lista para enlazar no ofrece la OT entregada ni la unidad que va por su mantenimiento');
select test.debe_fallar($q$select * from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v5'), 'CHK586_VIEJA_1_26/43')$q$,
  'ni se enlaza a mano con la OT entregada', 'no tiene una OT de fabricación en el taller');
select test.debe_fallar($q$select * from public.enlazar_vehiculo_con_su_ot(pg_temp.id('v6'), 'CHK586_MANT_1_26/44')$q$,
  'ni con la unidad que va por su OT de mantenimiento', 'motivo Mantenimiento');
reset role;
update public.unidades set codigo_interno = 'CHK586_SINCOD_1_26/45' where placa = 'CHK590';
select test.afirmar(
  (select not r.ot_por_enlazar and r.codigo_interno = 'CHK586_SINCOD_1_26/45' and r.enlazado_por = pg_temp.id('adm')
     from public.registro_vehiculos r where r.id = pg_temp.id('v7')),
  'la unidad sin código: al darle Administración su código, el ingreso se enlaza solo');
select test.afirmar(
  (select tgtype & 16 = 16 and array_length(tgattr::int2[], 1) = 1
     from pg_trigger where tgname = 'trg_ot_enlaza_el_vehiculo_que_espera'),
  'el disparador de la OT corre al actualizar solo su unidad, no su estado');

-- ============================================ 4. El ingreso anulado cierra su pendiente
select pg_temp.como('req');
set local role authenticated;
select pg_temp.entra_por_enlazar('v3', 'CHK588', null);
select public.anular_registro_vehiculo(pg_temp.id('v3'), 'Se registró la placa equivocada.');
reset role;
select test.afirmar(pg_temp.pendientes('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', pg_temp.id('v3'), 'CERRADO') = 1
                    and pg_temp.pendientes('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', pg_temp.id('v3'), 'ABIERTO') = 0,
  'el ingreso anulado cierra su pendiente');

-- ============================================ 5. La avería con el equipo por confirmar
select pg_temp.como('ope');
set local role authenticated;
do $$
declare r record;
begin
  perform set_config('prueba.av1', gen_random_uuid()::text, true);
  select * into r from public.averias_reportar(pg_temp.id('av1'), null, 'AVERIA', true, false,
    'Se apaga sola a los cinco minutos de prenderla.', '[]'::jsonb, '  Compresora   del patio ', pg_temp.id('mtz'));
  perform test.afirmar(r.numero_averia like 'AV-%' and r.codigo_equipo is null and not r.equipo_parado,
    format('entra con su número (%s), sin código de equipo y sin parar nada', r.numero_averia));
  perform set_config('prueba.numero1', r.numero_averia, true);
  perform test.afirmar(
    (select count(*) = 1 from public.averias_visibles(pg_temp.id('av1')) v
      where v.equipo_id is null and v.equipo_descripcion = 'Compresora del patio' and v.area_id = pg_temp.id('mtz')),
    'quien reporta lo ve con el equipo como lo escribió y el área que eligió');
end $$;
select test.debe_fallar($q$select * from public.averias_reportar(gen_random_uuid(), null, 'AVERIA', false, false, 'Hace un ruido raro al girar.', '[]'::jsonb, 'Co', pg_temp.id('mtz'))$q$,
  'el equipo escrito pide al menos 3 letras', '3 a 200');
select test.debe_fallar($q$select * from public.averias_reportar(gen_random_uuid(), null, 'AVERIA', false, false, 'Hace un ruido raro al girar.', '[]'::jsonb, 'Compresora', null)$q$,
  'y el área donde está', 'Elige el área');
reset role;
select test.afirmar(
  (select equipo_id is null and equipo_por_confirmar = 'Compresora del patio' and area_id = pg_temp.id('mtz') and not paro_el_equipo
     from public.averias where id = pg_temp.id('av1')),
  'el reporte guarda el equipo escrito, por confirmar');
select test.afirmar(pg_temp.pendientes('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', pg_temp.id('av1'), 'ABIERTO') = 1,
  'a Mantenimiento le queda el pendiente');
select test.afirmar((select count(*) = 0 from public.equipos where descripcion ilike '%compresora del patio%'),
  'y el padrón sigue limpio');

do $$
declare v_mnt int; v_vta int;
begin
  perform pg_temp.como('mnt');
  set local role authenticated;
  select count(*) into v_mnt from public.pendientes_entre_areas where documento_id = pg_temp.id('av1');
  reset role;
  perform pg_temp.como('vta');
  set local role authenticated;
  select count(*) into v_vta from public.pendientes_entre_areas where documento_id = pg_temp.id('av1');
  reset role;
  perform test.afirmar(v_mnt = 1 and v_vta = 0, format('Mantenimiento ve el pendiente (%s) y Ventas no (%s)', v_mnt, v_vta));
end $$;

select pg_temp.como('mnt');
set local role authenticated;
select test.debe_fallar($q$select public.averias_atender(pg_temp.id('av1'), 'Revisé el presostato y está pegado.')$q$,
  'Mantenimiento no lo atiende sin confirmar el equipo', 'confirma qué equipo es');
select test.debe_fallar($q$select public.averias_cerrar(pg_temp.id('av1'), 'Se cambió el presostato completo.', 2)$q$,
  'ni lo cierra', 'confirma qué equipo es');
select test.debe_fallar($q$select * from public.averias_confirmar_equipo(pg_temp.id('av1'), pg_temp.id('am_04_83'))$q$,
  'no lo confirma con un equipo de baja', 'dado de baja');
reset role;
select pg_temp.como('vta');
set local role authenticated;
select test.debe_fallar($q$select * from public.averias_confirmar_equipo(pg_temp.id('av1'), pg_temp.id('am_04_81'))$q$,
  'Ventas no confirma el equipo');
reset role;

-- ============================================ 6. Mantenimiento confirma el equipo
select pg_temp.como('mnt');
set local role authenticated;
do $$
declare r record;
begin
  select * into r from public.averias_confirmar_equipo(pg_temp.id('av1'), pg_temp.id('am_04_81'));
  perform test.afirmar(r.codigo_equipo = 'AM-04-81' and r.equipo_parado,
    format('Mantenimiento confirma que es el %s y, como detiene el trabajo, queda parado', r.codigo_equipo));
end $$;
select test.debe_fallar($q$select * from public.averias_confirmar_equipo(pg_temp.id('av1'), pg_temp.id('am_04_82'))$q$,
  'una sola vez', 'ya está confirmado');
select public.averias_atender(pg_temp.id('av1'), 'Revisé el presostato y está pegado.');
reset role;
select test.afirmar(
  (select a.equipo_id = pg_temp.id('am_04_81') and a.equipo_por_confirmar = 'Compresora del patio'
          and a.equipo_confirmado_por = pg_temp.id('mnt') and a.paro_el_equipo and a.equipo_estado_antes = 'OPERATIVO'
          and a.estado = 'EN_ATENCION'
     from public.averias a where a.id = pg_temp.id('av1')),
  'el reporte queda con el equipo del padrón, lo que se escribió y quién lo confirmó; ya se atiende');
select test.afirmar(
  (select estado = 'PARADO' and estado_nota like 'Avería ' || current_setting('prueba.numero1') || ':%'
     from public.equipos where id = pg_temp.id('am_04_81')),
  'el equipo quedó parado con el número del reporte');
select test.afirmar(pg_temp.pendientes('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', pg_temp.id('av1'), 'CERRADO') = 1
                    and pg_temp.pendientes('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', pg_temp.id('av1'), 'ABIERTO') = 0,
  'el pendiente se cerró');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('ope') and origen_id = pg_temp.id('av1')
                                                      and titulo like 'Equipo confirmado en la avería %: AM-04-81'),
  'y quien reportó recibe el aviso');
select test.debe_fallar($q$update public.averias set equipo_por_confirmar = 'Otra cosa' where id = pg_temp.id('av1')$q$,
  'lo que escribió quien reportó no cambia');

-- ============================================ 6b. El equipo es de otra área que la elegida
-- El reporte pasa al área del equipo: su responsable recibe el aviso, y el del
-- área elegida, que ya no lo ve, lo da por leído.
select pg_temp.como('ope');
set local role authenticated;
do $$
begin
  perform set_config('prueba.av3', gen_random_uuid()::text, true);
  perform public.averias_reportar(pg_temp.id('av3'), null, 'AVERIA', false, false,
    'Chispea al prenderla y huele a quemado.', '[]'::jsonb, 'Amoladora grande', pg_temp.id('prd'));
end $$;
reset role;
select test.afirmar(
  (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('jprd') and origen_id = pg_temp.id('av3') and leida_en is null),
  'el responsable del área elegida recibe el aviso del reporte');
select pg_temp.como('mnt');
set local role authenticated;
select * from public.averias_confirmar_equipo(pg_temp.id('av3'), pg_temp.id('am_04_82'));
reset role;
select test.afirmar(
  (select area_id = pg_temp.id('mtz') from public.averias where id = pg_temp.id('av3'))
  and (select count(*) = 1 from public.notificaciones where usuario_id = pg_temp.id('jmtz') and origen_id = pg_temp.id('av3')
                                                      and titulo like '%(en tu área)')
  and (select count(*) = 0 from public.notificaciones where usuario_id = pg_temp.id('jprd') and origen_id = pg_temp.id('av3') and leida_en is null),
  'al confirmar, el reporte pasa a Maestranza, su responsable recibe el aviso y el de Producción lo da por leído');

-- ============================================ 7. Anulado cierra; el reporte de siete datos sigue
select pg_temp.como('ope');
set local role authenticated;
do $$
begin
  perform set_config('prueba.av2', gen_random_uuid()::text, true);
  perform public.averias_reportar(pg_temp.id('av2'), null, 'POSIBLE_AVERIA', false, false,
    'Le sale aceite por la manguera.', '[]'::jsonb, 'Gata hidráulica', pg_temp.id('mtz'));
  perform set_config('prueba.av3', gen_random_uuid()::text, true);
  perform public.averias_reportar(pg_temp.id('av3'), pg_temp.id('am_04_82'), 'POSIBLE_AVERIA', false, false,
    'El disco vibra más de lo normal.', '[]'::jsonb);
end $$;
reset role;
select test.afirmar((select equipo_id = pg_temp.id('am_04_82') and equipo_por_confirmar is null from public.averias where id = pg_temp.id('av3')),
  'el reporte de siete datos, el de la pantalla de antes, entra igual con su equipo');
select test.afirmar(pg_temp.pendientes('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', pg_temp.id('av3'), 'ABIERTO') = 0,
  'y no deja pendiente');
select pg_temp.como('mnt');
set local role authenticated;
select public.averias_anular(pg_temp.id('av2'), 'Se reportó dos veces la misma gata.');
reset role;
select test.afirmar(pg_temp.pendientes('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', pg_temp.id('av2'), 'CERRADO') = 1,
  'el reporte anulado cierra su pendiente');

-- ============================================ 8. Con «Frena», como antes
-- Sin sesión, como la migración: la regla la cambia quien administra el sistema.
select pg_temp.sin_sesion();
select public.cambiar_regla_entre_areas('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'FRENA', null, 'Check 586: vuelve a frenar.');
select public.cambiar_regla_entre_areas('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'FRENA', null, 'Check 586: vuelve a frenar.');
select pg_temp.como('req');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.entra_por_enlazar('v4', 'CHK589', null)$q$,
  'con «Frena» el vehículo sin código no entra a fabricación', 'Elige el código interno del vehículo');
reset role;
select pg_temp.como('ope');
set local role authenticated;
select test.debe_fallar($q$select * from public.averias_reportar(gen_random_uuid(), null, 'AVERIA', false, false, 'Hace un ruido raro al girar.', '[]'::jsonb, 'Compresora', pg_temp.id('mtz'))$q$,
  'con «Frena» el equipo que no está en el padrón no se reporta', 'Elige el equipo de la lista');
reset role;

rollback;
