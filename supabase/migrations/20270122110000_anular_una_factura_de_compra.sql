-- =============================================================================
-- ANULAR UNA FACTURA DE COMPRA MAL REGISTRADA (supervisión del 23/12/2026, punto 05)
-- -----------------------------------------------------------------------------
-- La factura registrada dos veces, la que el proveedor dio de baja o el borrador
-- equivocado no tenían salida: solo se corregían, y el total no puede ser cero.
-- Quedaban «por pagar» para siempre, con su OC tomada: Gerencia ya no la podía
-- anular ni rechazar.
--
-- Decisión 12 del dueño (23/12/2026): la anula Contabilidad, con su motivo y solo
-- si no tiene pagos; queda tachada a la vista. Es lo que ya hacen la factura de
-- venta, la guía y la nota de crédito.
--
--   1. Estado ANULADA, con quién, cuándo y por qué. La fila queda como evidencia:
--      no se borra, no se corrige y no vuelve atrás.
--   2. `anular_adquisicion`: se niega si Tesorería le pagó algo, si tomó a mano lo
--      de una boleta o si tiene una nota de crédito. Suelta sus OC y lo que había
--      tomado sola de una boleta o de un pago a cuenta. Vale también para el borrador.
--      Si era una parte y otra completaba la OC, esa queda como parcial: si no, la OC
--      no volvía a esperar y la buena no entraba («ya tiene su factura completa»).
--   3. Su número queda libre: el único de proveedor y número, y las funciones que
--      buscan la factura por su número o por su anexo, dejan de contar las anuladas.
--      Así se registra de nuevo la misma factura, ahora bien.
--   4. No se borra ni desde la base: un disparador lo impide, como al acta y a la OT.
--   5. Lo demás la suelta solo: los saldos, las OC que esperan factura, el costeo y
--      los avisos leen las registradas o las OC ligadas, y ya no es ni tiene ninguna.
--
-- No borra ni corrige datos. Idempotente.
-- =============================================================================

-- 1. El estado y quién, cuándo y por qué ----------------------------------------------------------------
alter table public.adquisiciones add column if not exists anulada_en timestamptz;
-- Sin índice: es quién la anuló, no se busca ni se junta por esta columna, y no se
-- borra a un usuario.
alter table public.adquisiciones add column if not exists anulada_por uuid references public.usuarios (id) on delete restrict;
alter table public.adquisiciones add column if not exists motivo_anulacion text;
comment on column public.adquisiciones.motivo_anulacion is
  'Por qué Contabilidad anuló el comprobante (anular_adquisicion). La fila queda como evidencia: no se borra ni vuelve atrás.';

alter table public.adquisiciones drop constraint if exists adquisiciones_estado_check;
alter table public.adquisiciones add constraint adquisiciones_estado_check
  check (estado in ('BORRADOR', 'REGISTRADA', 'ANULADA'));
alter table public.adquisiciones drop constraint if exists adquisiciones_anulada_completa;
alter table public.adquisiciones add constraint adquisiciones_anulada_completa check (
  case when estado = 'ANULADA'
       then anulada_en is not null and anulada_por is not null and orden_compra_id is null
            and motivo_anulacion is not null and char_length(btrim(motivo_anulacion)) between 10 and 500
       else anulada_en is null and anulada_por is null and motivo_anulacion is null end);

-- El número de la anulada queda libre para registrar la buena.
create unique index if not exists uq_adquisiciones_documento_vigente
  on public.adquisiciones (proveedor, numero_documento) where estado <> 'ANULADA';
alter table public.adquisiciones drop constraint if exists adquisiciones_proveedor_numero_documento_key;

