-- =============================================================================
-- LOS DATOS DEL RECOJO DEJAN VER LO MISMO QUE LA POLÍTICA DE LA TABLA
-- -----------------------------------------------------------------------------
-- Sigue a la 20261203610000. `datos_de_recojo()` es la compañera de
-- `compras_para_recojo` (si la OC lleva factura, si tiene comprobante y su
-- código interno), con la misma entrada (`compras.recojo` o `compras.crear`), y
-- se quedó con el filtro viejo: a Administración le daba las OC del circuito de
-- requerimientos de material que la política le esconde. Ninguna pantalla la
-- llama hoy; se llega por la API. Lo vio el auditor de realización.
--
-- Mismo filtro que `compras_para_recojo`: el conductor recoge todas; los demás,
-- lo que les deja ver la política (`puede_ver_compra`). En producción, al
-- escribir esto, ninguna OC llevaba `requerimiento_id`.
--
-- Idempotente; solo el fragmento del filtro, y se detiene si no está ni el de
-- antes ni el de ahora. Sin `drop` y sin tocar filas. Para deshacerla: el
-- respaldo de antes de aplicarla trae la función como estaba.
-- =============================================================================

do $$
declare
  v_def   text;
  v_viejo constant text := $v$   where c.recojo in ('POR_RECOGER', 'EN_RECOJO', 'RECOGIDO')
      or (c.recojo = 'DEJADO' and c.dejado_en > now() - interval '7 days')
   order by case$v$;
  v_nuevo constant text := $v$   where (c.recojo in ('POR_RECOGER', 'EN_RECOJO', 'RECOGIDO')
      or (c.recojo = 'DEJADO' and c.dejado_en > now() - interval '7 days'))
     -- El conductor recoge todas; los demás, lo que les deja ver la política
     -- de la tabla (migración 20261203620000).
     and (public.es_admin() or public.tiene_permiso('compras.recojo') or public.puede_ver_compra(c.requerimiento_id))
   order by case$v$;
begin
  v_def := replace(pg_get_functiondef('public.datos_de_recojo()'::regprocedure), E'\r', '');
  if position(v_nuevo in v_def) > 0 then
    return;  -- ya está
  end if;
  if position(v_viejo in v_def) = 0 then
    raise exception 'datos_de_recojo cambió desde que se escribió esta migración: no se encontró su filtro de antes. Revisarla antes de reemplazarla.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $$;
