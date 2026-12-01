-- El RQ de las áreas pasa primero por Requerimientos, como un pedido
-- (migración 20261201100000, decisión de DKS del 2026-12-01).
--
--   1. El RQ que registra la supervisión del área (o el colaborador de Diseño)
--      nace como PEDIDO y le avisa a Requerimientos, no a Almacén. El que
--      registra Requerimientos y el RQA de Administración siguen como antes.
--   2. Mientras es un pedido, Almacén no revisa el stock ni saca nada del
--      kardex por él, y Logística no lo compra.
--   3. Solo Requerimientos valida: ni el supervisor, ni Almacén, ni Logística.
--   4. Requerimientos corrige el pedido (también el material) y a quien lo pidió
--      le llega qué le cambiaron.
--   5. Validado pasa a Almacén con quién, cuándo y su nota; a Almacén le llega
--      «por revisar» y a quien lo pidió, «validado». El mismo envío repetido
--      devuelve lo de antes; con otra nota, «la primera vez». No vuelve a ser
--      pedido y quién lo validó no se cambia. Validado, quien lo pidió solo
--      baja la cantidad: no la sube ni cambia el material sin Requerimientos.
--   6. Requerimientos rechaza un pedido anulándolo con su motivo: a quien lo
--      pidió le llega el motivo, y nada a Almacén ni a Logística. Si lo anula
--      quien lo pidió, le llega a Requerimientos.
--   7. El recorrido dice que lo tiene Requerimientos y, validado, quién lo hizo;
--      el avance lo pone antes de la revisión del stock.
--
-- Cada paso con el puesto que lo hace —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000520', 'PRUEBAS 520 S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid;
begin
  -- Una sola supervisión activa por área: la que ya hubiera se aparta mientras dura la prueba.
  set local session_replication_role = replica;
  update public.usuarios u set activo = false
   where u.activo and u.rol_id = (select id from public.roles where codigo = 'SUPERVISOR')
     and u.area_id in (select id from public.areas where codigo in ('PRD'));
  -- Los avisos se cuentan por persona: las cuentas de Requerimientos, Almacén y
  -- Logística que ya hubiera también se apartan, para contar solo las de la prueba.
  update public.usuarios u set activo = false
   where u.activo and u.rol_id in (select id from public.roles where codigo in ('REQUERIMIENTOS', 'ALMACENERO', 'COMPRADOR'));
  set local session_replication_role = origin;
  foreach v in array array['SUPERVISOR:PRD:sup', 'REQUERIMIENTOS:REQ:req', 'ALMACENERO:ALM:alm', 'COMPRADOR:LOG:log',
                           'DISENO_COLABORADOR:DIS:dis', 'ADMINISTRACION:ADM:adm'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 3) || '.520@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 520', split_part(v, ':', 3) || '.520@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 3), v_id::text, true);
  end loop;
  perform set_config('prueba.area_prd', (select id::text from public.areas where codigo = 'PRD'), true);
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.area_rrh', (select id::text from public.areas where codigo = 'RRH'), true);
  foreach v in array array['rq1', 'rq2', 'rq3', 'rq4', 'rq5', 'rq6', 'rq7', 'c1', 'c2', 'c3', 's1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values
    ('CHK520-DIS', 'Disco de corte del check 520',
     (select id from public.categorias_material where almacen = 'CONSUMIBLES' and activo order by codigo limit 1),
     (select id from public.unidades_medida where codigo = 'UND')),
    ('CHK520-BRO', 'Broca del check 520',
     (select id from public.categorias_material where almacen = 'CONSUMIBLES' and activo order by codigo limit 1),
     (select id from public.unidades_medida where codigo = 'UND'));
  perform set_config('prueba.dis_mat', (select id::text from public.materiales where codigo = 'CHK520-DIS'), true);
  perform set_config('prueba.bro_mat', (select id::text from public.materiales where codigo = 'CHK520-BRO'), true);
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
create or replace function pg_temp.lineas(p_cantidad numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.dis_mat'), 'cantidad', p_cantidad));
$$;
-- Cuántos avisos de ese título le llegaron a esa persona por ese RQ.
create or replace function pg_temp.avisos(p_quien text, p_rq text, p_titulo text) returns bigint
language sql security definer set search_path to 'public' as $$
  select count(*) from public.notificaciones n
   where n.usuario_id = current_setting('prueba.' || p_quien)::uuid
     and n.origen_id = current_setting('prueba.' || p_rq)::uuid and n.titulo like p_titulo;
$$;
grant execute on function pg_temp.como(text), pg_temp.id(text), pg_temp.lineas(numeric), pg_temp.avisos(text, text, text) to authenticated;

-- ======================================== 1. Quién registra un pedido
select pg_temp.como('sup');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq1'), 'OPERACION', pg_temp.id('area_prd'), 'CHK520-U1',
  'Discos para el armado de la unidad de prueba 520', null, pg_temp.lineas(4));
select public.emitir_requerimiento(pg_temp.id('rq2'), 'OPERACION', pg_temp.id('area_prd'), 'CHK520-U1',
  'Discos que se rechazan en la prueba 520', null, pg_temp.lineas(2));
select public.emitir_requerimiento(pg_temp.id('rq3'), 'OPERACION', pg_temp.id('area_prd'), 'CHK520-U1',
  'Discos que el supervisor anula en la prueba 520', null, pg_temp.lineas(1));
reset role;
select test.afirmar((select count(*) = 3 and bool_and(estado = 'PEDIDO' and validado_en is null)
                       from public.requerimientos where id in (pg_temp.id('rq1'), pg_temp.id('rq2'), pg_temp.id('rq3'))),
                    '1. el RQ del supervisor nace como pedido para Requerimientos');
select test.afirmar(pg_temp.avisos('req', 'rq1', 'Pedido por validar: %') = 1
                    and pg_temp.avisos('alm', 'rq1', '%') = 0 and pg_temp.avisos('log', 'rq1', '%') = 0,
                    '1. le avisa a Requerimientos, y ni a Almacén ni a Logística');

select pg_temp.como('dis');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq4'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK520-U2',
  'Brocas que pide Diseño para la unidad de prueba 520', null, pg_temp.lineas(1));
