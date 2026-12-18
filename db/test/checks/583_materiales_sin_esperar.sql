-- Entrega 4 del plan «áreas conectadas pero independientes» (migración
-- 20261226100000): el material deja de quedarse parado esperando a otra área.
--
--   0. Las reglas 15 y 17 esperan 2 días hábiles y la 20 avisa; gobiernan su
--      candado y tienen su fila en el historial. A Gerencia no le queda nada.
--   1. Regla 15: el pedido recién hecho sigue esperando a Requerimientos;
--      pasados sus días, Almacén lo revisa con un motivo, queda «sin validar»
--      y el pendiente le llega a Requerimientos. Requerimientos lo valida
--      después y el pendiente se cierra; anular el RQ también lo cierra.
--   2. Regla 17: Logística compra el RQ que Almacén no revisó, pasados sus
--      días y con un motivo; la OC le llega a Gerencia «sin revisión de
--      stock». La revisión tardía anota lo que había sin mover el RQ, avisa a
--      Logística si tenía parte y cierra el pendiente; «Listo en almacén»
--      también lo cierra. Si Almacén lo da por «Listo» sin anotar qué tenía,
--      Gerencia no lee «no tenía nada»: lee que el RQ ya está listo.
--   3. Regla 20: Logística compra el material con la unidad por confirmar sin
--      motivo, el pendiente le queda a Almacén, y recibirlo confirma la unidad
--      y lo cierra. Si esa compra se rechaza y ninguna otra lo trae, el
--      pendiente se cierra; con otra compra viva, sigue.
--   4. Lo abierto del mismo material, para unirse a él.
--   5. Vuelta a «Frena»: todo frena como antes, con el mensaje de siempre.
--   6. Lo que igual frena (auditoría): el RQ que se pasa del metrado no se
--      compra sin revisión (regla 16 manda), y recién autorizado espera sus
--      2 días desde el visto, no desde la validación; el pedido sin su área no sigue sin
--      validar, el RQ de antes sin pendiente no se revisa tarde y la OC de un
--      área administrativa no lleva la unidad por confirmar. Los 2 días cuentan
--      desde que el RQ le llega a Almacén por cada camino que lo suelta del
--      metrado (la cantidad corregida, el RQ anterior anulado, el metrado
--      ampliado); un cambio de Diseño que no suelta nada no reinicia la espera,
--      y el recorrido dice la misma hora. Y el límite que se conoce: el RQ que
--      Almacén ya tenía, frenado y soltado otra vez, no vuelve a esperar.
--
-- Cada paso con el puesto que lo da y `set local role authenticated`; ADMIN
-- solo para cambiar el modo de una regla, que es lo único suyo (decisión 6).
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  -- Una sola supervisión activa por área: la que ya hubiera se aparta mientras dura la prueba.
  set local session_replication_role = replica;
  update public.usuarios u set activo = false
   where u.activo and u.rol_id = (select id from public.roles where codigo = 'SUPERVISOR')
     and u.area_id in (select id from public.areas where codigo in ('PRD'));
  set local session_replication_role = origin;
  foreach v in array array['SUPERVISOR:PRD:sup', 'REQUERIMIENTOS:REQ:req', 'ALMACENERO:ALM:alm', 'COMPRADOR:LOG:log',
                           'GERENTE:GGE:ger', 'ADMIN:TIC:admin', 'ADMINISTRACION:ADM:adm'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, split_part(v, ':', 3) || '.583@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 583', split_part(v, ':', 3) || '.583@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || split_part(v, ':', 3), v_id::text, true);
  end loop;
  perform set_config('prueba.area_prd', (select id::text from public.areas where codigo = 'PRD'), true);
  perform set_config('prueba.und', (select id::text from public.unidades_medida where codigo = 'UND'), true);
  perform set_config('prueba.cat', (select id::text from public.categorias_material
                                     where activo and almacen = 'CONSUMIBLES' order by codigo limit 1), true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values
    ('CHK583-DIS', 'Disco de corte del check 583', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat', v, true);
  -- Dos materiales con la unidad todavía por confirmar.
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente) values
    ('CHK583-PEN', 'Pintura epóxica del check 583', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, true)
  returning id::text into v;
  perform set_config('prueba.mat_p', v, true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente) values
    ('CHK583-PEQ', 'Thinner acrílico del check 583', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, true)
  returning id::text into v;
  perform set_config('prueba.mat_q', v, true);
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente) values
    ('CHK583-PER', 'Masilla plástica del check 583', current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, true)
  returning id::text into v;
  perform set_config('prueba.mat_r', v, true);
  -- Un accesorio que el metrado del código no tiene: se pasa entero (regla 16).
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id) values
    ('CHK583-FAR', 'Faro LED del check 583',
     (select id from public.categorias_material where activo and almacen = 'ACCESORIOS' order by codigo limit 1),
     current_setting('prueba.und')::uuid)
  returning id::text into v;
  perform set_config('prueba.mat_far', v, true);
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000584' || d, 'PROVEEDOR DE PRUEBA 583', 'Av. Argentina 583, Lima', '999 583 583' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000584' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  foreach v in array array['rq_a', 'rq_b', 'rq_c', 'rq_d', 'rq_e', 'rq_f', 'rq_g', 'rq_h', 'oc_d', 'oc_g', 'oc20', 'oc20b', 'oc20c',
                           'alta', 'alta_q', 'mov20', 'oc20d', 'rq_m', 'rq_i', 'oc_m', 'oc_area', 'rq_l', 'oc_l', 'oc20e',
                           'rq_n', 'corr_n', 'rq_o1', 'rq_o2', 'rq_p', 'rq_q', 'rq_r'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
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
create or replace function pg_temp.lineas(p_cantidad numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', p_cantidad));
$$;
-- Lleva el registro del RQ diez días atrás: su espera ya pasó los 2 días hábiles.
create or replace function pg_temp.hace_dias(p_rq text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.requerimientos set creado_en = now() - interval '10 days' where id = pg_temp.id(p_rq);
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.pendiente(p_regla text, p_doc text) returns public.pendientes_entre_areas
language sql security definer set search_path to 'public' as $$
  select e.* from public.pendientes_entre_areas e
   where e.regla_codigo = p_regla and e.documento_id = pg_temp.id(p_doc)
   order by e.creado_en desc limit 1;
$$;
create or replace function pg_temp.avisos(p_clave text, p_doc text, p_leidos boolean default null) returns integer
language sql security definer set search_path to 'public' as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_clave) and n.origen_tabla = 'pendientes_entre_areas'
     and (p_leidos is null or (n.leida_en is not null) = p_leidos)
     and n.origen_id in (select e.id from public.pendientes_entre_areas e where e.documento_id = pg_temp.id(p_doc));
$$;
create or replace function pg_temp.avisos_rq(p_clave text, p_rq text, p_titulo text) returns integer
language sql security definer set search_path to 'public' as $$
  select count(*)::integer from public.notificaciones n
   where n.usuario_id = pg_temp.id(p_clave) and n.origen_id = pg_temp.id(p_rq) and n.titulo like p_titulo;
$$;
create or replace function pg_temp.regla(p_codigo text, p_modo text, p_dias integer, p_motivo text) returns void language plpgsql as $$
begin
  perform pg_temp.como('admin');
  set local role authenticated;
  perform public.cambiar_regla_entre_areas(p_codigo, p_modo, p_dias, p_motivo);
  reset role;
end $$;
create or replace function pg_temp.revisar(p_rq text, p_stock numeric[]) returns uuid language sql as $$
  select public.rq_revisar_stock(pg_temp.id(p_rq),
    (select jsonb_agg(jsonb_build_object('item', l.item, 'en_stock', p_stock[l.item]) order by l.item)
       from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id(p_rq)), 'Revisión del check 583');
$$;
create or replace function pg_temp.comprar(p_oc text, p_rq text, p_material text) returns uuid language sql as $$
  select public.emitir_compra_de_requerimientos(pg_temp.id(p_oc),
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.' || p_material), 'cantidad', 2, 'precio', 15,
      'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id(p_rq)))),
    pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', false);
$$;
create or replace function pg_temp.directa(p_oc text, p_material text) returns uuid language sql as $$
  select public.emitir_compra_directa(pg_temp.id(p_oc), pg_temp.id('proveedor'), null, 'Compra directa del check 583',
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.' || p_material), 'cantidad', 5, 'precio', 12)),
    null, 'CONTADO', 0, 'PEN', false, 'PLANTA');
$$;
grant execute on function pg_temp.como(text), pg_temp.id(text), pg_temp.lineas(numeric), pg_temp.pendiente(text, text),
  pg_temp.avisos(text, text, boolean), pg_temp.avisos_rq(text, text, text), pg_temp.revisar(text, numeric[]),
  pg_temp.comprar(text, text, text), pg_temp.directa(text, text) to authenticated;

-- ============================================ 0. Lo que quedó al aplicar
select test.afirmar(
  (select array_agg(r.codigo || ':' || r.modo || ':' || coalesce(r.dias_de_espera::text, '-') || ':' || r.gobernada
                    || ':' || r.pide_motivo || ':' || r.permiso_que_debe || ':' || coalesce(r.permiso_que_espera, '-')
                    || ':' || r.documento_tipo || ':' || coalesce(r.funcion_que_ve, '-') order by r.numero)
     from public.reglas_entre_areas r where r.numero in (15, 17, 20))
  = array['PEDIDO_VALIDADO_PARA_ALMACEN:ESPERA:2:true:true:requerimientos.validar:almacen.recibir:REQUERIMIENTO:ve_el_requerimiento',
          'STOCK_REVISADO_PARA_COMPRAR:ESPERA:2:true:true:almacen.recibir:compras.crear:REQUERIMIENTO:ve_el_requerimiento',
          'UNIDAD_CONFIRMADA_DEL_MATERIAL:AVISA:-:true:false:almacen.recibir:-:MATERIAL:-'],
  '0. las reglas 15 y 17 esperan 2 días hábiles y la 20 avisa sin pedir motivo, cada una con su documento y sus puestos');
select test.afirmar(
  (select count(*) = 3 and bool_and(c.cambiado_por is null and c.modo_antes = 'FRENA')
     from public.reglas_entre_areas_cambios c
    where c.regla_codigo in ('PEDIDO_VALIDADO_PARA_ALMACEN', 'STOCK_REVISADO_PARA_COMPRAR', 'UNIDAD_CONFIRMADA_DEL_MATERIAL')),
  '0. cada una con su fila en el historial, como entrega del sistema');
select test.afirmar(
  (select bool_and(r.modo = 'FRENA') from public.reglas_entre_areas r where r.numero in (16, 19, 21)),
  '0. lo que se pasa del metrado, el recojo y la unidad de la OT siguen frenando');
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where r.codigo = 'GERENTE' and rp.permiso_codigo in ('requerimientos.validar', 'almacen.recibir', 'compras.crear')),
  '0. a Gerencia no le queda ningún pendiente ni da los pasos de otra área: consulta y aprueba');
select test.afirmar(
  public.dias_habiles_entre(((now() - interval '10 days') at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date) >= 2,
  '0. diez días atrás son al menos dos días hábiles con el calendario de la base');
do $$
declare f text;
begin
  foreach f in array array['public.ve_el_requerimiento(uuid)', 'public.compras_sin_revision_de_stock(uuid[])',
                           'public.requerimientos_entre_areas(uuid[])', 'public.abiertos_del_material(uuid[])'] loop
    perform test.afirmar(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'),
                         '0. anon no llama ' || f || '; una sesión sí');
  end loop;
  foreach f in array array['public.fn_entre_areas_rq_cierra()', 'public.fn_entre_areas_unidad_al_recibir()',
                           'public.fn_entre_areas_material_cierra()'] loop
    perform test.afirmar(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'),
                         '0. ' || f || ' lo llama el sistema, no la gente');
  end loop;
end $$;

-- ============================================ 1. Regla 15: el pedido sin validar
select pg_temp.como('sup');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id(x), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos para la unidad de prueba 583', null, pg_temp.lineas(4))
  from unnest(array['rq_a', 'rq_b', 'rq_c', 'rq_h']) x;
reset role;
select test.afirmar((select count(*) = 4 and bool_and(estado = 'PEDIDO') from public.requerimientos
                      where id in (pg_temp.id('rq_a'), pg_temp.id('rq_b'), pg_temp.id('rq_c'), pg_temp.id('rq_h'))),
  '1. el RQ del supervisor nace como pedido para Requerimientos');
select pg_temp.hace_dias('rq_b');
select pg_temp.hace_dias('rq_c');
select pg_temp.hace_dias('rq_h');

select pg_temp.como('alm');
set local role authenticated;
select test.afirmar(
  (select not puede_seguir and not siguio and sigue_el > (now() at time zone 'America/Lima')::date and dias_de_espera = 2
     from public.requerimientos_entre_areas(array[pg_temp.id('rq_a')]) where regla = 'PEDIDO_VALIDADO_PARA_ALMACEN')
  and (select puede_seguir and not siguio from public.requerimientos_entre_areas(array[pg_temp.id('rq_b')])
        where regla = 'PEDIDO_VALIDADO_PARA_ALMACEN'),
  '1. Almacén ve que el pedido de hoy espera hasta su día y el de hace diez días ya puede seguir');
select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_a'),
  'El área necesita los discos para hoy mismo');
select test.debe_fallar($$ select pg_temp.revisar('rq_a', array[0]) $$,
  '1. el pedido de hoy sigue esperando a Requerimientos aunque Almacén dé un motivo', 'pasa a Almacén cuando Requerimientos lo valida');
select test.debe_fallar($$ select pg_temp.revisar('rq_b', array[0]) $$,
  '1. pasados sus días, sin decir por qué, Almacén sigue esperando', 'pasa a Almacén cuando Requerimientos lo valida');
select test.debe_fallar($$ select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_b'), 'ya') $$,
  '1. el motivo dice algo', 'por qué sigues sin esperar');
select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_b'),
  'Requerimientos no entra hace días y el área espera');
