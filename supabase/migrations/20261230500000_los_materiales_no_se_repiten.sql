-- Los materiales no se repiten, y dicen quién los vende (2026-12-22).
--
-- StudioGRCI pidió, mirando el inventario: «que no se repita por favor los SKU …
-- y si es factible que salga el nombre del proveedor para las compras».
--
-- Ningún código estaba dos veces, pero sí el mismo producto con dos códigos: el
-- Excel de Almacén con fotos (15/12) se cargó encima del catálogo de setiembre
-- con otros códigos, y lo que ya estaba contado se contó otra vez. «Broca 1/8»
-- (10) y «Broca 1/8 cobaltada» (10) son las mismas diez brocas, y el almacén
-- decía veinte. Y cada máquina tenía su fila (once «Esmeril 7"»), aunque casi
-- todas ya están en Equipos, una por una y con su código.
--
-- Aquí se guarda:
--
--   · `materiales_repetidos`: cada par de materiales que parecen el mismo, con lo
--     que se decidió (se unieron, o son distintos), quién y cuándo.
--   · `almacen_unir_repetidos`: Almacén (`almacen.recibir` y `almacen.ajustar`)
--     une dos códigos en uno y dice cuánto hay en total. El que sobra queda
--     inactivo, con su historial en el kardex: no se borra nada. Lo que las
--     órdenes de compra abiertas pedían de él pasa al que queda, y el saldo se
--     corrige en el kardex con dos filas a la vista (una por código).
--   · `almacen_revisar_repetidos`: «son distintos», o volver a revisarlo.
--   · `proveedores_de_materiales`: quién vende cada material: el de su última
--     orden de compra de planta y, si nunca se compró por el sistema, el que
--     Almacén anotó en su Excel. El que se unió a otro le deja su proveedor. Sin
--     precios.
--
-- Y dos cosas de los datos:
--
--   · Se unen solos los que se llaman exactamente igual y uno de los dos nunca se
--     usó: las máquinas que ya están en Equipos, los ejes, el paquete de muelles y un
--     perno. No cambian ninguna cantidad. El que tuvo un movimiento o un conteo lo
--     mira Almacén, aunque hoy esté en cero.
--   · Los que se parecen pero hay que mirarlos quedan «por ver», para que Almacén
--     diga en la pantalla si son el mismo y cuánto hay. El sistema no lo adivina.
--
-- Deshacer una unión: devolver el material al catálogo en «Materiales» y corregir
-- su cantidad en el inventario. Su par vuelve solo a «por ver», y él recupera su
-- mínimo, su compra por mayor y sus observaciones. El que quedó conserva el mínimo
-- que heredó: si ya no le toca, Almacén lo cambia.

-- ============================================================ la tabla
create table if not exists public.materiales_repetidos (
  id             uuid primary key default gen_random_uuid(),
  repetido_id    uuid not null references public.materiales(id) on delete restrict,
  queda_id       uuid not null references public.materiales(id) on delete restrict,
  estado         text not null default 'POR_VER',
  -- Qué mirar antes de decidir, cuando el parecido no es evidente.
  nota           text,
  saldo_repetido numeric,
  saldo_queda    numeric,
  saldo_final    numeric,
  -- Lo que la unión le quitó o le escribió al repetido (mínimo, compra por mayor
  -- y observaciones), para devolvérselo si vuelve al catálogo.
  antes          jsonb,
  resuelto_por   uuid references public.usuarios(id) on delete set null,
  resuelto_en    timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_materiales_repetidos_estado check (estado in ('POR_VER', 'UNIDO', 'DISTINTOS')),
  constraint ck_materiales_repetidos_dos check (repetido_id <> queda_id),
  constraint ck_materiales_repetidos_nota check (nota is null or char_length(nota) between 1 and 200),
  constraint ck_materiales_repetidos_resuelto check ((estado = 'POR_VER') = (resuelto_en is null)),
  constraint ck_materiales_repetidos_saldos check (estado <> 'UNIDO' or (saldo_repetido is not null and saldo_queda is not null and saldo_final is not null))
);
comment on table public.materiales_repetidos is
  'Pares de materiales del catálogo que parecen el mismo producto con dos códigos: POR_VER, UNIDO (el repetido quedó inactivo y lo suyo pasó al que queda) o DISTINTOS. Los decide Almacén con almacen_unir_repetidos y almacen_revisar_repetidos. Migración 20261230500000.';

-- Un par, una vez, se mire por donde se mire; y un material se une una sola vez.
create unique index if not exists uq_materiales_repetidos_par
  on public.materiales_repetidos (least(repetido_id, queda_id), greatest(repetido_id, queda_id));
create unique index if not exists uq_materiales_repetidos_unido
  on public.materiales_repetidos (repetido_id) where estado = 'UNIDO';
-- Las llaves foráneas llevan el suyo. Cumplen (a) de la skill `datos` › «Lo que
-- ya se midió» (ningún índice entero empieza por ellas) y (b): el proveedor se
-- busca siguiendo `queda_id` hacia los que se le unieron, y la unión busca el
-- par por cualquiera de los dos.
create index if not exists ix_materiales_repetidos_repetido on public.materiales_repetidos (repetido_id);
create index if not exists ix_materiales_repetidos_queda on public.materiales_repetidos (queda_id);

alter table public.materiales_repetidos enable row level security;
revoke all on public.materiales_repetidos from public, anon, authenticated;
grant select on public.materiales_repetidos to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'materiales_repetidos'
                    and policyname = 'ver_materiales_repetidos') then
    create policy ver_materiales_repetidos on public.materiales_repetidos for select to authenticated using (false);
  end if;
