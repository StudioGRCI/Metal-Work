-- El código interno que ya lleva trabajo no se cambia (supervisión del
-- 23/12/2026, punto 03; decisión 5, con su recomendación).
--
-- «Editar OT» deja corregir el código interno de la unidad: a mano salían «04»
-- con cero en vez de «O4», o el correlativo mal escrito. Pero el cambio solo toca
-- la unidad. Los requerimientos, las compras, las horas, las etapas, los planos,
-- los reportes y las facturas guardan el código escrito, y se quedaban con el de
-- antes: la unidad seguía con un código nuevo vacío, con su precio y sin su
-- costo, y todo lo hecho quedaba en un código que ya no era de ninguna unidad.
-- La pantalla decía «OT actualizada» y nada lo avisaba.
--
-- Mover todo al código nuevo no es una corrección: son documentos numerados,
-- facturas y movimientos de caja que no se corrigen a propósito. Así que:
--   * el código que nadie usó todavía se corrige como siempre, y la unidad que no
--     tenía código recibe el suyo como siempre;
--   * el que ya lleva algo vigente no se cambia ni se quita, y el rechazo dice qué
--     tiene. Vale para todos los caminos («Editar OT», la API de Ventas y Diseño, y
--     el administrador): va en un disparador de la unidad;
--   * lo anulado, lo quitado, lo rechazado y la salida que volvió entera no
--     cuentan: ya no son del costo ni del avance de la unidad, y se quedan con el
--     código con que nacieron, como evidencia.
--
-- Una migración que algún día renombre un código pasa primero lo que cuelga de él
-- y al final cambia la unidad: entonces el de antes ya no lleva nada y entra.
--
-- Lo que no cubre: quien registra algo con el código de antes en el mismo
-- instante en que se corrige. El rechazo mira lo que ya está guardado.
-- Idempotente: funciones y disparador se vuelven a crear.

