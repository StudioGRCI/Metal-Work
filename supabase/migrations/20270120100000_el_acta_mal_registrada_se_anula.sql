-- =============================================================================
-- EL ACTA MAL REGISTRADA SE ANULA
-- (punto 01 de la supervisión del código y de la base, pedida por StudioGRCI el
-- 2026-12-23; hallazgo «orde5», que ya estaba anotado como pendiente en el PR 394)
-- -----------------------------------------------------------------------------
-- El acta de conformidad es un documento numerado: no se borra ni se corrige. Y
-- tampoco se podía anular. Si Administración la registraba en la OT de al lado, o
-- ponía 1 mes de garantía en vez de 12, no había salida para nadie, ni para el
-- administrador: la OT quedaba «Entregada» para siempre, la garantía vencía en la
-- fecha equivocada y registrar la correcta chocaba con la primera.
--
-- StudioGRCI aceptó el mismo día la recomendación del informe: la anula
-- Administración, que es quien la registra (`ordenes.entregar`), con su motivo y
-- aviso a Gerencia, mientras la OT no esté facturada. El acta mala conserva su
-- número y queda congelada como evidencia; se registra otra. Entonces:
--
-- * Cada OT tiene una sola acta vigente, y las anuladas que haya tenido.
-- * Al anularla se dice dónde está la unidad, porque de eso depende la OT:
--     - Si su vehículo figura en el registro de ingreso y salida, lo dice él.
--     - Si no figura (la unidad que se fabricó en la planta y nunca entró por la
--       puerta), lo dice quien anula: ya se entregó, o sigue aquí.
--   Con la unidad ya entregada la OT sigue «Entregada», a la espera del acta
--   correcta, que nace con la fecha de esa entrega y con el aviso a portería y la
--   constancia de salida que ya estaban hechos: la unidad salió una sola vez. Si la
--   constancia también estaba mal (nombra a quien no la retiró), quien anula lo dice
--   y se registra otra. Con la unidad en la planta, la OT vuelve a «Terminada» por
--   el mismo camino por el que había terminado: la que se cerró a mano no la
--   arrastra el avance.
-- * La garantía y el mantenimiento, que solo cambian de estado (regla 7 quitada),
--   siguen sin pedir el acta: anularla no le deja a nadie un pendiente.
-- * Todo lo que mira si la OT tiene acta mira la vigente: facturar, el costeo, el
--   recorrido del código, enganchar a la cotización, los avisos, las fechas clave.
--
-- Las funciones que solo suman «y no está anulada» se corrigen sobre la que hay en
-- la base, por el trozo exacto que cambia: si alguien la corrigió a mano y el trozo
-- ya no está, se detiene con el nombre de la función en vez de pisarla.
--
-- Al aplicarla no se mueve nada: en producción no hay actas (mirado el 2026-12-23).
-- Nadie gana ni pierde un permiso. Idempotente. La pantalla lee las columnas
-- nuevas: esta migración se aplica antes de publicar el código. Check 613.
--
-- En producción va después de tres: la 20270101100000 (PR 435) y la 20270115500000
-- (PR 424), que traen funciones que aquí se corrigen, y la 20270102100000 (PR 425),
-- que comprueba antes de escribir el texto de dos de ellas y se detendría si esta
-- entrara primero. Por eso su número es el más alto y no el del punto 01.
-- =============================================================================

-- 0. El orden, donde se lleva la cuenta de lo aplicado (en las bases de prueba no hay historial) ------
do $$
declare
  v_faltan text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    select string_agg(x.version || ' (PR ' || x.pr || ')', ', ' order by x.version) into v_faltan
      from (values ('20270101100000', 435), ('20270102100000', 425), ('20270115500000', 424)) x(version, pr)
     where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = x.version);
    if v_faltan is not null then
      raise exception 'Antes de esta migración se aplican: %.', v_faltan;
    end if;
  end if;
end $$;

-- 1. El acta anulada: motivo, quién, cuándo y dónde estaba la unidad ----------------------------------

alter table public.ot_entregas
  add column if not exists anulada_en timestamptz,
  add column if not exists anulada_por uuid references public.usuarios(id),
  add column if not exists motivo_anulacion text,
  add column if not exists unidad_ya_entregada boolean,
  add column if not exists lo_dijo_su_vehiculo boolean,
  add column if not exists constancia_tambien_mal boolean,
  add column if not exists ot_venia_de text;

comment on column public.ot_entregas.anulada_en is
  'Cuándo se anuló el acta. Vacío: es la vigente de su OT. Anulada no se cambia más: queda como evidencia con su número.';
