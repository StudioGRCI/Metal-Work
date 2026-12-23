-- El diseño de cada código interno, en una imagen o en el PDF del plano (migración
-- 20261231100000, pedida por StudioGRCI el 2026-12-23: «permite en trámites agregar
-- diseños a los códigos internos para poner una imagen» y «más que imagen, diseño
-- de los códigos internos»).
--
--   1. El Tramitador sube una imagen a su carpeta y la pone en un código: queda
--      vigente, con el tipo y el tamaño que guardó Storage. El mismo envío otra
--      vez no duplica, y el código escrito con espacios o minúsculas es el mismo.
--   2. La cambia por un plano en PDF (la imagen de su primera hoja y el PDF
--      completo): la anterior queda quitada (por quién y cuándo), no se borra, y
--      sigue sin poder quitarse de Storage. El PDF que no subió, el de otra
--      cuenta, el que no es un PDF o pesa más de 20 MB, y el que ya es de otro
--      código, no van.
--   3. Lo que se rechaza: la imagen vista vieja (otra persona la cambió), una ruta
--      de otra cuenta, una que no está en Storage, una ya usada (en ese código o en
--      otro), y un código que no es de una unidad: PLANTA, OFICINA, TODOS LOS
--      ACTIVOS, el número de una OT o uno que nadie conoce.
--   4. Quitar: solo la que la pantalla mostraba; repetido, lo de antes.
--   5. La lista: las unidades registradas con su placa y su cliente, el código que
--      solo está en otros documentos, y la imagen con quién la puso. Si a la unidad
--      le corrigen el código, la imagen sigue en la lista con el de antes, para
--      poder quitarla.
--   6. Quién ve y quién escribe: Gerencia, Administración, Contabilidad, Diseño,
--      Almacén, Calidad y la supervisión de cada área ven la tabla y la imagen
--      anotada; Portería no ve nada. El PDF completo, solo quien ve la documentación
--      o los planos de todas las áreas: la supervisión de un área, no. La suelta, solo su dueño, que la quita. Nadie
--      más sube, pone ni quita (salvo el administrador: la política de subir y la
--      función aceptan a los mismos), `anon` no ejecuta y nadie escribe la tabla
--      directo.
--
-- Con la cuenta del puesto y `set local role authenticated`; con la del
-- administrador, solo que la política y la función coincidan.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

