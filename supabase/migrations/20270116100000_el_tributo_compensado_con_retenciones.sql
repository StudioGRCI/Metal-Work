-- =============================================================================
-- EL TRIBUTO QUE SE COMPENSA CON RETENCIONES
-- -----------------------------------------------------------------------------
-- Contabilidad, 2026-12-23, en un audio: «nosotros los tributos, aparte de que se
-- paga en algunas ocasiones con NPS, que los paga directamente Tesorería,
-- nosotros compensamos con retenciones. Todos los meses el IGV se paga con
-- retenciones. ¿Podría hacerlo yo nada más? Emitir mi orden y subir el
-- comprobante de compensación». Hasta hoy no se podía: toda orden de tributos
-- esperaba a Gerencia y después a Tesorería, y se cerraba con un egreso de la
-- caja, aunque de la caja no hubiera salido nada.
--
-- StudioGRCI eligió el mismo día «Sí, Contabilidad la hace sola»:
--
--   * CONTABILIDAD LA EMITE Y QUEDA CERRADA (`COMPENSADA`): lo mismo de siempre
--     —qué tributo, qué mes, cuánto, cuándo vence, la declaración— y además el
--     día en que se compensó, el número de su comprobante y el comprobante.
--   * NO PASA POR GERENCIA NI POR TESORERÍA y no mueve la caja: no sale dinero.
--     A Gerencia le llega el aviso, con su enlace; no le pide nada.
--   * NO SE CORRIGE, como las demás: si quedó mal, Contabilidad la anula con su
--     motivo y emite otra. A Gerencia, que se enteró, le llega también eso.
--   * EsSalud y la ONP no se compensan con retenciones: SUNAT solo compensa lo
--     que va a la misma entidad. Esas dos las paga Tesorería.
--   * Si las retenciones no alcanzan, el saldo va en otra orden del mismo mes,
--     que ya pide decir por qué en su nota, y esa sí la paga Tesorería.
--
-- El tributo que se paga con el saldo de la cuenta de detracciones no cambia: es
-- una salida de esa cuenta, así que lo aprueba Gerencia y lo paga Tesorería
-- eligiéndola en la caja.
-- =============================================================================

-- 0. Lo que se va a reemplazar es lo que el repositorio conoce --------------------------------
do $$
declare v_huella text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v_huella from pg_proc p
   where p.oid = to_regprocedure('public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid)');
  if v_huella is null then
    raise exception 'Falta la función tributos_emitir: esta base no tiene la migración 20261230601000.';
  end if;
  if v_huella not in ('9f4ae4cda73df269a16ca66eb053ff62', '16113281c47d7290131cd58027f3eafb') then
    raise exception 'La función tributos_emitir no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.';
  end if;
end $$;

-- 1. La compensación, en la misma orden ----------------------------------------------------------
-- En la orden y no en `ordenes_tributo_pagos`: ahí van los pagos de Tesorería,
-- con su egreso, y esto no es uno. Con la orden queda congelada y con ella se anula.
alter table public.ordenes_tributo
  add column if not exists compensada_el       date,
  add column if not exists compensacion_numero text,
  add column if not exists compensacion_ruta   text,
  add column if not exists compensacion_mime   text,
  add column if not exists compensacion_tamano integer;

comment on column public.ordenes_tributo.compensada_el is
  'El día en que Contabilidad compensó este tributo con retenciones, si no se pagó con dinero (estado COMPENSADA). Migración 20270116100000.';
comment on column public.ordenes_tributo.compensacion_numero is
  'El número del comprobante de la compensación: el de orden de SUNAT o el de la resolución.';
comment on column public.ordenes_tributo.compensacion_ruta is
  'El comprobante de la compensación, en el bucket `tributos`.';
comment on table public.ordenes_tributo is
  'La orden de pago de un tributo (OPT-0001-2027): la emite Contabilidad con su declaración, la aprueba Gerencia y la paga Tesorería; la que se compensó con retenciones la cierra Contabilidad con su comprobante (COMPENSADA, migración 20270116100000). No se borra: se anula. No entra al costo de ninguna unidad. Migración 20261230601000.';

