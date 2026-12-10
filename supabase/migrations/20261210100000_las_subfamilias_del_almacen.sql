-- Las subfamilias del almacén: pernería, lijas, pintura, neumáticos (2026-12-09).
--
-- Almacén pidió dejar de subir el Excel de inventario y tener en el sistema una
-- lista «organizado por familia», con filtros: «pintura acabados Cuantos galones
-- pintura tengo color blanco», «perneria», «neumáticos , llantas ya aros», y poder
-- enviar a quien lo pida «solo por ese grupo». StudioGRCI aprobó el plan
-- el 2026-12-09 («Ok, con las 7 recomendaciones»); esta es su entrega 1.
--
-- La familia ya existe (`categorias_material`, 16 en uso, cada una en uno de los
-- cuatro almacenes), pero lo que Almacén llama familia al filtrar es casi siempre
-- un nivel más abajo: PERNERIA, LIJAS, BROCAS y DISCOS son de «CONSUMIBLES E
-- INSUMOS»; PINTURA y QUIMICO, de «PINTURAS Y QUIMICOS»; NEUMATICO, de «SISTEMA DE
-- SUSPENSION». Ese nivel estaba en el Excel con que se cargó el catálogo
-- (`catalogo_almacen_fuente.subfamilia_original`, migración 20260929180000) y no
-- se guardó en el material. Aquí se guarda:
--
--   · `subfamilias_material`: las subfamilias de cada familia, con nombre en
--     MAYÚSCULAS y sin repetir dentro de la familia.
--   · `materiales.subfamilia_id`: la subfamilia de cada material. Vacía mientras
--     Almacén no lo clasifica (los materiales dados de alta después del Excel).
--   · El relleno: cada material que vino en el Excel toma su subfamilia de ahí,
--     bajo la familia que tiene hoy. Corre una sola vez, mientras ningún material
--     tiene subfamilia: volver a correr la migración no pisa lo que Almacén ya
--     clasificó, ni vuelve a llenar lo que dejó sin subfamilia a propósito.
--   · Dos funciones para Almacén (`almacen.recibir`, el mismo permiso con que ya
--     revisa el material que da de alta Logística): fijar o quitar la subfamilia
--     de un material y crear una subfamilia nueva (por ejemplo, separar LLANTAS de
--     AROS). El resto del catálogo sigue siendo de Diseño (`diseno.planos`): su
--     pantalla no trae la subfamilia, pero si cambia la familia de un material,
--     la subfamilia se suelta; y por la API el disparador le exige lo mismo que a
--     Almacén, una subfamilia de su familia.
--
-- Si un material cambia de familia, la subfamilia de la familia anterior se suelta
-- sola: no hay pernería dentro de pintura. Fijar a mano una subfamilia de otra
-- familia se rechaza.
--
-- Solo agrega: no borra ni cambia ningún dato que no sea la subfamilia vacía. El
-- relleno sí mueve `actualizado_en` de cada material que clasifica (su
-- disparador de fechas); en la aplicación nadie lee ese campo de `materiales`.

-- ============================================================ la tabla
create table if not exists public.subfamilias_material (
  id             uuid primary key default gen_random_uuid(),
  categoria_id   uuid not null references public.categorias_material(id) on delete restrict,
  nombre         text not null,
  orden_visual   int not null default 0,
  activo         boolean not null default true,
  creado_por     uuid default public.usuario_actual() references public.usuarios(id) on delete set null,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint ck_subfamilia_nombre check (nombre = upper(btrim(nombre)) and char_length(nombre) between 2 and 60),
  constraint uq_subfamilia_de_la_familia unique (categoria_id, nombre)
);
comment on table public.subfamilias_material is
  'Las subfamilias de cada familia de material (PERNERIA, LIJAS, PINTURA, NEUMATICO…), con las que Almacén filtra su inventario. Nacieron del Excel con que se cargó el catálogo; Almacén crea las que falten. Migración 20261210100000.';

-- El índice único (categoria_id, nombre) empieza por la llave foránea: no hace
-- falta otro para ella.

alter table public.subfamilias_material enable row level security;
revoke all on public.subfamilias_material from public, anon, authenticated;
grant select on public.subfamilias_material to authenticated;

