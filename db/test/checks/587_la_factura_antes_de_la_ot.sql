-- Contabilidad factura antes de que Administración cargue la OT (migración
-- 20261229600000, entrega 6A del plan «áreas conectadas pero independientes»):
-- regla 2 de «Entre áreas», en «Avisa».
--   1. Contabilidad registra la factura de la cotización aprobada de una unidad
--      sin OT: entra sin código, a Administración le queda el pendiente y
--      Tesorería la tiene por cobrar, con un aviso que dice que no tiene OT.
--   2. Tesorería la cobra con la caja: el cobro dice que todavía no tiene OT.
--   3. Administración carga la OT: la factura toma su código, una sola vez, se
--      cierra el pendiente y Contabilidad recibe el aviso.
--   4. En una cotización de tres unidades: la factura de la unidad 2 y la de
--      toda la cotización entran sin OT. La ventana de la OT ve la unidad 2
--      «ya facturada» aunque no tenga código. Cada unidad toma su código al
--      cargarse la suya. La OT de la unidad 3 se queda sin código: otra factura
--      de toda la cotización no entra, y cuando Administración le devuelve el
--      código con «Editar OT», la factura lo toma y su pendiente se cierra.
--   5. La factura anulada cierra su pendiente y ya no toma el código.
--   6. Lo que sigue frenando: la cotización sin aprobar no se factura, y el
--      almacenero no factura.
--   7. Quién ve el pendiente: Administración y Gerencia; el almacenero no.
--   8. Con la regla en «Frena», todo vuelve a lo de antes.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000587', 'PRUEBAS 587 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA587', 'Taller prueba de la factura antes de la OT') on conflict (codigo) do nothing;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['VENDEDOR', 'GERENTE', 'ADMINISTRACION', 'CONTABILIDAD', 'TESORERIA', 'ALMACENERO', 'DISENO'] loop
    v_id := test.crear_usuario(initcap(v), 'Check 587', lower(v) || '.587@prueba.local', v, (select id from public.sedes where codigo = 'QA587'));
    perform set_config('prueba.' || lower(v), v_id::text, true);
  end loop;
  foreach v in array array['cot1', 'cot3', 'cotn', 'cotx', 'ot1', 'ot31', 'ot32', 'ot33', 'otx',
                           'f1', 'f32', 'f30', 'f3b', 'fn', 'fx', 'fr', 'c1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  foreach v in array array['f1:f1', 'f32:f32', 'f30:f30', 'f3b:f3b', 'fn:fn', 'fx:fx', 'fr:fr', 'c1:f1'] loop
    perform set_config('prueba.' || split_part(v, ':', 1) || '_ruta',
                       current_setting('prueba.' || split_part(v, ':', 2), true) || '/' || gen_random_uuid() || '.pdf', true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
  perform set_config('prueba.carroceria', (select id from public.tipos_carroceria where activo order by orden_secuencia limit 1)::text, true);
  perform set_config('prueba.caja', test.crear_caja('PEN')::text, true);
  insert into public.clientes (tipo_documento, numero_documento, razon_social)
  values ('RUC', '20990000587', 'QA CLIENTE DE LA FACTURA ANTES DE LA OT S.A.C.') returning id::text into v;
  perform set_config('prueba.cliente', v, true);
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
-- Administración carga la OT de una unidad, con su PDF ya subido.
create or replace function pg_temp.cargar_en(p_cot text, p_ot text, p_codigo text, p_numero text, p_unidad integer) returns uuid language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', 'ot/' || current_setting('prueba.' || p_ot) || '/orden.pdf', current_setting('prueba.administracion'),
          '{"mimetype": "application/pdf", "size": 100}');
  return public.cargar_codigo_y_ot_de_cotizacion(
    pg_temp.id(p_cot), pg_temp.id(p_ot), p_codigo, p_numero, 'SEMIRREMOLQUE',
    current_setting('prueba.hoy')::date + 30, 'ot/' || current_setting('prueba.' || p_ot) || '/orden.pdf', 'orden.pdf', 100,
    null, null, p_unidad);
end $$;
-- Contabilidad registra una factura en soles: p_unidad = 0 es toda la cotización.
create or replace function pg_temp.facturar(p_f text, p_cot text, p_numero text, p_total numeric, p_unidad integer)
returns uuid language sql as $$
  select public.registrar_factura_venta_de_unidad(pg_temp.id(p_f), pg_temp.id(p_cot), p_numero,
    current_setting('prueba.hoy')::date, current_setting('prueba.hoy')::date + 30, 'PEN', p_total, null,
    current_setting('prueba.' || p_f || '_ruta'), 'f.pdf', p_unidad);
$$;
create or replace function pg_temp.pendientes(p_f text, p_estado text) returns integer language sql as $$
  select count(*)::integer from public.pendientes_entre_areas
   where regla_codigo = 'CODIGO_INTERNO_PARA_FACTURAR' and documento_tipo = 'FACTURA_VENTA'
     and documento_id = pg_temp.id(p_f) and estado = p_estado;
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- El pendiente le queda al área que da el paso, no a quien solo consulta.
select test.afirmar(
  not exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
               where rp.permiso_codigo = 'ordenes.crear' and r.codigo not in ('ADMINISTRACION', 'ADMIN')),
  'la OT la carga Administración: Gerencia consulta y no ve el pendiente en su «Te toca»');
