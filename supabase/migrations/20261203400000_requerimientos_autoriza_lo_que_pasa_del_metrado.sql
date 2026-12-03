-- =============================================================================
-- LO QUE SE PASA DEL METRADO LO AUTORIZA REQUERIMIENTOS
-- -----------------------------------------------------------------------------
-- Observación del puesto de Diseño (OBSERVACIONES.pptx, 2026-12-02): «Le
-- corresponde a Requerimientos asumir la responsabilidad de la cantidad de
-- material que solicita». Hasta hoy, cuando un requerimiento de unidad pedía
-- más de lo que dice el metrado del código, o algo que no está en él, quien lo
-- registró escribía por qué y el visto lo daba Diseño (migración
-- 20261120400000). Diseño carga el metrado, pero no pide el material ni
-- responde por lo que se pide de más: firmaba una cantidad que no es suya.
--
-- Decisión de DKS (2026-12-03, «Sí, lo autoriza Requerimientos»): el visto pasa
-- al puesto Requerimientos, y Diseño solo consulta.
--
--   * `requerimientos.autorizar_metrado` deja de ser de Diseño (`DISENO`,
--     `DISENO_LIDER`) y pasa a `REQUERIMIENTOS`. La migración de origen ya lo
--     había dejado como un permiso y no como un puesto escrito en el código,
--     para este caso: «si Gerencia decide que el visto lo dé otro puesto, se
--     cambia el rol».
--   * Diseño recibe `requerimientos.ver_metrado`, el permiso de solo consulta
--     que ya tiene Gerencia: sigue entrando a «Insumos por autorizar» y ve qué
--     se pasa de su metrado y con qué sustento, sin autorizar. Conserva
--     `requerimientos.ver`, con el que lee los requerimientos.
--   * Lo demás del circuito no cambia: qué se mide, quién escribe el sustento,
--     y que sin el visto Almacén no revisa, Logística no compra y nada sale
--     del almacén. Cuando el requerimiento lo registró el propio puesto de
--     Requerimientos, el sustento y el visto son del mismo puesto: queda
--     escrito por qué se pasa y quién lo autorizó, que es lo que pide la
--     observación.
--   * El pedido de un área (el que registra un supervisor y Requerimientos
--     valida, migración 20261201100000) lo sigue sustentando quien lo pidió.
--     Hasta hoy Requerimientos también podía escribir ese sustento, y lo
--     autorizaba Diseño; ahora que autoriza Requerimientos, el mismo puesto
--     explicaría lo que pidió otro y se lo autorizaría. `sustentar_insumos` ya
--     no se lo deja a quien da el visto (lo vieron los tres auditores del PR).
--     El administrador no cambia.
--   * Los avisos y los rechazos de la base dejan de decir que autoriza Diseño.
--     Las funciones se reemplazan con su mismo cuerpo y esos textos
--     cambiados; `sustentar_insumos` suma además la guarda del punto anterior.
--     De paso, dos avisos de esas mismas funciones dejan de mentir: el de
--     «Pedido validado» ya no dice que le llegó a Almacén cuando el pedido se
--     pasa del metrado y espera el visto, y el del visto de un solo insumo
--     concuerda en singular. El metrado sigue siendo «de Diseño»: eso no se toca.
--
-- En producción, al escribir esta migración, no había ningún sustento escrito
-- ni ningún insumo esperando el visto: nada en curso cambia de manos.
--
-- Idempotente. Sin `drop` y sin borrar filas: las dos de Diseño en
-- `roles_permisos` cambian de permiso (de autorizar a consultar) y
-- Requerimientos gana una. El respaldo de antes de aplicarla lleva cómo estaban.
-- Para deshacerla (las funciones vuelven con sus definiciones de las
-- migraciones anteriores, que el respaldo también guarda):
--
--   update public.roles_permisos rp set permiso_codigo = 'requerimientos.autorizar_metrado'
--     from public.roles r
--    where r.id = rp.rol_id and r.codigo in ('DISENO', 'DISENO_LIDER')
--      and rp.permiso_codigo = 'requerimientos.ver_metrado';
--   update public.roles_permisos rp set permiso_codigo = 'requerimientos.ver_metrado'
--     from public.roles r
--    where r.id = rp.rol_id and r.codigo = 'REQUERIMIENTOS'
--      and rp.permiso_codigo = 'requerimientos.autorizar_metrado';
--   (y después quitar a Requerimientos esa consulta, que no tenía)
-- =============================================================================

-- Las funciones que se reemplazan tienen que estar como se las conoce: la de
-- antes o la de esta migración. Si alguien las cambió a mano, se detiene.
do $$
declare
  v text;
  r record;
begin
  for r in
    select * from (values
      ('public.autorizar_insumos(uuid,smallint[],boolean,text)', '85beec643b5d212dbba2663d5a000636', 'a40df8e5014cc09660fe2606c525a5a4'),
      ('public.fn_requerimiento_sustento_guardia()', '60c952553da5e8d0df22649a33b8fc0a', 'ca7769a61ad07b42215d4b993d735649'),
      ('public.fn_rq_linea_metrado_al_comprar()', '05a8cd69fcf17d5cb189e53bca151641', '64cc9890853a6a7452156a7e98ebbee4'),
      ('public.fn_rq_metrado_al_revisar()', '8593e9ff7b413a47bc89f04105953dcb', '64167052bc547d8833b9e0cc5b63970a'),
      ('public.fn_salida_es_lo_que_pidio_el_rq()', '1253fc21065da5cb5fa669cc72003dac', 'e3ef8df372b62651ac2eff6fac5f4cce'),
      ('public.sustentar_insumos(uuid,jsonb)', 'f25d9f53948c6c5e0fb143545743e7a3', '86eafa52801b1c3ab000c668c0428fb8'),
      ('public.recorrido_de_requerimientos(uuid[])', '4f2e00d6d39c90a3a2b60450fac4e858', 'bcec9cd30cf6b255f99c1e0e5c660643'),
      ('public.validar_requerimiento(uuid,text)', 'b0ce1abc89ff1027e17b993b81fe59df', '7a8c1ce80994f481c9a8bec09ff24da3')
    ) as x(firma, antes, despues)
  loop
    select md5(replace(prosrc, E'\r', '')) into v from pg_proc where oid = r.firma::regprocedure;
    if v not in (r.antes, r.despues) then
      raise exception '% cambió desde que se escribió esta migración (md5 %): revisarla antes de reemplazarla.', r.firma, v;
    end if;
  end loop;
