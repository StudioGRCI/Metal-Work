-- Las compras de oficina, aparte de las de planta (migración 20261212100000;
-- observaciones de Administración, entrega 3, 2026-12-11). Cada paso con la
-- cuenta del puesto y `set local role authenticated`:
--   * Administración registra y corrige los proveedores que son solo suyos; no
--     registra uno de Logística ni corrige los de Logística (cero filas);
--     RR. HH. no registra ninguno; Contabilidad (`proveedores.editar`) sí;
--   * Administración suma a su base un proveedor de Logística y lo saca; uno
--     que es solo suyo no se saca (se da de baja); RR. HH. no puede;
--   * Administración da de alta un insumo de oficina; el mismo nombre en la
--     misma unidad no crea otro; el mismo envío con otros datos lo dice;
--     Logística no puede; suma y saca uno del catálogo;
--   * Administración ve la guía de remisión de una OC de oficina (antes no), no
--     la de una de planta; RR. HH. no ve la de otra área;
--   * el precio de cada insumo contra la última compra al mismo proveedor y a otro;
--   * Diseño (que crea y corrige materiales) no mueve la base de oficina por la
--     API: no la marca, no la saca, no pasa un insumo ADM al taller ni da de
--     alta uno; sí sigue corrigiendo el nombre de un material;
--   * Logística, al dar de alta un material por nombre, no toma el insumo ADM.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA561', 'Oficina', 'qa-561-oficina@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('QA561', 'Personal', 'qa-561-rrhh@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('QA561', 'Contable', 'qa-561-conta@demo.pe', 'CONTABILIDAD', :'sede_id') as conta_id \gset
select test.crear_usuario('QA561', 'Compras', 'qa-561-compras@demo.pe', 'COMPRADOR', :'sede_id') as compras_id \gset
select test.crear_usuario('QA561', 'Diseno', 'qa-561-diseno@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
select set_config('prueba.oficina', :'oficina_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.conta', :'conta_id', true);
select set_config('prueba.compras', :'compras_id', true);
select set_config('prueba.diseno', :'diseno_id', true);
select set_config('prueba.prov_log', gen_random_uuid()::text, true);
select set_config('prueba.prov_otro', gen_random_uuid()::text, true);
select set_config('prueba.material', gen_random_uuid()::text, true);
select set_config('prueba.insumo', gen_random_uuid()::text, true);
select set_config('prueba.oc1', gen_random_uuid()::text, true);
select set_config('prueba.oc2', gen_random_uuid()::text, true);
select set_config('prueba.oc3', gen_random_uuid()::text, true);
select set_config('prueba.oc4', gen_random_uuid()::text, true);
select id as categoria_id from public.categorias_material where activo and codigo not like 'ADM\_%' order by nombre limit 1 \gset
select id as unidad_id from public.unidades_medida where activo order by codigo limit 1 \gset
select set_config('prueba.categoria', :'categoria_id', true);
-- La categoría de oficina (papelería) para el insumo con su código ADM.
select id as cat_ofi from public.categorias_material where codigo = 'ADM_PAP' \gset
select set_config('prueba.cat_ofi', :'cat_ofi', true);
select set_config('prueba.unidad', :'unidad_id', true);

-- Armazón: dos proveedores de Logística, un material y tres OC con su precio.
set local session_replication_role = replica;
insert into public.proveedores (id, tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito)
values (current_setting('prueba.prov_log')::uuid, 'RUC', '20990005614', 'QA FERRETERIA DE LOGISTICA 561 S.A.C.', 'CONTADO', 0),
       (current_setting('prueba.prov_otro')::uuid, 'RUC', '20990005622', 'QA OTRA FERRETERIA 561 S.A.C.', 'CONTADO', 0);
insert into public.materiales (id, codigo, descripcion, categoria_id, unidad_medida_id, activo)
values (current_setting('prueba.material')::uuid, 'QA-561', 'QA PAPEL BOND A4 561', :'categoria_id', :'unidad_id', true);
insert into public.ordenes_compra_materiales (id, numero, referencia, proveedor, proveedor_id, moneda, aprobacion, creado_en, creado_por, origen, motivo)
values (current_setting('prueba.oc1')::uuid, 'OC-9561-MW', 'QA-561-1', 'QA FERRETERIA DE LOGISTICA 561 S.A.C.', current_setting('prueba.prov_log')::uuid, 'PEN', 'NO_REQUERIDA', now() - interval '20 days', :'compras_id', 'DIRECTA', 'Prueba 561'),
       (current_setting('prueba.oc2')::uuid, 'OC-9562-MW', 'QA-561-2', 'QA OTRA FERRETERIA 561 S.A.C.', current_setting('prueba.prov_otro')::uuid, 'PEN', 'NO_REQUERIDA', now() - interval '10 days', :'compras_id', 'DIRECTA', 'Prueba 561'),
       (current_setting('prueba.oc3')::uuid, 'OC-9563-MW', 'QA-561-3', 'QA FERRETERIA DE LOGISTICA 561 S.A.C.', current_setting('prueba.prov_log')::uuid, 'PEN', 'NO_REQUERIDA', now(), :'compras_id', 'DIRECTA', 'Prueba 561');
insert into public.orden_compra_material_detalles (orden_compra_id, material_id, cantidad, precio_unitario)
values (current_setting('prueba.oc1')::uuid, current_setting('prueba.material')::uuid, 10, 100),
       (current_setting('prueba.oc2')::uuid, current_setting('prueba.material')::uuid, 10, 90),
       (current_setting('prueba.oc3')::uuid, current_setting('prueba.material')::uuid, 10, 110);
-- Y una OC de oficina (del área de Administración) con su guía, junto a la de planta.
insert into public.ordenes_compra_materiales (id, numero, referencia, proveedor, proveedor_id, moneda, aprobacion, creado_en, creado_por, origen, motivo, area_id)
values (current_setting('prueba.oc4')::uuid, 'OC-9564-MW', 'QA-561-4', 'QA OTRA FERRETERIA 561 S.A.C.', current_setting('prueba.prov_otro')::uuid, 'PEN', 'NO_REQUERIDA', now(), :'oficina_id', 'DIRECTA', 'Prueba 561',
        (select id from public.areas where codigo = 'ADM'));
insert into public.guias_remision_compra (orden_compra_id, numero, fecha_emision, nombre_archivo, ruta, tamano_bytes, cargada_por)
values (current_setting('prueba.oc3')::uuid, 'T001-561', current_date, 'guia.pdf', 'qa/561/guia.pdf', 120, :'conta_id'),
       (current_setting('prueba.oc4')::uuid, 'T001-562', current_date, 'guia.pdf', 'qa/561/guia-4.pdf', 120, :'conta_id');
set local session_replication_role = origin;

-- 1. Las funciones -------------------------------------------------------------
select test.afirmar(
  not has_function_privilege('anon', 'public.proveedor_de_oficina(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.registrar_insumo_de_oficina(uuid, text, text, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.insumo_de_oficina(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.precios_anteriores_de_compras(uuid[])', 'execute'),
  'Ninguna función nueva la ejecuta anon');
select test.afirmar(
  exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
           where r.codigo = 'ADMINISTRACION' and rp.permiso_codigo = 'proveedores.oficina'),
  'Administración tiene proveedores.oficina');

-- 2. El padrón de Administración -------------------------------------------------
create function pg_temp.como(p_quien text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_quien)::uuid);
end $$;

