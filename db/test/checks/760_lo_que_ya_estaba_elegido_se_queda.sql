-- Lo que ya estaba elegido se queda al corregir otro dato (migración 20270127110000).
-- Con el rol real y `set local role authenticated`, nunca como ADMIN:
--   1. Administración corrige el modelo de una OT cuyo responsable está de baja: el
--      responsable se queda. Uno de baja no se puede elegir para otra OT ni volver a
--      poner después de quitarlo.
--   2. Diseño corrige la cantidad de un material dado de baja que sale de un plano
--      anulado: los dos se quedan. En una línea nueva, o al cambiar de material o de
--      plano, siguen sin aceptarse.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select set_config('prueba.admin', test.crear_usuario('Ada', 'Administradora', 'qa-760-jefa@demo.pe', 'ADMIN', :'sede_id')::text, true);
select set_config('prueba.adm', test.crear_usuario('Olga', 'Oficina', 'qa-760-adm@demo.pe', 'ADMINISTRACION', :'sede_id')::text, true);
select set_config('prueba.diseno', test.crear_usuario('Fiorella', 'Supervisora', 'qa-760-diseno@demo.pe', 'DISENO', :'sede_id')::text, true);
select set_config('prueba.baja', test.crear_usuario('Raúl', 'Retirado', 'qa-760-baja@demo.pe', 'VENDEDOR', :'sede_id')::text, true);
select set_config('prueba.otra_baja', test.crear_usuario('Ana', 'Ausente', 'qa-760-otra@demo.pe', 'VENDEDOR', :'sede_id')::text, true);
select set_config('prueba.' || k, gen_random_uuid()::text, true) from unnest(array['u1', 'u2', 'ot1', 'ot2', 'plano', 'rev', 'plano2', 'rev2']) k;
create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;

