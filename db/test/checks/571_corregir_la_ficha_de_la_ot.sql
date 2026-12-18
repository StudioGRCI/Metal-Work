-- La ficha de la OT emitida en el sistema se corrige mientras el taller no
-- empiece (migración 20261218100000; plan de las OT en el sistema, entrega 1,
-- parte 2: «Mientras la OT no avance, Administración puede corregir la ficha;
-- cada corrección queda en el historial y regenera el PDF con su número de
-- versión»). Cada paso con la cuenta del puesto y `set local role authenticated`:
--   * Ventas y Diseño no corrigen; Diseño sí lee la historia de la corrección;
--   * Administración corrige: la ficha y los accesorios cambian, la de antes
--     queda en la historia con su motivo, el PDF nuevo pasa a ser el que vale,
--     y Diseño, Producción y Gerencia reciben el aviso;
--   * el mismo envío otra vez dice que ya quedó; una versión vieja dice a cuál
--     pasó (40001); sin motivo, o con el PDF fuera de su OT, no entra nada;
--   * nadie escribe la historia directo;
--   * cuando el taller da visto bueno a un accesorio, la ficha ya no se corrige
--     y la base lo dice en palabras de la planta;
--   * la OT que se subió en PDF no pasa por aquí.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000571', 'PRUEBAS 571 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA571', 'Taller prueba 571') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA571' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente571@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas571@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina571@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Dino', 'Diseño', 'diseno571@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Ada', 'Admin', 'admin571@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Sara', 'Supervisora', 'sup571@demo.pe', 'SUPERVISOR', :'sede_id') as sup_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000571', 'QA CLIENTE DE LA OT 571');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.oficina', :'oficina_id', true), set_config('prueba.diseno', :'diseno_id', true),
       set_config('prueba.admin', :'admin_id', true), set_config('prueba.sup', :'sup_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000571'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.cot', gen_random_uuid()::text, true),
       set_config('prueba.ot', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

create function pg_temp.subir(p_ot text) returns text language plpgsql as $$
declare v_ruta text := 'ot/' || p_ot || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

-- Ventas sube la cotización, Gerencia la aprueba y Administración emite la OT.
do $$
declare v_num text; v_ruta text;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (current_setting('prueba.cot')::uuid, 'QA-571', current_setting('prueba.cliente')::uuid, current_setting('prueba.carroceria')::uuid,
          'cot.pdf', 'cot/' || current_setting('prueba.cot') || '/cot.pdf', 'application/pdf', 120, current_setting('prueba.ventas')::uuid, 9000, 'PEN', 1);
  reset role;
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = current_setting('prueba.cot')::uuid;
  reset role;
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := pg_temp.subir(current_setting('prueba.ot'));
  perform public.crear_ot_de_cotizacion_en_el_sistema(current_setting('prueba.cot')::uuid, current_setting('prueba.ot')::uuid,
    v_num, 'QA571 SR/1', 'SEMIRREMOLQUE', null, v_ruta, 'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"},{"seccion":"CHASIS","detalle":"Tolva de 3 mm"}]'::jsonb,
    '[{"descripcion":"Porta llantas","cantidad":"1","unidad":"unid","incluye":true}]'::jsonb);
  reset role;
  perform set_config('prueba.num', v_num, true);
  perform set_config('prueba.pdf1', v_ruta, true);
end $$;

-- 1. Ventas y Diseño no corrigen ------------------------------------------------
do $$
declare v_quien text; v_ruta text;
begin
  foreach v_quien in array array['ventas', 'diseno'] loop
    v_ruta := pg_temp.subir(current_setting('prueba.ot'));
    perform test.como_usuario(current_setting('prueba.' || v_quien)::uuid);
    set local role authenticated;
    begin
      perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, 'Intento sin permiso',
        '[{"seccion":"CHASIS","detalle":"Tolva de 4 mm"}]'::jsonb, '[]'::jsonb, v_ruta, 'x.pdf', 2048);
      raise exception 'FALLA: % corrigió la ficha', v_quien;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.ot_ficha_correcciones (orden_id, version, motivo, ficha_anterior, accesorios_anteriores, corregida_por)
      values (current_setting('prueba.ot')::uuid, 2, 'directo a la tabla', '[]', '[]', current_setting('prueba.' || v_quien)::uuid);
      raise exception 'FALLA: % escribió la historia directo', v_quien;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  raise notice '  ok · Ventas y Diseño no corrigen la ficha ni escriben su historia';
end $$;

-- 2. Administración corrige ------------------------------------------------------
do $$
declare
  v_ruta text; v_v smallint; v_n int; v_c record; v_avisos int;
  v_ficha constant jsonb := '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"},{"seccion":"CHASIS","detalle":"Tolva de 4 mm"},{"seccion":"PINTURA","detalle":"Dos capas epóxicas"}]';
  v_acc constant jsonb := '[{"descripcion":"Porta llantas","cantidad":"1","unidad":"unid","incluye":true},{"descripcion":"Escarpines","cantidad":"2","unidad":"juego","incluye":false}]';
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.afirmar(public.la_ot_avanzo(current_setting('prueba.ot')::uuid) is null, 'recién emitida, la ficha se corrige');

  -- Sin motivo, no.
  v_ruta := pg_temp.subir(current_setting('prueba.ot'));
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, ' ab ', v_ficha, v_acc, v_ruta, 'x.pdf', 2048);
    raise exception 'FALLA: entró una corrección sin motivo';
  exception when check_violation then
    perform test.afirmar(sqlerrm like 'Escribe por qué se corrige%', 'sin motivo lo dice: ' || sqlerrm);
  end;
  -- Con el PDF de otra OT, tampoco.
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, 'Tolva de 4 mm', v_ficha, v_acc,
      'ot/' || gen_random_uuid() || '/x.pdf', 'x.pdf', 2048);
    raise exception 'FALLA: entró una corrección con el PDF fuera de su OT';
  exception when check_violation then null;
  end;
  -- Una versión que no es la que sigue.
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 3::smallint, 'Tolva de 4 mm', v_ficha, v_acc, v_ruta, 'x.pdf', 2048);
    raise exception 'FALLA: entró la versión 3 sin la 2';
  exception when serialization_failure then null;
  end;

  -- Ahora sí.
  v_v := public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, 'El cliente pidió la tolva de 4 mm',
    v_ficha, v_acc, v_ruta, 'MW-OT-v2.pdf', 2048);
  perform test.afirmar(v_v = 2, 'quedó la versión 2: ' || v_v);
  select count(*) into v_n from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_n = 3, 'la ficha nueva tiene sus 3 líneas: ' || v_n);
  perform test.afirmar(exists (select 1 from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid and detalle = 'Tolva de 4 mm')
    and not exists (select 1 from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid and detalle = 'Tolva de 3 mm'),
    'la línea corregida reemplaza a la de antes');
  select count(*) into v_n from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_n = 2, 'los accesorios nuevos: ' || v_n);
  select c.* into v_c from public.ot_ficha_correcciones c where c.orden_id = current_setting('prueba.ot')::uuid and c.version = 2;
  perform test.afirmar(v_c.motivo = 'El cliente pidió la tolva de 4 mm' and v_c.corregida_por = current_setting('prueba.oficina')::uuid,
    'la historia guarda el motivo y quién');
  perform test.afirmar(v_c.ficha_anterior::text like '%Tolva de 3 mm%' and jsonb_array_length(v_c.accesorios_anteriores) = 1,
    'la historia guarda la ficha y los accesorios de antes');
  -- En la transacción del check las dos filas llevan el mismo `now()`: aquí se
  -- mira que estén las dos; cuál es la última lo da la hora en uso real.
  perform test.afirmar(exists (select 1 from public.ot_adjuntos a where a.orden_id = current_setting('prueba.ot')::uuid and a.tipo = 'ORDEN' and a.ruta_storage = v_ruta)
    and exists (select 1 from public.ot_adjuntos a where a.orden_id = current_setting('prueba.ot')::uuid and a.tipo = 'ORDEN' and a.ruta_storage = current_setting('prueba.pdf1')),
    'el PDF nuevo queda como de la OT y el de la versión 1 sigue en los archivos');
  perform test.afirmar(v_c.adjunto_id = (select a.id from public.ot_adjuntos a where a.ruta_storage = v_ruta), 'la corrección nombra su PDF');

  -- El mismo envío otra vez.
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, 'El cliente pidió la tolva de 4 mm',
      v_ficha, v_acc, v_ruta, 'MW-OT-v2.pdf', 2048);
    raise exception 'FALLA: el mismo envío entró dos veces';
  exception when unique_violation then
    perform test.afirmar(sqlerrm like '%la primera vez que la enviaste%', 'el mismo envío dice que ya quedó: ' || sqlerrm);
  end;
  -- La misma versión con otro contenido (otra pestaña): no es «la primera vez».
  perform test.afirmar(public.correccion_de_la_ficha_guardada(current_setting('prueba.ot')::uuid, 2::smallint,
    'El cliente pidió la tolva de 4 mm', v_ficha, v_acc) = 'misma', 'la pantalla reconoce el mismo envío');
  perform test.afirmar(public.correccion_de_la_ficha_guardada(current_setting('prueba.ot')::uuid, 2::smallint,
    'Otra cosa', v_ficha, v_acc) = 'otra', 'y distingue otro contenido');
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, 'Otra cosa', v_ficha, v_acc,
      pg_temp.subir(current_setting('prueba.ot')), 'x.pdf', 2048);
    raise exception 'FALLA: entró otra versión 2';
  exception when serialization_failure then
    perform test.afirmar(sqlerrm like '%ya la guardaste antes con otro contenido%', 'otro contenido no se da por guardado: ' || sqlerrm);
  end;
  -- Un PDF que no está en Storage no se anota.
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 3::smallint, 'Tolva de 5 mm', v_ficha, v_acc,
      'ot/' || current_setting('prueba.ot') || '/no-existe.pdf', 'x.pdf', 2048);
    raise exception 'FALLA: entró una versión con un PDF que no está en Storage';
  exception when check_violation then null;
  end;
  -- Los accesorios de la OT emitida no cambian por la ficha de taller.
  begin
    insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion)
    values (current_setting('prueba.ot')::uuid, 9, 1, 'unid', 'Agregado por la ficha de taller');
    raise exception 'FALLA: se agregó un accesorio fuera de la ficha';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%se cambian en la OT, con «Corregir la ficha»%', 'agregar por fuera lo dice: ' || sqlerrm);
  end;
  reset role;

  select count(*) into v_avisos from public.notificaciones
   where origen_id = current_setting('prueba.ot')::uuid and titulo = 'Ficha corregida: OT ' || current_setting('prueba.num')
     and ruta = '/ordenes/' || current_setting('prueba.ot') || '?version=2#ficha-tecnica'
     and usuario_id in (current_setting('prueba.gerente')::uuid, current_setting('prueba.diseno')::uuid, current_setting('prueba.sup')::uuid);
  perform test.afirmar(v_avisos = 3, 'Gerencia, Diseño y Supervisión reciben el aviso de la ficha corregida, con el enlace a la ficha: ' || v_avisos);
  perform test.afirmar(exists (select 1 from public.ot_bitacora where orden_id = current_setting('prueba.ot')::uuid
                                 and descripcion like 'Ficha corregida a la versión 2. Motivo: El cliente pidió la tolva de 4 mm%'),
    'la corrección queda en la historia de la OT');
  perform test.afirmar(not exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                     and titulo like 'Ficha corregida%' and usuario_id = current_setting('prueba.oficina')::uuid),
    'quien corrige no se avisa a sí misma');
  raise notice '  ok · Administración corrige la ficha a la versión 2 con su PDF, su historia y sus avisos';
