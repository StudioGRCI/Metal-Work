-- =============================================================================
-- LA EVALUACIÓN DE DESEMPEÑO LA HACE CADA JEFE DE SU ÁREA, Y LA RECIBE RECURSOS HUMANOS
-- -----------------------------------------------------------------------------
-- Pedido 31 de Administración (observaciones del 2026-12-10): «Evaluación de
-- desempeño: didáctica y fácil de usar desde el móvil, se requiere por cada
-- jefe y área. De igual modo requiero descargar reportes de ello en formato
-- EXCEL y PDF por año, mes, semana.»
--
-- Hasta hoy el «Formato para evaluación del desempeño laboral del personal de
-- la empresa Metal Work Perú SAC» solo lo llenaba Diseño e Ingeniería
-- (`diseno.evaluar`, migración 20261001190000) y lo recibía Administración.
-- Desde la decisión de StudioGRCI del 2026-12-12 («Jefes evalúan; recibe RR. HH.»):
--   · `evaluaciones.evaluar`: Gerencia General, Gerencia de Producción,
--     Supervisión General y la Supervisión de cada área, Logística y
--     Administración (la de su oficina). Diseño sigue con `diseno.evaluar`, que
--     vale lo mismo. Las jefaturas de producción y de taller ya no tienen
--     cuentas (las reemplazó Supervisión). Cada uno ve solo las suyas.
--   · `evaluaciones.recibir`: Recursos Humanos las recibe o las devuelve con
--     una observación, en vez de Administración. Quien la hizo no la recibe.
--   · `evaluaciones.consultar`: Administración ve las enviadas de todas las
--     áreas y baja los reportes, sin recibirlas ni devolverlas.
--   · `administracion.recibir_evaluacion` se retira: ya no lo pide nada.
--   · El aviso de la evaluación enviada va a Recursos Humanos, y la devuelta le
--     avisa a quien la hizo (antes no se enteraba).
--
-- La evaluación puede nombrar a la persona de Personal (`trabajador_id`): así
-- se elige de la lista en el teléfono en vez de escribir el nombre, y sale en
-- el perfil de esa persona para quien puede leer la evaluación. El nombre, el
-- puesto y el área siguen copiados en la fila, como en el papel.
--
-- La tabla conserva su nombre (`diseno_evaluaciones`) y la pantalla su
-- dirección: los avisos ya enviados llevan a ella.
--
-- Las dos funciones de disparador se comparan antes con el texto que el
-- repositorio conoce (20261202100000 y 20261026160000); si alguien las cambió a
-- mano, la migración se detiene.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_proc p
              where p.proname = 'controlar_evaluacion_diseno' and p.pronamespace = 'public'::regnamespace
                and md5(replace(p.prosrc, E'\r', '')) <> '563cda8ad4447cc20ce4437fbb0db643'
                and p.prosrc not like '%evaluacion-por-jefe-2026-12-15%') then
    raise exception 'La función controlar_evaluacion_diseno de producción no es la que conoce el repositorio: revisarla antes de reescribirla.';
  end if;
  if exists (select 1 from pg_proc p
              where p.proname = 'fn_evaluacion_diseno_avisa' and p.pronamespace = 'public'::regnamespace
                and md5(replace(p.prosrc, E'\r', '')) <> '6ed41fb516b37ea181269dd2235c479e'
                and p.prosrc not like '%evaluacion-a-rrhh-2026-12-15%') then
    raise exception 'La función fn_evaluacion_diseno_avisa de producción no es la que conoce el repositorio: revisarla antes de reescribirla.';
  end if;
end $$;

-- 1. Los permisos y quién los tiene ------------------------------------------------------------------

insert into public.permisos (codigo, modulo, descripcion) values
  ('evaluaciones.evaluar', 'Recursos Humanos', 'Evaluar el desempeño del personal a su cargo y enviarlo a Recursos Humanos'),
  ('evaluaciones.recibir', 'Recursos Humanos', 'Recibir o devolver las evaluaciones de desempeño que envía cada jefe'),
  ('evaluaciones.consultar', 'Recursos Humanos', 'Consultar las evaluaciones de desempeño enviadas y bajar sus reportes')
on conflict (codigo) do update set descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, p.codigo
  from public.roles r
  join (values ('GERENTE', 'evaluaciones.evaluar'), ('GERENTE_PRODUCCION', 'evaluaciones.evaluar'),
               ('SUPERVISOR_GENERAL', 'evaluaciones.evaluar'), ('SUPERVISOR', 'evaluaciones.evaluar'),
               ('COMPRADOR', 'evaluaciones.evaluar'), ('ADMINISTRACION', 'evaluaciones.evaluar'),
               ('RECURSOS_HUMANOS', 'evaluaciones.recibir'), ('ADMINISTRACION', 'evaluaciones.consultar')) as p(rol, codigo)
    on p.rol = r.codigo