end $$;
-- La ve quien ve el inventario. Nadie escribe directo: van las funciones de
-- abajo, y por eso no hay grant de insert, update ni delete.
alter policy ver_materiales_repetidos on public.materiales_repetidos to authenticated
  using ((select public.es_admin()) or (select public.tiene_permiso('almacen.ver')));

do $$ begin
  perform public.activar_timestamps('materiales_repetidos');
  perform public.activar_auditoria('materiales_repetidos');
  perform public.activar_registro_de_prueba('materiales_repetidos');
end $$;

-- ============================================================ unir
-- El trabajo de unir, sin permiso ni pantalla: lo llaman la función de Almacén y
-- la unión de los iguales de esta migración. `p_total` va en la unidad del que
-- queda. Devuelve en cuántas órdenes de compra cambió el material.
create or replace function public.unir_repetidos_interno(p_repetido uuid, p_queda uuid, p_total numeric, p_por uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare
  v_r        public.materiales%rowtype;
  v_q        public.materiales%rowtype;
  v_saldo_r  numeric;
  v_saldo_q  numeric;
  v_dicho    text;
  v_par      uuid;
  v_ordenes  integer;
  v_unidad   boolean;
  v_precio   record;
  v_antes    jsonb;
begin
  -- Los dos, en el mismo orden para que dos uniones a la vez no se esperen una a la otra.
  perform 1 from public.materiales m where m.id in (p_repetido, p_queda) order by m.id for update;
  select * into v_r from public.materiales m where m.id = p_repetido;
  if not found or not v_r.activo then
    raise exception 'El material que se une ya no está activo: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_q from public.materiales m where m.id = p_queda;
  if not found or not v_q.activo then
    raise exception 'El material que queda ya no está activo: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_r.revision_almacen_pendiente or v_q.revision_almacen_pendiente then
    raise exception '«%» todavía está por revisar en el kardex: revísalo ahí primero.',
      case when v_r.revision_almacen_pendiente then v_r.descripcion else v_q.descripcion end using errcode = 'check_violation';
  end if;
  if v_r.de_oficina then
    raise exception '«%» es de la base de oficina, que lleva Administración: no se une desde Almacén.', v_r.descripcion
      using errcode = 'check_violation';
  end if;
  -- La foto de un material no pasa a otro: queda el que la tiene.
  if exists (select 1 from public.material_fotos f where f.material_id = p_repetido and f.quitada_en is null)
     and not exists (select 1 from public.material_fotos f where f.material_id = p_queda and f.quitada_en is null) then
    raise exception '«%» (%) es el que tiene la foto: tiene que quedar ese.', v_r.descripcion, v_r.codigo using errcode = 'check_violation';
  end if;

  -- Lo que alguien espera con el código que se va se termina primero con él.
  select string_agg(distinct r.numero, ', ') into v_dicho
    from public.requerimiento_lineas l join public.requerimientos r on r.id = l.requerimiento_id
   where l.material_id = p_repetido and r.estado not in ('ENTREGADO', 'ANULADO');
  if v_dicho is not null then
    raise exception '«%» (%) está pedido en % y sigue abierto: únelo cuando se entregue.', v_r.descripcion, v_r.codigo, v_dicho
      using errcode = 'check_violation';
  end if;
  -- La lista de una unidad ya entregada no se reescribe: queda con el código que
  -- usó. La de un código que todavía no tiene su OT, sí: está por trabajarse.
  select string_agg(distinct s.quien, ', ') into v_dicho
    from (select x.codigo_interno as quien
            from public.codigo_materiales x
            cross join lateral (
              select count(*) filter (where o.estado::text <> 'ANULADA') as suyas,
                     count(*) filter (where o.estado::text not in ('ENTREGADA', 'FACTURADA', 'ANULADA')) as abiertas
                from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
               where public.normalizar_codigo_interno(u.codigo_interno) = public.normalizar_codigo_interno(x.codigo_interno)) c
           where x.material_id = p_repetido and x.quitado_en is null and (c.abiertas > 0 or c.suyas = 0)
          union
          select 'la OT ' || o.numero
            from public.ot_materiales x join public.ordenes_trabajo o on o.id = x.orden_id
           where x.material_id = p_repetido and o.estado::text not in ('ENTREGADA', 'FACTURADA', 'ANULADA')) s;
  if v_dicho is not null then
    raise exception '«%» (%) está en la lista de materiales de %: Diseño lo cambia ahí primero.', v_r.descripcion, v_r.codigo, v_dicho
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.prestamos_entre_codigos x
              where x.material_id = p_repetido and x.estado in ('PENDIENTE', 'REPOSICION_PEDIDA')) then
    raise exception '«%» (%) tiene un préstamo entre códigos por reponer: únelo cuando se reponga.', v_r.descripcion, v_r.codigo
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.accesorios_de_cada_unidad(array[p_repetido]) a where a.saldo > 0)
     or exists (select 1 from public.separado_de_cada_linea(array[p_repetido]) s where s.cantidad > 0) then
    raise exception '«%» (%) tiene algo separado para una unidad: únelo cuando salga.', v_r.descripcion, v_r.codigo
      using errcode = 'check_violation';
  end if;

  -- Lo que viene en camino pasa al que queda. La línea que llegó a medias, o que
  -- el proveedor tiene que reponer, termina con su código: lo que falta de ella no
  -- podría entrar a un material inactivo.
  select string_agg(distinct public.nombre_de_oc(c.numero, c.referencia), ', ') into v_dicho
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    cross join lateral public.cuenta_de_la_linea_de_compra(d.id) l
   where d.material_id = p_repetido and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and l.neto + l.sin_reponer < d.cantidad::numeric
     and exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = d.id);
  if v_dicho is not null then
    raise exception 'De «%» (%) falta llegar una parte de %: únelo cuando llegue.', v_r.descripcion, v_r.codigo, v_dicho
      using errcode = 'check_violation';
  end if;
  -- Lo que el conductor dejó en el almacén no cambia de material: es la evidencia
  -- de lo que trajo. Se valida con su código y después se une.
  select string_agg(distinct public.nombre_de_oc(c.numero, c.referencia), ', ') into v_dicho
    from public.ingresos_pendientes_almacen i
    join public.ordenes_compra_materiales c on c.id = i.orden_compra_id
   where i.material_id = p_repetido and i.estado = 'PENDIENTE' and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA');
  if v_dicho is not null then
    raise exception '«%» (%) ya llegó con % y espera en «Ingresos por validar» del kardex: valídalo y después únelo.', v_r.descripcion, v_r.codigo, v_dicho
      using errcode = 'check_violation';
  end if;
  -- Una compra directa lleva cada material una sola vez: si pide los dos, no se
  -- pueden juntar sus líneas mientras una no llega.
  select string_agg(distinct public.nombre_de_oc(c.numero, c.referencia), ', ') into v_dicho
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
    join public.orden_compra_material_detalles o on o.orden_compra_id = d.orden_compra_id and o.material_id = p_queda
   where d.material_id = p_repetido and d.requerimiento_detalle_id is null and o.requerimiento_detalle_id is null
     and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and not exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = d.id);
  if v_dicho is not null then
    raise exception '«%» y «%» están pedidos los dos en %: únelos cuando llegue.', v_r.descripcion, v_q.descripcion, v_dicho
      using errcode = 'check_violation';
  end if;
  v_unidad := v_r.unidad_medida_id = v_q.unidad_medida_id;
  select count(distinct d.orden_compra_id)::integer into v_ordenes
    from public.orden_compra_material_detalles d
    join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
   where d.material_id = p_repetido and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and not exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = d.id);
  if v_ordenes > 0 and not v_unidad then
    raise exception '«%» viene en una orden de compra y se cuenta en otra unidad que «%»: únelo cuando llegue.', v_r.descripcion, v_q.descripcion
      using errcode = 'check_violation';
  end if;

  v_saldo_r := public.saldo_material_interno(p_repetido);
  v_saldo_q := public.saldo_material_interno(p_queda);

  if v_ordenes > 0 then
    perform public.avisar_material_corregido(p_repetido, 'Almacén unió un material de tus órdenes',
      '«' || v_r.descripcion || '» (' || v_r.codigo || ') era el mismo que «' || v_q.descripcion || '» (' || v_q.codigo
      || '): lo que falta llegar entra con ese código.');
    update public.orden_compra_material_detalles d set material_id = p_queda
      from public.ordenes_compra_materiales c
     where c.id = d.orden_compra_id and d.material_id = p_repetido
       and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
       and not exists (select 1 from public.movimientos_materiales m where m.orden_compra_detalle_id = d.id);
  end if;

  -- El precio con que se valoriza: si el que queda no tiene ninguno, el del otro.
  if v_unidad and p_por is not null
     and not exists (select 1 from public.precio_de_salida(p_queda, now()) p where p.precio is not null) then
    select p.precio, p.moneda into v_precio from public.precio_de_salida(p_repetido, now()) p;
    if v_precio.precio is not null and v_precio.moneda in ('PEN', 'USD') then
      insert into public.valorizaciones_material (id, material_id, precio, moneda, observacion, registrado_por)
      values (gen_random_uuid(), p_queda, round(v_precio.precio, 10), v_precio.moneda,
              'El precio que tenía con el código ' || v_r.codigo || ', que era el mismo material.', p_por);
    end if;
  end if;

  update public.materiales q
     set stock_minimo     = case when v_unidad then coalesce(q.stock_minimo, v_r.stock_minimo) else q.stock_minimo end,
         compra_por_mayor = case when v_unidad then coalesce(q.compra_por_mayor, v_r.compra_por_mayor) else q.compra_por_mayor end,
         subfamilia_id    = case when q.categoria_id = v_r.categoria_id then coalesce(q.subfamilia_id, v_r.subfamilia_id) else q.subfamilia_id end
   where q.id = p_queda;
  -- Sin mínimo: que quede en 0 no es que se acabó, y no debe avisar que hay que comprarlo.
  -- Lo que se le quita queda en su par. Si las observaciones no caben, se corta lo de antes, no a cuál se unió.
  v_dicho := 'Se unió a «' || v_q.descripcion || '» (' || v_q.codigo || ') el '
             || to_char(now() at time zone 'America/Lima', 'DD/MM/YYYY') || ': era el mismo material.';
  v_dicho := concat_ws(' · ', nullif(left(btrim(v_r.observaciones), greatest(1000 - char_length(v_dicho) - 3, 0)), ''), left(v_dicho, 1000));
  v_antes := jsonb_build_object('stock_minimo', v_r.stock_minimo, 'compra_por_mayor', v_r.compra_por_mayor,
                                'observaciones', v_r.observaciones, 'quedo', v_dicho);
  update public.materiales m
     set activo = false, stock_minimo = null, compra_por_mayor = null, observaciones = v_dicho
   where m.id = p_repetido;
  update public.notificaciones n set leida_en = now()
   where n.origen_tabla = 'materiales' and n.origen_id = p_repetido and n.leida_en is null
     and n.titulo like 'Stock bajo%';

  -- El par, ya decidido: el que esperaba, o uno nuevo.
  select x.id into v_par from public.materiales_repetidos x
   where least(x.repetido_id, x.queda_id) = least(p_repetido, p_queda)
     and greatest(x.repetido_id, x.queda_id) = greatest(p_repetido, p_queda);
  if v_par is null then
    v_par := gen_random_uuid();
    insert into public.materiales_repetidos (id, repetido_id, queda_id, estado, saldo_repetido, saldo_queda, saldo_final, antes, resuelto_por, resuelto_en)
    values (v_par, p_repetido, p_queda, 'UNIDO', v_saldo_r, v_saldo_q, p_total, v_antes, p_por, now());
  else
    update public.materiales_repetidos x
       set repetido_id = p_repetido, queda_id = p_queda, estado = 'UNIDO',
           saldo_repetido = v_saldo_r, saldo_queda = v_saldo_q, saldo_final = p_total, antes = v_antes,
           resuelto_por = p_por, resuelto_en = now()
     where x.id = v_par;
  end if;

  -- Otro que también parecía el mismo se compara desde ahora con el que quedó.
  update public.materiales_repetidos x
     set repetido_id = case when x.repetido_id = p_repetido then p_queda else x.repetido_id end,
         queda_id    = case when x.queda_id = p_repetido then p_queda else x.queda_id end
   where x.estado = 'POR_VER' and p_repetido in (x.repetido_id, x.queda_id) and p_queda not in (x.repetido_id, x.queda_id)
     and not exists (
       select 1 from public.materiales_repetidos y
        where p_queda in (y.repetido_id, y.queda_id)
          and (case when x.repetido_id = p_repetido then x.queda_id else x.repetido_id end) in (y.repetido_id, y.queda_id));

  -- El saldo, a la vista en el kardex y en «Cambios»: una corrección por código.
  if v_saldo_r <> 0 then
    insert into public.conteos_inventario (id, material_id, cantidad_fisica, ajuste, motivo, registrado_por, lote_id, clase, saldo_antes)
    values (gen_random_uuid(), p_repetido, 0, -v_saldo_r,
            left('Era el mismo material que ' || v_q.codigo || ' «' || v_q.descripcion || '»: se unieron y su saldo se lleva ahí.', 300),
            p_por, v_par, 'CORRECCION', v_saldo_r);
  end if;
  if p_total <> v_saldo_q then
    insert into public.conteos_inventario (id, material_id, cantidad_fisica, ajuste, motivo, registrado_por, lote_id, clase, saldo_antes)
    values (gen_random_uuid(), p_queda, p_total, p_total - v_saldo_q,
            left('Se le unió ' || v_r.codigo || ' «' || v_r.descripcion || '», que era el mismo material: esto es lo que hay de los dos.', 300),
            p_por, v_par, 'CORRECCION', v_saldo_q);
  end if;
  return v_ordenes;