-- Storage, como en Supabase: con RLS y con lo que `authenticated` puede hacer ahí.
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid; v_cliente uuid;
begin
  foreach v in array array['TRAMITADOR:tra', 'TRAMITADOR:trb', 'GERENTE:gerente', 'ADMINISTRACION:administracion', 'DISENO_LIDER:diseno',
                           'ALMACENERO:almacen', 'CALIDAD:calidad', 'SUPERVISOR:supervisor', 'CONTABILIDAD:contabilidad', 'PORTERO:porteria', 'ADMIN:admin'] loop
    v_id := test.crear_usuario(initcap(split_part(v, ':', 2)), 'Check 594', split_part(v, ':', 2) || '.594@prueba.local', split_part(v, ':', 1));
    perform set_config('prueba.' || split_part(v, ':', 2), v_id::text, true);
  end loop;
  foreach v in array array['f1', 'f2', 'f3', 'f4', 'p2', 'p3', 'p4', 'p5', 'suelta', 'baja', 'ajena', 'corregida', 'deladmin'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20999594011', 'CLIENTE DE PRUEBA 594 S.A.C.') returning id into v_cliente;
  insert into public.unidades (codigo_interno, tipo_vehiculo, placa, marca, modelo, cliente_id, activo) values
    ('CHK594_A_1_26/01', 'VOLQUETE', 'CHK594', 'MARCA', 'MODELO', v_cliente, true),
    ('CHK594 B 1 26/02', 'VOLQUETE', null, null, null, v_cliente, true),
    ('CHK594_CORREGIDO', 'VOLQUETE', null, null, null, v_cliente, true),
    ('CHK594_INACTIVA', 'VOLQUETE', null, null, null, v_cliente, false);
  -- Uno que solo está en un plano de Diseño, y uno que solo está en un plano anulado.
  insert into public.codigo_planos (codigo_interno, numero, nombre, area_id, creado_por)
  values ('CHK594_SOLO_PLANO', '001', 'Chasis', (select id from public.areas where codigo = 'MTZ'), current_setting('prueba.diseno')::uuid);
  insert into public.codigo_planos (codigo_interno, numero, nombre, area_id, creado_por, anulado_en, anulado_por, motivo_anulacion)
  values ('CHK594_PLANO_ANULADO', '001', 'Chasis', (select id from public.areas where codigo = 'MTZ'), current_setting('prueba.diseno')::uuid,
          now(), current_setting('prueba.diseno')::uuid, 'Código equivocado');
  -- Y uno que solo está en una compra anulada.
  insert into public.ordenes_compra_materiales (proveedor, referencia, origen, motivo, creado_por, numero, codigo_interno, aprobacion, anulada_en, anulada_por, motivo_anulacion)
  values ('Anulado de prueba 594', 'REF-594', 'DIRECTA', 'Compra anulada del check 594', current_setting('prueba.administracion')::uuid, 'OC-9594-MW',
          'CHK594_OC_ANULADA', 'ANULADA', now(), current_setting('prueba.administracion')::uuid, 'Anulada en el check 594');
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', current_setting('prueba.' || p_clave), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', current_setting('prueba.' || p_clave), 'role', 'authenticated')::text, true);
end $$;
-- La ruta de una imagen: {cuenta}/{imagen}.jpg
create or replace function pg_temp.ruta(p_dueno text, p_foto text) returns text language sql as $$
  select current_setting('prueba.' || p_dueno) || '/' || current_setting('prueba.' || p_foto) || '.jpg';
$$;
-- Lo que hace Storage al subir, con la sesión puesta: pasa por la política de subir.
create or replace function pg_temp.subir(p_dueno text, p_foto text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('imagenes-codigo', pg_temp.ruta(p_dueno, p_foto),
          current_setting('prueba.' || p_dueno)::uuid, current_setting('prueba.' || p_dueno),
          jsonb_build_object('mimetype', 'image/jpeg', 'size', 184113));
$$;
-- Un PDF: {cuenta}/{archivo}.pdf, con el tipo y el peso que diría Storage.
create or replace function pg_temp.pdf(p_dueno text, p_pdf text) returns text language sql as $$
  select current_setting('prueba.' || p_dueno) || '/' || current_setting('prueba.' || p_pdf) || '.pdf';
$$;
create or replace function pg_temp.subir_pdf(p_dueno text, p_pdf text, p_tipo text default 'application/pdf', p_peso bigint default 1048576) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('imagenes-codigo', pg_temp.pdf(p_dueno, p_pdf), current_setting('prueba.' || p_dueno)::uuid, current_setting('prueba.' || p_dueno),
          jsonb_build_object('mimetype', p_tipo, 'size', p_peso));
$$;
create or replace function pg_temp.vigente(p_codigo text) returns text language sql as $$
  select ruta from public.codigo_imagenes where codigo_interno = p_codigo and quitada_en is null;
$$;

-- ============================================ 6a. Nadie más sube, pone ni quita (antes de todo)
do $$
declare v text;
begin
  foreach v in array array['gerente', 'administracion', 'diseno', 'almacen', 'calidad', 'supervisor', 'contabilidad', 'porteria'] loop
    perform pg_temp.como(v);
    set local role authenticated;
    perform test.debe_fallar(format('select pg_temp.subir(%L, %L)', v, 'ajena'), v || ' no sube imágenes de un código', 'row-level security');
    perform test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', 'CHK594_A_1_26/01', pg_temp.ruta(v, 'ajena')),
      v || ' no pone la imagen', 'tramites.gestionar');
    perform test.debe_fallar($q$select public.quitar_imagen_de_codigo('CHK594_A_1_26/01', 'x')$q$, v || ' no la quita', 'tramites.gestionar');
    perform test.debe_fallar('select * from public.codigos_internos_con_imagen()', v || ' no abre la lista del Tramitador', 'tramites.gestionar');
    reset role;
  end loop;
