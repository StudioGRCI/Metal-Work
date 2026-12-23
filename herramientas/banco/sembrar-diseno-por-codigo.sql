-- Siembra en el banco lo que Diseño lleva en tres unidades, para mirar las
-- pantallas del plan 6 (lo que debe Diseño a cada código) con las cuentas de
-- cada puesto. Solo para el banco local.
--
--   psql -h /tmp -p 5433 -U postgres -d mw_demo -f herramientas/banco/sembrar-diseno-por-codigo.sql
--
-- `probar-lo-que-debe-diseno.mjs` la aplica solo. Se puede correr otra vez: si
-- SR-101 ya tiene planos, no hace nada.
--
-- Las tres unidades son suyas, con su OT emitida en el sistema: Ventas sube la
-- cotización, Gerencia la aprueba y Administración emite la OT con el código.
-- Antes tomaba prestadas las de las OT 0001, 0002 y 0003 de la demostración, que
-- desde la venta por código (db/demo/datos-demo.sql) ya llevan el suyo.
--   SR-101: ficha técnica, planos de Maestranza (subido 3 días tarde) y de
--           Producción (con fecha por venir), lista de materiales, el par de
--           etapas y un envío de DXF.
--   SR-102: solo las etapas; el plano de Maestranza ya venció.
--   SR-103: la OT y nada más: Diseño le debe los cuatro puntos.
\set ON_ERROR_STOP on
begin;

-- La sesión de un puesto, con su rol: lo que él no puede hacer, aquí tampoco entra.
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

do $$
declare
  v_diseno uuid := (select id from public.usuarios where correo = 'diseno.local@metalwork.test');
  v_rrhh   uuid := (select id from public.usuarios where correo = 'rrhh.local@metalwork.test');
  v_mtz    uuid := (select id from public.areas where codigo = 'MTZ');
  v_prd    uuid := (select id from public.areas where codigo = 'PRD');
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_p1 uuid := gen_random_uuid(); v_r1 uuid := gen_random_uuid();
  v_p2 uuid := gen_random_uuid(); v_r2 uuid := gen_random_uuid();
  v_d1 uuid := gen_random_uuid(); v_d2 uuid := gen_random_uuid(); v_env uuid := gen_random_uuid();
  v_mat uuid[];
  v_orden uuid;
  v_cliente uuid := (select id from public.clientes order by creado_en, id limit 1);
  v_plantilla record;
  v_ficha  jsonb;
  v_codigo text;
  v_numero text;
  v_cot    uuid;
  v_ruta   text;
  v_n      integer;