select test.afirmar(
  (select modo = 'AVISA' and gobernada and not pide_motivo and permiso_que_debe = 'ordenes.crear' and documento_tipo = 'FACTURA_VENTA'
     from public.reglas_entre_areas where codigo = 'CODIGO_INTERNO_PARA_FACTURAR'),
  'la regla 2 está en «Avisa», gobernada, sin motivo escrito y debida por quien carga la OT');

-- Los archivos de las cotizaciones, de las facturas y del cobro.
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'cotizaciones-pdf', 'cot/' || current_setting('prueba.' || c) || '/v1.pdf', current_setting('prueba.vendedor'),
       '{"mimetype": "application/pdf", "size": 120}'::jsonb
  from unnest(array['cot1', 'cot3', 'cotn', 'cotx']) c;
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'facturas-venta', current_setting('prueba.' || f || '_ruta'), current_setting('prueba.contabilidad'), '{"mimetype": "application/pdf", "size": 900}'::jsonb
  from unnest(array['f1', 'f32', 'f30', 'f3b', 'fn', 'fx', 'fr']) f;
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('cobros-venta', current_setting('prueba.c1_ruta'), current_setting('prueba.tesoreria'), '{"mimetype": "application/pdf", "size": 900}'::jsonb);

select pg_temp.como('vendedor');
set local role authenticated;
insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
select pg_temp.id(c), 'QA-587-' || upper(right(c, 1)), pg_temp.id('cliente'), pg_temp.id('carroceria'),
       'v1.pdf', 'cot/' || current_setting('prueba.' || c) || '/v1.pdf', 'application/pdf', 120, pg_temp.id('vendedor'), m, 'PEN', n
  from (values ('cot1', 11800, 1), ('cot3', 35400, 3), ('cotn', 11800, 1), ('cotx', 11800, 1)) x(c, m, n);
reset role;
insert into public.cotizaciones_pdf_igv (cotizacion_id, version, incluye_igv, confirmado_por)
select pg_temp.id(c), 1, true, pg_temp.id('vendedor') from unnest(array['cot1', 'cot3', 'cotn', 'cotx']) c
on conflict (cotizacion_id) do update set incluye_igv = excluded.incluye_igv;

-- La cotización N se queda sin aprobar.
select pg_temp.como('gerente');
set local role authenticated;
update public.cotizaciones_pdf set estado = 'APROBADA' where id in (pg_temp.id('cot1'), pg_temp.id('cot3'), pg_temp.id('cotx'));
reset role;

-- ============================================ 1. La factura de una unidad sin OT
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.facturar('f1', 'cot1', 'E001-58701', 5900, 1);
reset role;
select test.afirmar(
  (select f.codigo_interno is null and u.codigo_interno is null and u.numero_de_unidad = 1
     from public.facturas_venta f join public.facturas_venta_unidades u on u.factura_id = f.id where f.id = pg_temp.id('f1')),
  'la factura entra sin código, con su unidad');
