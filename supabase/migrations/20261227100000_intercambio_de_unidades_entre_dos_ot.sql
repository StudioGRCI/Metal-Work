-- Intercambio de unidades entre dos OT (entrega 3 del plan «Crear las OT dentro
-- del sistema», parte 2; Administración, 14/12/2026).
--
-- Administración lo pidió así: «cuando por ejemplo haya un cambio de una
-- carrocería que está en 90% y otro cliente lo requiera con mayor premura quiero
-- cambiarlo ahí mismo». El plan aprobado (16/12/2026) le da dos caminos a
-- «Cambiar de cliente». El primero, pasar la unidad a la venta de otro cliente
-- que todavía no tiene OT, entró con la 20261226200000. Este es el segundo:
--
--   «Intercambio entre dos OT de la misma carrocería: la unidad al 90 % pasa a
--   CLIENTE B y la OT de CLIENTE B (menos avanzada) pasa a CLIENTE A. Las dos se
--   mueven juntas o ninguna.»
--
--   * `intercambiar_unidades_de_dos_ot`: las dos OT cambian de cliente, de venta
--     y de fecha de entrega en la misma transacción, por el mismo camino de
--     «Cambiar de cliente» (`editar_ot_con_historial_base`): cada una deja su
--     venta anterior anotada, con su historial, y conserva su número y su
--     código interno, que son de la carrocería física. Si una no puede, no se
--     mueve ninguna.
--   * Cada OT toma la unidad que deja la otra en su venta: en una venta de
--     varias unidades, la unidad 2 de la venta de B sigue siendo la 2. Los
--     disparadores que cuidan que la OT quepa en su venta no cuentan a la pareja,
--     que sale de esa venta en el mismo paso (marca `metalwork.intercambio_de`,
--     que solo pone esta función).
--   * Ninguna venta queda esperando OT: cada una se queda con la otra unidad.
--   * Un solo aviso, a las mismas áreas que el cambio de cliente, también al
--     celular: «Administración intercambió las unidades de las OT …». Las dos OT
--     muestran su franja; un «Enterado» alinea al puesto con las dos, y la
--     cuenta de lo pendiente las cuenta una vez.
--   * La franja y la página del aviso nombran la otra OT y llevan a ella
--     (`parejas_de_cambios_de_cliente`).
--   * Sigue la regla de hoy, para las dos: con liberación de Tesorería, entrega
--     o factura no se cambia (Contabilidad anula primero la factura), y la
--     unidad que también está en otra OT viva tampoco. Los pagos no se
--     trasladan solos.
--
-- Las funciones que se reemplazan llevan su texto de producción con lo nuevo;
-- se detiene si alguna cambió en esta base.

do $$
declare
  v text;
  r record;
begin
  for r in select * from (values
      ('public.fn_ot_cabe_en_su_cotizacion()', '63a66599b95fbbcd7a76dc3f581a8b0b'),
      ('public.fn_ot_a_otra_venta_toma_la_unidad_libre()', 'cf3498ff8fed0b6c07a2fd05d947a155'),
      ('public.editar_ot_con_historial_base(uuid,timestamptz,jsonb,text)', '64ec2759eb5d78dd3e6e1029570fc737'),
      ('public.marcar_enterado_del_cambio(uuid)', 'b6c2aed806ffb1307b902252d7042e7d'),
      ('public.cambios_de_cliente_por_enterarme()', '2f36a9daa1bf2ed0fa6b60ad99a07d29')) x(fn, md5)
  loop
    select md5(replace(p.prosrc, E'\r', '')) into v from pg_proc p where p.oid = r.fn::regprocedure;
    -- Volver a correr esta migración la encuentra ya cambiada: se acepta la suya.
    if v <> r.md5 and not exists (select 1 from pg_proc p where p.oid = r.fn::regprocedure
                                     and (p.prosrc like '%intercambio_de%' or p.prosrc like '%pareja_id%')) then
      raise exception '% cambió en esta base (md5 %): revisa antes de reemplazarla.', r.fn, v;
    end if;
  end loop;
end $$;

-- 1. La pareja del intercambio -----------------------------------------------------

-- Sin índice: ninguna pantalla busca por ella (se lee desde el cambio, por su id) y
-- un cambio de cliente no se borra nunca.
alter table public.ot_cambios_de_cliente
  add column if not exists pareja_id uuid references public.ot_cambios_de_cliente(id);

comment on column public.ot_cambios_de_cliente.pareja_id is
  'En el intercambio, el cambio de la otra OT: las dos se movieron juntas (migración 20261227100000).';

-- 2. Las dos OT caben en la venta de la otra ---------------------------------------

-- Una unidad de la venta, una OT viva: lo cuidaba un índice único, que se mira
-- fila por fila. En el intercambio la OT de A llega a la unidad de B antes de que
-- B salga, en la misma transacción, y el índice lo rechazaba. La misma regla pasa
-- a una restricción de exclusión que el intercambio puede mirar al final de su
-- paso (`set constraints … deferred`); para todo lo demás se mira al momento,
-- como antes. Crea su propio índice, con las mismas columnas y la misma condición.
-- Como toda restricción que se puede diferir, no la mira una carga con
-- `session_replication_role = replica` (solo el superusuario, en mantenimiento).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ex_ot_unidad_de_cotizacion') then
    alter table public.ordenes_trabajo add constraint ex_ot_unidad_de_cotizacion
      exclude using btree (cotizacion_pdf_id with =, (coalesce(numero_de_unidad::integer, 1)) with =)
      where (cotizacion_pdf_id is not null and estado <> 'ANULADA')
      deferrable initially immediate;
  end if;
end $$;
drop index if exists public.uq_ot_unidad_de_cotizacion;


CREATE OR REPLACE FUNCTION public.fn_ot_cabe_en_su_cotizacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cantidad  integer;
  v_numero    text;
  v_vigentes  integer;
  v_otra      text;
  v_salieron  text[];
  -- La otra OT del intercambio (20261227100000): sale de esta venta en el mismo
  -- paso, así que no la ocupa.
  v_pareja    uuid := case when coalesce(current_setting('metalwork.intercambio_de', true), '') = new.id::text
                           then nullif(current_setting('metalwork.intercambio_pareja', true), '')::uuid end;