alter table public.ordenes_tributo drop constraint if exists ck_orden_tributo_decision;
alter table public.ordenes_tributo add constraint ck_orden_tributo_decision check (
  estado in ('POR_APROBAR', 'APROBADA', 'RECHAZADA', 'COMPENSADA')
  and (estado in ('POR_APROBAR', 'COMPENSADA')) = (decidida_en is null) and (decidida_en is null) = (decidida_por is null)
  and (estado = 'RECHAZADA') = (motivo_rechazo is not null)
  and char_length(coalesce(motivo_rechazo, 'sin motivo')) between 10 and 500);

-- Como la guardia no deja cambiar estas columnas, la que nació por aprobar no se
-- vuelve compensada, ni al revés.
alter table public.ordenes_tributo drop constraint if exists ck_orden_tributo_compensada;
alter table public.ordenes_tributo add constraint ck_orden_tributo_compensada check (
  (estado = 'COMPENSADA') = (compensada_el is not null)
  and (compensada_el is null) = (compensacion_numero is null)
  and (compensada_el is null) = (compensacion_ruta is null)
  and (compensada_el is null) = (compensacion_mime is null)
  and (compensada_el is null) = (compensacion_tamano is null)
  and (compensada_el is null
       or (tributo not in ('ESSALUD', 'ONP')
           and char_length(btrim(compensacion_numero)) between 1 and 60
           and compensacion_ruta <> declaracion_ruta
           and compensacion_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
           and compensacion_tamano between 1 and 10485760)));

-- Un comprobante, una orden (el mismo candado que el de la declaración).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'uq_orden_tributo_compensacion' and conrelid = 'public.ordenes_tributo'::regclass) then
    alter table public.ordenes_tributo add constraint uq_orden_tributo_compensacion unique (compensacion_ruta);
  end if;
end $$;

-- 2. El comprobante es de su orden ------------------------------------------------------------------
-- Lo ve quien ve la orden y no se quita: la política de Storage pregunta aquí.
create or replace function public.tributos_archivo_vinculado(p_nombre text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.ordenes_tributo o where o.declaracion_ruta = p_nombre)
      or exists (select 1 from public.ordenes_tributo o where o.compensacion_ruta = p_nombre)
      or exists (select 1 from public.ordenes_tributo_pagos p where p.constancia_ruta = p_nombre);
$$;
revoke all on function public.tributos_archivo_vinculado(text) from public, anon;
grant execute on function public.tributos_archivo_vinculado(text) to authenticated;