select test.afirmar(pg_temp.pendientes('f1', 'ABIERTO') = 1, 'a Administración le queda el pendiente de cargar la OT');
select test.afirmar(
  (select documento_nombre = 'Factura E001-58701 · cotización QA-587-1' and debe = 'Administración'
     from public.pendientes_entre_areas where documento_id = pg_temp.id('f1')),
  'el pendiente nombra la factura y su cotización');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones n
    where n.usuario_id = pg_temp.id('tesoreria') and n.origen_id = pg_temp.id('f1')
      and n.cuerpo like '%cotización QA-587-1, todavía sin OT ni código interno%'),
  'Tesorería la tiene por cobrar, y el aviso dice que todavía no tiene OT');
-- Tesorería la ve en sus cuentas por cobrar, con su saldo.
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(
  (select saldo = 5900 and codigo_interno is null from public.v_facturas_venta where id = pg_temp.id('f1')),
  'Tesorería la lee con su saldo y sin código');
reset role;

-- ============================================ 2. Tesorería la cobra antes de la OT
select pg_temp.como('tesoreria');
set local role authenticated;
select public.registrar_cobro_factura(pg_temp.id('c1'), pg_temp.id('f1'), current_setting('prueba.hoy')::date, 1000, false,
  'OP-587', current_setting('prueba.c1_ruta'), current_setting('prueba.caja')::uuid, null);
reset role;
select test.afirmar(
  (select count(*) = 1 from public.notificaciones n
    where n.usuario_id = pg_temp.id('contabilidad') and n.origen_id = pg_temp.id('c1')
      and n.cuerpo like '%cotización QA-587-1, todavía sin OT%'),
  'el aviso del cobro a Contabilidad dice que la factura todavía no tiene OT');

-- ============================================ 3. Administración carga la OT y la factura toma su código
select pg_temp.como('administracion');
set local role authenticated;
-- La ventana de la OT de una cotización de una sola unidad sabe que la factura ya está y toma su código.
select test.afirmar(
  (select count(*) = 1 and bool_and(numero_de_unidad = 1 and codigo_facturado is null)
     from public.unidades_libres_ya_facturadas(array[pg_temp.id('cot1')])),
  'la cotización de una unidad facturada antes de su OT sale para la ventana de la OT, sin código');
select pg_temp.cargar_en('cot1', 'ot1', 'qa-587 uno', '95871', null);
reset role;
select test.afirmar(
  (select f.codigo_interno = 'QA-587 UNO' and u.codigo_interno = 'QA-587 UNO'
     from public.facturas_venta f join public.facturas_venta_unidades u on u.factura_id = f.id where f.id = pg_temp.id('f1')),
  'al cargar la OT, la factura y su unidad toman el código (' ||
    coalesce((select codigo_interno from public.facturas_venta where id = pg_temp.id('f1')), 'nada') || ')');
select test.afirmar(pg_temp.pendientes('f1', 'CERRADO') = 1 and pg_temp.pendientes('f1', 'ABIERTO') = 0, 'y su pendiente se cerró solo');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones
    where usuario_id = pg_temp.id('contabilidad') and origen_id = pg_temp.id('f1') and titulo = 'Factura E001-58701 con su código: QA-587 UNO'),
  'Contabilidad recibe el aviso');
select test.debe_fallar($q$update public.facturas_venta set codigo_interno = 'OTRO' where id = pg_temp.id('f1')$q$,
  'el código tomado no se cambia', 'no se corrige');
select test.debe_fallar($q$update public.facturas_venta_unidades set codigo_interno = 'OTRO' where factura_id = pg_temp.id('f1')$q$,
  'ni el de su unidad', 'no se corrige');

-- ============================================ 4. Tres unidades: la de la unidad 2 y la de toda la cotización
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.facturar('f32', 'cot3', 'E001-58732', 5000, 2);
select pg_temp.facturar('f30', 'cot3', 'E001-58730', 3000, 0);
reset role;
select test.afirmar(
  (select count(*) = 3 and count(codigo_interno) = 0 from public.facturas_venta_unidades where factura_id = pg_temp.id('f30')),
  'la de toda la cotización se reparte entre sus tres unidades, sin código');
