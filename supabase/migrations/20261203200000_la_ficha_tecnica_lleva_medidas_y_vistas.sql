-- =============================================================================
-- La ficha técnica dice qué lleva: medidas generales y vistas
--
-- Observación del puesto de Diseño (2026-12-02): «Ficha técnica: no es específica,
-- qué datos y quién los llena. Debería adjuntar medidas generales y vistas para que
-- puedan crear logos y hacer trámites».
--
-- Hasta hoy la ficha técnica de la OT (`ot_adjuntos`, tipo FICHA_VEHICULO) era un
-- archivo cualquiera, y «Lo que Diseño entrega» la daba por hecha con uno solo.
-- Desde ahora cada archivo de la ficha dice qué parte es:
--
--   MEDIDAS  las medidas generales de la unidad (largo, ancho y alto);
--   VISTAS   las vistas (frontal, lateral y superior).
--
-- La adjunta Diseño, como antes (`diseno.codigos`; la política no cambia). La ficha
-- está entregada cuando la OT tiene las dos partes, y su fecha es la de la última
-- que llegó. Lo que ya estaba adjunto era la ficha del camión o tracto, que trae
-- las medidas: queda como MEDIDAS, y a esa OT le faltan las vistas.
--
-- Idempotente. `lo_que_debe_diseno` se cambia sobre el texto que tiene la base, sin
-- reescribirla entera; si ese texto no es el que conoce el repositorio, se detiene.
-- =============================================================================

-- 1. Cada archivo de la ficha dice qué parte es ------------------------------------------------
alter table public.ot_adjuntos add column if not exists parte text;

do $$
declare
  v_antes integer;
begin
  -- Solo cambia la fila que no tiene parte. Sin disparadores de usuario: no es un
  -- cambio de la gente (ni «actualizado» ni auditoría), y `ot_adjuntos` no se edita.
  select count(*) into v_antes from public.ot_adjuntos where tipo = 'FICHA_VEHICULO' and parte is null;
  if v_antes > 0 then
    alter table public.ot_adjuntos disable trigger user;
    update public.ot_adjuntos set parte = 'MEDIDAS' where tipo = 'FICHA_VEHICULO' and parte is null;
    alter table public.ot_adjuntos enable trigger user;
    raise notice 'Fichas técnicas de antes anotadas como MEDIDAS: %', v_antes;
  end if;
end $$;

alter table public.ot_adjuntos drop constraint if exists ck_ot_adjunto_parte;
alter table public.ot_adjuntos add constraint ck_ot_adjunto_parte
  -- `parte is not null` va escrito: con `parte` nula, `parte in (…)` da nulo y un check nulo deja pasar.
  check ((tipo = 'FICHA_VEHICULO' and parte is not null and parte in ('MEDIDAS', 'VISTAS'))
         or (tipo <> 'FICHA_VEHICULO' and parte is null));
comment on column public.ot_adjuntos.parte is
  'Solo en la ficha técnica (FICHA_VEHICULO): MEDIDAS, las medidas generales de la unidad; VISTAS, sus vistas (frontal, lateral y superior). La ficha está entregada con las dos (desde el 2026-12-03).';
comment on column public.ot_adjuntos.tipo is
  'ORDEN: el PDF de la orden. CRONOGRAMA: el Excel que Diseño carga. FICHA_VEHICULO: la ficha técnica de la unidad, que Diseño adjunta en dos partes (columna `parte`): medidas generales y vistas.';

-- 2. «Lo que Diseño entrega»: la ficha está cuando están las dos partes ---------------------------
do $$
declare
  v_def   text;
  c_viejo constant text := $v$min(a.creado_en) filter (where a.tipo = 'FICHA_VEHICULO') as ficha_en$v$;
  c_nuevo constant text := $v$-- ficha-medidas-y-vistas-2026-12-03: entregada con las dos partes, en la fecha de la última.
           case when min(a.creado_en) filter (where a.parte = 'MEDIDAS') is not null
                 and min(a.creado_en) filter (where a.parte = 'VISTAS') is not null
                then greatest(min(a.creado_en) filter (where a.parte = 'MEDIDAS'),
                              min(a.creado_en) filter (where a.parte = 'VISTAS'))
           end as ficha_en$v$;
begin
  select replace(pg_get_functiondef(p.oid), E'\r', '') into v_def
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'lo_que_debe_diseno';
  if v_def is null then
    raise exception 'No existe public.lo_que_debe_diseno: aplicar antes la migración 20261126910000.';
  end if;
  if position('ficha-medidas-y-vistas-2026-12-03' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, c_viejo, ''))) <> length(c_viejo) then
    raise exception 'La función lo_que_debe_diseno de la base no es la que conoce el repositorio: revisarla antes de tocarla.';
  end if;
  execute replace(v_def, c_viejo, c_nuevo);
end $$;

comment on function public.lo_que_debe_diseno(text[]) is
  'Lo que Diseño entrega por código interno, punto por punto (ficha técnica de la OT, planos, materiales, etapas de Diseño y DXF): cuántos hay y desde cuándo. La ficha técnica está entregada cuando la OT tiene sus dos partes, medidas generales y vistas (`ot_adjuntos.parte`), y `ficha_en` es la fecha de la última que llegó (desde el 2026-12-03). Una fila por área (Maestranza y Producción, siempre las dos): si tiene su etapa de Diseño y cuál da la fecha, la fecha en que el área necesita el plano —el primer inicio de esa etapa— contra la subida del primer plano vigente, con su situación (A_TIEMPO, TARDE, PENDIENTE, VENCIDO, SIN_FECHA, ENTREGADO_SIN_FECHA), los días de atraso o los que faltan y si está por vencer, por fecha de Lima. Con varios juegos de planos mide el primero. La leen Diseño, Gerencia, Administración y los supervisores de área; el seguimiento por código (Almacén, Gerente de producción) no. Sin contenido de planos ni DXF ni importes.';