end $$;

-- ── 1. El visto pasa de Diseño a Requerimientos ──────────────────────────────
do $$
begin
  if not exists (select 1 from public.roles where codigo = 'REQUERIMIENTOS') then
    raise exception 'No existe el puesto REQUERIMIENTOS: el visto del metrado se quedaría sin nadie.';
  end if;
end $$;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'requerimientos.autorizar_metrado' from public.roles r where r.codigo = 'REQUERIMIENTOS'
on conflict do nothing;

-- Diseño consulta: su fila pasa de autorizar a consultar, con el mismo permiso
-- de solo lectura que ya tiene Gerencia. Se cambia la fila, no se borra: una
-- segunda corrida no encuentra nada que cambiar.
update public.roles_permisos rp
   set permiso_codigo = 'requerimientos.ver_metrado'
  from public.roles r
 where r.id = rp.rol_id
   and r.codigo in ('DISENO', 'DISENO_LIDER')
   and rp.permiso_codigo = 'requerimientos.autorizar_metrado'
   and not exists (select 1 from public.roles_permisos x
                    where x.rol_id = rp.rol_id and x.permiso_codigo = 'requerimientos.ver_metrado');

-- Y en una base donde Diseño no tuviera ninguna de las dos, la consulta se asegura.
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'requerimientos.ver_metrado' from public.roles r where r.codigo in ('DISENO', 'DISENO_LIDER')
on conflict do nothing;

-- Un permiso sin puesto es una puerta tapiada: si el visto se quedó sin nadie, se detiene.
do $$
begin
  if not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                  where r.codigo = 'REQUERIMIENTOS' and rp.permiso_codigo = 'requerimientos.autorizar_metrado') then
    raise exception 'El puesto Requerimientos no quedó con el permiso de autorizar lo que se pasa del metrado.';
  end if;
  if exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
              where r.codigo in ('DISENO', 'DISENO_LIDER') and rp.permiso_codigo = 'requerimientos.autorizar_metrado') then
    raise exception 'Diseño sigue con el permiso de autorizar lo que se pasa del metrado (tenía también el de consulta): revisar roles_permisos a mano.';
  end if;
end $$;

update public.permisos
   set descripcion = 'Consultar, sin autorizar, los insumos de un requerimiento que esperan el visto de Requerimientos por pasarse del metrado'
 where codigo = 'requerimientos.ver_metrado'
   and descripcion is distinct from 'Consultar, sin autorizar, los insumos de un requerimiento que esperan el visto de Requerimientos por pasarse del metrado';

comment on table public.requerimiento_sustentos is
  'Por qué un insumo de un RQ de unidad se pasa del metrado de Diseño, y si se autorizó (el visto lo da quien tiene requerimientos.autorizar_metrado: Requerimientos desde el 2026-12-03; antes, Diseño). No se borra: un sustento rechazado queda y el siguiente va aparte.';

comment on function public.seguimiento_de_insumos(uuid[]) is
  'Lo que el supervisor no lee de cada insumo de sus RQ: el visto de Requerimientos si se pasa del metrado, la fecha en que se espera su compra (la corregida por Logística si la corrigió, 20261126946000; solo la fecha: ni proveedor ni precio) y quién lo recibió del almacén y cuándo. Solo los RQ del área de quien llama (requerimientos.area) y los de tipo ADMINISTRACION para quien tiene requerimientos.administracion.';

-- ── 2. Los avisos y los rechazos dicen quién autoriza ────────────────────────
-- Cada función va con su cuerpo de siempre; cambia el texto que nombraba a
-- Diseño como quien da el visto, y lo que dice la cabecera: la guarda de
-- `sustentar_insumos` y los dos avisos que mentían.

