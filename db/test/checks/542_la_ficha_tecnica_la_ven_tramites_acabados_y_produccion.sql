-- La ficha técnica la ven el Tramitador, los supervisores de Acabados y de
-- Producción y la Gerencia de Producción (migración 20261203300000, decisiones
-- de StudioGRCI del 2026-12-03), abran o no la OT.
--
-- Con la cuenta de cada puesto y `set local role authenticated`, nunca como ADMIN:
--   * el Tramitador y la Gerencia de Producción (`diseno.ver_ficha_tecnica`)
--     leen las medidas y las vistas de la unidad, por su id y por su código
--     interno, y pueden abrir su archivo en Storage; no ven nada más de la
--     orden: ni la OT, ni su PDF, ni el archivo del PDF;
--   * la Supervisión de área consulta la OT desde el 2026-12-02 (migración
--     20261202100000): los tres supervisores ven la ficha con ella, también el
--     de Maestranza;
--   * y sin esa consulta (se le quita al puesto dentro de la transacción), los
--     supervisores de Acabados y de Producción conservan la ficha por su área,
--     sin la OT ni su PDF; el de Maestranza y un supervisor sin área, no;
--   * nadie de ellos adjunta ni quita: eso sigue siendo de Diseño;
--   * Almacén no ve la ficha, ni por la función, ni por la tabla, ni por
--     Storage: sigue los códigos con el mismo permiso que la Gerencia de
--     Producción, y ese permiso no la da;
--   * Diseño, que ya la veía por abrir la OT, la sigue viendo;
--   * una cuenta dada de baja tampoco;
--   * con dos OT en la unidad sale la ficha de una sola: la completa; si las dos
--     están completas, la de la OT más nueva; y si se pide la de una orden (el
--     trámite nace de una OT) y esa tiene ficha, la suya, diciendo que es de ella;
--   * la ficha de una OT anulada no sale: ni por la función, ni por la tabla,
--     ni por Storage.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.sedes (codigo, nombre) values ('QA542', 'Taller prueba 542') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA542' \gset
select test.crear_usuario('Ada', 'Admin', 'admin542@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Dina', 'Diseño', 'diseno542@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Tania', 'Trámites', 'tramites542@demo.pe', 'TRAMITADOR', :'sede_id') as tramitador_id \gset
select test.crear_usuario('Abel', 'Acabados', 'acabados542@demo.pe', 'SUPERVISOR', :'sede_id') as acabados_id \gset
select test.crear_usuario('Pablo', 'Producción', 'produccion542@demo.pe', 'SUPERVISOR', :'sede_id') as produccion_id \gset
select test.crear_usuario('Mario', 'Maestranza', 'maestranza542@demo.pe', 'SUPERVISOR', :'sede_id') as maestranza_id \gset
select test.crear_usuario('Alan', 'Almacén', 'almacen542@demo.pe', 'ALMACENERO', :'sede_id') as almacen_id \gset
select test.crear_usuario('Saúl', 'Sin área', 'sinarea542@demo.pe', 'SUPERVISOR', :'sede_id') as sin_area_id \gset
select test.crear_usuario('Berta', 'De baja', 'baja542@demo.pe', 'TRAMITADOR', :'sede_id') as baja_id \gset
select test.crear_usuario('Gema', 'Gerencia de Producción', 'gerprod542@demo.pe', 'GERENTE_PRODUCCION', :'sede_id') as gerprod_id \gset
select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'ACB') where id = :'acabados_id';
update public.usuarios set area_id = (select id from public.areas where codigo = 'PRD') where id = :'produccion_id';
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'maestranza_id';
update public.usuarios set activo = false where id = :'baja_id';
select set_config('prueba.diseno', :'diseno_id', true);
select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.tramitador', :'tramitador_id', true);
select set_config('prueba.gerprod', :'gerprod_id', true);

