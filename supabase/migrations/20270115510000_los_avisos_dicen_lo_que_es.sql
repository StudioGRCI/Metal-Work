-- =============================================================================
-- LOS AVISOS DICEN LO QUE ES, Y LLEVAN A DONDE ES
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-23: «valida en otro hilo las notificaciones». Se leyeron
-- los 4 285 avisos que nacen al correr todas las pruebas, y se abrió cada clase
-- con la cuenta que la recibe. Lo que se corrige aquí es del texto y del enlace:
--
--   · Textos mal armados: «Transportes S.A.C.. Emite…», el motivo pegado a la
--     frase siguiente sin punto, la descripción cortada a media palabra, «Venta
--     registrado», «2 subcontrato(s)», «logro 100. %», «Lo que habías observado:
--     sin observación».
--   · Textos que ya no son verdad: las etapas y sus fechas las pone Recursos
--     Humanos, no Diseño; el supervisor no abre «la hoja de su área» de la orden;
--     a la unidad con su factura no le falta facturar, le falta marcarla; una OT
--     con la salida ya liberada no le pide a Tesorería liberarla; el seguro que
--     se carga ya vencido no se le pide pagar a Tesorería.
--   · Enlaces que no llegaban a lo suyo: el plano sin su código, el código nuevo
--     a una lista donde todavía no está, el pago del servicio con el número del
--     pago en vez del de la orden, el requerimiento anulado y el préstamo
--     repuesto a la lista que no los muestra.
--   · El recordatorio de lo vencido dice todo lo que sigue vencido, no solo lo
--     que cumplió dos días: así el último vale por los anteriores, y cuando ya no
--     queda nada vencido se da por leído.
--   · Unir o corregir un material cerraba, junto con «Material nuevo…», el aviso
--     que en ese mismo paso se le mandaba a quien hizo la orden de compra.
--   · El aviso ya leído que vuelve a quedar sin leer con algo nuevo no llegaba al
--     celular: ahora sale otra vez.
--   · Avisos sin quién los atienda: la respuesta de Tesorería, la OT enlazada y
--     la anulación del trámite iban a quien lo pidió aunque ya no tuviera cuenta
--     o hubiera cambiado de puesto; ahora van a su puesto.
--   · La observación de una OT dirigida a Almacén llevaba a la OT, que su cuenta
--     no abre: ahora el aviso trae la observación y a quién decirle que ya está.
--
-- Cada función se corrige sobre la que hay en la base, por el trozo exacto que
-- cambia: si alguien la corrigió a mano y el trozo ya no está, se detiene con el
-- nombre de la función en vez de pisarla.
-- Idempotente. Va después de 20270115500000. Check 597.
-- =============================================================================

-- 1. El texto de un aviso, bien puntuado ------------------------------------------------------