CREATE OR REPLACE FUNCTION public.autorizar_insumos(p_requerimiento uuid, p_items smallint[], p_autoriza boolean, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq      public.requerimientos%rowtype;
  v_item    smallint;
  v_m       record;
  v_nota    text := nullif(btrim(coalesce(p_nota, '')), '');
  v_items   text := '';
  v_n       integer := 0;
begin
  perform public.exigir_permiso('requerimientos.autorizar_metrado');
  select * into v_rq from public.requerimientos where id = p_requerimiento for update;
  if not found then
    raise exception 'El requerimiento no existe.';
  end if;
  if v_rq.estado in ('ANULADO', 'ENTREGADO') then
    raise exception 'El requerimiento % ya está %: no espera tu visto.', v_rq.numero,
      case v_rq.estado when 'ANULADO' then 'anulado' else 'entregado' end using errcode = 'check_violation';
  end if;
  if p_autoriza is null or p_items is null or cardinality(p_items) = 0 then
    raise exception 'Elige qué insumos autorizas o no.' using errcode = 'check_violation';
  end if;
  if v_nota is not null and char_length(v_nota) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  if not p_autoriza and char_length(coalesce(v_nota, '')) < 10 then
    raise exception 'Cuenta por qué no lo autorizas, en al menos 10 caracteres: quien pidió tiene que saber qué corregir.'
      using errcode = 'check_violation';
  end if;

  foreach v_item in array (select array_agg(distinct x order by x) from unnest(p_items) x) loop
    select * into v_m from public.metrado_por_linea(array[p_requerimiento]) m where m.item = v_item;
    if not found then
      raise exception 'El requerimiento % no tiene el insumo %.', v_rq.numero, v_item using errcode = 'check_violation';
    end if;
    if v_m.estado <> 'POR_AUTORIZAR' then
      raise exception 'El insumo % ya no espera tu visto%. Recarga la pantalla.', v_item,
        case v_m.estado when 'EN_METRADO' then ': ya entra en el metrado'
                        when 'AUTORIZADO' then ': ya está autorizado'
                        when 'RECHAZADO' then ': ya dijiste que no'
                        when 'SIN_SUSTENTO' then ': cambió y espera el sustento de quien pidió'
                        else '' end
        using errcode = 'check_violation';
    end if;
    update public.requerimiento_sustentos
       set decision = case when p_autoriza then 'AUTORIZADO' else 'RECHAZADO' end,
           nota_decision = v_nota, decidido_por = public.usuario_actual(), decidido_en = now()
     where id = v_m.sustento_id and decision is null;
    if not found then
      raise exception 'El insumo % ya no espera tu visto. Recarga la pantalla.', v_item using errcode = 'check_violation';
    end if;
    v_n := v_n + 1;
    v_items := v_items || case when v_items = '' then '' else ', ' end || v_item;
  end loop;

  perform public.fn_rq_avisar(v_rq,
    case when p_autoriza then 'Autorizado: ' else 'No autorizado: ' end || v_rq.numero,
    case when v_n = 1 then 'Requerimientos ' || case when p_autoriza then 'autorizó' else 'no autorizó' end || ' el insumo ' || v_items
         else 'Requerimientos ' || case when p_autoriza then 'autorizó' else 'no autorizó' end || ' los insumos ' || v_items end
      || case when v_n = 1 then ' que se pasaba del metrado.' else ' que se pasaban del metrado.' end
      || case when p_autoriza then '' else ' Corrige la cantidad o el material con su justificante, o anula el requerimiento.' end
      || coalesce(' Nota: ' || v_nota, ''),
    'EMISOR');

  if p_autoriza and v_rq.estado = 'POR_ATENDER'
     and not exists (select 1 from public.metrado_por_linea(array[p_requerimiento]) m
                      where m.estado not in ('NO_APLICA', 'EN_METRADO', 'AUTORIZADO')) then
    perform public.fn_rq_avisar(v_rq, 'Ya puedes revisar: ' || v_rq.numero,
      'Requerimientos autorizó lo que se pasaba del metrado. Revisa el stock del requerimiento.', 'ALMACEN');
  end if;
  return p_requerimiento;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_requerimiento_sustento_guardia()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un sustento no se borra: queda como evidencia de lo que se pidió.' using errcode = 'check_violation';
  end if;
  if old.decision is not null then
    raise exception 'Este sustento ya tiene su visto: queda como está.' using errcode = 'check_violation';
  end if;
  if new.requerimiento_linea_id is distinct from old.requerimiento_linea_id then
    raise exception 'El sustento es de su insumo: no se pasa a otro.' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_rq_linea_metrado_al_comprar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_estado text; v_numero text;
begin
  if new.orden_compra_id is not null and new.orden_compra_id is distinct from old.orden_compra_id then
    select m.estado into v_estado from public.metrado_por_linea(array[new.requerimiento_id]) m where m.linea_id = new.id;
    if v_estado in ('SIN_SUSTENTO', 'POR_AUTORIZAR', 'RECHAZADO') then
      select numero into v_numero from public.requerimientos where id = new.requerimiento_id;
      raise exception 'El insumo % del requerimiento % pide más de lo que dice el metrado de Diseño y Requerimientos todavía no lo autoriza: no va en la orden de compra.',
        new.item, v_numero using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_rq_metrado_al_revisar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_items text;
begin
  if new.con_metrado is distinct from old.con_metrado then
    raise exception 'Si el requerimiento % va con el metrado de Diseño no cambia.', old.numero using errcode = 'check_violation';
  end if;
  -- El RQ que pasa a otro código va al final de ese código (`metrado_por_linea`).
  if public.normalizar_codigo_interno(new.codigo_interno) is distinct from public.normalizar_codigo_interno(old.codigo_interno) then
    new.codigo_desde := clock_timestamp();
  else
    new.codigo_desde := old.codigo_desde;
  end if;
  if old.estado = 'POR_ATENDER' and new.estado in ('SIN_STOCK', 'LISTO_EN_ALMACEN') then
    v_items := public.insumos_fuera_de_metrado(new.id);
    if v_items is not null then
      raise exception 'En el requerimiento %, % del metrado y espera el visto de Requerimientos: lo revisas cuando Requerimientos lo autorice o Diseño amplíe el metrado.',
        old.numero, v_items using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_salida_es_lo_que_pidio_el_rq()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_linea   public.requerimiento_lineas%rowtype;
  v_rq      public.requerimientos%rowtype;
  v_estado  text;
  v_almacen text;
begin
  if new.tipo is distinct from 'SALIDA' then
    return new;
  end if;

  if new.requerimiento_linea_id is null then
    v_almacen := public.almacen_de_material(new.material_id);
    if v_almacen in ('MATERIA_PRIMA', 'ACCESORIOS')
       and coalesce(current_setting('metalwork.desde_planilla', true), '') <> 'si' then
      raise exception '%: elige el RQ en la salida. Si nadie lo pidió, el área lo pide por requerimiento.',
        case v_almacen when 'MATERIA_PRIMA' then 'La materia prima sale solo con el requerimiento que la pide'
                       else 'Un accesorio sale solo con el requerimiento que lo pide' end
        using errcode = 'check_violation';
    end if;
    return new;
  end if;

  select * into v_linea from public.requerimiento_lineas where id = new.requerimiento_linea_id;
  if not found then
    return new;
  end if;
  select * into v_rq from public.requerimientos where id = v_linea.requerimiento_id;

  -- El insumo sin material (de antes de que Almacén lo asociara al revisar) se
  -- sigue atendiendo con uno de su almacén, como dice `registrar_salida_material`.
  if v_linea.material_id is not null and new.material_id is distinct from v_linea.material_id
     and not exists (select 1 from public.orden_compra_material_detalles d
                      where d.id = v_linea.orden_compra_detalle_id and d.material_id = new.material_id)
     and not exists (select 1 from public.movimientos_materiales i
                      where i.orden_compra_detalle_id = v_linea.orden_compra_detalle_id
                        and v_linea.orden_compra_detalle_id is not null
                        and i.tipo = 'INGRESO' and i.material_id = new.material_id) then
    raise exception 'El requerimiento % pide «%» en el insumo %: sale ese material o el que se compró para él. Si hace falta otro, quien lo pidió lo pide en otro requerimiento.',
      v_rq.numero, v_linea.descripcion, v_linea.item using errcode = 'check_violation';
  end if;

  -- Un RQ de PLANTA (u otro código) no lleva materia prima ni accesorios a una
  -- unidad con metrado: ese pedido no pasó por el metrado de esa unidad.
  v_almacen := public.almacen_de_material(new.material_id);
  if v_almacen in ('MATERIA_PRIMA', 'ACCESORIOS')
     and new.codigo_interno is not null
     and public.normalizar_codigo_interno(new.codigo_interno) is distinct from public.normalizar_codigo_interno(v_rq.codigo_interno)
     and not public.codigo_sin_metrado(new.codigo_interno)
     and exists (select 1 from public.codigo_materiales c
                  where c.codigo_interno = public.normalizar_codigo_interno(new.codigo_interno) and c.quitado_en is null) then
    raise exception 'El requerimiento % es para %: no sale hacia %, que tiene su metrado de Diseño. El área lo pide en un requerimiento con el código %.',
      v_rq.numero, v_rq.codigo_interno, new.codigo_interno, new.codigo_interno using errcode = 'check_violation';
  end if;

  select m.estado into v_estado from public.metrado_por_linea(array[v_linea.requerimiento_id]) m where m.linea_id = v_linea.id;
  if v_estado in ('SIN_SUSTENTO', 'POR_AUTORIZAR', 'RECHAZADO') then
    raise exception 'El insumo % del requerimiento % pide más de lo que dice el metrado de Diseño y Requerimientos todavía no lo autoriza: no sale hasta que lo autorice.',
      v_linea.item, v_rq.numero using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sustentar_insumos(p_requerimiento uuid, p_lineas jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq      public.requerimientos%rowtype;
  v_x       record;
  v_m       record;
  v_linea   public.requerimiento_lineas%rowtype;
  v_items   text := '';
  v_n       integer := 0;
begin
  select * into v_rq from public.requerimientos where id = p_requerimiento for update;
  if not found then
    raise exception 'El requerimiento no existe.';
  end if;
  -- Una corrección del código entró mientras este envío esperaba el bloqueo:
  -- lo escrito era para el código de antes. Se dice, en vez de dejarlo «sin
  -- sustento» con la pantalla diciendo «enviado».
  if v_rq.codigo_desde > now() then
    raise exception 'El código del requerimiento % cambió mientras enviabas el sustento: recarga la pantalla y revisa el metrado de %.',
      v_rq.numero, public.normalizar_codigo_interno(v_rq.codigo_interno) using errcode = 'check_violation';
  end if;
  perform public.rq_exigir_del_area(v_rq.tipo, 'CORREGIR', v_rq.area_id, v_rq.creado_por);
  -- El colaborador de Diseño pide con `requerimientos.emitir`, pero corrige, anula
  -- y sustenta solo los RQ que registró él (migración 20261106100000).
  if public.mi_rol() = 'DISENO_COLABORADOR' and v_rq.creado_por is distinct from public.usuario_actual() then
    raise exception 'Ese requerimiento lo registró otra persona: tú sustentas solo los tuyos.' using errcode = 'insufficient_privilege';
  end if;
  -- Quien da el visto no escribe el sustento del pedido de un área (el que pasó,
  -- o espera pasar, por la validación de Requerimientos: 20261201100000): lo
  -- escribe quien lo pidió, y él lo autoriza o no. Si no, el mismo puesto
  -- explicaría lo que pidió otro y se lo autorizaría (migración 20261203400000).
  -- Los que registra su propio puesto sí los sustenta. El administrador no cambia.
  if not public.es_admin() and public.tiene_permiso('requerimientos.autorizar_metrado')
     and v_rq.creado_por is distinct from public.usuario_actual()
     and (v_rq.estado = 'PEDIDO' or v_rq.validado_en is not null) then
    raise exception 'El sustento del requerimiento % lo escribe quien lo pidió: a ti te toca autorizarlo o no.', v_rq.numero
      using errcode = 'insufficient_privilege';
  end if;
  if v_rq.estado in ('ANULADO', 'ENTREGADO') then
    raise exception 'El requerimiento % ya está %: no se sustenta.', v_rq.numero,
      case v_rq.estado when 'ANULADO' then 'anulado' else 'entregado' end using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) not between 1 and 100 then
    raise exception 'Escribe el sustento de cada insumo que se pasa del metrado.' using errcode = 'check_violation';
  end if;
  if (select count(distinct x.item) from jsonb_to_recordset(p_lineas) x(item smallint)) <> jsonb_array_length(p_lineas) then
    raise exception 'Escribe un solo sustento por insumo.' using errcode = 'check_violation';
  end if;

  for v_x in select * from jsonb_to_recordset(p_lineas) x(item smallint, sustento text) order by x.item loop
    if v_x.item is null or char_length(btrim(coalesce(v_x.sustento, ''))) not between 10 and 500 then
      raise exception 'Cuenta en cada insumo por qué hace falta más de lo que dice el metrado, de 10 a 500 caracteres.'
        using errcode = 'check_violation';
    end if;
    select * into v_linea from public.requerimiento_lineas
     where requerimiento_id = p_requerimiento and item = v_x.item for update;
    if not found then
      raise exception 'El requerimiento % no tiene el insumo %.', v_rq.numero, v_x.item using errcode = 'check_violation';
    end if;
    select * into v_m from public.metrado_por_linea(array[p_requerimiento]) m where m.linea_id = v_linea.id;
    if v_m.estado in ('NO_APLICA', 'EN_METRADO', 'REVISADO') then
      raise exception 'El insumo % entra en el metrado de Diseño: no necesita sustento. Recarga la pantalla.', v_x.item
        using errcode = 'check_violation';
    end if;
    if v_m.estado = 'AUTORIZADO' then
      raise exception 'El insumo % ya está autorizado: no hace falta sustentarlo otra vez.', v_x.item
        using errcode = 'check_violation';
    end if;
    -- El que ya espera el visto (POR_AUTORIZAR: ni su cantidad, ni su material,
    -- ni el código del RQ cambiaron) con el mismo texto no cambió: «Corregir el
    -- sustento» reenvía todos los insumos, y ponerle la hora de hoy volvía a
    -- cero sus días en espera. Se deja como está, con lo que decía el metrado
    -- cuando se sustentó, y sin aviso.
    if v_m.estado = 'POR_AUTORIZAR' and exists (
         select 1 from public.requerimiento_sustentos
          where requerimiento_linea_id = v_linea.id and decision is null
            and sustento = btrim(v_x.sustento)
            and material_id is not distinct from v_linea.material_id and cantidad = v_linea.cantidad) then
      continue;
    end if;
    update public.requerimiento_sustentos
       set sustento = btrim(v_x.sustento), material_id = v_linea.material_id, cantidad = v_linea.cantidad,
           exceso = v_m.exceso, metrado = v_m.metrado,
           sustentado_por = public.usuario_actual(), sustentado_en = now()
     where requerimiento_linea_id = v_linea.id and decision is null;
    if not found then
      insert into public.requerimiento_sustentos
        (requerimiento_linea_id, material_id, cantidad, exceso, metrado, sustento)
      values (v_linea.id, v_linea.material_id, v_linea.cantidad, v_m.exceso, v_m.metrado, btrim(v_x.sustento));
    end if;
    v_n := v_n + 1;
    v_items := v_items || case when v_items = '' then '' else ', ' end || v_x.item;
  end loop;

  -- Nada cambió: no hay nada nuevo que avisarle a quien autoriza.
  if v_n = 0 then
    return p_requerimiento;
  end if;

  -- A quien autoriza, salvo a quien lo escribió.
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id, 'Por autorizar: ' || v_rq.numero,
         case when v_n = 1 then 'El insumo ' || v_items else 'Los insumos ' || v_items end
           || ' de ' || public.normalizar_codigo_interno(v_rq.codigo_interno)
           || case when v_n = 1 then ' se pasa' else ' se pasan' end
           || ' del metrado. Quien pidió escribió por qué: revísalo y autorízalo o no.',
         '/requerimientos/metrado', 'requerimientos', v_rq.id
    from public.usuarios u
    join public.roles r on r.id = u.rol_id
   where u.activo and u.id is distinct from public.usuario_actual()
     and exists (select 1 from public.roles_permisos rp
                  where rp.rol_id = r.id and rp.permiso_codigo = 'requerimientos.autorizar_metrado');
  return p_requerimiento;
end;
$function$;

CREATE OR REPLACE FUNCTION public.recorrido_de_requerimientos(p_ids uuid[])
 RETURNS TABLE(documento uuid, orden integer, paso text, situacion text, puesto text, en timestamp with time zone, dias integer, espera text, detalle text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not public.puede_ver_requerimientos() then
    raise exception 'No tienes permiso para ver los requerimientos.' using errcode = 'insufficient_privilege';
  end if;
  -- Quien lee solo los RQ de su área recibe solo los de su área (20261126996500).
  p_ids := public.rq_que_leo(p_ids);
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Pide el recorrido de hasta 500 requerimientos a la vez.' using errcode = 'check_violation';
  end if;

  return query
  with rq as (
    select r.id, r.tipo, r.estado, r.creado_por, r.creado_en, r.codigo_desde,
           r.revision_stock_por, r.revision_stock_en, r.en_atencion_por, r.en_atencion_en,
           r.listo_en_almacen_por, r.listo_en_almacen_en, r.entregado_por, r.entregado_en,
           r.faltante_al_entregar, r.anulado_por, r.anulado_en, r.validado_por, r.validado_en,
           r.estado not in ('ENTREGADO', 'ANULADO') as abierto,
           a.nombre as area
      from public.requerimientos r
      left join public.areas a on a.id = r.area_id
     where r.id = any(p_ids)
  ),
  -- Cada vez que quien pidió sustentó lo que se pasa del metrado, y cada visto de quien autoriza (Requerimientos desde el 2026-12-03; antes, Diseño).
  sustentos as (
    select l.requerimiento_id as rq, l.item, s.sustentado_por, s.sustentado_en, s.decidido_por, s.decidido_en, s.decision
      from public.requerimiento_sustentos s
      join public.requerimiento_lineas l on l.id = s.requerimiento_linea_id
     where l.requerimiento_id = any(p_ids)
  ),
  -- Lo que hoy frena el RQ por el metrado: falta el sustento, o espera el visto de Requerimientos.
  -- Y desde cuándo, insumo por insumo: lo que le pasa a uno no les cambia los
  -- días a los demás (20261126160000). El que falta sustentar espera desde lo
  -- último que se lo pidió a él: el registro, el código del RQ, su cantidad
  -- corregida o el último visto sobre él. Si su último sustento quedó
  -- sin visto porque la cantidad bajó y se sigue pasando, desde ese sustento: la
  -- hora de la baja no se guarda, así que es lo más cerca que se sabe. El que
  -- tiene quien autoriza, desde que se sustentó. El RQ, desde el que más espera.
  freno as (
    select m.requerimiento_id as rq,
           bool_or(m.estado in ('SIN_SUSTENTO', 'RECHAZADO')) as falta_sustento,
           bool_or(m.estado = 'POR_AUTORIZAR') as espera_diseno,
           min(greatest(r.creado_en, r.codigo_desde, l.cantidad_desde, s.sustentado_en, s.decidido_en))
             filter (where m.estado in ('SIN_SUSTENTO', 'RECHAZADO')) as sustento_desde,
           min(s.sustentado_en) filter (where m.estado = 'POR_AUTORIZAR') as diseno_desde
      from public.metrado_por_linea(p_ids) m
      join public.requerimiento_lineas l on l.id = m.linea_id
      join public.requerimientos r on r.id = m.requerimiento_id
      left join public.requerimiento_sustentos s on s.id = m.sustento_id
     group by m.requerimiento_id
  ),
  -- Lo que a cada insumo le falta llegar al almacén, con la misma cuenta que
  -- hace la tarjeta del RQ (`partesDelInsumo`): lo pedido menos lo que ya está
  -- en almacén o ya se entregó. Si a ninguno le falta, el RQ ya no lo tiene quien
  -- compra aunque su orden de compra siga abierta: lo tiene Almacén.
  insumos as (
    select a.requerimiento_id as rq, l.item, l.orden_compra_id,
           x ->> 'etapa' as etapa,
           (x ->> 'porcentaje')::integer as porcentaje,
           nullif(x ->> 'desde', '')::timestamptz as desde,
           greatest(
             greatest(l.cantidad, 0)
             - greatest(
                 case
                   when e.llegado is not null then
                     least(least(greatest(coalesce(l.cantidad_en_stock, 0), 0), greatest(l.cantidad, 0)) + greatest(e.llegado, 0), greatest(l.cantidad, 0))
                   when x ->> 'etapa' in ('EN_KARDEX', 'EN_STOCK', 'LISTO_EN_ALMACEN', 'ENTREGADO') then greatest(l.cantidad, 0)
                   else least(greatest(coalesce(l.cantidad_en_stock, 0), 0), greatest(l.cantidad, 0))
                 end,
                 least(greatest(coalesce(e.entregado, 0), 0), greatest(l.cantidad, 0))),
             0) as por_llegar
      from public.avance_de_requerimientos(p_ids) a
      cross join lateral jsonb_array_elements(a.lineas) x
      join public.requerimiento_lineas l on l.requerimiento_id = a.requerimiento_id and l.item = (x ->> 'item')::integer
      left join public.entregado_de_requerimientos(p_ids) e on e.requerimiento_id = a.requerimiento_id and e.item = l.item
  ),
  -- De los insumos que todavía no llegan, el más atrasado y su orden de compra, si ya va en una.
  atrasado as (
    -- La OC aprobada que Logística todavía no programó con el conductor es de
    -- Logística (`POR_PROGRAMAR`): el conductor no la ve en sus recojos hasta
    -- que está en su lista, con posición, en `programacion_recojo`. La que
    -- Logística sacó de la lista (`quitar_recojo_de_la_lista` deja la fila sin
    -- posición) vuelve a ser de Logística. Con varias OC en el mismo punto, la
    -- que falta programar va primero: mientras quede una, el RQ es de Logística
    -- aunque el conductor ya tenga otra. Igual lo observado antes que lo que
    -- Almacén tiene por validar.
    select distinct on (i.rq) i.rq,
           case when i.etapa = 'PENDIENTE_RECOJO' and pr.programado_en is null then 'POR_PROGRAMAR' else i.etapa end as etapa,
           case when c.id is not null then public.nombre_de_oc(c.numero, c.referencia) end as oc,
           case i.etapa
             when 'POR_COMPRAR' then case c.aprobacion when 'RECHAZADA' then c.rechazado_en when 'ANULADA' then c.anulada_en end
             when 'OC_POR_APROBAR' then coalesce(c.aprobacion_pedida_en, c.creado_en)
             when 'PENDIENTE_RECOJO' then coalesce(pr.programado_en, c.recojo_pedido_en, c.aprobado_en, c.creado_en)
             when 'EN_RECOJO' then c.en_recojo_en
             when 'RECOGIDO' then c.recogido_en
             when 'EN_STOCK' then null
             -- Lo observado lo tiene quien compra desde que Almacén lo observó, no desde que se dejó.
             when 'OBSERVADO' then coalesce(
               (select max(ip.validado_en) from public.ingresos_pendientes_almacen ip
                 where ip.orden_compra_id = c.id and ip.estado = 'OBSERVADO'),
               c.dejado_en, c.entregado_almacen_en)
             else coalesce(c.dejado_en, c.entregado_almacen_en)
           end as desde
      from insumos i
      left join public.ordenes_compra_materiales c on c.id = i.orden_compra_id
      left join lateral (select max(p.programado_en) as programado_en from public.programacion_recojo p
                          where p.orden_compra_id = c.id and p.posicion is not null) pr on true
     where i.por_llegar > 0
     order by i.rq, i.porcentaje,
              (i.etapa = 'PENDIENTE_RECOJO' and pr.programado_en is not null),
              -- Al mismo punto (80 %), lo observado antes que lo que Almacén tiene por validar, como la tarjeta.
              (i.etapa is distinct from 'OBSERVADO'),
              i.item
  ),
  -- El RQ en compra al que ya no le falta llegar nada, y desde cuándo: lo último que se supo de sus insumos.
  llego as (
    select i.rq, max(i.desde) as desde
      from insumos i
     group by i.rq
    having bool_and(i.por_llegar = 0)
  ),
  -- El único paso sin columna: el RQ listo en almacén que volvió a compra porque
  -- Almacén devolvió parte al proveedor (`reabrir_rq_por_lo_devuelto` borra la
  -- firma de «listo»). La bitácora guarda cuándo, desde qué cuenta, y la firma
  -- del «listo» que se borró.
  vueltas as (
    select b.registro_id as rq, b.usuario_id, b.creado_en,
           nullif(b.datos_antes ->> 'listo_en_almacen_por', '')::uuid as listo_por,
           nullif(b.datos_antes ->> 'listo_en_almacen_en', '')::timestamptz as listo_en
      from public.audit_log b
     where b.tabla = 'requerimientos' and b.registro_id = any(p_ids) and b.accion = 'UPDATE'
       and b.datos_antes ->> 'estado' = 'LISTO_EN_ALMACEN'
       and b.datos_despues ->> 'estado' = 'EN_ATENCION'
  ),
  -- Lo que a cada RQ listo le falta sacar del kardex, con la cuenta de la
  -- bandeja (`v_rq_lineas_para_salida`), y su última salida (20261126170000).
  salidas as (
    select v.requerimiento_id as rq,
           bool_or(v.pendiente > 0) as falta_sacar,
           (select max(m.registrado_en)
              from public.movimientos_materiales m
              join public.requerimiento_lineas l on l.id = m.requerimiento_linea_id
             where l.requerimiento_id = v.requerimiento_id and m.tipo = 'SALIDA') as ultima_salida
      from public.v_rq_lineas_para_salida v
     where v.requerimiento_id = any(p_ids) and v.estado = 'LISTO_EN_ALMACEN'
     group by v.requerimiento_id
  ),
  -- Quién lo tiene ahora, qué se espera de él y desde cuándo.
  ahora as (
    select q.id as rq,
           case
             when q.estado = 'PEDIDO' then 'VALIDACION'
             when coalesce(f.falta_sustento, false) then 'SUSTENTO'
             when coalesce(f.espera_diseno, false) then 'VISTO_DISENO'
             when q.estado = 'POR_ATENDER' then 'REVISION_STOCK'
             when q.estado = 'SIN_STOCK' and g.rq is null then 'COMPRA'
             when q.estado in ('SIN_STOCK', 'EN_ATENCION') then 'LISTO'
             else 'ENTREGA'
           end as paso,
           case
             when q.estado = 'PEDIDO' then 'Requerimientos'
             when coalesce(f.falta_sustento, false) then coalesce(public.puesto_de(q.creado_por), 'Quien lo pidió')
             when coalesce(f.espera_diseno, false) then 'Requerimientos'
             when q.estado = 'POR_ATENDER' then 'Almacén'
             -- Ya salió todo del kardex: falta que Almacén lo marque entregado.
             when q.estado = 'LISTO_EN_ALMACEN' and not coalesce(x.falta_sacar, true) then 'Almacén'
             when q.estado = 'LISTO_EN_ALMACEN' then coalesce(q.area, 'El área que lo pidió')
             when g.rq is not null then 'Almacén'
             -- La compra entró y no alcanzó: el resto no va en ninguna orden y lo pide de nuevo quien hizo el RQ.
             when t.etapa in ('EN_KARDEX', 'EN_STOCK') then coalesce(public.puesto_de(q.creado_por), 'Quien lo pidió')
             when t.etapa = 'OC_POR_APROBAR' then 'Gerencia'
             -- Programar el recojo es solo de Logística (compras.programar_recojo), también el de un RQA.
             when t.etapa = 'POR_PROGRAMAR' then 'Logística'
             when t.etapa in ('PENDIENTE_RECOJO', 'EN_RECOJO', 'RECOGIDO') then 'Conductor de Logística'
             when t.etapa = 'POR_VALIDAR' then 'Almacén'
             -- Lo observado (no llegó completo) lo trae quien compra, como dice la tarjeta.
             when q.tipo = 'ADMINISTRACION' then 'Administración'
             else 'Logística'
           end as puesto,
           case
             when q.estado = 'PEDIDO' then 'VALIDACION'
             when coalesce(f.falta_sustento, false) then 'SUSTENTO'
             when coalesce(f.espera_diseno, false) then 'VISTO_DISENO'
             when q.estado = 'POR_ATENDER' then 'REVISION_STOCK'
             when q.estado = 'LISTO_EN_ALMACEN' and not coalesce(x.falta_sacar, true) then 'POR_ENTREGAR'
             when q.estado = 'LISTO_EN_ALMACEN' then 'RECOJO_DEL_AREA'
             when g.rq is not null then 'YA_LLEGO_TODO'
             when t.etapa in ('EN_KARDEX', 'EN_STOCK') then 'COMPRA_CORTA'
             else coalesce(t.etapa, 'POR_COMPRAR')
           end as espera,
           case
             -- El pedido, desde que se registró: Requerimientos lo tiene desde entonces.
             when q.estado = 'PEDIDO' then q.creado_en
             -- Desde el insumo que más espera, contado en `freno`.
             when coalesce(f.falta_sustento, false) then coalesce(f.sustento_desde, q.creado_en)
             when coalesce(f.espera_diseno, false) then coalesce(f.diseno_desde, q.creado_en)
             -- Almacén lo tiene desde el registro o desde el último visto del metrado. Si
             -- lo soltó otra cosa (una cantidad corregida, el metrado ampliado), cuenta
             -- desde antes: el metrado no guarda la hora de su cambio.
             when q.estado = 'POR_ATENDER' then
               greatest(q.creado_en, q.validado_en, (select max(s.decidido_en) from sustentos s where s.rq = q.id))
             when q.estado = 'LISTO_EN_ALMACEN' and not coalesce(x.falta_sacar, true) then
               greatest(q.listo_en_almacen_en, x.ultima_salida)
             when q.estado = 'LISTO_EN_ALMACEN' then q.listo_en_almacen_en
             else coalesce(t.desde, g.desde,
                           (select max(v.creado_en) from vueltas v where v.rq = q.id),
                           case when q.estado = 'EN_ATENCION' then q.en_atencion_en end,
                           q.revision_stock_en, q.creado_en)
           end as desde,
           case when q.estado in ('SIN_STOCK', 'EN_ATENCION') and not coalesce(f.falta_sustento, false)
                     and not coalesce(f.espera_diseno, false) then t.oc end as detalle
      from rq q
      left join freno f on f.rq = q.id
      left join atrasado t on t.rq = q.id
      left join llego g on g.rq = q.id and q.estado in ('SIN_STOCK', 'EN_ATENCION')
      left join salidas x on x.rq = q.id
     where q.abierto
  ),
  pasos as (
    -- 10 · Registro
    select q.id as rq, 10 as canon, 'REGISTRO' as paso, 'HECHO' as situacion, q.creado_por as quien, null::text as puesto_fijo,
           q.creado_en as en, null::text as espera, q.area as detalle
      from rq q
    union all
    -- 20 · Cada sustento de lo que se pasa del metrado, con los insumos que
    -- sustentó en ese momento (detalle: «1,2»). Lo de un mismo minuto es un envío.
    select s.rq, 20, 'SUSTENTO', 'HECHO', s.sustentado_por, null, min(s.sustentado_en), null,
           string_agg(distinct s.item::text, ',')
      from sustentos s
     group by s.rq, s.sustentado_por, date_trunc('minute', s.sustentado_en)
    union all
    -- 30 · Cada visto del metrado, autorizado o no, con sus insumos (detalle:
    -- «AUTORIZADO:1,2»): dos vistos del mismo minuto sobre insumos distintos no
    -- se leen como si el RQ se hubiera autorizado y rechazado a la vez.
    select s.rq, 30, 'VISTO_DISENO', 'HECHO', s.decidido_por, null, min(s.decidido_en), null,
           s.decision || ':' || string_agg(distinct s.item::text, ',')
      from sustentos s
     where s.decidido_en is not null
     group by s.rq, s.decidido_por, s.decision, date_trunc('minute', s.decidido_en)
    union all
    -- 15 · Requerimientos validó el pedido del área (20261201100000)
    select q.id, 15, 'VALIDACION', 'HECHO', q.validado_por, null, q.validado_en, null, null
      from rq q where q.validado_en is not null
    union all
    -- 40 · Almacén revisó el stock
    select q.id, 40, 'REVISION_STOCK', 'HECHO', q.revision_stock_por, null, q.revision_stock_en, null, null
      from rq q where q.revision_stock_en is not null
    union all
    -- 50 · Quien compra lo tomó
    select q.id, 50, 'COMPRA', 'HECHO', q.en_atencion_por, null, q.en_atencion_en, null, null
      from rq q where q.en_atencion_en is not null
    union all
    -- 55 · Volvió a compra (de la bitácora)
    select v.rq, 55, 'VUELTA_A_COMPRA', 'HECHO', v.usuario_id, null, v.creado_en, null, null
      from vueltas v
    union all
    -- 60 · Listo en almacén; y el de antes de cada vuelta a compra, que la vuelta borró (de la bitácora)
    select q.id, 60, 'LISTO', 'HECHO', q.listo_en_almacen_por, null, q.listo_en_almacen_en, null, null
      from rq q where q.listo_en_almacen_en is not null
    union all
    select v.rq, 60, 'LISTO', 'HECHO', v.listo_por, null, v.listo_en, null, null
      from vueltas v where v.listo_en is not null
    union all
    -- 70 · Entregado al área
    select q.id, 70, 'ENTREGA', 'HECHO', q.entregado_por, null, q.entregado_en, null,
           case when q.faltante_al_entregar is not null then 'CON_FALTANTE' end
      from rq q where q.entregado_en is not null
    union all
    -- 80 · Anulado
    select q.id, 80, 'ANULACION', 'HECHO', q.anulado_por, null, q.anulado_en, null, null
      from rq q where q.estado = 'ANULADO' and q.anulado_en is not null
    union all
    -- Lo que espera ahora
    select h.rq, case h.paso when 'VALIDACION' then 15 when 'SUSTENTO' then 20 when 'VISTO_DISENO' then 30 when 'REVISION_STOCK' then 40
                             when 'COMPRA' then 50 when 'LISTO' then 60 else 70 end,
           h.paso, 'AHORA', null, h.puesto, h.desde, h.espera, h.detalle
      from ahora h
    union all
    -- Lo que todavía no le toca a nadie, en el orden del circuito. La compra no
    -- se anuncia antes de la revisión: no se sabe si hará falta.
    select q.id, p.canon, p.paso, 'PENDIENTE', null, null, null, null, null
      from rq q
      join ahora h on h.rq = q.id
      cross join (values (40, 'REVISION_STOCK'), (60, 'LISTO'), (70, 'ENTREGA')) p(canon, paso)
     where p.canon > (case h.paso when 'VALIDACION' then 15 when 'SUSTENTO' then 20 when 'VISTO_DISENO' then 30 when 'REVISION_STOCK' then 40
                                  when 'COMPRA' then 50 when 'LISTO' then 60 else 70 end)
       and not (p.paso = 'REVISION_STOCK' and q.revision_stock_en is not null)
       and not (p.paso = 'LISTO' and q.listo_en_almacen_en is not null)
  )
  select p.rq,
         (row_number() over (
            partition by p.rq
            order by case p.situacion when 'HECHO' then 0 when 'AHORA' then 1 else 2 end,
                     case when p.situacion = 'HECHO' then p.en end, p.canon))::integer,
         p.paso, p.situacion,
         case when p.situacion = 'HECHO' then public.puesto(u) else p.puesto_fijo end,
         p.en,
         case when p.situacion = 'AHORA' then public.dias_en_espera(p.en) end,
         p.espera, p.detalle
    from pasos p
    left join public.usuarios u on u.id = p.quien;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validar_requerimiento(p_id uuid, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rq    public.requerimientos%rowtype;
  v_nota  text := nullif(btrim(coalesce(p_nota, '')), '');
  v_area  text;
  v_n     integer;
begin
  if not (public.es_admin() or public.tiene_permiso('requerimientos.validar')) then
    raise exception 'No tienes permiso: el pedido de material de un área lo valida Requerimientos.'
      using errcode = 'insufficient_privilege';
  end if;
  if char_length(coalesce(v_nota, '')) > 500 then
    raise exception 'La nota pasa de 500 caracteres.' using errcode = 'check_violation';
  end if;
  select * into v_rq from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'El requerimiento no existe.';
  end if;
  if v_rq.validado_en is not null then
    -- El mismo envío repetido (la respuesta se perdió) devuelve lo de antes.
    if v_rq.validado_por = public.usuario_actual() and v_rq.nota_validacion is not distinct from v_nota then
      return p_id;
    end if;
    if v_rq.validado_por = public.usuario_actual() then
      raise exception 'El pedido % ya quedó validado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.', v_rq.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'El pedido % ya lo validó otra persona de Requerimientos: recarga la pantalla.', v_rq.numero
      using errcode = 'check_violation';
  end if;
  if v_rq.estado = 'ANULADO' then
    raise exception 'El pedido % se anuló: ya no se valida.', v_rq.numero using errcode = 'check_violation';
  end if;
  if v_rq.estado <> 'PEDIDO' then
    raise exception 'El requerimiento % no es un pedido por validar: ya pasó a Almacén.', v_rq.numero
      using errcode = 'check_violation';
  end if;

  update public.requerimientos
     set estado = 'POR_ATENDER', validado_en = now(), validado_por = public.usuario_actual(), nota_validacion = v_nota
   where id = p_id;

  select * into v_rq from public.requerimientos where id = p_id;
  select a.nombre into v_area from public.areas a where a.id = v_rq.area_id;
  select count(*) into v_n from public.requerimiento_lineas l where l.requerimiento_id = p_id;
  perform public.fn_rq_avisar(v_rq, 'Pedido validado: ' || v_rq.numero,
    'Requerimientos validó tu pedido'
      || case when public.insumos_fuera_de_metrado(p_id) is null then ' y ya le llegó a Almacén para revisar el stock.'
              else ': se pasa del metrado de Diseño, así que Almacén lo revisa cuando tenga su sustento y el visto de Requerimientos.' end
      || coalesce(' Nota: ' || v_nota, ''),
    'EMISOR');
  -- Lo que se pasa del metrado espera el visto de quien autoriza: el aviso a Almacén
  -- sale cuando lo autoriza (`autorizar_insumos`).
  if public.insumos_fuera_de_metrado(p_id) is null then
    perform public.fn_rq_avisar(v_rq, 'Requerimiento por revisar: ' || v_rq.numero,
      coalesce(v_area, 'El área') || ' · ' || v_rq.codigo_interno || ' · ' || v_n || case when v_n = 1 then ' insumo' else ' insumos' end
        || '. Requerimientos lo validó: revisa cuánto hay de cada uno.' || coalesce(' Nota: ' || v_nota, ''),
      'ALMACEN');
  end if;
  return p_id;
end $function$;
