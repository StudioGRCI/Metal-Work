-- La foto de cada material del almacén (2026-12-10).
--
-- Al revisar el inventario por familia, StudioGRCI preguntó «si se ven los
-- productos con imagen» y eligió hacerlo «como entrega aparte». Con la foto,
-- quien busca una llanta, un perno o un galón de pintura lo reconoce sin leer
-- el código. El PDF y el Excel de una familia todavía van sin foto: sería otra
-- entrega.
--
-- `materiales.imagen_url` existe desde la migración 004 y nadie la llenó: era
-- para un enlace, y el archivo va en Storage privado, cuyo enlace vence. Se deja
-- como está. Aquí se guarda:
--
--   · `material_fotos`: cada foto que tuvo cada material, con quién la puso y
--     cuándo, y quién la quitó o la reemplazó y cuándo. La vigente es la que no
--     está quitada: una por material como mucho. La anterior no se borra: queda
--     como registro, igual que cada ajuste del inventario.
--   · El bucket `fotos-materiales`, privado: fotos de hasta 5 MB, ya achicadas
--     en el teléfono.
--   · Dos funciones para Almacén (`almacen.recibir`, el mismo permiso con que
--     clasifica la subfamilia, migración 20261210100000): poner o cambiar la
--     foto, y quitarla. Cada una recibe la foto que la pantalla mostraba: si otra
--     persona la cambió mientras tanto, se rechaza en vez de pisarla sin verla.
--
-- La ve toda cuenta activa, como el catálogo de materiales: es la foto de un
-- producto, no un dato reservado.
--
-- Solo agrega: no cambia ni borra ningún dato.

-- ============================================================ la tabla
create table if not exists public.material_fotos (
  id             uuid primary key default gen_random_uuid(),
  material_id    uuid not null references public.materiales(id) on delete restrict,
  ruta           text not null,
  mime_type      text not null,
  tamano_bytes   integer not null,
  subida_por     uuid default public.usuario_actual() references public.usuarios(id) on delete set null,
  subida_en      timestamptz not null default now(),
  quitada_por    uuid references public.usuarios(id) on delete set null,
  quitada_en     timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_material_foto_ruta unique (ruta),
  constraint ck_material_foto_tamano check (tamano_bytes between 1 and 5242880)
);
comment on table public.material_fotos is
  'Cada foto que tuvo un material del almacén, con quién la puso y quién la quitó o la reemplazó. La vigente es la que no tiene quitada_en. Las pone y quita Almacén (almacen.recibir) por almacen_poner_foto_material y almacen_quitar_foto_material. Migración 20261210400000.';

-- Una vigente por material.
create unique index if not exists uq_material_foto_vigente
  on public.material_fotos (material_id) where quitada_en is null;
-- La llave foránea lleva el suyo, entero: el de arriba es parcial y la
-- integridad no puede usarlo (check 190). Cumple (a) de la skill `datos` › «Lo
-- que ya se midió»: ningún índice entero empieza por `material_id`; y (b): las
-- funciones de abajo buscan la foto de un material.
create index if not exists ix_material_fotos_material on public.material_fotos (material_id);

alter table public.material_fotos enable row level security;
revoke all on public.material_fotos from public, anon, authenticated;
grant select on public.material_fotos to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'material_fotos'
                    and policyname = 'ver_material_fotos') then
    create policy ver_material_fotos on public.material_fotos for select to authenticated using (false);
  end if;
end $$;
alter policy ver_material_fotos on public.material_fotos to authenticated
  using ((select public.es_usuario_activo()));
-- Nadie escribe directo: se pone y se quita por las funciones de abajo. Sin
-- grant de insert, update ni delete.

