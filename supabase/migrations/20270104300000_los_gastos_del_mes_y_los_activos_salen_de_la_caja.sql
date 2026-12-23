-- Los gastos del mes y los pagos de los activos salen solos de la caja.
--
-- Tesorería registra la luz, el alquiler, el internet y los seguros en «Gastos
-- del mes», y el SOAT, el seguro, la notaría y los impuestos de las unidades en
-- «Control de activos», con su comprobante. Eran los únicos pagos del sistema
-- que no movían la caja diaria: había que volver a anotarlos a mano, y el día no
-- cuadraba con el banco hasta que alguien se acordaba.
--
-- StudioGRCI, 2026-12-23 (decisión 7 del informe de la supervisión, «Ok, toma
-- todas»): la luz, el alquiler, el SOAT y el seguro salen solos de la cuenta en
-- Caja diaria, menos la depreciación.
--
--   1. Registrar uno pide de qué cuenta salió, y el egreso queda en la caja ese
--      día (`GASTO_DEL_MES`, `PAGO_ACTIVO`). El cobro de la venta de un activo
--      entra (`COBRO_VENTA_ACTIVO`). Con las mismas reglas de los demás pagos:
--      el día cerrado, la cuenta de otra moneda, lo de antes del saldo inicial y
--      «Es este que ya anoté» (20270104200000).
--   2. La depreciación no la paga nadie: reparte lo que se gasta una máquina. No
--      lleva cuenta.
--   3. Anular el gasto o el pago saca su egreso de la caja; el motivo va de 10 a
--      300 caracteres, como en los demás pagos.
--   4. Lo que ya estaba registrado se queda como está: no movió la caja entonces
--      y no la mueve ahora. Al anularlo tampoco.
--   5. No sube el costo de ninguna unidad: el gasto del mes ya se reparte por
--      horas, y el SOAT y el seguro de un activo no son de una carrocería.
--
-- La cuenta es un dato más de la función, así que cada una tiene firma nueva. La
-- de antes se queda y dice que se vuelva a cargar la pantalla: quien tenía la
-- ventana abierta registraría un pago sin mover la caja.

