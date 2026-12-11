-- La OT lleva la orden de compra del cliente (observaciones de Administración,
-- pedidos 4 y 5, entrega 2, 2026-12-10).
--
-- Administración pidió un botón propio para la OC que el cliente manda: hoy la
-- guarda en una carpeta aparte y nadie la encuentra junto a su OT. Lleva el
-- precio que el cliente aceptó, así que la ven solo quienes ven los montos de la
-- OT —Administración, Contabilidad, Tesorería y Gerencia (la General y la
-- Comercial)—, y nunca la planta: supervisores, operarios, Diseño ni el jefe de
-- taller (pedido 5: «montos solo para Administración, Contabilidad y Gerencia»).
-- La sube Administración, que es quien carga la OT (`ordenes.crear`).
--
-- Va en `ot_adjuntos`, como el PDF de la orden y la ficha técnica, con su tipo
-- `OC_CLIENTE` y su nombre de archivo propio (`oc-cliente-<uuid>`): así la
-- política de Storage que deja leer el archivo que una fila nombra solo se lo
-- abre a quien ve esa fila.
--
-- No borra datos ni cambia filas: suma un tipo, una función y tres condiciones
-- a las políticas que ya existen.

-- 0. Que las políticas sigan como el repositorio las conoce --------------------
-- Se reescriben enteras: si alguien las cambió a mano en el editor, este
-- reemplazo se llevaría ese cambio sin aviso.
do $$
declare
  v record;
  -- Lo que da md5(qual || '|' || with_check) en producción el 2026-12-10, antes de esta migración.
  c_esperados constant jsonb := jsonb_build_object(
    'borrar_ot_adjuntos', jsonb_build_array('cc3843c88049b6ac1798d2b8cd2d6eb1'),
    'crear_ot_adjuntos',  jsonb_build_array('25c01f02424580cc72192eecd5d27343'),
    'ver_ot_adjuntos',    jsonb_build_array('c19f8e3da1de8e44e1bee3947f7c65da'));
begin
  for v in
    select p.policyname, md5(coalesce(p.qual, '') || '|' || coalesce(p.with_check, '')) as huella
      from pg_policies p
     where p.schemaname = 'public' and p.tablename = 'ot_adjuntos'
       and p.policyname in ('borrar_ot_adjuntos', 'crear_ot_adjuntos', 'ver_ot_adjuntos')
  loop
    -- Ya con la OC del cliente: la migración corrió antes y vuelve a dejar lo mismo.
    continue when (select coalesce(qual, '') || coalesce(with_check, '') from pg_policies
                    where schemaname = 'public' and tablename = 'ot_adjuntos' and policyname = v.policyname) like '%OC_CLIENTE%';
    if not (c_esperados -> v.policyname) ? v.huella then
      raise exception 'La política % de ot_adjuntos no es la que el repositorio conoce (huella %): revísala antes de aplicar esta migración.', v.policyname, v.huella;
    end if;
  end loop;
end $$;

-- 1. Quién ve lo comercial de una OT --------------------------------------------
-- Las mismas cuentas a las que la OT les muestra su cotización
-- (`veLoComercialDeLaOt` en la aplicación): quien ve las cotizaciones aprobadas
-- (Administración, Contabilidad, Tesorería y Gerencia General), quien las revisa
-- (Gerencia General) y quien lee el documento comercial sin registrarlo
-- (Gerencia Comercial). Ventas registra cotizaciones (`cotizaciones.crear`) y
-- conserva su propia pantalla, como hasta hoy en la OT.
create or replace function public.ve_lo_comercial_de_la_ot()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.es_admin()
      or public.tiene_permiso('cotizaciones.ver_aprobadas')
      or public.tiene_permiso('cotizaciones.revisar')
      or (public.tiene_permiso('cotizaciones.ver_pdf_comercial') and not public.tiene_permiso('cotizaciones.crear'));
$$;
comment on function public.ve_lo_comercial_de_la_ot() is
  'Si quien mira ve los montos de una OT y su OC del cliente: Administración, Contabilidad, Tesorería y Gerencia (General y Comercial). La planta no (migración 20261210700000).';
revoke all on function public.ve_lo_comercial_de_la_ot() from public, anon;
grant execute on function public.ve_lo_comercial_de_la_ot() to authenticated;

-- 2. El tipo nuevo -----------------------------------------------------------------
alter table public.ot_adjuntos drop constraint if exists ck_ot_adjunto_tipo;
alter table public.ot_adjuntos add constraint ck_ot_adjunto_tipo
  check (tipo in ('ORDEN', 'CRONOGRAMA', 'FICHA_VEHICULO', 'OC_CLIENTE'));
comment on column public.ot_adjuntos.tipo is
  'ORDEN: el PDF de la orden. CRONOGRAMA: el Excel que Diseño carga. FICHA_VEHICULO: la ficha técnica del camión o tracto, que Diseño adjunta (desde el 2026-11-06). OC_CLIENTE: la orden de compra del cliente, que sube Administración y ven solo quienes ven los montos (desde el 2026-12-10).';