-- El registro no se cambia ni se borra: lo único que pasa con una fila es que
-- se quita, una vez (quién y cuándo). Sin grant de escritura ya nadie lo hace
-- desde la aplicación; esto lo cierra también para una función `security
-- definer` futura o el editor de Supabase. La limpieza de los lotes de prueba
-- (`pruebas_limpiar`) apaga los disparadores de borrado mientras quita lo suyo.
create or replace function public.fn_material_foto_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' and old.quitada_en is null and new.quitada_en is not null
     and new.quitada_por is not null
     and new.id = old.id and new.material_id = old.material_id and new.ruta = old.ruta
     and new.mime_type = old.mime_type and new.tamano_bytes = old.tamano_bytes
     and new.subida_por is not distinct from old.subida_por and new.subida_en = old.subida_en
     and new.creado_en = old.creado_en then
    return new;
  end if;
  -- Una cuenta que se da de baja suelta su nombre (`on delete set null`): eso sí pasa.
  if tg_op = 'UPDATE' and (row(new.id, new.material_id, new.ruta, new.mime_type, new.tamano_bytes, new.subida_en,
                               new.quitada_en, new.creado_en)
                           is not distinct from row(old.id, old.material_id, old.ruta, old.mime_type, old.tamano_bytes, old.subida_en,
                               old.quitada_en, old.creado_en))
     and (new.subida_por is null or new.subida_por = old.subida_por)
     and (new.quitada_por is null or new.quitada_por is not distinct from old.quitada_por) then
    return new;
  end if;
  raise exception 'La foto de un material queda como registro: no se cambia ni se borra. Para cambiarla, pon otra.'
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_material_foto_guardia() from public, anon, authenticated;
-- Sin `drop`: en Supabase un DROP cuelga la migración (skill `datos` › Trampas).
create or replace trigger trg_material_foto_guardia
  before update or delete on public.material_fotos
  for each row execute function public.fn_material_foto_guardia();

do $$ begin
  perform public.activar_timestamps('material_fotos');
  perform public.activar_auditoria('material_fotos');
  perform public.activar_registro_de_prueba('material_fotos');
end $$;

-- ============================================================ el bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-materiales', 'fotos-materiales', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- «Algún material nombra esta foto», vigente o de antes. Lo preguntan las
-- políticas del bucket con el rol de quien mira. Solo dice sí o no de una ruta.
create or replace function public.foto_de_material_anotada(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.material_fotos f where f.ruta = p_ruta);
$$;
revoke all on function public.foto_de_material_anotada(text) from public, anon;
grant execute on function public.foto_de_material_anotada(text) to authenticated;
comment on function public.foto_de_material_anotada(text) is
  'Si algún material nombra (o nombró) la foto de esa ruta. La usan las políticas del bucket fotos-materiales (migración 20261210400000).';

-- La ruta es {cuenta}/{material}/{foto}: cada cuenta sube solo a su carpeta y
-- solo con `almacen.recibir`. La ve quien la subió (para quitarla del formulario:
-- Storage quita con un DELETE … RETURNING y le aplica también esta política) y,
-- ya anotada, toda cuenta activa. La suelta (subida y no guardada) la quita su
-- dueño mientras ningún material la nombre; la anotada no la quita nadie: la
-- reemplazada queda como registro.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'material_subir_foto') then
    create policy material_subir_foto on storage.objects for insert to authenticated with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'material_ver_foto') then
    create policy material_ver_foto on storage.objects for select to authenticated using (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'material_quitar_foto_suelta') then
    create policy material_quitar_foto_suelta on storage.objects for delete to authenticated using (false);
  end if;
end $$;
alter policy material_subir_foto on storage.objects with check (
  bucket_id = 'fotos-materiales' and owner_id = (select auth.uid())::text
  and split_part(name, '/', 1) = (select auth.uid())::text
  and (select public.tiene_permiso('almacen.recibir')));
alter policy material_ver_foto on storage.objects using (
  bucket_id = 'fotos-materiales'
  and (owner_id = (select auth.uid())::text
       or ((select public.es_usuario_activo()) and public.foto_de_material_anotada(name))));
alter policy material_quitar_foto_suelta on storage.objects using (
  bucket_id = 'fotos-materiales' and owner_id = (select auth.uid())::text
  and not public.foto_de_material_anotada(name));

