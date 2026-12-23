-- La orden de servicio anulada se ve en Aprobación (migración 20270110140000).
--
-- Logística anula una que espera a Gerencia, o que ella ya aprobó: sale como ANULADA,
-- con quién la anuló, cuándo y por qué, treinta días. Antes la que esperaba
-- desaparecía y la aprobada seguía diciendo «Aprobada». La rechazada que además se
-- anula sigue como rechazada, con el motivo de Gerencia. Todo con la sesión del puesto
-- que lo hace, nunca ADMIN, y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GGE', 'VENDEDOR:GCO'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(split_part(v, ':', 1)) || '.703@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 703', lower(split_part(v, ':', 1)) || '.703@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  foreach v in array array['espera', 'espera_anulada', 'aprobada', 'en_ejecucion', 'aprobada_anulada', 'rechazada', 'rechazada_anulada', 'vieja'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  insert into public.proveedores (numero_documento, razon_social)
  select r, 'PROVEEDOR DE PRUEBA 703'
    from (select '2069' || lpad(n::text, 6, '0') || d::text as r from generate_series(703000, 703200) n, generate_series(0, 9) d) x
   where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores p where p.numero_documento = x.r)
   order by r limit 1 returning id into v_id;
  perform set_config('prueba.proveedor', v_id::text, true);
  insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular) values (v_id, 'BCP', '1917030000703', 'PROVEEDOR DE PRUEBA 703');
  update public.regla_aprobacion_compras set rol_aprobador_id = (select id from public.roles where codigo = 'GERENTE') where unica;
end $$;
create function pg_temp.como(p text) returns void language plpgsql as $$ begin perform test.como_usuario(current_setting('prueba.' || p)::uuid); end $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select current_setting('prueba.' || p)::uuid $$;
-- Lo que la pantalla lee de esa orden: estado, quién y por qué. Vacío si no la trae.
create function pg_temp.ve(p text) returns text language sql as $$
  select concat_ws(' · ', d.aprobacion, coalesce(d.decidida_por, 'nadie'), coalesce(d.motivo_rechazo, 'sin motivo'))
    from public.documentos_por_aprobar() d where d.tipo = 'OS' and d.id = pg_temp.id(p) $$;
create function pg_temp.es(p text, p_esperado text, p_mensaje text) returns void language plpgsql as $$
begin
  perform test.afirmar(pg_temp.ve(p) is not distinct from p_esperado, format('%s (%s: «%s»)', p_mensaje, p, coalesce(pg_temp.ve(p), 'no sale')));
end $$;
select set_config('prueba.logistica', (select public.puesto(u) from public.usuarios u where u.id = pg_temp.id('comprador')), true),
       set_config('prueba.gerencia', (select public.puesto(u) from public.usuarios u where u.id = pg_temp.id('gerente')), true);
select test.afirmar(current_setting('prueba.logistica') <> current_setting('prueba.gerencia'), 'los dos puestos se nombran distinto');

-- ------------------------------------------------ Logística emite, Gerencia decide, Logística anula
select pg_temp.como('comprador'); set local role authenticated;
select public.emitir_orden_servicio(pg_temp.id(x), pg_temp.id('proveedor'), null, (select id from public.areas where codigo = 'ACB'),
  'CHK703_A_26/01', 'Arenado y fondo del chasis completo', null, null, null, 'PEN', 1000, 'CONTADO', 0, 'NO_SUJETA', 'El proveedor no cobra IGV')
  from unnest(array['espera', 'espera_anulada', 'aprobada', 'en_ejecucion', 'aprobada_anulada', 'rechazada', 'rechazada_anulada', 'vieja']) x;
reset role;
select pg_temp.como('gerente'); set local role authenticated;
select test.afirmar((select count(*) from public.documentos_por_aprobar() d where d.proveedor = 'PROVEEDOR DE PRUEBA 703' and d.aprobacion = 'POR_APROBAR') = 8, 'las ocho esperan a Gerencia');
select public.aprobar_orden_servicio(pg_temp.id(x)) from unnest(array['aprobada', 'en_ejecucion', 'aprobada_anulada']) x;
select public.rechazar_orden_servicio(pg_temp.id(x), 'El precio está muy por encima del mercado') from unnest(array['rechazada', 'rechazada_anulada']) x;
reset role;
select pg_temp.como('comprador'); set local role authenticated;
select public.avanzar_orden_servicio(pg_temp.id('en_ejecucion'), 'EN_EJECUCION', null);
select public.avanzar_orden_servicio(pg_temp.id(x), 'ANULADA', 'El cliente retiró la unidad')
  from unnest(array['espera_anulada', 'aprobada_anulada', 'rechazada_anulada', 'vieja']) x;
