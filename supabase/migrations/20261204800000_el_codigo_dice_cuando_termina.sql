-- =============================================================================
-- EL CÓDIGO DICE CUÁNDO TERMINA Y AVISA SI PASA LA ENTREGA AL CLIENTE
-- -----------------------------------------------------------------------------
-- DKS, tras la reunión del 2026-12-04: «si se aumenta el plazo de un área, que
-- se aumente todo el plazo del código interno». Es la entrega 3 del plan que
-- aprobó ese mismo día, con sus recomendaciones:
--
--   * El término del código es la mayor fecha comprometida de sus etapas (las
--     de arriba, las que reparte Recursos Humanos, sin las quitadas). Sale solo:
--     si Recursos Humanos amplía un área (migración 20261204620000), el término
--     se corre con ella.
--   * El tablero de Tiempos de entrega lo muestra junto a la entrega al cliente
--     (la fecha comprometida de la OT), con el semáforo de siempre, y dice por
--     cuántos días hábiles la pasa. La cabecera de la OT, igual, para quien la
--     abre: Administración es quien mueve esa fecha.
--   * La entrega al cliente no se mueve sola (decisión 1): cuando el término la
--     pasa, a Administración y a Gerencia les llega el aviso «El código pasa la
--     entrega», una vez por cada término y cada fecha de entrega. Se decide al
--     cerrar la transacción: una ampliación que corre cinco etapas es un aviso,
--     con el término final, no cinco.
--   * Quien hizo el cambio no se avisa a sí mismo.
-- =============================================================================

-- 0. El tablero que se reemplaza es el que conoce el repositorio ---------------------
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.tiempos_de_entrega_codigos(text)');
  if huella is null then
    raise exception 'Falta la función tiempos_de_entrega_codigos(text): esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('5270ff9a53f6b0b356ac1432e1e01c88', '00fc6c9f431fa3a6ca1adf15dfcca8fb') then
    raise exception 'La función tiempos_de_entrega_codigos(text) no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. El término de cada código ----------------------------------------------------
create or replace function public.codigo_termino_calculado(p_codigo text default null)
returns table (codigo text, termino date)
language sql stable set search_path to 'public' as $$
  select e.codigo_interno, max(e.fin_plan)
    from public.codigo_etapas e
   where e.padre_id is null and e.quitada_en is null and e.fin_plan is not null
     and (p_codigo is null or e.codigo_interno = public.normalizar_codigo_interno(p_codigo))
   group by e.codigo_interno;
$$;
comment on function public.codigo_termino_calculado(text) is
  'El término de cada código interno: la mayor fecha comprometida de sus etapas de arriba que no se quitaron. Sin permiso: lo llaman el tablero, la cabecera de la OT y el aviso. Cerrado a authenticated. Migración 20261204800000.';
revoke all on function public.codigo_termino_calculado(text) from public, anon, authenticated;

-- 2. El tablero, con el término -------------------------------------------------------
-- Las mismas columnas de antes y dos al final: el término y por cuántos días
-- hábiles pasa la entrega al cliente (vacío si no la pasa). Cambian las columnas
-- que devuelve, así que se suelta y se vuelve a crear; solo la llama la pantalla.
drop function if exists public.tiempos_de_entrega_codigos(text);
create function public.tiempos_de_entrega_codigos(p_codigo text default null)
returns table (codigo text, ot_numero text, ot_estado text, cliente text, unidad text,
               fecha_entrega date, dias_habiles_entrega integer, semaforo_entrega text,
               etapas integer, etapas_terminadas integer, etapas_vencidas integer, etapas_por_vencer integer,
               etapas_sin_fecha integer, etapa_en_curso text, area_en_curso text,
               proxima_fecha date, semaforo text, ots_abiertas integer,
               termino date, dias_pasa_entrega integer)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform public.exigir_ver_tiempos_de_entrega();
  return query
    select c.*, t.termino,
           case when t.termino > c.fecha_entrega then public.dias_habiles_entre(c.fecha_entrega, t.termino) end
      from public.tiempos_de_entrega_codigos_calculado(p_codigo) c
      left join public.codigo_termino_calculado(p_codigo) t on t.codigo = c.codigo;
