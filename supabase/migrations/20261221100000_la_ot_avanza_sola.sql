-- =============================================================================
-- LA OT AVANZA SOLA (entrega 2 del plan «áreas conectadas pero independientes»,
-- aprobado por DKS con las recomendaciones el 2026-12-16; decisión 4)
-- -----------------------------------------------------------------------------
-- Hasta hoy el estado de una orden lo cambiaba una persona: pasarla a «En
-- proceso» o a «Terminada» pide `ordenes.cambiar_estado`, que solo tienen el
-- Jefe de Producción y el Jefe de Taller, y registrar el acta pide
-- `ordenes.entregar`, que solo tiene el Jefe de Taller. Son puestos sin cuenta.
-- El taller reportaba, el avance llegaba al 100 %, la unidad salía por la
-- puerta, y la orden seguía «Aprobada»: todos esperaban a alguien que no entra
-- al sistema. Además, para iniciar pedía etapas y fechas que Diseño y
-- Administración ya no cargan en la OT (hoy van en el código interno).
--
-- Esta entrega quita esas tres esperas (reglas 7, 8 y 33 de «Entre áreas»):
--
--   · EL ESTADO SALE DE LO REGISTRADO (regla 7). Cada área registra lo suyo y
--     la OT se pone al día sola:
--       - el primer registro del taller la pasa a «En proceso»;
--       - el avance al 100 % la pasa a «Terminada» (en garantías y
--         mantenimientos, cuando Administración da por terminado el trabajo);
--       - el acta de conformidad o la salida del vehículo, la que queda en
--         «Ingreso y salida de vehículos», la pasan a «Entregada».
--     Y vale también de vuelta: si se anula el reporte que la había iniciado,
--     si el avance baja de 100 % o si se anula la salida del vehículo, la OT
--     regresa a donde dicen los registros. Así el error de un área se corrige
--     en esa área y no deja trabada la orden de otra.
--     Lo que una persona pone a mano se respeta: el sistema no deshace un
--     estado que puso una persona, y la OT que alguien reabre para retrabajo
--     queda en sus manos hasta que la dé por terminada. Al darla por terminada
--     otra vez, si no se lleva por sus etapas (la lleva el avance de su código,
--     o es una garantía o un mantenimiento), no la detienen sus etapas propias,
--     que nadie lleva: tampoco detuvieron al sistema. Tampoco toca la OT en
--     borrador, pausada, en control de calidad, facturada o anulada; pausarla
--     y reanudarla no cambia de dónde salió su estado.
--     La OT guarda de dónde salió su estado y desde cuándo, para que la
--     pantalla lo diga («En proceso desde el 16/12/2026: el taller registró su
--     primer reporte diario»). Eso lo anota el sistema: no se escribe a mano.
--
--   · EL INICIO YA NO PIDE ETAPAS NI FECHAS (regla 8). Lo marca el primer
--     registro del taller, o quien inicia a mano.
--
--   · EL ACTA LA REGISTRA ADMINISTRACIÓN (regla 33). El permiso
--     `ordenes.entregar` pasa a Administración mientras la regla esté quitada;
--     todo lo que ese permiso abre (el acta, el aviso a portería, la salida
--     física, su pendiente en «Te toca») sigue pidiendo el mismo permiso, así
--     que la acción y la política no se separan. Y «Terminada» sale del avance:
--     al registrar el acta, la OT se pone al día antes de mirar su estado. El
--     acta que llega cuando la unidad ya salió de la planta deja la OT
--     entregada por el acta, que es el documento.
--     Como la OT ahora puede estar «Entregada» sin acta (la entregó la salida
--     del vehículo), lo que el acta frena pasa de la entrega a la factura: sin
--     acta no se marca «Facturada». Las dos las registra el mismo puesto.
--
--   · LA GARANTÍA Y EL MANTENIMIENTO SOLO CAMBIAN DE ESTADO. Su vehículo ya
--     tiene su propio camino para salir (DKS, 2026-10-21 y 2026-11-20):
--     Administración da por terminado el trabajo y Tesorería revisa la salida
--     en el registro del vehículo. La OT de esos dos tipos se pone al día con
--     esos registros («Terminada», «Entregada»), y no le pide a nadie la
--     liberación de la OT, ni el acta, ni la factura: no manda esos avisos y la
--     aplicación no la cuenta entre lo que espera a Tesorería ni a quien
--     registra el acta. El acta se puede registrar igual, si hace falta. Vale
--     mientras la regla 7 esté quitada: si vuelve a «Frena», su estado lo
--     cambia otra vez una persona y su OT vuelve al circuito de todas.
--
-- Lo que NO cambia: la liberación de Tesorería para el acta (regla 34, es
-- plata), la aprobación de Gerencia para la OT (firma), y los botones de
-- siempre para quien tiene el permiso. Si el administrador vuelve una de estas
-- reglas a «Frena» en «Entre áreas», ese candado queda como estaba antes.
--
-- Para engancharse a los cambios de la OT se usan disparadores propios. De los
-- existentes se redefinen cinco funciones, con una guarda que detiene la
-- migración si producción las cambió a mano: las dos que deciden si un cambio
-- de estado pasa (para que reconozcan el que hace el sistema), la que pide
-- etapas y fechas (para que le pregunte a su regla), la tabla de pasos
-- válidos (dos pasos de vuelta, solo para el sistema) y la de los avisos de
-- cada paso (la OT que entrega la salida del vehículo pide su acta en vez de
-- mandar a facturar).
--
-- Lo que la auditoría pidió cerrar antes de entregar:
--   · EL ACTA QUEDA SELLADA. Es un documento numerado: por la API ya no se
--     actualiza, y al registrarla la sesión escribe solo lo del formulario; el
--     número, la fecha y quién la registró los pone el sistema (sección 8.1).
--   · EL AVANCE NO SE LEE DE LA COLUMNA DE LA OT, que se puede escribir por la
--     API: en la OT que se lleva por sus etapas se calcula de ellas (sección 5).
--   · SI EL SISTEMA NO LOGRA MOVER UNA OT, SE SABE. La falla queda anotada con
--     su motivo, se avisa al administrador del sistema y la revisión de cada
--     hora vuelve a intentar (sección 6).
--   · CUÁNDO SALIÓ LA UNIDAD LO LEE QUIEN VE LA OT, con una sola lectura para
--     la base y para la pantalla (sección 5): a quien no ve el registro de
--     vehículos la OT ya no le dice «Pendiente» con la unidad afuera.
-- =============================================================================

