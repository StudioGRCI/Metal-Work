-- El préstamo entre códigos, con su reposición por RQ (entrega 4 del inventario
-- por familia, pedido de StudioGRCI del 2026-12-09).
--
-- Almacén a veces tiene que sacar para una unidad lo que ya está separado para
-- otra: el material de un RQ que todavía no se recoge, o el accesorio que entró
-- para otro código. Hasta hoy eso no quedaba en ningún lado: la salida de un
-- consumible pasaba sin decir de quién era, el accesorio no salía, y el código
-- dueño se quedaba sin lo suyo sin que nadie pidiera reponerlo.
--
-- Desde aquí, la salida que pasa de lo que sale «sin tocar lo de otros» se
-- registra como préstamo: dice de qué código se tomó y cuánto, con su motivo.
-- Requerimientos recibe el aviso y registra (o enlaza) el RQ de reposición para
-- el código dueño. Cuando ese RQ queda listo en almacén, lo que llegó vuelve a
-- ser del dueño: el préstamo queda repuesto y el RQ de reposición se da por
-- entregado sin salida (lo que llegó se queda en el almacén para el dueño).
--
-- Decisiones del plan (aprobadas el 2026-12-09):
-- * 5: Almacén lo registra con motivo, sin visto previo; avisa a Requerimientos
--   y a Gerencia (por `codigos_internos.cerrar`, que solo tiene Gerencia: el
--   préstamo mueve costo entre códigos).
-- * 6: el RQ de reposición es del código dueño.
-- * El costo cae en quien usó: la salida va al código que recibe, como siempre.
--
-- Mientras el préstamo está abierto, lo prestado no se cuenta dos veces:
-- `separado_de_cada_linea` le quita a cada línea del dueño lo que se le prestó,
-- y `accesorios_de_cada_unidad` le descuenta al dueño (y no a quien lo recibió)
-- el accesorio prestado. Las dos devuelven las mismas columnas que antes.
--
-- Quién lee los préstamos: Almacén y Gerencia (`almacen.ver`) y Requerimientos
-- (`requerimientos.validar`, que solo tiene ese puesto; `requerimientos.emitir`
-- lo tiene también el colaborador de Diseño, que pide para una OT y no lleva la
-- reposición).

-- ============================================================ guarda
-- Se reemplazan tres funciones que vienen de migraciones anteriores: si en esta
-- base se cambiaron a mano, no se pisan.
do $$
declare
  conocidas constant jsonb := '{
    "registrar_salida_material(uuid,uuid,numeric,uuid,text,text,text,text,uuid)": ["2e3093fd45d5e15edf746dfd13b30a9f", "355e526092c35f571f0df872c6111ceb"],
    "separado_de_cada_linea(uuid[])": ["146a1ee6d3d85eec370108c4aa2eee17", "4cd4066c2649e0945c7c0e2241b63052"],
    "accesorios_de_cada_unidad(uuid[])": ["3faa397d48ceae356bc22523a0fb4384", "0dcb44887ee4f2e66e438a97ec475af0"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- ============================================================ el permiso
insert into public.permisos (codigo, modulo, descripcion) values
  ('almacen.prestar', 'Almacén',
   'Sacar para un código lo que está separado para otro, como préstamo que se repone por RQ')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'almacen.prestar' from public.roles r
 where r.codigo = 'ALMACENERO'
on conflict do nothing;

-- ============================================================ la tabla
create table if not exists public.prestamos_entre_codigos (
  id                          uuid primary key default gen_random_uuid(),
  material_id                 uuid not null references public.materiales(id) on delete restrict,
  cantidad                    numeric not null check (cantidad > 0 and cantidad = round(cantidad, 3)),
  -- Los dos, como los guarda el costeo (`normalizar_codigo_interno`).
  codigo_dueno                text not null,
  codigo_destino              text not null,
  -- La salida del kardex con que salió. Una salida puede tomar de varios dueños.
  movimiento_id               uuid not null references public.movimientos_materiales(id) on delete restrict,
  -- Las líneas de RQ del dueño a las que se les tomó, congeladas al prestar:
  -- [{"linea": uuid, "cantidad": número}]. Vacío si era un accesorio que el
  -- dueño tenía por el kardex y no por un RQ.
  lineas                      jsonb not null default '[]'::jsonb check (jsonb_typeof(lineas) = 'array'),
  -- Si era un accesorio al prestarlo: su cuenta va por el kardex del código.
  de_accesorios               boolean not null,
  motivo                      text not null check (char_length(btrim(motivo)) between 10 and 300),
  estado                      text not null default 'PENDIENTE'
                              check (estado in ('PENDIENTE', 'REPOSICION_PEDIDA', 'REPUESTO', 'ANULADO')),
  requerimiento_reposicion_id uuid references public.requerimientos(id) on delete restrict,
  enlazado_por                uuid references public.usuarios(id) on delete set null,
  enlazado_en                 timestamptz,
  registrado_por              uuid references public.usuarios(id) on delete set null,
  registrado_en               timestamptz not null default now(),
  repuesto_en                 timestamptz,
  anulado_por                 uuid references public.usuarios(id) on delete set null,
  anulado_en                  timestamptz,
  anulado_motivo              text,
  creado_en                   timestamptz not null default now(),
  actualizado_en              timestamptz not null default now(),
  constraint ck_prestamo_codigos_distintos check (codigo_dueno <> codigo_destino),
  -- Pendiente, sin RQ; con la reposición pedida o ya repuesto, con su RQ.
  constraint ck_prestamo_reposicion check (
    (estado in ('PENDIENTE', 'ANULADO') and requerimiento_reposicion_id is null)
    or (estado = 'REPOSICION_PEDIDA' and requerimiento_reposicion_id is not null and repuesto_en is null)
    or (estado = 'REPUESTO' and requerimiento_reposicion_id is not null and repuesto_en is not null)),
  constraint ck_prestamo_anulado check ((estado = 'ANULADO') = (anulado_en is not null)
                                        and (anulado_en is null or char_length(btrim(coalesce(anulado_motivo, ''))) between 10 and 300)),
  constraint uq_prestamo_por_salida_y_dueno unique (movimiento_id, codigo_dueno)
);

-- Llaves foráneas: `movimiento_id` la cubre la única de arriba (primera columna).
-- `material_id` sí lleva índice: `prestamos_abiertos` y el stock filtran por
-- material (b de la skill `datos`). `requerimiento_reposicion_id`: un RQ repone
-- un solo préstamo, y el cierre busca por él (b); la única la cubre entera.
create index if not exists idx_prestamos_entre_codigos_material on public.prestamos_entre_codigos(material_id);
create unique index if not exists uq_prestamo_rq_de_reposicion
  on public.prestamos_entre_codigos(requerimiento_reposicion_id) where requerimiento_reposicion_id is not null;

alter table public.prestamos_entre_codigos enable row level security;
revoke all on public.prestamos_entre_codigos from public, anon, authenticated;
grant select on public.prestamos_entre_codigos to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'prestamos_entre_codigos'
                  and policyname = 'prestamos_entre_codigos_lee') then
    create policy prestamos_entre_codigos_lee on public.prestamos_entre_codigos for select to authenticated
      using (public.es_admin() or public.tiene_permiso('almacen.ver') or public.tiene_permiso('requerimientos.validar'));
  end if;
end $$;

-- Se escribe solo por las funciones de abajo. Un préstamo no se borra: se anula.
create or replace function public.fn_prestamo_no_se_borra()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'Un préstamo entre códigos no se borra: se anula con su motivo.' using errcode = 'check_violation';
end $$;
revoke all on function public.fn_prestamo_no_se_borra() from public, anon, authenticated;
create or replace trigger trg_prestamo_no_se_borra before delete on public.prestamos_entre_codigos
  for each row execute function public.fn_prestamo_no_se_borra();

select public.activar_timestamps('prestamos_entre_codigos');
select public.activar_auditoria('prestamos_entre_codigos');
select public.activar_registro_de_prueba('prestamos_entre_codigos');

