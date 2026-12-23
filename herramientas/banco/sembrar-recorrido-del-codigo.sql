-- Siembra del banco para `probar-recorrido-del-codigo.mjs`, que la aplica solo,
-- una vez por base. Cada paso con la sesión de su puesto y el rol `authenticated`:
--
--   · «QA-CI 2690»: Ventas sube una cotización de US$ 59,000.00 sin confirmar si
--     lleva IGV y Gerencia la aprueba; Administración da el código y sube su OT;
--     Logística emite una orden de servicio de S/ 1,500.00 que Gerencia aprueba
--     (el costo hasta hoy); Contabilidad registra la factura por la mitad,
--     US$ 29,500.00, y Tesorería cobra US$ 10,000.00 a cuenta.
--   · «BANCO_SIN_OT_26/90»: solo un RQ, sin unidad, ni cotización, ni OT.
--   · «QA-AUD 2690», con el costeo cerrado: vendido en S/ 29,500.00, facturado
--     entero y dado por cancelado con S/ 29,000.00 (lo que falta es una
--     retención); su único costo, una orden de servicio de S/ 900.00, sin horas,
--     para que Gerencia pueda cerrarlo sin esperar a que termine el mes.
--   · La garantía que llega después de la entrega, sobre la OT que la
--     demostración trae entregada: Administración la registra en su unidad y
--     queda en borrador.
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
  c        constant text := 'QA-CI 2690';
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_acb uuid := (select id from public.areas where codigo = 'ACB');
  v_mtz uuid := (select id from public.areas where codigo = 'MTZ');
  v_cliente uuid := (select id from public.clientes order by creado_en, id limit 1);
  v_tipo uuid := (select id from public.tipos_carroceria where activo order by nombre limit 1);
  v_mat uuid := (select id from public.materiales where activo order by codigo limit 1);
  v_prov uuid := (select p.id from public.proveedores p join public.proveedor_cuentas k on k.proveedor_id = p.id and k.moneda = 'PEN'
                   order by p.razon_social limit 1);
  v_banco uuid := (select id from public.cajas where tipo = 'BANCO' and moneda = 'USD' and activa order by nombre limit 1);
  v_banco_pen uuid := (select id from public.cajas where tipo = 'BANCO' and moneda = 'PEN' and activa order by nombre limit 1);
  v_sede uuid := (select id from public.sedes where activo order by creado_en limit 1);
  v_cot uuid := gen_random_uuid();   v_ot uuid := gen_random_uuid();
  v_os uuid := gen_random_uuid();    v_fac uuid := gen_random_uuid();
  v_cot2 uuid := gen_random_uuid();  v_ot2 uuid := gen_random_uuid();
  v_os2 uuid := gen_random_uuid();   v_fac2 uuid := gen_random_uuid();
  v_gar uuid := gen_random_uuid();   v_num_gar text;
  v_entregada record;
  v_ruta text;  v_n integer;
