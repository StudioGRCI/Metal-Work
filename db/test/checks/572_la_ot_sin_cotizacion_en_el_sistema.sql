-- La OT sin cotización se crea en el sistema (migración 20261219100000).
--
-- Con el rol real de cada puesto, nunca como ADMIN:
--   · Administración la crea: número de la serie, ficha, accesorios y PDF;
--     nace en borrador, Gerencia recibe el «por aprobar» y la serie avanza;
--   · Ventas no la crea;
--   · el número que ya no es el siguiente, la ficha vacía y el PDF que no está
--     en Storage se rechazan, y no queda nada a medias;
--   · el mismo envío otra vez dice que ya quedó;
--   · en borrador su ficha se corrige (versión 2) y se entera solo Gerencia;
--     aprobada por Gerencia, se corrige igual (versión 3) y ya se entera Diseño.
begin;
set constraints all immediate;

insert into public.empresa (ruc, razon_social)
select '20100000572', 'PRUEBAS 572 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA572', 'Taller prueba 572') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA572' \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente572@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas572@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina572@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Dino', 'Diseño', 'diseno572@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select test.crear_usuario('Saúl', 'Supervisor', 'supervisor572@demo.pe', 'SUPERVISOR', :'sede_id') as taller_id \gset

insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000572', 'QA CLIENTE DE LA OT 572');

select set_config('prueba.gerente', :'gerente_id', true), set_config('prueba.ventas', :'ventas_id', true),
       set_config('prueba.oficina', :'oficina_id', true), set_config('prueba.sede', :'sede_id', true),
       set_config('prueba.diseno', :'diseno_id', true), set_config('prueba.taller', :'taller_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000572'), true),
       set_config('prueba.ot', gen_random_uuid()::text, true),
       set_config('prueba.otra', gen_random_uuid()::text, true);

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

create function pg_temp.subir(p_ot text, p_de text) returns text language plpgsql as $$
declare v_ruta text := 'ot/' || p_ot || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, p_de, '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

-- La llamada, con lo que cambia de un caso a otro.
create function pg_temp.crear(p_orden text, p_numero text, p_ruta text, p_ficha jsonb, p_accesorios jsonb default '[]'::jsonb)
returns uuid language sql as $$
  select public.crear_ot_sin_cotizacion_en_el_sistema(
    p_orden::uuid, p_numero, current_setting('prueba.cliente')::uuid, null, current_setting('prueba.sede')::uuid, null,
    'REPARACION', 'NORMAL', 'Cambio de piso de la tolva', null, null, null, null, null, null,
    p_ruta, 'MW-OT-' || p_numero || '.pdf', 2048, null, p_ficha, p_accesorios);
$$;

-- 1. Ventas no la crea -----------------------------------------------------------
do $$
declare v_ruta text;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  begin
    perform public.numero_de_la_proxima_ot();
    raise exception 'FALLA: Ventas leyó el número que sigue';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pg_temp.crear(current_setting('prueba.ot'), '0001-2026', 'ot/' || current_setting('prueba.ot') || '/x.pdf',
      '[{"seccion":"TRABAJO","detalle":"Cambio de piso"}]'::jsonb);
    raise exception 'FALLA: Ventas creó una OT sin cotización';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform test.afirmar(not exists (select 1 from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid), 'no quedó nada de Ventas');
  raise notice '  ok · Ventas no crea la OT sin cotización';
end $$;

