-- =============================================================================
-- EL DOCUMENTO VENCIDO SE RENUEVA
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-22: «me dice trámites que los documentos vencidos no
-- puede renovarlos». La fecha límite de una renovación es el día en que vence su
-- documento, y la base no dejaba que fuera anterior al día en que se presenta:
-- «La fecha límite no puede ser anterior a la fecha en que se presentó». Con el
-- documento ya vencido eso es siempre así, y el trámite no se podía registrar
-- presentado, ni pasar de «Por iniciar» a «En trámite»; y como solo se cierra
-- el que está «En trámite», tampoco cerrar con el documento nuevo. Lo mismo le
-- pasaba a cualquier trámite que se presenta tarde (la tarjeta que abre la OT,
-- con sus quince días hábiles).
--
-- Presentar tarde no es un error: es lo que pasó. La fecha límite queda como es
-- y el trámite sale en «Vencidos», con su aviso a Gerencia, hasta que se cierra.
-- Se quita esa regla de los tres sitios donde estaba: la tabla,
-- `tramites_registrar` y `tramites_actualizar`. Lo demás sigue igual: quién
-- puede (`tramites.gestionar`), la fecha en que se presentó que no es futura, y
-- el documento final que no es anterior a ella.
--
-- Esa regla atajaba de paso un año mal tecleado (el 0026 por el 2026, que dejaba
-- el trámite «vencido hace 730 497 días»). Lo cuida su propia regla, con los
-- mismos diez años de la vigencia en `tramites_concluir`; al actualizar, solo si
-- la fecha cambia: la de una renovación la puso su documento, no quien la lleva.
-- Y el aviso de una renovación abierta dice «venció el» si su documento ya
-- venció, no «vale hasta el». No toca ningún dato.
-- Idempotente. Check 593 y herramientas/banco/probar-renovar-lo-vencido.mjs.
-- =============================================================================

-- 1. La tabla -----------------------------------------------------------------------------------
-- La misma regla de la 20261126997100, sin su última línea.
alter table public.tramites drop constraint if exists ck_tramite_datos;
alter table public.tramites add constraint ck_tramite_datos check (
  ambito in ('UNIDAD', 'EMPRESA')
  and char_length(btrim(tipo_nombre)) between 3 and 80
  and char_length(btrim(entidad)) between 2 and 80
  and char_length(btrim(asunto)) between 5 and 300
  and (expediente is null or char_length(expediente) between 1 and 60)
  and (nota is null or char_length(nota) between 1 and 1000));
comment on column public.tramites.fecha_limite is
  'Hasta cuándo debe quedar. De ella salen los avisos: los de su tipo antes, y el de vencido después. En una renovación es el día en que vence su documento, así que puede ser anterior a `fecha_inicio`: el que se presentó tarde queda vencido hasta que se cierra (migración 20261230700000).';

-- 2. Las dos funciones que la escriben, y la que avisa ------------------------------------------------
-- Reemplaza en una función, de una vez, cada texto viejo por el nuevo (la de la
-- 20261022200000). Si el nuevo ya está, ese par ya se aplicó; si el viejo no
-- está las veces que se conocen, la función cambió y se detiene todo.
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

do $$
declare
  v_vieja constant text :=
$viejo$  if p_fecha_inicio is not null and p_fecha_limite is not null and p_fecha_limite < p_fecha_inicio then
    raise exception 'La fecha límite no puede ser anterior a la fecha en que se presentó.' using errcode = 'check_violation';
  end if;
$viejo$;
  v_al_registrar constant text :=
$nuevo$  -- La fecha límite puede ser anterior al día en que se presenta: el documento ya había vencido (migración 20261230700000).
  if p_fecha_limite < (v_hoy - interval '10 years')::date then
    raise exception 'La fecha límite es de hace más de diez años: revisa el año.' using errcode = 'check_violation';
  end if;
$nuevo$;
  -- Al actualizar, solo la que se cambia: la que ya tenía la renovación no la escribió nadie.
  v_al_actualizar constant text :=
$nuevo$  -- La fecha límite puede ser anterior al día en que se presenta: el documento ya había vencido (migración 20261230700000).
  if p_fecha_limite is distinct from v_t.fecha_limite and p_fecha_limite < (v_hoy - interval '10 years')::date then
    raise exception 'La fecha límite es de hace más de diez años: revisa el año.' using errcode = 'check_violation';
  end if;
$nuevo$;
begin
  perform pg_temp.parchar('public.tramites_registrar(uuid, uuid, uuid, uuid, text, text, text, date, date, text)', array[v_vieja, v_al_registrar], array[1]);
  perform pg_temp.parchar('public.tramites_actualizar(uuid, text, text, text, text, date, date, text, timestamptz)', array[v_vieja, v_al_actualizar], array[1]);
  perform pg_temp.parchar('public.fn_tramite_avisa_al_registrarse()', array[
    $viejo$|| v_viejo.numero || ' vale hasta el ' || to_char($viejo$,
    $nuevo$|| v_viejo.numero || case when v_viejo.vigente_hasta < (now() at time zone 'America/Lima')::date then ' venció el ' else ' vale hasta el ' end || to_char($nuevo$], array[1]);
end;
$$;
