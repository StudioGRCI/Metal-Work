-- =============================================================================
-- LOS AVISOS QUE FALTABAN
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-23: «valida en otro hilo las notificaciones», y sobre la
-- lista de lo que nadie avisaba: «Ok, los 16». La revisión siguió cada paso del
-- taller y encontró dieciséis en los que el siguiente puesto, o el que ya había
-- actuado con lo anterior, se enteraba solo si volvía a mirar la pantalla:
--
--    1. La OT se anula: el taller y Diseño seguían con ella; Administración no
--       sabía que la venta espera otra OT; Ventas no sabía que la suya se cayó; y
--       Requerimientos no sabía que el vehículo que está en la planta ya puede salir.
--    2. Tesorería libera la salida: a quien registra el acta nadie le decía.
--    3. La OT termina con el vehículo en la planta: Requerimientos lo sabía solo
--       si era de garantía, de mantenimiento o la terminaba Administración.
--    4. El cobro de una factura se anula: Contabilidad seguía viéndola cobrada.
--    5. El pago de una OC, de una boleta o de un servicio se anula: Logística le
--       decía al proveedor que ya estaba pagado.
--    6. Gerencia rechaza o anula una OC: se enteraba solo quien la emitió, y el
--       resto de Logística la seguía esperando.
--    7. El comprobante de un servicio adjuntado antes de aprobarlo: al aprobarse,
--       Tesorería no se enteraba de que ya puede pagarlo.
--    8. La venta tiene su OT con código: Contabilidad no sabía que ya se factura.
--    9. El recibo de un subcontratista se anula: Tesorería lo tenía por pagar.
--   10. El pago de una planilla diaria se anula: Recursos Humanos entregaba boletas.
--   11. Recursos Humanos anula un reporte diario: el supervisor creía que contaba.
--   12. El subcontrato se anula o pasa a otra área: el supervisor lo esperaba, y
--       Gerencia, su costo por aprobar.
--   13. La avería que es un riesgo para las personas vuelve porque no quedó bien:
--       SSOMA la daba por resuelta.
--   14. La OT de garantía de un reclamo se anula: Administración le abre otra, y
--       Ventas le cuenta al cliente.
--   15. Tesorería paga el SOAT o el seguro: Administración no sabía que ya rige; y
--       si la póliza se anula, Tesorería la seguía teniendo por pagar.
--   16. El área cambia de responsable con el informe del mes abierto: al nuevo no
--       le llegaba.
--
-- Cada aviso va a quien puede abrir esa pantalla y hacer lo que pide, abre esa
-- fila, y si pide algo se da por leído cuando está hecho (20270115500000). El que
-- contaba lo que se deshizo («OC pagada») se da por leído: ya no es cierto.
--
-- Salen de disparadores propios sobre las tablas, no de cambiar las funciones que
-- las escriben: así avisa también el paso que se dé por otro camino, y ninguna
-- función de otro trabajo se pisa. Un aviso que falla no detiene el paso que lo
-- origina: deja un «warning» en el registro de la base, como fn_avisos_cumplidos.
-- Idempotente. Va después de 20270115510000 y de dos de números menores, que se detiene a pedir:
--   · 20270103100000: al corregir el código de una unidad, sus avisos pasan al nuevo.
--   · 20270104100000: se anula primero el cobro que dejó cobrada la factura.
-- Checks 599, 600 y 601.
-- =============================================================================

do $$ begin
  if to_regprocedure('public.fn_unidad_avisa_su_codigo_corregido()') is null
     or not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.anular_cobro_factura(uuid,text)')
                       and position('canceló la factura contando este' in p.prosrc) > 0) then
    raise exception 'A la base le falta la migración 20270103100000 o la 20270104100000: aplícalas antes.';
  end if;
end $$;

-- 0. Corregir una función por su trozo (la misma ayuda de 20270115510000) ----------------------

