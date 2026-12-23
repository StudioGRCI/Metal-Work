-- El diseño de cada código interno, en una imagen (2026-12-23).
--
-- StudioGRCI lo pidió así: «permite en trámites agregar diseños a los códigos
-- internos para poner una imagen». El código interno («ABR_CM_N1_1_26/12») no
-- dice cómo es la unidad: con la imagen de su diseño se reconoce de un vistazo,
-- en Trámites y en las pantallas donde los demás puestos ya buscan el código.
--
-- Va por el código y no por la unidad, como los planos, los DXF y los materiales
-- de Diseño (`codigo_planos`, `codigo_dxf`, `codigo_materiales`): un código
-- existe desde antes de tener su unidad registrada. Aquí se guarda:
--
--   · `codigo_imagenes`: cada imagen que tuvo cada código, con quién la puso y
--     cuándo, y quién la quitó o la reemplazó y cuándo. La vigente es la que no
--     está quitada: una por código como mucho. La anterior no se borra: queda
--     como registro, igual que la foto de cada material (20261210400000), que es
--     el patrón de todo esto.
--   · El bucket `imagenes-codigo`, privado: imágenes de hasta 5 MB, ya achicadas
--     en el navegador.
--   · Tres funciones para el Tramitador (`tramites.gestionar`): la lista de los
--     códigos con su imagen, poner o cambiar la imagen, y quitarla. Cada una de
--     las dos últimas recibe la imagen que la pantalla mostraba: si otra persona
--     la cambió mientras tanto, se rechaza en vez de pisarla sin verla.
--
-- La ve quien ya ve códigos internos en su trabajo (`ve_imagen_de_codigos`):
-- Trámites, Gerencia, Administración, Contabilidad (la documentación de las
-- unidades), Diseño, Supervisión, Almacén, Calidad y quien abre las OT, que ya ve
-- ahí los planos de la unidad. Portería, SSOMA o un conductor no la necesitan.
--
-- Solo agrega: no cambia ni borra ningún dato.

-- 1. Quién la ve ------------------------------------------------------------------------
-- Nunca devuelve null: la usan dos políticas.
create or replace function public.ve_imagen_de_codigos()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    public.usuario_actual() is not null and public.es_usuario_activo()
     and (public.tramites_ve_todos() or public.ve_documentacion_de_unidades()
          or public.tiene_permiso('codigos_internos.ver') or public.tiene_permiso('codigos_internos.area')
          or public.tiene_permiso('codigos_internos.seguimiento')
          or public.tiene_permiso('diseno.codigos') or public.tiene_permiso('diseno.materiales')
          or public.tiene_permiso('ordenes.ver')),
    false);
$$;
revoke all on function public.ve_imagen_de_codigos() from public, anon;
grant execute on function public.ve_imagen_de_codigos() to authenticated;
comment on function public.ve_imagen_de_codigos() is
  'Quien ve la imagen del diseño de los códigos internos: quien ve los trámites, la documentación de las unidades, los códigos internos, los códigos de Diseño o las OT. La usan la política de codigo_imagenes y la del bucket imagenes-codigo (migración 20261231100000).';

-- 2. La tabla ---------------------------------------------------------------------------
create table if not exists public.codigo_imagenes (
  id             uuid primary key default gen_random_uuid(),
  codigo_interno text not null,
  ruta           text not null,
  mime_type      text not null,
  tamano_bytes   integer not null,
  subida_por     uuid default public.usuario_actual() references public.usuarios(id) on delete set null,
  subida_en      timestamptz not null default now(),
  quitada_por    uuid references public.usuarios(id) on delete set null,
  quitada_en     timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint uq_codigo_imagen_ruta unique (ruta),
  constraint ck_codigo_imagen check (
    codigo_interno = upper(btrim(codigo_interno)) and char_length(codigo_interno) between 2 and 60
    and tamano_bytes between 1 and 5242880)
);
comment on table public.codigo_imagenes is
  'Cada imagen del diseño que tuvo un código interno, con quién la puso y quién la quitó o la reemplazó. La vigente es la que no tiene quitada_en. Las pone y quita el Tramitador (tramites.gestionar) por poner_imagen_de_codigo y quitar_imagen_de_codigo. Migración 20261231100000.';