end;
$$;
comment on function public.tiempos_de_entrega_codigos(text) is
  'El tablero de tiempos de entrega: cada código interno sin entregar (o solo el pedido) con su OT, su cliente, la fecha de entrega al cliente con su propio semáforo, cuántas etapas lleva, cuántas vencidas y por vencer (contando sus subetapas), en qué etapa va, su semáforo general, su término (la mayor fecha comprometida de sus etapas) y por cuántos días hábiles pasa la entrega al cliente. Exige rrhh.tiempos_entrega.';
revoke all on function public.tiempos_de_entrega_codigos(text) from public, anon;
grant execute on function public.tiempos_de_entrega_codigos(text) to authenticated;

-- 3. El término en la cabecera de la OT ----------------------------------------------
-- El código de la OT sale como en el tablero: el de su unidad, o el de su número
-- en el mantenimiento y la garantía (migración 20261120500000). La compara con
-- la fecha de entrega de esta OT, que es la que Administración mueve aquí.
create or replace function public.termino_del_codigo_de_la_ot(p_ot uuid)
returns table (codigo text, termino date, dias_pasa_entrega integer)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_codigo text;
  v_entrega date;
begin
  if p_ot is null or not public.puede_ver_orden(p_ot) then
    return;
  end if;
  select public.normalizar_codigo_interno(
           case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                then public.codigo_de_la_ot(o.numero) else u.codigo_interno end),
         o.fecha_entrega_comprometida
    into v_codigo, v_entrega
    from public.ordenes_trabajo o
    left join public.unidades u on u.id = o.unidad_id
   where o.id = p_ot;
  if v_codigo is null then
    return;
  end if;
  return query
    select t.codigo, t.termino,
           case when t.termino > v_entrega then public.dias_habiles_entre(v_entrega, t.termino) end
      from public.codigo_termino_calculado(v_codigo) t;
end;
$$;
comment on function public.termino_del_codigo_de_la_ot(uuid) is
  'El término del código interno de una OT (la mayor fecha comprometida de sus etapas) y por cuántos días hábiles pasa la fecha de entrega de esa OT. Para quien puede ver la OT; vacío si no tiene código o no tiene etapas con fecha. Migración 20261204800000.';
revoke all on function public.termino_del_codigo_de_la_ot(uuid) from public, anon;
grant execute on function public.termino_del_codigo_de_la_ot(uuid) to authenticated;

-- 4. Lo avisado se anota ---------------------------------------------------------------
-- Un aviso por código, término y fecha de entrega: si el término se corre otra
-- vez, o Administración mueve la entrega y el código la sigue pasando, es otro.
alter table public.tiempos_entrega_avisos add column if not exists entrega date;
comment on column public.tiempos_entrega_avisos.entrega is
  'En el aviso TERMINO_PASA_ENTREGA, la fecha de entrega al cliente que el término pasaba (fin_plan es el término). Vacía en los demás.';

alter table public.tiempos_entrega_avisos drop constraint if exists ck_tiempos_entrega_aviso_tipo;
alter table public.tiempos_entrega_avisos add constraint ck_tiempos_entrega_aviso_tipo check (tipo in (
  'POR_VENCER', 'VENCIDA', 'RECORDATORIO', 'RESUMEN_SEMANAL', 'REVISION',
  'ENTREGA_POR_VENCER', 'ENTREGA_VENCIDA', 'ENTREGA_RECORDATORIO', 'TERMINO_PASA_ENTREGA'));