-- 3. Contabilidad emite la orden, para que se pague o ya compensada --------------------------------------
-- La de la 20261230601000 con cuatro parámetros más, sin valor por omisión: con
-- él, la llamada de siempre, de nueve, sería ambigua (skill `esquema`).
create or replace function public.tributos_emitir(
  p_id uuid, p_tributo text, p_detalle text, p_periodo date, p_monto numeric, p_vence date,
  p_nota text, p_ruta text, p_corrige uuid,
  p_compensada boolean, p_compensada_el date, p_compensacion_numero text, p_compensacion_ruta text
) returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_yo      uuid := public.tributos_exigir('tributos.emitir');
  v_hoy     constant date := (now() at time zone 'America/Lima')::date;
  -- Las órdenes van en mayúsculas.
  v_detalle text := nullif(upper(regexp_replace(btrim(coalesce(p_detalle, '')), '\s+', ' ', 'g')), '');
  v_nota    text := nullif(upper(regexp_replace(btrim(coalesce(p_nota, '')), '\s+', ' ', 'g')), '');
  v_periodo date := date_trunc('month', p_periodo)::date;
  v_ya      public.ordenes_tributo%rowtype;
  v_vieja   public.ordenes_tributo%rowtype;
  v_choca   public.ordenes_tributo%rowtype;
  v_otra    public.ordenes_tributo%rowtype;
  v_obj     storage.objects%rowtype;
  -- La que se compensó con retenciones trae su comprobante; en la demás, lo que
  -- venga de eso no se mira.
  v_comp    constant boolean := coalesce(p_compensada, false);
  v_el      constant date := case when v_comp then p_compensada_el end;
  v_num     constant text := case when v_comp then nullif(upper(regexp_replace(btrim(coalesce(p_compensacion_numero, '')), '\s+', ' ', 'g')), '') end;
  v_ruta2   constant text := case when v_comp then p_compensacion_ruta end;
  v_obj2    storage.objects%rowtype;
  v_numero  text;
  v_texto   text;
  v_repite  text;
  v_espera  text;
  -- Una cuota, el ITAN o un arbitrio se paga en su mes; lo que se declara, desde el siguiente.
  v_cuota   constant boolean := p_tributo in ('ITAN', 'FRACCIONAMIENTO', 'OTRO');
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario de la orden.' using errcode = 'check_violation';
  end if;
  if p_tributo is distinct from 'OTRO' then v_detalle := null; end if;
  if p_tributo = 'RENTA_ANUAL' then v_periodo := make_date(extract(year from p_periodo)::integer, 12, 1); end if;

  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- declaración, quién lo emitió y lo que dice; otro envío con el mismo id, no.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_ya from public.ordenes_tributo where id = p_id;
  if found then
    if v_ya.emitida_por is distinct from v_yo then
      raise exception 'Esa orden ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_ya.anulada_en is not null then
      raise exception 'La orden % se emitió y después se anuló: recarga la pantalla para ver cómo quedó.', v_ya.numero
        using errcode = 'check_violation';
    end if;
    if v_ya.declaracion_ruta = p_ruta and v_ya.tributo = p_tributo and v_ya.detalle is not distinct from v_detalle
       and v_ya.periodo = v_periodo and v_ya.monto = p_monto and v_ya.vence = p_vence
       and v_ya.nota is not distinct from v_nota and v_ya.corrige_a is not distinct from p_corrige
       and (v_ya.estado = 'COMPENSADA') = v_comp and v_ya.compensada_el is not distinct from v_el
       and v_ya.compensacion_numero is not distinct from v_num and v_ya.compensacion_ruta is not distinct from v_ruta2 then
      return p_id;
    end if;
    raise exception 'La orden % ya quedó registrada la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.', v_ya.numero
      using errcode = 'check_violation';
  end if;

  if p_tributo is null or p_tributo not in ('IGV', 'RENTA_MENSUAL', 'RENTA_CUARTA', 'RENTA_QUINTA', 'ESSALUD', 'ONP',
                                            'RENTA_ANUAL', 'ITAN', 'FRACCIONAMIENTO', 'OTRO') then
    raise exception 'Elige qué tributo se paga.' using errcode = 'check_violation';
  end if;
  if p_tributo = 'OTRO' and char_length(coalesce(v_detalle, '')) not between 3 and 80 then
    raise exception 'Escribe qué tributo es y a quién se le paga, en 3 a 80 caracteres.' using errcode = 'check_violation';
  end if;
  if v_periodo is null then
    raise exception 'Elige el mes que se declara.' using errcode = 'check_violation';
  end if;
  if p_tributo = 'RENTA_ANUAL' then
    if extract(year from v_periodo) > extract(year from v_hoy) then
      raise exception 'La renta anual se declara de un año que ya empezó: revisa el año.' using errcode = 'check_violation';
    end if;
  elsif v_cuota then
    -- La cuota de enero que vence el 2 se emite en diciembre.
    if v_periodo > (date_trunc('month', v_hoy) + interval '1 month')::date then
      raise exception 'El mes que se paga es, a lo más, el siguiente: revísalo.' using errcode = 'check_violation';
    end if;
  elsif v_periodo > date_trunc('month', v_hoy)::date then
    raise exception 'El mes que se declara todavía no empieza: revísalo.' using errcode = 'check_violation';
  end if;
  if v_periodo < (date_trunc('month', v_hoy) - interval '10 years')::date then
    raise exception 'El mes que se declara tiene más de diez años: revísalo.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 9999999.99 or p_monto <> round(p_monto, 2) then
    raise exception 'Escribe el monto a pagar, en soles y mayor que cero, como dice la declaración.' using errcode = 'check_violation';
  end if;
  if p_vence is null or p_vence > v_hoy + 366 then
    raise exception 'Pon el día en que vence el pago, dentro de un año a lo más.' using errcode = 'check_violation';
  end if;
  if v_cuota and p_vence < v_periodo then
    raise exception 'El pago vence en el mes que se paga o después: revisa el día.' using errcode = 'check_violation';
  end if;
  if not v_cuota and p_vence < (v_periodo + interval '1 month')::date then
    raise exception 'Lo que se declara vence después de que termina su mes: revisa el día.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_nota, '')) > 300 then
    raise exception 'La nota pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  if v_comp then
    if p_tributo in ('ESSALUD', 'ONP') then
      raise exception '% no se compensa con retenciones: lo que se paga va a otra entidad. Emite la orden para que la pague Tesorería.',
        case p_tributo when 'ESSALUD' then 'EsSalud' else 'La ONP' end using errcode = 'check_violation';
    end if;
    if v_el is null or v_el > v_hoy then
      raise exception 'Pon el día en que se compensó: hoy o antes.' using errcode = 'check_violation';
    end if;
    -- Lo que se declara no se compensa antes de que termine su mes; la cuota, desde él.
    if v_el < (case when v_cuota then v_periodo else (v_periodo + interval '1 month')::date end) then
      raise exception 'El día en que se compensó es anterior a lo que se paga: revisa el día y el mes.' using errcode = 'check_violation';
    end if;
    if v_num is null or char_length(v_num) > 60 then
      raise exception 'Escribe el número que sale en el comprobante de la compensación, en 60 caracteres a lo más.' using errcode = 'check_violation';
    end if;
  end if;
  v_texto := public.tributo_en_texto(p_tributo, v_detalle, v_periodo);

  -- Dos órdenes del mismo tributo y mes a la vez: la segunda espera a la primera.
  perform pg_advisory_xact_lock(hashtextextended('tributo:' || p_tributo || ':' || v_periodo || ':' || coalesce(v_detalle, ''), 0));

  -- La otra orden vigente del mismo tributo y mes, si la hay.
  select * into v_otra from public.ordenes_tributo o
   where o.tributo = p_tributo and o.periodo = v_periodo and o.detalle is not distinct from v_detalle
     and o.estado <> 'RECHAZADA' and o.anulada_en is null
   order by o.creado_en limit 1;

  -- La rechazada que esta reemplaza la dice Contabilidad; el sistema no la
  -- adivina: la orden de los intereses daría por emitida de nuevo a la principal,
  -- que nadie volvería a esperar. Sin decirlo y sin nota, si hay una rechazada
  -- de ese tributo y mes por volver a emitir, se le pregunta.
  if p_corrige is null and v_nota is null then
    select * into v_vieja from public.ordenes_tributo o
     where o.tributo = p_tributo and o.periodo = v_periodo and o.detalle is not distinct from v_detalle
       and o.estado = 'RECHAZADA' and o.anulada_en is null
       and not exists (select 1 from public.ordenes_tributo n where n.corrige_a = o.id and n.anulada_en is null)
     order by o.decidida_en desc limit 1;
    if found then
      raise exception 'Gerencia rechazó la orden % de %. Si esta la reemplaza, recarga la pantalla y usa «Volver a emitir» en ella; si es por otra parte (un saldo, los intereses, una rectificatoria), escríbelo en la nota.',
        v_vieja.numero, v_texto using errcode = 'check_violation';
    end if;
  end if;
  if p_corrige is not null then
    select * into v_vieja from public.ordenes_tributo where id = p_corrige for update;
    if not found or v_vieja.estado <> 'RECHAZADA' or v_vieja.anulada_en is not null then
      raise exception 'La orden que ibas a volver a emitir ya no está rechazada: recarga la pantalla para ver cómo quedó.'
        using errcode = 'check_violation';
    end if;
    select * into v_choca from public.ordenes_tributo where corrige_a = p_corrige and anulada_en is null;
    if found then
      raise exception 'La orden % ya se volvió a emitir con el número %.', v_vieja.numero, v_choca.numero using errcode = 'check_violation';
    end if;
  end if;

  -- Si lo mismo ya había salido para que se pague, hay que anular esa: si no,
  -- Tesorería paga lo que ya se compensó.
  if v_comp then
    select o.numero into v_espera from public.ordenes_tributo o
     where o.tributo = p_tributo and o.periodo = v_periodo and o.detalle is not distinct from v_detalle
       and o.estado in ('POR_APROBAR', 'APROBADA') and o.anulada_en is null
       and not exists (select 1 from public.ordenes_tributo_pagos p where p.orden_id = o.id and p.anulado_en is null)
     order by o.creado_en limit 1;
  end if;
  -- El mismo mes no se paga dos veces sin que alguien diga por qué.
  if v_nota is null and v_espera is not null then
    raise exception '% ya tiene la orden %, que sigue por pagar. Si es la misma que compensaste, anúlala primero para que Tesorería no la pague; si esta es por otra parte (un saldo, los intereses, una rectificatoria), escríbelo en la nota.',
      v_texto, v_espera using errcode = 'check_violation';
  end if;
  if v_nota is null and v_otra.id is not null then
    raise exception '% ya tiene la orden % por %. Si esta es por otra parte (un saldo, los intereses, una rectificatoria), escríbelo en la nota.',
      v_texto, v_otra.numero, public.tributo_soles(v_otra.monto) using errcode = 'check_violation';
  end if;

  v_obj := public.tributos_archivo(p_id, p_ruta);
  if v_comp then
    if v_ruta2 = p_ruta then
      raise exception 'Adjunta el comprobante de la compensación en su campo.' using errcode = 'check_violation';
    end if;
    v_obj2 := public.tributos_archivo(p_id, v_ruta2);
  end if;
  v_numero := public.siguiente_correlativo('ORDEN_TRIBUTO', '001', null);
  insert into public.ordenes_tributo (id, numero, tributo, detalle, periodo, monto, vence, nota,
                                      declaracion_ruta, declaracion_mime, declaracion_tamano, corrige_a, emitida_por,
                                      estado, compensada_el, compensacion_numero, compensacion_ruta, compensacion_mime, compensacion_tamano)
  values (p_id, v_numero, p_tributo, v_detalle, v_periodo, p_monto, p_vence, v_nota,
          p_ruta, v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, p_corrige, v_yo,
          case when v_comp then 'COMPENSADA' else 'POR_APROBAR' end, v_el, v_num, v_ruta2,
          v_obj2.metadata->>'mimetype', (v_obj2.metadata->>'size')::integer);

  -- La compensada ya está pagada con las retenciones: a Gerencia se le cuenta, no
  -- se le pide nada, y Tesorería no la espera.
  if v_comp then
    -- El mismo comprobante puede cubrir varios tributos, así que entra; pero nadie
    -- la revisa después, y el del mes pasado adjuntado otra vez se dice aquí.
    select o.numero into v_repite from public.ordenes_tributo o
     where o.compensacion_numero = v_num and o.anulada_en is null and o.id <> p_id
     order by o.creado_en desc limit 1;
    perform public.notificar_a_permiso('tributos.aprobar', 'Tributo compensado: ' || v_numero,
      v_texto || ' por ' || public.tributo_soles(p_monto) || ' · Contabilidad lo compensó con retenciones el ' || to_char(v_el, 'DD/MM/YYYY')
        || case when p_corrige is not null then '. Reemplaza a la ' || v_vieja.numero || ', que rechazaste' else '' end
        || coalesce('. La orden ' || v_espera || ' del mismo tributo y mes sigue por pagar', '')
        || coalesce('. El mismo número de comprobante ya está en la ' || v_repite, '')
        || case when v_nota is not null then '. Nota: ' || v_nota else '' end
        || '. No sale dinero de la caja ni espera tu aprobación.',
      public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
    return p_id;
  end if;

  perform public.notificar_a_permiso('tributos.aprobar', 'Tributo por aprobar: ' || v_numero,
    v_texto || ' por ' || public.tributo_soles(p_monto)
      || case when p_vence < v_hoy then ' · venció el ' else ' · vence el ' end || to_char(p_vence, 'DD/MM/YYYY')
      || case when p_corrige is not null then '. Reemplaza a la ' || v_vieja.numero || ', que rechazaste' else '' end
      || case when v_nota is not null then '. Nota: ' || v_nota else '' end
      || '. Tesorería lo paga cuando lo apruebes.',
    public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  return p_id;
end;
$$;
comment on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid, boolean, date, text, text) is
  'Contabilidad emite la orden de pago de un tributo con su declaración: toma su número de la serie OPT y avisa a Gerencia para que la apruebe. Con p_compensada, la que ya se compensó con retenciones nace cerrada con su comprobante y a Gerencia solo se le cuenta. Si reemplaza a una rechazada, la nombra.';
revoke all on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid, boolean, date, text, text) from public, anon;
grant execute on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid, boolean, date, text, text) to authenticated;

