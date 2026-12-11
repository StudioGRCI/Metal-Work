-- Los gastos del mes se reparten por horas, y la oficina entra al costo
-- (migración 20261020110000). DKS eligió el 2026-10-20 «Por horas + oficina».
--
--   1. Administración registra un gasto POR HORAS; con tasa o en partes
--      iguales ya no entra, y quien no es de Administración no lo registra.
--   2. Cada unidad carga la parte del gasto de sus horas en el mes; PLANTA y
--      OFICINA no reciben, y el gasto entero queda repartido.
--   3. El sueldo de la oficina entra solo, repartido igual: lo que RR. HH.
--      registró como pagado a la oficina en el mes (20261020120000), sin lo que
--      esa gente ya cargó en horas a cualquier código, también OFICINA
--      (20261128110000).
--   4. Un mes sin horas no reparte: el gasto espera hasta que alguien reporte.
--   5. La pantalla de Gastos del mes: Administración y Gerencia ven el reparto
--      y la oficina sumada; Ventas no.
--   6. Un mes pasado no cambia porque RR. HH. suba un sueldo o dé de baja a
--      alguien hoy: lo pagado es un hecho.
--
-- Todo pasa en marzo y mayo de 2021, para que las horas y el personal que la
-- base ya tenga no muevan los números. Cada paso con la cuenta del puesto
-- —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