-- 0. Las funciones que se reemplazan tienen que ser las que el repositorio conoce --------------------
-- «nueva»: la firma que nace aquí, y no está la primera vez.
do $$
declare
  conocidas constant jsonb := '{
    "registrar_gasto_del_mes(uuid,date,date,text,text,numeric,text,text,text)": ["1cff2f3cbc66a590e35cab19bba05961", "8f08aeae8c7483644cc647cd2292d138"],
    "anular_gasto_del_mes(uuid,text)": ["578d62c5db251fa91359e2751ad2977e", "f3f2d3cb01a6b77cc2688d9a68ec7911"],
    "activos_registrar_pago(uuid,uuid,uuid,uuid,text,date,numeric,text,text,text,text,boolean)": ["85133ad6e2ed3327d56ac951b86b98ad", "290e0f5467aa324888dcfeca3e0b62f9"],
    "activos_anular_pago(uuid,text)": ["6821d5984d7630eff29cd19fa7c9e40d", "7e58f51a62778066dc0332b7f42cd5d2"],
    "registrar_gasto_del_mes(uuid,date,date,text,text,numeric,text,text,text,uuid,numeric)": ["nueva", "09e934592bf3c4cd15140f157f874208"],
    "activos_registrar_pago(uuid,uuid,uuid,uuid,text,date,numeric,text,text,text,text,boolean,uuid,numeric)": ["nueva", "e17fe8f8ef482758aee4f4e13e7eefb3"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella
      from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null and not conocidas -> firma ? 'nueva' then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? coalesce(huella, 'nueva') then
      raise exception 'La función % no es la que conoce el repositorio (se cambió después o a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. Los orígenes nuevos -------------------------------------------------------------------------------
-- La lista de la 20261230601000, con tres más. Sus palabras ya están en la
-- 20270104200000 (`caja_origen_en_palabras`, `caja_origen_entra`).
alter table public.movimientos_caja drop constraint if exists ck_movimiento_caja_origen;
alter table public.movimientos_caja add constraint ck_movimiento_caja_origen check (
  origen in ('MANUAL', 'TRANSFERENCIA', 'PAGO_ADQUISICION', 'PAGO_ORDEN_SERVICIO', 'PAGO_ORDEN_COMPRA',
             'PAGO_RECIBO_HONORARIOS', 'PAGO_PLANILLA_DIARIA', 'COBRO_FACTURA_VENTA', 'DEVOLUCION_ORDEN_COMPRA',
             'REEMBOLSO_NOTA_CREDITO', 'PAGO_PARTE_BOLETA', 'PAGO_RXH_PERSONAL', 'PAGO_TRIBUTO',
             'GASTO_DEL_MES', 'PAGO_ACTIVO', 'COBRO_VENTA_ACTIVO')
  and ((origen = 'MANUAL') = (origen_id is null))
);

-- 2. ¿El mismo envío? --------------------------------------------------------------------------------------
-- Con la respuesta perdida, la persona puede cambiar la cuenta y volver a enviar: ya no es el mismo.
create or replace function public.caja_es_la_misma(p_origen text, p_origen_id uuid, p_caja uuid, p_monto numeric, p_moneda text, p_monto_cuenta numeric)
returns boolean language sql stable set search_path to 'public' as $$
  select not exists (
           select 1 from public.movimientos_caja m join public.cajas c on c.id = m.caja_id
            where m.origen = p_origen and m.origen_id = p_origen_id
              and m.tipo = case when public.caja_origen_entra(p_origen) then 'INGRESO' else 'EGRESO' end
              and (m.caja_id is distinct from p_caja
                   or m.monto is distinct from case when c.moneda = p_moneda then p_monto else p_monto_cuenta end))
     and not exists (
           select 1 from public.caja_movimientos_reconocidos r
             join public.movimientos_caja m on m.id = r.movimiento_id join public.cajas c on c.id = m.caja_id
            where r.origen = p_origen and r.origen_id = p_origen_id
              and (r.movimiento_id is distinct from p_caja
                   or r.monto is distinct from case when c.moneda = p_moneda then p_monto else p_monto_cuenta end));
$$;
comment on function public.caja_es_la_misma(text, uuid, uuid, numeric, text, numeric) is
  'Si un pago ya registrado movió esa cuenta (o tomó ese movimiento anotado a mano) por ese importe; el que no movió la caja, por ser de antes de su inicio, da verdadero.';
revoke all on function public.caja_es_la_misma(text, uuid, uuid, numeric, text, numeric) from public, anon, authenticated;

-- 3. Tesorería registra el gasto del mes ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_gasto_del_mes(p_id uuid, p_periodo date, p_fecha_pago date, p_concepto text, p_descripcion text, p_monto numeric, p_moneda text, p_comprobante_ruta text, p_comprobante_nombre text, p_caja uuid, p_monto_cuenta numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.gastos_generales_mes%rowtype;
  v_yo uuid := public.usuario_actual();
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_depreciacion boolean;
  v_ruta text := nullif(btrim(coalesce(p_comprobante_ruta, '')), '');
  v_obj storage.objects%rowtype;
  v_periodo date;
  v_nombre text;
begin
  perform public.exigir_permiso('tesoreria.gastos_del_mes');
  if p_id is null then
    raise exception 'No se pudo identificar el envío. Vuelve a abrir la ventana.';
  end if;
  if p_fecha_pago is null or p_fecha_pago > v_hoy then
    raise exception 'Indica el día en que se pagó: no puede ser después de hoy.';
  end if;
  if p_fecha_pago < v_hoy - interval '2 years' then
    raise exception 'El día del pago es de hace más de dos años: revisa el año.';
  end if;
  v_periodo := date_trunc('month', coalesce(p_periodo, p_fecha_pago))::date;
  if v_periodo < date_trunc('month', p_fecha_pago)::date - interval '12 months'
     or v_periodo > date_trunc('month', p_fecha_pago)::date + interval '1 month' then
    raise exception 'El mes del gasto va de un año antes del pago hasta el mes siguiente: revísalo.';
  end if;
  if length(btrim(coalesce(p_descripcion, ''))) not between 3 and 300 then
    raise exception 'Describe el gasto, de 3 a 300 caracteres (por ejemplo, «Luz de noviembre, suministro 123»).';
  end if;
  if p_monto is null or p_monto <= 0 or p_monto <> round(p_monto, 2) or p_monto > 9999999999 then
    raise exception 'Escribe el importe con números y hasta dos decimales, mayor que cero.';
  end if;
  if p_moneda is null or p_moneda not in ('PEN', 'USD') then
    raise exception 'Elige la moneda del pago.';
  end if;
  select nombre into v_nombre from public.conceptos_gasto_general where codigo = p_concepto and activo;
  if not found then raise exception 'Elige un concepto de gasto válido.'; end if;
  v_depreciacion := p_concepto like 'DEPRECIACION\_%';
  if v_ruta is null and not v_depreciacion then
    raise exception 'Falta el comprobante del pago: adjunta el voucher o la constancia (PDF o foto).';
  end if;
  -- La depreciación reparte lo que se gasta una máquina: nadie la paga ese día.
  if v_depreciacion and p_caja is not null then
    raise exception 'La depreciación no sale de ninguna cuenta: regístrala sin elegir una.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v from public.gastos_generales_mes where id = p_id;
  if found then
    if v.registrado_por is distinct from v_yo then
      raise exception 'Ese gasto ya existe con otros datos. Recarga la pantalla.';
    end if;
    if v.estado <> 'ACTIVO' then
      raise exception 'Este gasto ya quedó registrado la primera vez que lo enviaste, y después se anuló: recarga la pantalla para ver cómo quedó.';
    end if;
    if v.fecha_pago = p_fecha_pago and v.periodo = v_periodo and v.concepto = p_concepto and v.monto = p_monto
       and v.moneda = p_moneda and v.descripcion = btrim(p_descripcion) and v.comprobante_ruta is not distinct from v_ruta
       and public.caja_es_la_misma('GASTO_DEL_MES', p_id, p_caja, p_monto, p_moneda, p_monto_cuenta) then
      return p_id;
    end if;
    raise exception 'Este gasto ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.';
  end if;

  -- El archivo lo subió quien registra, en la carpeta de este gasto; su tipo y su
  -- tamaño son los que guardó Storage, no los que dice el navegador.
  if v_ruta is not null then
    v_obj := public.archivo_subido_por_mi('gastos-del-mes', v_ruta, p_id,
                                          array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  end if;

  insert into public.gastos_generales_mes (id, periodo, concepto, descripcion, monto, moneda, reparto, tasa,
                                           fecha_pago, comprobante_ruta, comprobante_nombre, comprobante_mime, comprobante_tamano,
                                           registrado_por)
  values (p_id, v_periodo, p_concepto, btrim(p_descripcion), p_monto, p_moneda, 'HORAS', null,
          p_fecha_pago, v_ruta,
          case when v_ruta is null then null else left(btrim(coalesce(nullif(btrim(p_comprobante_nombre), ''), 'comprobante')), 200) end,
          case when v_ruta is null then null else v_obj.metadata->>'mimetype' end,
          case when v_ruta is null then null else (v_obj.metadata->>'size')::integer end,
          v_yo);
  -- Sin código interno: el gasto del mes ya se reparte entre las unidades por sus horas.
  if not v_depreciacion then
    perform public.caja_mover_por_pago('GASTO_DEL_MES', p_id, 'EGRESO', p_caja, p_fecha_pago, p_monto, p_moneda, p_monto_cuenta,
      v_nombre || ' de ' || to_char(v_periodo, 'MM/YYYY') || ' · ' || p_descripcion, null, null);
  end if;
  return p_id;
end;
$function$;
comment on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text, uuid, numeric) is
  'Tesorería registra un gasto del mes con el mes del consumo, el día del pago, su comprobante y la cuenta de la caja de la que salió (las dos últimas, salvo la depreciación): el egreso queda en la caja diaria (GASTO_DEL_MES).';
revoke all on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text, uuid, numeric) from public, anon;
grant execute on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text, uuid, numeric) to authenticated;

