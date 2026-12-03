-- =============================================================================
-- EL COLABORADOR DE DISEÑO CARGA LA LISTA DE MATERIALES, Y EL EVALUADOR SE ESCRIBE
-- -----------------------------------------------------------------------------
-- El puesto de Diseño mandó sus observaciones (OBSERVACIONES.pptx, 2026-12-02):
--
--   1. «Cargar lo de un código» (la lista de materiales que lleva la unidad):
--      «le corresponde al colaborador de Diseño, dado que ellos realizan el
--      diseño». Hasta hoy solo la cargaba quien tiene `diseno.codigos` (el
--      supervisor): el colaborador no entraba a Gestión de materiales.
--   2. «Materiales» en «Lo que Diseño entrega»: «lo llena cada colaborador de
--      Diseño para que pueda estimar la cantidad de material».
--   3. El catálogo «Materiales»: «tiene que estar habilitado para los
--      colaboradores de Diseño (qué materiales tienen a disposición y cuáles ya
--      llegaron de sus unidades) y para el supervisor».
--   4. La evaluación de desempeño sale con «Evaluador: DISEÑO METAL WORK», el
--      nombre de la cuenta: debe poder escribirse el de quien evalúa (el
--      supervisor de Diseño).
--
-- Lo que hace esta migración:
--   * Permiso nuevo `diseno.materiales`: arma y corrige la lista de materiales
--     de un código interno. Lo tiene el colaborador y todo rol que ya tenía
--     `diseno.codigos` (el supervisor sigue cargándola, como antes).
--   * El colaborador además lee el catálogo con `diseno.ver_materiales`, el
--     mismo permiso de lectura de Gerencia (la tabla ya la leía toda cuenta
--     activa: solo cambia la pantalla). Dar de alta un material sigue siendo de
--     quien tiene `diseno.planos`.
--   * `guardar_material_codigo` y `quitar_material_codigo` aceptan
--     `diseno.codigos` o `diseno.materiales`. Quien tiene solo el segundo no
--     sube planos, DXF ni etapas: esas funciones siguen pidiendo `diseno.codigos`.
--   * `puede_ver_codigos_de_diseno` suma `diseno.materiales`: el colaborador lee la
--     lista, lo comprado, lo salido y lo pedido, y también las etapas del código
--     (la política `ver_codigo_etapas` se apoya en esa función: las ven ya los
--     supervisores, Almacén y Gerencia; no tienen importes), quién lleva cada
--     etapa y los datos que dan `codigo_interno_planos` y `codigo_plano_historial`
--     (número, nombre, área, nombre del archivo, quién lo subió y lo recibió): los
--     mismos que ya leen los supervisores. La tabla de planos, sus revisiones, el
--     PDF del plano en Storage, los DXF y `lo_que_debe_diseno` tienen sus propias
--     puertas y NO se abren: la política `ver_codigo_planos` no cambia.
--   * La evaluación guarda el nombre que se escribe como evaluador; sin
--     escribirlo, el de la cuenta, como antes. Se corrige mientras la
--     evaluación es borrador o está devuelta, igual que el resto: enviada, ya
--     no cambia.
--
-- Las funciones que se reemplazan se comparan antes con el texto que el
-- repositorio conoce; si alguien las cambió a mano, la migración se detiene.
-- =============================================================================

do $$
declare
  v_esperado constant jsonb := jsonb_build_object(
    'puede_ver_codigos_de_diseno', 'f805523411fbab9c5df998e1a7443087',
    'guardar_material_codigo', 'b5c0ee6d326069527818df0b5e244f99',
    'quitar_material_codigo', 'af78b48f40df31006a69a38c3a960b68',
    'controlar_evaluacion_diseno', '105bc6c9376dc97e6474a0ed18b77d66');
  f record;
begin
  for f in select p.proname, md5(replace(p.prosrc, E'\r', '')) as huella
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in (select jsonb_object_keys(v_esperado)) loop
    -- Volver a correr la migración encuentra su propio texto: el comentario
    -- `-- diseno-materiales-2026-12-02` que lleva cada una lo deja pasar.
    if f.huella <> v_esperado->>f.proname
       and not exists (select 1 from pg_proc p where p.proname = f.proname and p.pronamespace = 'public'::regnamespace
                          and p.prosrc like '%diseno-materiales-2026-12-02%') then
      raise exception 'La función % de producción no es la que conoce el repositorio (huella %): revisarla antes de reescribirla.',
        f.proname, f.huella;
    end if;
  end loop;