-- 2. Contabilidad la anula --------------------------------------------------------------------------------
create or replace function public.anular_adquisicion(p_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_yo      constant uuid := public.usuario_actual();
  v_motivo  constant text := btrim(coalesce(p_motivo, ''));
  v_adq     public.adquisiciones%rowtype;
  v_que     text;
  v_doc     text;
  v_pagado  numeric;
  v_compras uuid[];
  v_partes  uuid[];    -- las OC de las que cubría solo una parte
  v_tomas   jsonb;     -- lo que tomó sola de lo ya pagado: a cuenta (regla 24) o por la boleta de su OC
  v_tomado  numeric;
  v_antes   jsonb;     -- y lo que otras facturas ya tomaban de esos mismos pagos
  v_otras   text[];
  v_paso    numeric;
  v_t       record;
  v_dice    text := '';
begin
  perform public.exigir_permiso('adquisiciones.registrar');
  if char_length(v_motivo) not between 10 and 500 then
    raise exception 'Cuenta por qué se anula, en 10 a 500 caracteres.' using errcode = 'check_violation';
  end if;
  -- Todas las del cierre en su orden, antes que la suya: dos anulaciones del mismo proveedor se cruzaban.
  perform public.bloquear_cierre(null, p_id);
  select * into v_adq from public.adquisiciones where id = p_id for update;
  if not found then
    raise exception 'Ese comprobante no existe.' using errcode = 'check_violation';
  end if;
  if v_adq.estado = 'ANULADA' then
    -- El mismo envío repetido (la respuesta se perdió) se reconoce; otro motivo no se guarda, y se dice.
    if v_adq.anulada_por = v_yo and v_adq.motivo_anulacion = v_motivo then
      return p_id;
    end if;
    raise exception 'El comprobante % ya está anulado desde el %: «%». Lo que escribiste no se guardó: cierra la ventana y la fila sale tachada.', v_adq.numero_documento,
      to_char(v_adq.anulada_en at time zone 'America/Lima', 'DD/MM/YYYY'), v_adq.motivo_anulacion using errcode = 'check_violation';
  end if;
  v_que := case when v_adq.tipo = 'RECIBO_HONORARIOS' then 'El recibo ' when v_adq.tipo = 'OTRO' then 'El comprobante ' else 'La factura ' end
           || v_adq.numero_documento;

  -- La nota ya baja lo que se debe, y está a nombre de esta factura: anulada, quedaría contra nada.
  select n.numero into v_doc from public.notas_credito_compra n
   where n.adquisicion_id = p_id and n.anulado_en is null order by n.creado_en limit 1;
  if found then
    raise exception '% tiene la nota de crédito %: con ella ya baja lo que se debe, y no se anula. Si la nota se registró mal, anúlala primero.', v_que, v_doc
      using errcode = 'check_violation';
  end if;
  -- Lo que Tesorería pasó a mano de una boleta.
  select public.nombre_de_oc(c.numero, c.referencia) into v_doc
    from public.pagos_adquisicion x
    join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
    join public.ordenes_compra_materiales c on c.id = p.orden_compra_id
   where x.adquisicion_id = p_id and x.anulado_en is null and x.monto_de_la_boleta is not null
   order by x.creado_en limit 1;
  if found then
    raise exception '% tomó a mano lo pagado por la boleta de la %: Tesorería deshace primero esa toma («Deshacer», en «Facturas por pagar») y después se anula.', v_que, v_doc
      using errcode = 'check_violation';
  end if;
  -- Lo que se le descontó de la nota de crédito de otra factura.
  select n.numero into v_doc
    from public.pagos_adquisicion x join public.notas_credito_compra n on n.id = x.nota_credito_id
   where x.adquisicion_id = p_id and x.anulado_en is null order by x.creado_en limit 1;
  if found then
    raise exception 'Tesorería le descontó la nota de crédito % a %: que quite primero ese descuento y después se anula.', v_doc,
      lower(left(v_que, 1)) || substr(v_que, 2) using errcode = 'check_violation';
  end if;
  -- Lo pagado de verdad. Lo que tomó sola de una boleta o de un pago a cuenta no cuenta: lo suelta al final.
  select coalesce(sum(x.monto), 0) into v_pagado from public.pagos_adquisicion x
   where x.adquisicion_id = p_id and x.anulado_en is null and x.pago_orden_compra_id is null;
  if v_pagado > 0 then
    raise exception '% ya tiene pagos de Tesorería por %: para anularla, Tesorería anula primero esos pagos, con su motivo.', v_que,
      public.texto_monto(v_adq.moneda, v_pagado) using errcode = 'check_violation';
  end if;

  -- Lo que tomó sola ya se pagó, y sigue pagado: a Tesorería se le dice, para que no lo reclame.
  select coalesce(jsonb_agg(to_jsonb(t) order by t.a_cuenta desc), '[]'), coalesce(sum(t.monto), 0) into v_tomas, v_tomado
    from (select c.con_factura as a_cuenta, sum(x.monto) as monto, array_agg(distinct p.id) as pagos,
                 array_agg(distinct 'la ' || public.nombre_de_oc(c.numero, c.referencia)) as ocs
            from public.pagos_adquisicion x
            join public.pagos_orden_compra p on p.id = x.pago_orden_compra_id
            join public.ordenes_compra_materiales c on c.id = p.orden_compra_id
           where x.adquisicion_id = p_id and x.anulado_en is null
           group by c.con_factura) t;
  select coalesce(jsonb_object_agg(y.clave, y.monto), '{}') into v_antes
    from (select x.adquisicion_id || '/' || x.pago_orden_compra_id as clave, sum(x.monto) as monto
            from public.pagos_adquisicion x
           where x.anulado_en is null and x.adquisicion_id <> p_id
             and x.pago_orden_compra_id in (select (g #>> '{}')::uuid from jsonb_array_elements(v_tomas) t, jsonb_array_elements(t->'pagos') g)
           group by x.adquisicion_id, x.pago_orden_compra_id) y;

  -- Las suyas y las de lo que tomó a cuenta, que puede ser de otra OC del mismo RUC (20270112100000).
  v_compras := public.compras_de_la_factura(v_adq);
  select array_agg(distinct 'la ' || a.numero_documento) into v_otras
    from unnest(v_compras) c(id)
    cross join lateral public.facturas_de_la_compra(c.id) f
    join public.adquisiciones a on a.id = f.adquisicion_id
   where a.id <> p_id and not f.parcial;
  select coalesce(array_agg(l.orden_compra_id), '{}') into v_partes
    from public.adquisiciones_ordenes_compra l
   where v_adq.estado = 'REGISTRADA' and l.adquisicion_id = p_id and l.quitada_en is null and l.parcial;
  perform set_config('metalwork.anulando_adquisicion', p_id::text, true);
  perform set_config('metalwork.corrigiendo', 'factura', true);
  update public.adquisiciones
     set estado = 'ANULADA', orden_compra_id = null, anulada_en = now(), anulada_por = v_yo, motivo_anulacion = v_motivo
   where id = p_id;
  -- Las OC quedan anotadas como quitadas: se sigue leyendo de cuáles era.
  update public.adquisiciones_ordenes_compra set quitada_en = now(), quitada_por = v_yo
   where adquisicion_id = p_id and quitada_en is null;
  -- La que completaba queda como parcial si ya no alcanza. Se mira ella entera contra sus OC, y no solo su
  -- parte de esta: con dos OC, los 40 que faltaban en una se le repartían a la otra y pasaba por completa.
  -- La que ya cobra lo que sí llegó de una OC cerrada no espera nada (20270122100500).
  -- En otra moneda que la OC no se sabe cuánto cubre (`facturado` en cero): esa no se toca.
  update public.adquisiciones_ordenes_compra l set parcial = true
    from public.adquisiciones a, public.compras_facturadas(v_partes, null) f
   where a.id = l.adquisicion_id and a.estado = 'REGISTRADA' and l.quitada_en is null and not l.parcial
     and f.orden_compra_id = l.orden_compra_id and f.facturado > 0
     and not public.lo_facturado_es_lo_que_llego(f.orden_compra_id, f.facturado)
     and coalesce((select x.diferencia from public.facturas_frente_a_sus_compras(array[a.id]) x), f.facturado - f.total) < -1;
  perform set_config('metalwork.corrigiendo', '', true);
  perform set_config('metalwork.anulando_adquisicion', '', true);
  -- Suelta lo que había tomado de las boletas y de los pagos a cuenta de sus OC. Si lo pagado a
  -- cuenta ya no calza con la factura que queda, lo que está mal es eso: se dice cuál y quién lo destraba.
  begin
    perform public.conciliar_pago_directo(v_compras);
  exception when check_violation then
    raise exception '% no se anuló: sin ese comprobante, lo que Tesorería ya pagó a cuenta no calza con %. Antes, revisa esa factura o pídele que anule el pago a cuenta. Anulado, quedaría así: %', v_que,
      coalesce(array_to_string(v_otras, ' o '), 'las demás facturas'), sqlerrm using errcode = 'check_violation';
  end;
  if exists (select 1 from public.pagos_adquisicion x where x.adquisicion_id = p_id and x.anulado_en is null) then
    raise exception '% todavía tiene un pago tomado que no se pudo soltar: no se anuló. Avisa al administrador del sistema.', v_que
      using errcode = 'check_violation';
  end if;

  if v_adq.estado = 'REGISTRADA' then
    -- Lo soltado puede haber pasado ya a otra factura con saldo: se dice a cuál. Lo demás sigue pagado.
    for v_t in select t.a_cuenta, t.monto, t.pagos, t.ocs, cardinality(t.ocs) as n
                 from jsonb_to_recordset(v_tomas) t(a_cuenta boolean, monto numeric, pagos uuid[], ocs text[]) loop
      select coalesce(sum(y.pasa), 0), array_agg(distinct 'la ' || a.numero_documento) into v_paso, v_otras
        from (select x.adquisicion_id, sum(x.monto) - coalesce((v_antes->>(x.adquisicion_id || '/' || x.pago_orden_compra_id))::numeric, 0) as pasa
                from public.pagos_adquisicion x
               where x.anulado_en is null and x.pago_orden_compra_id = any(v_t.pagos)
               group by x.adquisicion_id, x.pago_orden_compra_id) y
        join public.adquisiciones a on a.id = y.adquisicion_id
       where y.pasa > 0;
      v_dice := v_dice || ' Los ' || public.texto_monto(v_adq.moneda, v_t.monto) || ' que ya pagaste de '
        || case when v_t.n = 1 then v_t.ocs[1] else array_to_string(v_t.ocs[1:v_t.n - 1], ', ') || ' y ' || v_t.ocs[v_t.n] end
        || case when v_paso >= v_t.monto then ' pasan a ' || array_to_string(v_otras, ' y ') || '.'
                when v_paso > 0 then ' siguen pagados: ' || public.texto_monto(v_adq.moneda, v_paso) || ' pasan a ' || array_to_string(v_otras, ' y ')
                                     || ' y lo demás lo toma la factura que siga.'
                when v_t.a_cuenta then ' siguen a cuenta del proveedor: los descuenta la primera factura suya con saldo.'
                else ' siguen pagados en ' || case when v_t.n = 1 then 'ella' else 'ellas' end || ': los toma la factura buena cuando se registre.' end;
    end loop;
    -- Lleva a la fila tachada: en «Por pagar» ya no está.
    perform public.notificar_a_permiso('tesoreria.registrar_pagos',
      case when v_tomado >= v_adq.total then 'Comprobante anulado: ' else 'Ya no se paga: ' end || v_adq.numero_documento,
      v_adq.proveedor || ' · ' || public.texto_monto(v_adq.moneda, v_adq.total) || '.' || v_dice
        || ' Contabilidad anuló el comprobante: '
        || case when char_length(v_motivo) > 200 then regexp_replace(left(v_motivo, 200), '\s+\S*$', '') || '…' else v_motivo end,
      '/adquisiciones?vista=facturas#' || p_id, 'adquisiciones', p_id, v_yo);
  end if;
  return p_id;
end;
$function$;
comment on function public.anular_adquisicion(uuid, text) is
  'Contabilidad anula con su motivo un comprobante de compra mal registrado, o descarta un borrador. Solo sin pagos ni notas de crédito. Suelta sus OC y deja libre su número; la fila queda como evidencia y no vuelve atrás.';
revoke all on function public.anular_adquisicion(uuid, text) from public, anon;
grant execute on function public.anular_adquisicion(uuid, text) to authenticated;

-- La borraba quien entrara directo a la base: la aplicación no puede, pero la fila promete quedar como evidencia.
create or replace function public.fn_adquisicion_no_se_borra()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  raise exception 'El comprobante % no se borra: se anula, con su motivo, en Adquisiciones, y queda como evidencia.', old.numero_documento
    using errcode = 'check_violation';
end;
$function$;
revoke all on function public.fn_adquisicion_no_se_borra() from public, anon, authenticated;
drop trigger if exists trg_adquisicion_no_se_borra on public.adquisiciones;
create trigger trg_adquisicion_no_se_borra before delete on public.adquisiciones
  for each row execute function public.fn_adquisicion_no_se_borra();

-- 3. Las frases que cambian en funciones que también tocan otras entregas --------------------------------
-- Se cambia la frase y no la función entera, para no pisar lo que otra le haya puesto.
do $$
declare
  v record;
  v_def text;
begin
  for v in
    select * from (values
      -- Solo esa función pasa una fila a ANULADA, y la anulada ya no se mueve.
      ('public.fn_proteger_adquisicion()',
       $f$  if tg_op = 'UPDATE' then
    if old.estado <> 'BORRADOR'$f$,
       $f$  if tg_op = 'INSERT' and new.estado = 'ANULADA' then
    raise exception 'Un comprobante no se registra ya anulado.' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and old.estado = 'ANULADA' then
    raise exception 'El comprobante % está anulado: queda como evidencia y no se cambia.', old.numero_documento using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.estado = 'ANULADA' then
    -- La fila se congela como estaba: solo cambian el estado, su OC y quién, cuándo y por qué.
    -- La marca la puede escribir una sesión: vale solo dentro de la función, que corre como dueña.
    if current_user in ('authenticated', 'anon', 'service_role')
       or current_setting('metalwork.anulando_adquisicion', true) is distinct from old.id::text
       or (to_jsonb(new) - '{estado,orden_compra_id,anulada_en,anulada_por,motivo_anulacion,actualizado_en}'::text[])
          is distinct from (to_jsonb(old) - '{estado,orden_compra_id,anulada_en,anulada_por,motivo_anulacion,actualizado_en}'::text[]) then
      raise exception 'Un comprobante se anula con su motivo, en Adquisiciones.' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.estado <> 'BORRADOR'$f$),
      -- La que se anula no busca par ni RUC: se congela con lo que tenía.
      ('public.fn_adquisicion_factura_unica()',
       $f$  if not (public.es_admin() or public.tiene_permiso('adquisiciones.registrar')) then return new; end if;
$f$,
       $f$  if not (public.es_admin() or public.tiene_permiso('adquisiciones.registrar')) then return new; end if;
  if new.estado = 'ANULADA' then return new; end if;
$f$),
      ('public.fn_adquisicion_anota_ruc()',
       $f$begin
  new.ruc_proveedor := nullif($f$,
       $f$begin
  if new.estado = 'ANULADA' then return new; end if;
  new.ruc_proveedor := nullif($f$),
      -- El número de la anulada está libre.
      ('public.fn_adquisicion_factura_unica()',
       $f$       and a.tipo <> 'OTRO'
       and a.id is distinct from new.id$f$,
       $f$       and a.tipo <> 'OTRO' and a.estado <> 'ANULADA'
       and a.id is distinct from new.id$f$),
      ('public.fn_adquisicion_factura_unica()',
       $f$not exists (select 1 from public.adquisiciones x where x.documento_compra_id = d.id)$f$,
       $f$not exists (select 1 from public.adquisiciones x where x.documento_compra_id = d.id and x.estado <> 'ANULADA')$f$),
      ('public.fn_adquisicion_factura_unica()',
       $f$from public.adquisiciones a where a.documento_compra_id = d.id
$f$,
       $f$from public.adquisiciones a where a.documento_compra_id = d.id and a.estado <> 'ANULADA'
$f$),
      -- Su anexo vuelve a esperar que se registre la buena, o que Logística lo anule.
      ('public.factura_del_anexo(uuid)',
       $f$        join public.adquisiciones a on a.id = m.id
$f$,
       $f$        join public.adquisiciones a on a.id = m.id and a.estado <> 'ANULADA'
$f$),
      ('public.anexos_de_la_factura(adquisiciones)',
       $f$begin
  return query$f$,
       $f$begin
  -- La anulada ya no es la de ningún anexo.
  if p_factura.estado = 'ANULADA' then return; end if;
  return query$f$),
      ('public.situacion_de_facturas_anexadas(uuid[])',
       $f$             and a.tipo <> 'OTRO'
           where d.id = x.id and not coalesce($f$,
       $f$             and a.tipo <> 'OTRO' and a.estado <> 'ANULADA'
           where d.id = x.id and not coalesce($f$),
      ('public.fn_parte_con_boleta_valida()',
       $f$              where public.clave_numero_comprobante(a.numero_documento) = public.clave_numero_comprobante(new.numero_documento)
$f$,
       $f$              where a.estado <> 'ANULADA'
                and public.clave_numero_comprobante(a.numero_documento) = public.clave_numero_comprobante(new.numero_documento)
$f$),
      -- Al anularse ya se repartió una vez, por la factura: otra por cada OC que suelta tardaba 17 s con catorce.
      ('public.fn_factura_toma_el_anticipo_del_ruc()',
       $f$    select * into v_adq from public.adquisiciones where id = new.adquisicion_id;
$f$,
       $f$    select * into v_adq from public.adquisiciones where id = new.adquisicion_id;
    if v_adq.estado = 'ANULADA' then return null; end if;
$f$),
      -- Quien la tenía abierta al anularla se entera de que ya no está.
      ('public.corregir_factura_compra(uuid,uuid,text,text,text,jsonb)',
       $f$  if v_adq.estado <> 'REGISTRADA' then
    raise exception 'El comprobante % está en borrador$f$,
       $f$  if v_adq.estado = 'ANULADA' then
    raise exception 'El comprobante % ya está anulado: no se corrige. Si va, regístralo de nuevo.', v_adq.numero_documento
      using errcode = 'check_violation';
  end if;
  if v_adq.estado <> 'REGISTRADA' then
    raise exception 'El comprobante % está en borrador$f$),
      ('public.registrar_pago_factura(uuid,uuid,date,numeric,text,text,uuid,numeric)',
       'Esa factura todavía no está registrada en Adquisiciones.',
       'Esa factura todavía no está registrada en Adquisiciones, o Contabilidad la anuló: recarga la pantalla.'),
      ('public.registrar_nota_credito(uuid,uuid,text,date,numeric,text,uuid,text,text)',
       'Esa factura todavía no está registrada en Adquisiciones.',
       'Esa factura todavía no está registrada en Adquisiciones, o Contabilidad la anuló: recarga la pantalla.'),
      ('public.descontar_nota_credito(uuid,uuid,numeric)',
       'Esa factura todavía no está registrada en Adquisiciones.',
       'Esa factura todavía no está registrada en Adquisiciones, o Contabilidad la anuló: recarga la pantalla.'),
      -- Ahora sí hay a quién pedirle que la quite: también el borrador.
      ('public.motivo_para_no_anular_compra(uuid)',
       'que la corrija para quitarle esta OC antes de anularla.',
       'que la anule si no va, o la corrija para quitarle esta OC, y después se anula.'),
      ('public.rechazar_compra(uuid,text)',
       $f$    -- El borrador no se corrige (se completa): a Contabilidad no se le puede pedir que le quite la OC.
$f$,
       $f$    -- El borrador no se corrige (se completa), pero sí se anula.
$f$),
      ('public.rechazar_compra(uuid,text)',
       $f$then 'Pídele a Logística que corrija la compra y después apruébala.'$f$,
       $f$then 'Pídele a Contabilidad que anule antes ese borrador; o a Logística que corrija la compra, y después apruébala.'$f$),
      ('public.rechazar_compra(uuid,text)',
       'que corrija antes la factura y le quite esta OC; o',
       'que corrija antes la factura y le quite esta OC, o que la anule si no va; o')
    ) x(firma, vieja, nueva)
  loop
    v_def := replace(pg_get_functiondef(v.firma::regprocedure), E'\r', '');
    continue when position(v.nueva in v_def) > 0;
    if (char_length(v_def) - char_length(replace(v_def, v.vieja, ''))) / char_length(v.vieja) <> 1 then
      raise exception '% cambió: no tiene la frase que conoce el repositorio. Revisarla a mano antes de seguir.', v.firma;
    end if;
    execute replace(v_def, v.vieja, v.nueva);
  end loop;
end $$;