select test.afirmar(pg_temp.revisar('rq_b', array[1]) = pg_temp.id('rq_b'), '1. con su motivo, Almacén revisa el pedido');
select test.afirmar(
  (select siguio from public.requerimientos_entre_areas(array[pg_temp.id('rq_b')]) where regla = 'PEDIDO_VALIDADO_PARA_ALMACEN'),
  '1. y el RQ le sale «sin validar» mientras Requerimientos no lo valide');
reset role;
select test.afirmar(
  (select estado = 'SIN_STOCK' and validado_en is null and revision_stock_por = pg_temp.id('alm')
     from public.requerimientos where id = pg_temp.id('rq_b')),
  '1. el pedido pasó a Almacén sin validar: revisado, por comprar, y la validación sigue en blanco');
select test.afirmar(
  (select estado = 'ABIERTO' and permiso_que_debe = 'requerimientos.validar' and avanzo_por = pg_temp.id('alm')
          and motivo = 'Requerimientos no entra hace días y el área espera' and documento_nombre is not null
          and esperaba_desde is not null
     from pg_temp.pendiente('PEDIDO_VALIDADO_PARA_ALMACEN', 'rq_b')),
  '1. el pendiente le queda a Requerimientos, con el motivo de Almacén y desde cuándo esperaba');