end $$;

-- 3. Diseño lee la historia ----------------------------------------------------
do $$
declare v_n int;
begin
  perform test.como_usuario(current_setting('prueba.diseno')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.ot_ficha_correcciones where orden_id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_n = 1, 'Diseño ve la corrección: ' || v_n);
  reset role;
  raise notice '  ok · Diseño lee la historia de la ficha';
end $$;

-- 3b. Los PDF de cada versión se quedan ------------------------------------------
do $$
declare v_n int; v_id uuid;
begin
  perform test.como_usuario(current_setting('prueba.diseno')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.versiones_de_los_pdf_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_n = 2, 'la OT nombra el PDF de la versión 1 y el de la 2: ' || v_n);
  reset role;
  -- Ni con la sesión del administrador se quitan: los cuida un disparador.
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  foreach v_id in array array(select a.adjunto from public.versiones_de_los_pdf_de_la_ot(current_setting('prueba.ot')::uuid) a) loop
    begin
      delete from public.ot_adjuntos where id = v_id;
      raise exception 'FALLA: se quitó el PDF de una versión';
    exception when check_violation then
      perform test.afirmar(sqlerrm like 'El PDF de la versión % no se quita%', 'lo dice: ' || sqlerrm);
    end;
  end loop;
  raise notice '  ok · los PDF de cada versión se quedan';