end;
$$;
revoke all on function public.unir_repetidos_interno(uuid, uuid, numeric, uuid) from public, anon, authenticated;
comment on function public.unir_repetidos_interno(uuid, uuid, numeric, uuid) is
  'Une dos materiales que son el mismo: lo que viene en camino, el mínimo, el precio y el saldo pasan al que queda, y el otro queda inactivo con su historial. Sin permiso: la llama almacen_unir_repetidos (migración 20261230500000).';

create or replace function public.almacen_unir_repetidos(
  p_repetido uuid, p_queda uuid, p_total numeric, p_saldo_repetido numeric, p_saldo_queda numeric)
returns table (codigo text, descripcion text, unidad text, total numeric, ordenes integer)
language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare
  v_yo      uuid := public.usuario_actual();
  v_par     public.materiales_repetidos%rowtype;
  v_ordenes integer := 0;
  v_saldo   numeric;
begin
  perform public.exigir_permiso('almacen.recibir');
  perform public.exigir_permiso('almacen.ajustar');
  if p_repetido is null or p_queda is null or p_repetido = p_queda or p_saldo_repetido is null or p_saldo_queda is null then
    raise exception 'No se pudo leer qué materiales se unen. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if p_total is null or p_total < 0 or p_total <> round(p_total, 3) or p_total > 9999999999 then
    raise exception 'Escribe cuánto hay en total: de 0 en adelante, con hasta 3 decimales.' using errcode = 'check_violation';
  end if;
  perform 1 from public.materiales m where m.id in (p_repetido, p_queda) order by m.id for update;

  -- El mismo envío otra vez: lo que ya quedó.
  select * into v_par from public.materiales_repetidos x where x.repetido_id = p_repetido and x.estado = 'UNIDO';
  if found then
    if v_par.queda_id <> p_queda or v_par.resuelto_por is distinct from v_yo then
      raise exception 'Ese material ya se unió a otro: vuelve a cargar la pantalla.' using errcode = 'unique_violation';
    end if;
    if v_par.saldo_final <> p_total or v_par.saldo_repetido <> p_saldo_repetido or v_par.saldo_queda <> p_saldo_queda then
      raise exception 'Esta unión ya quedó registrada la primera vez que la enviaste, con % en total: recarga la pantalla para ver cómo quedó.',
        trim_scale(v_par.saldo_final) using errcode = 'unique_violation';
    end if;
  else
    -- La cantidad se decidió mirando estos saldos: si uno se movió, se mira otra vez.
    v_saldo := public.saldo_material_interno(p_repetido);
    if v_saldo <> p_saldo_repetido or public.saldo_material_interno(p_queda) <> p_saldo_queda then
      raise exception 'El saldo de uno de los dos cambió mientras lo mirabas: revisa cuánto hay antes de unirlos.'
        using errcode = 'check_violation';
    end if;
    v_ordenes := public.unir_repetidos_interno(p_repetido, p_queda, p_total, v_yo);
  end if;
  return query
    select m.codigo::text, m.descripcion::text, um.codigo::text, p_total, v_ordenes
      from public.materiales m left join public.unidades_medida um on um.id = m.unidad_medida_id
     where m.id = p_queda;
