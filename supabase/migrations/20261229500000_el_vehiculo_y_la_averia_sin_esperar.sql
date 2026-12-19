-- =============================================================================
-- EL VEHÍCULO ENTRA SIN ESPERAR SU OT Y LA AVERÍA SIN ESPERAR AL PADRÓN
-- (entrega 5C del plan «áreas conectadas pero independientes», aprobado por DKS
-- con las recomendaciones el 2026-12-16; decisiones 1 y 5)
-- -----------------------------------------------------------------------------
-- Dos puestos se quedaban parados esperando a otra área:
--
-- * Regla 14, `OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO`. Requerimientos no podía
--   registrar el ingreso a fabricación de un vehículo que llegaba antes de que
--   Administración cargara su OT: sin código interno ni OT, «el vehículo no entra
--   a trabajo». Ahora entra con su placa o su chasis, «OT por enlazar», y a
--   Administración le llega el pendiente: con la OT cargada, lo enlaza desde
--   Vehículos eligiendo el código. Si la unidad de la OT ya tiene esa placa o
--   ese chasis (en Clientes), se enlaza solo al cargarla o al dársela; la que
--   nace de una cotización no la tiene, así que lo común es el enlace a mano. Hasta entonces el vehículo no sale: su salida
--   pide la OT, el 100 % del avance y el visto de Tesorería, como siempre.
--
-- * Regla 35, `EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA`. Quien reportaba la avería de
--   un equipo que no está en el padrón tenía que esperar a que Mantenimiento lo
--   agregara. Ahora lo reporta como él lo nombra, con el área donde está,
--   «equipo por confirmar». Mantenimiento confirma cuál es del padrón antes de
--   atenderlo (si es nuevo, primero lo da de alta en Equipos). Lo provisional no
--   entra al padrón: el equipo no se para ni cuenta en su historia hasta que se
--   confirma (decisión 5).
--
-- Las dos pasan a «Avisa» sin motivo escrito: lo que entra «por enlazar» o «por
-- confirmar» ya dice qué falta. Con la regla de vuelta en «Frena», todo vuelve
-- a lo de antes.
--
-- Quién ve qué no cambia: Requerimientos registra el ingreso, Administración
-- (`ordenes.crear`) enlaza la OT, Mantenimiento (`averias.atender`) confirma el
-- equipo y Gerencia consulta.
-- =============================================================================

-- 0. La guarda: las funciones que se reescriben son las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "registrar_ingreso_vehiculo/11": "c9ad5a1002e750e63592deef0243f678",
    "anular_registro_vehiculo/2": "410ea76cb043c12fd1738ffc7a695538",
    "vehiculo_lo_que_falta_para_salir/2": "c4cc620bdcd635248d22fcae493b48f7",
    "vehiculos_estado_de_salida/1": "df877340c1a7bd33820e6f1368425a30",
    "registrar_salida_al_arenado/4": "53e9fac650cba4c57dc1283f3851317e",
    "fn_vehiculo_guardia/0": "54e7af0bc88cccf59ae4fef159f7525b",
    "fn_vehiculo_vinculo_fijo/0": "53a830215c7245734fb3a6280bfc7f29",
    "averias_reportar/7": "fc6a7d2202de622749f46446111b7822",
    "averias_atender/2": "5ec7c6f308d879f595524a307e4763e1",
    "averias_cerrar/3": "c324b6da770d7197800c497157686ef5",
    "averias_anular/2": "d54b67d6154b31a7a9fe043cd7e34f13",
    "averias_visibles/2": "cdac50bad24e5e84bbe1767c475da157",
    "fn_averia_guardia/0": "983c240f8079454eefa564a5f5253044"
  }';
  f record;
begin
  for f in select p.proname || '/' || p.pronargs as clave, md5(replace(p.prosrc, E'\r', '')) as huella, p.prosrc
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas)) loop
    -- Volver a correr la migración encuentra su propio texto, que lleva esta marca.
    if f.huella <> conocidas->>f.clave and f.prosrc not like '%vehiculo-y-averia-sin-esperar-2026-12-19%' then
      raise exception 'La función % no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
        f.clave, f.huella;
    end if;
  end loop;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas))) <> 13 then
    raise exception 'Faltan funciones de vehículos o de averías: esta base no tiene las migraciones anteriores.';
  end if;
end $$;

-- 1. Lo que guarda cada uno -------------------------------------------------------------------------
alter table public.registro_vehiculos add column if not exists ot_por_enlazar boolean not null default false;
alter table public.registro_vehiculos add column if not exists enlazado_en timestamptz;
-- Sin índice: (a) ninguna pantalla filtra por quién enlazó; (b) son pocas filas;
-- (c) las cuentas no se borran (skill `datos`, «Lo que ya se midió»).
alter table public.registro_vehiculos add column if not exists enlazado_por uuid references public.usuarios(id);
comment on column public.registro_vehiculos.ot_por_enlazar is
  'Regla 14 de «Entre áreas»: entró a fabricación con su placa o su chasis, sin código interno ni OT. Administración la enlaza con su OT; hasta entonces no sale. Migración 20261229500000.';
comment on column public.registro_vehiculos.enlazado_en is
  'Cuándo el ingreso «OT por enlazar» quedó con su código y su OT: desde Vehículos, o solo si su unidad ya tenía esa placa o ese chasis.';

alter table public.averias alter column equipo_id drop not null;
alter table public.averias add column if not exists equipo_por_confirmar text;
alter table public.averias add column if not exists equipo_confirmado_en timestamptz;
-- Sin índice, por lo mismo que `enlazado_por`.
alter table public.averias add column if not exists equipo_confirmado_por uuid references public.usuarios(id);
comment on column public.averias.equipo_por_confirmar is
  'Regla 35 de «Entre áreas»: el equipo que no estaba en el padrón, como lo nombró quien reportó. Mantenimiento confirma cuál es antes de atenderlo, y no cambia. Migración 20261229500000.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_registro_vehiculos_ot_por_enlazar'
                    and conrelid = 'public.registro_vehiculos'::regclass) then
    alter table public.registro_vehiculos add constraint ck_registro_vehiculos_ot_por_enlazar check (
      (not ot_por_enlazar or (motivo = 'FABRICACION' and orden_id is null and coalesce(placa, chasis) is not null))
      and ((enlazado_en is null) = (enlazado_por is null))
      and (enlazado_en is null or (not ot_por_enlazar and orden_id is not null)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ck_averias_equipo_o_escrito'
                    and conrelid = 'public.averias'::regclass) then
    alter table public.averias add constraint ck_averias_equipo_o_escrito check (
      (equipo_id is not null or char_length(btrim(coalesce(equipo_por_confirmar, ''))) between 3 and 200)
      and (equipo_por_confirmar is null or char_length(btrim(equipo_por_confirmar)) between 3 and 200)
      and ((equipo_confirmado_en is null) = (equipo_confirmado_por is null))
      and (equipo_confirmado_en is null or (equipo_id is not null and equipo_por_confirmar is not null)));
  end if;
end $$;

-- 2. Las guardias de las tablas dejan pasar el enlace y la confirmación, y nada más ---------------
-- Lo que dijo el ingreso y lo que dijo el reporte sigue sin cambiar; el ingreso
-- «OT por enlazar» recibe una vez su código, su unidad y su OT, y el reporte
-- con el equipo por confirmar recibe una vez su equipo y el área de ese equipo.
CREATE OR REPLACE FUNCTION public.fn_vehiculo_guardia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  -- Regla 14: el ingreso «OT por enlazar» recibe una sola vez su código, su
  -- unidad y su OT (`vehiculo_enlazar_su_ot`), mientras sigue en la planta.
  v_enlace boolean := tg_op = 'UPDATE' and coalesce(old.ot_por_enlazar, false) and not coalesce(new.ot_por_enlazar, true)
                      and old.orden_id is null and new.orden_id is not null and new.enlazado_en is not null
                      and old.salida_en is null and old.anulado_en is null;
begin
  if tg_op = 'DELETE' then
    raise exception 'Un registro de vehículo no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.anulado_en is not null then
    raise exception 'Ese registro de vehículo está anulado: queda como evidencia.' using errcode = 'check_violation';
  end if;
  if row(new.placa, new.chasis, case when v_enlace and old.codigo_interno is null then null else new.codigo_interno end, new.unidad, new.empresa, new.motivo, new.ingreso_en,
         new.observacion_ingreso, new.ingreso_por, new.creado_en)
     is distinct from row(old.placa, old.chasis, old.codigo_interno, old.unidad, old.empresa, old.motivo, old.ingreso_en,
         old.observacion_ingreso, old.ingreso_por, old.creado_en) then
    raise exception 'El ingreso del vehículo ya quedó registrado: si está mal, anúlalo y regístralo de nuevo.'
      using errcode = 'check_violation';
  end if;
  if not v_enlace
     and row(new.ot_por_enlazar, new.enlazado_en, new.enlazado_por) is distinct from row(old.ot_por_enlazar, old.enlazado_en, old.enlazado_por) then
    raise exception 'El ingreso del vehículo se enlaza con su OT una sola vez: si está mal, anúlalo y regístralo de nuevo.'
      using errcode = 'check_violation';
  end if;
  if old.salida_en is not null
     and row(new.salida_en, new.salida_por, new.observacion_salida) is distinct from row(old.salida_en, old.salida_por, old.observacion_salida) then
    raise exception 'La salida del vehículo ya quedó registrada y no se corrige.' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_vehiculo_vinculo_fijo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
begin
  -- Regla 14: el enlace con su OT, una sola vez y sin cambiar la unidad que ya tenía.
  if row(new.unidad_id, new.orden_id) is distinct from row(old.unidad_id, old.orden_id)
     and not (old.ot_por_enlazar and not new.ot_por_enlazar and old.orden_id is null and new.orden_id is not null
              and new.enlazado_en is not null and old.salida_en is null and old.anulado_en is null
              and (old.unidad_id is null or old.unidad_id = new.unidad_id)) then
    raise exception 'El ingreso del vehículo ya quedó atado a su código y su OT: si está mal, anúlalo y regístralo de nuevo.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_averia_guardia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  -- Lo que dijo quien reportó: no cambia nunca.
  v_reporte constant text[] := array['id', 'numero', 'equipo_id', 'tipo', 'detiene_trabajo', 'riesgo_personas',
                                     'descripcion', 'area_id', 'registrado_por', 'creado_en', 'paro_al_reportar',
                                     'equipo_por_confirmar'];
  -- Regla 35: Mantenimiento confirma una sola vez qué equipo del padrón es, y el
  -- área pasa a la del equipo (`averias_confirmar_equipo`).
  v_confirma boolean := tg_op = 'UPDATE' and old.equipo_id is null and new.equipo_id is not null
                        and old.equipo_confirmado_en is null and new.equipo_confirmado_en is not null
                        and new.estado = old.estado and old.estado in ('REPORTADA', 'EN_ATENCION');
  v_suelta  text[];
  v_paro    constant text[] := array['paro_el_equipo', 'equipo_estado_antes', 'equipo_nota_antes', 'equipo_parado_desde'];
  v_paso    text := old.estado || '>' || new.estado;
begin
  if tg_op = 'DELETE' then
    raise exception 'Un reporte de avería no se borra: Mantenimiento lo anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.estado = 'ANULADA' then
    raise exception 'El reporte % está anulado: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  if old.estado = 'CONFIRMADA' then
    raise exception 'El reporte % ya está cerrado y confirmado: queda como evidencia. Si el equipo vuelve a fallar, se reporta de nuevo.', old.numero
      using errcode = 'check_violation';
  end if;
  v_suelta := case when v_confirma then array['equipo_id', 'area_id', 'equipo_confirmado_en', 'equipo_confirmado_por']
                   else array[]::text[] end;
  if (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_reporte) k where k <> all(v_suelta))
     is distinct from (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_reporte) k where k <> all(v_suelta)) then
    raise exception 'Lo que dice el reporte % no se corrige: si está mal, Mantenimiento lo anula con su motivo y se reporta de nuevo.', old.numero
      using errcode = 'check_violation';
  end if;
  if not v_confirma
     and (new.equipo_confirmado_en, new.equipo_confirmado_por) is distinct from (old.equipo_confirmado_en, old.equipo_confirmado_por) then
    raise exception 'El equipo del reporte % lo confirma Mantenimiento una sola vez, al atenderlo.', old.numero
      using errcode = 'check_violation';
  end if;
  -- El paro del equipo lo mueven solo las funciones que lo saben: el cierre, la
  -- reapertura y el traspaso al otro reporte que detiene el trabajo.
  if (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_paro) k)
     is distinct from (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_paro) k)
     and coalesce(current_setting('averias.cambia_el_paro', true), '') <> old.id::text then
    raise exception 'El paro del equipo no se corrige a mano en el reporte %: lo mueven el cierre y la anulación.', old.numero
      using errcode = 'check_violation';
  end if;

  -- Quién escribió el diagnóstico y cuándo los pone la base, cada vez que cambia.
  if new.diagnostico is distinct from old.diagnostico then
    new.diagnostico_por := coalesce(public.usuario_actual(), new.diagnostico_por);
    new.diagnostico_en := now();
  else
    new.diagnostico_por := old.diagnostico_por;
    new.diagnostico_en := old.diagnostico_en;
  end if;

  if new.estado = old.estado then
    -- Sin cambiar de paso, solo se corrige el diagnóstico mientras se atiende.
    if (to_jsonb(new) - v_paro - v_suelta - 'diagnostico' - 'diagnostico_por' - 'diagnostico_en' - 'actualizado_en')
       is distinct from (to_jsonb(old) - v_paro - v_suelta - 'diagnostico' - 'diagnostico_por' - 'diagnostico_en' - 'actualizado_en')
       or (new.diagnostico is distinct from old.diagnostico and old.estado <> 'EN_ATENCION') then
      raise exception 'El reporte % no se cambia así: sigue su camino (atender, cerrar, confirmar).', old.numero using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if v_paso not in ('REPORTADA>EN_ATENCION', 'REPORTADA>ANULADA', 'EN_ATENCION>CERRADA', 'EN_ATENCION>ANULADA',
                    'CERRADA>CONFIRMADA', 'CERRADA>EN_ATENCION') then
    raise exception 'El reporte % está %: no pasa a %.', old.numero,
      case old.estado when 'REPORTADA' then 'reportado' when 'EN_ATENCION' then 'en atención' when 'CERRADA' then 'cerrado' else lower(old.estado) end,
      case new.estado when 'REPORTADA' then 'reportado' when 'EN_ATENCION' then 'en atención' when 'CERRADA' then 'cerrado'
                      when 'CONFIRMADA' then 'confirmado' when 'ANULADA' then 'anulado' else lower(new.estado) end
      using errcode = 'check_violation';
  end if;

  -- Quién y cuándo los pone la base, venga de donde venga el UPDATE.
  if v_paso = 'REPORTADA>EN_ATENCION' then
    new.atendida_por := coalesce(public.usuario_actual(), new.atendida_por);
    new.atendida_en := now();
  elsif v_paso = 'EN_ATENCION>CERRADA' then
    new.cerrada_por := coalesce(public.usuario_actual(), new.cerrada_por);
    new.cerrada_en := now();
  elsif v_paso = 'CERRADA>CONFIRMADA' then
    new.confirmada_en := now();
  elsif v_paso = 'CERRADA>EN_ATENCION' then
    new.veces_reabierta := old.veces_reabierta + 1;
    new.reabierta_en := now();
    new.cerrada_por := null;
    new.cerrada_en := null;
    new.trabajo_hecho := null;
    new.horas_parado := null;
  end if;
  if v_paso in ('CERRADA>CONFIRMADA', 'CERRADA>EN_ATENCION')
     and not public.averias_puede_confirmar(old.registrado_por, old.area_id) then
    raise exception 'Si quedó bien lo confirma quien reportó la avería; si ya no tiene cuenta, el responsable del área o Mantenimiento.'
      using errcode = 'insufficient_privilege';
  end if;

  -- La anulación se sella aquí y no solo en la función que anula.
  if new.estado = 'ANULADA' then
    if char_length(btrim(coalesce(new.motivo_anulacion, ''))) < 10 then
      raise exception 'Para anular el reporte % escribe el motivo (al menos 10 letras).', old.numero using errcode = 'check_violation';
    end if;
    new.motivo_anulacion := btrim(new.motivo_anulacion);
    new.anulado_por := coalesce(public.usuario_actual(), new.anulado_por);
    new.anulado_en := now();
  elsif (new.anulado_por, new.anulado_en, new.motivo_anulacion) is distinct from (old.anulado_por, old.anulado_en, old.motivo_anulacion) then
    raise exception 'El reporte % no está anulado: quién, cuándo y el motivo se anotan solo al anularlo.', old.numero using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

