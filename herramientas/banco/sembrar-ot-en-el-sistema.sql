-- Siembra del banco: dos OT emitidas en el sistema, con su ficha técnica y sus
-- accesorios, que la demostración no trae (las suyas son del papel). La aplica el
-- recorrido que las necesite, una vez por base: `probar-cambio-de-accesorios.mjs`,
-- `probar-corregir-ficha-de-la-ot.mjs`, `probar-cotizacion-aprobada-en-la-ot.mjs`
-- y `probar-cotizacion-por-codigo.mjs`.
--
-- Cada paso con la sesión de su puesto y el rol `authenticated`: Ventas sube la
-- cotización, Gerencia la aprueba y Administración emite la OT con el número que
-- sigue y la ficha de una plantilla de su carrocería, con seis accesorios o más.
--
--   · «BANCO_SISTEMA_26/71»: con el taller empezado, porque Supervisión de
--     Maestranza reportó un avance de 20 %.
--   · «BANCO_SISTEMA_26/72», la última emitida: aprobada y sin nada del taller.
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
  v_codigos constant text[] := array['BANCO_SISTEMA_26/71', 'BANCO_SISTEMA_26/72'];
  v_cliente uuid := (select id from public.clientes order by creado_en, id limit 1);
  v_plantilla record;
  v_ficha   jsonb;
  v_codigo  text;
  v_numero  text;
  v_cot     uuid;
  v_ot      uuid;
  v_ruta    text;
  v_n       integer;
  v_trabajador uuid := (select t.id from public.trabajadores t join public.areas a on a.id = t.area_id
                         where t.activo and a.codigo = 'MTZ' order by t.id limit 1);
begin
  if exists (select 1 from public.unidades where codigo_interno = any (v_codigos)) then
    raise exception 'Las OT de sembrar-ot-en-el-sistema.sql ya están en esta base';
  end if;
  select p.id, p.tipo_carroceria_id, p.tipo_unidad into v_plantilla
    from public.plantillas_ficha p join public.tipos_carroceria t on t.id = p.tipo_carroceria_id
   where p.activa and p.predeterminada and t.activo and p.tipo_unidad is not null
     and (select count(*) from public.plantilla_ficha_accesorios a where a.plantilla_id = p.id) >= 6
   order by (select count(*) from public.plantilla_ficha_lineas l where l.plantilla_id = p.id), p.nombre limit 1;
  if v_plantilla.id is null or v_cliente is null or v_trabajador is null then
    raise exception 'Falta un cliente, un trabajador de Maestranza o una plantilla de ficha con seis accesorios: corre preparar.sh';
  end if;

  foreach v_codigo in array v_codigos loop
    v_cot := gen_random_uuid();
    v_ot := gen_random_uuid();

    perform pg_temp.como('ventas');
    insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, moneda, monto_venta)
    values (v_cot, 'BANCO-SIS-' || right(v_codigo, 2), v_cliente, v_plantilla.tipo_carroceria_id, 'cotizacion.pdf',
            'cot/' || v_cot || '/cotizacion.pdf', 'application/pdf', 'PEN', 47200);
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
    v_numero := public.numero_de_la_proxima_ot();
    v_ficha := public.ficha_de_la_plantilla_para_la_ot(v_plantilla.id);
    perform public.crear_ot_de_cotizacion_en_el_sistema(
      v_cot, v_ot, v_numero, v_codigo, v_plantilla.tipo_unidad, v_hoy + 30,
      v_ruta, 'OT ' || v_numero || '.pdf', 80000, '', '', null,
      v_plantilla.id, v_ficha -> 'lineas', v_ficha -> 'accesorios');
    reset role;
  end loop;

  -- El taller empieza la primera: desde aquí su ficha ya no se corrige.
  perform pg_temp.como('sup.mtz');
  perform public.registrar_reporte_diario(
    gen_random_uuid(), v_hoy, v_codigos[1], 'Trabajo del banco', 'Taller',
    jsonb_build_array(jsonb_build_object('descripcion', 'Habilitado del bastidor', 'avance', 20,
      'personal', jsonb_build_array(jsonb_build_object('trabajador_id', v_trabajador, 'horas', 1)))),
    null, null);
  reset role;
end $siembra$;

commit;