end;
$$;
revoke all on function public.almacen_unir_repetidos(uuid, uuid, numeric, numeric, numeric) from public, anon;
grant execute on function public.almacen_unir_repetidos(uuid, uuid, numeric, numeric, numeric) to authenticated;
comment on function public.almacen_unir_repetidos(uuid, uuid, numeric, numeric, numeric) is
  'Almacén une dos códigos del mismo material (almacen.recibir y almacen.ajustar) y dice cuánto hay en total. El repetido queda inactivo con su historial; el saldo se corrige en el kardex. Migración 20261230500000.';

-- ============================================================ son distintos
create or replace function public.almacen_revisar_repetidos(p_uno uuid, p_otro uuid, p_distintos boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_par    public.materiales_repetidos%rowtype;
  v_estado text := case when p_distintos then 'DISTINTOS' else 'POR_VER' end;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_uno is null or p_otro is null or p_uno = p_otro or p_distintos is null
     or (select count(*) from public.materiales m where m.id in (p_uno, p_otro)) <> 2 then
    raise exception 'No se pudo leer qué materiales son. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  perform 1 from public.materiales m where m.id in (p_uno, p_otro) order by m.id for update;
  select * into v_par from public.materiales_repetidos x
   where least(x.repetido_id, x.queda_id) = least(p_uno, p_otro)
     and greatest(x.repetido_id, x.queda_id) = greatest(p_uno, p_otro);
  if found and v_par.estado = 'UNIDO' then
    raise exception 'Esos dos ya se unieron: vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if not found then
    -- Dos con el mismo nombre que la pantalla encontró sola: el par nace aquí.
    insert into public.materiales_repetidos (repetido_id, queda_id, estado, resuelto_por, resuelto_en)
    values (p_uno, p_otro, v_estado,
            case when p_distintos then v_yo end, case when p_distintos then now() end);
  elsif v_par.estado <> v_estado then
    update public.materiales_repetidos x
       set estado = v_estado,
           resuelto_por = case when p_distintos then v_yo end,
           resuelto_en = case when p_distintos then now() end
     where x.id = v_par.id;
  end if;
  return v_estado;
end;
$$;
revoke all on function public.almacen_revisar_repetidos(uuid, uuid, boolean) from public, anon;
grant execute on function public.almacen_revisar_repetidos(uuid, uuid, boolean) to authenticated;
comment on function public.almacen_revisar_repetidos(uuid, uuid, boolean) is
  'Almacén (almacen.recibir) dice que dos materiales parecidos son distintos, o los devuelve a «por ver». Migración 20261230500000.';

-- El repetido que alguien devuelve al catálogo («Materiales», Diseño) vuelve a
-- estar dos veces: su par vuelve a «por ver», y él recupera lo que la unión le
-- quitó (el mínimo, la compra por mayor) y deja de decir que se unió a otro. Lo
-- que alguien le haya escrito después se respeta.
create or replace function public.fn_repetido_vuelve_al_catalogo()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_par   public.materiales_repetidos%rowtype;
  v_queda uuid;
  v_sigue uuid;
begin
  select * into v_par from public.materiales_repetidos x where x.repetido_id = new.id and x.estado = 'UNIDO';
  if not found then return null; end if;
  -- Si el que quedó también se unió a otro después, se compara con ese.
  v_queda := v_par.queda_id;
  loop
    select x.queda_id into v_sigue from public.materiales_repetidos x where x.repetido_id = v_queda and x.estado = 'UNIDO';
    exit when v_sigue is null;
    v_queda := v_sigue;
  end loop;
  if exists (select 1 from public.materiales_repetidos x
              where x.id <> v_par.id and new.id in (x.repetido_id, x.queda_id) and v_queda in (x.repetido_id, x.queda_id)) then
    v_queda := v_par.queda_id;
  end if;
  update public.materiales_repetidos x
     set queda_id = v_queda, estado = 'POR_VER',
         saldo_repetido = null, saldo_queda = null, saldo_final = null, antes = null, resuelto_por = null, resuelto_en = null
   where x.id = v_par.id;
  update public.materiales m
     set stock_minimo     = coalesce(m.stock_minimo, (v_par.antes ->> 'stock_minimo')::numeric),
         compra_por_mayor = coalesce(m.compra_por_mayor, (v_par.antes ->> 'compra_por_mayor')::numeric),
         observaciones    = case when m.observaciones = v_par.antes ->> 'quedo' then v_par.antes ->> 'observaciones' else m.observaciones end
   where m.id = new.id;
  return null;
end;
$$;
revoke all on function public.fn_repetido_vuelve_al_catalogo() from public, anon, authenticated;
create or replace trigger trg_repetido_vuelve_al_catalogo
  after update of activo on public.materiales
  for each row when (new.activo and not old.activo)
  execute function public.fn_repetido_vuelve_al_catalogo();

-- ============================================================ quién lo vende
-- En plpgsql: la llaman varias pantallas y su plan se guarda (skill `datos` › Rendimiento).
create or replace function public.proveedores_de_materiales()
returns table (material_id uuid, proveedor text, proveedor_id uuid, orden text, comprado_en timestamptz, del_catalogo text)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('almacen.ver') or public.tiene_permiso('compras.ver')) then
    raise exception 'No tienes permiso para ver a quién se le compra cada material.' using errcode = 'insufficient_privilege';
  end if;
  return query
  with recursive grupo as (
    -- Cada material activo con los repetidos que se le unieron, también en cadena.
    select m.id as material_id, m.id as de, 0 as nivel from public.materiales m where m.activo
    union all
    select g.material_id, r.repetido_id, g.nivel + 1
      from grupo g join public.materiales_repetidos r on r.queda_id = g.de and r.estado = 'UNIDO'
     where g.nivel < 10
  ), lineas as (
    select coalesce(d.material_id, om.material_id) as de, c.proveedor, c.proveedor_id, c.creado_en, c.id,
           public.nombre_de_oc(c.numero, c.referencia) as orden
      from public.orden_compra_material_detalles d
      join public.ordenes_compra_materiales c on c.id = d.orden_compra_id
      left join public.requerimiento_material_detalles rd on rd.id = d.requerimiento_detalle_id
      left join public.ot_materiales om on om.id = rd.ot_material_id
     -- La compra propia de un área administrativa la ve solo esa área.
     where c.area_id is null and c.anulada_en is null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
  ), comprado as (
    select distinct on (g.material_id) g.material_id, upper(btrim(l.proveedor)) as proveedor, l.proveedor_id, l.orden, l.creado_en
      from grupo g join lineas l on l.de = g.de
     order by g.material_id, l.creado_en desc, l.id
  ), anotado as (
    -- «IMPLEMENTOS//SOLUTRA» → «IMPLEMENTOS / SOLUTRA».
    select distinct on (g.material_id) g.material_id,
           upper(btrim(regexp_replace(f.proveedor_original, '\s*/+\s*', ' / ', 'g'))) as proveedor
      from grupo g join public.catalogo_almacen_fuente f on f.material_id = g.de
     where nullif(btrim(f.proveedor_original), '') is not null
     order by g.material_id, g.nivel, f.fila_excel
  )
  select coalesce(c.material_id, a.material_id), c.proveedor, c.proveedor_id, c.orden, c.creado_en, a.proveedor
    from comprado c full join anotado a on a.material_id = c.material_id;
