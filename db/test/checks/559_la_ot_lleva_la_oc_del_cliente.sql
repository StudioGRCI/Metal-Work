-- La OT lleva la OC del cliente, que ve solo quien ve los montos (migración
-- 20261210700000; observaciones de Administración, entrega 2, 2026-12-10).
-- Se comprueba, cada paso con la cuenta del puesto y `set local role authenticated`:
--   * la sube Administración (`ordenes.crear`) con su nombre propio; la
--     Supervisión de área, Diseño, Contabilidad, Gerencia y Ventas no la suben;
--   * la ven Administración, Contabilidad, Tesorería, Gerencia General y Gerencia
--     Comercial; la Supervisión de área, Diseño y Ventas no la ven, ni la fila ni el archivo;
--   * Diseño no la quita; Administración sí;
--   * el PDF de la orden sigue como antes: Administración lo sube;
--   * la OT anulada no recibe otra OC, ni se le quita la que tiene;
--   * Contabilidad lee el cliente de la OT, sin corregirlo (20261211100000).
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA559', 'Oficina', 'qa-559-oficina@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA559', 'Contable', 'qa-559-conta@demo.pe', 'CONTABILIDAD', :'sede_id') as conta_id \gset
select test.crear_usuario('QA559', 'Tesorera', 'qa-559-teso@demo.pe', 'TESORERIA', :'sede_id') as teso_id \gset
select test.crear_usuario('QA559', 'Gerente', 'qa-559-gerente@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('QA559', 'Comercial', 'qa-559-gco@demo.pe', 'GERENTE_COMERCIAL', :'sede_id') as gco_id \gset
select test.crear_usuario('QA559', 'Supervisor', 'qa-559-supervisor@demo.pe', 'SUPERVISOR', :'sede_id') as supervisor_id \gset
select test.crear_usuario('QA559', 'Diseño', 'qa-559-diseno@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('QA559', 'Ventas', 'qa-559-ventas@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.conta', :'conta_id', true);
select set_config('prueba.teso', :'teso_id', true);
select set_config('prueba.gerente', :'gerente_id', true);
select set_config('prueba.gco', :'gco_id', true);
select set_config('prueba.supervisor', :'supervisor_id', true);
select set_config('prueba.diseno', :'diseno_id', true);
select set_config('prueba.ventas', :'ventas_id', true);
select set_config('prueba.ot', gen_random_uuid()::text, true);
select set_config('prueba.ot_anulada', gen_random_uuid()::text, true);
select set_config('prueba.cliente', gen_random_uuid()::text, true);
select set_config('prueba.oc', 'ot/' || current_setting('prueba.ot') || '/oc-cliente-' || gen_random_uuid() || '.pdf', true);

-- Armazón: dos OT, una anulada, sin pasar por las reglas de esas tablas.
set local session_replication_role = replica;
insert into public.clientes (id, tipo_documento, numero_documento, razon_social)
values (current_setting('prueba.cliente')::uuid, 'RUC', '20990000559', 'QA CLIENTE DE LA OC 559 S.A.C.');
insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado, fecha_registro, motivo_anulacion)
values (current_setting('prueba.ot')::uuid, '9559-2099', current_setting('prueba.cliente')::uuid, :'sede_id',
        'FABRICACION', 'NORMAL', 'Orden QA de la OC del cliente', 'APROBADA', current_date, null),
       (current_setting('prueba.ot_anulada')::uuid, '9560-2099', current_setting('prueba.cliente')::uuid, :'sede_id',
        'FABRICACION', 'NORMAL', 'Orden QA anulada', 'ANULADA', current_date, 'El cliente desistió (prueba 559)');
set local session_replication_role = origin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

-- El archivo, como lo deja el navegador de quien sube.
create function pg_temp.archivo(p_ruta text, p_dueno text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', p_ruta, p_dueno, '{"mimetype": "application/pdf", "size": 120}')
$$;

create function pg_temp.sql_anotar(p_ruta text, p_tipo text default 'OC_CLIENTE', p_ot text default null) returns text language sql as $$
  select format($f$insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes)
                   values (%L, %L, 'OC del cliente QA.pdf', %L, 'application/pdf', 120)$f$,
                coalesce(p_ot, current_setting('prueba.ot')), p_tipo, p_ruta)
$$;

-- Cuántas filas de OC del cliente y cuántos archivos ve la cuenta.
create function pg_temp.ve(p_quien text) returns text language plpgsql as $$
declare
  v_filas int;
  v_archivos int;
begin
  perform test.como_usuario(current_setting('prueba.' || p_quien)::uuid);
  set local role authenticated;
  select count(*) into v_filas from public.ot_adjuntos where orden_id = current_setting('prueba.ot')::uuid and tipo = 'OC_CLIENTE';
  select count(*) into v_archivos from storage.objects where bucket_id = 'adjuntos-ot' and name = current_setting('prueba.oc');
  reset role;
  return v_filas || '/' || v_archivos;
end $$;

-- 1. La función ----------------------------------------------------------------
select test.afirmar(
  not has_function_privilege('anon', 'public.ve_lo_comercial_de_la_ot()', 'execute')
  and has_function_privilege('authenticated', 'public.ve_lo_comercial_de_la_ot()', 'execute'),
  've_lo_comercial_de_la_ot: la llama authenticated y anon no');

-- 2. Quién no la sube ----------------------------------------------------------
-- El archivo está; lo que se prueba es la fila. Si la suben ellos, la política la rechaza.
select pg_temp.archivo(current_setting('prueba.oc'), current_setting('prueba.oficina'));
do $$
declare
  v text;
begin
  foreach v in array array['supervisor', 'diseno', 'conta', 'gerente', 'ventas'] loop
    perform test.como_usuario(current_setting('prueba.' || v)::uuid);
    set local role authenticated;
    perform test.debe_fallar(pg_temp.sql_anotar(current_setting('prueba.oc')), v || ' no sube la OC del cliente');
    reset role;
  end loop;
end $$;

-- 3. Administración la sube, con su nombre propio ---------------------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  -- Con otro nombre no entra: la política pide `oc-cliente-<uuid>`.
  perform test.debe_fallar(pg_temp.sql_anotar('ot/' || current_setting('prueba.ot') || '/orden-' || gen_random_uuid() || '.pdf'),
                           'la OC del cliente va con su nombre propio');
  execute pg_temp.sql_anotar(current_setting('prueba.oc'));
  perform test.afirmar(exists (select 1 from public.ot_adjuntos where ruta_storage = current_setting('prueba.oc') and subido_por = current_setting('prueba.oficina')::uuid),
                       'Administración sube la OC del cliente');
  reset role;
end $$;

-- 4. Quién la ve, la fila y el archivo ------------------------------------------------
select test.afirmar(pg_temp.ve('oficina') = '1/1', 'Administración ve la OC y su archivo: ' || pg_temp.ve('oficina'));
select test.afirmar(pg_temp.ve('conta') = '1/1', 'Contabilidad ve la OC y su archivo: ' || pg_temp.ve('conta'));
select test.afirmar(pg_temp.ve('teso') = '1/1', 'Tesorería ve la OC y su archivo: ' || pg_temp.ve('teso'));
select test.afirmar(pg_temp.ve('gerente') = '1/1', 'Gerencia ve la OC y su archivo: ' || pg_temp.ve('gerente'));
select test.afirmar(pg_temp.ve('gco') = '1/1', 'Gerencia Comercial ve la OC y su archivo: ' || pg_temp.ve('gco'));
-- Los que no la ven sí ven la OT: lo que se les tapa es la OC, no la orden.
do $$
declare
  v text;
  v_ve boolean;
begin
  foreach v in array array['supervisor', 'diseno', 'ventas'] loop
    perform test.como_usuario(current_setting('prueba.' || v)::uuid);
    set local role authenticated;
    v_ve := public.puede_ver_orden(current_setting('prueba.ot')::uuid);
    reset role;
    perform test.afirmar(v_ve, v || ' ve la OT');
  end loop;
end $$;
select test.afirmar(pg_temp.ve('supervisor') = '0/0', 'la Supervisión no ve la OC ni su archivo: ' || pg_temp.ve('supervisor'));
select test.afirmar(pg_temp.ve('diseno') = '0/0', 'Diseño no ve la OC ni su archivo: ' || pg_temp.ve('diseno'));
select test.afirmar(pg_temp.ve('ventas') = '0/0', 'Ventas no ve la OC en la OT: ' || pg_temp.ve('ventas'));

-- 5. Diseño no la quita; los otros tipos siguen como antes ------------------------------
do $$
declare
  v int;
  v_pdf text := 'ot/' || current_setting('prueba.ot') || '/' || gen_random_uuid() || '.pdf';
begin
  perform test.como_usuario(current_setting('prueba.diseno')::uuid);
  set local role authenticated;
  delete from public.ot_adjuntos where tipo = 'OC_CLIENTE' and orden_id = current_setting('prueba.ot')::uuid;
  get diagnostics v = row_count;
  perform test.afirmar(v = 0, 'Diseño no quita la OC del cliente');
  reset role;
  perform pg_temp.archivo(v_pdf, current_setting('prueba.oficina'));
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  execute pg_temp.sql_anotar(v_pdf, 'ORDEN');
  perform test.afirmar(exists (select 1 from public.ot_adjuntos where ruta_storage = v_pdf), 'Administración sigue subiendo el PDF de la orden');
  reset role;
end $$;

-- 6. Administración la quita -------------------------------------------------------
do $$
declare
  v int;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  delete from public.ot_adjuntos where tipo = 'OC_CLIENTE' and orden_id = current_setting('prueba.ot')::uuid;
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Administración quita la OC del cliente');
  reset role;
end $$;

-- 7. La OT anulada no recibe otra OC --------------------------------------------------
do $$
declare
  v_ruta text := 'ot/' || current_setting('prueba.ot_anulada') || '/oc-cliente-' || gen_random_uuid() || '.pdf';
begin
  perform pg_temp.archivo(v_ruta, current_setting('prueba.oficina'));
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.debe_fallar(pg_temp.sql_anotar(v_ruta, 'OC_CLIENTE', current_setting('prueba.ot_anulada')), 'la OT anulada no recibe la OC del cliente', 'ya no se le sube');
  reset role;
end $$;

-- 8. Ni se le quita la que tenía -------------------------------------------------------
-- La OC que se subió antes de anular, sembrada sin pasar por las reglas.
set local session_replication_role = replica;
insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
values (current_setting('prueba.ot_anulada')::uuid, 'OC_CLIENTE', 'OC de antes de anular.pdf',
        'ot/' || current_setting('prueba.ot_anulada') || '/oc-cliente-' || gen_random_uuid() || '.pdf', 'application/pdf', 4096,
        current_setting('prueba.oficina')::uuid);
set local session_replication_role = origin;
do $$
declare
  v integer;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  select count(*) into v from public.ot_adjuntos where tipo = 'OC_CLIENTE' and orden_id = current_setting('prueba.ot_anulada')::uuid;
  perform test.afirmar(v = 1, 'Administración ve la OC de la OT anulada');
  perform test.debe_fallar(
    format('delete from public.ot_adjuntos where tipo = %L and orden_id = %L', 'OC_CLIENTE', current_setting('prueba.ot_anulada')),
    'Administración no quita la OC de la OT anulada: queda como evidencia', 'se queda como evidencia');
  reset role;
  select count(*) into v from public.ot_adjuntos where tipo = 'OC_CLIENTE' and orden_id = current_setting('prueba.ot_anulada')::uuid;
  perform test.afirmar(v = 1, 'la OC de la OT anulada sigue ahí');
end $$;

-- 9. Contabilidad ve de quién es la venta (migración 20261211100000): lee el
--    cliente de la OT, en consulta; no lo corrige.
do $$
declare v text; n int;
begin
  perform test.como_usuario(current_setting('prueba.conta')::uuid);
  set local role authenticated;
  select cliente into v from public.ot_resumen where id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v = 'QA CLIENTE DE LA OC 559 S.A.C.', format('Contabilidad ve el cliente de la OT (%s)', coalesce(v, 'nada')));
  update public.clientes set razon_social = 'OTRO' where id = current_setting('prueba.cliente')::uuid;
  get diagnostics n = row_count;
  perform test.afirmar(n = 0, 'Contabilidad no corrige el cliente');
  reset role;
  -- Tesorería, que no tiene clientes.ver, lo sigue viendo reservado.
  perform test.como_usuario(current_setting('prueba.teso')::uuid);
  set local role authenticated;
  select cliente into v from public.ot_resumen where id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v is null, 'Tesorería sigue sin leer el cliente');
  reset role;
end $$;

rollback;
