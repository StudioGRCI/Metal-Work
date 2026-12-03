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
--   VISTAS   las vistas (frontal, lateral, posterior y superior).
--
-- Lo de los paréntesis es una guía para quien adjunta, no una regla: la base solo
-- sabe qué parte es cada archivo.
--
-- La adjunta Diseño, como antes (`diseno.codigos`; la política no cambia). La ficha
-- está entregada cuando una OT del código tiene las dos partes, y su fecha es la
-- de la última que llegó; «Lo que Diseño entrega» dice además cuál falta. Lo que ya
-- estaba adjunto era la ficha del camión o tracto, que trae las medidas: queda como
-- MEDIDAS, y a esa OT le faltan las vistas. En producción no había ninguna el
-- 2026-12-03 (contado antes de escribir esto); si al aplicarla hay, el aviso dice
-- cuántas, y quien las subió puede quitar la que en verdad sea una vista y
-- adjuntarla en su parte.
--
-- Idempotente. `lo_que_debe_diseno` se cambia sobre el texto que tiene la base, sin
-- reescribirla entera; si ese texto no es el que conoce el repositorio, se detiene.
-- Los permisos de la función se vuelven a poner como estaban: `authenticated` y
-- `service_role`, nunca `anon`.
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
  'Solo en la ficha técnica (FICHA_VEHICULO): MEDIDAS, las medidas generales de la unidad; VISTAS, sus vistas (frontal, lateral, posterior y superior). La ficha está entregada con las dos (desde el 2026-12-03).';
comment on column public.ot_adjuntos.tipo is
  'ORDEN: el PDF de la orden. CRONOGRAMA: el Excel que Diseño carga. FICHA_VEHICULO: la ficha técnica de la unidad, que Diseño adjunta en dos partes (columna `parte`): medidas generales y vistas.';

