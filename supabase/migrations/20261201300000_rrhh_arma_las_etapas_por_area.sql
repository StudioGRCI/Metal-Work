-- Recursos Humanos arma las etapas por área de cada código interno.
--
-- Hasta hoy las etapas de una unidad las ponía Diseño (Habilitado para
-- Maestranza y Ensamblaje para Producción) y cada supervisor agregaba las de su
-- área; Recursos Humanos solo decía quién llevaba cada una. La empresa lo quiere
-- al revés (2026-12-01): Recursos Humanos reparte el trabajo de cada unidad
-- entre las áreas y le da a cada una su tiempo, con su fecha comprometida, y esa
-- fecha se puede mover igual que la de entrega al cliente. Diseño se queda con
-- los planos, la lista de materiales y los DXF, y las etapas solo las consulta.
-- El supervisor sigue partiendo la etapa de su área en subetapas y marcando
-- cuándo empezó y cuándo terminó.
--
--   * `guardar_etapa_codigo` y `par_de_etapas_codigo` pasan a Recursos Humanos
--     (`rrhh.tiempos_entrega_asignar`, el mismo permiso con que ya asigna quién
--     lleva cada etapa; Gerencia consulta). La etapa puede ser de cualquier área
--     activa, ya no solo de Maestranza o Producción.
--   * Mover y quitar una etapa de arriba lo hace Recursos Humanos; las
--     subetapas siguen siendo de su supervisor (`puede_tocar_etapa`).
--   * El supervisor ya no crea etapas sueltas de su área: solo subetapas.
--   * Cada etapa guarda su primera fecha comprometida (`fin_plan_inicial`):
--     si la fecha se mueve, se ve de cuál a cuál.
--   * Al supervisor del área le llega un aviso cuando Recursos Humanos le da
--     una etapa o le mueve la fecha.
--
-- En producción no había ninguna etapa cargada al aplicarla (2026-12-01): no
-- cambia de dueño nada que ya exista.

-- 1. La primera fecha comprometida ---------------------------------------------
alter table public.codigo_etapas add column if not exists fin_plan_inicial date;

comment on column public.codigo_etapas.fin_plan_inicial is
  'La primera fecha comprometida que tuvo la etapa. No cambia: si la fecha se mueve, la pantalla dice de cuál a cuál.';

create or replace function public.fn_etapa_guarda_su_primera_fecha()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'UPDATE' and old.fin_plan_inicial is not null then
    new.fin_plan_inicial := old.fin_plan_inicial;
  elsif new.fin_plan_inicial is null then
    new.fin_plan_inicial := new.fin_plan;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_etapa_guarda_su_primera_fecha() from public, anon, authenticated;

-- Sin lista de columnas: la primera fecha también se cuida cuando el UPDATE
-- no trae `fin_plan` (skill esquema › «after update of» mira el SET).
create or replace trigger trg_codigo_etapas_primera_fecha
  before insert or update on public.codigo_etapas
  for each row execute function public.fn_etapa_guarda_su_primera_fecha();

-- Las que ya tenían fecha: esa es su primera.
do $$
begin
  update public.codigo_etapas set fin_plan_inicial = fin_plan
   where fin_plan_inicial is null and fin_plan is not null;
end $$;