end $$;
select test.afirmar(
  not has_function_privilege('anon', 'public.poner_imagen_de_codigo(text, text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.quitar_imagen_de_codigo(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.codigos_internos_con_imagen()', 'execute')
  and not has_function_privilege('anon', 'public.imagen_de_codigo_anotada(text)', 'execute')
  and not has_function_privilege('anon', 'public.ve_imagen_de_codigos()', 'execute')
  and not has_function_privilege('anon', 'public.ve_pdf_de_codigos()', 'execute')
  and not has_function_privilege('authenticated', 'public.archivo_de_diseno_subido(text, text[], bigint)', 'execute')
  and not has_function_privilege('authenticated', 'public.codigos_que_llevan_imagen()', 'execute')
  and (select array_agg(r.codigo::text order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
        where rp.permiso_codigo = 'tramites.gestionar') = array['TRAMITADOR'],
  'anon no ejecuta las funciones, las de uso interno no las llama nadie, y solo TRAMITADOR tiene tramites.gestionar');

-- ============================================ 1. El Tramitador la pone
select pg_temp.como('tra');
set local role authenticated;
select pg_temp.subir('tra', 'f1');
select test.debe_fallar($q$select pg_temp.subir('trb', 'ajena')$q$, 'no sube a la carpeta de otra cuenta', 'row-level security');
select test.afirmar(public.poner_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('tra', 'f1'), null, null) = 'CHK594_A_1_26/01',
  'el Tramitador pone la primera imagen');
select test.afirmar(public.poner_imagen_de_codigo('  chk594_a_1_26/01 ', pg_temp.ruta('tra', 'f1'), null, null) = 'CHK594_A_1_26/01',
  'el mismo envío otra vez devuelve lo de antes, y el código en minúsculas y con espacios es el mismo');
select test.afirmar(
  (select count(*) from public.codigo_imagenes where codigo_interno = 'CHK594_A_1_26/01') = 1
  and pg_temp.vigente('CHK594_A_1_26/01') = pg_temp.ruta('tra', 'f1')
  and (select mime_type = 'image/jpeg' and tamano_bytes = 184113 and pdf_ruta is null and pdf_bytes is null and subida_por = current_setting('prueba.tra')::uuid
         from public.codigo_imagenes where codigo_interno = 'CHK594_A_1_26/01'),
  'una sola fila, vigente, con el tipo y el tamaño de Storage y quién la puso');

-- ============================================ 3. Lo que se rechaza
select pg_temp.subir('tra', 'f2');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2')),
  'con la imagen vista vieja (la pantalla creía que no tenía) no la pisa', 'Mientras tanto el diseño');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', 'CHK594 B 1 26/02', pg_temp.ruta('tra', 'f1')),
  'la imagen que ya es de un código no se anota en otro', 'ya es el diseño de «CHK594_A_1_26/01»');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', 'CHK594 B 1 26/02', pg_temp.ruta('tra', 'f4')),
  'una imagen que no está en Storage no va', 'no terminó de subir');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', '  ', pg_temp.ruta('tra', 'f2')),
  'sin código no va', 'Elige el código');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', c, pg_temp.ruta('tra', 'f2')),
    c || ' no lleva imagen', 'no es el código interno de una unidad')
  from unnest(array['PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS', 'OT 2921-2026', 'CHK594_NADIE', 'CHK594_PLANO_ANULADO', 'CHK594_OC_ANULADA']) as c;
reset role;

