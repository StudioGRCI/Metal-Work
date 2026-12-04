-- =============================================================================
-- EL CÓDIGO DICE CUÁNDO TERMINA Y AVISA SI PASA LA ENTREGA AL CLIENTE
-- -----------------------------------------------------------------------------
-- DKS, tras la reunión del 2026-12-04: «si se aumenta el plazo de un área, que
-- se aumente todo el plazo del código interno». Es la entrega 3 del plan que
-- aprobó ese mismo día, con sus recomendaciones:
--
--   * El término del código es la mayor fecha comprometida de sus etapas (las
--     de arriba, las que reparte Recursos Humanos, sin las quitadas); la etapa
--     que ya terminó cuenta con el día en que terminó. Sale solo: si Recursos
--     Humanos amplía un área (migración 20261204620000), el término se corre.
--   * El tablero de Tiempos de entrega lo muestra junto a la entrega al cliente
--     (la fecha comprometida de la OT) y dice por cuántos días hábiles la pasa;
--     la cabecera de la OT, igual, para quien la abre: Administración es quien
--     mueve esa fecha.
--   * El código que pasa la entrega va en ámbar, en «Por vencer», aunque sus
--     etapas vayan a tiempo (DKS, 2026-12-04: «Como "Por vencer" (ámbar)»).
--   * La entrega al cliente no se mueve sola (decisión 1): cuando el término
--     empieza a pasarla, o la pasa por otra cuenta, a Administración y a
--     Gerencia les llega el aviso. Se decide al cerrar la transacción: una
--     ampliación que corre cinco etapas es un aviso, con el término final. Si
--     deja de pasarla y vuelve, avisa otra vez. Quien hizo el cambio no se
--     avisa a sí mismo.
--   * Los códigos que ya pasan la entrega al aplicar esta migración avisan una
--     vez, al final.
--
-- Sin DROP: en producción cuelga la conexión. El tablero con el término va en
-- una función nueva (tiempos_de_entrega_codigos_con_termino) porque cambian sus
-- columnas; la de antes queda igual para la pantalla que todavía la llame
-- durante el despliegue.
-- =============================================================================

-- 0. El cálculo que se reemplaza es el que conoce el repositorio --------------------
do $$
declare
  huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into huella
    from pg_proc p where p.oid = to_regprocedure('public.tiempos_de_entrega_codigos_calculado(text)');
  if huella is null then
    raise exception 'Falta la función tiempos_de_entrega_codigos_calculado(text): esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('356289daa4f3c25f9572e97ece8849ee', 'c8a6d0ab82ded461798fed3ca2e84e2a') then
    raise exception 'La función tiempos_de_entrega_codigos_calculado(text) no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. El término de cada código ----------------------------------------------------
create or replace function public.codigo_termino_calculado(p_codigo text default null)
returns table (codigo text, termino date)
language sql stable set search_path to 'public' as $$
  select e.codigo_interno, max(coalesce(e.fin_real, e.fin_plan))
    from public.codigo_etapas e
   where e.padre_id is null and e.quitada_en is null and coalesce(e.fin_real, e.fin_plan) is not null
     and (p_codigo is null or e.codigo_interno = public.normalizar_codigo_interno(p_codigo))
   group by e.codigo_interno;
$$;
comment on function public.codigo_termino_calculado(text) is
  'El término de cada código interno: la mayor fecha de sus etapas de arriba que no se quitaron, la comprometida o, si ya terminó, la de término. Sin permiso: lo llaman el tablero, la cabecera de la OT y el aviso. Cerrado a authenticated. Migración 20261204800000.';
revoke all on function public.codigo_termino_calculado(text) from public, anon, authenticated;

-- 2. El tablero: el código que pasa la entrega va en ámbar ------------------------------
create or replace function public.tiempos_de_entrega_codigos_calculado(p_codigo text default null)
returns table (codigo text, ot_numero text, ot_estado text, cliente text, unidad text,
               fecha_entrega date, dias_habiles_entrega integer, semaforo_entrega text,
               etapas integer, etapas_terminadas integer, etapas_vencidas integer, etapas_por_vencer integer,
               etapas_sin_fecha integer, etapa_en_curso text, area_en_curso text,
               proxima_fecha date, semaforo text, ots_abiertas integer)