insert into public.clientes (tipo_documento, numero_documento, razon_social)
values ('RUC', '20990000542', 'QA CLIENTE 542') returning id as cliente_id \gset
select id as carroceria_id from public.tipos_carroceria where activo order by orden_secuencia limit 1 \gset
insert into public.unidades (cliente_id, codigo_interno, tipo_vehiculo)
values (:'cliente_id', 'CHK542_A_26/42', 'CAMION') returning id as unidad_id \gset
insert into public.unidades (cliente_id, codigo_interno, tipo_vehiculo)
values (:'cliente_id', 'CHK542_B_26/42', 'CAMION') returning id as unidad_b_id \gset
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values ('8543-2026', :'cliente_id', :'unidad_id', :'carroceria_id', :'sede_id', 'FABRICACION', 'NORMAL', 'Tolva 542', 'APROBADA')
returning id as orden_id \gset
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, creado_en)
values ('8544-2026', :'cliente_id', :'unidad_id', :'carroceria_id', :'sede_id', 'FABRICACION', 'NORMAL', 'Tolva 542 bis', 'APROBADA', now() + interval '1 minute')
returning id as orden2_id \gset
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values ('8545-2026', :'cliente_id', :'unidad_b_id', :'carroceria_id', :'sede_id', 'FABRICACION', 'NORMAL', 'Tolva 542 de la otra unidad', 'APROBADA')
returning id as orden_b_id \gset
select set_config('prueba.unidad', :'unidad_id', true);
select set_config('prueba.unidad_b', :'unidad_b_id', true);
select set_config('prueba.orden', :'orden_id', true);
select set_config('prueba.orden2', :'orden2_id', true);
select set_config('prueba.orden_b', :'orden_b_id', true);
select set_config('prueba.medidas', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.vistas', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.jpg', true);
select set_config('prueba.medidas_ot2', 'ot/' || :'orden2_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.vistas_ot2', 'ot/' || :'orden2_id' || '/ficha-' || gen_random_uuid() || '.jpg', true);
select set_config('prueba.medidas_b', 'ot/' || :'orden_b_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.pdf', 'ot/' || :'orden_id' || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.ajena', 'ot/' || :'orden_id' || '/ficha-' || gen_random_uuid() || '.pdf', true);

-- El PDF de la orden, que sube Administración: de la orden, no de la ficha.
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('adjuntos-ot', current_setting('prueba.pdf'), :'admin_id', '{"mimetype":"application/pdf","size":4096}'::jsonb);
insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
values (:'orden_id', 'ORDEN', 'OT-8543.pdf', current_setting('prueba.pdf'), 'application/pdf', 4096, :'admin_id');

-- Lo que hace la pantalla de Diseño: el archivo a Storage y la fila con su parte.
create or replace function pg_temp.adjuntar(p_orden text, p_ruta text, p_parte text, p_hace integer) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', current_setting('prueba.' || p_ruta), current_setting('prueba.diseno'), '{"mimetype":"application/pdf","size":4096}'::jsonb);
  insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por, creado_en)
  values (current_setting('prueba.' || p_orden)::uuid, 'FICHA_VEHICULO', p_parte, p_ruta || '.pdf', current_setting('prueba.' || p_ruta),
          'application/pdf', 4096, current_setting('prueba.diseno')::uuid, now() - make_interval(mins => p_hace));
$$;
-- Qué partes le llegan a quien mira, por la unidad: «MV», «M», «V» o «».
create or replace function pg_temp.partes(p_unidad text default 'unidad') returns text language sql as $$
  select coalesce(string_agg(left(parte, 1), '' order by parte, creado_en), '')
    from public.ficha_tecnica_de_unidades(array[current_setting('prueba.' || p_unidad)::uuid], null);
$$;
-- Lo mismo, por el código interno, como lo pide «Planos y etapas».
create or replace function pg_temp.partes_del_codigo(p_codigo text) returns text language sql as $$
  select coalesce(string_agg(left(parte, 1), '' order by parte, creado_en), '')
    from public.ficha_tecnica_de_unidades(null, array[p_codigo]);