-- La ruta de otra cuenta: la otra Tramitadora sube la suya y esta quiere ponerla a su nombre.
select pg_temp.como('trb');
set local role authenticated;
select pg_temp.subir('trb', 'ajena');
reset role;
select pg_temp.como('tra');
set local role authenticated;
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, null)', 'CHK594 B 1 26/02', pg_temp.ruta('trb', 'ajena')),
  'la imagen subida por otra cuenta no la pone esta', 'Vuelve a elegir el diseño');

-- ============================================ 2. La cambia
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, %L, %L)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2'), pg_temp.ruta('tra', 'f1'), pg_temp.pdf('tra', 'p2')),
  'el PDF que no está en Storage no va, y la imagen tampoco', 'no terminó de subir');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, %L, %L)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2'), pg_temp.ruta('tra', 'f1'), pg_temp.pdf('trb', 'p2')),
  'ni el de la carpeta de otra cuenta', 'Vuelve a elegir el diseño');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, %L, %L)', 'CHK594_A_1_26/01', pg_temp.pdf('tra', 'p2'), pg_temp.ruta('tra', 'f1'), null),
  'ni un PDF en el lugar de la imagen', 'Vuelve a elegir el diseño');
select pg_temp.subir_pdf('tra', 'p3', 'image/png');
select pg_temp.subir_pdf('tra', 'p4', 'application/pdf', 20971521);
select pg_temp.subir_pdf('tra', 'p5', 'application/pdf', 0);
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, %L, %L)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2'), pg_temp.ruta('tra', 'f1'), pg_temp.pdf('tra', c)),
    'ni el que no es un PDF, pesa más de 20 MB o está vacío: ' || c, 'no terminó de subir')
  from unnest(array['p3', 'p4', 'p5']) as c;
select pg_temp.subir_pdf('tra', 'p2');
select test.afirmar(public.poner_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2'), pg_temp.ruta('tra', 'f1'), pg_temp.pdf('tra', 'p2')) = 'CHK594_A_1_26/01',
  'con la imagen vista vigente, la cambia por un plano en PDF');
select test.afirmar(public.poner_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2'), pg_temp.ruta('tra', 'f1'), pg_temp.pdf('tra', 'p2')) = 'CHK594_A_1_26/01',
  'el mismo envío con su PDF otra vez devuelve lo de antes');
select test.afirmar((select pdf_ruta = pg_temp.pdf('tra', 'p2') and pdf_bytes = 1048576 and mime_type = 'image/jpeg' from public.codigo_imagenes where ruta = pg_temp.ruta('tra', 'f2')),
  'queda la imagen de la primera hoja y el PDF completo, con el peso que guardó Storage');
select pg_temp.subir('tra', 'f4');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, null, %L)', 'CHK594 B 1 26/02', pg_temp.ruta('tra', 'f4'), pg_temp.pdf('tra', 'p2')),
  'el PDF que ya es de un código no se anota en otro', 'ya es el diseño de «CHK594_A_1_26/01»');
with q as (delete from storage.objects where bucket_id = 'imagenes-codigo' and name = pg_temp.pdf('tra', 'p2') returning 1)
select test.afirmar((select count(*) from q) = 0, 'el PDF anotado no se quita de Storage, ni su dueño');
with q as (delete from storage.objects where bucket_id = 'imagenes-codigo' and name in (pg_temp.pdf('tra', 'p3'), pg_temp.pdf('tra', 'p4'), pg_temp.pdf('tra', 'p5')) returning 1)
select test.afirmar((select count(*) from q) = 3, 'los que no quedaron, sí');
select test.afirmar(
  pg_temp.vigente('CHK594_A_1_26/01') = pg_temp.ruta('tra', 'f2')
  and (select quitada_en is not null and quitada_por = current_setting('prueba.tra')::uuid
         from public.codigo_imagenes where ruta = pg_temp.ruta('tra', 'f1'))
  and (select count(*) from public.codigo_imagenes where codigo_interno = 'CHK594_A_1_26/01') = 2,
  'la nueva vigente; la anterior queda quitada, con quién y cuándo, sin borrarse');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, %L, null)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f1'), pg_temp.ruta('tra', 'f2')),
  'la imagen ya reemplazada no vuelve como nueva', 'la primera vez que lo enviaste');