end $$;

-- 1. El permiso y quién lo tiene ---------------------------------------------------------------------

insert into public.permisos (codigo, modulo, descripcion) values
  ('diseno.materiales', 'Diseño', 'Armar y corregir la lista de materiales que lleva cada código interno')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

-- El colaborador y todo el que ya cargaba la lista.
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'diseno.materiales'
  from public.roles r
 where r.codigo = 'DISENO_COLABORADOR'
    or exists (select 1 from public.roles_permisos rp where rp.rol_id = r.id and rp.permiso_codigo = 'diseno.codigos')
on conflict do nothing;

-- El catálogo, en lectura, para el colaborador.
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'diseno.ver_materiales'
  from public.roles r
 where r.codigo = 'DISENO_COLABORADOR'
on conflict do nothing;

-- 2. Quién lee lo que Diseño carga por código ----------------------------------------------------------

create or replace function public.puede_ver_codigos_de_diseno()
returns boolean language sql stable security definer set search_path to 'public' as $$
  -- diseno-materiales-2026-12-02
  select public.es_admin() or public.tiene_permiso('diseno.codigos') or public.tiene_permiso('codigos_internos.ver')
      or public.tiene_permiso('codigos_internos.area') or public.tiene_permiso('codigos_internos.seguimiento')
      or public.tiene_permiso('diseno.materiales');
$$;
revoke all on function public.puede_ver_codigos_de_diseno() from public, anon;
grant execute on function public.puede_ver_codigos_de_diseno() to authenticated;

-- 2b. Las otras funciones de lectura que tienen su propia puerta ------------------------------------------
-- Dos funciones que lee la pantalla de un código repiten la lista de permisos de
-- `puede_ver_codigos_de_diseno` en vez de llamarla (y sin los que se sumaron
-- después): `codigos_internos_de_diseno` (20261106100000, la lista de códigos) y
-- `codigo_interno_planos` (20261015200000, los planos vigentes: el número y el nombre,
-- para decir de cuál sale un material). A cada una se le agrega solo `diseno.materiales`
-- sobre el texto que tiene la base, sin reescribirla entera; si el texto no es el que se
-- espera, se detiene. `lo_que_debe_diseno` NO se toca: lo que Diseño entrega (ficha,
-- planos, DXF) no es del colaborador y la pantalla no se lo muestra.
do $$
declare
  v_def text;
  f record;
begin
  for f in
    select * from (values
      ('codigos_internos_de_diseno',
       $v$or public.tiene_permiso('codigos_internos.seguimiento')) then$v$,
       $v$or public.tiene_permiso('codigos_internos.seguimiento')
              or public.tiene_permiso('diseno.materiales')) then$v$),
      ('codigo_interno_planos',
       $v$or public.tiene_permiso('codigos_internos.ver') or public.tiene_permiso('codigos_internos.seguimiento');$v$,
       $v$or public.tiene_permiso('codigos_internos.ver') or public.tiene_permiso('codigos_internos.seguimiento')
                      or public.tiene_permiso('diseno.materiales');$v$)
    ) as x(funcion, viejo, nuevo)
  loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f.funcion;
    if v_def is null then
      raise exception 'No existe public.%: aplicar antes la migración que la crea.', f.funcion;
    end if;
    v_def := replace(v_def, E'\r', '');
    if position('diseno.materiales' in v_def) > 0 then
      continue;
    end if;
    if (length(v_def) - length(replace(v_def, f.viejo, ''))) <> length(f.viejo) then
      raise exception 'La función % de la base no es la que conoce el repositorio: revisarla antes de tocarla.', f.funcion;
    end if;
    execute replace(v_def, f.viejo, f.nuevo);
  end loop;
end $$;

-- 3. La lista de materiales: la arma quien tiene `diseno.codigos` o `diseno.materiales` ----------------

