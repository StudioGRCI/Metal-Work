-- Migración 20261203800000: tres detalles de los avisos que venían de antes.
--
--   A. El material que pasa de accesorios a consumibles deja libre al RQ que solo
--      se pasaba por él: Almacén recibe «Ya puedes revisar», una vez. El que sigue
--      pasándose por otro insumo no recibe nada.
--   B. Lo mismo si la categoría entera cambia de almacén, también para el insumo
--      nuevo (sin material) que se pidió en esa categoría.
--   C. «Requerimiento anulado» no le llega a Logística del RQ que espera el
--      visto, aunque Almacén lo hubiera recibido antes de que una corrección lo
--      frenara; a Almacén, solo si ya lo había recibido. Del libre, a los dos.
--   D. Quien recibe un aviso solo marca si lo leyó: no cambia el título, el
--      texto, la ruta, el origen ni a quién va.
--
-- Cada paso con el puesto que lo hace y `set local role authenticated`. La
-- categoría la cambia solo el administrador del sistema (`configuracion.editar`
-- no lo tiene otro puesto, docs/PERMISOS.md). Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000545', 'PRUEBAS 545 S.A.C.' where not exists (select 1 from public.empresa);

do $$
declare v text; v_id uuid; v_und uuid := (select id from public.unidades_medida where codigo = 'UND');
begin
  foreach v in array array['REQUERIMIENTOS:REQ', 'ALMACENERO:ALM', 'COMPRADOR:LOG', 'DISENO:DIS', 'ADMIN:ADM'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.545@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 545', lower(replace(v, ':', '.')) || '.545@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.area_mtz', (select id::text from public.areas where codigo = 'MTZ'), true);
  perform set_config('prueba.acc', (select id::text from public.categorias_material
                                     where activo and almacen = 'ACCESORIOS' order by codigo limit 1), true);
  perform set_config('prueba.con', (select id::text from public.categorias_material
                                     where activo and almacen = 'CONSUMIBLES' order by codigo limit 1), true);
  foreach v in array array['a1', 'a2', 'b1', 'b2', 'd1', 'd2', 'd3', 'c3'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;

  -- Una categoría propia de accesorios, para cambiarle el almacén sin tocar las
  -- del catálogo.
  insert into public.categorias_material (codigo, nombre, almacen)
  values ('CHK545-ACC', 'Accesorios de prueba 545', 'ACCESORIOS') returning id::text into v;
  perform set_config('prueba.cat', v, true);

  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values
    ('CHK545-PLA', 'Plancha LAF 3 mm (prueba 545)',
     (select id from public.categorias_material where activo and almacen = 'MATERIA_PRIMA' order by codigo limit 1), v_und),
    ('CHK545-FAR', 'Faro LED (prueba 545)', current_setting('prueba.acc')::uuid, v_und),
    ('CHK545-LAM', 'Lámpara de techo (prueba 545)', current_setting('prueba.cat')::uuid, v_und);
  foreach v in array array['PLA', 'FAR', 'LAM'] loop
    perform set_config('prueba.' || lower(v), (select id::text from public.materiales where codigo = 'CHK545-' || v), true);
  end loop;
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
create or replace function pg_temp.linea(p_material text, p_cantidad numeric) returns jsonb language sql as $$
  select jsonb_build_object('material_id', current_setting('prueba.' || p_material), 'cantidad', p_cantidad);
$$;
create or replace function pg_temp.estado(p_rq text, p_item int) returns text language sql as $$
  select estado from public.metrado_de_requerimientos(array[current_setting('prueba.' || p_rq)::uuid]) where item = p_item;
$$;
-- Los avisos de un RQ que le llegaron a un puesto, leídos como `postgres`.
create or replace function pg_temp.a(p_quien text, p_rq text, p_titulo text) returns int language sql as $$
  select count(*)::int from public.notificaciones
   where usuario_id = current_setting('prueba.' || p_quien)::uuid and origen_id = current_setting('prueba.' || p_rq)::uuid
     and titulo like p_titulo || '%';
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Diseño carga el metrado de tres unidades: 10 planchas cada una ----------------------
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(null, 'CHK_545_U1', pg_temp.id('pla'), 10, null, 'Planchas del piso');
  perform public.guardar_material_codigo(null, 'CHK_545_U2', pg_temp.id('pla'), 10, null, 'Planchas del piso');
  perform public.guardar_material_codigo(null, 'CHK_545_U3', pg_temp.id('pla'), 10, null, 'Planchas del piso');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;

-- Requerimientos pide -------------------------------------------------------------------
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  -- A1 pide solo un faro, que no está en el metrado: se pasa entero.
  perform public.emitir_requerimiento(pg_temp.id('a1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U1',
    'Faros para la unidad', null, jsonb_build_array(pg_temp.linea('far', 2)));
  -- A2 pide 12 planchas de 10 y un faro: se pasa por los dos.
  perform public.emitir_requerimiento(pg_temp.id('a2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U2',
    'Planchas y un faro para la unidad', null, jsonb_build_array(pg_temp.linea('pla', 12), pg_temp.linea('far', 1)));
  -- B1 pide una lámpara de la categoría propia, de accesorios.
  perform public.emitir_requerimiento(pg_temp.id('b1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U3',
    'Lámpara del techo de la unidad', null, jsonb_build_array(pg_temp.linea('lam', 1)));
  -- B2 pide un material nuevo de esa categoría: el metrado no lo puede tener.
  perform public.emitir_requerimiento(pg_temp.id('b2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U3',
    'Cinta reflectiva para la unidad', null, jsonb_build_array(jsonb_build_object(
      'descripcion', 'Cinta reflectiva de prueba 545, que no está en el catálogo', 'cantidad', 3,
      'unidad_medida_id', (select id from public.unidades_medida where codigo = 'UND'), 'categoria_id', pg_temp.id('cat'))));
  -- D1 se pasa (12 de 10) y se anula esperando el visto; D2 entra (5 de 10) y se anula libre.
  perform public.emitir_requerimiento(pg_temp.id('d1'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U1',
    'Planchas para el piso', null, jsonb_build_array(pg_temp.linea('pla', 12)));
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;

select test.afirmar(pg_temp.estado('a1', 1) = 'SIN_SUSTENTO' and pg_temp.estado('a2', 1) = 'SIN_SUSTENTO'
                    and pg_temp.estado('a2', 2) = 'SIN_SUSTENTO' and pg_temp.estado('b1', 1) = 'SIN_SUSTENTO'
                    and pg_temp.estado('b2', 1) = 'SIN_SUSTENTO' and pg_temp.estado('d1', 1) = 'SIN_SUSTENTO',
                    'A1, A2, B1, B2 y D1 se pasan del metrado y esperan el visto');
select test.afirmar(pg_temp.a('almacenero', x, '') = 0, x || ' espera el visto: a Almacén no le llegó nada')
  from unnest(array['a1', 'a2', 'b1', 'b2', 'd1']) x;

-- A. Diseño pasa el faro a consumibles, desde el catálogo de materiales ----------------
select pg_temp.como('diseno');
set local role authenticated;
do $$
declare v int;
begin
  update public.materiales set categoria_id = pg_temp.id('con') where id = pg_temp.id('far');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Diseño cambia la categoría del faro con su rol (una fila)');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.estado('a1', 1) = 'NO_APLICA' and pg_temp.a('almacenero', 'a1', 'Ya puedes revisar: ') = 1,
                    'A1 quedó libre: a Almacén le llegó «Ya puedes revisar» una vez');
select test.afirmar(pg_temp.estado('a2', 2) = 'NO_APLICA' and pg_temp.estado('a2', 1) = 'SIN_SUSTENTO'
                    and pg_temp.a('almacenero', 'a2', '') = 0,
                    'A2 sigue pasándose por las planchas: a Almacén no le llegó nada');
-- Ida y vuelta: el aviso no se repite.
select pg_temp.como('diseno');
set local role authenticated;
update public.materiales set categoria_id = pg_temp.id('acc') where id = pg_temp.id('far');
reset role;
set constraints all immediate;
set constraints all deferred;
select pg_temp.como('diseno');
set local role authenticated;
update public.materiales set categoria_id = pg_temp.id('con') where id = pg_temp.id('far');
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a('almacenero', 'a1', '') = 1,
                    'El faro va a accesorios y vuelve a consumibles: A1 no recibe un segundo aviso');
-- Otra cosa del material (su descripción) no mira nada.
select pg_temp.como('diseno');
set local role authenticated;
update public.materiales set descripcion = 'Plancha LAF 3 mm, prueba 545' where id = pg_temp.id('pla');
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a('almacenero', 'a2', '') = 0, 'Cambiar la descripción de la plancha no le avisa nada a Almacén de A2');

-- B. La categoría propia pasa de accesorios a consumibles ------------------------------
select pg_temp.como('admin');
set local role authenticated;
do $$
declare v int;
begin
  update public.categorias_material set almacen = 'CONSUMIBLES' where id = pg_temp.id('cat');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'El administrador del sistema cambia el almacén de la categoría (una fila)');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.estado('b1', 1) = 'NO_APLICA' and pg_temp.a('almacenero', 'b1', 'Ya puedes revisar: ') = 1,
                    'B1 quedó libre porque su categoría pasó a consumibles: a Almacén le llegó «Ya puedes revisar»');
select test.afirmar(pg_temp.estado('b2', 1) = 'NO_APLICA' and pg_temp.a('almacenero', 'b2', 'Ya puedes revisar: ') = 1,
                    'B2, el insumo nuevo de esa categoría, también quedó libre: a Almacén le llegó «Ya puedes revisar»');

-- C. Anular el RQ frenado y el libre -----------------------------------------------------
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('d2'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U2',
    'Planchas para el techo', null, jsonb_build_array(pg_temp.linea('pla', 5)));
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
-- D2 cuenta después de A2 (12 + 5 de 10): se pasa. Diseño amplía el metrado a 20.
select pg_temp.como('diseno');
set local role authenticated;
do $$ begin
  perform public.guardar_material_codigo(
    (select c.id from public.codigo_materiales c
      where c.codigo_interno = 'CHK_545_U2' and c.material_id = pg_temp.id('pla') and c.quitado_en is null),
    'CHK_545_U2', pg_temp.id('pla'), 20, null, 'Planchas del piso y del techo');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.estado('d2', 1) = 'EN_METRADO' and pg_temp.a('almacenero', 'd2', 'Ya puedes revisar: ') = 1,
                    'D2 quedó libre con el metrado ampliado: a Almacén le llegó «Ya puedes revisar»');
-- D3 entra (4 de 10 en U3) y Almacén lo recibe; una corrección lo sube a 11 y lo frena.
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.emitir_requerimiento(pg_temp.id('d3'), 'OPERACION', pg_temp.id('area_mtz'), 'CHK_545_U3',
    'Planchas para el piso', null, jsonb_build_array(pg_temp.linea('pla', 4)));
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('justificantes-correccion', current_setting('prueba.d3') || '/' || current_setting('prueba.c3') || '.pdf',
  current_setting('prueba.requerimientos'), '{"mimetype":"application/pdf","size":1000}'::jsonb);
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.corregir_requerimiento(pg_temp.id('c3'), pg_temp.id('d3'), 'El piso lleva más planchas por el refuerzo',
    pg_temp.id('d3') || '/' || pg_temp.id('c3') || '.pdf', 'justificante.pdf', '{"lineas":[{"item":1,"cantidad":11}]}'::jsonb);
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a('almacenero', 'd3', 'Requerimiento por revisar: ') = 1 and pg_temp.estado('d3', 1) = 'SIN_SUSTENTO',
                    'D3 le llegó a Almacén y la corrección lo frenó (11 de 10)');