on conflict do nothing;

-- Recibir ya no es de Administración: el permiso de antes queda sin puesto y sin uso.
do $$
begin
  delete from public.roles_permisos where permiso_codigo = 'administracion.recibir_evaluacion';
end $$;
update public.permisos
   set descripcion = 'Retirado el 2026-12-12: las evaluaciones las recibe Recursos Humanos (evaluaciones.recibir)'
 where codigo = 'administracion.recibir_evaluacion';

-- Quien evalúa: Diseño con su permiso de siempre, los demás jefes con el nuevo.
create or replace function public.puede_evaluar_desempeno()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.es_admin() or public.tiene_permiso('diseno.evaluar') or public.tiene_permiso('evaluaciones.evaluar');
$$;
revoke all on function public.puede_evaluar_desempeno() from public, anon;
grant execute on function public.puede_evaluar_desempeno() to authenticated;

-- Lo mismo, como guarda de las funciones: sin sesión (una migración) no pregunta.
create or replace function public.exigir_evaluar_desempeno()
returns void
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if public.usuario_actual() is not null and not public.puede_evaluar_desempeno() then
    raise exception 'Evaluar el desempeño lo hace la jefatura de cada área: tu puesto no evalúa.'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke all on function public.exigir_evaluar_desempeno() from public, anon, authenticated;

-- 2. La persona evaluada, de Personal ---------------------------------------------------------------
-- Índice: el perfil de la persona busca sus evaluaciones por esta columna
-- (cumple (b) de «Lo que ya se midió», skill `datos`). Una persona no se borra:
-- se da de baja.
alter table public.diseno_evaluaciones
  add column if not exists trabajador_id uuid references public.trabajadores(id);
create index if not exists ix_diseno_evaluaciones_trabajador on public.diseno_evaluaciones (trabajador_id) where trabajador_id is not null;

-- El personal activo para elegir a quién se evalúa: nombre, cargo, área e
-- ingreso, sin DNI ni nada de RR. HH. Los jefes no leen `trabajadores`.
create or replace function public.personal_para_evaluar()
returns table (trabajador_id uuid, nombre text, cargo text, area text, fecha_ingreso date)
language plpgsql
stable
security definer
set search_path to 'public'
rows 200
as $$
#variable_conflict use_column
begin
  perform public.exigir_evaluar_desempeno();
  return query
    select t.id, btrim(t.apellidos || ', ' || t.nombres), t.cargo, a.nombre, t.fecha_ingreso
      from public.trabajadores t
      left join public.areas a on a.id = t.area_id
     where t.activo
     -- Primero la gente del área de quien evalúa: el supervisor no recorre toda la empresa.
     order by (t.area_id is not distinct from (select u.area_id from public.usuarios u where u.id = public.usuario_actual())) desc,
              a.nombre nulls last, t.apellidos, t.nombres;
end;
$$;
revoke all on function public.personal_para_evaluar() from public, anon;
grant execute on function public.personal_para_evaluar() to authenticated;

-- 3. El disparador: el permiso de Diseño o el de cada jefe --------------------------------------------
create or replace function public.controlar_evaluacion_diseno()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_usuario     uuid := public.usuario_actual();
  v_observacion text;
  v_nombre      text;
  v_cargo       text;
  c_sellos constant text[] := array['estado', 'enviada_en', 'observacion', 'observada_por', 'observada_en',
                                    'recibida_por', 'recibida_en', 'actualizado_en'];
