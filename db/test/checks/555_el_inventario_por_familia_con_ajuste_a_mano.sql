-- Almacén ajusta a mano varios materiales a la vez (migración 20261210300000,
-- plan del inventario por familia, entrega 2, aprobado por StudioGRCI el
-- 2026-12-09).
--
--   1. Almacén guarda tres cambios juntos: cada uno mueve el saldo, queda con su
--      saldo de antes, su clase y su motivo, y el kardex lo muestra como ajuste.
--   2. El mismo guardado otra vez no duplica; con otros datos, dice que ya entró.
--   3. Lo que se rechaza no deja nada: saldo visto viejo, «Llegó» que baja,
--      «Se consumió» que sube, corrección sin nota, sin cambio, bajo 0, cuatro
--      decimales, material repetido o inactivo.
--   4. Nadie más ajusta: Gerencia (que lee el almacén con `almacen.ver`), un
--      supervisor y `anon`. Solo ALMACENERO tiene `almacen.ajustar`.
--
-- Con la cuenta del puesto —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid; v_m uuid; i int;
begin
  foreach v in array array['ALMACENERO', 'GERENTE', 'SUPERVISOR'] loop
    v_id := test.crear_usuario(v, 'Check 555', lower(v) || '.555@prueba.local', v);
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  -- Tres materiales con saldo 10, 5 y 0 (un ingreso de saldo inicial); el 4 inactivo y el 5 para la planilla.
  for i in 1..5 loop
    v_m := gen_random_uuid();
    insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
    values (v_m, 'CHK555-' || i, 'Material ' || i || ' del check 555',
            (select id from public.categorias_material where activo order by codigo limit 1),
            (select id from public.unidades_medida where codigo = 'UND'));
    perform set_config('prueba.m' || i, v_m::text, true);
    if i <= 2 then
      insert into public.movimientos_materiales (id, tipo, cantidad, registrado_por, material_id, origen, documento_referencia)
      values (gen_random_uuid(), 'INGRESO', case i when 1 then 10 else 5 end,
              current_setting('prueba.almacenero')::uuid, v_m, 'SALDO_INICIAL', 'CHK555');
    end if;
  end loop;
  update public.materiales set activo = false where id = current_setting('prueba.m4')::uuid;
  perform set_config('prueba.lote', gen_random_uuid()::text, true);
  perform set_config('prueba.c1', gen_random_uuid()::text, true);
  perform set_config('prueba.c2', gen_random_uuid()::text, true);
  perform set_config('prueba.c3', gen_random_uuid()::text, true);
end $$;

-- El guardado de tres cambios: 10 → 12, 5 → 3.5, 0 → 7.
select set_config('prueba.cambios', jsonb_build_array(
  jsonb_build_object('id', current_setting('prueba.c1'), 'material', current_setting('prueba.m1'), 'saldo_visto', 10, 'cantidad', 12),
  jsonb_build_object('id', current_setting('prueba.c2'), 'material', current_setting('prueba.m2'), 'saldo_visto', 5, 'cantidad', 3.5),
  jsonb_build_object('id', current_setting('prueba.c3'), 'material', current_setting('prueba.m3'), 'saldo_visto', 0, 'cantidad', 7)
)::text, true);

-- 4. Nadie más ajusta (antes de que Almacén guarde, para no tocar nada) -----
select test.como_usuario(current_setting('prueba.gerente')::uuid);
set local role authenticated;
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO', current_setting('prueba.cambios')),
  'Gerencia no ajusta, aunque lee el almacén', 'almacen.ajustar');
reset role;
select test.como_usuario(current_setting('prueba.supervisor')::uuid);
set local role authenticated;
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO', current_setting('prueba.cambios')),
  'un supervisor no ajusta', 'almacen.ajustar');
