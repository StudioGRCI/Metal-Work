-- =============================================================================
-- PRODUCCIÓN: SIN LOS DXF DE CORTE, Y CON LA CONSULTA DE LAS ÓRDENES DE TRABAJO
-- -----------------------------------------------------------------------------
-- El puesto de Producción pidió dos cosas el 2026-12-02 (observaciones sobre su
-- usuario, por el chat del cliente):
--
--   1. «Los archivos DXF no deben salir en el usuario de Producción, solo en el
--      de Maestranza.» Los DXF son el corte en plasma: los baja Maestranza. Hasta
--      hoy `puede_ver_dxf()` los daba también a Producción, y a ella le llegaba
--      el aviso «DXF nuevos». Desde esta migración los ven Diseño, quien tiene
--      `diseno.ver_dxf` (Gerencia, en consulta) y el supervisor cuya área es
--      Maestranza; el aviso va solo a Maestranza.
--
--   2. «Que se agregue el acceso de las órdenes de trabajo al usuario de
--      Producción.» La Supervisión de Producción, Maestranza y Acabados es un solo
--      puesto (rol SUPERVISOR) y la OT se da por puesto, no por área: recupera
--      `ordenes.listar` y `ordenes.ver`, **solo para consultar**. La migración
--      20261016120000 se los había quitado el 2026-10-15 (decisión de Gerencia:
--      la OT es un documento de Diseño); esto la revierte a pedido del puesto.
--      Lo que sigue sin tener: crear, editar, aprobar, pausar, abrir en el
--      taller, cambiar el estado ni ningún permiso de costos. Los importes de la
--      OT (`ot_presupuestos`, `ot_cierres_costo`, `ot_ventas_anteriores`) piden
--      además `costos.ver` o `cotizaciones.ver_pdf_comercial`, que el supervisor no
--      tiene: no los lee aunque vea la OT. La aplicación le muestra solo el
--      resumen, el expediente y los planos (`acceso-orden.ts`).
--      OJO: ver la OT reabre por la API escrituras que piden `puede_ver_orden` y
--      `produccion.actividades` (que el supervisor ya tenía). La auditoría las
--      encontró: la 20261202110000 cierra confirmar la salida y subir el PDF; las
--      que son de su propia área (recibir y revisar planos de su área, proponer
--      material, el gasto del área por OT, el avance de sus actividades) quedan.
--
-- Es idempotente. Respaldo previo (funciones como estaban, avisos que se
-- marcan leídos y el permiso que se agrega) en migraciones-produccion/
-- respaldo-antes-de-20261202100000-....sql.
-- =============================================================================

-- 1. Quién ve los DXF ---------------------------------------------------------
-- Diseño, Gerencia en consulta, y el supervisor de Maestranza (su propia área:
-- `puede_hoja_de_area` dejaba pasar también a quien ve todas las áreas, como el
-- jefe de producción). `codigo_dxf` y su bucket leen por esta función.
create or replace function public.puede_ver_dxf()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select public.es_admin() or public.tiene_permiso('diseno.codigos') or public.tiene_permiso('diseno.ver_dxf')
      or (public.tiene_permiso('codigos_internos.area')
          and exists (select 1
                        from public.usuarios u
                        join public.areas a on a.id = u.area_id
                       where u.id = public.usuario_actual() and u.activo and a.codigo = 'MTZ'));
$function$;
comment on function public.puede_ver_dxf() is
  'Quién ve y descarga los DXF de corte: Diseño (diseno.codigos), Gerencia en consulta (diseno.ver_dxf) y el supervisor del área de Maestranza. Producción no (2026-12-02).';

-- 2. El aviso «DXF nuevos» va solo a Maestranza ---------------------------------
-- Se cambia el texto de la función viva en vez de copiarla entera: así no se
-- pisa nada que producción tenga distinto, y si la frase no está se detiene.
do $$
declare
  v_def   text;
  v_viejo text := $v$     and (u.area_id in (select a.id from public.areas a where a.codigo in ('MTZ', 'PRD'))
          or exists (select 1 from public.roles_permisos x where x.rol_id = u.rol_id and x.permiso_codigo = 'produccion.cualquier_area'));$v$;
  v_nuevo text := $v$     and u.area_id in (select a.id from public.areas a where a.codigo = 'MTZ');$v$;
begin
  select pg_get_functiondef('public.registrar_dxf_codigo(uuid, text, text, text, uuid)'::regprocedure) into v_def;
  if position(v_viejo in v_def) > 0 then
    v_def := replace(v_def, v_viejo, v_nuevo);
    v_def := replace(v_def, '-- El aviso a los supervisores de Maestranza, que corta, y de Producción, que
  -- ensambla:', '-- El aviso al supervisor de Maestranza, que corta (Producción ya no los ve):');
    execute v_def;
  elsif position(v_nuevo in v_def) = 0 then
    raise exception 'registrar_dxf_codigo no trae ni la frase de antes ni la de ahora: revísala a mano antes de seguir.';
  end if;
end $$;
comment on function public.registrar_dxf_codigo(uuid, text, text, text, uuid) is
  'Diseño registra un DXF (.dxf suelto, o comprimido en .zip, .rar o .7z, hasta 50 MB) ya subido a dxf-codigo/{id}.{ext} para un código interno, y avisa al supervisor de Maestranza: un aviso por envío. Exige diseno.codigos.';

-- Lo que Diseño ve de «quién leyó el aviso»: los DXF ya no van a Producción.
do $$
declare
  v_def   text;
  v_viejo text := $v$     where a.codigo in ('MTZ', 'PRD')$v$;
  v_nuevo text := $v$     where a.codigo = 'MTZ'$v$;
begin
  select pg_get_functiondef('public.quien_subio_y_quien_leyo(text)'::regprocedure) into v_def;
  if position(v_viejo in v_def) > 0 then
    execute replace(v_def, v_viejo, v_nuevo);
  elsif position(v_nuevo in v_def) = 0 then
    raise exception 'quien_subio_y_quien_leyo no trae ni la frase de antes ni la de ahora: revísala a mano antes de seguir.';
  end if;
end $$;
comment on function public.quien_subio_y_quien_leyo(text) is
  'Por cada revisión de plano y cada envío de DXF de un código interno: quién lo subió (su puesto) y cuándo, y por área (la del plano; Maestranza para los DXF) a cuántas cuentas de esa área les llegó el aviso, cuántas lo leyeron y cuándo (la primera y la última lectura). El visto sale del aviso leído; no se guardan descargas. Solo Diseño (diseno.codigos).';

-- Los avisos «DXF nuevos» que Producción tenía sin leer llevaban a un código
-- donde ya no hay nada que bajar: se dan por leídos (no se borran).
update public.notificaciones n
   set leida_en = now()
  from public.usuarios u
  join public.areas a on a.id = u.area_id
 where n.usuario_id = u.id and a.codigo = 'PRD'
   and n.origen_tabla = 'codigo_dxf' and n.leida_en is null;

-- 3. La consulta de las OT para la Supervisión ---------------------------------
insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, p.codigo
  from public.roles r
 cross join (values ('ordenes.listar'), ('ordenes.ver')) as p(codigo)
 where r.codigo = 'SUPERVISOR'
on conflict do nothing;