select test.afirmar(pg_temp.avisos('req', 'rq_b', false) = 1 and pg_temp.avisos('ger', 'rq_b') = 0,
  '1. a Requerimientos le llega el aviso; a Gerencia, no');

select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_c'),
  'Logística quiere adelantarse a Almacén') $$,
  '1. Logística no dice por qué sigue un pedido: es el paso de Almacén', 'Tu puesto no registra este paso');
reset role;
select pg_temp.como('sup');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_c'),
  'El supervisor se cansó de esperar') $$,
  '1. el supervisor tampoco', 'Tu puesto no registra este paso');
select test.debe_fallar($$ select public.validar_requerimiento(pg_temp.id('rq_b'), null) $$,
  '1. el supervisor no lo valida después', 'Requerimientos');
reset role;
-- Nadie pone la validación a mano: solo la función, con su marca.
select test.debe_fallar($$ update public.requerimientos set validado_en = now(), validado_por = pg_temp.id('req')
                            where id = pg_temp.id('rq_b') $$,
  '1. la validación tardía no se escribe en la tabla sin pasar por Requerimientos', 'ya se validó');

-- Requerimientos lo valida después: el RQ no se mueve y el pendiente se cierra.
select pg_temp.como('req');
set local role authenticated;
select test.afirmar(public.validar_requerimiento(pg_temp.id('rq_b'), 'Validado tarde, todo en orden') = pg_temp.id('rq_b'),
  '1. Requerimientos valida después el pedido que Almacén ya revisó');
select test.afirmar(public.validar_requerimiento(pg_temp.id('rq_b'), 'Validado tarde, todo en orden') = pg_temp.id('rq_b'),
  '1. el mismo envío repetido devuelve lo de antes');
reset role;
select test.afirmar(
  (select estado = 'SIN_STOCK' and validado_por = pg_temp.id('req') and nota_validacion = 'Validado tarde, todo en orden'
     from public.requerimientos where id = pg_temp.id('rq_b')),
  '1. validado, sigue donde estaba: por comprar');
select test.afirmar(
  (select estado = 'CERRADO' and cerrado_por = pg_temp.id('req') and dias_habiles_que_tardo >= 2
     from pg_temp.pendiente('PEDIDO_VALIDADO_PARA_ALMACEN', 'rq_b'))
  and pg_temp.avisos('req', 'rq_b', false) = 0,
  '1. el pendiente se cerró solo, con quién, los días que tardó y su aviso leído');
select test.afirmar(pg_temp.avisos_rq('sup', 'rq_b', 'Pedido validado: %') = 1,
  '1. a quien lo pidió le llega que se validó');

-- Lo que no siguió sin validar no se valida fuera de su momento.
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_d'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos y pernos que registra Requerimientos en la prueba 583', null,
  jsonb_build_array(jsonb_build_object('descripcion', 'Pernos hexagonales 583', 'cantidad', 2,
                                       'unidad_medida_id', current_setting('prueba.und'), 'categoria_id', current_setting('prueba.cat')),
                    jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 2)));
select test.debe_fallar($$ select public.validar_requerimiento(pg_temp.id('rq_d'), null) $$,
  '1. el RQ que registró Requerimientos no se valida: no es un pedido', 'no es un pedido por validar');
reset role;

-- Anular el pedido que siguió sin validar cierra su pendiente.
select pg_temp.como('alm');
set local role authenticated;
select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_c'),
  'El área necesita los discos y nadie lo valida');
select public.rq_marcar_sin_stock(pg_temp.id('rq_c'), 'No hay discos');
reset role;
select test.afirmar((select estado = 'ABIERTO' from pg_temp.pendiente('PEDIDO_VALIDADO_PARA_ALMACEN', 'rq_c')),
  '1. «No hay nada» también sigue con el motivo de Almacén');
select pg_temp.como('req');
set local role authenticated;
select public.anular_requerimiento(pg_temp.id('rq_c'), 'No procede: el área ya tiene discos en su código');
reset role;
select test.afirmar((select estado = 'CERRADO' from pg_temp.pendiente('PEDIDO_VALIDADO_PARA_ALMACEN', 'rq_c')),
  '1. el RQ anulado ya no espera su validación: el pendiente se cierra');

-- ============================================ 2. Regla 17: el RQ sin revisión de stock
select pg_temp.como('log');
set local role authenticated;
select public.logistica_alta_material(pg_temp.id('alta'), 'Pernos hexagonales 583', current_setting('prueba.cat')::uuid,
  current_setting('prueba.und')::uuid, null);
select test.debe_fallar($$ select pg_temp.comprar('oc_d', 'rq_d', 'alta') $$,
  '2. el RQ de hoy sigue esperando la revisión de Almacén', 'Almacén todavía no revisó el stock');
reset role;
select pg_temp.hace_dias('rq_d');
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.comprar('oc_d', 'rq_d', 'alta') $$,
  '2. pasados sus días, sin decir por qué, Logística sigue esperando', 'Almacén todavía no revisó el stock');
