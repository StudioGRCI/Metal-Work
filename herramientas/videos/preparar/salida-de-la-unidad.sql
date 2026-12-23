-- Prepara el banco local para los videos de la salida de una unidad
-- («Cómo liberar una OT terminada», «Cómo revisar la salida de una unidad» y
-- «Cómo registrar la salida de un vehículo»).
--
-- La demostración cuenta la entrega de la OT 0004-2026 (código PLA_CM_N3_10_26/44)
-- ya terminada: liberada por Tesorería, con su acta y su vehículo fuera. Los videos
-- necesitan la misma unidad un paso antes, cuando el taller acaba y falta que
-- Tesorería libere la salida. El código ya va en 100 % y su factura está cobrada
-- entera: lo único que cambia es dónde está la unidad en el camino de la salida.
--
-- Solo para el banco local (base `mw_demo`): reabre una OT entregada. Nunca se
-- corre en producción, donde una entrega, su acta y una salida no se deshacen.
--
--   psql -U postgres -h /tmp -p 5433 -d mw_demo -f herramientas/videos/preparar/salida-de-la-unidad.sql
--
-- Corre sobre un banco recién preparado (`herramientas/banco/preparar.sh`).
\set ON_ERROR_STOP on

do $$
begin
  if current_database() <> 'mw_demo' then
    raise exception 'Solo para el banco local (mw_demo), no para %.', current_database();
  end if;
end $$;

begin;
-- Sin disparadores: reabrir una entrega es justo lo que la base prohíbe.
set local session_replication_role = replica;

do $$
declare
  v_orden uuid := (select id from public.ordenes_trabajo where numero = '0004-2026');
  v_reg   uuid := (select id from public.registro_vehiculos where placa = 'G9K284' and orden_id = v_orden);
begin
  if v_orden is null or v_reg is null then
    raise exception 'No está la OT 0004-2026 ni su vehículo: prepara el banco de nuevo.';
  end if;

  delete from public.ot_salidas where entrega_id in (select id from public.ot_entregas where orden_id = v_orden);
  delete from public.ot_entregas where orden_id = v_orden;
  delete from public.liberaciones_tesoreria where orden_id = v_orden;
  -- «Terminada», como la dejó el sistema cuando sus tres áreas cerraron su
  -- etapa (migración 20270101100000): con su porqué y desde cuándo. Sin eso la OT
  -- seguiría diciendo que se entregó con su acta.
  update public.ordenes_trabajo o
     set estado = 'TERMINADA',
         estado_segun = 'AVANCE_COMPLETO',
         estado_segun_detalle = (select format('El código %s completó su avance y sus áreas cerraron sus etapas el %s.', h.codigo, to_char(h.termino_el, 'DD/MM/YYYY'))
                                   from public.ot_lo_registrado(o.id) h where h.termino),
         estado_desde = o.fecha_fin_real
   where o.id = v_orden;
  if exists (select 1 from public.ordenes_trabajo where id = v_orden and estado_segun_detalle is null) then
    raise exception 'El código de la OT 0004-2026 ya no está al 100 %%: prepara el banco de nuevo.';
  end if;

  delete from public.registro_vehiculo_revisiones where registro_id = v_reg;
  -- Las fotos de la salida de la demostración (la numeración es única por vehículo y momento).
  delete from public.registro_vehiculo_fotos where registro_id = v_reg and momento = 'SALIDA';
  update public.registro_vehiculos
     set salida_en = null, salida_por = null, observacion_salida = null
   where id = v_reg;
end $$;

commit;