-- 3. El ingreso, la salida y la anulación del vehículo; el reporte, la atención y la anulación de la avería ---
-- Las mismas funciones, con lo de la regla 14 y la 35 marcado en sus comentarios.
CREATE OR REPLACE FUNCTION public.registrar_ingreso_vehiculo(p_id uuid, p_placa text, p_chasis text, p_codigo_interno text, p_unidad text, p_empresa text, p_motivo text, p_ingreso_en timestamp with time zone, p_observacion text, p_fotos jsonb, p_orden uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_placa   text := public.normalizar_placa(p_placa);
  v_chasis  text := nullif(upper(btrim(coalesce(p_chasis, ''))), '');
  v_codigo  text := nullif(btrim(coalesce(p_codigo_interno, '')), '');
  v_unidad_texto  text := btrim(coalesce(p_unidad, ''));
  v_empresa text := btrim(coalesce(p_empresa, ''));
  v_cuando  timestamptz := coalesce(p_ingreso_en, now());
  v_actual  public.registro_vehiculos%rowtype;
  v_clave   text;
  v_unidad  public.unidades%rowtype;
  v_ot      public.ordenes_trabajo%rowtype;
  v_orden   uuid;
  -- Regla 14: entra a fabricación sin código ni OT, con su placa o su chasis.
  v_por_enlazar boolean := false;
  v_calza   record;
  v_trabajo text := case p_motivo when 'MANTENIMIENTO' then 'mantenimiento' when 'GARANTIA' then 'garantía' end;
  -- Sin OT, la huella es la de 20261022194000: un reintento de la pantalla de
  -- antes se sigue reconociendo.
  v_envio   jsonb := jsonb_build_array(p_placa, p_chasis, p_codigo_interno, p_unidad, p_empresa, p_motivo, p_ingreso_en, p_observacion, p_fotos)
                     || case when p_orden is null then '[]'::jsonb else jsonb_build_array(p_orden) end;
begin
  perform public.exigir_permiso('vehiculos.registrar');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del ingreso.' using errcode = 'check_violation';
  end if;
  if p_motivo is null or p_motivo not in ('FABRICACION', 'MANTENIMIENTO', 'GARANTIA', 'ARENADO', 'COCHERA', 'OTRO') then
    raise exception 'Elige el motivo del ingreso.' using errcode = 'check_violation';
  end if;

  -- Un reintento con el mismo p_id devuelve el ingreso que ya entró.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_actual from public.registro_vehiculos where id = p_id;
  if found then
    if v_actual.ingreso_por = public.usuario_actual() then
      if public.mismo_envio(p_id, 'INGRESO', v_envio) then return p_id; end if;
      raise exception 'Este ingreso ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
    end if;
    raise exception 'Este ingreso ya existe con otros datos. Recarga antes de intentar de nuevo.';
  end if;

  if p_orden is not null and v_trabajo is null then
    raise exception 'La OT se elige solo para mantenimiento o garantía: los demás motivos entran por el código interno o la placa.'
      using errcode = 'check_violation';
  end if;

  if v_trabajo is not null then
    -- Mantenimiento y garantía: por el número de su OT.
    if p_orden is null then
      raise exception 'Elige la OT de %: el vehículo entra por el número de su OT. Si la ventana no la ofrece, recarga la pantalla.', v_trabajo
        using errcode = 'check_violation';
    end if;
    select * into v_ot from public.ordenes_trabajo where id = p_orden;
    if not found then
      raise exception 'No se encontró esa OT: recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if v_ot.tipo_trabajo::text <> p_motivo then
      raise exception 'La OT % no es de %: elige una OT de %.', v_ot.numero, v_trabajo, v_trabajo
        using errcode = 'check_violation';
    end if;
    if v_ot.estado = 'ANULADA' then
      raise exception 'La OT % está anulada: con ella no entra ningún vehículo.', v_ot.numero using errcode = 'check_violation';
    end if;
    if public.orden_garantia_terminada(v_ot.id) and not public.ot_con_su_vehiculo_en_el_arenado(v_ot.id) then
      raise exception 'El trabajo de la OT % ya está terminado: con ella no vuelve a entrar el vehículo.', v_ot.numero
        using errcode = 'check_violation';
    end if;
    -- Dos pestañas con la misma OT (sin unidad, cada una con su placa) entraban
    -- las dos: el candado de arriba es por el envío, no por la OT.
    perform pg_advisory_xact_lock(hashtextextended('ingreso-de-la-ot:' || v_ot.id::text, 0));
    if exists (select 1 from public.registro_vehiculos
                where orden_id = v_ot.id and salida_en is null and anulado_en is null) then
      raise exception 'El vehículo de la OT % ya está en la planta: marca primero su salida.', v_ot.numero
        using errcode = 'unique_violation';
    end if;
    v_orden := v_ot.id;
    v_codigo := public.codigo_de_la_ot(v_ot.numero);
    if v_ot.unidad_id is not null then
      select * into v_unidad from public.unidades where id = v_ot.unidad_id;
      if exists (select 1 from public.registro_vehiculos
                  where unidad_id = v_unidad.id and salida_en is null and anulado_en is null) then
        raise exception 'El vehículo de la OT % ya está en la planta: marca primero su salida.', v_ot.numero
          using errcode = 'unique_violation';
      end if;
      v_placa := coalesce(v_placa, public.normalizar_placa(v_unidad.placa));
      v_chasis := coalesce(v_chasis, nullif(upper(btrim(coalesce(v_unidad.numero_chasis, ''))), ''));
      v_unidad_texto := coalesce(nullif(btrim(coalesce(public.vehiculo_descripcion_de_unidad(v_unidad.id), '')), ''), v_unidad_texto);
    elsif coalesce(v_placa, v_chasis) is null then
      raise exception 'Anota la placa o el número de chasis: la OT % no tiene su unidad registrada.', v_ot.numero
        using errcode = 'check_violation';
    elsif exists (
            select 1 from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
             where o.id <> v_ot.id and o.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
               and not (o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') and public.orden_garantia_terminada(o.id))
               and ((v_placa is not null and public.normalizar_placa(u.placa) = v_placa)
                 or (v_chasis is not null and upper(btrim(coalesce(u.numero_chasis, ''))) = v_chasis))) then
      -- La placa escrita a mano es de una unidad con OT en el taller: entraba
      -- como mantenimiento y salía sin el 100 % de su fabricación, como en la cochera.
      raise exception 'Esa placa o ese chasis es de un vehículo con OT en el taller: entra con su motivo y su código interno o su OT.'
        using errcode = 'check_violation';
    end if;
    -- El cliente de la unidad; si la unidad no lo tiene, el de la OT.
    select cl.razon_social into v_empresa
      from public.clientes cl where cl.id = coalesce(v_unidad.cliente_id, v_ot.cliente_id);
    v_empresa := coalesce(nullif(btrim(coalesce(v_empresa, '')), ''), btrim(coalesce(p_empresa, '')));
  elsif public.vehiculo_motivo_exige_codigo(p_motivo) then
    -- Fabricación y retorno del arenado: por el código interno de la unidad.
    if v_codigo is null then
      -- Regla 14 de «Entre áreas»: a fabricación entra sin código interno ni OT,
      -- con su placa o su chasis, «OT por enlazar». Administración la enlaza al
      -- cargar la OT. Con la regla en «Frena», como antes.
      if p_motivo = 'FABRICACION' and coalesce(v_placa, v_chasis) is not null then
        v_por_enlazar := public.entre_areas_deja_seguir('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', p_id,
          'Vehículo de ' || case when v_placa is not null then 'placa ' || v_placa else 'chasis ' || v_chasis end,
          null, null,
          'Entró a fabricación sin código interno ni OT: ' || left(coalesce(nullif(v_unidad_texto, ''), 'vehículo'), 120)
            || ' de ' || left(coalesce(nullif(v_empresa, ''), 'su dueño'), 120) || '.');
      end if;
      if not v_por_enlazar then
        raise exception 'Elige el código interno del vehículo: para % entra solo un vehículo con código interno y OT.',
          case p_motivo when 'FABRICACION' then 'fabricación' else 'el retorno del arenado' end
          using errcode = 'check_violation';
      end if;
      -- La placa o el chasis de una unidad con OT en el taller entra por su OT:
      -- por enlazar, quedaría fuera del avance. Si es de mantenimiento o de
      -- garantía, por ese motivo; si tiene su código, eligiéndolo. La unidad
      -- que todavía no tiene código sí entra por enlazar: se enlaza sola cuando
      -- Administración le da su código (`trg_unidad_enlaza_el_vehiculo_que_espera`).
      select u.codigo_interno as codigo, o.numero, o.tipo_trabajo into v_calza
        from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
       where o.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
         and not (o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') and public.orden_garantia_terminada(o.id))
         and ((v_placa is not null and public.normalizar_placa(u.placa) = v_placa)
           or (v_chasis is not null and upper(btrim(coalesce(u.numero_chasis, ''))) = v_chasis))
       order by (o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA')) desc,
                (public.normalizar_codigo_interno(u.codigo_interno) is not null) desc, o.creado_en desc
       limit 1;
      if found and v_calza.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') then
        raise exception 'Esa placa o ese chasis es del vehículo de la OT % de %: entra con el motivo % y esa OT.',
          v_calza.numero,
          case v_calza.tipo_trabajo when 'MANTENIMIENTO' then 'mantenimiento' else 'garantía' end,
          case v_calza.tipo_trabajo when 'MANTENIMIENTO' then 'Mantenimiento' else 'Garantía' end
          using errcode = 'check_violation';
      elsif found and public.normalizar_codigo_interno(v_calza.codigo) is not null then
        raise exception 'Esa placa o ese chasis es del vehículo con el código % y la OT %: elígelo en «Código interno».',
          public.normalizar_codigo_interno(v_calza.codigo), v_calza.numero
          using errcode = 'check_violation';
      end if;
    end if;
    if not v_por_enlazar then
    v_clave := upper(regexp_replace(v_codigo, '[^A-Za-z0-9]', '', 'g'));
    select u.* into v_unidad from public.unidades u
     where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '[^A-Za-z0-9]', '', 'g')) = v_clave
       and u.activo
     limit 1;
    if not found then
      raise exception 'El código interno % no es de ninguna unidad: el código nace cuando se aprueba la cotización y Administración carga su OT.',
        v_codigo using errcode = 'check_violation';
    end if;
    -- La unidad con una OT de mantenimiento o de garantía abierta entra por esa
    -- OT, también al volver del arenado: por el código quedaba atada a su OT de
    -- fabricación y salía sin que Administración diera por terminado el trabajo
    -- (lo vio el auditor de funcionamiento). Como en 20261021120000 con la
    -- garantía: mientras esté abierta, manda ella.
    select o.* into v_ot from public.ordenes_trabajo o
     where o.unidad_id = v_unidad.id and o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and o.estado <> 'ANULADA'
       and not public.orden_garantia_terminada(o.id)
     order by o.creado_en desc limit 1;
    if found then
      raise exception 'El vehículo del código % tiene abierta la OT % de %: entra con el motivo % y esa OT, también al volver del arenado.',
        v_codigo, v_ot.numero,
        case v_ot.tipo_trabajo when 'MANTENIMIENTO' then 'mantenimiento' else 'garantía' end,
        case v_ot.tipo_trabajo when 'MANTENIMIENTO' then 'Mantenimiento' else 'Garantía' end
        using errcode = 'check_violation';
    end if;
    -- Salió al arenado con su OT de mantenimiento o de garantía y esa OT se dio
    -- por terminada mientras estaba fuera: vuelve por ella, no por el código.
    select o.* into v_ot
      from (select r.orden_id, r.sale_al_arenado from public.registro_vehiculos r
             where r.unidad_id = v_unidad.id and r.anulado_en is null
             order by (r.salida_en is null) desc, r.ingreso_en desc, r.salida_en desc limit 1) ult
      join public.ordenes_trabajo o on o.id = ult.orden_id
     where ult.sale_al_arenado and o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and o.estado <> 'ANULADA';
    if found then
      raise exception 'El vehículo del código % salió al arenado con la OT % de %: vuelve con el motivo % y esa OT.',
        v_codigo, v_ot.numero,
        case v_ot.tipo_trabajo when 'MANTENIMIENTO' then 'mantenimiento' else 'garantía' end,
        case v_ot.tipo_trabajo when 'MANTENIMIENTO' then 'Mantenimiento' else 'Garantía' end
        using errcode = 'check_violation';
    end if;
    select o.id into v_orden from public.ordenes_trabajo o
     where o.unidad_id = v_unidad.id and o.estado <> 'ANULADA'
       and o.tipo_trabajo not in ('MANTENIMIENTO', 'GARANTIA')
     order by o.creado_en desc limit 1;
    if v_orden is null then
      raise exception 'El código interno % no tiene una OT vigente: sin OT el vehículo no entra a trabajo. Si viene por mantenimiento o garantía, elige ese motivo y su OT.', v_codigo
        using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.registro_vehiculos
                where unidad_id = v_unidad.id and salida_en is null and anulado_en is null) then
      raise exception 'El vehículo del código % ya está en la planta: marca primero su salida.', v_codigo
        using errcode = 'unique_violation';
    end if;
    v_codigo := public.normalizar_codigo_interno(v_unidad.codigo_interno);
    v_placa := coalesce(v_placa, public.normalizar_placa(v_unidad.placa));
    v_chasis := coalesce(v_chasis, nullif(upper(btrim(coalesce(v_unidad.numero_chasis, ''))), ''));
    v_unidad_texto := public.vehiculo_descripcion_de_unidad(v_unidad.id);
    -- El cliente de la unidad; si la unidad no lo tiene, el de su OT.
    select cl.razon_social into v_empresa
      from public.ordenes_trabajo o join public.clientes cl on cl.id = coalesce(v_unidad.cliente_id, o.cliente_id)
     where o.id = v_orden;
    v_empresa := coalesce(nullif(btrim(coalesce(v_empresa, '')), ''), btrim(coalesce(p_empresa, '')));
    end if;
  elsif coalesce(v_placa, v_chasis, v_codigo) is null then
    raise exception 'Anota la placa, el número de chasis o el código interno: sin eso no se sabe qué vehículo entró.'
      using errcode = 'check_violation';
  elsif v_codigo is not null and exists (
          select 1 from public.ordenes_trabajo o
           where o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and o.estado <> 'ANULADA'
             and not public.orden_garantia_terminada(o.id)
             and public.codigo_de_la_ot(o.numero) = public.normalizar_codigo_interno(v_codigo)) then
    -- La OT de mantenimiento o de garantía escrita como código en la cochera.
    raise exception 'La % es de un trabajo en el taller: elige el motivo (mantenimiento o garantía) y su OT.',
      public.normalizar_codigo_interno(v_codigo) using errcode = 'check_violation';
  elsif v_codigo is not null and public.es_codigo_de_ot(v_codigo) then
    -- Otro número de OT (una que no existe, una ya terminada o el número solo):
    -- por Cochera u «Otro» el código es el de la unidad. Escrito así, pasaba a la
    -- lista de todos los formularios como si fuera una OT (auditor de realización).
    raise exception '% tiene la forma del número de una OT: por Cochera u «Otro» se anota el código interno de la unidad, o nada. Si el vehículo viene a trabajo, elige su motivo y su OT.',
      public.normalizar_codigo_interno(v_codigo) using errcode = 'check_violation';
  elsif v_codigo is not null and exists (
          select 1 from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
           where o.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
             and not (o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') and public.orden_garantia_terminada(o.id))
             and upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '[^A-Za-z0-9]', '', 'g'))
               = upper(regexp_replace(v_codigo, '[^A-Za-z0-9]', '', 'g'))) then
    -- Un código con OT en el taller que entra como cochera u «otro» se saltaría
    -- la regla: no figuraría en la planta y saldría sin el 100 % ni Tesorería.
    -- El vehículo ya entregado sí vuelve a la cochera, por código o por placa.
    raise exception 'El código interno % es de un vehículo con OT en el taller: elige el motivo del trabajo (fabricación, mantenimiento, garantía o arenado).',
      v_codigo using errcode = 'check_violation';
  elsif exists (
          select 1 from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
           where o.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
             and not (o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') and public.orden_garantia_terminada(o.id))
             and ((v_placa is not null and public.normalizar_placa(u.placa) = v_placa)
               or (v_chasis is not null and upper(btrim(coalesce(u.numero_chasis, ''))) = v_chasis))) then
    -- Lo mismo por la placa o el chasis.
    raise exception 'Ese vehículo tiene una OT en el taller: elige el motivo del trabajo y su código interno o su OT.'
      using errcode = 'check_violation';
  end if;

  if v_placa is not null and char_length(v_placa) not between 3 and 15 then
    raise exception 'La placa % no parece válida.', v_placa using errcode = 'check_violation';
  end if;
  if v_chasis is not null and char_length(v_chasis) not between 3 and 40 then
    raise exception 'El número de chasis va de 3 a 40 caracteres.' using errcode = 'check_violation';
  end if;
  if v_codigo is not null and char_length(v_codigo) not between 2 and 60 then
    raise exception 'El código interno va de 2 a 60 caracteres.' using errcode = 'check_violation';
  end if;
  if char_length(v_unidad_texto) not between 2 and 120 then
    raise exception 'Describe el vehículo: tipo, marca o carrocería.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_empresa, '')) not between 2 and 160 then
    raise exception 'Anota la empresa o el dueño del vehículo.' using errcode = 'check_violation';
  end if;
  if v_cuando > now() + interval '5 minutes' then
    raise exception 'La hora de ingreso no puede ser futura.' using errcode = 'check_violation';
  end if;
  if v_cuando < now() - interval '30 days' then
    raise exception 'Solo se registran ingresos de los últimos 30 días.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_observacion, '')) > 500 then
    raise exception 'La observación pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  -- Por cochera u «otro» con el código de una unidad: se anota la unidad. Sin
  -- eso el mismo vehículo podía estar dos veces en la planta —en cochera y en
  -- trabajo— y salir por el registro de cochera, sin el avance ni Tesorería.
  if v_unidad.id is null and v_orden is null and v_codigo is not null then
    select u.* into v_unidad from public.unidades u
     where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '[^A-Za-z0-9]', '', 'g'))
           = upper(regexp_replace(v_codigo, '[^A-Za-z0-9]', '', 'g'))
       and u.activo
     limit 1;
    if v_unidad.id is not null and exists (select 1 from public.registro_vehiculos
                                            where unidad_id = v_unidad.id and salida_en is null and anulado_en is null) then
      raise exception 'El vehículo del código % ya está en la planta: marca primero su salida.', v_codigo
        using errcode = 'unique_violation';
    end if;
  end if;
  if v_placa is not null and exists (select 1 from public.registro_vehiculos
                                       where placa = v_placa and salida_en is null and anulado_en is null) then
    raise exception 'El vehículo de placa % ya está en la planta: marca primero su salida.', v_placa
      using errcode = 'unique_violation';
  end if;
  if v_chasis is not null and exists (select 1 from public.registro_vehiculos
                                        where chasis = v_chasis and salida_en is null and anulado_en is null) then
    raise exception 'El chasis % ya está en la planta: marca primero su salida.', v_chasis
      using errcode = 'unique_violation';
  end if;

  insert into public.registro_vehiculos
    (id, placa, chasis, codigo_interno, unidad, empresa, motivo, ingreso_en, observacion_ingreso, ingreso_por,
     unidad_id, orden_id, ot_por_enlazar)
  values
    (p_id, v_placa, v_chasis, v_codigo, v_unidad_texto, v_empresa, p_motivo, v_cuando,
     nullif(btrim(coalesce(p_observacion, '')), ''), public.usuario_actual(),
     v_unidad.id, v_orden, v_por_enlazar);
  perform public.vehiculo_anotar_fotos(p_id, 'INGRESO', p_fotos);
  perform public.anotar_envio(p_id, 'INGRESO', v_envio);
  return p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vehiculo_lo_que_falta_para_salir(p_registro uuid, p_con_tesoreria boolean)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_reg     public.registro_vehiculos%rowtype;
  v_orden   public.ordenes_trabajo%rowtype;
  v_avance  integer;
  v_ultima  text;