select pg_temp.como('requerimientos');
set local role authenticated;
do $$ begin
  perform public.anular_requerimiento(pg_temp.id('d3'), 'Se registra otro con el sustento');
  perform public.anular_requerimiento(pg_temp.id('d1'), 'Se pidió de más, se registra otro');
  perform public.anular_requerimiento(pg_temp.id('d2'), 'Ya no hace falta para el techo');
end $$;
reset role;
set constraints all immediate;
set constraints all deferred;
select test.afirmar(pg_temp.a('comprador', 'd1', 'Requerimiento anulado: ') = 0 and pg_temp.a('almacenero', 'd1', '') = 0,
                    'D1 se anuló esperando el visto: «Requerimiento anulado» no le llegó a Logística ni a Almacén');
select test.afirmar(pg_temp.a('comprador', 'd3', 'Requerimiento anulado: ') = 0 and pg_temp.a('almacenero', 'd3', 'Requerimiento anulado: ') = 1,
                    'D3 esperaba el visto pero Almacén ya lo tenía: «anulado» le llegó a Almacén y no a Logística');
select test.afirmar(pg_temp.a('comprador', 'd2', 'Requerimiento anulado: ') = 1 and pg_temp.a('almacenero', 'd2', 'Requerimiento anulado: ') = 1,
                    'D2 ya estaba libre: «Requerimiento anulado» le llegó a Logística y a Almacén');