end;
$$;
revoke all on function public.proveedores_de_materiales() from public, anon;
grant execute on function public.proveedores_de_materiales() to authenticated;
comment on function public.proveedores_de_materiales() is
  'A quién se le compra cada material activo: el proveedor de su última orden de compra de planta (con cuál) y el que Almacén anotó en su Excel. Hereda los de los repetidos que se le unieron. Sin precios. La ve quien ve el almacén o las compras. Migración 20261230500000.';

-- ============================================================ los que hay que mirar
-- Se reaplica sin efecto: el par que ya está se queda como lo dejó Almacén.
insert into public.materiales_repetidos (repetido_id, queda_id, nota)
select r.id, q.id, v.nota
  from (values
    -- Bisagras: uno dice «con aleta» y el otro «sin aleta», con la misma medida y el mismo saldo.
    ('CI-AL-00007', 'CI-AL-00015', 'Uno dice «sin aleta» y el otro «con aleta».'),
    ('CI-AL-00006', 'CI-AL-00014', 'Uno dice «con aleta» y el otro «sin aleta, con grasera».'),
    -- Las doce brocas, con y sin «cobaltada».
    ('CI-BC-CO-CO-00013', 'CI-BC-CO-CO-00001', null),
    ('CI-BC-CO-CO-00014', 'CI-BC-CO-CO-00002', null),
    ('CI-BC-CO-CO-00015', 'CI-BC-CO-CO-00003', null),
    ('CI-BC-CO-CO-00016', 'CI-BC-CO-CO-00004', null),
    ('CI-BC-CO-CO-00017', 'CI-BC-CO-CO-00005', null),
    ('CI-BC-CO-CO-00018', 'CI-BC-CO-CO-00006', null),
    ('CI-BC-CO-CO-00019', 'CI-BC-CO-CO-00007', null),
    ('CI-BC-CO-CO-00020', 'CI-BC-CO-CO-00008', null),
    ('CI-BC-CO-CO-00021', 'CI-BC-CO-CO-00009', null),
    ('CI-BC-CO-CO-00022', 'CI-BC-CO-CO-00010', null),
    ('CI-BC-CO-CO-00023', 'CI-BC-CO-CO-00011', null),
    ('CI-BC-CO-CO-00024', 'CI-BC-CO-CO-00012', null),
    -- Cintas, sellador, discos y trinquetes.
    ('CI-CT-PA-MA-00001', 'CI-CT-PA-MA-00004', 'Uno dice «automotriz» y el otro no.'),
    ('PROV-5308CBC1D7', 'CI-CT-PA-MA-00004', null),
    ('PROV-97A9531FE3', 'CI-CT-PA-MA-00002', null),
    ('SE-CI-AI-NE-0036', 'CI-AL-00012', null),
    ('PROV-AD3D360E60', 'PQ-AL-00006', null),
    ('PROV-8CD9A1BBE6', 'CI-DC-GR-CT-00005', null),
    ('PROV-A61A8341CC', 'CI-DC-GR-BI-00007', 'Uno dice «desbaste» y el otro «biselar», los dos de 7 x 1/8.'),
    ('AE-AL-00009', 'AE-AL-00020', null),
    -- Aros y llantas.
    ('SS-NE-AC-AM-0001', 'SS-AL-00008', null),
    ('SS-NE-AL-AM-0008', 'SS-AL-00006', null),
    ('SS-NE-AC-EU-0003', 'SS-AL-00007', null),
    ('SS-NE-AL-EU-0006', 'SS-AL-00005', null),
    ('SS-NE-AC-AM-0002', 'SS-AL-00010', null),
    ('SS-NE-AL-AM-0007', 'SS-AL-00004', null),
    ('SS-NE-AC-EU-0004', 'SS-AL-00009', null),
    ('SS-NE-AL-EU-0005', 'SS-AL-00003', null),
    ('SS-NE-AC-AM-0009', 'SS-AL-00002', 'Uno no dice si es americano o europeo.'),
    ('SS-NE-CA-BA-0010', 'SS-NE-CA-BA-0011', 'Uno dice «mixta» y el otro «Balom EUR».'),
    ('SS-NE-CA-DU-0011', 'SS-NE-CA-DU-0012', null),
    -- Cables: el de antes por unidad y el de ahora por rollo de 100 m.
    ('SE-CA-AU-GP-0001', 'SE-CA-AU-GP-0013', null),
    ('SE-CA-AU-GP-0002', 'SE-CA-AU-GP-0016', null),
    ('SE-CA-AU-GP-0003', 'SE-CA-AU-GP-0011', null),
    ('SE-CA-AU-GP-0004', 'SE-CA-AU-GP-0012', null),
    ('SE-CA-AU-GP-0006', 'SE-CA-AU-GP-0015', null),
    ('SE-CA-AU-GP-0007', 'SE-CA-AU-GP-0014', null),
    -- Lo eléctrico.
    ('SE-TU-PV-LU-0009', 'SE-AL-00002', null),
    ('SE-MA-PL-CO-0032', 'SE-AL-00014', null),
    ('SE-MA-PL-CO-0033', 'SE-AL-00013', null),
    ('SE-FA-LED-PL-0012', 'SE-AL-00006', 'Uno dice la marca KTC y el otro no.'),
    ('SE-FA-LED-PL-0010', 'SE-AL-00011', null),
    ('SE-FA-LED-PL-0015', 'SE-FA-LED-PL-0025', null),
    ('SE-FA-LED-PL-0014', 'SE-FA-LED-PL-0023', null),
    ('SE-FA-LED-PL-0013', 'SE-FA-LED-PL-0024', null),
    ('SE-CI-PL-NE-0031', 'PROV-60C3923C4D', null),
    -- Accesorios de la unidad.
    ('AE-ET-AC-PÑ-00002', 'AE-AL-00002', null),
    ('SS-SV-PU-CN-0005', 'AE-AL-00003', 'Uno se cuenta por juego.'),
    ('AE-ET-FE-SD-00001', 'AE-ET-FE-SD-00002', 'Uno dice 4" estándar.'),
    ('AE-ET-PL-AG-00004', 'PROV-3A6ACC665B', 'Uno dice 26 L.'),
    ('SN-MG-PL-NE-00002', 'SN-MG-PL-NE-00004', null),
    ('PROV-C5D9439595', 'IM-IA-GL-GA-00001', null),
    -- Pernería: la fila con foto y la de siempre.
    ('CI-PR-G2-AP-00007-F0496', 'CI-PR-G2-AP-00009', null),
    ('CI-PR-G2-AP-00006-F0488', 'CI-PR-G2-AP-00010', null),
    ('CI-PR-G8-PS-00007', 'CI-PR-G8-PS-00010', null),
    ('CI-PR-G2-PS-00007', 'CI-PR-G2-PS-00009', null),
    ('CI-PR-G8-HX-00001-F0373', 'CI-PR-G8-HX-00015', null),
    ('CI-PR-G2-HX-00001-F0409', 'CI-PR-G2-HX-00016', null),
    ('CI-PR-G2-CC-00001-F0453', 'CI-PR-G2-CC-00010', null),
    -- Lijas circulares: la que llegó en una compra y la del catálogo, por grano.
    ('PROV-3B3D575E5B', 'CI-LJ-NO-OB-00001', 'Uno dice «circular A 275» y el otro «orbital».'),
    ('PROV-C9D73F37F8', 'CI-LJ-NO-OB-00003', 'Uno dice «circular A 275» y el otro «orbital».'),
    ('PROV-3DBE9078DB', 'CI-LJ-NO-OB-00004', 'Uno dice «circular A 275» y el otro «orbital».'),
    ('PROV-E574C32CDC', 'CI-LJ-NO-OB-00005', 'Uno dice «circular A 275» y el otro «orbital».'),
    ('PROV-86BB005EDC', 'CI-LJ-NO-OB-00006', 'Uno dice «circular A 275» y el otro «orbital».'),
    -- Pinturas.
    ('PROV-A9291F9784', 'PQ-PT-LQ-BZ-00001', 'Uno dice la marca Tekno y el otro «roble».'),
    ('PROV-3C43EFAC5A', 'PQ-PT-LQ-GL-00011', 'Uno dice la marca Anypsa y el otro el color.'),
    -- Niples y conectores con la misma medida.
    ('SH-NI-GA-HD-0005', 'SH-NI-GA-HD-0023', null),
    ('SH-NI-GA-HD-0008', 'SH-NI-GA-HD-0023', null),
    ('SH-AL-00005', 'SH-NI-GA-HD-0023', null),
    ('SH-NI-GA-HD-0020', 'SH-NI-GA-HD-0019', null),
    ('SH-NI-GA-CH-0003', 'SH-NI-GA-HD-0022', null),
    ('SH-NI-GA-HD-0009', 'SH-NI-GA-HD-0033', null),
    ('SH-NI-GA-HD-0004', 'SH-NI-GA-HD-0015', null),
    ('SH-NI-GA-HD-0016', 'SH-NI-GA-HD-0017', null),
    ('PROV-A847E26CF3', 'SH-NI-GA-LV-0011', null),
    -- Con el mismo nombre, pero por su código uno sería el de manga corta.
    ('EP-PC-IN-AL-00010', 'EP-PC-IN-AL-00006', 'Por su código, uno puede ser el de manga corta talla XL.'),
    -- Lo que Logística compró y ya estaba en la base de oficina.
    ('PROV-E977A0FA98', 'ADM-UTL-ARC-002', null),
    ('PROV-E5799FDB29', 'ADM-UTL-ESC-005', null)
  ) as v (repetido, queda, nota)
  join public.materiales r on r.codigo = v.repetido and r.activo
  join public.materiales q on q.codigo = v.queda and q.activo