select pg_temp.como('oficina');
set local role authenticated;
insert into public.proveedores (tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito, de_administracion, de_logistica)
values ('RUC', '20990005631', 'QA LIBRERIA DE OFICINA 561 S.A.C.', 'CONTADO', 0, true, false);
reset role;
select test.afirmar(
  (select de_administracion and not de_logistica from public.proveedores where numero_documento = '20990005631'),
  'Administración registra su proveedor, solo de Administración');

select pg_temp.como('oficina');
select test.debe_fallar(
  $q$set local role authenticated; insert into public.proveedores (tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito, de_administracion, de_logistica)
     values ('RUC', '20990005649', 'QA COLADO 561 S.A.C.', 'CONTADO', 0, true, true)$q$,
  'Administración no registra un proveedor de Logística');
reset role;

do $$
declare v int;
begin
  perform test.como_usuario(current_setting('prueba.oficina')::uuid);
  set local role authenticated;
  update public.proveedores set telefono = '999561561' where numero_documento = '20990005631';
  get diagnostics v = row_count;
  if v <> 1 then raise exception 'Administración corrige su proveedor: % filas', v; end if;
  update public.proveedores set telefono = '999561561' where id = current_setting('prueba.prov_log')::uuid;
  get diagnostics v = row_count;
  if v <> 0 then raise exception 'Administración no corrige un proveedor de Logística: % filas', v; end if;
  reset role;