-- La de siempre: la que se paga. La llaman la pantalla y las pestañas abiertas de antes.
create or replace function public.tributos_emitir(
  p_id uuid, p_tributo text, p_detalle text, p_periodo date, p_monto numeric, p_vence date,
  p_nota text, p_ruta text, p_corrige uuid
) returns uuid language plpgsql security definer set search_path to 'public' as $$
begin
  return public.tributos_emitir(p_id, p_tributo, p_detalle, p_periodo, p_monto, p_vence, p_nota, p_ruta, p_corrige,
                                false, null::date, null::text, null::text);
end;
$$;
comment on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid) is
  'La orden que espera a Gerencia y paga Tesorería: la de trece parámetros sin compensación.';
revoke all on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid) from public, anon;
grant execute on function public.tributos_emitir(uuid, text, text, date, numeric, date, text, text, uuid) to authenticated;

-- 4. Los demás pasos conocen la compensada ------------------------------------------------------------------
-- Reemplaza en una función cada texto viejo por el nuevo (la de la
-- 20261230601000). Si el nuevo ya está, ese par ya se aplicó; si el viejo no está
-- las veces que se conocen, la función cambió y se detiene todo.
create or replace function pg_temp.parchar(p_funcion regprocedure, p_cambios text[], p_veces integer[])
returns void language plpgsql as $$
declare
  v_def   text := pg_get_functiondef(p_funcion);
  v_nueva text := v_def;
  v_n     integer;