begin
  if new.cotizacion_pdf_id is null or new.estado = 'ANULADA' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.cotizacion_pdf_id is not distinct from new.cotizacion_pdf_id
     and old.estado <> 'ANULADA' then
    return new;
  end if;

  select c.cantidad_unidades, c.numero into v_cantidad, v_numero
    from public.cotizaciones_pdf c
   where c.id = new.cotizacion_pdf_id
     for update;
  if not found then
    return new;  -- la llave foránea lo dice
  end if;

  select count(*), min(o.numero) into v_vigentes, v_otra
    from public.ordenes_trabajo o
   where o.cotizacion_pdf_id = new.cotizacion_pdf_id
     and o.estado <> 'ANULADA'
     and o.id <> new.id
     and o.id is distinct from v_pareja;

  if coalesce(new.numero_de_unidad, 1) > v_cantidad then
    raise exception 'La cotización % es de % unidades: no tiene unidad %.', v_numero, v_cantidad, new.numero_de_unidad
      using errcode = 'check_violation';
  end if;
  if v_vigentes >= v_cantidad then
    if v_cantidad = 1 then
      raise exception 'La cotización % ya tiene su OT %.', v_numero, v_otra using errcode = 'unique_violation';
    end if;
    raise exception 'La cotización % es de % unidades y ya tiene sus % OT. Si lleva otra unidad, Ventas sube la corrección con la cantidad.',
      v_numero, v_cantidad, v_vigentes using errcode = 'unique_violation';
  end if;
  -- La unidad cuya OT pasó a otro comprador no lleva otra OT (20261126988000).
  v_salieron := public.ordenes_que_salieron_de_la_cotizacion(new.cotizacion_pdf_id, new.id);
  if v_vigentes + cardinality(v_salieron) >= v_cantidad then
    raise exception '%', public.venta_que_paso_a_otro_comprador(v_numero, v_cantidad, v_vigentes, v_salieron)
      using errcode = 'check_violation';
  end if;
  -- Cada unidad, su código: también para la OT que se cuelga de la cotización
  -- por fuera de la carga (un UPDATE de `cotizacion_pdf_id`).
  select o.numero into v_otra
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
    join public.unidades n on n.id = new.unidad_id
   where o.cotizacion_pdf_id = new.cotizacion_pdf_id and o.estado <> 'ANULADA' and o.id <> new.id
     and o.id is distinct from v_pareja
     and public.normalizar_codigo_interno(u.codigo_interno) = public.normalizar_codigo_interno(n.codigo_interno)
   limit 1;
  if v_otra is not null then
    raise exception 'Esa unidad ya es la de la OT % de la cotización %: cada unidad lleva su propio código.', v_otra, v_numero
      using errcode = 'unique_violation';
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_ot_cabe_en_su_cotizacion() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_ot_a_otra_venta_toma_la_unidad_libre()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cantidad integer;
  v_numero   text;
  v_de_antes text;
  v_base     text;
  v_ocupadas integer[];
  v_antes    integer;
  v_n        integer;
  -- En el intercambio (20261227100000) cada OT toma la unidad que deja la otra:
  -- la pareja sale de esta venta en el mismo paso y no la ocupa.
  v_pareja   uuid;
  v_quiere   integer;
begin
  if new.cotizacion_pdf_id is not distinct from old.cotizacion_pdf_id then
    return new;
  end if;
  -- La marca se mira antes que todo lo demás: quitarle la cotización y ponerle
  -- otra en dos pasos, o anularla y cambiarla en el mismo, también la movían
  -- sin venta anterior (lo vieron los dos auditores en la segunda vuelta).
  if coalesce(current_setting('metalwork.traspaso_de_ot', true), '') is distinct from new.id::text then
    -- El enganche de la OT ya registrada a su cotización (20261127210000): solo
    -- la que no tenía ninguna, y con la unidad que la función ya comprobó.
    if old.cotizacion_pdf_id is null and new.cotizacion_pdf_id is not null
       and coalesce(current_setting('metalwork.enganche_de_ot', true), '') = new.id::text
       and coalesce(current_setting('metalwork.enganche_unidad', true), '') ~ '^\d{1,2}$' then
      new.numero_de_unidad := current_setting('metalwork.enganche_unidad', true)::smallint;
      return new;
    end if;
    if public.usuario_actual() is not null then
      raise exception 'La OT % cambia de cotización solo con «Cambiar de cliente» en la OT: así queda anotada su venta anterior, con su historial.', old.numero
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;
  if new.cotizacion_pdf_id is null or new.estado = 'ANULADA' then
    return new;
  end if;

  if coalesce(current_setting('metalwork.intercambio_de', true), '') = new.id::text then
    v_pareja := nullif(current_setting('metalwork.intercambio_pareja', true), '')::uuid;
    v_quiere := nullif(current_setting('metalwork.intercambio_unidad', true), '')::integer;
  end if;

  select c.cantidad_unidades, c.numero into v_cantidad, v_numero
    from public.cotizaciones_pdf c
   where c.id = new.cotizacion_pdf_id
     for update;
  if not found then
    return new;  -- la llave foránea lo dice
  end if;

  -- Las unidades que tienen OT vigente y las que pasaron a otro comprador,
  -- menos esta misma OT si vuelve a una cotización de la que había salido.
  select coalesce(array_agg(x.k), '{}') into v_ocupadas
    from (select coalesce(o.numero_de_unidad, 1)::integer as k
            from public.ordenes_trabajo o
           where o.cotizacion_pdf_id = new.cotizacion_pdf_id and o.estado <> 'ANULADA' and o.id <> new.id
             and o.id is distinct from v_pareja
          union
          select public.unidad_que_dejo_la_ot(s.orden_id, new.cotizacion_pdf_id)
            from public.salidas_de_la_cotizacion(new.cotizacion_pdf_id, new.id) s) x;

  -- Vuelve a una cotización donde ya estuvo: la unidad que tenía, si sigue libre.
  if exists (select 1 from public.ot_ventas_anteriores va
              where va.orden_id = new.id and va.cotizacion_pdf_id = new.cotizacion_pdf_id) then
    v_antes := public.unidad_que_dejo_la_ot(new.id, new.cotizacion_pdf_id);
  end if;
  if v_quiere between 1 and v_cantidad and not (v_quiere = any (v_ocupadas)) then
    v_n := v_quiere;
  elsif v_antes between 1 and v_cantidad and not (v_antes = any (v_ocupadas)) then
    v_n := v_antes;
  else
    select k into v_n
      from generate_series(1, v_cantidad) k
     where not (k = any (v_ocupadas))
     order by exists (select 1
                        from public.facturas_venta_unidades p
                        join public.facturas_venta f on f.id = p.factura_id
                       where f.cotizacion_pdf_id = new.cotizacion_pdf_id and f.anulada_en is null
                         and p.numero_de_unidad = k
                         and (select count(*) from public.facturas_venta_unidades x where x.factura_id = f.id) = 1),
              k
     limit 1;
  end if;
  new.numero_de_unidad := v_n;

  -- La descripción que armó la carga dice de qué cotización y qué unidad era.
  -- Solo si termina como la deja la carga: «… cotización X» o «… cotización X ·
  -- unidad n de m». Lo escrito a mano que nombra la cotización en otra parte
  -- no se toca, ni lo que sigue después de la unidad.
  select c.numero into v_de_antes from public.cotizaciones_pdf c where c.id = old.cotizacion_pdf_id;
  v_base := regexp_replace(coalesce(new.descripcion, ''), ' · unidad \d+ de \d+$', '');
  if v_n is not null and v_de_antes is not null
     and right(v_base, length('cotización ' || v_de_antes)) = 'cotización ' || v_de_antes then
    new.descripcion := left(v_base, length(v_base) - length(v_de_antes)) || v_numero
                       || case when v_cantidad > 1 then format(' · unidad %s de %s', v_n, v_cantidad) else '' end;
  end if;
  return new;