reset role;
select test.afirmar((select estado = 'PEDIDO' from public.requerimientos where id = pg_temp.id('rq4')),
                    '1. el del colaborador de Diseño también es un pedido');

select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq5'), 'OPERACION', pg_temp.id('area_prd'), 'CHK520-U1',
  'Discos que registra Requerimientos en la prueba 520', null, pg_temp.lineas(1));
reset role;
select test.afirmar((select estado = 'POR_ATENDER' and validado_en is null from public.requerimientos where id = pg_temp.id('rq5'))
                    and pg_temp.avisos('alm', 'rq5', 'Requerimiento por revisar: %') = 1,
                    '1. el que registra Requerimientos sigue directo a Almacén');

select pg_temp.como('adm');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq6'), 'ADMINISTRACION', pg_temp.id('area_rrh'), 'OFICINA',
  'Útiles de oficina de la prueba 520', null, pg_temp.lineas(1));
reset role;
select test.afirmar((select estado = 'POR_ATENDER' from public.requerimientos where id = pg_temp.id('rq6')),
                    '1. el RQA de Administración no pasa por Requerimientos');

-- ======================================== 2. Mientras es pedido, nadie lo atiende
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar(format($q$select public.rq_revisar_stock(%L, '[{"item": 1, "en_stock": 0}]', null)$q$, pg_temp.id('rq1')),
                        '2. Almacén no revisa el stock de un pedido');
select test.debe_fallar(format($q$select public.rq_marcar_listo_en_almacen(%L, null)$q$, pg_temp.id('rq1')),
                        '2. ni lo deja listo');
select public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.id('dis_mat'), 10, 'INGRESO_GENERAL', 'ENSAYO 520', 1, 'PEN');
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('evidencias-almacen', current_setting('prueba.alm') || '/' || current_setting('prueba.s1') || '.jpg',
        current_setting('prueba.alm'), '{"mimetype":"image/jpeg","size":100}'::jsonb);
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar(format($q$select public.registrar_salida_material(%L, %L, 1, null, 'CHK520-U1', 'Salida del check 520',
                                  'Persona de prueba', %L, (select id from public.requerimiento_lineas where requerimiento_id = %L and item = 1))$q$,
                               pg_temp.id('s1'), pg_temp.id('dis_mat'), current_setting('prueba.alm') || '/' || current_setting('prueba.s1') || '.jpg',
                               pg_temp.id('rq1')),
                        '2. ni saca nada del kardex por él', 'todavía es un pedido');
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, null)$q$, pg_temp.id('rq1')),
                        '3. Almacén no valida el pedido', 'Requerimientos');
