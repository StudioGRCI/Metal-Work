-- El colaborador de Diseño carga la lista de materiales de un código, y quien
-- evalúa escribe su nombre (migración 20261202100000, observaciones de Diseño
-- del 2026-12-02).
--
-- Con el rol real y `set local role authenticated`, nunca como ADMIN:
--   * `diseno.materiales` lo tienen el colaborador y todo rol que ya tenía
--     `diseno.codigos`; el colaborador además lee el catálogo
--     (`diseno.ver_materiales`) y NO tiene `diseno.codigos`.
--   * El colaborador agrega, corrige y quita líneas de la lista, y lee lo que se
--     compró y salió del código; no sube planos ni DXF ni marca etapas.
--   * El supervisor de Diseño sigue cargándola. Ventas y Almacén no.
--   * La evaluación guarda el nombre que se escribe como evaluador, lo corrige
--     mientras es borrador, y enviada ya no cambia; sin escribirlo, el de la cuenta.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('Iván', 'Colaborador', 'qa-540-colab@demo.pe', 'DISENO_COLABORADOR', :'sede_id') as colab_id \gset
select test.crear_usuario('Fiorella', 'Supervisora', 'qa-540-diseno@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Vera', 'Ventas', 'qa-540-ventas@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Alma', 'Almacen', 'qa-540-almacen@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select id as area_id from public.areas where codigo = 'MTZ' limit 1 \gset
select id as material_id from public.materiales where activo order by codigo limit 1 \gset
select id as otro_id from public.materiales where activo and id <> :'material_id' order by codigo limit 1 \gset
select set_config('prueba.material', :'material_id', true);
select set_config('prueba.otro', :'otro_id', true);

-- Quién tiene qué: lo derivado del catálogo de permisos, no escrito a mano.
select test.afirmar(
  not exists (select 1 from public.roles r
               where exists (select 1 from public.roles_permisos rp where rp.rol_id = r.id and rp.permiso_codigo = 'diseno.codigos')
                 and not exists (select 1 from public.roles_permisos rp where rp.rol_id = r.id and rp.permiso_codigo = 'diseno.materiales')),
  'todo rol que cargaba la lista con diseno.codigos tiene diseno.materiales');
select test.afirmar(
  exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
           where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo = 'diseno.materiales')
  and exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo = 'diseno.ver_materiales')
  and not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                   where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo in ('diseno.codigos', 'diseno.planos', 'diseno.ver_dxf')),
  'el colaborador carga la lista y lee el catálogo, pero no tiene planos, DXF ni etapas');
select test.afirmar(
  (select count(*) = 0 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'diseno.materiales' and r.codigo in ('VENDEDOR', 'ALMACENERO', 'GERENTE', 'ADMINISTRACION')),
  'Ventas, Almacén, Gerencia y Administración no cargan la lista');

-- El PDF del plano, como lo deja Storage al subirlo (antes de cambiar de rol).
select gen_random_uuid() as plano_id, gen_random_uuid() as rev_id \gset
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
values ('planos-codigo', :'plano_id' || '/' || :'rev_id' || '.pdf', :'diseno_id', :'diseno_id',
        jsonb_build_object('mimetype', 'application/pdf', 'size', 81234));

set local role authenticated;

-- El supervisor sube un plano al código: el colaborador solo podrá leer su número y nombre.
select test.como_usuario(:'diseno_id');
select public.registrar_plano_codigo(:'plano_id', :'rev_id', 'PLA_540_26', '540', 'Plano de prueba', :'area_id', null, 'plano540.pdf', 10);

-- El colaborador: agrega, corrige, quita y lee.
select test.como_usuario(:'colab_id');
select test.afirmar(public.puede_ver_codigos_de_diseno(), 'el colaborador lee lo que Diseño carga por código');
select public.guardar_material_codigo(null, 'PLA_540_26', current_setting('prueba.material')::uuid, 12, null, 'Desde el diseño') as linea_id \gset
select set_config('prueba.linea', :'linea_id', true);
select test.afirmar(
  (select cantidad = 12 and creado_por = public.usuario_actual() from public.codigo_materiales where id = current_setting('prueba.linea')::uuid),
  'el colaborador agrega una línea a la lista del código y queda con su nombre');
