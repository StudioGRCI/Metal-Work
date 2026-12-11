-- El préstamo entre códigos con su reposición por RQ (migración 20261212150000).
-- Almacén saca para un código lo que está separado para otro: queda el préstamo,
-- el costo cae en quien lo usó, lo del dueño no se cuenta dos veces, y cuando el
-- RQ de reposición queda listo en almacén el préstamo se cierra. Cada paso con
-- el rol que lo hace —nunca ADMIN— y `set local role authenticated`. Termina en
-- rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000563', 'PRUEBAS PRESTAMO S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'GERENTE:GER', 'SUPERVISOR:MTZ', 'DISENO_COLABORADOR:DIS'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.563@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 563', lower(replace(v, ':', '.')) || '.563@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  foreach v in array array['rqa', 'rqd', 'rqr', 'rqr2', 'rqr3', 'rqotro', 'sal1', 'sal2', 'sal3', 'sal4'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  select 'evidencias-almacen', current_setting('prueba.almacenero') || '/' || current_setting('prueba.' || s) || '.jpg',
         current_setting('prueba.almacenero'), '{"mimetype":"image/jpeg","size":100}'::jsonb
    from unnest(array['sal1', 'sal2', 'sal3', 'sal4']) s;

  perform set_config('request.jwt.claim.sub', '', true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values
    ('CHK563-DIS', 'Disco de corte (prueba 563)',
     (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' order by codigo limit 1),
     (select id from public.unidades_medida where codigo = 'UND')),
    ('CHK563-FAR', 'Faro LED (prueba 563)',
     (select id from public.categorias_material where activo and almacen = 'ACCESORIOS' order by codigo limit 1),
     (select id from public.unidades_medida where codigo = 'UND'));
  perform set_config('prueba.dis', (select id::text from public.materiales where codigo = 'CHK563-DIS'), true);
  perform set_config('prueba.far', (select id::text from public.materiales where codigo = 'CHK563-FAR'), true);
  -- 10 discos libres; 1 faro libre y 2 que entraron para CHK563-C.
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, codigo_interno)
  values
    (gen_random_uuid(), 'INGRESO', current_setting('prueba.dis')::uuid, 10, 'INGRESO_GENERAL', 'GR 563-1', current_setting('prueba.almacenero')::uuid, null),
    (gen_random_uuid(), 'INGRESO', current_setting('prueba.far')::uuid, 1, 'INGRESO_GENERAL', 'GR 563-2', current_setting('prueba.almacenero')::uuid, null),
    (gen_random_uuid(), 'INGRESO', current_setting('prueba.far')::uuid, 2, 'INGRESO_GENERAL', 'GR 563-3', current_setting('prueba.almacenero')::uuid, 'CHK563-C');
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.emitir(p_rq text, p_codigo text, p_material text, p_cantidad numeric) returns uuid language sql as $$
  select public.emitir_requerimiento(current_setting('prueba.' || p_rq)::uuid, 'OPERACION', current_setting('prueba.area_mtz')::uuid,
    p_codigo, 'Material de la prueba 563', null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.' || p_material), 'cantidad', p_cantidad)));
$$;
create or replace function pg_temp.insumo(p_rq text) returns uuid language sql as $$
  select id from public.requerimiento_lineas where requerimiento_id = current_setting('prueba.' || p_rq)::uuid and item = 1;
$$;
create or replace function pg_temp.foto(p_salida text) returns text language sql as $$
  select current_setting('prueba.almacenero') || '/' || current_setting('prueba.' || p_salida) || '.jpg';
$$;
create or replace function pg_temp.stock(p_material text) returns table (existencia numeric, separado numeric, libre numeric, por_codigo jsonb)
language sql as $$
  select s.existencia, s.separado, s.libre, s.por_codigo
    from public.stock_libre_en_almacen(array[current_setting('prueba.' || p_material)::uuid]) s;
$$;
create or replace function pg_temp.de(p_material text, p_codigo text) returns numeric language sql as $$
  select coalesce(sum((c->>'cantidad')::numeric), 0)
    from pg_temp.stock(p_material) s, jsonb_array_elements(s.por_codigo) c where c->>'codigo' = p_codigo;
$$;
-- El préstamo de los discos a CHK563-B: 5 discos, 3 de ellos de CHK563-A.
create or replace function pg_temp.prestar_discos(p_duenos jsonb, p_motivo text) returns uuid language sql as $$
  select public.registrar_prestamo_entre_codigos(current_setting('prueba.sal1')::uuid, current_setting('prueba.dis')::uuid, 5,
    null, 'chk563-b', 'Salida urgente para CHK563-B', 'Soldador MTZ', pg_temp.foto('sal1'), null, p_duenos, p_motivo);
$$;

-- ============================================ 1. Lo separado: 8 discos de CHK563-A, 2 libres
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.emitir('rqa', 'CHK563-A', 'dis', 8);
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(current_setting('prueba.rqa')::uuid, '[{"item": 1, "en_stock": 8}]', null);
select test.afirmar((select existencia = 10 and separado = 8 and libre = 2 from pg_temp.stock('dis')),
  'De 10 discos, 8 son de CHK563-A y 2 están libres');
reset role;

-- ============================================ 2. Quién no presta
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo')$$,
  'Gerencia ve los préstamos pero no presta', 'almacen.prestar');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo')$$,
  'Supervisión no presta', 'almacen.prestar');
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo')$$,
  'Requerimientos no presta: registra la reposición', 'almacen.prestar');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.registrar_prestamo_entre_codigos(uuid,uuid,numeric,uuid,text,text,text,text,uuid,jsonb,text)', 'execute')
                    and not has_function_privilege('authenticated', 'public.salida_de_material_interna(uuid,uuid,numeric,uuid,text,text,text,text,uuid,numeric)', 'execute'),
  'anon no presta, y la salida interna no se llama por la API');