reset role;
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar(format($q$select public.rq_marcar_en_atencion(%L, null)$q$, pg_temp.id('rq1')),
                        '2. Logística no lo toma para comprar');
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, null)$q$, pg_temp.id('rq1')),
                        '3. Logística no lo valida', 'Requerimientos');
reset role;

-- ======================================== 3. Solo Requerimientos valida
select pg_temp.como('sup');
set local role authenticated;
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, null)$q$, pg_temp.id('rq1')),
                        '3. el supervisor no valida su propio pedido', 'Requerimientos');
reset role;
select pg_temp.como('dis');
set local role authenticated;
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, null)$q$, pg_temp.id('rq4')),
                        '3. el colaborador de Diseño, que registra RQ, tampoco valida', 'Requerimientos');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.validar_requerimiento(uuid, text)', 'execute'),
                    '3. quien no entró no puede ni llamarla');

-- ======================================== 4. Requerimientos corrige el pedido
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', current_setting('prueba.rq1') || '/' || current_setting('prueba.c1') || '.pdf', current_setting('prueba.req'),
        '{"mimetype": "application/pdf", "size": 1000}');
select pg_temp.como('req');
set local role authenticated;
select public.corregir_requerimiento(pg_temp.id('c1'), pg_temp.id('rq1'), 'El área pidió de más: bastan tres, y son brocas',
  current_setting('prueba.rq1') || '/' || current_setting('prueba.c1') || '.pdf', 'justificante-520.pdf',
  jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('item', 1, 'cantidad', 3, 'material_id', current_setting('prueba.bro_mat')))));
reset role;
select test.afirmar((select cantidad = 3 and material_id = pg_temp.id('bro_mat') from public.requerimiento_lineas
                      where requerimiento_id = pg_temp.id('rq1') and item = 1)
                    and (select estado = 'PEDIDO' from public.requerimientos where id = pg_temp.id('rq1')),
                    '4. Requerimientos corrigió la cantidad y el material del pedido, que sigue siendo pedido');
select test.afirmar(pg_temp.avisos('sup', 'rq1', 'Requerimientos corrigió tu pedido: %') = 1
                    and pg_temp.avisos('alm', 'rq1', '%') = 0 and pg_temp.avisos('log', 'rq1', '%') = 0,
                    '4. a quien lo pidió le llega qué le cambiaron; a Almacén y Logística, nada');

-- ======================================== 5. Validar
select pg_temp.como('req');
set local role authenticated;
select public.validar_requerimiento(pg_temp.id('rq1'), 'Va con brocas: el área confirmó por teléfono');
-- El mismo envío repetido (la respuesta se perdió) devuelve lo de antes.
select public.validar_requerimiento(pg_temp.id('rq1'), 'Va con brocas: el área confirmó por teléfono');
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, 'Otra nota')$q$, pg_temp.id('rq1')),
                        '5. con otra nota ya no es el mismo envío', 'la primera vez');
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, null)$q$, pg_temp.id('rq5')),
                        '5. el que no es pedido no se valida', 'no es un pedido');
reset role;
select test.afirmar((select estado = 'POR_ATENDER' and validado_por = pg_temp.id('req') and validado_en is not null
                            and nota_validacion = 'Va con brocas: el área confirmó por teléfono'
                       from public.requerimientos where id = pg_temp.id('rq1')),
                    '5. validado: pasa a Almacén con quién, cuándo y su nota');
select test.afirmar(pg_temp.avisos('alm', 'rq1', 'Requerimiento por revisar: %') = 1
                    and pg_temp.avisos('sup', 'rq1', 'Pedido validado: %') = 1,
                    '5. a Almacén le llega por revisar y a quien lo pidió, que se validó');
select test.debe_fallar(format($q$update public.requerimientos set estado = 'PEDIDO' where id = %L$q$, pg_temp.id('rq1')),
                        '5. no vuelve a ser pedido', 'no vuelve a ser un pedido');
select test.debe_fallar(format($q$update public.requerimientos set validado_por = %L where id = %L$q$, pg_temp.id('sup'), pg_temp.id('rq1')),
                        '5. quién lo validó no se cambia', 'queda como evidencia');