-- Una vigente por código. Es también por donde la buscan las pantallas y las
-- funciones de abajo. Las llaves a usuarios no llevan índice: las cuentas no se
-- borran.
create unique index if not exists uq_codigo_imagen_vigente
  on public.codigo_imagenes (codigo_interno) where quitada_en is null;

alter table public.codigo_imagenes enable row level security;
revoke all on public.codigo_imagenes from public, anon, authenticated;
grant select on public.codigo_imagenes to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'codigo_imagenes'
                    and policyname = 'ver_codigo_imagenes') then
    create policy ver_codigo_imagenes on public.codigo_imagenes for select to authenticated using (false);
  end if;
end $$;
alter policy ver_codigo_imagenes on public.codigo_imagenes to authenticated
  using ((select public.ve_imagen_de_codigos()));
-- Nadie escribe directo: se pone y se quita por las funciones de abajo. Sin
-- grant de insert, update ni delete.

-- El registro no se cambia ni se borra: lo único que pasa con una fila es que
-- se quita, una vez (quién y cuándo). Lo cierra también para una función
-- `security definer` futura o el editor de Supabase.
create or replace function public.fn_codigo_imagen_guardia()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' and old.quitada_en is null and new.quitada_en is not null
     and new.quitada_por is not null
     and new.id = old.id and new.codigo_interno = old.codigo_interno and new.ruta = old.ruta
     and new.mime_type = old.mime_type and new.tamano_bytes = old.tamano_bytes
     and new.subida_por is not distinct from old.subida_por and new.subida_en = old.subida_en
     and new.creado_en = old.creado_en then
    return new;
  end if;
  -- Una cuenta que se da de baja suelta su nombre (`on delete set null`): eso sí pasa.
  if tg_op = 'UPDATE' and (row(new.id, new.codigo_interno, new.ruta, new.mime_type, new.tamano_bytes, new.subida_en,
                               new.quitada_en, new.creado_en)
                           is not distinct from row(old.id, old.codigo_interno, old.ruta, old.mime_type, old.tamano_bytes, old.subida_en,
                               old.quitada_en, old.creado_en))
     and (new.subida_por is null or new.subida_por = old.subida_por)
     and (new.quitada_por is null or new.quitada_por is not distinct from old.quitada_por) then
    return new;
  end if;
  raise exception 'La imagen de un código interno queda como registro: no se cambia ni se borra. Para cambiarla, pon otra.'
    using errcode = 'check_violation';
end;
$$;
revoke all on function public.fn_codigo_imagen_guardia() from public, anon, authenticated;
-- Sin `drop`: en Supabase un DROP cuelga la migración (skill `datos` › Trampas).
create or replace trigger trg_codigo_imagen_guardia
  before update or delete on public.codigo_imagenes
  for each row execute function public.fn_codigo_imagen_guardia();

do $$ begin
  perform public.activar_timestamps('codigo_imagenes');
  perform public.activar_auditoria('codigo_imagenes');
  perform public.activar_registro_de_prueba('codigo_imagenes');
end $$;

-- 3. El bucket --------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imagenes-codigo', 'imagenes-codigo', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- «Algún código nombra esta imagen», vigente o de antes. Lo preguntan las
-- políticas del bucket con el rol de quien mira. Solo dice sí o no de una ruta.
create or replace function public.imagen_de_codigo_anotada(p_ruta text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.codigo_imagenes i where i.ruta = p_ruta);
$$;
revoke all on function public.imagen_de_codigo_anotada(text) from public, anon;
grant execute on function public.imagen_de_codigo_anotada(text) to authenticated;
comment on function public.imagen_de_codigo_anotada(text) is
  'Si algún código interno nombra (o nombró) la imagen de esa ruta. La usan las políticas del bucket imagenes-codigo (migración 20261231100000).';

-- La ruta es {cuenta}/{imagen}: el código no va en ella, porque lleva «/» y
-- espacios. Cada cuenta sube solo a su carpeta y solo con `tramites.gestionar`,
-- el permiso que exige la función que la pone (que también deja al administrador).
-- La ve quien la subió (para quitarla del formulario: Storage quita con un
-- DELETE … RETURNING y le aplica también esta política) y, ya anotada, quien ve
-- las imágenes de los códigos. La suelta (subida y no guardada) la quita su
-- dueño mientras ningún código la nombre; la anotada no la quita nadie: la
-- reemplazada queda como registro.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'imagen_codigo_subir') then
    create policy imagen_codigo_subir on storage.objects for insert to authenticated with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'imagen_codigo_ver') then
    create policy imagen_codigo_ver on storage.objects for select to authenticated using (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'imagen_codigo_quitar_suelta') then
    create policy imagen_codigo_quitar_suelta on storage.objects for delete to authenticated using (false);
  end if;