$$;
-- Qué archivos le llegan de la unidad, y si son de la orden que pidió: «medidas.pdf,vistas.pdf|t».
create or replace function pg_temp.archivos(p_orden text default null) returns text language sql as $$
  select coalesce(string_agg(nombre_archivo, ',' order by nombre_archivo), '') || '|' || coalesce(bool_and(de_la_orden)::text, '')
    from public.ficha_tecnica_de_unidades(
           array[current_setting('prueba.unidad')::uuid], null,
           case when p_orden is null then null else current_setting('prueba.' || p_orden)::uuid end);
$$;
-- Cuántas filas de `ot_adjuntos` ve quien mira, de la ficha y del resto.
create or replace function pg_temp.filas(p_ficha boolean) returns integer language sql as $$
  select count(*)::integer from public.ot_adjuntos
   where orden_id in (current_setting('prueba.orden')::uuid, current_setting('prueba.orden2')::uuid, current_setting('prueba.orden_b')::uuid)
     and (tipo = 'FICHA_VEHICULO') = p_ficha;
$$;
-- Si quien mira puede abrir ese archivo: Storage firma el enlace solo del que la persona lee.
create or replace function pg_temp.lee_archivo(p_ruta text) returns boolean language sql as $$
  select exists (select 1 from storage.objects where bucket_id = 'adjuntos-ot' and name = current_setting('prueba.' || p_ruta));
$$;
grant execute on all functions in schema pg_temp to authenticated;

select test.como_usuario(:'diseno_id');
set local role authenticated;
select pg_temp.adjuntar('orden', 'medidas', 'MEDIDAS', 50);
select pg_temp.adjuntar('orden', 'vistas', 'VISTAS', 40);
-- La segunda OT de la misma unidad, más nueva, con las medidas solas.
select pg_temp.adjuntar('orden2', 'medidas_ot2', 'MEDIDAS', 30);
-- Y la otra unidad, con las medidas solas en su única OT.
select pg_temp.adjuntar('orden_b', 'medidas_b', 'MEDIDAS', 20);

-- ============================================ 1. Diseño la sigue viendo
select test.afirmar(pg_temp.partes() = 'MV', 'Diseño, que abre la OT, sigue viendo la ficha: medidas y vistas');
select test.afirmar(pg_temp.filas(true) = 4 and pg_temp.filas(false) = 1, 'y sigue viendo todos los archivos de sus órdenes');
reset role;

-- ============================================ 2. El Tramitador: la ficha y nada más de la orden
select test.como_usuario(:'tramitador_id');
set local role authenticated;
select test.afirmar(pg_temp.partes() = 'MV', 'el Tramitador ve las medidas y las vistas de la unidad');
select test.afirmar(pg_temp.partes_del_codigo('  chk542_a_26/42 ') = 'MV', 'también por el código interno, en minúsculas o con espacios de más');
select test.afirmar(
  (select count(*) = 2 and count(*) filter (where codigo = public.normalizar_codigo_interno('CHK542_A_26/42')) = 2
     from public.ficha_tecnica_de_unidades(array[current_setting('prueba.unidad')::uuid], null)),
  'con dos OT en la unidad le llega la ficha de una sola, la completa: dos archivos, con el código de la unidad');
select test.afirmar(pg_temp.partes('unidad_b') = 'M', 'de la otra unidad le llega lo que hay: las medidas solas');
select test.afirmar(
  (select count(*) = 3 from public.ficha_tecnica_de_unidades(array[current_setting('prueba.unidad')::uuid, current_setting('prueba.unidad_b')::uuid], null)),
  'y de varias unidades a la vez, lo de cada una');