end;
$function$;

revoke all on function public.fn_ot_a_otra_venta_toma_la_unidad_libre() from public, anon, authenticated;

-- 3. El camino de «Cambiar de cliente», con el tipo y el aviso del intercambio --------

create or replace function public.editar_ot_con_historial_base(p_orden uuid, p_version timestamp with time zone, p_datos jsonb, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  o public.ordenes_trabajo%rowtype;
  u public.unidades%rowtype;
  c public.cotizaciones_pdf%rowtype;
  antes jsonb;
  despues jsonb;
  detalle text;
  nuevo_cliente uuid;
  v_cambio uuid;
  v_cliente_antes text;
  v_cliente_despues text;
  v_quien text;
  v_aviso text;
  v_titulo text;
  v_fecha date;
  v_traba text;
  -- La primera o la segunda OT del intercambio (20261227100000): el aviso lo arma
  -- y lo manda una sola vez `intercambiar_unidades_de_dos_ot`.
  v_intercambio boolean := coalesce(current_setting('metalwork.intercambio_de', true), '') = p_orden::text;
begin
  if public.usuario_actual() is null then raise exception 'Inicia sesión.'; end if;
  perform public.exigir_permiso('ordenes.editar');
  if not public.puede_ver_orden(p_orden) then raise exception 'No puedes editar esta orden.'; end if;
  if length(btrim(coalesce(p_motivo,''))) not between 5 and 1000 then
    raise exception 'Explica el motivo del cambio (5 a 1000 caracteres).';
  end if;
  if jsonb_typeof(p_datos) <> 'object' or p_datos is null then raise exception 'Datos incompletos.'; end if;
  if exists(select 1 from jsonb_object_keys(p_datos) k where k not in
    ('descripcion','prioridad','fecha_entrega_comprometida','codigo_interno','marca','modelo','unidad_version','cotizacion_nueva_id')) then
    raise exception 'El cambio contiene campos no permitidos.';
  end if;
  if length(btrim(coalesce(p_datos->>'descripcion',''))) not between 5 and 5000
    or coalesce(p_datos->>'prioridad','') not in ('BAJA','NORMAL','ALTA','URGENTE')
    or coalesce(p_datos->>'fecha_entrega_comprometida','') !~ '^\d{4}-\d{2}-\d{2}$'
    or length(coalesce(p_datos->>'codigo_interno','')) > 40
    or (nullif(btrim(coalesce(p_datos->>'codigo_interno','')),'') is not null
        and regexp_replace(btrim(p_datos->>'codigo_interno'), '[^A-Za-z0-9]', '', 'g') = '')
    or length(coalesce(p_datos->>'marca','')) > 80 or length(coalesce(p_datos->>'modelo','')) > 80 then
    raise exception 'Revisa descripción, prioridad, fecha y datos del chasis.';
  end if;

  select * into o from public.ordenes_trabajo where id=p_orden for update;
  if not found then raise exception 'No se encontró la orden.'; end if;
  if o.actualizado_en is distinct from p_version then
    raise exception 'La OT cambió mientras la editabas. Recarga y revisa antes de guardar.';
  end if;
  if o.estado in ('ENTREGADA','FACTURADA','ANULADA') then raise exception 'La OT ya está cerrada.'; end if;
  select * into u from public.unidades where id=o.unidad_id for update;
  if u.id is not null and u.actualizado_en is distinct from (p_datos->>'unidad_version')::timestamptz then
    raise exception 'Los datos de la unidad cambiaron. Recarga antes de guardar.';
  end if;

  antes := jsonb_build_object('descripcion',o.descripcion,'prioridad',o.prioridad,
    'fecha_entrega_comprometida',o.fecha_entrega_comprometida,
    'codigo_interno',u.codigo_interno,'marca',u.marca,'modelo',u.modelo,
    'cliente',(select razon_social from public.clientes where id=o.cliente_id),
    'cliente_id',o.cliente_id,'cotizacion_pdf_id',o.cotizacion_pdf_id,
    'unidad',coalesce(o.numero_de_unidad,1));
  nuevo_cliente := o.cliente_id;

  if nullif(p_datos->>'cotizacion_nueva_id','') is not null then
    perform public.exigir_permiso('cotizaciones.ver_pdf_comercial');
    select * into c from public.cotizaciones_pdf
     where id=(p_datos->>'cotizacion_nueva_id')::uuid for update;
    if not found or c.estado <> 'APROBADA' then raise exception 'Elige una nueva cotización aprobada.'; end if;
    if c.cliente_id is not distinct from o.cliente_id then raise exception 'La nueva venta debe corresponder a otro cliente.'; end if;
    if c.tipo_carroceria_id is distinct from o.tipo_carroceria_id then raise exception 'La nueva cotización debe ser de la misma carrocería.'; end if;
    if not exists(select 1 from public.clientes where id=c.cliente_id and activo) then raise exception 'El nuevo cliente no está activo.'; end if;
    -- La venta de antes, quieta mientras se cambia: una factura que Contabilidad
    -- registra a la vez no se cuela después de la traba (registrar la factura
    -- toma la venta «for share»).
    if o.cotizacion_pdf_id is not null then
      perform 1 from public.cotizaciones_pdf where id = o.cotizacion_pdf_id for update;
    end if;
    v_traba := public.traba_del_cambio_de_cliente(o.id);
    if v_traba is not null then raise exception '%', v_traba; end if;
    -- La traba dice también la factura de la unidad: Contabilidad la anula primero.
    nuevo_cliente := c.cliente_id;
  end if;

  if u.id is not null and (
    nuevo_cliente is distinct from o.cliente_id
    or coalesce(u.codigo_interno,'') is distinct from btrim(coalesce(p_datos->>'codigo_interno',''))
    or coalesce(u.marca,'') is distinct from btrim(coalesce(p_datos->>'marca',''))
    or coalesce(u.modelo,'') is distinct from btrim(coalesce(p_datos->>'modelo',''))
  ) then
    -- Una OT anulada de la misma unidad no traba el paso a otro comprador: está
    -- congelada con su cliente, y la unidad que se volvió a emitir es la que
    -- avanza en el taller. Sí traba cambiar el código, la marca o el modelo.
    if exists(select 1 from public.ordenes_trabajo t where t.unidad_id=u.id and t.id<>o.id
               and (t.estado <> 'ANULADA'
                    or coalesce(u.codigo_interno,'') is distinct from btrim(coalesce(p_datos->>'codigo_interno',''))
                    or coalesce(u.marca,'') is distinct from btrim(coalesce(p_datos->>'marca',''))
                    or coalesce(u.modelo,'') is distinct from btrim(coalesce(p_datos->>'modelo','')))) then
      raise exception 'La unidad tiene otras OT. No se pueden cambiar sus datos compartidos desde esta orden.';
    end if;
    if exists(select 1 from public.unidades where id<>u.id
      and upper(regexp_replace(btrim(coalesce(codigo_interno,'')), '[^A-Za-z0-9]', '', 'g')) =
          upper(regexp_replace(btrim(coalesce(p_datos->>'codigo_interno','')), '[^A-Za-z0-9]', '', 'g'))
      and nullif(btrim(p_datos->>'codigo_interno'),'') is not null) then
      raise exception 'Ese código interno ya identifica otra unidad.';
    end if;
    -- El disparador del cliente de la unidad reconoce este camino por la marca (20261127183500).
    perform set_config('metalwork.cliente_de_unidad', u.id::text, true);
    update public.unidades set
      codigo_interno=nullif(upper(btrim(p_datos->>'codigo_interno')),''),
      marca=nullif(btrim(p_datos->>'marca'),''), modelo=nullif(btrim(p_datos->>'modelo'),''),
      cliente_id=case when nuevo_cliente is distinct from o.cliente_id then nuevo_cliente else cliente_id end
    where id=u.id;
    perform set_config('metalwork.cliente_de_unidad', '', true);
  end if;

  if c.id is not null then
    -- La venta de antes sigue viva y espera su nueva OT (20261226200000).
    insert into public.ot_ventas_anteriores(orden_id,cliente_id,cotizacion_pdf_id,datos,creado_por,la_venta_sigue)
    values(o.id,o.cliente_id,o.cotizacion_pdf_id,antes,public.usuario_actual(),true);
    -- El disparador de la OT reconoce el traspaso por esta marca (20261127003000).
    perform set_config('metalwork.traspaso_de_ot', o.id::text, true);
  end if;

  update public.ordenes_trabajo set
    descripcion=btrim(p_datos->>'descripcion'),
    prioridad=(p_datos->>'prioridad')::public.prioridad_ot,
    fecha_entrega_comprometida=(p_datos->>'fecha_entrega_comprometida')::date,
    cliente_id=nuevo_cliente,
    cotizacion_pdf_id=coalesce(c.id,o.cotizacion_pdf_id)
  where id=o.id;
  perform set_config('metalwork.traspaso_de_ot', '', true);

  select jsonb_build_object('descripcion',ot.descripcion,'prioridad',ot.prioridad,
    'fecha_entrega_comprometida',ot.fecha_entrega_comprometida,
    'codigo_interno',un.codigo_interno,'marca',un.marca,'modelo',un.modelo,
    'cliente',cl.razon_social,'cliente_id',ot.cliente_id,'cotizacion_pdf_id',ot.cotizacion_pdf_id,
    'unidad',coalesce(ot.numero_de_unidad,1))
    into despues from public.ordenes_trabajo ot
    left join public.unidades un on un.id=ot.unidad_id
    left join public.clientes cl on cl.id=ot.cliente_id where ot.id=o.id;
  if antes=despues then raise exception 'No hay cambios para guardar.'; end if;
  select string_agg(format('%s: %s → %s',k,coalesce(antes->>k,'Sin dato'),coalesce(despues->>k,'Sin dato')),E'\n')
    into detalle from jsonb_object_keys(despues) k
   where antes->k is distinct from despues->k and k not in ('cliente_id','cotizacion_pdf_id');
  perform public.ot_registrar_evento_interna(o.id,'COMENTARIO',
    'Edición de OT. Motivo: '||btrim(p_motivo)||E'\n'||coalesce(detalle,''),
    jsonb_build_object('edicion_ot',true,'antes',antes,'despues',despues,'motivo',btrim(p_motivo)));

  -- El aviso a todas las áreas que trabajan la unidad, y su «Enterado».
  if c.id is not null then
    v_cliente_antes := coalesce(antes->>'cliente', 'sin cliente');
    v_cliente_despues := despues->>'cliente';
    v_fecha := (despues->>'fecha_entrega_comprometida')::date;
    select r.nombre into v_quien
      from public.usuarios us join public.roles r on r.id = us.rol_id
     where us.id = public.usuario_actual();
    v_titulo := format('La OT %s cambió de cliente', o.numero);
    -- La razón social suele terminar en punto («S.A.»): no se le pone otro.
    v_aviso := format('%s cambió la unidad de la OT %s%s de %s a %s Motivo: %s',
                 coalesce(v_quien, 'Administración'), o.numero,
                 case when nullif(despues->>'codigo_interno', '') is not null
                      then format(' (código %s)', despues->>'codigo_interno') else '' end,
                 v_cliente_antes, public.con_punto_final(v_cliente_despues), public.con_punto_final(btrim(p_motivo)))
               || case when v_fecha is distinct from o.fecha_entrega_comprometida
                       then format(' Nueva fecha de entrega: %s.', to_char(v_fecha, 'DD/MM/YYYY')) else '' end
               || case when o.cotizacion_pdf_id is not null
                       then format(' La venta de %s sigue vigente y espera su nueva OT.', v_cliente_antes)
                       else '' end;
    if v_intercambio then
      v_aviso := nullif(current_setting('metalwork.intercambio_aviso', true), '');
      if v_aviso is null then raise exception 'Falta el aviso del intercambio.'; end if;
    end if;

    insert into public.ot_cambios_de_cliente(
      orden_id, tipo, cliente_antes_id, cliente_antes, cliente_despues_id, cliente_despues,
      cotizacion_antes_id, cotizacion_despues_id, fecha_entrega_antes, fecha_entrega_despues,
      motivo, aviso, creado_por)
    values (o.id, case when v_intercambio then 'INTERCAMBIO' else 'OTRO_COMPRADOR' end, o.cliente_id, v_cliente_antes, c.cliente_id, v_cliente_despues,
      o.cotizacion_pdf_id, c.id, o.fecha_entrega_comprometida, v_fecha,
      btrim(p_motivo), v_aviso, public.usuario_actual())
    returning id into v_cambio;

    insert into public.ot_cambio_de_cliente_frentes (cambio_id, frente, nombre)
    select distinct on (f.frente) v_cambio, f.frente, f.nombre
      from public.usuarios us
      cross join lateral public.frente_para_alinearse(us.id) f
     where us.activo and us.id <> public.usuario_actual()
       and (f.frente not like 'VENTAS:%'
            or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id in (o.cotizacion_pdf_id, c.id)))
     order by f.frente;

    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select us.id, v_titulo, v_aviso, '/avisos/cambio-de-cliente/' || v_cambio, 'ot_cambios_de_cliente', v_cambio
      from public.usuarios us
     where not v_intercambio
       and us.activo and us.id <> public.usuario_actual()
       and exists (select 1 from public.frente_para_alinearse(us.id) f
                    where f.frente not like 'VENTAS:%'
                       or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id in (o.cotizacion_pdf_id, c.id)));

    perform set_config('metalwork.ultimo_cambio_de_cliente', v_cambio::text, true);
  end if;
  return o.id;