insert into public.sedes (codigo, nombre) values ('QA01', 'Taller prueba de gastos del mes') on conflict (codigo) do nothing;
select test.crear_usuario('Olga', 'Oficina', 'oficina401@demo.pe', 'ADMINISTRACION', (select id from public.sedes where codigo = 'QA01')) as oficina_id \gset
select test.crear_usuario('Otto', 'Oficina', 'oficina2.401@demo.pe', 'ADMINISTRACION', (select id from public.sedes where codigo = 'QA01')) as oficina2_id \gset
select test.crear_usuario('Gema', 'Gerente', 'gerencia401@demo.pe', 'GERENTE', (select id from public.sedes where codigo = 'QA01')) as gerente_id \gset
select test.crear_usuario('Vico', 'Ventas', 'ventas401@demo.pe', 'VENDEDOR', (select id from public.sedes where codigo = 'QA01')) as vendedor_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh401@demo.pe', 'RECURSOS_HUMANOS', (select id from public.sedes where codigo = 'QA01')) as rrhh_id \gset
select test.crear_usuario('Coco', 'Costos', 'costos401@demo.pe', 'COSTOS_MATERIALES', (select id from public.sedes where codigo = 'QA01')) as costos_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin401@demo.pe', 'ADMIN', (select id from public.sedes where codigo = 'QA01')) as admin_id \gset
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.oficina2', :'oficina2_id', true);
select set_config('prueba.gerente', :'gerente_id', true);
select set_config('prueba.vendedor', :'vendedor_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.luz', gen_random_uuid()::text, true);
select set_config('prueba.agua', gen_random_uuid()::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
-- Lo que lleva el código de un gasto (por su id) o del sueldo de la oficina (sin id), leído por Gerencia.
create or replace function pg_temp.gasto(p_codigo text, p_concepto text) returns numeric language sql as $$
  select coalesce(sum(l.monto), 0) from public.codigo_interno_costeo(p_codigo) l
   where l.fuente = 'GASTOS_DEL_MES' and l.concepto like p_concepto || '%';
$$;

-- ----------------------------------------- Armazón (ADMIN): la gente, sus costos y sus horas
-- Ana (Administración, se le pagan S/ 3,000 al mes), Caro (Administración, S/ 1,000
-- por quincena, que cargó 10 h a la unidad A a S/ 10), Beto (Maestranza), Dani (sin
-- área), Eli (Administración, de baja) y Gil (Almacén: apoya al taller, no es oficina).
-- Las de Administración van en planilla administrativa; el resto, en la de taller
-- (la oficina va por la planilla desde 20261020200000, no por el área).
-- Marzo: A 40 h (30 de Beto y 10 de Caro), B 10 h; PLANTA 5 h y OFICINA 4 h no son unidades.
select test.como_usuario(:'admin_id');
do $$
declare v_nombre text; v_area text; v_costo numeric; v_activo boolean; v_alta date; v_id uuid;
begin
  perform test.afirmar(not exists (select 1 from public.horas_por_codigo_del_mes(null) h where h.periodo < date '2021-08-01'),
    'la base no tiene horas antes de agosto de 2021: los meses y los números de esta prueba son solo suyos');
  -- La oficina es la gente activa de hoy: la que ya está en la base, de baja dentro
  -- de esta prueba (se deshace al final), para que los números sean solo de ella.
  -- Con su baja antes de 2021: sin fecha, la baja de hoy los contaría en marzo (20261020120000).
  update public.trabajadores w set activo = false, fecha_ingreso = date '2020-12-01', fecha_baja = date '2020-12-31'
   where w.planilla = 'ADMINISTRATIVA'
      or (w.area_id is null and exists (select 1 from public.trabajador_costos c where c.trabajador_id = w.id));
  for v_nombre, v_area, v_costo, v_activo, v_alta in
    select * from (values ('Ana', 'ADM', 3000, true, date '2021-01-04'), ('Caro', 'ADM', 2000, true, date '2021-01-04'),
                          ('Beto', 'MTZ', 2400, true, date '2021-01-04'), ('Dani', null, 1000, true, date '2021-01-04'),
                          ('Eli', 'ADM', 5000, false, date '2021-01-04'),
                          ('Gil', 'ALM', 1500, true, date '2021-01-04')) x
  loop
    insert into public.trabajadores (nombres, apellidos, dni, area_id, activo, creado_en, planilla)
    values (v_nombre, 'Check 401', '4010' || lpad((length(v_nombre) * 7 + ascii(v_nombre))::text, 4, '0'),
            (select id from public.areas where codigo = v_area), v_activo, v_alta,
            case when v_area = 'ADM' then 'ADMINISTRATIVA' else 'TALLER' end)
    returning id into v_id;
    insert into public.trabajador_costos (trabajador_id, costo_mensual) values (v_id, v_costo);
    perform set_config('prueba.' || lower(v_nombre), v_id::text, true);
  end loop;
  insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo) values
    (current_setting('prueba.beto')::uuid, date '2021-03-08', 'CHK401_A_21/03', 10, 'Soldadura', 10, 100),
    (current_setting('prueba.beto')::uuid, date '2021-03-09', 'CHK401_A_21/03', 10, 'Soldadura', 10, 100),
    (current_setting('prueba.beto')::uuid, date '2021-03-10', 'CHK401_A_21/03', 10, 'Soldadura', 10, 100),
    (current_setting('prueba.beto')::uuid, date '2021-03-11', 'CHK401_B_21/03', 10, 'Armado', 10, 100),
    (current_setting('prueba.beto')::uuid, date '2021-03-12', 'PLANTA', 5, 'Orden del taller', 10, 50),
    (current_setting('prueba.caro')::uuid, date '2021-03-12', 'OFICINA', 4, 'Archivo', 10, 40),
    (current_setting('prueba.caro')::uuid, date '2021-03-15', 'CHK401_A_21/03', 10, 'Compras en obra', 10, 100);
end $$;
-- RR. HH. registra lo que les pagó en marzo y mayo: a Ana por mes, a Caro por quincena.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), current_setting('prueba.ana')::uuid, date '2021-03-01', date '2021-03-31', 2750, 250, null);
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), current_setting('prueba.caro')::uuid, date '2021-03-01', date '2021-03-15', 1000, 0, null);
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), current_setting('prueba.caro')::uuid, date '2021-03-16', date '2021-03-31', 1000, 0, null);
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), current_setting('prueba.ana')::uuid, date '2021-05-01', date '2021-05-31', 3000, 0, null);
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), current_setting('prueba.caro')::uuid, date '2021-05-01', date '2021-05-31', 2000, 0, null);
select test.debe_fallar(format('select public.rrhh_registrar_pago_oficina(gen_random_uuid(), %L, date ''2021-03-01'', date ''2021-03-31'', 1000, 0, null)',
                               current_setting('prueba.dani')), 'a quien es de planilla de taller no se le registra un pago de la oficina', 'es de planilla de taller');
