-- =============================================================================
-- LA EVALUACIÓN DE DESEMPEÑO LA HACE CADA JEFE DE SU ÁREA, Y LA RECIBE ADMINISTRACIÓN
-- -----------------------------------------------------------------------------
-- Pedido 31 de Administración (observaciones del 2026-12-10): «Evaluación de
-- desempeño: didáctica y fácil de usar desde el móvil, se requiere por cada
-- jefe y área. De igual modo requiero descargar reportes de ello en formato
-- EXCEL y PDF por año, mes, semana.»
--
-- Hasta hoy el «Formato para evaluación del desempeño laboral del personal de
-- la empresa Metal Work Perú SAC» solo lo llenaba Diseño e Ingeniería
-- (`diseno.evaluar`, migración 20261001190000). Ahora lo llena cada jefe para
-- la gente de su área, con el mismo formato, el mismo circuito y la misma
-- reserva (decisión del 2026-12-12, la recomendada: «Jefes evalúan; recibe
-- Administración»):
--   · `evaluaciones.evaluar`: Gerencia de Producción, Supervisión General y la
--     Supervisión de cada área, Logística y Administración (la de su oficina).
--     Gerencia General no: no ve las evaluaciones (regla del 2026-10-01). Diseño
--     sigue con `diseno.evaluar`, que vale lo mismo. Las jefaturas de
--     producción y de taller ya no tienen cuentas (las reemplazó Supervisión).
--   · Escriben las suyas, las corrigen mientras no salgan y las envían.
--   · Administración las recibe o las devuelve, como las de Diseño.
--   · Nadie más las lee: ni Recursos Humanos ni Supervisión General ven las
--     de otros (regla de la empresa del 2026-10-01).
--
-- La evaluación puede nombrar a la persona de Personal (`trabajador_id`): así
-- se elige de la lista en el teléfono en vez de escribir el nombre, y sale en
-- el perfil de esa persona para quien puede leer la evaluación. El nombre, el
-- puesto y el área siguen copiados en la fila, como en el papel.
--
-- La tabla conserva su nombre (`diseno_evaluaciones`) y la pantalla su
-- dirección: los avisos ya enviados a Administración llevan a ella.
--
-- La función del disparador se compara antes con el texto que el repositorio
-- conoce (20261202100000); si alguien la cambió a mano, la migración se detiene.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_proc p
              where p.proname = 'controlar_evaluacion_diseno' and p.pronamespace = 'public'::regnamespace
                and md5(replace(p.prosrc, E'\r', '')) <> '563cda8ad4447cc20ce4437fbb0db643'
                and p.prosrc not like '%evaluacion-por-jefe-2026-12-15%') then
    raise exception 'La función controlar_evaluacion_diseno de producción no es la que conoce el repositorio: revisarla antes de reescribirla.';
  end if;
end $$;

-- 1. El permiso y quién lo tiene ---------------------------------------------------------------------

insert into public.permisos (codigo, modulo, descripcion) values
  ('evaluaciones.evaluar', 'Recursos Humanos', 'Evaluar el desempeño del personal de su área y enviarlo a Administración')
on conflict (codigo) do update set descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'evaluaciones.evaluar'
  from public.roles r
 where r.codigo in ('GERENTE_PRODUCCION', 'SUPERVISOR_GENERAL', 'SUPERVISOR', 'COMPRADOR', 'ADMINISTRACION')
on conflict do nothing;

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
     order by a.nombre nulls last, t.apellidos, t.nombres;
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
    perform public.exigir_evaluar_desempeno();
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
      perform public.exigir_evaluar_desempeno();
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
$function$;
revoke all on function public.controlar_evaluacion_diseno() from public, anon, authenticated;

-- 4. Quién la ve y la escribe: el que la hizo (Diseño o un jefe) y Administración --------------------
alter policy diseno_evaluaciones_ver on public.diseno_evaluaciones
  using (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
    or ((select public.tiene_permiso('administracion.recibir_evaluacion')) and estado in ('ENVIADA', 'OBSERVADA', 'RECIBIDA'))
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
    or ((select public.tiene_permiso('administracion.recibir_evaluacion')) and estado in ('ENVIADA', 'OBSERVADA', 'RECIBIDA'))
  )
  with check (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
    or ((select public.tiene_permiso('administracion.recibir_evaluacion')) and estado in ('OBSERVADA', 'RECIBIDA'))
  );

alter policy diseno_evaluaciones_borrar on public.diseno_evaluaciones
  using (
    (select public.es_admin())
    or ((select public.puede_evaluar_desempeno()) and evaluador_id = (select auth.uid()))
  );

comment on table public.diseno_evaluaciones is
  'Evaluaciones de desempeño del personal: las hace Diseño o la jefatura de cada área y las recibe Administración (migraciones 20261001190000 y 20261215100000).';
