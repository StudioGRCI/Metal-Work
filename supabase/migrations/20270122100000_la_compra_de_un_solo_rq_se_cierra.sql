-- =============================================================================
-- LA COMPRA DE UN SOLO RQ SE CIERRA
--
-- «Generar OC» junta los insumos de varios requerimientos desde el 2026-10-16
-- (`emitir_compra_de_requerimientos`, migración 20261016700000). La función de
-- antes, un RQ por orden (`emitir_compra_del_requerimiento`), se dejó abierta
-- solo «para la pantalla que está en uso hasta el despliegue», y ahí siguió:
-- ninguna pantalla la llama, y la auditoría de producción, que guarda cada orden
-- desde la primera, no tiene ninguna hecha con ella (mirado el 2026-12-23). Pero
-- quien compra todavía podía llamarla por fuera de la pantalla.
--
-- Y ya no cuida lo mismo que la de hoy: no anota qué línea de la orden compra
-- cada insumo (el costeo de cada código reparte por esa línea) ni revisa que lo
-- comprado vaya en la unidad en que se pidió (migración 20270117100000).
--
-- Se le quita el permiso a las cuentas y no se borra: así se puede devolver con
-- un `grant` si algo faltara. Nada cambia en las pantallas.
-- =============================================================================

revoke all on function public.emitir_compra_del_requerimiento(
  uuid, uuid, smallint[], uuid, text, jsonb, date, text, integer, text, boolean) from public, anon, authenticated;

comment on function public.emitir_compra_del_requerimiento(
  uuid, uuid, smallint[], uuid, text, jsonb, date, text, integer, text, boolean) is
  'Cerrada a las cuentas (migración 20270122100000): la orden de un RQ se emite con emitir_compra_de_requerimientos, que enlaza cada insumo con su línea y cuida la unidad en que se pidió.';

-- La de hoy sigue abierta, o Logística se quedaría sin «Generar OC».
do $$
begin
  if has_function_privilege('authenticated', 'public.emitir_compra_del_requerimiento(uuid,uuid,smallint[],uuid,text,jsonb,date,text,integer,text,boolean)', 'execute') then
    raise exception 'La compra de un solo RQ sigue abierta a las cuentas: algún permiso le llega por otro lado.';
  end if;
  if not has_function_privilege('authenticated', 'public.emitir_compra_de_requerimientos(uuid,jsonb,uuid,text,date,text,integer,text,boolean)', 'execute') then
    raise exception 'La compra de varios RQ quedó cerrada a las cuentas: «Generar OC» no funcionaría.';
  end if;
end $$;
