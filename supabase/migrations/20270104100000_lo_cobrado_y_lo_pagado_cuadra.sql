-- Lo cobrado y lo pagado cuadra con el documento.
--
-- La supervisión del 2026-12-23 (punto 04) encontró seis caminos por los que una
-- factura, una orden de servicio o una póliza decía una cosa y la plata otra. En
-- producción todavía no había pasado ninguno: no había cobros de venta, pagos de
-- servicio ni pagos de activos registrados.
--
--   1. anular_cobro_factura: la factura cobrada en partes queda «cobrada» por el
--      último cobro, que contó los de antes. Si se anulaba uno de los de antes, la
--      factura seguía cobrada con saldo cero y la base ya no dejaba cobrar lo que
--      faltaba. Ahora se anula primero el que la dejó cobrada, la misma regla que
--      ya tienen los pagos de servicio (20261022165000). La factura se bloquea
--      antes de mirar: sin eso, el cobro que la completa entra en otra pantalla
--      mientras se anula el de antes.
--   2. registrar_pago_servicio: era el único pago sin tope. Un cero de más entraba,
--      salía de la caja y la orden quedaba pagada. Ahora el pago al proveedor no
--      pasa de lo que le toca (el total con IGV menos la detracción), con 1.00 de
--      margen en toda la orden, que es lo que mueve el redondeo de la detracción a
--      soles enteros y el de la factura del proveedor. Pagar menos y darla por pagada sigue
--      valiendo: es un descuento (check 423). La orden afecta en dólares que todavía no
--      tiene su tipo de cambio no se paga ni a cuenta: no se sabe cuánto va a la
--      detracción, y la pantalla ya no lo ofrecía. Y la anulada dice que está anulada, no
--      que le falta la aprobación de Gerencia.
--   3. avanzar_orden_servicio: Logística podía anular una orden con pagos vivos. La
--      orden salía de «Pagos de servicio» y Tesorería se quedaba sin dónde anular
--      el adelanto que el proveedor tenía que devolver.
--   4. corregir_orden_servicio: con la detracción ya depositada, pasar la orden a
--      «no sujeta» o cambiarle el tipo volvía a pedir el total entero para el
--      proveedor. Lo mismo al revés, en la orden que se marcaba afecta cuando el
--      proveedor ya había cobrado el total, entera o a cuenta. En dólares y sin su tipo
--      de cambio se compara por el porcentaje: si lo pagado pasa, espera a ese cambio.
--      fn_os_guardia ya lo decía («Contabilidad puede corregir hasta que se
--      pague»), pero nadie lo hacía cumplir. El código interno y el motivo se
--      siguen corrigiendo.
--   5. activos_anular_pago y activos_registrar_pago: lo mismo que 1 y 2 en el SOAT
--      y el seguro. El tope solo compara si el pago va en la moneda de la prima; en
--      la otra no hay tipo de cambio con qué comparar. Y la póliza que un pago dejó
--      pagada ya no recibe otro, como la factura y la orden de servicio.
--
-- Cada función va entera, como quedó después de todas las migraciones anteriores,
-- con esas líneas de más. `create or replace` conserva los permisos de cada una.
-- Antes de reemplazarlas se mira que cada una sea la que el repositorio conoce
-- (antes o después de este cambio, sin los `\r` de un pegado desde Windows): si
-- alguna se cambió a mano en la base, la migración se detiene en vez de pisarla.
-- `registrar_pago_servicio` tiene dos versiones de antes: la 20270115510000 le
-- corrigió el enlace del aviso (a su orden, no a la lista) y en producción pudo
-- entrar primero. La de aquí ya lleva ese enlace: en cualquier orden queda igual.
do $$
declare
  conocidas constant jsonb := '{
    "anular_cobro_factura(uuid,text)": ["de3fdfcbf9f7176626d4b160148f9f89", "4b0ac5e12d9bc5e41060373976db636c"],
    "registrar_pago_servicio(uuid,uuid,date,numeric,boolean,text,text,text,uuid,numeric,text)": ["6342cf948bb72b51de33b44c1626dc36", "ecf76420f4aada834af910dbb67e0139", "5f110aeb864b4735404ee743551423ad"],
    "avanzar_orden_servicio(uuid,text,text)": ["32c1515e24db4224484aaeadacde7c40", "c5080d2813299ffa6e103e4ddee14e58"],
    "corregir_orden_servicio(uuid,text,text,text)": ["7bd280181b407848e38d896572ea628e", "1e229d4151cd41518699a111a5ff752a"],
    "activos_registrar_pago(uuid,uuid,uuid,uuid,text,date,numeric,text,text,text,text,boolean)": ["408668360fb56f58e5f969c7afc1f35b", "85133ad6e2ed3327d56ac951b86b98ad"],
    "activos_anular_pago(uuid,text)": ["c69832fd289f8b33aecdd330719d5134", "6821d5984d7630eff29cd19fa7c9e40d"]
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
      raise exception 'La función % no es la que conoce el repositorio (se cambió después o a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Anular un cobro de una factura de venta.
