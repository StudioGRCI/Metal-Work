-- =============================================================================
-- LA OC EN DÓLARES TOMA SU CAMBIO
-- =============================================================================
-- El monto en soles de una orden de compra (`monto_pen`) decide dos cosas: si la
-- compra de un requerimiento necesita la aprobación de Gerencia y qué «≈ S/» lee
-- quien la aprueba. Se calculaba al ponerle precio y nada más
-- (supervisión del 2026-12-23, punto 10). Fallaba por dos lados:
--
--   · Logística pasaba la compra de soles a dólares («Guardar pago») y el monto
--     en soles quedaba con la cifra de antes: S/ 4,000 pasaban a US$ 4,000, que
--     valen unos S/ 15,000, y seguían contando 4,000. Una que debía esperar a
--     Gerencia salía sin ella, y la que sí esperaba decía «≈ S/ 4,000».
--   · La emitida cuando no había ningún tipo de cambio registrado se quedaba sin
--     monto en soles para siempre, aunque después se registrara el de ese día.
--
-- Ahora:
--   1. Cambiar la moneda vuelve a mirar la compra igual que cambiar un precio:
--      `evaluar_aprobacion_compra`. Si en la otra moneda llega al monto, espera a
--      Gerencia. La que ya espera sigue esperando, aunque el monto baje.
--   2. Al registrar un tipo de cambio, cada OC en dólares sin monto en soles lo
--      toma con el de venta del día en que se pidió su aprobación (o se emitió),
--      o el último de los nueve anteriores: `cambio_del_dia`, como la orden de
--      servicio (20261126626000). Es solo la cifra: ninguna cambia de estado ni
--      sale un aviso. La ya aprobada toma también su monto aprobado; vacío, bajar
--      un precio la devolvía a Gerencia.
--   3. Si el cambio de un día se corrige (un 37.50 escrito por 3.75), las OC que
--      se calcularon con el valor equivocado se recalculan con el corregido.
--
--   4. La rechazada no cambia su pago ni su moneda. «Guardar pago» sale ahora
--      también en la que espera a Gerencia: si ella la rechazaba con Logística
--      mirando, guardar le cambiaba la moneda y decía «guardada para Tesorería».
--      La anulada ya la congela `fn_compra_anulada_congelada`.
--
-- No toca la rechazada ni la anulada, que son evidencia. Y la que se emitió con
-- un cambio viejo se queda con él, aunque después se registre el de su día: es la
-- regla escrita de la orden de servicio (20261126947000).
--
-- El tipo de cambio lo registran Contabilidad y Administración, y Administración
-- no puede tocar una OC de Logística (`fn_compra_de_administracion_es_de_su_rqa`).
-- Ese disparador deja pasar solo a estas dos funciones, por la marca de la
-- transacción que ya usan las de la OS. Nadie con sesión escribe directo en
-- `ordenes_compra_materiales`, así que la marca sola no abre nada.
--
-- Idempotente. Sirve con la aplicación publicada antes o después.

-- 1. La moneda ---------------------------------------------------------------------------------
create or replace function public.fn_compra_cambia_de_moneda()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.evaluar_aprobacion_compra(new.id);
  return null;
end;
$$;
comment on function public.fn_compra_cambia_de_moneda() is
  'La OC que cambia de moneda vuelve a calcular su monto en soles y a mirar si necesita aprobación, como la que cambia de precio.';
revoke all on function public.fn_compra_cambia_de_moneda() from public, anon, authenticated;

create or replace trigger trg_compra_cambia_de_moneda
  after update of moneda on public.ordenes_compra_materiales
  for each row
  when (old.moneda is distinct from new.moneda)
  execute function public.fn_compra_cambia_de_moneda();

-- La función de siempre, más la rechazada; con su candado, para que un
-- rechazo que entra a la vez se vea. Antes de reemplazarla se mira que sea la que el
-- repositorio conoce (la de antes o la de después de este cambio), para no pisar un
-- arreglo hecho a mano en la base.
do $$
declare
  huella text := (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
                   where p.oid = to_regprocedure('public.fijar_condicion_pago_compra(uuid, text, integer, text)'));
begin
  if huella is null then
    raise exception 'Falta la función fijar_condicion_pago_compra: esta base no tiene las migraciones anteriores.';
  end if;
  if huella not in ('6bd859bf11ba09287bf5c761f2c2fb11', 'd2988fd1b7d8440f8866f74d36dad73f') then
    raise exception 'La función fijar_condicion_pago_compra no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