with q as (delete from storage.objects where bucket_id = 'imagenes-codigo' and name = pg_temp.ruta('tra', 'f1') returning 1)
select test.afirmar((select count(*) from q) = 0, 'la reemplazada no se quita de Storage, ni su dueño');
select pg_temp.subir('tra', 'suelta');
with q as (delete from storage.objects where bucket_id = 'imagenes-codigo' and name = pg_temp.ruta('tra', 'suelta') returning 1)
select test.afirmar((select count(*) from q) = 1, 'la suelta sí la quita su dueño');
select pg_temp.subir('tra', 'suelta');

-- ============================================ 5. La lista
select test.afirmar(
  (select placa = 'CHK594' and vehiculo = 'MARCA MODELO' and cliente = 'CLIENTE DE PRUEBA 594 S.A.C.' and registrada
          and imagen_id = (select id from public.codigo_imagenes where ruta = pg_temp.ruta('tra', 'f2'))
          and imagen_ruta = pg_temp.ruta('tra', 'f2') and imagen_en is not null and imagen_de = 'Tra Check 594' and con_pdf
     from public.codigos_internos_con_imagen() where codigo = 'CHK594_A_1_26/01'),
  'la unidad registrada, con su placa, su cliente y la imagen de ahora con quién la puso');
select test.afirmar(
  (select registrada and imagen_ruta is null and imagen_de is null and not con_pdf from public.codigos_internos_con_imagen() where codigo = 'CHK594 B 1 26/02')
  and (select not registrada and cliente is null and imagen_ruta is null from public.codigos_internos_con_imagen() where codigo = 'CHK594_SOLO_PLANO'),
  'la que no tiene imagen va sin ella, y el código que solo está en un plano también se ofrece');
select test.afirmar(
  not exists (select 1 from public.codigos_internos_con_imagen()
               where codigo in ('PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS', 'CHK594_INACTIVA', 'CHK594_PLANO_ANULADO', 'CHK594_OC_ANULADA') or public.es_codigo_de_ot(codigo))
  and (select count(*) = count(distinct codigo) from public.codigos_internos_con_imagen()),
  'sin lo que no es una unidad, y cada código una vez');
reset role;

-- ============================================ 6b. Quién la ve
do $$
declare v text;
begin
  foreach v in array array['gerente', 'administracion', 'diseno', 'almacen', 'calidad', 'supervisor', 'contabilidad', 'trb'] loop
    perform pg_temp.como(v);
    set local role authenticated;
    perform test.afirmar(
      (select count(*) from public.codigo_imagenes where codigo_interno = 'CHK594_A_1_26/01') = 2
      and (select count(*) from storage.objects where bucket_id = 'imagenes-codigo'
             and name in (pg_temp.ruta('tra', 'f1'), pg_temp.ruta('tra', 'f2'))) = 2
      and (select count(*) from storage.objects where bucket_id = 'imagenes-codigo' and name = pg_temp.ruta('tra', 'suelta')) = 0,
      v || ' ve las imágenes anotadas, en la tabla y en Storage, y no la suelta de otra cuenta');
    perform test.afirmar(
      public.ve_pdf_de_codigos() = (v <> 'supervisor')
      and (select count(*) from storage.objects where bucket_id = 'imagenes-codigo' and name = pg_temp.pdf('tra', 'p2'))
          = case when v = 'supervisor' then 0 else 1 end,
      v || case when v = 'supervisor' then ' no abre el PDF completo' else ' abre el PDF completo' end);
    reset role;
  end loop;
  perform pg_temp.como('porteria');
  set local role authenticated;
  perform test.afirmar(
    not exists (select 1 from public.codigo_imagenes)
    and not public.ve_pdf_de_codigos()
    and not exists (select 1 from storage.objects where bucket_id = 'imagenes-codigo'),
    'Portería no ve ninguna: su trabajo no pasa por los códigos internos');
  reset role;