reset role;
select test.afirmar(
  not has_function_privilege('anon', 'public.registrar_ajustes_de_inventario(uuid, text, text, jsonb)', 'execute')
  and (select array_agg(r.codigo::text order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
        where rp.permiso_codigo = 'almacen.ajustar') = array['ALMACENERO'],
  'anon no ejecuta la función, y solo ALMACENERO tiene almacen.ajustar');
select test.afirmar(
  (select count(*) = 0 from public.conteos_inventario where material_id in
     (current_setting('prueba.m1')::uuid, current_setting('prueba.m2')::uuid, current_setting('prueba.m3')::uuid)),
  'lo rechazado no dejó ningún ajuste');

-- 3. Lo que se rechaza no deja nada ---------------------------------------
select test.como_usuario(current_setting('prueba.almacenero')::uuid);
set local role authenticated;
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO',
         jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 9, 'cantidad', 12))),
  'con el saldo visto viejo se rechaza', 'cambió mientras editabas');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'LLEGO', current_setting('prueba.cambios')),
  '«Llegó material» con uno que baja se rechaza entero', 'Con «Llegó material» la cantidad sube');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONSUMO', current_setting('prueba.cambios')),
  '«Se consumió» con uno que sube se rechaza', 'Con «Se consumió» la cantidad baja');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, %L, %L::jsonb)', gen_random_uuid(), 'CORRECCION', 'corto', current_setting('prueba.cambios')),
  'la corrección pide una nota de 10 o más', 'Cuenta qué se corrige');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO',
         jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 10, 'cantidad', 10))),
  'sin cambio se rechaza', 'no cambió');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO',
         jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 10, 'cantidad', -1))),
  'bajo 0 se rechaza', 'no puede bajar de 0');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO',
         jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 10, 'cantidad', 1.2345))),
  'cuatro decimales se rechazan', 'hasta 3 decimales');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO',
         jsonb_build_array(
           jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 10, 'cantidad', 11),
           jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 10, 'cantidad', 12))),
  'el mismo material dos veces se rechaza', 'dos veces');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO',
         jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m4'), 'saldo_visto', 0, 'cantidad', 1))),
  'un material inactivo se rechaza', 'ya no está activo');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'CONTEO', '[{"id": "x"}]'),
  'un cambio que no se lee se rechaza con su motivo', 'no se pudo leer');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, null, %L::jsonb)', gen_random_uuid(), 'OTRA', current_setting('prueba.cambios')),
  'una clase que no existe se rechaza', 'Elige qué pasó');
reset role;
select test.afirmar(
  (select count(*) = 0 from public.conteos_inventario where material_id in
     (current_setting('prueba.m1')::uuid, current_setting('prueba.m2')::uuid, current_setting('prueba.m3')::uuid)),
  'nada de lo rechazado dejó un ajuste (todo o nada)');

-- 1. Almacén guarda tres cambios -------------------------------------------
select test.como_usuario(current_setting('prueba.almacenero')::uuid);
set local role authenticated;
select test.afirmar(
  public.registrar_ajustes_de_inventario(current_setting('prueba.lote')::uuid, 'CONTEO', '  contamos   pintura  ',
                                         current_setting('prueba.cambios')::jsonb) = 3,
  'Almacén guarda tres cambios y la base dice tres');
select test.afirmar(
  public.saldo_registrado_material(current_setting('prueba.m1')::uuid) = 12
  and public.saldo_registrado_material(current_setting('prueba.m2')::uuid) = 3.5
  and public.saldo_registrado_material(current_setting('prueba.m3')::uuid) = 7,
  'el saldo de cada material es el que escribió Almacén');
select test.afirmar(
  (select count(*) = 3 from public.conteos_inventario c
    where c.lote_id = current_setting('prueba.lote')::uuid and c.clase = 'CONTEO'
      and c.registrado_por = current_setting('prueba.almacenero')::uuid
      and c.motivo = 'Conteo de la familia · contamos pintura'
      and ((c.id = current_setting('prueba.c1')::uuid and c.saldo_antes = 10 and c.ajuste = 2)
        or (c.id = current_setting('prueba.c2')::uuid and c.saldo_antes = 5 and c.ajuste = -1.5)
        or (c.id = current_setting('prueba.c3')::uuid and c.saldo_antes = 0 and c.ajuste = 7))),
  'cada cambio queda con su saldo de antes, su ajuste, su clase y su motivo');