-- 2. Lo que no entra, y no deja nada a medias ------------------------------------
do $$
declare v_num text; v_ruta text;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  perform set_config('prueba.num', v_num, true);
  v_ruta := pg_temp.subir(current_setting('prueba.ot'), current_setting('prueba.oficina'));
  -- El número que ya no es el que sigue.
  begin
    perform pg_temp.crear(current_setting('prueba.ot'), '9999-2026', v_ruta, '[{"seccion":"TRABAJO","detalle":"Cambio de piso"}]'::jsonb);
    raise exception 'FALLA: entró con un número que no es el de la serie';
  exception when serialization_failure then
    perform test.afirmar(sqlerrm like '%la tuya sale con el número ' || v_num || '%', 'dice el número que le toca: ' || sqlerrm);
  end;
  -- Sin ficha.
  begin
    perform pg_temp.crear(current_setting('prueba.ot'), v_num, v_ruta, '[]'::jsonb);
    raise exception 'FALLA: entró sin ficha';
  exception when check_violation then
    perform test.afirmar(sqlerrm like 'La ficha técnica está vacía%', 'sin ficha lo dice: ' || sqlerrm);
  end;
  -- Un accesorio con cantidad cero.
  begin
    perform pg_temp.crear(current_setting('prueba.ot'), v_num, v_ruta, '[{"seccion":"TRABAJO","detalle":"Cambio de piso"}]'::jsonb,
      '[{"descripcion":"Faro","cantidad":"0"}]'::jsonb);
    raise exception 'FALLA: entró un accesorio con cantidad cero';
  exception when check_violation then null;
  end;
  -- El PDF que no está en Storage.
  begin
    perform pg_temp.crear(current_setting('prueba.ot'), v_num, 'ot/' || current_setting('prueba.ot') || '/no-existe.pdf',
      '[{"seccion":"TRABAJO","detalle":"Cambio de piso"}]'::jsonb);
    raise exception 'FALLA: entró sin su PDF en Storage';
  exception when check_violation then
    perform test.afirmar(sqlerrm like 'El PDF de la orden no llegó%', 'sin PDF lo dice: ' || sqlerrm);
  end;
  reset role;
  perform test.afirmar(not exists (select 1 from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid), 'ningún rechazo dejó la OT');
  perform test.afirmar(not exists (select 1 from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid), 'ni su ficha');
  perform set_config('prueba.ruta', v_ruta, true);
  raise notice '  ok · el número viejo, la ficha vacía, la cantidad en cero y el PDF que falta se rechazan sin dejar nada';
end $$;