begin
  if v_diseno is null or v_rrhh is null then
    raise exception 'Faltan las cuentas diseno.local o rrhh.local: corre antes preparar.sh.';
  end if;
  if exists (select 1 from public.codigo_planos where codigo_interno = 'SR-101') then
    raise notice 'SR-101 ya tiene planos: no se siembra otra vez.';
    return;
  end if;

  if exists (select 1 from public.unidades where codigo_interno in ('SR-101', 'SR-102', 'SR-103')) then
    raise exception 'Esta base ya tiene la unidad SR-101, SR-102 o SR-103 sin los planos de la siembra: rehaz el banco (preparar.sh).';
  end if;

  -- Las tres unidades, cada una con su OT emitida en el sistema.
  select p.id, p.tipo_carroceria_id, p.tipo_unidad into v_plantilla
    from public.plantillas_ficha p join public.tipos_carroceria t on t.id = p.tipo_carroceria_id
   where p.activa and p.predeterminada and t.activo and p.tipo_unidad is not null
   order by (select count(*) from public.plantilla_ficha_lineas l where l.plantilla_id = p.id), p.nombre limit 1;
  if v_plantilla.id is null or v_cliente is null then
    raise exception 'Falta un cliente o una plantilla de ficha predeterminada: corre antes preparar.sh.';
  end if;
  foreach v_codigo in array array['SR-101', 'SR-102', 'SR-103'] loop
    v_cot := gen_random_uuid();
    v_orden := gen_random_uuid();
    perform pg_temp.como('ventas');
    insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, moneda, monto_venta)
    values (v_cot, 'BANCO-' || v_codigo, v_cliente, v_plantilla.tipo_carroceria_id, 'cotizacion.pdf',
            'cot/' || v_cot || '/cotizacion.pdf', 'application/pdf', 'PEN', 47200);
    perform public.confirmar_igv_cotizacion(v_cot, true);
    reset role;
    perform pg_temp.archivo('cotizaciones-pdf', 'cot/' || v_cot || '/cotizacion.pdf', 'ventas');

    perform pg_temp.como('gerencia');
    update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'Gerencia no pudo aprobar la cotización de %', v_codigo; end if;
    reset role;

    v_ruta := pg_temp.archivo('adjuntos-ot', 'ot/' || v_orden || '/' || gen_random_uuid() || '.pdf', 'administracion');
    perform pg_temp.como('administracion');
    v_numero := public.numero_de_la_proxima_ot();
    v_ficha := public.ficha_de_la_plantilla_para_la_ot(v_plantilla.id);
    perform public.crear_ot_de_cotizacion_en_el_sistema(
      v_cot, v_orden, v_numero, v_codigo, v_plantilla.tipo_unidad, v_hoy + 30,
      v_ruta, 'OT ' || v_numero || '.pdf', 80000, '', '', null,
      v_plantilla.id, v_ficha -> 'lineas', v_ficha -> 'accesorios');
    reset role;
  end loop;

  -- Las etapas las reparte Recursos Humanos (migración 20261201300000): el par
  -- de cada juego, con su fecha comprometida. Diseño solo las consulta.
  perform set_config('request.jwt.claim.sub', v_rrhh::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_rrhh, 'role', 'authenticated')::text, true);
  perform public.par_de_etapas_codigo('SR-101', 'Chasis y piso');
  perform public.par_de_etapas_codigo('SR-102', 'Chasis y piso');
  update public.codigo_etapas set inicio_plan = v_hoy - 3, fin_plan = v_hoy + 4
   where codigo_interno = 'SR-101' and area_id = v_mtz;
  update public.codigo_etapas set inicio_plan = v_hoy + 5, fin_plan = v_hoy + 12
   where codigo_interno = 'SR-101' and area_id = v_prd;
  update public.codigo_etapas set inicio_plan = v_hoy - 2, fin_plan = v_hoy + 6
   where codigo_interno = 'SR-102' and area_id = v_mtz;
  update public.codigo_etapas set inicio_plan = v_hoy + 3, fin_plan = v_hoy + 10
   where codigo_interno = 'SR-102' and area_id = v_prd;

  perform set_config('request.jwt.claim.sub', v_diseno::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_diseno, 'role', 'authenticated')::text, true);

  -- Los planos de SR-101: lo que hace Storage al subir, y la función de Diseño.
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
    ('planos-codigo', v_p1 || '/' || v_r1 || '.pdf', v_diseno, v_diseno::text, '{"mimetype":"application/pdf","size":81234}'),
    ('planos-codigo', v_p2 || '/' || v_r2 || '.pdf', v_diseno, v_diseno::text, '{"mimetype":"application/pdf","size":64000}');
  perform public.registrar_plano_codigo(v_p1, v_r1, 'SR-101', 'P-01', 'Habilitado de largueros y travesaños', v_mtz, null, 'SR-101 P-01 habilitado.pdf', 40);
  perform public.registrar_plano_codigo(v_p2, v_r2, 'SR-101', 'P-02', 'Ensamble de piso y cajón', v_prd, null, 'SR-101 P-02 ensamble.pdf', 35);

  -- La lista de materiales: dos líneas del catálogo.
  select array_agg(id) into v_mat from (select id from public.materiales where activo order by codigo limit 2) m;
  perform public.guardar_material_codigo(null, 'SR-101', v_mat[1], 24, v_p1, null);
  perform public.guardar_material_codigo(null, 'SR-101', v_mat[2], 6, null, null);

  -- Un envío de dos DXF para el corte.
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
    ('dxf-codigo', v_d1 || '.dxf', v_diseno, v_diseno::text, '{"mimetype":"application/dxf","size":512000}'),
    ('dxf-codigo', v_d2 || '.zip', v_diseno, v_diseno::text, '{"mimetype":"application/zip","size":2048000}');
  perform public.registrar_dxf_codigo(v_d1, 'SR-101', 'Corte de planchas del chasis', 'largueros.dxf', v_env);
  perform public.registrar_dxf_codigo(v_d2, 'SR-101', 'Corte de planchas del chasis', 'travesanos.zip', v_env);

  -- La ficha técnica de la unidad, adjunta a la OT de SR-101: sus dos partes
  -- (migración 20261203200000), las medidas generales y las vistas.
  select o.id into v_orden from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where u.codigo_interno = 'SR-101' limit 1;
  insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
    ('adjuntos-ot', 'ot/' || v_orden || '/ficha-sr-101.pdf', v_diseno, v_diseno::text, '{"mimetype":"application/pdf","size":120000}'),
    ('adjuntos-ot', 'ot/' || v_orden || '/ficha-sr-101-vistas.pdf', v_diseno, v_diseno::text, '{"mimetype":"application/pdf","size":98000}');
  insert into public.ot_adjuntos (orden_id, tipo, parte, nombre_archivo, ruta_storage, subido_por)
  values (v_orden, 'FICHA_VEHICULO', 'MEDIDAS', 'Ficha técnica Volvo FH.pdf', 'ot/' || v_orden || '/ficha-sr-101.pdf', v_diseno),
         (v_orden, 'FICHA_VEHICULO', 'VISTAS', 'Vistas de la unidad.pdf', 'ot/' || v_orden || '/ficha-sr-101-vistas.pdf', v_diseno);

end $$;

commit;
