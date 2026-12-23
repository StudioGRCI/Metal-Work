-- Siembra del banco para `probar-avance-codigos.mjs`: un código interno de punta
-- a punta y los otros tres casos del porcentaje de avance. La aplica el propio
-- recorrido, una vez por base. Es el circuito de
-- `herramientas/recorrido/circuito-codigo-interno.sql`, que termina deshaciéndose
-- a propósito; aquí queda guardado, con las cuentas `*.local@metalwork.test`.
--
-- ENSAYO_GERENCIA_26/99, cada paso con la sesión de su puesto y el rol
-- `authenticated`: Ventas sube la cotización y Gerencia la aprueba;
-- Administración da el código y sube la OT; Recursos Humanos reparte tres etapas
-- (desde la migración 20261201300000 son suyas, no de Diseño) y Maestranza termina
-- la primera; Diseño carga la lista de materiales y un plano que vale el 40 % de la
-- unidad; dos supervisores reportan; el RQ va de Requerimientos a Almacén, a
-- Logística, a Gerencia, al conductor y vuelve; dos OS (una sin aprobar); un
-- subcontrato con dos recibos (uno pagado); una factura con un cobro.
--
-- Lo que tiene que dar, hecho a mano:
--   · avance 66 %: el plano aporta sus 40 (la etapa de su área terminó) y el 60 %
--     restante, el promedio de las etapas: (100 + 30 + 0) / 3 = 43.3, o sea 26.
--   · 12 h: 2 a mano + 3 y 2 de Maestranza + 4 y 1 de Producción. Con costo, 10
--     a S/ 10.00; las 2 h del ayudante esperan el suyo.
--   · S/ 2,865.00: 100 de mano de obra + 65 de materiales + 1,200 de la OS
--     aprobada + 1,500 de los dos recibos.
--
-- Los otros casos: BANCO_REPORTES_26/01 (sin etapas, dos trabajos: 100 y 20),
-- BANCO_DISENO_26/03 (las dos etapas de Recursos Humanos, una terminada),
-- BANCO_NADA_26/02 (solo un RQ) y un reporte de PLANTA.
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
create or replace function pg_temp.archivo(p_bucket text, p_ruta text, p_puesto text, p_mime text) returns text language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
  select p_bucket, p_ruta, u.id, u.id::text, jsonb_build_object('mimetype', p_mime, 'size', 80000)
    from public.usuarios u where u.correo = p_puesto || '.local@metalwork.test'
  returning name;
$$;

do $siembra$
declare
  c        constant text := 'ENSAYO_GERENCIA_26/99';
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_ayer   constant date := (now() at time zone 'America/Lima')::date - 1;
  v_mtz uuid := (select id from public.areas where codigo = 'MTZ');
  v_prd uuid := (select id from public.areas where codigo = 'PRD');
  v_acb uuid := (select id from public.areas where codigo = 'ACB');
  v_cliente uuid := (select id from public.clientes order by creado_en, id limit 1);
  v_tipo uuid := (select id from public.tipos_carroceria where activo order by nombre limit 1);
  v_cat uuid := (select id from public.categorias_material where activo and codigo = 'CONSUMIBLES');
  v_und uuid := (select id from public.unidades_medida where codigo = 'UND');
  v_cot uuid := gen_random_uuid();   v_ot uuid := gen_random_uuid();
  v_e1 uuid;  v_e2 uuid;
  v_plano uuid := gen_random_uuid(); v_rev uuid := gen_random_uuid();
  v_mat uuid := gen_random_uuid();
  v_t1 uuid := gen_random_uuid();    v_t2 uuid := gen_random_uuid();
  v_r1 uuid := gen_random_uuid();    v_r2 uuid := gen_random_uuid();
  v_rq uuid := gen_random_uuid();    v_linea uuid;
  v_prov uuid;  v_ruc_prov text;     v_ruc_sub text;
  v_oc uuid := gen_random_uuid();    v_pend uuid;
  v_sal uuid := gen_random_uuid();
  v_os1 uuid := gen_random_uuid();   v_os2 uuid := gen_random_uuid();
  v_sub uuid := gen_random_uuid();   v_sc uuid := gen_random_uuid();
  v_rh1 uuid := gen_random_uuid();   v_rh2 uuid := gen_random_uuid();
  v_veh uuid := gen_random_uuid();   v_fac uuid := gen_random_uuid();
  v_banco uuid := gen_random_uuid();
  v_ruta text;  v_ruta2 text;  v_n integer;