-- 3. Administración la crea ------------------------------------------------------
do $$
declare v_num text := current_setting('prueba.num'); v_o record; v_n int; v_sigue text;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform pg_temp.crear(current_setting('prueba.ot'), v_num, current_setting('prueba.ruta'),
    '[{"seccion":"Trabajo","etiqueta":"Piso","detalle":"Cambio de piso en plancha de 6 mm"},{"seccion":"Trabajo","detalle":"Refuerzo de largueros"},{"seccion":"Pintura","detalle":"Retoque del área trabajada"}]'::jsonb,
    '[{"descripcion":"Faro lateral","cantidad":"2","unidad":"unid","incluye":true},{"descripcion":"Cinta reflectiva","cantidad":"","incluye":false}]'::jsonb);
  select o.numero, o.estado::text as estado, o.cotizacion_pdf_id, o.tipo_trabajo::text as tipo into v_o
    from public.ordenes_trabajo o where o.id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_o.numero = v_num, 'sale con el número de la serie: ' || coalesce(v_o.numero, 'null'));
  perform test.afirmar(v_o.estado = 'BORRADOR', 'nace en borrador, para que Gerencia la apruebe: ' || v_o.estado);
  perform test.afirmar(v_o.cotizacion_pdf_id is null and v_o.tipo = 'REPARACION', 'sin cotización y con su tipo de trabajo');
  select count(*) into v_n from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_n = 3, 'la ficha tiene sus 3 líneas: ' || v_n);
  perform test.afirmar((select count(distinct orden_seccion) from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid) = 2,
    'en sus 2 secciones');
  perform test.afirmar(exists (select 1 from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid
                                 and seccion = 'TRABAJO' and etiqueta = 'PISO'), 'sección y etiqueta en MAYÚSCULAS');
  select count(*) into v_n from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid;
  perform test.afirmar(v_n = 2, 'con sus 2 accesorios: ' || v_n);
  perform test.afirmar(exists (select 1 from public.ot_accesorios where orden_id = current_setting('prueba.ot')::uuid
                                 and descripcion = 'Cinta reflectiva' and cantidad = 1 and not incluye_el_accesorio), 'sin cantidad escrita va una, y «no incluye» se guarda');
  perform test.afirmar(exists (select 1 from public.ot_emitidas_en_sistema where orden_id = current_setting('prueba.ot')::uuid
                                 and emitida_por = current_setting('prueba.oficina')::uuid), 'queda como emitida en el sistema, con quién');
  perform test.afirmar(exists (select 1 from public.ot_adjuntos where orden_id = current_setting('prueba.ot')::uuid and tipo = 'ORDEN'
                                 and ruta_storage = current_setting('prueba.ruta')), 'con su PDF como el de la orden');
  v_sigue := public.numero_de_la_proxima_ot();
  perform test.afirmar(v_sigue <> v_num, 'la serie avanzó: sigue la ' || v_sigue);
  -- El mismo envío otra vez.
  begin
    perform pg_temp.crear(current_setting('prueba.ot'), v_sigue, current_setting('prueba.ruta'), '[{"seccion":"TRABAJO","detalle":"Otra cosa"}]'::jsonb);
    raise exception 'FALLA: la misma OT entró dos veces';
  exception when unique_violation then
    perform test.afirmar(sqlerrm like '%ya quedó registrada la primera vez que la enviaste%', 'el mismo envío lo dice: ' || sqlerrm);
  end;
  -- La ficha en borrador se corrige.
  perform test.afirmar(public.la_ot_avanzo(current_setting('prueba.ot')::uuid) is null, 'en borrador la ficha todavía se corrige');
  -- Nadie la borra: es un documento numerado.
  begin
    delete from public.ordenes_trabajo where id = current_setting('prueba.ot')::uuid;
    get diagnostics v_n = row_count;
  exception when others then v_n := 0;
  end;
  perform test.afirmar(v_n = 0, 'Administración no borra la OT: ' || v_n);
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                 and usuario_id = current_setting('prueba.gerente')::uuid and titulo = 'Orden ' || v_num || ' por aprobar'),
    'Gerencia recibe el «por aprobar»');
  raise notice '  ok · Administración crea la OT sin cotización: número de la serie, ficha, accesorios, PDF y aviso a Gerencia';
end $$;

-- 4. Su ficha se corrige en borrador, y la versión 1 queda nombrada ---------------
do $$
declare v_ruta text; v_n int;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  -- Subirle otro PDF por fuera de la corrección no entra: quedaría vigente un
  -- papel que no dice lo que dice su ficha, sin versión ni aviso.
  v_ruta := pg_temp.subir(current_setting('prueba.ot'), current_setting('prueba.oficina'));
  begin
    insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
    values (current_setting('prueba.ot')::uuid, 'ORDEN', 'otro-papel.pdf', v_ruta, 'application/pdf', 2048, current_setting('prueba.oficina')::uuid);
    raise exception 'FALLO: la OT hecha en el sistema aceptó otro PDF por fuera de «Corregir la ficha»';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%lo arma el sistema con su ficha%«Corregir la ficha»%', 'el PDF suelto se rechaza diciendo por dónde se cambia: ' || sqlerrm);
  end;
  select count(*) into v_n from public.ot_adjuntos where orden_id = current_setting('prueba.ot')::uuid and tipo = 'ORDEN';
  perform test.afirmar(v_n = 1, 'y la OT sigue con un solo PDF, el que armó el sistema: ' || v_n);
  v_ruta := pg_temp.subir(current_setting('prueba.ot'), current_setting('prueba.oficina'));
  perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 2::smallint, 'El cliente pidió plancha de 8 mm',
    '[{"seccion":"TRABAJO","etiqueta":"Piso","detalle":"Cambio de piso en plancha de 8 mm"}]'::jsonb,
    '[{"descripcion":"Faro lateral","cantidad":"2","unidad":"unid","incluye":true}]'::jsonb, v_ruta, 'MW-OT-v2.pdf', 2048);
  select count(*) into v_n from public.versiones_de_los_pdf_de_la_ot(current_setting('prueba.ot')::uuid);
  perform test.afirmar(v_n = 2, 'la OT nombra el PDF de la versión 1 y el de la 2: ' || v_n);
  perform test.afirmar((select count(*) from public.ot_ficha_tecnica where orden_id = current_setting('prueba.ot')::uuid) = 1, 'la ficha quedó como la corregida');
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                 and usuario_id = current_setting('prueba.gerente')::uuid and titulo like 'Ficha corregida: OT %'),
    'en borrador, la corrección le llega a Gerencia, que la tiene por aprobar');
  perform test.afirmar(not exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                     and usuario_id = current_setting('prueba.diseno')::uuid and titulo like 'Ficha corregida%'),
    'y no a Diseño: la OT todavía no se le anunció');
  perform test.afirmar(not exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                     and usuario_id = current_setting('prueba.taller')::uuid and titulo like 'Ficha corregida%'),
    'ni al taller, por lo mismo');
  raise notice '  ok · en borrador, la ficha de la OT sin cotización se corrige a la versión 2 y se entera solo Gerencia, ni Diseño ni el taller';
