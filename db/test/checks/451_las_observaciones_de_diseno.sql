-- Las observaciones de Diseño (migración 20261106100000): el colaborador pide
-- material por requerimiento y ya no sube planos; los DXF (sueltos o
-- comprimidos, varios en un envío y un solo aviso) son solo de Diseño,
-- Maestranza y Producción. Las etapas las reparte Recursos Humanos desde la
-- 20261201300000 (el par Habilitado y Ensamblaje, y una por área); cada área
-- agrega sus subetapas, y el
-- avance cuenta las etapas de arriba con el promedio de sus subetapas. Cada
-- paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

-- Esta prueba mira el candado de antes (regla 9 de «Entre áreas» en «Frena»).
-- Con la regla en «Avisa», desde la 20261228100000, la prueba es el check 585.
select public.cambiar_regla_entre_areas('ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'FRENA', null, 'Prueba de un check: mira el candado de antes.');

do $$
declare v text; v_id uuid;
begin
  -- Cada área tiene una sola Supervisión activa: si la base ya la tiene, se usa esa.
  foreach v in array array['DISENO:DIS', 'DISENO_COLABORADOR:DIS', 'SUPERVISOR:MTZ', 'SUPERVISOR:PRD', 'SUPERVISOR:ACB',
                           'RECURSOS_HUMANOS:RRHH', 'GERENTE:GGE', 'COMPRADOR:LOG'] loop
    if split_part(v, ':', 1) = 'SUPERVISOR' then
      select u.id into v_id from public.usuarios u
        join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
        join public.areas a on a.id = u.area_id and a.codigo = split_part(v, ':', 2)
       where u.activo limit 1;
      if found then
        perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
        continue;
      end if;
    end if;
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.451@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 451', lower(replace(v, ':', '.')) || '.451@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(replace(v, ':', '_')), v_id::text, true);
  end loop;
  foreach v in array array['MTZ', 'PRD', 'ACB', 'DIS'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.areas where codigo = v), true);
  end loop;
  foreach v in array array['dxf1', 'dxf2', 'dxf3', 'dxf4', 'dxf5', 'env1', 'env2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.codigo', 'CHK451_SR_O4_1_26/51', true);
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
-- Lo que hace Storage al subir, con la sesión del que sube y su política.
create or replace function pg_temp.subir_dxf(p_clave text, p_ext text, p_dueno text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('dxf-codigo', current_setting('prueba.' || p_clave) || '.' || p_ext, pg_temp.id(p_dueno), current_setting('prueba.' || p_dueno),
          jsonb_build_object('mimetype', case p_ext when 'dxf' then 'application/dxf' else 'application/zip' end, 'size', 512000));
$$;
create or replace function pg_temp.avisos(p_clave text, p_titulo text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = pg_temp.id(p_clave) and titulo like p_titulo || '%' and creado_en >= now();
$$;
create or replace function pg_temp.cuerpo_aviso(p_clave text) returns text language sql as $$
  select string_agg(cuerpo, ' | ') from public.notificaciones
   where usuario_id = pg_temp.id(p_clave) and titulo like 'DXF nuevos%' and creado_en >= now();
$$;
create or replace function pg_temp.etapa(p_nombre text) returns uuid language sql as $$
  select id from public.codigo_etapas where codigo_interno = current_setting('prueba.codigo') and nombre = p_nombre and quitada_en is null;
$$;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

-- ============================================ 1. El colaborador pide material y no sube planos
-- Desde la migración 20261207500000 ya no mira el stock: el material y su
-- trayecto son de Requerimientos, Almacén y Logística.
select test.afirmar(
  (select count(*) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo in ('requerimientos.emitir', 'requerimientos.ver')) = 2
  and not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                   where r.codigo = 'DISENO_COLABORADOR' and rp.permiso_codigo = 'almacen.stock'),
  'el colaborador de Diseño emite requerimientos y los ve, sin el stock de Almacén');

select pg_temp.como('diseno_colaborador_dis');
set local role authenticated;
select test.afirmar((select public.tiene_permiso('requerimientos.emitir')) and not (select public.tiene_permiso('compras.crear'))
  and not (select public.tiene_permiso('almacen.ver')),
  'con su sesión: pide por requerimiento, pero no compra ni abre el kardex');
select test.afirmar((select count(*) from public.codigos_internos_para_elegir()) >= 0,
  'y elige el código interno de la lista, como todo el que emite un RQ');
-- El PDF de un plano en la OT: el bucket ya no se lo recibe.
select test.debe_fallar($q$insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('planos-privados', current_setting('prueba.diseno_colaborador_dis') || '/' || gen_random_uuid() || '.pdf',
          pg_temp.id('diseno_colaborador_dis'), current_setting('prueba.diseno_colaborador_dis'),
          '{"mimetype":"application/pdf","size":1000}')$q$,
  'el colaborador ya no sube el PDF de un plano a la OT', 'row-level security');
-- Ni los DXF.
select test.debe_fallar($q$select pg_temp.subir_dxf('dxf3', 'zip', 'diseno_colaborador_dis')$q$,
  'ni sube DXF', 'row-level security');
select test.afirmar((select count(*) from public.codigo_dxf) = 0, 'ni los ve');
reset role;

-- Y aunque llegue por la función de la OT, la tabla lo rechaza antes de mirar nada más.
select pg_temp.como('diseno_colaborador_dis');
select test.debe_fallar($q$insert into public.ot_plano_versiones (id) values (gen_random_uuid())$q$,
  'la versión de un plano en la OT no entra con la sesión del colaborador', 'encargado de Diseño');

-- No corrige ni anula ningún RQ, tampoco los suyos (migración 20261207510000; antes, los
-- suyos sí): si algo cambió, pide otro. Registrados una hora antes, como pasa de verdad: el
-- check es una sola transacción, y dentro de la que lo emite sí lo escribe.
insert into public.requerimientos (id, numero, area_id, codigo_interno, justificacion, creado_por, creado_en)
values ('45100000-0000-4000-8000-000000000001', 'RQ-9451-2026', pg_temp.id('mtz'), 'CHK451_SR_O4_1_26/51', 'De otra persona, para el check', pg_temp.id('comprador_log'), now() - interval '1 hour'),
       ('45100000-0000-4000-8000-000000000002', 'RQ-9452-2026', pg_temp.id('mtz'), 'CHK451_SR_O4_1_26/51', 'Del colaborador, para el check', pg_temp.id('diseno_colaborador_dis'), now() - interval '1 hour');
select pg_temp.como('diseno_colaborador_dis');
select test.debe_fallar($q$update public.requerimientos set justificacion = 'La cambia el colaborador' where id = '45100000-0000-4000-8000-000000000001'$q$,
  'el colaborador no corrige ni anula el RQ de otra persona', 'registró otra persona');
select test.debe_fallar($q$insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad) values ('45100000-0000-4000-8000-000000000001', 9, 'Algo más', 1)$q$,
  'ni le agrega insumos', 'registró otra persona');