comment on column public.ot_entregas.anulada_por is 'Quién anuló el acta (anular_acta_de_conformidad).';
comment on column public.ot_entregas.motivo_anulacion is 'Por qué se anuló, de 10 a 500 caracteres, con las palabras de quien la anuló.';
comment on column public.ot_entregas.unidad_ya_entregada is
  'Al anular el acta, si la unidad ya se había entregado: lo dice la salida de su vehículo y, si no hay ninguno registrado, quien anula. Con «sí» la OT sigue «Entregada» y el acta correcta conserva la fecha, el aviso a portería y la constancia.';
comment on column public.ot_entregas.lo_dijo_su_vehiculo is
  'Al anular el acta, quién dijo dónde estaba la unidad: el registro de su vehículo (sí) o quien anula (no). Lo que dijo un registro que después se anula ya no vale.';
comment on column public.ot_entregas.constancia_tambien_mal is
  'Al anular el acta, si su constancia de salida también estaba mal: el acta correcta no la copia y se registra otra. Vacío: el acta no tenía constancia, o no hizo falta decirlo.';
comment on column public.ot_entregas.ot_venia_de is
  'De dónde salía el «Terminada» de la OT (ordenes_trabajo.estado_segun) cuando se registró el acta: es a lo que vuelve si el acta se anula. Lo anota la base.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_entrega_anulacion_completa'
                                               and conrelid = 'public.ot_entregas'::regclass) then
    alter table public.ot_entregas add constraint ck_entrega_anulacion_completa check (
      (anulada_en is null and anulada_por is null and motivo_anulacion is null and unidad_ya_entregada is null
       and lo_dijo_su_vehiculo is null and constancia_tambien_mal is null)
      or (anulada_en is not null and motivo_anulacion is not null and unidad_ya_entregada is not null and lo_dijo_su_vehiculo is not null
          and char_length(btrim(motivo_anulacion)) between 10 and 500));
  end if;
end $$;

-- Una sola acta vigente por OT. El índice lleva el nombre de la regla de antes: la
-- acción que registra el acta reconoce el choque por ese nombre.
alter table public.ot_entregas drop constraint if exists uq_ot_entregas_orden;
create unique index if not exists uq_ot_entregas_orden on public.ot_entregas (orden_id) where anulada_en is null;

-- Anulada, queda como evidencia. Y al anularla no se le cambia nada más.
create or replace function public.fn_acta_anulada_es_evidencia()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  -- `garantia_vence` la calcula la base después de este disparador: aquí llega vacía.
  v_del_sistema     constant text[] := array['actualizado_en', 'garantia_vence'];
  v_de_la_anulacion constant text[] := v_del_sistema || array['anulada_en', 'anulada_por', 'motivo_anulacion', 'unidad_ya_entregada',
                                                               'lo_dijo_su_vehiculo', 'constancia_tambien_mal'];
begin
  if old.anulada_en is not null and to_jsonb(new) - v_del_sistema is distinct from to_jsonb(old) - v_del_sistema then
    raise exception 'El acta % está anulada: queda como evidencia y no se cambia.', old.numero using errcode = 'check_violation';
  end if;
  if old.anulada_en is null and new.anulada_en is not null
     and to_jsonb(new) - v_de_la_anulacion is distinct from to_jsonb(old) - v_de_la_anulacion then
    raise exception 'Al anular el acta % no se cambia lo que dice.', old.numero using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_acta_anulada_es_evidencia() from public, anon, authenticated;

create or replace trigger trg_acta_anulada_es_evidencia
  before update on public.ot_entregas
  for each row execute function public.fn_acta_anulada_es_evidencia();

-- 2. El acta que reemplaza a una anulada ------------------------------------------------------------