language sql stable set search_path to 'public' as $$
  with pedido as (
    select public.normalizar_codigo_interno(p_codigo) as codigo
  ), todas_las_ot as (
    select c.codigo, o.numero::text as numero, o.estado::text as estado, o.fecha_registro,
           cl.razon_social::text as cliente,
           nullif(concat_ws(' · ', nullif(btrim(coalesce(u.placa::text, '')), ''), tc.nombre::text), '') as unidad,
           o.fecha_entrega_comprometida as fecha_entrega
      from public.ordenes_trabajo o
      left join public.unidades u on u.id = o.unidad_id
      -- El mantenimiento y la garantía van por el número de su OT, no por el
      -- código de la unidad, que es el de su fabricación (migración 20261120500000).
      cross join lateral (select public.normalizar_codigo_interno(
                                   case when o.tipo_trabajo::text in ('MANTENIMIENTO', 'GARANTIA')
                                        then public.codigo_de_la_ot(o.numero) else u.codigo_interno end) as codigo) c
      cross join pedido q
      left join public.clientes cl on cl.id = o.cliente_id
      left join public.tipos_carroceria tc on tc.id = u.tipo_carroceria_id
     where c.codigo is not null
       and (q.codigo is null or c.codigo = q.codigo)
  ), de_ot as (
    select * from todas_las_ot t where t.estado <> 'ANULADA'
  ), anulado as (
    -- Todas sus OT están anuladas: el código sale del tablero aunque le queden
    -- etapas sin terminar (DKS, 2026-11-26). Sin ninguna OT no es anulado: Diseño
    -- trabaja antes de la orden.
    select t.codigo from todas_las_ot t group by t.codigo having bool_and(t.estado = 'ANULADA')
  ), ot as (
    -- Con dos OT abiertas para el mismo código manda la que se entrega antes.
    select distinct on (d.codigo) d.codigo, d.numero, d.estado, d.cliente, d.unidad, d.fecha_entrega,
           count(*) over (partition by d.codigo)::integer as abiertas
      from de_ot d
     where d.estado not in ('ENTREGADA', 'FACTURADA')
     order by d.codigo, d.fecha_entrega nulls last, d.fecha_registro nulls last, d.numero
  ), entregado as (
    -- Ya se entregó o facturó y no le queda ninguna OT abierta.
    select distinct d.codigo
      from de_ot d
     where d.estado in ('ENTREGADA', 'FACTURADA')
       and not exists (select 1 from ot o where o.codigo = d.codigo)
  ), etapa as (
    select e.id, e.codigo, e.orden, e.nombre, e.area, e.padre_id, e.fin_plan, e.inicio_real, e.fin_real, e.semaforo
      from public.tiempos_de_entrega_etapas_calculado(p_codigo) e
  ), por_codigo as (
    select e.codigo,
           count(*) filter (where e.padre_id is null)::integer as etapas,
           count(*) filter (where e.padre_id is null and e.fin_real is not null)::integer as terminadas,
           count(*) filter (where e.padre_id is null and e.semaforo = 'SIN_FECHA')::integer as sin_fecha,
           count(*) filter (where e.fin_real is null)::integer as pendientes,
           min(e.fin_plan) filter (where e.fin_real is null) as proxima
      from etapa e
     group by e.codigo
  ), por_etapa as (
    -- Cada etapa de arriba con lo peor de ella y de sus subetapas.
    select e.codigo, coalesce(e.padre_id, e.id) as raiz,
           bool_or(e.semaforo = 'ROJO') as rojo, bool_or(e.semaforo = 'AMBAR') as ambar
      from etapa e
     group by e.codigo, coalesce(e.padre_id, e.id)
  ), plazos as (
    select g.codigo,
           count(*) filter (where g.rojo)::integer as vencidas,
           count(*) filter (where g.ambar and not g.rojo)::integer as por_vencer
      from por_etapa g
     group by g.codigo
  ), en_curso as (
    -- La etapa de arriba en que va: la empezada sin terminar; si ninguna, la primera sin terminar.
    select distinct on (e.codigo) e.codigo, e.nombre, e.area
      from etapa e
     where e.padre_id is null and e.fin_real is null
     order by e.codigo, (e.inicio_real is null), e.orden
  ), termino as (
    -- El término de cada código (migración 20261204800000): si pasa la entrega
    -- al cliente, el código va en ámbar aunque sus etapas vayan a tiempo.
    select t.codigo, t.termino from public.codigo_termino_calculado(p_codigo) t
  ), codigos as (
    select o.codigo from ot o
    union
    select p.codigo from por_codigo p
     where p.pendientes > 0
       and not exists (select 1 from entregado x where x.codigo = p.codigo)
       and not exists (select 1 from anulado x where x.codigo = p.codigo)
  )
  select c.codigo, o.numero, o.estado, o.cliente, o.unidad,
         o.fecha_entrega,
         case when o.fecha_entrega is not null then public.dias_habiles_entre(current_date, o.fecha_entrega) end,
         public.semaforo_de_fecha(o.fecha_entrega),
         coalesce(p.etapas, 0), coalesce(p.terminadas, 0), coalesce(z.vencidas, 0), coalesce(z.por_vencer, 0),
         coalesce(p.sin_fecha, 0), k.nombre, k.area,
         p.proxima,
         case
           when coalesce(z.vencidas, 0) > 0 or public.semaforo_de_fecha(o.fecha_entrega) = 'ROJO' then 'ROJO'
           when coalesce(z.por_vencer, 0) > 0 or public.semaforo_de_fecha(o.fecha_entrega) = 'AMBAR'
                or t.termino > o.fecha_entrega then 'AMBAR'
           when p.proxima is not null or o.fecha_entrega is not null then 'VERDE'
           else 'SIN_FECHA'
         end,
         coalesce(o.abiertas, 0)
    from codigos c
    left join ot o on o.codigo = c.codigo
    left join por_codigo p on p.codigo = c.codigo
    left join plazos z on z.codigo = c.codigo
    left join en_curso k on k.codigo = c.codigo
    left join termino t on t.codigo = c.codigo
   order by c.codigo;