select test.debe_fallar($q$update public.requerimientos set justificacion = 'La corrige el colaborador' where id = '45100000-0000-4000-8000-000000000002'$q$,
  'el suyo tampoco lo corrige: pide otro', 'añade otro requerimiento');
select test.debe_fallar($q$select public.anular_requerimiento('45100000-0000-4000-8000-000000000002', 'Ya no hace falta este material')$q$,
  'ni lo anula', 'añade otro requerimiento');
select test.debe_fallar($q$insert into public.requerimiento_lineas (requerimiento_id, item, descripcion, cantidad) values ('45100000-0000-4000-8000-000000000002', 9, 'Algo más', 1)$q$,
  'ni le agrega insumos', 'añade otro requerimiento');
select pg_temp.como('comprador_log');
select test.debe_fallar($q$update public.requerimientos set justificacion = 'Otro puesto' where id = '45100000-0000-4000-8000-000000000001'$q$,
  'a los demás puestos esta regla no los toca (los frena la de siempre)', 'corrígelo con su justificante');
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);

-- ============================================ 2. Los DXF: Diseño los sube, Maestranza y Producción los ven
select pg_temp.como('diseno_dis');
set local role authenticated;
select pg_temp.subir_dxf('dxf1', 'zip', 'diseno_dis');
select public.registrar_dxf_codigo(pg_temp.id('dxf1'), lower(current_setting('prueba.codigo')), ' Corte  de planchas del chasis ', 'chasis-dxf.zip', pg_temp.id('env1'));
-- El mismo pedido otra vez contesta con el mismo id y no duplica ni vuelve a avisar.
select test.afirmar(public.registrar_dxf_codigo(pg_temp.id('dxf1'), current_setting('prueba.codigo'), 'Corte de planchas del chasis', 'chasis-dxf.zip', pg_temp.id('env1'))
  = pg_temp.id('dxf1'), 'el reintento contesta con el mismo id');