on conflict do nothing;

-- De estas máquinas ninguna está en Equipos (2026-12-22): sus filas del catálogo son
-- lo único que dice cuántas hay. No se unen solas; Almacén las ve con esta nota.
insert into public.materiales_repetidos (repetido_id, queda_id, nota)
select x.id, x.queda, 'Ninguna de estas máquinas está en Equipos: que queden registradas ahí, para no perder cuántas hay.'
  from (select m.id, first_value(m.id) over (partition by upper(regexp_replace(btrim(m.descripcion), '\s+', ' ', 'g')), m.unidad_medida_id
                                             order by m.codigo) as queda
          from public.materiales m
         where m.activo and (m.codigo like 'EM-TA-EL-BH-%' or m.codigo like 'EM-EO-MW-MW-%' or m.codigo like 'EM-TR-EL-ST-%')) x
 where x.id <> x.queda
on conflict do nothing;

-- ============================================================ los iguales, unidos
-- Con el mismo nombre letra por letra, la misma unidad y uno de los dos sin ningún
-- movimiento, conteo ni compra, y sin que nadie lo espere. El que no cumple, o el que
-- la función rechaza, se queda como está y sale en la pantalla para que lo vea
-- Almacén. Ninguna cantidad cambia: el total es lo que ya decía el que queda.
do $$
declare
  p record;
  v_unidos integer := 0;