select test.afirmar(
  (select puede_seguir and not siguio from public.requerimientos_entre_areas(array[pg_temp.id('rq_d')])
    where regla = 'STOCK_REVISADO_PARA_COMPRAR'),
  '2. Logística ve que ya puede comprarlo con un motivo');
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_d'),
  'El área para la unidad si no llegan los pernos');
-- Dos materiales: los pernos que dio de alta Logística y los discos del catálogo.
select test.afirmar(public.emitir_compra_de_requerimientos(pg_temp.id('oc_d'),
    jsonb_build_array(
      jsonb_build_object('material_id', current_setting('prueba.alta'), 'cantidad', 2, 'precio', 3,
                         'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l
                                      where l.requerimiento_id = pg_temp.id('rq_d') and l.item = 1)),
      jsonb_build_object('material_id', current_setting('prueba.mat'), 'cantidad', 2, 'precio', 15,
                         'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l
                                      where l.requerimiento_id = pg_temp.id('rq_d') and l.item = 2))),
    pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', false) = pg_temp.id('oc_d'),
  '2. con su motivo, Logística compra el RQ que Almacén no revisó');
reset role;
select test.afirmar(
  (select estado = 'EN_ATENCION' and revision_stock_en is null from public.requerimientos where id = pg_temp.id('rq_d')),
  '2. el RQ pasa a «En compra» sin la revisión de stock');
select test.afirmar(
  (select estado = 'ABIERTO' and permiso_que_debe = 'almacen.recibir' and avanzo_por = pg_temp.id('log')
     from pg_temp.pendiente('STOCK_REVISADO_PARA_COMPRAR', 'rq_d'))
  and pg_temp.avisos('alm', 'rq_d', false) = 1,
  '2. el pendiente le queda a Almacén, con su aviso');
select pg_temp.como('ger');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and(requerimiento = (select numero from public.requerimientos where id = pg_temp.id('rq_d'))
                                    and not revisado_tarde and tenia is null)
     from public.compras_sin_revision_de_stock(array[pg_temp.id('oc_d')]) where compra = pg_temp.id('oc_d')),
  '2. la OC le llega a Gerencia «sin revisión de stock», con el RQ que la explica');
select test.debe_fallar($$ select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_d'),
  'Gerencia quiere que se compre ya') $$,
  '2. Gerencia no dice por qué sigue: consulta y aprueba', 'Tu puesto no registra este paso');
reset role;
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_d'),
  'Almacén no puede comprar por Logística') $$,
  '2. Almacén no dice por qué sigue la compra: es el paso de Logística', 'Tu puesto no registra este paso');
-- La revisión tardía: había un disco de dos.
select test.afirmar(pg_temp.revisar('rq_d', array[0, 1]) = pg_temp.id('rq_d'), '2. Almacén revisa el stock después de la compra');
reset role;
select test.afirmar(
  (select r.estado = 'EN_ATENCION' and r.revision_stock_por = pg_temp.id('alm') from public.requerimientos r where r.id = pg_temp.id('rq_d'))
  and (select array_agg(l.cantidad_en_stock order by l.item) = array[0, 1]::numeric[]
          and bool_and(l.stock_revisado_en is not null)
          and bool_and(l.material_id is not null)
          and (array_agg(l.material_id order by l.item))[1] = pg_temp.id('alta')
         from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq_d')),
  '2. la revisión tardía anota lo que había sin mover el RQ, y el insumo nuevo toma el material que se compró');
select test.afirmar(
  (select estado = 'CERRADO' and cerrado_por = pg_temp.id('alm') from pg_temp.pendiente('STOCK_REVISADO_PARA_COMPRAR', 'rq_d'))
  and pg_temp.avisos('alm', 'rq_d', false) = 0,
  '2. el pendiente se cerró solo con la revisión');
select test.afirmar(pg_temp.avisos_rq('log', 'rq_d', 'Almacén tenía parte: %') = 1,
  '2. Logística sabe que Almacén tenía parte, para revisar si la orden compra de más');
select pg_temp.como('ger');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and(revisado_tarde and tenia like '1 UND Disco de corte del check 583%')
     from public.compras_sin_revision_de_stock(array[pg_temp.id('oc_d')])),
  '2. revisado después, Gerencia ve que Almacén revisó tarde y qué tenía, para aprobar sabiéndolo');
reset role;
-- Revisado tarde y después dado por listo: Gerencia lo sabe listo (la orden puede sobrar) y con lo que tenía.
select pg_temp.como('alm');
set local role authenticated;
select public.rq_marcar_listo_en_almacen(pg_temp.id('rq_d'), 'Con lo que había alcanzó');
reset role;
select pg_temp.como('ger');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and(estado = 'LISTO_EN_ALMACEN' and revisado_tarde and tenia like '1 UND Disco de corte del check 583%')
     from public.compras_sin_revision_de_stock(array[pg_temp.id('oc_d')])),
  '2. revisado tarde y dado por listo, Gerencia lo ve listo (la orden puede sobrar) y con lo que tenía');
reset role;

-- Por «En compra» (rq_marcar_en_atencion) y cerrado con «Listo en almacén».
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_e'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos que se compran sin revisión en la prueba 583', null, pg_temp.lineas(1));
reset role;
select pg_temp.hace_dias('rq_e');
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$ select public.rq_marcar_en_atencion(pg_temp.id('rq_e'), null) $$,
  '2. sin motivo, «En compra» también espera a Almacén', 'Almacén todavía no revisó el stock');
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_e'),
  'Se compra ya: el proveedor cierra hoy');
select test.afirmar(public.rq_marcar_en_atencion(pg_temp.id('rq_e'), null) = pg_temp.id('rq_e'),
  '2. con su motivo, Logística lo pone «En compra»');
reset role;
select test.afirmar(pg_temp.avisos_rq('alm', 'rq_e', 'En compra: %') = 1,
  '2. a Almacén le llega que está en compra sin su revisión');
select pg_temp.como('alm');
set local role authenticated;
select public.rq_marcar_listo_en_almacen(pg_temp.id('rq_e'), 'Llegó todo');
reset role;
select test.afirmar((select estado = 'CERRADO' from pg_temp.pendiente('STOCK_REVISADO_PARA_COMPRAR', 'rq_e')),
  '2. listo en almacén, ya no hay stock que revisar: el pendiente se cierra');

-- Comprado sin revisión con su OC por aprobar, y Almacén lo da por «Listo» sin
-- anotar qué tenía: Gerencia no lee «no tenía nada», lee que el RQ ya está listo.
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_l'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos que Almacén da por listos en la prueba 583', null, pg_temp.lineas(2));
reset role;
select pg_temp.hace_dias('rq_l');
select pg_temp.como('log');
set local role authenticated;
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_l'),
  'Se compra ya: el proveedor cierra hoy');