create or replace function public.registrar_gasto_del_mes(p_id uuid, p_periodo date, p_fecha_pago date, p_concepto text, p_descripcion text, p_monto numeric, p_moneda text, p_comprobante_ruta text, p_comprobante_nombre text)
 returns uuid language plpgsql set search_path to 'public'
as $function$
begin
  raise exception 'Vuelve a cargar la pantalla: el gasto ahora pide de qué cuenta de la caja salió.' using errcode = 'check_violation';
end;
$function$;
-- `create or replace` no cambia cómo corre: la de antes era `security definer`, y esta ya no escribe nada.
alter function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text) security invoker;
comment on function public.registrar_gasto_del_mes(uuid, date, date, text, text, numeric, text, text, text) is
  'Versión vieja, sin la cuenta de la caja: ya no registra (migración 20270104300000).';

-- 4. Y lo anula ----------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.anular_gasto_del_mes(p_id uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.exigir_permiso('tesoreria.gastos_del_mes');
  if length(btrim(coalesce(p_motivo, ''))) not between 10 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 10 a 300 caracteres).';
  end if;
  update public.gastos_generales_mes
     set estado = 'ANULADO', motivo_anulacion = btrim(p_motivo), anulado_por = public.usuario_actual(), anulado_en = now()
   where id = p_id and estado = 'ACTIVO';
  if not found then raise exception 'El gasto no existe o ya está anulado.'; end if;
  -- El de antes de esta migración no había movido la caja: no hay nada que anular ahí.
  perform public.caja_anular_por_pago('GASTO_DEL_MES', p_id, p_motivo, 'gasto');
  return p_id;
