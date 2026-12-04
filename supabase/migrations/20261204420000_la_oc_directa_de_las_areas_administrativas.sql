-- =============================================================================
-- LA OC DIRECTA DE LAS ÁREAS ADMINISTRATIVAS
-- -----------------------------------------------------------------------------
-- En la reunión del 2026-12-04 las áreas pidieron «que las áreas administrativas
-- puedan hacer órdenes de compra directas, pero su aprobación debe pasar por
-- Gerencia y después a Tesorería». StudioGRCI aprobó el plan con sus
-- recomendaciones ese mismo día:
--
--   1. Hacen su OC directa Administración, Recursos Humanos y Contabilidad.
--      Tesorería no: paga lo que se compra, y comprar y pagar no van en la
--      misma mano. Logística sigue con su OC directa de siempre.
--   2. Gerencia la aprueba, como toda OC directa (la regla la pide siempre), y
--      al aprobarla le llega el aviso a Tesorería, que la paga en Cuentas por
--      pagar como cualquier OC: la boleta, directo; la factura, cuando
--      Contabilidad la registra. Sin otro visto.
--   3. Lo comprado lo recibe el área misma («Recibido»): no va al conductor ni
--      al almacén. Es lo de la oficina, que no se guarda en el kardex. Su
--      código interno es OFICINA, o el de la unidad si es para una.
--
-- Esto deshace en parte la decisión de DKS del 2026-10-26 (migración
-- 20261026160000): Administración vuelve a emitir una OC directa, pero solo la
-- de su área y por este camino. La OC de su RQA sigue igual.
--
-- Cada área ve y registra solo sus OC: la OC guarda el área que compra
-- (`area_id`), y la pone la base con la cuenta que la emite, no la pantalla.
-- Logística, Gerencia, Contabilidad, Tesorería y Almacén la siguen viendo como
-- veían las directas (permiso de la política de siempre).
--
-- La cuenta de RR. HH. y la de Contabilidad no tienen área en `usuarios`
-- (2026-12-04): el área que compra sale del área de la cuenta y, si no la
-- tiene, del puesto (`area_que_compra`).
--
-- Sin DROP ni DELETE. Las funciones que ya existen se cambian frase por frase
-- sobre la definición vigente (como la 20261026160000), y la migración se
-- detiene si la frase no está. Volver a correrla deja lo mismo.
-- =============================================================================

-- 1. El permiso, con sus puestos ------------------------------------------------------------
insert into public.permisos (codigo, modulo, descripcion) values
  ('compras.directa_area', 'Logística',
   'Emitir la orden de compra directa de su área (lo de la oficina): la aprueba Gerencia, la paga Tesorería y la recibe el área')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'compras.directa_area' from public.roles r
 where r.codigo in ('ADMINISTRACION', 'RECURSOS_HUMANOS', 'CONTABILIDAD')
on conflict do nothing;

-- 2. El área que compra y quién lo recibió ----------------------------------------------
-- Las tres columnas nuevas son nulas en toda OC de antes y en la de Logística.
-- Llaves: `area_id` no lleva índice propio (ninguna de las tres condiciones de la
-- skill `datos`: la lista del área filtra por la función, sobre pocas filas, y un
-- área no se borra); `recibida_por` tampoco (columna de «quién firmó»).
alter table public.ordenes_compra_materiales
  add column if not exists area_id uuid references public.areas(id),
  add column if not exists recibida_en timestamptz,
  add column if not exists recibida_por uuid references public.usuarios(id);

comment on column public.ordenes_compra_materiales.area_id is
  'El área administrativa que hizo esta OC directa (compras.directa_area). Nula en la de Logística. La pone la base al emitirla y no cambia.';
comment on column public.ordenes_compra_materiales.recibida_en is
  'Cuándo el área marcó «Recibido» lo comprado en su OC directa. No va al conductor ni al almacén.';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ck_compra_del_area') then
    alter table public.ordenes_compra_materiales add constraint ck_compra_del_area check (
      (recibida_en is null) = (recibida_por is null)
      and (recibida_en is null or area_id is not null)
      and (area_id is null or (recojo is null and entregado_almacen_en is null))
    );
  end if;
end $$;

-- 3. El área de la cuenta que compra ---------------------------------------------------------
create or replace function public.area_que_compra()
 returns uuid
 language sql
 stable security definer
 set search_path to 'public'
as $$
  select coalesce(u.area_id,
                  (select a.id from public.areas a
                    where a.codigo = case r.codigo when 'ADMINISTRACION' then 'ADM'
                                                   when 'RECURSOS_HUMANOS' then 'RRH'
                                                   when 'CONTABILIDAD' then 'CON' end))
    from public.usuarios u
    join public.roles r on r.id = u.rol_id
   where u.id = public.usuario_actual() and u.activo;