begin
  for i in 1 .. array_length(p_veces, 1) loop
    if position(p_cambios[2 * i] in v_nueva) > 0 then
      continue;
    end if;
    v_n := (char_length(v_nueva) - char_length(replace(v_nueva, p_cambios[2 * i - 1], ''))) / char_length(p_cambios[2 * i - 1]);
    if v_n <> p_veces[i] then
      raise exception '% cambió: «%» está % veces y el repositorio la conoce %. Revisarla a mano antes de seguir.',
        p_funcion, left(p_cambios[2 * i - 1], 80), v_n, p_veces[i];
    end if;
    v_nueva := replace(v_nueva, p_cambios[2 * i - 1], p_cambios[2 * i]);
  end loop;
  if v_nueva <> v_def then
    execute v_nueva;
  end if;
end;
$$;

-- Gerencia no la decide, y el motivo es ese y no «ya está rechazada».
select pg_temp.parchar('public.tributos_decidir(uuid, boolean, text)'::regprocedure, array[
  $v$case v_orden.estado when 'APROBADA' then 'aprobada' else 'rechazada' end$v$,
  $n$case v_orden.estado when 'APROBADA' then 'aprobada' when 'COMPENSADA' then 'compensada con retenciones' else 'rechazada' end$n$
], array[1]);