-- Si el vehículo entró después de registrar el acta, lo que se hizo con ella (el aviso
-- a portería, la constancia) no es de la salida de ese vehículo: no pasa a otra.
create or replace function public.ot_acta_anterior_a_su_vehiculo(p_orden uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if p_orden is null or not public.puede_ver_orden(p_orden) then
    return null;
  end if;
  return exists (
    select 1 from public.registro_vehiculos r
     where r.orden_id = p_orden and r.anulado_en is null
       and r.ingreso_en > (select max(e.creado_en) from public.ot_entregas e where e.orden_id = p_orden));
end;
$$;
comment on function public.ot_acta_anterior_a_su_vehiculo(uuid) is
  'Si la última acta de la OT se registró antes de que entrara su vehículo: entonces el acta que la reemplace no conserva su aviso a portería ni su constancia de salida. La lee la tarjeta de la salida, para decirlo antes.';
revoke all on function public.ot_acta_anterior_a_su_vehiculo(uuid) from public, anon;
grant execute on function public.ot_acta_anterior_a_su_vehiculo(uuid) to authenticated;

-- Corre después de `trg_acta_pone_al_dia_la_ot`, que ya puso la OT al día y le dio
-- al acta la fecha en que la unidad salió.
create or replace function public.fn_acta_recoge_lo_de_la_anulada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ot   record;
  v_mala public.ot_entregas%rowtype;
begin
  select t.estado::text as estado, t.estado_segun into v_ot
    from public.ordenes_trabajo t where t.id = new.orden_id;
  select * into v_mala from public.ot_entregas e
   where e.orden_id = new.orden_id and e.anulada_en is not null
   order by e.anulada_en desc, e.creado_en desc limit 1;

  if v_ot.estado = 'TERMINADA' then
    -- La que no dice de dónde salió su estado no la puso el sistema.
    new.ot_venia_de := coalesce(v_ot.estado_segun, 'A_MANO');
  else
    new.ot_venia_de := v_mala.ot_venia_de;
  end if;

  -- La unidad ya se había entregado: el aviso a portería se dio una vez y es el
  -- mismo. Si el vehículo entró después de esa acta, ese aviso no es de su salida
  -- (lo mismo que dice `ot_acta_anterior_a_su_vehiculo`).
  if v_ot.estado = 'ENTREGADA' and v_mala.unidad_ya_entregada and v_mala.salida_confirmada_en is not null
     and new.salida_confirmada_en is null
     and not exists (select 1 from public.registro_vehiculos r
                      where r.orden_id = new.orden_id and r.anulado_en is null and r.ingreso_en > v_mala.creado_en) then
    new.salida_confirmada_por := v_mala.salida_confirmada_por;
    new.salida_confirmada_en := v_mala.salida_confirmada_en;
  end if;
  return new;
end;
$$;
comment on function public.fn_acta_recoge_lo_de_la_anulada() is
  'Al registrar un acta anota de dónde salía el «Terminada» de la OT y, si reemplaza a una anulada de una unidad que ya se había entregado, le pasa el aviso a portería que ya estaba dado.';
revoke all on function public.fn_acta_recoge_lo_de_la_anulada() from public, anon, authenticated;

create or replace trigger trg_acta_recoge_lo_de_la_anulada
  before insert on public.ot_entregas
  for each row execute function public.fn_acta_recoge_lo_de_la_anulada();

-- La constancia de salida se copia, y la del acta anulada queda donde estaba. No se
-- copia la que quien anuló dijo que también estaba mal, ni a un acta sin la
-- conformidad del cliente, que no la admite (`registrar_salida_fisica`). Se mira la
-- última que hubo: si esa estaba mal, tampoco vale su copia en un acta de antes.
create or replace function public.fn_acta_recoge_la_constancia()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.ot_salidas (entrega_id, registrado_por, constancia, creado_en)
  select new.id, x.registrado_por, x.constancia, x.creado_en
    from (select s.registrado_por, s.constancia, s.creado_en, e.constancia_tambien_mal
            from public.ot_entregas e
            join public.ot_salidas s on s.entrega_id = e.id
           where e.orden_id = new.orden_id and e.anulada_en is not null and e.unidad_ya_entregada
             and e.salida_confirmada_en = new.salida_confirmada_en
           order by e.anulada_en desc, e.creado_en desc limit 1) x
   where not coalesce(x.constancia_tambien_mal, false);
  return null;
end;
$$;
comment on function public.fn_acta_recoge_la_constancia() is
  'El acta que reemplaza a una anulada de una unidad ya entregada nace con la constancia de salida que esa tenía, salvo que también estuviera mal (constancia_tambien_mal).';
revoke all on function public.fn_acta_recoge_la_constancia() from public, anon, authenticated;

create or replace trigger trg_acta_recoge_la_constancia
  after insert on public.ot_entregas
  for each row when (new.salida_confirmada_en is not null and new.conforme)
  execute function public.fn_acta_recoge_la_constancia();

-- 3. Dónde está la unidad, y anular ------------------------------------------------------------------

create or replace function public.ot_donde_esta_su_unidad(p_orden uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if p_orden is null or not public.puede_ver_orden(p_orden) then
    return null;
  end if;
  if public.ot_cuando_salio_su_vehiculo(p_orden) is not null then
    return 'SALIO';
  end if;
  -- En la planta, o en el arenado: de ahí vuelve.
  if exists (select 1 from public.registro_vehiculos r where r.orden_id = p_orden and r.anulado_en is null) then
    return 'EN_PLANTA';
  end if;
  -- O el que entró con una OT que después se anuló, si esta es la que la reemplaza:
  -- la más nueva sin anular de esa unidad, como en `ot_cuando_salio_su_vehiculo`.
  if exists (select 1
               from public.ordenes_trabajo o
               join public.ordenes_trabajo a on a.unidad_id = o.unidad_id and a.id <> o.id
                                            and a.estado = 'ANULADA' and a.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
               join public.registro_vehiculos r on r.orden_id = a.id and r.anulado_en is null
              where o.id = p_orden and o.estado <> 'ANULADA' and o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
                and (r.salida_en is null or r.sale_al_arenado)
                -- El que entró después de que esta se entregara no es de esta entrega.
                and not exists (select 1 from public.ot_entregas e
                                 where e.orden_id = o.id and e.anulada_en is null
                                   and e.fecha_entrega < (r.ingreso_en at time zone 'America/Lima')::date)
                and not exists (select 1 from public.ordenes_trabajo n
                                 where n.unidad_id = o.unidad_id and n.id <> o.id
                                   and n.estado <> 'ANULADA' and n.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO')
                                   and (n.creado_en, n.id) > (o.creado_en, o.id))) then
    return 'EN_PLANTA';
  end if;
  return 'SIN_REGISTRO';
end;
$$;
comment on function public.ot_donde_esta_su_unidad(uuid) is
  'Dónde está la unidad de la OT según el registro de vehículos: SALIO, EN_PLANTA (también en el arenado, o si entró con una OT anulada a la que esta reemplaza) o SIN_REGISTRO, si ningún vehículo entró por esa OT. La lee la ventana que anula el acta, para preguntar solo cuando el sistema no lo sabe.';
revoke all on function public.ot_donde_esta_su_unidad(uuid) from public, anon;
grant execute on function public.ot_donde_esta_su_unidad(uuid) to authenticated;

create or replace function public.anular_acta_de_conformidad(
  p_entrega uuid, p_motivo text, p_ya_se_entrego boolean, p_constancia_tambien_mal boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      constant uuid := public.usuario_actual();
  v_motivo  text := nullif(regexp_replace(btrim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
  v_acta    public.ot_entregas%rowtype;
  v_orden   public.ordenes_trabajo%rowtype;
  v_donde   text;
  v_ya      boolean;
  v_detalle text;
  v_estado  text;
  v_porque  text;
  v_pide_acta boolean;
  v_con_factura boolean;
begin
  perform public.exigir_permiso('ordenes.entregar');
  select * into v_acta from public.ot_entregas where id = p_entrega;
  if not found or not public.puede_ver_orden(v_acta.orden_id) then
    raise exception 'No se encontró el acta de conformidad.' using errcode = 'check_violation';
  end if;
  -- La OT antes que su acta, que es el orden en que las toma quien registra una.
  select * into v_orden from public.ordenes_trabajo where id = v_acta.orden_id for no key update;
  select * into v_acta from public.ot_entregas where id = p_entrega for update;
  v_donde := public.ot_donde_esta_su_unidad(v_orden.id);
  -- La garantía y el mantenimiento solo cambian de estado, con la regla 7 quitada:
  -- sin acta no les falta nada (como en `fn_ot_avisa_de_estado`).
  v_pide_acta := v_orden.tipo_trabajo::text not in ('GARANTIA', 'MANTENIMIENTO')
                 or not exists (select 1 from public.reglas_entre_areas g
                                 where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'SE_QUITA');

  if v_acta.anulada_en is not null then
    if v_acta.anulada_por is distinct from v_yo then
      raise exception 'El acta % ya la anuló otra persona. Vuelve a cargar la pantalla.', v_acta.numero using errcode = 'check_violation';
    elsif v_acta.motivo_anulacion is distinct from v_motivo
          or (v_donde = 'SIN_REGISTRO' and p_ya_se_entrego is not null and v_acta.unidad_ya_entregada is distinct from p_ya_se_entrego)
          or (v_acta.constancia_tambien_mal is not null and v_acta.constancia_tambien_mal is distinct from coalesce(p_constancia_tambien_mal, false)) then
      raise exception 'El acta % ya quedó anulada la primera vez que lo enviaste: recarga la pantalla para ver cómo.', v_acta.numero
        using errcode = 'check_violation';
    end if;
    return jsonb_build_object('estado', v_orden.estado, 'pide_acta', v_pide_acta);
  end if;

  if v_orden.estado = 'FACTURADA' then
    raise exception 'La OT % ya está facturada: su acta de conformidad no se anula.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado = 'ANULADA' then
    raise exception 'La OT % está anulada: su acta queda como estaba.', v_orden.numero using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_motivo, '')) not between 10 and 500 then
    raise exception 'Escribe por qué se anula el acta %, de 10 a 500 caracteres.', v_acta.numero using errcode = 'check_violation';
  end if;
  v_ya := case v_donde when 'SALIO' then true when 'EN_PLANTA' then false else p_ya_se_entrego end;
  if v_ya is null then
    raise exception 'Di si la unidad de la OT % ya se entregó al cliente: de eso depende cómo queda la orden.', v_orden.numero
      using errcode = 'check_violation';
  end if;

  update public.ot_entregas
     set anulada_en = now(), anulada_por = v_yo, motivo_anulacion = v_motivo, unidad_ya_entregada = v_ya,
         -- Solo cuenta si había una constancia que pasar: con la unidad en la planta se queda con la anulada.
         lo_dijo_su_vehiculo = v_donde <> 'SIN_REGISTRO',
         constancia_tambien_mal = case when v_ya and exists (select 1 from public.ot_salidas s where s.entrega_id = v_acta.id)
                                       then coalesce(p_constancia_tambien_mal, false) end
   where id = v_acta.id;
  v_porque := rtrim(v_motivo, ' .') || '.';
  perform public.ot_registrar_evento_interna(
    v_orden.id, 'ENTREGA', format('Acta %s anulada: %s', v_acta.numero, v_porque),
    jsonb_build_object('acta', v_acta.numero, 'anulada', true, 'motivo', v_motivo, 'unidad_ya_entregada', v_ya),
    null, v_yo);

  if v_orden.estado = 'ENTREGADA' then
    v_detalle := case
      when v_donde = 'SALIO' then format('El vehículo salió de la planta el %s.',
        to_char(public.ot_cuando_salio_su_vehiculo(v_orden.id) at time zone 'America/Lima', 'DD/MM/YYYY'))
      when v_ya then format('Su acta %s se anuló, pero la unidad ya se entregó el %s.',
        v_acta.numero, to_char(v_acta.fecha_entrega, 'DD/MM/YYYY'))
      else format('Se anuló su acta de conformidad %s: %s', v_acta.numero, public.resumen_para_aviso(v_motivo, 220)) end;
    perform set_config('metalwork.estado_por_lo_registrado', v_orden.id::text, true);
    update public.ordenes_trabajo t
       set estado = case when v_ya then t.estado else 'TERMINADA' end,
           -- Con la unidad afuera y sin acta, la OT está como la que entregó la salida
           -- de su vehículo: espera el acta, y con ella se factura. De vuelta, como estaba.
           estado_segun = case when v_ya then 'SALIDA_DEL_VEHICULO'
                               when v_acta.ot_venia_de in ('AVANCE_COMPLETO', 'TRABAJO_TERMINADO', 'A_MANO') then v_acta.ot_venia_de
                               else 'SALIDA_ANULADA' end,
           estado_segun_detalle = left(v_detalle, 300),
           estado_desde = case when v_ya then t.estado_desde else now() end
     where t.id = v_orden.id;
    perform set_config('metalwork.estado_por_lo_registrado', '', true);
    -- Lo registrado pudo cambiar mientras la OT estaba entregada.
    perform public.ot_poner_al_dia_y_anotar(v_orden.id);
  end if;
  select t.estado::text into v_estado from public.ordenes_trabajo t where t.id = v_orden.id;
  -- La factura de la unidad pudo registrarse antes que esto: entonces lo que el acta
  -- destraba es marcar la OT como facturada.
  v_con_factura := exists (
    select 1 from public.facturas_venta f join public.facturas_venta_unidades fu on fu.factura_id = f.id
     where f.anulada_en is null and f.cotizacion_pdf_id = v_orden.cotizacion_pdf_id and fu.numero_de_unidad = v_orden.numero_de_unidad);

  perform public.notificar_a_permiso(
    'ordenes.aprobar',
    'Acta ' || v_acta.numero || ' anulada',
    'Era de la OT ' || v_orden.numero || coalesce(' de ' || (select c.razon_social from public.clientes c where c.id = v_orden.cliente_id), '')
      || '. Motivo: ' || public.resumen_para_aviso(v_motivo)
      || case when v_estado = 'ENTREGADA' and v_pide_acta then ' La unidad ya se entregó: falta registrar el acta correcta.'
              when v_estado = 'ENTREGADA' then ' La unidad ya se entregó, y esta OT no necesita otra acta.'
              when v_estado = 'TERMINADA' then ' La OT vuelve a «Terminada».'
              else ' La OT vuelve al taller: su avance ya no está completo.' end
      || case when v_con_factura then ' La factura de la unidad ya está registrada.' else '' end,
    '/ordenes/' || v_orden.id || '?vista=entrega', 'ordenes_trabajo', v_orden.id, v_yo);
  -- A quien también registra el acta le vuelve su pendiente, que el acta mala había cerrado.
  if v_estado in ('ENTREGADA', 'TERMINADA') and v_pide_acta then
    perform public.notificar_a_permiso(
      'ordenes.entregar',
      'Orden ' || v_orden.numero || case when v_estado = 'ENTREGADA' then ' entregada: falta el acta' else ' terminada' end,
      'Se anuló su acta ' || v_acta.numero || ': ' || public.resumen_para_aviso(v_motivo)
        || case when v_estado = 'ENTREGADA' and v_con_factura
                  then ' La unidad ya se entregó y su factura ya está registrada: registra el acta correcta, sin ella la orden no se marca como facturada.'
                when v_estado = 'ENTREGADA' then ' La unidad ya se entregó: registra el acta correcta, sin ella no se puede facturar.'
                else ' Registra el acta de conformidad al entregar la unidad.' end,
      '/ordenes/' || v_orden.id || '?vista=entrega', 'ordenes_trabajo', v_orden.id, v_yo);
  end if;
  return jsonb_build_object('estado', v_estado, 'pide_acta', v_pide_acta);
end;
$$;
comment on function public.anular_acta_de_conformidad(uuid, text, boolean, boolean) is
  'Administración (ordenes.entregar) anula un acta mal registrada, con su motivo, mientras la OT no esté facturada. Si la unidad ya se entregó —lo dice la salida de su vehículo o, sin vehículo registrado, p_ya_se_entrego— la OT sigue «Entregada» y espera el acta correcta; si no, vuelve a «Terminada». Con p_constancia_tambien_mal, el acta correcta no copia la constancia de salida. Avisa a Gerencia. Devuelve {estado, pide_acta}: cómo quedó la OT y si le falta otra acta (la garantía y el mantenimiento no la piden con la regla 7 quitada). El acta anulada conserva su número y no se cambia más.';
revoke all on function public.anular_acta_de_conformidad(uuid, text, boolean, boolean) from public, anon;
grant execute on function public.anular_acta_de_conformidad(uuid, text, boolean, boolean) to authenticated;

-- 4. Todo lo que mira el acta mira la vigente --------------------------------------------------------

create or replace function pg_temp.corregir(p_funcion text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $$
declare
  f record;
  v_veces integer;
  v_con integer := 0;
  v_def text;
begin
  for f in select replace(pg_get_functiondef(p.oid), E'\r', '') as def from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname = p_funcion loop
    if position(p_nuevo in f.def) > 0 then
      return;
    end if;
    v_veces := (length(f.def) - length(replace(f.def, p_viejo, ''))) / length(p_viejo);
    v_con := v_con + v_veces;
    if v_veces = 1 then
      v_def := f.def;
    end if;
  end loop;
  if v_con <> 1 then
    raise exception 'La función % de la base no es la que conoce el repositorio (el trozo «%…» está % veces): revísala antes de aplicar esta migración.',
      p_funcion, left(p_viejo, 60), v_con;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$$;

-- Lo registrado de la OT: el acta vigente, la salida del vehículo o, si ningún
-- vehículo entró por ella, la entrega que respaldaba la última acta anulada.
select pg_temp.corregir('ot_lo_registrado',
  $v$from public.ot_entregas e where e.orden_id = p_orden order by e.creado_en limit 1;$v$,
  $n$from public.ot_entregas e where e.orden_id = p_orden and e.anulada_en is null order by e.creado_en limit 1;$n$);
select pg_temp.corregir('ot_lo_registrado',
$v$      v_salio_el := (v_salida at time zone 'America/Lima')::date;
    end if;
$v$,
$n$      v_salio_el := (v_salida at time zone 'America/Lima')::date;
    else
      -- La unidad que se fabricó en la planta no figura en el registro de
      -- vehículos: que ya se entregó lo dijo quien anuló su acta, y vale lo último
      -- que dijo una persona. Lo que dijo un registro que se anuló ya no lo dice nadie.
      select x.numero, x.fecha_entrega into v_documento, v_fecha
        from (select e.* from public.ot_entregas e
               where e.orden_id = p_orden and e.anulada_en is not null and not e.lo_dijo_su_vehiculo
               order by e.anulada_en desc, e.creado_en desc limit 1) x
       where x.unidad_ya_entregada
         and not exists (select 1 from public.registro_vehiculos r where r.orden_id = p_orden and r.anulado_en is null);
      if found then
        v_salio := true;
        v_salio_con := 'SALIDA_DEL_VEHICULO';
        v_salio_el := v_fecha;
      end if;
    end if;
$n$);
comment on function public.ot_lo_registrado(uuid) is
  'Los hechos de los que sale el estado de una OT, en una fila: si el taller empezó (y con qué registro), si terminó (su código, con codigo_interno_terminado_el; la OT de un código sin etapas, la garantía o el mantenimiento que Administración dio por terminados; o sus propias etapas) y si la unidad salió (el acta vigente, la salida del vehículo en su registro o, sin vehículo registrado, la entrega que confirmó quien anuló la última acta). Interna: la usa ot_poner_al_dia_su_estado.';
select pg_temp.corregir('ot_poner_al_dia_su_estado',
$v$      else             format('El vehículo salió de la planta el %s.', to_char(h.salio_el, 'DD/MM/YYYY'))
$v$,
$n$      -- Con documento y sin ser su acta vigente: es la que se anuló (anular_acta_de_conformidad).
      else case when h.documento is not null
                then format('Su acta %s se anuló, pero la unidad ya se entregó el %s.', h.documento, to_char(h.salio_el, 'DD/MM/YYYY'))
                else format('El vehículo salió de la planta el %s.', to_char(h.salio_el, 'DD/MM/YYYY')) end
$n$);
-- El acta que llega cuando la factura de la unidad ya está: lo que falta es marcarla,
-- con las palabras de `fn_ot_avisa_de_estado`. Con el acta corregida pasa seguido.
select pg_temp.corregir('ot_poner_al_dia_su_estado',
$v$        'Orden ' || o.numero || ' entregada: falta facturar',
        'La unidad ya salió y su acta de conformidad ya está registrada. Cuando esté la factura, márcala como facturada.',
$v$,
$n$        'Orden ' || o.numero || case when exists (
            select 1 from public.facturas_venta f join public.facturas_venta_unidades fu on fu.factura_id = f.id
             where f.anulada_en is null and f.cotizacion_pdf_id = o.cotizacion_pdf_id and fu.numero_de_unidad = o.numero_de_unidad)
          then ' entregada: márcala como facturada' else ' entregada: falta facturar' end,
        case when exists (
            select 1 from public.facturas_venta f join public.facturas_venta_unidades fu on fu.factura_id = f.id
             where f.anulada_en is null and f.cotizacion_pdf_id = o.cotizacion_pdf_id and fu.numero_de_unidad = o.numero_de_unidad)
          then 'La unidad ya salió, y su acta de conformidad y su factura ya están registradas: falta marcar la orden como facturada.'
          else 'La unidad ya salió y su acta de conformidad ya está registrada. Cuando esté la factura, márcala como facturada.' end,
$n$);
select pg_temp.corregir('ot_cuando_salio_su_vehiculo',
  $v$where e.orden_id = o.id and e.fecha_entrega < (r.ingreso_en$v$,
  $n$where e.orden_id = o.id and e.anulada_en is null and e.fecha_entrega < (r.ingreso_en$n$);
select pg_temp.corregir('fn_ot_anota_de_donde_sale_su_estado',
  $v$from public.ot_entregas e where e.orden_id = new.id order by$v$,
  $n$from public.ot_entregas e where e.orden_id = new.id and e.anulada_en is null order by$n$);
select pg_temp.corregir('fn_ot_antes_update',
  $v$from public.ot_entregas t where t.orden_id = new.id)$v$,
  $n$from public.ot_entregas t where t.orden_id = new.id and t.anulada_en is null)$n$);
select pg_temp.corregir('fn_ot_sin_acta_no_se_factura',
  $v$from public.ot_entregas t where t.orden_id = new.id)$v$,
  $n$from public.ot_entregas t where t.orden_id = new.id and t.anulada_en is null)$n$);

-- El aviso a portería y la constancia van en el acta vigente.
select pg_temp.corregir('confirmar_salida_porteria',
$v$  if v_confirmada is not null then
$v$,
$n$  if exists (select 1 from public.ot_entregas e where e.id = p_entrega and e.anulada_en is not null) then
    raise exception 'Esa acta está anulada: el aviso a portería va en la vigente. Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  if v_confirmada is not null then
$n$);
select pg_temp.corregir('registrar_salida_fisica',
$v$  select id into v_id from public.ot_salidas where entrega_id=p_entrega;
$v$,
$n$  if v_entrega.anulada_en is not null then
    raise exception 'Esa acta está anulada: la constancia de salida va en la vigente. Vuelve a cargar la pantalla.' using errcode='check_violation';
  end if;
  select id into v_id from public.ot_salidas where entrega_id=p_entrega;
$n$);

-- Los avisos: sin acta vigente vuelve a faltar el acta, y todavía no se factura.
select pg_temp.corregir('cerrar_avisos_cumplidos',
  $v$from public.ot_entregas a where a.orden_id = p_id)$v$,
  $n$from public.ot_entregas a where a.orden_id = p_id and a.anulada_en is null)$n$);