end $$;

-- 4. Con el taller ya trabajando, no --------------------------------------------
-- Desde la migración 20261221100000 el primer registro del taller pasa la OT a
-- «En proceso», y la ficha deja de corregirse por eso («la OT ya está en
-- proceso»: check 581). Para mirar aquí cada motivo por separado, con la OT
-- todavía aprobada, el administrador vuelve la regla 7 de «Entre áreas» a
-- «Frena»: así queda la base cuando el estado no sale de lo registrado.
do $$
begin
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  perform public.cambiar_regla_entre_areas('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'FRENA', null,
    'Check 571: cada motivo se mira con la OT todavía aprobada.');
end $$;
do $$
declare v_ruta text; v_motivo text; v_n int;
begin
  -- El visto bueno de un accesorio sí pasa por la ficha de taller, con la
  -- cuenta de quien lo da: el disparador de los accesorios no lo frena.
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  update public.ot_accesorios set verificado = true, verificado_en = now()
   where id = (select id from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid order by orden limit 1);
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'el visto bueno de un accesorio de la OT emitida sí entra: ' || v_n);
  v_motivo := public.la_ot_avanzo(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_motivo like '%visto bueno a un accesorio%', 'la base dice por qué ya no: ' || coalesce(v_motivo, 'null'));
  v_ruta := pg_temp.subir(current_setting('prueba.ot'));
  begin
    perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 3::smallint, 'Otra corrección',
      '[{"seccion":"CHASIS","detalle":"Tolva de 5 mm"}]'::jsonb, '[]'::jsonb, v_ruta, 'x.pdf', 2048);
    raise exception 'FALLA: se corrigió la ficha con el taller trabajando';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%ya no se corrige: el taller ya dio visto bueno a un accesorio%', 'lo dice en palabras de la planta: ' || sqlerrm);
  end;
  reset role;
  raise notice '  ok · con el taller trabajando, la ficha ya no se corrige';
