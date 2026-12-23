-- La merma y el presupuesto van al código con que se costea su OT (migración
-- 20270102100000). La garantía y el mantenimiento van por el número de su OT
-- (20261120500000): lo que Diseño evalúa y lo que se fija ahí no se le carga a
-- la unidad fabricada.
--
--   1. Fabricación con merma de 5 % y presupuesto de 40 000.
--   2. La unidad vuelve por garantía: merma de 40 % y presupuesto de 3 000 en esa
--      OT. La fabricación no se mueve; la garantía lleva lo suyo, también lo que
--      almacén le despachó por su OT sin escribir un código.
--   3. El mantenimiento de una unidad sin código, igual, en «OT N».
--   4. Dos OT que sí van por el código de la unidad: manda la última merma y los
--      presupuestos se suman, como antes.
--   5. La OT anulada no cuenta.
--   6. Quien no pide la mano de obra (Requerimientos) no recibe la merma.
--   7. La unidad ya entregada vuelve por garantía y Almacén le da material
--      eligiendo el vehículo: va a la garantía, con su merma. Lo que sale con el
--      código de otra unidad o por un RQ de la unidad va donde dice. Si esa OT se
--      anula, el material queda en la unidad.
--   8. Lo mismo con un vehículo sin código interno: lo que sale para él va a «OT N»
--      (antes no iba a ningún código), y ahí sigue si la OT se anula, sin cargar
--      una parte de lo que se reparte entre todos los activos.
--
-- Cada paso con la cuenta del puesto —nunca ADMIN— y `set local role
-- authenticated`; el armazón (las OT y el kardex) se pone como dueño. Termina en
-- rollback.
\set ON_ERROR_STOP on
begin;

insert into public.empresa (ruc, razon_social)
select '20100000621', 'PRUEBAS 621 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA621', 'Taller prueba 621') on conflict (codigo) do nothing;

-- El armazón: la unidad fabricada y otra sin código, sus OT y lo que salió de
-- almacén para cada una. Se arma con el administrador; lo que se prueba, no.
do $$
declare v text; v_id uuid; v_m uuid; v_uni uuid; v_sin uuid; v_cli uuid;
        v_sede uuid := (select id from public.sedes where codigo = 'QA621');
begin
  foreach v in array array['ADMIN', 'GERENTE', 'ADMINISTRACION', 'DISENO', 'REQUERIMIENTOS', 'ALMACENERO'] loop
    v_id := test.crear_usuario(initcap(v), 'Check 621', lower(v) || '.621@prueba.local', v, v_sede);
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000621', 'QA CLIENTE 621 S.A.C.') returning id into v_cli;
  insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
  values (v_cli, 'QA621_A_27/01', 'QA1-621', 'CAMION') returning id into v_uni;
  insert into public.unidades (cliente_id, placa, tipo_vehiculo)
  values (v_cli, 'QB1-621', 'CAMION') returning id into v_sin;
  foreach v in array array['fab:62101-2027:FABRICACION', 'gar:62102-2027:GARANTIA', 'man:62103-2027:MANTENIMIENTO',
                           'rep:62104-2027:REPARACION'] loop
    insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
    values (split_part(v, ':', 2), v_cli, case when v like 'man:%' then v_sin else v_uni end, v_sede,
            split_part(v, ':', 3)::public.tipo_trabajo_ot, 'NORMAL', 'Prueba 621', 'APROBADA')
    returning id into v_id;
    perform set_config('prueba.' || split_part(v, ':', 1), v_id::text, true);
  end loop;

  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK621-1', 'Plancha de prueba 621', (select id from public.categorias_material order by 1 limit 1),
          (select id from public.unidades_medida order by 1 limit 1)) returning id into v_m;
  -- S/ 1 000 a la unidad, S/ 200 a la garantía (120 con su código y 80 despachados
  -- por su OT, que llevan el código de la unidad en el destino) y S/ 100 al
  -- mantenimiento.
  set local session_replication_role = replica;
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, recibido_por_nombre,
                                             codigo_unidad, codigo_interno, cantidad_de_stock, precio_unitario, moneda)
  select gen_random_uuid(), 'SALIDA', v_m, x.cantidad, 'SALIDA_GENERAL', 'Para el taller', current_setting('prueba.administracion')::uuid,
         'Área de Maestranza', x.codigo, x.codigo, x.cantidad, 10, 'PEN'
    from (values ('QA621_A_27/01', 100), ('OT 62102-2027', 12), ('OT 62103-2027', 10)) x(codigo, cantidad);
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, responsable_id,
                                             requerimiento_detalle_id, orden_id, unidad_id, codigo_unidad, cantidad_de_stock, precio_unitario, moneda)
  values (gen_random_uuid(), 'DESPACHO', v_m, 8, 'DESPACHO', 'Para la garantía', current_setting('prueba.administracion')::uuid,
          current_setting('prueba.administracion')::uuid, gen_random_uuid(), current_setting('prueba.gar')::uuid, v_uni, 'QA621_A_27/01', 8, 10, 'PEN');
  set local session_replication_role = origin;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- «merma · costo · presupuesto · fijado» de un código, como lo lee Gerencia.
