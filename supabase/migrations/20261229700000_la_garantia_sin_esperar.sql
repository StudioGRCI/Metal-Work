-- =============================================================================
-- LA GARANTÍA SIN ESPERAR: LA UNIDAD «POR CONFIRMAR» Y LA CAUSA ANTES DE TERMINAR
-- (entrega 6B del plan «áreas conectadas pero independientes», aprobado por DKS
-- con las recomendaciones el 2026-12-16; decisiones 1 y 5)
-- -----------------------------------------------------------------------------
-- Dos puestos se quedaban parados en el reclamo de garantía esperando a otra área:
--
-- * Regla 4, `UNIDAD_REGISTRADA_PARA_LA_GARANTIA`. Ventas no podía registrar el
--   reclamo del cliente que vuelve si su unidad no estaba en la lista: «Elige la
--   unidad de la lista: si no está, regístrala primero en Unidades». Ahora lo
--   registra con el cliente y la unidad como la describe (placa, chasis, marca),
--   «unidad por confirmar», y a Diseño le llega el pendiente: en Unidades
--   confirma cuál es entre las del cliente (si no está, Ventas la agrega en la
--   ficha del cliente: Diseño no da de alta unidades). Lo
--   provisional no va a la OT (decisión 5): la OT de garantía se abre con la
--   unidad confirmada, que es la que va a los costos.
--
-- * Regla 5, `GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA`. Calidad no podía anotar
--   la causa hasta que Administración diera por terminada la garantía en su OT.
--   Ahora la anota cuando la conoce; el reclamo sigue abierto, a Administración
--   le llega el pendiente y, cuando da la garantía por terminada (o la OT
--   termina), el reclamo se cierra solo con esa causa.
--
-- Las dos pasan a «Avisa» sin motivo escrito: «unidad por confirmar» y «causa
-- anotada» ya dicen qué falta. Con la regla de vuelta en «Frena», todo vuelve a
-- lo de antes: Ventas elige la unidad de la lista y Calidad espera la garantía
-- terminada, con los mismos mensajes.
--
-- Quién ve qué no cambia: Ventas registra, Diseño (`diseno.unidades`) confirma
-- la unidad desde Unidades, sin ver el reclamo entero (solo el cliente, lo que
-- Ventas escribió de la unidad y quién la trae), Administración abre la OT y la da por
-- terminada, Calidad anota la causa y Gerencia consulta.
-- =============================================================================

-- 0. La guarda: las funciones que se reescriben son las que el repositorio conoce --------------------
do $$
declare
  conocidas constant jsonb := '{
    "garantias_registrar/6": "19d53f20afc4aa01da47bd486eb5ff4d",
    "garantias_anotar_causa/3": "85e716acd80b77952841e2feec5fa0a7",
    "fn_garantia_reclamo_guardia/0": "f4ca229d026f07cf1e22532edc32e0b7",
    "fn_garantia_terminada_avisa_a_calidad/0": "9f30464a5cbc399201518738fe6dff31",
    "garantias_reclamos_visibles/1": "89a3cabe4ee1947e912cd5575659b195",
    "garantias_enlazar_ot/2": "841de3b2e17ead90dd36da46c4df8c87",
    "garantias_no_procede/2": "3806ae72040b3cc114fb66a87d91ecb5",
    "garantias_anular/2": "856385ca9c01355af5db12d8ee9e9071"
  }';
  f record;
begin
  for f in select p.proname || '/' || p.pronargs as clave, md5(replace(p.prosrc, E'\r', '')) as huella, p.prosrc
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas)) loop
    -- Volver a correr la migración encuentra su propio texto, que lleva esta marca.
    if f.huella <> conocidas->>f.clave and f.prosrc not like '%garantia-sin-esperar-2026-12-20%' then
      raise exception 'La función % no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
        f.clave, f.huella;
    end if;
  end loop;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and p.proname || '/' || p.pronargs in (select jsonb_object_keys(conocidas))) <> 8 then
    raise exception 'Faltan funciones del reclamo de garantía: esta base no tiene las migraciones anteriores.';
  end if;
  if not exists (select 1 from public.reglas_entre_areas
                  where codigo in ('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA')
                  having count(*) = 2) then
    raise exception 'Faltan las reglas 4 y 5 de «Entre áreas»: esta base no tiene la migración 20261220100000.';
  end if;
end $$;

-- 1. Lo que guarda el reclamo ------------------------------------------------------------------------
alter table public.garantia_reclamos alter column unidad_id drop not null;
alter table public.garantia_reclamos add column if not exists unidad_por_confirmar text;
alter table public.garantia_reclamos add column if not exists unidad_confirmada_en timestamptz;
-- Sin índice en las dos de «quién»: (a) ninguna pantalla filtra por quién
-- confirmó o anotó; (b) son pocas filas; (c) las cuentas no se borran (skill
-- `datos`, «Lo que ya se midió»).
alter table public.garantia_reclamos add column if not exists unidad_confirmada_por uuid references public.usuarios(id) on delete restrict;
alter table public.garantia_reclamos add column if not exists causa_anotada_en timestamptz;
alter table public.garantia_reclamos add column if not exists causa_anotada_por uuid references public.usuarios(id) on delete restrict;
comment on column public.garantia_reclamos.unidad_por_confirmar is
  'Regla 4 de «Entre áreas»: la unidad que no estaba en la lista, como la describió Ventas (placa, chasis, marca). Diseño confirma cuál es en Unidades, y este texto no cambia. Migración 20261229700000.';
comment on column public.garantia_reclamos.causa_anotada_en is
  'Cuándo anotó Calidad la causa. Con la regla 5 de «Entre áreas» en «Avisa» puede ser antes de que la garantía esté terminada: el reclamo se cierra cuando Administración la da por terminada. Vacía en los cerrados antes de la migración 20261229700000 (entonces era cerrado_en).';