select test.debe_fallar(format($q$update public.requerimientos set estado = 'POR_ATENDER' where id = %L$q$, pg_temp.id('rq2')),
                        '5. un pedido no pasa a Almacén sin la validación', 'cuando Requerimientos lo valida');
select test.debe_fallar(format($q$update public.requerimientos set estado = 'SIN_STOCK' where id = %L$q$, pg_temp.id('rq2')),
                        '5. ni salta a compra', 'primero lo valida Requerimientos');

-- Validado, quien lo pidió no le saca la vuelta a Requerimientos corrigiéndolo:
-- ni sube la cantidad ni cambia el material; bajarla, sí (auditoría del 2026-12-01).
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', current_setting('prueba.rq1') || '/' || current_setting('prueba.c2') || '.pdf', current_setting('prueba.sup'),
        '{"mimetype": "application/pdf", "size": 1000}');
select pg_temp.como('sup');
set local role authenticated;
select test.debe_fallar(format($q$select public.corregir_requerimiento(gen_random_uuid(), %L, 'Al final hacen falta más brocas', null, null,
                                  '{"lineas": [{"item": 1, "cantidad": 900}]}')$q$, pg_temp.id('rq1')),
                        '5. validado, quien lo pidió no sube la cantidad', 'solo puede bajar');
select test.debe_fallar(format($q$select public.corregir_requerimiento(gen_random_uuid(), %L, 'Mejor discos que brocas, al final', null, null,
                                  jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('item', 1, 'material_id', %L))))$q$,
                               pg_temp.id('rq1'), pg_temp.id('dis_mat')),
                        '5. ni cambia el material', 'ya no cambia');
select public.corregir_requerimiento(pg_temp.id('c2'), pg_temp.id('rq1'), 'Con dos brocas alcanza para el trabajo',
  current_setting('prueba.rq1') || '/' || current_setting('prueba.c2') || '.pdf', 'justificante-520-b.pdf',
  '{"lineas": [{"item": 1, "cantidad": 2}]}');
reset role;
select test.afirmar((select cantidad = 2 and material_id = pg_temp.id('bro_mat') from public.requerimiento_lineas
                      where requerimiento_id = pg_temp.id('rq1') and item = 1),
                    '5. bajar la cantidad sí puede: queda en 2, con la broca');
select pg_temp.como('sup');
set local role authenticated;
select test.debe_fallar(format($q$select public.corregir_requerimiento(gen_random_uuid(), %L, 'Las brocas van para otra unidad', null, null,
                                  '{"codigo_interno": "CHK520-OTRA"}')$q$, pg_temp.id('rq1')),
                        '5. ni lo pasa a otra unidad', 'el código interno ya no cambia');
reset role;
-- Requerimientos sí sigue corrigiendo lo que validó: es suyo. (El aviso del
-- paso 4 se corre un minuto atrás: dentro del check todo lleva el mismo now(),
-- y el aviso repetido en el mismo instante no sale dos veces.)
update public.notificaciones set creado_en = now() - interval '1 minute'
 where origen_id = pg_temp.id('rq1') and titulo like 'Requerimientos corrigió tu pedido: %';
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', current_setting('prueba.rq1') || '/' || current_setting('prueba.c3') || '.pdf', current_setting('prueba.req'),
        '{"mimetype": "application/pdf", "size": 1000}');
select pg_temp.como('req');
set local role authenticated;
select public.corregir_requerimiento(pg_temp.id('c3'), pg_temp.id('rq1'), 'El área confirmó que son cuatro brocas',
  current_setting('prueba.rq1') || '/' || current_setting('prueba.c3') || '.pdf', 'justificante-520-c.pdf',
  '{"lineas": [{"item": 1, "cantidad": 4}]}');
reset role;
select test.afirmar((select cantidad = 4 from public.requerimiento_lineas where requerimiento_id = pg_temp.id('rq1') and item = 1),
                    '5. Requerimientos sí sube la cantidad de lo que validó');
select test.afirmar(exists (select 1 from public.notificaciones n
                             where n.usuario_id = pg_temp.id('sup') and n.origen_id = pg_temp.id('rq1')
                               and n.titulo like 'Requerimientos corrigió tu pedido: %' and n.cuerpo = 'El área confirmó que son cuatro brocas'),
                    '5. y a quien lo pidió le llega lo que le cambió');