alter table public.tiempos_entrega_avisos drop constraint if exists ck_tiempos_entrega_aviso_etapa;
alter table public.tiempos_entrega_avisos add constraint ck_tiempos_entrega_aviso_etapa check (
  case when tipo in ('POR_VENCER', 'VENCIDA', 'RECORDATORIO') then etapa_id is not null and codigo is null
       when tipo in ('ENTREGA_POR_VENCER', 'ENTREGA_VENCIDA', 'ENTREGA_RECORDATORIO') then etapa_id is null and codigo is not null
       when tipo = 'TERMINO_PASA_ENTREGA' then etapa_id is null and codigo is not null and fin_plan is not null and entrega is not null
       else etapa_id is null and codigo is null end);
create unique index if not exists uq_tiempos_entrega_aviso_termino
  on public.tiempos_entrega_avisos (codigo, fin_plan, entrega) where tipo = 'TERMINO_PASA_ENTREGA';

-- 5. El aviso ------------------------------------------------------------------------------
-- Administración (`ordenes.crear`: carga la OT con su fecha de entrega) abre la
-- OT, donde la mueve con «Editar OT»; Gerencia (quien consulta los tiempos sin
-- repartirlos: Gerencia General y Gerencia de Producción) abre el código en el
-- tablero. La OT de un lote de prueba no avisa, ni la etapa de prueba que da el
-- término.
create or replace function public.avisar_si_el_codigo_pasa_la_entrega(p_codigo text)
returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  v_codigo text := public.normalizar_codigo_interno(p_codigo);
  v_ruta text;
  c record;
  v_termino date;
  v_ot uuid;
  v_dias integer;
  v_n integer;