select test.debe_fallar($q$select public.registrar_dxf_codigo(pg_temp.id('dxf2'), current_setting('prueba.codigo'), 'Sin archivo', 'x.zip', pg_temp.id('env2'))$q$,
  'sin el archivo subido no se registra', 'no terminó de subir');
select test.debe_fallar($q$select public.registrar_dxf_codigo(pg_temp.id('dxf2'), current_setting('prueba.codigo'), 'Un plano', 'x.pdf', pg_temp.id('env2'))$q$,
  'un PDF no es un DXF', 'Sube el .dxf');
select test.debe_fallar($q$select public.registrar_dxf_codigo(pg_temp.id('dxf2'), current_setting('prueba.codigo'), 'Sin envío', 'x.dxf', null)$q$,
  'sin envío no se registra', 'Vuelve a elegir el archivo');
select test.debe_fallar($q$select pg_temp.subir_dxf('dxf2', 'pdf', 'diseno_dis')$q$,
  'el bucket solo recibe el .dxf o el comprimido', 'row-level security');
select test.debe_fallar($q$select public.registrar_dxf_codigo(gen_random_uuid(), 'PLANTA', 'Algo', 'x.zip', gen_random_uuid())$q$,
  'PLANTA no es una unidad', 'PLANTA no es una unidad');
reset role;
select test.afirmar(
  (select count(*) from public.codigo_dxf where id = pg_temp.id('dxf1') and codigo_interno = current_setting('prueba.codigo')
      and descripcion = 'Corte de planchas del chasis' and tamano_bytes = 512000 and ruta = current_setting('prueba.dxf1') || '.zip') = 1
  and pg_temp.avisos('supervisor_mtz', 'DXF nuevos') = 1
  and pg_temp.avisos('supervisor_prd', 'DXF nuevos') = 0 and pg_temp.avisos('diseno_dis', 'DXF nuevos') = 0,
  'queda una vez, con el código escrito siempre igual, y avisa a Maestranza y a nadie más: Producción ya no recibe los DXF');
select test.afirmar(pg_temp.cuerpo_aviso('supervisor_mtz') = 'Corte de planchas del chasis (chasis-dxf.zip).',
  'el aviso de un archivo dice qué trae y su nombre: ' || coalesce(pg_temp.cuerpo_aviso('supervisor_mtz'), '(nada)'));