-- Una descripción larga, entera o cortada en un espacio, y cerrada con su punto.
create or replace function public.resumen_para_aviso(p_texto text, p_largo integer default 160)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
    when x.t is null then ''
    when char_length(x.t) <= p_largo then public.con_punto_final(x.t)
    else rtrim(case when left(x.t, p_largo) ~ '\s' then regexp_replace(left(x.t, p_largo), '\s+\S*$', '')
                    else left(x.t, p_largo - 1) end, ' .,;:') || '…'
  end
  from (select nullif(btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g')), '') as t) x;
$$;
revoke all on function public.resumen_para_aviso(text, integer) from public, anon, authenticated;

-- «S.A.C..» y «¿Llegó?.» salen de pegar una frase detrás de un nombre o de un
-- texto que ya traía su signo. Se arregla en un solo sitio, al nacer el aviso.
create or replace function public.fn_aviso_bien_puntuado()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  new.cuerpo := btrim(regexp_replace(regexp_replace(new.cuerpo, '(?<!\.)\.\.(?!\.)', '.', 'g'), '([!?])\.(?!\.)', '\1', 'g'));
  return new;
end;
$$;
revoke all on function public.fn_aviso_bien_puntuado() from public, anon, authenticated;

drop trigger if exists trg_aviso_bien_puntuado on public.notificaciones;
create trigger trg_aviso_bien_puntuado
  before insert on public.notificaciones
  for each row when (new.cuerpo is not null) execute function public.fn_aviso_bien_puntuado();

-- El aviso ya leído que vuelve a «sin leer» con algo nuevo (llegaron más archivos
-- DXF, la cotización salió del archivo) sonaba en la campana y no en el celular:
-- el disparador del envío solo miraba los que nacen.
drop trigger if exists trg_aviso_reabierto_al_celular on public.notificaciones;
create trigger trg_aviso_reabierto_al_celular
  after update of leida_en on public.notificaciones
  for each row when (old.leida_en is not null and new.leida_en is null)
  execute function public.fn_aviso_al_celular();

-- A quién se le avisa de lo que pidió una persona: a ella, si su cuenta sigue
-- activa y su puesto todavía lo lleva; si no, a quienes lo llevan hoy.
create or replace function public.quien_sigue_con_esto(p_usuario uuid, p_permiso text)
returns table (id uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  with del_puesto as (
    select u.id from public.usuarios u
      join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = p_permiso
     where u.activo
  ), quien as (
    select u.id from public.usuarios u join public.roles r on r.id = u.rol_id
     where u.id = p_usuario and u.activo and (r.codigo = 'ADMIN' or exists (select 1 from del_puesto d where d.id = u.id))
  )
  select q.id from quien q
  union all
  select d.id from del_puesto d where not exists (select 1 from quien);
$$;
revoke all on function public.quien_sigue_con_esto(uuid, text) from public, anon, authenticated;

-- 2. Corregir cada función por su trozo -------------------------------------------------------

create or replace function pg_temp.corregir(p_funcion text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $$
declare
  f record;
  v_veces integer;
  v_con integer := 0;
  v_def text;
begin
  -- Algunas tienen más de una versión (la de antes llama a la nueva): se corrige
  -- la que lleva el trozo, y tiene que ser una sola.
  for f in select replace(pg_get_functiondef(p.oid), E'\r', '') as def from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname = p_funcion loop
    if position(p_nuevo in f.def) > 0 then
      return;
    end if;
    v_veces := (length(f.def) - length(replace(f.def, p_viejo, ''))) / length(p_viejo);
    v_con := v_con + v_veces;
    if v_veces = 1 then
      v_def := f.def;
    end if;
  end loop;
  if v_con <> 1 then
    raise exception 'La función % de la base no es la que conoce el repositorio (el trozo «%…» está % veces): revísala antes de aplicar esta migración.',
      p_funcion, left(p_viejo, 60), v_con;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$$;

do $corregir$
begin
  -- El motivo, con su punto antes de la frase que sigue ---------------------------------------
  perform pg_temp.corregir('anular_orden_compra',
    $v$v_motivo || case when v_c.origen = 'DIRECTA'$v$,
    $n$public.con_punto_final(v_motivo) || case when v_c.origen = 'DIRECTA'$n$);
  -- `rechazar_compra` no va aquí: la 20270105100000 la reemplaza entera y ya le pone el punto.
  perform pg_temp.corregir('observar_reporte_diario',
    $v$left(v_motivo, 200) || ' Corrígelo y súbelo de nuevo.'$v$,
    $n$public.resumen_para_aviso(v_motivo, 200) || ' Corrígelo y súbelo de nuevo.'$n$);
  perform pg_temp.corregir('ot_anotar_que_no_se_puso_al_dia',
    $v$Motivo: ' || v_motivo
                   || ' Lo que cada área$v$,
    $n$Motivo: ' || public.con_punto_final(v_motivo)
                   || ' Lo que cada área$n$);

  -- Lo que se cortaba a media palabra, y lo que decía que no había nada que decir -------------
  perform pg_temp.corregir('fn_ot_avisa_de_alta',
    $v$left(coalesce(new.descripcion, ''), 160) || '. Registrada por '$v$,
    $n$public.resumen_para_aviso(new.descripcion) || ' Registrada por '$n$);
  perform pg_temp.corregir('fn_cotizacion_pdf_avisa',
    $v$        format('%s subió la corrección de la %s de %s (versión %s). Lo que habías observado: %s',
               coalesce(v_quien, 'Ventas'), new.numero, coalesce(v_cliente, 'un cliente'), new.version,
               coalesce(old.observacion, 'sin observación')),$v$,
    $n$        format('%s subió la corrección de la %s de %s (versión %s).',
               coalesce(v_quien, 'Ventas'), new.numero, coalesce(v_cliente, 'un cliente'), new.version)
          || coalesce(' Lo que habías observado: ' || nullif(btrim(old.observacion), ''), ''),$n$);

  -- El género, el plural y el porcentaje -------------------------------------------------------
  perform pg_temp.corregir('activos_registrar_transferencia',
    $v$v_que || ' registrado: '$v$,
    $n$v_que || case p_tipo when 'VENTA' then ' registrada: ' else ' registrado: ' end$n$);
  perform pg_temp.corregir('pasar_subcontratista_de_tipo',
    $v$v_n || ' subcontrato(s) en pie. Motivo: '$v$,
    $n$case v_n when 0 then 'Sin subcontratos en pie' when 1 then '1 subcontrato en pie' else v_n || ' subcontratos en pie' end || '. Motivo: '$n$);
  perform pg_temp.corregir('informe_mensual_enviar',
    $v$trim(to_char(v_logro, 'FM990.##'))$v$,
    $n$rtrim(rtrim(to_char(v_logro, 'FM990.00'), '0'), '.')$n$);

  -- El estado de la OT -------------------------------------------------------------------------
  perform pg_temp.corregir('fn_ot_avisa_de_estado',
    $v$left(coalesce(new.descripcion, ''), 160) || '. Ya se pueden repartir los planos y armar las actividades.'$v$,
    $n$public.resumen_para_aviso(new.descripcion) || ' Ya se pueden repartir los planos y armar las actividades.'$n$);
  perform pg_temp.corregir('fn_ot_avisa_de_estado',
    $v$left(coalesce(new.descripcion, ''), 160) || '. Revisen la hoja de su área.',
      v_ruta || '?vista=actividades', 'ordenes_trabajo', new.id, v_yo);$v$,
    $n$public.resumen_para_aviso(new.descripcion) || ' Sus planos y sus etapas les llegan por aviso.',
      v_ruta, 'ordenes_trabajo', new.id, v_yo);$n$);
  -- Con la salida ya liberada (la unidad que vuelve a Terminada, o el acta que se
  -- registra tarde) no se le pide a Tesorería liberarla otra vez. Y la que se cerró
  -- sin que el taller llegara al 100 % la terminó Administración, no el taller.
  perform pg_temp.corregir('fn_ot_avisa_de_estado',
    $v$    perform public.notificar_a_permiso(
      'tesoreria.liberar',
      'Orden ' || new.numero || ' terminada: falta liberar la salida',
      'El taller la dio por terminada. Confirma que el cliente está al día para que la unidad pueda salir.',
      v_ruta, 'ordenes_trabajo', new.id, v_yo);
    perform public.notificar_a_permiso(
      'ordenes.entregar',
      'Orden ' || new.numero || ' terminada',
      'Lista para entregar cuando Tesorería libere la salida.',
      v_ruta, 'ordenes_trabajo', new.id, v_yo);$v$,
    $n$    if not exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = new.id) then
      perform public.notificar_a_permiso(
        'tesoreria.liberar',
        'Orden ' || new.numero || ' terminada: falta liberar la salida',
        case when new.estado_segun is not distinct from 'TRABAJO_TERMINADO' then 'Administración' else 'El taller' end
          || ' la dio por terminada. Confirma que el cliente está al día para que la unidad pueda salir.',
        v_ruta, 'ordenes_trabajo', new.id, v_yo);
    end if;
    if not exists (select 1 from public.ot_entregas a where a.orden_id = new.id) then
      perform public.notificar_a_permiso(
        'ordenes.entregar',
        'Orden ' || new.numero || ' terminada',
        case when exists (select 1 from public.liberaciones_tesoreria l where l.orden_id = new.id)
             then 'Tesorería ya liberó la salida: registra su acta de conformidad al entregarla.'
             else 'Lista para entregar cuando Tesorería libere la salida.' end,
        v_ruta, 'ordenes_trabajo', new.id, v_yo);
    end if;$n$);
  -- La factura se busca por la venta y el número de la unidad: una venta de
  -- varias unidades puede tener facturada una sola.
  perform pg_temp.corregir('fn_ot_avisa_de_estado',
    $v$      'Orden ' || new.numero || ' entregada: falta facturar',
      'La unidad ya salió. Cuando esté la factura, márcala como facturada.',$v$,
    $n$      'Orden ' || new.numero || case when exists (
          select 1 from public.facturas_venta f join public.facturas_venta_unidades fu on fu.factura_id = f.id
           where f.anulada_en is null and f.cotizacion_pdf_id = new.cotizacion_pdf_id and fu.numero_de_unidad = new.numero_de_unidad)
        then ' entregada: márcala como facturada' else ' entregada: falta facturar' end,
      case when exists (
          select 1 from public.facturas_venta f join public.facturas_venta_unidades fu on fu.factura_id = f.id
           where f.anulada_en is null and f.cotizacion_pdf_id = new.cotizacion_pdf_id and fu.numero_de_unidad = new.numero_de_unidad)
        then 'La unidad ya salió y su factura ya está registrada: falta marcar la orden como facturada.'
        else 'La unidad ya salió. Cuando esté la factura, márcala como facturada.' end,$n$);

  -- Quién carga qué: las etapas las pone Recursos Humanos ---------------------------------------
  perform pg_temp.corregir('cargar_codigo_y_ot_de_cotizacion',
    $v$Carga sus planos, materiales y etapas.$v$, $n$Carga sus planos y su lista de materiales.$n$);
  perform pg_temp.corregir('cargar_codigo_y_ot_de_cotizacion',
    $v$format('%s: %s, %s. Diseño cargará sus planos y etapas.', v_codigo, v_cot.carroceria, lower(v_tipo)),
    '/planos', 'ordenes_trabajo', p_orden,$v$,
    $n$format('%s: %s, %s. Diseño cargará sus planos y Recursos Humanos sus etapas.', v_codigo, v_cot.carroceria, lower(v_tipo)),
    '/ordenes/' || p_orden, 'ordenes_trabajo', p_orden,$n$);

  -- Los enlaces -------------------------------------------------------------------------------
  perform pg_temp.corregir('avisar_area_del_plano',
    $v$p_cuerpo, '/planos', 'codigo_planos', p_plano$v$,
    $n$p_cuerpo, '/planos' || coalesce((select '?q=' || replace(replace(replace(replace(replace(replace(p.codigo_interno,
           '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+')
           from public.codigo_planos p where p.id = p_plano), ''), 'codigo_planos', p_plano$n$);
  perform pg_temp.corregir('rrhh_reportar_permiso',
    $v$'/rrhh/observaciones', 'observaciones_personal'$v$,
    $n$'/rrhh/observaciones?mes=' || to_char(v_perm.fecha, 'YYYY-MM'), 'observaciones_personal'$n$);
  perform pg_temp.corregir('pasar_subcontratista_de_tipo',
    $v$case when p_tipo = 'MANO_OBRA' then '/rrhh/subcontratos?vista=subcontratistas' else '/subcontratos?vista=subcontratistas' end$v$,
    $n$case when p_tipo = 'MANO_OBRA' then '/rrhh/subcontratos/contratistas/' else '/subcontratos/contratistas/' end || p_id$n$);
  perform pg_temp.corregir('registrar_pago_servicio',
    $v$'/compras/servicios', 'pagos_orden_servicio'$v$,
    $n$'/compras/servicios#os-' || v_os.id, 'pagos_orden_servicio'$n$);
  -- La orden que se abre es una de las suyas que llevan el material, no el material.
  perform pg_temp.corregir('avisar_material_corregido',
    $v$'/compras/ordenes', 'materiales', p_id, v_yo$v$,
    $n$'/compras/ordenes' || coalesce('#oc-' || (select v.orden_id::text from public.material_ordenes_vivas(p_id) v
                                                    order by (v.creado_por is distinct from r.usuario), v.nombre limit 1), ''), 'materiales', p_id, v_yo$n$);
  perform pg_temp.corregir('prestamo_cerrar_con_su_rq',
    $v$'/almacen/prestamos', 'requerimientos', p_rq$v$,
    $n$'/almacen/prestamos?vista=repuestos', 'requerimientos', p_rq$n$);
  -- El anulado se reconoce por su título: quien anula pasa la fila de antes de anular.
  perform pg_temp.corregir('fn_rq_avisar',
    $v$case when p_a in ('LOGISTICA', 'ALMACEN') then '/requerimientos/atencion'$v$,
    $n$case when p_a in ('LOGISTICA', 'ALMACEN') and p_titulo like 'Requerimiento anulado: %' then '/requerimientos/atencion?vista=todos'
              when p_a in ('LOGISTICA', 'ALMACEN') then '/requerimientos/atencion'$n$);

  -- A quién -----------------------------------------------------------------------------------
  -- Quien compra es quien tiene el permiso, como en `rq_exigir`: la cuenta de
  -- Logística sin su área puesta compraba y no se enteraba.
  perform pg_temp.corregir('fn_rq_avisar',
    $v$else a.codigo = 'LOG' and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.crear')$v$,
    $n$else exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.crear')
                       and not exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.administracion')$n$);
  perform pg_temp.corregir('activos_registrar_poliza',
    $v$    '/activos/' || p_activo, 'activo_polizas', p_id);$v$,
    $n$    '/activos/' || p_activo, 'activo_polizas', p_id)
   where p_hasta >= (now() at time zone 'America/Lima')::date;$n$);
  perform pg_temp.corregir('responder_revision_salida',
    $v$  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select v_revision.solicitado_por,
         case p_estado$v$,
    $n$  -- A quien la pidió, si sigue en su puesto; si no, al puesto: alguien tiene que seguir con la salida.
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select d.id,
         case p_estado$n$);
  perform pg_temp.corregir('responder_revision_salida',
    $v$   where v_revision.solicitado_por is distinct from public.usuario_actual();$v$,
    $n$    from public.quien_sigue_con_esto(v_revision.solicitado_por, 'vehiculos.registrar') d
   where d.id is distinct from public.usuario_actual();$n$);
  perform pg_temp.corregir('vehiculo_enlazar_su_ot',
    $v$    values (v_reg.ingreso_por,
            left('OT enlazada: vehículo de ' || v_quien, 200),
            left('Su ingreso quedó con el código ' || v_codigo || ' y la OT ' || v_ot.numero
                 || '. Sale con el 100 % del avance y el visto de Tesorería, como los demás.', 500),
            '/vehiculos', 'registro_vehiculos', p_registro);$v$,
    $n$    select d.id,
            left('OT enlazada: vehículo de ' || v_quien, 200),
            left('Su ingreso quedó con el código ' || v_codigo || ' y la OT ' || v_ot.numero
                 || '. Sale con el 100 % del avance y el visto de Tesorería, como los demás.', 500),
            '/vehiculos', 'registro_vehiculos', p_registro
      from public.quien_sigue_con_esto(v_reg.ingreso_por, 'vehiculos.registrar') d
     where d.id is distinct from public.usuario_actual();$n$);
  perform pg_temp.corregir('tramites_resolver_anulacion',
    $v$    values (v_t.anulacion_pedida_por,
            left(case when p_aprobar then 'Se anuló el trámite ' else 'No se aprobó anular el trámite ' end || v_t.numero || ' · ' || v_t.asunto, 200),
            left(case when p_aprobar then v_t.motivo_anulacion else v_motivo end, 500),
            '/tramites/' || p_id::text, 'tramites', p_id);$v$,
    $n$    select d.id,
            left(case when p_aprobar then 'Se anuló el trámite ' else 'No se aprobó anular el trámite ' end || v_t.numero || ' · ' || v_t.asunto, 200),
            left(case when p_aprobar then v_t.motivo_anulacion else v_motivo end, 500),
            '/tramites/' || p_id::text, 'tramites', p_id
      from public.quien_sigue_con_esto(v_t.anulacion_pedida_por, 'tramites.gestionar') d
     where d.id is distinct from public.usuario_actual();$n$);
  perform pg_temp.corregir('ssoma_anular_reporte',
    $v$    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    values (v_rep.registrado_por, 'SSOMA anuló tu reporte ' || v_rep.numero, left(btrim(p_motivo), 500),$v$,
    $n$    perform public.ssoma_avisar_a(v_rep.registrado_por, 'SSOMA anuló tu reporte ' || v_rep.numero, btrim(p_motivo),$n$);

  -- Lo que se cerraba de más ------------------------------------------------------------------
  perform pg_temp.corregir('almacen_unir_material',
    $v$n.origen_tabla = 'materiales' and n.origen_id = p_id and n.leida_en is null;$v$,
    $n$n.origen_tabla = 'materiales' and n.origen_id = p_id and n.leida_en is null and n.titulo like 'Material nuevo%';$n$);
  perform pg_temp.corregir('almacen_revisar_material',
    $v$n.origen_tabla = 'materiales' and n.origen_id = p_id and n.leida_en is null;$v$,
    $n$n.origen_tabla = 'materiales' and n.origen_id = p_id and n.leida_en is null and n.titulo like 'Material nuevo%';$n$);

  -- El código que dejó de pasar la entrega: su aviso ya no es verdad.
  perform pg_temp.corregir('avisar_si_el_codigo_pasa_la_entrega',
    $v$      values (v_codigo, 'TERMINO_YA_NO_PASA', (now() at time zone 'America/Lima')::date, 0, clock_timestamp());$v$,
    $n$      values (v_codigo, 'TERMINO_YA_NO_PASA', (now() at time zone 'America/Lima')::date, 0, clock_timestamp());
      update public.notificaciones n set leida_en = now()
       where n.origen_tabla = 'ordenes_trabajo' and n.leida_en is null
         and public.familia_del_aviso(n.origen_tabla, n.titulo) = 'PASA_LA_ENTREGA'
         and starts_with(n.titulo, 'El código ' || v_codigo || ' ');$n$);

  -- La etapa que Recursos Humanos confirma cambiándole algo ya se lo dice «Cambió
  -- la fecha» o «Etapa que pasó a otra área»: «Etapa confirmada» repetía lo mismo.
  perform pg_temp.corregir('fn_etapa_cierra_lo_que_esperaba',
    $v$    if not new.por_confirmar then
      perform public.avisar_area_de_la_etapa(old.area_id$v$,
    $n$    if not new.por_confirmar and (new.area_id, new.inicio_plan, new.fin_plan) is distinct from (old.area_id, old.inicio_plan, old.fin_plan) then
      null;
    elsif not new.por_confirmar then
      perform public.avisar_area_de_la_etapa(old.area_id$n$);
  perform pg_temp.corregir('guardar_etapa_codigo',
    $v$      'En «' || v_nombre || '» de ' || v_codigo || ', ' || v_fechas || '.' || coalesce(' Motivo: ' || v_motivo, ''),
      v_id);
  end if;
  return v_id;$v$,
    $n$      case when v_etapa.por_confirmar then 'Recursos Humanos confirmó la etapa. ' else '' end
        || 'En «' || v_nombre || '» de ' || v_codigo || ', ' || v_fechas || '.' || coalesce(' Motivo: ' || v_motivo, ''),
      v_id);
  end if;
  return v_id;$n$);

  -- La observación de la OT llega a quien puede leerla -----------------------------------------
  -- Almacén no abre las OT: a su gente el aviso le lleva la observación entera
  -- (hasta los 2000 caracteres que admite) y a quién decirle que ya está, y no la
  -- manda a una pantalla que no abre.
  perform pg_temp.corregir('levantar_observacion_ot',
    $v$         format('Para %s: %s', v_area, left(v_texto, 200)),
         '/ordenes/' || p_orden, 'ot_observaciones', v_id$v$,
    $n$         case when a.abre then format('Para %s: %s', v_area, public.resumen_para_aviso(v_texto, 200))
              else format('Para %s: %s Cuando esté, avísale a %s, que la da por resuelta.', v_area,
                          public.con_punto_final(v_texto), coalesce(public.puesto_de(v_yo), 'quien la anotó')) end,
         case when a.abre then '/ordenes/' || p_orden end, 'ot_observaciones', v_id$n$);
  perform pg_temp.corregir('levantar_observacion_ot',
    $v$    join public.roles r on r.id = u.rol_id
   where u.activo
     and u.id <> v_yo$v$,
    $n$    join public.roles r on r.id = u.rol_id
   cross join lateral (select r.codigo = 'ADMIN' or exists (
           select 1 from public.roles_permisos rp where rp.rol_id = r.id and rp.permiso_codigo = 'ordenes.ver') as abre) a
   where u.activo
     and u.id <> v_yo$n$);

  -- El recordatorio de lo vencido -------------------------------------------------------------
  perform pg_temp.corregir('revisar_tiempos_de_entrega',
    $v$hasta que se marque o Diseño cambie la fecha.$v$, $n$hasta que se marque o Recursos Humanos cambie la fecha.$n$);
  perform pg_temp.corregir('revisar_tiempos_de_entrega',
    $v$  v_recordar_cubre uuid[] := '{}';
$v$,
    $n$  v_recordar_cubre uuid[] := '{}';
  v_recordar_fin date[] := '{}';
  v_toca_recordar boolean := false;
$n$);
  perform pg_temp.corregir('revisar_tiempos_de_entrega',
    $v$      continue when public.sumar_dias_habiles(v_ultimo, 2) > v_hoy;
      insert into public.tiempos_entrega_avisos (etapa_id, tipo, fin_plan, fecha, avisados)
      select c.id, 'RECORDATORIO', c.fin, v_hoy, 0 from unnest(e.cubre, e.cubre_fin) c(id, fin)
      on conflict do nothing;
      v_recordar := v_recordar || e.id;
      v_recordar_cubre := v_recordar_cubre || e.cubre;
    end if;
  end loop;
$v$,
    $n$      -- Basta con que a una le toque: el recordatorio las dice todas, y el último
      -- vale por los anteriores (20270115510000).
      v_toca_recordar := v_toca_recordar or public.sumar_dias_habiles(v_ultimo, 2) <= v_hoy;
      v_recordar := v_recordar || e.id;
      v_recordar_cubre := v_recordar_cubre || e.cubre;
      v_recordar_fin := v_recordar_fin || e.cubre_fin;
    end if;
  end loop;

  -- El recordatorio de antes ya no vale: sale uno nuevo, o ya no sigue vencida ninguna.
  if v_toca_recordar or cardinality(v_recordar) = 0 then
    update public.notificaciones n set leida_en = now()
     where n.origen_tabla = 'tiempos_entrega_avisos' and n.leida_en is null
       and public.familia_del_aviso(n.origen_tabla, n.titulo) = 'ETAPAS_VENCIDAS';
  end if;
  if v_toca_recordar then
    insert into public.tiempos_entrega_avisos (etapa_id, tipo, fin_plan, fecha, avisados)
    select c.id, 'RECORDATORIO', c.fin, v_hoy, 0 from unnest(v_recordar_cubre, v_recordar_fin) c(id, fin)
    on conflict do nothing;
  else
    v_recordar := '{}';
    v_recordar_cubre := '{}';
  end if;
$n$);
  -- Al supervisor, con su código si es uno solo.
  perform pg_temp.corregir('revisar_tiempos_de_entrega',
    $v$case when bool_or(d.asigna) then '/rrhh/tiempos-de-entrega?ver=vencidos' else '/planos' end,$v$,
    $n$case when bool_or(d.asigna) then '/rrhh/tiempos-de-entrega?ver=vencidos'
                when count(distinct d.codigo) = 1 then '/planos?q=' || replace(replace(replace(replace(replace(replace(min(d.codigo),
                  '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+')
                else '/planos' end,$n$);
  perform pg_temp.corregir('revisar_entregas_al_cliente',
    $v$  v_recordar text[] := '{}';
$v$,
    $n$  v_recordar text[] := '{}';
  v_recordar_fin date[] := '{}';
  v_toca_recordar boolean := false;
$n$);
  perform pg_temp.corregir('revisar_entregas_al_cliente',
    $v$      continue when public.sumar_dias_habiles(v_ultimo, 2) > v_hoy;
      insert into public.tiempos_entrega_avisos (codigo, tipo, fin_plan, fecha, avisados)
      values (c.codigo, 'ENTREGA_RECORDATORIO', c.fecha_entrega, v_hoy, 0)
      on conflict do nothing;
      v_recordar := v_recordar || c.codigo;
    end if;
  end loop;
$v$,
    $n$      -- Como el de las etapas: basta con que a una le toque, y las dice todas.
      v_toca_recordar := v_toca_recordar or public.sumar_dias_habiles(v_ultimo, 2) <= v_hoy;
      v_recordar := v_recordar || c.codigo;
      v_recordar_fin := v_recordar_fin || c.fecha_entrega;
    end if;
  end loop;

  if v_toca_recordar or cardinality(v_recordar) = 0 then
    update public.notificaciones n set leida_en = now()
     where n.origen_tabla = 'tiempos_entrega_avisos' and n.leida_en is null
       and public.familia_del_aviso(n.origen_tabla, n.titulo) = 'ENTREGAS_VENCIDAS';
  end if;
  if v_toca_recordar then
    insert into public.tiempos_entrega_avisos (codigo, tipo, fin_plan, fecha, avisados)
    select x.codigo, 'ENTREGA_RECORDATORIO', x.fin, v_hoy, 0 from unnest(v_recordar, v_recordar_fin) x(codigo, fin)
    on conflict do nothing;
  else
    v_recordar := '{}';
  end if;
$n$);
end $corregir$;

-- 3. Los avisos que ya salieron, con el enlace corregido --------------------------------------

update public.notificaciones n
   set ruta = '/ordenes/' || n.origen_id
 where n.origen_tabla = 'ordenes_trabajo' and n.titulo = 'Código nuevo en el taller' and n.ruta = '/planos';

update public.notificaciones n
   set ruta = '/compras/servicios#os-' || p.orden_servicio_id
  from public.pagos_orden_servicio p
 where n.origen_tabla = 'pagos_orden_servicio' and p.id = n.origen_id and n.ruta = '/compras/servicios';

update public.notificaciones n
   set ruta = '/compras/ordenes#oc-' || (select v.orden_id from public.material_ordenes_vivas(n.origen_id) v
                                          order by (v.creado_por is distinct from n.usuario_id), v.nombre limit 1)
 where n.origen_tabla = 'materiales' and n.ruta = '/compras/ordenes'
   and exists (select 1 from public.material_ordenes_vivas(n.origen_id));

update public.notificaciones n
   set ruta = '/planos?q=' || replace(replace(replace(replace(replace(replace(p.codigo_interno,
                '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+')
  from public.codigo_planos p
 where n.origen_tabla = 'codigo_planos' and p.id = n.origen_id and n.ruta = '/planos';