select test.afirmar(pg_temp.comprar('oc_l', 'rq_l', 'mat') = pg_temp.id('oc_l'), '2. comprado sin revisión, la OC espera a Gerencia');
reset role;
select pg_temp.como('alm');
set local role authenticated;
select public.rq_marcar_listo_en_almacen(pg_temp.id('rq_l'), 'Estaban los dos');
reset role;
select pg_temp.como('ger');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and(estado = 'LISTO_EN_ALMACEN' and not revisado_tarde and tenia is null)
     from public.compras_sin_revision_de_stock(array[pg_temp.id('oc_l')])),
  '2. dado por listo sin revisar, Gerencia lee que el RQ ya está listo (la orden puede sobrar), no que no tenía nada');
reset role;

-- ============================================ 3. Regla 20: la unidad por confirmar
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(pg_temp.directa('oc20', 'mat_p') = pg_temp.id('oc20'),
  '3. Logística compra el material con la unidad por confirmar, sin escribir un motivo');
select test.afirmar(pg_temp.directa('oc20b', 'mat_p') = pg_temp.id('oc20b'), '3. y otra vez, en otra compra');
select test.debe_fallar($$ select public.entre_areas_seguir('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'MATERIAL', pg_temp.id('mat_p'),
  'Logística quiere dar un motivo') $$,
  '3. la unidad por confirmar no pide motivo', 'no pide un motivo');
-- El alta con el nombre de uno que ya está, con la unidad por confirmar: devuelve ese.
select test.afirmar(
  (select material_id = pg_temp.id('mat_q') and ya_estaba
     from public.logistica_alta_material(pg_temp.id('alta_q'), 'Thinner acrílico del check 583',
            current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null)),
  '3. el alta de Logística devuelve el material que ya está, aunque su unidad siga por confirmar');
reset role;
select test.afirmar(
  (select count(*) = 1 and bool_and(e.estado = 'ABIERTO' and e.permiso_que_debe = 'almacen.recibir'
                                    and e.motivo = 'Logística lo compró con la unidad por confirmar.'
                                    and e.avanzo_por = pg_temp.id('log'))
     from public.pendientes_entre_areas e
    where e.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and e.documento_id = pg_temp.id('mat_p')),
  '3. un solo pendiente por material, para Almacén, aunque se compre dos veces');