do $$
begin
  -- El estado y la causa: la causa puede estar en un reclamo con su OT viva (la
  -- anotó Calidad antes de terminar), y entonces dice quién y cuándo.
  if not exists (select 1 from pg_constraint where conname = 'ck_garantia_reclamo_estado'
                    and conrelid = 'public.garantia_reclamos'::regclass
                    and pg_get_constraintdef(oid) like '%causa_anotada_en%') then
    alter table public.garantia_reclamos drop constraint if exists ck_garantia_reclamo_estado;
    alter table public.garantia_reclamos add constraint ck_garantia_reclamo_estado check (
      (estado = 'REGISTRADO' and orden_id is null and ot_enlazada_por is null and ot_enlazada_en is null
        and no_procede_motivo is null and causa is null and causa_detalle is null
        and causa_anotada_en is null and causa_anotada_por is null
        and cerrado_por is null and cerrado_en is null and anulado_en is null and anulado_por is null and motivo_anulacion is null)
      or (estado = 'CON_OT' and unidad_id is not null and orden_id is not null and ot_enlazada_por is not null and ot_enlazada_en is not null
        and no_procede_motivo is null and cerrado_por is null and cerrado_en is null and anulado_en is null
        and ((causa is null and causa_detalle is null and causa_anotada_en is null and causa_anotada_por is null)
             or (causa is not null and char_length(btrim(coalesce(causa_detalle, ''))) between 10 and 1000
                 and causa_anotada_en is not null and causa_anotada_por is not null)))
      or (estado = 'CERRADO' and unidad_id is not null and orden_id is not null and causa is not null
        and char_length(btrim(coalesce(causa_detalle, ''))) between 10 and 1000
        and no_procede_motivo is null and cerrado_por is not null and cerrado_en is not null and anulado_en is null)
      or (estado = 'NO_PROCEDE' and causa is null and causa_anotada_en is null
        and char_length(btrim(coalesce(no_procede_motivo, ''))) between 10 and 500
        and cerrado_por is not null and cerrado_en is not null and anulado_en is null)
      or (estado = 'ANULADO' and (causa is null or causa_anotada_en is not null)
        and anulado_en is not null and anulado_por is not null
        and char_length(btrim(coalesce(motivo_anulacion, ''))) between 10 and 500));
  end if;
  -- La unidad: de la lista, o escrita «por confirmar»; confirmada una vez, con quién y cuándo.
  if not exists (select 1 from pg_constraint where conname = 'ck_garantia_reclamo_unidad'
                    and conrelid = 'public.garantia_reclamos'::regclass) then
    alter table public.garantia_reclamos add constraint ck_garantia_reclamo_unidad check (
      (unidad_id is not null or char_length(btrim(coalesce(unidad_por_confirmar, ''))) between 3 and 200)
      and (unidad_por_confirmar is null or char_length(btrim(unidad_por_confirmar)) between 3 and 200)
      and ((unidad_confirmada_en is null) = (unidad_confirmada_por is null))
      and (unidad_confirmada_en is null or (unidad_id is not null and unidad_por_confirmar is not null)));
  end if;
end $$;

-- 2. La guardia deja pasar la confirmación de la unidad y la causa antes de terminar, y nada más ---
CREATE OR REPLACE FUNCTION public.fn_garantia_reclamo_guardia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
declare
  -- Lo que fija quien registra: no cambia nunca.
  v_fijo constant text[] := array['id', 'numero', 'cliente_id', 'descripcion', 'trae', 'contacto', 'registrado_por', 'creado_en',
                                  'unidad_por_confirmar'];
  -- Regla 4: Diseño confirma una sola vez qué unidad es (`garantias_confirmar_unidad`).
  v_confirma boolean := tg_op = 'UPDATE' and old.unidad_id is null and new.unidad_id is not null
                        and old.unidad_confirmada_en is null and old.estado = 'REGISTRADO' and new.estado = 'REGISTRADO';
begin
  if tg_op = 'DELETE' then
    raise exception 'Un reclamo de garantía no se borra: se anula con su motivo.' using errcode = 'check_violation';
  end if;
  if old.estado in ('ANULADO', 'CERRADO', 'NO_PROCEDE') then
    raise exception 'El reclamo % ya está cerrado: queda como evidencia.', old.numero using errcode = 'check_violation';
  end if;
  if (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_fijo) k)
     is distinct from (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_fijo) k) then
    raise exception 'Lo que dice el reclamo % no se corrige: si está mal, se anula con su motivo y se registra de nuevo.', old.numero
      using errcode = 'check_violation';
  end if;
  -- La unidad: la de la lista no cambia; la «por confirmar» se confirma una vez.
  if new.unidad_id is distinct from old.unidad_id then
    if not v_confirma then
      raise exception 'La unidad del reclamo % no se corrige: si está mal, se anula con su motivo y se registra de nuevo.', old.numero
        using errcode = 'check_violation';
    end if;
    new.unidad_confirmada_por := coalesce(public.usuario_actual(), new.unidad_confirmada_por);
    new.unidad_confirmada_en := now();
  elsif (new.unidad_confirmada_por, new.unidad_confirmada_en) is distinct from (old.unidad_confirmada_por, old.unidad_confirmada_en) then
    raise exception 'Quién confirmó la unidad del reclamo % se anota solo al confirmarla.', old.numero using errcode = 'check_violation';
  end if;
  -- La causa se anota una vez, con quién y cuándo; con la regla 5 en «Avisa»,
  -- también con la OT viva, y el reclamo se cierra al terminar la garantía.
  if (new.causa, new.causa_detalle) is distinct from (old.causa, old.causa_detalle) then
    if old.causa is not null then
      raise exception 'La causa del reclamo % ya está anotada: no se cambia.', old.numero using errcode = 'check_violation';
    end if;
    new.causa_anotada_por := coalesce(public.usuario_actual(), new.causa_anotada_por);
    new.causa_anotada_en := now();
  elsif (new.causa_anotada_por, new.causa_anotada_en) is distinct from (old.causa_anotada_por, old.causa_anotada_en) then
    raise exception 'Quién anotó la causa del reclamo % se anota solo al anotarla.', old.numero using errcode = 'check_violation';
  end if;
  -- Quién y cuándo los pone la base, venga de donde venga el UPDATE.
  if new.estado = 'ANULADO' then
    if char_length(btrim(coalesce(new.motivo_anulacion, ''))) < 10 then
      raise exception 'Para anular el reclamo % escribe el motivo (al menos 10 letras).', old.numero using errcode = 'check_violation';
    end if;
    new.motivo_anulacion := btrim(new.motivo_anulacion);
    new.anulado_por := coalesce(public.usuario_actual(), new.anulado_por);
    new.anulado_en := now();
  elsif (new.anulado_por, new.anulado_en, new.motivo_anulacion) is distinct from (old.anulado_por, old.anulado_en, old.motivo_anulacion) then
    raise exception 'El reclamo % no está anulado: quién, cuándo y el motivo se anotan solo al anularlo.', old.numero using errcode = 'check_violation';
  end if;
  if new.estado in ('CERRADO', 'NO_PROCEDE') then
    new.cerrado_por := coalesce(public.usuario_actual(), new.cerrado_por);
    new.cerrado_en := now();
  end if;
  if new.orden_id is distinct from old.orden_id then
    new.ot_enlazada_por := coalesce(public.usuario_actual(), new.ot_enlazada_por);
    new.ot_enlazada_en := now();
  end if;
  return new;
end;
$function$;

-- 3. Ventas registra el reclamo, con la unidad de la lista o «por confirmar» -----------------------
-- Ocho parámetros, sin valores por omisión: con ellos, la llamada de seis sería ambigua.
create or replace function public.garantias_registrar(p_id uuid, p_unidad uuid, p_descripcion text, p_trae text, p_contacto text,
                                                      p_fotos jsonb, p_cliente uuid, p_unidad_escrita text)