-- 3. Quién la ve, quién la sube y quién la quita -------------------------------------
-- Ver: lo de antes, y la OC solo a quien ve lo comercial. El archivo en Storage
-- sigue a la fila (`mw_leer_adjuntos_ot` pide que una fila visible lo nombre).
alter policy ver_ot_adjuntos on public.ot_adjuntos
  using (public.puede_ver_orden(orden_id)
         and (tipo <> 'ORDEN' or (select public.puede_ver_pdf_ot()) or subido_por = (select public.usuario_actual()))
         and (tipo <> 'OC_CLIENTE' or (select public.ve_lo_comercial_de_la_ot())));

-- Subir: lo de antes para los otros tipos; la OC, solo Administración (o el
-- administrador del sistema), con su nombre propio. El jefe de taller edita la
-- OT (`ordenes.editar`) pero no sube la OC del cliente.
alter policy crear_ot_adjuntos on public.ot_adjuntos
  with check (((tipo <> 'OC_CLIENTE'
                and (public.es_admin()
                     or (public.tiene_permiso('produccion.actividades') and not public.es_supervision_de_area())
                     or public.tiene_permiso('ordenes.editar')
                     or public.tiene_permiso('ordenes.crear')
                     or public.tiene_permiso('ordenes.abrir_taller')
                     or (tipo = 'CRONOGRAMA' and public.tiene_permiso('diseno.planos'))
                     or (tipo = 'FICHA_VEHICULO' and public.tiene_permiso('diseno.codigos')
                         and ruta_storage ~ '^ot/[0-9a-fA-F-]{36}/ficha-[0-9a-f-]{36}\.(pdf|jpg|png)$')))
               or (tipo = 'OC_CLIENTE'
                   and (public.es_admin() or public.tiene_permiso('ordenes.crear'))
                   and ruta_storage ~ '^ot/[0-9a-fA-F-]{36}/oc-cliente-[0-9a-f-]{36}\.(pdf|jpg|png)$'))
              and public.puede_ver_orden(orden_id)
              and subido_por = public.usuario_actual());

-- Quitar: lo de antes, y la OC solo Administración (o el administrador del sistema).
alter policy borrar_ot_adjuntos on public.ot_adjuntos
  using ((public.es_admin()
          or subido_por = public.usuario_actual()
          or public.tiene_permiso('ordenes.editar')
          or (public.tiene_permiso('produccion.cualquier_area') and public.tiene_permiso('produccion.actividades')))
         and (tipo <> 'OC_CLIENTE' or public.es_admin() or public.tiene_permiso('ordenes.crear')));

-- 4. La OT anulada no recibe una OC nueva ------------------------------------------
-- Como su PDF (`fn_la_orden_anulada_no_cambia_su_pdf`): anulada, queda como evidencia.
create or replace function public.fn_la_oc_del_cliente_no_va_a_ot_anulada()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_numero text;
begin
  if new.tipo = 'OC_CLIENTE' then
    select o.numero into v_numero from public.ordenes_trabajo o
     where o.id = new.orden_id and o.estado = 'ANULADA';
    if found then
      raise exception 'La orden % está anulada: ya no se le sube la OC del cliente.', v_numero
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.fn_la_oc_del_cliente_no_va_a_ot_anulada() from public, anon, authenticated;
create or replace trigger trg_la_oc_del_cliente_no_va_a_ot_anulada
  before insert on public.ot_adjuntos
  for each row execute function public.fn_la_oc_del_cliente_no_va_a_ot_anulada();

-- 5. Ni se le quita la que tiene -----------------------------------------------------
-- Cerrado desde los dos lados (skill `esquema`): anulada, la OC que tenía se queda
-- como evidencia, como su PDF (`fn_el_pdf_de_la_orden_se_queda`). Sin esto, solo la
-- pantalla escondía el tacho y una pestaña abierta antes de anular la quitaba
-- (auditoría de la entrega 2). Disparador propio: no se redefine el del PDF.
create or replace function public.fn_la_oc_de_la_ot_anulada_se_queda()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_numero text;
begin
  if old.tipo = 'OC_CLIENTE' then
    select o.numero into v_numero from public.ordenes_trabajo o
     where o.id = old.orden_id and o.estado = 'ANULADA';
    if found then
      raise exception 'La orden % está anulada: su OC del cliente se queda como evidencia.', v_numero
        using errcode = 'check_violation';
    end if;
  end if;
  return old;
end;
$$;
revoke all on function public.fn_la_oc_de_la_ot_anulada_se_queda() from public, anon, authenticated;
create or replace trigger trg_la_oc_de_la_ot_anulada_se_queda
  before delete on public.ot_adjuntos
  for each row execute function public.fn_la_oc_de_la_ot_anulada_se_queda();