begin
  if exists (select 1 from public.codigo_etapas where codigo_interno = c) then
    raise exception 'El código % ya está sembrado en esta base', c;
  end if;
  if v_mtz is null or v_prd is null or v_acb is null or v_cliente is null or v_tipo is null or v_cat is null or v_und is null then
    raise exception 'Faltan áreas, un cliente, un tipo de carrocería, la categoría CONSUMIBLES o la unidad UND: corre preparar.sh';
  end if;
  -- Un RUC válido que nadie use: 20 para el proveedor, 10 para el subcontratista.
  select r into v_ruc_prov from (select '2099999' || lpad(n::text, 4, '0') as r from generate_series(0, 9999) n) x
   where public.ruc_es_valido(r) and not exists (select 1 from public.proveedores p where p.numero_documento = r) limit 1;
  select r into v_ruc_sub from (select '1099999' || lpad(n::text, 4, '0') as r from generate_series(0, 9999) n) x
   where public.ruc_es_valido(r) and not exists (select 1 from public.subcontratistas s where s.ruc = r) limit 1;

  -- Ventas, Gerencia y Administración: la cotización, su aprobación, el código y la OT.
  perform pg_temp.como('ventas');
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, moneda, monto_venta)
  values (v_cot, 'ENSAYO-2699', v_cliente, v_tipo, 'ensayo.pdf', 'cot/' || v_cot || '/ensayo.pdf', 'application/pdf', 'PEN', 29500);
  perform public.confirmar_igv_cotizacion(v_cot, true);
  reset role; perform pg_temp.como('gerencia');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Gerencia no pudo aprobar la cotización'; end if;
  reset role; perform pg_temp.como('administracion');
  perform public.cargar_codigo_y_ot_de_cotizacion(v_cot, v_ot, c, '9999-2099', 'SEMIRREMOLQUE', v_hoy + 30,
                                                  'ot/' || v_ot || '/ensayo.pdf', 'ensayo.pdf', 100);

  -- Recursos Humanos reparte las etapas; Maestranza termina la suya.
  reset role; perform pg_temp.como('rrhh');
  perform public.par_de_etapas_codigo(c, null);
  reset role;
  select id into v_e1 from public.codigo_etapas where codigo_interno = c and nombre = 'Habilitado' and quitada_en is null;
  select id into v_e2 from public.codigo_etapas where codigo_interno = c and nombre = 'Ensamblaje' and quitada_en is null;
  perform pg_temp.como('rrhh');
  perform public.guardar_etapa_codigo(v_e1, null, 'Habilitado', v_mtz, v_hoy - 3, v_ayer);
  perform public.guardar_etapa_codigo(v_e2, null, 'Ensamblaje', v_prd, v_ayer, v_hoy + 5);
  perform public.guardar_etapa_codigo(null, c, 'Arenado y pintura', v_acb, v_hoy + 5, v_hoy + 10);
  reset role; perform pg_temp.como('sup.mtz');
  perform public.marcar_etapa_codigo(v_e1, 'FIN', v_ayer, null);

  -- Diseño: la lista de materiales y un plano que vale el 40 % de la unidad.
  reset role;
  insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id)
  values (v_mat, 'ENS-GER-2699', 'Disco de corte 7 pulgadas (ensayo)', v_cat, v_und);
  perform pg_temp.archivo('planos-codigo', v_plano || '/' || v_rev || '.pdf', 'diseno', 'application/pdf');
  perform pg_temp.como('diseno');
  perform public.guardar_material_codigo(null, c, v_mat, 5, null, 'Para cortar las planchas del chasis');
  perform public.registrar_plano_codigo(v_plano, v_rev, c, '001', 'Estructura del chasis', v_mtz, null, 'chasis.pdf', 40);
  reset role; perform pg_temp.como('sup.mtz');
  perform public.recibir_plano_codigo(v_rev);

  -- El personal y sus horas: S/ 2400 al mes son S/ 10 la hora; el ayudante, sin costo todavía.
  reset role; perform pg_temp.como('rrhh');
  perform public.rrhh_guardar_trabajador(v_t1, 'Ensayo', 'Soldador', '9' || lpad((abs(hashtext(v_t1::text)) % 10000000)::text, 7, '0'),
                                         'Soldador', v_mtz, '08:00', '18:00', 'Banco de ensayo', 'AHORROS', '1910000000099', null);
  perform public.rrhh_guardar_trabajador(v_t2, 'Ensayo', 'Ayudante', '9' || lpad((abs(hashtext(v_t2::text)) % 10000000)::text, 7, '0'),
                                         'Ayudante', v_mtz, '08:00', '18:00', 'Banco de ensayo', 'AHORROS', '1910000000098', null);
  perform public.rrhh_guardar_costo_trabajador(v_t1, 2400);
  perform public.rrhh_registrar_tareo(gen_random_uuid(), v_t1, v_ayer, lower(c), 2, 'Trazado de las planchas');

  reset role; perform pg_temp.como('sup.mtz');
  perform public.registrar_reporte_diario(v_r1, v_ayer, c, 'Habilitado del chasis', 'Se cortaron las planchas y se empezó a soldar',
    jsonb_build_array(
      jsonb_build_object('descripcion', 'Corte de planchas', 'avance', 100,
                         'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t1, 'horas', 3))),
      jsonb_build_object('descripcion', 'Soldadura', 'avance', 50,
                         'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t2, 'horas', 2)))),
    null, null);
  -- «Soldadura» se llama igual que en Maestranza: es otro trabajo.
  reset role; perform pg_temp.como('sup.prd');
  perform public.registrar_reporte_diario(v_r2, v_hoy, c, 'Armado del chasis', 'Se armó el chasis y se soldaron largueros',
    jsonb_build_array(
      jsonb_build_object('descripcion', 'Soldadura', 'avance', 40,
                         'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t1, 'horas', 4))),
      jsonb_build_object('descripcion', 'Armado del chasis', 'avance', 20,
                         'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t1, 'horas', 1)))),
    null, null);
  reset role; perform pg_temp.como('gerencia');
  perform public.validar_reporte_diario(v_r1, 'GERENCIA');
  perform public.validar_reporte_diario(v_r2, 'GERENCIA');
  reset role; perform pg_temp.como('rrhh');
  perform public.validar_reporte_diario(v_r1, 'RRHH');
  perform public.validar_reporte_diario(v_r2, 'RRHH');

  -- El RQ, y el vehículo en la planta.
  reset role; perform pg_temp.como('requerimientos');
  perform public.emitir_requerimiento(v_rq, 'OPERACION', v_mtz, c, 'Discos de corte para habilitar las planchas del chasis',
    v_hoy + 2, jsonb_build_array(jsonb_build_object('material_id', v_mat, 'cantidad', 5)));
  reset role;
  v_ruta := pg_temp.archivo('fotos-vehiculos',
    (select id::text from public.usuarios where correo = 'requerimientos.local@metalwork.test') || '/' || v_veh || '/ingreso/' || gen_random_uuid() || '.jpg',
    'requerimientos', 'image/jpeg');
  perform pg_temp.como('requerimientos');
  perform public.registrar_ingreso_vehiculo(v_veh, null, 'ENSAYOGER2699', c, 'Semirremolque plataforma', 'Cliente del ensayo',
                                            'FABRICACION', now(), null, jsonb_build_array(v_ruta));
  reset role; perform pg_temp.como('almacen');
  perform public.rq_revisar_stock(v_rq, jsonb_build_array(jsonb_build_object('item', 1, 'en_stock', 0)), 'No hay discos de 7 pulgadas');

  -- Logística compra (5 × S/ 13.00 sin IGV), Gerencia aprueba, el conductor lo trae.
  reset role; perform pg_temp.como('logistica');
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  values (v_ruc_prov, 'Proveedor del ensayo S.A.C.', 'Av. del Ensayo 123, Lima', '999 000 999') returning id into v_prov;
  perform public.guardar_cuentas_proveedor(v_prov, jsonb_build_array(jsonb_build_object(
    'banco', 'BCP', 'numero_cuenta', '1910000999', 'titular', 'Proveedor del ensayo S.A.C.', 'moneda', 'PEN')));
  perform public.emitir_compra_de_requerimientos(v_oc,
    (select jsonb_build_array(jsonb_build_object('material_id', v_mat, 'cantidad', 5, 'precio', 13, 'insumos', jsonb_build_array(l.id)))
       from public.requerimiento_lineas l where l.requerimiento_id = v_rq),
    v_prov, null, v_hoy, 'CONTADO', 0, 'PEN', false);
  -- La compra se evalúa al confirmar la transacción, y aquí falta para eso.
  set constraints all immediate;
  reset role; perform pg_temp.como('gerencia');
  perform public.aprobar_compra(v_oc);
  reset role; perform pg_temp.como('logistica');
  perform public.programar_recojo(v_oc, 12.5, null);
  reset role; perform pg_temp.como('conductor');
  perform public.marcar_compra_en_recojo(v_oc);
  perform public.marcar_compra_recogida(v_oc);
  perform public.marcar_compra_dejada_almacen(v_oc);

  -- Almacén la recibe y la entrega a Maestranza.
  reset role;
  select id into v_pend from public.ingresos_pendientes_almacen where orden_compra_id = v_oc;
  select id into v_linea from public.requerimiento_lineas where requerimiento_id = v_rq;
  v_ruta := pg_temp.archivo('evidencias-almacen',
    (select id::text from public.usuarios where correo = 'almacen.local@metalwork.test') || '/' || v_sal || '.jpg', 'almacen', 'image/jpeg');
  perform pg_temp.como('almacen');
  perform public.validar_ingresos_compra(v_oc, jsonb_build_array(jsonb_build_object('id', v_pend, 'movimiento_id', gen_random_uuid(),
                                                                                    'cantidad', 5, 'observacion', null)), 'Guía del ensayo');
  if (select estado from public.requerimientos where id = v_rq) = 'EN_ATENCION' then
    perform public.rq_marcar_listo_en_almacen(v_rq, null);
  end if;
  perform public.registrar_salida_material(v_sal, v_mat, 5, null, null, 'Discos para el habilitado', 'Supervisor de Maestranza', v_ruta, v_linea);
  if (select estado from public.requerimientos where id = v_rq) = 'LISTO_EN_ALMACEN' then
    perform public.rq_marcar_entregado(v_rq, 'Lo recogió el supervisor de Maestranza');
  end if;

  -- Dos órdenes de servicio; Gerencia aprueba una.
  reset role; perform pg_temp.como('logistica');
  perform public.emitir_orden_servicio(v_os1, v_prov, null, v_acb, c, 'Arenado del chasis en el taller del proveedor', null,
    v_hoy, v_hoy + 3, 'PEN', 1200, 'CONTADO', 0, 'NO_SUJETA', 'Ensayo: el proveedor no cobra IGV');
  perform public.emitir_orden_servicio(v_os2, v_prov, null, v_mtz, c, 'Doblado de planchas en una plegadora externa', null,
    v_hoy, v_hoy + 2, 'PEN', 800, 'CONTADO', 0, 'NO_SUJETA', 'Ensayo: el proveedor no cobra IGV');
  reset role; perform pg_temp.como('gerencia');
  perform public.aprobar_orden_servicio(v_os1);

  -- El subcontrato con dos recibos; Tesorería paga el primero.
  reset role;
  v_ruta := pg_temp.archivo('subcontratos', v_sc || '/' || gen_random_uuid() || '.pdf', 'administracion', 'application/pdf');
  v_ruta2 := pg_temp.archivo('subcontratos', v_sc || '/' || gen_random_uuid() || '.pdf', 'administracion', 'application/pdf');
  perform pg_temp.como('administracion');
  perform public.guardar_subcontratista(v_sub, v_ruc_sub, 'Soldador del ensayo', null, null, null, null, true);
  perform public.registrar_subcontrato(v_sc, v_sub, c, 'Soldadura de refuerzos del chasis por terceros', 'PEN', 2000, v_ayer, v_hoy + 10, 'PRD');
  perform public.registrar_recibo_honorarios(v_rh1, v_sc, 'E001-1', v_ayer, 'Primer avance', 1000, true, v_ruta);
  perform public.registrar_recibo_honorarios(v_rh2, v_sc, 'E001-2', v_hoy, 'Segundo avance', 500, false, v_ruta2);
  reset role;
  v_ruta := pg_temp.archivo('subcontratos', v_sc || '/' || gen_random_uuid() || '.jpg', 'tesoreria', 'image/jpeg');
  v_ruta2 := pg_temp.archivo('apertura-caja', v_banco || '/' || gen_random_uuid() || '.png', 'tesoreria', 'image/png');
  perform pg_temp.como('tesoreria');
  perform public.guardar_caja(v_banco, 'Banco del ensayo 2699', 'BANCO', 'BANCO DEL ENSAYO', 'PEN', 0, v_hoy, true, v_ruta2);
  perform public.registrar_pago_recibo_honorarios(gen_random_uuid(), v_rh1, v_hoy, 'OP-ENSAYO-1', v_ruta, v_banco, null);

  -- La factura y un cobro.
  reset role;
  v_ruta := pg_temp.archivo('facturas-venta', v_fac || '/' || gen_random_uuid() || '.pdf', 'contabilidad', 'application/pdf');
  perform pg_temp.como('contabilidad');
  perform public.registrar_factura_venta(v_fac, v_cot, 'E999-9999999', v_hoy, v_hoy + 30, 'PEN', 29500, 'Inicial 50 %', v_ruta, 'factura.pdf');
  reset role;
  v_ruta := pg_temp.archivo('cobros-venta', v_fac || '/' || gen_random_uuid() || '.pdf', 'tesoreria', 'application/pdf');
  perform pg_temp.como('tesoreria');
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fac, v_hoy, 10000, false, 'OP-ENSAYO-2', v_ruta, v_banco, null);

  -- Los otros tres casos: por el reporte diario, por las etapas y ni lo uno ni lo otro.
  reset role; perform pg_temp.como('sup.mtz');
  perform public.registrar_reporte_diario(gen_random_uuid(), v_ayer, 'BANCO_REPORTES_26/01', 'Dos trabajos del banco', 'Uno terminado y otro empezado',
    jsonb_build_array(
      jsonb_build_object('descripcion', 'Trabajo uno', 'avance', 100, 'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t2, 'horas', 1))),
      jsonb_build_object('descripcion', 'Trabajo dos', 'avance', 20, 'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t2, 'horas', 1)))),
    null, null);
  perform public.registrar_reporte_diario(gen_random_uuid(), v_ayer, 'PLANTA', 'Orden del patio', 'Trabajo de la planta, de ninguna unidad',
    jsonb_build_array(jsonb_build_object('descripcion', 'Orden del patio', 'avance', 100,
                                         'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_t2, 'horas', 1)))),
    null, null);
  reset role; perform pg_temp.como('rrhh');
  perform public.par_de_etapas_codigo('BANCO_DISENO_26/03', null);
  reset role;
  select id into v_e1 from public.codigo_etapas where codigo_interno = 'BANCO_DISENO_26/03' and nombre = 'Habilitado' and quitada_en is null;
  perform pg_temp.como('sup.mtz');
  perform public.marcar_etapa_codigo(v_e1, 'FIN', v_hoy, null);
  reset role; perform pg_temp.como('requerimientos');
  perform public.emitir_requerimiento(gen_random_uuid(), 'OPERACION', v_mtz, 'BANCO_NADA_26/02', 'Banco: código sin avance', null,
    jsonb_build_array(jsonb_build_object('material_id', v_mat, 'cantidad', 1)));
  reset role;
end
$siembra$;
commit;
