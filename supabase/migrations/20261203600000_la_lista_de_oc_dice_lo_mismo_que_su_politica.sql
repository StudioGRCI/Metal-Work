-- =============================================================================
-- LA LISTA DE ÓRDENES DE COMPRA DEJA VER LO MISMO QUE LA POLÍTICA DE LA TABLA
-- -----------------------------------------------------------------------------
-- Fallo que venía de main y vieron los auditores del PR del precio con IGV
-- (2026-12-03). DKS eligió arreglarlo («Arreglar las dos»; el otro, el monto
-- sin IGV de Tesorería, lo arregla la migración 20261203500000 de ese PR).
--
-- `ordenes_compra_listado` (Logística › Órdenes de compra, y el inicio) corre
-- como su dueño, y su filtro dejaba ver todas las OC a quien tiene
-- `compras.crear`. Administración lo tiene para comprar lo de sus RQA (que
-- salen como OC directas), pero no `requerimientos.ver`: la política de la
-- tabla (`ver_ordenes_compra_materiales`) le esconde las OC del circuito de
-- requerimientos de material (las que llevan `requerimiento_id`), y la lista
-- se las mostraba con su proveedor y su monto. Además, la lista miraba el área
-- de ese requerimiento por encima de su RLS, y la política la mira con los ojos
-- de quien consulta (lee `requerimientos_materiales`, que pide
-- `requerimientos.ver` o `adquisiciones.ver`).
--
-- Cada puesto ve lo suyo: el filtro de la lista pasa a ser el de la política,
-- condición por condición. Nadie más pierde nada: Logística tiene `compras.ver`
-- y `requerimientos.ver` y sigue viendo todas; Tesorería y Gerencia, todas por
-- `tesoreria.ver_documentos`; Almacén, Contabilidad y Requerimientos, como hoy.
-- Administración ve las directas, que es lo que compra. En producción, al
-- escribir esto, ninguna OC llevaba `requerimiento_id`: no cambia lo que hoy
-- ve nadie. El check 544 compara, puesto por puesto, la lista con la tabla.
--
-- Se cambia solo el fragmento del filtro, como en la 20261023130000: si no está
-- ni el de antes ni el de ahora, la función cambió por otro lado y la
-- migración se detiene sin tocar nada.
--
-- Idempotente. Sin `drop` y sin tocar filas. Para deshacerla: el respaldo de
-- antes de aplicarla trae la función como estaba.
-- =============================================================================

do $$
declare
  v_def   text;
  v_viejo constant text := $v$   -- Lo mismo que deja ver la política de la tabla: Logística todo; quien solo
   -- consulta, las directas y las de las áreas que le tocan.
   where public.es_admin() or public.tiene_permiso('compras.crear') or public.tiene_permiso('tesoreria.ver_documentos')
      or c.requerimiento_id is null
      or exists (select 1 from public.requerimientos_materiales r
                  where r.id = c.requerimiento_id and public.puede_ver_area_material(r.area_destino))$v$;
  v_nuevo constant text := $v$   -- Lo mismo que deja ver la política de la tabla (ver_ordenes_compra_materiales),
   -- condición por condición. El requerimiento, como lo lee esa política: con
   -- los ojos de quien consulta, que necesita requerimientos.ver o
   -- adquisiciones.ver. Administración (compras.crear para sus RQA, que salen
   -- como directas) ve las directas (migración 20261203600000).
   where public.es_admin()
      or ((public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
           or public.tiene_permiso('tesoreria.ver_documentos'))
          and (public.tiene_permiso('tesoreria.ver_documentos')
               or c.requerimiento_id is null
               or exists (select 1 from public.requerimientos_materiales r
                           where r.id = c.requerimiento_id
                             and (public.tiene_permiso('requerimientos.ver') or public.tiene_permiso('adquisiciones.ver'))
                             and public.puede_ver_area_material(r.area_destino))))$v$;
begin
  v_def := replace(pg_get_functiondef('public.ordenes_compra_listado()'::regprocedure), E'\r', '');
  if position(v_nuevo in v_def) > 0 then
    return;  -- ya está
  end if;
  if position(v_viejo in v_def) = 0 then
    raise exception 'ordenes_compra_listado cambió desde que se escribió esta migración: no se encontró su filtro de antes. Revisarla antes de reemplazarla.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $$;

do $$
begin
  if position('tiene_permiso(''compras.crear'') or' in
              pg_get_functiondef('public.ordenes_compra_listado()'::regprocedure)) > 0 then
    raise exception 'ordenes_compra_listado sigue dejando ver todas las OC a quien tiene compras.crear.';
  end if;
end $$;
