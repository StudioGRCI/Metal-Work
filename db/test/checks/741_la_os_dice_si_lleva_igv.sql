-- La orden de servicio dice si lleva IGV (migración 20270129100000).
--
--   1. Logística la emite sin IGV: el total es el monto y no hay detracción. Con un
--      tipo de detracción, o sin decir si lleva, no sale. El reenvío que solo cambia
--      el IGV no pasa por el mismo.
--   2. La pantalla de antes emite con IGV y no lo cambia al corregir.
--   3. Control de compras, Adquisiciones, el código interno, Aprobación y Tesorería
--      dicen el mismo total, cada uno con la cuenta de su puesto.
--   4. Tesorería paga el monto y no más.
--   5. Logística le quita el IGV a la de caja chica ya pagada y conforme, y el total
--      calza con lo pagado. Contabilidad no lo cambia.
--      La pagada a cuenta por su monto queda pagada para Tesorería, su globo,
--      Adquisiciones, el aviso y la anulación, y vuelve a deber si se le pone el IGV.
--      Su comprobante no «falta»: en la caja chica puede no haber.
--   6. No se le quita si ya se pagó más —ni S/ 0.90—, ni con la detracción depositada.
--   7. La que Gerencia aprobó sin IGV no pasa a llevarlo; la que aprobó con IGV y se
--      desmarcó por error, sí, diciendo su detracción. La conforme dice otra salida: ya
--      no se anula.
--   8. Gerencia no aprueba con lo de antes si el IGV cambió mientras la miraba.
--   9. En dólares, y sin tipo de cambio.
--
-- Los montos van escritos a mano. Con la cuenta del puesto —nunca ADMIN— y `set
-- local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['COMPRADOR:LOG', 'GERENTE:GER', 'CONTABILIDAD:CON', 'TESORERIA:TES', 'ALMACENERO:ALM', 'SUPERVISOR:MTZ'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.741@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, initcap(split_part(v, ':', 1)), 'Check 741', lower(replace(v, ':', '.')) || '.741@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  insert into public.proveedores (numero_documento, razon_social, direccion, telefono)
  select '2060000741' || d, 'PROVEEDOR DE PRUEBA 741', 'Av. Argentina 741, Lima', '999 741 741' from generate_series(0, 9) d
   where public.ruc_es_valido('2060000741' || d) limit 1
  returning id::text into v;
  perform set_config('prueba.proveedor', v, true);
  insert into public.proveedor_cuentas (proveedor_id, banco, numero_cuenta, titular)
  values (v::uuid, 'BCP', '1910000741', 'PROVEEDOR DE PRUEBA 741');
  foreach v in array array['flete', 'arenado', 'antes', 'caja', 'cobrado', 'depositada', 'ida', 'mira', 'dolar', 'cuenta1', 'pasaje', 'boleta',
                           'partes', 'vieja', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);
end $$;
select set_config('prueba.cuenta', test.crear_caja('PEN')::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.os(p_os text) returns public.ordenes_servicio language sql as $$
  select * from public.ordenes_servicio where id = pg_temp.id(p_os);
$$;
create or replace function pg_temp.emitir(p_os text, p_monto numeric, p_igv boolean, p_detraccion text, p_motivo text default null,
                                          p_moneda text default 'PEN') returns uuid language sql as $$
  select public.emitir_orden_servicio(pg_temp.id(p_os), pg_temp.id('proveedor'), null, (select id from public.areas where codigo = 'ACB'),
    'CHK741_A_26/01', 'Flete de las planchas, prueba ' || p_os, null, null, null, p_moneda, p_monto, 'CONTADO', 0, p_detraccion, p_motivo, p_igv);
$$;
create or replace function pg_temp.pagar(p_os text, p_pago text, p_monto numeric, p_cancela boolean, p_destino text default 'PROVEEDOR',
                                         p_comprobante text default null)
returns uuid language plpgsql as $$
declare v_ruta text := pg_temp.id(p_os) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('pagos-servicio', v_ruta, auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
  return public.registrar_pago_servicio(pg_temp.id(p_pago), pg_temp.id(p_os), current_setting('prueba.hoy')::date, p_monto, p_cancela,
    'OP-741-' || p_pago, p_comprobante, v_ruta, pg_temp.id('cuenta'), null, p_destino);
end $$;

-- ============================================ 0. Las puertas
select test.afirmar(
  has_function_privilege('authenticated', 'public.emitir_orden_servicio(uuid,uuid,uuid,uuid,text,text,text,date,date,text,numeric,text,integer,text,text,boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.corregir_orden_servicio(uuid,text,text,text,boolean)', 'execute')
  and not has_function_privilege('anon', 'public.emitir_orden_servicio(uuid,uuid,uuid,uuid,text,text,text,date,date,text,numeric,text,integer,text,text,boolean)', 'execute')
  and not has_function_privilege('anon', 'public.corregir_orden_servicio(uuid,text,text,text,boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.total_del_servicio(numeric,boolean)', 'execute')
  and not has_column_privilege('authenticated', 'public.ordenes_servicio', 'lleva_igv', 'update')
  and has_column_privilege('authenticated', 'public.ordenes_servicio', 'lleva_igv', 'select'),
  'emite y corrige quien entra al sistema; el IGV se lee y no se escribe a mano; el cálculo es interno');

-- ============================================ 1. Logística emite
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select pg_temp.emitir('flete', 100, null, null) $$, 'sin decir si lleva IGV no sale', 'Indica si la orden lleva IGV');
select test.debe_fallar($$ select pg_temp.emitir('flete', 100, false, '027') $$, 'sin IGV no hay detracción', 'Sin IGV no hay detracción: quita el tipo');
select test.debe_fallar($$ select pg_temp.emitir('flete', null, false, null) $$, 'sin IGV pide «el monto»', 'Indica el monto y la moneda');
select test.debe_fallar($$ select pg_temp.emitir('arenado', 1000, true, null) $$, 'con IGV sigue pidiendo la detracción', 'Indica si el servicio lleva detracción');
select test.debe_fallar($$ select pg_temp.emitir('arenado', 1000, true, 'NO_SUJETA', 'no') $$,
  'y el motivo de la no sujeta, con un ejemplo que ya no es el IGV', 'SUNAT no le pone detracción a este servicio');
select pg_temp.emitir('flete', 100, false, null);
select pg_temp.emitir('arenado', 1000, true, '025');
select test.afirmar((select not o.lleva_igv and o.total_con_igv_pen = 100 and o.detraccion_afecta = false and o.detraccion_codigo is null
                            and o.detraccion_monto is null and o.detraccion_motivo = 'La orden no lleva IGV.'
                       from pg_temp.os('flete') o), 'el flete de S/ 100 cuesta S/ 100 y no lleva detracción');
select test.afirmar((select o.lleva_igv and o.total_con_igv_pen = 1180 and o.detraccion_monto = 118 from pg_temp.os('arenado') o),
  'el arenado de S/ 1,000 con IGV sigue en S/ 1,180, con S/ 118 de detracción');
-- El reenvío.
select test.afirmar(pg_temp.emitir('flete', 100, false, null) = pg_temp.id('flete'), 'el mismo envío repetido devuelve la misma orden');
select test.debe_fallar($$ select pg_temp.emitir('flete', 100, true, 'NO_SUJETA', 'La orden no lleva IGV.') $$,
  'el que solo cambia el IGV no es el mismo', 'ya quedó registrada como');
-- 2. La pantalla de antes.
select public.emitir_orden_servicio(pg_temp.id('antes'), pg_temp.id('proveedor'), null, null, 'CHK741_A_26/01',
  'Arenado de prueba, pantalla de antes', null, null, null, 'PEN', 200, 'CONTADO', 0, 'NO_SUJETA', 'SUNAT no le pone detracción');
select test.afirmar((select o.lleva_igv and o.total_con_igv_pen = 236 from pg_temp.os('antes') o), 'la pantalla de antes emite con IGV');
select test.debe_fallar($$ update public.ordenes_servicio set lleva_igv = false where id = pg_temp.id('antes') $$,
  'nadie lo cambia a mano', 'permission denied');
select pg_temp.emitir(x, 100, true, 'NO_SUJETA', 'Flete corto, sin detracción') from unnest(array['caja', 'cobrado', 'ida', 'mira']) x;
select pg_temp.emitir('depositada', 1000, true, '025');
select pg_temp.emitir('cuenta1', 100, true, 'NO_SUJETA', 'Flete corto, sin detracción');
select pg_temp.emitir('pasaje', 5, true, 'NO_SUJETA', 'Flete corto, sin detracción');
select pg_temp.emitir('vieja', 100, true, 'NO_SUJETA', 'Flete corto, sin detracción');
select pg_temp.emitir('partes', 100, false, null);
reset role;

-- La regla en la tabla, para lo que no pasa por las funciones.
select test.debe_fallar($$ update public.ordenes_servicio set lleva_igv = false where id = pg_temp.id('arenado') $$,
  'sin IGV y afecta no se guarda', 'ck_os_sin_igv_sin_detraccion');

-- ============================================ 3. Todos dicen el mismo total
select pg_temp.como('almacenero');
set local role authenticated;
select test.afirmar((select c.total = 100 from public.control_de_compras_almacen(null, null) c where c.id = pg_temp.id('flete'))
                    and (select c.total = 1180 from public.control_de_compras_almacen(null, null) c where c.id = pg_temp.id('arenado')),
  'Almacén ve S/ 100 y S/ 1,180 en Control de compras');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar((select t.total = 100 from public.trazabilidad_de_compras() t where t.id = pg_temp.id('flete'))
                    and (select t.total = 1180 from public.trazabilidad_de_compras() t where t.id = pg_temp.id('arenado')),
  'Contabilidad ve los mismos en Adquisiciones');
select test.afirmar((select not o.lleva_igv from pg_temp.os('flete') o), 'y lee que no lleva IGV');
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.afirmar((select d.detalle like 'PROVEEDOR DE PRUEBA 741 · S/ 100.00, no lleva IGV · %'
                       from public.codigo_interno_documentos('CHK741_A_26/01') d where d.id = pg_temp.id('flete'))
                    and (select d.detalle like 'PROVEEDOR DE PRUEBA 741 · S/ 1,000.00 sin IGV · %'
                       from public.codigo_interno_documentos('CHK741_A_26/01') d where d.id = pg_temp.id('arenado')),
  'los documentos del código no dicen «sin IGV» de la que no lo lleva');

-- ============================================ 4. Gerencia aprueba y Tesorería paga
select public.aprobar_orden_servicio(pg_temp.id(x)) from unnest(array['flete', 'arenado', 'caja', 'cobrado', 'depositada', 'ida', 'cuenta1', 'pasaje', 'partes', 'vieja']) x;
select test.afirmar((select not o.aprobada_con_igv from pg_temp.os('flete') o) and (select o.aprobada_con_igv from pg_temp.os('caja') o)
                    and (select o.aprobada_con_igv is null from pg_temp.os('mira') o), 'queda con qué IGV la aprobó');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select s.total = 100 and s.al_proveedor = 100 and s.saldo_proveedor = 100 and s.detraccion = 0
                       from public.saldos_de_servicios(array[pg_temp.id('flete')]) s), 'Tesorería ve S/ 100 por pagar');
select test.debe_fallar($$ select pg_temp.pagar('flete', 'p1', 118, true) $$, 'no paga el 18 % que no lleva',
  'pasaría de lo que va al proveedor (S/ 100.00)');
select test.debe_fallar($$ select pg_temp.pagar('flete', 'p1', 10, false, 'DETRACCION') $$, 'ni deposita una detracción', 'no lleva detracción');
-- Con el número de la boleta que trajo el fletero, sin su PDF.
select pg_temp.pagar('flete', 'p1', 100, true, 'PROVEEDOR', 'B001-45');
select test.afirmar((select s.cancelada and s.saldo_proveedor = 0 from public.saldos_de_servicios(array[pg_temp.id('flete')]) s),
  'con S/ 100 queda pagada y sin saldo');
-- En dos partes, las dos «a cuenta»: la segunda completa el monto y la deja pagada, y así se avisa.
select pg_temp.pagar('partes', 'p9', 60, false);
select pg_temp.pagar('partes', 'p10', 40, false);
select test.afirmar((select s.cancelada from public.saldos_de_servicios(array[pg_temp.id('partes')]) s), 'S/ 60 y S/ 40 a cuenta la dejan pagada');
reset role;
select test.afirmar((select bool_and(n.titulo like 'Pago a cuenta de un servicio: %') from public.notificaciones n where n.origen_id = pg_temp.id('p9'))
                    and (select bool_and(n.titulo like 'Servicio pagado: %') from public.notificaciones n where n.origen_id = pg_temp.id('p10')),
  'a Logística le llega «Pago a cuenta» del primero y «Servicio pagado» del que la completa');
select pg_temp.como('tesoreria');
set local role authenticated;
-- Las que se emitieron con IGV y se pagaron en efectivo: una por su monto y otra con el 18 %.
select pg_temp.pagar('caja', 'p2', 100, true);
select pg_temp.pagar('cobrado', 'p3', 118, true);
select pg_temp.pagar('depositada', 'p4', 118, false, 'DETRACCION');
select pg_temp.pagar('ida', 'p5', 50, false);
select pg_temp.pagar('cuenta1', 'p6', 100, false);
select pg_temp.pagar('pasaje', 'p7', 5.90, true);
select test.afirmar((select s.total = 118 and s.saldo_proveedor = 18 from public.saldos_de_servicios(array[pg_temp.id('caja')]) s),
  'antes de corregirla, la de caja chica no calza: cuesta S/ 118 y se pagó S/ 100');
reset role;

-- ============================================ 5. Se corrige la de caja chica
select pg_temp.como('comprador');
set local role authenticated;
select public.avanzar_orden_servicio(pg_temp.id('caja'), 'CONFORME', 'El flete llegó completo');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('caja'), null, null, null, false) $$,
  'Contabilidad no le quita el IGV', 'No tienes permiso para cambiar si la orden de servicio lleva IGV');
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('flete'), null, '027', null) $$,
  'ni le pone detracción a la que no lo lleva', 'Sin IGV no hay detracción: recarga la pantalla');
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('flete'), null, 'NO_SUJETA', 'Otro motivo cualquiera') $$,
  'ni le cambia el motivo, que lo pone la base: no dice «listo» sin hacer nada', 'Sin IGV no hay detracción');
select test.afirmar(public.corregir_orden_servicio(pg_temp.id('flete'), null, 'NO_SUJETA', 'La orden no lleva IGV.') = pg_temp.id('flete'),
  'guardar lo que ya estaba no es un cambio');
-- La detracción de la que sí lo lleva la sigue corrigiendo.
select public.corregir_orden_servicio(pg_temp.id('arenado'), null, '037', null, null);
select test.afirmar((select o.lleva_igv and o.detraccion_codigo = '037' and o.detraccion_monto = 142 from pg_temp.os('arenado') o),
  'Contabilidad corrige la detracción sin tocar el IGV');
reset role;
select pg_temp.como('supervisor');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('caja'), null, null, null, false) $$,
  'un supervisor no corrige nada', 'No tienes permiso para corregir la orden de servicio');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('caja'), null, null, null, false) $$,
  'Tesorería tampoco', 'No tienes permiso para corregir la orden de servicio');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('caja'), null, '027', null, false) $$,
  'quitarle el IGV y ponerle detracción a la vez, no', 'Sin IGV no hay detracción');
select public.corregir_orden_servicio(pg_temp.id('caja'), null, null, null, false);
select test.afirmar((select not o.lleva_igv and o.estado = 'CONFORME' and o.total_con_igv_pen = 100 and o.aprobada_con_igv
                            and o.detraccion_motivo = 'La orden no lleva IGV.' from pg_temp.os('caja') o),
  'Logística le quita el IGV ya pagada y conforme');
-- La pantalla de antes, abierta: corrige el código y no toca el IGV.
select public.corregir_orden_servicio(pg_temp.id('flete'), 'PLANTA', null, null);
select test.afirmar((select not o.lleva_igv and o.codigo_interno = 'PLANTA' from pg_temp.os('flete') o), 'la pantalla de antes no le devuelve el IGV');

-- La que se pagó a cuenta por su monto: sin el IGV ya no se le debe nada.
select public.avanzar_orden_servicio(pg_temp.id('cuenta1'), 'EN_EJECUCION', null);
select set_config('prueba.ruta', pg_temp.id('cuenta1') || '/' || pg_temp.id('boleta') || '.pdf', true);
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('documentos-servicio', current_setting('prueba.ruta'), auth.uid()::text, '{"mimetype": "application/pdf", "size": 2048}');
select public.adjuntar_documento_servicio(pg_temp.id('boleta'), pg_temp.id('cuenta1'), 'BOLETA', 'B001-741', 'boleta.pdf',
  current_setting('prueba.ruta'));
reset role;
create function pg_temp.avisos_por_pagar() returns integer language sql as $$
  select count(*)::integer from public.notificaciones n
   where n.origen_id = pg_temp.id('boleta') and n.titulo like 'Comprobante de servicio por pagar: %' and n.leida_en is null;
$$;
select test.afirmar(pg_temp.avisos_por_pagar() > 0, 'Tesorería tiene el aviso de su boleta por pagar');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select not s.cancelada and s.saldo_proveedor = 18 from public.saldos_de_servicios(array[pg_temp.id('cuenta1')]) s),
  'con IGV le faltan S/ 18');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('cuenta1'), null, null, null, false);
select test.debe_fallar($$ select public.avanzar_orden_servicio(pg_temp.id('cuenta1'), 'ANULADA', 'El flete no se hizo') $$,
  'al anularla dice que se pagó toda', 'Tesorería ya pagó toda la orden de servicio');
reset role;
select test.afirmar(pg_temp.avisos_por_pagar() = 0, 'el aviso se cierra con ella');
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select s.cancelada and s.saldo_proveedor = 0 from public.saldos_de_servicios(array[pg_temp.id('cuenta1')]) s)
                    and (select s.cancelada from public.servicios_por_pagar() s where s.id = pg_temp.id('cuenta1')),
  'Tesorería la ve pagada, sin rehacer el pago');
select test.debe_fallar($$ select pg_temp.pagar('cuenta1', 'p8', 1, false) $$, 'y no le entra otro pago', 'ya está cancelada');
select set_config('prueba.globo', public.servicios_pendientes_de_pago()::text, true);
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar((select t.pago = 'PAGADA' from public.trazabilidad_de_compras() t where t.id = pg_temp.id('cuenta1')),
  'Adquisiciones también');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.avanzar_orden_servicio(pg_temp.id('cuenta1'), 'CONFORME', null);
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar(public.servicios_pendientes_de_pago() = current_setting('prueba.globo')::integer, 'conforme y pagada, no suma a su globo');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('cuenta1'), null, 'NO_SUJETA', 'Flete corto, sin detracción', true);
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select not s.cancelada and s.saldo_proveedor = 18 from public.saldos_de_servicios(array[pg_temp.id('cuenta1')]) s)
                    and public.servicios_pendientes_de_pago() = current_setting('prueba.globo')::integer + 1,
  'si se quitó por error, se vuelve a marcar y le faltan S/ 18 otra vez');
reset role;
select test.afirmar(pg_temp.avisos_por_pagar() > 0, 'y el aviso de su comprobante por pagar vuelve');
-- El comprobante que la caja chica puede no tener.
select pg_temp.como('comprador');
set local role authenticated;
select test.afirmar((select array_agg(c.comprobante order by c.orden_servicio_id = pg_temp.id('caja') desc, c.orden_servicio_id = pg_temp.id('cuenta1') desc)
                       = array['NO_APLICA', 'TIENE', 'FALTA']
                       from public.control_documental_de_servicios(array[pg_temp.id('caja'), pg_temp.id('cuenta1'), pg_temp.id('arenado')]) c),
  'el control documental no pide el de la que no lleva IGV; el adjunto se ve y el de la que lo lleva falta');
select test.afirmar((select c.comprobante = 'FALTA' from public.control_documental_de_servicios(array[pg_temp.id('flete')]) c),
  'pero si Tesorería anotó su número al pagar, sí falta su PDF');
reset role;
select pg_temp.como('contabilidad');
set local role authenticated;
select test.afirmar((select array_agg(d.compra) = array[pg_temp.id('arenado')] from public.documentos_de_las_compras() d
                      where d.documento = 'COMPROBANTE' and d.situacion = 'FALTA' and d.compra in (pg_temp.id('caja'), pg_temp.id('arenado'))),
  'Adquisiciones tampoco lo cuenta entre lo que falta');
select test.afirmar((select d.situacion = 'POR_REGISTRAR' from public.documentos_de_las_compras() d
                      where d.documento = 'COMPROBANTE' and d.compra = pg_temp.id('flete')), 'y el que anotó Tesorería lo pide igual');
reset role;
-- La que Gerencia aprobó antes de que se anotara con qué IGV: al quitárselo se sabe que lo llevaba.
set local session_replication_role = replica;
update public.ordenes_servicio set aprobada_con_igv = null where id = pg_temp.id('vieja');
set local session_replication_role = origin;
select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('vieja'), null, null, null, false);
select test.afirmar((select not o.lleva_igv and o.aprobada_con_igv from pg_temp.os('vieja') o), 'la aprobada antes de la columna dice que Gerencia la vio con IGV');
select public.corregir_orden_servicio(pg_temp.id('vieja'), null, 'NO_SUJETA', 'Flete corto, sin detracción', true);
select test.afirmar((select o.lleva_igv from pg_temp.os('vieja') o), 'y se le puede volver a poner');
reset role;
select pg_temp.como('comprador');
set local role authenticated;

-- ============================================ 6. Lo que ya se pagó
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('cobrado'), null, null, null, false) $$,
  'cobró el IGV: no se le quita', 'Sin IGV la ' || (select numero from pg_temp.os('cobrado')) || ' cuesta S/ 100.00, y Tesorería ya le pagó S/ 118.00 al proveedor: S/ 18.00 de más. Si de verdad cobró eso, déjala con IGV');
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('pasaje'), null, null, null, false) $$,
  'en un pasaje de S/ 5, el IGV entero no pasa por redondeo', 'S/ 0.90 de más');
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('depositada'), null, null, null, false) $$,
  'con la detracción depositada tampoco', 'Tesorería tiene que anular ese pago antes de quitarle el IGV');
select test.afirmar((select o.lleva_igv and o.detraccion_codigo = '025' from pg_temp.os('depositada') o), 'y queda como estaba');

-- ============================================ 7. Volver a ponérselo
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('caja'), null, 'NO_SUJETA', 'Flete corto, sin detracción', true) $$,
  'pagada entera no cambia cuánto se debe', 'ya está pagada: Tesorería tiene que anular ese pago');
select public.corregir_orden_servicio(pg_temp.id('ida'), null, null, null, false);
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('ida'), null, null, null, true) $$,
  'la que vuelve a llevarlo dice su detracción', 'Indica si el servicio lleva detracción');
select public.corregir_orden_servicio(pg_temp.id('ida'), null, '025', null, true);
select test.afirmar((select o.lleva_igv and o.detraccion_afecta and o.detraccion_porcentaje = 10 and o.total_con_igv_pen = 118 from pg_temp.os('ida') o),
  'la que Gerencia aprobó con IGV y se desmarcó por error lo recupera');
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select public.anular_pago_servicio(pg_temp.id('p1'), 'El flete se pagó dos veces');
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('flete'), null, 'NO_SUJETA', 'Flete corto, sin detracción', true) $$,
  'la que aprobó sin IGV no: costaría más', 'Gerencia aprobó la ' || (select numero from pg_temp.os('flete')) || ' sin IGV, y con IGV costaría más de lo que aprobó: anúlala y emite otra');
select public.avanzar_orden_servicio(pg_temp.id('flete'), 'CONFORME', null);
select test.debe_fallar($$ select public.corregir_orden_servicio(pg_temp.id('flete'), null, 'NO_SUJETA', 'Flete corto, sin detracción', true) $$,
  'conforme ya no se anula: dice otra salida', 'ya está conforme y queda así. Si el proveedor cobró el IGV, emite otra orden por la diferencia');
select test.afirmar((select not o.lleva_igv and not o.aprobada_con_igv from pg_temp.os('flete') o), 'y sigue sin IGV');
reset role;

-- ============================================ 8. Mientras Gerencia mira
create function pg_temp.ve_os(p_os text) returns jsonb language sql as $$
  select jsonb_build_object('lleva_igv', s.lleva_igv, 'detraccion',
           jsonb_build_object('afecta', s.detraccion_afecta, 'codigo', s.detraccion_codigo, 'motivo', s.detraccion_motivo))
    from public.ordenes_servicio s where s.id = pg_temp.id(p_os);
$$;
select pg_temp.como('gerente');
set local role authenticated;
select set_config('prueba.con', pg_temp.ve_os('mira')::text, true);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('mira'), null, null, null, false);
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('mira'), true, null, current_setting('prueba.con')::jsonb) $$,
  'le quitaron el IGV: se dice una vez', 'cambió mientras la mirabas: ahora no lleva IGV ni detracción. Mira');
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('mira'), true, null, current_setting('prueba.con')::jsonb - 'lleva_igv') $$,
  'la pantalla de antes, que no lo manda, también se entera', 'cambió mientras la mirabas: ahora no lleva IGV ni detracción. Mira');
select set_config('prueba.sin', pg_temp.ve_os('mira')::text, true);
reset role;
select pg_temp.como('comprador');
set local role authenticated;
select public.corregir_orden_servicio(pg_temp.id('mira'), null, '025', null, true);
reset role;
select pg_temp.como('gerente');
set local role authenticated;
select test.debe_fallar($$ select public.decidir_servicio_segun_lo_visto(pg_temp.id('mira'), true, null, current_setting('prueba.sin')::jsonb) $$,
  'se lo pusieron, con su detracción', 'ahora lleva IGV; ahora lleva la detracción 025, del 10 %. Mira');
select test.afirmar(public.decidir_servicio_segun_lo_visto(pg_temp.id('mira'), true, null, pg_temp.ve_os('mira')) = pg_temp.id('mira'),
  'con lo de ahora, aprueba');
reset role;

-- ============================================ 9. En dólares, sin tipo de cambio
select pg_temp.como('comprador');
set local role authenticated;
select pg_temp.emitir('dolar', 50, false, null, null, 'USD');
reset role;
update public.ordenes_servicio set monto_pen = null, fecha_cambio = null where id = pg_temp.id('dolar') and monto_pen is not null;
select pg_temp.como('gerente');
set local role authenticated;
select public.aprobar_orden_servicio(pg_temp.id('dolar'));
reset role;
select pg_temp.como('tesoreria');
set local role authenticated;
select test.afirmar((select s.moneda = 'USD' and s.total = 50 and s.al_proveedor = 50 from public.saldos_de_servicios(array[pg_temp.id('dolar')]) s)
                    and (select o.total_con_igv_pen is null from pg_temp.os('dolar') o),
  'en dólares cuesta US$ 50, y sin tipo de cambio no hay detracción que esperar');
reset role;

rollback;