select test.debe_fallar(format('select public.rrhh_registrar_pago_oficina(gen_random_uuid(), %L, date ''2021-03-01'', date ''2021-03-31'', 1000, 0, null)',
                               current_setting('prueba.gil')), 'Gil, de Almacén y planilla de taller: su costo va por horas', 'es de planilla de taller');
reset role;
select test.como_usuario(:'admin_id');

-- ------------------------------------------------- 1. Administración registra POR HORAS
-- Desde la 20261212130000 el gasto del mes lo registra Tesorería con su
-- comprobante (`registrar_gasto_del_mes`, check 562): la función de antes ya no
-- la llama nadie con su sesión. Aquí se sigue llamando como dueño, con la
-- cuenta de Administración, porque arma los gastos que este check reparte y
-- todavía la usan la demostración y las cargas.
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar($q$select public.registrar_gasto_general(gen_random_uuid(), date '2021-03-20', 'AGUA',
  'Administración ya no registra', 100, 'PEN', 'HORAS', null)$q$, 'Administración ya no registra gastos del mes con su sesión', 'permission denied');
select test.debe_fallar($q$select public.anular_gasto_general(gen_random_uuid(), 'Administración ya no anula')$q$,
  'ni los anula', 'permission denied');
reset role;
select pg_temp.como('oficina');
-- Como dueño: desde la 20261212130000 nadie la llama desde la pantalla (check 562).
select public.registrar_gasto_general(current_setting('prueba.luz')::uuid, date '2021-03-20', 'ELECTRICIDAD',
  'Recibo de luz de marzo', 1000, 'PEN', 'HORAS', null);
select test.afirmar(public.registrar_gasto_general(current_setting('prueba.luz')::uuid, date '2021-03-20', 'ELECTRICIDAD',
  'Recibo de luz de marzo', 1000, 'PEN', 'HORAS', null) = current_setting('prueba.luz')::uuid,
  'el reintento del mismo gasto devuelve el mismo, sin duplicarlo');
-- Con algo cambiado ya no es el mismo envío: el primero quedó y lo nuevo no se
-- da por guardado, sin rojo en la pantalla (20261023200000).
select test.debe_fallar(format($q$select public.registrar_gasto_general(%L, date '2021-03-20', 'ELECTRICIDAD',
  'Recibo de luz de marzo', 1100, 'PEN', 'HORAS', null)$q$, current_setting('prueba.luz')),
  'otro importe con el mismo id dice que el primero ya quedó', 'Este gasto ya quedó registrado la primera vez que lo enviaste');
select test.debe_fallar(format($q$select public.registrar_gasto_general(%L, date '2021-03-20', 'ELECTRICIDAD',
  'Recibo de luz de marzo y abril', 1000, 'PEN', 'HORAS', null)$q$, current_setting('prueba.luz')),
  'otro detalle con el mismo id tampoco', 'ya quedó registrado la primera vez');
select test.afirmar((select monto = 1000 and descripcion = 'Recibo de luz de marzo' from public.gastos_generales_mes
                      where id = current_setting('prueba.luz')::uuid), 'el gasto sigue como la primera vez');
reset role;
select pg_temp.como('oficina2');
-- Como dueño: desde la 20261212130000 nadie la llama desde la pantalla (check 562).
select test.debe_fallar(format($q$select public.registrar_gasto_general(%L, date '2021-03-20', 'ELECTRICIDAD',
  'Recibo de luz de marzo', 1000, 'PEN', 'HORAS', null)$q$, current_setting('prueba.luz')),
  'el gasto de otra persona de Administración no se da por suyo', 'Ese gasto ya existe con otros datos');