end $$;

-- 4b. El reporte diario del código también frena la corrección ----------------
do $$
declare v_codigo text; v_motivo text;
begin
  -- Se quita el visto bueno de antes para mirar solo el reporte.
  set local session_replication_role = replica;
  update public.ot_accesorios set verificado = false, verificado_en = null where orden_id = current_setting('prueba.ot')::uuid;
  select u.codigo_interno into v_codigo from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.id = current_setting('prueba.ot')::uuid;
  insert into public.reportes_diarios (fecha, codigo_interno, asunto, descripcion, registrado_por)
  values (current_date, v_codigo, 'Armado', 'Se empezó el armado', current_setting('prueba.oficina')::uuid);
  set local session_replication_role = origin;
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_motivo := public.la_ot_avanzo(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_motivo like 'el taller ya reportó avance del código%', 'con un reporte diario del código ya no: ' || coalesce(v_motivo, 'null'));
  reset role;
  raise notice '  ok · el reporte diario del código también frena la corrección';
end $$;

-- 4c. La etapa del código que empieza, aunque sea de antes -----------------------
do $$
declare v_codigo text; v_motivo text;
begin
  select public.normalizar_codigo_interno(u.codigo_interno) into v_codigo
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
   where o.id = current_setting('prueba.ot')::uuid;
  -- Solo la etapa: se anula el reporte de antes. La etapa se creó un mes antes
  -- de emitir la OT (el código ya era del cliente) y todavía no empieza.
  set local session_replication_role = replica;
  update public.reportes_diarios set anulado_en = now(), anulado_por = current_setting('prueba.admin')::uuid, motivo_anulacion = 'Solo para mirar la etapa'
   where public.normalizar_codigo_interno(codigo_interno) = v_codigo;
  insert into public.codigo_etapas (codigo_interno, orden, nombre, creado_por, creado_en)
  values (v_codigo, 1, 'Armado', current_setting('prueba.diseno')::uuid, now() - interval '30 days');
  set local session_replication_role = origin;
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_motivo := public.la_ot_avanzo(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_motivo is null, 'una etapa sin empezar no frena la corrección: ' || coalesce(v_motivo, 'null'));
  reset role;
  set local session_replication_role = replica;
  update public.codigo_etapas set inicio_real = (now() at time zone 'America/Lima')::date where codigo_interno = v_codigo;
  set local session_replication_role = origin;
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_motivo := public.la_ot_avanzo(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_motivo like 'ya empezó una etapa del código%', 'la etapa de antes que empieza hoy ya frena: ' || coalesce(v_motivo, 'null'));
  reset role;
  raise notice '  ok · la etapa del código que empieza frena la corrección, aunque se haya creado antes';
