-- =============================================================================
-- CON EL COSTEO DEL CÓDIGO CERRADO, EL PRESUPUESTO DE SU OT NO SE CAMBIA
-- (supervisión del 23/12/2026, punto 02: lo encontró la auditoría del PR 445)
-- -----------------------------------------------------------------------------
-- Gerencia cierra el costeo de un código al entregar la unidad: el costo y el
-- margen de ese día quedan congelados. El presupuesto que Gerencia o
-- Administración fijan a mano en la OT manda sobre el del código, y la pantalla
-- del expediente esconde ese formulario con el costeo cerrado. Pero solo la
-- pantalla: con el expediente abierto desde antes del cierre, el presupuesto se
-- guardaba igual, y el código ya cerrado pasaba de «En rango» a «Se pasó» (o al
-- revés) sin que nadie lo hubiera reabierto.
--
-- Desde aquí lo rechaza la base, al fijarlo y al devolverlo al de la cotización:
-- con el costeo cerrado se reabre primero, con su motivo, y al reabrirlo se deja
-- cambiar otra vez. El código que se mira es el del costeo de esa OT
-- (`codigo_de_costeo_de_la_ot`): el de una garantía o un mantenimiento es el de
-- su número, así que el cierre de la unidad fabricada no lo traba.
--
-- La OT que se costea por la OT y no por un código sigue como estaba: su cierre
-- no se reabre, y trabar ahí el presupuesto no dejaría corregirlo nunca.
--
-- El que se envía en el mismo instante en que Gerencia cierra puede entrar: queda
-- como si se hubiera fijado justo antes, y el cierre congela igual, porque no
-- guarda el presupuesto.
--
-- No cambia datos ni permisos: `create or replace` conserva los que tiene. Antes
-- de reemplazar la función se compara su texto con el que conoce el repositorio.
-- =============================================================================

do $guarda$
declare
  v_huella text;
begin
  if to_regprocedure('public.codigo_de_costeo_de_la_ot(text,text,text)') is null then
    raise exception 'Falta codigo_de_costeo_de_la_ot: esta base no tiene las migraciones anteriores.';
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_huella
    from pg_proc p where p.oid = to_regprocedure('public.fijar_presupuesto_ot(uuid,numeric,text)');
  if v_huella is null then
    raise exception 'Falta fijar_presupuesto_ot: esta base no tiene las migraciones anteriores.';
  end if;
  -- La de antes (20261023140000) o la que deja esta migración, si se vuelve a correr.
  if v_huella not in ('08a4e6794b9d8a79299352e21d62e10d', '192d33820868855db081ebacbfc3201e') then
    raise exception 'fijar_presupuesto_ot no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.', v_huella;
  end if;
end $guarda$;

create or replace function public.fijar_presupuesto_ot(p_orden uuid, p_monto numeric, p_motivo text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_estado text;
  v_numero text;
  v_tipo text;
  v_unidad uuid;
  v_codigo_unidad text;
  v_codigo text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not (public.es_admin()
          or ((public.tiene_permiso('cotizaciones.revisar') or public.tiene_permiso('ordenes.editar'))
              and public.tiene_permiso('costos.ver')
              and public.tiene_permiso('cotizaciones.ver_pdf_comercial'))) then
    raise exception 'No tienes permiso para fijar el presupuesto de una OT.'
      using errcode = 'insufficient_privilege';
  end if;
  if not public.puede_ver_orden(p_orden) then
    raise exception 'No tienes acceso a esta OT.' using errcode = 'insufficient_privilege';
  end if;

  select o.estado::text, o.numero, o.tipo_trabajo::text, o.unidad_id
    into v_estado, v_numero, v_tipo, v_unidad
    from public.ordenes_trabajo o where o.id = p_orden for update;
  if not found then
    raise exception 'La OT no existe.';
  end if;
  if v_estado = 'ANULADA' then
    raise exception 'La OT % está anulada: ya no lleva presupuesto.', v_numero;
  end if;
  -- Con el costeo del código cerrado, lo suyo quedó como está: también su presupuesto. Después de la
  -- OT, la unidad bloqueada, como en cerrar_costo_ot: un cambio de código a la vez se espera y se ve.
  select u.codigo_interno into v_codigo_unidad from public.unidades u where u.id = v_unidad for share;
  v_codigo := public.codigo_de_costeo_de_la_ot(v_tipo, v_numero, v_codigo_unidad);
  if v_codigo is not null
     and exists (select 1 from public.codigo_interno_cierres k where k.codigo = v_codigo and k.reabierto_en is null) then
    raise exception 'El costeo del código % ya está cerrado: el presupuesto de la OT % no se cambia mientras siga cerrado. Recarga la pantalla para ver el cierre; para corregirlo, Gerencia reabre el costeo en Códigos internos.', v_codigo, v_numero
      using errcode = 'check_violation';
  end if;
  if p_monto is not null and p_monto <= 0 then
    raise exception 'El presupuesto tiene que ser mayor que cero.';
  end if;
  if p_monto is null and v_motivo = '' then
    v_motivo := 'Vuelve al presupuesto de la cotización';
  end if;
  if length(v_motivo) < 5 then
    raise exception 'Escribe por qué la OT % lleva este presupuesto.', v_numero;
  end if;
  if length(v_motivo) > 500 then
    raise exception 'El motivo del presupuesto no puede pasar de 500 letras.';
  end if;

  insert into public.ot_presupuestos (orden_id, monto_pen, motivo, fijado_por, fijado_en)
  values (p_orden, round(p_monto, 2), v_motivo, public.usuario_actual(), now())
  on conflict (orden_id) do update
    set monto_pen = excluded.monto_pen,
        motivo = excluded.motivo,
        fijado_por = excluded.fijado_por,
        fijado_en = excluded.fijado_en;
end;
$$;

comment on function public.fijar_presupuesto_ot(uuid, numeric, text) is
  'Fija a mano lo que se puede gastar en una OT, o la devuelve al presupuesto de la cotización (monto vacío). No se cambia mientras el costeo del código de la OT esté cerrado (20270121100000).';