returns table (reclamo uuid, numero_reclamo text, aviso_administracion boolean, aviso_garantias boolean, aviso_gerencia boolean,
               unidad_por_confirmar boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
-- garantia-sin-esperar-2026-12-20
#variable_conflict use_column
declare
  v_yo      uuid := public.usuario_actual();
  -- Sin cliente ni unidad escrita, la huella de antes: un reintento de la pantalla de antes se reconoce.
  v_envio   constant jsonb := jsonb_build_array(p_unidad, p_descripcion, p_trae, p_contacto, p_fotos)
                              || case when p_cliente is null and p_unidad_escrita is null then '[]'::jsonb
                                      else jsonb_build_array(p_cliente, p_unidad_escrita) end;
  -- Regla 4: la unidad que no está en la lista, como la describe Ventas.
  v_escrita text := regexp_replace(btrim(coalesce(p_unidad_escrita, '')), '\s+', ' ', 'g');
  v_por_confirmar boolean := false;
  v_que     text := btrim(coalesce(p_descripcion, ''));
  v_trae    text := nullif(btrim(coalesce(p_trae, '')), '');
  v_contacto text := nullif(btrim(coalesce(p_contacto, '')), '');
  v_actual  public.garantia_reclamos%rowtype;
  v_unidad  public.unidades%rowtype;
  v_cliente_id uuid;
  v_cliente text;
  v_numero  text;
  v_jefe    uuid;
  v_titulo  text;
  v_cuerpo  text;
  v_ruta    text := '/garantias/' || p_id::text;
begin
  if v_yo is null or not public.es_usuario_activo()
     or not (public.es_admin() or public.tiene_permiso('garantias.registrar')) then
    raise exception 'El reclamo de garantía lo registra Ventas.' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del reclamo.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('garantias_registrar:' || p_id::text, 0));
  select * into v_actual from public.garantia_reclamos g where g.id = p_id;
  if found then
    if v_actual.registrado_por = v_yo and public.mismo_envio(p_id, 'RECLAMO_GARANTIA', v_envio) then
      return query select v_actual.id, v_actual.numero, q.administracion, q.garantias, q.gerencia, v_actual.unidad_id is null
                     from public.garantias_a_quien_se_aviso(v_actual.id) q;
      return;
    end if;
    if v_actual.registrado_por = v_yo then
      raise exception 'El reclamo % ya quedó registrado la primera vez que lo enviaste: lo que cambiaste después no se guardó. Si está mal, anúlalo con su motivo y regístralo de nuevo.', v_actual.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'Ese reclamo ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;

  if p_unidad is null and v_escrita <> '' then
    -- Regla 4 de «Entre áreas»: la unidad que no está en la lista va como la
    -- describe Ventas, «por confirmar», con el cliente que Ventas elige. Si la
    -- regla frena, el candado de abajo dice lo de antes.
    v_por_confirmar := true;
    if char_length(v_escrita) not between 3 and 200 then
      raise exception 'Describe la unidad en 3 a 200 letras: la placa, el chasis, la marca o el color.' using errcode = 'check_violation';
    end if;
    select c.id, c.razon_social into v_cliente_id, v_cliente from public.clientes c where c.id = p_cliente and c.activo;
    if v_cliente_id is null then
      raise exception 'Elige el cliente de la lista: el reclamo queda con él.' using errcode = 'check_violation';
    end if;
  else
    select * into v_unidad from public.unidades u where u.id = p_unidad;
    if not found or not v_unidad.activo then
      raise exception 'Elige la unidad de la lista: si no está, regístrala primero en Unidades.' using errcode = 'check_violation';
    end if;
    if v_unidad.cliente_id is null then
      raise exception 'La unidad no tiene cliente: corrígela en Unidades antes de registrar el reclamo.' using errcode = 'check_violation';
    end if;
    v_cliente_id := v_unidad.cliente_id;
    select c.razon_social into v_cliente from public.clientes c where c.id = v_cliente_id;
  end if;
  if char_length(v_que) not between 10 and 2000 then
    raise exception 'Cuenta qué reclama el cliente, en 10 a 2000 caracteres.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_trae, '')) > 120 then
    raise exception 'Quién lo trae pasa de 120 caracteres.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_contacto, '')) > 60 then
    raise exception 'El contacto pasa de 60 caracteres.' using errcode = 'check_violation';
  end if;

  v_numero := public.siguiente_correlativo('RECLAMO_GARANTIA', '001', null);
  if v_por_confirmar
     and not public.entre_areas_deja_seguir('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'RECLAMO_GARANTIA', p_id,
               'Reclamo ' || v_numero || ' · ' || upper(coalesce(v_cliente, '')), null, null,
               'La unidad no estaba en la lista: Ventas la describió «' || left(v_escrita, 200) || '».') then
    raise exception 'Elige la unidad de la lista: si no está, regístrala primero en Unidades.' using errcode = 'check_violation';
  end if;
  insert into public.garantia_reclamos (id, numero, unidad_id, cliente_id, descripcion, trae, contacto, registrado_por, unidad_por_confirmar)
  values (p_id, v_numero, case when v_por_confirmar then null else p_unidad end, v_cliente_id, v_que, v_trae, v_contacto, v_yo,
          case when v_por_confirmar then v_escrita end);
  perform public.garantias_anotar_fotos(p_id, p_fotos);
  perform public.anotar_envio(p_id, 'RECLAMO_GARANTIA', v_envio);

  v_titulo := 'Reclamo de garantía ' || v_numero || ': ' || upper(coalesce(v_cliente, ''))
              || case when v_por_confirmar then ' · unidad por confirmar'
                      else coalesce(' · ' || nullif(btrim(coalesce(v_unidad.placa, v_unidad.codigo_interno, '')), ''), '') end;
  v_cuerpo := left(v_que, 300);
  -- A Administración, que abre la OT.
  perform public.avisar_a_permiso('garantias.atender', v_titulo, v_cuerpo, v_ruta, 'garantia_reclamos', p_id);
  -- Al responsable de Garantías, si tiene cuenta activa y no lo recibió ya.
  v_jefe := public.responsable_del_area('GRT');
  if v_jefe is not null and v_jefe <> v_yo
     and not exists (select 1 from public.notificaciones n where n.origen_tabla = 'garantia_reclamos' and n.origen_id = p_id and n.usuario_id = v_jefe) then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_jefe, left(v_titulo, 200), v_cuerpo, v_ruta, 'garantia_reclamos', p_id);
  end if;
  -- Sin nadie de Administración que lo reciba, no se pierde: le llega a Gerencia.
  if not exists (select 1 from public.notificaciones n
                   join public.usuarios u on u.id = n.usuario_id
                   join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'garantias.atender'
                  where n.origen_tabla = 'garantia_reclamos' and n.origen_id = p_id) then
    perform public.avisar_a_permiso('garantias.ver', v_titulo || ' (no hay cuenta de Administración que lo reciba)',
                                    v_cuerpo, v_ruta, 'garantia_reclamos', p_id);
  end if;

  return query select p_id, v_numero, q.administracion, q.garantias, q.gerencia, v_por_confirmar
                 from public.garantias_a_quien_se_aviso(p_id) q;