end $$;

-- 5. La OT que se subió en PDF no pasa por aquí ---------------------------------
do $$
declare v_ot uuid; v_ruta text; v_n int;
begin
  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  insert into public.ordenes_trabajo (numero, cliente_id, sede_id, tipo_trabajo, estado, descripcion)
  values ('QA571-PAPEL', current_setting('prueba.cliente')::uuid, (select id from public.sedes where codigo = 'QA571'), 'FABRICACION', 'BORRADOR', 'OT subida en PDF')
  returning id into v_ot;
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_ruta := pg_temp.subir(v_ot::text);
  begin
    perform public.corregir_ficha_de_la_ot(v_ot, 2::smallint, 'No aplica aquí',
      '[{"seccion":"CHASIS","detalle":"Tolva"}]'::jsonb, '[]'::jsonb, v_ruta, 'x.pdf', 2048);
    raise exception 'FALLA: se corrigió por aquí una OT que se subió en PDF';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%no se emitió en el sistema%', 'la de PDF lo dice: ' || sqlerrm);
  end;
  -- Un accesorio no se pasa de una OT a otra: ni sale de la emitida ni entra a ella.
  begin
    update public.ot_accesorios set orden_id = v_ot where orden_id = current_setting('prueba.ot')::uuid;
    get diagnostics v_n = row_count;
    raise exception 'FALLA: % accesorio(s) de la OT emitida pasaron a otra OT', v_n;
  exception when check_violation then
    perform test.afirmar(sqlerrm like 'Un accesorio no se pasa de una OT a otra%', 'sacarlo de la emitida lo dice: ' || sqlerrm);
  end;
  insert into public.ot_accesorios (orden_id, orden, cantidad, unidad, descripcion) values (v_ot, 1, 1, 'unid', 'Accesorio de la OT en papel');
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'la OT subida en PDF sigue armando sus accesorios en la ficha de taller: ' || v_n);
  begin
    update public.ot_accesorios set orden_id = current_setting('prueba.ot')::uuid where orden_id = v_ot;
    get diagnostics v_n = row_count;
    raise exception 'FALLA: % accesorio(s) entraron a la OT emitida desde otra', v_n;
  exception when check_violation then
    perform test.afirmar(sqlerrm like 'Un accesorio no se pasa de una OT a otra%', 'meterlo a la emitida lo dice: ' || sqlerrm);
  end;
  reset role;
  raise notice '  ok · la OT subida en PDF no se corrige aquí, y los accesorios no pasan de una OT a otra';
end $$;

rollback;