select test.afirmar(pg_temp.pendiente('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'mat_q') is null
                    and pg_temp.avisos('alm', 'mat_p', false) = 1,
  '3. el alta sola no le deja nada a Almacén (todavía no hay qué recibir); la compra del otro sí, con su aviso');
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(pg_temp.directa('oc20d', 'mat_q') = pg_temp.id('oc20d'), '3. comprado, el material del alta');
reset role;
select test.afirmar((select estado = 'ABIERTO' from pg_temp.pendiente('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'mat_q')),
  '3. queda pendiente al comprarlo');

-- Aprobada, Almacén ve la compra abierta del material para unirse a ella.
set constraints all immediate;
select pg_temp.como('ger');
set local role authenticated;
select public.aprobar_compra(pg_temp.id('oc20'));
-- Rechazada una de las dos compras de la pintura, la otra sigue viva: el pendiente sigue.
select public.rechazar_compra(pg_temp.id('oc20b'), 'Se compra en la otra orden del check 583');
reset role;
select test.afirmar((select estado = 'ABIERTO' from pg_temp.pendiente('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'mat_p')),
  '3. rechazada una compra, con otra viva del mismo material el pendiente sigue');
select pg_temp.como('alm');
set local role authenticated;
select test.afirmar(
  (select count(*) >= 1 and bool_and(cantidad = 5)
     from public.abiertos_del_material(array[pg_temp.id('mat_p')]) where tipo = 'ORDEN_COMPRA' and documento = pg_temp.id('oc20')),
  '4. Almacén ve la OC aprobada que todavía no llega, con lo que falta, antes de registrar «Llegó material»');
-- Recibirla confirma la unidad y cierra el pendiente.
select public.entre_areas_seguir('ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'ORDEN_COMPRA', pg_temp.id('oc20'),
  'El proveedor trajo la pintura a la planta');
select public.registrar_recepcion_material(pg_temp.id('mov20'),
  (select d.id from public.orden_compra_material_detalles d where d.orden_compra_id = pg_temp.id('oc20')), 5, 'GR T001-583');
reset role;
select test.afirmar((select not unidad_pendiente from public.materiales where id = pg_temp.id('mat_p'))
                    and (select estado = 'CERRADO' and cerrado_por = pg_temp.id('alm')
                           from pg_temp.pendiente('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'mat_p'))
                    and pg_temp.avisos('alm', 'mat_p', false) = 0,
  '3. al recibir la compra, Almacén lo contó en esa unidad: queda confirmada y el pendiente se cierra');
-- Rechazada la única compra del thinner, ya no llega nada que contar: se cierra.
select pg_temp.como('ger');
set local role authenticated;
select public.rechazar_compra(pg_temp.id('oc20d'), 'No se compra este thinner en el check 583');
reset role;
select test.afirmar(
  (select estado = 'CERRADO' from pg_temp.pendiente('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'mat_q'))
  and (select unidad_pendiente from public.materiales where id = pg_temp.id('mat_q'))
  and pg_temp.avisos('alm', 'mat_q', false) = 0,
  '3. rechazada la única compra, el pendiente se cierra y la unidad sigue por confirmar');
-- Comprado otra vez, vuelve a quedar pendiente; confirmar la unidad en el catálogo lo cierra.
select pg_temp.como('log');
set local role authenticated;
select pg_temp.directa('oc20e', 'mat_q');
reset role;
select test.afirmar(
  (select count(*) = 1 from public.pendientes_entre_areas e
    where e.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and e.documento_id = pg_temp.id('mat_q') and e.estado = 'ABIERTO'),
  '3. comprado otra vez, vuelve a quedar pendiente');
update public.materiales set unidad_pendiente = false where id = pg_temp.id('mat_q');
select test.afirmar(
  not exists (select 1 from public.pendientes_entre_areas e
               where e.regla_codigo = 'UNIDAD_CONFIRMADA_DEL_MATERIAL' and e.documento_id = pg_temp.id('mat_q') and e.estado = 'ABIERTO'),
  '3. la unidad confirmada en el catálogo también cierra el pendiente');

-- ============================================ 4. Lo abierto del mismo material
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_f'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos que esperan su compra en la prueba 583', null, pg_temp.lineas(3));
reset role;
select pg_temp.como('alm');
set local role authenticated;
select public.rq_marcar_sin_stock(pg_temp.id('rq_f'), 'No hay discos');
reset role;
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and(cantidad = 3 and estado = 'SIN_STOCK')
     from public.abiertos_del_material(array[pg_temp.id('mat')]) where tipo = 'REQUERIMIENTO' and documento = pg_temp.id('rq_f')),
  '4. antes de una compra directa, Logística ve el RQ abierto que pide el mismo material');
select test.afirmar(
  not exists (select 1 from public.abiertos_del_material(array[pg_temp.id('mat')])
               where tipo = 'REQUERIMIENTO' and documento in (pg_temp.id('rq_d'), pg_temp.id('rq_c'))),
  '4. el RQ que ya tiene su compra o se anuló no se ofrece');
reset role;
select pg_temp.como('sup');
set local role authenticated;
select test.afirmar(
  not exists (select 1 from public.abiertos_del_material(array[pg_temp.id('mat_p')]) where tipo = 'ORDEN_COMPRA'),
  '4. quien no ve las compras no las ve aquí tampoco');
reset role;

-- ============================================ 5. Vuelta a «Frena»: todo como antes
select pg_temp.regla('PEDIDO_VALIDADO_PARA_ALMACEN', 'FRENA', null, 'Check 583: vuelve a frenar el pedido sin validar');
select pg_temp.regla('STOCK_REVISADO_PARA_COMPRAR', 'FRENA', null, 'Check 583: vuelve a frenar la compra sin revisión');
select pg_temp.regla('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'FRENA', null, 'Check 583: vuelve a frenar la unidad por confirmar');
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar($$ select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_h'),
  'Requerimientos no entra hace días') $$,
  '5. en «Frena» no se anota ningún motivo', 'todavía no se puede seguir');
select test.debe_fallar($$ select pg_temp.revisar('rq_h', array[0]) $$,
  '5. el pedido de hace diez días vuelve a esperar a Requerimientos, con el mensaje de siempre',
  'pasa a Almacén cuando Requerimientos lo valida');
reset role;
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_g'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos que vuelven a esperar en la prueba 583', null, pg_temp.lineas(1));
reset role;
select pg_temp.hace_dias('rq_g');
select pg_temp.como('log');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.comprar('oc_g', 'rq_g', 'mat') $$,
  '5. Logística vuelve a esperar la revisión de Almacén', 'Almacén todavía no revisó el stock');
select test.debe_fallar($$ select public.rq_marcar_en_atencion(pg_temp.id('rq_g'), null) $$,
  '5. también para ponerlo «En compra»', 'Almacén todavía no revisó el stock');
select test.debe_fallar($$ select pg_temp.directa('oc20c', 'mat_r') $$,
  '5. y el material con la unidad por confirmar no se compra', 'con su unidad definida');
select test.debe_fallar($$ select * from public.logistica_alta_material(gen_random_uuid(), 'Masilla plástica del check 583',
    current_setting('prueba.cat')::uuid, current_setting('prueba.und')::uuid, null) $$,
  '5. ni se devuelve en el alta', 'todavía no confirma su unidad');
select test.afirmar(
  (select not puede_seguir and sigue_el is null from public.requerimientos_entre_areas(array[pg_temp.id('rq_g')])
    where regla = 'STOCK_REVISADO_PARA_COMPRAR'),
  '5. y la pantalla ya no ofrece seguir');
reset role;
select test.afirmar(not exists (select 1 from public.pendientes_entre_areas e
                                 where e.documento_id in (pg_temp.id('rq_g'), pg_temp.id('rq_h'), pg_temp.id('mat_r'))
                                   and e.estado = 'ABIERTO'),
  '5. en «Frena» no queda ningún pendiente nuevo');

-- ============================================ 6. Lo que igual frena
-- 6.1 El RQ que se pasa del metrado no se compra sin la revisión (regla 16 manda).
select pg_temp.regla('STOCK_REVISADO_PARA_COMPRAR', 'ESPERA', 2, 'Check 583: vuelve a esperar dos días');
select pg_temp.regla('PEDIDO_VALIDADO_PARA_ALMACEN', 'ESPERA', 2, 'Check 583: vuelve a esperar dos días');
select pg_temp.regla('UNIDAD_CONFIRMADA_DEL_MATERIAL', 'AVISA', null, 'Check 583: vuelve a avisar');
-- El metrado de Diseño del código pide un faro; el RQ pide dos.
select pg_temp.como('admin');
set local role authenticated;
select public.guardar_material_codigo(null, 'CHK583-U2', pg_temp.id('mat_far'), 1, null, 'Faro del techo');
reset role;
select pg_temp.como('req');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_m'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U2',
  'Faros que el metrado no tiene, en la prueba 583', null,
  jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat_far'), 'cantidad', 2)));
reset role;
select pg_temp.hace_dias('rq_m');
-- El metrado ya estaba cuando se pidió.
set local session_replication_role = replica;
update public.codigo_materiales set creado_en = now() - interval '11 days' where codigo_interno = 'CHK583-U2';
set local session_replication_role = origin;
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_m')) is not null,
  '6. el RQ de los faros se pasa del metrado y espera el visto');
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(
  (select not puede_seguir and sigue_el is null from public.requerimientos_entre_areas(array[pg_temp.id('rq_m')])
    where regla = 'STOCK_REVISADO_PARA_COMPRAR'),
  '6. pasados sus días, la pantalla no ofrece comprarlo sin revisión: espera el visto');
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_m'),
  'Logística intenta comprar los faros sin revisión');
select test.debe_fallar($$ select public.emitir_compra_de_requerimientos(pg_temp.id('oc_m'),
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat_far'), 'cantidad', 2, 'precio', 40,
      'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq_m')))),
    pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', false) $$,
  '6. ni con un motivo se compra lo que se pasa del metrado', 'del metrado');
select test.debe_fallar($$ select public.emitir_compra_del_requerimiento(pg_temp.id('oc_m'), pg_temp.id('rq_m'), array[1]::smallint[],
    pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('item', 1, 'material_id', current_setting('prueba.mat_far'), 'cantidad', 2, 'precio', 40)),
    null, 'CONTADO', 0, 'PEN', false) $$,
  '6. tampoco desde el RQ', 'del metrado');
select test.debe_fallar($$ select public.rq_marcar_en_atencion(pg_temp.id('rq_m'), null) $$,
  '6. ni se pone «En compra»', 'del metrado');
reset role;
select test.afirmar((select estado = 'POR_ATENDER' from public.requerimientos where id = pg_temp.id('rq_m')),
  '6. el RQ sigue esperando el visto, por atender');