end $$;
select pg_temp.como('gerente');
set local role authenticated;
with q as (delete from storage.objects where bucket_id = 'imagenes-codigo' returning 1)
select test.afirmar((select count(*) from q) = 0, 'Gerencia no quita ninguna de Storage');
select test.debe_fallar($q$update public.codigo_imagenes set quitada_en = now()$q$, 'ni cambia la tabla', 'permission denied');
reset role;
select pg_temp.como('tra');
set local role authenticated;
select test.debe_fallar($q$insert into public.codigo_imagenes (codigo_interno, ruta, mime_type, tamano_bytes) values ('CHK594 B 1 26/02', 'x', 'image/jpeg', 1)$q$,
  'ni el Tramitador escribe la tabla directo', 'permission denied');
select test.debe_fallar($q$delete from public.codigo_imagenes$q$, 'ni la borra', 'permission denied');

-- ============================================ 4. Quitar
select test.debe_fallar(format('select public.quitar_imagen_de_codigo(%L, %L)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f1')),
  'no quita con la imagen vista vieja', 'Mientras tanto el diseño');
select test.afirmar(public.quitar_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2')) = 'CHK594_A_1_26/01',
  'quita la que la pantalla mostraba');
select test.afirmar(public.quitar_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2')) = 'CHK594_A_1_26/01',
  'el mismo envío otra vez devuelve lo de antes');
select test.afirmar(pg_temp.vigente('CHK594_A_1_26/01') is null
  and (select count(*) from public.codigo_imagenes where codigo_interno = 'CHK594_A_1_26/01' and quitada_en is not null) = 2,
  'sin imagen vigente, y las dos quedan como registro');
select pg_temp.subir('tra', 'f3');
select test.afirmar(public.poner_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('tra', 'f3'), null, null) = 'CHK594_A_1_26/01',
  'sin imagen, pone otra con la vista vacía');
reset role;

-- El registro no se cambia ni se borra, ni sin sesión.
select test.debe_fallar(format('update public.codigo_imagenes set ruta = %L where ruta = %L', 'x', pg_temp.ruta('tra', 'f1')),
  'la ruta de una imagen del registro no se cambia', 'queda como registro');
select test.debe_fallar(format('update public.codigo_imagenes set pdf_ruta = null, pdf_bytes = null where ruta = %L', pg_temp.ruta('tra', 'f2')),
  'ni su PDF', 'queda como registro');
select test.debe_fallar(format('update public.codigo_imagenes set codigo_interno = %L where ruta = %L', 'CHK594 B 1 26/02', pg_temp.ruta('tra', 'f3')),
  'ni pasa a otro código', 'queda como registro');
select test.debe_fallar(format('update public.codigo_imagenes set quitada_en = null where ruta = %L', pg_temp.ruta('tra', 'f1')),
  'la quitada no vuelve a vigente', 'queda como registro');
select test.debe_fallar(format('delete from public.codigo_imagenes where ruta = %L', pg_temp.ruta('tra', 'f1')),
  'ni se borra', 'queda como registro');

-- Otra cuenta de Trámites, con la pantalla de antes de quitarla, no la quita de nuevo ni pisa la nueva.
select pg_temp.como('trb');
set local role authenticated;
select test.debe_fallar(format('select public.quitar_imagen_de_codigo(%L, %L)', 'CHK594_A_1_26/01', pg_temp.ruta('tra', 'f2')),
  'otra cuenta con la pantalla vieja no da por quitada la imagen nueva', 'Mientras tanto el diseño');
