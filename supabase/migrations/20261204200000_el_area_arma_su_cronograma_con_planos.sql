-- =============================================================================
-- CADA ÁREA ARMA SU CRONOGRAMA DE ACTIVIDADES, CONECTADO O NO A LOS PLANOS
-- -----------------------------------------------------------------------------
-- DKS, tras la reunión del 2026-12-04: «después de que RR. HH. haga su entrega
-- de fechas de cada área, estas áreas tienen que hacer su cronograma de
-- actividades, ya sean vinculantes o no con plano de diseño: a Producción, por
-- ejemplo, le dan 11 días, que pueda ordenar qué hace en esos 11 días; no
-- obligatorio, pero sí conectar los planos que le ofrece Diseño para
-- ordenarse». Es la entrega 1 del plan que aprobó ese mismo día.
--
-- Lo que ya había (migración 20261201300000): Recursos Humanos le da a cada área
-- su etapa del código, con inicio y fecha comprometida, y el supervisor la parte
-- en subetapas. Esas subetapas son ahora las ACTIVIDADES DEL CRONOGRAMA del área:
--
--   * La actividad cabe en el plazo que Recursos Humanos le dio a su área: no
--     empieza antes del inicio de su etapa ni termina después de su fecha
--     comprometida (decisión 4 del plan: si no cabe, se pide la ampliación).
--     Lo cuida un disparador sobre `codigo_etapas`, para toda puerta que escriba
--     una subetapa, y solo cuando cambian sus fechas o su etapa: marcar cuándo
--     empezó o terminó una actividad de antes no se frena por esta regla. El
--     mismo disparador exige sus dos fechas cuando la etapa tiene su plazo entero: sin
--     ellas no entra al cronograma, y la regla vale en la base, no solo en la
--     función nueva (la de antes, `guardar_etapa_de_area`, sigue abierta).
--   * Cada actividad puede llevar uno, varios o ningún plano vigente de Diseño
--     de ese código y de su área (decisión 5): `codigo_etapa_planos`. Lo escribe
--     solo `guardar_actividad_cronograma`, la del supervisor. El plano que se
--     quita de la actividad no se borra: queda soltado, con su fecha, y vuelve
--     si se elige de nuevo.
--   * `dias_de_taller_de_los_tramos` da los días de taller de los plazos de
--     varias etapas a la vez, con el calendario laboral, para pintar el
--     cronograma por días de una página entera en una sola llamada.
--
-- Quién ve qué no cambia: el supervisor arma lo de su área; Diseño, Gerencia y
-- quien ve los códigos consultan, y Recursos Humanos ve cuántos planos lleva
-- cada actividad, sin el plano (su permiso no abre planos, migración
-- 20261125100000).
-- =============================================================================

-- 1. Los planos de cada actividad ---------------------------------------------------
create table if not exists public.codigo_etapa_planos (
  id              uuid primary key default gen_random_uuid(),
  etapa_id        uuid not null,
  plano_id        uuid not null,
  soltado_en      timestamptz,
  creado_por      uuid not null default public.usuario_actual(),
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint codigo_etapa_planos_etapa_id_fkey foreign key (etapa_id) references public.codigo_etapas(id) on delete restrict,
  -- Sin índice propio: (a) no, ninguno empieza por plano_id; (b) nadie busca por
  -- plano; (c) un plano no se borra, se anula.
  constraint codigo_etapa_planos_plano_id_fkey foreign key (plano_id) references public.codigo_planos(id) on delete restrict,
  -- Sin índice: nadie filtra por quién lo conectó, y el usuario no se borra.
  constraint codigo_etapa_planos_creado_por_fkey foreign key (creado_por) references public.usuarios(id) on delete restrict
);
comment on table public.codigo_etapa_planos is
  'Los planos de Diseño que el supervisor conectó a una actividad del cronograma de su área (una subetapa). Opcional: la actividad puede ir sin plano. Lo escribe solo guardar_actividad_cronograma. Con soltado_en, el plano ya no va con la actividad: no se borra.';
alter table public.codigo_etapa_planos add column if not exists soltado_en timestamptz;
comment on column public.codigo_etapa_planos.soltado_en is
  'Cuándo el supervisor quitó el plano de la actividad. Vacío: el plano va con ella.';