$$;
comment on function public.tiempos_de_entrega_codigos_calculado(text) is
  'El cálculo del tablero de tiempos de entrega, sin permiso: lo llaman los envoltorios, la revisión diaria de avisos y el aviso de que el código pasa la entrega. El código cuyo término pasa la entrega al cliente va en ámbar (migración 20261204800000). Cerrado a authenticated.';
revoke all on function public.tiempos_de_entrega_codigos_calculado(text) from public, anon, authenticated;
-- 3. El tablero con el término ---------------------------------------------------------
-- Las columnas del tablero y dos al final: el término y por cuántos días hábiles
-- pasa la entrega al cliente (vacío si no la pasa).
create or replace function public.tiempos_de_entrega_codigos_con_termino(p_codigo text default null)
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
comment on function public.tiempos_de_entrega_codigos_con_termino(text) is
  'El tablero de tiempos de entrega (lo mismo que tiempos_de_entrega_codigos) con el término de cada código (la mayor fecha de sus etapas) y por cuántos días hábiles pasa la entrega al cliente. Exige rrhh.tiempos_entrega. Migración 20261204800000.';
revoke all on function public.tiempos_de_entrega_codigos_con_termino(text) from public, anon;
grant execute on function public.tiempos_de_entrega_codigos_con_termino(text) to authenticated;

-- 4. El término en la cabecera de la OT ----------------------------------------------
-- El código de la OT sale como en el tablero: el de su unidad, o el de su número
-- en el mantenimiento y la garantía (migración 20261120500000). Se compara con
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
  'El término del código interno de una OT (la mayor fecha de sus etapas) y por cuántos días hábiles pasa la fecha de entrega de esa OT. Para quien puede ver la OT; vacío si no tiene código o no tiene etapas con fecha. Migración 20261204800000.';
revoke all on function public.termino_del_codigo_de_la_ot(uuid) from public, anon;
grant execute on function public.termino_del_codigo_de_la_ot(uuid) to authenticated;

-- 5. Lo avisado se anota ---------------------------------------------------------------
-- TERMINO_PASA_ENTREGA: el aviso, con el término (fin_plan) y la entrega que
-- pasaba. TERMINO_YA_NO_PASA: el código dejó de pasarla; si vuelve, avisa otra vez.
-- Se avisa cuando lo último anotado del código no es el mismo término con la
-- misma entrega.
alter table public.tiempos_entrega_avisos add column if not exists entrega date;
comment on column public.tiempos_entrega_avisos.entrega is
  'En el aviso TERMINO_PASA_ENTREGA, la fecha de entrega al cliente que el término pasaba (fin_plan es el término). Vacía en los demás.';

