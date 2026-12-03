\set ON_ERROR_STOP on
-- El V°B° de los pasos de verificación de la ficha (migración 20261129100000):
-- lo dan Supervisión de Producción (avance 1) y de Maestranza (avance 2) desde
-- el código, sin `ordenes.ver`. Antes ningún puesto podía darlo en producción:
-- el disparador solo lo aceptaba de Supervisión y la política le escondía la
-- fila. Todo se crea aquí y se deshace al final.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA', 'Admin', 'qa-vobo-admin@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('QA', 'Oficina', 'qa-vobo-oficina@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA', 'Produccion', 'qa-vobo-prd@demo.pe', 'SUPERVISOR', :'sede_id') as prd_id \gset
select test.crear_usuario('QA', 'Maestranza', 'qa-vobo-mtz@demo.pe', 'SUPERVISOR', :'sede_id') as mtz_id \gset
select test.crear_usuario('QA', 'Acabados', 'qa-vobo-acb@demo.pe', 'SUPERVISOR', :'sede_id') as acb_id \gset
select test.crear_usuario('QA', 'Almacen', 'qa-vobo-almacen@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
-- El área de cada cuenta la cambia el administrador (fn_usuario_proteger_rol).
select test.como_usuario(:'admin_id');
update public.usuarios u set area_id = a.id from public.areas a
 where (u.id, a.codigo) in ((:'prd_id'::uuid, 'PRD'), (:'mtz_id'::uuid, 'MTZ'), (:'acb_id'::uuid, 'ACB'));

insert into public.clientes(tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000510', 'QA VOBO DE LA FICHA');
select id as cliente_id from public.clientes where numero_documento = '20990000510' \gset
select id as carroceria_id from public.tipos_carroceria where activo order by orden_secuencia limit 1 \gset
select gen_random_uuid() as cotizacion_id \gset
select gen_random_uuid() as unidad_id \gset
select gen_random_uuid() as orden_id \gset

insert into public.unidades(id, cliente_id, tipo_vehiculo, codigo_interno, numero_fmi, marca, modelo)
  values (:'unidad_id', :'cliente_id', 'CAMION', 'MW-QA-510', 'FMI-QA-510', 'Volvo', 'FMX 8x4');
insert into public.cotizaciones_pdf(id, numero, cliente_id, tipo_carroceria_id, estado,
  nombre_archivo, ruta_storage, registrado_por)
values (:'cotizacion_id', 'QA-PDF-510', :'cliente_id', :'carroceria_id', 'APROBADA',
  'vobo.pdf', 'cot/' || :'cotizacion_id' || '/vobo.pdf', :'admin_id');

-- El armazón, con la cuenta ADMIN (skill esquema › Trampas).
select test.como_usuario(:'admin_id');
set local role authenticated;
insert into public.ordenes_trabajo(id, numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id,
  tipo_trabajo, prioridad, descripcion, estado, cotizacion_pdf_id)
values (:'orden_id', '9510-2099', :'cliente_id', :'unidad_id', :'carroceria_id', :'sede_id',
  'FABRICACION', 'NORMAL', 'Fabricación QA del V°B° de la ficha', 'APROBADA', :'cotizacion_id');
reset role;

select set_config('prueba.orden', :'orden_id', true);
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.prd', :'prd_id', true);
select set_config('prueba.mtz', :'mtz_id', true);
select set_config('prueba.acb', :'acb_id', true);
select set_config('prueba.almacen', :'almacen_id', true);

-- Sin pasos: la OT sale con una fila y el paso vacío, no «sin OT».
do $$
declare r record; n int;
begin
  perform test.como_usuario(current_setting('prueba.prd')::uuid);
  set local role authenticated;
  select count(*) into n from public.verificacion_del_codigo('MW-QA-510');
  perform test.afirmar(n = 1, 'la OT sin pasos sale con una sola fila');
  select * into r from public.verificacion_del_codigo('MW-QA-510');
  perform test.afirmar(r.orden_numero = '9510-2099' and r.id is null and r.mi_avance = 1,
    'Producción ve la OT del código, sin pasos, con su columna 1');
  select count(*) into n from public.verificacion_del_codigo('MW-QA-NO-EXISTE');
  perform test.afirmar(n = 0, 'un código sin OT no da filas');
  reset role;
end $$;

-- Administración crea el paso con su rol real.
select test.como_usuario(:'oficina_id');
set local role authenticated;
insert into public.ot_verificaciones(orden_id, numero, descripcion)
  values (:'orden_id', 1, 'QA LUCES Y CIRCULINAS');
reset role;
select id as paso_id from public.ot_verificaciones where orden_id = :'orden_id' \gset
select set_config('prueba.paso', :'paso_id', true);

do $$
declare
  v_paso uuid := current_setting('prueba.paso')::uuid;
  r record; n int;
begin
  -- Producción: desde la 20261202100000 consulta la OT (lee la tabla), pero no la escribe: su V°B° lo marca por el código.
  perform test.como_usuario(current_setting('prueba.prd')::uuid);
  set local role authenticated;
  select count(*) into n from public.ot_verificaciones where id = v_paso;
  perform test.afirmar(n = 1, 'Producción lee la tabla de la OT, solo en consulta');
  perform test.afirmar(public.marcar_vobo_verificacion(v_paso, 1::smallint, true) = v_paso,
    'Producción pone su V°B°');
  perform test.debe_fallar(format('select public.marcar_vobo_verificacion(%L, 2::smallint, true)', v_paso),
    'Producción no marca la columna de Maestranza', 'área correspondiente');
  reset role;

  -- Lo que le falta a cada uno: a Producción nada; a Maestranza, su paso.
  perform test.como_usuario(current_setting('prueba.prd')::uuid);
  set local role authenticated;
  select * into r from public.verificacion_por_marcar() where codigo = 'MW-QA-510';
  perform test.afirmar(r.pasos = 1 and r.por_marcar = 0, 'a Producción no le queda nada por marcar');
  reset role;
  perform test.como_usuario(current_setting('prueba.mtz')::uuid);
  set local role authenticated;
  select * into r from public.verificacion_por_marcar() where codigo = 'MW-QA-510';
  perform test.afirmar(r.pasos = 1 and r.por_marcar = 1, 'a Maestranza le queda su paso por marcar');
  reset role;
  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  select count(*) into n from public.verificacion_por_marcar();
  perform test.afirmar(n = 0, 'a quien no da el V°B° no se le cuenta nada');
  reset role;

  -- Maestranza marca la suya y ve quién dio cada uno, por su puesto.
  perform test.como_usuario(current_setting('prueba.mtz')::uuid);
  set local role authenticated;
  perform public.marcar_vobo_verificacion(v_paso, 2::smallint, true);
  select * into r from public.verificacion_del_codigo('MW-QA-510') where id = v_paso;
  perform test.afirmar(r.avance_1 and r.avance_2 and r.mi_avance = 2,
    'los dos V°B° quedan y Maestranza ve su columna 2');
  perform test.afirmar(r.avance_1_por = current_setting('prueba.prd')::uuid
    and r.avance_2_por = current_setting('prueba.mtz')::uuid
    and r.avance_1_en is not null and r.avance_2_en is not null,
    'el disparador sella quién y cuándo');
  perform test.afirmar(r.avance_1_puesto = public.puesto_de(current_setting('prueba.prd')::uuid),
    'el V°B° se nombra por el puesto, no por la persona');
  reset role;

  -- Acabados (desde la 20261202100000 consulta la OT, como los otros dos supervisores): lee, pero no marca.
  perform test.como_usuario(current_setting('prueba.acb')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.verificacion_del_codigo('MW-QA-510')) = 1,
    'Acabados lee la verificación, en consulta');
  perform test.debe_fallar(format('select public.marcar_vobo_verificacion(%L, 1::smallint, false)', v_paso),
    'Acabados no marca', 'área correspondiente');
  reset role;
  -- Almacén (sin ordenes.ver): ni lee ni marca.
  perform test.como_usuario(current_setting('prueba.almacen')::uuid);
  set local role authenticated;
  perform test.debe_fallar($q$select * from public.verificacion_del_codigo('MW-QA-510')$q$,
    'Almacén no lee la verificación', 'No tienes permiso');
  reset role;

  -- Administración, que ve la OT, lee sin columna propia y no marca.
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select * into r from public.verificacion_del_codigo('MW-QA-510') where id = v_paso;
  perform test.afirmar(r.id = v_paso and r.mi_avance is null, 'Administración lee sin columna propia');
  perform test.debe_fallar(format('select public.marcar_vobo_verificacion(%L, 1::smallint, false)', v_paso),
    'Administración no da el V°B°', 'área correspondiente');
  -- Un paso con V°B° es evidencia: no se borra (antes `ficha_diseno_delete` lo dejaba).
  delete from public.ot_verificaciones where id = v_paso;
  get diagnostics n = row_count;
  perform test.afirmar(n = 0, 'Administración no borra un paso con V°B°');
  -- Y el paso sin ningún V°B° sí lo borra: la política no cerró todo.
  insert into public.ot_verificaciones(orden_id, numero, descripcion)
    values (current_setting('prueba.orden')::uuid, 2, 'QA PASO SOBRANTE');
  delete from public.ot_verificaciones where orden_id = current_setting('prueba.orden')::uuid and numero = 2;
  get diagnostics n = row_count;
  perform test.afirmar(n = 1, 'Administración borra un paso que no tiene V°B°');
  reset role;

  -- Producción quita el suyo: se borra quién y cuándo.
  perform test.como_usuario(current_setting('prueba.prd')::uuid);
  set local role authenticated;
  perform public.marcar_vobo_verificacion(v_paso, 1::smallint, false);
  select * into r from public.verificacion_del_codigo('MW-QA-510') where id = v_paso;
  perform test.afirmar(not r.avance_1 and r.avance_1_por is null and r.avance_1_en is null and r.avance_2,
    'Producción quita su V°B° y el de Maestranza queda');
  reset role;
end $$;

-- Con la OT entregada, el disparador ya no deja cambiar nada. Se la pone así
-- sin recorrer su circuito (no es lo que se prueba): solo el estado.
set local session_replication_role = replica;
update public.ordenes_trabajo set estado = 'ENTREGADA' where id = :'orden_id';
set local session_replication_role = origin;
do $$
begin
  perform test.como_usuario(current_setting('prueba.prd')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format('select public.marcar_vobo_verificacion(%L, 1::smallint, true)',
    current_setting('prueba.paso')), 'la OT cerrada no acepta V°B°', 'OT cerrada');
  perform test.afirmar((select orden_cerrada from public.verificacion_del_codigo('MW-QA-510') limit 1),
    'la verificación dice que la OT está cerrada');
  reset role;
end $$;

-- Nadie sin sesión ni anon ejecuta las funciones nuevas.
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.verificacion_del_codigo(text)', 'execute')
    and not has_function_privilege('anon', 'public.marcar_vobo_verificacion(uuid, smallint, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.area_del_vobo_de_verificacion()', 'execute'),
    'anon no ejecuta las funciones del V°B°');
end $$;

rollback;