create or replace function public.fijar_condicion_pago_compra(p_compra uuid, p_condicion text, p_dias integer, p_moneda text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_oc public.ordenes_compra_materiales%rowtype;
begin
  perform public.exigir_permiso('compras.crear');
  select * into v_oc from public.ordenes_compra_materiales where id = p_compra for update;
  if v_oc.area_id is not null and not public.es_compra_de_mi_area(p_compra) then
    raise exception 'La % es de %: su condición de pago y su moneda las fijó el área al emitirla. Si hay un error, que Gerencia la rechace o la anule.',
      public.nombre_de_oc(v_oc.numero, v_oc.referencia), (select a.nombre from public.areas a where a.id = v_oc.area_id)
      using errcode = 'insufficient_privilege';
  end if;
  if v_oc.aprobacion = 'RECHAZADA' then
    raise exception 'La % está rechazada: su pago y su moneda ya no cambian. Genera otra.', public.nombre_de_oc(v_oc.numero, v_oc.referencia)
      using errcode = 'check_violation';
  end if;
  if p_moneda not in ('PEN','USD') or not ((p_condicion='CONTADO' and p_dias=0) or
          (p_condicion='CREDITO' and p_dias between 1 and 365)) then
    raise exception 'Indica contado o crédito con plazo de 1 a 365 días.';
  end if;
  update public.ordenes_compra_materiales set condicion_pago=p_condicion,dias_credito=p_dias,moneda=p_moneda
   where id=p_compra and entregado_almacen_en is null
     and not exists (select 1 from public.adquisiciones a where a.orden_compra_id=p_compra)
   returning id into v_id;
  if v_id is null then raise exception 'La compra no existe o ya tiene entrega o comprobante.'; end if;
  return v_id;
end $$;

-- 2. Administración registra el cambio, y la base completa las OC de Logística -----------------
-- El mismo disparador de la 20261026160000, con su condición. No se exime «solo cambió
-- monto_pen»: es lo único que le impide a Administración ponerle precio a una OC ajena.
drop trigger if exists trg_compra_de_administracion_es_de_su_rqa on public.ordenes_compra_materiales;
create constraint trigger trg_compra_de_administracion_es_de_su_rqa
  after insert or update on public.ordenes_compra_materiales
  deferrable initially deferred
  for each row
  when (coalesce(current_setting('metalwork.completando_monto_pen', true), '') <> 'si')
  execute function public.fn_compra_de_administracion_es_de_su_rqa();

-- 3. Completar lo vacío ------------------------------------------------------------------------
create or replace function public.completar_monto_pen_de_compras()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_filas integer;
begin
  perform set_config('metalwork.completando_monto_pen', 'si', true);
  update public.ordenes_compra_materiales c
     set monto_pen = x.pen,
         monto_aprobado_pen = case when c.aprobacion = 'APROBADA' then coalesce(c.monto_aprobado_pen, x.pen) else c.monto_aprobado_pen end
    from (select o.id,
                 round(sum(d.cantidad * coalesce(d.precio_unitario, 0))
                       * public.cambio_del_dia(public.fecha_de_lima(coalesce(o.aprobacion_pedida_en, o.creado_en)), 'VENTA'), 2) as pen
            from public.ordenes_compra_materiales o
            join public.orden_compra_material_detalles d on d.orden_compra_id = o.id
           where o.monto_pen is null
             and o.moneda = 'USD'
             and o.aprobacion not in ('RECHAZADA', 'ANULADA')
           group by o.id) x
   where c.id = x.id
     and x.pen is not null
     -- La fila pudo cambiar mientras se esperaba su candado: Logística la pasó a soles, Gerencia la anuló.
     and c.monto_pen is null
     and c.moneda = 'USD'
     and c.aprobacion not in ('RECHAZADA', 'ANULADA');
  get diagnostics v_filas = row_count;
  perform set_config('metalwork.completando_monto_pen', '', true);
  return v_filas;
end;
$$;
comment on function public.completar_monto_pen_de_compras() is
  'Pone el monto en soles a las OC en dólares que no lo tenían, con el cambio de venta del día en que se pidió su aprobación o se emitieron (cambio_del_dia). Solo la cifra: no cambia la aprobación ni avisa.';
revoke all on function public.completar_monto_pen_de_compras() from public, anon, authenticated;

-- 4. El cambio de un día se corrigió -----------------------------------------------------------
create or replace function public.recalcular_monto_pen_de_compras(p_fecha date, p_venta_vieja numeric, p_venta_nueva numeric)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_filas integer;
  v_unico boolean;
begin
  if p_venta_vieja is null or p_venta_nueva is null or p_venta_vieja = p_venta_nueva then
    return 0;
  end if;
  -- La OC toma el último cambio registrado al evaluarse, sin tope de días, y lo que se
  -- guarda es la cifra, no de qué día salió. Si ningún otro día tiene ese valor, salió de
  -- este; si lo tiene otro, solo la que por su fecha le toca a este.
  v_unico := not exists (select 1 from public.tipos_de_cambio t where t.fecha <> p_fecha and t.venta = p_venta_vieja);
  perform set_config('metalwork.completando_monto_pen', 'si', true);
  update public.ordenes_compra_materiales c
     set monto_pen = round(x.total * p_venta_nueva, 2),
         monto_aprobado_pen = case when c.monto_aprobado_pen = c.monto_pen then round(x.total * p_venta_nueva, 2) else c.monto_aprobado_pen end
    from (select o.id,
                 public.fecha_de_lima(coalesce(o.aprobacion_pedida_en, o.creado_en)) as dia,
                 sum(d.cantidad * coalesce(d.precio_unitario, 0)) as total
            from public.ordenes_compra_materiales o
            join public.orden_compra_material_detalles d on d.orden_compra_id = o.id
           where o.monto_pen is not null
             and o.moneda = 'USD'
             and o.aprobacion not in ('RECHAZADA', 'ANULADA')
           group by o.id) x
   where c.id = x.id
     and x.total > 0
     and c.moneda = 'USD'
     and c.aprobacion not in ('RECHAZADA', 'ANULADA')
     and c.monto_pen = round(x.total * p_venta_vieja, 2)
     and (v_unico or (x.dia >= p_fecha and public.tipo_cambio_venta(x.dia) = p_venta_nueva));
  get diagnostics v_filas = row_count;
  perform set_config('metalwork.completando_monto_pen', '', true);
  return v_filas;
end;
$$;
comment on function public.recalcular_monto_pen_de_compras(date, numeric, numeric) is
  'Corregido el cambio de venta de un día, recalcula el monto en soles de las OC en dólares que se calcularon con el valor viejo. Solo la cifra: no toca la rechazada ni la anulada, no cambia la aprobación ni avisa.';
revoke all on function public.recalcular_monto_pen_de_compras(date, numeric, numeric) from public, anon, authenticated;

-- 5. Los disparadores del tipo de cambio ---------------------------------------------------------
create or replace function public.fn_tipo_de_cambio_completa_compras()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_level = 'ROW' then
    perform public.recalcular_monto_pen_de_compras(new.fecha, old.venta, new.venta);
  else
    perform public.completar_monto_pen_de_compras();
  end if;
  return null;
end;
$$;
comment on function public.fn_tipo_de_cambio_completa_compras() is
  'Al registrar un tipo de cambio completa el monto en soles de las OC que no lo tenían; al corregir la venta de un día, recalcula las que la usaron.';
revoke all on function public.fn_tipo_de_cambio_completa_compras() from public, anon, authenticated;

create or replace trigger trg_tipo_de_cambio_completa_compras
  after insert or update of fecha, venta on public.tipos_de_cambio
  for each statement
  execute function public.fn_tipo_de_cambio_completa_compras();

create or replace trigger trg_tipo_de_cambio_recalcula_compras
  after update of venta on public.tipos_de_cambio
  for each row
  when (old.venta is distinct from new.venta and old.fecha = new.fecha)
  execute function public.fn_tipo_de_cambio_completa_compras();

-- 6. Las de antes ------------------------------------------------------------------------------
-- Al final: un UPDATE antes de los disparadores deja eventos pendientes y Postgres no deja
-- alterar la tabla. En producción, al 2026-12-23, no hay ninguna de las dos clases.
select public.completar_monto_pen_de_compras();

-- La que cambió de moneda antes de esto: en dólares con la cifra de sus soles, o en soles
-- con la que tenía en dólares. Se mira otra vez como si la moneda cambiara hoy, y solo
-- donde hoy se puede cambiar: si llega al monto, espera a Gerencia y le sale el aviso. La
-- aprobada no: su moneda no cambia. Ni la que ya se pagó o tiene su factura, sola o
-- repartida con otras: detener lo que ya salió de la caja no arregla nada.
do $$
declare
  v_compra uuid;
begin
  for v_compra in
    select c.id
      from public.ordenes_compra_materiales c
      join lateral (select round(sum(d.cantidad * coalesce(d.precio_unitario, 0)), 2) as total
                      from public.orden_compra_material_detalles d where d.orden_compra_id = c.id) l on l.total > 0
     where c.aprobacion in ('NO_REQUERIDA', 'POR_APROBAR')
       and case c.moneda when 'USD' then c.monto_pen = l.total else c.monto_pen <> l.total end
       and c.entregado_almacen_en is null
       and not exists (select 1 from public.adquisiciones a where a.orden_compra_id = c.id)
       and not exists (select 1 from public.adquisiciones_ordenes_compra a where a.orden_compra_id = c.id and a.quitada_en is null)
       and not exists (select 1 from public.documentos_compra_material f
                        where f.orden_compra_id = c.id and f.monto_de_la_parte is not null and f.anulado_en is null)
       and not exists (select 1 from public.pagos_orden_compra g where g.orden_compra_id = c.id and g.anulado_en is null)
  loop
    perform public.evaluar_aprobacion_compra(v_compra);
  end loop;
end;
$$;