create or replace function pg_temp.corregir(p_funcion text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $$
declare
  v_def text;
  v_veces integer;
begin
  select replace(pg_get_functiondef(p.oid), E'\r', '') into v_def from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = p_funcion;
  if v_def is null then
    raise exception 'A la base le falta la función %: aplica antes las migraciones 20270115500000 y 20270115510000.', p_funcion;
  end if;
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_veces := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_veces <> 1 then
    raise exception 'La función % de la base no es la que conoce el repositorio (el trozo «%…» está % veces): revísala antes de aplicar esta migración.',
      p_funcion, left(p_viejo, 60), v_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$$;

-- El que otra transacción está marcando ahora mismo se deja pasar: esperar por él retendría el
-- trabajo de la persona (la misma regla de `cerrar_avisos_cumplidos`).
create or replace function public.dar_por_leidos(p_avisos uuid[])
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.notificaciones a set leida_en = now()
   where a.id in (select n.id from public.notificaciones n
                   where n.id = any (p_avisos) and n.leida_en is null for update skip locked);
$$;
comment on function public.dar_por_leidos(uuid[]) is
  'Da por leídos esos avisos sin esperar por el que otra transacción tiene tomado. Solo la usan los disparadores. Migración 20270115520000.';
revoke all on function public.dar_por_leidos(uuid[]) from public, anon, authenticated;

-- 1. Se anula la OT ---------------------------------------------------------------------------

-- Una sola vez a cada cuenta, con lo que a ella le toca: primero lo que pide algo.
create or replace function public.fn_avisa_ot_anulada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo       constant uuid := public.usuario_actual();
  v_motivo   text;
  v_quien    text;
  v_ruta     constant text := '/ordenes/' || new.id;
  v_codigo   text;
  v_falta_ot boolean := false;
  v_vendedor boolean := false;
  c record;
begin
  begin
    v_motivo := public.resumen_para_aviso(new.motivo_anulacion, 200);
    v_quien := coalesce(public.puesto_de(v_yo), 'La oficina');
    -- El código de la garantía y el mantenimiento es la misma OT: no se repite en el título.
    if new.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA') then
      select public.normalizar_codigo_interno(u.codigo_interno) into v_codigo from public.unidades u where u.id = new.unidad_id;
    end if;

    select q.id, q.numero, q.registrado_por, q.estado::text as estado, q.cantidad_unidades,
           public.con_punto_final(coalesce(cl.razon_social, 'un cliente')) as cliente
      into c
      from public.cotizaciones_pdf q left join public.clientes cl on cl.id = q.cliente_id
     where q.id = new.cotizacion_pdf_id;
    if found then
      -- La misma cuenta con que se da por leído: las OT vivas y las que pasaron a otro comprador.
      v_falta_ot := c.estado = 'APROBADA'
        and (select count(*) from public.ordenes_trabajo o where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA')
            + cardinality(public.ordenes_que_salieron_de_la_cotizacion(c.id, null)) < c.cantidad_unidades;
      v_vendedor := public.quien_registro_la_puede_cancelar(c.id);
    end if;

    -- «Tu reclamo ya tiene su OT» y «Tu cotización ya tiene su código» con esa OT dejaron de ser ciertos.
    perform public.dar_por_leidos(array(select n.id from public.notificaciones n
     where n.leida_en is null
       and ((n.origen_tabla = 'garantia_reclamos' and n.titulo like 'Tu reclamo % ya tiene su OT de garantía ' || new.numero
             and n.origen_id in (select r.id from public.garantia_reclamos r where r.orden_id = new.id))
            or (n.origen_tabla = 'cotizaciones_pdf' and n.origen_id = new.cotizacion_pdf_id
                and n.titulo = 'Tu cotización ya tiene su código' and position(new.numero in n.cuerpo) > 0))));

    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select distinct on (x.usuario) x.usuario, x.titulo, x.cuerpo, x.ruta, x.tabla, x.id
      from (
        -- Administración: la venta sigue aprobada y le falta su OT.
        select 1 as orden, u.id as usuario,
               'Se anuló la OT de la cotización ' || c.numero || ': falta otra' as titulo,
               'La OT ' || new.numero || ' era de ' || c.cliente || ' Motivo: ' || v_motivo
                 || ' Si la venta sigue, sube la OT que la reemplaza.' as cuerpo,
               '/cotizaciones/pdf?estado=APROBADA_SIN_OT#' || c.id as ruta, 'cotizaciones_pdf' as tabla, c.id as id
          from public.usuarios u
          join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'ordenes.crear'
         where v_falta_ot
        union all
        -- Ventas: quien registró la cotización; si ya no está, quien la revisa.
        select 2, u.id, 'Se anuló la OT de ' || case when v_vendedor then 'tu' else 'la' end || ' venta ' || c.numero,
               'La OT ' || new.numero || ' era de ' || c.cliente || ' Motivo: ' || v_motivo
                 || case when v_falta_ot then ' Administración sube otra si la venta sigue.' else '' end,
               -- Sin el filtro de las que esperan OT: subida la otra, la suya ya no estaría ahí.
               case when v_falta_ot then '/cotizaciones/pdf#' || c.id else v_ruta end,
               'cotizaciones_pdf', c.id
          from public.usuarios u
         where c.id is not null
           and case when v_vendedor then u.id = c.registrado_por
                    else exists (select 1 from public.roles_permisos rp
                                  where rp.rol_id = u.rol_id and rp.permiso_codigo = 'cotizaciones.revisar') end
        union all
        -- Garantías: al reclamo le falta otra OT, y Ventas se lo cuenta al cliente.
        select 1, u.id, 'Reclamo ' || r.numero || ': falta otra OT de garantía',
               'Se anuló la OT ' || new.numero || ', que lo atendía. Motivo: ' || v_motivo || ' Ábrele otra o di que no procede.',
               '/garantias/' || r.id, 'garantia_reclamos', r.id
          from public.garantia_reclamos r
          join public.roles_permisos rp on rp.permiso_codigo = 'garantias.atender'
          join public.usuarios u on u.rol_id = rp.rol_id
         where r.orden_id = new.id and r.estado = 'CON_OT'
        union all
        select 2, q.id, 'Se anuló la OT de' || case when q.id = r.registrado_por then ' tu' else 'l' end || ' reclamo ' || r.numero,
               'Era la OT de garantía ' || new.numero || '. Motivo: ' || v_motivo || ' Administración le abre otra.',
               '/garantias/' || r.id, 'garantia_reclamos', r.id
          from public.garantia_reclamos r
          cross join lateral public.quien_sigue_con_esto(r.registrado_por, 'garantias.registrar') q
         where r.orden_id = new.id and r.estado = 'CON_OT'
        union all
        -- El taller y Diseño: los mismos que se enteraron de que venía. La que Gerencia no
        -- llegó a aprobar no la conocían.
        select 3, u.id, 'Orden ' || new.numero || ' anulada' || coalesce(' · ' || v_codigo, ''),
               v_quien || ' la anuló: ya no se trabaja. Motivo: ' || v_motivo, v_ruta, 'ordenes_trabajo', new.id
          from public.usuarios u join public.roles ro on ro.id = u.rol_id
         where old.estado <> 'BORRADOR'
           and (ro.codigo = 'ADMIN'
                or exists (select 1 from public.roles_permisos rp
                            where rp.rol_id = u.rol_id and rp.permiso_codigo in ('produccion.actividades', 'diseno.codigos')))
        union all
        -- Quien la registró y esperaba la aprobación. La que abrió el taller ya lo dice
        -- `fn_ot_del_taller_revisada`.
        select 4, q.id, 'Orden ' || new.numero || ' anulada',
               v_quien || ' no la aprobó. Motivo: ' || v_motivo, v_ruta, 'ordenes_trabajo', new.id
          from public.quien_sigue_con_esto(new.creado_por, 'ordenes.crear') q
         where old.estado = 'BORRADOR' and not coalesce(new.abierta_en_taller, false)
      ) x
      join public.usuarios a on a.id = x.usuario and a.activo
     where x.usuario is distinct from v_yo
     order by x.usuario, x.orden;
  exception when others then
    raise warning 'No se pudo avisar de la OT anulada %: %', new.numero, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_ot_anulada() is
  'La OT que se anula: a Administración si su venta o su reclamo espera otra, a Ventas la suya, y al taller y a Diseño que ya no se trabaja. Migración 20270115520000.';
revoke all on function public.fn_avisa_ot_anulada() from public, anon, authenticated;

drop trigger if exists trg_avisa_ot_anulada on public.ordenes_trabajo;
create trigger trg_avisa_ot_anulada
  after update on public.ordenes_trabajo
  for each row when (old.estado is distinct from new.estado and new.estado = 'ANULADA')
  execute function public.fn_avisa_ot_anulada();

-- 2. El vehículo que está en la planta ya puede salir -------------------------------------------

-- La OT terminó, o se anuló y su unidad no tiene otra. La garantía, el mantenimiento y la que
-- termina Administración ya lo avisan en su función (`dar_por_terminada_la_garantia`,
-- `dar_por_terminada_la_ot`), pero no miran todos los que entraron con otra OT, ya anulada: la
-- primera, ninguno; la segunda, no el que entró con una garantía.
create or replace function public.vehiculo_espera_otra_ot(p_registro uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.registro_vehiculos v
      join public.ordenes_trabajo a on a.id = v.orden_id
      join public.ordenes_trabajo x on x.unidad_id = coalesce(v.unidad_id, a.unidad_id) and x.id <> a.id
     where v.id = p_registro and a.estado = 'ANULADA'
       and x.estado <> 'ANULADA' and not public.orden_garantia_terminada(x.id)
       -- La de fabricación de antes, que quedó sin cerrar, no es la que la reemplaza.
       and (x.tipo_trabajo in ('GARANTIA', 'MANTENIMIENTO') or x.creado_en >= a.creado_en));
$$;
comment on function public.vehiculo_espera_otra_ot(uuid) is
  'El vehículo que entró con una OT que se anuló, si su unidad tiene otra por terminar: vehiculo_lo_que_falta_para_salir no mira la garantía ni el mantenimiento, ni la que reemplaza a una de esas. Solo la usan los avisos. Migración 20270115520000.';
revoke all on function public.vehiculo_espera_otra_ot(uuid) from public, anon, authenticated;

create or replace function public.fn_avisa_vehiculo_ya_puede_salir()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  o          public.ordenes_trabajo%rowtype;
  v_garantia boolean;
  v_de_otra  boolean;
  v_por_que  text;
  r record;
begin
  begin
    -- La garantía se da por terminada en su tabla; el estado de su OT cambia después, o no cambia
    -- si «Entre áreas» lo deja a mano.
    if tg_table_name = 'ot_garantia_terminada' then
      select * into o from public.ordenes_trabajo t where t.id = new.orden_id;
    else
      o := new;
    end if;
    v_garantia := o.tipo_trabajo::text in ('GARANTIA', 'MANTENIMIENTO');
    if tg_table_name = 'ordenes_trabajo' and v_garantia and o.estado = 'TERMINADA'
       and exists (select 1 from public.ot_garantia_terminada g where g.orden_id = o.id) then
      return null;
    end if;
    -- De los que entraron con ella ya avisó la función que la terminó.
    v_de_otra := tg_table_name = 'ot_garantia_terminada'
                 or (o.estado = 'TERMINADA' and o.estado_segun is not distinct from 'TRABAJO_TERMINADO');
    v_por_que := case
      -- Su venta o su reclamo sigue y a Administración se le pidió otra OT.
      when o.estado = 'ANULADA'
           and (exists (select 1 from public.cotizaciones_pdf q where q.id = o.cotizacion_pdf_id and q.estado = 'APROBADA' and q.archivada_en is null)
                or exists (select 1 from public.garantia_reclamos g where g.orden_id = o.id and g.estado = 'CON_OT'))
        then 'Ya no hay trabajo que esperar, salvo que Administración suba otra OT. '
      when o.estado = 'ANULADA' then 'Ya no hay trabajo que esperar. '
      when v_de_otra and o.tipo_trabajo::text = 'GARANTIA' then 'Administración dio por terminada la garantía. '
      when v_de_otra and o.tipo_trabajo::text = 'MANTENIMIENTO' then 'Administración dio por terminado el mantenimiento. '
      when v_de_otra then 'Administración la dio por terminada. '
      when o.estado_segun is not distinct from 'AVANCE_COMPLETO' then 'Las áreas cerraron sus etapas con el código al 100 %. '
      else 'Ya no hay trabajo que esperar. ' end;
    for r in
      select v.id, coalesce(v.placa, v.chasis, v.codigo_interno, v.unidad) as cual,
             (select s.estado from public.registro_vehiculo_revisiones s
               where s.registro_id = v.id order by s.creado_en desc limit 1) as revision,
             -- Lo que exige `solicitar_revision_salida`: sin eso, la pantalla no le deja pedirla.
             exists (select 1 from public.registro_vehiculo_fichas f
                      where f.registro_id = v.id and f.salida_cerrada_en is not null and f.escaneo_ruta is not null) as ficha_lista
        from public.registro_vehiculos v left join public.ordenes_trabajo a on a.id = v.orden_id
       where v.salida_en is null and v.anulado_en is null and v.codigo_interno is not null
         and public.vehiculo_motivo_exige_codigo(v.motivo)
         -- También el que entró con la OT que esta reemplazó: sigue enlazado a la primera.
         and (v.orden_id = o.id or coalesce(v.unidad_id, a.unidad_id) = o.unidad_id)
         and (not v_de_otra or (a.id <> o.id and a.estado = 'ANULADA'
                                and (tg_table_name = 'ot_garantia_terminada' or a.tipo_trabajo::text in ('GARANTIA', 'MANTENIMIENTO'))))
    loop
      -- La misma regla con que se le deja pedir la revisión, sin contar a Tesorería.
      continue when public.vehiculo_lo_que_falta_para_salir(r.id, false) is not null or public.vehiculo_espera_otra_ot(r.id)
                 or r.revision is not distinct from 'PENDIENTE';
      perform public.avisar_a_permiso('vehiculos.registrar',
        case when o.estado = 'ANULADA' then 'Se anuló la OT ' || o.numero
                    || case when r.revision = 'ATENDIDA' then ': su vehículo ya puede salir' else ': pide la revisión de la salida del vehículo' end
             else 'La OT ' || o.numero || ' está terminada' end,
        v_por_que
          || case when r.revision = 'ATENDIDA' then 'Tesorería ya revisó la salida, así que ya puede salir el vehículo ' || public.con_punto_final(r.cual)
                  when r.ficha_lista then 'Pídele a Tesorería la revisión de la salida del vehículo ' || public.con_punto_final(r.cual)
                  else 'Cierra la ficha de salida del vehículo ' || r.cual || ', adjunta su escaneo firmado y pídele a Tesorería la revisión.' end,
        '/vehiculos/' || r.id, 'registro_vehiculos', r.id);
    end loop;
  exception when others then
    raise warning 'No se pudo avisar del vehículo de la OT %: %', o.numero, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_vehiculo_ya_puede_salir() is
  'A Requerimientos (vehiculos.registrar), cuando la OT termina o se anula con su vehículo en la planta y ya no falta más que el visto de Tesorería. Migración 20270115520000.';
revoke all on function public.fn_avisa_vehiculo_ya_puede_salir() from public, anon, authenticated;

drop trigger if exists trg_avisa_vehiculo_ya_puede_salir on public.ordenes_trabajo;
create trigger trg_avisa_vehiculo_ya_puede_salir
  after update on public.ordenes_trabajo
  for each row when (old.estado is distinct from new.estado and new.estado in ('TERMINADA', 'ANULADA'))
  execute function public.fn_avisa_vehiculo_ya_puede_salir();
drop trigger if exists trg_avisa_vehiculo_ya_puede_salir on public.ot_garantia_terminada;
create trigger trg_avisa_vehiculo_ya_puede_salir
  after insert on public.ot_garantia_terminada
  for each row execute function public.fn_avisa_vehiculo_ya_puede_salir();

-- 3. Tesorería liberó la salida: falta el acta --------------------------------------------------

create or replace function public.fn_avisa_salida_liberada()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  o public.ordenes_trabajo%rowtype;
begin
  begin
    select * into o from public.ordenes_trabajo t where t.id = new.orden_id;
    -- La que todavía no termina lo dirá al terminar («Tesorería ya liberó la salida»).
    if not found or o.estado::text not in ('TERMINADA', 'ENTREGADA')
       -- El acta anulada no cuenta. Leída así, sirve antes y después de que la tabla tenga esa columna.
       or exists (select 1 from public.ot_entregas a where a.orden_id = o.id and to_jsonb(a) ->> 'anulada_en' is null)
       -- La garantía y el mantenimiento no piden acta con la regla 7 quitada (`fn_ot_avisa_de_estado`).
       or (o.tipo_trabajo::text in ('GARANTIA', 'MANTENIMIENTO')
           and exists (select 1 from public.reglas_entre_areas g
                        where g.codigo = 'PERMISO_PARA_EL_ESTADO_DE_LA_OT' and g.modo = 'SE_QUITA')) then
      return null;
    end if;
    perform public.notificar_a_permiso('ordenes.entregar',
      'Orden ' || o.numero || ' con la salida liberada: falta el acta',
      case when o.estado::text = 'TERMINADA'
           then 'El cliente está al día: ya se puede entregar. Registra su acta de conformidad al entregarla.'
           else 'La unidad ya salió de la planta. Registra su acta de conformidad.' end,
      '/ordenes/' || o.id, 'ordenes_trabajo', o.id, public.usuario_actual());
  exception when others then
    raise warning 'No se pudo avisar de la salida liberada de la OT %: %', new.orden_id, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_salida_liberada() is
  'A quien registra el acta (ordenes.entregar), cuando Tesorería libera la salida de una OT terminada o entregada que no la tiene. Migración 20270115520000.';
revoke all on function public.fn_avisa_salida_liberada() from public, anon, authenticated;

drop trigger if exists trg_avisa_salida_liberada on public.liberaciones_tesoreria;
create trigger trg_avisa_salida_liberada
  after insert on public.liberaciones_tesoreria
  for each row execute function public.fn_avisa_salida_liberada();

-- 4. Ya se puede facturar -----------------------------------------------------------------------

-- La misma cuenta que «Por facturar» de Contabilidad (`facturacion_pendientes`), sin pedir
-- permiso y de una sola cotización: cada unidad con su OT y su código cuya factura falta o cubre
-- una parte. La archivada no espera factura.
create or replace function public.codigos_por_facturar(p_cotizacion uuid)
returns table (codigo text, unidad integer)
language sql
stable
security definer
set search_path to 'public'
as $$
  select ot.codigo, ot.unidad
    from public.cotizaciones_pdf c
    left join public.cotizaciones_pdf_igv ig on ig.cotizacion_id = c.id
    join lateral (
      select distinct coalesce(o.numero_de_unidad, 1)::integer as unidad, public.normalizar_codigo_interno(u.codigo_interno) as codigo
        from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id
       where o.cotizacion_pdf_id = c.id and o.estado <> 'ANULADA'
         and public.normalizar_codigo_interno(u.codigo_interno) is not null) ot on true
    left join lateral (
      select count(*) as facturas,
             coalesce(sum(p.monto) filter (where f.moneda::text = coalesce(c.moneda::text, 'PEN')), 0) as en_su_moneda,
             coalesce(bool_or(f.moneda::text <> coalesce(c.moneda::text, 'PEN')), false) as en_otra_moneda
        from public.facturas_venta_unidades p join public.facturas_venta f on f.id = p.factura_id
       where f.cotizacion_pdf_id = c.id and f.anulada_en is null and p.numero_de_unidad = ot.unidad) fx on true
   where c.id = p_cotizacion and c.estado::text <> 'ANULADA' and c.archivada_en is null
     and public.cotizacion_fue_aprobada(c.id)
     and (fx.facturas = 0
          or (c.monto_venta is not null and not fx.en_otra_moneda
              and fx.en_su_moneda < public.parte_de_unidad(
                    case when ig.incluye_igv = false then round(c.monto_venta::numeric * 1.18, 2) else c.monto_venta::numeric end,
                    c.cantidad_unidades::integer, ot.unidad) - 0.005));
$$;
comment on function public.codigos_por_facturar(uuid) is
  'Los códigos de una cotización que esperan su factura, con la cuenta de facturacion_pendientes. Solo la usan los avisos. Migración 20270115520000.';
revoke all on function public.codigos_por_facturar(uuid) from public, anon, authenticated;

create or replace function public.avisar_por_facturar(p_orden uuid, p_factura_anulada uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  t record;
begin
  select o.numero, c.id as cotizacion, c.numero as cotizacion_numero, c.cantidad_unidades, f.unidad, f.codigo,
         public.con_punto_final(coalesce(cl.razon_social, 'un cliente')) as cliente
    into t
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
    join public.cotizaciones_pdf c on c.id = o.cotizacion_pdf_id
    left join public.clientes cl on cl.id = c.cliente_id
    join lateral public.codigos_por_facturar(c.id) f
      on f.codigo = public.normalizar_codigo_interno(u.codigo_interno) and f.unidad = coalesce(o.numero_de_unidad, 1)
   where o.id = p_orden and o.estado <> 'ANULADA'
   limit 1;
  -- Ya se dijo y sigue sin leer.
  if not found or exists (select 1 from public.notificaciones n
                           where n.origen_tabla = 'cotizaciones_pdf' and n.origen_id = t.cotizacion and n.leida_en is null
                             and n.titulo = 'Por facturar: ' || t.codigo) then
    return;
  end if;
  perform public.notificar_a_permiso('contabilidad.facturar', 'Por facturar: ' || t.codigo,
    -- Con el número de la OT: por él reconoce 20270103100000 los avisos de un código que se corrige.
    coalesce((select 'Se anuló la factura ' || f.numero || ': la OT ' || t.numero || ' espera otra. Motivo: '
                       || public.resumen_para_aviso(f.motivo_anulacion, 200) || ' '
                from public.facturas_venta f where f.id = p_factura_anulada),
             'La OT ' || t.numero || ' ya tiene su código. ')
      || 'Es de la cotización ' || t.cotizacion_numero
      || case when t.cantidad_unidades > 1 then ' (unidad ' || t.unidad || ' de ' || t.cantidad_unidades || ')' else '' end
      || ', de ' || t.cliente,
    '/contabilidad/facturacion', 'cotizaciones_pdf', t.cotizacion, public.usuario_actual());
end;
$$;
comment on function public.avisar_por_facturar(uuid, uuid) is
  'A Contabilidad (contabilidad.facturar), que la unidad de esa OT ya se puede facturar, si le falta; con la factura que se anuló, si fue por eso. La llama fn_avisa_por_facturar. Migración 20270115520000.';
revoke all on function public.avisar_por_facturar(uuid, uuid) from public, anon, authenticated;

create or replace function public.fn_avisa_por_facturar()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  begin
    case tg_table_name
    when 'ordenes_trabajo' then
      if new.cotizacion_pdf_id is not null and new.unidad_id is not null and new.estado <> 'ANULADA' then
        perform public.avisar_por_facturar(new.id, null);
      end if;
    -- El código que se le quitó a la unidad, o que se le puso después de su OT. Si se corrige, su
    -- aviso ya pasó al nuevo (`fn_unidad_avisa_su_codigo_corregido`, que corre antes).
    when 'unidades' then
      if public.normalizar_codigo_interno(new.codigo_interno) is not distinct from public.normalizar_codigo_interno(old.codigo_interno) then
        return null;
      end if;
      perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', o.cotizacion_pdf_id) from public.ordenes_trabajo o
        where o.unidad_id = new.id and o.cotizacion_pdf_id is not null;
      if public.normalizar_codigo_interno(old.codigo_interno) is null then
        perform public.avisar_por_facturar(o.id, null) from public.ordenes_trabajo o
          where o.unidad_id = new.id and o.cotizacion_pdf_id is not null and o.estado <> 'ANULADA';
      end if;
    -- La factura se anuló: lo que cubría vuelve a esperar la suya.
    when 'facturas_venta' then
      perform public.avisar_por_facturar(o.id, new.id)
         from public.facturas_venta_unidades p
         join public.ordenes_trabajo o on o.cotizacion_pdf_id = new.cotizacion_pdf_id and o.estado <> 'ANULADA'
                                      and coalesce(o.numero_de_unidad, 1) = p.numero_de_unidad
        where p.factura_id = new.id;
    end case;
  exception when others then
    raise warning 'No se pudo avisar de lo que falta facturar (%): %', tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.fn_avisa_por_facturar() from public, anon, authenticated;

-- Sin lista de columnas: el número de la unidad lo puede poner otro disparador.
drop trigger if exists trg_avisa_por_facturar_alta on public.ordenes_trabajo;
create trigger trg_avisa_por_facturar_alta
  after insert on public.ordenes_trabajo
  for each row execute function public.fn_avisa_por_facturar();
drop trigger if exists trg_avisa_por_facturar on public.ordenes_trabajo;
create trigger trg_avisa_por_facturar
  after update on public.ordenes_trabajo
  for each row when (new.cotizacion_pdf_id is distinct from old.cotizacion_pdf_id or new.unidad_id is distinct from old.unidad_id
                     or new.numero_de_unidad is distinct from old.numero_de_unidad)
  execute function public.fn_avisa_por_facturar();
-- El nombre va después de `trg_unidad_avisa_su_codigo_corregido`: corren por orden alfabético.
drop trigger if exists trg_unidad_por_facturar on public.unidades;
create trigger trg_unidad_por_facturar
  after update on public.unidades
  for each row when (new.codigo_interno is distinct from old.codigo_interno)
  execute function public.fn_avisa_por_facturar();
drop trigger if exists trg_avisa_por_facturar on public.facturas_venta;
create trigger trg_avisa_por_facturar
  after update on public.facturas_venta
  for each row when (old.anulada_en is null and new.anulada_en is not null)
  execute function public.fn_avisa_por_facturar();

-- 5. Se anula un cobro, un pago o un recibo -----------------------------------------------------

-- A los mismos que se enteraron de que estaba pagado, y ese aviso se da por leído: ya no es cierto.
create or replace function public.fn_avisa_pago_anulado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      constant uuid := public.usuario_actual();
  v_motivo  text;
  v_importe text;
  v_vuelve  text;
  v_boleta  text := '';
  v_n       integer;
  d record;
begin
  begin
  v_motivo := ' Motivo: ' || public.resumen_para_aviso(new.motivo_anulacion, 200);
  if tg_table_name not in ('planilla_diaria_pagos', 'recibos_honorarios') then
    v_importe := case when new.moneda::text = 'USD' then 'US$ ' else 'S/ ' end || to_char(new.monto, 'FM999G999G990D00');
  end if;

  case tg_table_name
  when 'cobros_factura_venta' then
    select f.numero, f.cliente into d from public.facturas_venta f where f.id = new.factura_id;
    perform public.dar_por_leidos(array(select n.id from public.notificaciones n
     where n.origen_tabla = tg_table_name and n.origen_id = new.id and n.leida_en is null));
    perform public.notificar_a_permiso('contabilidad.facturar', 'Cobro anulado: ' || d.numero,
      -- Con otro cobro que la deja cobrada, este no se anula (20270104100000).
      d.cliente || ' · ' || v_importe || '. La factura vuelve a estar por cobrar.' || v_motivo,
      '/contabilidad/facturacion#' || new.factura_id, tg_table_name, new.id, v_yo);

  when 'pagos_orden_compra', 'pagos_parte_con_boleta' then
    select o.id, o.area_id, o.proveedor, public.nombre_de_oc(o.numero, o.referencia) as nombre
      into d from public.ordenes_compra_materiales o where o.id = new.orden_compra_id;
    if tg_table_name = 'pagos_parte_con_boleta' then
      select coalesce(b.numero_documento || ' · ', '') into v_boleta from public.documentos_compra_material b where b.id = new.documento_compra_id;
    end if;
    -- «OC pagada» cuelga del pago en Logística y de la OC en el área, con el importe en el cuerpo.
    -- El anulado cuelga del pago en los dos: así se cierra el de esa boleta y no el de otra.
    perform public.dar_por_leidos(array(select n.id from public.notificaciones n
     where n.leida_en is null
       and ((n.origen_tabla = tg_table_name and n.origen_id = new.id)
            or (n.origen_tabla = 'ordenes_compra_materiales' and n.origen_id = d.id
                and n.titulo in ('OC pagada: ' || d.nombre, 'Pago a cuenta de una OC: ' || d.nombre,
                                 'Boleta de una parte pagada: ' || d.nombre, 'Pago a cuenta de la boleta de una parte: ' || d.nombre)
                and position(v_importe in n.cuerpo) > 0))));
    v_vuelve := case when tg_table_name = 'pagos_orden_compra' and public.oc_ya_esta_pagada(d.id)
                     then '. La OC sigue pagada con sus otros pagos.' else '. Vuelve a estar por pagar.' end;
    if d.area_id is not null then
      perform public.notificar_al_area_de_la_compra(d.id,
        case when tg_table_name = 'pagos_orden_compra' then 'Pago anulado: ' else 'Pago anulado de la boleta de una parte: ' end || d.nombre,
        d.proveedor || ' · ' || coalesce(v_boleta, '') || v_importe || v_vuelve || v_motivo,
        '/compras/mi-area#oc-' || d.id, tg_table_name, new.id, v_yo);
    else
      perform public.notificar_a_permiso('compras.crear',
        case when tg_table_name = 'pagos_orden_compra' then 'Pago anulado: ' else 'Pago anulado de la boleta de una parte: ' end || d.nombre,
        d.proveedor || ' · ' || coalesce(v_boleta, '') || v_importe || v_vuelve || v_motivo,
        '/compras/ordenes#oc-' || d.id, tg_table_name, new.id, v_yo);
    end if;

  when 'pagos_orden_servicio' then
    select s.id, s.numero, s.proveedor into d from public.ordenes_servicio s where s.id = new.orden_servicio_id;
    perform public.dar_por_leidos(array(select n.id from public.notificaciones n
     where n.origen_tabla = tg_table_name and n.origen_id = new.id and n.leida_en is null));
    perform public.notificar_a_permiso('compras.crear', 'Pago anulado: ' || d.numero,
      d.proveedor || ' · ' || v_importe || '. Vuelve a estar por pagar.' || v_motivo,
      '/compras/servicios#os-' || d.id, tg_table_name, new.id, v_yo);

  when 'planilla_diaria_pagos' then
    select p.id, p.numero into d from public.planillas_diarias p where p.id = new.planilla_id;
    -- El pago de una parte no se le contó a Recursos Humanos: solo cuando todos quedaron pagados.
    if exists (select 1 from public.notificaciones n where n.origen_tabla = 'planillas_diarias' and n.origen_id = d.id
                  and (n.titulo = 'Planilla diaria pagada: ' || d.numero or n.titulo = 'Boletas por entregar: ' || d.numero)) then
      perform public.dar_por_leidos(array(select n.id from public.notificaciones n
       where n.origen_tabla = 'planillas_diarias' and n.origen_id = d.id and n.leida_en is null
         and n.titulo = 'Planilla diaria pagada: ' || d.numero));
      select count(*) into v_n from public.planilla_diaria_personas x where x.planilla_id = d.id and x.pago_id is null;
      -- «Boletas por entregar» sigue: cuando se vuelva a pagar nadie lo manda otra vez.
      perform public.notificar_a_permiso('planilla_diaria.preparar', 'Pago anulado de la planilla ' || d.numero,
        case when v_n = 1 then 'Una persona quedó sin pago: no entregues su boleta'
             else v_n || ' personas quedaron sin pago: no entregues la boleta de cada una' end
          || ' hasta que Tesorería le vuelva a pagar.' || v_motivo,
        '/planilla-diaria/' || d.id, 'planillas_diarias', d.id, v_yo);
    end if;

  when 'activo_pagos' then
    if new.poliza_id is not null then
      select p.id, p.activo_id, p.registrada_por, case p.tipo when 'SOAT' then 'SOAT' else 'seguro' end as que,
             public.activo_en_texto(p.activo_id) as activo
        into d from public.activo_polizas p where p.id = new.poliza_id;
      -- La cuenta de `cerrar_avisos_cumplidos` para «por pagar». El que decía «pagado» lo reemplaza
      -- este (`familia_del_aviso`).
      select case when coalesce(bool_or(g.id is not null and (g.cancela or p.monto is null)), false) or coalesce(sum(g.monto) filter (where g.moneda = p.moneda), 0) >= p.monto
                  then '. Sigue pagado con sus otros pagos.' else '. Tesorería lo tiene otra vez por pagar.' end
        into v_vuelve
        from public.activo_polizas p left join public.activo_pagos g on g.poliza_id = p.id and g.anulado_en is null
       where p.id = d.id group by p.monto;
      insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
      select q.id, 'Pago anulado del ' || d.que || ': ' || d.activo, v_importe || v_vuelve || v_motivo,
             '/activos/' || d.activo_id, 'activo_polizas', d.id
        from public.quien_sigue_con_esto(d.registrada_por, 'activos.gestionar') q where q.id is distinct from v_yo;
    end if;

  when 'recibos_honorarios' then
    select s.numero, b.nombre into d from public.subcontratos s join public.subcontratistas b on b.id = s.subcontratista_id
     where s.id = new.subcontrato_id;
    -- Sin pagos vigentes, que es la única forma de anularlo. Si se le había pedido pagarlo, al
    -- registrarlo o cuando Gerencia aprobó el costo (`subcontratos_decidir_costo`): el que todavía
    -- espera esa aprobación no lo sabe (`fn_aviso_de_recibo_que_espera`).
    if exists (select 1 from public.notificaciones n
                where (n.origen_tabla = 'recibos_honorarios' and n.origen_id = new.id and n.titulo like 'Recibo por honorarios por pagar:%')
                   or (n.origen_tabla = 'subcontratos' and n.origen_id = new.subcontrato_id and n.creado_en >= new.creado_en
                       and n.titulo like 'Recibos por pagar: %')) then
      perform public.notificar_a_permiso('subcontratos.pagar', 'Recibo anulado: ' || new.numero,
        d.nombre || ' · ' || d.numero || ' · neto ' || case when new.moneda::text = 'USD' then 'US$ ' else 'S/ ' end
          || to_char(new.monto_neto, 'FM999G999G990D00') || '. Ya no lo pagues.' || v_motivo,
        '/tesoreria/recibos-por-honorarios', 'recibos_honorarios', new.id, v_yo);
    end if;
  end case;
  exception when others then
    raise warning 'No se pudo avisar de lo anulado en %: %', tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_pago_anulado() is
  'El cobro, el pago o el recibo que se anula: a los mismos que se enteraron de que estaba pagado o por pagar. Migración 20270115520000.';
revoke all on function public.fn_avisa_pago_anulado() from public, anon, authenticated;

do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['cobros_factura_venta', 'pagos_orden_compra', 'pagos_parte_con_boleta', 'pagos_orden_servicio',
                                 'planilla_diaria_pagos', 'activo_pagos', 'recibos_honorarios'] loop
    execute format('drop trigger if exists trg_avisa_pago_anulado on public.%I', v_tabla);
    execute format('create trigger trg_avisa_pago_anulado after update on public.%I for each row '
                   || 'when (old.anulado_en is null and new.anulado_en is not null) execute function public.fn_avisa_pago_anulado()', v_tabla);
  end loop;
end $$;

-- «Vuelve a estar por cobrar» o «por pagar» dejó de ser cierto: se volvió a cobrar o a pagar, o el
-- documento mismo se anuló. El de la planilla lo cierra `cerrar_avisos_cumplidos`, cuando nadie
-- queda sin pago; el del SOAT que se paga otra vez lo reemplaza el nuevo (`familia_del_aviso`).
create or replace function public.fn_ya_no_espera_su_pago()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_avisos uuid[];
  v_doc    uuid;
begin
  begin
  case tg_table_name
  when 'cobros_factura_venta', 'facturas_venta' then
    v_doc := coalesce(to_jsonb(new)->>'factura_id', new.id::text)::uuid;
    v_avisos := array(select n.id from public.notificaciones n join public.cobros_factura_venta x on x.id = n.origen_id
                       where n.origen_tabla = 'cobros_factura_venta' and n.leida_en is null and n.titulo like 'Cobro anulado: %'
                         and x.factura_id = v_doc);
  when 'pagos_orden_compra' then
    v_avisos := array(select n.id from public.notificaciones n join public.pagos_orden_compra x on x.id = n.origen_id
                       where n.origen_tabla = tg_table_name and n.leida_en is null and n.titulo like 'Pago anulado: %'
                         and x.orden_compra_id = new.orden_compra_id);
  when 'pagos_parte_con_boleta', 'documentos_compra_material' then
    v_doc := coalesce(to_jsonb(new)->>'documento_compra_id', new.id::text)::uuid;
    v_avisos := array(select n.id from public.notificaciones n join public.pagos_parte_con_boleta x on x.id = n.origen_id
                       where n.origen_tabla = 'pagos_parte_con_boleta' and n.leida_en is null and n.titulo like 'Pago anulado de la boleta %'
                         and x.documento_compra_id = v_doc);
  when 'ordenes_compra_materiales' then
    v_avisos := array(select n.id from public.notificaciones n
                       where n.leida_en is null and n.titulo like 'Pago anulado%'
                         and ((n.origen_tabla = 'pagos_orden_compra'
                                  and n.origen_id in (select x.id from public.pagos_orden_compra x where x.orden_compra_id = new.id))
                              or (n.origen_tabla = 'pagos_parte_con_boleta'
                                  and n.origen_id in (select x.id from public.pagos_parte_con_boleta x where x.orden_compra_id = new.id))));
  when 'pagos_orden_servicio', 'ordenes_servicio' then
    v_doc := coalesce(to_jsonb(new)->>'orden_servicio_id', new.id::text)::uuid;
    v_avisos := array(select n.id from public.notificaciones n join public.pagos_orden_servicio x on x.id = n.origen_id
                       where n.origen_tabla = 'pagos_orden_servicio' and n.leida_en is null and n.titulo like 'Pago anulado: %'
                         and x.orden_servicio_id = v_doc);
  when 'activo_polizas' then
    v_avisos := array(select n.id from public.notificaciones n
                       where n.origen_tabla = 'activo_polizas' and n.origen_id = new.id and n.leida_en is null
                         and n.titulo like 'Pago anulado del %');
  end case;
  perform public.dar_por_leidos(v_avisos);
  exception when others then
    raise warning 'No se pudo dar por leído el aviso del pago anulado en %: %', tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_ya_no_espera_su_pago() is
  'El cobro o el pago que se registra después de uno anulado, o el documento que se anula: da por leído el aviso que decía que volvía a estar pendiente. Migración 20270115520000.';
revoke all on function public.fn_ya_no_espera_su_pago() from public, anon, authenticated;

do $$
declare
  v text;
begin
  foreach v in array array['cobros_factura_venta', 'pagos_orden_compra', 'pagos_parte_con_boleta', 'pagos_orden_servicio'] loop
    execute format('drop trigger if exists trg_ya_no_espera_su_pago on public.%I', v);
    execute format('create trigger trg_ya_no_espera_su_pago after insert on public.%I for each row '
                   || 'when (new.anulado_en is null) execute function public.fn_ya_no_espera_su_pago()', v);
  end loop;
  foreach v in array array['facturas_venta:anulada_en', 'ordenes_compra_materiales:anulada_en', 'documentos_compra_material:anulado_en',
                           'ordenes_servicio:anulado_en', 'activo_polizas:anulada_en'] loop
    execute format('drop trigger if exists trg_ya_no_espera_su_pago on public.%I', split_part(v, ':', 1));
    execute format('create trigger trg_ya_no_espera_su_pago after update on public.%I for each row '
                   || 'when (old.%2$I is null and new.%2$I is not null) execute function public.fn_ya_no_espera_su_pago()',
                   split_part(v, ':', 1), split_part(v, ':', 2));
  end loop;
end $$;

-- 6. Gerencia rechaza o anula una OC ------------------------------------------------------------

-- A quien la emitió ya le avisa la función: aquí, a los demás que la siguen.
create or replace function public.fn_avisa_compra_caida()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      constant uuid := public.usuario_actual();
  v_nombre  text;
  v_anulada constant boolean := new.anulada_en is not null;
begin
  begin
    v_nombre := public.nombre_de_oc(new.numero, new.referencia);
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select u.id, case when v_anulada then 'Compra anulada: ' else 'Compra rechazada: ' end || v_nombre,
           new.proveedor || '. ' || coalesce('La emitió ' || (select nullif(btrim(concat_ws(' ', e.nombres, e.apellidos)), '')
                                                                from public.usuarios e where e.id = new.creado_por) || '. ', '')
             || 'Motivo: ' || public.resumen_para_aviso(case when v_anulada then new.motivo_anulacion else new.motivo_rechazo end, 200),
           case when new.area_id is not null then '/compras/mi-area' else '/compras/ordenes' end,
           'ordenes_compra_materiales', new.id
      from public.usuarios u
     where u.activo and u.id is distinct from v_yo and u.id is distinct from new.creado_por
       and case when new.area_id is not null
                then public.area_del_usuario(u.id) = new.area_id
                     and exists (select 1 from public.roles_permisos rp
                                  where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.directa_area')
                -- Administración también tiene `compras.crear`, pero no lleva las compras (`notificar_a_permiso`).
                else exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'compras.crear')
                     and not exists (select 1 from public.roles_permisos rp
                                      where rp.rol_id = u.rol_id and rp.permiso_codigo = 'requerimientos.administracion') end;
  exception when others then
    raise warning 'No se pudo avisar de la OC %: %', coalesce(v_nombre, new.id::text), sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_compra_caida() is
  'La OC que Gerencia rechaza o anula: a los demás de Logística, o del área si es de un área. A quien la emitió le avisan rechazar_compra y anular_orden_compra. Migración 20270115520000.';
revoke all on function public.fn_avisa_compra_caida() from public, anon, authenticated;

drop trigger if exists trg_avisa_compra_caida on public.ordenes_compra_materiales;
create trigger trg_avisa_compra_caida
  after update on public.ordenes_compra_materiales
  for each row when ((old.anulada_en is null and new.anulada_en is not null)
                     or (new.aprobacion = 'RECHAZADA' and old.aprobacion is distinct from 'RECHAZADA'))
  execute function public.fn_avisa_compra_caida();

-- 7. La orden de servicio se aprueba con su comprobante ya adjunto -------------------------------

create or replace function public.fn_avisa_comprobante_de_la_os()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  begin
    perform public.notificar_a_permiso('tesoreria.pagar_servicios', 'Comprobante de servicio por pagar: ' || new.numero,
              new.proveedor || ' · ' || initcap(d.tipo) || ' ' || d.numero, '/tesoreria/pagos-de-servicio',
              'documentos_orden_servicio', d.id, public.usuario_actual())
       from public.documentos_orden_servicio d
      where d.orden_servicio_id = new.id and d.anulado_en is null and d.numero is not null
        and d.tipo in ('FACTURA', 'BOLETA', 'RECIBO');
  exception when others then
    raise warning 'No se pudo avisar del comprobante de la %: %', new.numero, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_comprobante_de_la_os() is
  'A Tesorería (tesoreria.pagar_servicios), el comprobante que ya estaba adjunto cuando Gerencia aprobó la OS. El que se adjunta después lo avisa adjuntar_documento_servicio. Migración 20270115520000.';
revoke all on function public.fn_avisa_comprobante_de_la_os() from public, anon, authenticated;

drop trigger if exists trg_avisa_comprobante_de_la_os on public.ordenes_servicio;
create trigger trg_avisa_comprobante_de_la_os
  after update on public.ordenes_servicio
  for each row when (new.aprobacion = 'APROBADA' and old.aprobacion is distinct from 'APROBADA')
  execute function public.fn_avisa_comprobante_de_la_os();

-- 8. Se anula un reporte diario -----------------------------------------------------------------

create or replace function public.fn_avisa_reporte_anulado()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo constant uuid := public.usuario_actual();
begin
  begin
    -- Lo anuló otro: a quien lo subió o, si ya no tiene cuenta, a quien lleva su área y también
    -- sube reportes. El de otra persona no lo abre: le dice de quién era y le abre su lista.
    insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
    select u.id, 'Reporte diario anulado: ' || new.asunto,
           'Del ' || to_char(new.fecha, 'DD/MM/YYYY') || coalesce(', código ' || nullif(btrim(new.codigo_interno), ''), '') || '. '
             || coalesce(public.puesto_de(v_yo), 'La oficina') || ' lo anuló: sus horas y su avance ya no cuentan. Motivo: '
             || public.resumen_para_aviso(new.motivo_anulacion, 200)
             || case when u.id = new.registrado_por then ''
                     else ' Lo subió ' || coalesce((select btrim(r.nombres || ' ' || r.apellidos) from public.usuarios r where r.id = new.registrado_por),
                                                   'alguien') || ', que ya no tiene cuenta.' end,
           '/reportes-diarios' || case when u.id = new.registrado_por then '/' || new.id else '' end, 'reportes_diarios', new.id
      from public.usuarios u
      join public.roles_permisos rp on rp.rol_id = u.rol_id and rp.permiso_codigo = 'reporte_diario.registrar'
     where u.activo and u.id is distinct from v_yo and new.registrado_por is distinct from v_yo
       and u.id = coalesce((select r.id from public.usuarios r where r.id = new.registrado_por and r.activo),
                           (select a.jefe_id from public.areas a where a.id = new.area_id));
  exception when others then
    raise warning 'No se pudo avisar del reporte anulado %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_reporte_anulado() is
  'A quien subió el reporte diario, cuando otra persona se lo anula. Migración 20270115520000.';
revoke all on function public.fn_avisa_reporte_anulado() from public, anon, authenticated;

drop trigger if exists trg_avisa_reporte_anulado on public.reportes_diarios;
create trigger trg_avisa_reporte_anulado
  after update on public.reportes_diarios
  for each row when (old.anulado_en is null and new.anulado_en is not null)
  execute function public.fn_avisa_reporte_anulado();

-- 9. El subcontrato se anula o pasa a otra área --------------------------------------------------

create or replace function public.fn_avisa_subcontrato_que_ya_no_va()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_quien text;
  v_que   text;
begin
  begin
    select s.nombre into v_quien from public.subcontratistas s where s.id = new.subcontratista_id;
    v_que := v_quien || ' ya no hará «' || rtrim(public.resumen_para_aviso(new.descripcion, 120), '.') || '» en ' || new.codigo_interno;
    if new.estado = 'ANULADO' then
      if old.estado = 'VIGENTE' and new.area_id is not null then
        -- Sin el motivo: es texto libre, puede nombrar el costo, y esa pantalla no se lo muestra.
        perform public.avisar_area_del_subcontrato(new.area_id, 'Subcontrato anulado: ' || new.numero,
          v_que || '. Ya no tienes que seguirlo.', new.id);
      end if;
      -- Gerencia tenía su costo por aprobar.
      if old.costo_estado = 'POR_APROBAR' then
        perform public.avisar_a_permiso('subcontratos.aprobar_costo', 'Subcontrato anulado: ' || new.numero,
          v_quien || ' · ' || new.codigo_interno || '. Su costo ya no espera tu aprobación. Motivo: '
            || public.resumen_para_aviso(new.motivo_anulacion, 200),
          '/subcontratos/' || new.id, 'subcontratos', new.id);
      end if;
    else
      -- Al área nueva la avisa `corregir_subcontrato`: aquí, a la que lo tenía. Quien ve todas
      -- las áreas recibe el de la nueva. El que decía «para tu área» ya no es cierto.
      perform public.dar_por_leidos(array(select n.id from public.notificaciones n
       where n.origen_tabla = 'subcontratos' and n.origen_id = new.id and n.leida_en is null
         and (n.titulo like 'Subcontrato para tu área: %'
              -- El que vuelve a su área: la que lo recupera sí tiene que seguirlo.
              or (n.titulo like 'Subcontrato que pasó a otra área: %'
                  and n.usuario_id in (select u.id from public.usuarios u where u.area_id = new.area_id)))));
      insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
      select u.id, 'Subcontrato que pasó a otra área: ' || new.numero,
             v_quien || ' · «' || rtrim(public.resumen_para_aviso(new.descripcion, 120), '.') || '» en ' || new.codigo_interno || '. Ahora lo lleva '
               || coalesce((select a.nombre from public.areas a where a.id = new.area_id), 'otra área') || ': ya no tienes que seguirlo.',
             '/subcontratos/area', 'subcontratos', new.id
        from public.usuarios u
       where u.activo and u.id is distinct from public.usuario_actual() and u.area_id = old.area_id
         and exists (select 1 from public.roles_permisos rp where rp.rol_id = u.rol_id and rp.permiso_codigo = 'subcontratos.area')
         and not exists (select 1 from public.roles_permisos rp
                          where rp.rol_id = u.rol_id and rp.permiso_codigo = 'produccion.cualquier_area');
    end if;
  exception when others then
    raise warning 'No se pudo avisar del subcontrato %: %', new.numero, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_subcontrato_que_ya_no_va() is
  'El subcontrato que se anula o pasa a otra área: al supervisor que lo tenía y, si esperaba su costo, a Gerencia. Migración 20270115520000.';
revoke all on function public.fn_avisa_subcontrato_que_ya_no_va() from public, anon, authenticated;

drop trigger if exists trg_avisa_subcontrato_que_ya_no_va on public.subcontratos;
create trigger trg_avisa_subcontrato_que_ya_no_va
  after update on public.subcontratos
  for each row when ((new.estado = 'ANULADO' and old.estado is distinct from 'ANULADO')
                     or (new.estado = 'VIGENTE' and old.area_id is not null and new.area_id is distinct from old.area_id))
  execute function public.fn_avisa_subcontrato_que_ya_no_va();

-- 10. La avería que es un riesgo para las personas vuelve -----------------------------------------

create or replace function public.fn_avisa_riesgo_que_vuelve()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_titulo constant text := 'Riesgo para las personas: la avería ' || new.numero || ' no quedó bien';
  v_cuerpo text;
begin
  begin
    select coalesce(e.codigo || ' ' || e.descripcion || '. ', '') || public.resumen_para_aviso(new.nota_de_quien_reporto, 250)
             || ' Volvió a Mantenimiento.'
      into v_cuerpo from (select 1) x left join public.equipos e on e.id = new.equipo_id;
    perform public.avisar_a_permiso('ssoma.gestionar', v_titulo, v_cuerpo, '/averias/' || new.id, 'averias', new.id);
    -- Sin cuenta de SSOMA, a Gerencia, como al reportarla.
    if not exists (select 1 from public.usuarios u join public.roles_permisos rp on rp.rol_id = u.rol_id
                    where u.activo and rp.permiso_codigo = 'ssoma.gestionar') then
      perform public.avisar_a_permiso('averias.ver', v_titulo, v_cuerpo || ' No hay cuenta de SSOMA que reciba el riesgo.',
                                      '/averias/' || new.id, 'averias', new.id);
    end if;
  exception when others then
    raise warning 'No se pudo avisar del riesgo que vuelve en %: %', new.numero, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_riesgo_que_vuelve() is
  'A SSOMA, cuando la avería que es un riesgo para las personas no quedó bien y vuelve a Mantenimiento. Migración 20270115520000.';
revoke all on function public.fn_avisa_riesgo_que_vuelve() from public, anon, authenticated;

drop trigger if exists trg_avisa_riesgo_que_vuelve on public.averias;
create trigger trg_avisa_riesgo_que_vuelve
  after update on public.averias
  for each row when (new.riesgo_personas and old.estado = 'CERRADA' and new.estado = 'EN_ATENCION')
  execute function public.fn_avisa_riesgo_que_vuelve();

-- 11. El SOAT y el seguro: se pagan, o se anulan sin pagar -----------------------------------------

create or replace function public.fn_avisa_poliza()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo constant uuid := public.usuario_actual();
  d record;
begin
  begin
    if tg_table_name = 'activo_pagos' then
      if new.poliza_id is null or new.anulado_en is not null then return null; end if;
      select p.id, p.activo_id, p.registrada_por, p.tipo, p.vigente_hasta, public.activo_en_texto(p.activo_id) as activo,
             -- La cuenta de `cerrar_avisos_cumplidos` para «por pagar».
             new.cancela or p.monto is null or x.pagado >= p.monto as pagada,
             case when p.moneda::text = 'USD' then 'US$ ' else 'S/ ' end || to_char(p.monto - x.pagado, 'FM999G999G990D00') as falta
        into d from public.activo_polizas p
        cross join lateral (select coalesce(sum(g.monto), 0) as pagado from public.activo_pagos g
                             where g.poliza_id = p.id and g.anulado_en is null and g.moneda = p.moneda) x
       where p.id = new.poliza_id;
      insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
      select q.id,
             case when d.pagada then case d.tipo when 'SOAT' then 'SOAT pagado: ' else 'Seguro pagado: ' end
                  else 'Pago a cuenta del ' || case d.tipo when 'SOAT' then 'SOAT' else 'seguro' end || ': ' end || d.activo,
             'Tesorería pagó ' || case when new.moneda::text = 'USD' then 'US$ ' else 'S/ ' end || to_char(new.monto, 'FM999G999G990D00')
               || ' y adjuntó su comprobante. ' || case when d.pagada then '' else 'Faltan ' || d.falta || '. ' end
               || case d.tipo when 'SOAT' then 'El SOAT' else 'El seguro' end || ' vence el ' || to_char(d.vigente_hasta, 'DD/MM/YYYY') || '.',
             '/activos/' || d.activo_id, 'activo_polizas', d.id
        from public.quien_sigue_con_esto(d.registrada_por, 'activos.gestionar') q where q.id is distinct from v_yo;
    -- La póliza anulada: a Tesorería, si se le había pedido pagarla. La que ya pagó no se anula.
    elsif exists (select 1 from public.notificaciones n
                   where n.origen_tabla = 'activo_polizas' and n.origen_id = new.id and n.titulo like '% por pagar: %') then
      perform public.avisar_a_permiso('activos.pagar',
        case new.tipo when 'SOAT' then 'SOAT anulado: ' else 'Seguro anulado: ' end || public.activo_en_texto(new.activo_id),
        'Es el de ' || new.aseguradora || ' que estaba por pagar: ya no lo pagues. Motivo: ' || public.resumen_para_aviso(new.motivo_anulacion, 200),
        '/activos/' || new.activo_id, 'activo_polizas', new.id);
    end if;
  exception when others then
    raise warning 'No se pudo avisar de la póliza (%): %', tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_poliza() is
  'El SOAT o el seguro que Tesorería paga, a quien lo registró; el que se anula sin pagar, a Tesorería. Migración 20270115520000.';
revoke all on function public.fn_avisa_poliza() from public, anon, authenticated;

drop trigger if exists trg_avisa_poliza on public.activo_pagos;
create trigger trg_avisa_poliza after insert on public.activo_pagos
  for each row execute function public.fn_avisa_poliza();
drop trigger if exists trg_avisa_poliza on public.activo_polizas;
create trigger trg_avisa_poliza after update on public.activo_polizas
  for each row when (old.anulada_en is null and new.anulada_en is not null) execute function public.fn_avisa_poliza();

-- 12. El área cambia de responsable con su informe abierto -----------------------------------------

-- Al que lo era se le da por leído (`cerrar_avisos_cumplidos`). El informe que se abre en este
-- mismo paso ya le avisó (`informe_mensual_abrir`).
create or replace function public.fn_avisa_informe_al_nuevo_responsable()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  begin
    if new.activo and new.jefe_id is distinct from public.usuario_actual() then
      insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
      select u.id, 'Tu informe mensual ya está abierto',
             new.nombre || ' · ' || public.mes_en_palabras(i.mes) || '. '
               || case when i.vence_el < public.fecha_de_lima(now()) then 'Venció el ' else 'Vence el ' end || to_char(i.vence_el, 'DD/MM/YYYY')
               || '. Ahora te toca a ti; lo que ya estaba escrito sigue ahí.',
             '/mi-informe/' || i.id, 'informes_mensuales', i.id
        from public.informes_mensuales i
        join public.usuarios u on u.id = new.jefe_id and u.activo
       where i.area_id = new.id and i.estado = 'BORRADOR'
         and not exists (select 1 from public.notificaciones n
                          where n.usuario_id = u.id and n.origen_tabla = 'informes_mensuales' and n.origen_id = i.id
                            and n.titulo = 'Tu informe mensual ya está abierto' and n.leida_en is null);
    end if;
  exception when others then
    raise warning 'No se pudo avisar del informe del área %: %', new.codigo, sqlerrm;
  end;
  return null;
end;
$$;
comment on function public.fn_avisa_informe_al_nuevo_responsable() is
  'Al nuevo responsable de un área, los informes mensuales que quedaron abiertos. Migración 20270115520000.';
revoke all on function public.fn_avisa_informe_al_nuevo_responsable() from public, anon, authenticated;

-- El nombre va después de `trg_area_abre_su_informe` y de `trg_avisos_cumplidos`: corren por orden alfabético.
drop trigger if exists trg_el_nuevo_responsable_y_su_informe on public.areas;
create trigger trg_el_nuevo_responsable_y_su_informe
  after update on public.areas
  for each row when (new.jefe_id is not null and new.jefe_id is distinct from old.jefe_id)
  execute function public.fn_avisa_informe_al_nuevo_responsable();

-- 13. Cuándo se dan por leídos, y a cuál reemplazan -------------------------------------------------

do $corregir$
begin
  -- El último vale por el anterior: «terminada», «con la salida liberada» y «entregada» piden la
  -- misma acta; la OT que terminó o se anuló, la misma salida; la avería que vuelve es el mismo riesgo.
  perform pg_temp.corregir('familia_del_aviso',
    $v$      when p_titulo like 'La OT % no se pudo poner al día sola' then 'SIN_PONER_AL_DIA' end$v$,
    $n$      when p_titulo like 'La OT % no se pudo poner al día sola' then 'SIN_PONER_AL_DIA'
      when p_titulo like 'Orden % terminada' or p_titulo like 'Orden % con la salida liberada: falta el acta'
        or p_titulo like 'Orden % entregada: falta el acta' then 'ACTA' end
    when 'registro_vehiculos' then case
      when p_titulo like 'La OT % está terminada' or p_titulo like 'Se anuló la OT %: su vehículo ya puede salir'
        or p_titulo like 'Se anuló la OT %: pide la revisión de la salida del vehículo' then 'PUEDE_SALIR' end
    when 'averias' then case
      when p_titulo like 'Riesgo para las personas: %' then 'RIESGO' end$n$);
  perform pg_temp.corregir('familia_del_aviso',
    $v$      when p_titulo like 'Boletas por entregar: %' then 'BOLETAS' end$v$,
    $n$      when p_titulo like 'Boletas por entregar: %' then 'BOLETAS'
      when p_titulo like 'Pago anulado de la planilla %' then 'PAGO_ANULADO' end$n$);
  -- Cómo va el pago del SOAT o del seguro: vale el último.
  perform pg_temp.corregir('familia_del_aviso',
    $v$      when p_titulo like '% por vencer: %' or p_titulo like 'Venció el %' then 'PLAZO' end
    when 'ordenes_tributo'$v$,
    $n$      when p_titulo like '% por vencer: %' or p_titulo like 'Venció el %' then 'PLAZO'
      when p_titulo like 'SOAT pagado: %' or p_titulo like 'Seguro pagado: %'
        or p_titulo like 'Pago a cuenta del %' or p_titulo like 'Pago anulado del %' then 'PAGO' end
    when 'ordenes_tributo'$n$);

  perform pg_temp.corregir('cerrar_avisos_cumplidos',
    $v$      case when v_acta then 'Orden % entregada: falta el acta' end,
$v$,
    $n$      case when v_acta then 'Orden % entregada: falta el acta' end,
      case when v_acta then 'Orden % con la salida liberada: falta el acta' end,
      case when t.estado = 'ANULADA' then 'OT % emitida en el sistema' end,
$n$);
  perform pg_temp.corregir('cerrar_avisos_cumplidos',
    $v$then 'Una venta volvió a esperar su OT' end
    ];
$v$,
    $n$then 'Una venta volvió a esperar su OT' end,
      case when t.estado <> 'APROBADA' or v_con_ot >= t.cantidad_unidades then 'Se anuló la OT de la cotización %: falta otra' end
    ];
    -- Uno por cada código: el que ya tiene su factura entera, no el primero que la tenga.
    v_sueltos := array(select n.id from public.notificaciones n
     where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null and n.titulo like 'Por facturar: %'
       and not exists (select 1 from public.codigos_por_facturar(p_id) f where n.titulo = 'Por facturar: ' || f.codigo));
$n$);
  perform pg_temp.corregir('cerrar_avisos_cumplidos',
    $v$      case when t.revisada or t.salida_en is not null or t.anulado_en is not null then 'El mantenimiento de la OT %' end
    ];
$v$,
    $n$      case when t.revisada or t.salida_en is not null or t.anulado_en is not null then 'El mantenimiento de la OT %' end
    ];
    -- El de la OT que terminó o se anuló: se le pidió la revisión después de avisar, o el vehículo
    -- volvió a esperar trabajo (la OT se reabrió, o su unidad tiene otra). El que ya estaba
    -- revisado dice «ya puede salir»: ese espera a que salga.
    v_sueltos := array(select n.id from public.notificaciones n
     where n.origen_tabla = p_tabla and n.origen_id = p_id and n.leida_en is null
       and public.familia_del_aviso(n.origen_tabla, n.titulo) = 'PUEDE_SALIR'
       and (t.salida_en is not null or t.anulado_en is not null
            or exists (select 1 from public.registro_vehiculo_revisiones r where r.registro_id = p_id and r.creado_en >= n.creado_en)
            or public.vehiculo_lo_que_falta_para_salir(p_id, false) is not null or public.vehiculo_espera_otra_ot(p_id)));