-- 1. Qué lleva un código -------------------------------------------------------------
-- «5 requerimientos, 2 órdenes de compra y 3 etapas», o vacío si no lleva nada
-- vigente. Lee por encima del RLS: Diseño, Ventas y Administración no ven todas
-- estas tablas, y la regla vale igual; por eso solo cuenta, y no la llama la gente.
-- El check 630 falla si una tabla nueva guarda un código interno y no se decide
-- aquí si cuenta.
create or replace function public.lo_que_lleva_el_codigo(p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  v_partes text[];
begin
  -- PLANTA, OFICINA y TODOS LOS ACTIVOS no son de una unidad: lo que llevan no es suyo.
  if v_codigo is null or v_codigo in ('PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS') then
    return null;
  end if;

  select array_agg(rtrim(to_char(x.n, 'FM999G999G990.99'), '.') || ' ' || case when x.n = 1 then x.uno else x.varios end order by x.orden)
    into v_partes
    from (
      select 1 as orden, 'requerimiento' as uno, 'requerimientos' as varios,
             (select count(*) from public.requerimientos r
               where public.normalizar_codigo_interno(r.codigo_interno) = v_codigo and r.estado <> 'ANULADO')::numeric as n
      union all
      select 2, 'orden de compra', 'órdenes de compra',
             (select count(*) from public.ordenes_compra_materiales c
               where public.normalizar_codigo_interno(c.codigo_interno) = v_codigo and c.aprobacion not in ('RECHAZADA', 'ANULADA'))
      union all
      select 3, 'orden de servicio', 'órdenes de servicio',
             (select count(*) from public.ordenes_servicio s
               where public.normalizar_codigo_interno(s.codigo_interno) = v_codigo and s.estado <> 'ANULADA' and s.aprobacion <> 'RECHAZADA')
      union all
      select 4, 'subcontrato', 'subcontratos',
             (select count(*) from public.subcontratos s
               where public.normalizar_codigo_interno(s.codigo_interno) = v_codigo and s.estado <> 'ANULADO')
      union all
      -- La salida que solo dice su destino en palabras toma de ahí el código (como en el costeo).
      select 5, 'salida del almacén', 'salidas del almacén',
             (select count(*) from public.movimientos_materiales m
               where m.tipo in ('SALIDA', 'DESPACHO')
                 and public.normalizar_codigo_interno(coalesce(m.codigo_interno, case when m.unidad_id is null then m.codigo_unidad end)) = v_codigo
                 and m.cantidad > coalesce((select sum(d.cantidad) from public.movimientos_materiales d where d.devolucion_de = m.id), 0))
      union all
      select 6, 'préstamo entre códigos', 'préstamos entre códigos',
             (select count(*) from public.prestamos_entre_codigos p
               where p.estado <> 'ANULADO'
                 and v_codigo in (public.normalizar_codigo_interno(p.codigo_dueno), public.normalizar_codigo_interno(p.codigo_destino)))
      union all
      select 7, 'reporte diario', 'reportes diarios',
             (select count(*) from public.reportes_diarios r
               where public.normalizar_codigo_interno(r.codigo_interno) = v_codigo and r.anulado_en is null)
      union all
      select 8, 'hora de personal', 'horas de personal',
             (select coalesce(sum(t.horas), 0) from public.tareos t
               where public.normalizar_codigo_interno(t.codigo_interno) = v_codigo and t.anulado_en is null)
      union all
      select 9, 'etapa', 'etapas',
             (select count(*) from public.codigo_etapas e
               where public.normalizar_codigo_interno(e.codigo_interno) = v_codigo and e.quitada_en is null)
      union all
      select 10, 'plano', 'planos',
             (select count(*) from public.codigo_planos p
               where public.normalizar_codigo_interno(p.codigo_interno) = v_codigo and p.anulado_en is null)
      union all
      select 11, 'archivo DXF', 'archivos DXF',
             (select count(*) from public.codigo_dxf d
               where public.normalizar_codigo_interno(d.codigo_interno) = v_codigo and d.quitado_en is null)
      union all
      select 12, 'material de Diseño', 'materiales de Diseño',
             (select count(*) from public.codigo_materiales m
               where public.normalizar_codigo_interno(m.codigo_interno) = v_codigo and m.quitado_en is null)
      union all
      select 13, 'inspección de Calidad', 'inspecciones de Calidad',
             (select count(*) from public.calidad_inspecciones i
               where public.normalizar_codigo_interno(i.codigo_interno) = v_codigo and i.anulado_en is null)
      union all
      select 14, 'ingreso de vehículo', 'ingresos de vehículo',
             (select count(*) from public.registro_vehiculos v
               where public.normalizar_codigo_interno(v.codigo_interno) = v_codigo and v.anulado_en is null)
      union all
      -- La factura de varias unidades lleva el código de cada una en su reparto.
      select 15, 'factura de venta', 'facturas de venta',
             (select count(*) from public.facturas_venta f
               where f.anulada_en is null
                 and (public.normalizar_codigo_interno(f.codigo_interno) = v_codigo
                      or exists (select 1 from public.facturas_venta_unidades u
                                  where u.factura_id = f.id and public.normalizar_codigo_interno(u.codigo_interno) = v_codigo)))
      union all
      select 16, 'movimiento de caja', 'movimientos de caja',
             (select count(*) from public.movimientos_caja m
               where public.normalizar_codigo_interno(m.codigo_interno) = v_codigo and m.anulado_en is null)
      union all
      select 17, 'observación de personal', 'observaciones de personal',
             (select count(*) from public.observaciones_personal o
               where public.normalizar_codigo_interno(o.codigo_interno) = v_codigo and o.anulado_en is null)
      -- No cuentan, y no se quedan huérfanos de nada:
      --   codigo_actividades: el nombre de un trabajo del reporte diario; vive de su
      --     reporte, su plano o su etapa, que ya cuentan.
      --   codigo_interno_cierres: el costeo cerrado tiene su propio candado
      --     (fn_unidad_con_costo_cerrado); el reabierto ya no traba.
      --   tiempos_entrega_avisos: lo que el sistema anotó al avisar; se vuelve a mirar solo.
      --   pendientes_entre_areas: el rótulo del documento que espera, que ya cuenta.
    ) x
   where x.n > 0;

  if v_partes is null then
    return null;
  end if;
  if cardinality(v_partes) = 1 then
    return v_partes[1];
  end if;
  return array_to_string(v_partes[1:cardinality(v_partes) - 1], ', ') || ' y ' || v_partes[cardinality(v_partes)];
end;
$$;
comment on function public.lo_que_lleva_el_codigo(text) is
  'Qué tiene registrado y vigente un código interno, en palabras («5 requerimientos y 3 etapas»), o null si nada. Interna: la usan el disparador de la unidad y traba_del_cambio_de_codigo. Migración 20270103100000.';
revoke all on function public.lo_que_lleva_el_codigo(text) from public, anon, authenticated;

-- El rechazo, con las mismas palabras en la base y en la ventana.
create or replace function public.traba_del_codigo(p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_lleva constant text := public.lo_que_lleva_el_codigo(p_codigo);
begin
  if v_lleva is null then
    return null;
  end if;
  -- La regla primero y la lista al final, que puede ser larga.
  return format('El código %s ya no se cambia: lo registrado se quedaría en él y la unidad empezaría de cero con el nuevo. Ya tiene %s.',
                public.normalizar_codigo_interno(p_codigo), v_lleva);
end;
$$;
comment on function public.traba_del_codigo(text) is
  'Por qué un código interno ya no se cambia, o null si se puede. Interna. Migración 20270103100000.';
revoke all on function public.traba_del_codigo(text) from public, anon, authenticated;

-- 2. La unidad no suelta un código con trabajo ---------------------------------------
-- El mismo código con otras mayúsculas o espacios no es otro código: todas las
-- lecturas lo normalizan igual. Con otro separador sí lo es.
create or replace function public.fn_unidad_con_trabajo_conserva_su_codigo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_antes constant text := public.normalizar_codigo_interno(old.codigo_interno);
  v_traba text;
begin
  if v_antes is null or v_antes is not distinct from public.normalizar_codigo_interno(new.codigo_interno) then
    return new;
  end if;
  v_traba := public.traba_del_codigo(v_antes);
  if v_traba is not null then
    raise exception '%', v_traba using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_unidad_con_trabajo_conserva_su_codigo() is
  'La unidad no cambia ni pierde su código interno si ese código ya lleva algo vigente: se quedaría en el código de antes. Migración 20270103100000.';
revoke all on function public.fn_unidad_con_trabajo_conserva_su_codigo() from public, anon, authenticated;

create or replace trigger trg_unidad_con_trabajo_conserva_su_codigo
  before update on public.unidades
  for each row execute function public.fn_unidad_con_trabajo_conserva_su_codigo();

-- 3. «Editar OT» lo dice al abrirse --------------------------------------------------
-- Con el mismo permiso que el cambio. La OT que no ve, no la cuenta.
create or replace function public.traba_del_cambio_de_codigo(p_orden uuid)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_codigo text;
begin
  perform public.exigir_permiso('ordenes.editar');
  if not public.puede_ver_orden(p_orden) then
    return null;
  end if;
  select u.codigo_interno into v_codigo
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
   where o.id = p_orden;
  return public.traba_del_codigo(v_codigo);
end;
$$;
comment on function public.traba_del_cambio_de_codigo(uuid) is
  'Lo que traba corregir el código interno de la unidad de esta OT, con las palabras del rechazo, o null si se puede corregir. Pide ordenes.editar. Migración 20270103100000.';
revoke all on function public.traba_del_cambio_de_codigo(uuid) from public, anon;
grant execute on function public.traba_del_cambio_de_codigo(uuid) to authenticated;