-- Las lee toda cuenta activa, como la familia (`ver_categorias_material`) y el
-- material: es un catálogo, no un dato reservado. Sin DROP (skill `datos`).
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subfamilias_material'
                    and policyname = 'ver_subfamilias_material') then
    create policy ver_subfamilias_material on public.subfamilias_material for select to authenticated
      using (public.es_usuario_activo());
  end if;
end $$;
alter policy ver_subfamilias_material on public.subfamilias_material to authenticated
  using (public.es_usuario_activo());
-- Nadie escribe directo: se crea por `almacen_crear_subfamilia`. Sin grant de
-- insert, update ni delete.

do $$ begin
  perform public.activar_timestamps('subfamilias_material');
  perform public.activar_auditoria('subfamilias_material');
  perform public.activar_registro_de_prueba('subfamilias_material');
end $$;

-- ============================================================ la columna del material
alter table public.materiales
  add column if not exists subfamilia_id uuid references public.subfamilias_material(id) on delete restrict;
comment on column public.materiales.subfamilia_id is
  'La subfamilia del material dentro de su familia (categoria_id). Vacía mientras Almacén no lo clasifica. Migración 20261210100000.';
-- Sin índice propio: la pantalla lee la subfamilia de todos los materiales y
-- filtra en memoria, y una subfamilia no se borra (ninguna de las tres razones
-- de la skill `esquema`).

-- La subfamilia es de la familia del material. Si cambia la familia y nadie tocó
-- la subfamilia, se suelta; si se fija una de otra familia, se rechaza.
-- Corre con el rol de quien escribe: solo lee la subfamilia y la familia, que
-- lee toda cuenta activa.
create or replace function public.fn_subfamilia_de_su_familia()
returns trigger
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_categoria uuid;
  v_sub       text;
  v_fam       text;
begin
  if new.subfamilia_id is null then
    return new;
  end if;
  select s.categoria_id, s.nombre into v_categoria, v_sub
    from public.subfamilias_material s where s.id = new.subfamilia_id;
  if v_categoria = new.categoria_id then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.subfamilia_id is not distinct from old.subfamilia_id then
    new.subfamilia_id := null;
    return new;
  end if;
  select c.nombre into v_fam from public.categorias_material c where c.id = new.categoria_id;
  raise exception 'La subfamilia «%» no es de la familia «%».', v_sub, coalesce(v_fam, 'del material')
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_subfamilia_de_su_familia() from public, anon, authenticated;

create or replace trigger trg_subfamilia_de_su_familia
  before insert or update of categoria_id, subfamilia_id on public.materiales
  for each row execute function public.fn_subfamilia_de_su_familia();

-- ============================================================ el relleno desde el Excel
-- Una sola vez: si algún material ya tiene subfamilia, el relleno ya corrió y lo
-- que hay es de Almacén.
do $relleno$
begin
if exists (select 1 from public.materiales where subfamilia_id is not null) then
  raise notice 'Las subfamilias ya se llenaron desde el Excel: no se vuelve a llenar.';
  return;
end if;

-- Las subfamilias que traía el Excel, bajo la familia que cada material tiene hoy.
insert into public.subfamilias_material (categoria_id, nombre, creado_por)
select distinct m.categoria_id,
       upper(btrim(regexp_replace(f.subfamilia_original, '\s+', ' ', 'g'))),
       null::uuid
  from public.catalogo_almacen_fuente f
  join public.materiales m on m.id = f.material_id
 where char_length(btrim(regexp_replace(coalesce(f.subfamilia_original, ''), '\s+', ' ', 'g'))) between 2 and 60
on conflict (categoria_id, nombre) do nothing;

-- Cada material que vino en el Excel toma la subfamilia de su primera fila; solo
-- donde todavía no tiene ninguna.
with fuente as (
  select distinct on (f.material_id)
         f.material_id,
         upper(btrim(regexp_replace(f.subfamilia_original, '\s+', ' ', 'g'))) as nombre
    from public.catalogo_almacen_fuente f
   where f.material_id is not null
     and char_length(btrim(regexp_replace(coalesce(f.subfamilia_original, ''), '\s+', ' ', 'g'))) between 2 and 60
   order by f.material_id, f.fila_excel
)
update public.materiales m
   set subfamilia_id = s.id
  from fuente x
  join public.subfamilias_material s on s.nombre = x.nombre
 where m.id = x.material_id
   and s.categoria_id = m.categoria_id
   and m.subfamilia_id is null;