reset role;
select pg_temp.como('oficina');
-- Como dueño: desde la 20261212130000 nadie la llama desde la pantalla (check 562).
select test.debe_fallar($q$select public.registrar_gasto_general(gen_random_uuid(), date '2021-03-20', 'AGUA',
  'Por horas con tasa', 100, 'PEN', 'HORAS', 5)$q$, 'por horas no lleva tasa', 'se reparten por horas');
select test.debe_fallar($q$select public.registrar_gasto_general(gen_random_uuid(), date '2021-03-20', 'AGUA',
  'Con la tasa de la hoja', 100, 'PEN', 'TASA', 10)$q$, 'con tasa ya no se registra', 'se reparten por horas');
select test.debe_fallar($q$select public.registrar_gasto_general(gen_random_uuid(), date '2021-03-20', 'AGUA',
  'En partes iguales', 100, 'PEN', 'PARTES_IGUALES', null)$q$, 'en partes iguales ya no se registra', 'se reparten por horas');
select test.debe_fallar($q$select public.registrar_gasto_general(gen_random_uuid(), date '2021-03-20', 'AGUA',
  'Reparto inventado', 100, 'PEN', 'A_OJO', null)$q$, 'otra forma de reparto no entra', 'se reparten por horas');
reset role;

select pg_temp.como('vendedor');
set local role authenticated;
select test.debe_fallar($q$select public.registrar_gasto_general(gen_random_uuid(), date '2021-03-20', 'AGUA',
  'Ventas no registra gastos', 100, 'PEN', 'HORAS', null)$q$, 'Ventas no registra gastos del mes', 'permission denied');
reset role;

-- ---------------------------------- 2 y 3. Gerencia ve cada unidad con su parte, y la oficina
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(pg_temp.gasto('CHK401_A_21/03', 'Electricidad') = 800,
  format('A, con 40 de 50 h, carga 800 de la luz: carga %s', pg_temp.gasto('CHK401_A_21/03', 'Electricidad')));
select test.afirmar(pg_temp.gasto('CHK401_B_21/03', 'Electricidad') = 200,
  format('B, con 10 de 50 h, carga 200 de la luz: carga %s', pg_temp.gasto('CHK401_B_21/03', 'Electricidad')));
select test.afirmar(exists (select 1 from public.codigo_interno_costeo('CHK401_A_21/03') l
                             where l.fuente = 'GASTOS_DEL_MES' and l.detalle = 'Por horas: 40 de 50 h del mes, entre 2 unidades · Recibo de luz de marzo'),
  'la línea dice de dónde sale: sus horas, las del mes y entre cuántas unidades');
-- Oficina: Ana 3,000 y Caro 2,000 menos sus 100 en la unidad A y sus 40 en OFICINA
-- = 4,860; A carga 4/5 y B 1/5. Las 4 h de Caro en OFICINA ya van en la mano de obra
-- de OFICINA: si no se restaran, Metal Work contaría esos 40 dos veces (20261128110000).
select test.afirmar(pg_temp.gasto('CHK401_A_21/03', 'Sueldos de la oficina 03/2021') = 3888,
  format('A carga 3,888 de los 4,860 de la oficina: carga %s', pg_temp.gasto('CHK401_A_21/03', 'Sueldos de la oficina 03/2021')));
select test.afirmar(pg_temp.gasto('CHK401_B_21/03', 'Sueldos de la oficina 03/2021') = 972,
  format('B carga 972 de la oficina: carga %s', pg_temp.gasto('CHK401_B_21/03', 'Sueldos de la oficina 03/2021')));
select test.afirmar(exists (select 1 from public.codigo_interno_costeo('CHK401_B_21/03') l
                             where l.concepto = 'Sueldos de la oficina 03/2021'
                               and l.detalle = 'Por horas: 10 de 50 h del mes, entre 2 unidades · pagos de la oficina registrados por RR. HH.'
                               and l.precio_unitario = 4860 and l.moneda = 'PEN'),
  'la línea de la oficina dice el total del mes, sin nombres ni cuántas personas');
