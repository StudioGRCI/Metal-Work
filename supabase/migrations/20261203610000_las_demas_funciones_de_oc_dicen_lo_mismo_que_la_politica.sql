-- =============================================================================
-- LA BANDEJA DE APROBACIÓN, LOS PLAZOS, LAS DEVOLUCIONES Y LOS RECOJOS DE LAS
-- OC DEJAN VER LO MISMO QUE LA POLÍTICA DE LA TABLA
-- -----------------------------------------------------------------------------
-- Sigue a la 20261203600000, que alineó la lista de órdenes de compra con la
-- política `ver_ordenes_compra_materiales` (DKS, 2026-12-03: «Arreglar las
-- dos»). Los auditores de ese PR encontraron la misma puerta en cinco
-- funciones más, todas `security definer`, que Administración abre con
-- `compras.ver` o `compras.crear` aunque no tenga `requerimientos.ver`:
--
--   * `compras_para_aprobar` y `documentos_por_aprobar` (Aprobación de
--     compras): no filtraban más que por el estado, y le daban las OC del
--     circuito de requerimientos de material con su proveedor, su monto y sus
--     líneas. La pantalla acepta `compras.crear`, así que la abría escribiendo
--     la dirección.
--   * `plazos_de_compras` (y con ella `recorrido_de_ordenes_compra`, que solo
--     da el recorrido de lo que ella deja pasar): copiaba el filtro viejo de la
--     lista, el que dejaba todo a `compras.crear`.
--   * `devoluciones_por_reponer` (la tarjeta «Devuelto al proveedor» de la
--     misma pantalla de Órdenes de compra, y el Kardex): le mostraba la OC que
--     la lista ya le escondía, con su proveedor, su material y el motivo.
--   * `compras_para_recojo`: le listaba, sin pedir nada, las OC en recojo con
--     la dirección y el teléfono del proveedor.
--
-- Las cinco pasan a pedir lo mismo que la política, con una función de una sola
-- línea para no copiar la condición otra vez: `puede_ver_compra(requerimiento)`.
-- En la bandeja, quien aprueba (`es_aprobador_compras`, hoy Gerencia) y quien
-- configura la aprobación siguen viendo todo lo que espera: no se aprueba lo
-- que no se ve. Gerencia, además, ya lo ve todo por `tesoreria.ver_documentos`.
-- Las OS de la bandeja no cambian: no son de requerimientos de material. El
-- conductor (`compras.recojo`) sigue viendo todo lo que tiene que recoger, y
-- las devoluciones que pide el sistema sin usuario (avisos) no cambian.
--
-- Nadie más pierde nada: Logística, Tesorería, Gerencia, Almacén, Contabilidad
-- y Requerimientos tienen el permiso de leer requerimientos o el de Tesorería
-- (check 544). En producción, al escribir esto, ninguna OC llevaba
-- `requerimiento_id`: no cambia lo que hoy ve nadie.
--
-- Se cambian solo los fragmentos del filtro, como en la 20261203600000: si en
-- una función no está ni el de antes ni el de ahora, se detiene sin tocar nada.
-- Idempotente. Sin `drop` y sin tocar filas. Para deshacerla: el respaldo de
-- antes de aplicarla trae las tres funciones como estaban.
-- =============================================================================

-- ── La condición de la política, en un solo lugar ────────────────────────────
-- La misma de `ver_ordenes_compra_materiales`, para usarla dentro de funciones
-- que corren como su dueño: la del requerimiento se lee como la lee la política,
-- con los ojos de quien consulta (requerimientos.ver o adquisiciones.ver). Es un
-- ayudante interno: lo llaman funciones `security definer`, no la gente.
create or replace function public.puede_ver_compra(p_requerimiento uuid)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select public.es_admin()
      or ((public.tiene_permiso('compras.ver') or public.tiene_permiso('almacen.recibir')
           or public.tiene_permiso('tesoreria.ver_documentos'))
          and (public.tiene_permiso('tesoreria.ver_documentos')
               or p_requerimiento is null
               or exists (select 1 from public.requerimientos_materiales r
                           where r.id = p_requerimiento
                             and (public.tiene_permiso('requerimientos.ver') or public.tiene_permiso('adquisiciones.ver'))
                             and public.puede_ver_area_material(r.area_destino))));
$$;
revoke all on function public.puede_ver_compra(uuid) from public, anon, authenticated;
comment on function public.puede_ver_compra(uuid) is
  'La condición de la política ver_ordenes_compra_materiales para una OC con ese requerimiento (nulo: directa), para las funciones security definer que listan OC (migración 20261203610000).';

-- ── Los cinco filtros ────────────────────────────────────────────────────────
do $$
declare
  v_c     record;
  v_def   text;
