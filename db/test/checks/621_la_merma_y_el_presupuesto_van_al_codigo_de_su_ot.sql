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
  foreach v in array array['ADMIN', 'GERENTE', 'ADMINISTRACION', 'DISENO', 'REQUERIMIENTOS'] loop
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

-- El plan de las líneas del costeo es uno solo desde la primera llamada. Un
-- `create or replace` posterior que no repita el ajuste lo quita sin avisar.
select test.afirmar(
  (select 'plan_cache_mode=force_generic_plan' = any (p.proconfig) and 'search_path=public' = any (p.proconfig)
     from pg_proc p where p.oid = 'public.codigo_interno_lineas(text, boolean)'::regprocedure),
  'codigo_interno_lineas conserva su plan único y su camino de búsqueda');

rollback;