select test.afirmar((select count(*) = 0 from public.ficha_tecnica_de_unidades(null, null)), 'sin decir de qué unidad, no le llega nada');
select test.afirmar(pg_temp.filas(true) = 4, 'lee las filas de la ficha en la tabla');
select test.afirmar(pg_temp.filas(false) = 0, 'pero no la del PDF de la orden');
select test.afirmar(pg_temp.lee_archivo('medidas') and pg_temp.lee_archivo('vistas'), 'puede abrir los archivos de la ficha');
select test.afirmar(not pg_temp.lee_archivo('pdf'), 'y no el PDF de la orden');
select test.afirmar((select count(*) = 0 from public.ordenes_trabajo where id = current_setting('prueba.orden')::uuid), 'la OT sigue sin verla');
select test.debe_fallar(
  format($q$insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
            values (%L, 'FICHA_VEHICULO', 'MEDIDAS', 'ajena.pdf', %L, 'application/pdf', 10, %L)$q$,
         current_setting('prueba.orden'), current_setting('prueba.ajena'), current_setting('prueba.tramitador')),
  'el Tramitador no adjunta la ficha: la ve', 'row-level security');
delete from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and tipo = 'FICHA_VEHICULO';
select test.afirmar(pg_temp.filas(true) = 4, 'ni la quita: el borrado no toca ninguna fila');
reset role;

-- ============================================ 3. La Supervisión de área, que consulta la OT
-- Desde el 2026-12-02 (migración 20261202100000, a pedido del puesto de
-- Producción) la Supervisión de área volvió a consultar la OT: los tres
-- supervisores ven la ficha entre los archivos de la orden, también el de
-- Maestranza. Ninguno la adjunta ni la quita.
select set_config('prueba.acabados', :'acabados_id', true);
select set_config('prueba.produccion', :'produccion_id', true);
select set_config('prueba.maestranza', :'maestranza_id', true);
do $$
declare
  v record;
begin
  for v in select * from (values ('acabados', 'Acabados'), ('produccion', 'Producción'), ('maestranza', 'Maestranza')) as t(llave, nombre) loop
    perform test.como_usuario(current_setting('prueba.' || v.llave)::uuid);
    set local role authenticated;
    perform test.afirmar(public.puede_ver_ficha_tecnica() and pg_temp.partes_del_codigo('CHK542_A_26/42') = 'MV',
      format('el supervisor de %s, que consulta la OT, ve las medidas y las vistas por el código', v.nombre));
    perform test.afirmar(pg_temp.filas(true) = 4 and pg_temp.lee_archivo('medidas') and pg_temp.lee_archivo('vistas'),
      format('%s: lee las filas de la ficha y puede abrir sus archivos', v.nombre));
    perform test.debe_fallar(
      format($q$insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
                values (%L, 'FICHA_VEHICULO', 'MEDIDAS', 'ajena.pdf', %L, 'application/pdf', 10, %L)$q$,
             current_setting('prueba.orden'), current_setting('prueba.ajena'), current_setting('prueba.' || v.llave)),
      format('%s: no adjunta la ficha, la consulta', v.nombre), 'row-level security');
    delete from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and tipo = 'FICHA_VEHICULO';
    perform test.afirmar(pg_temp.filas(true) = 4, format('%s: y no la quita', v.nombre));
    reset role;
  end loop;
end $$;

-- ============================================ 4. Sin la OT, la ficha sigue siendo de Acabados y de Producción
-- La OT de la Supervisión ya se quitó una vez (2026-10-15) y se devolvió
-- (2026-12-02). La ficha no depende de eso: StudioGRCI se la dio a Acabados y a
-- Producción el 2026-12-03. Se prueba quitándole la OT al puesto dentro de esta
-- transacción: Acabados y Producción la conservan, sin nada más de la orden;
-- Maestranza y un supervisor sin área, no.
select test.como_usuario(:'admin_id');
delete from public.roles_permisos rp using public.roles r
 where r.id = rp.rol_id and r.codigo = 'SUPERVISOR' and rp.permiso_codigo in ('ordenes.ver', 'ordenes.listar');
do $$
declare
  v record;
