-- =============================================================================
-- LA SUPERVISIÓN SOLO CONSULTA LA OT: TAMBIÉN EN LA BASE
-- -----------------------------------------------------------------------------
-- La 20261202100000 le devolvió a la Supervisión de área (Producción, Maestranza
-- y Acabados, rol SUPERVISOR) `ordenes.listar` y `ordenes.ver`, para consultar la
-- OT. La 20261202110000 le cerró dos escrituras (confirmar la salida y subir el
-- PDF). La auditoría encontró que `puede_ver_orden` era la única llave de otras
-- escrituras de la OT del flujo anterior, que el supervisor sí podía abrir con un
-- permiso que ya tenía por su trabajo, y Gerencia pidió cerrarlas todas (2026-12-03):
-- la OT, para este puesto, se consulta y nada más. Tampoco hay regresión: del
-- 2026-10-15 al 2026-12-02 esas filas le estaban escondidas y nada de esto
-- entraba; esto deja la base como estaba ese tiempo, menos la lectura.
--
--   * Tablas (política restrictiva: se suma a las que ya había, no las reemplaza):
--       ot_etapas (cambiar responsable u observaciones de una etapa),
--       ot_avances y ot_avance_fotos (avance de la OT del flujo anterior),
--       ot_gastos_areas (el gasto del área por OT) y su archivo en `gastos-ot`,
--       ot_verificaciones (la edición directa; el V°B° de los pasos sigue por
--       `marcar_vobo_verificacion`, que es la puerta de la supervisión).
--   * Funciones: revisar_version_plano y recibir_version_plano (la recepción de
--     la Supervisión se marca en Planos y etapas, desde el código),
--     proponer_material_de_area (los materiales se piden con un RQ) y el
--     comentario en la bitácora (`ot_registrar_evento` desde la pantalla).
--
-- Lo que sigue pudiendo, a propósito: anotar y resolver observaciones de la OT
-- (el pedido del puesto de Producción), y todo lo que hace desde el código
-- interno (reporte diario, etapas del área, planos del área, requerimientos).
--
-- Cada función se cambia con su texto vivo (`pg_get_functiondef`) para no pisar lo
-- que producción tenga distinto; si no encuentra su punto de anclaje, se detiene.
-- Es idempotente. Respaldo previo en migraciones-produccion.
-- =============================================================================

-- 1. Tablas: una política restrictiva por orden de escritura --------------------
do $$
declare
  v_t record;
begin
  for v_t in
    select * from (values
      ('ot_etapas',         'update'),
      ('ot_avances',        'insert'),
      ('ot_avances',        'update'),
      ('ot_avance_fotos',   'insert'),
      ('ot_gastos_areas',   'insert'),
      ('ot_verificaciones', 'update')
    ) as x(tabla, orden)
  loop
    execute format('drop policy if exists %I on public.%I',
                   'supervision_solo_consulta_' || v_t.orden, v_t.tabla);
    if v_t.orden = 'insert' then
      execute format($f$create policy %I on public.%I as restrictive for insert to authenticated
                          with check ((select not public.es_supervision_de_area()))$f$,
                     'supervision_solo_consulta_' || v_t.orden, v_t.tabla);
    else
      execute format($f$create policy %I on public.%I as restrictive for update to authenticated
                          using ((select not public.es_supervision_de_area()))
                          with check ((select not public.es_supervision_de_area()))$f$,
                     'supervision_solo_consulta_' || v_t.orden, v_t.tabla);
    end if;
  end loop;
end $$;

-- 2. El comprobante del gasto (bucket gastos-ot): se le suma la misma condición --
do $$
declare
  v_viejo constant text := 'tiene_permiso(''costos.registrar_gasto''::text)';
  v_nuevo constant text := '(tiene_permiso(''costos.registrar_gasto''::text) AND NOT es_supervision_de_area())';
  v_expr  text;
begin
  select with_check into v_expr from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'mw_subir_gastos_ot';
  if v_expr is null then
    raise exception 'La política mw_subir_gastos_ot no existe: revísala a mano antes de seguir.';
  end if;
  if position('es_supervision_de_area' in v_expr) = 0 then
    if position(v_viejo in v_expr) = 0 then
      raise exception 'mw_subir_gastos_ot no trae la frase esperada: revísala a mano antes de seguir.';
    end if;
    execute format('alter policy mw_subir_gastos_ot on storage.objects with check (%s)', replace(v_expr, v_viejo, v_nuevo));
  end if;
end $$;

-- 3. Funciones: una guarda al empezar, con su mensaje en el lenguaje del puesto ---
create or replace function pg_temp.guardar_si_es_supervision(p_firma regprocedure, p_ancla text, p_mensaje text)
returns void language plpgsql as $$
declare
  v_def text;
  v_pos int;
  v_guarda text := format(E'  if public.es_supervision_de_area() then\n    raise exception %L using errcode = ''insufficient_privilege'';\n  end if;\n', p_mensaje);
begin
  select pg_get_functiondef(p_firma) into v_def;
  if position('es_supervision_de_area' in v_def) > 0 then return; end if;
  v_pos := position(p_ancla in v_def);
  if v_pos = 0 then
    raise exception '% no trae el punto de anclaje esperado: revísala a mano antes de seguir.', p_firma;
  end if;
  execute substr(v_def, 1, v_pos - 1 + length(p_ancla)) || v_guarda || substr(v_def, v_pos + length(p_ancla));
end $$;

select pg_temp.guardar_si_es_supervision(
  'public.revisar_version_plano(uuid, boolean, text)'::regprocedure, E'\nbegin\n',
  'La Supervisión consulta las versiones de plano de la OT: su recepción se marca en Planos y etapas.');
select pg_temp.guardar_si_es_supervision(
  'public.recibir_version_plano(uuid)'::regprocedure, E'\nbegin\n',
  'La Supervisión consulta las versiones de plano de la OT: su recepción se marca en Planos y etapas.');
select pg_temp.guardar_si_es_supervision(
  'public.proponer_material_de_area(uuid, uuid, uuid, cantidad, text)'::regprocedure, E'\nbegin\n',
  'Desde la OT la Supervisión solo consulta: pide los materiales con un requerimiento (RQ).');
-- Solo el comentario que viene de la pantalla (fuera de un disparador): los avisos
-- y eventos que la base misma anota siguen igual.
select pg_temp.guardar_si_es_supervision(
  'public.ot_registrar_evento(uuid, tipo_evento_ot, text, jsonb, uuid, uuid)'::regprocedure, E'  if pg_trigger_depth() = 0 then\n',
  'La Supervisión consulta la OT: no anota comentarios en su bitácora.');