CREATE OR REPLACE FUNCTION public.anular_cobro_factura(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cobro public.cobros_factura_venta%rowtype; v_cancela public.cobros_factura_venta%rowtype;
begin
  perform public.exigir_permiso('tesoreria.registrar_cobros');
  if char_length(btrim(coalesce(p_motivo, ''))) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  -- La factura primero, como al registrar un cobro: si Tesorería está cobrando la
  -- misma factura en otra pantalla, se espera y se ve ese cobro.
  perform 1 from public.facturas_venta
   where id = (select x.factura_id from public.cobros_factura_venta x where x.id = p_id) for update;
  select * into v_cobro from public.cobros_factura_venta where id = p_id for update;
  if not found then raise exception 'Ese cobro no existe.' using errcode = 'check_violation'; end if;
  if v_cobro.anulado_en is not null then return p_id; end if;
  -- El cobro que canceló la factura se registró contando este (después de cancelada
  -- ya no entra ningún cobro): sin este, la factura seguiría cobrada aunque se deba.
  select * into v_cancela from public.cobros_factura_venta x
   where x.factura_id = v_cobro.factura_id and x.anulado_en is null and x.cancela and x.id <> p_id
     and not v_cobro.cancela
   order by x.creado_en limit 1;
  if found then
    raise exception 'El cobro de % % del % canceló la factura contando este: anula primero ese y vuelve a registrarlo con lo que de verdad quedó cobrado.',
      case when v_cancela.moneda = 'USD' then 'US$' else 'S/' end, to_char(v_cancela.monto, 'FM999G999G990D00'),
      to_char(v_cancela.fecha, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  perform public.caja_anular_por_pago('COBRO_FACTURA_VENTA', p_id, p_motivo, 'cobro');
  update public.cobros_factura_venta
     set anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  return p_id;
end;
$function$;

-- 2. Pagar una orden de servicio.
CREATE OR REPLACE FUNCTION public.registrar_pago_servicio(p_id uuid, p_orden_servicio uuid, p_fecha_pago date, p_monto numeric, p_cancela boolean, p_operacion text, p_comprobante text, p_ruta text, p_caja uuid, p_monto_cuenta numeric, p_destino text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo      uuid := public.usuario_actual();
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_os      public.ordenes_servicio%rowtype;
  v_saldo   record;
  v_obj     storage.objects%rowtype;
  v_op      text := nullif(btrim(coalesce(p_operacion, '')), '');
  v_comp    text := nullif(upper(btrim(coalesce(p_comprobante, ''))), '');
  v_destino text := coalesce(nullif(btrim(coalesce(p_destino, '')), ''), 'PROVEEDOR');
  v_detr    boolean;
  v_moneda  text;
  v_cancela boolean := coalesce(p_cancela, true);
  v_falta   numeric;
begin
  perform public.exigir_permiso('tesoreria.pagar_servicios');
  if p_id is null then raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation'; end if;
  -- El mismo envío repetido (la respuesta se perdió) se reconoce por su
  -- archivo, por quién lo anotó y por a quién se pagó; otro envío con el mismo
  -- id, no. Es la guarda de la 20261022160000 con el texto de la 20261022195000
  -- (PR #161), que producción ya tiene en la versión de 10 parámetros.
  if exists (select 1 from public.pagos_orden_servicio where id = p_id) then
    if exists (select 1 from public.pagos_orden_servicio
                where id = p_id and archivo_ruta = p_ruta and registrado_por = v_yo and destino = v_destino) then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.' using errcode = 'check_violation';
  end if;
  if v_destino not in ('PROVEEDOR', 'DETRACCION') then
    raise exception 'Elige a quién le pagas: al proveedor o la detracción.' using errcode = 'check_violation';
  end if;
  v_detr := v_destino = 'DETRACCION';
  select * into v_os from public.ordenes_servicio where id = p_orden_servicio for update;
  if not found then raise exception 'Esa orden de servicio no existe.' using errcode = 'check_violation'; end if;
  if v_os.estado = 'ANULADA' then
    raise exception 'La orden de servicio % está anulada: no se paga.', v_os.numero using errcode = 'check_violation';
  end if;
  if v_os.aprobacion <> 'APROBADA' then
    raise exception 'La orden de servicio % no está aprobada por Gerencia: no se paga.', v_os.numero using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.pagos_orden_servicio
              where orden_servicio_id = p_orden_servicio and anulado_en is null and cancela) then
    raise exception 'La orden de servicio % ya está cancelada.', v_os.numero using errcode = 'check_violation';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy or p_fecha_pago < v_hoy - 365 then
    raise exception 'Elige el día del pago: de hoy hacia atrás.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 999999999 or p_monto <> round(p_monto, 2) then
    raise exception 'Escribe lo que se pagó, en dos decimales.' using errcode = 'check_violation';
  end if;
  if v_op is not null and char_length(v_op) > 60 then
    raise exception 'El número de operación pasa de 60 caracteres.' using errcode = 'check_violation';
  end if;
  if v_comp is not null and char_length(v_comp) not between 3 and 30 then
    raise exception 'El número de la factura o recibo del proveedor va de 3 a 30 caracteres.' using errcode = 'check_violation';
  end if;

  -- Afecta, en dólares y sin su cambio: no se sabe cuánto va a la detracción, y el saldo
  -- la cuenta como si fuera del proveedor. Ni a cuenta se paga: la pantalla tampoco lo ofrece.
  if v_os.detraccion_afecta and v_os.total_con_igv_pen is null then
    raise exception 'La % todavía no tiene el tipo de cambio del %, con que se calcula su detracción: no se paga hasta que lo registren Contabilidad o Administración.',
      v_os.numero, to_char(coalesce(v_os.fecha_cambio, public.fecha_de_lima(v_os.creado_en)), 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  select * into v_saldo from public.saldos_de_servicios(array[p_orden_servicio]);
  if v_detr then
    if v_saldo.detraccion <= 0 then
      raise exception 'La orden de servicio % no lleva detracción: el pago va al proveedor.', v_os.numero using errcode = 'check_violation';
    end if;
    if p_monto > v_saldo.saldo_detraccion then
      raise exception 'La detracción de la % es S/ % y falta depositar S/ %: no se deposita más.', v_os.numero,
        to_char(v_saldo.detraccion, 'FM999G999G990D00'), to_char(v_saldo.saldo_detraccion, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
  -- Al proveedor no se le paga más de lo que le toca. El margen es el redondeo de la
  -- detracción a soles enteros y el de la factura del proveedor, y es uno solo para toda
  -- la orden: contra lo que falta, que no baja de cero, cabía otro sol en cada pago.
  elsif v_saldo.pagado_proveedor + p_monto > v_saldo.al_proveedor + 1.00 then
    if v_saldo.saldo_proveedor = 0 then
      raise exception 'Al proveedor ya se le pagó todo lo que le toca por la %: %. Si uno de esos pagos está mal, anúlalo primero.', v_os.numero,
        case when v_os.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_saldo.al_proveedor, 'FM999G999G990D00')
        using errcode = 'check_violation';
    end if;
    raise exception 'Con ese pago la % pasaría de lo que va al proveedor (%): le quedan % por pagar.', v_os.numero,
      case when v_os.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_saldo.al_proveedor, 'FM999G999G990D00'),
      case when v_os.moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_saldo.saldo_proveedor, 'FM999G999G990D00')
      using errcode = 'check_violation';
  end if;
  -- Cancelar con la detracción sin depositar la dejaría sin dónde registrarse.
  v_falta := v_saldo.saldo_detraccion - case when v_detr then p_monto else 0 end;
  if v_cancela and v_falta > 0 then
    raise exception 'Falta depositar S/ % de detracción de la %: regístrala antes de cancelar la orden, o deja este pago a cuenta.',
      to_char(v_falta, 'FM999G999G990D00'), v_os.numero using errcode = 'check_violation';
  end if;

  v_obj := public.archivo_subido_por_mi('pagos-servicio', p_ruta, p_orden_servicio,
                                        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  v_moneda := case when v_detr then 'PEN' else v_os.moneda end;

  insert into public.pagos_orden_servicio (id, orden_servicio_id, fecha_pago, moneda, monto, cancela, operacion,
                                           comprobante_proveedor, archivo_ruta, archivo_mime, archivo_tamano, registrado_por, destino)
  values (p_id, p_orden_servicio, p_fecha_pago, v_moneda, p_monto, v_cancela, v_op, v_comp, p_ruta,
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo, v_destino);

  perform public.caja_mover_por_pago('PAGO_ORDEN_SERVICIO', p_id, 'EGRESO', p_caja, p_fecha_pago, p_monto, v_moneda, p_monto_cuenta,
    case when v_detr then 'Detracción de la ' else 'Pago de la ' end || v_os.numero || ' · ' || v_os.proveedor,
    v_os.codigo_interno, v_op);

  perform public.notificar_a_permiso('compras.crear',
    case when v_cancela then 'Servicio pagado: '
         when v_detr then 'Detracción depositada de un servicio: '
         else 'Pago a cuenta de un servicio: ' end || v_os.numero,
    v_os.proveedor || ' · ' || case when v_moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(p_monto, 'FM999G999G990D00'),
    '/compras/servicios#os-' || v_os.id, 'pagos_orden_servicio', p_id, v_yo);
  return p_id;
end;
$function$;

-- 3. Anular una orden de servicio.
CREATE OR REPLACE FUNCTION public.avanzar_orden_servicio(p_id uuid, p_paso text, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_os public.ordenes_servicio%rowtype; v_pagada boolean;
begin
  perform public.exigir_permiso('compras.crear');
  select * into v_os from public.ordenes_servicio where id = p_id for update;
  if not found then raise exception 'La orden de servicio no existe.'; end if;

  if p_paso = 'EN_EJECUCION' then
    if v_os.estado = 'EN_EJECUCION' then return p_id; end if;
    if v_os.aprobacion <> 'APROBADA' or v_os.estado <> 'EMITIDA' then
      if v_os.estado = 'ANULADA' then
        raise exception 'La orden de servicio % está anulada: ya no se ejecuta.', v_os.numero using errcode = 'check_violation';
      elsif v_os.estado = 'CONFORME' then
        raise exception 'La orden de servicio % ya tiene conformidad: no vuelve a ejecución.', v_os.numero using errcode = 'check_violation';
      elsif v_os.aprobacion = 'RECHAZADA' then
        raise exception 'La orden de servicio % fue rechazada por Gerencia: emite otra si todavía hace falta.', v_os.numero using errcode = 'check_violation';
      end if;
      raise exception 'La orden de servicio % se inicia cuando Gerencia la aprueba.', v_os.numero using errcode = 'check_violation';
    end if;
    update public.ordenes_servicio set estado = 'EN_EJECUCION', iniciado_en = now() where id = p_id;
  elsif p_paso = 'CONFORME' then
    if v_os.estado = 'CONFORME' then return p_id; end if;
    if v_os.aprobacion <> 'APROBADA' or v_os.estado not in ('EMITIDA', 'EN_EJECUCION') then
      raise exception 'La orden de servicio % no está aprobada o ya se cerró.', v_os.numero using errcode = 'check_violation';
    end if;
    if nullif(btrim(p_nota), '') is not null and char_length(btrim(p_nota)) > 500 then
      raise exception 'La observación pasa de 500 caracteres.' using errcode = 'check_violation';
    end if;
    update public.ordenes_servicio
       set estado = 'CONFORME', iniciado_en = coalesce(iniciado_en, now()), conformidad_por = public.usuario_actual(),
           conformidad_en = now(), observacion_conformidad = nullif(btrim(p_nota), '')
     where id = p_id;
  elsif p_paso = 'ANULADA' then
    if v_os.estado = 'ANULADA' then return p_id; end if;
    if v_os.estado = 'CONFORME' then
      raise exception 'La orden de servicio % ya tiene conformidad: no se anula.', v_os.numero using errcode = 'check_violation';
    end if;
    -- Con pagos vivos no se anula: la orden saldría de «Pagos de servicio» y
    -- Tesorería se quedaría sin dónde anular lo que el proveedor tiene que devolver.
    select bool_or(g.cancela) into v_pagada from public.pagos_orden_servicio g where g.orden_servicio_id = p_id and g.anulado_en is null;
    if v_pagada is not null then
      raise exception 'Tesorería ya pagó % la orden de servicio %: cuando el proveedor devuelva el dinero, Tesorería anula sus pagos y después se anula la orden.',
        case when v_pagada then 'toda' else 'una parte de' end, v_os.numero using errcode = 'check_violation';
    end if;
    if char_length(btrim(coalesce(p_nota, ''))) not between 10 and 500 then
      raise exception 'Cuenta por qué se anula, en al menos 10 caracteres.' using errcode = 'check_violation';
    end if;
    update public.ordenes_servicio
       set estado = 'ANULADA', anulado_por = public.usuario_actual(), anulado_en = now(), motivo_anulacion = btrim(p_nota)
     where id = p_id;
  else
    raise exception 'Paso desconocido.' using errcode = 'check_violation';
  end if;
  return p_id;
end;
$function$;

-- 4. Corregir la detracción de una orden de servicio.
CREATE OR REPLACE FUNCTION public.corregir_orden_servicio(p_id uuid, p_codigo_interno text, p_detraccion text, p_motivo_detraccion text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_logistica boolean := public.es_admin() or public.tiene_permiso('compras.crear');
  v_contable  boolean := public.tiene_permiso('compras.detraccion');
  v_os        public.ordenes_servicio%rowtype;
  v_det       record;
  v_codigo    text := nullif(btrim(coalesce(p_codigo_interno, '')), '');
  v_nueva     public.ordenes_servicio%rowtype;
  v_toca      numeric;
  v_pagado    numeric;
  v_signo     text;
begin
  if not (v_logistica or v_contable) then
    raise exception 'No tienes permiso para corregir la orden de servicio.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_os from public.ordenes_servicio where id = p_id for update;
  if not found then raise exception 'La orden de servicio no existe.'; end if;
  if v_os.estado = 'ANULADA' or v_os.aprobacion = 'RECHAZADA' then
    raise exception 'La orden de servicio % está %: queda como evidencia.', v_os.numero,
      case when v_os.estado = 'ANULADA' then 'anulada' else 'rechazada' end using errcode = 'check_violation';
  end if;

  if v_codigo is not null and v_codigo is distinct from v_os.codigo_interno then
    if not v_logistica then
      raise exception 'No tienes permiso para corregir el código interno de la orden de servicio.' using errcode = 'insufficient_privilege';
    end if;
    if v_os.estado = 'CONFORME' then
      raise exception 'La orden de servicio % ya tiene conformidad: su código interno no cambia.', v_os.numero
        using errcode = 'check_violation';
    end if;
    if char_length(v_codigo) not between 2 and 60 then
      raise exception 'Escribe el código interno de la unidad (de 2 a 60 caracteres). Si no es para una unidad, escribe PLANTA.'
        using errcode = 'check_violation';
    end if;
    update public.ordenes_servicio set codigo_interno = v_codigo where id = p_id;
  end if;

  if nullif(btrim(coalesce(p_detraccion, '')), '') is not null then
    select * into v_det from public.detraccion_elegida(p_detraccion, p_motivo_detraccion);
    if v_det.afecta is distinct from v_os.detraccion_afecta or v_det.codigo is distinct from v_os.detraccion_codigo
       or v_det.motivo is distinct from v_os.detraccion_motivo then
      -- Depositada la detracción, o pagada la orden, ya no cambia cuánto va a cada
      -- parte: el saldo del proveedor volvería a pedir lo que ya se depositó. El
      -- motivo de la «no sujeta» sí se corrige.
      if (v_det.afecta is distinct from v_os.detraccion_afecta or v_det.codigo is distinct from v_os.detraccion_codigo)
         and public.servicio_con_el_cambio_fijo(p_id) then
        raise exception 'La % ya tiene depositada su detracción o ya está pagada: Tesorería tiene que anular ese pago antes de corregirla.', v_os.numero
          using errcode = 'check_violation';
      end if;
      update public.ordenes_servicio
         set detraccion_afecta = v_det.afecta, detraccion_codigo = v_det.codigo,
             detraccion_porcentaje = case when v_det.codigo is not distinct from v_os.detraccion_codigo
                                          then v_os.detraccion_porcentaje else v_det.porcentaje end,
             detraccion_minimo = case when v_det.codigo is not distinct from v_os.detraccion_codigo
                                      then v_os.detraccion_minimo else v_det.minimo end,
             detraccion_motivo = v_det.motivo
       where id = p_id
      returning * into v_nueva;
      -- Lo que ya se le pagó a cuenta tampoco puede pasar de lo que le tocaría con la
      -- detracción nueva (la misma cuenta y el mismo margen que al pagar): si el
      -- proveedor ya cobró el total, depositarla después sería pagar de más.
      if v_det.afecta is distinct from v_os.detraccion_afecta or v_det.codigo is distinct from v_os.detraccion_codigo then
        select coalesce(sum(monto), 0) into v_pagado from public.pagos_orden_servicio
         where orden_servicio_id = p_id and destino = 'PROVEEDOR' and anulado_en is null;
        v_signo := case when v_os.moneda = 'USD' then 'US$ ' else 'S/ ' end;
        -- En dólares y sin su tipo de cambio, el monto de la detracción está vacío y parecería
        -- que todo le toca al proveedor: se cuenta con el porcentaje, y se espera al cambio.
        if v_nueva.detraccion_afecta and v_nueva.total_con_igv_pen is null then
          v_toca := round(v_nueva.monto * 1.18 * (1 - v_nueva.detraccion_porcentaje / 100), 2);
          if v_pagado > v_toca + 1.00 then
            raise exception 'Tesorería ya le pagó % al proveedor de la %, y sin el tipo de cambio del % no se sabe cuánto va a la detracción. Cuando lo registren Contabilidad o Administración, vuelve a corregirla.',
              v_signo || to_char(v_pagado, 'FM999G999G990D00'), v_os.numero,
              to_char(coalesce(v_nueva.fecha_cambio, public.fecha_de_lima(v_nueva.creado_en)), 'DD/MM/YYYY')
              using errcode = 'check_violation';
          end if;
        else
          v_toca := round(v_nueva.monto * 1.18, 2)
                    - coalesce(case when v_nueva.moneda = 'PEN' then v_nueva.detraccion_monto
                                    else round(v_nueva.detraccion_monto * v_nueva.monto / nullif(v_nueva.monto_pen, 0), 2) end, 0);
          if v_pagado > v_toca + 1.00 then
            raise exception 'Con esa detracción al proveedor le tocarían % por la %, y Tesorería ya le pagó %: % de más. Cuando el proveedor los devuelva, Tesorería anula ese pago, se corrige la orden y se registra lo que de verdad le quedó.',
              v_signo || to_char(v_toca, 'FM999G999G990D00'), v_os.numero, v_signo || to_char(v_pagado, 'FM999G999G990D00'),
              v_signo || to_char(v_pagado - v_toca, 'FM999G999G990D00')
              using errcode = 'check_violation';
          end if;
        end if;
      end if;
    end if;
  end if;
  return p_id;
end;
$function$;

-- 5. Pagar el SOAT o el seguro.
CREATE OR REPLACE FUNCTION public.activos_registrar_pago(p_id uuid, p_activo uuid, p_poliza uuid, p_transferencia uuid, p_concepto text, p_fecha date, p_monto numeric, p_moneda text, p_descripcion text, p_ruta text, p_nombre text, p_cancela boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo     uuid := public.activos_exigir('activos.pagar');
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_envio  constant jsonb := jsonb_build_array(p_activo, p_poliza, p_transferencia, p_concepto, p_fecha, p_monto, p_moneda, p_descripcion, p_ruta, coalesce(p_cancela, false));
  v_actual public.activo_pagos%rowtype;
  v_poliza public.activo_polizas%rowtype;
  v_transf public.activo_transferencias%rowtype;
  v_ruta   text := nullif(btrim(coalesce(p_ruta, '')), '');
  v_desc   text := public.activo_texto(p_descripcion);
  v_obj    storage.objects%rowtype;
  v_que    text;
  v_saldo  numeric;
begin
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('activos_registrar_pago:' || p_id::text, 0));
  select * into v_actual from public.activo_pagos where id = p_id;
  if found then
    if v_actual.registrado_por = v_yo and public.mismo_envio(p_id, 'ACTIVO_PAGO', v_envio) then
      return p_id;
    end if;
    if v_actual.registrado_por = v_yo then
      raise exception '% ya quedó registrado la primera vez que lo enviaste: lo que cambiaste después no se guardó. Si algo está mal, anúlalo y regístralo otra vez.',
        case v_actual.concepto when 'COBRO_DE_VENTA' then 'El cobro' else 'El pago' end
        using errcode = 'check_violation';
    end if;
    raise exception 'Ese pago ya existe con otros datos: vuelve a abrir el formulario.' using errcode = 'unique_violation';
  end if;
  if not exists (select 1 from public.activos where id = p_activo) then
    raise exception 'El activo no existe: recarga la pantalla.' using errcode = 'no_data_found';
  end if;
  if p_concepto is null or p_concepto not in ('SOAT', 'SEGURO', 'NOTARIA', 'COBRO_DE_VENTA', 'IMPUESTO', 'OTRO') then
    raise exception 'Elige qué se pagó.' using errcode = 'check_violation';
  end if;
  if p_concepto in ('SOAT', 'SEGURO') then
    select * into v_poliza from public.activo_polizas where id = p_poliza and activo_id = p_activo for update;
    if not found or v_poliza.anulada_en is not null then
      raise exception 'Elige el % que se pagó: el que estaba ya no está vigente.', replace(lower(p_concepto), 'soat', 'SOAT') using errcode = 'check_violation';
    end if;
    if v_poliza.tipo <> p_concepto then
      raise exception 'Esa póliza es el %, no el %.', replace(lower(v_poliza.tipo), 'soat', 'SOAT'), replace(lower(p_concepto), 'soat', 'SOAT') using errcode = 'check_violation';
    end if;
    if p_transferencia is not null then
      raise exception 'El pago de una póliza no va con la venta.' using errcode = 'check_violation';
    end if;
  elsif p_concepto in ('NOTARIA', 'COBRO_DE_VENTA') then
    select * into v_transf from public.activo_transferencias where id = p_transferencia and activo_id = p_activo;
    if not found or v_transf.anulada_en is not null then
      raise exception 'Ese pago va con la venta o el traspaso, y el activo no tiene uno vigente: recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if p_concepto = 'COBRO_DE_VENTA' and v_transf.tipo <> 'VENTA' then
      raise exception 'Un traspaso no se cobra: elige otro concepto.' using errcode = 'check_violation';
    end if;
    if p_poliza is not null then
      raise exception 'Ese pago no va con una póliza.' using errcode = 'check_violation';
    end if;
  else
    if p_poliza is not null then
      raise exception 'Ese pago no va con una póliza.' using errcode = 'check_violation';
    end if;
    if p_transferencia is not null and not exists (
         select 1 from public.activo_transferencias t where t.id = p_transferencia and t.activo_id = p_activo and t.anulada_en is null) then
      raise exception 'La venta o el traspaso ya no está vigente: recarga la pantalla.' using errcode = 'check_violation';
    end if;
    if char_length(coalesce(v_desc, '')) < 3 then
      raise exception 'Di qué se pagó (por ejemplo, «Impuesto vehicular 2026»).' using errcode = 'check_violation';
    end if;
  end if;
  if char_length(coalesce(v_desc, '')) > 300 then
    raise exception 'El detalle pasa de 300 caracteres.' using errcode = 'check_violation';
  end if;
  if coalesce(p_cancela, false) and p_concepto not in ('SOAT', 'SEGURO') then
    raise exception 'Solo el pago del SOAT o del seguro deja la póliza pagada.' using errcode = 'check_violation';
  end if;
  if p_fecha is null or p_fecha > v_hoy then
    raise exception 'Indica el día en que se pagó: no puede ser después de hoy.' using errcode = 'check_violation';
  end if;
  if p_fecha < v_hoy - interval '2 years' then
    raise exception 'El día del pago es de hace más de dos años: revisa el año.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto <> round(p_monto, 2) or p_monto > 999999999999 or p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Escribe el importe con números y hasta dos decimales, mayor que cero, con su moneda.' using errcode = 'check_violation';
  end if;
  if p_concepto in ('SOAT', 'SEGURO') then
    v_que := case p_concepto when 'SOAT' then 'el SOAT' else 'el seguro' end;
    if exists (select 1 from public.activo_pagos g where g.poliza_id = p_poliza and g.anulado_en is null and g.cancela) then
      raise exception '% ya está pagado: si el pago registrado está mal, anúlalo primero.', upper(left(v_que, 1)) || substr(v_que, 2) using errcode = 'check_violation';
    end if;
    -- Contra la prima solo se compara lo pagado en su moneda: en la otra no hay tipo de cambio.
    if v_poliza.monto is not null and v_poliza.moneda = p_moneda then
      select v_poliza.monto - coalesce(sum(g.monto), 0) into v_saldo
        from public.activo_pagos g where g.poliza_id = p_poliza and g.anulado_en is null and g.moneda = p_moneda;
      if p_monto > v_saldo + 1.00 then
        if v_saldo <= 0 then
          raise exception '% ya tiene pagada toda su prima (%): si uno de esos pagos está mal, anúlalo primero.', upper(left(v_que, 1)) || substr(v_que, 2),
            case when p_moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_poliza.monto, 'FM999G999G990D00')
            using errcode = 'check_violation';
        end if;
        raise exception 'Con ese pago % pasaría de su prima (%): le quedan % por pagar.', v_que,
          case when p_moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_poliza.monto, 'FM999G999G990D00'),
          case when p_moneda = 'USD' then 'US$ ' else 'S/ ' end || to_char(v_saldo, 'FM999G999G990D00')
          using errcode = 'check_violation';
      end if;
    end if;
  end if;
  if v_ruta is null then
    raise exception 'Falta el comprobante del pago: adjunta el voucher o la constancia (PDF o foto).' using errcode = 'check_violation';
  end if;
  v_obj := public.archivo_subido_por_mi('activos', v_ruta, p_id, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

  insert into public.activo_pagos (id, activo_id, poliza_id, transferencia_id, concepto, fecha, monto, moneda, descripcion,
                                   comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano, registrado_por, cancela)
  values (p_id, p_activo, case when p_concepto in ('SOAT', 'SEGURO') then p_poliza end, p_transferencia, p_concepto, p_fecha, p_monto, p_moneda, v_desc,
          v_ruta, left(coalesce(public.activo_texto(p_nombre), 'comprobante'), 200),
          v_obj.metadata->>'mimetype', (v_obj.metadata->>'size')::integer, v_yo, coalesce(p_cancela, false));
  perform public.anotar_envio(p_id, 'ACTIVO_PAGO', v_envio);
  return p_id;
end;
$function$;

-- 5. Anular un pago del SOAT o del seguro.
CREATE OR REPLACE FUNCTION public.activos_anular_pago(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo      uuid := public.activos_exigir('activos.pagar');
  v_pago    public.activo_pagos%rowtype;
  v_cancela public.activo_pagos%rowtype;
begin
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 5 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 5 a 300 caracteres).' using errcode = 'check_violation';
  end if;
  -- La póliza primero, como al registrar un pago: si se está pagando la misma en
  -- otra pantalla, se espera y se ve ese pago.
  perform 1 from public.activo_polizas
   where id = (select x.poliza_id from public.activo_pagos x where x.id = p_id) for update;
  select * into v_pago from public.activo_pagos where id = p_id and anulado_en is null for update;
  if not found then
    raise exception 'El pago no existe o ya está anulado: recarga la pantalla.' using errcode = 'check_violation';
  end if;
  -- El pago que dejó pagada la póliza se registró contando este (después ya no
  -- entra ninguno): sin este, la póliza seguiría «pagada» aunque se deba.
  select * into v_cancela from public.activo_pagos x
   where x.poliza_id = v_pago.poliza_id and x.anulado_en is null and x.cancela and x.id <> p_id
     and not v_pago.cancela
   order by x.creado_en limit 1;
  if found then
    raise exception 'El pago de % % del % dejó pagado % contando este: anula primero ese y vuelve a registrarlo con lo que de verdad quedó pagado.',
      case when v_cancela.moneda = 'USD' then 'US$' else 'S/' end, to_char(v_cancela.monto, 'FM999G999G990D00'),
      to_char(v_cancela.fecha, 'DD/MM/YYYY'), case v_cancela.concepto when 'SOAT' then 'el SOAT' else 'el seguro' end
      using errcode = 'check_violation';
  end if;
  update public.activo_pagos set anulado_en = now(), anulado_por = v_yo, motivo_anulacion = public.activo_texto(p_motivo)
   where id = p_id;
  return p_id;
end;
$function$;