-- Los .dxf sueltos, tres en un envío: tres filas y un solo aviso que los cuenta.
select pg_temp.como('diseno_dis');
set local role authenticated;
select pg_temp.subir_dxf('dxf3', 'dxf', 'diseno_dis');
select pg_temp.subir_dxf('dxf4', 'dxf', 'diseno_dis');
select pg_temp.subir_dxf('dxf5', 'dxf', 'diseno_dis');
select public.registrar_dxf_codigo(pg_temp.id('dxf3'), current_setting('prueba.codigo'), 'Cartelas y refuerzos', 'cartela-a.DXF', pg_temp.id('env2'));
select public.registrar_dxf_codigo(pg_temp.id('dxf4'), current_setting('prueba.codigo'), 'Cartelas y refuerzos', 'cartela-b.dxf', pg_temp.id('env2'));
reset role;
-- Maestranza lee el aviso entre el segundo y el tercero: con el tercero vuelve sin leer.
update public.notificaciones set leida_en = now() where usuario_id = pg_temp.id('supervisor_mtz') and titulo like 'DXF nuevos%';
select pg_temp.como('diseno_dis');
set local role authenticated;
-- Otro archivo no se suma a un envío con otra descripción.
select test.debe_fallar($q$select public.registrar_dxf_codigo(pg_temp.id('dxf5'), current_setting('prueba.codigo'), 'Otra cosa', 'cartela-c.dxf', pg_temp.id('env2'))$q$,
  'un envío es de una sola descripción', 'Ese envío ya quedó con otros datos');
select public.registrar_dxf_codigo(pg_temp.id('dxf5'), current_setting('prueba.codigo'), 'Cartelas y refuerzos', 'cartela-c.dxf', pg_temp.id('env2'));
reset role;
select test.afirmar(
  (select count(*) from public.codigo_dxf where envio = pg_temp.id('env2') and ruta ~ '\.dxf$') = 3
  and pg_temp.avisos('supervisor_mtz', 'DXF nuevos') = 2 and pg_temp.avisos('supervisor_prd', 'DXF nuevos') = 0
  and pg_temp.cuerpo_aviso('supervisor_mtz') like '%Cartelas y refuerzos (3 archivos: cartela-a.DXF, cartela-b.dxf, cartela-c.dxf).%'
  and (select count(*) from public.notificaciones where usuario_id = pg_temp.id('supervisor_mtz') and leida_en is null
          and cuerpo like 'Cartelas y refuerzos (3 archivos%') = 1,
  'tres .dxf sueltos en un envío: tres archivos y un solo aviso que los cuenta: ' || coalesce(pg_temp.cuerpo_aviso('supervisor_mtz'), '(nada)'));

select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.afirmar((select count(*) from public.codigo_dxf where codigo_interno = current_setting('prueba.codigo')) = 4
  and (select count(*) from storage.objects where bucket_id = 'dxf-codigo' and name = current_setting('prueba.dxf1') || '.zip') = 1,
  'el supervisor de Maestranza ve el DXF y su archivo');
select test.debe_fallar($q$select public.quitar_dxf_codigo(pg_temp.id('dxf1'))$q$, 'pero no lo quita', 'diseno.codigos');
select test.debe_fallar($q$select pg_temp.subir_dxf('dxf2', 'zip', 'supervisor_mtz')$q$, 'ni sube DXF', 'row-level security');
reset role;
select pg_temp.como('supervisor_prd');
set local role authenticated;
-- Producción ya no los ve (2026-12-02): ni la lista ni el archivo.
select test.afirmar((select count(*) from public.codigo_dxf) = 0
  and (select count(*) from storage.objects where bucket_id = 'dxf-codigo') = 0,
  'el supervisor de Producción no ve los DXF ni sus archivos');
select test.afirmar(not public.puede_ver_dxf(), 'puede_ver_dxf() le dice que no a Producción');
reset role;
select pg_temp.como('supervisor_acb');
set local role authenticated;
select test.afirmar((select count(*) from public.codigo_dxf) = 0
  and (select count(*) from storage.objects where bucket_id = 'dxf-codigo') = 0, 'Acabados no ve los DXF');
