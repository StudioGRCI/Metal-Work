-- Las cuentas del menú, en una sola consulta (migración 20270126101500), con el rol
-- real y `set local role authenticated`. Termina en rollback.
--
-- 1. Sin sesión no contesta, y a `anon` ni le llega.
-- 2. Las cuentas que sabe la función corren todas: ninguna se cae por una columna o
--    una función que ya no está. Con cada puesto, la que no es suya sale con su
--    «no tienes permiso», y ninguna se cae por otra cosa.
-- 3. Cada una se contesta una vez y en su orden; la que nadie conoce lo dice, y las
--    que siguen se cuentan igual.
-- 4. Con 600 OT, 400 abiertas para el taller, las cuentas salen: antes esa lista
--    iba en la dirección de la consulta, que con 500 mide cerca de 19 500 letras.
-- 5. Corre con la sesión de quien pregunta: cada vendedor cuenta lo suyo, y lo que
--    el RLS no le enseña a un puesto tampoco se le cuenta.
-- 6. El costo por cerrar y las que esperan el acta, caso por caso y con la cifra
--    escrita a mano: su regla está también en la lista a la que llevan
--    (`ordenesConCostoPorCerrar`, `ordenesQueEsperanElActa`).
-- 7. La que falla no se lleva a las demás; la que pasa del corte de la base tampoco,
--    y lo que ya estaba contado queda.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000680', 'PRUEBAS 680 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA680', 'Taller prueba de las cuentas del menú') on conflict (codigo) do nothing;