end;
$function$;
comment on function public.anular_gasto_del_mes(uuid, text) is
  'Tesorería anula, con su motivo, un gasto del mes y su egreso en la caja. Queda como evidencia.';

-- 5. Tesorería paga lo del activo, o cobra su venta -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.activos_registrar_pago(p_id uuid, p_activo uuid, p_poliza uuid, p_transferencia uuid, p_concepto text, p_fecha date, p_monto numeric, p_moneda text, p_descripcion text, p_ruta text, p_nombre text, p_cancela boolean, p_caja uuid, p_monto_cuenta numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_yo     uuid := public.activos_exigir('activos.pagar');
  v_hoy    constant date := (now() at time zone 'America/Lima')::date;
  v_envio  constant jsonb := jsonb_build_array(p_activo, p_poliza, p_transferencia, p_concepto, p_fecha, p_monto, p_moneda, p_descripcion, p_ruta, coalesce(p_cancela, false), p_caja, p_monto_cuenta);
  v_actual public.activo_pagos%rowtype;
  v_poliza public.activo_polizas%rowtype;
  v_transf public.activo_transferencias%rowtype;
  v_ruta   text := nullif(btrim(coalesce(p_ruta, '')), '');
  v_desc   text := public.activo_texto(p_descripcion);
  v_obj    storage.objects%rowtype;
  v_que    text;
  v_saldo  numeric;
  v_activo public.activos%rowtype;
  v_cobro  constant boolean := coalesce(p_concepto = 'COBRO_DE_VENTA', false);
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
  select * into v_activo from public.activos where id = p_activo;
  if not found then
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
  -- Sin código interno: el SOAT y el seguro de un activo no son costo de ninguna unidad que se fabrica.
  perform public.caja_mover_por_pago(case when v_cobro then 'COBRO_VENTA_ACTIVO' else 'PAGO_ACTIVO' end, p_id,
    case when v_cobro then 'INGRESO' else 'EGRESO' end, p_caja, p_fecha, p_monto, p_moneda, p_monto_cuenta,
    concat_ws(' · ',
      case p_concepto when 'SOAT' then 'Pago del SOAT' when 'SEGURO' then 'Pago del seguro' when 'NOTARIA' then 'Pago de la notaría'
                      when 'COBRO_DE_VENTA' then 'Cobro de la venta' when 'IMPUESTO' then 'Pago de un impuesto' else 'Otro pago' end,
      concat_ws(' ', coalesce(v_activo.placa, v_activo.descripcion), v_activo.marca, v_activo.modelo), v_desc), null, null);
  return p_id;
end;
$function$;
comment on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean, uuid, numeric) is
  'Tesorería (activos.pagar) registra un pago de un activo (SOAT, seguro, notaría, impuesto, otro) o el cobro de su venta, con su comprobante obligatorio y la cuenta de la caja de la que salió o a la que entró (PAGO_ACTIVO, COBRO_VENTA_ACTIVO).';
revoke all on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean, uuid, numeric) from public, anon;
grant execute on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean, uuid, numeric) to authenticated;

create or replace function public.activos_registrar_pago(p_id uuid, p_activo uuid, p_poliza uuid, p_transferencia uuid, p_concepto text, p_fecha date, p_monto numeric, p_moneda text, p_descripcion text, p_ruta text, p_nombre text, p_cancela boolean)
 returns uuid language plpgsql set search_path to 'public'
as $function$
begin
  raise exception 'Vuelve a cargar la pantalla: el pago ahora pide de qué cuenta de la caja salió.' using errcode = 'check_violation';
end;
$function$;
alter function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean) security invoker;
comment on function public.activos_registrar_pago(uuid, uuid, uuid, uuid, text, date, numeric, text, text, text, text, boolean) is
  'Versión vieja, sin la cuenta de la caja: ya no registra (migración 20270104300000).';

-- 6. Y lo anula ----------------------------------------------------------------------------------------------------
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
  if char_length(coalesce(public.activo_texto(p_motivo), '')) not between 10 and 300 then
    raise exception 'Escribe el motivo de la anulación (de 10 a 300 caracteres).' using errcode = 'check_violation';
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
  perform public.caja_anular_por_pago(case when v_pago.concepto = 'COBRO_DE_VENTA' then 'COBRO_VENTA_ACTIVO' else 'PAGO_ACTIVO' end, p_id,
    public.activo_texto(p_motivo), case when v_pago.concepto = 'COBRO_DE_VENTA' then 'cobro' else 'pago' end);
  return p_id;
end;
$function$;
comment on function public.activos_anular_pago(uuid, text) is
  'Tesorería anula, con su motivo, un pago de un activo o el cobro de su venta, y su movimiento en la caja. Queda como evidencia.';
