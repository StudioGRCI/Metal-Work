-- =============================================================================
-- «EL MISMO ENVÍO» ES TODO LO QUE EL ENVÍO LLEVA
-- (supervisión del 23/12/2026, punto 07)
-- -----------------------------------------------------------------------------
-- La respuesta de un registro se pierde, la persona corrige lo que escribió y lo
-- vuelve a enviar con el mismo id. Dos funciones miraban solo el id y contestaban
-- «registrado» sin guardar la corrección:
--
--   * El pago de la oficina: quedaba el monto de la primera vez, y con él los
--     gastos del mes de cada código.
--   * El pedido de revisión de salida de un vehículo: Tesorería revisaba lo que se
--     escribió antes.
--
-- Ahora las dos comparan todo lo que trae el envío y quién lo hizo: igual, devuelve
-- el que ya entró; distinto, dice que ya quedó la primera vez. Es la regla que ya
-- cumplen los demás registros (migración 20261023200000).
--
-- El pago de la oficina, además, no acepta un día que ya está en una planilla diaria:
-- a quien pasaba del taller a la oficina se le podían pagar los mismos días por los
-- dos lados. El otro sentido lo cierra la 20270107140000, y qué días le tocan a cada
-- una, la 20270107125000.
--
-- Redefine dos funciones con la guarda de su texto. Idempotente. No toca datos.
-- =============================================================================

-- 0. La guarda: lo que se redefine es lo que el repositorio conoce -------------------------------
do $$
declare
  conocidas constant jsonb := '{
    "rrhh_registrar_pago_oficina(uuid,uuid,date,date,numeric,numeric,text)": ["f2efbe4ac388861918710dc10c11d73e", "9c35202414ebd26febddd5c2250d103e"],
    "solicitar_revision_salida(uuid,uuid,text)": ["1d60bde514eab7a968037e6c22b285f9", "e43628a73cdcd728b366f87594cabf80"]
  }';
  firma text;
  huella text;
begin
  for firma in select jsonb_object_keys(conocidas) loop
    select md5(replace(p.prosrc, E'\r', '')) into huella from pg_proc p where p.oid = to_regprocedure('public.' || firma);
    if huella is null then
      raise exception 'Falta la función %: esta base no tiene las migraciones anteriores.', firma;
    end if;
    if not conocidas -> firma ? huella then
      raise exception 'La función % no es la que conoce el repositorio (se cambió a mano): no se reemplaza. Avisa antes de seguir.', firma;
    end if;
  end loop;
end $$;