select public.guardar_material_codigo(current_setting('prueba.linea')::uuid, null, current_setting('prueba.material')::uuid, 15, null, 'Corregida');
select test.afirmar(
  (select cantidad = 15 and observacion = 'Corregida' from public.codigo_materiales where id = current_setting('prueba.linea')::uuid),
  'el colaborador corrige la línea');
select test.afirmar(
  (select count(*) >= 1 from public.codigo_interno_materiales_comparados('PLA_540_26')),
  'el colaborador lee la lista contra lo comprado y lo salido');
select test.debe_fallar(
  $$select * from public.lo_que_debe_diseno(array['PLA_540_26'])$$,
  'el colaborador no lee «lo que Diseño entrega»: esa tarjeta es del supervisor', 'permiso');
-- Las lecturas que la pantalla del código le pide, cada una con su propia puerta.
select test.afirmar(
  exists (select 1 from public.codigos_internos_de_diseno() where codigo = 'PLA_540_26'),
  'el colaborador lee la lista de códigos de Diseño, con el suyo');
select test.afirmar(
  (select count(*) = 1 from public.codigo_interno_planos('PLA_540_26') where numero = '540'),
  'el colaborador lee el número y el nombre de los planos vigentes (para decir de cuál sale un material)');
select test.afirmar((select count(*) = 0 from public.codigo_planos), 'pero no lee la tabla de planos');
select test.afirmar((select count(*) = 0 from public.codigo_plano_revisiones), 'ni sus revisiones, de las que cuelga el PDF del plano en Storage');
select test.afirmar(
  (select count(*) = 0 from storage.objects where bucket_id = 'planos-codigo' and name like :'plano_id' || '/%'),
  'ni el PDF del plano en Storage');
select test.afirmar(not public.puede_ver_dxf(), 'el colaborador no ve los DXF');
-- Lo que no es suyo sigue cerrado.
select test.debe_fallar(
  $$select public.registrar_plano_codigo(gen_random_uuid(), gen_random_uuid(), 'PLA_540_26', '1', 'Plano', gen_random_uuid(), null, 'plano.pdf', null)$$,
  'el colaborador no sube planos', 'permiso');
select test.debe_fallar(
  $$select public.registrar_dxf_codigo(gen_random_uuid(), 'PLA_540_26', null, 'corte.dxf', gen_random_uuid())$$,
  'el colaborador no sube DXF', 'permiso');
select test.debe_fallar(
  $$select public.guardar_etapa_codigo(null, 'PLA_540_26', 'Etapa de prueba', null, null, null, null::text)$$,
  'el colaborador no arma etapas');
select public.quitar_material_codigo(current_setting('prueba.linea')::uuid);
select test.afirmar(
  (select quitado_en is not null from public.codigo_materiales where id = current_setting('prueba.linea')::uuid),
  'el colaborador quita la línea: queda en el historial, no se borra');

-- El supervisor sigue cargándola.
select test.como_usuario(:'diseno_id');
select public.guardar_material_codigo(null, 'PLA_540_26', current_setting('prueba.otro')::uuid, 3, null, null) as linea2_id \gset
select test.afirmar((select cantidad = 3 from public.codigo_materiales where id = :'linea2_id'), 'el supervisor de Diseño sigue cargando la lista');

-- Quien no es de Diseño ni la carga ni la lee.
select test.como_usuario(:'ventas_id');
select test.debe_fallar(
  $$select public.guardar_material_codigo(null, 'PLA_540_26', current_setting('prueba.material')::uuid, 1, null, null)$$,
  'Ventas no carga la lista de materiales', 'permiso');