-- 2. El aviso al área ---------------------------------------------------------------
-- A los supervisores del área de la etapa (y a quien supervisa todas), con el
-- enlace a su bandeja de Planos y etapas.
create or replace function public.avisar_area_de_la_etapa(p_area uuid, p_codigo text, p_titulo text, p_cuerpo text, p_etapa uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_codigo text := replace(replace(replace(replace(replace(replace(p_codigo, '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+');
  v_filas integer;
begin
  if p_area is null then
    return 0;
  end if;
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
  select u.id, p_titulo, p_cuerpo, '/planos?q=' || v_codigo, 'codigo_etapas', p_etapa, clock_timestamp()
    from public.usuarios u
   where u.activo
     and u.id is distinct from public.usuario_actual()
     and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'codigos_internos.area')
     and (u.area_id = p_area
          or exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'produccion.cualquier_area'));
  get diagnostics v_filas = row_count;
  return v_filas;
end;
$$;
comment on function public.avisar_area_de_la_etapa(uuid, text, text, text, uuid) is
  'Avisa a los supervisores del área (y a quien supervisa todas) que Recursos Humanos le dio una etapa o le movió la fecha. Interna.';
revoke all on function public.avisar_area_de_la_etapa(uuid, text, text, text, uuid) from public, anon, authenticated;

-- 3. Quién toca cada etapa ------------------------------------------------------
-- Las de arriba, Recursos Humanos; las que agregó un área (sus subetapas y las
-- de antes), su supervisor.
create or replace function public.puede_tocar_etapa(p_etapa codigo_etapas)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select public.usuario_actual() is null or public.es_admin()
      or (not p_etapa.de_area and p_etapa.padre_id is null and public.tiene_permiso('rrhh.tiempos_entrega_asignar'))
      or (p_etapa.de_area and public.tiene_permiso('codigos_internos.area') and p_etapa.area_id is not null
          and public.puede_hoja_de_area(p_etapa.area_id));
$$;

-- 4. Agregar o corregir una etapa: Recursos Humanos ------------------------------
create or replace function public.guardar_etapa_codigo(p_id uuid, p_codigo text, p_nombre text, p_area uuid, p_inicio_plan date, p_fin_plan date)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
declare
  v_yo     uuid := public.usuario_actual();
  v_codigo text;
  v_etapa  public.codigo_etapas%rowtype;
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_area   text;
  v_id     uuid;
begin
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  if p_id is not null then
    select * into v_etapa from public.codigo_etapas where id = p_id for update;
    if not found or v_etapa.quitada_en is not null then
      raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    if v_etapa.padre_id is not null then
      raise exception '«%» es una subetapa: la corrige el supervisor de su área.', v_etapa.nombre using errcode = 'check_violation';
    end if;
    v_codigo := v_etapa.codigo_interno;
  else
    v_codigo := public.exigir_codigo_de_unidad(p_codigo);
  end if;
  if char_length(v_nombre) not between 2 and 120 then
    raise exception 'Escribe el nombre de la etapa, por ejemplo Habilitado, Ensamblaje o Arenado y pintura.' using errcode = 'check_violation';
  end if;
  select a.nombre into v_area from public.areas a where a.id = p_area and a.activo;
  if v_area is null then
    raise exception 'Elige el área que hace la etapa.' using errcode = 'check_violation';
  end if;
  if p_area is distinct from v_etapa.area_id and not public.area_con_quien_marque(p_area) then
    raise exception '% no tiene un supervisor que marque el avance de sus etapas: elige otra área, o pide que se le asigne uno.', v_area
      using errcode = 'check_violation';
  end if;
  if p_inicio_plan is not null and p_fin_plan is not null and p_fin_plan < p_inicio_plan then
    raise exception 'La fecha comprometida no puede ser anterior al inicio de la etapa.' using errcode = 'check_violation';
  end if;

  if p_id is null then
    perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
    insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por)
    values (v_codigo, coalesce((select max(e.orden) from public.codigo_etapas e where e.codigo_interno = v_codigo), 0) + 1,
            v_nombre, p_area, p_inicio_plan, p_fin_plan, v_yo)
    returning id into v_id;
    perform public.avisar_area_de_la_etapa(p_area, v_codigo,
      'Etapa nueva para tu área: ' || v_nombre,
      'Recursos Humanos le dio a ' || v_area || ' la etapa «' || v_nombre || '» de ' || v_codigo
        || coalesce(', comprometida para el ' || to_char(p_fin_plan, 'DD/MM/YYYY'), ', todavía sin fecha comprometida') || '.',
      v_id);
    return v_id;
  end if;

  if v_etapa.fin_real is not null
     and (p_area is distinct from v_etapa.area_id or p_inicio_plan is distinct from v_etapa.inicio_plan
          or p_fin_plan is distinct from v_etapa.fin_plan) then
    raise exception 'La etapa «%» ya terminó el %: su área y sus fechas quedan como estaban. Si hay que corregirla, que su área la reabra.',
      v_etapa.nombre, to_char(v_etapa.fin_real, 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;
  if p_area is distinct from v_etapa.area_id
     and exists (select 1 from public.codigo_etapas s where s.padre_id = p_id and s.quitada_en is null) then
    raise exception 'La etapa «%» ya tiene subetapas de su área: no se cambia de área.', v_etapa.nombre using errcode = 'check_violation';
  end if;

  -- La que había agregado un área antes de este cambio pasa a Recursos Humanos al corregirla.
  update public.codigo_etapas
     set nombre = v_nombre, area_id = p_area, inicio_plan = p_inicio_plan, fin_plan = p_fin_plan,
         de_area = false, actualizado_por = v_yo
   where id = p_id
  returning id into v_id;

  if p_area is distinct from v_etapa.area_id then
    perform public.avisar_area_de_la_etapa(p_area, v_codigo,
      'Etapa nueva para tu área: ' || v_nombre,
      'Recursos Humanos le pasó a ' || v_area || ' la etapa «' || v_nombre || '» de ' || v_codigo
        || coalesce(', comprometida para el ' || to_char(p_fin_plan, 'DD/MM/YYYY'), ', todavía sin fecha comprometida') || '.',
      v_id);
  elsif p_fin_plan is distinct from v_etapa.fin_plan then
    perform public.avisar_area_de_la_etapa(p_area, v_codigo,
      case when v_etapa.fin_plan is null then 'Fecha para ' else 'Cambió la fecha de ' end || v_nombre,
      case
        when v_etapa.fin_plan is null then
          'Recursos Humanos le puso a «' || v_nombre || '» de ' || v_codigo || ' su fecha comprometida: el '
            || to_char(p_fin_plan, 'DD/MM/YYYY') || '.'
        when p_fin_plan is null then
          'Recursos Humanos le quitó la fecha comprometida a «' || v_nombre || '» de ' || v_codigo
            || ' (era el ' || to_char(v_etapa.fin_plan, 'DD/MM/YYYY') || ').'
        else
          'Recursos Humanos movió la fecha comprometida de «' || v_nombre || '» de ' || v_codigo || ' del '
            || to_char(v_etapa.fin_plan, 'DD/MM/YYYY') || ' al ' || to_char(p_fin_plan, 'DD/MM/YYYY') || '.'
      end,
      v_id);
  end if;
  return v_id;
end;
$$;
comment on function public.guardar_etapa_codigo(uuid, text, text, uuid, date, date) is
  'Recursos Humanos agrega (p_id vacío) o corrige una etapa de arriba de un código interno: nombre, área, inicio y fecha comprometida. Avisa al área. Exige rrhh.tiempos_entrega_asignar.';
revoke all on function public.guardar_etapa_codigo(uuid, text, text, uuid, date, date) from public, anon;
grant execute on function public.guardar_etapa_codigo(uuid, text, text, uuid, date, date) to authenticated;

-- El par de siempre (Habilitado y Ensamblaje), ahora de Recursos Humanos.
create or replace function public.par_de_etapas_codigo(p_codigo text, p_juego text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
declare
  v_codigo text;
  v_juego  text := nullif(regexp_replace(btrim(coalesce(p_juego, '')), '\s+', ' ', 'g'), '');
  v_n      integer;
  v_e      record;
begin
  perform public.exigir_permiso_del_puesto('rrhh.tiempos_entrega_asignar');
  v_codigo := public.exigir_codigo_de_unidad(p_codigo);
  if char_length(coalesce(v_juego, '')) > 100 then
    raise exception 'El nombre del juego de planos va hasta 100 caracteres.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
  if exists (select 1 from public.codigo_etapas e
              where e.codigo_interno = v_codigo and e.quitada_en is null and not e.de_area and e.padre_id is null
                and lower(e.nombre) in (lower('Habilitado' || coalesce(': ' || v_juego, '')), lower('Ensamblaje' || coalesce(': ' || v_juego, '')))) then
    raise exception 'El código % ya tiene las etapas de ese juego de planos. Para otro juego, ponle su nombre (por ejemplo «Caja»).', v_codigo
      using errcode = 'check_violation';
  end if;
  v_n := 0;
  for v_e in
    insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, creado_por)
    select v_codigo, (coalesce((select max(e.orden) from public.codigo_etapas e where e.codigo_interno = v_codigo), 0) + x.n)::smallint,
           x.nombre || coalesce(': ' || v_juego, ''), (select a.id from public.areas a where a.codigo = x.area), public.usuario_actual()
      from (values (1, 'Habilitado', 'MTZ'), (2, 'Ensamblaje', 'PRD')) as x(n, nombre, area)
    returning id, nombre, area_id
  loop
    v_n := v_n + 1;
    perform public.avisar_area_de_la_etapa(v_e.area_id, v_codigo,
      'Etapa nueva para tu área: ' || v_e.nombre,
      'Recursos Humanos le dio a tu área la etapa «' || v_e.nombre || '» de ' || v_codigo || ', todavía sin fecha comprometida.',
      v_e.id);
  end loop;
  return v_n;
end;
$$;
comment on function public.par_de_etapas_codigo(text, text) is
  'Recursos Humanos carga de una vez Habilitado (Maestranza) y Ensamblaje (Producción) de un juego de planos. Exige rrhh.tiempos_entrega_asignar.';

-- 5. El supervisor: solo subetapas ----------------------------------------------
create or replace function public.guardar_etapa_de_area(p_id uuid, p_codigo text, p_padre uuid, p_area uuid, p_nombre text, p_inicio_plan date, p_fin_plan date)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
declare
  v_yo     uuid := public.usuario_actual();
  v_codigo text;
  v_etapa  public.codigo_etapas%rowtype;
  v_padre  public.codigo_etapas%rowtype;
  v_area   uuid;
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id     uuid;
begin
  if not (public.es_admin() or public.tiene_permiso('codigos_internos.area')) then
    raise exception 'Las subetapas de un área las agrega el supervisor de esa área.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_nombre) not between 2 and 120 then
    raise exception 'Escribe el nombre de la subetapa, por ejemplo Corte de planchas o Armado del chasis.' using errcode = 'check_violation';
  end if;
  if p_inicio_plan is not null and p_fin_plan is not null and p_fin_plan < p_inicio_plan then
    raise exception 'La fecha comprometida no puede ser anterior al inicio de la etapa.' using errcode = 'check_violation';
  end if;

  if p_id is not null then
    select * into v_etapa from public.codigo_etapas where id = p_id for update;
    if not found or v_etapa.quitada_en is not null then
      raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
    end if;
    if not v_etapa.de_area then
      raise exception 'La etapa «%» la puso Recursos Humanos: la corrige Recursos Humanos. Agrégale tus subetapas.', v_etapa.nombre using errcode = 'check_violation';
    end if;
    if not public.puede_tocar_etapa(v_etapa) then
      raise exception 'La etapa «%» es de otra área: la corrige su supervisor.', v_etapa.nombre using errcode = 'check_violation';
    end if;
    update public.codigo_etapas
       set nombre = v_nombre, inicio_plan = p_inicio_plan, fin_plan = p_fin_plan, actualizado_por = v_yo
     where id = p_id
    returning id into v_id;
    return v_id;
  end if;

  if p_padre is null then
    raise exception 'Las etapas de cada área las arma Recursos Humanos. Tú agregas las subetapas debajo de la etapa de tu área.'
      using errcode = 'check_violation';
  end if;

  select * into v_padre from public.codigo_etapas where id = p_padre for update;
  if not found or v_padre.quitada_en is not null then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_padre.padre_id is not null then
    raise exception 'Una subetapa no lleva subetapas: agrégala debajo de «%».',
      (select p.nombre from public.codigo_etapas p where p.id = v_padre.padre_id) using errcode = 'check_violation';
  end if;
  if v_padre.area_id is null or not public.puede_hoja_de_area(v_padre.area_id) then
    raise exception 'La etapa «%» es de otra área: sus subetapas las agrega su supervisor.', v_padre.nombre using errcode = 'check_violation';
  end if;
  v_codigo := v_padre.codigo_interno;
  v_area := v_padre.area_id;

  perform pg_advisory_xact_lock(hashtext('codigo_etapas:' || v_codigo));
  insert into public.codigo_etapas (codigo_interno, orden, nombre, area_id, inicio_plan, fin_plan, creado_por, padre_id, de_area)
  values (v_codigo, coalesce((select max(e.orden) from public.codigo_etapas e where e.codigo_interno = v_codigo), 0) + 1,
          v_nombre, v_area, p_inicio_plan, p_fin_plan, v_yo, p_padre, true)
  returning id into v_id;
  return v_id;
end;
$$;

-- 6. Mover y quitar --------------------------------------------------------------
-- Entra quien ve las etapas por Diseño o Supervisión, o Recursos Humanos;
-- `puede_tocar_etapa` dice después si esa etapa es suya.
create or replace function public.mover_etapa_codigo(p_id uuid, p_arriba boolean)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
declare
  v_etapa public.codigo_etapas%rowtype;
  v_otra  public.codigo_etapas%rowtype;
begin
  if public.usuario_actual() is not null
     and not (public.puede_ver_codigos_de_diseno() or public.tiene_permiso('rrhh.tiempos_entrega_asignar')) then
    raise exception 'No tienes permiso para ordenar las etapas de los códigos internos.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_etapa from public.codigo_etapas where id = p_id and quitada_en is null for update;
  if not found then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if not public.puede_tocar_etapa(v_etapa) then
    raise exception 'La etapa «%» la mueve %.', v_etapa.nombre,
      case when v_etapa.de_area then 'el supervisor de su área' else 'Recursos Humanos' end using errcode = 'check_violation';
  end if;
  -- Se cambia de lugar con la vecina del mismo dueño: una subetapa entre las de
  -- su etapa; una de Recursos Humanos entre las suyas; una del área entre las de
  -- su área. Así nadie mueve lo de otro sin verlo en su pantalla.
  select * into v_otra from public.codigo_etapas e
   where e.codigo_interno = v_etapa.codigo_interno and e.quitada_en is null
     and e.padre_id is not distinct from v_etapa.padre_id
     and (e.padre_id is not null
          or (e.de_area = v_etapa.de_area and (not v_etapa.de_area or e.area_id is not distinct from v_etapa.area_id)))
     and case when p_arriba then e.orden < v_etapa.orden else e.orden > v_etapa.orden end
   order by case when p_arriba then -e.orden else e.orden end
   limit 1
   for update;
  if not found then
    return p_id;
  end if;
  update public.codigo_etapas set orden = v_otra.orden, actualizado_por = public.usuario_actual() where id = v_etapa.id;
  update public.codigo_etapas set orden = v_etapa.orden, actualizado_por = public.usuario_actual() where id = v_otra.id;
  return p_id;
end;
$$;

create or replace function public.quitar_etapa_codigo(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
declare
  v_etapa public.codigo_etapas%rowtype;
begin
  if public.usuario_actual() is not null
     and not (public.puede_ver_codigos_de_diseno() or public.tiene_permiso('rrhh.tiempos_entrega_asignar')) then
    raise exception 'No tienes permiso para quitar etapas de los códigos internos.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_etapa from public.codigo_etapas where id = p_id for update;
  if not found then
    raise exception 'Esa etapa no existe. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_etapa.quitada_en is not null then
    return p_id;
  end if;
  if not public.puede_tocar_etapa(v_etapa) then
    raise exception 'La etapa «%» la quita %.', v_etapa.nombre,
      case when v_etapa.de_area then 'el supervisor de su área' else 'Recursos Humanos' end using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.codigo_etapas s where s.padre_id = p_id and s.quitada_en is null) then
    raise exception 'La etapa «%» tiene subetapas de su área: primero las quita su supervisor.', v_etapa.nombre
      using errcode = 'check_violation';
  end if;
  update public.codigo_etapas set quitada_en = now(), quitada_por = public.usuario_actual() where id = p_id;
  return p_id;
end;
$$;

-- 7. La primera fecha, para Recursos Humanos y Gerencia ----------------------------
-- La tabla no se le abre a Tiempos de entrega (no ve planos ni materiales): esta
-- función da solo la primera fecha comprometida de cada etapa del código.
create or replace function public.tiempos_de_entrega_primera_fecha(p_codigo text)
returns table (etapa_id uuid, fin_plan_inicial date)
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_ver_tiempos_de_entrega();
  return query
    select e.id, e.fin_plan_inicial
      from public.codigo_etapas e
     where e.codigo_interno = public.normalizar_codigo_interno(p_codigo)
       and e.quitada_en is null;
end;
$$;
comment on function public.tiempos_de_entrega_primera_fecha(text) is
  'La primera fecha comprometida de cada etapa de un código, para ver si se movió. Exige rrhh.tiempos_entrega.';
revoke all on function public.tiempos_de_entrega_primera_fecha(text) from public, anon;
grant execute on function public.tiempos_de_entrega_primera_fecha(text) to authenticated;

-- 8. Solo a un área que tenga quien marque su avance ----------------------------
-- Una etapa la marca el supervisor de su área (o quien supervisa todas), y la de
-- Diseño, Diseño. A un área sin nadie así (Calidad, Administración hoy) la etapa
-- se le quedaría sin empezar ni terminar para siempre: no se le reparte.
create or replace function public.area_con_quien_marque(p_area uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (select 1 from public.areas a where a.id = p_area and a.activo and a.codigo = 'DIS')
      or exists (
           select 1
             from public.usuarios u
            where u.activo
              and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'codigos_internos.area')
              and (u.area_id = p_area
                   or exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'produccion.cualquier_area'))
         );
$$;
comment on function public.area_con_quien_marque(uuid) is
  'Si el área tiene quien marque el avance de sus etapas: Diseño, o un supervisor activo de esa área (o de todas). Interna.';
revoke all on function public.area_con_quien_marque(uuid) from public, anon, authenticated;

-- Las áreas que Recursos Humanos puede elegir al repartir.
create or replace function public.areas_para_repartir_etapas()
returns table (id uuid, codigo text, nombre text)
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_ver_tiempos_de_entrega();
  return query
    select a.id, a.codigo::text, a.nombre::text
      from public.areas a
     where a.activo and public.area_con_quien_marque(a.id)
     order by a.orden_secuencia, a.nombre;
end;
$$;
comment on function public.areas_para_repartir_etapas() is
  'Las áreas a las que Recursos Humanos les puede dar una etapa: las que tienen quien marque su avance. Exige rrhh.tiempos_entrega.';
revoke all on function public.areas_para_repartir_etapas() from public, anon;
grant execute on function public.areas_para_repartir_etapas() to authenticated;

-- 9. Marcar: el supervisor de su área, y Diseño solo la suya --------------------
-- Diseño ya no marca las etapas de otras áreas: solo consulta. Al terminar una,
-- se entera también Recursos Humanos, que lleva los tiempos.
create or replace function public.marcar_etapa_codigo(p_id uuid, p_paso text, p_fecha date, p_nota text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
-- rrhh-arma-etapas-2026-12-01
declare
  v_etapa public.codigo_etapas%rowtype;
  v_hoy   date := (now() at time zone 'America/Lima')::date;
  v_nota  text := nullif(regexp_replace(btrim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
  v_area  text;
  v_area_codigo text;
  v_sin_sesion boolean := public.usuario_actual() is null or public.es_admin();
  v_disena boolean;
begin
  perform public.exigir_ver_codigos_de_diseno();
  select * into v_etapa from public.codigo_etapas where id = p_id and quitada_en is null for update;
  if not found then
    raise exception 'Esa etapa ya no está. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  select nombre, codigo into v_area, v_area_codigo from public.areas where id = v_etapa.area_id;
  v_disena := v_sin_sesion or (public.tiene_permiso('diseno.codigos') and v_area_codigo = 'DIS');
  if not v_disena
     and not (public.tiene_permiso('codigos_internos.area') and v_etapa.area_id is not null and public.puede_hoja_de_area(v_etapa.area_id)) then
    raise exception 'La etapa «%» la marca %.', v_etapa.nombre,
      case when v_area is null then 'el supervisor de su área' else 'el supervisor de ' || v_area end using errcode = 'check_violation';
  end if;
  if p_paso not in ('INICIO', 'FIN', 'REABRIR') then
    raise exception 'No se reconoce lo que se quiere marcar en la etapa.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_nota, '')) > 1000 then
    raise exception 'La nota pasa de 1000 caracteres.' using errcode = 'check_violation';
  end if;

  if p_paso = 'REABRIR' then
    if v_etapa.fin_real is null then
      return p_id;
    end if;
    if char_length(coalesce(v_nota, '')) < 5 then
      raise exception 'Escribe por qué se reabre la etapa «%».', v_etapa.nombre using errcode = 'check_violation';
    end if;
    update public.codigo_etapas set fin_real = null, nota = v_nota, actualizado_por = public.usuario_actual() where id = p_id;
    return p_id;
  end if;

  if p_fecha is null then
    raise exception 'Escribe la fecha.' using errcode = 'check_violation';
  end if;
  if p_fecha > v_hoy then
    raise exception 'La fecha no puede ser posterior a hoy.' using errcode = 'check_violation';
  end if;
  if v_etapa.fin_real is not null then
    raise exception 'La etapa «%» ya terminó el %: reábrela si hay que corregirla.', v_etapa.nombre,
      to_char(v_etapa.fin_real, 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;

  if p_paso = 'INICIO' then
    update public.codigo_etapas set inicio_real = p_fecha, nota = coalesce(v_nota, nota), actualizado_por = public.usuario_actual()
     where id = p_id;
  else
    if v_etapa.inicio_real is not null and p_fecha < v_etapa.inicio_real then
      raise exception 'La etapa «%» empezó el %: no puede terminar antes.', v_etapa.nombre,
        to_char(v_etapa.inicio_real, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
    if v_etapa.fin_plan is not null and p_fecha > v_etapa.fin_plan and char_length(coalesce(v_nota, '')) < 5 then
      raise exception 'La etapa «%» termina después de lo comprometido (%): escribe por qué se atrasó.', v_etapa.nombre,
        to_char(v_etapa.fin_plan, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
    update public.codigo_etapas
       set inicio_real = coalesce(inicio_real, p_fecha), fin_real = p_fecha, nota = coalesce(v_nota, nota),
           actualizado_por = public.usuario_actual()
     where id = p_id;
    if not v_sin_sesion then
      perform public.avisar_a_diseno(
        'Etapa terminada: ' || v_etapa.nombre || ' de ' || v_etapa.codigo_interno,
        coalesce(v_area, 'El área') || ' la marcó terminada el ' || to_char(p_fecha, 'DD/MM/YYYY') || '.',
        '/diseno/codigo?codigo=' || replace(replace(v_etapa.codigo_interno, '/', '%2F'), ' ', '+') || '&vista=etapas',
        'codigo_etapas', p_id);
      perform public.avisar_a_permiso('rrhh.tiempos_entrega_asignar',
        'Etapa terminada: ' || v_etapa.nombre || ' de ' || v_etapa.codigo_interno,
        coalesce(v_area, 'El área') || ' la marcó terminada el ' || to_char(p_fecha, 'DD/MM/YYYY')
          || case when v_etapa.fin_plan is not null and p_fecha > v_etapa.fin_plan
                  then ', después de lo comprometido (' || to_char(v_etapa.fin_plan, 'DD/MM/YYYY') || ').' else '.' end,
        '/rrhh/tiempos-de-entrega/codigo?codigo=' || replace(replace(replace(v_etapa.codigo_interno, '%', '%25'), '/', '%2F'), ' ', '+'),
        'codigo_etapas', p_id);
    end if;
  end if;
  return p_id;
end;
$$;

-- 10. Lo que dice cada permiso ------------------------------------------------------
do $$
begin
  update public.permisos
     set descripcion = 'Armar las etapas por área de cada código interno con su inicio y su fecha comprometida, moverlas, y asignar a la persona que lleva cada una'
   where codigo = 'rrhh.tiempos_entrega_asignar';
  update public.permisos
     set descripcion = 'Cargar por código interno los planos de cada área, la lista de materiales y los DXF. Las etapas las consulta: las arma Recursos Humanos'
   where codigo = 'diseno.codigos';
  update public.permisos
     set descripcion = 'Ver los planos de su área y las etapas que Recursos Humanos le dio en cada código interno, marcar el plano recibido, partir la etapa en subetapas y marcarla empezada o terminada'
   where codigo = 'codigos_internos.area';
end $$;