-- ============================================================ lo separado, sin lo prestado
create or replace function public.separado_de_cada_linea(p_materiales uuid[])
 RETURNS TABLE(linea uuid, material_id uuid, codigo text, numero text, cantidad numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- Toda línea de un RQ abierto con material o con compra (un insumo escrito a
  -- mano antes del catálogo no tiene material, pero lo que llega de su compra
  -- sí es suyo), y las de los RQ ya entregados que comparten una línea de OC
  -- con uno abierto: el reparto de lo que llega de ella mira también a esos
  -- (los demás entregados no cambian nada y con el tiempo serían todo el
  -- histórico). No se filtra por material: lo comprado puede ser otro.
  with oc_con_rq_abierto as (
    select distinct l.orden_compra_detalle_id as detalle
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
     where l.orden_compra_detalle_id is not null
       and r.estado in ('SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN')
  ),
  lineas as (
    select l.id, l.material_id, l.item, l.cantidad::numeric as cantidad,
           coalesce(l.cantidad_en_stock, 0)::numeric as en_stock,
           l.orden_compra_detalle_id as detalle, r.numero, r.estado, r.creado_en,
           coalesce(public.normalizar_codigo_interno(r.codigo_interno), 'SIN CÓDIGO') as codigo
      from public.requerimiento_lineas l
      join public.requerimientos r on r.id = l.requerimiento_id
     where (l.material_id is not null or l.orden_compra_detalle_id is not null)
       and (r.estado in ('SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN')
            or (r.estado = 'ENTREGADO'
                and l.orden_compra_detalle_id in (select o.detalle from oc_con_rq_abierto o)))
  ),
  -- Cuánto entró al kardex de cada línea de OC, y de qué material es.
  -- Lo que entró y lo que falta comprar se reparten con la misma regla que
  -- `entregado_de_requerimientos` (20261020191000), para que «Stock en almacén»
  -- y el avance del RQ digan lo mismo: si cambia una, cambia la otra.
  recibido as (
    select d.id as detalle, d.material_id,
           coalesce((select sum(case when m.tipo = 'INGRESO' then m.cantidad::numeric else -m.cantidad::numeric end)
                       from public.movimientos_materiales m
                      where m.orden_compra_detalle_id = d.id and m.tipo in ('INGRESO', 'DEVOLUCION_PROVEEDOR')
                        and m.devolucion_de is null), 0) as cantidad
      from public.orden_compra_material_detalles d
     where d.id in (select l.detalle from lineas l where l.detalle is not null)
  ),
  -- Lo que le llegó a cada una, con `llegado_de_la_linea_de_compra`, como el
  -- avance del RQ: lo ya entregado a un insumo cuenta primero (auditor de
  -- funcionamiento, 22/10: con una reposición pendiente esto separaba de más).
  con_llegado as (
    select c.*, coalesce(rc.material_id, c.material_id) as material_comprado,
           coalesce((select x.llegado from public.llegado_de_la_linea_de_compra(c.detalle, coalesce(rc.cantidad, 0)) x
                      where x.linea_id = c.id), 0) as llegado
      from lineas c
      left join recibido rc on rc.detalle = c.detalle
     where c.estado in ('SIN_STOCK', 'EN_ATENCION', 'LISTO_EN_ALMACEN')
  ),
  -- Cada línea abierta en dos partes: la que Almacén separó de su stock, del
  -- material pedido (todo lo que no llegó de la compra, si está listo), y la
  -- que llegó de su compra, del material comprado. Si las dos son del mismo
  -- material, una sola.
  partes as (
    select u.id, u.material_id, u.codigo, u.numero, sum(u.cantidad) as separado, min(u.orden) as orden
      from (select c.id, c.material_id, c.codigo, c.numero, 1 as orden,
                   case when c.estado = 'LISTO_EN_ALMACEN' then c.cantidad - c.llegado else c.en_stock end as cantidad
              from con_llegado c
             where c.material_id is not null
            union all
            select c.id, c.material_comprado, c.codigo, c.numero, 2, c.llegado
              from con_llegado c
             where c.llegado > 0) u
     group by u.id, u.material_id, u.codigo, u.numero
  ),
  -- Lo entregado de cada línea abierta, por material: cada salida con esa
  -- línea, menos lo que de ella volvió. Aparte, lo que salió de lo separado:
  -- sin lo que la salida le descontó a una unidad (de_la_unidad), que no era
  -- de la línea, y que lo devuelto le devuelve primero. Las salidas de antes
  -- de esta migración quedaron anotadas al aplicarla (anotar_salidas_de_antes).
  entregas as (
    select x.id, x.material_id, sum(x.neto) as entregado,
           sum(x.neto - greatest(x.de_la_unidad - x.devuelto, 0)) as de_lo_separado
      from (select s.requerimiento_linea_id as id, s.material_id,
                   coalesce(s.de_la_unidad, 0) as de_la_unidad,
                   s.cantidad::numeric - d.devuelto as neto, d.devuelto
              from public.movimientos_materiales s
              join con_llegado c on c.id = s.requerimiento_linea_id
              cross join lateral (
                select coalesce(sum(d.cantidad::numeric), 0) as devuelto from public.movimientos_materiales d
                 where d.devolucion_de = s.id and d.tipo = 'INGRESO') d
             where s.tipo = 'SALIDA') x
     group by x.id, x.material_id
  ),
  -- Lo que salió de lo separado se descuenta de la parte de su mismo material. Y la
  -- línea entera nunca tiene separado más de lo que le falta entregar (lo
  -- pedido menos todo lo entregado, de cualquier material): lo que sobra se
  -- recorta primero de la parte del pedido, que es stock general, y después de
  -- lo comprado para ella. Así, si Almacén entrega el pedido en vez de lo
  -- comprado, o un tercero, lo que no salió no queda separado para siempre; y
  -- si entrega de otro material antes de que llegue la compra, lo que separó
  -- del pedido sigue siendo de la línea mientras le falte.
  -- Lo que Almacén prestó de la línea a otro código y todavía no se repuso
  -- (`prestamos_entre_codigos`, migración 20261212150000): mientras tanto no
  -- está en el almacén, y la línea no lo tiene separado. Cuando llega la
  -- reposición, vuelve a ser suyo.
  prestado as (
    select x.linea, p.material_id, sum(x.cantidad) as cantidad
      from public.prestamos_entre_codigos p
      cross join lateral jsonb_to_recordset(p.lineas) as x(linea uuid, cantidad numeric)
     where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA')
     group by x.linea, p.material_id
  ),
  restos as (
    select p.id, p.material_id, p.codigo, p.numero, p.orden,
           greatest(p.separado - coalesce(e.de_lo_separado, 0) - coalesce(pr.cantidad, 0), 0) as resto
      from partes p
      left join entregas e on e.id = p.id and e.material_id = p.material_id
      left join prestado pr on pr.linea = p.id and pr.material_id = p.material_id
  ),
  falta as (
    select c.id, greatest(c.cantidad - coalesce(t.entregado, 0), 0) as cantidad
      from con_llegado c
      left join (select e.id, sum(e.entregado) as entregado from entregas e group by e.id) t on t.id = c.id
  )
  select s.linea, s.material_id, s.codigo, s.numero, s.cantidad
    from (select r.id as linea, r.material_id, r.codigo, r.numero,
                 greatest(r.resto - greatest(sum(r.resto) over (partition by r.id) - f.cantidad
                                             - coalesce(sum(r.resto) over (partition by r.id order by r.orden
                                                          rows between unbounded preceding and 1 preceding), 0), 0), 0) as cantidad
            from restos r
            join falta f on f.id = r.id) s
   where p_materiales is null or s.material_id = any(p_materiales)
$function$;

create or replace function public.accesorios_de_cada_unidad(p_materiales uuid[])
 RETURNS TABLE(material_id uuid, codigo text, saldo numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select u.material_id, u.codigo, sum(u.cantidad)
    from (select m.material_id,
                 public.normalizar_codigo_interno(coalesce(m.codigo_interno, o.codigo_interno)) as codigo,
                 case when m.de_la_unidad is not null
                        then -greatest(m.de_la_unidad - coalesce((select sum(d.cantidad::numeric) from public.movimientos_materiales d
                                                                   where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0), 0)
                      when o.de_la_unidad is not null then 0
                      when m.tipo = 'INGRESO' then m.cantidad::numeric
                      else -m.cantidad::numeric end as cantidad
            from public.movimientos_materiales m
            join public.materiales mat on mat.id = m.material_id
            join public.categorias_material cat on cat.id = mat.categoria_id and cat.almacen = 'ACCESORIOS'
            left join public.movimientos_materiales o on o.id = m.devolucion_de
           where p_materiales is null or m.material_id = any(p_materiales)
          -- Lo prestado de otro código y todavía no repuesto (migración
          -- 20261212150000): salió con el código que lo usó, pero lo que faltó
          -- es del dueño. Se le descuenta al dueño y no a quien lo recibió.
          union all
          select p.material_id, x.codigo, x.cantidad
            from public.prestamos_entre_codigos p
            cross join lateral (values (p.codigo_destino, p.cantidad::numeric), (p.codigo_dueno, -p.cantidad::numeric)) as x(codigo, cantidad)
           where p.de_accesorios and p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA')
             and (p_materiales is null or p.material_id = any(p_materiales))) u
   where u.codigo is not null and u.codigo <> 'PLANTA'
   group by u.material_id, u.codigo
$function$;

-- ============================================================ la salida, en dos
-- La salida de siempre pasa a una función interna, que la salida y el préstamo
-- llaman. `p_prestado`: cuánto del accesorio se toma de lo que entró para otra
-- unidad (solo el préstamo lo pasa; la salida, cero). Sin `grant`: nadie la
-- llama por la API.
create or replace function public.salida_de_material_interna(p_id uuid, p_material uuid, p_cantidad numeric, p_unidad uuid, p_codigo text, p_motivo text, p_recibe text, p_foto text, p_requerimiento_linea uuid, p_prestado numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- Como lo junta el costeo, la lista y la unidad: con otra cuenta de un lado,
  -- la unidad del padrón no se encontraba.
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  v_unidad uuid := p_unidad;
  v_coincide uuid[];
  v_existente public.movimientos_materiales%rowtype;
  v_objeto storage.objects%rowtype;
  v_reserva numeric;
  v_libre numeric;
  v_almacen text;
  v_codigo_interno text;
  v_linea public.v_rq_lineas_para_salida%rowtype;
  v_rq_codigo text;
  v_llave text;
  v_reservado_otros numeric;
  v_de_la_unidad numeric;
  v_separado numeric;
  v_cubierto numeric;
  v_cargo_unidad numeric;
  v_codigo_del_rq boolean := false;
  -- El código del RQ, o el de la lista escrito como la placa de un vehículo sin
  -- código: la salida queda en el vehículo y sale con ese código.
  v_codigo_aparte boolean := false;
begin
  if p_id is null or p_material is null or p_cantidad is null or p_cantidad <= 0 or p_cantidad <> round(p_cantidad, 3)
     or length(btrim(coalesce(p_motivo, ''))) not between 3 and 200
     or length(btrim(coalesce(p_recibe, ''))) not between 3 and 160
     or p_foto is null
     or p_foto not in (auth.uid()::text || '/' || p_id::text || '.jpg',
                       auth.uid()::text || '/' || p_id::text || '.png',
                       auth.uid()::text || '/' || p_id::text || '.webp') then
    raise exception 'Indica material, cantidad, motivo, quién recibe y la foto de la salida.';
  end if;

  -- Primero el RQ, compartido: la revisión del stock, la corrección y la
  -- anulación lo toman antes que nada, y la revisión toma después el material
  -- (al asociarlo a un insumo). Si la salida tomaba primero el material, las dos
  -- se quedaban esperando una a la otra. Dos salidas del mismo RQ no se estorban.
  if p_requerimiento_linea is not null then
    select r.codigo_interno into v_rq_codigo
      from public.requerimientos r
      join public.requerimiento_lineas l on l.requerimiento_id = r.id
     where l.id = p_requerimiento_linea
       for share of r;
    if not found then
      raise exception 'Ese ítem de requerimiento no existe: recarga el kardex.';
    end if;
    -- Si no se dijo a qué unidad va, va a la del requerimiento.
    if v_unidad is null and v_codigo is null and public.normalizar_codigo_interno(v_rq_codigo) <> 'PLANTA' then
      v_codigo := public.normalizar_codigo_interno(v_rq_codigo);
      v_codigo_del_rq := true;
    end if;
  end if;

  -- Después el material, y al final el insumo.
  perform 1 from public.materiales where id = p_material and activo for update;
  if not found then raise exception 'El material no está activo.'; end if;

  if (v_unidad is null) = (v_codigo is null) then
    raise exception 'Vincula la salida a un vehículo registrado o escribe el código de la unidad, uno de los dos.';
  end if;

  if v_unidad is not null then
    perform 1 from public.unidades where id = v_unidad and activo;
    if not found then raise exception 'La unidad elegida no existe o está desactivada.'; end if;
  else
    -- De 2 a 60, como el código interno de un RQ: uno de dos letras no dejaba
    -- registrar su salida.
    if length(v_codigo) not between 2 and 60 then
      raise exception 'El código de la unidad debe tener de 2 a 60 caracteres.';
    end if;
    -- Si el código escrito es el de una unidad registrada, la salida se vincula
    -- a ella: así el mismo vehículo no aparece con dos nombres en el kardex.
    -- Con los espacios juntados de los dos lados, como lo muestra la lista.
    select array_agg(u.id) into v_coincide from public.unidades u
     where u.activo and public.normalizar_codigo_interno(u.codigo_interno) = v_codigo;
    -- Si no, la placa: primero como se escribió y, si ningún vehículo la tiene
    -- así, solo por sus letras y números («W22MQ0» o «W22 MQ0» es la W22-MQ0;
    -- escrita así, un accesorio salía hacia un vehículo sin código interno como
    -- si fuera un código nuevo). La salida queda en ese vehículo: así entra
    -- también al costeo de su OT. Con qué código sale:
    -- * El del RQ, si viene de él: es el código del pedido. Lo mismo hacía la
    --   salida de antes (20261013140000) con la placa tal cual.
    -- * El escrito, si es un código de la lista y ningún vehículo de esa placa
    --   tiene código interno: Requerimientos usa la placa como código del
    --   vehículo que todavía no lo tiene, y sin él la salida perdía ese costo.
    --   La lista se arma solo en ese caso: con muchos movimientos tarda segundos.
    -- * Si no, el del vehículo: la placa del que ya tiene código va a su código,
    --   aunque siga en la lista de cuando no lo tenía; si no, el costo del mismo
    --   vehículo se partía según se escribiera la placa.
    -- Dos vehículos con la misma placa (de dos clientes, o una con guion y otra
    -- sin él) no se adivinan: con el código del RQ o de la lista, la salida no
    -- queda en ninguno; escrita, se rechaza (como código nuevo, el costo
    -- quedaba en un código de nadie).
    if v_coincide is null then
      select array_agg(u.id) into v_coincide from public.unidades u
       where u.activo and public.normalizar_codigo_interno(u.placa) = v_codigo;
      if v_coincide is null and regexp_replace(upper(v_codigo), '[^A-Z0-9]', '', 'g') <> '' then
        select array_agg(u.id) into v_coincide from public.unidades u
         where u.activo and regexp_replace(upper(coalesce(u.placa, '')), '[^A-Z0-9]', '', 'g')
                            = regexp_replace(upper(v_codigo), '[^A-Z0-9]', '', 'g');
      end if;
      if v_codigo_del_rq then
        v_codigo_aparte := true;
      elsif v_coincide is not null
         and not exists (select 1 from public.unidades u
                          where u.id = any(v_coincide) and public.normalizar_codigo_interno(u.codigo_interno) is not null) then
        v_codigo_aparte := exists (select 1 from public.codigos_internos_para_elegir() c where c.codigo = v_codigo);
      end if;
      if cardinality(v_coincide) > 1 then
        if not v_codigo_aparte then
          raise exception 'La placa % es de más de un vehículo registrado: elige el vehículo en «Vehículo registrado».', v_codigo;
        end if;
        v_coincide := null;
      end if;
    end if;
    if cardinality(v_coincide) = 1 then
      v_unidad := v_coincide[1];
      if not v_codigo_aparte then v_codigo := null; end if;
    end if;
  end if;

  -- Un reintento del mismo envío (la respuesta no llegó) devuelve la salida que
  -- ya entró, aunque mientras tanto su RQ se haya entregado. Se mira con el
  -- material trabado: si los dos envíos llegan a la vez, el segundo espera al
  -- primero y lo encuentra aquí, en vez de chocar al guardar. Con otro destino
  -- no es un reintento. A una unidad registrada, el código lo pone su
  -- disparador (`fn_destino_movimiento_almacen`): basta con que sea la misma.
  select * into v_existente from public.movimientos_materiales where id = p_id;
  if found then
    if v_existente.registrado_por is distinct from public.usuario_actual() then
      raise exception 'Esa salida ya existe con otros datos. Recarga el kardex.';
    end if;
    if v_existente.tipo = 'SALIDA'
       and v_existente.material_id = p_material and v_existente.cantidad = p_cantidad
       and v_existente.foto_ruta = p_foto and v_existente.recibido_por_nombre = btrim(p_recibe)
       and v_existente.documento_referencia = btrim(p_motivo)
       and v_existente.requerimiento_linea_id is not distinct from p_requerimiento_linea
       and v_existente.unidad_id is not distinct from v_unidad
       and (v_unidad is not null or v_existente.codigo_unidad is not distinct from v_codigo) then
      return p_id;
    end if;
    raise exception 'Esta salida ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.';
  end if;

  -- La línea del requerimiento: viva, con saldo por entregar, y del mismo almacén.
  if p_requerimiento_linea is not null then
    -- Dos salidas a la vez para el mismo insumo: la segunda espera y lee lo
    -- que dejó la primera.
    perform 1 from public.requerimiento_lineas where id = p_requerimiento_linea for update;
    select * into v_linea from public.v_rq_lineas_para_salida where linea_id = p_requerimiento_linea;
    if not found then
      raise exception 'Ese requerimiento ya se entregó o se anuló: recarga el kardex.';
    end if;
    if v_linea.pendiente < p_cantidad then
      raise exception 'El requerimiento % pide % % de «%» y ya se entregó %: quedan % por entregar.',
        v_linea.numero, trim_scale(v_linea.cantidad), v_linea.unidad, v_linea.descripcion, trim_scale(v_linea.entregado), trim_scale(v_linea.pendiente);
    end if;
  end if;

  v_almacen := public.almacen_de_material(p_material);
  -- Lo que llegó de la compra del insumo sale para él aunque Logística lo haya
  -- comprado de otra categoría: es justo lo que se compró para ese pedido.
  if v_linea.almacen is not null and v_almacen is not null and v_linea.almacen <> v_almacen
     and p_material is distinct from v_linea.material_comprado then
    raise exception 'El requerimiento % pide «%» (%), y este material es de %: elige un material de ese almacén.',
      v_linea.numero, v_linea.descripcion, v_linea.categoria, lower(replace(v_almacen, '_', ' '));
  end if;

  -- El código interno para el que sale: el del RQ, el escrito, o el de la unidad.
  -- Con los espacios juntados, como en «Stock en almacén» y en el costeo.
  v_codigo_interno := coalesce(
    nullif(public.normalizar_codigo_interno(v_linea.codigo_interno), 'PLANTA'),
    v_codigo,
    (select public.normalizar_codigo_interno(u.codigo_interno) from public.unidades u where u.id = v_unidad));
  -- PLANTA, OFICINA y TODOS LOS ACTIVOS son códigos, pero no de una unidad: un
  -- accesorio sale a uno de ellos solo si su RQ lo pide así. Sin RQ, o hacia
  -- otro de los tres, Almacén no lo decide por su cuenta. Se comparan solo las
  -- letras y los números: un tabulador, un espacio duro o uno de ancho cero
  -- pegados desde Excel no hacen de «OFICINA» otro código.
  v_llave := regexp_replace(upper(coalesce(v_codigo_interno, '')), '[^A-Z0-9]', '', 'g');
  -- El vehículo elegido (o cuya placa se escribió) sin código interno: el
  -- mensaje de abajo le pedía elegir la unidad, que ya estaba elegida.
  if v_almacen = 'ACCESORIOS' and v_codigo_interno is null and v_unidad is not null then
    raise exception 'La unidad elegida no tiene código interno, y un accesorio sale solo para una unidad con código.';
  end if;
  if v_almacen = 'ACCESORIOS' and (v_codigo_interno is null
     or (v_llave in ('PLANTA', 'OFICINA', 'TODOSLOSACTIVOS')
         and v_llave <> regexp_replace(upper(coalesce(v_rq_codigo, '')), '[^A-Z0-9]', '', 'g'))) then
    raise exception 'Un accesorio sale solo para una unidad con código interno: a PLANTA, OFICINA o todos los activos sale solo si lo pide así su requerimiento. Elige el código de la unidad o el requerimiento que lo pide.';
  end if;

  select * into v_objeto from storage.objects where bucket_id = 'evidencias-almacen' and name = p_foto;
  if not found or v_objeto.owner_id is distinct from auth.uid()::text
     or v_objeto.metadata->>'mimetype' not in ('image/jpeg', 'image/png', 'image/webp')
     or coalesce((v_objeto.metadata->>'size')::bigint, 0) not between 1 and 10485760 then
    raise exception 'Carga una foto válida antes de confirmar la salida.';
  end if;

  -- Lo reservado para solicitudes de OT no se entrega por salida general.
  select coalesce(sum(greatest(coalesce(d.cantidad_stock, case when d.decision_almacen = 'STOCK' then d.cantidad_solicitada else 0 end)
                               + coalesce(s.ingresado, 0) - coalesce(s.cantidad, 0), 0)), 0)
    into v_reserva
    from public.requerimiento_material_detalles d
    join public.ot_materiales om on om.id = d.ot_material_id
    join public.ordenes_trabajo ot on ot.id = om.orden_id
    left join lateral (
      select sum(x.cantidad) filter (where x.tipo = 'DESPACHO') cantidad,
             sum(x.cantidad) filter (where x.tipo = 'INGRESO' and x.origen = 'COMPRA') ingresado
        from public.movimientos_materiales x where x.requerimiento_detalle_id = d.id) s on true
   where om.material_id = p_material and d.decision_almacen in ('STOCK', 'COMPRA') and ot.estado::text <> 'ANULADA';
  v_libre := greatest(public.saldo_registrado_material(p_material) - v_reserva, 0);
  if p_cantidad > v_libre then
    raise exception 'Solo hay % libre de este material; lo demás está reservado para solicitudes de OT o no está en almacén.%', trim_scale(v_libre),
      case when p_requerimiento_linea is not null
           then ' Si llegó de la compra del requerimiento y no está en el kardex, registra antes su ingreso.' else '' end;
  end if;

  -- Un accesorio que entró para una unidad no sale para otra. La misma cuenta
  -- que «Stock en almacén» (accesorios_de_cada_unidad, sección 8).
  if v_almacen = 'ACCESORIOS' then
    select coalesce(sum(greatest(a.saldo, 0)) filter (where a.codigo <> v_codigo_interno), 0),
           coalesce(sum(greatest(a.saldo, 0)) filter (where a.codigo = v_codigo_interno), 0)
      into v_reservado_otros, v_de_la_unidad
      from public.accesorios_de_cada_unidad(array[p_material]) a;
    -- Lo que se presta de otro código (`registrar_prestamo_entre_codigos`) sale
    -- aunque haya entrado para otra unidad: solo por esa cantidad.
    if p_cantidad > v_libre - v_reservado_otros + coalesce(p_prestado, 0) then
      raise exception 'De este accesorio hay % libre para la unidad %: % entró para otras unidades y sale solo para ellas.',
        trim_scale(greatest(v_libre - v_reservado_otros, 0)), v_codigo_interno, trim_scale(v_reservado_otros);
    end if;
    -- Con un RQ de otro código (uno de PLANTA hacia esta unidad), la salida se
    -- lleva primero lo que separó su línea, si de verdad está fuera de lo que
    -- entró para las unidades; después, lo que entró para esta unidad, y lo
    -- demás, de lo libre. Lo de la unidad queda anotado en la salida (sección 8).
    if p_requerimiento_linea is not null
       and v_codigo_interno is distinct from public.normalizar_codigo_interno(v_rq_codigo) then
      select coalesce(sum(s.cantidad), 0) into v_separado
        from public.separado_de_cada_linea(array[p_material]) s
       where s.linea = p_requerimiento_linea;
      v_cubierto := least(p_cantidad, v_separado, greatest(v_libre - v_reservado_otros - v_de_la_unidad, 0));
      v_cargo_unidad := least(p_cantidad - v_cubierto, v_de_la_unidad);
    end if;
  end if;

  insert into public.movimientos_materiales(id, tipo, material_id, cantidad, origen, documento_referencia, registrado_por,
    cantidad_de_stock, foto_ruta, recibido_por_nombre, unidad_id, codigo_unidad, codigo_interno, requerimiento_linea_id, de_la_unidad)
  values (p_id, 'SALIDA', p_material, p_cantidad, 'SALIDA_GENERAL', btrim(p_motivo), public.usuario_actual(),
    p_cantidad, p_foto, btrim(p_recibe), v_unidad, v_codigo, v_codigo_interno, p_requerimiento_linea, v_cargo_unidad);
  return p_id;
end $function$;
revoke all on function public.salida_de_material_interna(uuid, uuid, numeric, uuid, text, text, text, text, uuid, numeric) from public, anon, authenticated;

create or replace function public.registrar_salida_material(p_id uuid, p_material uuid, p_cantidad numeric, p_unidad uuid, p_codigo text, p_motivo text, p_recibe text, p_foto text, p_requerimiento_linea uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.exigir_permiso('almacen.despachar');
  -- Las reglas de la salida están en la interna (migración 20261212150000).
  return public.salida_de_material_interna(p_id, p_material, p_cantidad, p_unidad, p_codigo, p_motivo, p_recibe, p_foto,
                                           p_requerimiento_linea, 0);
end $function$;

-- ============================================================ prestar
-- Una transacción: la salida y el préstamo, o nada. Recibe lo mismo que la
-- salida, más de quién se toma (`p_duenos`: [{"codigo": texto, "cantidad":
-- número}]) y por qué (`p_motivo_prestamo`, de 10 a 300).
--
-- Lo que se presta es lo que falta: la cantidad menos lo que sale «sin tocar
-- lo de otros», con la misma cuenta que la pantalla de la salida (lo libre, lo
-- que separó el ítem del RQ con que sale y lo que entró para su propia unidad).
-- A cada dueño se le toma a lo más lo que tiene separado.
create or replace function public.registrar_prestamo_entre_codigos(
  p_id uuid, p_material uuid, p_cantidad numeric, p_unidad uuid, p_codigo text, p_motivo text, p_recibe text,
  p_foto text, p_requerimiento_linea uuid, p_duenos jsonb, p_motivo_prestamo text
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo uuid := public.usuario_actual();
  v_duenos jsonb := '[]'::jsonb;
  v_d record;
  v_total numeric := 0;
  v_stock record;
  v_mov public.movimientos_materiales%rowtype;
  v_destino text;
  v_rq_codigo text;
  v_libre numeric;
  v_disponible numeric;
  v_de_linea numeric := 0;
  v_de_la_unidad numeric := 0;
  v_de_otras numeric := 0;
  v_puede numeric;
  v_falta numeric;
  v_tiene numeric;
  v_queda numeric;
  v_toma numeric;
  v_lineas jsonb;
  v_l record;
  v_acc boolean;
  v_mat public.materiales%rowtype;
  v_unidad_medida text;
  v_cuantos int;
begin
  -- Prestar es sacar: pide los dos permisos (hoy los tiene solo Almacén).
  perform public.exigir_permiso('almacen.prestar');
  perform public.exigir_permiso('almacen.despachar');
  if p_id is null or p_material is null or p_cantidad is null or p_cantidad <= 0 or p_cantidad <> round(p_cantidad, 3) then
    raise exception 'Indica material y cantidad de la salida.' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_motivo_prestamo, ''))) not between 10 and 300 then
    raise exception 'Cuenta por qué se presta, en 10 a 300 caracteres: lo leen Requerimientos y Gerencia.' using errcode = 'check_violation';
  end if;
  if p_duenos is null or jsonb_typeof(p_duenos) <> 'array' or jsonb_array_length(p_duenos) not between 1 and 10 then
    raise exception 'Elige de qué código se presta.' using errcode = 'check_violation';
  end if;
  -- Los dueños, normalizados como el costeo, sin repetir.
  for v_d in
    select public.normalizar_codigo_interno(x->>'codigo') as codigo,
           case when (x->>'cantidad') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' then (x->>'cantidad')::numeric end as cantidad
      from jsonb_array_elements(p_duenos) x
  loop
    if v_d.codigo is null or v_d.cantidad is null or v_d.cantidad <= 0 or v_d.cantidad <> round(v_d.cantidad, 3) then
      raise exception 'Revisa cuánto se toma de cada código.' using errcode = 'check_violation';
    end if;
    if v_d.codigo in ('PLANTA', 'SIN CÓDIGO') then
      raise exception 'Lo de % no se presta: no tiene una unidad a la que reponerle por RQ.', v_d.codigo using errcode = 'check_violation';
    end if;
    if v_duenos @> jsonb_build_array(jsonb_build_object('codigo', v_d.codigo)) then
      raise exception 'El código % está dos veces en el préstamo.', v_d.codigo using errcode = 'check_violation';
    end if;
    v_duenos := v_duenos || jsonb_build_array(jsonb_build_object('codigo', v_d.codigo, 'cantidad', v_d.cantidad));
    v_total := v_total + v_d.cantidad;
  end loop;

  -- Los candados en el orden de la salida: el RQ, después el material.
  if p_requerimiento_linea is not null then
    select r.codigo_interno into v_rq_codigo
      from public.requerimientos r join public.requerimiento_lineas l on l.requerimiento_id = r.id
     where l.id = p_requerimiento_linea
       for share of r;
  end if;
  select * into v_mat from public.materiales where id = p_material and activo for update;
  if not found then raise exception 'El material no está activo.'; end if;

  -- Un reintento del mismo envío: la salida y sus préstamos ya entraron. Se
  -- mira con el candado puesto: dos envíos a la vez esperan uno al otro, y el
  -- segundo ve lo que dejó el primero.
  select * into v_mov from public.movimientos_materiales where id = p_id;
  if found then
    if v_mov.registrado_por is distinct from v_yo then
      raise exception 'Esa salida ya existe con otros datos. Recarga el kardex.';
    end if;
    if (select coalesce(jsonb_agg(jsonb_build_object('codigo', p.codigo_dueno, 'cantidad', p.cantidad) order by p.codigo_dueno), '[]'::jsonb)
          from public.prestamos_entre_codigos p where p.movimiento_id = p_id)
       = (select coalesce(jsonb_agg(x order by x->>'codigo'), '[]'::jsonb) from jsonb_array_elements(v_duenos) x)
       and exists (select 1 from public.prestamos_entre_codigos p where p.movimiento_id = p_id and p.motivo = btrim(p_motivo_prestamo)) then
      -- La salida mira el resto de lo enviado (y dice si cambió).
      return public.salida_de_material_interna(p_id, p_material, p_cantidad, p_unidad, p_codigo, p_motivo, p_recibe, p_foto,
                                               p_requerimiento_linea, v_total);
    end if;
    raise exception 'Este préstamo ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.';
  end if;

  select u.codigo into v_unidad_medida from public.unidades_medida u where u.id = v_mat.unidad_medida_id;
  v_acc := public.almacen_de_material(p_material) = 'ACCESORIOS';

  -- Cómo estaba antes de la salida: lo libre y lo de cada código.
  select s.* into v_stock from public.stock_libre_en_almacen(array[p_material]) s;
  if not found then
    raise exception 'De «%» no hay nada en el kardex.', v_mat.descripcion using errcode = 'check_violation';
  end if;

  -- La salida, con todas sus reglas; el accesorio, con permiso de tomar lo prestado.
  perform public.salida_de_material_interna(p_id, p_material, p_cantidad, p_unidad, p_codigo, p_motivo, p_recibe, p_foto,
                                            p_requerimiento_linea, case when v_acc then v_total else 0 end);
  select * into v_mov from public.movimientos_materiales where id = p_id;
  v_destino := public.normalizar_codigo_interno(v_mov.codigo_interno);
  if v_destino is null then
    raise exception 'La salida no quedó con un código interno: un préstamo se repone a un código, elige la unidad con su código.'
      using errcode = 'check_violation';
  end if;
  -- Con un RQ de PLANTA hacia una unidad, parte de la salida se le descuenta a la
  -- unidad (`de_la_unidad`): ese reparto y un préstamo a la vez no se cuadran.
  if v_mov.de_la_unidad is not null
     or (p_requerimiento_linea is not null and public.normalizar_codigo_interno(v_rq_codigo) is distinct from v_destino) then
    raise exception 'Un préstamo sale con un RQ del mismo código que lo recibe. Con un RQ de PLANTA hacia una unidad, registra la salida sin préstamo.'
      using errcode = 'check_violation';
  end if;

  -- Lo que sale sin tocar lo de otros, como la pantalla (`duenosDe` en
  -- kardex/salida.tsx): lo libre, lo que separó el ítem del RQ y lo que entró
  -- para su propia unidad.
  v_disponible := v_stock.existencia - v_stock.reservado_ot;
  v_libre := v_stock.libre;
  if p_requerimiento_linea is not null then
    select coalesce(sum((l->>'cantidad')::numeric), 0) into v_de_linea
      from jsonb_array_elements(v_stock.por_codigo) c, jsonb_array_elements(c->'lineas') l
     where (l->>'linea')::uuid = p_requerimiento_linea;
    -- Quien no ve los RQ recibe el total sin líneas: se lee de la función de las líneas.
    if v_de_linea = 0 then
      select coalesce(sum(s.cantidad), 0) into v_de_linea
        from public.separado_de_cada_linea(array[p_material]) s where s.linea = p_requerimiento_linea;
    end if;
  end if;
  select coalesce(sum(greatest((c->>'cantidad')::numeric - (c->>'de_requerimientos')::numeric, 0))
                    filter (where public.normalizar_codigo_interno(c->>'codigo') = v_destino), 0),
         coalesce(sum((c->>'del_kardex')::numeric)
                    filter (where public.normalizar_codigo_interno(c->>'codigo') not in (v_destino, 'PLANTA')), 0)
    into v_de_la_unidad, v_de_otras
    from jsonb_array_elements(v_stock.por_codigo) c;
  v_puede := least(v_disponible, v_libre + v_de_linea + v_de_la_unidad);
  if v_acc and v_de_otras > 0 then
    v_puede := least(v_puede, greatest(v_disponible - v_de_otras, 0));
  end if;
  v_puede := greatest(trunc(v_puede, 3), 0);
  v_falta := p_cantidad - v_puede;
  if v_falta <= 0 then
    raise exception 'No hace falta prestar: para % salen % % sin tocar lo de otros. Registra la salida sin préstamo.',
      v_destino, trim_scale(v_puede), coalesce(v_unidad_medida, '') using errcode = 'check_violation';
  end if;
  if v_total <> v_falta then
    raise exception 'Lo que se presta tiene que ser lo que falta: % % (salen % sin tocar lo de otros). El stock pudo cambiar: recarga el kardex.',
      trim_scale(v_falta), coalesce(v_unidad_medida, ''), trim_scale(v_puede) using errcode = 'check_violation';
  end if;

  -- Cada dueño: que tenga separado eso, y de qué líneas de sus RQ se toma.
  for v_d in select (x->>'codigo') as codigo, (x->>'cantidad')::numeric as cantidad from jsonb_array_elements(v_duenos) x loop
    if v_d.codigo = v_destino then
      raise exception 'No se presta a sí mismo: % es el código que recibe.', v_destino using errcode = 'check_violation';
    end if;
    select coalesce(sum((c->>'cantidad')::numeric), 0) into v_tiene
      from jsonb_array_elements(v_stock.por_codigo) c
     where public.normalizar_codigo_interno(c->>'codigo') = v_d.codigo;
    if v_d.cantidad > v_tiene then
      raise exception 'De «%», % tiene separado % %: no se le puede prestar %.',
        v_mat.descripcion, v_d.codigo, trim_scale(v_tiene), coalesce(v_unidad_medida, ''), trim_scale(v_d.cantidad)
        using errcode = 'check_violation';
    end if;
    -- Las líneas, de la más antigua a la más nueva.
    v_queda := v_d.cantidad;
    v_lineas := '[]'::jsonb;
    for v_l in
      select s.linea, s.cantidad from public.separado_de_cada_linea(array[p_material]) s
       where s.codigo = v_d.codigo and s.material_id = p_material and s.cantidad > 0
       order by s.numero, s.linea
    loop
      exit when v_queda <= 0;
      v_toma := least(v_queda, v_l.cantidad);
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('linea', v_l.linea, 'cantidad', v_toma));
      v_queda := v_queda - v_toma;
    end loop;
    -- Un consumible es de un código solo por sus RQ: lo que no cubren sus líneas no es suyo.
    if v_queda > 0 and not v_acc then
      raise exception 'De «%», los RQ de % tienen separado menos de %: recarga el kardex.',
        v_mat.descripcion, v_d.codigo, trim_scale(v_d.cantidad) using errcode = 'check_violation';
    end if;
    insert into public.prestamos_entre_codigos (material_id, cantidad, codigo_dueno, codigo_destino, movimiento_id, lineas,
                                                de_accesorios, motivo, registrado_por)
    values (p_material, v_d.cantidad, v_d.codigo, v_destino, p_id, v_lineas, v_acc, btrim(p_motivo_prestamo), v_yo);
  end loop;

  select count(*) into v_cuantos from jsonb_array_elements(v_duenos);
  perform public.avisar_a_permiso('requerimientos.validar',
    'Préstamo entre códigos: registra la reposición',
    format('Almacén prestó %s %s de «%s» de %s a %s. Registra el RQ de reposición%s en Préstamos de Almacén.',
           trim_scale(v_total), coalesce(v_unidad_medida, ''), v_mat.descripcion,
           (select string_agg(x->>'codigo', ', ') from jsonb_array_elements(v_duenos) x), v_destino,
           case when v_cuantos > 1 then ' de cada código' else '' end),
    '/almacen/prestamos', 'prestamos_entre_codigos', p_id);
  perform public.avisar_a_permiso('codigos_internos.cerrar',
    'Préstamo entre códigos',
    format('Almacén prestó %s %s de «%s» de %s a %s: el costo va a %s, y %s se repone por RQ. Motivo: %s',
           trim_scale(v_total), coalesce(v_unidad_medida, ''), v_mat.descripcion,
           (select string_agg(x->>'codigo', ', ') from jsonb_array_elements(v_duenos) x), v_destino, v_destino,
           case when v_cuantos > 1 then 'a cada dueño' else 'al dueño' end, btrim(p_motivo_prestamo)),
    '/almacen/prestamos', 'prestamos_entre_codigos', p_id);
  return p_id;
end $$;
revoke all on function public.registrar_prestamo_entre_codigos(uuid, uuid, numeric, uuid, text, text, text, text, uuid, jsonb, text) from public, anon;
grant execute on function public.registrar_prestamo_entre_codigos(uuid, uuid, numeric, uuid, text, text, text, text, uuid, jsonb, text) to authenticated;

-- ============================================================ el cierre
-- ¿El RQ pide justo lo prestado? Solo ese material y, entre todas sus líneas,
-- esa cantidad: la devolución al proveedor sin reposición parte una línea en
-- dos (`recomprar_lo_devuelto`) sin cambiar lo que el RQ pide.
create or replace function public.rq_pide_lo_prestado(p_rq uuid, p_material uuid, p_cantidad numeric)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select not exists (select 1 from public.requerimiento_lineas l
                      where l.requerimiento_id = p_rq and l.material_id is distinct from p_material)
     and coalesce((select sum(l.cantidad) from public.requerimiento_lineas l where l.requerimiento_id = p_rq), 0) = p_cantidad;
$$;
revoke all on function public.rq_pide_lo_prestado(uuid, uuid, numeric) from public, anon, authenticated;

-- Lo que llegó para el RQ de reposición vuelve a ser del dueño: el préstamo
-- queda repuesto. Si las líneas del dueño a las que se les tomó siguen
-- abiertas, lo que llegó se queda en el almacén separado para ellas, y el RQ
-- de reposición se da por entregado sin salida (cada ítem queda anotado como
-- «no salió del kardex», con el porqué). Si el RQ del dueño ya se cerró (se
-- entregó con faltante o se anuló), nadie le guarda nada: el RQ de reposición
-- se queda listo y sale para el dueño como cualquier otro.
-- Antes de cerrar vuelve a mirar que el RQ pida justo lo prestado, para el
-- dueño: si no, no cierra (el disparador de abajo ya no deja corregirlo).
-- Uso interno: el enlace (si el RQ ya estaba listo) y el disparador del RQ.
create or replace function public.prestamo_cerrar_con_su_rq(p_rq uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_rq public.requerimientos%rowtype;
  v_p record;
  v_n int := 0;
  v_texto text;
  v_vivas boolean := true;
begin
  select * into v_rq from public.requerimientos where id = p_rq for update;
  if not found or v_rq.estado <> 'LISTO_EN_ALMACEN' then return 0; end if;
  for v_p in
    select p.*, m.descripcion from public.prestamos_entre_codigos p join public.materiales m on m.id = p.material_id
     where p.requerimiento_reposicion_id = p_rq and p.estado = 'REPOSICION_PEDIDA' for update of p
  loop
    if public.normalizar_codigo_interno(v_rq.codigo_interno) is distinct from v_p.codigo_dueno
       or not public.rq_pide_lo_prestado(p_rq, v_p.material_id, v_p.cantidad) then
      continue;
    end if;
    -- ¿Siguen abiertas las líneas del dueño a las que se les tomó?
    v_vivas := not exists (
      select 1 from jsonb_array_elements(v_p.lineas) x
        join public.requerimiento_lineas l on l.id = (x->>'linea')::uuid
        join public.requerimientos r on r.id = l.requerimiento_id
       where r.estado in ('ENTREGADO', 'ANULADO'));
    update public.prestamos_entre_codigos set estado = 'REPUESTO', repuesto_en = now() where id = v_p.id;
    v_texto := case when v_vivas
      then format('Repuso lo que Almacén prestó de %s a %s (%s de «%s»): lo que llegó se quedó en el almacén para %s, no hay nada que recoger.',
                  v_p.codigo_dueno, v_p.codigo_destino, trim_scale(v_p.cantidad), v_p.descripcion, v_p.codigo_dueno)
      else format('Repuso lo que Almacén prestó de %s a %s (%s de «%s»). El RQ de %s ya se cerró: lo que llegó sale con este RQ.',
                  v_p.codigo_dueno, v_p.codigo_destino, trim_scale(v_p.cantidad), v_p.descripcion, v_p.codigo_dueno)
      end;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then return 0; end if;
  if v_vivas then
    perform 1 from public.requerimiento_lineas l where l.requerimiento_id = p_rq for update;
    perform set_config('metalwork.entregando', p_rq::text, true);
    update public.requerimiento_lineas l
       set sin_salida_al_entregar = v.pendiente
      from public.v_rq_lineas_para_salida v
     where v.linea_id = l.id and l.requerimiento_id = p_rq and v.pendiente > 0;
    perform set_config('metalwork.entregando', '', true);
    update public.requerimientos
       set estado = 'ENTREGADO', entregado_en = now(), entregado_por = public.usuario_actual(),
           nota_entrega = left(v_texto, 500)
     where id = p_rq;
    -- Al marcarlo listo se avisó que el área puede recogerlo, y no hay nada
    -- que recoger: esos avisos dicen ahora lo que pasó.
    update public.notificaciones
       set titulo = 'Nada que recoger: ' || v_rq.numero, cuerpo = left(v_texto, 500), leida_en = coalesce(leida_en, now())
     where origen_tabla = 'requerimientos' and origen_id = p_rq and cuerpo ilike '%puede recogerlo%';
  end if;
  perform public.fn_rq_avisar(v_rq, 'Préstamo repuesto: ' || v_rq.numero, left(v_texto, 500), 'EMISOR');
  perform public.avisar_a_permiso('almacen.prestar', 'Préstamo repuesto: ' || v_rq.numero, left(v_texto, 500),
    '/almacen/prestamos', 'requerimientos', p_rq);
  return v_n;
end $$;
revoke all on function public.prestamo_cerrar_con_su_rq(uuid) from public, anon, authenticated;

-- El RQ que repone un préstamo pide justo lo prestado, para el dueño: no se
-- corrige mientras repone. Si hace falta otra cosa, se anula (el préstamo
-- vuelve a esperar su reposición) y se registra otro. El código no cambia; las
-- líneas se miran al final de la transacción (diferido): la devolución al
-- proveedor sin reposición parte una línea en dos y el RQ sigue pidiendo lo
-- mismo, y eso sí pasa.
create or replace function public.fn_rq_de_reposicion_no_cambia_de_codigo()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.codigo_interno is not distinct from old.codigo_interno and new.tipo is not distinct from old.tipo then return new; end if;
  if exists (select 1 from public.prestamos_entre_codigos p
              where p.requerimiento_reposicion_id = new.id and p.estado = 'REPOSICION_PEDIDA') then
    raise exception 'El RQ % repone un préstamo entre códigos: no se corrige. Si hace falta otra cosa, anúlalo (el préstamo vuelve a esperar su reposición) y registra otro.',
      new.numero using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function public.fn_rq_de_reposicion_no_cambia_de_codigo() from public, anon, authenticated;

create or replace function public.fn_rq_de_reposicion_pide_lo_prestado()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_rq uuid := case when tg_op = 'DELETE' then old.requerimiento_id else new.requerimiento_id end;
  v_p record;
begin
  for v_p in
    select p.requerimiento_reposicion_id as rq, p.material_id, p.cantidad from public.prestamos_entre_codigos p
     where p.requerimiento_reposicion_id in (v_rq, case when tg_op = 'UPDATE' then old.requerimiento_id end)
       and p.estado = 'REPOSICION_PEDIDA'
  loop
    if not public.rq_pide_lo_prestado(v_p.rq, v_p.material_id, v_p.cantidad) then
      raise exception 'El RQ % repone un préstamo entre códigos: no se corrige. Si hace falta otra cosa, anúlalo (el préstamo vuelve a esperar su reposición) y registra otro.',
        (select numero from public.requerimientos where id = v_p.rq) using errcode = 'check_violation';
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.fn_rq_de_reposicion_pide_lo_prestado() from public, anon, authenticated;

create or replace trigger trg_rq_de_reposicion_no_se_corrige
  before update of codigo_interno, tipo on public.requerimientos
  for each row execute function public.fn_rq_de_reposicion_no_cambia_de_codigo();
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_rq_linea_de_reposicion_pide_lo_prestado'
                    and tgrelid = 'public.requerimiento_lineas'::regclass) then
    create constraint trigger trg_rq_linea_de_reposicion_pide_lo_prestado
      after insert or update or delete on public.requerimiento_lineas
      deferrable initially deferred
      for each row execute function public.fn_rq_de_reposicion_pide_lo_prestado();
  end if;
end $$;

-- El RQ de reposición, al cambiar de estado. Diferido: corre al final de la
-- transacción, cuando la función que lo marcó listo ya terminó (después de
-- marcarlo, `rq_marcar_listo_en_almacen` y `rq_revisar_stock` siguen tocándolo).
create or replace function public.fn_rq_de_reposicion_cambia()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_estado text;
begin
  if not exists (select 1 from public.prestamos_entre_codigos p
                  where p.requerimiento_reposicion_id = new.id and p.estado = 'REPOSICION_PEDIDA') then
    return null;
  end if;
  select r.estado into v_estado from public.requerimientos r where r.id = new.id;
  if v_estado = 'LISTO_EN_ALMACEN' then
    perform public.prestamo_cerrar_con_su_rq(new.id);
  elsif v_estado = 'ANULADO' then
    -- Sin RQ, el préstamo vuelve a esperar su reposición.
    update public.prestamos_entre_codigos
       set estado = 'PENDIENTE', requerimiento_reposicion_id = null, enlazado_por = null, enlazado_en = null
     where requerimiento_reposicion_id = new.id and estado = 'REPOSICION_PEDIDA';
    perform public.avisar_a_permiso('requerimientos.validar', 'Se anuló un RQ de reposición: ' || new.numero,
      'El préstamo que reponía vuelve a esperar su RQ de reposición.', '/almacen/prestamos', 'requerimientos', new.id);
  end if;
  return null;
end $$;
revoke all on function public.fn_rq_de_reposicion_cambia() from public, anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_rq_de_reposicion_cambia'
                  and tgrelid = 'public.requerimientos'::regclass) then
    create constraint trigger trg_rq_de_reposicion_cambia
      after update of estado on public.requerimientos
      deferrable initially deferred
      for each row execute function public.fn_rq_de_reposicion_cambia();
  end if;
end $$;

-- ============================================================ enlazar el RQ
-- El RQ de reposición es del código dueño y pide solo ese material, por lo
-- prestado: cuando quede listo, se da por entregado entero.
create or replace function public.enlazar_rq_de_reposicion(p_prestamo uuid, p_requerimiento uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_p public.prestamos_entre_codigos%rowtype;
  v_rq public.requerimientos%rowtype;
  v_l public.requerimiento_lineas%rowtype;
  v_mat text;
begin
  perform public.exigir_permiso('requerimientos.validar');
  select * into v_rq from public.requerimientos where id = p_requerimiento for update;
  if not found then raise exception 'Elige el RQ de reposición.' using errcode = 'check_violation'; end if;
  select * into v_p from public.prestamos_entre_codigos where id = p_prestamo for update;
  if not found then raise exception 'El préstamo no existe: recarga la lista.' using errcode = 'check_violation'; end if;
  if v_p.estado = 'REPOSICION_PEDIDA' and v_p.requerimiento_reposicion_id = p_requerimiento then
    return p_prestamo;
  end if;
  if v_p.estado <> 'PENDIENTE' then
    raise exception 'Ese préstamo ya está %: recarga la lista.',
      case v_p.estado when 'REPOSICION_PEDIDA' then 'con su RQ de reposición' when 'REPUESTO' then 'repuesto' else 'anulado' end
      using errcode = 'check_violation';
  end if;
  select descripcion into v_mat from public.materiales where id = v_p.material_id;
  if public.normalizar_codigo_interno(v_rq.codigo_interno) is distinct from v_p.codigo_dueno then
    raise exception 'El RQ % es de %, y lo prestado es de %: la reposición va con el código dueño.',
      v_rq.numero, v_rq.codigo_interno, v_p.codigo_dueno using errcode = 'check_violation';
  end if;
  if v_rq.estado in ('ENTREGADO', 'ANULADO') then
    raise exception 'El RQ % ya está %.', v_rq.numero, lower(v_rq.estado) using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.prestamos_entre_codigos p where p.requerimiento_reposicion_id = p_requerimiento) then
    raise exception 'El RQ % ya repone otro préstamo.', v_rq.numero using errcode = 'check_violation';
  end if;
  -- El RQ del que se prestó, u otro que ya estaba antes del préstamo, no lo
  -- repone: lo suyo es lo que ya tenía separado. La reposición es un RQ nuevo.
  if exists (select 1 from jsonb_array_elements(v_p.lineas) x
               join public.requerimiento_lineas l on l.id = (x->>'linea')::uuid
              where l.requerimiento_id = p_requerimiento) then
    raise exception 'El RQ % es del que se prestó: la reposición va en un RQ nuevo.', v_rq.numero using errcode = 'check_violation';
  end if;
  if v_rq.creado_en < v_p.registrado_en then
    raise exception 'El RQ % es de antes del préstamo: la reposición va en un RQ registrado después.', v_rq.numero using errcode = 'check_violation';
  end if;
  if (select count(*) from public.requerimiento_lineas l where l.requerimiento_id = p_requerimiento) <> 1 then
    raise exception 'El RQ de reposición pide solo «%»: el RQ % lleva otros insumos.', v_mat, v_rq.numero using errcode = 'check_violation';
  end if;
  select * into v_l from public.requerimiento_lineas l where l.requerimiento_id = p_requerimiento;
  if v_l.material_id is distinct from v_p.material_id or v_l.cantidad <> v_p.cantidad then
    raise exception 'El RQ de reposición pide % de «%», lo prestado: el RQ % pide otra cosa.',
      trim_scale(v_p.cantidad), v_mat, v_rq.numero using errcode = 'check_violation';
  end if;
  update public.prestamos_entre_codigos
     set estado = 'REPOSICION_PEDIDA', requerimiento_reposicion_id = p_requerimiento,
         enlazado_por = public.usuario_actual(), enlazado_en = now()
   where id = p_prestamo;
  -- Si ya estaba listo en almacén, se repone ahora.
  perform public.prestamo_cerrar_con_su_rq(p_requerimiento);
  return p_prestamo;
end $$;
revoke all on function public.enlazar_rq_de_reposicion(uuid, uuid) from public, anon;
grant execute on function public.enlazar_rq_de_reposicion(uuid, uuid) to authenticated;

-- ============================================================ registrar el RQ
-- El RQ de reposición desde el préstamo: del código dueño, con el material y la
-- cantidad puestos, y enlazado en la misma transacción. Pasa por
-- `emitir_requerimiento` con todas sus reglas.
create or replace function public.registrar_rq_de_reposicion(
  p_prestamo uuid, p_id uuid, p_area_id uuid, p_justificacion text, p_fecha_requerida date
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_p public.prestamos_entre_codigos%rowtype;
begin
  perform public.exigir_permiso('requerimientos.validar');
  select * into v_p from public.prestamos_entre_codigos where id = p_prestamo;
  if not found then raise exception 'El préstamo no existe: recarga la lista.' using errcode = 'check_violation'; end if;
  if v_p.estado in ('REPOSICION_PEDIDA', 'REPUESTO') and v_p.requerimiento_reposicion_id = p_id then
    -- El mismo envío otra vez: `emitir_requerimiento` compara lo que trae y,
    -- si cambió algo, dice que lo primero ya quedó.
    perform public.emitir_requerimiento(p_id, 'OPERACION', p_area_id, v_p.codigo_dueno, p_justificacion, p_fecha_requerida,
      jsonb_build_array(jsonb_build_object('material_id', v_p.material_id, 'cantidad', v_p.cantidad)));
    return p_id;
  end if;
  if v_p.estado <> 'PENDIENTE' then
    raise exception 'Ese préstamo ya no espera su RQ de reposición: recarga la lista.' using errcode = 'check_violation';
  end if;
  perform public.emitir_requerimiento(p_id, 'OPERACION', p_area_id, v_p.codigo_dueno, p_justificacion, p_fecha_requerida,
    jsonb_build_array(jsonb_build_object('material_id', v_p.material_id, 'cantidad', v_p.cantidad)));
  perform public.enlazar_rq_de_reposicion(p_prestamo, p_id);
  return p_id;
end $$;
revoke all on function public.registrar_rq_de_reposicion(uuid, uuid, uuid, text, date) from public, anon;
grant execute on function public.registrar_rq_de_reposicion(uuid, uuid, uuid, text, date) to authenticated;

-- ============================================================ anular
-- Solo si la salida se devolvió entera al almacén: entonces no se prestó nada.
create or replace function public.anular_prestamo_entre_codigos(p_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_p public.prestamos_entre_codigos%rowtype;
  v_salida numeric;
  v_devuelto numeric;
begin
  perform public.exigir_permiso('almacen.prestar');
  select * into v_p from public.prestamos_entre_codigos where id = p_id for update;
  if not found then raise exception 'El préstamo no existe: recarga la lista.' using errcode = 'check_violation'; end if;
  if v_p.estado = 'ANULADO' then
    if v_p.anulado_por is not distinct from public.usuario_actual() and v_p.anulado_motivo = btrim(coalesce(p_motivo, '')) then
      return p_id;
    end if;
    raise exception 'Ese préstamo ya quedó anulado: recarga la lista.' using errcode = 'check_violation';
  end if;
  if v_p.estado <> 'PENDIENTE' then
    raise exception 'Ese préstamo ya tiene su RQ de reposición: para anularlo, Requerimientos anula antes ese RQ.'
      using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 300 then
    raise exception 'Cuenta por qué se anula, en 10 a 300 caracteres.' using errcode = 'check_violation';
  end if;
  select m.cantidad, coalesce((select sum(d.cantidad) from public.movimientos_materiales d
                                where d.devolucion_de = m.id and d.tipo = 'INGRESO'), 0)
    into v_salida, v_devuelto
    from public.movimientos_materiales m where m.id = v_p.movimiento_id;
  -- Se anula si la salida volvió entera (no se prestó nada) o si ya nadie
  -- espera lo prestado: cada RQ del dueño al que se le tomó se entregó o se
  -- anuló, y la reposición no tendría para quién quedarse.
  if v_devuelto < v_salida and (v_p.de_accesorios or jsonb_array_length(v_p.lineas) = 0 or exists (
        select 1 from jsonb_array_elements(v_p.lineas) x
          join public.requerimiento_lineas l on l.id = (x->>'linea')::uuid
          join public.requerimientos r on r.id = l.requerimiento_id
         where r.estado not in ('ENTREGADO', 'ANULADO'))) then
    raise exception 'La salida del préstamo no se devolvió entera al almacén (volvieron % de %)%: lo prestado se usó, y se repone por RQ.',
      trim_scale(v_devuelto), trim_scale(v_salida),
      case when v_p.de_accesorios then '' else format(' y el RQ de %s sigue abierto', v_p.codigo_dueno) end
      using errcode = 'check_violation';
  end if;
  update public.prestamos_entre_codigos
     set estado = 'ANULADO', anulado_por = public.usuario_actual(), anulado_en = now(), anulado_motivo = btrim(p_motivo)
   where id = p_id;
  return p_id;
end $$;
revoke all on function public.anular_prestamo_entre_codigos(uuid, text) from public, anon;
grant execute on function public.anular_prestamo_entre_codigos(uuid, text) to authenticated;

-- ============================================================ lo que le deben
-- Los préstamos abiertos de unos materiales, para el stock: «le deben N». Con el
-- mismo permiso que `stock_libre_en_almacen`, que lo ven también los puestos que
-- no leen la tabla.
create or replace function public.prestamos_abiertos(p_materiales uuid[])
returns table (prestamo_id uuid, material_id uuid, cantidad numeric, codigo_dueno text, codigo_destino text,
               estado text, registrado_en timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not (public.es_admin() or public.tiene_permiso('almacen.stock') or public.tiene_permiso('almacen.ver')
          or public.tiene_permiso('requerimientos.validar')) then
    raise exception 'No tienes permiso para ver el stock de Almacén.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select p.id, p.material_id, p.cantidad, p.codigo_dueno, p.codigo_destino, p.estado, p.registrado_en
    from public.prestamos_entre_codigos p
   where p.estado in ('PENDIENTE', 'REPOSICION_PEDIDA')
     and (p_materiales is null or p.material_id = any(p_materiales))
   order by p.registrado_en;
end $$;
revoke all on function public.prestamos_abiertos(uuid[]) from public, anon;
grant execute on function public.prestamos_abiertos(uuid[]) to authenticated;