select test.debe_fallar(format('select public.poner_imagen_de_codigo(%L, %L, %L, null)', 'CHK594_A_1_26/01', pg_temp.ruta('trb', 'ajena'), pg_temp.ruta('tra', 'f2')),
  'ni la reemplaza sin haberla visto', 'Mientras tanto el diseño');
select test.afirmar(public.poner_imagen_de_codigo('CHK594_A_1_26/01', pg_temp.ruta('trb', 'ajena'), pg_temp.ruta('tra', 'f3'), null) = 'CHK594_A_1_26/01',
  'viéndola, sí: las dos cuentas de Trámites llevan las mismas imágenes');
reset role;
select test.afirmar(pg_temp.vigente('CHK594_A_1_26/01') = pg_temp.ruta('trb', 'ajena'), 'la nueva queda vigente');

-- La unidad que se da de baja se va de la lista, pero su imagen queda.
update public.unidades set activo = false where codigo_interno = 'CHK594_A_1_26/01';
select pg_temp.como('tra');
set local role authenticated;
select test.afirmar(
  not exists (select 1 from public.codigos_internos_con_imagen() where codigo = 'CHK594_A_1_26/01')
  and pg_temp.vigente('CHK594_A_1_26/01') is not null,
  'la unidad de baja sale de la lista y conserva su imagen');
-- Su documentación se sigue abriendo, y de ahí se le pone.
select pg_temp.subir('tra', 'baja');
select test.afirmar(public.poner_imagen_de_codigo('CHK594_INACTIVA', pg_temp.ruta('tra', 'baja'), null, null) = 'CHK594_INACTIVA',
  'desde la documentación de una unidad de baja, su código también la lleva');

-- Con su diseño puesto, el código de la unidad ya no se corrige (20270103100000). Si una
-- unidad quedó con otro código, la imagen sigue en el de antes y se puede quitar.
select pg_temp.subir('tra', 'corregida');
select public.poner_imagen_de_codigo('CHK594_CORREGIDO', pg_temp.ruta('tra', 'corregida'), null, null);
reset role;
select test.debe_fallar($q$update public.unidades set codigo_interno = 'CHK594_CORREGIDO_BIEN' where codigo_interno = 'CHK594_CORREGIDO'$q$,
  'el código con su diseño no se corrige, y dice qué lleva', '1 diseño de Trámites');
set local session_replication_role = replica;
update public.unidades set codigo_interno = 'CHK594_CORREGIDO_BIEN' where codigo_interno = 'CHK594_CORREGIDO';
set local session_replication_role = origin;
select pg_temp.como('tra');
set local role authenticated;
select test.afirmar(
  (select not registrada and imagen_ruta = pg_temp.ruta('tra', 'corregida') from public.codigos_internos_con_imagen() where codigo = 'CHK594_CORREGIDO')
  and (select registrada and imagen_ruta is null from public.codigos_internos_con_imagen() where codigo = 'CHK594_CORREGIDO_BIEN'),
  'con otro código en la unidad, la imagen sigue en la lista con el de antes y el nuevo sale sin ella');
select test.afirmar(public.quitar_imagen_de_codigo('CHK594_CORREGIDO', pg_temp.ruta('tra', 'corregida')) = 'CHK594_CORREGIDO',
  'se quita del de antes');
select test.afirmar(not exists (select 1 from public.codigos_internos_con_imagen() where codigo = 'CHK594_CORREGIDO'),
  'y sin imagen ese código sale de la lista');
reset role;

-- El administrador: la política de subir y la función aceptan a los mismos.
select pg_temp.como('admin');
set local role authenticated;
select pg_temp.subir('admin', 'deladmin');
select test.afirmar(public.poner_imagen_de_codigo('CHK594 B 1 26/02', pg_temp.ruta('admin', 'deladmin'), null, null) = 'CHK594 B 1 26/02',
  'el administrador, que la función deja poner la imagen, también la puede subir');
reset role;

rollback;