begin
  for p in
    -- Los ejes y los muelles quedan con el código que tiene el saldo, el mínimo o la compra.
    select r.id as repetido, q.id as queda
      from (values
        ('AE-ET-AC-AM-00017', 'SM-ET-AC-AM-0004'),
        ('AE-ET-AC-PÑ-00015', 'SM-ET-AC-AM-0002'),
        ('AE-ET-AC-EU-00016', 'SM-ET-AC-EU-0003'),
        ('AE-ET-AC-PÑ-00014', 'SM-ET-AC-EU-0001'),
        ('AE-ET-AC-MU-00018', 'SM-ET-AC-MU-0006'),
        ('CI-PR-G8-HX-00003-F0386', 'CI-PR-G8-HX-00001-F0384')
      ) as v (repetido, queda)
      join public.materiales r on r.codigo = v.repetido and r.activo
      join public.materiales q on q.codigo = v.queda and q.activo
     where upper(regexp_replace(btrim(r.descripcion), '\s+', ' ', 'g')) = upper(regexp_replace(btrim(q.descripcion), '\s+', ' ', 'g'))
       and r.unidad_medida_id = q.unidad_medida_id
    union all
    -- Las máquinas: una fila por modelo, la del primer código. Las que no están en
    -- Equipos ya tienen su par «por ver», más arriba, y por eso no entran.
    select x.id, x.queda
      from (select m.id, m.codigo,
                   first_value(m.id) over (partition by upper(regexp_replace(btrim(m.descripcion), '\s+', ' ', 'g')), m.unidad_medida_id, m.categoria_id
                                           order by m.codigo) as queda
              from public.materiales m
             where m.activo and m.codigo like 'EM-%') x
     where x.id <> x.queda
  loop
    -- Solo los que nunca se usaron: al que tuvo un movimiento, un conteo o una compra
    -- lo mira Almacén. Y el par que ya tiene su fila, de un lado o del otro, tampoco:
    -- volver a correr esto no deshace lo que alguien decidió.
    if public.saldo_material_interno(p.repetido) <> 0
       or exists (select 1 from public.movimientos_materiales m where m.material_id = p.repetido)
       or exists (select 1 from public.conteos_inventario c where c.material_id = p.repetido)
       or exists (select 1 from public.orden_compra_material_detalles d where d.material_id = p.repetido)
       or exists (select 1 from public.materiales_repetidos x where p.repetido in (x.repetido_id, x.queda_id) and p.queda in (x.repetido_id, x.queda_id)) then
      continue;
    end if;
    begin
      perform public.unir_repetidos_interno(p.repetido, p.queda, public.saldo_material_interno(p.queda), null);
      v_unidos := v_unidos + 1;
    exception when check_violation then
      raise notice 'Sin unir: %', sqlerrm;
    end;
  end loop;
  raise notice 'Materiales iguales unidos: %', v_unidos;
end $$;