end $$;
alter policy imagen_codigo_subir on storage.objects with check (
  bucket_id = 'imagenes-codigo' and owner_id = (select auth.uid())::text
  and split_part(name, '/', 1) = (select auth.uid())::text
  and (select public.es_admin() or public.tiene_permiso('tramites.gestionar')));
alter policy imagen_codigo_ver on storage.objects using (
  bucket_id = 'imagenes-codigo'
  and (owner_id = (select auth.uid())::text
       or ((select public.ve_imagen_de_codigos()) and public.imagen_de_codigo_anotada(name))));
alter policy imagen_codigo_quitar_suelta on storage.objects using (
  bucket_id = 'imagenes-codigo' and owner_id = (select auth.uid())::text
  and not public.imagen_de_codigo_anotada(name));

-- 4. Qué códigos llevan imagen ----------------------------------------------------------
-- Los de una unidad que el sistema conoce, de donde los toma también la lista de
-- Diseño (`codigos_internos_de_diseno`): las unidades activas y lo que se cargó
-- con el código. Fuera quedan PLANTA, OFICINA y TODOS LOS ACTIVOS, que no son
-- una unidad, y el número de una OT de mantenimiento o de garantía. De uso
-- interno: la llaman la lista y la función que pone la imagen, para que no
-- puedan decir cosas distintas.
create or replace function public.codigos_que_llevan_imagen()
returns setof text language sql stable security definer set search_path to 'public' rows 200 as $$
  select c.codigo
    from (
      select public.normalizar_codigo_interno(u.codigo_interno) as codigo from public.unidades u where u.activo and u.codigo_interno is not null
      union select public.normalizar_codigo_interno(r.codigo_interno) from public.requerimientos r where r.estado <> 'ANULADO'
      union select public.normalizar_codigo_interno(c.codigo_interno) from public.ordenes_compra_materiales c
             where c.codigo_interno is not null and c.aprobacion not in ('RECHAZADA', 'ANULADA')
      union select public.normalizar_codigo_interno(s.codigo_interno) from public.ordenes_servicio s
             where s.codigo_interno is not null and s.estado <> 'ANULADA'
      union select public.normalizar_codigo_interno(d.codigo_interno) from public.reportes_diarios d where d.anulado_en is null
      union select public.normalizar_codigo_interno(v.codigo_interno) from public.registro_vehiculos v
             where v.codigo_interno is not null and v.anulado_en is null
      union select p.codigo_interno from public.codigo_planos p where p.anulado_en is null
      union select m.codigo_interno from public.codigo_materiales m where m.quitado_en is null
      union select e.codigo_interno from public.codigo_etapas e where e.quitada_en is null
      union select x.codigo_interno from public.codigo_dxf x where x.quitado_en is null
      -- Al corregirle el código a la unidad («Editar OT»), la imagen queda en el de
      -- antes, como sus planos: sale en la lista para poder quitarla. La de una
      -- unidad de baja no, que sigue en su documentación.
      union select i.codigo_interno from public.codigo_imagenes i
             where i.quitada_en is null
               and not exists (select 1 from public.unidades u where public.normalizar_codigo_interno(u.codigo_interno) = i.codigo_interno)
    ) c
   where c.codigo is not null and char_length(c.codigo) between 2 and 60
     and c.codigo not in ('PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS')
     and not public.es_codigo_de_ot(c.codigo);
$$;
revoke all on function public.codigos_que_llevan_imagen() from public, anon, authenticated;
comment on function public.codigos_que_llevan_imagen() is
  'Los códigos internos de una unidad que conoce el sistema: los que llevan imagen de su diseño. De uso interno (migración 20261231100000).';

-- 5. Lo que hace el Tramitador ----------------------------------------------------------
-- La lista de su pantalla. El Tramitador no lee las unidades, los clientes ni las
-- cuentas: la función le da de cada código lo que ya ve en «Documentación de
-- unidades» (placa, vehículo, carrocería, cliente) y quién puso la imagen. Primero
-- las unidades registradas, la más nueva arriba; al final el código que solo está
-- en otros documentos.
create or replace function public.codigos_internos_con_imagen()
returns table (codigo text, placa text, vehiculo text, carroceria text, cliente text, registrada boolean,
               imagen_id uuid, imagen_ruta text, imagen_en timestamptz, imagen_de text)