-- ============================================ 3. Almacén presta lo que falta, ni más ni menos
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 2}]', 'Lo necesita la unidad hoy mismo')$$,
  'Se presta lo que falta: 5 menos los 2 libres son 3, no 2', 'tiene que ser lo que falta: 3');
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 3}]', 'corto')$$,
  'El préstamo lleva su motivo', 'Cuenta por qué se presta');
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "PLANTA", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo')$$,
  'De PLANTA no se presta: no hay unidad a la que reponerle', 'no se presta');
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-X", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo')$$,
  'De un código sin nada separado no se presta', 'tiene separado 0');
select test.afirmar((select count(*) from public.movimientos_materiales where id = current_setting('prueba.sal1')::uuid) = 0,
  'Lo rechazado no deja ni la salida');
select pg_temp.prestar_discos('[{"codigo": "chk563-a", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo para salir');
select test.afirmar((select count(*) = 1 and bool_and(estado = 'PENDIENTE' and codigo_dueno = 'CHK563-A' and codigo_destino = 'CHK563-B'
                                                   and cantidad = 3 and not de_accesorios
                                                   and lineas = jsonb_build_array(jsonb_build_object('linea', pg_temp.insumo('rqa'), 'cantidad', 3)))
                       from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal1')::uuid),
  'Queda el préstamo: 3 discos de CHK563-A a CHK563-B, tomados de su RQ');
select test.afirmar((select codigo_interno = 'CHK563-B' and cantidad = 5 from public.movimientos_materiales where id = current_setting('prueba.sal1')::uuid),
  'La salida va al código que los usó: el costo cae en CHK563-B');
select test.afirmar((select existencia = 5 and separado = 5 and libre = 0 from pg_temp.stock('dis')),
  'Lo prestado no se cuenta dos veces: a CHK563-A le quedan 5 separados de los 5 que hay');
select test.afirmar((select count(*) = 1 and sum(cantidad) = 3 from public.prestamos_abiertos(array[current_setting('prueba.dis')::uuid])),
  'A CHK563-A le deben 3');
-- El mismo envío otra vez: no duplica. Con otro motivo, ya no es el mismo.
select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 3}]', 'Lo necesita la unidad hoy mismo para salir');
select test.afirmar((select count(*) from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal1')::uuid) = 1,
  'El reintento del mismo préstamo no lo duplica');
select test.debe_fallar($$select pg_temp.prestar_discos('[{"codigo": "CHK563-A", "cantidad": 3}]', 'Otro motivo distinto al primero')$$,
  'Con otros datos dice que ya quedó', 'la primera vez que lo enviaste');
reset role;

select test.afirmar((select count(*) from public.notificaciones n join public.usuarios u on u.id = n.usuario_id
                      where n.origen_tabla = 'prestamos_entre_codigos' and u.correo in ('requerimientos.req.563@prueba.local', 'gerente.ger.563@prueba.local')) = 2,
  'Les llega el aviso a Requerimientos y a Gerencia');

-- ============================================ 4. Quién ve los préstamos
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select count(*) from public.prestamos_entre_codigos) = 1, 'Gerencia ve el préstamo');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.afirmar((select count(*) from public.prestamos_entre_codigos) = 0, 'Supervisión no lee la tabla');
select test.afirmar((select count(*) from public.prestamos_abiertos(array[current_setting('prueba.dis')::uuid])) = 1,
  'Supervisión, que ve el stock, ve cuánto le deben a cada código');