-- ============================================================ lo que hace Almacén
-- p_ruta: «{cuenta}/{material}/{uuid}.jpg», ya subida. p_antes: la ruta de la
-- foto que la pantalla mostraba, o null si no tenía. El mismo envío otra vez
-- (misma ruta, misma persona, ya vigente) devuelve lo de antes. El tipo y el
-- tamaño son los que guardó Storage, no los que diga el navegador.
create or replace function public.almacen_poner_foto_material(p_material uuid, p_ruta text, p_antes text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_mat     public.materiales%rowtype;
  v_vigente public.material_fotos%rowtype;
  v_ya      public.material_fotos%rowtype;
  v_objeto  storage.objects%rowtype;
begin
  perform public.exigir_permiso('almacen.recibir');
  if p_material is null then
    raise exception 'Elige el material.' using errcode = 'check_violation';
  end if;
  select * into v_mat from public.materiales where id = p_material for update;
  if not found or not v_mat.activo then
    raise exception 'El material no está activo.' using errcode = 'check_violation';
  end if;
  if v_yo is null or p_ruta is null
     or p_ruta !~ ('^' || v_yo::text || '/' || p_material::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'Vuelve a elegir la foto de «%».', v_mat.descripcion using errcode = 'check_violation';
  end if;

  select * into v_vigente from public.material_fotos where material_id = p_material and quitada_en is null;

  -- El mismo envío otra vez: ya quedó.
  if found and v_vigente.ruta = p_ruta and v_vigente.subida_por is not distinct from v_yo then
    return p_material;
  end if;
  select * into v_ya from public.material_fotos where ruta = p_ruta;
  if found then
    raise exception 'La foto de «%» ya quedó la primera vez que la enviaste, y después se cambió. Recarga la pantalla para ver la de ahora.',
      v_mat.descripcion using errcode = 'check_violation';
  end if;

  -- La pantalla mostraba otra cosa: alguien la cambió o la quitó mientras tanto.
  if v_vigente.ruta is distinct from p_antes then
    raise exception 'Mientras tanto la foto de «%» cambió (en otra pestaña o por otra persona). Recarga la pantalla para verla antes de cambiarla.',
      v_mat.descripcion using errcode = 'check_violation';
  end if;

  select * into v_objeto from storage.objects where bucket_id = 'fotos-materiales' and name = p_ruta;
  if not found or v_objeto.owner_id is distinct from v_yo::text
     or coalesce(v_objeto.metadata->>'mimetype', '') not in ('image/jpeg', 'image/png', 'image/webp')
     or coalesce((v_objeto.metadata->>'size')::bigint, 0) not between 1 and 5242880 then
    raise exception 'La foto de «%» no terminó de subir: elígela otra vez.', v_mat.descripcion using errcode = 'check_violation';
  end if;

  if v_vigente.id is not null then
    update public.material_fotos set quitada_en = now(), quitada_por = v_yo where id = v_vigente.id;
  end if;
  insert into public.material_fotos (material_id, ruta, mime_type, tamano_bytes, subida_por)
  values (p_material, p_ruta, v_objeto.metadata->>'mimetype', (v_objeto.metadata->>'size')::integer, v_yo);
  return p_material;
end;
$$;
comment on function public.almacen_poner_foto_material(uuid, text, text) is
  'Almacén (almacen.recibir) pone o cambia la foto de un material activo. p_antes es la foto que mostraba la pantalla: si la vigente es otra, se rechaza. La anterior queda como registro. Migración 20261210400000.';
revoke all on function public.almacen_poner_foto_material(uuid, text, text) from public, anon;
grant execute on function public.almacen_poner_foto_material(uuid, text, text) to authenticated;

-- p_ruta: la foto que la pantalla mostraba. Si ya no está vigente porque esta
-- misma persona la quitó (el mismo envío otra vez), devuelve lo de antes.
create or replace function public.almacen_quitar_foto_material(p_material uuid, p_ruta text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_mat     public.materiales%rowtype;
  v_vigente public.material_fotos%rowtype;
  v_ya      public.material_fotos%rowtype;
begin
  perform public.exigir_permiso('almacen.recibir');
  select * into v_mat from public.materiales where id = p_material for update;
  if not found then
    raise exception 'Elige el material.' using errcode = 'check_violation';
  end if;
  select * into v_vigente from public.material_fotos where material_id = p_material and quitada_en is null;
  if found and v_vigente.ruta = p_ruta then
    update public.material_fotos set quitada_en = now(), quitada_por = v_yo where id = v_vigente.id;
    return p_material;
  end if;
  -- El mismo envío otra vez: la quitó esta persona y nadie puso otra.
  select * into v_ya from public.material_fotos where ruta = p_ruta and material_id = p_material;
  if v_vigente.id is null and v_ya.ruta = p_ruta and v_ya.quitada_por is not distinct from v_yo then
    return p_material;
  end if;
  raise exception 'Mientras tanto la foto de «%» cambió (en otra pestaña o por otra persona). Recarga la pantalla para verla.',
    v_mat.descripcion using errcode = 'check_violation';
end;
$$;
comment on function public.almacen_quitar_foto_material(uuid, text) is
  'Almacén (almacen.recibir) quita la foto vigente de un material: solo la que la pantalla mostraba. Queda como registro. Migración 20261210400000.';
revoke all on function public.almacen_quitar_foto_material(uuid, text) from public, anon;
grant execute on function public.almacen_quitar_foto_material(uuid, text) to authenticated;
