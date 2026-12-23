-- El código interno que ya lleva trabajo no se cambia (supervisión del
-- 23/12/2026, punto 03; decisión 5, con su recomendación).
--
-- «Editar OT» deja corregir el código interno de la unidad: a mano salían «04»
-- con cero en vez de «O4», o el correlativo mal escrito. Pero el cambio solo toca
-- la unidad. Los requerimientos, las compras, las horas, las etapas, los planos,
-- los reportes y las facturas guardan el código escrito, y se quedaban con el de
-- antes: la unidad seguía con un código nuevo vacío, con su precio y sin su
-- costo, y todo lo hecho quedaba en un código que ya no era de ninguna unidad.
-- La pantalla decía «OT actualizada» y nada lo avisaba.
--
-- Mover todo al código nuevo no es una corrección: son documentos numerados,
-- facturas y movimientos de caja que no se corrigen a propósito. Así que:
--   * el código que nadie usó todavía se corrige como siempre, y la unidad que no
--     tenía código recibe el suyo como siempre;
--   * el que ya lleva algo vigente no se cambia ni se quita, y el rechazo dice qué
--     tiene. Vale para todos los caminos («Editar OT», la API de Ventas y Diseño, y
--     el administrador): va en un disparador de la unidad;
--   * lo anulado, lo quitado, lo rechazado y la salida que volvió entera no
--     cuentan: ya no son del costo ni del avance de la unidad, y se quedan con el
--     código con que nacieron, como evidencia;
--   * lo corregido se dice: los avisos sin leer pasan al código nuevo y a quien ya
--     leyó el de antes le llega otro, para que nadie siga registrando en él.
--
-- Una migración que algún día renombre un código pasa primero lo que cuelga de él
-- y al final cambia la unidad: entonces el de antes ya no lleva nada y entra.
--
-- Lo que no cubre: el rechazo mira lo que ya está guardado. Un formulario que
-- alguien dejó abierto con el código de antes, o lo que se registra en el mismo
-- instante de la corrección, entra con el código de antes como con cualquier otro
-- que todavía no es de una unidad.
-- Idempotente: funciones y disparadores se vuelven a crear.
-- Entra antes o después de la 20270101100000: la marca «No la lleva» que trae aquella
-- cuenta desde que existe su tabla. Va después de la 20261231100000, que trae el diseño
-- de cada código.
do $$
begin
  if to_regclass('public.codigo_imagenes') is null then
    raise exception 'Falta la migración 20261231100000 (codigo_imagenes): se aplica antes que esta.';
  end if;
end $$;

-- 1. Qué lleva un código -------------------------------------------------------------
-- «5 requerimientos», «2 órdenes de compra», «3 etapas», o null si no lleva nada
-- vigente. Lee por encima del RLS: Diseño, Ventas y Administración no ven todas
-- estas tablas, y la regla vale igual; por eso solo cuenta, y no la llama la gente.
-- El check 630 falla si una tabla nueva guarda un código interno y no se decide
-- aquí si cuenta.
create or replace function public.lo_que_lleva_el_codigo(p_codigo text)
returns text[]
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_codigo constant text := public.normalizar_codigo_interno(p_codigo);
  v_partes text[];
  v_marcas integer;