-- (a) sirve a la llave etapa_id y (b) la pantalla lee los planos por actividad.
create unique index if not exists uq_codigo_etapa_planos on public.codigo_etapa_planos (etapa_id, plano_id);

alter table public.codigo_etapa_planos enable row level security;
revoke all on public.codigo_etapa_planos from public, anon, authenticated;
grant select on public.codigo_etapa_planos to authenticated;
do $$
begin
  -- Quien ve las etapas por Diseño o por Supervisión, y Recursos Humanos, que
  -- las consulta por su tablero. El nombre del plano lo da `codigo_planos`, con
  -- su propia política: Recursos Humanos ve que hay plano, no cuál.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'codigo_etapa_planos' and policyname = 'ver_codigo_etapa_planos') then
    create policy ver_codigo_etapa_planos on public.codigo_etapa_planos for select to authenticated
      using ((select public.puede_ver_codigos_de_diseno()) or (select public.tiene_permiso('rrhh.tiempos_entrega')));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'codigo_etapa_planos' and policyname = 'nadie_escribe_codigo_etapa_planos') then
    create policy nadie_escribe_codigo_etapa_planos on public.codigo_etapa_planos for insert to authenticated with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'codigo_etapa_planos' and policyname = 'nadie_corrige_codigo_etapa_planos') then
    create policy nadie_corrige_codigo_etapa_planos on public.codigo_etapa_planos for update to authenticated using (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'codigo_etapa_planos' and policyname = 'nadie_borra_codigo_etapa_planos') then
    create policy nadie_borra_codigo_etapa_planos on public.codigo_etapa_planos for delete to authenticated using (false);
  end if;
end $$;
do $$
begin
  perform public.activar_timestamps('codigo_etapa_planos');
  perform public.activar_auditoria('codigo_etapa_planos');
  perform public.activar_registro_de_prueba('codigo_etapa_planos');
end $$;

-- 2. La actividad cabe en el plazo de su área --------------------------------------
create or replace function public.fn_actividad_cabe_en_su_etapa()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_padre public.codigo_etapas%rowtype;
  v_plazo text;
begin
  if new.padre_id is null or new.quitada_en is not null then
    return new;
  end if;
  -- Solo cuando la actividad nace o se mueven sus fechas o su etapa: marcar el
  -- avance real de una de antes no se frena aquí (el SET no basta: lo mira adentro).
  if tg_op = 'UPDATE'
     and new.inicio_plan is not distinct from old.inicio_plan
     and new.fin_plan is not distinct from old.fin_plan
     and new.padre_id is not distinct from old.padre_id then
    return new;
  end if;
  select * into v_padre from public.codigo_etapas where id = new.padre_id;
  if not found or (v_padre.inicio_plan is null and v_padre.fin_plan is null) then
    return new;
  end if;
  -- Con el plazo entero (inicio y fecha comprometida, como lo da Recursos
  -- Humanos), la actividad va con sus dos fechas: sin ellas no entra al
  -- cronograma (lo exige la base, por cualquier puerta). Las etapas de antes
  -- con solo su fecha comprometida no tienen cronograma y siguen igual.
  if v_padre.inicio_plan is not null and v_padre.fin_plan is not null
     and (new.inicio_plan is null or new.fin_plan is null) then
    raise exception 'Pon el día en que empieza y el día en que termina «%»: así entra al cronograma de «%».',
      new.nombre, v_padre.nombre using errcode = 'check_violation';
  end if;
  v_plazo := case
    when v_padre.inicio_plan is not null and v_padre.fin_plan is not null then
      'va del ' || to_char(v_padre.inicio_plan, 'DD/MM/YYYY') || ' al ' || to_char(v_padre.fin_plan, 'DD/MM/YYYY')
    when v_padre.inicio_plan is not null then 'empieza el ' || to_char(v_padre.inicio_plan, 'DD/MM/YYYY')
    else 'termina el ' || to_char(v_padre.fin_plan, 'DD/MM/YYYY') end;
  if (v_padre.inicio_plan is not null and (new.inicio_plan < v_padre.inicio_plan or new.fin_plan < v_padre.inicio_plan))
     or (v_padre.fin_plan is not null and (new.fin_plan > v_padre.fin_plan or new.inicio_plan > v_padre.fin_plan)) then
    raise exception '«%» queda fuera del plazo de «%», que %. Ajusta sus fechas, o pide a Recursos Humanos que amplíe el plazo de tu área.',
      new.nombre, v_padre.nombre, v_plazo using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_actividad_cabe_en_su_etapa() from public, anon, authenticated;