-- Quien lo pidió lo sustenta y Requerimientos lo autoriza hoy: recién hoy le
-- llega a Almacén, y Logística espera sus 2 días hábiles desde el visto.
select pg_temp.como('req');
set local role authenticated;
select public.sustentar_insumos(pg_temp.id('rq_m'), '[{"item": 1, "sustento": "El techo lleva dos faros, no uno"}]');
select public.autorizar_insumos(pg_temp.id('rq_m'), array[1]::smallint[], true, 'Van dos faros en el techo');
reset role;
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_m')) is null, '6. con el visto ya no se pasa del metrado');
select pg_temp.como('log');
set local role authenticated;
select test.afirmar(
  (select not puede_seguir and sigue_el = public.sumar_dias_habiles((now() at time zone 'America/Lima')::date, 2)
     from public.requerimientos_entre_areas(array[pg_temp.id('rq_m')]) where regla = 'STOCK_REVISADO_PARA_COMPRAR'),
  '6. recién autorizado, la pantalla cuenta los 2 días desde el visto, no desde la validación');
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_m'),
  'Logística intenta comprar los faros recién autorizados');
select test.debe_fallar($$ select public.rq_marcar_en_atencion(pg_temp.id('rq_m'), null) $$,
  '6. y no se compra sin revisión el mismo día del visto', 'Almacén todavía no revisó el stock');
reset role;

-- 6.2 El pedido que llegó con el área de quien lo pidió y no con la que lo
-- necesita (un colaborador de Diseño pide para el taller) no sigue sin validar:
-- Requerimientos elige el área al validarlo.
select pg_temp.como('sup');
set local role authenticated;
select public.emitir_requerimiento(pg_temp.id('rq_i'), 'OPERACION', pg_temp.id('area_prd'), 'CHK583-U1',
  'Discos de un pedido sin su área de taller, en la prueba 583', null, pg_temp.lineas(1));
reset role;
set local session_replication_role = replica;
update public.requerimientos set area_id = (select id from public.areas where codigo = 'DIS') where id = pg_temp.id('rq_i');
set local session_replication_role = origin;
select pg_temp.hace_dias('rq_i');
select pg_temp.como('alm');
set local role authenticated;
select test.afirmar(
  (select not puede_seguir and sigue_el is null from public.requerimientos_entre_areas(array[pg_temp.id('rq_i')])
    where regla = 'PEDIDO_VALIDADO_PARA_ALMACEN'),
  '6. el pedido sin su área de taller no ofrece «Revisar sin la validación»');
select public.entre_areas_seguir('PEDIDO_VALIDADO_PARA_ALMACEN', 'REQUERIMIENTO', pg_temp.id('rq_i'),
  'Almacén intenta revisar el pedido sin su área');
select test.debe_fallar($$ select pg_temp.revisar('rq_i', array[0]) $$,
  '6. y Almacén no lo revisa: Requerimientos elige el área al validarlo', 'Requerimientos la elige al validarlo');

reset role;

-- 6.3 Un RQ de antes, comprado sin revisión y sin pendiente, no se revisa ahora.
set local session_replication_role = replica;
update public.requerimientos set estado = 'EN_ATENCION', revision_stock_en = null, revision_stock_por = null
 where id = pg_temp.id('rq_f');
set local session_replication_role = origin;
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.revisar('rq_f', array[2]) $$,
  '6. el RQ de antes sin pendiente no tiene revisión tardía', 'ya pasó la revisión de stock');
reset role;

-- 6.4 La OC de un área administrativa no la recibe Almacén: ahí la unidad sigue frenando.
select pg_temp.como('adm');
set local role authenticated;
select test.debe_fallar($$ select public.emitir_compra_del_area(pg_temp.id('oc_area'), pg_temp.id('proveedor'), null,
    'Útiles del check 583', jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat_r'), 'cantidad', 2, 'precio', 5)),
    null, 'CONTADO', 0, 'PEN', false, 'OFICINA') $$,
  '6. el área administrativa no compra el material con la unidad por confirmar', 'con su unidad definida');
reset role;

-- 6.5 Desde cuándo espera, por cada camino que suelta al RQ del metrado. Cada
-- RQ se pidió y validó hace diez días; Diseño dejó su metrado antes.
create or replace function pg_temp.rq_con_metrado(p_rq text, p_codigo text, p_metrado numeric, p_cantidad numeric,
                                                  p_por text default 'sup', p_dias integer default 10)