begin
  -- PLANTA, OFICINA y TODOS LOS ACTIVOS no son de una unidad: lo que llevan no es suyo.
  if v_codigo is null or v_codigo in ('PLANTA', 'OFICINA', 'TODOS LOS ACTIVOS') then
    return null;
  end if;

  select array_agg(rtrim(to_char(x.n, 'FM999G999G990.99'), '.') || ' ' || case when x.n = 1 then x.uno else x.varios end order by x.orden)
    into v_partes
    from (
      select 1 as orden, 'requerimiento' as uno, 'requerimientos' as varios,
             (select count(*) from public.requerimientos r
               where public.normalizar_codigo_interno(r.codigo_interno) = v_codigo and r.estado <> 'ANULADO')::numeric as n
      union all
      select 2, 'orden de compra', 'órdenes de compra',
             (select count(*) from public.ordenes_compra_materiales c
               where public.normalizar_codigo_interno(c.codigo_interno) = v_codigo and c.aprobacion not in ('RECHAZADA', 'ANULADA'))
      union all
      select 3, 'orden de servicio', 'órdenes de servicio',
             (select count(*) from public.ordenes_servicio s
               where public.normalizar_codigo_interno(s.codigo_interno) = v_codigo and s.estado <> 'ANULADA' and s.aprobacion <> 'RECHAZADA')
      union all
      select 4, 'subcontrato', 'subcontratos',
             (select count(*) from public.subcontratos s
               where public.normalizar_codigo_interno(s.codigo_interno) = v_codigo and s.estado <> 'ANULADO')
      union all
      -- La salida que solo dice su destino en palabras toma de ahí el código (como en el costeo).
      select 5, 'salida del almacén', 'salidas del almacén',
             (select count(*) from public.movimientos_materiales m
               where m.tipo in ('SALIDA', 'DESPACHO')
                 and public.normalizar_codigo_interno(coalesce(m.codigo_interno, case when m.unidad_id is null then m.codigo_unidad end)) = v_codigo
                 and m.cantidad > coalesce((select sum(d.cantidad) from public.movimientos_materiales d where d.devolucion_de = m.id), 0))
      union all
      select 6, 'préstamo entre códigos', 'préstamos entre códigos',
             (select count(*) from public.prestamos_entre_codigos p
               where p.estado <> 'ANULADO'
                 and v_codigo in (public.normalizar_codigo_interno(p.codigo_dueno), public.normalizar_codigo_interno(p.codigo_destino)))
      union all
      select 7, 'reporte diario', 'reportes diarios',
             (select count(*) from public.reportes_diarios r
               where public.normalizar_codigo_interno(r.codigo_interno) = v_codigo and r.anulado_en is null)
      union all
      -- Con las que esperan el costo de su persona, como en Códigos internos.
      select 8, 'hora de personal', 'horas de personal',
             (select coalesce(sum(t.horas), 0) from public.tareos t
               where public.normalizar_codigo_interno(t.codigo_interno) = v_codigo and t.anulado_en is null)
             + (select coalesce(sum(l.horas), 0)
                  from public.reportes_diarios r
                  join public.reporte_diario_personal l on l.reporte_id = r.id
                 where public.normalizar_codigo_interno(r.codigo_interno) = v_codigo and r.anulado_en is null
                   and not exists (select 1 from public.tareos t where t.reporte_linea_id = l.id))
      union all
      -- Sin sus subetapas: la etapa no se quita mientras tenga alguna.
      select 9, 'etapa', 'etapas',
             (select count(*) from public.codigo_etapas e
               where public.normalizar_codigo_interno(e.codigo_interno) = v_codigo and e.quitada_en is null and e.padre_id is null)
      union all
      select 10, 'plano', 'planos',
             (select count(*) from public.codigo_planos p
               where public.normalizar_codigo_interno(p.codigo_interno) = v_codigo and p.anulado_en is null)
      union all
      select 11, 'archivo DXF', 'archivos DXF',
             (select count(*) from public.codigo_dxf d
               where public.normalizar_codigo_interno(d.codigo_interno) = v_codigo and d.quitado_en is null)
      union all
      select 12, 'material de Diseño', 'materiales de Diseño',
             (select count(*) from public.codigo_materiales m
               where public.normalizar_codigo_interno(m.codigo_interno) = v_codigo and m.quitado_en is null)
      union all
      select 13, 'inspección de Calidad', 'inspecciones de Calidad',
             (select count(*) from public.calidad_inspecciones i
               where public.normalizar_codigo_interno(i.codigo_interno) = v_codigo and i.anulado_en is null)
      union all
      select 14, 'ingreso de vehículo', 'ingresos de vehículo',
             (select count(*) from public.registro_vehiculos v
               where public.normalizar_codigo_interno(v.codigo_interno) = v_codigo and v.anulado_en is null)
      union all
      -- La factura de varias unidades lleva el código de cada una en su reparto.
      select 15, 'factura de venta', 'facturas de venta',
             (select count(*) from public.facturas_venta f
               where f.anulada_en is null
                 and (public.normalizar_codigo_interno(f.codigo_interno) = v_codigo
                      or exists (select 1 from public.facturas_venta_unidades u
                                  where u.factura_id = f.id and public.normalizar_codigo_interno(u.codigo_interno) = v_codigo)))
      union all
      select 16, 'movimiento de caja', 'movimientos de caja',
             (select count(*) from public.movimientos_caja m
               where public.normalizar_codigo_interno(m.codigo_interno) = v_codigo and m.anulado_en is null)
      union all
      select 17, 'observación de personal', 'observaciones de personal',
             (select count(*) from public.observaciones_personal o
               where public.normalizar_codigo_interno(o.codigo_interno) = v_codigo and o.anulado_en is null)
      union all
      -- El PDF o la imagen que el Tramitador le puso al código.
      select 18, 'diseño de Trámites', 'diseños de Trámites',
             (select count(*) from public.codigo_imagenes i
               where public.normalizar_codigo_interno(i.codigo_interno) = v_codigo and i.quitada_en is null)
      -- No cuentan, y no se quedan huérfanos de nada:
      --   codigo_actividades: el nombre de un trabajo; vive de su reporte, su plano, su
      --     etapa o su subcontrato, que ya cuentan.
      --   codigo_interno_cierres: el costeo cerrado tiene su propio candado
      --     (fn_unidad_con_costo_cerrado); el reabierto ya no traba.
      --   tiempos_entrega_avisos: lo que el sistema anotó al avisar; se vuelve a mirar solo.
      --   pendientes_entre_areas: solo rotula el documento que espera; el que es del
      --     código ya cuenta.
    ) x
   where x.n > 0;

  -- El área marcada «No la lleva»: con otro código, la unidad volvería a esperar su
  -- etapa. Aparte, porque su tabla la trae la 20270101100000, que puede entrar después.
  if to_regclass('public.codigo_areas_que_no_lleva') is not null then
    select count(*) into v_marcas from public.codigo_areas_que_no_lleva a
     where public.normalizar_codigo_interno(a.codigo_interno) = v_codigo and a.quitada_en is null;
    if v_marcas > 0 then
      v_partes := array_append(v_partes, v_marcas || case when v_marcas = 1 then ' área marcada «No la lleva»' else ' áreas marcadas «No la lleva»' end);
    end if;
  end if;

  return v_partes;
