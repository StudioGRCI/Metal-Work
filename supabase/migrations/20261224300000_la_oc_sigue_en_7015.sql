-- La serie de la OC salta a 7015.
--
-- Pedido de la empresa (2026-12-17): después de OC-6326-MW y OC-6327-MW, la
-- siguiente orden de compra es la OC-7015-MW. Del 6328 al 7014 no se emitió
-- ninguna en el sistema: el salto es una decisión de la casa, no un hueco por
-- borrado, y queda escrito aquí para que se pueda explicar después.
--
-- Solo se mueve el contador de la serie; ninguna OC cambia de número.
-- `siguiente_correlativo` suma uno al `correlativo_actual`, así que se deja en
-- 7014. Idempotente: si la serie ya pasó de 7014 (ya se emitió la 7015 o una
-- posterior), no hace nada y nunca la hace retroceder.

do $$
begin
  update public.series_documentarias
     set correlativo_actual = 7014,
         actualizado_en = now()
   where tipo = 'ORDEN_COMPRA'
     and serie = '001'
     and sede_id is null
     and correlativo_actual < 7014;
end;
$$;