begin
  if v_acb is null or v_mtz is null or v_cliente is null or v_tipo is null or v_mat is null or v_prov is null or v_banco is null or v_banco_pen is null then
    raise exception 'Faltan áreas, un cliente, un tipo de carrocería, un material, un proveedor con cuenta en soles o un banco en soles y otro en dólares: corre preparar.sh';
  end if;

  -- La cotización, su aprobación, el código y la OT. El IGV queda sin confirmar.
  perform pg_temp.como('ventas');
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, moneda, monto_venta)
  values (v_cot, 'QACI-2690', v_cliente, v_tipo, 'cotizacion.pdf', 'cot/' || v_cot || '/cotizacion.pdf', 'application/pdf', 'USD', 59000);
  reset role; perform pg_temp.como('gerencia');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Gerencia no pudo aprobar la cotización'; end if;
  reset role; perform pg_temp.como('administracion');
  perform public.cargar_codigo_y_ot_de_cotizacion(v_cot, v_ot, c, '9990-2099', 'SEMIRREMOLQUE', v_hoy + 30,
                                                  'ot/' || v_ot || '/ot.pdf', 'ot.pdf', 100);

  -- El costo hasta hoy: una orden de servicio aprobada.
  reset role; perform pg_temp.como('logistica');
  perform public.emitir_orden_servicio(v_os, v_prov, null, v_acb, c, 'Arenado del chasis en el taller del proveedor', null,
    v_hoy, v_hoy + 3, 'PEN', 1500, 'CONTADO', 0, 'NO_SUJETA', 'Banco: el proveedor no cobra IGV');
  reset role; perform pg_temp.como('gerencia');
  perform public.aprobar_orden_servicio(v_os);

  -- La factura por la mitad y un cobro a cuenta.
  reset role;
  v_ruta := pg_temp.archivo('facturas-venta', v_fac || '/' || gen_random_uuid() || '.pdf', 'contabilidad', 'application/pdf');
  perform pg_temp.como('contabilidad');
  perform public.registrar_factura_venta(v_fac, v_cot, 'E990-2690', v_hoy, v_hoy + 30, 'USD', 29500, 'Inicial 50 %', v_ruta, 'factura.pdf');
  reset role;
  v_ruta := pg_temp.archivo('cobros-venta', v_fac || '/' || gen_random_uuid() || '.pdf', 'tesoreria', 'application/pdf');
  perform pg_temp.como('tesoreria');
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fac, v_hoy, 10000, false, 'OP-BANCO-2690', v_ruta, v_banco, null);

  -- Un código que nadie cotizó: solo tiene un RQ.
  reset role; perform pg_temp.como('requerimientos');
  perform public.emitir_requerimiento(gen_random_uuid(), 'OPERACION', v_mtz, 'BANCO_SIN_OT_26/90', 'Banco: código sin cotización ni OT', null,
    jsonb_build_array(jsonb_build_object('material_id', v_mat, 'cantidad', 1)));

  -- El costeo cerrado: la cotización con el IGV confirmado, la OT, la orden de
  -- servicio, la factura entera, el cobro que la cancela con menos y el cierre.
  reset role; perform pg_temp.como('ventas');
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, moneda, monto_venta)
  values (v_cot2, 'QAAUD-2690', v_cliente, v_tipo, 'cotizacion.pdf', 'cot/' || v_cot2 || '/cotizacion.pdf', 'application/pdf', 'PEN', 29500);
  perform public.confirmar_igv_cotizacion(v_cot2, true);
  reset role; perform pg_temp.como('gerencia');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot2;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Gerencia no pudo aprobar la segunda cotización'; end if;
  reset role; perform pg_temp.como('administracion');
  perform public.cargar_codigo_y_ot_de_cotizacion(v_cot2, v_ot2, 'QA-AUD 2690', '9991-2099', 'SEMIRREMOLQUE', v_hoy + 30,
                                                  'ot/' || v_ot2 || '/ot.pdf', 'ot.pdf', 100);
  reset role; perform pg_temp.como('logistica');
  perform public.emitir_orden_servicio(v_os2, v_prov, null, v_acb, 'QA-AUD 2690', 'Pintura del chasis en el taller del proveedor', null,
    v_hoy, v_hoy + 3, 'PEN', 900, 'CONTADO', 0, 'NO_SUJETA', 'Banco: el proveedor no cobra IGV');
  reset role; perform pg_temp.como('gerencia');
  perform public.aprobar_orden_servicio(v_os2);
  reset role;
  v_ruta := pg_temp.archivo('facturas-venta', v_fac2 || '/' || gen_random_uuid() || '.pdf', 'contabilidad', 'application/pdf');
  perform pg_temp.como('contabilidad');
  perform public.registrar_factura_venta(v_fac2, v_cot2, 'E990-2691', v_hoy, v_hoy + 30, 'PEN', 29500, 'Total', v_ruta, 'factura.pdf');
  reset role;
  v_ruta := pg_temp.archivo('cobros-venta', v_fac2 || '/' || gen_random_uuid() || '.pdf', 'tesoreria', 'application/pdf');
  perform pg_temp.como('tesoreria');
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fac2, v_hoy, 29000, true, 'OP-BANCO-2691', v_ruta, v_banco_pen, null);
  reset role; perform pg_temp.como('gerencia');
  perform public.cerrar_costeo_codigo('QA-AUD 2690', 'Banco: la unidad se entregó hoy en la planta');

  -- La garantía que llega después de la entrega, y el costeo cerrado.
  reset role;
  select o.id, o.cliente_id, o.unidad_id, u.codigo_interno into v_entregada
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.estado = 'ENTREGADA' and o.tipo_trabajo = 'FABRICACION' and u.codigo_interno is not null
   order by o.numero limit 1;
  if v_entregada.id is null then
    raise exception 'La demostración no trae una OT de fabricación entregada: corre preparar.sh';
  end if;
  select (greatest(9400, coalesce(max(split_part(o.numero, '-', 1)::int), 0)) + 1)::text into v_num_gar
    from public.ordenes_trabajo o where o.numero like '%-' || to_char(v_hoy, 'YYYY');
  v_ruta := pg_temp.archivo('adjuntos-ot', 'ot/' || v_gar || '/' || gen_random_uuid() || '.pdf', 'administracion', 'application/pdf');
  perform pg_temp.como('administracion');
  perform public.registrar_orden_sin_cotizacion(v_gar, v_num_gar, v_entregada.cliente_id, v_entregada.unidad_id, v_sede, null, 'GARANTIA', 'NORMAL',
    'Garantía del banco: ajuste de la compuerta', null, null, null, null, null, null, v_ruta, 'orden.pdf', 80000);
  reset role;
end
$siembra$;
commit;