select test.afirmar(pg_temp.pendientes('f32', 'ABIERTO') = 1 and pg_temp.pendientes('f30', 'ABIERTO') = 1, 'cada factura con su pendiente');

select pg_temp.como('administracion');
set local role authenticated;
select pg_temp.cargar_en('cot3', 'ot31', 'qa-587 tres-1', '95872', 1);
-- Quedan libres la 2 y la 3: la ventana de la OT ve que la 2 ya tiene su factura, aunque sin código.
select test.afirmar(
  (select count(*) = 1 and bool_and(numero_de_unidad = 2 and codigo_facturado is null)
     from public.unidades_libres_ya_facturadas(array[pg_temp.id('cot3')])),
  'la unidad 2 sale ya facturada, sin código, para que Administración elija bien la unidad de la OT');
reset role;
select test.afirmar(
  (select f.codigo_interno = 'QA-587 TRES-1' from public.facturas_venta f where f.id = pg_temp.id('f30'))
  and (select string_agg(coalesce(codigo_interno, '-'), ',' order by numero_de_unidad) = 'QA-587 TRES-1,-,-'
         from public.facturas_venta_unidades where factura_id = pg_temp.id('f30')),
  'la de toda la cotización toma el código de la unidad 1 y espera las otras dos');
select test.afirmar(pg_temp.pendientes('f30', 'ABIERTO') = 1 and pg_temp.pendientes('f32', 'ABIERTO') = 1,
  'los dos pendientes siguen abiertos');

select pg_temp.como('administracion');
set local role authenticated;
select pg_temp.cargar_en('cot3', 'ot32', 'qa-587 tres-2', '95873', 2);
reset role;
select test.afirmar(
  (select codigo_interno = 'QA-587 TRES-2' from public.facturas_venta where id = pg_temp.id('f32'))
  and pg_temp.pendientes('f32', 'CERRADO') = 1 and pg_temp.pendientes('f30', 'ABIERTO') = 1,
  'con la OT de la unidad 2, su factura toma el código y cierra; la de toda la cotización espera la 3');

-- La unidad 3 se queda sin código con su OT ya cargada (la OT entra sin que la
-- factura lo vea, y su unidad queda sin código): no es una OT por cargar.
set constraints all immediate;
alter table public.ordenes_trabajo disable trigger trg_ot_da_su_codigo_a_la_factura;
select pg_temp.como('administracion');
set local role authenticated;
select pg_temp.cargar_en('cot3', 'ot33', 'qa-587 tres-3', '95874', 3);
reset role;
set constraints all immediate;
alter table public.ordenes_trabajo enable trigger trg_ot_da_su_codigo_a_la_factura;
set local session_replication_role = replica;
update public.unidades set codigo_interno = null
 where id = (select unidad_id from public.ordenes_trabajo where id = pg_temp.id('ot33'));
set local session_replication_role = origin;
select test.afirmar(pg_temp.pendientes('f30', 'ABIERTO') = 1, 'sin el código de la unidad 3, la de toda la cotización sigue esperando');

-- Otra de toda la cotización no entra: la OT de la unidad 3 ya está, le falta el código.
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.facturar('f3b', 'cot3', 'E001-58733', 3000, 0)$q$,
  'la de toda la cotización con una OT sin código no entra', 'se quedó sin código interno');
select test.debe_fallar($q$select pg_temp.facturar('f3b', 'cot3', 'E001-58733', 3000, 3)$q$,
  'ni la de la unidad 3', 'se quedó sin código interno');
reset role;
select test.afirmar(pg_temp.pendientes('f3b', 'ABIERTO') = 0, 'y no deja pendiente');

-- Diseño le pone el código a la unidad desde su ficha (sin tocar la OT): la
-- factura lo toma por su unidad. «Editar OT» de Administración también llega,
-- porque además cambia la OT.
select pg_temp.como('diseno');
set local role authenticated;
update public.unidades set codigo_interno = 'qa-587 tres-3'
 where id = (select unidad_id from public.ordenes_trabajo where id = pg_temp.id('ot33'));