-- Sin lista de columnas: decide adentro (skill esquema › «after update of» mira el SET).
create or replace trigger trg_codigo_etapas_actividad_en_su_plazo
  before insert or update on public.codigo_etapas
  for each row execute function public.fn_actividad_cabe_en_su_etapa();

-- 3. Guardar una actividad con sus planos -----------------------------------------
-- El supervisor agrega (p_id vacío, con p_padre) o corrige una actividad de su
-- área. Las fechas van siempre: sin ellas no hay cronograma. Los planos, si los
-- elige, son los vigentes de Diseño de ese código y de esa área; la lista que
-- llega reemplaza a la que había, y el plano que sale queda soltado, no se
-- borra. Sin lista (`p_planos` nulo), los planos de la actividad no se tocan:
-- la pantalla que no pudo leerlos no los suelta sin querer.
create or replace function public.guardar_actividad_cronograma(p_id uuid, p_padre uuid, p_nombre text, p_inicio_plan date,
                                                              p_fin_plan date, p_planos uuid[])
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id     uuid;
  v_etapa  public.codigo_etapas%rowtype;
  v_planos uuid[] := case when p_planos is null then null
                          else coalesce((select array_agg(distinct x) from unnest(p_planos) x where x is not null), '{}') end;
  v_ajeno  text;
begin
  if not (public.es_admin() or public.tiene_permiso('codigos_internos.area')) then
    raise exception 'El cronograma de un área lo arma el supervisor de esa área.' using errcode = 'insufficient_privilege';
  end if;
  if p_inicio_plan is null or p_fin_plan is null then
    raise exception 'Pon el día en que empieza y el día en que termina la actividad: así entra al cronograma de tu área.'
      using errcode = 'check_violation';
  end if;
  if p_fin_plan < p_inicio_plan then
    raise exception 'La actividad termina antes de empezar: el día en que termina va igual o después del día en que empieza.'
      using errcode = 'check_violation';
  end if;
  if coalesce(cardinality(v_planos), 0) > 50 then
    raise exception 'Una actividad va con hasta 50 planos.' using errcode = 'check_violation';
  end if;
  if p_id is not null then
    select * into v_etapa from public.codigo_etapas where id = p_id;
    if found and v_etapa.padre_id is null then
      raise exception '«%» no es una actividad del cronograma: las actividades van debajo de la etapa de tu área.', v_etapa.nombre
        using errcode = 'check_violation';
    end if;
  end if;

  -- Con las palabras del cronograma, antes que la de siempre (que habla de
  -- subetapas): la actividad va debajo de una etapa de arriba de su área.
  if p_id is null and p_padre is not null then
    select * into v_etapa from public.codigo_etapas where id = p_padre;
    if found and v_etapa.padre_id is not null then
      raise exception '«%» ya es una actividad: agrega la nueva debajo de la etapa de tu área.', v_etapa.nombre
        using errcode = 'check_violation';
    end if;
    if found and (v_etapa.area_id is null or not public.puede_hoja_de_area(v_etapa.area_id)) then
      raise exception 'La etapa «%» es de otra área: su cronograma lo arma su supervisor.', v_etapa.nombre
        using errcode = 'check_violation';
    end if;
  end if;

  -- La de siempre guarda el nombre y las fechas, con sus reglas: solo debajo de
  -- una etapa de su área, y solo lo suyo. El disparador mira que quepa en el plazo.
  v_id := public.guardar_etapa_de_area(p_id, null, p_padre, null, p_nombre, p_inicio_plan, p_fin_plan);
  select * into v_etapa from public.codigo_etapas where id = v_id;
  if v_planos is null then
    return v_id;
  end if;

  select coalesce(p.numero, x::text) into v_ajeno
    from unnest(v_planos) x
    left join public.codigo_planos p on p.id = x
   where p.id is null or p.anulado_en is not null or p.codigo_interno <> v_etapa.codigo_interno
      or p.area_id is distinct from v_etapa.area_id
   limit 1;
  if v_ajeno is not null then
    raise exception 'El plano % no es un plano vigente de % para tu área: elige entre los que ofrece Diseño.', v_ajeno, v_etapa.codigo_interno
      using errcode = 'check_violation';
  end if;

  update public.codigo_etapa_planos set soltado_en = now()
   where etapa_id = v_id and soltado_en is null and plano_id <> all (v_planos);
  insert into public.codigo_etapa_planos (etapa_id, plano_id)
  select v_id, x from unnest(v_planos) x
  on conflict (etapa_id, plano_id) do update set soltado_en = null
   where public.codigo_etapa_planos.soltado_en is not null;
  return v_id;