reset role;
select pg_temp.como('gerente_gge');
set local role authenticated;
-- Gerencia los consulta desde la 20261126310000 (`diseno.ver_dxf`), sin subir ni quitar.
select test.afirmar((select count(*) from public.codigo_dxf where codigo_interno = current_setting('prueba.codigo')) = 4
  and (select count(*) from storage.objects where bucket_id = 'dxf-codigo' and name = current_setting('prueba.dxf1') || '.zip') = 1,
  'Gerencia consulta el DXF y su archivo');
select test.debe_fallar($q$select public.quitar_dxf_codigo(pg_temp.id('dxf1'))$q$, 'pero no lo quita', 'diseno.codigos');
reset role;

select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.debe_fallar($q$select public.quitar_dxf_envio(pg_temp.id('env2'))$q$, 'Maestranza no quita un envío', 'diseno.codigos');
reset role;
select pg_temp.como('diseno_dis');
set local role authenticated;
select test.afirmar(public.quitar_dxf_envio(pg_temp.id('env2')) = 3, 'Diseño quita los tres del envío de una vez');
select test.afirmar(public.quitar_dxf_envio(pg_temp.id('env2')) = 0, 'otra vez no quita nada más');
select public.quitar_dxf_codigo(pg_temp.id('dxf1'));
select test.debe_fallar($q$delete from public.codigo_dxf where id = pg_temp.id('dxf1')$q$, 'nadie borra la fila', 'permission denied');
reset role;
select test.afirmar((select quitado_por from public.codigo_dxf where id = pg_temp.id('dxf1')) = pg_temp.id('diseno_dis'),
  'quitado, queda con quién lo quitó');
select test.afirmar((select count(*) from public.codigo_dxf where envio = pg_temp.id('env2') and quitado_por = pg_temp.id('diseno_dis')) = 3,
  'el envío quitado queda entero en el historial, con quién lo quitó');
select test.afirmar((select count(*) from public.notificaciones where usuario_id = pg_temp.id('supervisor_mtz') and leida_en is null
                        and origen_tabla = 'codigo_dxf' and origen_id in (select id from public.codigo_dxf where envio = pg_temp.id('env2'))) = 0
  and (select count(*) from public.notificaciones where usuario_id = pg_temp.id('supervisor_mtz') and leida_en is null
          and origen_tabla = 'codigo_dxf' and origen_id = pg_temp.id('dxf1')) = 0,
  'quitado todo su envío, el aviso de Maestranza se cierra: ya no hay nada que bajar');
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select test.afirmar((select count(*) from storage.objects where bucket_id = 'dxf-codigo' and name = current_setting('prueba.dxf1') || '.zip') = 0,
  'y el archivo quitado ya no lo abre Maestranza');
reset role;

-- ============================================ 3. Recursos Humanos reparte las etapas
select pg_temp.como('diseno_dis');
set local role authenticated;
select test.debe_fallar($q$select public.etapas_de_siempre_codigo(current_setting('prueba.codigo'))$q$,
  'Diseño ya no arma el par', 'rrhh.tiempos_entrega_asignar');
reset role;
select pg_temp.como('recursos_humanos_rrhh');
set local role authenticated;
select test.afirmar(public.etapas_de_siempre_codigo(current_setting('prueba.codigo')) = 2, 'el botón de siempre arma dos etapas');
select test.debe_fallar($q$select public.etapas_de_siempre_codigo(current_setting('prueba.codigo'))$q$,
  'el mismo par no se arma dos veces', 'ya tiene las etapas de ese juego');
select test.afirmar(public.par_de_etapas_codigo(current_setting('prueba.codigo'), ' Caja ') = 2, 'otro juego de planos, otro par');
select public.guardar_etapa_codigo(null, current_setting('prueba.codigo'), 'Arenado y pintura', pg_temp.id('acb'), null, null);
reset role;
select test.afirmar(
  (select string_agg(e.nombre || '>' || a.codigo, ', ' order by e.orden) from public.codigo_etapas e join public.areas a on a.id = e.area_id
    where e.codigo_interno = current_setting('prueba.codigo') and e.quitada_en is null)
  = 'Habilitado>MTZ, Ensamblaje>PRD, Habilitado: Caja>MTZ, Ensamblaje: Caja>PRD, Arenado y pintura>ACB',
  'Habilitado de Maestranza y Ensamblaje de Producción por cada juego, y la de Acabados, en orden');
