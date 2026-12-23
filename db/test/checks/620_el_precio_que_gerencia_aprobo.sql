-- El precio que Gerencia aprobó (migración 20270102100000): el de una corrección
-- por revisar o rechazada no entra al margen, al presupuesto, al cierre ni a
-- Facturación.
--
--   1. Con la cotización aprobada, el código, la OT y Facturación dicen lo mismo.
--   2. Ventas la corrige (otro total, otras unidades, otra moneda, otra
--      carrocería, sin IGV) y Gerencia todavía no la revisa: nada se mueve.
--   3. Gerencia la rechaza: nada se mueve, y la fecha de aprobación no pasa a ser
--      la del rechazo.
--   4. Gerencia cierra el costeo con la corrección rechazada: congela el precio
--      aprobado.
--   5. Aprobada la siguiente corrección, vale esa.
--   6. Si el IGV de la versión aprobada quedó sin confirmar, abrir una corrección
--      no le cambia el total a Facturación y el margen sigue vacío, como antes.
--      Lo que Ventas confirma en ese rato es de su corrección; lo que contesta
--      Gerencia o Administración, del precio aprobado, y ninguno pisa al otro.
--   7. `cotizacion_lo_aprobado`: nada si nunca se aprobó o está anulada, y nadie
--      la llama de afuera.
--
-- Cada paso con la cuenta del puesto —nunca ADMIN— y `set local role
-- authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000620', 'PRUEBAS 620 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA620', 'Taller prueba 620') on conflict (codigo) do nothing;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['VENDEDOR', 'GERENTE', 'ADMINISTRACION', 'CONTABILIDAD', 'TESORERIA'] loop
    v_id := test.crear_usuario(initcap(v), 'Check 620', lower(v) || '.620@prueba.local', v, (select id from public.sedes where codigo = 'QA620'));
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  foreach v in array array['cot', 'cot_nueva', 'ot1', 'ot2'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  perform set_config('prueba.carroceria', (select id from public.tipos_carroceria where activo order by orden_secuencia, id limit 1)::text, true);
  perform set_config('prueba.otra_carroceria', (select id from public.tipos_carroceria where activo order by orden_secuencia, id offset 1 limit 1)::text, true);
  perform set_config('prueba.caja', test.crear_caja('PEN')::text, true);
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000620', 'QA CLIENTE 620 S.A.C.') returning id::text into v;
  perform set_config('prueba.cliente', v, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.cargar(p_ot text, p_codigo text, p_numero text) returns uuid language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', 'ot/' || current_setting('prueba.' || p_ot) || '/orden.pdf', current_setting('prueba.administracion'),
          '{"mimetype": "application/pdf", "size": 100}');
  return public.cargar_codigo_y_ot_de_cotizacion(
    pg_temp.id('cot'), pg_temp.id(p_ot), p_codigo, p_numero, 'SEMIRREMOLQUE',
    current_setting('prueba.hoy')::date + 30, 'ot/' || current_setting('prueba.' || p_ot) || '/orden.pdf', 'orden.pdf', 100);
end $$;
-- Todo lo que sale del precio para Gerencia, en un solo texto: el código, su
-- margen y su presupuesto; lo mismo de la OT; y lo que dice la pestaña
-- «Cotización aprobada».
create or replace function pg_temp.lo_de_gerencia() returns jsonb language sql as $$
  select jsonb_build_object(
    'codigo', (select jsonb_build_array(k.moneda_venta, k.precio_venta_pen, k.precio_neto_pen, k.margen_pct, k.presupuesto_pen, k.semaforo, k.cotizaciones, k.venta_sin_igv_confirmado)
                 from public.codigos_internos_costo('QA620_A_27/01') k),
    'ot', (select jsonb_build_array(m.moneda_venta, m.precio_venta, m.incluye_igv, m.precio_neto_pen) from public.margen_ot(pg_temp.id('ot1')) m),
    'presupuesto_ot', (select p.presupuesto_pen from public.presupuesto_ot(pg_temp.id('ot1')) p),
    'aprobada', (select jsonb_build_array(a.monto_venta, a.version) from public.cotizacion_aprobada_de_la_ot(pg_temp.id('ot1')) a),
    'recorrido', (select jsonb_build_array(r.cotizacion_unidad, r.cotizacion_unidades) from public.codigo_interno_recorrido('QA620_A_27/01') r));
$$;
-- Lo que lee Contabilidad de la cotización: la bandeja, cada unidad y lo vendido
-- del primer código. Sin `en_correccion`, que sí tiene que cambiar.
create or replace function pg_temp.lo_de_contabilidad() returns jsonb language sql as $$
  select jsonb_build_object(
    'bandeja', (select jsonb_build_array(b.moneda, b.monto_venta, b.incluye_igv, b.aprobada_en, b.carroceria, b.archivo_ruta)
                  from public.cotizaciones_para_facturar() b where b.cotizacion_id = pg_temp.id('cot')),
    'unidades', (select jsonb_agg(jsonb_build_array(u.unidades, u.numero_de_unidad, u.codigo_interno, u.parte) order by u.numero_de_unidad)
                   from public.facturacion_por_unidad(array[pg_temp.id('cot')]) u),
    'vendido', (select jsonb_build_array(v.moneda, v.monto_venta, v.incluye_igv) from public.codigo_interno_lo_vendido('QA620_A_27/01') v));
$$;
create or replace function pg_temp.en_correccion() returns boolean language sql as $$
  select b.en_correccion from public.cotizaciones_para_facturar() b where b.cotizacion_id = pg_temp.id('cot');
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ============================================ 1. Aprobada: 236 000 con IGV en dos unidades
do $$
declare g jsonb; c jsonb;
begin
  perform pg_temp.como('vendedor');
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (pg_temp.id('cot'), 'QA-620', pg_temp.id('cliente'), pg_temp.id('carroceria'), 'v1.pdf', 'cot/' || pg_temp.id('cot') || '/v1.pdf',
          'application/pdf', 120, pg_temp.id('vendedor'), 236000, 'PEN', 2),
         (pg_temp.id('cot_nueva'), 'QA-620-N', pg_temp.id('cliente'), pg_temp.id('carroceria'), 'v1.pdf', 'cot/' || pg_temp.id('cot_nueva') || '/v1.pdf',
          'application/pdf', 120, pg_temp.id('vendedor'), 5000, 'PEN', 1);
  perform public.confirmar_igv_cotizacion(pg_temp.id('cot'), true);
  reset role;
  perform test.afirmar(not exists (select 1 from public.cotizacion_lo_aprobado(pg_temp.id('cot'))),
    'mientras nadie la aprueba, de la cotización no hay nada aprobado');

  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform pg_temp.cargar('ot1', 'QA620_A_27/01', '62001-2027');
  perform pg_temp.cargar('ot2', 'QA620_B_27/02', '62002-2027');
  reset role;
  -- Un costo para que haya margen: Tesorería paga 20 000 de caja con el código.
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_movimiento_caja(gen_random_uuid(), pg_temp.id('caja'), current_setting('prueba.hoy')::date,
                                           'EGRESO', 20000, 'Flete de la unidad A', 'QA620_A_27/01', null, null);
  reset role;
  -- La aprobó hace una semana: la fecha del rechazo de hoy no se confunde con esa.
  set local session_replication_role = replica;
  update public.cotizaciones_pdf set revisado_en = now() - interval '7 days' where id = pg_temp.id('cot');
  set local session_replication_role = origin;

  perform pg_temp.como('gerente');
  set local role authenticated;
  g := pg_temp.lo_de_gerencia();
  reset role;
  -- 118 000 por unidad con IGV son 100 000 sin IGV; menos 20 000, 80 %. El presupuesto, 100 000 ÷ 1.15.
  perform test.afirmar(g->'codigo' = '["PEN", 118000.00, 100000.00, 80.0, 86956.52, "EN_RANGO", 1, 0]'::jsonb,
    'el código, con su parte de lo aprobado: ' || (g->>'codigo'));
  perform test.afirmar(g->'ot' = '["PEN", 118000.00, true, 100000.00]'::jsonb and (g->>'presupuesto_ot')::numeric = 86956.52,
    'la OT, lo mismo: ' || (g->>'ot') || ' · ' || (g->>'presupuesto_ot'));
  perform test.afirmar(g->'recorrido' = '[1, 2]'::jsonb, '«De la cotización al cobro» dice unidad 1 de 2: ' || (g->>'recorrido'));
  perform set_config('prueba.gerencia_antes', g::text, true);

  perform pg_temp.como('contabilidad');
  set local role authenticated;
  c := pg_temp.lo_de_contabilidad();
  perform test.afirmar(not pg_temp.en_correccion(), 'aprobada, no está en corrección');
  reset role;
  perform test.afirmar(c->'bandeja'->1 = '236000.00'::jsonb and c->'vendido' = '["PEN", 118000.00, true]'::jsonb
      and c->'unidades' = '[[2, 1, "QA620_A_27/01", 118000.00], [2, 2, "QA620_B_27/02", 118000.00]]'::jsonb,
    'Facturación: 236 000 en dos unidades de 118 000: ' || c::text);
  perform set_config('prueba.contabilidad_antes', c::text, true);
end $$;

-- ============================================ 2. En corrección: vale lo que Gerencia aprobó
do $$
declare v integer; x jsonb;
begin
  perform pg_temp.como('vendedor');
  set local role authenticated;
  update public.cotizaciones_pdf
     set monto_venta = 11800, moneda = 'USD', cantidad_unidades = 3, tipo_carroceria_id = pg_temp.id('otra_carroceria'),
         motivo_correccion = 'El cliente pide descuento', ruta_storage = 'cot/' || id || '/v2.pdf', nombre_archivo = 'v2.pdf', estado = 'POR_REVISAR'
   where id = pg_temp.id('cot');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Ventas sube la corrección');
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  x := pg_temp.lo_de_gerencia();
  perform test.afirmar(x = current_setting('prueba.gerencia_antes')::jsonb,
    'por revisar y sin IGV confirmado, el margen y el presupuesto no se mueven ni se vacían: ' || x::text);
  reset role;

  -- Ventas confirma que la corrección va sin IGV: es de la versión 2, no de la aprobada.
  perform pg_temp.como('vendedor');
  set local role authenticated;
  perform public.confirmar_igv_cotizacion(pg_temp.id('cot'), false);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  x := pg_temp.lo_de_gerencia();
  perform test.afirmar(x = current_setting('prueba.gerencia_antes')::jsonb,
    'con el IGV de la corrección confirmado, tampoco: ' || x::text);
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  x := pg_temp.lo_de_contabilidad();
  perform test.afirmar(x = current_setting('prueba.contabilidad_antes')::jsonb,
    'Facturación sigue con lo aprobado (precio, moneda, IGV, unidades, carrocería, PDF y fecha): ' || x::text);
  perform test.afirmar(pg_temp.en_correccion(), 'y avisa que está en corrección');
  reset role;
  -- Administración ve en la OT lo mismo que Gerencia.
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.afirmar((select m.precio_neto_pen from public.margen_ot(pg_temp.id('ot1')) m) = 100000, 'Administración lee el mismo margen');
  reset role;
end $$;

-- ============================================ 3. Rechazada: sigue lo aprobado, con su fecha
do $$
declare v integer; x jsonb;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'No va el descuento' where id = pg_temp.id('cot');
  get diagnostics v = row_count;
  perform test.afirmar(v = 1, 'Gerencia rechaza la corrección');
  x := pg_temp.lo_de_gerencia();
  perform test.afirmar(x = current_setting('prueba.gerencia_antes')::jsonb, 'rechazada, el margen sigue con lo aprobado: ' || x::text);
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  x := pg_temp.lo_de_contabilidad();
  perform test.afirmar(x = current_setting('prueba.contabilidad_antes')::jsonb,
    'y Facturación también, con la fecha en que se aprobó y no la del rechazo: ' || x::text);
  perform test.afirmar(pg_temp.en_correccion(), 'sigue marcada en corrección: no se factura');
  reset role;
end $$;

-- ============================================ 4. El cierre congela lo aprobado
savepoint antes_del_cierre;
do $$
declare z record;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.cerrar_costeo_codigo('QA620_A_27/01', 'Entregada al cliente el lunes con su acta');
  reset role;
  select * into z from public.codigo_interno_cierres where codigo = 'QA620_A_27/01' and reabierto_en is null;
  perform test.afirmar(z.precio_neto_pen = 100000 and z.costo_pen = 20000 and z.margen_pct = 80.0,
    format('el cierre guarda el precio aprobado, no el rechazado: %s · %s %%', z.precio_neto_pen, z.margen_pct));
end $$;
rollback to savepoint antes_del_cierre;

-- ============================================ 5. Aprobada la siguiente corrección, vale esa
do $$
declare g jsonb; c jsonb;
begin
  perform pg_temp.como('vendedor');
  set local role authenticated;
  update public.cotizaciones_pdf
     set monto_venta = 200000, moneda = 'PEN', cantidad_unidades = 2, motivo_correccion = 'Queda en otro precio',
         ruta_storage = 'cot/' || id || '/v3.pdf', nombre_archivo = 'v3.pdf', estado = 'POR_REVISAR'
   where id = pg_temp.id('cot');
  perform public.confirmar_igv_cotizacion(pg_temp.id('cot'), false);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  -- Entre la versión 1, aprobada, y la 3 hay una rechazada: vale la 1.
  perform test.afirmar(pg_temp.lo_de_gerencia() = current_setting('prueba.gerencia_antes')::jsonb,
    'con otra corrección encima de la rechazada, sigue la última que se aprobó');
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot');
  g := pg_temp.lo_de_gerencia();
  reset role;
  perform test.afirmar(g->'ot' = '["PEN", 100000.00, false, 100000.00]'::jsonb and g->'aprobada' = '[200000.00, 3]'::jsonb
      and g->'codigo'->1 = '100000.00'::jsonb,
    'aprobada la versión 3, la OT y el código llevan su parte de esa: ' || g::text);
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  c := pg_temp.lo_de_contabilidad();
  reset role;
  -- 200 000 sin IGV son 236 000 con IGV: 118 000 por unidad.
  perform test.afirmar(c->'bandeja'->1 = '200000.00'::jsonb and c->'vendido' = '["PEN", 118000.00, true]'::jsonb
      and c->'bandeja'->>5 like '%/v3.pdf',
    'y Facturación también: ' || c::text);
end $$;

-- ============================================ 6. El IGV de la aprobada, sin confirmar
savepoint sin_confirmar;
do $$
declare antes jsonb; x jsonb; m record;
begin
  -- La versión 3 va sin IGV y confirmada. Ventas sube la 4, no se llega a anotar
  -- su IGV, y Gerencia la aprueba.
  perform pg_temp.como('vendedor');
  set local role authenticated;
  update public.cotizaciones_pdf
     set monto_venta = 300000, motivo_correccion = 'Sube el precio', ruta_storage = 'cot/' || id || '/v4.pdf', nombre_archivo = 'v4.pdf', estado = 'POR_REVISAR'
   where id = pg_temp.id('cot');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  antes := pg_temp.lo_de_contabilidad();
  reset role;
  -- 300 000 sin IGV, por el último confirmado, son 354 000: 177 000 por unidad.
  perform test.afirmar(antes->'vendido' = '["PEN", 177000.00, true]'::jsonb and antes->'unidades'->0->3 = '177000.00'::jsonb,
    'aprobada sin confirmar su IGV, Facturación usa el último confirmado: ' || antes::text);

  -- Se abre la versión 5, que sí trae su IGV confirmado, y es otro.
  perform pg_temp.como('vendedor');
  set local role authenticated;
  update public.cotizaciones_pdf
     set monto_venta = 99000, motivo_correccion = 'Baja el precio', ruta_storage = 'cot/' || id || '/v5.pdf', nombre_archivo = 'v5.pdf', estado = 'POR_REVISAR'
   where id = pg_temp.id('cot');
  perform public.confirmar_igv_cotizacion(pg_temp.id('cot'), true);
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  x := pg_temp.lo_de_contabilidad();
  reset role;
  perform test.afirmar(x = antes, 'y abrir una corrección no le cambia el total ni el IGV: ' || x::text);
  perform pg_temp.como('gerente');
  set local role authenticated;
  select * into m from public.margen_ot(pg_temp.id('ot1'));
  perform test.afirmar(m.precio_venta = 150000 and m.incluye_igv is null and m.precio_neto_pen is null and m.margen_pct is null,
    'el margen no toma el IGV de otra versión: sale vacío hasta que se confirme el suyo');

  -- El expediente se lo pregunta a Gerencia: contesta por el precio aprobado, y la
  -- corrección de Ventas se queda con lo que Ventas dijo.
  perform public.confirmar_igv_cotizacion(pg_temp.id('cot'), false);
  select * into m from public.margen_ot(pg_temp.id('ot1'));
  perform test.afirmar(m.incluye_igv = false and m.precio_neto_pen = 150000 and m.margen_pct is not null,
    'Gerencia confirma el IGV del precio aprobado y el margen sale: ' || coalesce(m.precio_neto_pen::text, 'vacío'));
  perform public.confirmar_igv_cotizacion(pg_temp.id('cot'), false);
  reset role;
  perform test.afirmar((select i.incluye_igv and i.version = 5 from public.cotizaciones_pdf_igv i where i.cotizacion_id = pg_temp.id('cot')),
    'el de la corrección sigue siendo el que dijo Ventas');
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.confirmar_igv_cotizacion(%L, true)', pg_temp.id('cot')),
    'el precio aprobado que ya tiene su IGV no se cambia desde otra pantalla', 'ya está confirmado como «sin IGV»');
  reset role;
  perform pg_temp.como('contabilidad');
  set local role authenticated;
  x := pg_temp.lo_de_contabilidad();
  reset role;
  perform test.afirmar(x = antes, 'a Facturación tampoco se le mueve nada: ' || x::text);

  -- Aprobada la corrección, vale lo suyo: 99 000 con IGV en dos unidades.
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cot');
  select * into m from public.margen_ot(pg_temp.id('ot1'));
  perform test.afirmar(m.precio_venta = 49500 and m.incluye_igv and m.precio_neto_pen = 41949.15,
    'al aprobarla, el margen usa el IGV que Ventas confirmó: ' || coalesce(m.precio_neto_pen::text, 'vacío'));
  reset role;
end $$;
rollback to savepoint sin_confirmar;

-- ============================================ 7. La función de lo aprobado
do $$
declare a record;
begin
  -- Archivada antes de guardar las unidades (20261223100000), toma las de la fila.
  perform pg_temp.como('vendedor');
  set local role authenticated;
  update public.cotizaciones_pdf
     set monto_venta = 1000, motivo_correccion = 'Otra corrección más', ruta_storage = 'cot/' || id || '/v4.pdf', nombre_archivo = 'v4.pdf', estado = 'POR_REVISAR'
   where id = pg_temp.id('cot');
  reset role;
  set local session_replication_role = replica;
  update public.cotizaciones_pdf_versiones set cantidad_unidades = null where cotizacion_id = pg_temp.id('cot') and version = 3;
  set local session_replication_role = origin;
  select * into a from public.cotizacion_lo_aprobado(pg_temp.id('cot'));
  perform test.afirmar(a.monto = 200000 and a.moneda = 'PEN' and a.incluye_igv = false and a.unidades = 2 and a.aprobada_en is not null,
    'la última versión aprobada, no la primera ni la que está por revisar: ' || a::text);

  -- La que Gerencia rechazó de entrada no tiene nada aprobado.
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'RECHAZADA', observacion = 'El precio no va' where id = pg_temp.id('cot_nueva');
  reset role;
  perform test.afirmar(not exists (select 1 from public.cotizacion_lo_aprobado(pg_temp.id('cot_nueva'))), 'la que nunca se aprobó no da nada');

  -- Anulada, tampoco (se arma como dueño: una cotización con OT no se anula por la pantalla).
  set local session_replication_role = replica;
  update public.cotizaciones_pdf set estado = 'ANULADA', motivo_anulacion = 'Prueba del check', anulado_por = pg_temp.id('gerente'), anulado_en = now()
   where id = pg_temp.id('cot');
  set local session_replication_role = origin;
  perform test.afirmar(not exists (select 1 from public.cotizacion_lo_aprobado(pg_temp.id('cot'))), 'la anulada no da nada');
  perform test.afirmar(not exists (select 1 from public.cotizacion_lo_aprobado(null)), 'ni una OT sin cotización');

  perform test.afirmar(not has_function_privilege('authenticated', 'public.cotizacion_lo_aprobado(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.cotizacion_lo_aprobado(uuid)', 'execute'),
    'el precio aprobado no se pide de afuera: lo leen solo las funciones que exigen su permiso');
end $$;

rollback;