select pg_temp.corregir('cerrar_avisos_cumplidos',
  $v$case when t.estado <> 'ENTREGADA' then 'Orden % entregada: falta facturar' end$v$,
  $n$case when t.estado <> 'ENTREGADA' or not v_acta then 'Orden % entregada: falta facturar' end$n$);
select pg_temp.corregir('cerrar_avisos_cumplidos',
  $v$case when t.estado <> 'ENTREGADA' then 'Orden % entregada: márcala como facturada' end$v$,
  $n$case when t.estado <> 'ENTREGADA' or not v_acta then 'Orden % entregada: márcala como facturada' end$n$);
select pg_temp.corregir('fn_ot_avisa_de_estado',
  $v$from public.ot_entregas a where a.orden_id = new.id)$v$,
  $n$from public.ot_entregas a where a.orden_id = new.id and a.anulada_en is null)$n$);

-- La venta, el costeo y la ficha del cliente.
select pg_temp.corregir('codigo_interno_recorrido',
  $v$from public.ot_entregas e where e.orden_id = o.id)$v$,
  $n$from public.ot_entregas e where e.orden_id = o.id and e.anulada_en is null)$n$);
select pg_temp.corregir('codigos_internos_costo_calculado',
$v$      from public.ot_entregas e
      join public.ordenes_trabajo o on o.id = e.orden_id
$v$,
$n$      from public.ot_entregas e
      join public.ordenes_trabajo o on o.id = e.orden_id and e.anulada_en is null
$n$);
select pg_temp.corregir('situacion_de_cotizaciones',
  $v$where x.orden_id = o.id and x.salida_confirmada_en is not null)$v$,
  $n$where x.orden_id = o.id and x.anulada_en is null and x.salida_confirmada_en is not null)$n$);