select test.afirmar(
  (select count(*) from public.notificaciones where usuario_id = pg_temp.id('supervisor_acb')
     and titulo like 'Etapa nueva para tu área: Arenado y pintura%') = 1,
  'a Acabados le llega el aviso de su etapa nueva');

-- ============================================ 4. Cada área agrega sus subetapas
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.guardar_etapa_de_area(null, null, pg_temp.etapa('Habilitado'), null, 'Corte de planchas', null, null);
select public.guardar_etapa_de_area(null, null, pg_temp.etapa('Habilitado'), null, 'Plegado  y rolado', null, null);
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, null, pg_temp.etapa('Ensamblaje'), null, 'Algo', null, null)$q$,
  'Maestranza no agrega subetapas a la etapa de Producción', 'es de otra área');
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, null, pg_temp.etapa('Corte de planchas'), null, 'Algo', null, null)$q$,
  'una subetapa no lleva subetapas', 'no lleva subetapas');
select test.debe_fallar($q$select public.guardar_etapa_de_area(pg_temp.etapa('Habilitado'), null, null, null, 'Otro nombre', null, null)$q$,
  'la etapa de Recursos Humanos la corrige Recursos Humanos', 'Recursos Humanos');
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.etapa('Habilitado'), null, 'Otro', pg_temp.id('mtz'), null, null)$q$,
  'ni por la función de Recursos Humanos', 'rrhh.tiempos_entrega_asignar');
reset role;

select pg_temp.como('supervisor_acb');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, current_setting('prueba.codigo'), null, pg_temp.id('acb'), 'Otra de Acabados', null, null)$q$,
  'Acabados ya no agrega etapas de arriba', 'las arma Recursos Humanos');
select public.guardar_etapa_de_area(null, null, pg_temp.etapa('Arenado y pintura'), null, 'Arenado', null, null);
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.etapa('Corte de planchas'))$q$,
  'ni quita las de Maestranza', 'el supervisor de su área');
reset role;

select pg_temp.como('comprador_log');
set local role authenticated;
select test.debe_fallar($q$select public.guardar_etapa_de_area(null, null, pg_temp.etapa('Arenado y pintura'), null, 'Algo', null, null)$q$,
  'Logística no agrega etapas', 'supervisor de esa área');
reset role;

select test.afirmar(
  (select count(*) from public.codigo_etapas e where e.padre_id = pg_temp.etapa('Habilitado') and e.de_area and e.area_id = pg_temp.id('mtz')) = 2
  and (select not de_area and padre_id is null from public.codigo_etapas where id = pg_temp.etapa('Arenado y pintura'))
  and (select count(*) from public.codigo_etapas where id = pg_temp.etapa('Plegado y rolado')) = 1,
  'las subetapas de Maestranza quedan debajo de su Habilitado, y la de Acabados arriba, como etapa de Recursos Humanos');

-- Recursos Humanos no quita una etapa con subetapas, ni le cambia el área; Diseño no toca nada.
select pg_temp.como('diseno_dis');
set local role authenticated;
select test.debe_fallar($q$select public.mover_etapa_codigo(pg_temp.etapa('Ensamblaje'), true)$q$,
  'Diseño no mueve etapas', 'Recursos Humanos');
reset role;
-- Recursos Humanos no lee la tabla: trabaja con las etapas que le da su pantalla.
select set_config('prueba.e_hab', pg_temp.etapa('Habilitado')::text, true),
       set_config('prueba.e_ens', pg_temp.etapa('Ensamblaje')::text, true);