create or replace function pg_temp.de(p_codigo text) returns text language sql as $$
  select concat_ws(' · ', k.merma_pen, k.costo_pen, coalesce(k.presupuesto_pen::text, 'sin presupuesto'), k.presupuesto_fijado)
    from public.codigos_internos_costo(p_codigo) k where k.codigo = p_codigo;
$$;
-- Diseño evalúa la merma y Administración fija el presupuesto de una OT.
create or replace function pg_temp.fijar(p_ot text, p_merma numeric, p_presupuesto numeric) returns void language plpgsql as $$
begin
  perform pg_temp.como('diseno');
  set local role authenticated;
  perform public.fijar_merma_ot(pg_temp.id(p_ot), p_merma, 'Recortes evaluados en planta');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.fijar_presupuesto_ot(pg_temp.id(p_ot), p_presupuesto, 'Acordado en la reunión de obra');
  reset role;
  perform pg_temp.como('gerente');
end $$;
grant execute on all functions in schema pg_temp to authenticated;

do $$
declare v_unidad text; v_ot text;
begin
  -- 1. La fabricación: 5 % de 1 000.
  perform pg_temp.fijar('fab', 5, 40000);
  update public.ot_mermas set registrado_en = now() - interval '20 days' where orden_id = pg_temp.id('fab');
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_A_27/01');
  reset role;
  perform test.afirmar(v_unidad = '50.00 · 1050.00 · 40000.00 · t', 'la fabricación lleva su merma y su presupuesto: ' || v_unidad);

  -- 2. La garantía: 40 % de 200, en su propio código.
  perform pg_temp.fijar('gar', 40, 3000);
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_A_27/01');
  v_ot := pg_temp.de('OT 62102-2027');
  perform test.afirmar(v_unidad = '50.00 · 1050.00 · 40000.00 · t', 'la garantía no le cambia nada a la unidad fabricada: ' || v_unidad);
  perform test.afirmar(v_ot = '80.00 · 280.00 · 3000.00 · t', 'y lleva lo suyo con el número de su OT: ' || v_ot);
  perform test.afirmar(
    (select string_agg(l.codigo || ' ← ' || l.documento || ' ' || l.monto, ' | ' order by l.codigo)
       from public.codigo_interno_costeo() l where l.fuente = 'MERMA' and (l.codigo like 'QA621%' or l.codigo like 'OT 6210%'))
      = 'OT 62102-2027 ← 62102-2027 80.00 | QA621_A_27/01 ← 62101-2027 50.00',
    'cada línea de merma nombra la OT de su código');
  reset role;

  -- 3. El mantenimiento de una unidad que no tiene código: 10 % de 100.
  perform pg_temp.fijar('man', 10, 500);
  set local role authenticated;
  v_ot := pg_temp.de('OT 62103-2027');
  perform test.afirmar(v_ot = '10.00 · 110.00 · 500.00 · t', 'el mantenimiento también, aunque su unidad no tenga código: ' || v_ot);
  reset role;

  -- 4. La reparación sí va por el código de la unidad: manda la última merma evaluada
  --    (8 % de 1 000, no 5 % ni 13 %) y los presupuestos se suman.
  perform pg_temp.fijar('rep', 8, 1000);
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_A_27/01');
  perform test.afirmar(v_unidad = '80.00 · 1080.00 · 41000.00 · t', 'dos OT del mismo código: la última merma y la suma de los presupuestos: ' || v_unidad);
  reset role;

  -- 5. Anulada la reparación, vuelve lo de la fabricación.
  perform pg_temp.como('admin');
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Se abrió dos veces por error' where id = pg_temp.id('rep');
  perform pg_temp.como('gerente');
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_A_27/01');
  perform test.afirmar(v_unidad = '50.00 · 1050.00 · 40000.00 · t', 'la OT anulada no cuenta: ' || v_unidad);
  reset role;

  -- 6. Requerimientos lee el gasto por código, sin la merma, como antes.
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform test.afirmar(not exists (select 1 from public.codigo_interno_gasto('OT 62102-2027') g where g.fuente = 'MERMA'),
    'Requerimientos no recibe la merma');
  reset role;