-- 0. La guarda: las funciones que se redefinen son las que el repositorio conoce -------------------
-- Antes de reemplazar una función que producción pudo cambiar a mano se compara
-- su texto con el que conoce el repositorio: el de antes de esta migración o el
-- de después (volver a aplicarla). Si no es ninguno, se detiene.
do $$
declare
  conocidas constant jsonb := '{
    "fn_ot_antes_update()": ["743f463697b57d917914c3c56726dcc7", "bfd50d4c7e47c6cdaf8f7dce944e249d"],
    "fn_ot_permiso_por_estado()": ["ebe3cbb87feeb0a4c4bf137e582c62a3", "fa5a6f5c576c333ba22c5aca7ddc81dd"],
    "fn_ot_exigir_plan_de_etapas()": ["43af1998c0b4490e4be5a3e4f7c439b9", "f5a77ac5b1820e430ee7245b7de964e3"],
    "ot_transicion_valida(public.estado_ot,public.estado_ot)": ["312cc2775fffc562ae83c8cdb7a39f3e", "7e61e0075877437998607778dcf14c42"],
    "fn_ot_avisa_de_estado()": ["1566e66e6c854b1901332781ea5b4380", "e88ba9d7aab9912a6beabf3a6382a161"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. De dónde sale el estado: tres columnas en la OT -----------------------------------------------
alter table public.ordenes_trabajo
  add column if not exists estado_segun         text,
  add column if not exists estado_segun_detalle text,
  add column if not exists estado_desde         timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.ordenes_trabajo'::regclass and conname = 'ck_ot_estado_segun') then
    alter table public.ordenes_trabajo add constraint ck_ot_estado_segun check (
      estado_segun is null or estado_segun in (
        -- Lo puso el sistema, por lo registrado:
        'PRIMER_REGISTRO', 'AVANCE_COMPLETO', 'TRABAJO_TERMINADO', 'SALIDA_DEL_VEHICULO',
        'AVANCE_INCOMPLETO', 'SIN_REGISTROS', 'SALIDA_ANULADA',
        -- Lo puso una persona: el acta, un botón, o reabrirla para retrabajo.
        'ACTA', 'A_MANO', 'REABIERTA'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.ordenes_trabajo'::regclass and conname = 'ck_ot_estado_segun_detalle') then
    alter table public.ordenes_trabajo add constraint ck_ot_estado_segun_detalle check (
      estado_segun_detalle is null or char_length(estado_segun_detalle) between 1 and 300);
  end if;
end $$;

comment on column public.ordenes_trabajo.estado_segun is
  'De dónde salió el estado que la OT tiene ahora. Por lo registrado: PRIMER_REGISTRO, AVANCE_COMPLETO, TRABAJO_TERMINADO (garantía o mantenimiento que Administración dio por terminado), SALIDA_DEL_VEHICULO, y de vuelta AVANCE_INCOMPLETO, SIN_REGISTROS, SALIDA_ANULADA. Por una persona: ACTA, A_MANO, REABIERTA (reabierta para retrabajo: queda en sus manos). Vacío en los estados de antes de la entrega 2. Lo anota el sistema.';
comment on column public.ordenes_trabajo.estado_segun_detalle is
  'La frase que dice de dónde salió el estado, para la pantalla: «El taller registró su primer reporte diario del código … el 16/12/2026.» Lo anota el sistema.';
comment on column public.ordenes_trabajo.estado_desde is
  'Desde cuándo la OT está en su estado. Lo anota el sistema; vacío en los estados de antes de la entrega 2.';

-- 2. Los pasos válidos: dos de vuelta, que solo da el sistema ---------------------------------------
create or replace function public.ot_transicion_valida(
  p_origen  public.estado_ot,
  p_destino public.estado_ot
) returns boolean
language sql
immutable
set search_path to 'public'
as $$
  select p_origen = p_destino
      or (p_origen::text || '>' || p_destino::text) = any (array[
        -- Preparación
        'BORRADOR>APROBADA',        'BORRADOR>ANULADA',
        'APROBADA>PROGRAMADA',      'APROBADA>EN_PROCESO',
        'APROBADA>BORRADOR',        'APROBADA>ANULADA',
        'PROGRAMADA>EN_PROCESO',    'PROGRAMADA>APROBADA',
        'PROGRAMADA>ANULADA',
        -- Ejecución en taller
        'EN_PROCESO>PAUSADA',       'EN_PROCESO>CONTROL_CALIDAD',
        'EN_PROCESO>TERMINADA',     'EN_PROCESO>ANULADA',
        'PAUSADA>EN_PROCESO',       'PAUSADA>ANULADA',
        -- Calidad: si el control observa la carrocería, vuelve a taller
        'CONTROL_CALIDAD>EN_PROCESO',
        'CONTROL_CALIDAD>TERMINADA',
        'CONTROL_CALIDAD>ANULADA',
        -- Cierre. TERMINADA todavía admite retrabajo antes de entregar.
        'TERMINADA>EN_PROCESO',     'TERMINADA>ENTREGADA',
        'TERMINADA>ANULADA',
        'ENTREGADA>FACTURADA',
        -- ENTREGADA, FACTURADA y ANULADA no vuelven a producción.
        -- De vuelta, solo el sistema (fn_ot_permiso_por_estado se lo niega a la
        -- gente): la OT que inició un registro del taller y se quedó sin
        -- registros, y la que entregó una salida del vehículo que después se anuló.
        'EN_PROCESO>APROBADA',      'ENTREGADA>TERMINADA'
      ]);
$$;

-- 2.1 Cómo se lleva una OT ---------------------------------------------------------------------------
-- De qué registros sale su «Terminada». Una sola definición, para lo que mira
-- los registros (`ot_lo_registrado`) y para la regla de las etapas abiertas
-- (`fn_ot_antes_update`):
--   · POR_SU_OT: la garantía y el mantenimiento. No tienen código interno ni un
--     avance que llegue a 100 %: Administración da por terminado el trabajo.
--   · POR_CODIGO: la OT de una cotización cuya unidad tiene código interno. La
--     lleva el avance de ese código, el mismo que muestra la lista de órdenes.
--   · POR_ETAPAS: las demás, por sus etapas propias.
-- Recibe el código de la unidad ya normalizado. No lee ninguna tabla.
create or replace function public.ot_como_se_lleva(p_tipo text, p_cotizacion uuid, p_codigo_de_la_unidad text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
           when p_tipo in ('MANTENIMIENTO', 'GARANTIA') then 'POR_SU_OT'
           when p_cotizacion is not null
                and p_codigo_de_la_unidad is not null
                and p_codigo_de_la_unidad <> 'PLANTA' then 'POR_CODIGO'
           else 'POR_ETAPAS'
         end
$$;
comment on function public.ot_como_se_lleva(text, uuid, text) is
  'Cómo se lleva una OT, por su tipo, su cotización y el código normalizado de su unidad: POR_SU_OT (garantía y mantenimiento), POR_CODIGO (la de una cotización con código interno) o POR_ETAPAS (por sus etapas propias). No lee tablas. La usan ot_lo_registrado y fn_ot_antes_update.';
-- La llama `fn_ot_antes_update`, que corre con el rol de quien cambia la OT.
revoke all on function public.ot_como_se_lleva(text, uuid, text) from public, anon;
grant execute on function public.ot_como_se_lleva(text, uuid, text) to authenticated, service_role;

-- 3. Las dos funciones que deciden si un cambio de estado pasa --------------------------------------
-- El cambio que hace `ot_poner_al_dia_su_estado` lleva una marca que vale dentro
-- de su transacción y solo para esa OT (`metalwork.estado_por_lo_registrado`).
-- La marca la pone y la quita esa función alrededor de su UPDATE: no hay otra
-- función que la ponga, y por la API no se puede escribir. Y aunque alguien
-- llegara a escribirla, solo cuenta cuando el cambio corre dentro de una
-- función del sistema: el UPDATE que llega directo de la API corre como
-- `authenticated` (o `anon`, o `service_role`) y ahí la marca no vale.
create or replace function public.fn_ot_antes_update()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  -- El sistema pone la OT al día con lo registrado: ese cambio lleva su marca.
  v_por_lo_registrado boolean;
  -- ¿Sus etapas propias cuentan para darla por terminada a mano?
  v_cuentan_sus_etapas boolean := true;
begin
  v_por_lo_registrado := coalesce(current_setting('metalwork.estado_por_lo_registrado', true), '') = new.id::text
                         and current_user not in ('authenticated', 'anon', 'service_role');

  if new.numero is distinct from old.numero then
    raise exception 'El número de la OT % no se puede modificar', old.numero
      using errcode = 'check_violation';
  end if;

  if new.estado is distinct from old.estado then
    if not public.ot_transicion_valida(old.estado, new.estado) then
      raise exception 'Transición de estado no permitida en la OT %: % → %',
        old.numero, old.estado, new.estado
        using errcode = 'check_violation',
              hint = 'Una OT ENTREGADA, FACTURADA o ANULADA ya no vuelve a producción.';
    end if;

    -- Programar exige tener plazo: sin fechas no hay programación posible.
    if new.estado = 'PROGRAMADA'
       and (new.fecha_inicio_programada is null or new.fecha_fin_programada is null) then
      raise exception 'La OT % no se puede programar sin fecha de inicio y fin programadas', old.numero
        using errcode = 'check_violation';
    end if;

    -- Sin acta de conformidad no hay entrega: el acta es el respaldo documental.
    -- Lo único que la da por entregada sin acta es la salida del vehículo que
    -- quedó en su registro, y ese paso lo da el sistema.
    if new.estado = 'ENTREGADA' and not v_por_lo_registrado
       and not exists (select 1 from public.ot_entregas t where t.orden_id = new.id) then
      raise exception 'La OT % no se puede entregar sin acta de conformidad', old.numero
        using errcode = 'check_violation',
              hint = 'Registre el acta en ot_entregas: ella misma pasa la OT a ENTREGADA.';
    end if;

    -- No se cierra una OT con etapas de taller todavía abiertas. Cuando la
    -- cierra el sistema ya miró lo que corresponde a esa OT: el avance de su
    -- código, o sus etapas si se lleva por ellas.
    if new.estado = 'TERMINADA' and not v_por_lo_registrado then
      -- La que alguien reabrió para retrabajo la vuelve a cerrar esa persona: el
      -- sistema no toca la reabierta. Si no se lleva por sus etapas (la lleva
      -- el avance de su código, o es una garantía o un mantenimiento), sus
      -- etapas propias no la detienen, igual que no detuvieron al sistema la
      -- primera vez; si no, se quedaba «En proceso» para siempre por etapas
      -- que nadie lleva. La unidad se lee con los ojos de quien cambia el
      -- estado: a quien no la ve le vale la regla de siempre.
      if old.estado_segun = 'REABIERTA' then
        v_cuentan_sus_etapas := public.ot_como_se_lleva(
          new.tipo_trabajo::text, new.cotizacion_pdf_id,
          (select public.normalizar_codigo_interno(u.codigo_interno)
             from public.unidades u where u.id = new.unidad_id)) = 'POR_ETAPAS';
      end if;
      if v_cuentan_sus_etapas
         and exists (select 1 from public.ot_etapas e
                      where e.orden_id = new.id
                        and e.estado not in ('TERMINADA', 'OMITIDA')) then
        raise exception 'La OT % tiene etapas sin terminar', old.numero
          using errcode = 'check_violation',
                hint = 'Termine u omita todas las etapas antes de dar por terminada la OT.';
      end if;
    end if;

    -- Sellado automático de las fechas reales.
    if new.estado = 'EN_PROCESO' and new.fecha_inicio_real is null then
      new.fecha_inicio_real := now();
    end if;
    if new.estado = 'TERMINADA' and new.fecha_fin_real is null then
      new.fecha_fin_real := now();
    end if;
    -- Al reanudar se limpia el motivo de la pausa que quedó atrás.
    if old.estado = 'PAUSADA' and new.estado <> 'PAUSADA' then
      new.motivo_pausa := null;
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.fn_ot_permiso_por_estado()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.estado is distinct from old.estado then
    -- El estado que sale de lo registrado no lo cambia una persona: lo pone el
    -- sistema cuando cada área registra lo suyo, y no pide el permiso de nadie.
    if coalesce(current_setting('metalwork.estado_por_lo_registrado', true), '') = new.id::text
       and current_user not in ('authenticated', 'anon', 'service_role') then
      return new;
    end if;

    -- Los dos pasos de vuelta son solo del sistema, que los da cuando se anula
    -- el registro que había movido la OT. Sin sesión (una migración) el control
    -- lo da el acceso a la base, igual que en exigir_permiso.
    if (old.estado = 'EN_PROCESO' and new.estado = 'APROBADA')
       or (old.estado = 'ENTREGADA' and new.estado = 'TERMINADA') then
      if public.usuario_actual() is not null
         or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
        raise exception 'La OT % no vuelve de «%» a «%» a mano: ese paso lo deshace el sistema, cuando se anula el registro que la había movido.',
          old.numero,
          case old.estado when 'EN_PROCESO' then 'En proceso' else 'Entregada' end,
          case new.estado when 'APROBADA' then 'Aprobada' else 'Terminada' end
          using errcode = 'check_violation';
      end if;
      return new;
    end if;

    if old.abierta_en_taller
       and old.estado = 'BORRADOR'
       and new.estado in ('APROBADA', 'ANULADA')
       and public.tiene_permiso('ordenes.revisar_taller') then
      return new;
    end if;

    -- Pausar la orden en proceso y reanudarla: Administración, con
    -- `ordenes.pausar` (DKS, 2026-11-26), o quien cambia estados.
    if (old.estado = 'EN_PROCESO' and new.estado = 'PAUSADA')
       or (old.estado = 'PAUSADA' and new.estado = 'EN_PROCESO') then
      if not public.tiene_permiso('ordenes.pausar') then
        perform public.exigir_permiso('ordenes.cambiar_estado');
      end if;
      return new;
    end if;

    case new.estado
      when 'APROBADA'  then perform public.exigir_permiso('ordenes.aprobar');
      when 'ANULADA'   then perform public.exigir_permiso('ordenes.anular');
      when 'ENTREGADA' then perform public.exigir_permiso('ordenes.entregar');
      when 'FACTURADA' then
        -- Sin sesión (una migración, la clave de servicio) el control lo da el
        -- acceso a la base, igual que en exigir_permiso.
        if public.usuario_actual() is not null
           and not (public.es_admin()
                    or public.tiene_permiso('ordenes.editar')
                    or public.tiene_permiso('ordenes.cambiar_estado')) then
          raise exception 'No tienes permiso para marcar la orden como facturada.'
            using errcode = 'insufficient_privilege';
        end if;
      else                  perform public.exigir_permiso('ordenes.cambiar_estado');
    end case;
  end if;
  return new;
end;
$$;

-- La que pide etapas y fechas para iniciar le pregunta a su regla (la 8). Pasa a
-- correr como dueña: `entre_areas_deja_seguir` es interna, y así además ve las
-- etapas de la OT aunque quien cambia el estado no las lea.
create or replace function public.fn_ot_exigir_plan_de_etapas()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.plan_etapas_manual and new.estado is distinct from old.estado
     and new.estado in ('PROGRAMADA', 'EN_PROCESO')
     and old.estado = 'APROBADA' then
    if not exists (select 1 from public.ot_etapas where orden_id = new.id)
       and not public.entre_areas_deja_seguir('ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'ORDEN_TRABAJO', new.id, 'OT ' || new.numero) then
      raise exception 'Diseño debe definir las etapas de la OT % antes de iniciar el taller', new.numero;
    end if;
  end if;
  if new.plan_etapas_manual and new.estado is distinct from old.estado
     and new.estado in ('PROGRAMADA', 'EN_PROCESO')
     and exists (select 1 from public.ot_etapas where orden_id = new.id
                 and (fecha_inicio_programada is null or fecha_fin_programada is null))
     and not public.entre_areas_deja_seguir('ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'ORDEN_TRABAJO', new.id, 'OT ' || new.numero) then
    raise exception 'Administración debe poner inicio y fin a todas las etapas de la OT %', new.numero;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_ot_exigir_plan_de_etapas() from public, anon, authenticated;

-- 4. De dónde salió el estado lo anota el sistema ---------------------------------------------------
-- La tabla se escribe con permiso a nivel de tabla: sin este disparador, quien
-- puede cambiar el estado podría escribir también de dónde salió. Con la marca
-- pasa lo que anota `ot_poner_al_dia_su_estado`; sin ella, si el estado cambió
-- lo anota aquí (el acta, un botón, la OT reabierta), y si no cambió, no se toca.
-- Pausar y reanudar no lo cambian: la OT reanudada vuelve a ser la de antes.
-- No corre como dueña, para poder distinguir el cambio del sistema del que
-- llega directo de la API; el acta la lee con los ojos de quien cambia el
-- estado, y si no la puede leer, la frase queda vacía.
create or replace function public.fn_ot_anota_de_donde_sale_su_estado()
returns trigger
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_acta record;
begin
  if tg_op = 'INSERT' then
    -- La OT que nace está en su estado desde ahora, y nadie lo puso todavía.
    new.estado_segun := null;
    new.estado_segun_detalle := null;
    new.estado_desde := now();
    return new;
  end if;
  if coalesce(current_setting('metalwork.estado_por_lo_registrado', true), '') = new.id::text
     and current_user not in ('authenticated', 'anon', 'service_role') then
    return new;
  end if;
  if new.estado is distinct from old.estado then
    new.estado_desde := now();
    if new.estado = 'PAUSADA' or (old.estado = 'PAUSADA' and new.estado = 'EN_PROCESO') then
      -- La pausa no cambia de dónde salió el «En proceso»: al reanudar, la OT
      -- sigue siendo la que inició el taller, la que alguien reabrió o la que se
      -- puso a mano, y el sistema la trata igual que antes de pausarla.
      new.estado_segun := old.estado_segun;
      new.estado_segun_detalle := old.estado_segun_detalle;
      return new;
    end if;
    new.estado_segun_detalle := null;
    if new.estado = 'ENTREGADA' then
      -- A «Entregada» una persona llega solo con el acta registrada.
      new.estado_segun := 'ACTA';
      begin
        select e.numero, e.fecha_entrega into v_acta
          from public.ot_entregas e where e.orden_id = new.id order by e.creado_en desc limit 1;
        if v_acta.numero is not null then
          new.estado_segun_detalle := left(format('Acta de conformidad %s del %s.', v_acta.numero, to_char(v_acta.fecha_entrega, 'DD/MM/YYYY')), 300);
        end if;
      exception when insufficient_privilege then
        null;
      end;
    elsif new.estado = 'EN_PROCESO' and old.estado in ('TERMINADA', 'CONTROL_CALIDAD') then
      -- Reabierta para retrabajo: queda en manos de quien la reabrió.
      new.estado_segun := 'REABIERTA';
    else
      new.estado_segun := 'A_MANO';
    end if;
  elsif new.estado_segun is distinct from old.estado_segun
        or new.estado_segun_detalle is distinct from old.estado_segun_detalle
        or new.estado_desde is distinct from old.estado_desde then
    raise exception 'De dónde sale el estado de la OT % lo anota el sistema: no se escribe a mano.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_ot_anota_de_donde_sale_su_estado() from public, anon, authenticated;
create or replace trigger trg_ot_anota_de_donde_sale_su_estado
  before insert or update on public.ordenes_trabajo
  for each row execute function public.fn_ot_anota_de_donde_sale_su_estado();

-- 5. Lo registrado de una OT ------------------------------------------------------------------------
-- Los hechos de los que sale el estado, en una fila. Tres clases de OT:
--   POR_SU_OT   garantía o mantenimiento: se reporta con el código «OT 2921-2026»
--               y termina cuando Administración da por terminado el trabajo.
--   POR_CODIGO  la OT de una cotización con el código interno de su unidad: el
--               mismo avance que muestran sus pantallas (`avance_de_ordenes`).
--   POR_ETAPAS  las demás: el avance y las etapas de la propia OT.
-- EMPEZÓ: hay un registro del taller: avance en la hoja de la OT, reporte
-- diario del código, etapa del código con fecha real, visto bueno de un
-- accesorio o paso de la verificación. Son los mismos que frenan la corrección
-- de la ficha (`la_ot_avanzo`), con una diferencia: la reparación o la garantía
-- hecha en el sistema (migración 20261219100000) no se lleva por el código de
-- su unidad, que es de la fabricación, y `la_ot_avanzo` sí lo mira. Los planos de Diseño no cuentan como inicio del taller.
-- Si el código ya tuvo otra OT antes, cuenta lo de después de esta (el código
-- trae trabajos anteriores); si no, cuenta todo, también lo que el taller
-- registró antes de que Administración cargara la OT.
-- TERMINÓ: según la clase. En POR_CODIGO pide además que haya empezado: el
-- código que ya venía al 100 % de un trabajo anterior no termina la OT nueva.
-- SALIÓ: hay acta, o el último registro vigente del vehículo para esta OT
-- tiene salida y no es al arenado (la misma lectura que la ficha del cliente).
-- Interna: no pide permiso y no la llama la gente (la función va después de
-- la que calcula el avance por etapas, que usa).

-- El avance de la OT que se lleva por sus propias etapas, calculado de ellas
-- con la cuenta de `ot_recalcular_avance`: cada etapa pesa su `peso_pct` si el
-- plan es a mano, o sus horas estimadas; las omitidas no cuentan, y lo que el
-- plan a mano no contempla cuenta como pendiente. Sin etapas, nada.
-- No se lee de `ordenes_trabajo.avance_porcentaje`: esa columna la escribe por
-- la API quien puede editar la OT, y un 100 puesto a mano terminaba una orden
-- sin un solo registro del taller. De esa columna no sale ningún estado.
create or replace function public.ot_avance_de_sus_etapas(p_orden uuid)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_manual         boolean;
  v_sin_contemplar numeric := 0;
  v_avance         numeric;
begin
  select t.plan_etapas_manual into v_manual from public.ordenes_trabajo t where t.id = p_orden;
  if not found or not exists (select 1 from public.ot_etapas e where e.orden_id = p_orden) then
    return null;
  end if;
  if v_manual then
    select greatest(0, 100 - coalesce(sum(e.peso_pct), 0)) into v_sin_contemplar
      from public.ot_etapas e where e.orden_id = p_orden;
  end if;
  select coalesce(round(
           sum(e.avance_porcentaje * (case when v_manual then coalesce(e.peso_pct, 0)
                                           else coalesce(nullif(e.horas_estimadas, 0), 1) end))
             filter (where e.estado <> 'OMITIDA')
           / nullif(sum(case when v_manual then coalesce(e.peso_pct, 0)
                             else coalesce(nullif(e.horas_estimadas, 0), 1) end)
                      filter (where e.estado <> 'OMITIDA') + v_sin_contemplar, 0), 2), 0)
    into v_avance
    from public.ot_etapas e where e.orden_id = p_orden;
  return v_avance;
end;
$$;
comment on function public.ot_avance_de_sus_etapas(uuid) is
  'El avance de una OT calculado de sus etapas, con la cuenta de ot_recalcular_avance. De aquí sale si la OT por etapas terminó, y no de la columna avance_porcentaje, que se puede escribir por la API. Interna.';
revoke all on function public.ot_avance_de_sus_etapas(uuid) from public, anon, authenticated;

-- Cuándo salió de la planta el vehículo de la OT, según su registro de ingreso y
-- salida: el último registro vigente de esa OT, si tiene salida y no fue al
-- arenado. Una sola definición, para que la base y la pantalla no digan dos
-- cosas: de aquí sale si la OT queda entregada (`ot_lo_registrado`) y lo que lee
-- la pantalla de la OT (`ot_salida_del_vehiculo`). En plpgsql, porque la revisión
-- de cada hora la llama OT por OT (skill datos › Rendimiento).
create or replace function public.ot_cuando_salio_su_vehiculo(p_orden uuid)
returns timestamptz
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_salida timestamptz;
begin
  select case when r.salida_en is not null and not r.sale_al_arenado then r.salida_en end
    into v_salida
    from public.registro_vehiculos r
   where r.anulado_en is null and r.orden_id = p_orden
   order by r.ingreso_en desc
   limit 1;
  return v_salida;
end;
$$;
comment on function public.ot_cuando_salio_su_vehiculo(uuid) is
  'Cuándo salió de la planta el vehículo de una OT según su registro de ingreso y salida (el último vigente; la salida al arenado no cuenta), o null. Interna: la usan ot_lo_registrado y ot_salida_del_vehiculo.';
revoke all on function public.ot_cuando_salio_su_vehiculo(uuid) from public, anon, authenticated;

-- Lo mismo, para la pantalla de la OT. El registro de vehículos lo leen
-- Requerimientos, Administración y Gerencia; pero cuándo salió la unidad de una
-- OT es un dato de esa OT, y la base ya se lo cuenta a todo el que la ve cuando
-- la entrega por esa salida («El vehículo salió de la planta el …», en la OT y
-- en su historial). Sin esta lectura, a quien no ve los vehículos la tarjeta
-- «Salida de la unidad» y el expediente le volvían a decir «Pendiente» y «falta
-- avisar que la unidad puede cruzar» en cuanto se registraba el acta, con la
-- unidad ya afuera. Devuelve solo el momento de la salida, y solo a quien ve esa
-- OT: del registro del vehículo no sale nada más. Con columna con nombre, para
-- que Supabase y el banco local la entreguen igual (skill esquema › Trampas).
create or replace function public.ot_salida_del_vehiculo(p_orden uuid)
returns table (salida_en timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
rows 1
as $$
#variable_conflict use_column
declare
  v_salida timestamptz;
begin
  if p_orden is null or not public.puede_ver_orden(p_orden) then
    return;
  end if;
  v_salida := public.ot_cuando_salio_su_vehiculo(p_orden);
  if v_salida is not null then
    return query select v_salida;
  end if;
end;
$$;
comment on function public.ot_salida_del_vehiculo(uuid) is
  'Cuándo salió de la planta el vehículo de una OT, para quien ve esa OT (puede_ver_orden): una fila con salida_en, o ninguna si no salió, salió al arenado o no ve la OT. No entrega nada más del registro del vehículo.';
revoke all on function public.ot_salida_del_vehiculo(uuid) from public, anon;
grant execute on function public.ot_salida_del_vehiculo(uuid) to authenticated;

create or replace function public.ot_lo_registrado(p_orden uuid)
returns table (
  clase       text,
  codigo      text,
  avance      numeric,
  empezo      boolean,
  empezo_con  text,
  empezo_el   date,
  termino     boolean,
  termino_con text,
  termino_el  date,
  salio       boolean,
  salio_con   text,
  salio_el    date,
  documento   text
)
language plpgsql
stable
set search_path to 'public'
rows 1
as $$
#variable_conflict use_column
declare
  o             record;
  v_hoy         constant date := (now() at time zone 'America/Lima')::date;
  v_clase       text;
  v_codigo      text;
  v_acotado     boolean := false;
  v_desde       timestamptz;
  v_dia         date;
  v_avance      numeric;
  v_hay         boolean;
  v_fecha       date;
  v_empezo_con  text;
  v_empezo_el   date;
  v_termino     boolean := false;
  v_termino_con text;
  v_termino_el  date;
  v_salio       boolean := false;
  v_salio_con   text;
  v_salio_el    date;
  v_salida      timestamptz;
  v_documento   text;
begin
  select t.id, t.numero, t.tipo_trabajo::text as tipo, t.cotizacion_pdf_id, t.creado_en,
         public.normalizar_codigo_interno(u.codigo_interno) as codigo_unidad,
         (select e.emitida_en from public.ot_emitidas_en_sistema e where e.orden_id = t.id order by e.emitida_en limit 1) as emitida_en
    into o
    from public.ordenes_trabajo t
    left join public.unidades u on u.id = t.unidad_id
   where t.id = p_orden;
  if not found then
    return;
  end if;

  v_clase := public.ot_como_se_lleva(o.tipo, o.cotizacion_pdf_id, o.codigo_unidad);
  if v_clase = 'POR_SU_OT' then
    v_codigo := public.normalizar_codigo_interno(public.codigo_de_la_ot(o.numero));
  elsif v_clase = 'POR_CODIGO' then
    v_codigo := o.codigo_unidad;
    -- ¿El código ya tuvo otra OT antes de esta? Entonces sus registros de
    -- antes son de aquel trabajo.
    v_acotado := exists (
      select 1 from public.ordenes_trabajo x
        join public.unidades ux on ux.id = x.unidad_id
       where x.id <> o.id and x.estado <> 'ANULADA'
         and x.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
         and (x.creado_en, x.id) < (o.creado_en, o.id)
         and public.normalizar_codigo_interno(ux.codigo_interno) = v_codigo);
    v_desde := coalesce(o.emitida_en, o.creado_en);
    v_dia := (v_desde at time zone 'America/Lima')::date;
  end if;

  -- EMPEZÓ. Se queda con el registro más antiguo.
  select min(x.el) into v_fecha from (
    select min(a.fecha) as el from public.ot_avances a where a.orden_id = p_orden
    union all
    select min((r.creado_en at time zone 'America/Lima')::date) from public.ot_etapa_reportes r where r.orden_id = p_orden
    union all
    select min(aa.fecha) from public.ot_actividad_avances aa where aa.orden_id = p_orden and aa.avance_pct > 0
  ) x;
  if v_fecha is not null then
    v_empezo_con := 'AVANCE_DE_LA_OT';
    v_empezo_el := v_fecha;
  end if;

  if v_codigo is not null then
    select min(r.fecha) into v_fecha
      from public.reportes_diarios r
     where r.anulado_en is null
       and (not v_acotado or r.creado_en >= v_desde)
       and public.normalizar_codigo_interno(r.codigo_interno) = v_codigo;
    if v_fecha is not null and (v_empezo_el is null or v_fecha < v_empezo_el) then
      v_empezo_con := 'REPORTE_DIARIO';
      v_empezo_el := v_fecha;
    end if;

    select min(coalesce(ce.inicio_real, ce.fin_real)) into v_fecha
      from public.codigo_etapas ce
     where ce.quitada_en is null
       and (ce.inicio_real is not null or ce.fin_real is not null)
       and (not v_acotado
            or ce.inicio_real >= v_dia or ce.fin_real >= v_dia
            or (ce.creado_en >= v_desde and ce.inicio_real is not null))
       and public.normalizar_codigo_interno(ce.codigo_interno) = v_codigo;
    if v_fecha is not null and (v_empezo_el is null or v_fecha < v_empezo_el) then
      v_empezo_con := 'ETAPA_DEL_CODIGO';
      v_empezo_el := v_fecha;
    end if;
  end if;

  select count(*) > 0, min((a.verificado_en at time zone 'America/Lima')::date) into v_hay, v_fecha
    from public.ot_accesorios a where a.orden_id = p_orden and a.verificado;
  if v_hay and (v_empezo_el is null or coalesce(v_fecha, v_hoy) < v_empezo_el) then
    v_empezo_con := 'ACCESORIO';
    v_empezo_el := coalesce(v_fecha, v_hoy);
  end if;

  select count(*) > 0, min((least(v.avance_1_en, v.avance_2_en) at time zone 'America/Lima')::date) into v_hay, v_fecha
    from public.ot_verificaciones v where v.orden_id = p_orden and (v.avance_1 or v.avance_2);
  if v_hay and (v_empezo_el is null or coalesce(v_fecha, v_hoy) < v_empezo_el) then
    v_empezo_con := 'VERIFICACION';
    v_empezo_el := coalesce(v_fecha, v_hoy);
  end if;

  -- TERMINÓ.
  if v_clase = 'POR_SU_OT' then
    select (g.terminada_en at time zone 'America/Lima')::date into v_fecha
      from public.ot_garantia_terminada g where g.orden_id = p_orden order by g.terminada_en limit 1;
    if found then
      v_termino := true;
      v_termino_con := 'TRABAJO_TERMINADO';
      v_termino_el := v_fecha;
    end if;
  elsif v_clase = 'POR_CODIGO' then
    -- El mismo cálculo de `avance_de_ordenes`.
    select coalesce(round(k.de_planos + (100 - k.peso) / 100 * k.resto, 0), 0), k.ultimo_reporte
      into v_avance, v_fecha
      from public.codigo_interno_avance_calculado(v_codigo) k
     where k.codigo = v_codigo
     limit 1;
    v_avance := coalesce(v_avance, 0);
    if v_empezo_con is not null and v_avance >= 100 then
      v_termino := true;
      v_termino_con := 'AVANCE_COMPLETO';
      -- El día del registro que lo completó: el último reporte diario o la
      -- última etapa que se dio por terminada, lo que haya sido después. (Con
      -- un reporte al 90 % el viernes y la etapa cerrada el sábado, es el sábado.)
      v_termino_el := least(v_hoy, coalesce(
        greatest(
          v_fecha,
          (select max(ce.fin_real) from public.codigo_etapas ce
            where ce.quitada_en is null and public.normalizar_codigo_interno(ce.codigo_interno) = v_codigo)),
        v_hoy));
    end if;
  else
    -- De sus etapas, no de la columna de la OT: pide al menos una etapa que
    -- cuente, todas terminadas y la cuenta en 100.
    v_avance := coalesce(public.ot_avance_de_sus_etapas(p_orden), 0);
    if v_avance >= 100
       and exists (select 1 from public.ot_etapas e
                    where e.orden_id = p_orden and e.estado <> 'OMITIDA')
       and not exists (select 1 from public.ot_etapas e
                        where e.orden_id = p_orden and e.estado not in ('TERMINADA', 'OMITIDA')) then
      v_termino := true;
      v_termino_con := 'AVANCE_COMPLETO';
      v_termino_el := least(v_hoy, coalesce(
        (select max((e.fecha_fin_real at time zone 'America/Lima')::date) from public.ot_etapas e where e.orden_id = p_orden),
        v_hoy));
    end if;
  end if;

  -- SALIÓ.
  select e.numero, e.fecha_entrega into v_documento, v_fecha
    from public.ot_entregas e where e.orden_id = p_orden order by e.creado_en limit 1;
  if found then
    v_salio := true;
    v_salio_con := 'ACTA';
    v_salio_el := v_fecha;
  else
    -- La salida del vehículo, con la misma lectura que ve la pantalla de la OT.
    v_salida := public.ot_cuando_salio_su_vehiculo(p_orden);
    if v_salida is not null then
      v_salio := true;
      v_salio_con := 'SALIDA_DEL_VEHICULO';
      v_salio_el := (v_salida at time zone 'America/Lima')::date;
    end if;
  end if;

  return query
  select v_clase, v_codigo, v_avance,
         v_empezo_con is not null, v_empezo_con, v_empezo_el,
         v_termino, v_termino_con, v_termino_el,
         v_salio, v_salio_con, v_salio_el,
         v_documento;
end;
$$;
comment on function public.ot_lo_registrado(uuid) is
  'Los hechos de los que sale el estado de una OT, en una fila: si el taller empezó (y con qué registro), si terminó (el avance de su código al 100 %, sus etapas, o la garantía o el mantenimiento dados por terminados) y si la unidad salió (el acta, o la salida del vehículo en su registro). Interna: la usa ot_poner_al_dia_su_estado.';
revoke all on function public.ot_lo_registrado(uuid) from public, anon, authenticated;

-- 6. El paso que pone la OT al día ------------------------------------------------------------------
-- Compara el estado de la OT con lo registrado y da los pasos que falten, de
-- uno en uno y siempre por un paso válido, para que cada uno deje su fila en el
-- historial y dispare lo de siempre (los avisos a Tesorería y a quien entrega,
-- los trámites de la unidad). Reglas:
--   · Solo actúa si la regla lo deja (`p_regla`: la 7; al registrar el acta, la
--     33). Con la regla en FRENA no hace nada: el candado queda como antes.
--   · No toca la OT en borrador, pausada, en control de calidad, facturada o
--     anulada, ni la que alguien reabrió a mano para retrabajo.
--   · Hacia adelante avanza siempre. Hacia atrás, solo si el estado de ahora lo
--     puso el sistema: lo que puso una persona no se deshace solo.
--   · Antes de iniciar le pregunta a la regla 8; si esa regla frena y faltan
--     etapas o fechas, espera sin levantar error: el candado de otra área no
--     detiene el registro del taller.
--   · La entregada con su acta ya no se mueve. La que entregó la salida del
--     vehículo vuelve a «Terminada» si esa salida se anula, y si después llega
--     su acta, queda entregada por el acta.
-- Devuelve el estado nuevo, o nada si no movió la OT.
create or replace function public.ot_poner_al_dia_su_estado(
  p_orden       uuid,
  p_regla       text default 'PERMISO_PARA_EL_ESTADO_DE_LA_OT',
  p_sin_esperar boolean default false
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  o          public.ordenes_trabajo%rowtype;
  h          record;
  v_antes    public.estado_ot;
  v_ahora    constant timestamptz := now();
  -- Dónde está y adónde va: 1 aprobada o programada, 2 en proceso, 3 terminada, 4 entregada.
  v_rango    integer;
  v_meta     integer;
  v_paso     public.estado_ot;
  v_segun    text;
  v_detalle  text;
  v_inicio   timestamptz;
  v_fin      timestamptz;
  v_vueltas  integer := 0;
  -- Las frases de lo registrado, para la pantalla y el historial.
  t_empezo   text;
  t_termino  text;
  t_salio    text;
begin
  if p_orden is null then
    return null;
  end if;
  -- En fila con quien esté cambiando la misma OT. La revisión de cada hora no
  -- espera: la OT que alguien tiene tomada la mira en la vuelta siguiente.
  -- El candado es el de un cambio que no toca la llave (`for no key update`):
  -- no detiene a quien registra una fila que apunta a esta OT (un reporte, un
  -- avance, un vehículo), que solo necesita que la OT siga existiendo.
  if p_sin_esperar then
    select * into o from public.ordenes_trabajo t where t.id = p_orden for no key update skip locked;
  else
    select * into o from public.ordenes_trabajo t where t.id = p_orden for no key update;
  end if;
  if not found or o.estado not in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'TERMINADA', 'ENTREGADA') then
    return null;
  end if;
  -- Reabierta para retrabajo: es de quien la reabrió hasta que la dé por terminada.
  if o.estado = 'EN_PROCESO' and o.estado_segun = 'REABIERTA' then
    return null;
  end if;
  -- Entregada con su acta, o a mano: de ahí ya no se mueve sola.
  if o.estado = 'ENTREGADA' and o.estado_segun is distinct from 'SALIDA_DEL_VEHICULO' then
    return null;
  end if;
  if not public.entre_areas_deja_seguir(p_regla, 'ORDEN_TRABAJO', o.id, 'OT ' || o.numero) then
    return null;
  end if;

  select * into h from public.ot_lo_registrado(o.id);
  if not found then
    return null;
  end if;
  v_antes := o.estado;
  v_meta := case when h.salio then 4 when h.termino then 3 when h.empezo then 2 else 1 end;

  if h.empezo then
    t_empezo := case h.empezo_con
      when 'REPORTE_DIARIO'   then format('El taller registró su primer reporte diario del código %s el %s.', h.codigo, to_char(h.empezo_el, 'DD/MM/YYYY'))
      when 'ETAPA_DEL_CODIGO' then format('Empezó una etapa del código %s el %s.', h.codigo, to_char(h.empezo_el, 'DD/MM/YYYY'))
      when 'AVANCE_DE_LA_OT'  then format('El taller reportó su primer avance en la OT el %s.', to_char(h.empezo_el, 'DD/MM/YYYY'))
      when 'ACCESORIO'        then format('Se dio el primer visto bueno a un accesorio de la ficha el %s.', to_char(h.empezo_el, 'DD/MM/YYYY'))
      else                         format('El taller marcó su primer paso de la verificación el %s.', to_char(h.empezo_el, 'DD/MM/YYYY'))
    end;
  end if;
  if h.termino then
    t_termino := case
      when h.clase = 'POR_SU_OT' and o.tipo_trabajo::text = 'GARANTIA'
        then format('Administración dio por terminada la garantía el %s.', to_char(h.termino_el, 'DD/MM/YYYY'))
      when h.clase = 'POR_SU_OT'
        then format('Administración dio por terminado el mantenimiento el %s.', to_char(h.termino_el, 'DD/MM/YYYY'))
      when h.clase = 'POR_CODIGO'
        then format('El avance del código %s llegó al 100 %% el %s.', h.codigo, to_char(h.termino_el, 'DD/MM/YYYY'))
      else format('El avance de la OT llegó al 100 %% y todas sus etapas están terminadas (%s).', to_char(h.termino_el, 'DD/MM/YYYY'))
    end;
  end if;
  if h.salio then
    t_salio := case h.salio_con
      when 'ACTA' then format('Acta de conformidad %s del %s.', h.documento, to_char(h.salio_el, 'DD/MM/YYYY'))
      else             format('El vehículo salió de la planta el %s.', to_char(h.salio_el, 'DD/MM/YYYY'))
    end;
  end if;

  -- Entregada por la salida del vehículo y ya con su acta: desde ahí la
  -- entrega la respalda el acta, que es el documento. No cambia el estado ni
  -- deja otra fila en el historial (el acta ya dejó la suya): solo de dónde
  -- sale. Y con el acta, la OT ya no se mueve sola.
  if o.estado = 'ENTREGADA' and h.salio and h.salio_con = 'ACTA' then
    perform set_config('metalwork.estado_por_lo_registrado', o.id::text, true);
    update public.ordenes_trabajo t
       set estado_segun = 'ACTA',
           estado_segun_detalle = left(t_salio, 300)
     where t.id = o.id;
    perform set_config('metalwork.estado_por_lo_registrado', '', true);
    -- Con el acta ya se puede facturar: el aviso que la OT entregada por la
    -- salida del vehículo no dio en su momento (ahí pidió el acta). La garantía
    -- y el mantenimiento no piden factura mientras la regla 7 esté quitada
    -- (`fn_ot_avisa_de_estado`).
    if o.tipo_trabajo::text not in ('GARANTIA', 'MANTENIMIENTO')
       or not exists (select 1 from public.reglas_entre_areas g
                       where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'SE_QUITA') then
      perform public.notificar_a_permiso(
        'ordenes.editar',
        'Orden ' || o.numero || ' entregada: falta facturar',
        'La unidad ya salió y su acta de conformidad ya está registrada. Cuando esté la factura, márcala como facturada.',
        '/ordenes/' || o.id, 'ordenes_trabajo', o.id, public.usuario_actual());
    end if;
    return null;
  end if;

  loop
    v_vueltas := v_vueltas + 1;
    exit when v_vueltas > 4;
    v_rango := case o.estado when 'ENTREGADA' then 4 when 'TERMINADA' then 3 when 'EN_PROCESO' then 2 else 1 end;
    exit when v_rango = v_meta;

    v_inicio := o.fecha_inicio_real;
    v_fin := o.fecha_fin_real;

    if v_meta > v_rango then
      -- HACIA ADELANTE. La fecha real es la del registro, no la de este momento.
      if v_rango = 1 then
        if o.plan_etapas_manual
           and ((o.estado = 'APROBADA' and not exists (select 1 from public.ot_etapas e where e.orden_id = o.id))
                or exists (select 1 from public.ot_etapas e
                            where e.orden_id = o.id
                              and (e.fecha_inicio_programada is null or e.fecha_fin_programada is null)))
           and not public.entre_areas_deja_seguir('ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'ORDEN_TRABAJO', o.id, 'OT ' || o.numero) then
          exit;
        end if;
        v_paso := 'EN_PROCESO';
        v_segun := 'PRIMER_REGISTRO';
        v_detalle := coalesce(t_empezo, t_termino, t_salio);
        v_inicio := coalesce(o.fecha_inicio_real,
                             least(v_ahora, coalesce((h.empezo_el + time '12:00') at time zone 'America/Lima', v_ahora)));
        -- La que recién inicia no tiene fin: uno que quedara de antes chocaría
        -- con la regla de las fechas (el fin no va antes del inicio).
        v_fin := null;
      elsif v_rango = 2 then
        v_paso := 'TERMINADA';
        v_segun := case when h.clase = 'POR_SU_OT' then 'TRABAJO_TERMINADO' else 'AVANCE_COMPLETO' end;
        v_detalle := coalesce(t_termino, t_salio);
        v_fin := least(v_ahora, coalesce((coalesce(h.termino_el, h.salio_el) + time '12:00') at time zone 'America/Lima', v_ahora));
        if v_inicio is not null and v_fin < v_inicio then
          v_fin := v_inicio;
        end if;
      else
        v_paso := 'ENTREGADA';
        v_segun := h.salio_con;
        v_detalle := t_salio;
      end if;
    else
      -- HACIA ATRÁS, solo lo que puso el sistema.
      exit when o.estado_segun is null or o.estado_segun in ('A_MANO', 'ACTA', 'REABIERTA');
      if v_rango = 4 then
        v_paso := 'TERMINADA';
        v_segun := 'SALIDA_ANULADA';
        v_detalle := 'La salida del vehículo ya no figura: se anuló su registro, o el vehículo volvió a entrar.';
      elsif v_rango = 3 then
        v_paso := 'EN_PROCESO';
        v_segun := 'AVANCE_INCOMPLETO';
        v_detalle := case h.clase
          when 'POR_SU_OT'  then 'El trabajo ya no figura como terminado.'
          when 'POR_CODIGO' then format('El avance del código %s ya no está completo: va en %s %%.', h.codigo, coalesce(h.avance, 0))
          else                   'El avance de la OT ya no está completo.'
        end;
        v_fin := null;
      else
        v_paso := 'APROBADA';
        v_segun := 'SIN_REGISTROS';
        v_detalle := 'Ya no hay registros del taller: se anuló el que la había iniciado.';
        v_inicio := null;
        v_fin := null;
      end if;
    end if;

    perform set_config('metalwork.estado_por_lo_registrado', o.id::text, true);
    update public.ordenes_trabajo t
       set estado = v_paso,
           estado_segun = v_segun,
           estado_segun_detalle = left(v_detalle, 300),
           estado_desde = v_ahora,
           fecha_inicio_real = v_inicio,
           fecha_fin_real = v_fin
     where t.id = o.id
    returning t.* into o;
    perform set_config('metalwork.estado_por_lo_registrado', '', true);
  end loop;

  if o.estado is distinct from v_antes then
    -- Una fila más en el historial, con el porqué: la de siempre («Estado de la
    -- OT: … → …») lleva a quien registró, y sin esta se leería que la cambió él.
    perform public.ot_registrar_evento_interna(
      o.id, 'CAMBIO_ESTADO',
      left('El estado salió de lo registrado. ' || coalesce(o.estado_segun_detalle, ''), 400),
      jsonb_build_object('automatico', true, 'segun', o.estado_segun,
                         'estado_anterior', v_antes, 'estado_nuevo', o.estado));
    return o.estado::text;
  end if;
  return null;
end;
$$;
comment on function public.ot_poner_al_dia_su_estado(uuid, text, boolean) is
  'Pone el estado de una OT al día con lo registrado (ot_lo_registrado): el primer registro del taller la inicia, el avance al 100 % la termina, el acta o la salida del vehículo la entregan; y de vuelta si el registro se anula, solo cuando el estado lo había puesto el sistema. Actúa si la regla entre áreas lo deja (la 7; al registrar el acta, la 33). Interna: la llaman los disparadores de los registros y la revisión de cada hora.';
revoke all on function public.ot_poner_al_dia_su_estado(uuid, text, boolean) from public, anon, authenticated;

-- Cuando el sistema no logra poner una OT al día, se sabe ---------------------------------------------
-- El estado es un derivado: si moverlo falla, el registro de la persona entra
-- igual. Pero esa falla no puede quedar solo en el registro de la base, que
-- nadie lee: la OT se quedaría en un estado que no dice lo registrado y ningún
-- puesto se enteraría. Cada falla se anota aquí, una fila por OT con el motivo
-- y cuántas veces se intentó, y se avisa al administrador del sistema la
-- primera vez y cada vez que el motivo cambia. La revisión de cada hora vuelve
-- a intentar, y la fila se va sola cuando la OT se puede poner al día.
-- La tocan solo las funciones del sistema: sin políticas y cerrada a la gente,
-- como la tabla de la señal.
create table if not exists public.ot_estados_sin_poner_al_dia (
  orden_id       uuid primary key references public.ordenes_trabajo (id) on delete cascade,
  motivo         text not null check (char_length(motivo) between 1 and 500),
  desde          timestamptz not null default now(),
  ultimo_intento timestamptz not null default now(),
  intentos       integer not null default 1 check (intentos >= 1)
);
alter table public.ot_estados_sin_poner_al_dia enable row level security;
revoke all on public.ot_estados_sin_poner_al_dia from public, anon, authenticated;
comment on table public.ot_estados_sin_poner_al_dia is
  'Las OT cuyo estado el sistema no pudo poner al día con lo registrado: el motivo, desde cuándo y cuántos intentos van. La fila se va cuando la OT se pone al día. Sin políticas: la escriben solo las funciones del sistema, que además avisan al administrador (migración 20261221100000).';

create or replace function public.ot_anotar_que_no_se_puso_al_dia(p_orden uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_numero   text;
  v_motivo   constant text := left(coalesce(nullif(btrim(p_motivo), ''), 'Sin detalle.'), 500);
  v_anterior text;
  v_avisar   boolean;
begin
  select t.numero into v_numero from public.ordenes_trabajo t where t.id = p_orden;
  if not found then
    return;
  end if;
  select f.motivo into v_anterior
    from public.ot_estados_sin_poner_al_dia f where f.orden_id = p_orden for update;
  if found then
    update public.ot_estados_sin_poner_al_dia f
       set motivo = v_motivo, ultimo_intento = now(), intentos = f.intentos + 1
     where f.orden_id = p_orden;
    v_avisar := v_anterior is distinct from v_motivo;
  else
    insert into public.ot_estados_sin_poner_al_dia (orden_id, motivo)
    values (p_orden, v_motivo)
    on conflict (orden_id) do nothing;
    v_avisar := true;
  end if;
  if v_avisar then
    perform public.notificar_a_usuario(
              u.id,
              'La OT ' || v_numero || ' no se pudo poner al día sola',
              left('El sistema no pudo mover su estado con lo registrado. Motivo: ' || v_motivo
                   || ' Lo que cada área registró quedó guardado, y se vuelve a intentar cada hora.', 700),
              '/ordenes/' || p_orden, 'ordenes_trabajo', p_orden, null)
       from public.usuarios u
       join public.roles r on r.id = u.rol_id
      where u.activo and r.codigo = 'ADMIN';
  end if;
exception when others then
  -- Anotar la falla no puede tumbar el registro de la persona.
  raise warning 'No se pudo anotar que el estado de la OT % no se puso al día (%): %',
    coalesce(v_numero, p_orden::text), v_motivo, sqlerrm;
end;
$$;
comment on function public.ot_anotar_que_no_se_puso_al_dia(uuid, text) is
  'Anota que el estado de una OT no se pudo poner al día (ot_estados_sin_poner_al_dia) y avisa al administrador del sistema la primera vez y cuando el motivo cambia. Nunca levanta error. Interna.';
revoke all on function public.ot_anotar_que_no_se_puso_al_dia(uuid, text) from public, anon, authenticated;

-- El paso, sin caerse: lo que llaman los disparadores y la revisión de cada
-- hora. Si poner la OT al día falla, deshace solo ese intento, lo anota y
-- devuelve `fallo`; si sale bien, retira lo que hubiera anotado de esa OT.
-- Con `p_sin_esperar`, la OT que alguien tiene tomada no se mira en esta
-- vuelta, y lo anotado de ella queda como está.
create or replace function public.ot_poner_al_dia_y_anotar(
  p_orden       uuid,
  p_regla       text default 'PERMISO_PARA_EL_ESTADO_DE_LA_OT',
  p_sin_esperar boolean default false,
  out estado    text,
  out fallo     boolean
)
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  fallo := false;
  if p_orden is null then
    return;
  end if;
  if p_sin_esperar then
    perform 1 from public.ordenes_trabajo t where t.id = p_orden for no key update skip locked;
    if not found then
      return;
    end if;
  end if;
  begin
    estado := public.ot_poner_al_dia_su_estado(p_orden, p_regla, p_sin_esperar);
  exception when others then
    estado := null;
    fallo := true;
    perform public.ot_anotar_que_no_se_puso_al_dia(p_orden, sqlerrm);
    return;
  end;
  delete from public.ot_estados_sin_poner_al_dia f where f.orden_id = p_orden;
end;
$$;
comment on function public.ot_poner_al_dia_y_anotar(uuid, text, boolean) is
  'Pone al día el estado de una OT (ot_poner_al_dia_su_estado) sin levantar error: si falla, deshace ese intento, lo anota en ot_estados_sin_poner_al_dia y avisa al administrador; si sale bien, retira lo anotado. Devuelve el estado nuevo (o nada) y si falló. Interna.';
revoke all on function public.ot_poner_al_dia_y_anotar(uuid, text, boolean) from public, anon, authenticated;

-- Las OT que se llevan por un código interno (el de su unidad, o «OT 2921-2026»
-- en garantías y mantenimientos).
create or replace function public.ot_poner_al_dia_las_del_codigo(p_codigo text)
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  r        record;
  v_n      integer := 0;
begin
  if v_codigo is null or v_codigo = 'PLANTA' then
    return 0;
  end if;
  for r in
    select t.id
      from public.ordenes_trabajo t
      left join public.unidades u on u.id = t.unidad_id
     where t.estado in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'TERMINADA')
       and public.codigo_de_costeo_de_la_ot(t.tipo_trabajo::text, t.numero, u.codigo_interno) = v_codigo
     order by t.id
  loop
    -- Cada OT por su cuenta: la que falla queda anotada y las demás siguen.
    if (select x.estado from public.ot_poner_al_dia_y_anotar(r.id) x) is not null then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
comment on function public.ot_poner_al_dia_las_del_codigo(text) is
  'Pone al día el estado de las OT vigentes que se llevan por ese código interno. Interna.';
revoke all on function public.ot_poner_al_dia_las_del_codigo(text) from public, anon, authenticated;

-- La revisión de todas: al quitar la regla, y cada hora como red por si un
-- registro cambió por un camino que no tiene disparador. La falla de una OT no
-- detiene a las demás: queda anotada, se avisa al administrador y se cuenta.
-- Mira las OT que todavía se pueden mover (la entregada con su acta ya no se
-- mueve y no se toca) y vuelve a intentar las que tienen una falla anotada.
-- La garantía y el mantenimiento entregados por la salida del vehículo
-- tampoco: no se les pide acta, así que se quedarían en la revisión para
-- siempre. Si se anula esa salida, el disparador del registro del vehículo
-- los devuelve a «Terminada», y el del acta los pone al día si llega una.
create or replace function public.ot_poner_al_dia_todas()
returns table (revisadas integer, movidas integer, fallaron integer)
language plpgsql
set search_path to 'public'
rows 1
as $$
declare
  r           record;
  v_estado    text;
  v_fallo     boolean;
  v_revisadas integer := 0;
  v_movidas   integer := 0;
  v_fallaron  integer := 0;
begin
  -- Dos corridas a la vez no se pisan: la segunda espera a la primera.
  perform pg_advisory_xact_lock(hashtext('ot_poner_al_dia_todas'));
  -- La señal de una transacción que no pudo atender su lista (sección 7) se
  -- queda sin dueño: se retira aquí, que es donde se recoge lo que dejó.
  delete from public.ot_estados_por_revisar where anotado_en < now() - interval '1 day';
  for r in
    select t.id from public.ordenes_trabajo t
     where t.estado in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'TERMINADA')
        or (t.estado = 'ENTREGADA' and t.estado_segun = 'SALIDA_DEL_VEHICULO'
            and t.tipo_trabajo::text not in ('GARANTIA', 'MANTENIMIENTO'))
        or exists (select 1 from public.ot_estados_sin_poner_al_dia f where f.orden_id = t.id)
     order by t.id
  loop
    v_revisadas := v_revisadas + 1;
    select x.estado, x.fallo into v_estado, v_fallo
      from public.ot_poner_al_dia_y_anotar(r.id, 'PERMISO_PARA_EL_ESTADO_DE_LA_OT', true) x;
    if v_fallo then
      v_fallaron := v_fallaron + 1;
    elsif v_estado is not null then
      v_movidas := v_movidas + 1;
    end if;
  end loop;
  return query select v_revisadas, v_movidas, v_fallaron;
end;
$$;
comment on function public.ot_poner_al_dia_todas() is
  'Revisa las OT que todavía se pueden mover y pone su estado al día con lo registrado; vuelve a intentar las que tienen una falla anotada (ot_estados_sin_poner_al_dia). Corre al quitar la regla 7 u 8 de «Entre áreas» y cada hora por pg_cron; cerrada a la gente.';
revoke all on function public.ot_poner_al_dia_todas() from public, anon, authenticated;

-- 7. Los registros avisan que hay que mirar la OT ---------------------------------------------------
-- Cada tabla de la que sale el estado lleva un disparador propio que anota, al
-- momento, de qué código o de qué OT es la fila que cambió, en una lista que
-- vale dentro de la transacción. La lista se atiende al cerrar la transacción:
-- un registro se escribe por partes (el reporte diario entra primero y sus
-- trabajos después) y al final ya está entero, y una carga de treinta etapas
-- calcula una vez y no treinta.
--
-- «Al cerrar» pide un disparador diferido, y la tabla que tiene uno con eventos
-- pendientes no acepta `alter table` en esa transacción («pending trigger
-- events»). La limpieza de un lote de prueba (`pruebas_limpiar`) apaga y prende
-- los candados de borrado de estas mismas tablas después de borrar sus filas, y
-- una migración que corrige filas y después cambia la tabla hace lo mismo: con
-- el diferido en las tablas de trabajo, las dos se caerían. Por eso el diferido
-- va en una tabla propia, `ot_estados_por_revisar`: la primera anotación de la
-- transacción deja ahí una fila, y al cerrar esa fila atiende la lista y se va.
-- La tabla queda siempre vacía, y las tablas de trabajo llevan solo
-- disparadores comunes.
--
-- El estado es un derivado: si ponerlo al día falla, el registro de la persona
-- entra igual, la falla queda anotada con su motivo, se avisa al administrador
-- del sistema y la revisión de cada hora vuelve a intentar.
create table if not exists public.ot_estados_por_revisar (
  id         bigint generated always as identity primary key,
  anotado_en timestamptz not null default now()
);
alter table public.ot_estados_por_revisar enable row level security;
revoke all on public.ot_estados_por_revisar from public, anon, authenticated;
revoke all on sequence public.ot_estados_por_revisar_id_seq from public, anon, authenticated;
comment on table public.ot_estados_por_revisar is
  'La señal de que en esta transacción cambió un registro del que sale el estado de una OT: la primera anotación deja una fila, y al cerrar la transacción esa fila pone al día las OT anotadas y se borra. Siempre vacía. Sin políticas: solo la tocan los disparadores (migración 20261221100000).';

-- Suma una llave a la lista de la transacción («O:<orden>» o «C:<código>») y,
-- si es la primera, deja la señal para el cierre. Interna.
create or replace function public.ot_anotar_para_poner_al_dia(p_clave text)
returns void
language plpgsql
set search_path to 'public'
as $$
declare
  v_lista constant text := coalesce(current_setting('metalwork.ot_por_poner_al_dia', true), '');
begin
  if p_clave is null
     or position(E'\n' || p_clave || E'\n' in E'\n' || v_lista || E'\n') > 0 then
    return;
  end if;
  -- Primero la lista y después la señal: si la señal se atiende en el acto
  -- (`set constraints all immediate`, en los checks y la demostración), ya
  -- encuentra la llave.
  perform set_config('metalwork.ot_por_poner_al_dia',
                     case when v_lista = '' then p_clave else v_lista || E'\n' || p_clave end, true);
  if v_lista = '' then
    insert into public.ot_estados_por_revisar default values;
  end if;
end;
$$;
comment on function public.ot_anotar_para_poner_al_dia(text) is
  'Anota una OT («O:<id>») o un código interno («C:<código>») para poner al día su estado al cerrar la transacción. Interna: la llaman los disparadores de los registros.';
revoke all on function public.ot_anotar_para_poner_al_dia(text) from public, anon, authenticated;

-- El disparador de las tablas de registros. Su argumento dice de dónde sale la
-- llave: ORDEN (la fila lleva `orden_id`), CODIGO (lleva `codigo_interno`) o
-- REPORTE (es un trabajo de un reporte diario: el código es el de su reporte).
-- Corre como dueña: escribe la señal y lee el reporte aunque quien registra no
-- lo lea.
create or replace function public.fn_ot_por_poner_al_dia()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_fila jsonb;
begin
  foreach v_fila in array (case tg_op
                             when 'INSERT' then array[to_jsonb(new)]
                             when 'DELETE' then array[to_jsonb(old)]
                             else array[to_jsonb(old), to_jsonb(new)] end)
  loop
    perform public.ot_anotar_para_poner_al_dia(case tg_argv[0]
      when 'ORDEN'   then 'O:' || (v_fila ->> 'orden_id')
      when 'REPORTE' then 'C:' || (select public.normalizar_codigo_interno(r.codigo_interno)
                                     from public.reportes_diarios r
                                    where r.id = (v_fila ->> 'reporte_id')::uuid)
      else                'C:' || public.normalizar_codigo_interno(v_fila ->> 'codigo_interno')
    end);
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_ot_por_poner_al_dia() from public, anon, authenticated;

-- La propia OT: cuando una persona le cambia el estado (la aprueba, la reanuda,
-- la termina a mano) o cambia aquello de lo que sale su avance. El cambio que
-- hace el sistema lleva su marca y no se vuelve a anotar.
create or replace function public.fn_ot_cambio_pide_ponerla_al_dia()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if coalesce(current_setting('metalwork.estado_por_lo_registrado', true), '') = new.id::text
     or new.estado not in ('APROBADA', 'PROGRAMADA', 'EN_PROCESO', 'TERMINADA') then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if not (new.estado is distinct from old.estado
            or new.avance_porcentaje is distinct from old.avance_porcentaje
            or new.unidad_id is distinct from old.unidad_id
            or new.cotizacion_pdf_id is distinct from old.cotizacion_pdf_id
            or new.tipo_trabajo is distinct from old.tipo_trabajo) then
      return null;
    end if;
  end if;
  perform public.ot_anotar_para_poner_al_dia('O:' || new.id::text);
  return null;
end;
$$;
revoke all on function public.fn_ot_cambio_pide_ponerla_al_dia() from public, anon, authenticated;

-- Al cerrar la transacción: la señal se borra y se atiende la lista. La falla
-- de una OT la anota `ot_poner_al_dia_y_anotar` y las demás siguen. Los bloques
-- de aquí son la última red, para lo que no es de una OT (una llave mal
-- formada, la búsqueda de las OT de un código): eso no tiene a quién anotarse
-- y deja su aviso en el registro de la base.
create or replace function public.fn_ot_pone_al_dia_lo_anotado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_lista text;
  v_clave text;
begin
  begin
    delete from public.ot_estados_por_revisar where id = new.id;
    v_lista := coalesce(current_setting('metalwork.ot_por_poner_al_dia', true), '');
    if v_lista <> '' then
      perform set_config('metalwork.ot_por_poner_al_dia', '', true);
      foreach v_clave in array string_to_array(v_lista, E'\n') loop
        begin
          if left(v_clave, 2) = 'O:' then
            perform public.ot_poner_al_dia_y_anotar(substr(v_clave, 3)::uuid);
          elsif left(v_clave, 2) = 'C:' then
            perform public.ot_poner_al_dia_las_del_codigo(substr(v_clave, 3));
          end if;
        exception when others then
          raise warning 'No se pudo atender lo anotado para poner al día (%): %', v_clave, sqlerrm;
        end;
      end loop;
    end if;
  exception when others then
    raise warning 'El estado de las OT anotadas no se pudo poner al día: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.fn_ot_pone_al_dia_lo_anotado() from public, anon, authenticated;

do $$
declare
  t record;
begin
  if not exists (select 1 from pg_trigger g
                  where g.tgrelid = 'public.ot_estados_por_revisar'::regclass
                    and g.tgname = 'trg_ot_estados_por_revisar_al_cerrar') then
    create constraint trigger trg_ot_estados_por_revisar_al_cerrar
      after insert on public.ot_estados_por_revisar
      deferrable initially deferred
      for each row execute function public.fn_ot_pone_al_dia_lo_anotado();
  end if;

  for t in
    select * from (values
      -- Lo que se registra por código interno.
      ('reportes_diarios',         'CODIGO'),
      ('reporte_diario_trabajos',  'REPORTE'),
      ('codigo_etapas',            'CODIGO'),
      ('codigo_actividades',       'CODIGO'),
      ('codigo_planos',            'CODIGO'),
      ('subcontratos',             'CODIGO'),
      ('unidades',                 'CODIGO'),
      -- Lo que se registra sobre la OT.
      ('ot_avances',               'ORDEN'),
      ('ot_etapa_reportes',        'ORDEN'),
      ('ot_actividad_avances',     'ORDEN'),
      ('ot_accesorios',            'ORDEN'),
      ('ot_verificaciones',        'ORDEN'),
      ('ot_etapas',                'ORDEN'),
      ('ot_garantia_terminada',    'ORDEN'),
      ('registro_vehiculos',       'ORDEN'),
      -- El acta que llega a una OT ya entregada por la salida del vehículo.
      ('ot_entregas',              'ORDEN')
    ) as v(tabla, llave)
  loop
    execute format(
      'create or replace trigger %I after insert or update or delete on public.%I
         for each row execute function public.fn_ot_por_poner_al_dia(%L)',
      'trg_' || t.tabla || '_anota_la_ot', t.tabla, t.llave);
  end loop;
end $$;

-- El de la OT corre después del que anota el cambio en el historial
-- (trg_ot_despues_update, por orden de nombre): si la señal se atiende en el
-- acto, la fila de la persona queda antes que la del sistema.
create or replace trigger trg_ot_pide_ponerse_al_dia
  after insert or update on public.ordenes_trabajo
  for each row execute function public.fn_ot_cambio_pide_ponerla_al_dia();

-- 8. El acta: «Terminada» sale del avance -----------------------------------------------------------
-- Antes de que el acta mire el estado de la OT (trg_entrega_antes_insert, que
-- corre después por orden de nombre), la OT se pone al día: si el avance ya
-- está completo pasa a «Terminada» en ese momento. La OT que no terminó la
-- sigue rechazando el mensaje de siempre, y la liberación de Tesorería se pide
-- igual (regla 34).
-- El acta que llega cuando la unidad ya salió de la planta respalda esa
-- entrega: lleva la fecha en que la unidad salió, no la del día en que se
-- registra, y desde esa fecha corre la garantía. La fecha la pone el registro
-- del vehículo: quien llena el acta no la vuelve a escribir.
create or replace function public.fn_acta_pone_al_dia_la_ot()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_salio_el date;
begin
  -- Si poner la OT al día falla, queda anotado y el acta sigue: la regla de
  -- siempre decide con el estado que la OT tenga.
  perform public.ot_poner_al_dia_y_anotar(new.orden_id, 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD');
  begin
    select h.salio_el into v_salio_el
      from public.ordenes_trabajo t
     cross join lateral public.ot_lo_registrado(t.id) h
     where t.id = new.orden_id
       and t.estado = 'ENTREGADA' and t.estado_segun = 'SALIDA_DEL_VEHICULO'
       and h.salio and h.salio_con = 'SALIDA_DEL_VEHICULO';
    if v_salio_el is not null then
      new.fecha_entrega := v_salio_el;
    end if;
  exception when others then
    -- El acta entra con la fecha de hoy, y el administrador se entera.
    perform public.ot_anotar_que_no_se_puso_al_dia(
      new.orden_id, 'No se pudo leer cuándo salió la unidad para fechar su acta: ' || sqlerrm);
  end;
  return new;
end;
$$;
revoke all on function public.fn_acta_pone_al_dia_la_ot() from public, anon, authenticated;
create or replace trigger trg_acta_pone_al_dia_la_ot
  before insert on public.ot_entregas
  for each row execute function public.fn_acta_pone_al_dia_la_ot();

-- Sin acta no se factura. Hasta esta entrega «Entregada» quería decir «con
-- acta»; ahora la salida del vehículo también entrega la OT, y «Facturada» es
-- el último estado: con la OT facturada el acta ya no entra
-- (fn_entrega_antes_insert) y la unidad quedaría para siempre sin su documento
-- ni su garantía. Lo que el acta frena pasa de la entrega a la factura; las dos
-- las registra el mismo puesto, así que nadie espera a otra área.
-- Va en su propio disparador, que por orden de nombre corre después del que
-- mira el permiso (trg_ot_permiso_por_estado): a quien no marca facturadas se
-- le dice eso, no que falta el acta. No corre como dueña: lee el acta con los
-- ojos de quien cambia el estado, como la regla de la entrega.
create or replace function public.fn_ot_sin_acta_no_se_factura()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if not exists (select 1 from public.ot_entregas t where t.orden_id = new.id) then
    raise exception 'La OT % todavía no tiene acta de conformidad: registra el acta antes de marcarla facturada.', old.numero
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_ot_sin_acta_no_se_factura() from public, anon, authenticated;
create or replace trigger trg_ot_sin_acta_no_se_factura
  before update on public.ordenes_trabajo
  for each row
  when (new.estado = 'FACTURADA' and old.estado is distinct from new.estado)
  execute function public.fn_ot_sin_acta_no_se_factura();

-- 8.1 El acta, sellada ------------------------------------------------------------------------------
-- El acta de conformidad es un documento numerado: una vez registrada no se
-- reescribe ni se pasa a otra orden, y su número, su fecha y quién la registró
-- los pone el sistema. Hasta hoy eso lo cuidaba solo que el permiso
-- `ordenes.entregar` no lo tenía ninguna cuenta: la tabla aceptaba por la API
-- cambiar cualquier columna de un acta ya registrada (el número, la fecha, la
-- orden, la garantía, quién recibió) e insertar una con el número, la fecha y
-- el autor escritos a mano. Con el permiso en Administración (regla 33) esa
-- puerta quedaba abierta para una cuenta real. Se cierra para todos, mande lo
-- que mande la regla:
--   · Nadie actualiza un acta por la API: se quitan el permiso de la tabla y su
--     política. Lo único que se le escribe después, el aviso a portería, va por
--     `confirmar_salida_porteria`, que corre como dueña y sella quién y cuándo.
--   · Al registrarla, la sesión escribe solo lo que llena el formulario: la
--     orden, quién recibe, su documento y su cargo, los meses de garantía, si
--     recibe conforme y las observaciones. El número sale de su serie
--     (`fn_entrega_antes_insert`), la fecha y el autor de sus valores por
--     omisión, y el aviso a portería nace vacío.
revoke update on public.ot_entregas from authenticated;
drop policy if exists editar_ot_entregas on public.ot_entregas;
revoke insert on public.ot_entregas from authenticated;
grant insert (orden_id, recibe_nombre, recibe_documento, recibe_cargo, garantia_meses, conforme, observaciones)
  on public.ot_entregas to authenticated;

-- 8.2 Las entregadas de antes ya tienen su acta -----------------------------------------------------
-- A la OT que el acta entregó antes de esta migración se le anota de dónde
-- salió su estado, para que nadie la lea como «entregada sin acta» y la
-- revisión de cada hora no la vuelva a mirar. Está entregada desde que se
-- registró su acta. Corre una vez (después ya lleva su origen) y no toca las
-- anuladas, que no aceptan cambios.
do $$
declare
  r record;
begin
  for r in
    select t.id, e.numero, e.fecha_entrega, e.creado_en
      from public.ordenes_trabajo t
      join lateral (select x.numero, x.fecha_entrega, x.creado_en
                      from public.ot_entregas x
                     where x.orden_id = t.id
                     order by x.creado_en
                     limit 1) e on true
     where t.estado = 'ENTREGADA' and t.estado_segun is null
  loop
    perform set_config('metalwork.estado_por_lo_registrado', r.id::text, true);
    update public.ordenes_trabajo t
       set estado_segun = 'ACTA',
           estado_segun_detalle = left(format('Acta de conformidad %s del %s.', r.numero, to_char(r.fecha_entrega, 'DD/MM/YYYY')), 300),
           estado_desde = r.creado_en
     where t.id = r.id;
    perform set_config('metalwork.estado_por_lo_registrado', '', true);
  end loop;
end $$;

-- 8.3 Los avisos de la OT entregada -----------------------------------------------------------------
-- Hasta hoy «Entregada» quería decir «con acta», y el aviso de ese paso mandaba
-- a facturar. Cuando la entrega la marca la salida del vehículo todavía no hay
-- acta, y sin acta no se factura: el aviso pide el acta a quien la registra
-- (`ordenes.entregar`) y dice si antes falta la liberación de Tesorería. El
-- aviso de facturar sale después, cuando llega el acta
-- (`ot_poner_al_dia_su_estado`).
-- Y la OT que vuelve de «Entregada» a «Terminada» porque se anuló la salida del
-- vehículo no avisa otra vez que «el taller la dio por terminada»: no pasó.
-- LA GARANTÍA Y EL MANTENIMIENTO NO MANDAN NINGUNO DE ESOS AVISOS. Su vehículo
-- sale por su propio camino (DKS, 2026-10-21 y 2026-11-20): Administración da
-- por terminado el trabajo, Requerimientos le pide a Tesorería la revisión de
-- la salida y Tesorería la da en el registro del vehículo
-- (`dar_por_terminada_la_garantia`, que ya avisa a quien toca). Hasta hoy su OT
-- no cambiaba de estado sola, así que nunca llegaba a pedir la liberación de la
-- OT, el acta ni la factura. Ahora que su estado sale de lo registrado, esos
-- avisos le habrían pedido a Tesorería, a quien registra el acta y a
-- Administración un segundo circuito que nadie decidió: la OT de garantía o de
-- mantenimiento solo cambia de estado. Mientras la regla 7 esté quitada: si el
-- administrador la vuelve a «Frena», su estado lo cambia otra vez una persona
-- y los avisos vuelven a ser los de antes (decisión 6 del plan).
-- Se redefine la función de los avisos (`trg_ot_avisa_de_estado` no cambia),
-- con la guarda de arriba; lo demás queda como estaba.
create or replace function public.fn_ot_avisa_de_estado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo   constant uuid := public.usuario_actual();
  v_ruta constant text := '/ordenes/' || new.id;
  -- La garantía y el mantenimiento solo cambian de estado, con la regla 7
  -- quitada: su OT no pide la liberación, el acta ni la factura.
  v_solo_cambia_de_estado constant boolean :=
    new.tipo_trabajo::text in ('GARANTIA', 'MANTENIMIENTO')
    and exists (select 1 from public.reglas_entre_areas g
                 where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'SE_QUITA');
begin
  if new.estado is not distinct from old.estado then
    return null;
  end if;

  if new.estado = 'APROBADA' and old.estado = 'BORRADOR' then
    perform public.notificar_a_permiso(
      'diseno.planos',
      'Orden ' || new.numero || ' aprobada: falta el desglose',
      left(coalesce(new.descripcion, ''), 160) || '. Ya se pueden repartir los planos y armar las actividades.',
      v_ruta || '?vista=cumplimiento', 'ordenes_trabajo', new.id, v_yo);
    perform public.notificar_a_permiso(
      'produccion.actividades',
      'Orden ' || new.numero || ' aprobada',
      left(coalesce(new.descripcion, ''), 160) || '. Revisen la hoja de su área.',
      v_ruta || '?vista=actividades', 'ordenes_trabajo', new.id, v_yo);

  elsif v_solo_cambia_de_estado then
    null;

  elsif new.estado = 'TERMINADA' and old.estado is distinct from 'ENTREGADA' then
    perform public.notificar_a_permiso(
      'tesoreria.liberar',
      'Orden ' || new.numero || ' terminada: falta liberar la salida',
      'El taller la dio por terminada. Confirma que el cliente está al día para que la unidad pueda salir.',
      v_ruta, 'ordenes_trabajo', new.id, v_yo);
    perform public.notificar_a_permiso(
      'ordenes.entregar',
      'Orden ' || new.numero || ' terminada',
      'Lista para entregar cuando Tesorería libere la salida.',
      v_ruta, 'ordenes_trabajo', new.id, v_yo);

  elsif new.estado = 'ENTREGADA' and new.estado_segun = 'SALIDA_DEL_VEHICULO' then
    perform public.notificar_a_permiso(
      'ordenes.entregar',
      'Orden ' || new.numero || ' entregada: falta el acta',
      case when exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = new.id)
           then 'La unidad ya salió de la planta. Registra su acta de conformidad: sin acta no se puede facturar.'
           else 'La unidad ya salió de la planta y Tesorería todavía no libera la salida. Cuando la libere, registra su acta de conformidad: sin acta no se puede facturar.'
      end,
      v_ruta, 'ordenes_trabajo', new.id, v_yo);

  elsif new.estado = 'ENTREGADA' then
    perform public.notificar_a_permiso(
      'ordenes.editar',
      'Orden ' || new.numero || ' entregada: falta facturar',
      'La unidad ya salió. Cuando esté la factura, márcala como facturada.',
      v_ruta, 'ordenes_trabajo', new.id, v_yo);
  end if;

  return null;
end;
$$;

-- 9. Las reglas mandan ------------------------------------------------------------------------------
-- · Regla 33: el permiso `ordenes.entregar` de Administración sigue a la regla.
--   Quitada, Administración lo tiene; en FRENA, lo pierde y el acta vuelve a ser
--   solo del Jefe de Taller. Todos los candados de ese permiso (la política del
--   acta, el aviso a portería, la salida física, el pendiente de «Te toca»)
--   siguen pidiendo el mismo permiso: la acción y la política no se separan.
-- · Reglas 7 y 8: al quitarse, se revisan todas las OT.
create or replace function public.fn_reglas_de_la_ot_cambian_de_modo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.modo is not distinct from old.modo then
    return null;
  end if;
  if new.codigo = 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD' then
    if new.modo = 'SE_QUITA' then
      insert into public.roles_permisos (rol_id, permiso_codigo)
      select r.id, 'ordenes.entregar' from public.roles r where r.codigo = 'ADMINISTRACION'
      on conflict do nothing;
    elsif new.modo = 'FRENA' then
      delete from public.roles_permisos rp
       using public.roles r
       where r.id = rp.rol_id and r.codigo = 'ADMINISTRACION' and rp.permiso_codigo = 'ordenes.entregar';
    end if;
  end if;
  if new.codigo in ('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT')
     and new.modo = 'SE_QUITA' then
    perform public.ot_poner_al_dia_todas();
  end if;
  return null;
end;
$$;
revoke all on function public.fn_reglas_de_la_ot_cambian_de_modo() from public, anon, authenticated;
create or replace trigger trg_reglas_entre_areas_de_la_ot
  after update of modo on public.reglas_entre_areas
  for each row execute function public.fn_reglas_de_la_ot_cambian_de_modo();

-- Las tres reglas ya gobiernan su candado y pasan a su modo aprobado. Solo la
-- primera vez: si el administrador ya cambió una (tiene historial), se respeta
-- lo que dejó. Primero la 8 y la 33; la 7 al final, que revisa todas las OT.
update public.reglas_entre_areas
   set gobernada = true
 where codigo in ('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD')
   and not gobernada;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT',
          'Entrega 2 del plan de áreas independientes: el inicio de la OT lo marca el primer registro del taller y ya no pide etapas ni fechas.'),
      (2, 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD',
          'Entrega 2 del plan de áreas independientes: el acta la registra Administración y «Terminada» sale del avance.'),
      (3, 'PERMISO_PARA_EL_ESTADO_DE_LA_OT',
          'Entrega 2 del plan de áreas independientes: el estado de la OT sale de lo registrado y ya no espera a un puesto sin cuenta.')
    ) as v(orden, codigo, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, 'SE_QUITA', null, r.motivo);
    end if;
  end loop;
end $$;

-- 10. La revisión de cada hora ----------------------------------------------------------------------
-- pg_cron corre en UTC; al minuto 17 de cada hora. Volver a programar con el
-- mismo nombre reemplaza el horario. Donde no hay pg_cron, solo se avisa.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ot-al-dia-con-lo-registrado', '17 * * * *', 'select public.ot_poner_al_dia_todas()');
  else
    raise notice 'Sin pg_cron en esta base: la revisión de cada hora del estado de las OT no queda programada.';
  end if;
end $$;