alter table public.tiempos_entrega_avisos drop constraint if exists ck_tiempos_entrega_aviso_tipo;
alter table public.tiempos_entrega_avisos add constraint ck_tiempos_entrega_aviso_tipo check (tipo in (
  'POR_VENCER', 'VENCIDA', 'RECORDATORIO', 'RESUMEN_SEMANAL', 'REVISION',
  'ENTREGA_POR_VENCER', 'ENTREGA_VENCIDA', 'ENTREGA_RECORDATORIO', 'TERMINO_PASA_ENTREGA', 'TERMINO_YA_NO_PASA'));
alter table public.tiempos_entrega_avisos drop constraint if exists ck_tiempos_entrega_aviso_etapa;
alter table public.tiempos_entrega_avisos add constraint ck_tiempos_entrega_aviso_etapa check (
  case when tipo in ('POR_VENCER', 'VENCIDA', 'RECORDATORIO') then etapa_id is not null and codigo is null
       when tipo in ('ENTREGA_POR_VENCER', 'ENTREGA_VENCIDA', 'ENTREGA_RECORDATORIO') then etapa_id is null and codigo is not null
       when tipo = 'TERMINO_PASA_ENTREGA' then etapa_id is null and codigo is not null and fin_plan is not null and entrega is not null
       when tipo = 'TERMINO_YA_NO_PASA' then etapa_id is null and codigo is not null
       else etapa_id is null and codigo is null end);
comment on table public.tiempos_entrega_avisos is
  'Cada aviso de tiempos de entrega que salió: de qué etapa o subetapa (un aviso por etapa de arriba anota cada una de las que cubre) o de qué código (la fecha de entrega al cliente, ENTREGA_*; el término que la pasa, TERMINO_*), de qué tipo, por qué fecha comprometida y a cuántas cuentas. Y cada revisión diaria que corrió (REVISION), para que el tablero diga cuándo fue la última. La escriben la revisión diaria y, para TERMINO_*, los disparadores de codigo_etapas y ordenes_trabajo. Migraciones 20261126315000, 20261126520000 y 20261204800000.';