end;
$$;
comment on function public.lo_que_lleva_el_codigo(text) is
  'Qué tiene registrado y vigente un código interno, en palabras y por clase («5 requerimientos», «3 etapas»), o null si nada. Interna: la usan el disparador de la unidad y las preguntas de «Editar OT». Migración 20270103100000.';
revoke all on function public.lo_que_lleva_el_codigo(text) from public, anon, authenticated;

-- «5 requerimientos, 2 órdenes de compra y 3 etapas». Con más de cinco clases, las
-- cuatro primeras y que hay más: la ventana trae la lista entera aparte.
create or replace function public.decir_lo_registrado(p_lleva text[])
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
    when coalesce(cardinality(p_lleva), 0) = 0 then null
    when cardinality(p_lleva) = 1 then p_lleva[1]
    when cardinality(p_lleva) > 5
      then array_to_string(p_lleva[1:4], ', ') || ' y otros registros'
    else array_to_string(p_lleva[1:cardinality(p_lleva) - 1], ', ') || ' y ' || p_lleva[cardinality(p_lleva)]
  end;
$$;
comment on function public.decir_lo_registrado(text[]) is
  'La lista de lo_que_lleva_el_codigo en una frase. Interna. Migración 20270103100000.';
revoke all on function public.decir_lo_registrado(text[]) from public, anon, authenticated;