end $$;

select pg_temp.como('rrhh');
select test.debe_fallar(
  $q$set local role authenticated; insert into public.proveedores (tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito, de_administracion, de_logistica)
     values ('RUC', '20990005657', 'QA RRHH 561 S.A.C.', 'CONTADO', 0, true, false)$q$,
  'RR. HH. no registra proveedores');
reset role;

select pg_temp.como('conta');
set local role authenticated;
insert into public.proveedores (tipo_documento, numero_documento, razon_social, condicion_pago, dias_credito, de_administracion, de_logistica)
values ('RUC', '20990005665', 'QA DE LOS DOS 561 S.A.C.', 'CONTADO', 0, true, true);
reset role;
select test.afirmar(exists (select 1 from public.proveedores where numero_documento = '20990005665' and de_administracion and de_logistica),
  'Contabilidad registra un proveedor de los dos padrones');

-- Sumar y sacar de la base de Administración.
select pg_temp.como('oficina');
set local role authenticated;
select de_administracion as sumado from public.proveedor_de_oficina(current_setting('prueba.prov_log')::uuid, true) \gset
reset role;
select test.afirmar(:'sumado'::boolean and (select de_logistica from public.proveedores where id = current_setting('prueba.prov_log')::uuid),
  'Administración suma a su base un proveedor de Logística, que sigue de Logística');

select pg_temp.como('oficina');
set local role authenticated;
select de_administracion as sigue from public.proveedor_de_oficina(current_setting('prueba.prov_log')::uuid, false) \gset
reset role;
select test.afirmar(not :'sigue'::boolean, 'Administración lo saca de su base');

select pg_temp.como('oficina');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.proveedor_de_oficina((select id from public.proveedores where numero_documento = '20990005631'), false)$q$,
  'Uno solo de Administración no se saca de su base: se da de baja');
reset role;

select pg_temp.como('rrhh');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.proveedor_de_oficina(current_setting('prueba.prov_log')::uuid, true)$q$,
  'RR. HH. no suma proveedores a la base de Administración');
reset role;

-- 3. Los insumos de oficina ---------------------------------------------------------
select pg_temp.como('oficina');
set local role authenticated;
select material_id as insumo, ya_estaba from public.registrar_insumo_de_oficina(current_setting('prueba.insumo')::uuid, 'QA Toner 561', 'MAT', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid) \gset
reset role;
select test.afirmar(:'insumo'::uuid = current_setting('prueba.insumo')::uuid and not :'ya_estaba'::boolean
  and (select de_oficina from public.materiales where id = current_setting('prueba.insumo')::uuid),
  'Administración da de alta un insumo de oficina');
-- Su código sigue la serie de su tipo y su categoría: tras el último ADM-MAT-PAP-NNN.
select test.afirmar(
  (select codigo from public.materiales where id = current_setting('prueba.insumo')::uuid)
    = 'ADM-MAT-PAP-' || lpad((coalesce((select max(substring(codigo from 13)::int) from public.materiales
                                         where codigo ~ '^ADM-MAT-PAP-\d+$' and id <> current_setting('prueba.insumo')::uuid), 0) + 1)::text, 3, '0'),
  'El insumo nuevo toma el código que sigue en su serie ADM');