select test.afirmar(pg_temp.gasto('PLANTA', '') = 0 and pg_temp.gasto('OFICINA', '') = 0,
  'PLANTA y OFICINA no son unidades: no reciben gastos del mes');
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo(null) l
                      where l.fuente = 'GASTOS_DEL_MES' and l.referencia_id = current_setting('prueba.luz')::uuid) = 1000,
  'la luz entera queda repartida entre las unidades');
-- La mano de obra no cambia: Caro sigue con sus 100 en A, y no vuelven a cobrarse en la oficina.
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo('CHK401_A_21/03') l where l.fuente = 'MANO_OBRA') = 400,
  'la mano de obra de A sigue siendo la del tareo (300 de Beto y 100 de Caro)');
-- Lo pagado a la oficina en marzo (5,000) se cuenta una sola vez en todo Metal Work:
-- lo repartido a las unidades, más los 100 de Caro en la mano de obra de A, más sus
-- 40 en la de OFICINA. Antes de la 20261128110000 daba 5,040.
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo(null) l
                      where l.concepto = 'Sueldos de la oficina 03/2021')
                    + 100
                    + (select sum(l.monto) from public.codigo_interno_costeo('OFICINA') l where l.fuente = 'MANO_OBRA') = 5000,
  format('la oficina de marzo se cuenta una vez: %s + 100 + %s',
         (select sum(l.monto) from public.codigo_interno_costeo(null) l where l.concepto = 'Sueldos de la oficina 03/2021'),
         (select sum(l.monto) from public.codigo_interno_costeo('OFICINA') l where l.fuente = 'MANO_OBRA')));
select test.afirmar((select sum(l.monto) from public.codigo_interno_costeo('OFICINA') l where l.fuente = 'MANO_OBRA') = 40,
  'las 4 h de Caro siguen en la mano de obra de OFICINA, por su costo');
reset role;

-- ------------------------------------------- 4. Un mes sin horas no reparte hasta que las haya
select pg_temp.como('oficina');
-- Como dueño: desde la 20261212130000 nadie la llama desde la pantalla (check 562).
select public.registrar_gasto_general(current_setting('prueba.agua')::uuid, date '2021-05-03', 'AGUA',
  'Recibo de agua de mayo', 300, 'PEN', 'HORAS', null);
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(not exists (select 1 from public.codigo_interno_costeo(null) l
                                 where l.fuente = 'GASTOS_DEL_MES' and (l.referencia_id = current_setting('prueba.agua')::uuid
                                                                        or l.concepto like 'Sueldos de la oficina 05/2021%')),
  'en mayo nadie reportó horas: el agua y la oficina esperan');
reset role;
select test.como_usuario(:'admin_id');
insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo)
values (current_setting('prueba.beto')::uuid, date '2021-05-04', 'CHK401_B_21/03', 8, 'Pintura', 10, 80);
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar(exists (select 1 from public.codigo_interno_costeo('CHK401_B_21/03') l
                             where l.referencia_id = current_setting('prueba.agua')::uuid and l.monto = 300
                               and l.detalle = 'Todo a este código, la única unidad con horas ese mes · Recibo de agua de mayo'),
  'con las primeras horas de mayo, el agua entera va a la única unidad que trabajó');
-- Mayo: lo pagado a Ana y a Caro, 3,000 + 2,000.
select test.afirmar(pg_temp.gasto('CHK401_B_21/03', 'Sueldos de la oficina 05/2021') = 5000,
  format('la oficina de mayo es lo que se les pagó: %s', pg_temp.gasto('CHK401_B_21/03', 'Sueldos de la oficina 05/2021')));
reset role;

-- ------------------------------------------------------------- 5. La pantalla de Gastos del mes
select pg_temp.como('oficina');
set local role authenticated;
select test.afirmar((select string_agg(r.codigo || ' ' || r.horas::text || ' ' || r.parte::text, ' | ' order by r.horas desc)
                       from public.gastos_del_mes_reparto(date '2021-03-01') r) = 'CHK401_A_21/03 40.00 80.00 | CHK401_B_21/03 10.00 20.00',
  format('Administración ve entre quiénes se reparte marzo: %s',
         (select string_agg(r.codigo || ' ' || r.horas::text || ' ' || r.parte::text, ' | ' order by r.horas desc)
            from public.gastos_del_mes_reparto(date '2021-03-01') r)));