language plpgsql stable security definer set search_path to 'public' rows 200 as $$
#variable_conflict use_column
begin
  perform public.exigir_permiso('tramites.gestionar');
  return query
  with unidad as (
    select public.normalizar_codigo_interno(u.codigo_interno) as codigo,
           string_agg(distinct nullif(btrim(u.placa), ''), ', ') as placa,
           string_agg(distinct nullif(btrim(concat_ws(' ', u.marca, u.modelo)), ''), ', ') as vehiculo,
           string_agg(distinct tc.nombre::text, ', ') as carroceria,
           string_agg(distinct c.razon_social::text, ', ') as cliente,
           max(u.creado_en) as creada
      from public.unidades u
      left join public.clientes c on c.id = u.cliente_id
      left join public.tipos_carroceria tc on tc.id = u.tipo_carroceria_id
     where u.activo and u.codigo_interno is not null
     group by 1
  )
  select k.codigo, u.placa, u.vehiculo, u.carroceria, u.cliente, u.codigo is not null,
         i.id, i.ruta, i.subida_en,
         case when i.id is not null then
           (select coalesce(nullif(btrim(concat_ws(' ', q.nombres, q.apellidos)), ''), 'Otra cuenta') from public.usuarios q where q.id = i.subida_por) end
    from public.codigos_que_llevan_imagen() as k(codigo)
    left join unidad u on u.codigo = k.codigo
    left join public.codigo_imagenes i on i.codigo_interno = k.codigo and i.quitada_en is null
   order by u.creada desc nulls last, k.codigo;
end;
$$;
comment on function public.codigos_internos_con_imagen() is
  'Los códigos internos de una unidad con su placa, vehículo, carrocería y cliente, y la imagen vigente de su diseño, para la pantalla «Diseños por código» del Tramitador. Exige tramites.gestionar. Migración 20261231100000.';
revoke all on function public.codigos_internos_con_imagen() from public, anon;
grant execute on function public.codigos_internos_con_imagen() to authenticated;