end;
$$;
comment on function public.garantias_registrar(uuid, uuid, text, text, text, jsonb, uuid, text) is
  'Ventas registra el reclamo de garantía con la unidad de la lista, o, si la regla 4 de «Entre áreas» lo deja, sin unidad y con p_cliente y p_unidad_escrita: la unidad queda «por confirmar» y Diseño la confirma en Unidades. Da el número RG y avisa a Administración y a Garantías. Exige garantias.registrar. Migración 20261229700000.';
revoke all on function public.garantias_registrar(uuid, uuid, text, text, text, jsonb, uuid, text) from public, anon;
grant execute on function public.garantias_registrar(uuid, uuid, text, text, text, jsonb, uuid, text) to authenticated;

-- La de seis, para la pestaña de antes del despliegue: la misma, con la unidad de la lista.
CREATE OR REPLACE FUNCTION public.garantias_registrar(p_id uuid, p_unidad uuid, p_descripcion text, p_trae text, p_contacto text, p_fotos jsonb)
 RETURNS TABLE(reclamo uuid, numero_reclamo text, aviso_administracion boolean, aviso_garantias boolean, aviso_gerencia boolean)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
  select g.reclamo, g.numero_reclamo, g.aviso_administracion, g.aviso_garantias, g.aviso_gerencia
    from public.garantias_registrar(p_id, p_unidad, p_descripcion, p_trae, p_contacto, p_fotos, null::uuid, null::text) g;
$function$;

-- 4. Diseño confirma la unidad desde Unidades --------------------------------------------------------
-- Los reclamos que esperan que Diseño confirme su unidad: el cliente y lo que
-- Ventas escribió, no lo que reclama ni sus fotos. Los ve quien confirma y,
-- para consultar, quien ya ve los reclamos.
create or replace function public.garantias_unidades_por_confirmar()
returns table (reclamo uuid, numero text, cliente_id uuid, cliente text, unidad_escrita text, trae text,
               registro text, registro_puesto text, creado_en timestamptz, puede_confirmar boolean)
language plpgsql
stable
security definer
rows 20
set search_path to 'public'
as $$
-- garantia-sin-esperar-2026-12-20
#variable_conflict use_column
declare
  v_confirma boolean := public.es_admin() or public.tiene_permiso('diseno.unidades');
begin
  if public.usuario_actual() is null or not public.es_usuario_activo()
     or not (v_confirma or coalesce(public.puede_ver_los_reclamos_de_garantia(), false)) then
    raise exception 'La unidad del reclamo de garantía la confirma Diseño.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select r.id, r.numero, r.cliente_id, c.razon_social::text, r.unidad_por_confirmar, r.trae,
         btrim(re.nombres || ' ' || re.apellidos), rre.nombre::text, r.creado_en, v_confirma
    from public.garantia_reclamos r
    join public.clientes c on c.id = r.cliente_id
    join public.usuarios re on re.id = r.registrado_por
    left join public.roles rre on rre.id = re.rol_id
   where r.estado = 'REGISTRADO' and r.unidad_id is null
   order by r.creado_en;
end;
$$;
comment on function public.garantias_unidades_por_confirmar() is
  'Regla 4 de «Entre áreas»: los reclamos de garantía con la unidad «por confirmar», con su cliente y lo que Ventas escribió de la unidad, para que Diseño la confirme en Unidades. Los lee quien tiene diseno.unidades (puede confirmar) o ya ve los reclamos (consulta). Migración 20261229700000.';
revoke all on function public.garantias_unidades_por_confirmar() from public, anon;
grant execute on function public.garantias_unidades_por_confirmar() to authenticated;