returns void language plpgsql as $$
begin
  if not exists (select 1 from public.codigo_materiales where codigo_interno = p_codigo and quitado_en is null) then
    perform pg_temp.como('admin');
    set local role authenticated;
    perform public.guardar_material_codigo(null, p_codigo, pg_temp.id('mat_far'), p_metrado, null, 'Faro del techo');
    reset role;
    set local session_replication_role = replica;
    update public.codigo_materiales set creado_en = now() - interval '12 days', actualizado_en = now() - interval '12 days'
     where codigo_interno = p_codigo;
    set local session_replication_role = origin;
  end if;
  perform pg_temp.como(p_por);
  set local role authenticated;
  perform public.emitir_requerimiento(pg_temp.id(p_rq), 'OPERACION', pg_temp.id('area_prd'), p_codigo,
    'Faros del techo, en la prueba 583', null,
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat_far'), 'cantidad', p_cantidad)));
  reset role;
  if p_por = 'sup' then
    perform pg_temp.como('req');
    set local role authenticated;
    perform public.validar_requerimiento(pg_temp.id(p_rq), null);
    reset role;
  end if;
  set local session_replication_role = replica;
  update public.requerimientos
     set creado_en = now() - make_interval(days => p_dias),
         validado_en = case when validado_en is not null then now() - make_interval(days => p_dias) end
   where id = pg_temp.id(p_rq);
  update public.notificaciones set creado_en = now() - make_interval(days => p_dias) where origen_id = pg_temp.id(p_rq);
  set local session_replication_role = origin;
end $$;
-- Diseño cambia el metrado del faro en ese código.
create or replace function pg_temp.metrado(p_codigo text, p_cantidad numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('admin');
  set local role authenticated;
  perform public.guardar_material_codigo(
    (select id from public.codigo_materiales where codigo_interno = p_codigo and quitado_en is null),
    null, pg_temp.id('mat_far'), p_cantidad, null, 'Faro del techo, cambiado en la prueba 583');
  reset role;
end $$;
-- Cómo lo ve Logística: si ya puede seguir y desde qué día.
create or replace function pg_temp.espera17(p_rq text) returns table (puede_seguir boolean, sigue_el date)
language plpgsql as $$
begin
  perform pg_temp.como('log');
  set local role authenticated;
  return query select e.puede_seguir, e.sigue_el from public.requerimientos_entre_areas(array[pg_temp.id(p_rq)]) e
   where e.regla = 'STOCK_REVISADO_PARA_COMPRAR';
  reset role;
end $$;
create or replace function pg_temp.hoy_mas_dos() returns date language sql as $$
  select public.sumar_dias_habiles((now() at time zone 'America/Lima')::date, 2);
$$;

-- La cantidad corregida: pidió dos faros con uno en el metrado, Requerimientos
-- no lo autoriza y quien pidió baja a uno hoy. Recién hoy le llega a Almacén.
select pg_temp.rq_con_metrado('rq_n', 'CHK583-U3', 1, 2);
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_n')) is not null, '6. el RQ de la cantidad se pasa del metrado');
select pg_temp.como('sup');
set local role authenticated;
select public.sustentar_insumos(pg_temp.id('rq_n'), '[{"item": 1, "sustento": "El techo lleva dos faros"}]');
reset role;
select pg_temp.como('req');
set local role authenticated;
select public.autorizar_insumos(pg_temp.id('rq_n'), array[1]::smallint[], false, 'El plano lleva un solo faro, baja la cantidad');
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('justificantes-correccion', current_setting('prueba.rq_n') || '/' || current_setting('prueba.corr_n') || '.pdf',
        current_setting('prueba.sup'), '{"mimetype": "application/pdf", "size": 900}');
select pg_temp.como('sup');
set local role authenticated;
select public.corregir_requerimiento(pg_temp.id('corr_n'), pg_temp.id('rq_n'), 'Bajo a un faro, como dice el plano',
  current_setting('prueba.rq_n') || '/' || current_setting('prueba.corr_n') || '.pdf', 'plano.pdf',
  '{"lineas": [{"item": 1, "cantidad": 1}]}');
reset role;
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_n')) is null, '6. con la cantidad corregida ya no se pasa');
select test.afirmar((select not puede_seguir and sigue_el = pg_temp.hoy_mas_dos() from pg_temp.espera17('rq_n')),
  '6. con la cantidad corregida hoy, los 2 días cuentan desde hoy');
select pg_temp.como('log');
set local role authenticated;
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_n'),
  'Logística intenta comprar el faro recién corregido');
select test.debe_fallar($$ select public.emitir_compra_del_requerimiento(gen_random_uuid(), pg_temp.id('rq_n'), array[1]::smallint[],
    pg_temp.id('proveedor'), null,
    jsonb_build_array(jsonb_build_object('item', 1, 'material_id', current_setting('prueba.mat_far'), 'cantidad', 1, 'precio', 40)),
    null, 'CONTADO', 0, 'PEN', false) $$,
  '6. y no se compra sin revisión el mismo día', 'Almacén todavía no revisó el stock');
reset role;

-- El RQ anterior anulado: dos RQ del mismo código y un faro en el metrado; el
-- segundo se pasa por el primero. Requerimientos anula el primero hoy.
select pg_temp.rq_con_metrado('rq_o1', 'CHK583-U4', 1, 1, 'req', 11);
select pg_temp.rq_con_metrado('rq_o2', 'CHK583-U4', 1, 1, 'req', 10);
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_o2')) is not null, '6. el segundo RQ se pasa por el primero');
select pg_temp.como('req');
set local role authenticated;
select public.anular_requerimiento(pg_temp.id('rq_o1'), 'Se pidió dos veces, en la prueba 583');
reset role;
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_o2')) is null, '6. anulado el primero, el segundo ya no se pasa');
select test.afirmar((select not puede_seguir and sigue_el = pg_temp.hoy_mas_dos() from pg_temp.espera17('rq_o2')),
  '6. con el RQ anterior anulado hoy, los 2 días cuentan desde hoy');
select pg_temp.como('log');
set local role authenticated;
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_o2'),
  'Logística intenta comprar el faro del RQ que quedó solo');
select test.debe_fallar($$ select public.rq_marcar_en_atencion(pg_temp.id('rq_o2'), null) $$,
  '6. y no se pone «En compra» sin revisión el mismo día', 'Almacén todavía no revisó el stock');
reset role;

-- El metrado ampliado: Diseño pasa de uno a dos faros hoy.
select pg_temp.rq_con_metrado('rq_p', 'CHK583-U5', 1, 2);
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_p')) is not null, '6. el RQ del metrado corto se pasa');
select pg_temp.metrado('CHK583-U5', 2);
select test.afirmar(public.insumos_fuera_de_metrado(pg_temp.id('rq_p')) is null, '6. con el metrado ampliado ya no se pasa');
select test.afirmar((select not puede_seguir and sigue_el = pg_temp.hoy_mas_dos() from pg_temp.espera17('rq_p')),
  '6. con el metrado ampliado hoy, los 2 días cuentan desde hoy');
select pg_temp.como('log');
set local role authenticated;
select public.entre_areas_seguir('STOCK_REVISADO_PARA_COMPRAR', 'REQUERIMIENTO', pg_temp.id('rq_p'),
  'Logística intenta comprar el faro del metrado ampliado');
select test.debe_fallar($$ select public.emitir_compra_de_requerimientos(gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('material_id', current_setting('prueba.mat_far'), 'cantidad', 2, 'precio', 40,
      'insumos', (select jsonb_agg(l.id) from public.requerimiento_lineas l where l.requerimiento_id = pg_temp.id('rq_p')))),
    pg_temp.id('proveedor'), null, null, 'CONTADO', 0, 'PEN', false) $$,
  '6. y no se compra sin revisión el mismo día', 'Almacén todavía no revisó el stock');
-- El recorrido del RQ dice la misma hora: Almacén lo tiene desde hoy.
select test.afirmar(
  (select r.en > now() - interval '1 hour' and r.puesto = 'Almacén'
     from public.recorrido_de_requerimientos(array[pg_temp.id('rq_p')]) r where r.situacion = 'AHORA'),
  '6. el recorrido dice que Almacén lo tiene desde hoy, no desde la validación');
reset role;

-- Un cambio de Diseño que no suelta nada no reinicia la espera: el RQ estaba
-- dentro del metrado y Diseño lo amplía hoy.
select pg_temp.rq_con_metrado('rq_q', 'CHK583-U6', 10, 2);
select pg_temp.metrado('CHK583-U6', 12);
select test.afirmar((select puede_seguir from pg_temp.espera17('rq_q')),
  '6. ampliar el metrado de un RQ que ya cabía no reinicia sus 2 días');

-- El límite que se conoce: Almacén ya tenía el RQ (dentro del metrado, hace diez
-- días), Diseño baja el metrado y lo devuelve hoy. Mientras estuvo frenado,
-- Almacén no podía revisarlo, pero no recibe otro aviso y la espera sigue
-- contando desde la primera vez (comentario de `rq_llego_a_almacen`).
select pg_temp.rq_con_metrado('rq_r', 'CHK583-U7', 2, 2);
select pg_temp.metrado('CHK583-U7', 1);
select pg_temp.como('alm');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.revisar('rq_r', array[0]) $$,
  '6. frenado otra vez, Almacén no lo revisa', 'Diseño amplíe el metrado');
reset role;
select pg_temp.metrado('CHK583-U7', 2);
select test.afirmar((select puede_seguir from pg_temp.espera17('rq_r')),
  '6. límite conocido: soltado otra vez, la espera sigue contando desde la primera vez');

rollback;