end;
$$;
comment on function public.guardar_actividad_cronograma(uuid, uuid, text, date, date, uuid[]) is
  'El supervisor agrega (p_id vacío, con p_padre) o corrige una actividad del cronograma de su área: nombre, inicio y fin dentro del plazo de su etapa, y los planos vigentes de Diseño de ese código y área que elija (ninguno vale; nulo no los toca; el que sale queda soltado). Exige codigos_internos.area y que la etapa sea de su área.';
revoke all on function public.guardar_actividad_cronograma(uuid, uuid, text, date, date, uuid[]) from public, anon;
grant execute on function public.guardar_actividad_cronograma(uuid, uuid, text, date, date, uuid[]) to authenticated;

-- 4. Los días de taller de los plazos ---------------------------------------------
-- Para pintar el cronograma por días: los mismos que cuentan el plazo
-- (`es_laborable`, sin domingos ni feriados). Una pantalla con cincuenta códigos
-- pide los de todos sus plazos de una vez; cada plazo, hasta un año (el que pasa
-- de un año lo dice la pantalla). Un primer borrador pedía un solo tramo de la
-- primera a la última fecha y lo cortaba en un año: con una fecha mal tipeada,
-- los cronogramas de la página salían cortados sin aviso.
create or replace function public.dias_de_taller_de_los_tramos(p_desde date[], p_hasta date[])
returns table (dia date)
language sql
stable
set search_path to 'public'
as $$
  select distinct d::date
    from unnest(p_desde[1:500], p_hasta[1:500]) as t(desde, hasta)
    cross join lateral generate_series(t.desde, least(t.hasta, t.desde + 366), '1 day') d
   where t.desde is not null and t.hasta is not null and t.hasta >= t.desde
     and public.es_laborable(d::date)
   order by 1;
$$;
comment on function public.dias_de_taller_de_los_tramos(date[], date[]) is
  'Los días de taller (sin domingos ni feriados) de varios plazos, cada uno con sus dos fechas incluidas y hasta un año; hasta 500 plazos. Para el cronograma de las áreas.';
revoke all on function public.dias_de_taller_de_los_tramos(date[], date[]) from public, anon;
grant execute on function public.dias_de_taller_de_los_tramos(date[], date[]) to authenticated;

-- 5. La actividad que se quita suelta sus planos -------------------------------------
-- Quitar una actividad (`quitar_etapa_codigo`) no la borra; sus planos quedan
-- soltados con la misma fecha, para que nada cuente un plano por una actividad
-- que ya no está. Disparador propio: no se redefine la función de quitar.
create or replace function public.fn_actividad_quitada_suelta_sus_planos()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.quitada_en is not null and old.quitada_en is null then
    update public.codigo_etapa_planos set soltado_en = new.quitada_en
     where etapa_id = new.id and soltado_en is null;
  end if;
  return null;
end;
$$;
revoke all on function public.fn_actividad_quitada_suelta_sus_planos() from public, anon, authenticated;
-- Sin lista de columnas: `quitada_en` la puede poner otro disparador (skill esquema).
create or replace trigger trg_codigo_etapas_quitada_suelta_planos
  after update on public.codigo_etapas
  for each row execute function public.fn_actividad_quitada_suelta_sus_planos();

-- 6. El permiso del supervisor, con las palabras de ahora -----------------------------
update public.permisos
   set descripcion = 'Ver los planos de su área y las etapas que Recursos Humanos le dio en cada código interno, marcar el plano recibido, armar dentro de cada etapa el cronograma de actividades de su área (con los planos de Diseño, si quiere) y marcarlas empezadas o terminadas'
 where codigo = 'codigos_internos.area'
   and descripcion is distinct from 'Ver los planos de su área y las etapas que Recursos Humanos le dio en cada código interno, marcar el plano recibido, armar dentro de cada etapa el cronograma de actividades de su área (con los planos de Diseño, si quiere) y marcarlas empezadas o terminadas';
