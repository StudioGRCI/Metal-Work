-- Siembra del banco: un código con todo lo que entra en su costeo, listo para
-- que Gerencia lo cierre, que la demostración no trae. La aplica
-- `probar-costeo-completo.mjs`, una vez por base. Es el armado del check 397,
-- con las cuentas de la demostración:
--
--   · «BANCO_COSTEO_26/81»: OT con cotización en dólares aprobada y el IGV
--     confirmado; 8 h de una persona de Maestranza, su parte de las 2 extras que
--     pagó la planilla diaria, los gastos del mes (dos con tasa, uno en dólares,
--     y uno en partes iguales) y un egreso de caja con el código.
--   · «BANCO_COSTEO_26/82»: la otra unidad que esa persona trabajó el mismo día.
--   · «BANCO_COSTEO_26/83»: OT con cotización en soles (BANCO-COSTEO-83), la que
--     el recorrido usa para confirmar el IGV en el expediente.
--
-- Cada paso con la sesión de su puesto y el rol `authenticated`. Lo trabajado
-- queda en el mes anterior: con horas en el mes en curso el costeo no se cierra
-- («que termine el mes», migración 20261020110000), y un reporte solo se
-- registra hasta 7 días atrás. Por eso se registra ayer y se corre un mes.
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.como(p_puesto text) returns uuid language plpgsql as $$
declare v uuid := (select id from public.usuarios where correo = p_puesto || '.local@metalwork.test' and activo);
begin
  if v is null then raise exception 'No está la cuenta %.local@metalwork.test: corre preparar.sh', p_puesto; end if;
  perform set_config('request.jwt.claim.sub', v::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  set local role authenticated;
  return v;
end $$;

-- El archivo que la pantalla ya habría subido a Storage.
create or replace function pg_temp.archivo(p_bucket text, p_ruta text, p_puesto text) returns text language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  select p_bucket, p_ruta, u.id, u.id::text, '{"mimetype": "application/pdf", "size": 80000}'::jsonb
    from public.usuarios u where u.correo = p_puesto || '.local@metalwork.test'
  returning name;
$$;

do $siembra$
declare
  v_hoy     constant date := (now() at time zone 'America/Lima')::date;
  v_ayer    constant date := v_hoy - 1;
  v_mes     constant date := (date_trunc('month', v_hoy) - interval '1 month')::date;
  v_dia     constant date := case when v_ayer < date_trunc('month', v_hoy)::date then v_ayer
                                  else (v_ayer - interval '1 month')::date end;
  v_a       constant text := 'BANCO_COSTEO_26/81';
  v_b       constant text := 'BANCO_COSTEO_26/82';
  v_c       constant text := 'BANCO_COSTEO_26/83';
  v_cliente    uuid := (select id from public.clientes order by creado_en, id limit 1);
  v_carroceria uuid := (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1);
  v_juan    uuid := gen_random_uuid();
  v_caja    uuid := gen_random_uuid();
  v_codigo  text;
  v_cot     uuid;
  v_ot      uuid;
  v_ruta    text;
  v_r1      uuid;
  v_r2      uuid;
  v_n       integer;
  v_falta   text;
begin
  if exists (select 1 from public.cotizaciones_pdf where numero like 'BANCO-COSTEO-%') then
    raise exception 'El armado de sembrar-costeo-completo.sql ya está en esta base';
  end if;
  if v_cliente is null or v_carroceria is null then
    raise exception 'Falta un cliente o un tipo de carrocería: corre preparar.sh';
  end if;

  -- Ventas, Gerencia y Administración: la cotización aprobada, con su código y su OT.
  foreach v_codigo in array array[v_a, v_c] loop
    v_cot := gen_random_uuid();
    v_ot := gen_random_uuid();
    perform pg_temp.como('ventas');
    insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, moneda, monto_venta)
    values (v_cot, 'BANCO-COSTEO-' || right(v_codigo, 2), v_cliente, v_carroceria, 'cotizacion.pdf',
            'cot/' || v_cot || '/cotizacion.pdf', 'application/pdf',
            (case when v_codigo = v_a then 'USD' else 'PEN' end)::public.moneda, case when v_codigo = v_a then 11800 else 59000 end);
    perform public.confirmar_igv_cotizacion(v_cot, true);
    reset role;
    perform pg_temp.archivo('cotizaciones-pdf', 'cot/' || v_cot || '/cotizacion.pdf', 'ventas');

    perform pg_temp.como('gerencia');
    update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'Gerencia no pudo aprobar la cotización'; end if;
    reset role;

    v_ruta := pg_temp.archivo('adjuntos-ot', 'ot/' || v_ot || '/' || gen_random_uuid() || '.pdf', 'administracion');
    perform pg_temp.como('administracion');
    perform public.cargar_codigo_y_ot_de_cotizacion(v_cot, v_ot, v_codigo, public.numero_de_la_proxima_ot(),
      'SEMIRREMOLQUE', v_hoy + 30, v_ruta, 'orden.pdf', 80000);
    reset role;
  end loop;

  -- RR. HH.: la persona, con S/ 2,400 de remuneración (la hora de la planilla a
  -- S/ 10) y S/ 3,600 de costo mensual (la hora del costeo a S/ 15).
  perform pg_temp.como('rrhh');
  perform public.rrhh_guardar_trabajador(v_juan, 'Soldador', 'Del Banco', '70000081', 'Soldador',
    (select id from public.areas where codigo = 'MTZ'), '08:00', '17:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-81', null);
  perform public.rrhh_guardar_remuneracion_trabajador(v_juan, 2400);
  perform public.rrhh_guardar_costo_trabajador(v_juan, 3600);
  reset role;

  -- Supervisión de Maestranza: 8 h en una unidad y 2 h en la otra, el mismo día.
  perform pg_temp.como('sup.mtz');
  v_r1 := public.registrar_reporte_diario(gen_random_uuid(), v_ayer, v_a, 'Tolva de la unidad', 'Soldadura de la tolva.',
    jsonb_build_array(jsonb_build_object('descripcion', 'Soldadura', 'avance', 40,
      'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_juan, 'horas', 8)))), null, null);
  v_r2 := public.registrar_reporte_diario(gen_random_uuid(), v_ayer, v_b, 'Bastidor de la unidad', 'Armado del bastidor.',
    jsonb_build_array(jsonb_build_object('descripcion', 'Armado', 'avance', 10,
      'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_juan, 'horas', 2)))), null, null);
  reset role;

  -- Gerencia y RR. HH. dan su visto; RR. HH. paga las 2 extras y envía la planilla diaria.
  perform pg_temp.como('gerencia');
  perform public.validar_reporte_diario(v_r1, 'GERENCIA');
  perform public.validar_reporte_diario(v_r2, 'GERENCIA');
  reset role;
  perform pg_temp.como('rrhh');
  perform public.validar_reporte_diario(v_r1, 'RRHH');
  perform public.validar_reporte_diario(v_r2, 'RRHH');
  perform public.rrhh_decidir_horas_extras(gen_random_uuid(), v_juan, v_ayer, 'PAGAR');
  perform public.enviar_planilla_diaria(gen_random_uuid());
  reset role;

  -- Los gastos de ese mes con tasa o en partes iguales son de antes de la
  -- 20261020110000: ninguna función los registra ya así, y los de antes se siguen
  -- repartiendo igual. Entran como entraron entonces, a nombre de Administración.
  perform pg_temp.como('administracion');
  reset role;
  insert into public.gastos_generales_mes (id, periodo, concepto, descripcion, monto, moneda, reparto, tasa) values
    (gen_random_uuid(), v_mes, 'ELECTRICIDAD', 'Recibo de luz (banco)', 1000, 'PEN', 'TASA', 8),
    (gen_random_uuid(), v_mes, 'AGUA', 'Recibo de agua (banco)', 300, 'PEN', 'PARTES_IGUALES', null),
    (gen_random_uuid(), v_mes, 'INTERNET', 'Internet (banco)', 100, 'USD', 'TASA', 10);

  -- Contabilidad: el tipo de cambio del primer día de ese mes y el de hoy.
  perform pg_temp.como('contabilidad');
  insert into public.tipos_de_cambio (fecha, compra, venta)
  select f, 3.70, 3.75 from unnest(array[v_mes, v_hoy]) f
  on conflict (fecha) do nothing;
  reset role;

  -- Tesorería: el egreso escrito a mano con el código, en una caja chica propia.
  perform pg_temp.como('tesoreria');
  perform public.guardar_caja(v_caja, 'Caja chica del costeo', 'EFECTIVO', null, 'PEN', 2000, v_ayer, true);
  perform public.registrar_movimiento_caja(gen_random_uuid(), v_caja, v_ayer, 'EGRESO', 300,
    'Movilidad para el trámite de placas', v_a, null, null);
  reset role;

  -- Lo trabajado pasa al mes anterior, con lo que la planilla diaria pagó por ese día.
  if v_dia <> v_ayer then
    set local session_replication_role = replica;
    update public.reportes_diarios set fecha = v_dia where id in (v_r1, v_r2);
    update public.reporte_diario_personal set fecha = v_dia where reporte_id in (v_r1, v_r2);
    update public.tareos set fecha = v_dia where trabajador_id = v_juan;
    update public.horas_extras_decisiones set fecha = v_dia where trabajador_id = v_juan;
    update public.planilla_diaria_detalle set fecha = v_dia where trabajador_id = v_juan;
    set local session_replication_role = origin;
  end if;
  -- Y la planilla de taller de ese mes, cerrada por RR. HH. (la pide el cierre desde la 20261026210000).
  insert into public.planillas (tipo, periodo, estado, registrado_por, cerrado_por, cerrado_en)
  select 'TALLER', v_mes, 'CERRADA', u.id, u.id, now() from public.usuarios u where u.correo = 'rrhh.local@metalwork.test'
  on conflict (tipo, periodo) do nothing;

  -- Con todo eso, Gerencia ya puede cerrarlo: si falta algo, la siembra lo dice.
  perform pg_temp.como('gerencia');
  reset role;
  select string_agg(f.que, '; ') into v_falta from public.costeo_lo_que_falta_calculado(v_a) f;
  if v_falta is not null then
    raise exception 'Al costeo de % todavía le falta: %', v_a, v_falta;
  end if;
  -- 2 h × S/ 10 × 25 % = S/ 5, y 8 de las 10 h de ese día fueron en esta unidad.
  if (select k.recargo_extras from public.codigos_internos_costo_calculado(v_a) k) is distinct from 4 then
    raise exception 'El recargo de las extras de % no salió de S/ 4: revisa qué pagó la planilla diaria', v_a;
  end if;
end $siembra$;

commit;