-- Tesorería no la paga.
select pg_temp.parchar('public.tributos_pagar(uuid, uuid, date, text, text, uuid, numeric)'::regprocedure, array[
  $v$  if v_orden.estado <> 'APROBADA' then
$v$,
  $n$  if v_orden.estado = 'COMPENSADA' then
    raise exception 'Contabilidad compensó la orden % con retenciones: no se paga.', v_orden.numero using errcode = 'check_violation';
  end if;
  if v_orden.estado <> 'APROBADA' then
$n$
], array[1]);

-- Anulada, a Gerencia, que se enteró de que estaba compensada, le llega que ya no.
select pg_temp.parchar('public.tributos_anular(uuid, text)'::regprocedure, array[
  $v$  elsif v_orden.estado = 'APROBADA' then
$v$,
  $n$  elsif v_orden.estado = 'COMPENSADA' then
    perform public.notificar_a_permiso('tributos.aprobar', 'Orden de tributos anulada: ' || v_orden.numero,
      v_texto || ' · ya no cuenta como compensada con retenciones. Contabilidad: ' || v_motivo,
      public.tributo_ruta(p_id), 'ordenes_tributo', p_id, v_yo);
  elsif v_orden.estado = 'APROBADA' then
$n$
], array[1]);

-- La revisión diaria no avisa del vencimiento de lo que ya se compensó.
select pg_temp.parchar('public.revisar_tributos(date)'::regprocedure, array[
  $v$where o.anulada_en is null and o.vence - v_hoy <= 5$v$,
  $n$where o.anulada_en is null and o.estado <> 'COMPENSADA' and o.vence - v_hoy <= 5$n$
], array[1]);

-- El permiso dice lo que hoy hace.
update public.permisos
   set descripcion = 'Emitir las órdenes de pago de tributos con su declaración, cerrar la que se compensó con retenciones, volver a emitir la que Gerencia rechazó y anularlas'
 where codigo = 'tributos.emitir'
   and descripcion is distinct from 'Emitir las órdenes de pago de tributos con su declaración, cerrar la que se compensó con retenciones, volver a emitir la que Gerencia rechazó y anularlas';