-- 6. El aviso ------------------------------------------------------------------------------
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
  v_ultimo public.tiempos_entrega_avisos%rowtype;
  v_termino date;
  v_ot uuid;
  v_pasa boolean := false;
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
  if found and c.ot_numero is not null and c.fecha_entrega is not null then
    select t.termino into v_termino from public.codigo_termino_calculado(v_codigo) t;
    select o.id into v_ot from public.ordenes_trabajo o where o.numero = c.ot_numero;
    v_pasa := v_termino > c.fecha_entrega and v_ot is not null
      and not exists (select 1 from public.pruebas_filas f where f.tabla = 'ordenes_trabajo' and f.fila_id = v_ot)
      and exists (select 1 from public.codigo_etapas e
                   where e.codigo_interno = v_codigo and e.padre_id is null and e.quitada_en is null
                     and coalesce(e.fin_real, e.fin_plan) = v_termino
                     and not exists (select 1 from public.pruebas_filas f where f.tabla = 'codigo_etapas' and f.fila_id = e.id));
  end if;

  select * into v_ultimo from public.tiempos_entrega_avisos a
   where a.codigo = v_codigo and a.tipo in ('TERMINO_PASA_ENTREGA', 'TERMINO_YA_NO_PASA')
   order by a.creado_en desc, a.id desc limit 1;

  if not v_pasa then
    -- Dejó de pasarla: se anota, para que si vuelve a pasarla se avise otra vez.
    if v_ultimo.tipo = 'TERMINO_PASA_ENTREGA' then
      insert into public.tiempos_entrega_avisos (codigo, tipo, fecha, avisados, creado_en)
      values (v_codigo, 'TERMINO_YA_NO_PASA', (now() at time zone 'America/Lima')::date, 0, clock_timestamp());
    end if;
    return 0;
  end if;
  if v_ultimo.tipo = 'TERMINO_PASA_ENTREGA' and v_ultimo.fin_plan = v_termino and v_ultimo.entrega = c.fecha_entrega then
    return 0;
  end if;

  v_dias := public.dias_habiles_entre(c.fecha_entrega, v_termino);
  v_ruta := replace(replace(replace(replace(replace(replace(v_codigo, '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+');
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id, creado_en)
  select u.id,
         'El código ' || v_codigo || case when v_dias > 0
           then ' pasa la entrega prometida por ' || v_dias || case when v_dias = 1 then ' día hábil' else ' días hábiles' end
           else ' termina después de la entrega prometida' end,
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
  insert into public.tiempos_entrega_avisos (codigo, tipo, fin_plan, entrega, fecha, avisados, creado_en)
  values (v_codigo, 'TERMINO_PASA_ENTREGA', v_termino, c.fecha_entrega, (now() at time zone 'America/Lima')::date, v_n, clock_timestamp());
  return v_n;
end;
$$;
comment on function public.avisar_si_el_codigo_pasa_la_entrega(text) is
  'Si el término del código (la mayor fecha de sus etapas) pasa la fecha de entrega al cliente de su OT, avisa a Administración (con la OT) y a Gerencia (con el código en el tablero), sin avisar a quien hizo el cambio; no repite mientras siga el mismo término con la misma entrega, y vuelve a avisar si deja de pasarla y la pasa otra vez. La llaman los disparadores de codigo_etapas y ordenes_trabajo al cerrar la transacción. Migración 20261204800000.';
revoke all on function public.avisar_si_el_codigo_pasa_la_entrega(text) from public, anon, authenticated;

-- 7. Cuándo se mira: al cerrar la transacción ---------------------------------------------
-- Disparadores diferidos: la ampliación corre varias etapas en la misma
-- transacción, y cada fila que cambió mira el término final. El primero avisa;
-- los demás ya lo encuentran anotado. Se crean solo si no están (sin DROP).
create or replace function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega()
returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.avisar_si_el_codigo_pasa_la_entrega(new.codigo_interno);
  return null;
end;
$$;
revoke all on function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega() from public, anon, authenticated;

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

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_codigo_etapas_nueva_mira_la_entrega'
                    and tgrelid = 'public.codigo_etapas'::regclass) then
    create constraint trigger trg_codigo_etapas_nueva_mira_la_entrega
      after insert on public.codigo_etapas
      deferrable initially deferred
      for each row
      when (new.padre_id is null and new.fin_plan is not null and new.quitada_en is null)
      execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();
  end if;
  -- También al quitar una etapa o al terminarla: el término puede bajar y dejar de pasar.
  if not exists (select 1 from pg_trigger where tgname = 'trg_codigo_etapas_fecha_mira_la_entrega'
                    and tgrelid = 'public.codigo_etapas'::regclass) then
    create constraint trigger trg_codigo_etapas_fecha_mira_la_entrega
      after update on public.codigo_etapas
      deferrable initially deferred
      for each row
      when (new.padre_id is null and (new.fin_plan is distinct from old.fin_plan or new.fin_real is distinct from old.fin_real
                                      or new.quitada_en is distinct from old.quitada_en or old.padre_id is not null))
      execute function public.fn_etapa_mira_si_el_codigo_pasa_la_entrega();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_ot_nueva_mira_su_termino'
                    and tgrelid = 'public.ordenes_trabajo'::regclass) then
    create constraint trigger trg_ot_nueva_mira_su_termino
      after insert on public.ordenes_trabajo
      deferrable initially deferred
      for each row
      when (new.fecha_entrega_comprometida is not null)
      execute function public.fn_ot_mira_si_su_codigo_pasa_la_entrega();
  end if;
  -- La entrega que se mueve, o la OT que pasa a otra unidad (otro código).
  if not exists (select 1 from pg_trigger where tgname = 'trg_ot_entrega_mira_su_termino'
                    and tgrelid = 'public.ordenes_trabajo'::regclass) then
    create constraint trigger trg_ot_entrega_mira_su_termino
      after update on public.ordenes_trabajo
      deferrable initially deferred
      for each row
      when (new.fecha_entrega_comprometida is distinct from old.fecha_entrega_comprometida
            or new.unidad_id is distinct from old.unidad_id)
      execute function public.fn_ot_mira_si_su_codigo_pasa_la_entrega();
  end if;
end $$;

-- 8. Los que ya pasan la entrega avisan una vez ---------------------------------------------
-- Sin esto, un código que ya pasaba la entrega al aplicar la migración no
-- avisaría hasta que alguien moviera una fecha. Volver a correr la migración no
-- repite: el aviso ya está anotado. En producción, el 2026-12-04, no había
-- ninguna etapa de código cargada.
do $$
declare v text;
begin
  for v in select t.codigo from public.codigo_termino_calculado(null) t order by t.codigo loop
    perform public.avisar_si_el_codigo_pasa_la_entrega(v);
  end loop;
end $$;