select test.afirmar((select o.monto = 4860 and o.sin_pago = 0 from public.gastos_del_mes_oficina(date '2021-03-01') o),
  'Administración ve la oficina de marzo sumada (S/ 4,860), sin cuántas personas; marzo está pagado entero');
select test.afirmar((select o.sin_pago = 2 from public.gastos_del_mes_oficina(date_trunc('month', now() at time zone 'America/Lima')::date) o),
  'en el mes en curso avisa: a Ana y a Caro les faltan días pagados');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select count(*) from public.gastos_del_mes_reparto(date '2021-03-01')) = 2
                    and (select o.monto from public.gastos_del_mes_oficina(date '2021-03-01') o) = 4860,
  'Gerencia, que ve los costos, ve el mismo reparto');
reset role;
select pg_temp.como('vendedor');
set local role authenticated;
select test.debe_fallar($q$select * from public.gastos_del_mes_reparto(date '2021-03-01')$q$,
  'Ventas no ve el reparto de los gastos del mes', 'costos.gastos_generales');
select test.debe_fallar($q$select * from public.gastos_del_mes_oficina(date '2021-03-01')$q$,
  'Ventas no ve lo que cuesta la oficina', 'codigos_internos.ver');
select test.debe_fallar($q$select * from public.sueldos_oficina_del_mes(date '2021-03-01')$q$,
  'nadie llama desde fuera la función interna de la oficina', 'permission denied');
select test.debe_fallar($q$select * from public.horas_por_codigo_del_mes(date '2021-03-01')$q$,
  'nadie llama desde fuera la función interna de las horas', 'permission denied');
reset role;

-- Costos y Materiales ve los costos (costos.ver): el reparto y el total de la
-- oficina, que el costo de cada código ya lleva dentro (decisión de DKS).
-- No el costo de cada persona.
select test.como_usuario(:'costos_id');
set local role authenticated;
select test.afirmar((select count(*) from public.gastos_del_mes_reparto(date '2021-03-01')) = 2,
  'Costos y Materiales ve entre quiénes se reparte marzo');
select test.afirmar((select o.monto from public.gastos_del_mes_oficina(date '2021-03-01') o) = 4860,
  'Costos y Materiales ve el total de la oficina de marzo');
select test.afirmar((select count(*) from public.oficina_pagos) = 0, 'Costos y Materiales no lee el pago de cada persona');
-- Y el costo de la unidad es el mismo para todo puesto: lleva su parte de la
-- oficina (luz 800 + oficina 3,888 en A).
select test.afirmar((select c.gastos_mes_pen from public.codigos_internos_costo('CHK401_A_21/03') c) = 800 + 3888,
  format('Costos y Materiales ve el costo de A con su parte de la oficina: %s',
         (select c.gastos_mes_pen from public.codigos_internos_costo('CHK401_A_21/03') c)));
reset role;

-- ------------------------------------- 6. Un mes pasado no cambia con el personal de hoy
-- RR. HH. le sube el costo a Ana y da de baja a Caro: marzo y mayo siguen como eran.
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_guardar_costo_trabajador(current_setting('prueba.ana')::uuid, 4000);
select public.rrhh_cambiar_estado_trabajador(current_setting('prueba.caro')::uuid, false);
reset role;
select test.afirmar((select o.monto from public.sueldos_oficina_del_mes(date '2021-03-01') o) = 4860,
  format('marzo sigue con S/ 4,860 de oficina: %s', (select o.monto from public.sueldos_oficina_del_mes(date '2021-03-01') o)));
select test.afirmar((select o.monto from public.sueldos_oficina_del_mes(date '2021-05-01') o) = 5000,
  format('mayo sigue con S/ 5,000: %s', (select o.monto from public.sueldos_oficina_del_mes(date '2021-05-01') o)));