-- p_ruta: «{cuenta}/{uuid}.jpg», ya subida. p_antes: la ruta de la imagen que la
-- pantalla mostraba, o null si no tenía. El mismo envío otra vez (misma ruta,
-- misma persona, ya vigente en ese código) devuelve lo de antes. El tipo y el
-- tamaño son los que guardó Storage, no los que diga el navegador.
create or replace function public.poner_imagen_de_codigo(p_codigo text, p_ruta text, p_antes text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_codigo  text := public.normalizar_codigo_interno(p_codigo);
  v_vigente public.codigo_imagenes%rowtype;
  v_ya      public.codigo_imagenes%rowtype;
  v_objeto  storage.objects%rowtype;
begin
  perform public.exigir_permiso('tramites.gestionar');
  if v_codigo is null then
    raise exception 'Elige el código interno.' using errcode = 'check_violation';
  end if;
  -- Dos personas a la vez con el mismo código: una espera a la otra y ve lo que dejó.
  perform pg_advisory_xact_lock(hashtextextended('codigo_imagenes:' || v_codigo, 0));
  if v_yo is null or p_ruta is null or p_ruta !~ ('^' || v_yo::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'Vuelve a elegir la imagen de «%».', v_codigo using errcode = 'check_violation';
  end if;

  select * into v_vigente from public.codigo_imagenes where codigo_interno = v_codigo and quitada_en is null;

  -- El mismo envío otra vez: ya quedó.
  if found and v_vigente.ruta = p_ruta and v_vigente.subida_por is not distinct from v_yo then
    return v_codigo;
  end if;
  select * into v_ya from public.codigo_imagenes where ruta = p_ruta;
  if found and v_ya.codigo_interno <> v_codigo then
    raise exception 'Esa imagen ya es la de «%». Elígela otra vez para ponerla en «%».', v_ya.codigo_interno, v_codigo
      using errcode = 'check_violation';
  elsif found then
    raise exception 'La imagen de «%» ya quedó la primera vez que la enviaste, y después se cambió. Recarga la pantalla para ver la de ahora.',
      v_codigo using errcode = 'check_violation';
  end if;

  -- La unidad de baja ya no sale en la lista, pero su documentación se sigue abriendo.
  if not exists (select 1 from public.codigos_que_llevan_imagen() as k(codigo) where k.codigo = v_codigo)
     and not exists (select 1 from public.unidades u where public.normalizar_codigo_interno(u.codigo_interno) = v_codigo and not u.activo) then
    raise exception '«%» no es el código interno de una unidad que conozca el sistema. Recarga la pantalla y elígelo de la lista.',
      v_codigo using errcode = 'check_violation';
  end if;

  -- La pantalla mostraba otra cosa: alguien la cambió o la quitó mientras tanto.
  if v_vigente.ruta is distinct from p_antes then
    raise exception 'Mientras tanto la imagen de «%» cambió (en otra pestaña o por otra persona). Recarga la pantalla para verla antes de cambiarla.',
      v_codigo using errcode = 'check_violation';
  end if;

  select * into v_objeto from storage.objects where bucket_id = 'imagenes-codigo' and name = p_ruta;
  if not found or v_objeto.owner_id is distinct from v_yo::text
     or coalesce(v_objeto.metadata->>'mimetype', '') not in ('image/jpeg', 'image/png', 'image/webp')
     or coalesce((v_objeto.metadata->>'size')::bigint, 0) not between 1 and 5242880 then
    raise exception 'La imagen de «%» no terminó de subir: elígela otra vez.', v_codigo using errcode = 'check_violation';
  end if;

  if v_vigente.id is not null then
    update public.codigo_imagenes set quitada_en = now(), quitada_por = v_yo where id = v_vigente.id;
  end if;
  insert into public.codigo_imagenes (codigo_interno, ruta, mime_type, tamano_bytes, subida_por)
  values (v_codigo, p_ruta, v_objeto.metadata->>'mimetype', (v_objeto.metadata->>'size')::integer, v_yo);
  return v_codigo;
end;
$$;
comment on function public.poner_imagen_de_codigo(text, text, text) is
  'El Tramitador (tramites.gestionar) pone o cambia la imagen del diseño de un código interno. p_antes es la imagen que mostraba la pantalla: si la vigente es otra, se rechaza. La anterior queda como registro. Migración 20261231100000.';
revoke all on function public.poner_imagen_de_codigo(text, text, text) from public, anon;
grant execute on function public.poner_imagen_de_codigo(text, text, text) to authenticated;

-- p_ruta: la imagen que la pantalla mostraba. Si ya no está vigente porque esta
-- misma persona la quitó (el mismo envío otra vez), devuelve lo de antes.
create or replace function public.quitar_imagen_de_codigo(p_codigo text, p_ruta text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      uuid := public.usuario_actual();
  v_codigo  text := public.normalizar_codigo_interno(p_codigo);
  v_vigente public.codigo_imagenes%rowtype;
  v_ya      public.codigo_imagenes%rowtype;
begin
  perform public.exigir_permiso('tramites.gestionar');
  if v_codigo is null then
    raise exception 'Elige el código interno.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('codigo_imagenes:' || v_codigo, 0));
  select * into v_vigente from public.codigo_imagenes where codigo_interno = v_codigo and quitada_en is null;
  if found and v_vigente.ruta = p_ruta then
    update public.codigo_imagenes set quitada_en = now(), quitada_por = v_yo where id = v_vigente.id;
    return v_codigo;
  end if;
  -- El mismo envío otra vez: la quitó esta persona y nadie puso otra.
  select * into v_ya from public.codigo_imagenes where ruta = p_ruta and codigo_interno = v_codigo;
  if v_vigente.id is null and v_ya.ruta = p_ruta and v_ya.quitada_por is not distinct from v_yo then
    return v_codigo;
  end if;
  raise exception 'Mientras tanto la imagen de «%» cambió (en otra pestaña o por otra persona). Recarga la pantalla para verla.',
    v_codigo using errcode = 'check_violation';
end;
$$;
comment on function public.quitar_imagen_de_codigo(text, text) is
  'El Tramitador (tramites.gestionar) quita la imagen vigente del diseño de un código interno: solo la que la pantalla mostraba. Queda como registro. Migración 20261231100000.';
revoke all on function public.quitar_imagen_de_codigo(text, text) from public, anon;
grant execute on function public.quitar_imagen_de_codigo(text, text) to authenticated;