reset role;
select pg_temp.como('diseno_colaborador');
set local role authenticated;
select test.afirmar((select count(*) from public.prestamos_entre_codigos) = 0, 'El colaborador de Diseño no ve los préstamos');
reset role;

-- ============================================ 5. Requerimientos registra la reposición
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar(format($$select public.registrar_rq_de_reposicion('%s', '%s', '%s', 'Reposición de lo prestado a CHK563-B', null)$$,
    (select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal1')::uuid),
    current_setting('prueba.rqr'), current_setting('prueba.area_mtz')),
  'Almacén no registra la reposición', 'requerimientos.validar');
reset role;
do $$
declare v text;
begin
  perform set_config('prueba.prestamo1', (select id::text from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal1')::uuid), true);
end $$;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar(format($$select public.registrar_rq_de_reposicion('%s', '%s', '%s', 'Reposición de lo prestado a CHK563-B', null)$$,
    current_setting('prueba.prestamo1'), current_setting('prueba.rqr'), current_setting('prueba.area_mtz')),
  'Gerencia no registra la reposición', 'requerimientos.validar');
select test.debe_fallar(format($$select public.enlazar_rq_de_reposicion('%s', '%s')$$, current_setting('prueba.prestamo1'), current_setting('prueba.rqa')),
  'Gerencia no enlaza', 'requerimientos.validar');
select test.debe_fallar(format($$select public.anular_prestamo_entre_codigos('%s', 'Gerencia intenta anularlo sin permiso')$$, current_setting('prueba.prestamo1')),
  'Gerencia no anula un préstamo', 'almacen.prestar');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar(format($$select public.registrar_rq_de_reposicion('%s', '%s', '%s', 'Reposición de lo prestado a CHK563-B', null)$$,
    current_setting('prueba.prestamo1'), current_setting('prueba.rqr'), current_setting('prueba.area_mtz')),
  'Supervisión no registra la reposición', 'requerimientos.validar');
select test.debe_fallar(format($$select public.enlazar_rq_de_reposicion('%s', '%s')$$, current_setting('prueba.prestamo1'), current_setting('prueba.rqa')),
  'Supervisión no enlaza', 'requerimientos.validar');
select test.debe_fallar(format($$select public.anular_prestamo_entre_codigos('%s', 'Supervisión intenta anularlo sin permiso')$$, current_setting('prueba.prestamo1')),
  'Supervisión no anula un préstamo', 'almacen.prestar');
reset role;
select pg_temp.como('requerimientos');
set local role authenticated;
-- El RQ del que se prestó no lo repone: el préstamo quedaría «repuesto» sin
-- que llegue nada.
select test.debe_fallar(format($$select public.enlazar_rq_de_reposicion('%s', '%s')$$, current_setting('prueba.prestamo1'), current_setting('prueba.rqa')),
  'El RQ del que se prestó no es su reposición', 'es del que se prestó');
-- Un RQ de otro código no repone.
select pg_temp.emitir('rqotro', 'CHK563-B', 'dis', 3);
select test.debe_fallar(format($$select public.enlazar_rq_de_reposicion('%s', '%s')$$,
    (select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal1')::uuid), current_setting('prueba.rqotro')),
  'La reposición va con el código dueño', 'la reposición va con el código dueño');
select public.registrar_rq_de_reposicion((select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal1')::uuid),
  current_setting('prueba.rqr')::uuid, current_setting('prueba.area_mtz')::uuid, 'Reposición de lo prestado a CHK563-B', null);
select test.afirmar((select p.estado = 'REPOSICION_PEDIDA' and r.codigo_interno = 'CHK563-A'
                            and (select count(*) = 1 and bool_and(l.cantidad = 3 and l.material_id = current_setting('prueba.dis')::uuid)
                                   from public.requerimiento_lineas l where l.requerimiento_id = r.id)
                       from public.prestamos_entre_codigos p join public.requerimientos r on r.id = p.requerimiento_reposicion_id
                      where p.movimiento_id = current_setting('prueba.sal1')::uuid),
  'El RQ de reposición es de CHK563-A, pide los 3 discos y queda enlazado');
-- El mismo envío otra vez no duplica; con otra justificación, ya quedó el primero.
select public.registrar_rq_de_reposicion(current_setting('prueba.prestamo1')::uuid,
  current_setting('prueba.rqr')::uuid, current_setting('prueba.area_mtz')::uuid, 'Reposición de lo prestado a CHK563-B', null);
select test.afirmar((select count(*) from public.requerimientos where id = current_setting('prueba.rqr')::uuid) = 1,
  'El reintento del mismo RQ de reposición no lo duplica');
select test.debe_fallar(format($$select public.registrar_rq_de_reposicion('%s', '%s', '%s', 'Otra justificación distinta a la primera', null)$$,
    current_setting('prueba.prestamo1'), current_setting('prueba.rqr'), current_setting('prueba.area_mtz')),
  'Con otra justificación dice que ya quedó', 'la primera vez');
reset role;
-- Mientras repone, el RQ no se corrige: ni su código, ni la cantidad, ni otra línea.
select test.debe_fallar($$update public.requerimientos set codigo_interno = 'CHK563-B' where id = current_setting('prueba.rqr')::uuid$$,
  'El RQ de reposición no cambia de código', 'no se corrige');
-- Las líneas se miran al final de la transacción: aquí se adelanta.
select test.debe_fallar($$select set_config('metalwork.corrigiendo', 'requerimiento', true);
                          update public.requerimiento_lineas set cantidad = 4 where requerimiento_id = current_setting('prueba.rqr')::uuid;
                          set constraints all immediate$$,
  'El RQ de reposición no cambia la cantidad', 'no se corrige');
select test.debe_fallar($$select set_config('metalwork.corrigiendo', 'requerimiento', true);
                          insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id, material_nuevo)
                          select requerimiento_id, 2, 'Faro', 1, unidad_medida_id, categoria_id, current_setting('prueba.far')::uuid, false
                            from public.requerimiento_lineas where requerimiento_id = current_setting('prueba.rqr')::uuid;
                          set constraints all immediate$$,
  'Al RQ de reposición no se le suma otra línea', 'no se corrige');
set constraints all deferred;
-- La devolución al proveedor sin reposición parte la línea en dos (2 + 1 que se
-- compra otra vez, `recomprar_lo_devuelto`): el RQ sigue pidiendo lo mismo, y pasa.
do $$
begin
  perform set_config('metalwork.corrigiendo', 'requerimiento', true);
  update public.requerimiento_lineas set cantidad = 2 where requerimiento_id = current_setting('prueba.rqr')::uuid and item = 1;
  insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad, unidad_medida_id, categoria_id, material_id,
                                           material_nuevo, cantidad_en_stock, stock_revisado_en, stock_revisado_por, recompra_de, recompra_por)
  -- (la devolución que la origina: aquí, un movimiento cualquiera de la prueba)
  select requerimiento_id, 2, descripcion, 1, unidad_medida_id, categoria_id, material_id, false, 0, now(),
         current_setting('prueba.almacenero')::uuid, id, current_setting('prueba.sal1')::uuid
    from public.requerimiento_lineas where requerimiento_id = current_setting('prueba.rqr')::uuid and item = 1;
  perform set_config('metalwork.corrigiendo', '', true);
end $$;
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select count(*) = 2 and sum(cantidad) = 3 from public.requerimiento_lineas where requerimiento_id = current_setting('prueba.rqr')::uuid),
  'La línea partida por la devolución al proveedor sigue pidiendo los 3 discos');

-- ============================================ 6. Llega la reposición: el préstamo se cierra
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(current_setting('prueba.rqr')::uuid, '[{"item": 1, "en_stock": 0}, {"item": 2, "en_stock": 0}]', null);
reset role;
select pg_temp.como('almacenero');
-- Llegan 3 discos (como dueño de la tabla, igual que el ingreso de arriba).
insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por)
values (gen_random_uuid(), 'INGRESO', current_setting('prueba.dis')::uuid, 3, 'INGRESO_GENERAL', 'GR 563-4', current_setting('prueba.almacenero')::uuid);
set local role authenticated;
select public.rq_marcar_listo_en_almacen(current_setting('prueba.rqr')::uuid, null);
reset role;
-- El cierre corre al final de la transacción: aquí se adelanta.
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select estado = 'REPUESTO' and repuesto_en is not null from public.prestamos_entre_codigos
                      where movimiento_id = current_setting('prueba.sal1')::uuid),
  'Con la reposición lista en almacén, el préstamo queda repuesto');