create or replace function public.guardar_material_codigo(
  p_id uuid, p_codigo text, p_material uuid, p_cantidad numeric, p_plano uuid, p_observacion text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo     uuid := public.usuario_actual();
  v_codigo text;
  v_linea  public.codigo_materiales%rowtype;
  v_obs    text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_id     uuid;
begin
  -- diseno-materiales-2026-12-02
  if not public.tiene_permiso('diseno.codigos') then
    perform public.exigir_permiso('diseno.materiales');
  end if;
  if p_id is not null then
    select * into v_linea from public.codigo_materiales where id = p_id for update;
    if not found or v_linea.quitado_en is not null then
      raise exception 'Esa línea ya no está en la lista. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    v_codigo := v_linea.codigo_interno;
  else
    v_codigo := public.exigir_codigo_de_unidad(p_codigo);
  end if;

  if not exists (select 1 from public.materiales m where m.id = p_material and m.activo) then
    raise exception 'Elige el material del catálogo.' using errcode = 'check_violation';
  end if;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > 999999 then
    raise exception 'Escribe la cantidad, más de cero.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_obs, '')) > 500 then
    raise exception 'La observación pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  if p_plano is not null and not exists (select 1 from public.codigo_planos p
                                           where p.id = p_plano and p.codigo_interno = v_codigo and p.anulado_en is null) then
    raise exception 'Ese plano no está vigente en el código %: elige otro o déjalo sin plano.', v_codigo using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.codigo_materiales m
              where m.codigo_interno = v_codigo and m.material_id = p_material and m.plano_id is not distinct from p_plano
                and m.quitado_en is null and m.id is distinct from p_id) then
    raise exception 'Ese material ya está en la lista %: corrige su cantidad.',
      case when p_plano is null then 'sin plano' else 'del mismo plano' end using errcode = 'check_violation';
  end if;

  if p_id is null then
    insert into public.codigo_materiales (codigo_interno, material_id, cantidad, plano_id, observacion, creado_por)
    values (v_codigo, p_material, round(p_cantidad, 3), p_plano, v_obs, v_yo)
    returning id into v_id;
  else
    update public.codigo_materiales
       set material_id = p_material, cantidad = round(p_cantidad, 3), plano_id = p_plano, observacion = v_obs, actualizado_por = v_yo
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;
comment on function public.guardar_material_codigo(uuid, text, uuid, numeric, uuid, text) is
  'Diseño agrega (p_id vacío) o corrige una línea de la lista de materiales de un código interno. Exige diseno.codigos o diseno.materiales (el colaborador).';
revoke all on function public.guardar_material_codigo(uuid, text, uuid, numeric, uuid, text) from public, anon;
grant execute on function public.guardar_material_codigo(uuid, text, uuid, numeric, uuid, text) to authenticated;

create or replace function public.quitar_material_codigo(p_id uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
begin
  -- diseno-materiales-2026-12-02
  if not public.tiene_permiso('diseno.codigos') then
    perform public.exigir_permiso('diseno.materiales');
  end if;
  update public.codigo_materiales set quitado_en = now(), quitado_por = public.usuario_actual()
   where id = p_id and quitado_en is null;
  if not exists (select 1 from public.codigo_materiales where id = p_id) then
    raise exception 'Esa línea no existe. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  return p_id;
end;
$$;
revoke all on function public.quitar_material_codigo(uuid) from public, anon;
grant execute on function public.quitar_material_codigo(uuid) to authenticated;

-- 4. El nombre del evaluador se escribe -----------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'diseno_evaluaciones_evaluador_nombre_check') then
    alter table public.diseno_evaluaciones add constraint diseno_evaluaciones_evaluador_nombre_check
      check (evaluador_nombre is null or length(evaluador_nombre) <= 120) not valid;
  end if;
end $$;

create or replace function public.controlar_evaluacion_diseno()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_usuario     uuid := public.usuario_actual();
  v_observacion text;
  v_nombre      text;
  v_cargo       text;
  c_sellos constant text[] := array['estado', 'enviada_en', 'observacion', 'observada_por', 'observada_en',
                                    'recibida_por', 'recibida_en', 'actualizado_en'];