end
$relleno$;

-- ============================================================ lo que hace Almacén
create or replace function public.almacen_fijar_subfamilia(p_material uuid, p_subfamilia uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_mat public.materiales%rowtype;
  v_sub public.subfamilias_material%rowtype;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_material is null then
    raise exception 'Elige el material.' using errcode = 'check_violation';
  end if;
  select * into v_mat from public.materiales where id = p_material for update;
  if not found or not v_mat.activo then
    raise exception 'El material no está activo.' using errcode = 'check_violation';
  end if;
  if p_subfamilia is not null then
    select * into v_sub from public.subfamilias_material where id = p_subfamilia;
    if not found or not v_sub.activo then
      raise exception 'Esa subfamilia ya no está activa. Recarga la lista.' using errcode = 'check_violation';
    end if;
    if v_sub.categoria_id <> v_mat.categoria_id then
      raise exception 'La subfamilia «%» no es de la familia de «%».', v_sub.nombre, v_mat.descripcion
        using errcode = 'check_violation';
    end if;
  end if;
  if v_mat.subfamilia_id is distinct from p_subfamilia then
    update public.materiales set subfamilia_id = p_subfamilia where id = p_material;
  end if;
  return p_material;
end;
$$;
comment on function public.almacen_fijar_subfamilia(uuid, uuid) is
  'Almacén (almacen.recibir) pone, cambia o quita (vacía) la subfamilia de un material activo; solo una de su misma familia. Migración 20261210100000.';
revoke all on function public.almacen_fijar_subfamilia(uuid, uuid) from public, anon;
grant execute on function public.almacen_fijar_subfamilia(uuid, uuid) to authenticated;

create or replace function public.almacen_crear_subfamilia(p_id uuid, p_categoria uuid, p_nombre text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_nombre text := upper(btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')));
  v_fam    public.categorias_material%rowtype;
  v_existe public.subfamilias_material%rowtype;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario de la subfamilia.' using errcode = 'check_violation';
  end if;
  if char_length(v_nombre) not between 2 and 60 then
    raise exception 'El nombre de la subfamilia va de 2 a 60 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_fam from public.categorias_material where id = p_categoria;
  if not found or not v_fam.activo then
    raise exception 'Elige una familia activa.' using errcode = 'check_violation';
  end if;
  -- Dos envíos que se cruzan: el segundo espera aquí al primero y después lo ve.
  perform pg_advisory_xact_lock(hashtextextended('subfamilia:' || p_categoria::text || ':' || v_nombre, 0));
  perform pg_advisory_xact_lock(hashtextextended('subfamilia-id:' || p_id::text, 0));
  -- El mismo envío otra vez: lo de antes.
  select * into v_existe from public.subfamilias_material where id = p_id;
  if found then
    if v_existe.categoria_id = p_categoria and v_existe.nombre = v_nombre then
      return p_id;
    end if;
    if v_existe.creado_por is not distinct from public.usuario_actual() then
      raise exception 'La subfamilia «%» ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.', v_existe.nombre
        using errcode = 'unique_violation';
    end if;
    raise exception 'Esta subfamilia ya existe con otros datos. Recarga antes de intentar de nuevo.'
      using errcode = 'unique_violation';
  end if;
  if exists (select 1 from public.subfamilias_material
              where categoria_id = p_categoria and nombre = v_nombre) then
    raise exception 'La familia «%» ya tiene la subfamilia «%».', v_fam.nombre, v_nombre
      using errcode = 'unique_violation';
  end if;
  insert into public.subfamilias_material (id, categoria_id, nombre, creado_por)
  values (p_id, p_categoria, v_nombre, public.usuario_actual());
  return p_id;
end;
$$;
comment on function public.almacen_crear_subfamilia(uuid, uuid, text) is
  'Almacén (almacen.recibir) crea una subfamilia nueva en una familia activa, con nombre en MAYÚSCULAS y sin repetir; idempotente por su id. Migración 20261210100000.';
revoke all on function public.almacen_crear_subfamilia(uuid, uuid, text) from public, anon;
grant execute on function public.almacen_crear_subfamilia(uuid, uuid, text) to authenticated;
