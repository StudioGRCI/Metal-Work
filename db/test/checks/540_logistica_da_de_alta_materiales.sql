-- Logística da de alta el material que no está en el catálogo (migración
-- 20261203100000): lo da de alta Logística (`compras.crear`, no Administración)
-- con su código provisional y su aviso a Almacén; el mismo nombre en la misma
-- unidad devuelve el que ya estaba; el mismo envío repetido no duplica; quien no
-- compra no entra, y Logística sigue sin poder corregir el catálogo por su cuenta.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR', 'ADMINISTRACION', 'ALMACENERO', 'TESORERIA'] loop
    v_id := test.crear_usuario(v, 'Check 540', lower(v) || '.540@prueba.local', v);
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  perform set_config('prueba.cat', (select id::text from public.categorias_material where activo order by codigo limit 1), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where activo order by codigo limit 1), true);
  perform set_config('prueba.und2', (select id::text from public.unidades_medida where activo order by codigo desc limit 1), true);
  perform set_config('prueba.mat1', gen_random_uuid()::text, true);
  perform set_config('prueba.mat2', gen_random_uuid()::text, true);
  perform set_config('prueba.mat3', gen_random_uuid()::text, true);
  perform set_config('prueba.mat4', gen_random_uuid()::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;

set local role authenticated;

-- ============================================ 1. Logística da de alta
do $$
declare r record;
begin
  perform pg_temp.como('comprador');
  select * into r from public.logistica_alta_material(
    current_setting('prueba.mat1')::uuid, '  Disco de corte   norma 540 ', current_setting('prueba.cat')::uuid,
    current_setting('prueba.und')::uuid, null);
  perform test.afirmar(r.material_id = current_setting('prueba.mat1')::uuid and not r.ya_estaba, 'el material nuevo se da de alta');
  perform test.afirmar(r.descripcion = 'Disco de corte   norma 540' and r.codigo like 'PROV-%',
    'queda con el nombre recortado y su código provisional');
  perform test.afirmar((select m.activo and not m.unidad_pendiente and m.creado_por = current_setting('prueba.comprador')::uuid
                          and m.observaciones like 'Dado de alta por Logística%'
                          from public.materiales m where m.id = current_setting('prueba.mat1')::uuid),
    'queda activo, con su unidad, a nombre de Logística y con la nota de quién lo dio de alta');
end $$;

-- Almacén recibe el aviso; Logística, que lo dio de alta, no.
do $$
begin
  perform pg_temp.como('almacenero');
  perform test.afirmar((select count(*) from public.notificaciones n
                         where n.origen_tabla = 'materiales' and n.origen_id = current_setting('prueba.mat1')::uuid
                           and n.usuario_id = current_setting('prueba.almacenero')::uuid) = 1,
    'a Almacén le llega el aviso del material nuevo');
  perform pg_temp.como('comprador');
  perform test.afirmar((select count(*) from public.notificaciones n
                         where n.origen_tabla = 'materiales' and n.origen_id = current_setting('prueba.mat1')::uuid
                           and n.usuario_id = current_setting('prueba.comprador')::uuid) = 0,
    'Logística no se avisa a sí misma');
end $$;

-- ============================================ 2. No se duplica
do $$
declare r record; v_antes int;
begin
  perform pg_temp.como('comprador');
  -- El mismo envío otra vez (la respuesta se perdió): el mismo material, sin otro aviso.
  select * into r from public.logistica_alta_material(
    current_setting('prueba.mat1')::uuid, 'DISCO DE CORTE NORMA 540', current_setting('prueba.cat')::uuid,
    current_setting('prueba.und')::uuid, null);
  perform test.afirmar(r.material_id = current_setting('prueba.mat1')::uuid and not r.ya_estaba, 'el mismo envío devuelve el mismo material');
  -- El mismo nombre en la misma unidad con otro envío: el que ya estaba.
  select * into r from public.logistica_alta_material(
    current_setting('prueba.mat2')::uuid, 'disco de corte norma   540', current_setting('prueba.cat')::uuid,
    current_setting('prueba.und')::uuid, null);
  perform test.afirmar(r.material_id = current_setting('prueba.mat1')::uuid and r.ya_estaba, 'el mismo nombre en la misma unidad devuelve el que ya estaba');
  -- Una tilde de más o de menos tampoco abre otro material.
  select * into r from public.logistica_alta_material(
    gen_random_uuid(), 'Disco de córte norma 540', current_setting('prueba.cat')::uuid,
    current_setting('prueba.und')::uuid, null);
  perform test.afirmar(r.material_id = current_setting('prueba.mat1')::uuid and r.ya_estaba, 'con una tilde distinta es el mismo material');
  perform test.afirmar((select count(*) from public.materiales m where public.nombre_de_material(m.descripcion) = 'DISCO DE CORTE NORMA 540') = 1,
    'no queda un segundo material con el mismo nombre');
  -- El mismo id con otra unidad no se da por guardado.
  perform test.debe_fallar(format(
    $q$select * from public.logistica_alta_material(%L::uuid, 'Disco de corte norma 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat1'), current_setting('prueba.cat'), current_setting('prueba.und2')),
    'ya quedó registrado');
  -- El mismo id con otra categoría tampoco se da por guardado.
  perform test.debe_fallar(format(
    $q$select * from public.logistica_alta_material(%L::uuid, 'Disco de corte norma 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat1'), (select id from public.categorias_material where activo and id <> current_setting('prueba.cat')::uuid limit 1),
    current_setting('prueba.und')), 'ya quedó registrado');
  perform test.afirmar(r.unidad is not null, 'devuelve el código de la unidad');
  -- Con otra unidad es otro material.
  select * into r from public.logistica_alta_material(
    current_setting('prueba.mat3')::uuid, 'Disco de corte norma 540', current_setting('prueba.cat')::uuid,
    current_setting('prueba.und2')::uuid, null);
  perform test.afirmar(current_setting('prueba.und') = current_setting('prueba.und2')
                       or (r.material_id = current_setting('prueba.mat3')::uuid and not r.ya_estaba),
    'con otra unidad se da de alta aparte');
end $$;

-- ============================================ 3. Lo que se rechaza
do $$
declare v_cat text := current_setting('prueba.cat'); v_und text := current_setting('prueba.und');
begin
  perform pg_temp.como('comprador');
  perform test.debe_fallar(format($q$select * from public.logistica_alta_material(%L::uuid, 'ab', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat4'), v_cat, v_und), 'Escribe cómo se llama');
  perform test.debe_fallar(format($q$select * from public.logistica_alta_material(%L::uuid, 'Tornillo 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat4'), gen_random_uuid(), v_und), 'Elige la categoría');
  perform test.debe_fallar(format($q$select * from public.logistica_alta_material(%L::uuid, 'Tornillo 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat4'), v_cat, gen_random_uuid()), 'Elige la unidad');
  -- Quien no compra, y Administración (su material lo resuelve Almacén en el RQ), no entran.
  perform pg_temp.como('tesoreria');
  perform test.debe_fallar(format($q$select * from public.logistica_alta_material(%L::uuid, 'Tornillo 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat4'), v_cat, v_und), 'permiso');
  perform pg_temp.como('administracion');
  perform test.debe_fallar(format($q$select * from public.logistica_alta_material(%L::uuid, 'Tornillo 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat4'), v_cat, v_und), 'es de Logística');
  perform pg_temp.como('almacenero');
  perform test.debe_fallar(format($q$select * from public.logistica_alta_material(%L::uuid, 'Tornillo 540', %L::uuid, %L::uuid, null)$q$,
    current_setting('prueba.mat4'), v_cat, v_und), 'permiso');
  perform test.afirmar(not exists (select 1 from public.materiales m where m.descripcion = 'Tornillo 540'), 'ninguno de esos intentos dejó un material');
end $$;

-- ============================================ 4. El catálogo sigue siendo de Diseño
do $$
begin
  perform pg_temp.como('comprador');
  perform test.afirmar(exists (select 1 from public.materiales m where m.id = current_setting('prueba.mat1')::uuid),
    'Logística ve el material que dio de alta (el catálogo lo lee quien tiene sesión)');
  perform test.debe_fallar(format($q$insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values ('X540', 'A mano 540', %L::uuid, %L::uuid)$q$,
    current_setting('prueba.cat'), current_setting('prueba.und')), 'row-level security');
  update public.materiales set descripcion = 'Cambiado a mano' where id = current_setting('prueba.mat1')::uuid;
  perform test.afirmar((select descripcion from public.materiales where id = current_setting('prueba.mat1')::uuid) = 'Disco de corte   norma 540',
    'Logística no corrige el catálogo por su cuenta (el UPDATE no toca nada)');
end $$;

reset role;
rollback;