select pg_temp.como('recursos_humanos_rrhh');
set local role authenticated;
select test.debe_fallar($q$select public.quitar_etapa_codigo(pg_temp.id('e_hab'))$q$,
  'Recursos Humanos no quita el Habilitado con subetapas', 'primero las quita su supervisor');
select test.debe_fallar($q$select public.guardar_etapa_codigo(pg_temp.id('e_hab'), null, 'Habilitado', pg_temp.id('prd'), null, null)$q$,
  'ni le cambia el área con subetapas', 'no se cambia de área');
-- Mover entre hermanas: el Ensamblaje sube sobre el Habilitado.
select public.mover_etapa_codigo(pg_temp.id('e_ens'), true);
reset role;
select test.afirmar(
  (select orden from public.codigo_etapas where id = pg_temp.etapa('Ensamblaje'))
    < (select orden from public.codigo_etapas where id = pg_temp.etapa('Habilitado')),
  'Recursos Humanos mueve las etapas de arriba');

select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.mover_etapa_codigo(pg_temp.etapa('Plegado y rolado'), true);
reset role;
select test.afirmar(
  (select orden from public.codigo_etapas where id = pg_temp.etapa('Plegado y rolado'))
    < (select orden from public.codigo_etapas where id = pg_temp.etapa('Corte de planchas')),
  'y Maestranza sube su subetapa sobre su hermana');

-- ============================================ 5. El avance, a mano
-- Etapas de arriba: Ensamblaje (0), Habilitado con 2 subetapas (una terminada:
-- 50), Habilitado: Caja (0), Ensamblaje: Caja (0), Arenado y pintura con su
-- única subetapa terminada y ella también terminada (100). Sin reportes. Resto = (0 + 50 + 0 + 0 + 100) / 5 = 30; 5 etapas, 1 terminada.
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.etapa('Corte de planchas'), 'FIN', (now() at time zone 'America/Lima')::date, null);
reset role;
select pg_temp.como('supervisor_acb');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.etapa('Arenado'), 'FIN', (now() at time zone 'America/Lima')::date, null);
-- La etapa que le dio Recursos Humanos también la marca el supervisor de Acabados.
select public.marcar_etapa_codigo(pg_temp.etapa('Arenado y pintura'), 'FIN', (now() at time zone 'America/Lima')::date, null);
reset role;
select test.afirmar(
  (select round(resto, 2) = 30 and etapas = 5 and etapas_terminadas = 1 and resto_por = 'ETAPAS'
     from public.codigo_interno_avance_calculado(current_setting('prueba.codigo'))),
  'el avance cuenta las 5 etapas de arriba; el Habilitado vale el promedio de sus subetapas (50)');

select pg_temp.como('diseno_dis');
set local role authenticated;
select test.afirmar(
  (select etapas = 5 and etapas_terminadas = 1 from public.codigos_internos_de_diseno() where codigo = current_setting('prueba.codigo')),
  'la lista de Diseño cuenta las mismas etapas de arriba');
reset role;

-- Maestranza quita su subetapa; ahí Recursos Humanos ya puede quitar el Habilitado.
select pg_temp.como('supervisor_mtz');
set local role authenticated;
select public.quitar_etapa_codigo(pg_temp.etapa('Corte de planchas'));
select public.quitar_etapa_codigo(pg_temp.etapa('Plegado y rolado'));
reset role;
select pg_temp.como('recursos_humanos_rrhh');
set local role authenticated;
select public.quitar_etapa_codigo(pg_temp.id('e_hab'));
select test.debe_fallar($q$delete from public.codigo_etapas where codigo_interno = current_setting('prueba.codigo')$q$,
  'nadie borra etapas', 'permission denied');
reset role;
select test.afirmar(
  (select count(*) from public.codigo_etapas where codigo_interno = current_setting('prueba.codigo') and quitada_en is null) = 5,
  'quitadas, no borradas: quedan Ensamblaje, el par de la caja y Arenado y pintura con su subetapa');

rollback;