begin
  -- diseno-materiales-2026-12-02
  if tg_op = 'INSERT' then
    perform public.exigir_permiso('diseno.evaluar');
    -- Sin sesión (una migración, la clave de servicio) se respeta lo que viene.
    if v_usuario is not null then
      new.evaluador_id := v_usuario;
    end if;
    -- El nombre del evaluador queda copiado: es el que va en la firma, y
    -- Administración no tiene por qué poder leer la ficha de usuarios. Si quien
    -- evalúa lo escribe (el supervisor de Diseño, no el de la cuenta) se respeta.
    select nullif(btrim(coalesce(u.nombres, '') || ' ' || coalesce(u.apellidos, '')), ''), nullif(btrim(u.cargo), '')
      into v_nombre, v_cargo
      from public.usuarios u
     where u.id = new.evaluador_id;
    -- El cargo de la cuenta solo acompaña al nombre de la cuenta: con otro nombre
    -- escrito, el cargo es el que se escribió, o ninguno (no el de otra persona).
    if nullif(btrim(new.evaluador_nombre), '') is null then
      new.evaluador_nombre := v_nombre;
      new.evaluador_cargo := coalesce(nullif(btrim(new.evaluador_cargo), ''), v_cargo);
    else
      new.evaluador_nombre := btrim(new.evaluador_nombre);
      new.evaluador_cargo := nullif(btrim(new.evaluador_cargo), '');
    end if;
    new.estado := 'BORRADOR';
    new.enviada_en := null; new.observacion := null; new.observada_por := null; new.observada_en := null;
    new.recibida_por := null; new.recibida_en := null;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.estado <> 'BORRADOR' or old.enviada_en is not null then
      raise exception 'Esta evaluación ya salió hacia Administración: queda como constancia y no se borra.';
    end if;
    if v_usuario is not null and v_usuario is distinct from old.evaluador_id and not public.es_admin() then
      raise exception 'Solo quien hizo la evaluación puede borrar su borrador.';
    end if;
    return old;
  end if;

  -- UPDATE. Quién la hizo y cuándo no cambia nunca.
  v_observacion := nullif(btrim(coalesce(new.observacion, '')), '');
  new.id := old.id;
  new.evaluador_id := old.evaluador_id;
  new.evaluador_nombre := coalesce(nullif(btrim(new.evaluador_nombre), ''), old.evaluador_nombre);
  new.creado_en := old.creado_en;

  if (to_jsonb(new) - c_sellos) is distinct from (to_jsonb(old) - c_sellos) then
    perform public.exigir_permiso('diseno.evaluar');
    if v_usuario is not null and v_usuario is distinct from old.evaluador_id and not public.es_admin() then
      raise exception 'Solo quien hizo la evaluación puede corregirla.';
    end if;
    if old.estado not in ('BORRADOR', 'OBSERVADA') then
      raise exception 'La evaluación ya se envió a Administración y está cerrada. Para corregirla, Administración tiene que devolverla.';
    end if;
  end if;

  new.enviada_en := old.enviada_en;
  new.observacion := old.observacion; new.observada_por := old.observada_por; new.observada_en := old.observada_en;
  new.recibida_por := old.recibida_por; new.recibida_en := old.recibida_en;

  if new.estado is distinct from old.estado then
    if new.estado = 'ENVIADA' and old.estado in ('BORRADOR', 'OBSERVADA') then
      perform public.exigir_permiso('diseno.evaluar');
      if v_usuario is not null and v_usuario is distinct from old.evaluador_id and not public.es_admin() then
        raise exception 'Solo quien hizo la evaluación puede enviarla.';
      end if;
      new.enviada_en := now();
    elsif new.estado = 'OBSERVADA' and old.estado = 'ENVIADA' then
      perform public.exigir_permiso('administracion.recibir_evaluacion');
      if length(coalesce(v_observacion, '')) < 10 then
        raise exception 'Explica en al menos 10 caracteres qué hay que corregir en la evaluación.';
      end if;
      new.observacion := v_observacion; new.observada_por := v_usuario; new.observada_en := now();
    elsif new.estado = 'RECIBIDA' and old.estado = 'ENVIADA' then
      perform public.exigir_permiso('administracion.recibir_evaluacion');
      new.recibida_por := v_usuario; new.recibida_en := now();
    else
      raise exception 'Una evaluación % no puede pasar a %.',
        lower(case old.estado when 'BORRADOR' then 'en borrador' when 'OBSERVADA' then 'devuelta' else old.estado end),
        lower(case new.estado when 'BORRADOR' then 'borrador' when 'OBSERVADA' then 'devuelta' else new.estado end);
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.controlar_evaluacion_diseno() from public, anon, authenticated;