end;
$function$;

revoke all on function public.editar_ot_con_historial_base(uuid, timestamptz, jsonb, text) from public, anon, authenticated;

-- 4. Las OT con que se puede intercambiar -----------------------------------------
-- Las de la misma carrocería, de otro cliente activo, con venta aprobada y sin
-- cerrar, la menos avanzada primero. Cada una con lo que la traba (liberación,
-- entrega, factura, otra OT viva de su unidad): la pantalla la muestra sin dejar
-- elegirla. Solo para quien cambia el cliente; a los demás, nada.
create or replace function public.ots_para_intercambio(p_orden uuid)
returns table (
  orden_id       uuid,
  numero         text,
  cliente        text,
  cotizacion     text,
  codigo_interno text,
  fecha_entrega  date,
  version        timestamptz,
  avance         numeric,
  traba          text
)
language plpgsql
stable
security definer
rows 5
set search_path to 'public'
as $$
declare
  o public.ordenes_trabajo%rowtype;
begin
  if public.usuario_actual() is null then return; end if;
  if not (public.es_admin() or (public.tiene_permiso('ordenes.editar')
          and public.tiene_permiso('cotizaciones.ver_pdf_comercial'))) then
    return;
  end if;
  if not public.puede_ver_orden(p_orden) then return; end if;
  select * into o from public.ordenes_trabajo where id = p_orden;
  if not found or o.cotizacion_pdf_id is null or o.tipo_carroceria_id is null or o.cliente_id is null then
    return;
  end if;
  return query
  with c as (
    select t.id, t.numero::text as numero, cl.razon_social::text as cliente, q.numero::text as cotizacion,
           un.codigo_interno::text as codigo_interno, t.fecha_entrega_comprometida, t.actualizado_en
      from public.ordenes_trabajo t
      join public.cotizaciones_pdf q on q.id = t.cotizacion_pdf_id
      join public.clientes cl on cl.id = t.cliente_id
      left join public.unidades un on un.id = t.unidad_id
     where t.id <> o.id
       and t.estado not in ('ENTREGADA', 'FACTURADA', 'ANULADA')
       and t.tipo_carroceria_id = o.tipo_carroceria_id
       and t.cliente_id <> o.cliente_id
       and cl.activo
       and q.estado = 'APROBADA' and q.archivada_en is null
       and public.puede_ver_orden(t.id)
  )
  select c.id, c.numero, c.cliente, c.cotizacion, c.codigo_interno, c.fecha_entrega_comprometida,
         c.actualizado_en, av.avance, public.traba_del_cambio_de_cliente(c.id)
    from c
    left join public.avance_de_ordenes((select array_agg(c2.id) from c c2)) av on av.orden_id = c.id
   order by av.avance nulls first, c.numero;