select pg_temp.como('oficina');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.registrar_insumo_de_oficina(gen_random_uuid(), 'QA Clip 561', 'MAT', current_setting('prueba.categoria')::uuid, current_setting('prueba.unidad')::uuid)$q$,
  'Un insumo de oficina pide una categoría de oficina');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.registrar_insumo_de_oficina(gen_random_uuid(), 'QA Clip 561', 'XYZ', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid)$q$,
  'Un insumo de oficina pide su tipo de la codificación');
reset role;

select pg_temp.como('oficina');
set local role authenticated;
select material_id as repetido, ya_estaba as estaba from public.registrar_insumo_de_oficina(gen_random_uuid(), 'qa  TONER 561', 'MAT', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid) \gset
reset role;
select test.afirmar(:'repetido'::uuid = current_setting('prueba.insumo')::uuid and :'estaba'::boolean,
  'El mismo nombre en la misma unidad no crea otro insumo');

select pg_temp.como('oficina');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.registrar_insumo_de_oficina(current_setting('prueba.insumo')::uuid, 'QA Otro nombre 561', 'MAT', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid)$q$,
  'El mismo envío con otros datos lo dice');
reset role;

select pg_temp.como('compras');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.registrar_insumo_de_oficina(gen_random_uuid(), 'QA De Logística 561', 'MAT', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid)$q$,
  'Logística no da de alta insumos de oficina');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.insumo_de_oficina(current_setting('prueba.material')::uuid, true)$q$,
  'Logística no suma insumos a la base de oficina');
reset role;

select pg_temp.como('oficina');
set local role authenticated;
select de_oficina as suma from public.insumo_de_oficina(current_setting('prueba.material')::uuid, true) \gset
select de_oficina as saca from public.insumo_de_oficina(current_setting('prueba.material')::uuid, false) \gset
reset role;
select test.afirmar(:'suma'::boolean and not :'saca'::boolean, 'Administración suma y saca un material del catálogo de su base');

-- 4. La guía de remisión ---------------------------------------------------------
select pg_temp.como('oficina');
set local role authenticated;
select count(*) as guias from public.guias_remision_compra where orden_compra_id = current_setting('prueba.oc4')::uuid \gset
select count(*) as guias_planta from public.guias_remision_compra where orden_compra_id = current_setting('prueba.oc3')::uuid \gset
reset role;
select test.afirmar(:'guias' = 1, 'Administración (compras.ver) ve la guía de remisión de la OC de oficina');
select test.afirmar(:'guias_planta' = 0, 'Y no la de una OC de planta, que es de Logística');

select pg_temp.como('rrhh');
set local role authenticated;
select count(*) as guias_rrhh from public.guias_remision_compra where orden_compra_id = current_setting('prueba.oc4')::uuid \gset
reset role;
select test.afirmar(:'guias_rrhh' = 0, 'RR. HH. no ve la guía de una OC que no es de su área');

-- 5. El precio contra las compras de antes -----------------------------------------
select pg_temp.como('oficina');
set local role authenticated;
select precio, mismo_precio, mismo_oc, otro_precio, otro_oc, otro_proveedor
  from public.precios_anteriores_de_compras(array[current_setting('prueba.oc3')::uuid]) \gset
select count(*) as primera from public.precios_anteriores_de_compras(array[current_setting('prueba.oc1')::uuid]) where mismo_precio is null and otro_precio is null \gset
reset role;
select test.afirmar(:'precio'::numeric = 110 and :'mismo_precio'::numeric = 100 and :'mismo_oc' = 'OC-9561-MW',
  'El precio de la OC contra la última compra al mismo proveedor');
select test.afirmar(:'otro_precio'::numeric = 90 and :'otro_oc' = 'OC-9562-MW' and :'otro_proveedor' = 'QA OTRA FERRETERIA 561 S.A.C.',
  'Y contra la última compra a otro proveedor');
select test.afirmar(:'primera' = 1, 'La primera compra de un insumo no tiene con qué compararse');