-- D. Del aviso, quien lo recibe solo marca si lo leyó -----------------------------------
do $$ begin
  perform set_config('prueba.aviso', (select id::text from public.notificaciones
                                        where usuario_id = pg_temp.id('almacenero') and origen_id = pg_temp.id('a1')), true);
end $$;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar(format('update public.notificaciones set %s where id = %L', x, current_setting('prueba.aviso')),
                        'Almacén no puede cambiar ' || x || ' de su aviso', 'permission denied')
  from unnest(array['titulo = ''Requerimiento por revisar: otro''', 'cuerpo = ''otro''', 'ruta = ''/otra''',
                    'origen_id = null', 'origen_tabla = null', 'creado_en = now()',
                    format('usuario_id = %L', current_setting('prueba.comprador'))]) x;
do $$
declare v int;
begin
  update public.notificaciones set leida_en = now() where id = current_setting('prueba.aviso')::uuid;
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Almacén marca leído su aviso (una fila), como «Marcar leído» de la pantalla');
end $$;
reset role;
select pg_temp.como('comprador');
set local role authenticated;
do $$
declare v int;
begin
  update public.notificaciones set leida_en = null where id = current_setting('prueba.aviso')::uuid;
  get diagnostics v = row_count;
  perform test.afirmar(v = 0, 'Logística no toca el aviso de Almacén (cero filas)');
end $$;
reset role;
select test.afirmar((select titulo = 'Ya puedes revisar: ' || (select numero from public.requerimientos where id = pg_temp.id('a1'))
                            and leida_en is not null
                       from public.notificaciones where id = current_setting('prueba.aviso')::uuid),
                    'El aviso de A1 conserva su título y quedó leído');
select test.afirmar(not has_column_privilege('authenticated', 'public.notificaciones', x, 'UPDATE'),
                    'authenticated no escribe notificaciones.' || x)
  from unnest(array['id', 'usuario_id', 'titulo', 'cuerpo', 'ruta', 'origen_tabla', 'origen_id', 'creado_en']) x;
select test.afirmar(not has_table_privilege(x, 'public.notificaciones', 'UPDATE')
                    and not has_column_privilege(x, 'public.notificaciones', 'leida_en', 'UPDATE'),
                    x || ' no escribe notificaciones')
  from unnest(array['anon']) x;

rollback;