begin
  for v_c in
    select * from (values
      ('compras_para_aprobar()',
       $v$   where c.aprobacion = 'POR_APROBAR'
      or (c.aprobacion in ('APROBADA', 'RECHAZADA') and coalesce(c.aprobado_en, c.rechazado_en) > now() - interval '30 days')
   order by$v$,
       $v$   where (c.aprobacion = 'POR_APROBAR'
      or (c.aprobacion in ('APROBADA', 'RECHAZADA') and coalesce(c.aprobado_en, c.rechazado_en) > now() - interval '30 days'))
     -- Quien aprueba ve todo lo que espera; los demás, lo que les deja ver la
     -- política de la tabla (migración 20261203610000).
     and (public.es_aprobador_compras() or public.tiene_permiso('compras.configurar_aprobacion')
          or public.puede_ver_compra(c.requerimiento_id))
   order by$v$),
      ('documentos_por_aprobar()',
       $v$     where c.aprobacion = 'POR_APROBAR'
        or (c.aprobacion in ('APROBADA', 'RECHAZADA', 'ANULADA')
            and coalesce(c.anulada_en, c.aprobado_en, c.rechazado_en) > now() - interval '30 days')
    union all$v$,
       $v$     where (c.aprobacion = 'POR_APROBAR'
        or (c.aprobacion in ('APROBADA', 'RECHAZADA', 'ANULADA')
            and coalesce(c.anulada_en, c.aprobado_en, c.rechazado_en) > now() - interval '30 days'))
       -- Quien aprueba ve todo lo que espera; los demás, lo que les deja ver la
       -- política de la tabla (migración 20261203610000).
       and (public.es_aprobador_compras() or public.tiene_permiso('compras.configurar_aprobacion')
            or public.puede_ver_compra(c.requerimiento_id))
    union all$v$),
      ('plazos_de_compras(uuid[])',
       $v$              -- El mismo alcance que el listado de OC: Logística todas; quien solo
              -- consulta, las directas y las de las áreas que le tocan.
              and (public.es_admin() or public.tiene_permiso('compras.crear') or public.tiene_permiso('tesoreria.ver_documentos')
                   or c.requerimiento_id is null
                   or exists (select 1 from public.requerimientos_materiales r
                               where r.id = c.requerimiento_id and public.puede_ver_area_material(r.area_destino))))) p;$v$,
       $v$              -- El mismo alcance que la política de la tabla y el listado de OC
              -- (migración 20261203610000).
              and public.puede_ver_compra(c.requerimiento_id))) p;$v$),
      ('devoluciones_por_reponer()',
       $v$           where m.tipo = 'DEVOLUCION_PROVEEDOR' and m.se_repone) x$v$,
       $v$           where m.tipo = 'DEVOLUCION_PROVEEDOR' and m.se_repone
             -- La OC que la política le deja ver a quien consulta (migración
             -- 20261203610000); sin usuario, el sistema, todas.
             and (public.usuario_actual() is null or public.puede_ver_compra(c.requerimiento_id))) x$v$),
      ('compras_para_recojo()',
       $v$   where c.recojo in ('POR_RECOGER', 'EN_RECOJO', 'RECOGIDO')
      or (c.recojo = 'DEJADO' and c.dejado_en > now() - interval '7 days')
   order by case$v$,
       $v$   where (c.recojo in ('POR_RECOGER', 'EN_RECOJO', 'RECOGIDO')
      or (c.recojo = 'DEJADO' and c.dejado_en > now() - interval '7 days'))
     -- El conductor recoge todas; los demás, lo que les deja ver la política
     -- de la tabla (migración 20261203610000).
     and (public.es_admin() or public.tiene_permiso('compras.recojo') or public.puede_ver_compra(c.requerimiento_id))
   order by case$v$)
    ) as x(funcion, viejo, nuevo)
  loop
    v_def := replace(pg_get_functiondef(('public.' || v_c.funcion)::regprocedure), E'\r', '');
    if position(v_c.nuevo in v_def) > 0 then
      continue;  -- ya está
    end if;
    if position(v_c.viejo in v_def) = 0 then
      raise exception '% cambió desde que se escribió esta migración: no se encontró su filtro de antes. Revisarla antes de reemplazarla.', v_c.funcion;
    end if;
    execute replace(v_def, v_c.viejo, v_c.nuevo);
  end loop;
end $$;

-- Ninguna función de la base conserva el filtro viejo que dejaba todo a compras.crear.
do $$
declare
  v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosrc like '%tiene_permiso(''compras.crear'') or public.tiene_permiso(''tesoreria.ver_documentos'')%';
  if v is not null then
    raise exception 'Siguen dejando ver todas las OC a quien tiene compras.crear: %', v;
  end if;
end $$;