select test.afirmar((select count(*) = 0 from public.codigo_materiales), 'Ventas no lee la lista de materiales de un código');
select test.como_usuario(:'almacen_id');
select test.debe_fallar(
  $$select public.guardar_material_codigo(null, 'PLA_540_26', current_setting('prueba.material')::uuid, 1, null, null)$$,
  'Almacén no carga la lista de materiales', 'permiso');
select test.debe_fallar(
  $$select public.quitar_material_codigo(current_setting('prueba.linea')::uuid)$$,
  'Almacén no quita líneas de la lista', 'permiso');

-- El evaluador se escribe -------------------------------------------------------------------------
select test.como_usuario(:'diseno_id');
select set_config('prueba.e.escrita', gen_random_uuid()::text, true);
select set_config('prueba.e.sola', gen_random_uuid()::text, true);
insert into public.diseno_evaluaciones (id, evaluado_nombre, puesto, fecha_evaluacion, respuestas, evaluador_id, evaluador_nombre)
values (current_setting('prueba.e.escrita')::uuid, 'Persona QA', 'Diseñador', '2026-11-30', array_fill(3::smallint, array[20]),
        public.usuario_actual(), '  Carlos Supervisor de Diseño  ');
insert into public.diseno_evaluaciones (id, evaluado_nombre, puesto, fecha_evaluacion, respuestas, evaluador_id)
values (current_setting('prueba.e.sola')::uuid, 'Otra Persona QA', 'Diseñador', '2026-11-30', array_fill(3::smallint, array[20]),
        public.usuario_actual());
select test.afirmar(
  (select evaluador_nombre = 'Carlos Supervisor de Diseño' from public.diseno_evaluaciones where id = current_setting('prueba.e.escrita')::uuid),
  'el nombre que se escribe como evaluador queda, sin espacios de más');
select test.afirmar(
  (select evaluador_cargo is null from public.diseno_evaluaciones where id = current_setting('prueba.e.escrita')::uuid),
  'con otro nombre escrito, el cargo de la cuenta no se le pega a esa persona');
select test.afirmar(
  (select evaluador_nombre = 'Fiorella Supervisora' from public.diseno_evaluaciones where id = current_setting('prueba.e.sola')::uuid),
  'sin escribirlo, queda el nombre de la cuenta, como antes');
update public.diseno_evaluaciones set evaluador_nombre = 'Carla Jefa de Diseño' where id = current_setting('prueba.e.escrita')::uuid;
select test.afirmar(
  (select evaluador_nombre = 'Carla Jefa de Diseño' from public.diseno_evaluaciones where id = current_setting('prueba.e.escrita')::uuid),
  'el nombre se corrige mientras es borrador');
update public.diseno_evaluaciones set evaluador_nombre = '   ' where id = current_setting('prueba.e.escrita')::uuid;
select test.afirmar(
  (select evaluador_nombre = 'Carla Jefa de Diseño' from public.diseno_evaluaciones where id = current_setting('prueba.e.escrita')::uuid),
  'un nombre en blanco no borra el que había');
select test.debe_fallar(
  $$update public.diseno_evaluaciones set evaluador_nombre = repeat('x', 121) where id = current_setting('prueba.e.escrita')::uuid$$,
  'el nombre del evaluador no pasa de 120 caracteres');
update public.diseno_evaluaciones set estado = 'ENVIADA' where id = current_setting('prueba.e.escrita')::uuid;
select test.debe_fallar(
  $$update public.diseno_evaluaciones set evaluador_nombre = 'Otro Nombre' where id = current_setting('prueba.e.escrita')::uuid$$,
  'enviada la evaluación, el nombre del evaluador ya no cambia', 'ya se envió');
select test.afirmar(
  (select evaluador_nombre = 'Carla Jefa de Diseño' from public.diseno_evaluaciones where id = current_setting('prueba.e.escrita')::uuid),
  'el nombre enviado queda como se firmó');

reset role;
rollback;