begin
  select * into v_reg from public.registro_vehiculos where id = p_registro;
  -- Regla 14: sin su OT no se sabe qué trabajo debe terminar. Sale cuando
  -- Administración la enlace, como los demás.
  if found and v_reg.ot_por_enlazar then
    return 'El vehículo entró con la OT por enlazar: Administración la enlaza con su OT, y después sale con el 100 % del avance y el visto de Tesorería.';
  end if;
  if not found or not public.vehiculo_motivo_exige_codigo(v_reg.motivo) or v_reg.codigo_interno is null then
    return null;
  end if;
  select * into v_orden from public.ordenes_trabajo where id = v_reg.orden_id;
  if v_orden.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then
    -- Anulada con el vehículo adentro (Gerencia la rechazó): ya no hay
    -- trabajo que terminar, y esperarlo lo dejaría en la planta para siempre.
    -- Sale como los demás, con el visto de Tesorería, que ve si hay algo que
    -- cobrar.
    if v_orden.estado = 'ANULADA' then
      null;
    elsif v_orden.estado = 'BORRADOR' then
      return case v_orden.tipo_trabajo
        when 'GARANTIA' then format('La OT de garantía %s espera la aprobación de Gerencia; después, Administración la da por terminada cuando el taller avise.', v_orden.numero)
        else format('La OT de mantenimiento %s espera la aprobación de Gerencia; después, Administración da por terminado el mantenimiento cuando el taller avise.', v_orden.numero) end;
    elsif not public.orden_garantia_terminada(v_orden.id) then
      return case v_orden.tipo_trabajo
        when 'GARANTIA' then format('Administración todavía no da por terminada la garantía de la OT %s: la salida se habilita cuando la marque.', v_orden.numero)
        else format('Administración todavía no da por terminado el mantenimiento de la OT %s: la salida se habilita cuando lo marque.', v_orden.numero) end;
    end if;
  else
    v_avance := public.vehiculo_avance_del_codigo(v_reg.codigo_interno);
    if v_avance < 100 then
      return format('El código %s va en %s %%: la salida se habilita con el 100 %% del avance.', v_reg.codigo_interno, v_avance);
    end if;
  end if;
  if p_con_tesoreria then
    select r.estado into v_ultima from public.registro_vehiculo_revisiones r
     where r.registro_id = p_registro order by r.creado_en desc limit 1;
    if v_ultima is null then
      return 'Falta la aprobación de Tesorería: pídele la revisión de la salida.';
    elsif v_ultima = 'PENDIENTE' then
      return 'Falta la aprobación de Tesorería: tu pedido de revisión está esperando su respuesta.';
    elsif v_ultima = 'OBSERVADA' then
      return 'Tesorería observó la salida: atiende su observación y vuelve a pedirle la revisión.';
    end if;
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vehiculos_estado_de_salida(p_registros uuid[])
 RETURNS TABLE(registro_id uuid, exige boolean, avance integer, tesoreria text, falta_para_pedir text, falta_para_salir text, garantia_ot text, garantia_estado text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('vehiculos.ver') or public.tiene_permiso('vehiculos.registrar')) then
    raise exception 'No tiene permiso para consultar los vehículos.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(array_length(p_registros, 1), 0) > 500 then
    raise exception 'Se consultan hasta 500 ingresos a la vez.' using errcode = 'check_violation';
  end if;
  return query
  select v.id,
         (public.vehiculo_motivo_exige_codigo(v.motivo) and v.codigo_interno is not null) or v.ot_por_enlazar,
         case when public.vehiculo_motivo_exige_codigo(v.motivo) and v.codigo_interno is not null
                   and (o.tipo_trabajo is null or o.tipo_trabajo not in ('GARANTIA', 'MANTENIMIENTO'))
              then public.vehiculo_avance_del_codigo(v.codigo_interno) end,
         (select r.estado from public.registro_vehiculo_revisiones r where r.registro_id = v.id order by r.creado_en desc limit 1),
         public.vehiculo_lo_que_falta_para_salir(v.id, false),
         public.vehiculo_lo_que_falta_para_salir(v.id, true),
         case when o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then o.numero::text end,
         case when o.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') then
           case when o.estado = 'ANULADA' then 'ANULADA'
                when public.orden_garantia_terminada(o.id) then 'TERMINADA' else o.estado::text end end
    from public.registro_vehiculos v
    left join public.ordenes_trabajo o on o.id = v.orden_id
   where v.id = any (p_registros) and v.salida_en is null and v.anulado_en is null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.anular_registro_vehiculo(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare v_reg public.registro_vehiculos%rowtype;
begin
  perform public.exigir_permiso('vehiculos.registrar');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_reg from public.registro_vehiculos where id = p_id for update;
  if not found then raise exception 'El registro del vehículo no existe.'; end if;
  if v_reg.anulado_en is not null then return p_id; end if;
  update public.registro_vehiculos
     set anulado_en = now(), anulado_por = public.usuario_actual(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  -- El ingreso anulado ya no espera su OT: el pendiente de Administración se cierra.
  if v_reg.ot_por_enlazar then
    perform public.entre_areas_cerrar('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', p_id);
  end if;
  return p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.registrar_salida_al_arenado(p_id uuid, p_salida_en timestamp with time zone, p_observacion text, p_fotos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_reg    public.registro_vehiculos%rowtype;
  v_cuando timestamptz := coalesce(p_salida_en, now());
begin
  perform public.exigir_permiso('vehiculos.registrar');
  select * into v_reg from public.registro_vehiculos where id = p_id for update;
  if not found then raise exception 'El registro del vehículo no existe.'; end if;
  if v_reg.anulado_en is not null then
    raise exception 'Ese ingreso está anulado.' using errcode = 'check_violation';
  end if;
  -- Un reintento de la misma salida al arenado devuelve la que ya quedó.
  if v_reg.salida_en is not null then
    if v_reg.salida_por = public.usuario_actual() then
      if public.mismo_envio(p_id, 'SALIDA', jsonb_build_array('ARENADO'::text, p_salida_en, p_observacion, p_fotos)) then return p_id; end if;
      raise exception 'Ese vehículo ya salió: la salida quedó registrada la primera vez que la enviaste. Recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
    end if;
    raise exception 'Ese vehículo ya salió.' using errcode = 'check_violation';
  end if;
  if v_reg.ot_por_enlazar then
    raise exception 'El vehículo entró con la OT por enlazar: al arenado sale cuando Administración enlace su OT.'
      using errcode = 'check_violation';
  end if;
  if v_reg.unidad_id is null or not public.vehiculo_motivo_exige_codigo(v_reg.motivo) then
    raise exception 'Al arenado sale un vehículo que entró a trabajo con su código interno; este sale con «Marcar salida».'
      using errcode = 'check_violation';
  end if;
  if v_cuando > now() + interval '5 minutes' then
    raise exception 'La hora de salida no puede ser futura.' using errcode = 'check_violation';
  end if;
  if v_cuando < v_reg.ingreso_en then
    raise exception 'La salida no puede ser anterior al ingreso (%).',
      to_char(v_reg.ingreso_en at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI') using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_observacion, '')) > 500 then
    raise exception 'La observación pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  update public.registro_vehiculos
     set salida_en = v_cuando, salida_por = public.usuario_actual(), sale_al_arenado = true,
         observacion_salida = nullif(btrim(coalesce(p_observacion, '')), '')
   where id = p_id;
  perform public.vehiculo_anotar_fotos(p_id, 'SALIDA', p_fotos);
  perform public.anotar_envio(p_id, 'SALIDA', jsonb_build_array('ARENADO'::text, p_salida_en, p_observacion, p_fotos));
  return p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.averias_reportar(p_id uuid, p_equipo uuid, p_tipo text, p_detiene boolean, p_riesgo boolean, p_descripcion text, p_fotos jsonb, p_equipo_escrito text, p_area uuid)
 RETURNS TABLE(averia uuid, numero_averia text, codigo_equipo text, equipo_parado boolean, aviso_mantenimiento boolean, aviso_responsable boolean, aviso_ssoma boolean, aviso_gerencia boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_yo      uuid := public.usuario_actual();
  -- Sin equipo escrito, la huella de antes: un reintento de la pantalla de antes se reconoce.
  v_envio   constant jsonb := jsonb_build_array(p_equipo, p_tipo, p_detiene, p_riesgo, p_descripcion, p_fotos)
                              || case when p_equipo_escrito is null and p_area is null then '[]'::jsonb
                                      else jsonb_build_array(p_equipo_escrito, p_area) end;
  -- Regla 35: el equipo que no está en el padrón, como lo escribió quien reporta.
  v_escrito text := regexp_replace(btrim(coalesce(p_equipo_escrito, '')), '\s+', ' ', 'g');
  v_por_confirmar boolean := false;
  v_area    uuid;
  v_que     text := btrim(coalesce(p_descripcion, ''));
  v_actual  public.averias%rowtype;
  v_equipo  public.equipos%rowtype;
  v_numero  text;
  v_detiene boolean := coalesce(p_detiene, false);
  v_paro    boolean := false;
  v_desde   timestamptz;
  v_jefe    uuid;
  v_titulo  text;
  v_cuerpo  text;
  v_ruta    text := '/averias/' || p_id::text;
begin
  if v_yo is null or not public.es_usuario_activo() then
    raise exception 'Entra con tu cuenta para reportar.' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del reporte.' using errcode = 'check_violation';
  end if;
  -- Dos pedidos con el mismo id a la vez (un reintento que se cruza con el
  -- primero): el segundo espera aquí y después lee el que ya entró, en vez de
  -- chocar con la llave y decir «ya existe».
  perform pg_advisory_xact_lock(hashtextextended('averias_reportar:' || p_id::text, 0));
  select * into v_actual from public.averias where id = p_id;
  if found then
    if v_actual.registrado_por = v_yo and public.mismo_envio(p_id, 'REPORTE_AVERIA', v_envio) then
      return query select v_actual.id, v_actual.numero, (select e.codigo from public.equipos e where e.id = v_actual.equipo_id),
                          v_actual.paro_el_equipo, q.mantenimiento, q.responsable, q.ssoma, q.gerencia
                     from public.averias_a_quien_se_aviso(v_actual.id) q;
      return;
    end if;
    if v_actual.registrado_por = v_yo then
      raise exception 'El reporte % ya quedó registrado la primera vez que lo enviaste: lo que cambiaste después no se guardó. Si está mal, pídele a Mantenimiento que lo anule y repórtalo de nuevo.', v_actual.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'Ese reporte ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;

  if p_equipo is null and v_escrito <> '' then
    -- Regla 35 de «Entre áreas»: el equipo que no está en el padrón se reporta
    -- como quien reporta lo nombra, «por confirmar», y Mantenimiento confirma
    -- cuál es al atender. Con la regla en «Frena», como antes.
    v_por_confirmar := public.entre_areas_deja_seguir('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', p_id,
      'Equipo «' || left(v_escrito, 180) || '»', null, null,
      'El equipo no estaba en el padrón: quien reportó la avería lo nombró «' || left(v_escrito, 200) || '».');
    if not v_por_confirmar then
      raise exception 'Elige el equipo de la lista: si no está, pídele a Mantenimiento que lo agregue al padrón.' using errcode = 'check_violation';
    end if;
    if char_length(v_escrito) not between 3 and 200 then
      raise exception 'Escribe qué equipo es, en 3 a 200 letras: «Compresora del patio», «Soldadora 2 de Maestranza».' using errcode = 'check_violation';
    end if;
    select a.id into v_area from public.areas a where a.id = p_area and a.activo;
    if v_area is null then
      raise exception 'Elige el área donde está el equipo: a su responsable le llega el aviso.' using errcode = 'check_violation';
    end if;
  else
    select * into v_equipo from public.equipos where id = p_equipo for update;
    if not found then
      raise exception 'Elige el equipo de la lista: si no está, pídele a Mantenimiento que lo agregue al padrón.' using errcode = 'check_violation';
    end if;
    if not v_equipo.activo then
      raise exception 'El equipo % está dado de baja: ya no se usa. Si lo siguen usando, avísale a Mantenimiento.', v_equipo.codigo using errcode = 'check_violation';
    end if;
    v_area := v_equipo.area_id;
  end if;
  if p_tipo is null or p_tipo not in ('AVERIA', 'POSIBLE_AVERIA') then
    raise exception 'Elige si es una avería o una posible avería.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'AVERIA' and p_detiene is null then
    raise exception 'Marca si la avería detiene el trabajo.' using errcode = 'check_violation';
  end if;
  if p_tipo = 'POSIBLE_AVERIA' and v_detiene then
    raise exception 'Si ya detiene el trabajo, es una avería: elige «Avería».' using errcode = 'check_violation';
  end if;
  if p_riesgo is null then
    raise exception 'Marca si es un riesgo para las personas.' using errcode = 'check_violation';
  end if;
  if char_length(v_que) not between 10 and 2000 then
    raise exception 'Cuenta qué le pasa al equipo, en al menos 10 caracteres.' using errcode = 'check_violation';
  end if;

  v_numero := public.siguiente_correlativo('REPORTE_AVERIA', '001', null);

  -- La avería que detiene el trabajo deja el equipo parado, con el número en su
  -- nota. Si ya estaba parado, no se toca: lo paró otra cosa.
  -- El equipo por confirmar se para cuando Mantenimiento confirma cuál es.
  if not v_por_confirmar and p_tipo = 'AVERIA' and v_detiene and v_equipo.estado <> 'PARADO' then
    update public.equipos
       set estado = 'PARADO', estado_nota = 'Avería ' || v_numero || ': detiene el trabajo.'
     where id = p_equipo
     returning estado_desde into v_desde;
    v_paro := true;
  end if;

  insert into public.averias (id, numero, equipo_id, tipo, detiene_trabajo, riesgo_personas, descripcion, area_id,
                              paro_el_equipo, equipo_estado_antes, equipo_nota_antes, equipo_parado_desde, registrado_por,
                              equipo_por_confirmar)
  values (p_id, v_numero, case when v_por_confirmar then null else p_equipo end, p_tipo, v_detiene, p_riesgo, v_que, v_area,
          v_paro, case when v_paro then v_equipo.estado end, case when v_paro then v_equipo.estado_nota end,
          case when v_paro then v_desde end, v_yo,
          case when v_por_confirmar then v_escrito end);
  perform public.averias_anotar_fotos(p_id, p_fotos);
  perform public.anotar_envio(p_id, 'REPORTE_AVERIA', v_envio);

  -- Los avisos. Lo urgente va primero en el título, para leerlo en la campana.
  v_titulo := case when p_tipo = 'AVERIA' then 'Avería' else 'Posible avería' end
              || ' ' || v_numero || ': '
              || case when v_por_confirmar then v_escrito || ' (equipo por confirmar)' else v_equipo.codigo || ' ' || v_equipo.descripcion end;
  v_cuerpo := concat_ws(' ',
                case when v_detiene then 'Detiene el trabajo.' end,
                case when p_riesgo then 'Es un riesgo para las personas.' end,
                left(v_que, 300));
  perform public.avisar_a_permiso('averias.atender', v_titulo, v_cuerpo, v_ruta, 'averias', p_id);

  -- El responsable del área del equipo, si tiene cuenta activa y no es quien
  -- reporta ni ya recibió el de Mantenimiento.
  -- `responsable_del_area` (migración 20261125205000): la cuenta activa de un área activa.
  select public.responsable_del_area(a.codigo) into v_jefe from public.areas a where a.id = v_area;
  if v_jefe is not null and v_jefe <> v_yo
     and not exists (select 1 from public.notificaciones n where n.origen_tabla = 'averias' and n.origen_id = p_id and n.usuario_id = v_jefe) then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_jefe, left(v_titulo || ' (en tu área)', 200), left(v_cuerpo, 500), v_ruta, 'averias', p_id);
  end if;

  -- La que es un riesgo para las personas, también a SSOMA.
  if p_riesgo then
    perform public.avisar_a_permiso('ssoma.gestionar', 'Riesgo para las personas: ' || v_titulo, v_cuerpo, v_ruta, 'averias', p_id);
  end if;

  -- Sin nadie de Mantenimiento con cuenta activa, o sin SSOMA para la de riesgo,
  -- el aviso no puede perderse en el aire: le llega a Gerencia.
  if (not public.tiene_permiso('averias.atender')
      and not exists (select 1 from public.notificaciones n
                        join public.usuarios u on u.id = n.usuario_id
                        join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'averias.atender'
                       where n.origen_tabla = 'averias' and n.origen_id = p_id))
     or (p_riesgo and not public.tiene_permiso('ssoma.gestionar')
         and not exists (select 1 from public.notificaciones n
                           join public.usuarios u on u.id = n.usuario_id
                           join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'ssoma.gestionar'
                          where n.origen_tabla = 'averias' and n.origen_id = p_id)) then
    perform public.avisar_a_permiso('averias.ver',
      v_titulo || case when not public.tiene_permiso('averias.atender')
                            and not exists (select 1 from public.notificaciones n
                                              join public.usuarios u on u.id = n.usuario_id
                                              join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'averias.atender'
                                             where n.origen_tabla = 'averias' and n.origen_id = p_id)
                       then ' (no hay cuenta de Mantenimiento que la reciba)'
                       else ' (no hay cuenta de SSOMA que reciba el riesgo)' end,
      v_cuerpo, v_ruta, 'averias', p_id);
  end if;

  return query select p_id, v_numero, v_equipo.codigo, v_paro, q.mantenimiento, q.responsable, q.ssoma, q.gerencia
                 from public.averias_a_quien_se_aviso(p_id) q;
end;
$function$;

CREATE OR REPLACE FUNCTION public.averias_reportar(p_id uuid, p_equipo uuid, p_tipo text, p_detiene boolean, p_riesgo boolean, p_descripcion text, p_fotos jsonb)
 RETURNS TABLE(averia uuid, numero_averia text, codigo_equipo text, equipo_parado boolean, aviso_mantenimiento boolean, aviso_responsable boolean, aviso_ssoma boolean, aviso_gerencia boolean)
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
  select * from public.averias_reportar(p_id, p_equipo, p_tipo, p_detiene, p_riesgo, p_descripcion, p_fotos, null::text, null::uuid);
$function$;

CREATE OR REPLACE FUNCTION public.averias_atender(p_id uuid, p_diagnostico text)
 RETURNS TABLE(averia uuid, estado text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_que text := btrim(coalesce(p_diagnostico, ''));
  v_av  public.averias%rowtype;
begin
  perform public.averias_exigir_mantenimiento();
  if char_length(v_que) not between 10 and 2000 then
    raise exception 'Escribe el diagnóstico: qué tiene el equipo, en 10 a 2000 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_av from public.averias v where v.id = p_id for update;
  if not found then raise exception 'Ese reporte no existe.' using errcode = 'check_violation'; end if;
  -- Regla 35: primero se confirma qué equipo del padrón es.
  if v_av.equipo_id is null and v_av.estado in ('REPORTADA', 'EN_ATENCION') then
    raise exception 'Antes de % el reporte % confirma qué equipo es: quien lo reportó escribió «%», que no está en el padrón.',
      'atender', v_av.numero, v_av.equipo_por_confirmar using errcode = 'check_violation';
  end if;
  if v_av.estado = 'REPORTADA' then
    update public.averias set estado = 'EN_ATENCION', diagnostico = v_que where id = p_id;
  elsif v_av.estado = 'EN_ATENCION' then
    if v_av.diagnostico is distinct from v_que then
      update public.averias set diagnostico = v_que where id = p_id;
    end if;
  else
    raise exception 'El reporte % está %: el diagnóstico ya no se cambia.', v_av.numero,
      case v_av.estado when 'CERRADA' then 'cerrado, esperando que quien lo reportó confirme' when 'CONFIRMADA' then 'cerrado y confirmado' else 'anulado' end
      using errcode = 'check_violation';
  end if;
  return query select p_id, 'EN_ATENCION'::text;
end;
$function$;

CREATE OR REPLACE FUNCTION public.averias_cerrar(p_id uuid, p_trabajo text, p_horas numeric)
 RETURNS TABLE(averia uuid, equipo_vuelve_a text, sigue_parado_por text, avisada boolean, equipo_estado text, confirma text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_yo      uuid := public.usuario_actual();
  v_trabajo text := btrim(coalesce(p_trabajo, ''));
  v_av      public.averias%rowtype;
  r         record;
  v_activo  boolean;
  v_otro    text;
  v_jefe    uuid;
  -- Quién dice si quedó bien: quien la reportó; si ya no tiene cuenta, el
  -- responsable del área del equipo o, sin él, Mantenimiento.
  v_confirma text;
begin
  perform public.averias_exigir_mantenimiento();
  if char_length(v_trabajo) not between 10 and 2000 then
    raise exception 'Cuenta el trabajo hecho, en 10 a 2000 caracteres.' using errcode = 'check_violation';
  end if;
  if p_horas is null or p_horas < 0 or p_horas > 9999 then
    raise exception 'Anota las horas que el equipo estuvo parado (0 si no se paró).' using errcode = 'check_violation';
  end if;
  select * into v_av from public.averias v where v.id = p_id for update;
  if not found then raise exception 'Ese reporte no existe.' using errcode = 'check_violation'; end if;
  -- Regla 35: primero se confirma qué equipo del padrón es.
  if v_av.equipo_id is null and v_av.estado in ('REPORTADA', 'EN_ATENCION') then
    raise exception 'Antes de % el reporte % confirma qué equipo es: quien lo reportó escribió «%», que no está en el padrón.',
      'cerrar', v_av.numero, v_av.equipo_por_confirmar using errcode = 'check_violation';
  end if;
  select u.activo into v_activo from public.usuarios u where u.id = v_av.registrado_por;
  select a.jefe_id into v_jefe
    from public.areas a join public.usuarios j on j.id = a.jefe_id and j.activo
   where a.id = v_av.area_id and a.activo;
  v_confirma := case when coalesce(v_activo, false) then 'QUIEN_REPORTO' when v_jefe is not null then 'RESPONSABLE' else 'MANTENIMIENTO' end;
  if v_av.estado = 'CERRADA' and v_av.trabajo_hecho = v_trabajo and v_av.horas_parado = round(p_horas, 1) and v_av.cerrada_por = v_yo then
    -- El mismo cierre otra vez: ya quedó.
    return query select p_id, null::text, null::text,
                        v_av.registrado_por <> v_yo and coalesce(v_activo, false),
                        (select e.estado from public.equipos e where e.id = v_av.equipo_id), v_confirma;
    return;
  end if;
  if v_av.estado = 'REPORTADA' then
    raise exception 'Antes de cerrar el reporte % anota el diagnóstico: qué tenía el equipo.', v_av.numero using errcode = 'check_violation';
  end if;
  if v_av.estado <> 'EN_ATENCION' then
    raise exception 'El reporte % ya está %.', v_av.numero,
      case v_av.estado when 'CERRADA' then 'cerrado, esperando que quien lo reportó confirme' when 'CONFIRMADA' then 'cerrado y confirmado' else 'anulado' end
      using errcode = 'check_violation';
  end if;

  -- Primero se suelta el equipo (sigue en atención: el paro todavía es suyo).
  select * into r from public.averias_soltar_el_equipo(p_id, 'OPERATIVO');
  -- Si esta no tenía el paro, puede tenerlo otra vigente del mismo equipo: se
  -- dice cuál, para que nadie lo pase a operativo a mano con ese reporte abierto.
  if r.vuelve_a is null and r.sigue_parado_por is null then
    select a2.numero into v_otro
      from public.averias a2
     where a2.equipo_id = v_av.equipo_id and a2.id <> p_id and a2.paro_el_equipo
       and a2.estado in ('REPORTADA', 'EN_ATENCION')
     order by a2.creado_en
     limit 1;
  end if;
  update public.averias
     set estado = 'CERRADA', trabajo_hecho = v_trabajo, horas_parado = round(p_horas, 1), nota_de_quien_reporto = null
   where id = p_id;

  -- A quien la reportó, si su cuenta sigue activa: si no, nadie lo va a leer y la
  -- pantalla no dice «le avisamos». Sin su cuenta, al responsable del área, que
  -- es quien la confirma; sin responsable, la confirma Mantenimiento desde su bandeja.
  if v_av.registrado_por <> v_yo and coalesce(v_activo, false) then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_av.registrado_por, left('Mantenimiento cerró tu reporte ' || v_av.numero || ': confirma si quedó bien', 200),
            left(v_trabajo, 500), '/averias/' || p_id::text, 'averias', p_id);
  elsif v_confirma = 'RESPONSABLE' and v_jefe <> v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_jefe, left('Mantenimiento cerró el reporte ' || v_av.numero || ' de tu área: quien lo reportó ya no tiene cuenta, confirma tú si quedó bien', 200),
            left(v_trabajo, 500), '/averias/' || p_id::text, 'averias', p_id);
  end if;
  return query select p_id, r.vuelve_a, coalesce(r.sigue_parado_por, v_otro), v_av.registrado_por <> v_yo and coalesce(v_activo, false),
                      (select e.estado from public.equipos e where e.id = v_av.equipo_id), v_confirma;
end;
$function$;

CREATE OR REPLACE FUNCTION public.averias_anular(p_id uuid, p_motivo text)
 RETURNS TABLE(averia uuid, equipo_vuelve_a text, sigue_parado_por text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_yo uuid := public.usuario_actual();
  v_av public.averias%rowtype;
  r    record;
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso('averias.atender')) then
    raise exception 'Un reporte de avería lo anula Mantenimiento.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_av from public.averias where id = p_id for update;
  if not found then raise exception 'Ese reporte no existe.' using errcode = 'check_violation'; end if;
  if v_av.estado = 'ANULADA' then
    -- El mismo pedido repetido (se perdió la respuesta) entra; con otro motivo se dice, no se finge.
    if v_av.motivo_anulacion = btrim(p_motivo) and v_av.anulado_por = v_yo then
      return query select p_id, null::text, null::text;
      return;
    end if;
    raise exception 'El reporte % ya estaba anulado, con este motivo: «%». No se cambia.', v_av.numero, v_av.motivo_anulacion
      using errcode = 'check_violation';
  end if;
  if v_av.estado in ('CERRADA', 'CONFIRMADA') then
    raise exception 'El reporte % ya se cerró con el trabajo hecho: queda como evidencia, no se anula.', v_av.numero
      using errcode = 'check_violation';
  end if;

  update public.averias
     set estado = 'ANULADA', anulado_por = v_yo, anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  select * into r from public.averias_soltar_el_equipo(p_id, null);
  -- El reporte anulado ya no espera que Mantenimiento confirme su equipo.
  perform public.entre_areas_cerrar('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', p_id);

  if v_av.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_av.registrado_por, 'Mantenimiento anuló tu reporte ' || v_av.numero, left(btrim(p_motivo), 500),
            '/averias/' || p_id::text, 'averias', p_id);
  end if;
  return query select p_id, r.vuelve_a, r.sigue_parado_por;
end;
$function$;

CREATE OR REPLACE FUNCTION public.averias_visibles(p_id uuid, p_equipo uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, numero text, tipo text, detiene_trabajo boolean, riesgo_personas boolean, descripcion text, estado text, creado_en timestamp with time zone, dias_en_espera integer, alcance text, equipo_id uuid, equipo_codigo text, equipo_descripcion text, equipo_ubicacion text, equipo_estado text, area_id uuid, area text, paro_el_equipo boolean, reporto text, reporto_puesto text, fotos integer, anulado_en timestamp with time zone, anulo text, motivo_anulacion text, gravedad integer, espera_de text, espera_desde timestamp with time zone, es_mia boolean, diagnostico text, atendida_en timestamp with time zone, atendio text, trabajo_hecho text, horas_parado numeric, cerrada_en timestamp with time zone, cerro text, confirmada_en timestamp with time zone, nota_de_quien_reporto text, veces_reabierta integer, paro_al_reportar boolean, equipo_parado_desde timestamp with time zone, rq_enlazados integer, diagnostico_de text, diagnostico_en timestamp with time zone, puede_confirmar boolean, reporto_activo boolean, confirmo_en_lugar text, devolvio_en_lugar text, repite_a text, confirma text)
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 200
 SET search_path TO 'public'
AS $function$
-- vehiculo-y-averia-sin-esperar-2026-12-19
  with yo as (
    select u.id, public.averias_areas_de_la_cuenta() as areas, public.puede_ver_todas_las_averias() as todo,
           public.averias_ve_las_de_riesgo() as riesgo
      from public.usuarios u
     where u.id = public.usuario_actual() and u.activo
  ), visibles as (
    select v.*, case when yo.todo then 'TODAS' when v.registrado_por = yo.id then 'PROPIA'
                     when v.area_id = any(yo.areas) then 'AREA' else 'RIESGO' end as alcance,
           v.registrado_por = yo.id as mia,
           -- Desde cuándo espera, lo mismo que cuentan los días: a Mantenimiento,
           -- desde que se reportó o desde que volvió; a quien reportó, desde el cierre.
           case when v.estado in ('REPORTADA', 'EN_ATENCION') then coalesce(v.reabierta_en, v.creado_en)
                when v.estado = 'CERRADA' then v.cerrada_en end as desde
      from public.averias v
      cross join yo
     where (p_id is null or v.id = p_id)
       and (p_equipo is null or v.equipo_id = p_equipo)
       -- La política `ver_averias`, tal cual.
       and (yo.todo or v.registrado_por = yo.id or v.area_id = any(yo.areas) or (v.riesgo_personas and yo.riesgo))
  )
  select v.id, v.numero, v.tipo, v.detiene_trabajo, v.riesgo_personas, v.descripcion,
         v.estado, v.creado_en,
         -- Lo que espera a Mantenimiento cuenta desde que se reportó (o desde que volvió);
         -- lo que espera la confirmación, desde que se cerró. Con la fecha de Lima.
         case when v.estado in ('REPORTADA', 'EN_ATENCION')
              then (now() at time zone 'America/Lima')::date - (coalesce(v.reabierta_en, v.creado_en) at time zone 'America/Lima')::date
              when v.estado = 'CERRADA'
              then (now() at time zone 'America/Lima')::date - (v.cerrada_en at time zone 'America/Lima')::date end,
         v.alcance,
         -- Sin equipo, el que escribió quien reportó (regla 35): el código vacío dice que falta confirmarlo.
         e.id, e.codigo, coalesce(e.descripcion, v.equipo_por_confirmar), e.ubicacion, e.estado,
         v.area_id, a.nombre, v.paro_el_equipo,
         btrim(u.nombres || ' ' || u.apellidos), ro.nombre,
         (select count(*)::integer from public.averia_fotos f where f.averia_id = v.id),
         v.anulado_en, btrim(an.nombres || ' ' || an.apellidos), v.motivo_anulacion,
         case when v.detiene_trabajo and v.riesgo_personas then 1
              when v.detiene_trabajo then 2
              when v.riesgo_personas then 3
              when v.tipo = 'AVERIA' then 4
              else 5 end,
         case when v.estado in ('REPORTADA', 'EN_ATENCION') then 'MANTENIMIENTO' when v.estado = 'CERRADA' then 'QUIEN_REPORTO' end,
         v.desde, v.mia,
         v.diagnostico, v.atendida_en, btrim(ate.nombres || ' ' || ate.apellidos),
         v.trabajo_hecho, v.horas_parado, v.cerrada_en, btrim(ce.nombres || ' ' || ce.apellidos),
         v.confirmada_en, v.nota_de_quien_reporto, v.veces_reabierta,
         v.paro_al_reportar,
         -- Desde cuándo está parado el equipo por este reporte, para proponer las horas al cerrar.
         case when v.paro_el_equipo and e.estado = 'PARADO' and e.estado_desde = v.equipo_parado_desde then v.equipo_parado_desde end,
         (select count(*)::integer from public.averia_requerimientos q where q.averia_id = v.id and q.quitado_en is null),
         btrim(dg.nombres || ' ' || dg.apellidos), v.diagnostico_en,
         -- A quién le toca decir si quedó bien: la misma regla que la función que confirma.
         v.estado = 'CERRADA' and public.averias_puede_confirmar(v.registrado_por, v.area_id),
         u.activo,
         -- Quién la confirmó o la devolvió en lugar de quien la reportó, si fue otra persona.
         (select btrim(c.nombres || ' ' || c.apellidos) from public.averia_pasos s join public.usuarios c on c.id = s.hecho_por
           where s.averia_id = v.id and s.paso = 'CONFIRMACION' and s.hecho_por <> v.registrado_por
           order by s.hecho_en desc limit 1),
         (select btrim(c.nombres || ' ' || c.apellidos) from public.averia_pasos s join public.usuarios c on c.id = s.hecho_por
           where s.averia_id = v.id and s.paso = 'REAPERTURA' and s.hecho_por <> v.registrado_por
             and s.hecho_en >= v.reabierta_en
           order by s.hecho_en desc limit 1),
         -- La avería que esta repite: otra del mismo equipo cerrada en los 30 días antes.
         (select r.numero from public.averias r where r.id = public.averia_que_repite(v.equipo_id, v.id, v.creado_en)),
         -- Quién dice si quedó bien, con la regla de `averias_cerrar`: la pantalla
         -- no promete un aviso al responsable de un área que no lo tiene.
         case when u.activo then 'QUIEN_REPORTO'
              when exists (select 1 from public.areas a2 join public.usuarios j on j.id = a2.jefe_id and j.activo
                            where a2.id = v.area_id and a2.activo) then 'RESPONSABLE'
              else 'MANTENIMIENTO' end
    from visibles v
    left join public.equipos e on e.id = v.equipo_id
    left join public.areas a on a.id = v.area_id
    join public.usuarios u on u.id = v.registrado_por
    left join public.roles ro on ro.id = u.rol_id
    left join public.usuarios an on an.id = v.anulado_por
    left join public.usuarios ate on ate.id = v.atendida_por
    left join public.usuarios ce on ce.id = v.cerrada_por
    left join public.usuarios dg on dg.id = v.diagnostico_por
   order by v.creado_en desc;
$function$;


-- 4. El enlace del vehículo con su OT -------------------------------------------------------------
-- Interna: la llaman la OT que se carga, la unidad que recibe su placa y
-- Administración desde Vehículos. Pone el código, la unidad y la OT, cierra el
-- pendiente y le avisa a quien registró el ingreso.
create or replace function public.vehiculo_enlazar_su_ot(p_registro uuid, p_orden uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_reg    public.registro_vehiculos%rowtype;
  v_ot     public.ordenes_trabajo%rowtype;
  v_unidad public.unidades%rowtype;
  v_otra   public.ordenes_trabajo%rowtype;
  v_codigo text;
  v_quien  text;
begin
  select * into v_reg from public.registro_vehiculos where id = p_registro for update;
  if not found or not v_reg.ot_por_enlazar or v_reg.anulado_en is not null or v_reg.salida_en is not null then
    raise exception 'Ese ingreso ya no espera su OT: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_ot from public.ordenes_trabajo where id = p_orden;
  -- Solo una OT de fabricación que sigue en el taller: la terminada, entregada
  -- o facturada es de una vuelta anterior del mismo vehículo, y enlazarla lo
  -- dejaría salir con el avance viejo (lo vieron los auditores de la 5C).
  if not found or v_ot.estado in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
     or v_ot.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') or v_ot.unidad_id is null then
    raise exception 'Esa OT no sirve para este ingreso: el vehículo de fabricación se enlaza con la OT de su unidad que sigue en el taller.'
      using errcode = 'check_violation';
  end if;
  select * into v_unidad from public.unidades where id = v_ot.unidad_id;
  v_codigo := public.normalizar_codigo_interno(v_unidad.codigo_interno);
  if v_codigo is null then
    raise exception 'La unidad de la OT % todavía no tiene código interno.', v_ot.numero using errcode = 'check_violation';
  end if;
  -- Otra placa u otro chasis es otro vehículo: saldría con el avance de una
  -- unidad que no es la suya, y la de verdad ya no podría entrar (lo vio el
  -- auditor de la 5C). Lo que una de las dos partes no sabe no cuenta.
  if (v_reg.placa is not null and public.normalizar_placa(v_unidad.placa) is not null
        and public.normalizar_placa(v_unidad.placa) <> v_reg.placa)
     or (v_reg.chasis is not null and nullif(upper(btrim(coalesce(v_unidad.numero_chasis, ''))), '') is not null
        and upper(btrim(v_unidad.numero_chasis)) <> v_reg.chasis) then
    raise exception 'La unidad del código % tiene otra placa o otro chasis que este vehículo: no es la suya. Elige el código de este vehículo.', v_codigo
      using errcode = 'check_violation';
  end if;
  -- Las mismas guardas que el ingreso por código (`registrar_ingreso_vehiculo`):
  -- mientras la unidad tenga abierta una OT de mantenimiento o de garantía, o
  -- haya salido al arenado con ella, manda esa OT.
  select o.* into v_otra from public.ordenes_trabajo o
   where o.unidad_id = v_unidad.id and o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and o.estado <> 'ANULADA'
     and not public.orden_garantia_terminada(o.id)
   order by o.creado_en desc limit 1;
  if not found then
    select o.* into v_otra
      from (select r.orden_id, r.sale_al_arenado from public.registro_vehiculos r
             where r.unidad_id = v_unidad.id and r.anulado_en is null
             order by (r.salida_en is null) desc, r.ingreso_en desc, r.salida_en desc limit 1) ult
      join public.ordenes_trabajo o on o.id = ult.orden_id
     where ult.sale_al_arenado and o.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and o.estado <> 'ANULADA';
  end if;
  if found then
    raise exception 'El vehículo del código % va por la OT % de %: anula este ingreso y regístralo con el motivo % y esa OT.',
      v_codigo, v_otra.numero,
      case v_otra.tipo_trabajo when 'MANTENIMIENTO' then 'mantenimiento' else 'garantía' end,
      case v_otra.tipo_trabajo when 'MANTENIMIENTO' then 'Mantenimiento' else 'Garantía' end
      using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ingreso-de-la-unidad:' || v_unidad.id::text, 0));
  if exists (select 1 from public.registro_vehiculos r
              where r.unidad_id = v_unidad.id and r.id <> p_registro and r.salida_en is null and r.anulado_en is null) then
    raise exception 'El vehículo del código % ya está en la planta con otro ingreso: elige otro código o, si es el mismo vehículo, pide a Requerimientos que anule el ingreso que sobra.', v_codigo
      using errcode = 'unique_violation';
  end if;

  update public.registro_vehiculos
     set ot_por_enlazar = false, orden_id = v_ot.id, unidad_id = v_unidad.id, codigo_interno = v_codigo,
         -- Quien dio el paso: Administración desde Vehículos, o quien cargó la OT
         -- o le dio su código a la unidad. Sin sesión, quien cargó la OT; nunca
         -- quien registró el ingreso, que no lo enlazó.
         enlazado_en = now(), enlazado_por = coalesce(public.usuario_actual(), v_ot.creado_por)
   where id = p_registro;
  perform public.entre_areas_cerrar('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'VEHICULO', p_registro);

  v_quien := case when v_reg.placa is not null then 'placa ' || v_reg.placa else 'chasis ' || v_reg.chasis end;
  if v_reg.ingreso_por is distinct from public.usuario_actual() then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_reg.ingreso_por,
            left('OT enlazada: vehículo de ' || v_quien, 200),
            left('Su ingreso quedó con el código ' || v_codigo || ' y la OT ' || v_ot.numero
                 || '. Sale con el 100 % del avance y el visto de Tesorería, como los demás.', 500),
            '/vehiculos', 'registro_vehiculos', p_registro);
  end if;
  return v_codigo;
end;
$$;
comment on function public.vehiculo_enlazar_su_ot(uuid, uuid) is
  'Regla 14 de «Entre áreas»: el ingreso «OT por enlazar» queda con el código, la unidad y la OT, se cierra el pendiente de Administración y se le avisa a quien lo registró. Interna. Migración 20261229500000.';
revoke all on function public.vehiculo_enlazar_su_ot(uuid, uuid) from public, anon, authenticated;

-- Si una unidad con OT vigente calza con un solo ingreso por enlazar (por la
-- unidad, por la placa o por el chasis), se enlaza. Si calzan dos o ninguno, no
-- se adivina: Administración lo enlaza desde Vehículos.
create or replace function public.vehiculo_enlazar_si_calza(p_unidad uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
declare
  v_unidad public.unidades%rowtype;
  v_orden  uuid;
  v_placa  text;
  v_chasis text;
  v_ids    uuid[];
begin
  select * into v_unidad from public.unidades where id = p_unidad;
  if not found or public.normalizar_codigo_interno(v_unidad.codigo_interno) is null then
    return;
  end if;
  select o.id into v_orden from public.ordenes_trabajo o
   where o.unidad_id = p_unidad and o.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
     and o.tipo_trabajo not in ('MANTENIMIENTO', 'GARANTIA')
   order by o.creado_en desc limit 1;
  if v_orden is null then
    return;
  end if;
  -- La unidad que ya está en la planta con su código no recibe otro ingreso.
  if exists (select 1 from public.registro_vehiculos r
              where r.unidad_id = p_unidad and not r.ot_por_enlazar and r.salida_en is null and r.anulado_en is null) then
    return;
  end if;
  v_placa := public.normalizar_placa(v_unidad.placa);
  v_chasis := nullif(upper(btrim(coalesce(v_unidad.numero_chasis, ''))), '');
  select array_agg(r.id) into v_ids
    from public.registro_vehiculos r
   where r.ot_por_enlazar and r.salida_en is null and r.anulado_en is null
     and (r.unidad_id = p_unidad
          or (r.unidad_id is null and ((v_placa is not null and r.placa = v_placa)
                                    or (v_chasis is not null and r.chasis = v_chasis))));
  if coalesce(array_length(v_ids, 1), 0) = 1 then
    perform public.vehiculo_enlazar_su_ot(v_ids[1], v_orden);
  end if;
end;
$$;
comment on function public.vehiculo_enlazar_si_calza(uuid) is
  'Regla 14: enlaza el único ingreso «OT por enlazar» que calza con la unidad (por la unidad, la placa o el chasis) con su OT vigente. Si calzan dos o ninguno, no hace nada. Interna. Migración 20261229500000.';
revoke all on function public.vehiculo_enlazar_si_calza(uuid) from public, anon, authenticated;

-- Un disparador propio de la OT (no se redefine ninguno de los suyos, skill
-- `seguridad`): al cargarla con su unidad, o al dársela después.
create or replace function public.fn_ot_enlaza_el_vehiculo_que_espera()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
begin
  if new.unidad_id is null or new.estado = 'ANULADA' or new.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') then
    return null;
  end if;
  -- Solo al cargarla o al darle su unidad: un cambio de estado de una OT vieja
  -- (entregada a facturada) no es el paso de Administración.
  if tg_op = 'UPDATE' and new.unidad_id is not distinct from old.unidad_id then
    return null;
  end if;
  -- El enlace solo no detiene nunca la carga de la OT: si algo no calza, el
  -- pendiente sigue abierto y Administración lo enlaza desde Vehículos.
  begin
    perform public.vehiculo_enlazar_si_calza(new.unidad_id);
  exception when others then
    raise warning 'El ingreso por enlazar de la unidad % no se enlazó solo: %', new.unidad_id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.fn_ot_enlaza_el_vehiculo_que_espera() from public, anon, authenticated;
create or replace trigger trg_ot_enlaza_el_vehiculo_que_espera
  after insert or update of unidad_id on public.ordenes_trabajo
  for each row execute function public.fn_ot_enlaza_el_vehiculo_que_espera();

-- Y la unidad que recibe su placa, su chasis o su código después de la OT.
create or replace function public.fn_unidad_enlaza_el_vehiculo_que_espera()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
begin
  if row(new.placa, new.numero_chasis, new.codigo_interno) is distinct from row(old.placa, old.numero_chasis, old.codigo_interno) then
    begin
      perform public.vehiculo_enlazar_si_calza(new.id);
    exception when others then
      raise warning 'El ingreso por enlazar de la unidad % no se enlazó solo: %', new.id, sqlerrm;
    end;
  end if;
  return null;
end;
$$;
revoke all on function public.fn_unidad_enlaza_el_vehiculo_que_espera() from public, anon, authenticated;
create or replace trigger trg_unidad_enlaza_el_vehiculo_que_espera
  after update of placa, numero_chasis, codigo_interno on public.unidades
  for each row execute function public.fn_unidad_enlaza_el_vehiculo_que_espera();

-- Administración, desde Vehículos, cuando no calzó solo: elige el código.
create or replace function public.enlazar_vehiculo_con_su_ot(p_registro uuid, p_codigo text)
returns table (registro uuid, codigo_interno text, orden_numero text)
language plpgsql
security definer
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
#variable_conflict use_column
declare
  v_clave  text := upper(regexp_replace(btrim(coalesce(p_codigo, '')), '[^A-Za-z0-9]', '', 'g'));
  v_reg    public.registro_vehiculos%rowtype;
  v_unidad public.unidades%rowtype;
  v_ot     public.ordenes_trabajo%rowtype;
  v_codigo text;
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'El vehículo con la OT por enlazar lo enlaza Administración, que carga las OT.' using errcode = 'insufficient_privilege';
  end if;
  -- Con candado: el reintento que se cruza con el primero espera y ve lo que quedó.
  select * into v_reg from public.registro_vehiculos r where r.id = p_registro for update;
  if not found then
    raise exception 'Ese ingreso no existe: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  -- Un reintento con el mismo código, ya enlazado: devuelve lo que quedó.
  if not v_reg.ot_por_enlazar and v_reg.enlazado_en is not null
     and upper(regexp_replace(coalesce(v_reg.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g')) = v_clave then
    return query select v_reg.id, v_reg.codigo_interno, (select o.numero::text from public.ordenes_trabajo o where o.id = v_reg.orden_id);
    return;
  end if;
  if v_clave = '' then
    raise exception 'Elige el código interno del vehículo.' using errcode = 'check_violation';
  end if;
  select u.* into v_unidad from public.unidades u
   where upper(regexp_replace(btrim(coalesce(u.codigo_interno, '')), '[^A-Za-z0-9]', '', 'g')) = v_clave and u.activo
   limit 1;
  if not found then
    raise exception 'El código % no es de ninguna unidad.', btrim(p_codigo) using errcode = 'check_violation';
  end if;
  select o.* into v_ot from public.ordenes_trabajo o
   where o.unidad_id = v_unidad.id and o.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
     and o.tipo_trabajo not in ('MANTENIMIENTO', 'GARANTIA')
   order by o.creado_en desc limit 1;
  if not found then
    raise exception 'El código % no tiene una OT de fabricación en el taller: cárgala primero y vuelve a enlazarlo.', btrim(p_codigo)
      using errcode = 'check_violation';
  end if;
  v_codigo := public.vehiculo_enlazar_su_ot(p_registro, v_ot.id);
  return query select p_registro, v_codigo, v_ot.numero::text;
end;
$$;
comment on function public.enlazar_vehiculo_con_su_ot(uuid, text) is
  'Regla 14 de «Entre áreas»: Administración enlaza el ingreso «OT por enlazar» con el código interno que elige y su OT vigente. Exige ordenes.crear. Migración 20261229500000.';
revoke all on function public.enlazar_vehiculo_con_su_ot(uuid, text) from public, anon;
grant execute on function public.enlazar_vehiculo_con_su_ot(uuid, text) to authenticated;

-- Los códigos con su OT que Administración puede elegir al enlazar.
create or replace function public.vehiculos_codigos_para_enlazar()
returns table (codigo_interno text, orden_numero text, cliente text, unidad text, placa text, chasis text, en_planta boolean)
language plpgsql
stable
security definer
rows 200
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
#variable_conflict use_column
begin
  if public.usuario_actual() is null or not (public.es_admin() or public.tiene_permiso('ordenes.crear')) then
    raise exception 'El vehículo con la OT por enlazar lo enlaza Administración, que carga las OT.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select public.normalizar_codigo_interno(u.codigo_interno), o.numero::text,
         coalesce(cl.razon_social, 'Sin cliente')::text,
         public.vehiculo_descripcion_de_unidad(u.id),
         u.placa::text, nullif(btrim(coalesce(u.numero_chasis, '')), ''),
         exists (select 1 from public.registro_vehiculos v
                  where v.unidad_id = u.id and v.salida_en is null and v.anulado_en is null)
    from public.unidades u
    join lateral (select x.id, x.numero from public.ordenes_trabajo x
                   where x.unidad_id = u.id and x.estado not in ('ANULADA', 'TERMINADA', 'ENTREGADA', 'FACTURADA')
                     and x.tipo_trabajo not in ('MANTENIMIENTO', 'GARANTIA')
                   order by x.creado_en desc limit 1) o on true
    left join public.clientes cl on cl.id = u.cliente_id
   where u.activo and public.normalizar_codigo_interno(u.codigo_interno) is not null
     -- La unidad con una OT de mantenimiento o de garantía abierta va por esa OT.
     and not exists (select 1 from public.ordenes_trabajo m
                      where m.unidad_id = u.id and m.tipo_trabajo in ('MANTENIMIENTO', 'GARANTIA') and m.estado <> 'ANULADA'
                        and not public.orden_garantia_terminada(m.id))
   order by 1;
end;
$$;
comment on function public.vehiculos_codigos_para_enlazar() is
  'Los códigos internos con su OT de fabricación que sigue en el taller (ni terminada, ni entregada, ni facturada) y sin una OT de mantenimiento o garantía abierta, para que Administración enlace un ingreso «OT por enlazar»; dice si el vehículo de ese código ya está en la planta. Exige ordenes.crear. Migración 20261229500000.';
revoke all on function public.vehiculos_codigos_para_enlazar() from public, anon;
grant execute on function public.vehiculos_codigos_para_enlazar() to authenticated;

-- 5. Mantenimiento confirma el equipo de la avería ---------------------------------------------------
create or replace function public.averias_confirmar_equipo(p_id uuid, p_equipo uuid)
returns table (averia uuid, codigo_equipo text, equipo_parado boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
-- vehiculo-y-averia-sin-esperar-2026-12-19
#variable_conflict use_column
declare
  v_yo     uuid := public.usuario_actual();
  v_av     public.averias%rowtype;
  v_equipo public.equipos%rowtype;
  v_paro   boolean := false;
  v_desde  timestamptz;
  v_area   uuid;
  v_jefe   uuid;
  v_antes  uuid;
begin
  perform public.averias_exigir_mantenimiento();
  select * into v_av from public.averias v where v.id = p_id for update;
  if not found then raise exception 'Ese reporte no existe.' using errcode = 'check_violation'; end if;
  -- El mismo pedido otra vez: ya quedó.
  if v_av.equipo_confirmado_en is not null and v_av.equipo_id = p_equipo then
    return query select v_av.id, (select e.codigo from public.equipos e where e.id = v_av.equipo_id), v_av.paro_el_equipo;
    return;
  end if;
  if v_av.equipo_id is not null then
    raise exception 'El equipo del reporte % ya está confirmado: no se cambia. Si está mal, anula el reporte y que se reporte de nuevo.', v_av.numero
      using errcode = 'check_violation';
  end if;
  if v_av.estado not in ('REPORTADA', 'EN_ATENCION') then
    raise exception 'El reporte % está anulado: su equipo ya no se confirma.', v_av.numero using errcode = 'check_violation';
  end if;
  select * into v_equipo from public.equipos where id = p_equipo for update;
  if not found then
    raise exception 'Elige el equipo del padrón. Si no está, dalo de alta primero en Equipos.' using errcode = 'check_violation';
  end if;
  if not v_equipo.activo then
    raise exception 'El equipo % está dado de baja: elige el que sigue en uso.', v_equipo.codigo using errcode = 'check_violation';
  end if;

  -- La avería que detiene el trabajo para ahora el equipo, como al reportarla.
  perform set_config('averias.cambia_el_paro', p_id::text, true);
  if v_av.tipo = 'AVERIA' and v_av.detiene_trabajo and v_equipo.estado <> 'PARADO' then
    update public.equipos
       set estado = 'PARADO', estado_nota = 'Avería ' || v_av.numero || ': detiene el trabajo.'
     where id = p_equipo
     returning estado_desde into v_desde;
    v_paro := true;
  end if;
  update public.averias
     set equipo_id = p_equipo, area_id = coalesce(v_equipo.area_id, v_av.area_id),
         equipo_confirmado_en = now(), equipo_confirmado_por = v_yo,
         paro_el_equipo = v_paro,
         equipo_estado_antes = case when v_paro then v_equipo.estado end,
         equipo_nota_antes = case when v_paro then v_equipo.estado_nota end,
         equipo_parado_desde = case when v_paro then v_desde end
   where id = p_id;
  perform set_config('averias.cambia_el_paro', '', true);
  perform public.entre_areas_cerrar('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVERIA', p_id);

  -- Si el equipo es de otra área que la que eligió quien reportó, el reporte
  -- pasa a esa: su responsable recibe el aviso, y el del área de antes, que ya
  -- no lo ve, lo da por leído (su aviso llevaba a «No encontramos…»).
  v_area := coalesce(v_equipo.area_id, v_av.area_id);
  if v_area is distinct from v_av.area_id then
    select public.responsable_del_area(a.codigo) into v_antes from public.areas a where a.id = v_av.area_id;
    if v_antes is not null and v_antes is distinct from v_av.registrado_por then
      update public.notificaciones n set leida_en = now()
       where n.origen_tabla = 'averias' and n.origen_id = p_id and n.usuario_id = v_antes and n.leida_en is null;
    end if;
    select public.responsable_del_area(a.codigo) into v_jefe from public.areas a where a.id = v_area;
    if v_jefe is not null and v_jefe is distinct from v_av.registrado_por and v_jefe is distinct from v_yo
       and not exists (select 1 from public.notificaciones n where n.origen_tabla = 'averias' and n.origen_id = p_id and n.usuario_id = v_jefe) then
      insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
      values (v_jefe,
              left('Avería ' || v_av.numero || ' de ' || v_equipo.codigo || ' (en tu área)', 200),
              left('Mantenimiento confirmó que el reporte es del ' || v_equipo.codigo || ' ' || v_equipo.descripcion
                   || ', de tu área.' || case when v_paro then ' Queda parado mientras se atiende.' else '' end, 500),
              '/averias/' || p_id::text, 'averias', p_id);
    end if;
  end if;

  if v_av.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_av.registrado_por,
            left('Equipo confirmado en la avería ' || v_av.numero || ': ' || v_equipo.codigo, 200),
            left('Mantenimiento confirmó que «' || v_av.equipo_por_confirmar || '» es el ' || v_equipo.codigo || ' ' || v_equipo.descripcion
                 || ' del padrón.' || case when v_paro then ' Queda parado mientras se atiende.' else '' end, 500),
            '/averias/' || p_id::text, 'averias', p_id);
  end if;
  return query select p_id, v_equipo.codigo, v_paro;
end;
$$;
comment on function public.averias_confirmar_equipo(uuid, uuid) is
  'Regla 35 de «Entre áreas»: Mantenimiento confirma qué equipo del padrón es el que quien reportó nombró «por confirmar». El reporte pasa al área del equipo, el equipo se para si la avería detiene el trabajo, se cierra el pendiente y se le avisa a quien reportó. Exige averias.atender. Migración 20261229500000.';
revoke all on function public.averias_confirmar_equipo(uuid, uuid) from public, anon;
grant execute on function public.averias_confirmar_equipo(uuid, uuid) to authenticated;

-- El reporte con el equipo escrito (nueve parámetros, sin valores por omisión:
-- con ellos, la llamada de siete sería ambigua).
comment on function public.averias_reportar(uuid, uuid, text, boolean, boolean, text, jsonb, text, uuid) is
  'Cualquier cuenta activa reporta una avería o una posible avería de un equipo del padrón, con sus fotos ya en Storage; da el número AV-…, deja parado el equipo si la avería detiene el trabajo y avisa a Mantenimiento, al responsable del área y, si es un riesgo, a SSOMA. Sin equipo y con p_equipo_escrito y p_area, si la regla 35 de «Entre áreas» lo deja, el equipo queda «por confirmar» (migración 20261229500000).';
revoke all on function public.averias_reportar(uuid, uuid, text, boolean, boolean, text, jsonb, text, uuid) from public, anon;
grant execute on function public.averias_reportar(uuid, uuid, text, boolean, boolean, text, jsonb, text, uuid) to authenticated;

-- 6. Las reglas 14 y 35 gobiernan su candado y pasan a su modo aprobado ---------------------------
-- Sin motivo escrito (decisión 5): lo «por enlazar» y lo «por confirmar» ya dicen qué falta.
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = false, permiso_que_debe = v.permiso, paso = v.paso,
       documento_tipo = v.tipo, documento_tabla = v.tabla,
       permiso_que_espera = null, funcion_que_ve = null
  from (values
    ('OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'ordenes.crear',
     'Carga la OT del vehículo, o enlázalo en Vehículos con su código interno.', 'VEHICULO', 'registro_vehiculos'),
    ('EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'averias.atender',
     'Confirma en el reporte de avería qué equipo del padrón es.', 'AVERIA', 'averias')
  ) as v(codigo, permiso, paso, tipo, tabla)
 where r.codigo = v.codigo and r.modo = 'FRENA'
   and (r.gobernada, r.pide_motivo, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla,
        r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, false, v.permiso, v.paso, v.tipo, v.tabla, null::text, null::text);

do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'AVISA', null::integer,
          'Entrega 5C del plan de áreas independientes: el vehículo entra a fabricación con su placa, «OT por enlazar», y Administración la enlaza al cargar la OT.'),
      (2, 'EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'AVISA', null::integer,
          'Entrega 5C del plan de áreas independientes: la avería de un equipo que no está en el padrón se reporta «por confirmar», y Mantenimiento confirma cuál es al atenderla.')
    ) as v(orden, codigo, modo, dias, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, r.modo, r.dias, r.motivo);
    end if;
  end loop;
end $$;