$$;
comment on function public.area_que_compra() is
  'El área con que la cuenta de la sesión emite su OC directa: la de la cuenta o, si no tiene, la de su puesto (Administración, RR. HH., Contabilidad).';
revoke all on function public.area_que_compra() from public, anon;
grant execute on function public.area_que_compra() to authenticated;

-- La OC es del área de la cuenta y la cuenta hace OC de su área. Va en las
-- políticas de la OC, sus líneas, sus documentos y sus PDF en Storage.
create or replace function public.es_compra_de_mi_area(p_compra uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $$
  select p_compra is not null
     and public.tiene_permiso('compras.directa_area')
     and exists (select 1 from public.ordenes_compra_materiales c
                  where c.id = p_compra and c.area_id is not null and c.area_id = public.area_que_compra());
$$;
comment on function public.es_compra_de_mi_area(uuid) is
  'La OC directa es del área de la cuenta de la sesión, y la cuenta hace OC de su área (compras.directa_area).';
revoke all on function public.es_compra_de_mi_area(uuid) from public, anon;
grant execute on function public.es_compra_de_mi_area(uuid) to authenticated;

-- 4. La guarda de la OC del área ----------------------------------------------------------------
-- El área la pone la base al emitirla (`emitir_compra_del_area` deja la señal
-- con el id de la OC) y no cambia; el «Recibido» lo marca solo
-- `recibir_compra_del_area`, una vez. No va al conductor ni al almacén, y la que
-- el área ya recibió no se anula. El nombre ordena este disparador antes que
-- trg_compra_recojo: «Mandar a recojo» se ataja aquí, con su frase.
create or replace function public.fn_compra_del_area()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  v_area text;
begin
  if tg_op = 'INSERT' then
    if current_setting('metalwork.compra_del_area', true) = new.id::text then
      new.area_id := public.area_que_compra();
      if new.area_id is null then
        raise exception 'Tu cuenta no tiene un área para comprar: pide al administrador del sistema que le ponga la suya.'
          using errcode = 'check_violation';
      end if;
    elsif new.area_id is not null or new.recibida_en is not null or new.recibida_por is not null then
      raise exception 'La OC de un área se emite desde «Mis órdenes de compra».' using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if new.area_id is distinct from old.area_id then
    raise exception 'El área de la % no cambia.', public.nombre_de_oc(old.numero, old.referencia) using errcode = 'check_violation';
  end if;
  if old.area_id is null then
    return new;
  end if;
  v_area := (select a.nombre from public.areas a where a.id = old.area_id);
  if (new.recibida_en, new.recibida_por) is distinct from (old.recibida_en, old.recibida_por) then
    if old.recibida_en is not null then
      raise exception 'La % ya quedó recibida y no se corrige.', public.nombre_de_oc(old.numero, old.referencia)
        using errcode = 'check_violation';
    end if;
    if current_setting('metalwork.recibiendo_compra_del_area', true) is distinct from new.id::text then
      raise exception 'Lo comprado en la % lo marca «Recibido» el área, desde «Mis órdenes de compra».',
        public.nombre_de_oc(old.numero, old.referencia) using errcode = 'insufficient_privilege';
    end if;
  end if;
  if new.recojo is not null and old.recojo is null then
    raise exception 'La % es de %: la recibe el área, no va al conductor.', public.nombre_de_oc(old.numero, old.referencia), v_area
      using errcode = 'check_violation';
  end if;
  if new.entregado_almacen_en is not null and old.entregado_almacen_en is null then
    raise exception 'La % es de %: la recibe el área, no entra al almacén.', public.nombre_de_oc(old.numero, old.referencia), v_area
      using errcode = 'check_violation';
  end if;
  if new.aprobacion = 'ANULADA' and old.aprobacion is distinct from 'ANULADA' and old.recibida_en is not null then
    raise exception 'La % ya la recibió %: no se anula.', public.nombre_de_oc(old.numero, old.referencia), v_area
      using errcode = 'check_violation';
  end if;
  -- Recibida, queda cerrada: no vuelve a Gerencia ni cambia de decisión por
  -- ningún camino (la corrección de Logística la devolvía a «por aprobar»).
  if old.recibida_en is not null and new.aprobacion is distinct from old.aprobacion then
    raise exception 'La % ya la recibió %: queda cerrada.', public.nombre_de_oc(old.numero, old.referencia), v_area
      using errcode = 'check_violation';
  end if;
  -- Lo que Gerencia aprobó (proveedor, moneda, pago, comprobante, código) ya no
  -- cambia, por nadie: Administración llegaba con `compras.crear` (el de su RQA)
  -- a `fijar_condicion_pago_compra` y pasaba a dólares una OC aprobada en soles,
  -- y Logística hacía lo mismo con la ya recibida (auditorías del 2026-12-04).
  -- La OC del área no la corrige Logística: si hay un error, Gerencia la anula.
  if old.aprobacion = 'APROBADA'
     and (new.proveedor_id, new.proveedor, new.moneda, new.condicion_pago, new.dias_credito, new.con_factura, new.codigo_interno)
         is distinct from (old.proveedor_id, old.proveedor, old.moneda, old.condicion_pago, old.dias_credito, old.con_factura, old.codigo_interno) then
    raise exception 'La % ya la aprobó Gerencia: su proveedor, moneda, pago, comprobante y código ya no cambian. Si hay un error, pide a Gerencia que la anule y emite otra.',
      public.nombre_de_oc(old.numero, old.referencia) using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_compra_del_area() from public, anon, authenticated;

create or replace trigger trg_compra_del_area
  before insert or update on public.ordenes_compra_materiales
  for each row execute function public.fn_compra_del_area();

-- Aprobada por Gerencia, pasa a Tesorería: le llega el aviso.
create or replace function public.fn_compra_del_area_aprobada()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $$
begin
  if new.area_id is null or new.aprobacion <> 'APROBADA' or old.aprobacion = 'APROBADA' then
    return null;
  end if;
  perform public.avisar_a_quien_tiene('tesoreria.registrar_pagos',
    'OC de ' || coalesce((select a.nombre from public.areas a where a.id = new.area_id), 'un área') || ' aprobada: '
      || public.nombre_de_oc(new.numero, new.referencia),
    new.proveedor || case when new.con_factura
                          then '. Va con factura: se paga por ella cuando Contabilidad la registre.'
                          else '. Va con boleta: págala en Cuentas por pagar, en «OC con boleta por pagar».' end,
    '/tesoreria/por-pagar', new.id);
  return null;
end;
$$;
revoke all on function public.fn_compra_del_area_aprobada() from public, anon, authenticated;

create or replace trigger trg_compra_del_area_aprobada
  after update of aprobacion on public.ordenes_compra_materiales
  for each row execute function public.fn_compra_del_area_aprobada();

-- 5. Las funciones de siempre, frase por frase -------------------------------------------
do $$
declare
  v_cambio record;
  v_def    text;
begin
  for v_cambio in
    select * from (values
      -- La OC directa del área entra por la misma función que la de Logística:
      -- la señal de `emitir_compra_del_area` le deja pasar sin `compras.crear`.
      ('public.emitir_compra_directa(uuid, uuid, text, text, jsonb, date, text, integer, text)'::regprocedure,
       $a$  perform public.exigir_permiso('compras.crear');
  if p_id is null or jsonb_typeof(p_detalles) is distinct from 'array' then$a$,
       $b$  if current_setting('metalwork.compra_del_area', true) is distinct from p_id::text then
    perform public.exigir_permiso('compras.crear');
  end if;
  if p_id is null or jsonb_typeof(p_detalles) is distinct from 'array' then$b$),
      -- Aprobada, la del área no sale hacia el recojo.
      ('public.fn_compra_recojo()'::regprocedure,
       $a$     and new.recojo is null and new.entregado_almacen_en is null then$a$,
       $b$     and new.recojo is null and new.entregado_almacen_en is null and new.area_id is null then$b$),
      -- Y a quien la emitió no le dice que la entregue a Almacén.
      ('public.aprobar_compra(uuid)'::regprocedure,
       $a$      v_compra.proveedor || '. Ya puedes enviarla al proveedor y entregarla a Almacén cuando llegue.',
      '/compras', 'ordenes_compra_materiales', p_compra, public.usuario_actual());$a$,
       $b$      v_compra.proveedor || case when v_compra.area_id is not null
                                 then '. Ya puedes enviarla al proveedor: Tesorería la paga y, cuando llegue, márcala «Recibido».'
                                 else '. Ya puedes enviarla al proveedor y entregarla a Almacén cuando llegue.' end,
      case when v_compra.area_id is not null then '/compras/mi-area' else '/compras' end,
      'ordenes_compra_materiales', p_compra, public.usuario_actual());$b$),
      -- Administración compra solo lo de su RQA... o lo de su área.
      ('public.fn_compra_de_administracion_es_de_su_rqa()'::regprocedure,
       $a$  if public.oc_nace_de_un_rqa(new.id) then$a$,
       $b$  if public.oc_nace_de_un_rqa(new.id) or public.es_compra_de_mi_area(new.id) then$b$),
      ('public.fn_documento_de_compra_de_su_rqa()'::regprocedure,
       $a$  if public.compra_solo_su_rqa() and not public.oc_nace_de_un_rqa(new.orden_compra_id) then$a$,
       $b$  if public.compra_solo_su_rqa() and not public.oc_nace_de_un_rqa(new.orden_compra_id)
     and not public.es_compra_de_mi_area(new.orden_compra_id) then$b$),
      -- El área adjunta el comprobante de su OC, y solo ella: Logística no le adjunta
      -- nada a la OC de un área. Las demás, como siempre, quien compra.
      ('public.comprobar_archivo_compra()'::regprocedure,
       $a$  perform public.exigir_permiso('compras.crear');
  if new.subido_por <> public.usuario_actual()$a$,
       $b$  if not public.es_compra_de_mi_area(new.orden_compra_id) then
    perform public.exigir_permiso('compras.crear');
    if exists (select 1 from public.ordenes_compra_materiales c where c.id = new.orden_compra_id and c.area_id is not null) then
      raise exception 'Esa OC es de %: su comprobante lo adjunta el área, desde «Mis órdenes de compra».',
        (select a.nombre from public.ordenes_compra_materiales c join public.areas a on a.id = c.area_id where c.id = new.orden_compra_id)
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  if new.subido_por <> public.usuario_actual()$b$),
      -- Rechazada o anulada, el aviso lleva al área a su pantalla: «Órdenes de compra» no la deja entrar.
      ('public.rechazar_compra(uuid, text)'::regprocedure,
       $a$                            else ' Sus líneas volvieron a quedar pendientes de compra.' end,
    '/compras/ordenes', 'ordenes_compra_materiales', p_compra, public.usuario_actual());$a$,
       $b$                            else ' Sus líneas volvieron a quedar pendientes de compra.' end,
    case when v_compra.area_id is not null then '/compras/mi-area' else '/compras/ordenes' end,
    'ordenes_compra_materiales', p_compra, public.usuario_actual());$b$),
      ('public.anular_orden_compra(uuid, text)'::regprocedure,
       $a$                     else ' Sus líneas volvieron a quedar pendientes de compra.' end,
    '/compras/ordenes', 'ordenes_compra_materiales', p_compra, public.usuario_actual());$a$,
       $b$                     else ' Sus líneas volvieron a quedar pendientes de compra.' end,
    case when v_c.area_id is not null then '/compras/mi-area' else '/compras/ordenes' end,
    'ordenes_compra_materiales', p_compra, public.usuario_actual());$b$),
      -- «Recibido» es su llegada: sin esto el plazo la daba atrasada para siempre
      -- (y le pedía a Logística el motivo), porque la OC del área no entra al almacén.
      ('public.plazos_de_compras_calculados(uuid[])'::regprocedure,
       $a$           c.entregado_almacen_en, c.aprobacion not in ('RECHAZADA', 'ANULADA') as vigente$a$,
       $b$           coalesce(c.entregado_almacen_en, c.recibida_en) as entregado_almacen_en, c.aprobacion not in ('RECHAZADA', 'ANULADA') as vigente$b$),
      -- Lo que compra un área no viene al almacén: no se cuenta «en camino» ni «por aprobar».
      ('public.en_camino_por_material(uuid)'::regprocedure,
       $a$       and d.material_id is not null
       and (p_sin is null or c.id <> p_sin)$a$,
       $b$       and d.material_id is not null and c.area_id is null
       and (p_sin is null or c.id <> p_sin)$b$),
      -- La que el área ya recibió no se anula: Gerencia la ve aparte, con el porqué.
      ('public.motivo_para_no_anular_compra(uuid)'::regprocedure,
       $a$  -- Nada entró.
$a$,
       $b$  if v_c.recibida_en is not null then
    return format('La %s ya la recibió %s: no se anula.', v_nombre,
                  coalesce((select a.nombre from public.areas a where a.id = v_c.area_id), 'su área'));
  end if;
  -- Nada entró.
$b$),
      -- El código interno de la OC del área se elige de la lista, como en la de Logística.
      ('public.codigos_internos_para_elegir()'::regprocedure,
       $a$          or public.tiene_permiso('almacen.despachar')) then$a$,
       $b$          or public.tiene_permiso('almacen.despachar') or public.tiene_permiso('compras.directa_area')) then$b$),
      -- Logística no corrige la que el área ya recibió (volvía a «por aprobar» con
      -- lo recibido adentro), y Administración no corrige cantidad ni precio de la
      -- que Gerencia ya le aprobó: como con el proveedor y el pago, se anula y se emite otra.
      ('public.corregir_orden_compra(uuid, uuid, text, text, text, jsonb)'::regprocedure,
       $a$  if p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then$a$,
       $b$  if v_oc.area_id is not null and v_oc.recibida_en is not null then
    raise exception 'La % ya la recibió %: no se corrige.', public.nombre_de_oc(v_oc.numero, v_oc.referencia),
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'su área') using errcode = 'check_violation';
  end if;
  if v_oc.area_id is not null and v_oc.aprobacion = 'APROBADA' and public.compra_solo_su_rqa() then
    raise exception 'La % ya la aprobó Gerencia: ya no se corrige. Si hay un error, pide a Gerencia que la anule y emite otra.',
      public.nombre_de_oc(v_oc.numero, v_oc.referencia) using errcode = 'insufficient_privilege';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'object' then$b$),
      -- En la OC del área la factura la anexa el área; el anexo lo anula Logística, como siempre.
      ('public.motivo_para_no_anular_compra(uuid)'::regprocedure,
       $a$    return format('Logística le anexó a la %s la factura %s: si no corresponde, que anule ese anexo antes.', v_nombre, v_doc);$a$,
       $b$    if v_c.area_id is not null then
      return format('%s le anexó a la %s la factura %s: si no corresponde, que Logística anule ese anexo antes.',
                    coalesce((select a.nombre from public.areas a where a.id = v_c.area_id), 'Su área'), v_nombre, v_doc);
    end if;
    return format('Logística le anexó a la %s la factura %s: si no corresponde, que anule ese anexo antes.', v_nombre, v_doc);$b$),
      -- Logística consulta la OC del área y no la corrige (cada puesto registra lo suyo).
      ('public.corregir_orden_compra(uuid, uuid, text, text, text, jsonb)'::regprocedure,
       $a$  if v_oc.area_id is not null and v_oc.recibida_en is not null then$a$,
       $b$  if v_oc.area_id is not null and not public.es_compra_de_mi_area(p_id) then
    raise exception 'La % es de %: la consultas, no la corriges. Si hay un error, que Gerencia la anule y el área emita otra.',
      public.nombre_de_oc(v_oc.numero, v_oc.referencia),
      coalesce((select a.nombre from public.areas a where a.id = v_oc.area_id), 'un área') using errcode = 'insufficient_privilege';
  end if;
  if v_oc.area_id is not null and v_oc.recibida_en is not null then$b$),
      -- El recorrido de la OC del área: Gerencia la aprueba y el área la recibe.
      -- Sin conductor, guía ni almacén, y la cierra su «Recibido», no «Completa · Almacén».
      ('public.recorrido_de_ordenes_compra(uuid[])'::regprocedure,
       $a$           c.recogido_por, c.recogido_en, c.dejado_por, c.dejado_en, c.entregado_almacen_por, c.entregado_almacen_en,
$a$,
       $b$           c.recogido_por, c.recogido_en, c.dejado_por, c.dejado_en, c.entregado_almacen_por, c.entregado_almacen_en,
           c.area_id, c.recibida_por, c.recibida_en, (select a.nombre from public.areas a where a.id = c.area_id) as area,
$b$),
      ('public.recorrido_de_ordenes_compra(uuid[])'::regprocedure,
       $a$         (o.recojo is null and o.entregado_almacen_en is null,
$a$,
       $b$         (o.area_id is not null,
            70, 'RECIBIDA_EN_EL_AREA', o.area, 'RECIBIR_EN_EL_AREA', coalesce(o.aprobado_en, o.creado_en)),
         (o.area_id is null and o.recojo is null and o.entregado_almacen_en is null,
$b$),
      ('public.recorrido_de_ordenes_compra(uuid[])'::regprocedure,
       $a$      from oc o where o.completa_en is not null
$a$,
       $b$      from oc o where o.completa_en is not null and o.area_id is null
    union all
    -- 70 · La OC del área: la recibió el área, y con eso queda cerrada.
    select o.id, 70, 'RECIBIDA_EN_EL_AREA', 'HECHO', o.recibida_por, null, o.recibida_en, null, null
      from oc o where o.recibida_en is not null
$b$),
      ('public.recorrido_de_ordenes_compra(uuid[])'::regprocedure,
       $a$     where p.canon > h.canon
$a$,
       $b$     where p.canon > h.canon and o.area_id is null
$b$),
      ('public.recorrido_de_ordenes_compra(uuid[])'::regprocedure,
       $a$    -- Lo que todavía no le toca a nadie, en el orden del circuito.
$a$,
       $b$    -- La OC del área, mientras Gerencia no la aprueba: después la recibe el área.
    select o.id, 70, 'RECIBIDA_EN_EL_AREA', 'PENDIENTE', null, null, null, null, null
      from oc o
      join ahora h on h.oc = o.id
     where o.area_id is not null and h.canon < 70
    union all
    -- Lo que todavía no le toca a nadie, en el orden del circuito.
$b$)
    ) as t(fn, antes, despues)
  loop
    v_def := pg_get_functiondef(v_cambio.fn);
    if position(v_cambio.despues in v_def) > 0 then
      continue;  -- ya está
    end if;
    if position(v_cambio.antes in v_def) = 0 then
      raise exception 'La función % no es la que conoce el repositorio: revísala antes de aplicar esta migración.', v_cambio.fn;
    end if;
    execute replace(v_def, v_cambio.antes, v_cambio.despues);
  end loop;
end $$;

-- 6. Emitir y recibir la OC del área -------------------------------------------------------------
-- La misma OC directa de Logística (padrón, catálogo, motivo, número OC-…-MW y
-- siempre por aprobar), con el área de la cuenta. El precio y el comprobante,
-- como en `emitir_compra_directa` de once parámetros.
create or replace function public.emitir_compra_del_area(p_id uuid, p_proveedor_id uuid, p_referencia text, p_motivo text, p_detalles jsonb, p_fecha date, p_condicion text, p_dias integer, p_moneda text, p_con_factura boolean, p_codigo_interno text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  v_actual public.ordenes_compra_materiales%rowtype;
begin
  perform public.exigir_permiso('compras.directa_area');
  if p_id is null then
    raise exception 'Completa el proveedor y las líneas de la compra.' using errcode = 'check_violation';
  end if;
  perform public.validar_datos_de_compra(p_con_factura, p_codigo_interno);
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into v_actual from public.ordenes_compra_materiales where id = p_id;
  if found then
    -- El mismo envío otra vez: lo compara la función de siempre. Una OC que no
    -- es de su área (de Logística, de otra área) no se toca.
    if v_actual.area_id is null or v_actual.creado_por is distinct from public.usuario_actual() then
      raise exception 'Esta compra ya existe con otros datos. Recarga antes de intentar de nuevo.';
    end if;
    if v_actual.con_factura is distinct from p_con_factura
       or v_actual.codigo_interno is distinct from btrim(p_codigo_interno) then
      raise exception 'Esta orden de compra ya quedó registrada% la primera vez que la enviaste: recarga la pantalla para ver cómo quedó.',
        coalesce(' como ' || v_actual.numero, '');
    end if;
  end if;
  if not p_con_factura and jsonb_typeof(p_detalles) = 'array' then
    p_detalles := coalesce((select jsonb_agg(case when jsonb_typeof(x) = 'object' then x - 'con_igv' else x end)
                              from jsonb_array_elements(p_detalles) x), '[]'::jsonb);
  end if;
  perform set_config('metalwork.compra_del_area', p_id::text, true);
  perform public.emitir_compra_directa(p_id, p_proveedor_id, p_referencia, p_motivo, p_detalles,
                                       p_fecha, p_condicion, p_dias, p_moneda);
  perform set_config('metalwork.compra_del_area', '', true);
  update public.ordenes_compra_materiales
     set con_factura = p_con_factura, codigo_interno = btrim(p_codigo_interno)
   where id = p_id
     and (con_factura is distinct from p_con_factura or codigo_interno is distinct from btrim(p_codigo_interno));
  return p_id;
end;
$$;
comment on function public.emitir_compra_del_area(uuid, uuid, text, text, jsonb, date, text, integer, text, boolean, text) is
  'La OC directa de un área administrativa (compras.directa_area): la de siempre, con el área de la cuenta. Gerencia la aprueba, Tesorería la paga y el área la recibe.';
revoke all on function public.emitir_compra_del_area(uuid, uuid, text, text, jsonb, date, text, integer, text, boolean, text) from public, anon;
grant execute on function public.emitir_compra_del_area(uuid, uuid, text, text, jsonb, date, text, integer, text, boolean, text) to authenticated;

create or replace function public.recibir_compra_del_area(p_compra uuid)
 returns timestamptz
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  v public.ordenes_compra_materiales%rowtype;
begin
  perform public.exigir_permiso('compras.directa_area');
  select * into v from public.ordenes_compra_materiales where id = p_compra for update;
  if not found or not public.es_compra_de_mi_area(p_compra) then
    raise exception 'Esa orden de compra no es de tu área.' using errcode = 'insufficient_privilege';
  end if;
  if v.recibida_en is not null then
    return v.recibida_en;  -- el mismo toque otra vez
  end if;
  if v.aprobacion <> 'APROBADA' then
    raise exception 'La % no está aprobada: %.', public.nombre_de_oc(v.numero, v.referencia),
      case v.aprobacion when 'POR_APROBAR' then 'espera a Gerencia' when 'RECHAZADA' then 'Gerencia la rechazó'
                        when 'ANULADA' then 'se anuló' else 'no se recibe' end
      using errcode = 'check_violation';
  end if;
  perform set_config('metalwork.recibiendo_compra_del_area', p_compra::text, true);
  update public.ordenes_compra_materiales
     set recibida_en = now(), recibida_por = public.usuario_actual()
   where id = p_compra;
  perform set_config('metalwork.recibiendo_compra_del_area', '', true);
  return now();
end;
$$;
comment on function public.recibir_compra_del_area(uuid) is
  'El área marca «Recibido» lo que llegó de su OC directa aprobada. Una vez; no se corrige.';
revoke all on function public.recibir_compra_del_area(uuid) from public, anon;
grant execute on function public.recibir_compra_del_area(uuid) to authenticated;

-- En Códigos internos y en Gasto por código, la OC del área con el código de una
-- unidad decía «Por mandar a recojo» (auditoría del 2026-12-04): esas listas
-- leen `codigo_interno_compras`, que no trae el área. Se pide aparte, con el
-- mismo permiso, para no cambiar lo que esa función devuelve.
create or replace function public.compras_del_area_del_codigo(p_codigo text)
 returns table(id uuid, area text, recibida_en timestamptz)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not (public.es_admin() or public.tiene_permiso('codigos_internos.ver') or public.tiene_permiso('codigos_internos.gasto')) then
    raise exception 'No tiene el permiso codigos_internos.ver ni codigos_internos.gasto para realizar esta operación'
      using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.id, a.nombre::text, c.recibida_en
    from public.ordenes_compra_materiales c
    join public.areas a on a.id = c.area_id
   where public.normalizar_codigo_interno(c.codigo_interno) = public.normalizar_codigo_interno(p_codigo);
end;
$$;
comment on function public.compras_del_area_del_codigo(text) is
  'Las OC de un área con este código interno, con el área y cuándo la recibió: para decir «La recibe…» en vez de «Por mandar a recojo».';
revoke all on function public.compras_del_area_del_codigo(text) from public, anon;
grant execute on function public.compras_del_area_del_codigo(text) to authenticated;

-- 7. Lo que ve el área -------------------------------------------------------------------------
-- Sus OC, de la más nueva a la más vieja, con lo que espera cada una. Solo las
-- de su área: la cuenta sin `compras.directa_area` no entra.
create or replace function public.compras_de_mi_area()
 returns table (id uuid, numero text, referencia text, proveedor text, motivo text, codigo_interno text, moneda text,
                con_factura boolean, total numeric, aprobacion text, motivo_rechazo text, motivo_anulacion text,
                creado_en timestamptz, emisor text, aprobado_en timestamptz, recibida_en timestamptz, receptor text,
                comprobantes integer, factura_registrada boolean, pagada boolean, area text)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_area uuid;
begin
  if not public.tiene_permiso('compras.directa_area') then
    raise exception 'No tienes permiso para ver las órdenes de compra de tu área.' using errcode = 'insufficient_privilege';
  end if;
  v_area := public.area_que_compra();
  return query
  select c.id, c.numero, c.referencia, c.proveedor, c.motivo, c.codigo_interno, c.moneda, c.con_factura,
         public.total_orden_compra(c.id), c.aprobacion, c.motivo_rechazo, c.motivo_anulacion, c.creado_en,
         nullif(btrim(concat_ws(' ', e.nombres, e.apellidos)), ''), c.aprobado_en, c.recibida_en,
         nullif(btrim(concat_ws(' ', r.nombres, r.apellidos)), ''),
         (select count(*)::integer from public.documentos_compra_material d
           where d.orden_compra_id = c.id and d.anulado_en is null and d.tipo in ('FACTURA', 'COMPROBANTE')),
         f.registrada,
         -- Con boleta, la regla de Cuentas por pagar (`compras_con_boleta_por_pagar`):
         -- lo pagado menos lo devuelto llega al total, o Tesorería la dio por
         -- cancelada con menos (`pago_que_cancela_la_compra`).
         -- Con factura: cada factura registrada de la OC ya no debe nada.
         case when c.con_factura then f.registrada and not f.debe
              else b.neto > 0 and (b.sin_completar or b.neto >= public.total_orden_compra(c.id)) end,
         a.nombre
    from public.ordenes_compra_materiales c
    join public.areas a on a.id = c.area_id
    left join public.usuarios e on e.id = c.creado_por
    left join public.usuarios r on r.id = c.recibida_por
    cross join lateral (
      select coalesce((select sum(p.monto) from public.pagos_orden_compra p
                        where p.orden_compra_id = c.id and p.anulado_en is null), 0)
             - coalesce((select sum(d.monto) from public.devoluciones_orden_compra d
                          where d.orden_compra_id = c.id and d.anulado_en is null), 0) as neto,
             coalesce((select x.sin_completar from public.pago_que_cancela_la_compra(c.id, null) x), false) as sin_completar
    ) b
    cross join lateral (
      select count(*) > 0 as registrada,
             coalesce(bool_or(ad.total - coalesce((select sum(x.monto) from public.pagos_adquisicion x
                                                    where x.adquisicion_id = ad.id and x.anulado_en is null), 0) > 0), false) as debe
        from public.facturas_de_la_compra(c.id) fc
        join public.adquisiciones ad on ad.id = fc.adquisicion_id and ad.estado = 'REGISTRADA'
    ) f
   where c.area_id = v_area
   order by c.creado_en desc
   limit 300;
end;
$$;
comment on function public.compras_de_mi_area() is
  'Las OC directas del área de la cuenta (compras.directa_area), con su aprobación, su pago y si ya se recibieron. Hasta 300, la más nueva primero.';
revoke all on function public.compras_de_mi_area() from public, anon;
grant execute on function public.compras_de_mi_area() to authenticated;

-- 8. Las políticas: el área lee sus OC, sus líneas y sus documentos, y adjunta su comprobante ----
-- Se suma una condición a la política vigente, sin reescribirla: la de siempre sigue igual.
do $$
declare
  v_pol record;
  v_expr text;
begin
  for v_pol in
    select * from (values
      -- En la OC misma, con sus columnas: la parte de la sesión se calcula una vez
      -- (`select`), no una búsqueda de la OC por cada fila.
      ('public', 'ordenes_compra_materiales', 'ver_ordenes_compra_materiales', 'using',
       '(area_id is not null and area_id = (select public.area_que_compra()) and (select public.tiene_permiso(''compras.directa_area'')))'),
      ('public', 'orden_compra_material_detalles', 'ver_orden_compra_material_detalles', 'using',
       'public.es_compra_de_mi_area(orden_compra_id)'),
      ('public', 'documentos_compra_material', 'ver_documentos_compra_material', 'using',
       'public.es_compra_de_mi_area(orden_compra_id)'),
      ('public', 'documentos_compra_material', 'crear_documentos_compra_material', 'with check',
       '(subido_por = public.usuario_actual() and public.es_compra_de_mi_area(orden_compra_id))'),
      ('public', 'proveedores', 'ver_proveedores', 'using',
       '(select public.tiene_permiso(''compras.directa_area''))'),
      ('storage', 'objects', 'mw_subir_documentos_compra', 'with check',
       '(bucket_id = ''documentos-compras'' and owner_id = (auth.uid())::text and public.es_compra_de_mi_area(public.orden_compra_de_ruta(name)))'),
      ('storage', 'objects', 'mw_verificar_documento_compra_propio', 'using',
       '(bucket_id = ''documentos-compras'' and owner_id = ((select auth.uid()))::text and public.es_compra_de_mi_area(public.orden_compra_de_ruta(name)))'),
      ('storage', 'objects', 'mw_leer_documentos_compra', 'using',
       '(bucket_id = ''documentos-compras'' and exists (select 1 from public.documentos_compra_material d where d.ruta_storage = objects.name and public.es_compra_de_mi_area(d.orden_compra_id)))')
    ) as t(esquema, tabla, politica, clausula, suma)
  loop
    select case when v_pol.clausula = 'using' then p.qual else p.with_check end into v_expr
      from pg_policies p
     where p.schemaname = v_pol.esquema and p.tablename = v_pol.tabla and p.policyname = v_pol.politica;
    if v_expr is null then
      raise exception 'Falta la política % de %.%: revísala antes de aplicar esta migración.', v_pol.politica, v_pol.esquema, v_pol.tabla;
    end if;
    if position('es_compra_de_mi_area' in v_expr) > 0 or position('compras.directa_area' in v_expr) > 0 then
      continue;  -- ya está
    end if;
    execute format('alter policy %I on %I.%I %s ((%s) or %s)', v_pol.politica, v_pol.esquema, v_pol.tabla,
                   v_pol.clausula, v_expr, v_pol.suma);
  end loop;
end $$;