reset role;
select test.afirmar(
  (select public.normalizar_codigo_interno(u.codigo_interno) = 'QA-587 TRES-3' from public.unidades u
     join public.ordenes_trabajo o on o.unidad_id = u.id where o.id = pg_temp.id('ot33')),
  'Diseño le devolvió el código a la unidad 3');
select test.afirmar(
  (select string_agg(codigo_interno, ',' order by numero_de_unidad) = 'QA-587 TRES-1,QA-587 TRES-2,QA-587 TRES-3'
     from public.facturas_venta_unidades where factura_id = pg_temp.id('f30'))
  and pg_temp.pendientes('f30', 'CERRADO') = 1,
  'con el código de la unidad 3, la de toda la cotización tiene sus tres códigos y su pendiente se cierra');
select test.afirmar(
  (select count(*) = 3 from public.v_facturas_venta_por_unidad where factura_id = pg_temp.id('f30') and codigo_interno like 'QA-587 TRES-%'),
  'y lo de cada unidad cae en su código, como cuando se factura con la OT cargada');

-- ============================================ 5. La factura anulada cierra su pendiente
select pg_temp.como('contabilidad');
set local role authenticated;
select pg_temp.facturar('fx', 'cotx', 'E001-58799', 1000, 1);
select public.anular_factura_venta(pg_temp.id('fx'), 'Se emitió con el monto equivocado.');
reset role;
select test.afirmar(pg_temp.pendientes('fx', 'CERRADO') = 1 and pg_temp.pendientes('fx', 'ABIERTO') = 0,
  'la factura anulada ya no espera su OT');
select pg_temp.como('administracion');
set local role authenticated;
select pg_temp.cargar_en('cotx', 'otx', 'qa-587 equis', '95875', null);
reset role;
select test.afirmar((select codigo_interno is null from public.facturas_venta where id = pg_temp.id('fx')),
  'y ya no toma el código: queda como evidencia');

-- ============================================ 6. Lo que sigue frenando
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.facturar('fn', 'cotn', 'E001-58702', 1000, 1)$q$,
  'la cotización sin aprobar no se factura', 'no está aprobada');
reset role;
select pg_temp.como('almacenero');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.facturar('fn', 'cot1', 'E001-58703', 1000, 1)$q$,
  'el almacenero no factura', 'No tiene el permiso contabilidad.facturar');
reset role;

-- ============================================ 7. Quién ve el pendiente
do $$
declare v_adm int; v_ger int; v_alm int;
begin
  perform pg_temp.como('administracion');
  set local role authenticated;
  select count(*) into v_adm from public.pendientes_entre_areas where documento_id = pg_temp.id('f30');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  select count(*) into v_ger from public.pendientes_entre_areas where documento_id = pg_temp.id('f30');
  reset role;
  perform pg_temp.como('almacenero');
  set local role authenticated;
  select count(*) into v_alm from public.pendientes_entre_areas where documento_id = pg_temp.id('f30');
  reset role;
  perform test.afirmar(v_adm = 1 and v_ger = 1 and v_alm = 0, format('Administración %s, Gerencia %s, almacenero %s', v_adm, v_ger, v_alm));
end $$;

-- ============================================ 8. Con la regla en «Frena», como antes
-- Sin sesión, como la migración: la regla la cambia quien administra el sistema.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
select public.cambiar_regla_entre_areas('CODIGO_INTERNO_PARA_FACTURAR', 'FRENA', null, 'Check 587: vuelve a frenar.');
select pg_temp.como('gerente');
set local role authenticated;
update public.cotizaciones_pdf set estado = 'APROBADA' where id = pg_temp.id('cotn');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($q$select pg_temp.facturar('fr', 'cotn', 'E001-58704', 1000, 1)$q$,
  'en «Frena», la cotización sin OT no se factura', 'todavía no tiene código interno');
reset role;
select test.afirmar(pg_temp.pendientes('fr', 'ABIERTO') = 0, 'y no queda pendiente');

rollback;