-- 1. El pago de la oficina --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rrhh_registrar_pago_oficina(p_id uuid, p_trabajador_id uuid, p_desde date, p_hasta date, p_monto numeric, p_aportes numeric, p_nota text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_nota   text := nullif(btrim(coalesce(p_nota, '')), '');
  v_w      public.trabajadores;
  v_previo public.oficina_pagos;
  v_cruce  public.oficina_pagos;
  v_diaria record;
  v_d      record;
  v_libre  numeric;
  v_aplica numeric;
  v_desc   numeric := 0;
  v_filas  jsonb := '[]'::jsonb;
  v_f      jsonb;
begin
  perform public.exigir_permiso_del_puesto('rrhh.personal');
  if p_id is null then
    raise exception 'Vuelve a abrir el formulario del pago.' using errcode = 'check_violation';
  end if;
  -- El mismo envío que llega dos veces a la vez se atiende uno después del otro.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  -- El reintento del mismo pago devuelve el que ya entró, sin duplicarlo. Con el
  -- mismo id y otros datos no es el mismo envío: decir que sí dejaba guardado el
  -- monto de antes. Lo que se escribió es lo guardado más lo que se le restó.
  select * into v_previo from public.oficina_pagos where id = p_id;
  if found then
    if v_previo.registrado_por is distinct from public.usuario_actual() then
      raise exception 'Ese pago ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_previo.anulado_en is not null then
      raise exception 'Ese pago ya se anuló: regístralo de nuevo si corresponde.' using errcode = 'check_violation';
    end if;
    if v_previo.trabajador_id = p_trabajador_id and v_previo.desde = p_desde and v_previo.hasta = p_hasta
       and v_previo.monto + coalesce((select sum(d.monto) from public.descuentos_del_pago d where d.oficina_pago_id = p_id), 0) = round(p_monto, 2)
       and v_previo.aportes = round(coalesce(p_aportes, 0), 2)
       and v_previo.nota is not distinct from v_nota then
      return p_id;
    end if;
    raise exception 'Este pago ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó y, si está mal, anúlalo.'
      using errcode = 'check_violation';
  end if;

  -- La llave de la planilla diaria, antes que la ficha y en el mismo orden que el
  -- recibo por honorarios: ni un descuento lo toman dos pagos a la vez, ni un día se
  -- paga por dos lados, ni los dos registros se quedan esperando uno al otro.
  perform pg_advisory_xact_lock(hashtextextended('planilla_diaria', 0));
  -- Bloquear la ficha: dos registros a la vez de la misma persona no se cruzan sin verse.
  select * into v_w from public.trabajadores where id = p_trabajador_id for update;
  if not found then raise exception 'Elige a la persona a quien se le pagó.' using errcode = 'check_violation'; end if;
  if v_w.planilla is distinct from 'ADMINISTRATIVA' then
    raise exception '% % es de planilla de taller: su costo entra por las horas que carga a cada unidad. Si es de la oficina, cámbiale la planilla en Personal.',
      v_w.nombres, v_w.apellidos using errcode = 'check_violation';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Pon desde qué día y hasta qué día paga: el último día no puede ir antes del primero.' using errcode = 'check_violation';
  end if;
  if p_desde < date '2020-01-01' or p_hasta - p_desde > 61 then
    raise exception 'Un pago cubre como mucho dos meses, desde 2020.' using errcode = 'check_violation';
  end if;
  if p_desde > v_hoy + 31 then
    raise exception 'El pago no puede empezar más de un mes adelante.' using errcode = 'check_violation';
  end if;
  -- Dentro del periodo de ahora, o entero dentro de uno anterior (si volvió a entrar).
  if not exists (select 1 from public.trabajador_periodos q
                  where q.trabajador_id = p_trabajador_id and (q.ingreso is null or p_desde >= q.ingreso) and p_hasta <= q.baja) then
    if v_w.fecha_ingreso is not null and p_desde < v_w.fecha_ingreso then
      raise exception '% % entró el %: el pago no puede empezar antes.', v_w.nombres, v_w.apellidos,
        to_char(v_w.fecha_ingreso, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
    if v_w.fecha_baja is not null and p_hasta > v_w.fecha_baja then
      raise exception '% % dejó de trabajar el %: el pago no puede pasar de ese día.', v_w.nombres, v_w.apellidos,
        to_char(v_w.fecha_baja, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
  end if;
  if p_monto is null or p_monto <= 0 or p_monto > 100000 then
    raise exception 'Escribe el sueldo de esos días, en soles, mayor que cero y hasta S/ 100 000.' using errcode = 'check_violation';
  end if;
  if coalesce(p_aportes, 0) < 0 or coalesce(p_aportes, 0) > 100000 then
    raise exception 'Los aportes van en soles, de cero a S/ 100 000.' using errcode = 'check_violation';
  end if;
  if v_nota is not null and char_length(v_nota) not between 2 and 200 then
    raise exception 'La nota va de 2 a 200 caracteres.' using errcode = 'check_violation';
  end if;
  -- Dos pagos del mismo día lo contarían dos veces en el costeo.
  select * into v_cruce from public.oficina_pagos p
   where p.trabajador_id = p_trabajador_id and p.anulado_en is null
     and p.desde <= p_hasta and p.hasta >= p_desde
   order by p.desde limit 1;
  if found then
    raise exception 'Ya hay un pago de % % del % al % que cruza esas fechas: corrige las fechas o anula ese pago.',
      v_w.nombres, v_w.apellidos, to_char(v_cruce.desde, 'DD/MM/YYYY'), to_char(v_cruce.hasta, 'DD/MM/YYYY')
      -- check_violation y no unique_violation: mensajeDeError cambia este último por un texto genérico.
      using errcode = 'check_violation';
  end if;
  -- Ni lo que ya le pagó la planilla diaria cuando era del taller.
  select p.numero, min(d.fecha) as desde, max(d.fecha) as hasta into v_diaria
    from public.planilla_diaria_detalle d
    join public.planilla_diaria_personas pp on pp.id = d.persona_id
    join public.planillas_diarias p on p.id = pp.planilla_id
   where d.trabajador_id = p_trabajador_id and p.anulado_en is null and d.concepto <> 'EXTRAS'
     and d.fecha between p_desde and p_hasta
   group by p.id, p.numero order by max(d.fecha) desc limit 1;
  if found then
    raise exception '% % ya cobra % en la planilla diaria %: el pago de la oficina no paga los mismos días. Regístralo sin ellos (en dos pagos, si quedan en medio) o, si esa planilla está mal, que se anule antes.',
      v_w.nombres, v_w.apellidos,
      case when v_diaria.desde = v_diaria.hasta then 'el ' || to_char(v_diaria.desde, 'DD/MM/YYYY')
           else 'días del ' || to_char(v_diaria.desde, 'DD/MM/YYYY') || ' al ' || to_char(v_diaria.hasta, 'DD/MM/YYYY') end,
      v_diaria.numero using errcode = 'check_violation';
  end if;

  -- Lo que hay por restar o devolver hasta el último día que paga.
  v_libre := round(p_monto, 2);
  for v_d in
    select d.* from public.descuentos_pendientes(p_hasta) d
     where d.trabajador_id = p_trabajador_id
     order by d.monto > 0, d.fecha, d.concepto
  loop
    v_aplica := v_d.monto;
    if v_aplica > 0 then v_aplica := least(v_aplica, v_libre); end if;
    continue when v_aplica = 0;
    v_libre := v_libre - v_aplica;
    v_desc := v_desc + v_aplica;
    v_filas := v_filas || jsonb_build_object(
      'concepto', v_d.concepto, 'fecha', v_d.fecha, 'tardanzas', v_d.tardanzas, 'porcentaje', v_d.porcentaje,
      'base', v_d.base, 'monto', v_aplica, 'detalle', v_d.detalle,
      'regla_cada', v_d.regla_cada, 'regla_porcentaje', v_d.regla_porcentaje,
      'horas', case when v_d.horas is not null then round(v_d.horas * v_aplica / v_d.monto, 2) end);
  end loop;

  insert into public.oficina_pagos (id, trabajador_id, desde, hasta, monto, aportes, nota)
  values (p_id, p_trabajador_id, p_desde, p_hasta, round(p_monto, 2) - v_desc, round(coalesce(p_aportes, 0), 2), v_nota);
  for v_f in select e from jsonb_array_elements(v_filas) e loop
    insert into public.descuentos_del_pago (trabajador_id, concepto, fecha, horas, tardanzas, porcentaje, base, monto, detalle,
                                            oficina_pago_id, regla_cada, regla_porcentaje)
    values (p_trabajador_id, v_f->>'concepto', (v_f->>'fecha')::date, (v_f->>'horas')::numeric, (v_f->>'tardanzas')::smallint,
            (v_f->>'porcentaje')::numeric, (v_f->>'base')::numeric, (v_f->>'monto')::numeric, left(v_f->>'detalle', 300), p_id,
            (v_f->>'regla_cada')::smallint, (v_f->>'regla_porcentaje')::numeric);
  end loop;
  return p_id;
end;
$function$;

-- 2. El pedido de revisión de salida ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.solicitar_revision_salida(p_id uuid, p_registro uuid, p_concepto text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_registro public.registro_vehiculos%rowtype;
  v_concepto text := nullif(regexp_replace(btrim(coalesce(p_concepto, '')), '\s+', ' ', 'g'), '');
  v_nombre   text;
  v_falta    text;
  v_previo   public.registro_vehiculo_revisiones;
begin
  perform public.exigir_permiso('vehiculos.registrar');
  if p_id is null then
    raise exception 'Vuelve a cargar la pantalla.' using errcode = 'check_violation';
  end if;
  -- El mismo envío repetido devuelve el primero. Con otro vehículo u otro texto no
  -- es el mismo: decir que sí dejaba a Tesorería con lo que se escribió antes.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_previo from public.registro_vehiculo_revisiones where id = p_id;
  if found then
    if v_previo.solicitado_por is distinct from public.usuario_actual() then
      raise exception 'Ese pedido ya existe con otros datos. Recarga antes de intentar de nuevo.' using errcode = 'check_violation';
    end if;
    if v_previo.registro_id = p_registro and v_previo.concepto = v_concepto then
      return p_id;
    end if;
    raise exception 'Este pedido ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
      using errcode = 'check_violation';
  end if;
  select * into v_registro from public.registro_vehiculos where id = p_registro for update;
  if not found or v_registro.anulado_en is not null then
    raise exception 'Ese ingreso de vehículo no está o está anulado.' using errcode = 'check_violation';
  end if;
  if v_registro.salida_en is not null then
    raise exception 'El vehículo ya salió de la planta: la revisión se pide antes de que salga.' using errcode = 'check_violation';
  end if;
  v_falta := public.vehiculo_lo_que_falta_para_salir(p_registro, false);
  if v_falta is not null then
    raise exception '% Tesorería revisa la salida de un vehículo terminado.', v_falta using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.registro_vehiculo_fichas f
                  where f.registro_id = p_registro and f.salida_cerrada_en is not null and f.escaneo_ruta is not null) then
    raise exception 'Cierra la salida de la ficha y adjunta su escaneo firmado antes de pedir la revisión a Tesorería.'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.registro_vehiculo_revisiones where registro_id = p_registro and estado = 'PENDIENTE') then
    raise exception 'Ya hay un pedido de revisión esperando a Tesorería para este vehículo.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_concepto, '')) not between 3 and 2000 then
    raise exception 'Escribe qué tiene que revisar Tesorería (de 3 a 2000 caracteres).' using errcode = 'check_violation';
  end if;

  insert into public.registro_vehiculo_revisiones (id, registro_id, concepto) values (p_id, p_registro, v_concepto);

  -- El aviso va a Tesorería, la que cobra (no a Gerencia ni a Administración,
  -- que también pueden responder pero no llevan la cobranza).
  v_nombre := coalesce(v_registro.placa, v_registro.chasis, v_registro.codigo_interno, v_registro.unidad);
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select u.id, 'Revisar la salida de ' || v_nombre,
         coalesce('Código ' || v_registro.codigo_interno || '. ', '') || v_concepto,
         '/tesoreria/por-cobrar', 'registro_vehiculo_revisiones', p_id
    from public.usuarios u
    join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'tesoreria.liberar'
   where u.activo and u.id is distinct from public.usuario_actual()
     and exists (select 1 from public.roles_permisos c where c.rol_id = u.rol_id and c.permiso_codigo = 'tesoreria.registrar_cobros');
  return p_id;
end;
$function$;