select pg_temp.corregir('enganchar_ot_a_su_cotizacion',
  $v$from public.ot_entregas e where e.orden_id = o.id)$v$,
  $n$from public.ot_entregas e where e.orden_id = o.id and e.anulada_en is null)$n$);
select pg_temp.corregir('ots_para_enganchar',
  $v$from public.ot_entregas e where e.orden_id = o.id)$v$,
  $n$from public.ot_entregas e where e.orden_id = o.id and e.anulada_en is null)$n$);
select pg_temp.corregir('traba_del_cambio_de_cliente',
  $v$from public.ot_entregas where orden_id = o.id)$v$,
  $n$from public.ot_entregas where orden_id = o.id and anulada_en is null)$n$);
select pg_temp.corregir('unidades_del_cliente_con_su_entrega',
  $v$from public.ot_entregas e where e.orden_id = ot.id)$v$,
  $n$from public.ot_entregas e where e.orden_id = ot.id and e.anulada_en is null)$n$);

-- El texto de la 20260101000094, con la entrega de la vigente. `security_invoker`
-- va en la sentencia: sin él, reemplazar la vista se lo quita.
create or replace view public.ot_fechas_clave with (security_invoker = on) as
select o.id                                                          as orden_id,
       o.numero,
       o.fecha_registro,
       public.sumar_dias_habiles(o.fecha_registro, 3)                 as limite_os_produccion,
       public.sumar_dias_habiles(o.fecha_registro, 4)                 as limite_diseno,
       (select public.restar_dias_habiles(e.fecha_inicio_programada, 1)
          from public.ot_etapas e
          join public.etapas_catalogo ec on ec.id = e.etapa_catalogo_id
         where e.orden_id = o.id and ec.codigo = 'ARENADO'
         limit 1)                                                    as limite_os_acabados,
       public.sumar_dias_habiles(coalesce(o.fecha_fin_real::date, o.fecha_fin_programada), 2)  as limite_certificados,
       public.sumar_dias_habiles(coalesce(o.fecha_fin_real::date, o.fecha_fin_programada), 15) as limite_tarjeta_placas,
       null::date                                                    as primera_os,
       (select min(e.fecha_entrega) from public.ot_entregas e
         where e.orden_id = o.id and e.anulada_en is null)            as fecha_entrega
  from public.ordenes_trabajo o
 where o.estado <> 'ANULADA';

notify pgrst, 'reload schema';