-- Un tareo tardío de marzo de Ana en una unidad sí se descuenta: ese tramo ya va en la mano de obra.
select test.como_usuario(:'admin_id');
insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo)
values (current_setting('prueba.ana')::uuid, date '2021-03-25', 'CHK401_B_21/03', 10, 'Compras en obra', 20, 200);
select test.afirmar((select o.monto from public.sueldos_oficina_del_mes(date '2021-03-01') o) = 4660,
  format('el tareo tardío de Ana en B se descuenta de la oficina de marzo: %s', (select o.monto from public.sueldos_oficina_del_mes(date '2021-03-01') o)));
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select count(*) from public.oficina_pagos) = 0, 'Gerencia ve el total, no lo que se le pagó a cada persona');
reset role;

-- --------------------------------------------- 7. El gasto entero queda repartido, al céntimo
-- Julio: tres unidades con 1 h cada una. S/ 100 no se parten exacto en tres: el
-- céntimo que sobra va a una sola, y la suma da 100. Un gasto anulado no se
-- vuelve a registrar con su mismo número.
select test.como_usuario(:'admin_id');
insert into public.tareos (trabajador_id, fecha, codigo_interno, horas, labor, costo_hora, costo) values
  (current_setting('prueba.beto')::uuid, date '2021-07-05', 'CHK401_A_21/03', 1, 'Repaso', 10, 10),
  (current_setting('prueba.beto')::uuid, date '2021-07-05', 'CHK401_B_21/03', 1, 'Repaso', 10, 10),
  (current_setting('prueba.beto')::uuid, date '2021-07-05', 'CHK401_C_21/07', 1, 'Repaso', 10, 10);
select set_config('prueba.julio', gen_random_uuid()::text, true);
select pg_temp.como('oficina');
-- Como dueño: desde la 20261212130000 nadie la llama desde la pantalla (check 562).
select public.registrar_gasto_general(current_setting('prueba.julio')::uuid, date '2021-07-10', 'AGUA', 'Recibo de agua de julio', 100, 'PEN', 'HORAS', null);
select public.anular_gasto_general(current_setting('prueba.julio')::uuid, 'Prueba del número anulado');
select test.debe_fallar(format($q$select public.registrar_gasto_general(%L, date '2021-07-10', 'AGUA', 'Recibo de agua de julio', 100, 'PEN', 'HORAS', null)$q$,
                               current_setting('prueba.julio')), 'un gasto anulado no se vuelve a registrar con su número, y lo dice como «ya quedó» para que la ventana lleve otro (20261023200000)',
                               'Este gasto ya quedó registrado la primera vez que lo enviaste, y después se anuló');
select public.registrar_gasto_general(gen_random_uuid(), date '2021-07-10', 'INTERNET', 'Internet de julio', 100, 'PEN', 'HORAS', null);
reset role;
select test.como_usuario(:'rrhh_id');
set local role authenticated;
select public.rrhh_registrar_pago_oficina(gen_random_uuid(), current_setting('prueba.ana')::uuid, date '2021-07-01', date '2021-07-31', 1000, 0, null);
reset role;
select test.afirmar((select sum(l.monto) = 100 and count(*) = 3 and min(l.monto) = 33.33 and max(l.monto) = 33.34
                       from public.codigo_interno_lineas(null, true) l where l.detalle like '% · Internet de julio'),
  format('S/ 100 entre tres unidades iguales: %s', (select string_agg(l.monto::text, ' + ' order by l.codigo)
                                                       from public.codigo_interno_lineas(null, true) l where l.detalle like '% · Internet de julio')));
select test.afirmar((select count(*) = 3 and sum(l.monto) = 1000 and abs(sum(l.monto) - max(l.precio_unitario)) = 0
                       from public.codigo_interno_lineas(null, true) l where l.concepto = 'Sueldos de la oficina 07/2021'),
  'la oficina de julio también queda repartida entera, al céntimo');

select 'CHECK 401 OK' as resultado;
rollback;