select test.afirmar(
  (select count(*) = 3 from public.v_kardex_almacen k
    where k.id in (current_setting('prueba.c1')::uuid, current_setting('prueba.c2')::uuid, current_setting('prueba.c3')::uuid)
      and k.movimiento = 'AJUSTE'),
  'el kardex muestra los tres como ajuste');

-- 2. El mismo guardado otra vez ----------------------------------------------
select test.afirmar(
  public.registrar_ajustes_de_inventario(current_setting('prueba.lote')::uuid, 'CONTEO', 'contamos pintura',
                                         current_setting('prueba.cambios')::jsonb) = 3,
  'el mismo guardado otra vez devuelve tres');
select test.afirmar(
  (select count(*) = 3 from public.conteos_inventario where lote_id = current_setting('prueba.lote')::uuid)
  and public.saldo_registrado_material(current_setting('prueba.m1')::uuid) = 12,
  'y no duplica nada');
select test.debe_fallar(
  format('select public.registrar_ajustes_de_inventario(%L, %L, %L, %L::jsonb)', current_setting('prueba.lote'), 'CONTEO',
         'otra nota', current_setting('prueba.cambios')),
  'el mismo guardado con otros datos dice que ya entró la primera vez', 'la primera vez que lo enviaste');

-- «Llegó material» sube y «Se consumió» baja, con el saldo que dejó el guardado.
-- (Cada llamada en su sentencia: el saldo se lee con la foto de la sentencia.)
select test.afirmar(
  public.registrar_ajustes_de_inventario(gen_random_uuid(), 'LLEGO', null,
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 12, 'cantidad', 20))) = 1,
  '«Llegó material» sube');
select test.afirmar(
  public.registrar_ajustes_de_inventario(gen_random_uuid(), 'CONSUMO', null,
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m1'), 'saldo_visto', 20, 'cantidad', 18.25))) = 1,
  '«Se consumió» baja');
select test.afirmar(
  public.saldo_registrado_material(current_setting('prueba.m1')::uuid) = 18.25,
  'y el saldo queda en lo último que escribió Almacén');
-- Almacén no escribe directo en la tabla.
select test.debe_fallar(
  format('insert into public.conteos_inventario (id, material_id, cantidad_fisica, ajuste, motivo, registrado_por) values (%L, %L, 1, 1, %L, %L)',
         gen_random_uuid(), current_setting('prueba.m1'), 'directo por la API', current_setting('prueba.almacenero')),
  'Almacén no inserta ajustes por fuera de la función', 'permission denied');
reset role;

select test.afirmar(
  (select count(*) = 0 from public.conteos_inventario where lote_id is null and clase <> 'CONTEO'),
  'las filas de antes y el conteo físico siguen siendo CONTEO');

-- La planilla sin internet se traba con un conteo o una corrección, no con
-- «Llegó material»: por la función de la planilla, con la cuenta de Almacén.
select test.como_usuario(current_setting('prueba.almacenero')::uuid);
set local role authenticated;
select test.afirmar(
  public.registrar_ajustes_de_inventario(gen_random_uuid(), 'LLEGO', null,
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'material', current_setting('prueba.m5'), 'saldo_visto', 0, 'cantidad', 3))) = 1,
  '«Llegó material» en un material sin conteos');
select test.afirmar(
  public.registrar_ingreso_planilla(gen_random_uuid(), current_setting('prueba.m5')::uuid, 1, 'SALDO_INICIAL', 'CHK555-PLANILLA',
                                    null, 'PEN', now() - interval '1 day') is not null,
  'tras «Llegó material», la planilla registra un ingreso de ayer');
select test.debe_fallar(
  format('select public.registrar_ingreso_planilla(%L, %L, 1, %L, %L, null, ''PEN'', now() - interval ''1 day'')',
         gen_random_uuid(), current_setting('prueba.m3'), 'SALDO_INICIAL', 'CHK555-PLANILLA'),
  'tras un conteo, la planilla rechaza un ingreso de antes', 'se contó o se corrigió');
reset role;

rollback;