select test.afirmar((select estado = 'ENTREGADO' and nota_entrega like 'Repuso lo que Almacén prestó de CHK563-A a CHK563-B%'
                       from public.requerimientos where id = current_setting('prueba.rqr')::uuid),
  'El RQ de reposición se da por entregado: lo que llegó se queda para CHK563-A');
select test.afirmar((select count(*) from public.notificaciones where origen_tabla = 'requerimientos' and titulo like 'Nada que recoger:%'
                       and origen_id = current_setting('prueba.rqr')::uuid) > 0
                    and (select count(*) from public.notificaciones where origen_tabla = 'requerimientos'
                       and origen_id = current_setting('prueba.rqr')::uuid and cuerpo ilike '%puede recogerlo%') = 0,
  'El aviso de «puede recogerlo» pasa a decir que no hay nada que recoger');
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar((select existencia = 8 and separado = 8 and libre = 0 from pg_temp.stock('dis'))
                    and pg_temp.de('dis', 'CHK563-A') = 8,
  'CHK563-A vuelve a tener sus 8 discos, y la reposición no se cuenta dos veces');
select test.afirmar((select count(*) from public.prestamos_abiertos(array[current_setting('prueba.dis')::uuid])) = 0,
  'Ya no le deben nada');
reset role;

-- ============================================ 7. El accesorio que entró para otra unidad
-- RQ de CHK563-D por 2 faros: Almacén le separa el 1 libre.
select pg_temp.como('requerimientos');
set local role authenticated;
select pg_temp.emitir('rqd', 'CHK563-D', 'far', 2);
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(current_setting('prueba.rqd')::uuid, '[{"item": 1, "en_stock": 1}]', null);
select test.debe_fallar(format($$select public.registrar_salida_material('%s', '%s', 2, null, null, 'Faros para CHK563-D', 'Electricista PRD', '%s', '%s')$$,
    current_setting('prueba.sal2'), current_setting('prueba.far'), pg_temp.foto('sal2'), pg_temp.insumo('rqd')),
  'La salida de siempre sigue sin sacar lo que entró para otra unidad', 'entró para otras unidades');