begin
  -- evaluacion-por-jefe-2026-12-15
  if tg_op = 'INSERT' then
    perform public.exigir_evaluar_desempeno();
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
      raise exception 'Esta evaluación ya se envió: queda como constancia y no se borra.';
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
    perform public.exigir_evaluar_desempeno();
    if v_usuario is not null and v_usuario is distinct from old.evaluador_id and not public.es_admin() then
      raise exception 'Solo quien hizo la evaluación puede corregirla.';
    end if;
    if old.estado not in ('BORRADOR', 'OBSERVADA') then
      raise exception 'La evaluación ya se envió a Recursos Humanos y está cerrada. Para corregirla, Recursos Humanos tiene que devolverla.';
    end if;
  end if;

  new.enviada_en := old.enviada_en;
  new.observacion := old.observacion; new.observada_por := old.observada_por; new.observada_en := old.observada_en;
  new.recibida_por := old.recibida_por; new.recibida_en := old.recibida_en;

  if new.estado is distinct from old.estado then
    if new.estado = 'ENVIADA' and old.estado in ('BORRADOR', 'OBSERVADA') then
      perform public.exigir_evaluar_desempeno();
      if v_usuario is not null and v_usuario is distinct from old.evaluador_id and not public.es_admin() then
        raise exception 'Solo quien hizo la evaluación puede enviarla.';
      end if;
      new.enviada_en := now();
    elsif new.estado = 'OBSERVADA' and old.estado = 'ENVIADA' then
      perform public.exigir_permiso('evaluaciones.recibir');
      if v_usuario is not null and v_usuario = old.evaluador_id then
        raise exception 'Quien hizo la evaluación no la devuelve: lo hace Recursos Humanos.';
      end if;
      if length(coalesce(v_observacion, '')) < 10 then
        raise exception 'Explica en al menos 10 caracteres qué hay que corregir en la evaluación.';
      end if;
      new.observacion := v_observacion; new.observada_por := v_usuario; new.observada_en := now();
    elsif new.estado = 'RECIBIDA' and old.estado = 'ENVIADA' then
      perform public.exigir_permiso('evaluaciones.recibir');
      if v_usuario is not null and v_usuario = old.evaluador_id then
        raise exception 'Quien hizo la evaluación no la recibe: lo hace Recursos Humanos.';
      end if;
      new.recibida_por := v_usuario; new.recibida_en := now();
    else
      raise exception 'Una evaluación % no puede pasar a %.',
        lower(case old.estado when 'BORRADOR' then 'en borrador' when 'OBSERVADA' then 'devuelta' else old.estado end),
        lower(case new.estado when 'BORRADOR' then 'borrador' when 'OBSERVADA' then 'devuelta' else new.estado end);
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.controlar_evaluacion_diseno() from public, anon, authenticated;

-- 4. Quién la ve y la escribe: el que la hizo, Recursos Humanos (recibe) y Administración (consulta) ---
alter policy diseno_evaluaciones_ver on public.diseno_evaluaciones
  using (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
    or (((select public.tiene_permiso('evaluaciones.recibir')) or (select public.tiene_permiso('evaluaciones.consultar')))
        and estado in ('ENVIADA', 'OBSERVADA', 'RECIBIDA'))
  );

alter policy diseno_evaluaciones_crear on public.diseno_evaluaciones
  with check (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
  );

alter policy diseno_evaluaciones_editar on public.diseno_evaluaciones
  using (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
    or ((select public.tiene_permiso('evaluaciones.recibir')) and estado in ('ENVIADA', 'OBSERVADA', 'RECIBIDA'))
  )
  with check (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
    or ((select public.tiene_permiso('evaluaciones.recibir')) and estado in ('OBSERVADA', 'RECIBIDA'))
  );

alter policy diseno_evaluaciones_borrar on public.diseno_evaluaciones
  using (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
  );

comment on table public.diseno_evaluaciones is
  'Evaluaciones de desempeño del personal: las hace Diseño o la jefatura de cada área, las recibe Recursos Humanos y las consulta Administración (migraciones 20261001190000 y 20261215100000).';

-- 5. Los avisos: la enviada, a Recursos Humanos; la devuelta, a quien la hizo -------------------------
create or replace function public.fn_evaluacion_diseno_avisa()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- evaluacion-a-rrhh-2026-12-15
  if new.estado = 'ENVIADA' and (tg_op = 'INSERT' or old.estado is distinct from 'ENVIADA') then
    perform public.notificar_a_permiso(
      'evaluaciones.recibir',
      'Evaluación de desempeño por recibir: ' || new.evaluado_nombre,
      new.puesto || ' · ' || new.area_servicio || ' · ' || to_char(new.fecha_evaluacion, 'DD/MM/YYYY'),
      '/diseno/evaluaciones/' || new.id,
      'diseno_evaluaciones', new.id, public.usuario_actual());
  elsif tg_op = 'UPDATE' and new.estado = 'OBSERVADA' and old.estado = 'ENVIADA' and new.evaluador_id is not null then
    perform public.notificar_a_usuario(
      new.evaluador_id,
      'Evaluación devuelta para corregir: ' || new.evaluado_nombre,
      'Recursos Humanos pide: ' || coalesce(new.observacion, ''),
      '/diseno/evaluaciones/' || new.id,
      'diseno_evaluaciones', new.id, public.usuario_actual());
  end if;
  return null;
end;
$$;
revoke all on function public.fn_evaluacion_diseno_avisa() from public, anon, authenticated;