end $$;

-- 7. La salida de siempre: Almacén elige el vehículo, que está en el taller por
--    garantía, y el sistema escribe el código de la unidad.
alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;
create or replace function pg_temp.sacar(p_cantidad numeric, p_unidad uuid, p_codigo text, p_linea uuid) returns void language plpgsql as $$
declare v uuid := gen_random_uuid(); v_foto text;
begin
  perform pg_temp.como('almacenero');
  set local role authenticated;
  v_foto := auth.uid()::text || '/' || v || '.jpg';
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  values ('evidencias-almacen', v_foto, auth.uid(), auth.uid()::text, '{"mimetype": "image/jpeg", "size": 2048}');
  perform public.registrar_salida_material(v, pg_temp.id('material'), p_cantidad, p_unidad, p_codigo, 'Para el trabajo del taller', 'Técnico de prueba', v_foto, p_linea);
  reset role;
end $$;
do $$
declare v_uni uuid; v_id uuid; v_unidad text; v_ot text;
begin
  perform pg_temp.como('admin');
  insert into public.unidades (cliente_id, codigo_interno, placa, tipo_vehiculo)
  select cliente_id, 'QA621_C_27/03', 'QC1-621', 'CAMION' from public.unidades where codigo_interno = 'QA621_A_27/01' returning id into v_uni;
  set local session_replication_role = replica;
  insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  select x.numero, u.cliente_id, u.id, (select id from public.sedes where codigo = 'QA621'), x.tipo::public.tipo_trabajo_ot, 'NORMAL', 'Prueba 621', x.estado::public.estado_ot
    from public.unidades u cross join (values ('62105-2027', 'FABRICACION', 'ENTREGADA'), ('62106-2027', 'GARANTIA', 'APROBADA')) x(numero, tipo, estado)
   where u.id = v_uni;
  insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id)
  values ('CHK621-2', 'Disco de prueba 621',
          (select id from public.categorias_material where activo and almacen = 'CONSUMIBLES' and codigo <> 'ALM_POR_CLASIFICAR' order by codigo limit 1),
          (select id from public.unidades_medida where codigo = 'UND')) returning id into v_id;
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, precio_unitario, moneda, registrado_en)
  values (gen_random_uuid(), 'INGRESO', v_id, 100, 'SALDO_INICIAL', 'Saldo de la prueba', current_setting('prueba.admin')::uuid, 10, 'PEN', now() - interval '1 day');
  set local session_replication_role = origin;
  perform set_config('prueba.material', v_id::text, true);
  perform set_config('prueba.gar2', (select id::text from public.ordenes_trabajo where numero = '62106-2027'), true);

  perform pg_temp.sacar(8, v_uni, null, null);
  perform test.afirmar((select m.codigo_interno = 'QA621_C_27/03' and m.orden_id = pg_temp.id('gar2')
                          from public.movimientos_materiales m where m.material_id = v_id and m.tipo = 'SALIDA'),
    'la salida lleva el código de la unidad y la OT de la garantía, la única abierta');
  perform pg_temp.fijar('gar2', 40, 500);
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_C_27/03');
  v_ot := pg_temp.de('OT 62106-2027');
  reset role;
  perform test.afirmar(coalesce(v_unidad, '') not like '%80.00%' and v_ot = '32.00 · 112.00 · 500.00 · t',
    'los 80 y su merma van a la garantía, no a la unidad: ' || coalesce(v_unidad, 'sin costo') || ' / ' || v_ot);

  -- Con un RQ de la unidad, o con el código de otra, manda lo escrito.
  v_id := gen_random_uuid();
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform public.emitir_requerimiento(v_id, 'OPERACION', (select id from public.areas where codigo = 'MTZ'), 'QA621_C_27/03', 'Repuesto de la unidad', null,
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.id('material'), 'cantidad', 3)));
  reset role;
  perform pg_temp.como('almacenero');
  set local role authenticated;
  perform public.rq_revisar_stock(v_id, '[{"item": 1, "en_stock": 3}]'::jsonb, null);
  reset role;
  perform pg_temp.sacar(3, v_uni, null, (select l.id from public.requerimiento_lineas l where l.requerimiento_id = v_id));
  perform pg_temp.sacar(2, null, 'QA621_A_27/01', null);
  perform pg_temp.como('gerente');
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_C_27/03');
  v_ot := pg_temp.de('OT 62106-2027');
  reset role;
  perform test.afirmar(v_unidad = '0 · 30.00 · sin presupuesto · f' and v_ot = '32.00 · 112.00 · 500.00 · t',
    'lo del RQ de la unidad es de la unidad: ' || v_unidad || ' / ' || v_ot);
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_A_27/01');
  reset role;
  perform test.afirmar(v_unidad = '51.00 · 1071.00 · 40000.00 · t', 'y lo que sale con el código de otra unidad, de esa: ' || v_unidad);

  perform pg_temp.como('admin');
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Se abrió por error' where id = pg_temp.id('gar2');
  perform pg_temp.como('gerente');
  set local role authenticated;
  v_unidad := pg_temp.de('QA621_C_27/03');
  v_ot := pg_temp.de('OT 62106-2027');
  reset role;
  perform test.afirmar(v_unidad = '0 · 110.00 · sin presupuesto · f' and coalesce(v_ot, '0') not like '%112.00%',
    'anulada la garantía, su material no se pierde: queda en la unidad: ' || v_unidad || ' / ' || coalesce(v_ot, 'nada'));

  -- 8. El vehículo sin código, con su mantenimiento abierto: 4 más, a S/ 10.
  perform pg_temp.sacar(4, (select id from public.unidades where placa = 'QB1-621'), null, null);
  perform test.afirmar((select m.codigo_interno is null and m.orden_id = pg_temp.id('man')
                          from public.movimientos_materiales m where m.material_id = pg_temp.id('material') and m.tipo = 'SALIDA' and m.cantidad = 4),
    'la salida al vehículo sin código lleva solo su OT');
  perform pg_temp.como('gerente');
  set local role authenticated;
  v_ot := pg_temp.de('OT 62103-2027');
  reset role;
  perform test.afirmar(v_ot = '14.00 · 154.00 · 500.00 · t', 'y entra al costo del mantenimiento, con su merma: ' || v_ot);

  -- Otro vehículo sin código, y S/ 600 para todos los activos en el mismo mes.
  perform pg_temp.como('admin');
  set local session_replication_role = replica;
  insert into public.unidades (cliente_id, placa, tipo_vehiculo)
  select cliente_id, 'QD1-621', 'CAMION' from public.unidades where codigo_interno = 'QA621_A_27/01' returning id into v_uni;
  insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
  select '62107-2027', u.cliente_id, u.id, (select id from public.sedes where codigo = 'QA621'), 'GARANTIA', 'NORMAL', 'Prueba 621', 'APROBADA'
    from public.unidades u where u.id = v_uni;
  insert into public.movimientos_materiales (id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por, recibido_por_nombre,
                                             codigo_unidad, codigo_interno, cantidad_de_stock, precio_unitario, moneda)
  values (gen_random_uuid(), 'SALIDA', pg_temp.id('material'), 60, 'SALIDA_GENERAL', 'Para todos', current_setting('prueba.administracion')::uuid,
          'Área de Maestranza', 'TODOS LOS ACTIVOS', 'TODOS LOS ACTIVOS', 0, 10, 'PEN');
  set local session_replication_role = origin;
  perform pg_temp.sacar(5, v_uni, null, null);
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar((select count(*) = 2 and min(l.monto) = 50 from public.codigo_interno_costeo() l where l.codigo = 'OT 62107-2027'),
    'la garantía abierta carga lo suyo y su parte de lo de todos');
  reset role;
  perform pg_temp.como('admin');
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'El cliente desistió' where numero = '62107-2027';
  perform pg_temp.como('gerente');
  set local role authenticated;
  v_ot := pg_temp.de('OT 62107-2027');
  reset role;
  perform test.afirmar(v_ot = '0 · 50.00 · sin presupuesto · f', 'anulada, su material sigue con el número de la OT y no carga lo de todos: ' || coalesce(v_ot, 'nada'));
end $$;

-- El plan de las líneas del costeo es uno solo desde la primera llamada. Un
-- `create or replace` posterior que no repita el ajuste lo quita sin avisar.
select test.afirmar(
  (select 'plan_cache_mode=force_generic_plan' = any (p.proconfig) and 'search_path=public' = any (p.proconfig)
     from pg_proc p where p.oid = 'public.codigo_interno_lineas(text, boolean)'::regprocedure),
  'codigo_interno_lineas conserva su plan único y su camino de búsqueda');

rollback;