begin
  for v in select * from (values ('acabados', 'Acabados'), ('produccion', 'Producción')) as t(llave, nombre) loop
    perform test.como_usuario(current_setting('prueba.' || v.llave)::uuid);
    set local role authenticated;
    perform test.afirmar((select count(*) = 0 from public.ordenes_trabajo where id = current_setting('prueba.orden')::uuid),
      format('sin la OT, el supervisor de %s ya no ve la orden', v.nombre));
    perform test.afirmar(pg_temp.partes_del_codigo('CHK542_A_26/42') = 'MV', format('%s: pero sigue viendo las medidas y las vistas, por el código', v.nombre));
    perform test.afirmar(pg_temp.filas(true) = 4 and pg_temp.filas(false) = 0, format('%s: lee las filas de la ficha y no la del PDF de la orden', v.nombre));
    perform test.afirmar(pg_temp.lee_archivo('medidas') and pg_temp.lee_archivo('vistas') and not pg_temp.lee_archivo('pdf'),
      format('%s: puede abrir los archivos de la ficha y no el PDF de la orden', v.nombre));
    delete from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and tipo = 'FICHA_VEHICULO';
    perform test.afirmar(pg_temp.filas(true) = 4, format('%s: y no la quita', v.nombre));
    reset role;
  end loop;
end $$;
select test.como_usuario(:'maestranza_id');
set local role authenticated;
select test.afirmar(not public.puede_ver_ficha_tecnica() and pg_temp.partes() = '' and pg_temp.partes_del_codigo('CHK542_A_26/42') = '',
  'sin la OT, el supervisor de Maestranza no ve la ficha');
select test.afirmar(pg_temp.filas(true) = 0 and pg_temp.filas(false) = 0, 'ni lee sus filas en la tabla');
select test.afirmar(not pg_temp.lee_archivo('medidas') and not pg_temp.lee_archivo('vistas'), 'ni puede abrir sus archivos');
reset role;
select test.como_usuario(:'sin_area_id');
set local role authenticated;
select test.afirmar(not public.puede_ver_ficha_tecnica() and pg_temp.partes() = '' and pg_temp.filas(true) = 0 and not pg_temp.lee_archivo('medidas'),
  'ni un supervisor sin área: sin la OT, la ficha es de Acabados y de Producción');
reset role;

-- ============================================ 4b. La Gerencia de Producción
select test.afirmar(
  (select array_agg(r.codigo order by r.codigo) = array['GERENTE_PRODUCCION']
     from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'diseno.ver_ficha_tecnica'),
  'el permiso de consultar la ficha lo tiene la Gerencia de Producción y nadie más');
select test.como_usuario(:'gerprod_id');
set local role authenticated;
select test.afirmar(public.puede_ver_ficha_tecnica() and pg_temp.partes_del_codigo('CHK542_A_26/42') = 'MV',
  'la Gerencia de Producción ve las medidas y las vistas, por el código');
select test.afirmar(pg_temp.filas(true) = 4 and pg_temp.filas(false) = 0, 'lee las filas de la ficha y no la del PDF de la orden');
select test.afirmar(pg_temp.lee_archivo('medidas') and pg_temp.lee_archivo('vistas') and not pg_temp.lee_archivo('pdf'),
  'puede abrir los archivos de la ficha y no el PDF de la orden');
select test.afirmar((select count(*) = 0 from public.ordenes_trabajo where id = current_setting('prueba.orden')::uuid), 'la OT sigue sin verla');
select test.debe_fallar(
  format($q$insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
            values (%L, 'FICHA_VEHICULO', 'MEDIDAS', 'ajena.pdf', %L, 'application/pdf', 10, %L)$q$,
         current_setting('prueba.orden'), current_setting('prueba.ajena'), current_setting('prueba.gerprod')),
  'la Gerencia de Producción no adjunta la ficha: la consulta', 'row-level security');
delete from public.ot_adjuntos where orden_id = current_setting('prueba.orden')::uuid and tipo = 'FICHA_VEHICULO';
select test.afirmar(pg_temp.filas(true) = 4, 'y no la quita');
reset role;