begin
  if v_codigo is null then
    return 0;
  end if;
  -- Dos transacciones del mismo código a la vez: la segunda ve lo anotado.
  perform pg_advisory_xact_lock(hashtext('termino_pasa_entrega:' || v_codigo));

  select x.ot_numero, x.cliente, x.fecha_entrega into c
    from public.tiempos_de_entrega_codigos_calculado(v_codigo) x
   where x.codigo = v_codigo;
  if not found or c.ot_numero is null or c.fecha_entrega is null then
    return 0;
  end if;
  select t.termino into v_termino from public.codigo_termino_calculado(v_codigo) t;
  if v_termino is null or v_termino <= c.fecha_entrega then
    return 0;
  end if;
  select o.id into v_ot from public.ordenes_trabajo o where o.numero = c.ot_numero;
  if v_ot is null
     or exists (select 1 from public.pruebas_filas f where f.tabla = 'ordenes_trabajo' and f.fila_id = v_ot)
     or not exists (select 1 from public.codigo_etapas e
                     where e.codigo_interno = v_codigo and e.padre_id is null and e.quitada_en is null and e.fin_plan = v_termino
                       and not exists (select 1 from public.pruebas_filas f where f.tabla = 'codigo_etapas' and f.fila_id = e.id)) then
    return 0;
  end if;

  insert into public.tiempos_entrega_avisos (codigo, tipo, fin_plan, entrega, fecha, avisados)
  values (v_codigo, 'TERMINO_PASA_ENTREGA', v_termino, c.fecha_entrega, (now() at time zone 'America/Lima')::date, 0)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return 0;
  end if;

  v_dias := public.dias_habiles_entre(c.fecha_entrega, v_termino);
  v_ruta := replace(replace(replace(replace(replace(replace(v_codigo, '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+');
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
  select u.id,
         'El código pasa la entrega: ' || v_codigo,
         v_codigo || ' termina el ' || to_char(v_termino, 'DD/MM/YYYY') || ' y la entrega'
           || coalesce(' a ' || c.cliente, '') || ' (OT ' || c.ot_numero || ') es el ' || to_char(c.fecha_entrega, 'DD/MM/YYYY')
           || case when v_dias > 0
                   then ': la pasa por ' || v_dias || case when v_dias = 1 then ' día hábil.' else ' días hábiles.' end
                   else ': termina después.' end
           || ' La entrega no se mueve sola: Administración la cambia en «Editar OT», después de hablar con el cliente.',
         case when x.administra then '/ordenes/' || v_ot::text
              else '/rrhh/tiempos-de-entrega/codigo?codigo=' || v_ruta end,
         'ordenes_trabajo', v_ot, clock_timestamp()
    from public.usuarios u
    cross join lateral (
      select exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'ordenes.crear') as administra,
             exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'rrhh.tiempos_entrega')
               and not exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id
                                  and rp.permiso_codigo = 'rrhh.tiempos_entrega_asignar') as gerencia
    ) x
   where u.activo
     and (x.administra or x.gerencia)
     and u.id is distinct from public.usuario_actual();
  get diagnostics v_n = row_count;
  update public.tiempos_entrega_avisos a set avisados = v_n
   where a.tipo = 'TERMINO_PASA_ENTREGA' and a.codigo = v_codigo and a.fin_plan = v_termino and a.entrega = c.fecha_entrega;
  return v_n;
end;
$$;
comment on function public.avisar_si_el_codigo_pasa_la_entrega(text) is
  'Si el término del código (la mayor fecha comprometida de sus etapas) pasa la fecha de entrega al cliente de su OT, avisa a Administración (con la OT) y a Gerencia (con el código en el tablero), una vez por término y fecha de entrega, sin avisar a quien hizo el cambio. La llaman los disparadores de codigo_etapas y ordenes_trabajo al cerrar la transacción. Migración 20261204800000.';
revoke all on function public.avisar_si_el_codigo_pasa_la_entrega(text) from public, anon, authenticated;

-- 6. Cuándo se mira: al cerrar la transacción ---------------------------------------------
-- Disparadores diferidos: la ampliación corre varias etapas en la misma
-- transacción, y cada fila que cambió mira el término final. El primero avisa;
-- los demás ya lo encuentran anotado.
create or replace function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.avisar_si_el_codigo_pasa_la_entrega(new.codigo_interno);
  return null;
end;
$$;
revoke all on function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega() from public, anon, authenticated;

drop trigger if exists trg_codigo_etapas_nueva_mira_la_entrega on public.codigo_etapas;
create constraint trigger trg_codigo_etapas_nueva_mira_la_entrega
  after insert on public.codigo_etapas
  deferrable initially deferred
  for each row
  when (new.padre_id is null and new.fin_plan is not null and new.quitada_en is null)
  execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();

drop trigger if exists trg_codigo_etapas_fecha_mira_la_entrega on public.codigo_etapas;
create constraint trigger trg_codigo_etapas_fecha_mira_la_entrega
  after update on public.codigo_etapas
  deferrable initially deferred
  for each row
  when (new.padre_id is null and new.fin_plan is not null and new.quitada_en is null
        and (new.fin_plan is distinct from old.fin_plan or old.quitada_en is not null or old.padre_id is not null))
  execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();

create or replace function public.fn_ot_mira_si_su_codigo_pasa_la_entrega()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_codigo text;
begin
  select case when new.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
              then public.codigo_de_la_ot(new.numero) else u.codigo_interno end
    into v_codigo
    from (select 1) x left join public.unidades u on u.id = new.unidad_id;
  perform public.avisar_si_el_codigo_pasa_la_entrega(v_codigo);
  return null;
end;
$$;
revoke all on function public.fn_ot_mira_si_su_codigo_pasa_la_entrega() from public, anon, authenticated;

drop trigger if exists trg_ot_nueva_mira_su_termino on public.ordenes_trabajo;
create constraint trigger trg_ot_nueva_mira_su_termino
  after insert on public.ordenes_trabajo
  deferrable initially deferred
  for each row
  when (new.fecha_entrega_comprometida is not null)
  execute function public.fn_ot_mira_si_su_codigo_pasa_la_entrega();

drop trigger if exists trg_ot_entrega_mira_su_termino on public.ordenes_trabajo;
create constraint trigger trg_ot_entrega_mira_su_termino
  after update on public.ordenes_trabajo
  deferrable initially deferred
  for each row
  when (new.fecha_entrega_comprometida is not null
        and new.fecha_entrega_comprometida is distinct from old.fecha_entrega_comprometida)
  execute function public.fn_ot_mira_si_su_codigo_pasa_la_entrega();