-- 6. Solo Administración mueve su base ---------------------------------------------
select id as insumo_adm from public.materiales where categoria_id = :'cat_ofi' and de_oficina order by codigo limit 1 \gset
select set_config('prueba.insumo_adm', :'insumo_adm', true);
select pg_temp.como('diseno');
select test.debe_fallar(
  $q$set local role authenticated; update public.materiales set de_oficina = true where id = current_setting('prueba.material')::uuid$q$,
  'Diseño no marca un material del taller como de oficina', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; update public.materiales set de_oficina = false where id = current_setting('prueba.insumo_adm')::uuid$q$,
  'Diseño no saca un insumo de la base de oficina', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; update public.materiales set categoria_id = current_setting('prueba.categoria')::uuid where id = current_setting('prueba.insumo_adm')::uuid$q$,
  'Diseño no pasa un insumo ADM a una categoría del taller', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, activo) values ('ADM-MAT-PAP-561', 'QA Sobre 561', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid, true)$q$,
  'Diseño no da de alta un insumo de oficina', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; update public.materiales set activo = false where id = current_setting('prueba.insumo_adm')::uuid$q$,
  'Diseño no retira un insumo de oficina', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; update public.materiales set descripcion = 'QA otro nombre' where id = current_setting('prueba.insumo_adm')::uuid$q$,
  'Diseño no renombra un insumo de oficina', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; update public.materiales set categoria_id = current_setting('prueba.cat_ofi')::uuid where id = current_setting('prueba.material')::uuid$q$,
  'Diseño no pasa un material del taller a una categoría de oficina', 'Solo Administración');
select test.debe_fallar(
  $q$set local role authenticated; insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, activo, de_oficina) values ('QA-561-B', 'QA Sobre 561 B', current_setting('prueba.categoria')::uuid, current_setting('prueba.unidad')::uuid, true, true)$q$,
  'Diseño no da de alta un material marcado de oficina', 'Solo Administración');
set local role authenticated;
update public.materiales set descripcion = 'QA PAPEL BOND A4 561 CORREGIDO' where id = current_setting('prueba.material')::uuid;
reset role;
select test.afirmar((select descripcion = 'QA PAPEL BOND A4 561 CORREGIDO' from public.materiales where id = current_setting('prueba.material')::uuid),
  'Diseño sigue corrigiendo el nombre de un material del taller');
select test.afirmar((select de_oficina and categoria_id = current_setting('prueba.cat_ofi')::uuid from public.materiales where id = current_setting('prueba.insumo_adm')::uuid),
  'El insumo de oficina sigue en su base y en su categoría');
-- Administración lo mueve con su función, que pide su permiso.
select pg_temp.como('oficina');
set local role authenticated;
select * from public.insumo_de_oficina(current_setting('prueba.insumo_adm')::uuid, false) \gset sacado_
reset role;
select test.afirmar((select not de_oficina from public.materiales where id = current_setting('prueba.insumo_adm')::uuid),
  'Administración sí saca un insumo de su base');

-- 7. Logística no toma un insumo de oficina al dar de alta uno por nombre (20261212120000)
select descripcion as adm_nombre, unidad_medida_id as adm_unidad from public.materiales where id = current_setting('prueba.insumo_adm')::uuid \gset
select set_config('prueba.adm_nombre', :'adm_nombre', true);
select set_config('prueba.adm_unidad', :'adm_unidad', true);
select pg_temp.como('compras');
set local role authenticated;
select material_id as alta_id, ya_estaba as alta_ya_estaba
  from public.logistica_alta_material(gen_random_uuid(), current_setting('prueba.adm_nombre'), current_setting('prueba.categoria')::uuid, current_setting('prueba.adm_unidad')::uuid) \gset
reset role;
select test.afirmar(:'alta_id'::uuid <> current_setting('prueba.insumo_adm')::uuid and not :'alta_ya_estaba'::boolean,
  'Con el nombre de un insumo de oficina, Logística da de alta un material del taller, no elige el ADM');
select test.debe_fallar(
  $q$set local role authenticated; select * from public.logistica_alta_material(gen_random_uuid(), 'QA Engrapador 561', current_setting('prueba.cat_ofi')::uuid, current_setting('prueba.unidad')::uuid)$q$,
  'Logística no da de alta un material en una categoría de oficina', 'base de insumos de Administración');

rollback;