-- El rechazo, con las mismas palabras en la base y en la ventana.
create or replace function public.traba_del_codigo(p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_lleva constant text := public.decir_lo_registrado(public.lo_que_lleva_el_codigo(p_codigo));
begin
  if v_lleva is null then
    return null;
  end if;
  return format('El código %s ya no se cambia porque tiene trabajo registrado: %s. Con otro código, ese trabajo quedaría en el anterior y la unidad saldría vacía.',
                public.normalizar_codigo_interno(p_codigo), v_lleva);
end;
$$;
comment on function public.traba_del_codigo(text) is
  'Por qué un código interno ya no se cambia, o null si se puede. Interna. Migración 20270103100000.';
revoke all on function public.traba_del_codigo(text) from public, anon, authenticated;

-- 2. La unidad no suelta un código con trabajo ---------------------------------------
-- El mismo código con otras mayúsculas o espacios no es otro código: todas las
-- lecturas lo normalizan igual. Con otro separador sí lo es.
-- Tampoco se borra la unidad (el administrador puede, por la API): su trabajo se
-- quedaría en un código de nadie. La que tiene OT ya no se borraba.
create or replace function public.fn_unidad_con_trabajo_conserva_su_codigo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_antes constant text := public.normalizar_codigo_interno(old.codigo_interno);
  v_traba text;
begin
  if tg_op = 'DELETE' then
    v_traba := public.decir_lo_registrado(public.lo_que_lleva_el_codigo(v_antes));
    if v_traba is not null then
      raise exception 'La unidad no se borra: su código % tiene trabajo registrado: %. Desactívala para conservar sus datos.', v_antes, v_traba
        using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if v_antes is null or v_antes is not distinct from public.normalizar_codigo_interno(new.codigo_interno) then
    return new;
  end if;
  v_traba := public.traba_del_codigo(v_antes);
  if v_traba is not null then
    raise exception '%', v_traba using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.fn_unidad_con_trabajo_conserva_su_codigo() is
  'La unidad no cambia ni pierde su código interno, ni se borra, si ese código ya lleva algo vigente: se quedaría en el código de antes. Migración 20270103100000.';
revoke all on function public.fn_unidad_con_trabajo_conserva_su_codigo() from public, anon, authenticated;

create or replace trigger trg_unidad_con_trabajo_conserva_su_codigo
  before update or delete on public.unidades
  for each row execute function public.fn_unidad_con_trabajo_conserva_su_codigo();

-- 3. El código corregido se avisa ----------------------------------------------------
-- Al cargar la OT, Diseño y el taller reciben «Código nuevo con su OT» con el código
-- y su enlace. Si después se corrige, seguían trabajando con el de antes: el sistema
-- acepta un código que todavía no es de ninguna unidad, y la unidad se partía igual.
--   * el aviso sin leer pasa al código nuevo, en su texto y en su enlace;
--   * el ya leído conserva su texto, y su enlace lleva al nuevo;
--   * a quien ya lo leyó le llega «El código X ahora es Y».
-- Solo los avisos de las OT de esta unidad, y los de su cotización que nombran su OT:
-- la cotización de varias unidades avisa de cada una.
create or replace function public.codigo_en_la_direccion(p_codigo text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  -- Como lo escriben las funciones que avisan (cargar_codigo_y_ot_de_cotizacion).
  select replace(replace(replace(replace(replace(replace(p_codigo, '%', '%25'), '&', '%26'), '#', '%23'), '+', '%2B'), '/', '%2F'), ' ', '+');
$$;
comment on function public.codigo_en_la_direccion(text) is
  'Un código interno como va en el enlace de un aviso (?codigo=…). Interna. Migración 20270103100000.';
revoke all on function public.codigo_en_la_direccion(text) from public, anon, authenticated;

-- El código entero, no el comienzo de otro: «…/4» no toca «…/45» ni «…/4-B».
create or replace function public.cambiar_codigo_en_el_texto(p_texto text, p_antes text, p_ahora text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select regexp_replace(p_texto,
    '(^|[^[:alnum:]_/.%-])' || regexp_replace(p_antes, '([^[:alnum:]])', '\\\1', 'g') || '(?![[:alnum:]]|[_/.%-][[:alnum:]])',
    '\1' || replace(p_ahora, '\', '\\'), 'g');
$$;
comment on function public.cambiar_codigo_en_el_texto(text, text, text) is
  'Un texto con un código interno cambiado por otro, solo donde está entero. Interna. Migración 20270103100000.';
revoke all on function public.cambiar_codigo_en_el_texto(text, text, text) from public, anon, authenticated;

create or replace function public.fn_unidad_avisa_su_codigo_corregido()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_antes text := public.normalizar_codigo_interno(old.codigo_interno);
  v_ahora constant text := public.normalizar_codigo_interno(new.codigo_interno);
  v_avisos uuid[];
  v_orden uuid;
  v_numero text;
  -- «… pasa la entrega prometida» habla de las fechas de aquel código, no de la
  -- unidad: avisar_si_el_codigo_pasa_la_entrega vuelve a mirar el nuevo.
  v_de_las_fechas constant text := '^El código .+ (pasa|termina después de) la entrega prometida';
  -- El que pone esta función a quien ya leyó el de antes.
  v_corregido constant text := '^El código (.+) ahora es ';
begin
  -- Al quitarlo no hay cuál decir. Al darle otro después, el de antes es el último
  -- que tuvo: sus avisos lo siguen nombrando.
  if v_antes is null and v_ahora is not null then
    select public.normalizar_codigo_interno(a.datos_antes ->> 'codigo_interno') into v_antes
      from public.audit_log a
     where a.tabla = 'unidades' and a.registro_id = new.id and a.accion = 'UPDATE'
       and public.normalizar_codigo_interno(a.datos_antes ->> 'codigo_interno') is not null
     order by a.creado_en desc, a.id desc
     limit 1;
  end if;
  if v_antes is null or v_ahora is null or v_antes = v_ahora then
    return null;
  end if;
  select array_agg(n.id) into v_avisos
    from public.ordenes_trabajo o
    join public.notificaciones n on n.origen_id = any (array[o.id, o.cotizacion_pdf_id])
   where o.unidad_id = new.id and o.estado <> 'ANULADA' and n.titulo !~ v_de_las_fechas
     and (n.origen_id = o.id or position('OT ' || o.numero in concat_ws(' ', n.titulo, n.cuerpo)) > 0);
  if v_avisos is null then
    return null;
  end if;
  select o.id, o.numero into v_orden, v_numero
    from public.ordenes_trabajo o
   where o.unidad_id = new.id and o.estado <> 'ANULADA'
   order by o.creado_en desc
   limit 1;

  -- «El código X ahora es Y» conserva el X, que es el que esa persona leyó, salvo que
  -- vuelva a ser X.
  update public.notificaciones n
     set titulo = case
           when n.leida_en is not null then n.titulo
           when n.titulo !~ v_corregido then public.cambiar_codigo_en_el_texto(n.titulo, v_antes, v_ahora)
           when substring(n.titulo from v_corregido) = v_ahora then format('Se corrigió el código de la OT %s: es %s', v_numero, v_ahora)
           else format('El código %s ahora es %s', substring(n.titulo from v_corregido), v_ahora)
         end,
         cuerpo = case when n.leida_en is not null then n.cuerpo else public.cambiar_codigo_en_el_texto(n.cuerpo, v_antes, v_ahora) end,
         ruta = public.cambiar_codigo_en_el_texto(n.ruta, public.codigo_en_la_direccion(v_antes), public.codigo_en_la_direccion(v_ahora))
   where n.id = any (v_avisos);

  -- Y a quien ya lo leyó, con el enlace de su aviso, que ya lleva al nuevo.
  insert into public.notificaciones (usuario_id, titulo, cuerpo, ruta, origen_tabla, origen_id)
  select distinct on (n.usuario_id) n.usuario_id,
         left(format('El código %s ahora es %s', v_antes, v_ahora), 200),
         format('Se corrigió el código de la OT %s: su unidad lleva %s. Lo que se registre de ella va con ese código.', v_numero, v_ahora),
         n.ruta, 'ordenes_trabajo', v_orden
    from public.notificaciones n
    join public.usuarios u on u.id = n.usuario_id and u.activo
   where n.id = any (v_avisos) and n.leida_en is not null
     and n.usuario_id is distinct from public.usuario_actual()
     and public.cambiar_codigo_en_el_texto(concat_ws(' ', n.titulo, n.cuerpo), v_antes, '') <> concat_ws(' ', n.titulo, n.cuerpo)
   order by n.usuario_id, n.creado_en desc;
  return null;
end;
$$;
comment on function public.fn_unidad_avisa_su_codigo_corregido() is
  'Al corregir el código de una unidad con OT, sus avisos sin leer pasan al código nuevo y quien ya leyó el de antes recibe otro. Migración 20270103100000.';
revoke all on function public.fn_unidad_avisa_su_codigo_corregido() from public, anon, authenticated;

create or replace trigger trg_unidad_avisa_su_codigo_corregido
  after update on public.unidades
  for each row when (old.codigo_interno is distinct from new.codigo_interno)
  execute function public.fn_unidad_avisa_su_codigo_corregido();

-- 4. «Editar OT» lo dice al abrirse --------------------------------------------------
-- Con el mismo permiso que el cambio. La OT que no ve, no la cuenta. Ninguna fila es
-- «se puede». Además del trabajo, lo otro que la edición rechaza y la ventana
-- prometía: la unidad con otra OT (también anulada) y el costo cerrado.
create or replace function public.traba_del_cambio_de_codigo(p_orden uuid)
returns table (motivo text, lleva text[])
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_unidad uuid;
  v_codigo text;
  v_ots text[];
  v_cerrada text;
begin
  perform public.exigir_permiso('ordenes.editar');
  if not public.puede_ver_orden(p_orden) then
    return;
  end if;
  select u.id, public.normalizar_codigo_interno(u.codigo_interno) into v_unidad, v_codigo
    from public.ordenes_trabajo o
    join public.unidades u on u.id = o.unidad_id
   where o.id = p_orden;
  if v_unidad is null then
    return;
  end if;

  lleva := public.lo_que_lleva_el_codigo(v_codigo);
  if lleva is not null then
    motivo := public.traba_del_codigo(v_codigo);
    return next;
    return;
  end if;

  select array_agg(t.numero || case when t.estado = 'ANULADA' then ' (anulada)' else '' end order by t.numero) into v_ots
    from public.ordenes_trabajo t
   where t.unidad_id = v_unidad and t.id <> p_orden;
  if v_ots is not null then
    motivo := format('Esta unidad también tiene %s %s. El código es de la unidad: no se pone ni se cambia desde una sola OT.',
                     case when cardinality(v_ots) = 1 then 'la OT' else 'las OT' end, array_to_string(v_ots, ', '));
    return next;
    return;
  end if;

  -- Los dos rechazos de fn_unidad_con_costo_cerrado.
  select o.numero into v_cerrada
    from public.ordenes_trabajo o
    join public.ot_cierres_costo c on c.orden_id = o.id
   where o.unidad_id = v_unidad and o.tipo_trabajo::text not in ('MANTENIMIENTO', 'GARANTIA')
   order by o.numero
   limit 1;
  if v_cerrada is not null then
    motivo := format('La OT %s ya tiene el costo cerrado: su unidad no toma otro código.', v_cerrada);
    return next;
  elsif exists (select 1 from public.codigo_interno_cierres k where k.codigo = v_codigo and k.reabierto_en is null) then
    motivo := format('El costo del código %s ya está cerrado: la unidad no cambia de código mientras siga cerrado.', v_codigo);
    return next;
  end if;
end;
$$;
comment on function public.traba_del_cambio_de_codigo(uuid) is
  'Lo que traba poner o corregir el código interno de la unidad de esta OT (motivo) y, si es su trabajo, todo lo que tiene (lleva); sin filas, se puede. Pide ordenes.editar. Migración 20270103100000.';
revoke all on function public.traba_del_cambio_de_codigo(uuid) from public, anon;
grant execute on function public.traba_del_cambio_de_codigo(uuid) to authenticated;

-- El código que se le quiere dar puede tener ya algo de antes de su OT (un
-- requerimiento que se adelantó), o ser el de otra unidad que todavía no se carga.
-- Dado, ya no se cambia: por eso «Editar OT» lo pregunta antes. El que ya es de una
-- unidad no se pregunta: la edición lo rechaza con sus palabras.
create or replace function public.lo_que_ya_tiene_el_codigo_nuevo(p_orden uuid, p_codigo text)
returns text
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public.exigir_permiso('ordenes.editar');
  if not public.puede_ver_orden(p_orden)
     or exists (select 1 from public.unidades u
                 where upper(regexp_replace(coalesce(u.codigo_interno, ''), '[^A-Za-z0-9]', '', 'g'))
                       = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'))) then
    return null;
  end if;
  return public.decir_lo_registrado(public.lo_que_lleva_el_codigo(p_codigo));
end;
$$;
comment on function public.lo_que_ya_tiene_el_codigo_nuevo(uuid, text) is
  'Lo que ya tiene registrado un código que todavía no es de ninguna unidad, para confirmarlo antes de dárselo a la de esta OT; null si nada. Pide ordenes.editar. Migración 20270103100000.';
revoke all on function public.lo_que_ya_tiene_el_codigo_nuevo(uuid, text) from public, anon;
grant execute on function public.lo_que_ya_tiene_el_codigo_nuevo(uuid, text) to authenticated;