end;
$$;

revoke all on function public.ots_para_intercambio(uuid) from public, anon;
grant execute on function public.ots_para_intercambio(uuid) to authenticated;

-- 5. El intercambio -----------------------------------------------------------------

create or replace function public.intercambiar_unidades_de_dos_ot(
  p_orden uuid, p_version timestamptz, p_otra uuid, p_version_otra timestamptz,
  p_fecha_entrega date, p_fecha_entrega_otra date, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  a public.ordenes_trabajo%rowtype;
  b public.ordenes_trabajo%rowtype;
  ua public.unidades%rowtype;
  ub public.unidades%rowtype;
  d public.ot_cambios_de_cliente%rowtype;
  v_traba text;
  v_quien text;
  v_cli_a text;
  v_cli_b text;
  v_aviso text;
  v_cambio_a uuid;
  v_cambio_b uuid;
  v_cot_a uuid;
  v_cot_b uuid;
  v_unidad_a integer;
  v_unidad_b integer;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if public.usuario_actual() is null then raise exception 'Inicia sesión.'; end if;
  perform public.exigir_permiso('ordenes.editar');
  perform public.exigir_permiso('cotizaciones.ver_pdf_comercial');
  if p_otra is null then raise exception 'Elige la OT con que se intercambia la unidad.'; end if;
  if p_otra = p_orden then raise exception 'Elige otra OT: una OT no se intercambia consigo misma.'; end if;
  if p_fecha_entrega is null or p_fecha_entrega_otra is null then
    raise exception 'Pon la fecha de entrega de las dos OT.';
  end if;
  if length(v_motivo) not between 5 and 1000 then
    raise exception 'Explica el motivo del cambio (5 a 1000 caracteres).';
  end if;
  if not public.puede_ver_orden(p_orden) or not public.puede_ver_orden(p_otra) then
    raise exception 'No se encontró la orden.';
  end if;

  -- Las dos se toman en el mismo orden siempre: dos intercambios cruzados no se
  -- traban uno al otro.
  perform 1 from public.ordenes_trabajo where id in (p_orden, p_otra) order by id for update;
  select * into a from public.ordenes_trabajo where id = p_orden;
  select * into b from public.ordenes_trabajo where id = p_otra;
  if a.id is null or b.id is null then raise exception 'No se encontró la orden.'; end if;

  -- Otro cambio de cliente después de abrir la pantalla: el mismo envío vuelve con
  -- lo que ya quedó; otro, se recarga.
  select * into d from public.ot_cambios_de_cliente
   where orden_id = p_orden and creado_en > p_version order by creado_en desc limit 1;
  if found then
    if d.tipo = 'INTERCAMBIO' and d.creado_por = public.usuario_actual() and d.motivo = v_motivo
       and d.fecha_entrega_despues is not distinct from p_fecha_entrega
       and exists (select 1 from public.ot_cambios_de_cliente e
                    where e.id = d.pareja_id and e.orden_id = p_otra
                      and e.fecha_entrega_despues is not distinct from p_fecha_entrega_otra) then
      return d.id;  -- el mismo envío, con la respuesta perdida: ya quedó la primera vez
    end if;
    raise exception 'La OT % ya cambió de cliente (a %) después de que abriste la pantalla. Recarga y revisa antes de cambiarla otra vez.',
      a.numero, d.cliente_despues;
  end if;
  select * into d from public.ot_cambios_de_cliente
   where orden_id = p_otra and creado_en > p_version_otra order by creado_en desc limit 1;
  if found then
    raise exception 'La OT % ya cambió de cliente (a %) después de que abriste la pantalla. Recarga y revisa antes de intercambiarla.',
      b.numero, d.cliente_despues;
  end if;

  if a.cotizacion_pdf_id is null or b.cotizacion_pdf_id is null then
    raise exception 'El intercambio es entre dos OT con su venta aprobada. Para pasar la unidad a una venta que todavía no tiene OT, usa «Pasar a otra venta».';
  end if;
  if a.tipo_carroceria_id is null or a.tipo_carroceria_id is distinct from b.tipo_carroceria_id then
    raise exception 'Las OT % y % no son de la misma carrocería: no se intercambian.', a.numero, b.numero;
  end if;
  if a.cliente_id is not distinct from b.cliente_id then
    raise exception 'Las OT % y % son del mismo cliente: no hay nada que intercambiar.', a.numero, b.numero;
  end if;
  -- Lo mismo que mira cada paso, dicho antes con el número de cada OT: si la otra
  -- se cerró o su cliente se desactivó desde que se abrió la ventana, «La OT ya
  -- está cerrada.» no decía cuál.
  if a.estado in ('ENTREGADA','FACTURADA','ANULADA') then
    raise exception 'La OT % ya está cerrada: no se intercambia.', a.numero;
  end if;
  if b.estado in ('ENTREGADA','FACTURADA','ANULADA') then
    raise exception 'La OT % ya está cerrada: elige otra OT.', b.numero;
  end if;
  if exists (select 1 from public.cotizaciones_pdf q join public.clientes k on k.id = q.cliente_id
              where q.id = b.cotizacion_pdf_id and not k.activo) then
    raise exception 'El cliente de la OT % no está activo: la unidad de la OT % no puede pasar a él.', b.numero, a.numero;
  end if;
  if exists (select 1 from public.cotizaciones_pdf q join public.clientes k on k.id = q.cliente_id
              where q.id = a.cotizacion_pdf_id and not k.activo) then
    raise exception 'El cliente de la OT % no está activo: la unidad de la OT % no puede pasar a él.', a.numero, b.numero;
  end if;
  if exists (select 1 from public.cotizaciones_pdf q where q.id in (a.cotizacion_pdf_id, b.cotizacion_pdf_id)
              and (q.estado <> 'APROBADA' or q.archivada_en is not null)) then
    raise exception 'Las dos ventas tienen que estar aprobadas y sin archivar para intercambiar sus unidades.';
  end if;
  -- Las ventas, quietas mientras se cambia (como en «Cambiar de cliente»): una
  -- factura registrada a la vez no se cuela después de la traba.
  perform 1 from public.cotizaciones_pdf where id in (a.cotizacion_pdf_id, b.cotizacion_pdf_id) order by id for update;
  v_traba := public.traba_del_cambio_de_cliente(a.id);
  if v_traba is not null then raise exception 'OT %: %', a.numero, v_traba; end if;
  v_traba := public.traba_del_cambio_de_cliente(b.id);
  if v_traba is not null then raise exception 'OT %: %', b.numero, v_traba; end if;

  select * into ua from public.unidades where id = a.unidad_id;
  select * into ub from public.unidades where id = b.unidad_id;
  select razon_social into v_cli_a from public.clientes where id = a.cliente_id;
  select razon_social into v_cli_b from public.clientes where id = b.cliente_id;
  select r.nombre into v_quien
    from public.usuarios us join public.roles r on r.id = us.rol_id
   where us.id = public.usuario_actual();
  -- La razón social suele terminar en punto («S.A.»): no se le pone otro.
  v_aviso := format('%s intercambió las unidades de las OT %s%s y %s%s: la de la OT %s pasa de %s a %s, y la de la OT %s, de %s a %s Motivo: %s',
               coalesce(v_quien, 'Administración'),
               a.numero, case when nullif(ua.codigo_interno, '') is not null then format(' (código %s)', ua.codigo_interno) else '' end,
               b.numero, case when nullif(ub.codigo_interno, '') is not null then format(' (código %s)', ub.codigo_interno) else '' end,
               a.numero, v_cli_a, v_cli_b, b.numero, v_cli_b, public.con_punto_final(v_cli_a),
               public.con_punto_final(v_motivo))
             || format(' Nuevas fechas de entrega: OT %s, %s; OT %s, %s.',
                  a.numero, to_char(p_fecha_entrega, 'DD/MM/YYYY'), b.numero, to_char(p_fecha_entrega_otra, 'DD/MM/YYYY'));

  v_cot_a := a.cotizacion_pdf_id;
  v_cot_b := b.cotizacion_pdf_id;
  v_unidad_a := coalesce(a.numero_de_unidad, 1);
  v_unidad_b := coalesce(b.numero_de_unidad, 1);
  perform set_config('metalwork.intercambio_aviso', v_aviso, true);
  -- Mientras las dos cambian de venta, la unidad de B tiene un momento dos OT.
  set constraints public.ex_ot_unidad_de_cotizacion deferred;

  -- La primera: la unidad de A pasa a la venta de B, con la unidad que B deja.
  perform set_config('metalwork.intercambio_de', a.id::text, true);
  perform set_config('metalwork.intercambio_pareja', b.id::text, true);
  perform set_config('metalwork.intercambio_unidad', v_unidad_b::text, true);
  perform set_config('metalwork.ultimo_cambio_de_cliente', '', true);
  perform public.editar_ot_con_historial_base(a.id, a.actualizado_en, jsonb_build_object(
    'descripcion', a.descripcion,
    'prioridad', a.prioridad::text,
    'fecha_entrega_comprometida', p_fecha_entrega::text,
    'codigo_interno', coalesce(ua.codigo_interno, ''),
    'marca', coalesce(ua.marca, ''),
    'modelo', coalesce(ua.modelo, ''),
    'unidad_version', ua.actualizado_en,
    'cotizacion_nueva_id', v_cot_b::text), v_motivo);
  v_cambio_a := nullif(current_setting('metalwork.ultimo_cambio_de_cliente', true), '')::uuid;

  -- La segunda: la unidad de B pasa a la venta de A, con la unidad que A dejó.
  select * into b from public.ordenes_trabajo where id = p_otra;
  select * into ub from public.unidades where id = b.unidad_id;
  perform set_config('metalwork.intercambio_de', b.id::text, true);
  perform set_config('metalwork.intercambio_pareja', a.id::text, true);
  perform set_config('metalwork.intercambio_unidad', v_unidad_a::text, true);
  perform set_config('metalwork.ultimo_cambio_de_cliente', '', true);
  perform public.editar_ot_con_historial_base(b.id, b.actualizado_en, jsonb_build_object(
    'descripcion', b.descripcion,
    'prioridad', b.prioridad::text,
    'fecha_entrega_comprometida', p_fecha_entrega_otra::text,
    'codigo_interno', coalesce(ub.codigo_interno, ''),
    'marca', coalesce(ub.marca, ''),
    'modelo', coalesce(ub.modelo, ''),
    'unidad_version', ub.actualizado_en,
    'cotizacion_nueva_id', v_cot_a::text), v_motivo);
  v_cambio_b := nullif(current_setting('metalwork.ultimo_cambio_de_cliente', true), '')::uuid;

  perform set_config('metalwork.intercambio_de', '', true);
  perform set_config('metalwork.intercambio_pareja', '', true);
  perform set_config('metalwork.intercambio_unidad', '', true);
  perform set_config('metalwork.intercambio_aviso', '', true);
  -- Al terminar, cada unidad de cada venta tiene otra vez una sola OT viva.
  set constraints public.ex_ot_unidad_de_cotizacion immediate;
  if v_cambio_a is null or v_cambio_b is null then
    raise exception 'El intercambio no quedó completo: no se cambió ninguna de las dos OT.';
  end if;

  update public.ot_cambios_de_cliente set pareja_id = v_cambio_b where id = v_cambio_a;
  update public.ot_cambios_de_cliente set pareja_id = v_cambio_a where id = v_cambio_b;

  -- Un solo aviso para las dos, a quien se alinea con cualquiera de ellas.
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select us.id, format('Las OT %s y %s intercambiaron sus unidades', a.numero, b.numero), v_aviso,
         '/avisos/cambio-de-cliente/' || v_cambio_a, 'ot_cambios_de_cliente', v_cambio_a
    from public.usuarios us
   where us.activo and us.id <> public.usuario_actual()
     and exists (select 1 from public.frente_para_alinearse(us.id) f
                  where f.frente not like 'VENTAS:%'
                     or us.id in (select q.registrado_por from public.cotizaciones_pdf q where q.id in (v_cot_a, v_cot_b)));

  perform set_config('metalwork.ultimo_cambio_de_cliente', v_cambio_a::text, true);
  return v_cambio_a;
end;
$$;

revoke all on function public.intercambiar_unidades_de_dos_ot(uuid, timestamptz, uuid, timestamptz, date, date, text) from public, anon;
grant execute on function public.intercambiar_unidades_de_dos_ot(uuid, timestamptz, uuid, timestamptz, date, date, text) to authenticated;

-- 6. «Enterado» y lo pendiente ------------------------------------------------------

CREATE OR REPLACE FUNCTION public.marcar_enterado_del_cambio(p_cambio uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo uuid := public.usuario_actual();
  v_frente text;
  v_nombre text;
  v_fila public.ot_cambio_de_cliente_frentes%rowtype;
  c public.ot_cambios_de_cliente%rowtype;
  v_pareja uuid;
  v_marcadas integer := 0;
  v_n integer;
  v_numero text;
  v_numero_pareja text;
begin
  if v_yo is null then raise exception 'Inicia sesión.'; end if;
  select f.frente, f.nombre into v_frente, v_nombre from public.frente_para_alinearse(v_yo) f;
  -- El cambio se toma: si los dos últimos marcan a la vez, el segundo espera y
  -- ve la marca del primero, y quien hizo el cambio recibe su aviso. En el
  -- intercambio se toman los dos cambios, siempre en el mismo orden: si uno marca
  -- desde la OT A y otro desde la B, ni se pierde el aviso ni se traban entre sí
  -- (20261227100000).
  perform 1 from public.ot_cambios_de_cliente
   where id = p_cambio
      or id = (select x.pareja_id from public.ot_cambios_de_cliente x where x.id = p_cambio)
   order by id
     for update;
  select * into c from public.ot_cambios_de_cliente where id = p_cambio;
  if not found then raise exception 'No se encontró el cambio de cliente.'; end if;
  if exists (select 1 from public.ordenes_trabajo where id = c.orden_id and estado = 'ANULADA') then
    raise exception 'La OT de este cambio se anuló: ya no hace falta marcar «Enterado».';
  end if;
  if exists (select 1 from public.ot_cambios_de_cliente d where d.orden_id = c.orden_id and d.creado_en > c.creado_en) then
    raise exception 'La unidad volvió a cambiar de cliente después de este aviso: marca «Enterado» en el cambio vigente.';
  end if;
  select * into v_fila from public.ot_cambio_de_cliente_frentes
   where cambio_id = p_cambio and frente = v_frente for update;
  if v_frente is null or not found then
    raise exception 'Tu puesto no está entre las áreas que se alinean con este cambio.';
  end if;

  -- La otra OT del intercambio, si su cambio sigue vigente: un solo «Enterado»
  -- alinea al puesto con las dos (20261227100000).
  select d.id into v_pareja from public.ot_cambios_de_cliente d
    join public.ordenes_trabajo t on t.id = d.orden_id
   where d.id = c.pareja_id and t.estado <> 'ANULADA'
     and not exists (select 1 from public.ot_cambios_de_cliente e
                      where e.orden_id = d.orden_id and e.creado_en > d.creado_en);
  if v_pareja is not null then
    update public.ot_cambio_de_cliente_frentes
       set enterado_por = v_yo, enterado_en = now()
     where cambio_id = v_pareja and frente = v_frente and enterado_en is null;
    get diagnostics v_marcadas = row_count;
  end if;

  -- Lo que es de esta persona se da por leído, lo haya marcado ella u otro de su
  -- puesto; el aviso del intercambio también si la otra OT volvió a cambiar.
  update public.notificaciones set leida_en = now()
   where usuario_id = v_yo and origen_tabla = 'ot_cambios_de_cliente'
     and origen_id in (p_cambio, c.pareja_id)
     and leida_en is null;

  if v_fila.enterado_en is null then
    update public.ot_cambio_de_cliente_frentes
       set enterado_por = v_yo, enterado_en = now()
     where id = v_fila.id;
    get diagnostics v_n = row_count;
    v_marcadas := v_marcadas + v_n;
  end if;
  if v_marcadas = 0 then
    return v_nombre;  -- ya lo marcó alguien de su puesto: queda como estaba
  end if;

  -- Cuando se alineó el último (en el intercambio, el último de las dos OT),
  -- quien hizo el cambio se entera una vez.
  if not exists (select 1 from public.ot_cambio_de_cliente_frentes
                  where cambio_id in (p_cambio, v_pareja) and enterado_en is null) then
    select numero into v_numero from public.ordenes_trabajo where id = c.orden_id;
    select o.numero into v_numero_pareja
      from public.ot_cambios_de_cliente d join public.ordenes_trabajo o on o.id = d.orden_id
     where d.id = v_pareja;
    perform public.notificar_a_usuario(
      c.creado_por,
      case when v_numero_pareja is not null
           then format('Todas las áreas se alinearon con el intercambio de las OT %s y %s', v_numero, v_numero_pareja)
           when c.tipo = 'INTERCAMBIO'
           then format('Todas las áreas se alinearon con el intercambio de la OT %s', v_numero)
           else format('Todas las áreas se alinearon con el cambio de la OT %s', v_numero) end,
      case when v_numero_pareja is not null
           then format('Las áreas marcaron «Enterado» en las dos OT: la unidad de la OT %s ya es de %s, y la de la OT %s, de %s, para todos.',
                       v_numero, c.cliente_despues, v_numero_pareja, c.cliente_antes)
           else format('Las áreas marcaron «Enterado»: la unidad ya es de %s para todos.', c.cliente_despues) end,
      '/avisos/cambio-de-cliente/' || p_cambio, 'ot_cambios_de_cliente', p_cambio, v_yo);
  end if;
  return v_nombre;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cambios_de_cliente_por_enterarme()
 RETURNS TABLE(cantidad integer, primero uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 1
 SET search_path TO 'public'
AS $function$
  -- El intercambio son dos cambios con un solo aviso: se cuenta una vez (20261227100000).
  select count(distinct coalesce(least(c.id, c.pareja_id), c.id))::integer,
         (array_agg(f.cambio_id order by c.creado_en))[1]
    from public.ot_cambio_de_cliente_frentes f
    join public.ot_cambios_de_cliente c on c.id = f.cambio_id
    join public.ordenes_trabajo o on o.id = c.orden_id
    join public.frente_para_alinearse(public.usuario_actual()) m on m.frente = f.frente
   where f.enterado_en is null
     -- Solo el cambio vigente: el último de una OT que no se anuló.
     and o.estado <> 'ANULADA'
     and not exists (select 1 from public.ot_cambios_de_cliente d
                      where d.orden_id = c.orden_id and d.creado_en > c.creado_en);
$function$;

-- 7. La otra OT del intercambio, para nombrarla -----------------------------------

-- La franja de la OT y la página del aviso decían «con otra OT» sin decir cuál, y
-- el taller trabaja las dos unidades. Se lee aparte de `cambios_de_cliente` para
-- no cambiar lo que esa devuelve. Lo ve quien ve los dos cambios: el aviso ya le
-- nombró las dos OT.
create or replace function public.parejas_de_cambios_de_cliente(p_cambios uuid[])
returns table (cambio_id uuid, pareja_id uuid, orden_id uuid, orden_numero text, vigente boolean, ve_la_ot boolean)
language sql
stable security definer
set search_path to 'public'
as $$
  select c.id, d.id, d.orden_id, o.numero::text,
         o.estado <> 'ANULADA'
           and not exists (select 1 from public.ot_cambios_de_cliente e
                            where e.orden_id = d.orden_id and e.creado_en > d.creado_en),
         public.puede_ver_orden(d.orden_id)
    from public.ot_cambios_de_cliente c
    join public.ot_cambios_de_cliente d on d.id = c.pareja_id
    join public.ordenes_trabajo o on o.id = d.orden_id
   where c.id = any(p_cambios)
     and public.usuario_actual() is not null
     and public.puede_ver_cambio_de_cliente(c.id)
     and public.puede_ver_cambio_de_cliente(d.id);
$$;

revoke all on function public.parejas_de_cambios_de_cliente(uuid[]) from public, anon;
grant execute on function public.parejas_de_cambios_de_cliente(uuid[]) to authenticated;