create or replace function public.garantias_confirmar_unidad(p_reclamo uuid, p_unidad uuid)
returns table (reclamo uuid, numero_reclamo text, unidad text)
language plpgsql
security definer
set search_path to 'public'
as $$
-- garantia-sin-esperar-2026-12-20
#variable_conflict use_column
declare
  v_yo     uuid := public.usuario_actual();
  v_r      public.garantia_reclamos%rowtype;
  v_u      public.unidades%rowtype;
  v_nombre text;
  v_cliente text;
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso('diseno.unidades')) then
    raise exception 'La unidad del reclamo de garantía la confirma Diseño.' using errcode = 'insufficient_privilege';
  end if;
  -- Con candado: el reintento que se cruza con el primero espera y ve lo que quedó.
  select * into v_r from public.garantia_reclamos g where g.id = p_reclamo for update;
  if not found then
    raise exception 'Ese reclamo no existe: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  select * into v_u from public.unidades u where u.id = p_unidad;
  v_nombre := coalesce(nullif(btrim(coalesce(v_u.placa, '')), ''), nullif(btrim(coalesce(v_u.codigo_interno, '')), ''),
                       nullif(btrim(coalesce(v_u.numero_chasis, '')), ''), 'sin placa');
  -- El mismo pedido otra vez: ya quedó.
  if v_r.unidad_confirmada_en is not null and v_r.unidad_id = p_unidad then
    return query select v_r.id, v_r.numero, v_nombre;
    return;
  end if;
  if v_r.unidad_id is not null then
    raise exception 'La unidad del reclamo % ya está confirmada: no se cambia.', v_r.numero using errcode = 'check_violation';
  end if;
  if v_r.estado <> 'REGISTRADO' then
    raise exception 'El reclamo % %: su unidad ya no se confirma.', v_r.numero,
      case v_r.estado when 'ANULADO' then 'está anulado' else 'se cerró como «No procede»' end
      using errcode = 'check_violation';
  end if;
  if v_u.id is null or not v_u.activo then
    raise exception 'Elige la unidad del cliente. Si no está registrada, Ventas la agrega en la ficha del cliente y entonces la confirmas.' using errcode = 'check_violation';
  end if;
  if v_u.cliente_id is distinct from v_r.cliente_id then
    select c.razon_social into v_cliente from public.clientes c where c.id = v_r.cliente_id;
    raise exception 'La unidad % es de otro cliente: el reclamo % es de %. Si el cliente está mal, Ventas anula el reclamo y lo registra de nuevo.',
      v_nombre, v_r.numero, upper(coalesce(v_cliente, '')) using errcode = 'check_violation';
  end if;

  update public.garantia_reclamos g set unidad_id = p_unidad where g.id = p_reclamo;
  perform public.entre_areas_cerrar('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'RECLAMO_GARANTIA', p_reclamo);

  -- A Administración, que ya puede abrir su OT de garantía, y a quien lo registró.
  perform public.avisar_a_permiso('garantias.atender',
    'Reclamo ' || v_r.numero || ': su unidad está confirmada',
    'Diseño confirmó que «' || left(v_r.unidad_por_confirmar, 200) || '» es la unidad ' || v_nombre || '. Ya se puede abrir su OT de garantía.',
    '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  if v_r.registrado_por is distinct from v_yo
     and not exists (select 1 from public.usuarios u
                       join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'garantias.atender'
                      where u.id = v_r.registrado_por) then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.registrado_por, left('La unidad de tu reclamo ' || v_r.numero || ' está confirmada: ' || v_nombre, 200),
            left('Diseño confirmó que «' || v_r.unidad_por_confirmar || '» es la unidad ' || v_nombre || '. Administración abre su OT de garantía.', 500),
            '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  end if;
  return query select p_reclamo, v_r.numero, v_nombre;
end;
$$;
comment on function public.garantias_confirmar_unidad(uuid, uuid) is
  'Regla 4 de «Entre áreas»: Diseño confirma qué unidad del cliente es la que Ventas describió «por confirmar» en el reclamo de garantía. Cierra el pendiente y avisa a Administración y a quien lo registró. Exige diseno.unidades. Migración 20261229700000.';
revoke all on function public.garantias_confirmar_unidad(uuid, uuid) from public, anon;
grant execute on function public.garantias_confirmar_unidad(uuid, uuid) to authenticated;

-- 5. El reclamo se cierra con la causa que Calidad anotó antes, al terminar la garantía -------------
create or replace function public.garantias_cerrar_con_su_causa(p_reclamo uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
-- garantia-sin-esperar-2026-12-20
declare
  v_yo uuid := public.usuario_actual();
  v_r  public.garantia_reclamos%rowtype;
begin
  select * into v_r from public.garantia_reclamos g
   where g.id = p_reclamo and g.estado = 'CON_OT' and g.causa is not null
   for update;
  if not found or not public.orden_garantia_terminada(v_r.orden_id)
     or exists (select 1 from public.ordenes_trabajo o where o.id = v_r.orden_id and o.estado = 'ANULADA') then
    return false;
  end if;
  -- Sin sesión (un cambio de la OT que no hizo nadie desde una pantalla), lo
  -- cierra quien anotó la causa.
  update public.garantia_reclamos g set estado = 'CERRADO', cerrado_por = coalesce(v_yo, v_r.causa_anotada_por)
   where g.id = p_reclamo;
  perform public.entre_areas_cerrar('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'RECLAMO_GARANTIA', p_reclamo);
  if v_r.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.registrado_por, 'Tu reclamo ' || v_r.numero || ' se cerró con su causa', left(v_r.causa_detalle, 500),
            '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  end if;
  if v_r.causa_anotada_por is distinct from v_yo and v_r.causa_anotada_por is distinct from v_r.registrado_por then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.causa_anotada_por, 'El reclamo ' || v_r.numero || ' se cerró con la causa que anotaste',
            'Su garantía se dio por terminada.', '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  end if;
  return true;
end;
$$;
comment on function public.garantias_cerrar_con_su_causa(uuid) is
  'Interna. Regla 5 de «Entre áreas»: cierra el reclamo con su OT viva y la causa que Calidad ya anotó, si la garantía está terminada; cierra el pendiente de Administración y avisa a quien lo registró y a quien anotó la causa. Migración 20261229700000.';
revoke all on function public.garantias_cerrar_con_su_causa(uuid) from public, anon, authenticated;

-- Al dar por terminada la garantía: con la causa ya anotada, el reclamo se
-- cierra; sin ella, a Calidad le llega el aviso, como antes.
CREATE OR REPLACE FUNCTION public.fn_garantia_terminada_avisa_a_calidad()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
declare
  v_id    uuid;
  v_causa text;
begin
  select r.id, r.causa into v_id, v_causa from public.garantia_reclamos r where r.orden_id = new.orden_id and r.estado = 'CON_OT'
     for update;
  if found then
    if v_causa is not null then
      perform public.garantias_cerrar_con_su_causa(v_id);
    else
      perform public.garantias_avisar_la_causa(v_id);
    end if;
  end if;
  return new;
end;
$function$;

-- Y la OT de garantía que termina por su estado (sin «Dar por terminada»):
-- `orden_garantia_terminada` también la cuenta, y el reclamo con su causa ya
-- anotada se quedaba abierto. Disparador propio (skill `seguridad`).
create or replace function public.fn_ot_garantia_cierra_el_reclamo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
-- garantia-sin-esperar-2026-12-20
declare
  v_id uuid;
begin
  for v_id in select r.id from public.garantia_reclamos r
               where r.orden_id = new.id and r.estado = 'CON_OT' and r.causa is not null for update loop
    perform public.garantias_cerrar_con_su_causa(v_id);
  end loop;
  return null;
end;
$$;
revoke all on function public.fn_ot_garantia_cierra_el_reclamo() from public, anon, authenticated;
create or replace trigger trg_ot_garantia_cierra_el_reclamo
  after update on public.ordenes_trabajo
  for each row
  when (new.tipo_trabajo = 'GARANTIA' and new.estado is distinct from old.estado
        and new.estado in ('TERMINADA', 'ENTREGADA', 'FACTURADA'))
  execute function public.fn_ot_garantia_cierra_el_reclamo();

-- 6. Calidad anota la causa cuando la conoce ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.garantias_anotar_causa(p_reclamo uuid, p_causa text, p_detalle text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
declare
  v_yo uuid := public.usuario_actual();
  v_r  public.garantia_reclamos%rowtype;
  v_detalle text := btrim(coalesce(p_detalle, ''));
  v_ot text;
  v_ot_tomada uuid;
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso('garantias.causa')) then
    raise exception 'La causa del reclamo la anota Calidad.' using errcode = 'insufficient_privilege';
  end if;
  if p_causa is null or p_causa not in ('FABRICACION', 'MATERIAL', 'MONTAJE', 'USO_DEL_CLIENTE', 'DESGASTE', 'OTRA') then
    raise exception 'Elige la causa de la lista.' using errcode = 'check_violation';
  end if;
  if char_length(v_detalle) not between 10 and 1000 then
    raise exception 'Cuenta la causa, en 10 a 1000 caracteres.' using errcode = 'check_violation';
  end if;
  -- Primero la OT y después el reclamo, en el mismo orden que «Dar por
  -- terminada» y el cambio de estado de la OT (que la toman y después leen el
  -- reclamo): así, si Administración la da por terminada en el mismo instante,
  -- una espera a la otra y el reclamo se cierra igual, sin trabarse entre las
  -- dos. Sin esto, cada una veía a la otra sin terminar y el reclamo quedaba
  -- abierto con su causa y su garantía terminada.
  select g.orden_id into v_ot_tomada from public.garantia_reclamos g where g.id = p_reclamo;
  perform 1 from public.ordenes_trabajo o where o.id = v_ot_tomada for share;
  select * into v_r from public.garantia_reclamos where id = p_reclamo for update;
  if not found then raise exception 'Ese reclamo no existe.' using errcode = 'check_violation'; end if;
  -- Si en ese instante le enlazaron otra OT (la suya se anuló), no se toma la
  -- nueva en el orden contrario: se pide volver a cargar.
  if v_r.orden_id is distinct from v_ot_tomada then
    raise exception 'El reclamo % cambió de OT mientras anotabas: vuelve a cargar la pantalla.', v_r.numero
      using errcode = 'check_violation';
  end if;
  -- El mismo pedido repetido (se perdió la respuesta): lo que quedó. Si en ese
  -- rato la garantía se dio por terminada, el reclamo se cierra ahora.
  if v_r.causa = p_causa and v_r.causa_detalle = v_detalle and coalesce(v_r.causa_anotada_por, v_r.cerrado_por) = v_yo
     and v_r.estado in ('CON_OT', 'CERRADO') then
    if v_r.estado = 'CON_OT' then
      perform public.garantias_cerrar_con_su_causa(p_reclamo);
    end if;
    return p_reclamo;
  end if;
  if v_r.estado <> 'CON_OT' then
    raise exception 'El reclamo % %.', v_r.numero,
      case v_r.estado when 'REGISTRADO' then 'todavía no tiene su OT de garantía' when 'CERRADO' then 'ya se cerró con su causa'
                      when 'NO_PROCEDE' then 'se cerró como «No procede»' else 'está anulado' end
      using errcode = 'check_violation';
  end if;
  if v_r.causa is not null then
    raise exception 'La causa del reclamo % ya está anotada: no se cambia. Se cierra cuando Administración da por terminada la garantía.', v_r.numero
      using errcode = 'check_violation';
  end if;
  select o.numero::text into v_ot from public.ordenes_trabajo o where o.id = v_r.orden_id and o.estado = 'ANULADA';
  if v_ot is not null then
    raise exception 'La OT del reclamo % está anulada: Administración le enlaza otra.', v_r.numero using errcode = 'check_violation';
  end if;
  if not public.orden_garantia_terminada(v_r.orden_id) then
    -- Regla 5 de «Entre áreas»: Calidad anota la causa cuando la conoce, y el
    -- reclamo sigue abierto hasta que Administración da la garantía por
    -- terminada. Si la regla frena, lo de antes.
    select o.numero::text into v_ot from public.ordenes_trabajo o where o.id = v_r.orden_id;
    if not public.entre_areas_deja_seguir('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'RECLAMO_GARANTIA', p_reclamo,
             'Reclamo ' || v_r.numero || ' · OT ' || coalesce(v_ot, ''), null, v_r.ot_enlazada_en,
             'Calidad anotó la causa antes de que la garantía se diera por terminada.') then
      raise exception 'La garantía del reclamo % todavía no está terminada: la causa se anota cuando Administración la da por terminada.', v_r.numero
        using errcode = 'check_violation';
    end if;
    update public.garantia_reclamos set causa = p_causa, causa_detalle = v_detalle where id = p_reclamo;
    return p_reclamo;
  end if;
  update public.garantia_reclamos set estado = 'CERRADO', causa = p_causa, causa_detalle = v_detalle where id = p_reclamo;
  if v_r.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.registrado_por, 'Tu reclamo ' || v_r.numero || ' se cerró con su causa', left(v_detalle, 500),
            '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  end if;
  return p_reclamo;
end;
$function$;

-- 7. Administración: la OT va con la unidad confirmada; lo anulado y lo que no procede cierran los pendientes ---
CREATE OR REPLACE FUNCTION public.garantias_enlazar_ot(p_reclamo uuid, p_orden uuid)
 RETURNS TABLE(reclamo uuid, numero_ot text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
declare
  v_yo   uuid := public.usuario_actual();
  v_r    public.garantia_reclamos%rowtype;
  v_o    public.ordenes_trabajo%rowtype;
  v_otro text;
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso('garantias.atender')) then
    raise exception 'La OT de garantía la enlaza Administración.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_r from public.garantia_reclamos where id = p_reclamo for update;
  if not found then raise exception 'Ese reclamo no existe.' using errcode = 'check_violation'; end if;
  select * into v_o from public.ordenes_trabajo where id = p_orden;
  if not found then raise exception 'Esa OT no existe.' using errcode = 'check_violation'; end if;
  -- El mismo pedido repetido (se perdió la respuesta) entra.
  if v_r.orden_id = p_orden then
    return query select p_reclamo, v_o.numero::text;
    return;
  end if;
  if v_r.estado not in ('REGISTRADO', 'CON_OT') then
    raise exception 'El reclamo % ya está cerrado: no se le enlaza otra OT.', v_r.numero using errcode = 'check_violation';
  end if;
  -- Regla 4: lo provisional no va a la OT (decisión 5). La OT de garantía es de
  -- la unidad confirmada, la que va a los costos.
  if v_r.unidad_id is null then
    raise exception 'La unidad del reclamo % está por confirmar: Diseño la confirma en Unidades, y entonces se le enlaza su OT de garantía.', v_r.numero
      using errcode = 'check_violation';
  end if;
  if v_r.estado = 'CON_OT' and exists (select 1 from public.ordenes_trabajo o where o.id = v_r.orden_id and o.estado <> 'ANULADA') then
    raise exception 'El reclamo % ya tiene su OT %: se cambia solo si esa OT se anula.', v_r.numero,
      (select o.numero from public.ordenes_trabajo o where o.id = v_r.orden_id) using errcode = 'check_violation';
  end if;
  if v_o.tipo_trabajo <> 'GARANTIA' then
    raise exception 'La OT % no es de garantía: el reclamo va con una OT de garantía.', v_o.numero using errcode = 'check_violation';
  end if;
  if v_o.estado = 'ANULADA' then
    raise exception 'La OT % está anulada.', v_o.numero using errcode = 'check_violation';
  end if;
  if v_o.unidad_id is distinct from v_r.unidad_id then
    raise exception 'La OT % es de otra unidad: el reclamo % va con una OT de su unidad.', v_o.numero, v_r.numero using errcode = 'check_violation';
  end if;
  select x.numero into v_otro from public.garantia_reclamos x where x.orden_id = p_orden;
  if v_otro is not null then
    raise exception 'La OT % ya atiende el reclamo %.', v_o.numero, v_otro using errcode = 'unique_violation';
  end if;

  update public.garantia_reclamos set estado = 'CON_OT', orden_id = p_orden where id = p_reclamo;
  -- Si la garantía de esa OT ya estaba terminada: con la causa ya anotada (la
  -- anotó Calidad con la OT anulada de antes), el reclamo se cierra; sin ella,
  -- espera la causa desde ya, porque el aviso del disparador ya pasó.
  if public.orden_garantia_terminada(p_orden) then
    if v_r.causa is not null then
      perform public.garantias_cerrar_con_su_causa(p_reclamo);
    else
      perform public.garantias_avisar_la_causa(p_reclamo);
    end if;
  end if;

  if v_r.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.registrado_por, 'Tu reclamo ' || v_r.numero || ' ya tiene su OT de garantía ' || v_o.numero,
            'Administración la abrió; Gerencia la aprueba y el taller la atiende.', '/garantias/' || p_reclamo::text,
            'garantia_reclamos', p_reclamo);
  end if;
  return query select p_reclamo, v_o.numero::text;
end;
$function$;

CREATE OR REPLACE FUNCTION public.garantias_no_procede(p_reclamo uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
declare
  v_yo uuid := public.usuario_actual();
  v_r  public.garantia_reclamos%rowtype;
begin
  if v_yo is null or not public.es_usuario_activo() or not (public.es_admin() or public.tiene_permiso('garantias.atender')) then
    raise exception 'Si un reclamo no procede lo dice Administración.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué no procede, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_r from public.garantia_reclamos where id = p_reclamo for update;
  if not found then raise exception 'Ese reclamo no existe.' using errcode = 'check_violation'; end if;
  if v_r.estado = 'NO_PROCEDE' and v_r.no_procede_motivo = btrim(p_motivo) and v_r.cerrado_por = v_yo then
    return p_reclamo;
  end if;
  -- Sin OT, o con su OT anulada (Gerencia la anuló porque no era garantía): si
  -- no, el reclamo se quedaba sin salida en el globo de Administración. Con la
  -- unidad por confirmar también: para decir que no procede no hace falta.
  if v_r.estado <> 'REGISTRADO'
     and not (v_r.estado = 'CON_OT' and exists (select 1 from public.ordenes_trabajo o where o.id = v_r.orden_id and o.estado = 'ANULADA')) then
    raise exception 'El reclamo % ya no espera su OT: %.', v_r.numero,
      case v_r.estado when 'CON_OT' then 'tiene su OT de garantía' when 'ANULADO' then 'está anulado' else 'ya está cerrado' end
      using errcode = 'check_violation';
  end if;
  -- Con la causa ya anotada, fue una garantía: se le enlaza otra OT.
  if v_r.causa is not null then
    raise exception 'Calidad ya anotó la causa del reclamo %: no se cierra como «No procede». Enlázale otra OT de garantía.', v_r.numero
      using errcode = 'check_violation';
  end if;
  update public.garantia_reclamos set estado = 'NO_PROCEDE', no_procede_motivo = btrim(p_motivo) where id = p_reclamo;
  -- Ya no espera que Diseño confirme su unidad.
  perform public.entre_areas_cerrar('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'RECLAMO_GARANTIA', p_reclamo);
  if v_r.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.registrado_por, 'Tu reclamo ' || v_r.numero || ' no procede', left(btrim(p_motivo), 500),
            '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  end if;
  return p_reclamo;
end;
$function$;

CREATE OR REPLACE FUNCTION public.garantias_anular(p_reclamo uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- garantia-sin-esperar-2026-12-20
declare
  v_yo uuid := public.usuario_actual();
  v_r  public.garantia_reclamos%rowtype;
begin
  if v_yo is null or not public.es_usuario_activo()
     or not (public.es_admin() or public.tiene_permiso('garantias.registrar') or public.tiene_permiso('garantias.atender')) then
    raise exception 'Un reclamo de garantía lo anulan Ventas o Administración.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_r from public.garantia_reclamos where id = p_reclamo for update;
  if not found then raise exception 'Ese reclamo no existe.' using errcode = 'check_violation'; end if;
  if v_r.estado = 'ANULADO' then
    if v_r.motivo_anulacion = btrim(p_motivo) and v_r.anulado_por = v_yo then
      return p_reclamo;
    end if;
    raise exception 'El reclamo % ya estaba anulado, con este motivo: «%». No se cambia.', v_r.numero, v_r.motivo_anulacion
      using errcode = 'check_violation';
  end if;
  if v_r.estado <> 'REGISTRADO'
     and not (v_r.estado = 'CON_OT' and exists (select 1 from public.ordenes_trabajo o where o.id = v_r.orden_id and o.estado = 'ANULADA')) then
    raise exception 'El reclamo % %: ya no se anula.', v_r.numero,
      case v_r.estado when 'CON_OT' then 'tiene su OT de garantía' else 'ya está cerrado' end
      using errcode = 'check_violation';
  end if;
  update public.garantia_reclamos set estado = 'ANULADO', anulado_por = v_yo, anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_reclamo;
  -- Lo anulado ya no espera a nadie: ni la unidad de Diseño ni la garantía terminada.
  perform public.entre_areas_cerrar('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'RECLAMO_GARANTIA', p_reclamo);
  perform public.entre_areas_cerrar('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'RECLAMO_GARANTIA', p_reclamo);
  if v_r.registrado_por is distinct from v_yo then
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_r.registrado_por, 'Se anuló tu reclamo ' || v_r.numero, left(btrim(p_motivo), 500),
            '/garantias/' || p_reclamo::text, 'garantia_reclamos', p_reclamo);
  end if;
  return p_reclamo;
end;
$function$;

-- 8. Lo que ve cada uno: la unidad por confirmar y la causa anotada antes de terminar ----------------
-- Cambia lo que devuelve, así que se vuelve a crear con sus permisos.
drop function if exists public.garantias_reclamos_visibles(uuid);
create function public.garantias_reclamos_visibles(p_id uuid)
returns table (id uuid, numero text, estado text, situacion text, creado_en timestamptz, dias_en_espera integer, descripcion text,
               trae text, contacto text, unidad_id uuid, placa text, codigo_interno text, carroceria text, cliente text,
               orden_id uuid, orden_numero text, orden_estado text, ot_enlazada_en timestamptz, enlazo text, no_procede_motivo text,
               causa text, causa_detalle text, cerrado_en timestamptz, cerro text, cerro_puesto text, registro text,
               registro_puesto text, fotos integer, anulado_en timestamptz, anulo text, motivo_anulacion text,
               puede_enlazar boolean, puede_no_procede boolean, puede_causa boolean, puede_anular boolean,
               garantia_terminada_en timestamptz, garantia_termino text,
               unidad_por_confirmar text, unidad_confirmada_en timestamptz, unidad_confirmo text, unidad_confirmo_puesto text,
               causa_anotada_en timestamptz, causa_anoto text, causa_anoto_puesto text, puede_causa_antes boolean)
language plpgsql
stable
security definer
rows 200
set search_path to 'public'
as $$
-- garantia-sin-esperar-2026-12-20
#variable_conflict use_column
declare
  v_atiende  boolean;
  v_causa    boolean;
  v_registra boolean;
  -- Regla 5: si hoy se anota la causa antes de terminar la garantía.
  v_modo     text;
  v_dias     integer;
  v_hoy      date := (now() at time zone 'America/Lima')::date;
begin
  if not coalesce(public.puede_ver_los_reclamos_de_garantia(), false) then
    return;
  end if;
  v_atiende  := public.es_admin() or public.tiene_permiso('garantias.atender');
  v_causa    := public.es_admin() or public.tiene_permiso('garantias.causa');
  v_registra := public.es_admin() or public.tiene_permiso('garantias.registrar');
  select r.modo, r.dias_de_espera into v_modo, v_dias from public.reglas_entre_areas r
   where r.codigo = 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA' and r.gobernada;
  return query
  with base as (
    select r.*, o.numero::text as o_numero, o.estado::text as o_estado,
           (r.orden_id is not null and public.orden_garantia_terminada(r.orden_id)) as terminada
      from public.garantia_reclamos r
      left join public.ordenes_trabajo o on o.id = r.orden_id
     where p_id is null or r.id = p_id
  ), con_situacion as (
    select b.*,
           case b.estado
             when 'REGISTRADO' then case when b.unidad_id is null then 'UNIDAD_POR_CONFIRMAR' else 'POR_ABRIR_OT' end
             when 'CON_OT' then case when b.o_estado = 'ANULADA' then 'OT_ANULADA'
                                     when b.terminada then 'POR_CAUSA'
                                     when b.causa is not null then 'CAUSA_ANOTADA'
                                     else 'EN_TALLER' end
             else b.estado end as sit
      from base b
  )
  select s.id, s.numero, s.estado, s.sit, s.creado_en,
         case when s.estado in ('REGISTRADO', 'CON_OT')
              then v_hoy - (s.creado_en at time zone 'America/Lima')::date end,
         s.descripcion, s.trae, s.contacto,
         s.unidad_id, u.placa::text, u.codigo_interno::text, tc.nombre::text, c.razon_social::text,
         s.orden_id, s.o_numero, s.o_estado, s.ot_enlazada_en, btrim(en.nombres || ' ' || en.apellidos),
         s.no_procede_motivo, s.causa, s.causa_detalle, s.cerrado_en,
         btrim(ce.nombres || ' ' || ce.apellidos), rce.nombre::text,
         btrim(re.nombres || ' ' || re.apellidos), rre.nombre::text,
         (select count(*)::integer from public.garantia_reclamo_fotos f where f.reclamo_id = s.id),
         s.anulado_en, btrim(an.nombres || ' ' || an.apellidos), s.motivo_anulacion,
         v_atiende and s.sit in ('POR_ABRIR_OT', 'OT_ANULADA'),
         v_atiende and s.sit in ('POR_ABRIR_OT', 'OT_ANULADA', 'UNIDAD_POR_CONFIRMAR') and s.causa is null,
         v_causa and s.sit = 'POR_CAUSA',
         (v_atiende or v_registra) and s.sit in ('POR_ABRIR_OT', 'OT_ANULADA', 'UNIDAD_POR_CONFIRMAR'),
         -- Cuándo y quién dio la garantía por terminada: la OT sigue «Aprobada»
         -- y, sin esto, la ficha decía «terminada» junto a esa insignia.
         gt.terminada_en, btrim(tu.nombres || ' ' || tu.apellidos),
         s.unidad_por_confirmar, s.unidad_confirmada_en, btrim(uc.nombres || ' ' || uc.apellidos), ruc.nombre::text,
         -- La causa la anotó quien la anotó; en los cerrados de antes, quien cerró.
         coalesce(s.causa_anotada_en, case when s.estado = 'CERRADO' then s.cerrado_en end),
         coalesce(btrim(ca.nombres || ' ' || ca.apellidos), case when s.estado = 'CERRADO' then btrim(ce.nombres || ' ' || ce.apellidos) end),
         coalesce(rca.nombre::text, case when s.estado = 'CERRADO' then rce.nombre::text end),
         coalesce(v_causa and s.sit = 'EN_TALLER'
           and (v_modo in ('AVISA', 'SE_QUITA')
                or (v_modo = 'ESPERA' and s.ot_enlazada_en is not null
                    and public.dias_habiles_entre((s.ot_enlazada_en at time zone 'America/Lima')::date, v_hoy) >= v_dias)), false)
    from con_situacion s
    left join public.unidades u on u.id = s.unidad_id
    left join public.tipos_carroceria tc on tc.id = u.tipo_carroceria_id
    join public.clientes c on c.id = s.cliente_id
    join public.usuarios re on re.id = s.registrado_por
    left join public.roles rre on rre.id = re.rol_id
    left join public.usuarios en on en.id = s.ot_enlazada_por
    left join public.usuarios ce on ce.id = s.cerrado_por
    left join public.roles rce on rce.id = ce.rol_id
    left join public.usuarios an on an.id = s.anulado_por
    left join public.ot_garantia_terminada gt on gt.orden_id = s.orden_id
    left join public.usuarios tu on tu.id = gt.terminada_por
    left join public.usuarios uc on uc.id = s.unidad_confirmada_por
    left join public.roles ruc on ruc.id = uc.rol_id
    left join public.usuarios ca on ca.id = s.causa_anotada_por
    left join public.roles rca on rca.id = ca.rol_id
   order by s.creado_en desc;
end;
$$;
comment on function public.garantias_reclamos_visibles(uuid) is
  'Los reclamos de garantía que ve quien pregunta (puede_ver_los_reclamos_de_garantia), con su unidad (o la que espera confirmar Diseño), su cliente, su OT, su causa (y quién la anotó), en qué situación están y qué puede hacer quien pregunta en cada uno. puede_causa_antes: Calidad puede anotar la causa antes de que la garantía esté terminada (regla 5). Migración 20261229700000.';
revoke all on function public.garantias_reclamos_visibles(uuid) from public, anon;
grant execute on function public.garantias_reclamos_visibles(uuid) to authenticated;

-- 9. Las reglas 4 y 5 gobiernan su candado y pasan a su modo aprobado -------------------------------
-- Sin motivo escrito (decisión 5): «unidad por confirmar» y «causa anotada» ya dicen qué falta.
-- A diferencia de las entregas anteriores, sin `modo = 'FRENA'`: el paso y el
-- permiso se escriben aunque la regla ya haya cambiado de modo (el modo no se
-- toca aquí, sino abajo con su historial), para que corregir el texto al volver
-- a correr la migración llegue también a una base donde la regla ya avisa.
update public.reglas_entre_areas r
   set gobernada = true, pide_motivo = false, permiso_que_debe = v.permiso, paso = v.paso,
       documento_tipo = 'RECLAMO_GARANTIA', documento_tabla = 'garantia_reclamos',
       permiso_que_espera = null, funcion_que_ve = null
  from (values
    ('UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'diseno.unidades',
     'Confirma en Unidades cuál es la unidad del reclamo de garantía; si no está registrada, Ventas la agrega en la ficha del cliente.'),
    ('GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'garantias.atender',
     'Cuando el taller termine, da por terminada la garantía en su OT: el reclamo se cierra con la causa que ya anotó Calidad.')
  ) as v(codigo, permiso, paso)
 where r.codigo = v.codigo
   and (r.gobernada, r.pide_motivo, r.permiso_que_debe, r.paso, r.documento_tipo, r.documento_tabla,
        r.permiso_que_espera, r.funcion_que_ve)
       is distinct from (true, false, v.permiso, v.paso, 'RECLAMO_GARANTIA', 'garantia_reclamos', null::text, null::text);
do $$
declare
  r record;
begin
  for r in
    select * from (values
      (1, 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'AVISA', null::integer,
          'Entrega 6B del plan de áreas independientes: Ventas registra el reclamo con la unidad «por confirmar», y Diseño la confirma en Unidades.'),
      (2, 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'AVISA', null::integer,
          'Entrega 6B del plan de áreas independientes: Calidad anota la causa cuando la conoce, y el reclamo se cierra cuando Administración da por terminada la garantía.')
    ) as v(orden, codigo, modo, dias, motivo)
    order by v.orden
  loop
    if not exists (select 1 from public.reglas_entre_areas_cambios c where c.regla_codigo = r.codigo) then
      perform public.cambiar_regla_entre_areas(r.codigo, r.modo, r.dias, r.motivo);
    end if;
  end loop;
end $$;