end $$;

-- 5. Gerencia la aprueba, y aprobada se corrige igual: ahí ya se entera Diseño ----
do $$
declare v_ruta text; v_n int;
begin
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'APROBADA' where id = current_setting('prueba.ot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'Gerencia aprueba la OT hecha en el sistema: ' || v_n);
  reset role;

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  perform test.afirmar(public.la_ot_avanzo(current_setting('prueba.ot')::uuid) is null, 'aprobada y sin empezar, la ficha todavía se corrige');
  v_ruta := pg_temp.subir(current_setting('prueba.ot'), current_setting('prueba.oficina'));
  perform public.corregir_ficha_de_la_ot(current_setting('prueba.ot')::uuid, 3::smallint, 'Se suma el cambio de bisagras',
    '[{"seccion":"TRABAJO","etiqueta":"Piso","detalle":"Cambio de piso en plancha de 8 mm"},{"seccion":"TRABAJO","etiqueta":"Bisagras","detalle":"Cambio de 4 bisagras"}]'::jsonb,
    '[]'::jsonb, v_ruta, 'MW-OT-v3.pdf', 2048);
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                 and usuario_id = current_setting('prueba.diseno')::uuid and titulo like 'Ficha corregida: OT %'),
    'aprobada, la corrección ya le llega a Diseño');
  perform test.afirmar(exists (select 1 from public.notificaciones where origen_id = current_setting('prueba.ot')::uuid
                                 and usuario_id = current_setting('prueba.taller')::uuid and titulo like 'Ficha corregida: OT %'),
    'y al taller, que carga sus tareas');
  raise notice '  ok · aprobada por Gerencia, la ficha se corrige a la versión 3 y se enteran Diseño y el taller';
end $$;

-- 6. Anulada, el PDF suelto se rechaza por anulada, no mandando a corregir la ficha --
do $$
declare v_ruta text; v_n int;
begin
  perform test.como_usuario(current_setting('prueba.gerente')::uuid);
  set local role authenticated;
  update public.ordenes_trabajo set estado = 'ANULADA', motivo_anulacion = 'Se registró dos veces (prueba 572)' where id = current_setting('prueba.ot')::uuid;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'Gerencia anula la OT hecha en el sistema: ' || v_n);
  reset role;

  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  v_ruta := pg_temp.subir(current_setting('prueba.ot'), current_setting('prueba.oficina'));
  begin
    insert into public.ot_adjuntos (orden_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por)
    values (current_setting('prueba.ot')::uuid, 'ORDEN', 'otro-papel.pdf', v_ruta, 'application/pdf', 2048, current_setting('prueba.oficina')::uuid);
    raise exception 'FALLO: la OT anulada aceptó otro PDF';
  exception when check_violation then
    perform test.afirmar(sqlerrm like '%está anulada%' and sqlerrm not like '%Corregir la ficha%', 'anulada, el PDF suelto se rechaza por anulada: ' || sqlerrm);
  end;
  reset role;
end $$;

rollback;