reset role;
-- Anulada hace treinta y un días: ya no sale, como las demás decididas.
set local session_replication_role = replica;
update public.ordenes_servicio set creado_en = now() - interval '40 days', anulado_en = now() - interval '31 days' where id = pg_temp.id('vieja');
set local session_replication_role = origin;

-- ------------------------------------------------ lo que lee Gerencia
select pg_temp.como('gerente'); set local role authenticated;
select pg_temp.es('espera', 'POR_APROBAR · nadie · sin motivo', 'la que espera sigue esperando');
select pg_temp.es('espera_anulada', 'ANULADA · ' || current_setting('prueba.logistica') || ' · El cliente retiró la unidad', 'la que esperaba y Logística anuló no desaparece: dice quién y por qué');
select pg_temp.es('aprobada_anulada', 'ANULADA · ' || current_setting('prueba.logistica') || ' · El cliente retiró la unidad', 'la aprobada y después anulada ya no dice que está aprobada');
select pg_temp.es('aprobada', 'APROBADA · ' || current_setting('prueba.gerencia') || ' · sin motivo', 'la aprobada, como siempre');
select pg_temp.es('en_ejecucion', 'APROBADA · ' || current_setting('prueba.gerencia') || ' · sin motivo', 'y la que ya empezó');
select pg_temp.es('rechazada', 'RECHAZADA · ' || current_setting('prueba.gerencia') || ' · El precio está muy por encima del mercado', 'la rechazada, con el motivo de Gerencia');
select pg_temp.es('rechazada_anulada', 'RECHAZADA · ' || current_setting('prueba.gerencia') || ' · El precio está muy por encima del mercado', 'y la rechazada que además se anula sigue como la decidió Gerencia');
select pg_temp.es('vieja', null, 'la anulada hace más de treinta días ya no sale');
select test.afirmar((select d.decidida_en = s.anulado_en and d.pedida_en = s.creado_en
                       from public.documentos_por_aprobar() d join public.ordenes_servicio s on s.id = d.id where d.id = pg_temp.id('aprobada_anulada')),
  'con la fecha en que se anuló');
select test.afirmar((select count(*) from public.documentos_por_aprobar() d where d.proveedor = 'PROVEEDOR DE PRUEBA 703' and d.aprobacion = 'POR_APROBAR') = 1, 'y por aprobar queda una');
select test.debe_fallar($$ select public.aprobar_orden_servicio(pg_temp.id('espera_anulada')) $$, 'la anulada no se aprueba');
reset role;

-- ------------------------------------------------ con más de trescientas en el mes, la que se decide hoy sale
savepoint muchas;
set local session_replication_role = replica;
do $$
declare v_columnas text := (select string_agg(quote_ident(column_name), ', ') from information_schema.columns
                             where table_schema = 'public' and table_name = 'ordenes_servicio' and is_generated = 'NEVER');
begin
  execute format($sql$
    insert into public.ordenes_servicio (%1$s)
    select %1$s from (
      select (jsonb_populate_record(s, jsonb_build_object('id', gen_random_uuid(), 'numero', 'OS-CHK703-' || n,
                                                          'creado_en', now() - interval '2 days', 'aprobado_en', now() - interval '1 day'))).*
        from public.ordenes_servicio s, generate_series(1, 320) n where s.id = pg_temp.id('aprobada')) x $sql$, v_columnas);
end $$;
update public.ordenes_servicio set creado_en = now() - interval '50 days' where id in (pg_temp.id('aprobada_anulada'), pg_temp.id('espera'));
set local session_replication_role = origin;
select pg_temp.como('gerente'); set local role authenticated;
select test.afirmar((select count(*) from public.documentos_por_aprobar()) = 300, 'son más de trescientas');
select pg_temp.es('aprobada_anulada', 'ANULADA · ' || current_setting('prueba.logistica') || ' · El cliente retiró la unidad', 'la que se pidió hace cincuenta días y se anuló hoy sale');
select pg_temp.es('espera', 'POR_APROBAR · nadie · sin motivo', 'y la que espera desde entonces, también');
reset role;
rollback to savepoint muchas;

-- ------------------------------------------------ quién puede leerla no cambia
select pg_temp.como('comprador'); set local role authenticated;
select pg_temp.es('espera_anulada', 'ANULADA · ' || current_setting('prueba.logistica') || ' · El cliente retiró la unidad', 'Logística, que ve las compras, lee lo mismo');
reset role;
select pg_temp.como('vendedor'); set local role authenticated;
select test.debe_fallar($$ select * from public.documentos_por_aprobar() $$, 'Ventas no la lee', 'No tienes permiso para ver lo que espera');
reset role;
select test.afirmar(not has_function_privilege('anon', 'public.documentos_por_aprobar()', 'execute'), 'ni quien no entró al sistema');

rollback;