-- Una cuenta por cada puesto que puede tenerla (las jefaturas de taller ya no), y otro vendedor.
do $$
declare v text;
begin
  for v in select r.codigo from public.roles r where r.codigo not in ('JEFE_PRODUCCION', 'JEFE_TALLER') loop
    perform set_config('prueba.' || lower(v), test.crear_usuario(initcap(v), 'Check 680', lower(v) || '.680@prueba.local', v,
                                                                 (select id from public.sedes where codigo = 'QA680'))::text, true);
  end loop;
  perform set_config('prueba.otro_vendedor', test.crear_usuario('Otro', 'Vendedor 680', 'otro.680@prueba.local', 'VENDEDOR',
                                                                (select id from public.sedes where codigo = 'QA680'))::text, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
/** Las cuentas que sabe la función, sacadas de ella misma: una nueva entra sola a este check. */
create or replace function pg_temp.las_que_sabe() returns text[] language sql as $$
  select array_agg(m[1]) from pg_proc p
   cross join lateral regexp_matches(replace(p.prosrc, E'\r', ''), E'\n      when ''([a-z_]+)'' then', 'g') m
   where p.oid = 'public.cuentas_de_mi_puesto(text[])'::regprocedure;
$$;
create or replace function pg_temp.dato(p_cuenta text) returns jsonb language sql as $$
  select c.dato from public.cuentas_de_mi_puesto(array[p_cuenta]) c;
$$;

-- 1. Sin sesión, y sin entrar.
do $$
begin
  perform test.afirmar(not has_function_privilege('anon', 'public.cuentas_de_mi_puesto(text[])', 'execute'), 'quien no entró no la llama');
  perform test.afirmar(has_function_privilege('authenticated', 'public.cuentas_de_mi_puesto(text[])', 'execute'), 'quien entró, sí');
  perform test.afirmar((select not p.prosecdef and p.provolatile = 's' from pg_proc p where p.oid = 'public.cuentas_de_mi_puesto(text[])'::regprocedure),
    'corre con la sesión de quien pregunta y no escribe nada');
  set local role authenticated;
  perform test.debe_fallar('select * from public.cuentas_de_mi_puesto(array[''averias_por_atender''])', 'sin sesión no cuenta nada', 'Ingresa al sistema');
  reset role;
end $$;

-- 2. Todas corren, con cada puesto.
do $$
declare
  v_todas text[] := pg_temp.las_que_sabe();
  v_rol text;
  v_mal text;
  v_da text[];
  v_contadas text[] := '{}';
begin
  perform test.afirmar(cardinality(v_todas) >= 79, format('la función sabe %s cuentas', cardinality(v_todas)));
  for v_rol in select lower(r.codigo) from public.roles r where r.codigo not in ('JEFE_PRODUCCION', 'JEFE_TALLER') order by r.codigo loop
    perform pg_temp.como(v_rol);
    set local role authenticated;
    -- Sin dato y sin decir por qué también es caerse: el globo sale en «!».
    select string_agg(c.cuenta || ' (' || coalesce(c.fallo, 'sin dato') || ')', ', ')
             filter (where c.fallo not like '42501%' or (c.fallo is null and c.dato is null)),
           coalesce(array_agg(c.cuenta) filter (where c.fallo is null and c.dato is not null), '{}')
      into v_mal, v_da
      from public.cuentas_de_mi_puesto(v_todas) c;
    reset role;
    perform test.afirmar(v_mal is null, format('%s: %s cuentas con dato y las demás sin permiso%s', v_rol, cardinality(v_da), coalesce(' · SE CAEN ' || v_mal, '')));
    if v_rol <> 'admin' then v_contadas := v_contadas || v_da; end if;
  end loop;
  -- Sin contar al administrador, que entra por ser administrador y no por el permiso.
  select string_agg(t.cuenta, ', ') into v_mal from unnest(v_todas) t (cuenta) where t.cuenta <> all (v_contadas);
  perform test.afirmar(v_mal is null, 'cada cuenta la puede contar algún puesto' || coalesce(' · NADIE: ' || v_mal, ''));
end $$;

-- 3. Una vez cada una, en orden, y la desconocida.
do $$
declare v_filas text[];
begin
  perform pg_temp.como('supervisor');
  set local role authenticated;
  select array_agg(c.cuenta || ':' || coalesce(c.fallo, 'ok') order by c.lugar) into v_filas
    from public.cuentas_de_mi_puesto(array['rq_por_validar', 'esta_no_existe', null, 'averias_por_atender', 'rq_por_validar']) with ordinality c (cuenta, dato, fallo, lugar);
  perform test.afirmar(v_filas = array['rq_por_validar:ok', 'esta_no_existe:DESCONOCIDA', 'averias_por_atender:ok'],
    'una vez cada una, en su orden; la desconocida lo dice y la que sigue se cuenta');
  perform test.afirmar((select count(*) from public.cuentas_de_mi_puesto('{}')) = 0 and (select count(*) from public.cuentas_de_mi_puesto(null)) = 0, 'sin pedir nada, nada');
  reset role;
end $$;

-- 4. Seiscientas OT: 100 en cada estado; las diez primeras aprobadas a mano, con una etapa sin fecha.
do $$
declare
  v_antes jsonb;
  v_ahora jsonb;
begin
  perform pg_temp.como('diseno');
  set local role authenticated;
  v_antes := jsonb_build_object('planos', pg_temp.dato('ordenes_sin_planos'), 'plan', pg_temp.dato('plan_de_etapas'), 'abiertas', pg_temp.dato('ordenes_abiertas'));
  reset role;

  set local session_replication_role = replica;
  insert into public.ordenes_trabajo (numero, sede_id, estado, descripcion, abierta_en_taller, plan_etapas_manual)
  select 'QA-680-' || n, (select id from public.sedes where codigo = 'QA680'),
         (array['BORRADOR', 'APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'CONTROL_CALIDAD', 'TERMINADA'])[1 + n % 6]::public.estado_ot,
         'OT de la prueba 680', true, n % 2 = 0
    from generate_series(1, 600) n;
  insert into public.ot_etapas (orden_id, nombre, orden_secuencia)
  select o.id, 'Etapa de la prueba 680', 1
    from public.ordenes_trabajo o
   where o.numero like 'QA-680-%' and o.estado = 'PROGRAMADA'
   order by o.numero limit 10;
  set local session_replication_role = origin;

  perform pg_temp.como('diseno');
  set local role authenticated;
  v_ahora := jsonb_build_object('planos', pg_temp.dato('ordenes_sin_planos'), 'plan', pg_temp.dato('plan_de_etapas'), 'abiertas', pg_temp.dato('ordenes_abiertas'));
  reset role;
  perform test.afirmar((v_ahora ->> 'planos')::int - (v_antes ->> 'planos')::int = 400,
    format('las 400 abiertas para el taller, sin planos (da %s y %s)', v_antes ->> 'planos', v_ahora ->> 'planos'));
  -- Con etapas a mano: las de número par, 100 programadas y 100 en control de calidad.
  perform test.afirmar((v_ahora #>> '{plan,sin_etapas}')::int - (v_antes #>> '{plan,sin_etapas}')::int = 190
                   and (v_ahora #>> '{plan,sin_programar}')::int - (v_antes #>> '{plan,sin_programar}')::int = 10,
    format('190 sin etapas y 10 con una sin fecha (da %s)', v_ahora -> 'plan'));
  perform test.afirmar((v_ahora #>> '{abiertas,del_taller}')::int - (v_antes #>> '{abiertas,del_taller}')::int = 100
                   and v_ahora #>> '{abiertas,por_aprobar}' = v_antes #>> '{abiertas,por_aprobar}'
                   and (v_ahora #>> '{abiertas,sin_cliente}')::int - (v_antes #>> '{abiertas,sin_cliente}')::int = 500,
    format('100 del taller por revisar, ninguna más por aprobar, 500 sin cliente (da %s)', v_ahora -> 'abiertas'));
end $$;

-- 5. Lo de cada uno.
do $$
declare
  v_cliente uuid;
  v_id uuid;
  n integer;
begin
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000680', 'QA CLIENTE DE LAS CUENTAS DEL MENÚ S.A.C.') returning id into v_cliente;
  set local session_replication_role = replica;
  for n in 1..3 loop
    v_id := gen_random_uuid();
    insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, estado, observacion, nombre_archivo, ruta_storage, registrado_por)
    values (v_id, 'QA-680-' || n, v_cliente, (select id from public.tipos_carroceria limit 1), 'RECHAZADA', 'Falta el plazo', 'a.pdf', 'cot/' || v_id || '/a.pdf',
            current_setting(case when n = 3 then 'prueba.otro_vendedor' else 'prueba.vendedor' end)::uuid);
  end loop;
  set local session_replication_role = origin;

  perform pg_temp.como('vendedor');
  set local role authenticated;
  perform test.afirmar(pg_temp.dato('mis_cotizaciones_rechazadas') = '2', 'el vendedor cuenta sus dos rechazadas');
  reset role;
  perform pg_temp.como('otro_vendedor');
  set local role authenticated;
  perform test.afirmar(pg_temp.dato('mis_cotizaciones_rechazadas') = '1', 'el otro, la suya');
  reset role;
  set local session_replication_role = replica;
  update public.cotizaciones_pdf set estado = 'POR_REVISAR' where numero like 'QA-680-%';
  set local session_replication_role = origin;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((pg_temp.dato('cotizaciones_por_revisar'))::int >= 3, 'Gerencia ve las que esperan su revisión');
  reset role;
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform test.afirmar(pg_temp.dato('cotizaciones_por_revisar') = '0', 'y Almacén, que no lee cotizaciones, cuenta cero');
  reset role;
end $$;

-- 6. El costo por cerrar y las que esperan el acta, caso por caso.
do $$
declare
  v_cliente uuid;
  v_antes jsonb;
  v_ahora jsonb;
begin
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990010680', 'QA CLIENTE DE LAS TERMINADAS S.A.C.') returning id into v_cliente;
  perform pg_temp.como('administracion');
  set local role authenticated;
  v_antes := pg_temp.dato('costo_por_cerrar');
  reset role;

  create temp table casos_costo (caso text primary key, estado text, tipo text, codigo text, con_unidad boolean, con_cliente boolean, con_cierre boolean) on commit drop;
  insert into casos_costo values
    ('sin-unidad',      'TERMINADA',  'FABRICACION',   null,           false, true,  false),  -- cuenta
    ('en-planta',       'ENTREGADA',  'REPARACION',    'PLANTA',       true,  true,  false),  -- cuenta
    ('unidad-sin-cod',  'FACTURADA',  'REPOTENCIACION', null,          true,  true,  false),  -- cuenta
    ('con-codigo',      'TERMINADA',  'FABRICACION',   'QA 680-2026',  true,  true,  false),
    ('sin-cliente',     'TERMINADA',  'FABRICACION',   null,           false, false, false),
    ('ya-cerrada',      'TERMINADA',  'FABRICACION',   null,           false, true,  true),
    ('garantia',        'TERMINADA',  'GARANTIA',      null,           false, true,  false),
    ('mantenimiento',   'ENTREGADA',  'MANTENIMIENTO', null,           false, true,  false),
    ('en-proceso',      'EN_PROCESO', 'FABRICACION',   null,           false, true,  false);
  set local session_replication_role = replica;
  insert into public.unidades (id, codigo_interno, cliente_id)
  select md5('680-unidad-' || c.caso)::uuid, c.codigo, v_cliente from casos_costo c where c.con_unidad;
  insert into public.ordenes_trabajo (id, numero, sede_id, estado, tipo_trabajo, descripcion, abierta_en_taller, cliente_id, unidad_id)
  select md5('680-costo-' || c.caso)::uuid, 'QA-680-COSTO-' || c.caso, (select id from public.sedes where codigo = 'QA680'),
         c.estado::public.estado_ot, c.tipo::public.tipo_trabajo_ot, 'OT de la prueba 680', true,
         case when c.con_cliente then v_cliente end, case when c.con_unidad then md5('680-unidad-' || c.caso)::uuid end
    from casos_costo c;
  insert into public.ot_cierres_costo (orden_id, costo_pen, lineas, cerrado_por)
  select md5('680-costo-' || c.caso)::uuid, 0, '[]', current_setting('prueba.administracion')::uuid from casos_costo c where c.con_cierre;
  set local session_replication_role = origin;

  perform pg_temp.como('administracion');
  set local role authenticated;
  v_ahora := pg_temp.dato('costo_por_cerrar');
  reset role;
  perform test.afirmar(v_ahora::text::int - v_antes::text::int = 3,
    format('de las nueve, tres esperan el cierre de su costo aquí (da %s y %s)', v_antes, v_ahora));
end $$;

create or replace function pg_temp.por_cerrar() returns integer[] language sql as $$
  select array[(d ->> 'sin_liberar')::int, (d ->> 'sin_liberar_ya_salieron')::int, (d ->> 'liberadas')::int,
               (d ->> 'liberadas_ya_salieron')::int, (d ->> 'entregadas_por_facturar')::int]
    from pg_temp.dato('ordenes_por_cerrar') d;
$$;
/** La regla 7 en ese modo, y lo que cuenta entonces Administración. */
create or replace function pg_temp.por_cerrar_con_la_regla(p_modo text) returns integer[] language plpgsql as $$
declare v integer[];
begin
  set local session_replication_role = replica;
  update public.reglas_entre_areas set modo = p_modo, gobernada = true where codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT';
  set local session_replication_role = origin;
  perform pg_temp.como('administracion');
  set local role authenticated;
  v := pg_temp.por_cerrar();
  reset role;
  return v;
end $$;
do $$
declare
  v_quitada integer[] := pg_temp.por_cerrar_con_la_regla('SE_QUITA');
  v_frena integer[] := pg_temp.por_cerrar_con_la_regla('FRENA');
  v_ahora integer[];
begin
  create temp table casos_acta (caso text primary key, estado text, tipo text, segun text, liberada boolean, acta text) on commit drop;
  insert into casos_acta values
    ('terminada',            'TERMINADA', 'FABRICACION',   'TRABAJO_TERMINADO',   false, null),       -- sin liberar
    ('acta-anulada',         'TERMINADA', 'REPARACION',    'ACTA',                false, 'ANULADA'),  -- sin liberar
    ('salio-sin-liberar',    'ENTREGADA', 'FABRICACION',   null,                  false, null),       -- sin liberar, ya salió
    ('liberada',             'TERMINADA', 'FABRICACION',   'AVANCE_COMPLETO',     true,  null),       -- liberada
    ('salio-liberada',       'ENTREGADA', 'FABRICACION',   'SALIDA_DEL_VEHICULO', true,  null),       -- liberada, ya salió
    ('terminada-con-acta',   'TERMINADA', 'FABRICACION',   'TRABAJO_TERMINADO',   true,  'VIGENTE'),  -- ninguna
    ('entregada-por-acta',   'ENTREGADA', 'FABRICACION',   'ACTA',                true,  'VIGENTE'),  -- por facturar
    ('salio-y-tiene-acta',   'ENTREGADA', 'FABRICACION',   'SALIDA_DEL_VEHICULO', true,  'VIGENTE'),  -- por facturar
    ('por-acta-y-se-anulo',  'ENTREGADA', 'FABRICACION',   'ACTA',                true,  'ANULADA'),  -- por facturar: su estado lo dio un acta
    ('garantia-terminada',   'TERMINADA', 'GARANTIA',      'TRABAJO_TERMINADO',   false, null),       -- ninguna; con la regla en «Frena», sin liberar
    ('mantenimiento-entregado', 'ENTREGADA', 'MANTENIMIENTO', 'ACTA',             true,  'VIGENTE'),  -- ninguna; con la regla en «Frena», por facturar
    ('facturada',            'FACTURADA', 'FABRICACION',   'ACTA',                true,  'VIGENTE');  -- ninguna
  set local session_replication_role = replica;
  insert into public.ordenes_trabajo (id, numero, sede_id, estado, tipo_trabajo, estado_segun, descripcion, abierta_en_taller)
  select md5('680-acta-' || c.caso)::uuid, 'QA-680-ACTA-' || c.caso, (select id from public.sedes where codigo = 'QA680'),
         c.estado::public.estado_ot, c.tipo::public.tipo_trabajo_ot, c.segun, 'OT de la prueba 680', true
    from casos_acta c;
  insert into public.liberaciones_tesoreria (orden_id, liberado_por)
  select md5('680-acta-' || c.caso)::uuid, current_setting('prueba.administracion')::uuid from casos_acta c where c.liberada;
  insert into public.ot_entregas (numero, orden_id, recibe_nombre, anulada_en, motivo_anulacion, unidad_ya_entregada, lo_dijo_su_vehiculo)
  select 'QA-680-' || c.caso, md5('680-acta-' || c.caso)::uuid, 'Quien recibe', case when c.acta = 'ANULADA' then now() end,
         case when c.acta = 'ANULADA' then 'Anulada en la prueba 680' end, case when c.acta = 'ANULADA' then false end, case when c.acta = 'ANULADA' then false end
    from casos_acta c where c.acta is not null;
  set local session_replication_role = origin;

  select array_agg(a - b order by n) into v_ahora
    from unnest(pg_temp.por_cerrar_con_la_regla('SE_QUITA'), v_quitada) with ordinality x (a, b, n);
  perform test.afirmar(v_ahora = array[3, 1, 2, 1, 3],
    format('con la regla 7 quitada: 3 sin liberar (1 ya salió), 2 liberadas (1 ya salió) y 3 por facturar (da %s)', v_ahora));
  select array_agg(a - b order by n) into v_ahora
    from unnest(pg_temp.por_cerrar_con_la_regla('FRENA'), v_frena) with ordinality x (a, b, n);
  perform test.afirmar(v_ahora = array[4, 1, 2, 1, 4],
    format('con la regla 7 en «Frena» entran también la garantía y el mantenimiento (da %s)', v_ahora));
end $$;

-- 7. La que falla y la que se pasa del corte de la base.
create or replace function public.averias_por_confirmar() returns integer language plpgsql stable set search_path to 'public' as $$
begin
  return 1 / 0;
end $$;
do $$
declare v_filas text[];
begin
  perform pg_temp.como('supervisor');
  set local role authenticated;
  select array_agg(c.cuenta || ':' || coalesce(left(c.fallo, 5), 'ok')) into v_filas
    from public.cuentas_de_mi_puesto(array['rq_por_validar', 'averias_por_confirmar', 'averias_por_atender']) c;
  perform test.afirmar(v_filas = array['rq_por_validar:ok', 'averias_por_confirmar:22012', 'averias_por_atender:ok'], 'la que falla no se lleva a las demás');
  reset role;
end $$;

create or replace function public.averias_por_confirmar() returns integer language plpgsql stable set search_path to 'public' as $$
begin
  perform pg_sleep(20);
  return 1;
end $$;
select set_config('request.jwt.claim.sub', current_setting('prueba.supervisor'), true) \gset
set local statement_timeout = '700ms';
set local role authenticated;
create temp table cortada on commit drop as
select c.cuenta || ':' || coalesce(c.fallo, 'ok') as fila
  from public.cuentas_de_mi_puesto(array['rq_por_validar', 'averias_por_confirmar', 'averias_por_atender']) c;
reset role;
set local statement_timeout = 0;
do $$
begin
  perform test.afirmar((select array_agg(c.fila) from cortada c) = array['rq_por_validar:ok', 'averias_por_confirmar:CORTADA', 'averias_por_atender:SIN_TIEMPO'],
    'la que pasa del corte lo dice, lo contado queda y lo que falta se vuelve a pedir');
end $$;

rollback;
