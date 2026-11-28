-- El costo cerrado por la OT no pasa después a un código interno.
--
-- El costo de una OT se cierra por la OT (`cerrar_costo_ot`) o por su código
-- interno (`cerrar_costeo_codigo`), nunca por los dos: desde la 20261128150000
-- la base rechaza cerrar por la OT la que se costea por su código. Pero quedaba
-- el otro sentido. Una OT sin código, cerrada por la OT, se volvía «por código»
-- si después alguien le ponía código interno a su unidad, la pasaba a otra
-- unidad con código o la cambiaba a mantenimiento o garantía (que van por el
-- código de su OT). Entonces el costeo del código sumaba también lo de esa OT
-- y su costo podía cerrarse otra vez en Códigos internos. Lo encontró la
-- auditoría del PR #311, reproducido en el banco con Diseño poniéndole código a
-- la unidad de una OT ya cerrada (el UPDATE afectó 1 fila). DKS pidió cerrarlo
-- el 2026-11-28.
--
-- Las puertas que pueden pasar una OT ya cerrada al lado del código son dos, y
-- cada una lleva su disparador, sin lista de columnas: cambiar el código de la
-- unidad, y cambiar el tipo de trabajo o la unidad de la OT. La tercera,
-- cerrar por la OT una que va por código, ya la cierra `cerrar_costo_ot`. Una
-- fabricación nueva de un vehículo que ya vino a reparación no choca: la OT que
-- carga Administración con su código nace con su propia unidad
-- (`cargar_codigo_y_ot_de_cotizacion`), no le cambia el código a la de antes.
--
-- La regla es la misma de `cerrar_costo_ot` y de la aplicación
-- (`codigoDeCosteoDeLaOt`): mantenimiento y garantía por el código de su OT, las
-- demás por el de su unidad; sin código o con PLANTA, por la OT. Los
-- disparadores son `security definer` porque quien cambia la unidad (Diseño,
-- Ventas) no lee `ot_cierres_costo`, y sin eso la guarda no vería el cierre.
--
-- No cambia datos: en producción no hay ningún cierre de costo de OT (0 filas
-- en ot_cierres_costo al 2026-11-28). Solo crea dos funciones y dos disparadores.

create or replace function public.ot_se_costea_por_codigo(p_tipo_trabajo text, p_numero text, p_codigo_unidad text)
returns boolean
language sql
immutable
set search_path to 'public'
as $$
  select coalesce(
    (case when p_tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') then public.codigo_de_la_ot(p_numero)
          else public.normalizar_codigo_interno(p_codigo_unidad) end) <> 'PLANTA',
    false);
$$;
comment on function public.ot_se_costea_por_codigo(text, text, text) is
  'Si una OT se costea por un código interno (y su costo se cierra en Códigos internos) o por la OT: mantenimiento y garantía por el código de su OT, las demás por el de su unidad; sin código o con PLANTA, por la OT. La regla de cerrar_costo_ot y de codigoDeCosteoDeLaOt. Migración 20261128160000.';
revoke all on function public.ot_se_costea_por_codigo(text, text, text) from public, anon, authenticated;

-- La unidad: su código no cambia a uno de verdad si una de sus OT ya tiene el
-- costo cerrado por la OT.
create or replace function public.fn_unidad_con_costo_cerrado_por_la_ot()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_numero text;
begin
  if new.codigo_interno is not distinct from old.codigo_interno then
    return new;
  end if;
  -- `cerrar_costo_ot` bloquea su OT antes de cerrarla: bloquear aquí las OT de
  -- la unidad hace que un cierre a medio guardar se espere y se vea abajo.
  perform 1 from public.ordenes_trabajo o where o.unidad_id = new.id for update;
  select o.numero into v_numero
    from public.ordenes_trabajo o
    join public.ot_cierres_costo c on c.orden_id = o.id
   where o.unidad_id = new.id
     and public.ot_se_costea_por_codigo(o.tipo_trabajo::text, o.numero, new.codigo_interno)
   order by o.numero
   limit 1;
  if v_numero is not null then
    raise exception 'La OT % de esta unidad ya tiene el costo cerrado sin código interno: la unidad no puede tomar el código %.', v_numero, public.normalizar_codigo_interno(new.codigo_interno)
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_unidad_con_costo_cerrado_por_la_ot() is
  'La unidad no toma un código interno si una de sus OT ya tiene el costo cerrado por la OT: ese costo se cerraría otra vez en el código. Migración 20261128160000.';
revoke all on function public.fn_unidad_con_costo_cerrado_por_la_ot() from public, anon, authenticated;

create or replace trigger trg_unidades_costo_cerrado_por_la_ot
  before update on public.unidades
  for each row execute function public.fn_unidad_con_costo_cerrado_por_la_ot();

-- La OT: con el costo cerrado por la OT, no cambia a un tipo de trabajo ni a
-- una unidad que la harían costearse por un código.
create or replace function public.fn_ot_con_costo_cerrado_por_la_ot()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.tipo_trabajo is not distinct from old.tipo_trabajo
     and new.unidad_id is not distinct from old.unidad_id
     and new.numero is not distinct from old.numero then
    return new;
  end if;
  if exists (select 1 from public.ot_cierres_costo c where c.orden_id = new.id)
     and public.ot_se_costea_por_codigo(new.tipo_trabajo::text, new.numero,
           (select u.codigo_interno from public.unidades u where u.id = new.unidad_id)) then
    raise exception 'La OT % ya tiene el costo cerrado sin código interno: no puede pasar a un tipo de trabajo ni a una unidad que se costean por código.', new.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_ot_con_costo_cerrado_por_la_ot() is
  'La OT con el costo cerrado por la OT no pasa a un tipo de trabajo ni a una unidad que se costean por código interno: ese costo se cerraría otra vez en el código. Migración 20261128160000.';
revoke all on function public.fn_ot_con_costo_cerrado_por_la_ot() from public, anon, authenticated;

create or replace trigger trg_ordenes_trabajo_costo_cerrado_por_la_ot
  before update on public.ordenes_trabajo
  for each row execute function public.fn_ot_con_costo_cerrado_por_la_ot();