select public.registrar_prestamo_entre_codigos(current_setting('prueba.sal2')::uuid, current_setting('prueba.far')::uuid, 2,
  null, null, 'Faros para CHK563-D', 'Electricista PRD', pg_temp.foto('sal2'), pg_temp.insumo('rqd'),
  '[{"codigo": "CHK563-C", "cantidad": 1}]', 'CHK563-D sale hoy y su faro no llega');
select test.afirmar((select de_accesorios and lineas = '[]'::jsonb and codigo_destino = 'CHK563-D'
                       from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal2')::uuid),
  'Solo por el préstamo sale el faro de CHK563-C hacia CHK563-D');
select test.afirmar((select existencia = 1 and libre = 0 from pg_temp.stock('far')) and pg_temp.de('far', 'CHK563-C') = 1
                    and pg_temp.de('far', 'CHK563-D') = 0,
  'A CHK563-C le queda 1 faro suyo; a CHK563-D no se le descuenta lo prestado');
select test.debe_fallar(format($$select public.anular_prestamo_entre_codigos('%s', 'Se devolvió el faro al almacén')$$,
    (select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal2')::uuid)),
  'No se anula un préstamo cuya salida se usó', 'no se devolvió entera');
reset role;

-- Requerimientos registra la reposición y después la anula: el préstamo vuelve a esperar.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.registrar_rq_de_reposicion((select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal2')::uuid),
  current_setting('prueba.rqr2')::uuid, current_setting('prueba.area_mtz')::uuid, 'Reposición del faro prestado a CHK563-D', null);
select public.anular_requerimiento(current_setting('prueba.rqr2')::uuid, 'Se pidió por error, va por otro lado (prueba 563)');
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select estado = 'PENDIENTE' and requerimiento_reposicion_id is null
                       from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal2')::uuid),
  'Anulado su RQ, el préstamo vuelve a esperar la reposición');

-- Se devuelven los 2 faros: ahora sí se anula, y CHK563-C vuelve a tener los 2.
select pg_temp.como('almacenero');
insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, devolucion_de)
values (gen_random_uuid(), 'INGRESO', current_setting('prueba.far')::uuid, 2, 'DEVOLUCION', 'Devolución de los faros (prueba 563)',
        current_setting('prueba.almacenero')::uuid, current_setting('prueba.sal2')::uuid);
set local role authenticated;
select public.anular_prestamo_entre_codigos((select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal2')::uuid),
  'CHK563-D devolvió los faros sin usarlos');
select test.afirmar((select estado = 'ANULADO' and anulado_por = current_setting('prueba.almacenero')::uuid
                       from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal2')::uuid),
  'El préstamo queda anulado con quién y por qué');
select test.afirmar(pg_temp.de('far', 'CHK563-C') = 2, 'CHK563-C vuelve a tener sus 2 faros');
reset role;

-- ============================================ 8. El RQ del dueño se cerró antes de la reposición
-- Se prestan 2 discos de CHK563-A a CHK563-E; Requerimientos pide la
-- reposición y el RQ de CHK563-A se entrega con faltante. Cuando la reposición llega, el
-- préstamo queda repuesto, pero su RQ sigue listo: nadie le guarda nada a
-- CHK563-A, así que lo que llegó sale con ese RQ.
select pg_temp.como('almacenero');
set local role authenticated;
select public.registrar_prestamo_entre_codigos(current_setting('prueba.sal3')::uuid, current_setting('prueba.dis')::uuid, 2,
  null, 'CHK563-E', 'Salida urgente para CHK563-E', 'Soldador MTZ', pg_temp.foto('sal3'), null,
  '[{"codigo": "CHK563-A", "cantidad": 2}]', 'CHK563-E se queda sin discos a media soldadura');
reset role;
-- CHK563-A se entregó con faltante antes de que llegara la reposición (listo,
-- ya no se anula; la entrega con faltante se siembra aquí sin sus disparadores).
set local session_replication_role = replica;
update public.requerimientos set estado = 'ENTREGADO', entregado_en = now(), entregado_por = current_setting('prueba.almacenero')::uuid
 where id = current_setting('prueba.rqa')::uuid;
set local session_replication_role = origin;
-- Con el RQ de CHK563-A cerrado, nadie espera lo prestado: Almacén lo puede anular.
savepoint antes_de_anular;
select pg_temp.como('almacenero');
set local role authenticated;
select public.anular_prestamo_entre_codigos((select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal3')::uuid),
  'El RQ de CHK563-A ya se cerró: nadie espera lo prestado');
select test.afirmar((select estado = 'ANULADO' from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal3')::uuid),
  'Con el RQ del dueño cerrado, el préstamo se anula aunque la salida se usó');
reset role;
rollback to savepoint antes_de_anular;
-- O Requerimientos registra la reposición igual.
select pg_temp.como('requerimientos');
set local role authenticated;
select public.registrar_rq_de_reposicion((select id from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal3')::uuid),
  current_setting('prueba.rqr3')::uuid, current_setting('prueba.area_mtz')::uuid, 'Reposición de lo prestado a CHK563-E', null);
reset role;

select pg_temp.como('almacenero');
set local role authenticated;
select public.rq_revisar_stock(current_setting('prueba.rqr3')::uuid, '[{"item": 1, "en_stock": 2}]', null);
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar((select estado = 'REPUESTO' from public.prestamos_entre_codigos where movimiento_id = current_setting('prueba.sal3')::uuid),
  'Con el RQ de CHK563-A ya entregado, el préstamo queda repuesto igual');
select test.afirmar((select estado = 'LISTO_EN_ALMACEN' from public.requerimientos where id = current_setting('prueba.rqr3')::uuid),
  'Pero el RQ de reposición sigue listo: lo que llegó sale para CHK563-A, no se da por entregado sin salida');

select test.debe_fallar($$delete from public.prestamos_entre_codigos$$, 'Un préstamo no se borra', 'no se borra');

rollback;