-- Validado, Almacén ya lo revisa como a cualquiera.
select test.metrado_autorizado();
select pg_temp.como('alm');
set local role authenticated;
select public.rq_revisar_stock(pg_temp.id('rq1'), '[{"item": 1, "en_stock": 0}]', null);
reset role;
select test.afirmar((select estado = 'SIN_STOCK' from public.requerimientos where id = pg_temp.id('rq1')),
                    '5. validado, Almacén revisa el stock y sigue el circuito de siempre');

-- ======================================== 6. Rechazar
select pg_temp.como('req');
set local role authenticated;
select public.anular_requerimiento(pg_temp.id('rq2'), 'No procede: el área ya tiene discos separados en su código');
reset role;
select test.afirmar((select estado = 'ANULADO' and anulado_por = pg_temp.id('req') and numero is not null
                       from public.requerimientos where id = pg_temp.id('rq2')),
                    '6. Requerimientos rechaza el pedido: queda anulado con su número y su motivo, sin borrarse');
select test.afirmar(pg_temp.avisos('sup', 'rq2', 'Pedido rechazado: %') = 1
                    and pg_temp.avisos('alm', 'rq2', '%') = 0 and pg_temp.avisos('log', 'rq2', '%') = 0,
                    '6. a quien lo pidió le llega el motivo; a Almacén y Logística, nada');
select test.debe_fallar(format($q$select public.validar_requerimiento(%L, null)$q$, pg_temp.id('rq2')),
                        '6. rechazado ya no se valida', 'se anuló');
-- El mismo envío repetido devuelve lo de antes; otro motivo, o quien no lo anuló, no:
-- el motivo escrito no quedaría y la pantalla diría «rechazado» sin que llegue.
select pg_temp.como('req');
set local role authenticated;
select test.afirmar(public.anular_requerimiento(pg_temp.id('rq2'), 'No procede: el área ya tiene discos separados en su código') = pg_temp.id('rq2'),
                    '6. el mismo rechazo repetido devuelve lo de antes');
select test.debe_fallar(format($q$select public.anular_requerimiento(%L, 'Otro motivo para el mismo pedido')$q$, pg_temp.id('rq2')),
                        '6. con otro motivo ya no es el mismo envío', 'ya estaba anulado');
reset role;

select pg_temp.como('sup');
set local role authenticated;
select public.anular_requerimiento(pg_temp.id('rq3'), 'Se pidió dos veces en la prueba 520');
reset role;
select test.afirmar(pg_temp.avisos('req', 'rq3', 'Pedido anulado: %') = 1 and pg_temp.avisos('alm', 'rq3', '%') = 0,
                    '6. si lo anula quien lo pidió, le llega a Requerimientos y no a Almacén');
select pg_temp.como('req');
set local role authenticated;
select test.debe_fallar(format($q$select public.anular_requerimiento(%L, 'No procede, lo rechaza Requerimientos')$q$, pg_temp.id('rq3')),
                        '6. rechazar el que ya anuló quien lo pidió no da «listo»', 'ya estaba anulado');
reset role;

-- ======================================== 7. Recorrido y avance
select pg_temp.como('sup');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.recorrido_de_requerimientos(array[pg_temp.id('rq4')]) r
                      where r.situacion = 'AHORA' and r.paso = 'VALIDACION' and r.puesto = 'Requerimientos' and r.espera = 'VALIDACION'),
                    '7. el pedido lo tiene Requerimientos');
reset role;
select pg_temp.como('req');
set local role authenticated;
select test.afirmar((select count(*) = 1 from public.recorrido_de_requerimientos(array[pg_temp.id('rq4')]) r
                      where r.situacion = 'PENDIENTE' and r.paso = 'REVISION_STOCK'),
                    '7. y después le toca a Almacén');
select test.afirmar((select count(*) = 1 from public.recorrido_de_requerimientos(array[pg_temp.id('rq1')]) r
                      where r.situacion = 'HECHO' and r.paso = 'VALIDACION' and r.en is not null and r.puesto is not null),
                    '7. validado, el recorrido dice quién lo validó y cuándo');
select test.afirmar((select etapa = 'PEDIDO' and porcentaje = 5 from public.avance_de_requerimientos(array[pg_temp.id('rq4')])),
                    '7. el avance pone el pedido antes de la revisión del stock');
reset role;

select 'OK 520 el RQ pasa primero por Requerimientos' as resultado;
rollback;