-- El armazón, con el administrador. Las dos cuentas se dan de baja después de asignar la primera.
do $$
declare v_cli uuid; v uuid; k text;
begin
  perform test.como_usuario(pg_temp.id('admin'));
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999760001', 'CLIENTE DE PRUEBA 760 S.A.C.') returning id into v_cli;
  insert into public.unidades (id, cliente_id, placa, tipo_vehiculo, marca, modelo) values
    (pg_temp.id('u1'), v_cli, 'QA7-601', 'CAMION', 'VOLVO', 'FH'),
    (pg_temp.id('u2'), v_cli, 'QA7-602', 'CAMION', 'VOLVO', 'FM');
  insert into public.ordenes_trabajo (id, numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, responsable_id) values
    (pg_temp.id('ot1'), '97601-2099', v_cli, pg_temp.id('u1'), (select id from public.sedes order by nombre limit 1), 'FABRICACION', 'NORMAL', 'Check 760', 'APROBADA', pg_temp.id('baja')),
    (pg_temp.id('ot2'), '97602-2099', v_cli, pg_temp.id('u2'), (select id from public.sedes order by nombre limit 1), 'FABRICACION', 'NORMAL', 'Check 760', 'APROBADA', null);
  foreach k in array array['pla:Plancha 760', 'per:Perno 760', 'dis:Disco 760'] loop
    insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
    select 'CHK760-' || upper(split_part(k, ':', 1)), split_part(k, ':', 2),
           (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
           (select id from public.unidades_medida where codigo = 'UND')
    returning id into v;
    perform set_config('prueba.' || split_part(k, ':', 1), v::text, true);
  end loop;
end $$;
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
select 'planos-codigo', pg_temp.id(p) || '/' || pg_temp.id(r) || '.pdf', pg_temp.id('diseno'), pg_temp.id('diseno')::text,
       jsonb_build_object('mimetype', 'application/pdf', 'size', 81234)
  from (values ('plano', 'rev'), ('plano2', 'rev2')) x(p, r);
update public.usuarios set activo = false where id in (pg_temp.id('baja'), pg_temp.id('otra_baja'));

-- 1. El responsable de la OT ------------------------------------------------------------------
create function pg_temp.corregir(p_ot text, p_modelo text, p_responsable uuid) returns uuid language sql as $$
  select public.editar_resumen_ot_administracion(o.id, o.actualizado_en, u.actualizado_en, u.marca, p_modelo, u.anio, p_responsable, 'Se corrige el modelo (prueba 760)')
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id(p_ot);
$$;
set local role authenticated;
select test.como_usuario(pg_temp.id('adm'));
select test.afirmar(
  exists (select 1 from public.ordenes_trabajo where id = pg_temp.id('ot1')) and (select not activo from public.usuarios where id = pg_temp.id('baja')),
  'Administración lee la OT y que la cuenta de su responsable está de baja');
select test.afirmar(pg_temp.corregir('ot1', 'FMX', pg_temp.id('baja')) = pg_temp.id('ot1'), 'Administración corrige solo el modelo');
select test.afirmar(
  (select o.responsable_id = pg_temp.id('baja') and u.modelo = 'FMX' from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = pg_temp.id('ot1')),
  'el modelo cambia y el responsable, de baja, se queda');
select test.debe_fallar($$select pg_temp.corregir('ot1', 'FMX', pg_temp.id('otra_baja'))$$, 'otra cuenta de baja no se elige', 'no está activo');
select test.debe_fallar($$select pg_temp.corregir('ot2', 'FM', pg_temp.id('baja'))$$, 'ni la misma en otra OT', 'no está activo');
select pg_temp.corregir('ot1', 'FMX', null);
select test.afirmar((select responsable_id is null from public.ordenes_trabajo where id = pg_temp.id('ot1')), 'a propósito sí se le quita');
select test.debe_fallar($$select pg_temp.corregir('ot1', 'FMX', pg_temp.id('baja'))$$, 'y ya quitado no vuelve', 'no está activo');
select pg_temp.corregir('ot1', 'FMX', pg_temp.id('adm'));
select test.afirmar((select responsable_id = pg_temp.id('adm') from public.ordenes_trabajo where id = pg_temp.id('ot1')), 'una cuenta activa se elige como siempre');

-- 2. El material y el plano de la lista del código ----------------------------------------------
select test.como_usuario(pg_temp.id('diseno'));
select public.registrar_plano_codigo(pg_temp.id('plano'), pg_temp.id('rev'), 'PLA_760_26', '760', 'Plano de prueba', (select id from public.areas where codigo = 'MTZ'), null, 'p.pdf', 10);
select public.registrar_plano_codigo(pg_temp.id('plano2'), pg_temp.id('rev2'), 'PLA_760_26', '761', 'Otro plano', (select id from public.areas where codigo = 'MTZ'), null, 'p2.pdf', 10);
select set_config('prueba.linea', public.guardar_material_codigo(null, 'PLA_760_26', pg_temp.id('pla'), 12, pg_temp.id('plano'), null)::text, true);
select set_config('prueba.linea2', public.guardar_material_codigo(null, 'PLA_760_26', pg_temp.id('per'), 40, null, null)::text, true);
select public.anular_plano_codigo(pg_temp.id('plano'), 'Se rediseña la pieza (prueba 760)');
select public.anular_plano_codigo(pg_temp.id('plano2'), 'Se rediseña la pieza (prueba 760)');
reset role;
update public.materiales set activo = false where id in (pg_temp.id('pla'), pg_temp.id('dis'));
set local role authenticated;

select test.afirmar(public.guardar_material_codigo(pg_temp.id('linea'), 'PLA_760_26', pg_temp.id('pla'), 15, pg_temp.id('plano'), 'Son tres más') = pg_temp.id('linea'),
  'Diseño corrige solo la cantidad de un material de baja que sale de un plano anulado');
select test.afirmar(
  (select material_id = pg_temp.id('pla') and plano_id = pg_temp.id('plano') and cantidad = 15 and observacion = 'Son tres más' from public.codigo_materiales where id = pg_temp.id('linea')),
  'la cantidad cambia, y el material y su plano se quedan');
select test.debe_fallar($$select public.guardar_material_codigo(null, 'PLA_760_26', null, 1, null, null)$$, 'una línea nueva sin material no entra', 'Elige el material del catálogo');
select test.debe_fallar($$select public.guardar_material_codigo(null, 'PLA_760_26', pg_temp.id('pla'), 1, null, null)$$, 'un material de baja no se agrega', 'Elige el material del catálogo');
select test.debe_fallar($$select public.guardar_material_codigo(pg_temp.id('linea2'), 'PLA_760_26', pg_temp.id('dis'), 40, null, null)$$, 'ni se pone en una línea que tenía otro', 'Elige el material del catálogo');
select test.debe_fallar($$select public.guardar_material_codigo(null, 'PLA_760_26', pg_temp.id('per'), 1, pg_temp.id('plano'), null)$$, 'un plano anulado no se elige en una línea nueva', 'no está vigente');
select test.debe_fallar($$select public.guardar_material_codigo(pg_temp.id('linea2'), 'PLA_760_26', pg_temp.id('per'), 40, pg_temp.id('plano'), null)$$, 'ni en una que no lo tenía', 'no está vigente');
select test.debe_fallar($$select public.guardar_material_codigo(pg_temp.id('linea'), 'PLA_760_26', pg_temp.id('pla'), 15, pg_temp.id('plano2'), null)$$, 'ni se cambia por otro anulado', 'no está vigente');
select test.afirmar(public.guardar_material_codigo(pg_temp.id('linea'), 'PLA_760_26', pg_temp.id('per'), 15, pg_temp.id('plano'), null) is not null, 'cambiar el material por uno vigente se puede');
select test.debe_fallar($$select public.guardar_material_codigo(pg_temp.id('linea'), 'PLA_760_26', pg_temp.id('pla'), 15, pg_temp.id('plano'), null)$$, 'y el de baja, ya cambiado, no vuelve', 'Elige el material del catálogo');

-- Quien no es de esos puestos sigue sin entrar.
select test.debe_fallar($$select pg_temp.corregir('ot2', 'FM', null)$$, 'Diseño no corrige el vehículo de la OT', 'Solo Administración');
select test.como_usuario(pg_temp.id('adm'));
select test.debe_fallar($$select public.guardar_material_codigo(null, 'PLA_760_26', pg_temp.id('per'), 1, null, null)$$, 'Administración no carga la lista de Diseño', 'permiso');
reset role;

rollback;