-- ============================================ 5. A quien no se le dio, no le llega
select test.como_usuario(:'almacen_id');
set local role authenticated;
select test.afirmar(pg_temp.partes() = '' and pg_temp.filas(true) = 0 and not pg_temp.lee_archivo('medidas'), 'Almacén tampoco, aunque sigue los códigos como la Gerencia de Producción: ni la función, ni la tabla, ni el archivo');
reset role;
select test.como_usuario(:'baja_id');
set local role authenticated;
select test.afirmar(not public.puede_ver_ficha_tecnica() and pg_temp.partes() = '' and pg_temp.filas(true) = 0 and not pg_temp.lee_archivo('medidas'),
  'ni una cuenta de Tramitador dada de baja');
reset role;

-- ============================================ 6. Dos OT con ficha en la misma unidad
-- Hasta aquí la primera OT está completa y la segunda, más nueva, tiene las medidas solas.
select test.como_usuario(:'tramitador_id');
set local role authenticated;
select test.afirmar(pg_temp.archivos() = 'medidas.pdf,vistas.pdf|', 'con una OT completa y otra a medias, le llega la completa');
select test.afirmar(pg_temp.archivos('orden2') = 'medidas_ot2.pdf|true',
  'si el trámite es de la otra OT y esa tiene algo de ficha, le llega la suya, aunque esté a medias: son las medidas de ese trabajo');
reset role;
select test.como_usuario(:'diseno_id');
set local role authenticated;
select pg_temp.adjuntar('orden2', 'vistas_ot2', 'VISTAS', 10);
reset role;
select test.como_usuario(:'tramitador_id');
set local role authenticated;
select test.afirmar(pg_temp.archivos() = 'medidas_ot2.pdf,vistas_ot2.pdf|',
  'con las dos OT completas, sin pedir ninguna le llega la de la OT más nueva, no la que se completó primero');
select test.afirmar(pg_temp.archivos('orden') = 'medidas.pdf,vistas.pdf|true', 'pidiendo la primera OT le llega la de esa, y dice que es de ella');
select test.afirmar(pg_temp.archivos('orden2') = 'medidas_ot2.pdf,vistas_ot2.pdf|true', 'y pidiendo la segunda, la de la segunda');
select test.afirmar(pg_temp.archivos('orden_b') = 'medidas_ot2.pdf,vistas_ot2.pdf|false',
  'si la orden pedida no tiene ficha en esta unidad, le llega la de la otra OT y dice que no es de la pedida');
reset role;

-- ============================================ 7. La ficha de una OT anulada no sale
select test.como_usuario(:'admin_id');
update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Prueba 542: orden repetida' where id = :'orden_b_id';
select test.como_usuario(:'tramitador_id');
set local role authenticated;
select test.afirmar(pg_temp.partes('unidad_b') = '', 'anulada la única OT de la otra unidad, su ficha ya no le llega al Tramitador');
select test.afirmar(
  (select count(*) = 0 from public.ot_adjuntos where orden_id = current_setting('prueba.orden_b')::uuid),
  'ni lee su fila en la tabla, aunque sepa de qué orden es');
select test.afirmar(not pg_temp.lee_archivo('medidas_b'), 'ni puede abrir su archivo');
select test.afirmar(pg_temp.partes() = 'MV' and pg_temp.filas(true) = 4, 'y la de la primera unidad sigue igual');
reset role;
select test.como_usuario(:'diseno_id');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 from public.ot_adjuntos where orden_id = current_setting('prueba.orden_b')::uuid),
  'Diseño, que abre la OT, sí sigue viendo la ficha de la anulada: queda como evidencia');
reset role;

-- ============================================ 8. Sin sesión, nada
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select test.afirmar((select count(*) = 0 from public.ficha_tecnica_de_unidades(array[current_setting('prueba.unidad')::uuid], null)), 'sin usuario en la sesión no llega nada');
reset role;

rollback;