-- 2. «Lo que Diseño entrega»: la ficha está cuando una OT tiene las dos partes ------------------
-- La función devuelve dos columnas más (cuándo quedaron las medidas y cuándo las
-- vistas), para que el aviso diga cuál falta. Un `create or replace` no cambia las
-- columnas de salida: se quita y se vuelve a crear con el texto que tiene la base,
-- cambiando solo cuatro trozos; si alguno no está exactamente una vez, se detiene
-- y no cambia nada. La ficha es de la unidad: con más de una OT sin anular en el
-- código (otro trabajo para la misma unidad, también el ya entregado), basta que
-- una tenga las dos partes, como antes bastaba una con ficha. Lo que no vale es
-- armarla a medias entre dos: las medidas en una OT y las vistas en otra no son
-- una ficha, porque quien abre una OT ve solo la mitad. Si ninguna está completa,
-- las dos columnas dicen qué tiene la más avanzada (a igualdad, la OT más nueva).
do $$
declare
  v_def text;
  t record;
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
  for t in
    select * from (values
      -- Las columnas de salida.
      ($v$por_vencer boolean)$v$,
       $v$por_vencer boolean, ficha_medidas_en timestamp with time zone, ficha_vistas_en timestamp with time zone)$v$),
      -- La ficha de cada OT, y de ahí la del código.
      ($v$  -- La OT del código (no anulada) y su ficha técnica: la más antigua.
  orden as (
    select pe.codigo, true as tiene_ot,
           min(a.creado_en) filter (where a.tipo = 'FICHA_VEHICULO') as ficha_en
      from pedido pe
      join public.unidades u on public.normalizar_codigo_interno(u.codigo_interno) = pe.codigo
      join public.ordenes_trabajo o on o.unidad_id = u.id and o.estado <> 'ANULADA'
      left join public.ot_adjuntos a on a.orden_id = o.id and a.tipo = 'FICHA_VEHICULO'
     group by pe.codigo
  ),$v$,
       $v$  -- ficha-medidas-y-vistas-2026-12-03: vale la OT que tiene la ficha más completa.
  orden as (
    select distinct on (x.codigo) x.codigo, true as tiene_ot, x.medidas_en, x.vistas_en
      from (
        select pe.codigo, o.id, o.creado_en as ot_en,
               min(a.creado_en) filter (where a.parte = 'MEDIDAS') as medidas_en,
               min(a.creado_en) filter (where a.parte = 'VISTAS') as vistas_en
          from pedido pe
          join public.unidades u on public.normalizar_codigo_interno(u.codigo_interno) = pe.codigo
          join public.ordenes_trabajo o on o.unidad_id = u.id and o.estado <> 'ANULADA'
          left join public.ot_adjuntos a on a.orden_id = o.id and a.tipo = 'FICHA_VEHICULO'
         group by pe.codigo, o.id, o.creado_en
      ) x
     -- Primero la que tiene más partes; entre las completas, la que lo estuvo antes;
     -- si ninguna lo está, la OT más nueva.
     order by x.codigo,
              (x.medidas_en is not null)::int + (x.vistas_en is not null)::int desc,
              case when x.medidas_en is not null and x.vistas_en is not null then greatest(x.medidas_en, x.vistas_en) end asc nulls last,
              x.ot_en desc, x.id
  ),$v$),
      -- Entregada con las dos partes, en la fecha de la última que llegó.
      ($v$         o.ficha_en,
$v$,
       $v$         case when o.medidas_en is not null and o.vistas_en is not null then greatest(o.medidas_en, o.vistas_en) end,
$v$),
      ($v$         ar.entregado_en is null and ar.comprometido >= v_hoy and ar.comprometido <= v_por_vencer
    from pedido pe$v$,
       $v$         ar.entregado_en is null and ar.comprometido >= v_hoy and ar.comprometido <= v_por_vencer,
         o.medidas_en, o.vistas_en
    from pedido pe$v$)
    ) as x(viejo, nuevo)
  loop
    if (length(v_def) - length(replace(v_def, t.viejo, ''))) <> length(t.viejo) then
      raise exception 'La función lo_que_debe_diseno de la base no es la que conoce el repositorio (no está una sola vez: %): revisarla antes de tocarla.',
        left(btrim(t.viejo), 60);
    end if;
    v_def := replace(v_def, t.viejo, t.nuevo);
  end loop;
  drop function public.lo_que_debe_diseno(text[]);
  execute v_def;
end $$;

-- Al quitarla y crearla de nuevo, los permisos vuelven a los de fábrica: se ponen
-- otra vez los que tenía en producción (comprobado el 2026-12-03).
revoke all on function public.lo_que_debe_diseno(text[]) from public, anon;
grant execute on function public.lo_que_debe_diseno(text[]) to authenticated, service_role;

comment on function public.lo_que_debe_diseno(text[]) is
  'Lo que Diseño entrega por código interno, punto por punto (ficha técnica de la OT, planos, materiales, etapas de Diseño y DXF): cuántos hay y desde cuándo. La ficha técnica va en dos partes (`ot_adjuntos.parte`): `ficha_medidas_en` y `ficha_vistas_en` dicen desde cuándo está cada una, y `ficha_en`, la fecha de la última cuando están las dos; con varias OT sin anular en el código vale la que tiene la ficha más completa, y las partes de dos OT no se suman (desde el 2026-12-03). Una fila por área (Maestranza y Producción, siempre las dos): si tiene su etapa de Diseño y cuál da la fecha, la fecha en que el área necesita el plano —el primer inicio de esa etapa— contra la subida del primer plano vigente, con su situación (A_TIEMPO, TARDE, PENDIENTE, VENCIDO, SIN_FECHA, ENTREGADO_SIN_FECHA), los días de atraso o los que faltan y si está por vencer, por fecha de Lima. Con varios juegos de planos mide el primero. La leen Diseño, Gerencia, Administración y los supervisores de área; el seguimiento por código (Almacén, Gerente de producción) no. Sin contenido de planos ni DXF ni importes.';