$n$);
  perform pg_temp.corregir('cerrar_avisos_cumplidos',
    $v$      case when t.estado in ('CERRADO', 'NO_PROCEDE', 'ANULADO') then 'Reclamo %: su unidad está confirmada' end
    ];
$v$,
    $n$      case when t.estado in ('CERRADO', 'NO_PROCEDE', 'ANULADO') then 'Reclamo %: su unidad está confirmada' end,
      case when t.estado <> 'CON_OT' or not exists (select 1 from public.ordenes_trabajo o where o.id = t.orden_id and o.estado = 'ANULADA')
           then 'Reclamo %: falta otra OT de garantía' end
    ];
$n$);

  perform pg_temp.corregir('cerrar_avisos_cumplidos',
    $v$           then 'Planilla diaria por pagar: %' end,
$v$,
    $n$           then 'Planilla diaria por pagar: %' end,
      case when t.anulado_en is not null
             or not exists (select 1 from public.planilla_diaria_personas p where p.planilla_id = p_id and p.pago_id is null)
           then 'Pago anulado de la planilla %' end,
$n$);

  -- La factura nace y después se le ponen sus unidades: la que cierra es la unidad.
  perform pg_temp.corregir('fn_avisos_cumplidos',
    $v$'diseno_evaluaciones', 'facturas_venta' then$v$,
    $n$'diseno_evaluaciones' then$n$);
  perform pg_temp.corregir('fn_avisos_cumplidos',
    $v$  when 'cobros_factura_venta' then
$v$,
    $n$  when 'facturas_venta' then
    perform public.cerrar_avisos_cumplidos('facturas_venta', f.id);
    perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', f.cotizacion_pdf_id);
  when 'facturas_venta_unidades' then
    perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', v.cotizacion_pdf_id)
       from public.facturas_venta v where v.id = f.factura_id;
  when 'cobros_factura_venta' then
$n$);
  perform pg_temp.corregir('fn_avisos_cumplidos',
    $v$    perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', f.cotizacion_pdf_id);
    -- La unidad salió$v$,
    $n$    perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', f.cotizacion_pdf_id);
    -- Pasó a otra venta: a la de antes ya no se le factura.
    if tg_op = 'UPDATE' and old.cotizacion_pdf_id is distinct from new.cotizacion_pdf_id then
      perform public.cerrar_avisos_cumplidos('cotizaciones_pdf', old.cotizacion_pdf_id);
    end if;
    -- La OT terminada se reabrió, o la anulada ya tiene la que la reemplaza: su vehículo vuelve a
    -- esperar. No en los otros pasos: la que termina Administración pasa antes por «En proceso».
    if tg_op = 'INSERT' or new.unidad_id is distinct from old.unidad_id
       or (old.estado::text in ('TERMINADA', 'ENTREGADA', 'FACTURADA')
           and new.estado::text not in ('TERMINADA', 'ENTREGADA', 'FACTURADA', 'ANULADA')) then
      perform public.cerrar_avisos_cumplidos('registro_vehiculos', r.id)
         from public.registro_vehiculos r left join public.ordenes_trabajo a on a.id = r.orden_id
        where r.salida_en is null and r.anulado_en is null
          and (r.orden_id = f.id or coalesce(r.unidad_id, a.unidad_id) = f.unidad_id);
    end if;
    -- La unidad salió$n$);
end $corregir$;

drop trigger if exists trg_avisos_cumplidos on public.facturas_venta_unidades;
create trigger trg_avisos_cumplidos
  after insert or update on public.facturas_venta_unidades
  for each row execute function public.fn_avisos_cumplidos();

-- Lo de Requerimientos que ya estaba hecho antes de hoy: el vehículo revisado o que ya salió.
do $$
declare
  r record;
begin
  for r in select distinct n.origen_id from public.notificaciones n
            where n.leida_en is null and n.origen_tabla = 'registro_vehiculos' and n.origen_id is not null
  loop
    perform public.cerrar_avisos_cumplidos('registro_vehiculos', r.origen_id);
  end loop;
end $$;
