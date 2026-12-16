-- La OT se crea en el sistema desde la cotización aprobada (migración
-- 20261217100000; plan de las OT en el sistema, entrega 1; StudioGRCI,
-- 14/12/2026: «quiero hacer las OT en el sistema»). Cada paso con la cuenta del
-- puesto y `set local role authenticated`:
--   * Administración lee el número que sigue, las plantillas y su contenido;
--     Ventas no;
--   * crea la OT con el número de la serie, la ficha y los accesorios tal como
--     los ajustó; la OT nace aprobada, con su PDF, anotada como emitida en el
--     sistema, y Gerencia recibe el aviso;
--   * con un número que ya no es el siguiente se rechaza diciendo cuál sale
--     (40001), y no entra nada; la ficha vacía o una línea sin detalle, tampoco;
--   * el mismo envío otra vez dice que ya quedó la primera vez;
--   * Diseño y Supervisión leen la ficha y no la escriben; Ventas no la crea.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000570', 'PRUEBAS 570 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA570', 'Taller prueba 570') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA570' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente570@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas570@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina570@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Dino', 'Diseño', 'diseno570@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Supo', 'Supervisión', 'sup570@demo.pe', 'SUPERVISOR', :'sede_id') as sup_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000570', 'QA CLIENTE DE LA OT 570');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.oficina', :'oficina_id', true), set_config('prueba.diseno', :'diseno_id', true),
       set_config('prueba.sup', :'sup_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000570'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.cot', gen_random_uuid()::text, true),
       set_config('prueba.ot', gen_random_uuid()::text, true),
       set_config('prueba.ot_mala', gen_random_uuid()::text, true),
       set_config('prueba.plantilla', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

-- La plantilla de la carrocería, como la deja Diseño en Configuración.
insert into public.plantillas_ficha (id, tipo_carroceria_id, nombre, activa, predeterminada)
values (current_setting('prueba.plantilla')::uuid, current_setting('prueba.carroceria')::uuid, 'QA plantilla 570', true, false);
insert into public.plantilla_ficha_lineas (plantilla_id, seccion, orden_seccion, orden_linea, etiqueta, detalle) values
  (current_setting('prueba.plantilla')::uuid, 'DATOS GENERALES', 1, 1, 'Marca', 'METAL WORK'),
  (current_setting('prueba.plantilla')::uuid, 'DATOS GENERALES', 1, 2, null, 'Semirremolque tolva'),
  (current_setting('prueba.plantilla')::uuid, 'PINTURA', 2, 1, null, 'Arenado y dos capas epóxicas');
insert into public.plantilla_ficha_accesorios (plantilla_id, orden, cantidad, unidad, descripcion) values
  (current_setting('prueba.plantilla')::uuid, 1, 1, 'unid', 'Porta llantas'),
  (current_setting('prueba.plantilla')::uuid, 2, 2, 'juego', 'Escarpines');

create function pg_temp.subir(p_ot text) returns text language plpgsql as $$
declare v_ruta text := 'ot/' || p_ot || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

-- Ventas sube la cotización y Gerencia la aprueba.
do $$
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (current_setting('prueba.cot')::uuid, 'QA-570', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
          'cot.pdf', 'cot/' || current_setting('prueba.cot') || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1);
  reset role;
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot')::uuid;
  reset role;
end $$;

-- 1. Ventas no lee el número ni las plantillas, ni crea la OT --------------------
do $$
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  begin
    perform public.numero_de_la_proxima_ot();
    raise exception 'FALLA: Ventas leyó el número de la próxima OT';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.plantillas_de_ficha_para_la_ot();
    raise exception 'FALLA: Ventas leyó las plantillas de la ficha';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, gen_random_uuid(), '9999-2026', 'QA570 X',
      'SEMIRREMOLQUE', null, 'ot/x/x.pdf', 'x.pdf', 10, '', '', null, null, '[{"seccion":"A","detalle":"b"}]'::jsonb, '[]'::jsonb);
    raise exception 'FALLA: Ventas creó una OT';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice '  ok · Ventas no lee el número, no lee las plantillas y no crea la OT';
end $$;

-- 2. Administración la crea ----------------------------------------------------
do $$
declare
  v_num text; v_otro text; v_ficha jsonb; v_lineas jsonb; v_acc jsonb; v_ruta text; v_n int; v_avisos int;
  v_ot record; v_siguiente text;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  perform test.afirmar(v_num ~ '^\d{4,9}-\d{4}$', 'el número que sigue tiene la forma de la serie: ' || v_num);
  perform test.afirmar(exists (select 1 from public.plantillas_de_ficha_para_la_ot() where id = current_setting('prueba.plantilla')::uuid),
    'Administración ve la plantilla de la carrocería');
  v_ficha := public.ficha_de_la_plantilla_para_la_ot(current_setting('prueba.plantilla')::uuid);
  perform test.afirmar(jsonb_array_length(v_ficha->'lineas') = 3 and jsonb_array_length(v_ficha->'accesorios') = 2,
    'y su contenido: 3 líneas y 2 accesorios');

  -- Ajusta la ficha: corrige una línea y agrega otra; el segundo accesorio, fuera.
  v_lineas := jsonb_set(v_ficha->'lineas', '{1,detalle}', '"Semirremolque tolva 24 m3"') ||
              '[{"seccion":"pintura","etiqueta":null,"detalle":"Color a elección del cliente"}]'::jsonb;
  v_acc := jsonb_set(v_ficha->'accesorios', '{1,incluye}', 'false');

  -- Con un número que ya no es el siguiente: dice cuál sale y no entra nada.
  v_ruta := pg_temp.subir(current_setting('prueba.ot_mala'));
  v_otro := lpad((split_part(v_num, '-', 1)::int + 5)::text, 4, '0') || '-' || split_part(v_num, '-', 2);
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot_mala')::uuid,
      v_otro, 'QA570 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT.pdf', 2048, '', '', null,
      current_setting('prueba.plantilla')::uuid, v_lineas, v_acc);
    raise exception 'FALLA: entró una OT con un número que no es el siguiente';
  exception when serialization_failure then
    perform test.afirmar(sqlerrm like '%sale con el número ' || v_num || '%', 'el número viejo se rechaza diciendo cuál sale: ' || sqlerrm);
  end;
  -- La ficha vacía y la línea sin detalle, tampoco.
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot_mala')::uuid,
      v_num, 'QA570 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT.pdf', 2048, '', '', null, null, '[]'::jsonb, '[]'::jsonb);
    raise exception 'FALLA: entró una OT sin ficha técnica';
  exception when check_violation then null;
  end;
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot_mala')::uuid,
      v_num, 'QA570 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT.pdf', 2048, '', '', null, null,
      '[{"seccion":"PINTURA","detalle":"  "}]'::jsonb, '[]'::jsonb);
    raise exception 'FALLA: entró una OT con una línea sin detalle';
  exception when check_violation then null;
  end;
  -- Un accesorio con cantidad cero lo dice con su texto, no con el nombre de la regla de la tabla.
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot_mala')::uuid,
      v_num, 'QA570 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT.pdf', 2048, '', '', null, null,
      '[{"seccion":"PINTURA","detalle":"Base epóxica"}]'::jsonb, '[{"descripcion":"Gata","cantidad":"0","unidad":"unid","incluye":true}]'::jsonb);
    raise exception 'FALLA: entró una OT con un accesorio de cantidad cero';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%mayor que cero%', 'la cantidad cero se dice así: ' || sqlerrm);
  end;
  -- Tres decimales no entran: la columna guarda dos y redondear cambiaría lo escrito.
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot_mala')::uuid,
      v_num, 'QA570 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT.pdf', 2048, '', '', null, null,
      '[{"seccion":"PINTURA","detalle":"Base epóxica"}]'::jsonb, '[{"descripcion":"Cinta","cantidad":"1.234","unidad":"m","incluye":true}]'::jsonb);
    raise exception 'FALLA: entró una OT con un accesorio de tres decimales';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%dos decimales%', 'los tres decimales se dicen así: ' || sqlerrm);
  end;
  perform test.afirmar(not exists (select 1 from public.ordenes_trabajo where id = current_setting('prueba.ot_mala')::uuid),
    'ninguno de los rechazados dejó una OT');

  -- Ahora sí.
  v_ruta := pg_temp.subir(current_setting('prueba.ot'));
  perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot')::uuid,
    v_num, 'QA570 SR/1', 'SEMIRREMOLQUE', ((now() at time zone 'America/Lima')::date + 30), v_ruta, 'MW-OT-' || v_num || '.pdf', 2048,
    'Volvo', 'FMX', null, current_setting('prueba.plantilla')::uuid, v_lineas, v_acc);
  select o.numero, o.estado, o.cotizacion_pdf_id into v_ot from public.ordenes_trabajo o where o.id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_ot.numero = v_num and v_ot.estado = 'APROBADA', format('la OT %s nace aprobada (%s)', v_ot.numero, v_ot.estado));
  select count(*) into v_n from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_n = 4, 'la ficha quedó con sus 4 líneas: ' || v_n);
  perform test.afirmar(exists (select 1 from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid
                                 and detalle = 'Semirremolque tolva 24 m3'), 'con la línea corregida');
  perform test.afirmar((select count(distinct orden_seccion) from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid) = 2,
    'la línea agregada en «pintura» cae en PINTURA: dos secciones');
  perform test.afirmar((select count(*) from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid and not incluye_el_accesorio) = 1,
    'un accesorio en «No incluye»');
  perform test.afirmar(exists (select 1 from public.ot_adjuntos where orden_id = current_setting('prueba.ot')::uuid and tipo = 'ORDEN' and ruta_storage = v_ruta),
    'con su PDF anotado');
  perform test.afirmar(exists (select 1 from public.ot_emitidas_en_sistema where orden_id = current_setting('prueba.ot')::uuid),
    'anotada como emitida en el sistema');
  v_siguiente := public.numero_de_la_proxima_ot();
  perform test.afirmar(v_siguiente <> v_num, 'el número que sigue ya es otro: ' || v_siguiente);

  -- El mismo envío otra vez.
  begin
    perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot')::uuid,
      v_siguiente, 'QA570 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT.pdf', 2048, '', '', null, null, v_lineas, v_acc);
    raise exception 'FALLA: el mismo envío entró dos veces';
  exception when unique_violation then
    perform test.afirmar(sqlerrm like '%la primera vez que la enviaste%', 'el mismo envío dice que ya quedó: ' || sqlerrm);
  end;
  reset role;

  select count(*) into v_avisos from public.notificaciones
   where origen_id = current_setting('prueba.ot')::uuid and usuario_id = current_setting('prueba.gerente')::uuid
     and titulo = 'OT ' || v_num || ' emitida en el sistema';
  perform test.afirmar(v_avisos = 1, 'Gerencia recibe el aviso de la OT emitida: ' || v_avisos);
  raise notice '  ok · Administración crea la OT % con su ficha, sus accesorios y su PDF', v_num;
end $$;

-- 3. Diseño y Supervisión leen la ficha y no la escriben ------------------------
do $$
declare
  v_quien text; v_n int;
begin
  foreach v_quien in array array['diseno', 'sup'] loop
    perform test.como_usuario(current_setting('prueba.' || v_quien)::uuid);
    set local role authenticated;
    select count(*) into v_n from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid;
    perform test.afirmar(v_n = 4, v_quien || ' lee la ficha: ' || v_n);
    begin
      insert into public.ot_ficha_tecnica (orden_id, seccion, orden_seccion, orden_linea, detalle)
      values (current_setting('prueba.ot')::uuid, 'X', 9, 0, 'no');
      raise exception 'FALLA: % escribió en la ficha', v_quien;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.ot_ficha_tecnica set detalle = 'cambiado' where orden_id = current_setting('prueba.ot')::uuid;
      get diagnostics v_n = row_count;
      perform test.afirmar(v_n = 0, v_quien || ' no cambia la ficha');
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  raise notice '  ok · Diseño y Supervisión leen la ficha y no la escriben';
end $$;

rollback;
