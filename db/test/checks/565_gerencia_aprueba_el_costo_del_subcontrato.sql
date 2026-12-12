-- Gerencia aprueba el costo del subcontrato de mano de obra y el contratista lleva
-- su foto (migración 20261214100000; observaciones de Administración, pedidos 11
-- y 13). RR. HH. registra; el costo espera a Gerencia; Tesorería no paga hasta
-- que Gerencia lo apruebe; Gerencia lo observa con motivo y RR. HH. responde;
-- cambiar el monto lo vuelve a mandar; un recibo que pasa lo aprobado también;
-- lo que espera a Gerencia no se escapa pasándolo a Administración; Tesorería
-- no recibe el aviso de un recibo que todavía no puede pagar. Cada paso con el
-- rol que lo da —nunca ADMIN— y `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:ADM', 'ADMINISTRACION:ADM', 'TESORERIA:TES', 'GERENTE:GGE', 'CONTABILIDAD:CON', 'SUPERVISOR:MTZ'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.565@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 565', lower(replace(v, ':', '.')) || '.565@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.ruc_mo', (select '1071234564' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1071234564' || d) limit 1), true);
  perform set_config('prueba.ruc_ot', (select '1040000564' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1040000564' || d) limit 1), true);
  perform set_config('prueba.ruc_ot2', (select '1040000565' || d from generate_series(0, 9) d
                                         where public.ruc_es_valido('1040000565' || d) limit 1), true);
  perform set_config('prueba.ruc_mo3', (select '1071234566' || d from generate_series(0, 9) d
                                         where public.ruc_es_valido('1071234566' || d) limit 1), true);
  perform set_config('prueba.ruc_mo4', (select '1071234567' || d from generate_series(0, 9) d
                                         where public.ruc_es_valido('1071234567' || d) limit 1), true);
  perform set_config('prueba.ruc_ot4', (select '1040000567' || d from generate_series(0, 9) d
                                         where public.ruc_es_valido('1040000567' || d) limit 1), true);
  foreach v in array array['sub_mo', 'sub_ot', 'sc_mo', 'sc_viejo', 'sc_ot', 'rec1', 'rec2', 'rec3', 'rec4', 'rec5', 'pago1', 'pago2', 'pago4', 'sub_ot2', 'sc_ot2', 'sub_mo3', 'sc_mo3', 'sc_viejo3', 'rec6', 'rec7',
                           'sub_mo4', 'sc_mo4', 'sc_mo5', 'rec8', 'pago8', 'sub_ot4', 'sc_ot4', 'rec9', 'pago9'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
select set_config('prueba.caja', test.crear_caja()::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid
$$;
-- Un archivo en Storage a nombre de quien tiene la sesión, como lo deja el navegador.
create or replace function pg_temp.subir(p_bucket text, p_carpeta text, p_mime text) returns text language plpgsql as $$
declare v_ruta text := p_carpeta || '/' || gen_random_uuid() || case when p_mime = 'application/pdf' then '.pdf' else '.jpg' end;
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_bucket, v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', p_mime, 'size', 84000));
  return v_ruta;
end $$;
create or replace function pg_temp.sc(p_clave text) returns public.subcontratos language sql as $$
  select * from public.subcontratos where id = current_setting('prueba.' || p_clave)::uuid
$$;

-- ============================================ 1. El permiso es de Gerencia, y solo de Gerencia
do $$
begin
  perform test.afirmar(
    (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
      where rp.permiso_codigo = 'subcontratos.aprobar_costo') = array['GERENTE'],
    'aprobar el costo lo tiene Gerencia y nadie más (no queda tapiado)');
end $$;

-- ============================================ 2. RR. HH. registra: el de mano de obra espera a Gerencia
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo'), current_setting('prueba.ruc_mo'),
    'Luis Alberto Soldador Ramos', null, 'BCP', '1911234567012', null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo'), pg_temp.id('sub_mo'),
    'PLANTA', 'Soldadura de la tolva', 'PEN', 3000, null, null, 'PRD');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_viejo'), pg_temp.id('sub_mo'),
    'PLANTA', 'Refuerzo del piso', 'PEN', 800, null, null, 'PRD');
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'POR_APROBAR' and (pg_temp.sc('sc_mo')).costo_pedido_en is not null,
    'el subcontrato de mano de obra nace con el costo por aprobar');
  perform test.afirmar((select count(*) from public.subcontrato_costo_historial
                         where subcontrato_id = pg_temp.id('sc_mo') and accion = 'PEDIDO' and monto = 3000) = 1,
    'RR. HH. ve en el historial que lo pidió');
  perform test.afirmar(public.subcontratos_costo_por_aprobar() = 0, 'a RR. HH. no le cuenta lo que espera a Gerencia');
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3000, null)', pg_temp.id('sc_mo')),
    'RR. HH. no aprueba su propio costo', 'lo aprueba Gerencia');
  perform test.debe_fallar(format('update public.subcontratos set costo_estado = ''APROBADO'' where id = %L', pg_temp.id('sc_mo')),
    'nadie lo aprueba por fuera de la función', 'permission denied');
  reset role;

  perform test.debe_fallar(format('update public.subcontratos set costo_estado = ''APROBADO'' where id = %L', pg_temp.id('sc_mo')),
    'ni por debajo de la API', 'la da Gerencia');

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_ot'), current_setting('prueba.ruc_ot'), 'Pedro Pintor', null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_ot'), pg_temp.id('sub_ot'), 'PLANTA', 'Pintura del galpón', 'PEN', 1500, null, null, 'ACB');
  perform test.afirmar((pg_temp.sc('sc_ot')).costo_estado is null, 'el de Administración no pasa por esta aprobación');
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3000, null)', pg_temp.id('sc_mo')),
    'Administración tampoco aprueba', 'lo aprueba Gerencia');
  reset role;

  perform test.afirmar(exists (select 1 from public.notificaciones
                                where usuario_id = pg_temp.id('gerente') and origen_id = pg_temp.id('sc_mo')
                                  and titulo like 'Costo por aprobar: SC-%'),
    'a Gerencia le llega el aviso del costo por aprobar');
  perform test.afirmar(not exists (select 1 from public.notificaciones where origen_id = pg_temp.id('sc_ot') and titulo like 'Costo por aprobar%'),
    'por el de Administración no avisa');
end $$;

-- ============================================ 3. Tesorería no paga lo que Gerencia no aprobó
do $$
declare v_ruta text;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_mo'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec1'), pg_temp.id('sc_mo'), 'E001-1',
    (now() at time zone 'America/Lima')::date, 'Primer avance', 1000, false, v_ruta);
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_mo'), 'image/jpeg');
  perform set_config('prueba.voucher1', v_ruta, true);
  perform test.debe_fallar(format('select public.registrar_pago_recibo_honorarios(%L, %L, current_date, null, %L, %L, null)',
      pg_temp.id('pago1'), pg_temp.id('rec1'), v_ruta, current_setting('prueba.caja')),
    'RR. HH. sube el recibo, pero Tesorería no lo paga sin la aprobación', 'Gerencia todavía no aprueba');
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3000, null)', pg_temp.id('sc_mo')),
    'Tesorería no aprueba', 'lo aprueba Gerencia');
  reset role;

  perform pg_temp.como('contabilidad');
  set local role authenticated;
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3000, null)', pg_temp.id('sc_mo')),
    'Contabilidad consulta y no aprueba', 'lo aprueba Gerencia');
  perform test.afirmar((select count(*) from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo')) = 1,
    'Contabilidad ve el historial del costo');
  reset role;

  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo')) = 0,
    'el supervisor del área no ve el costo');
  reset role;
end $$;

-- ============================================ 4. Gerencia observa; RR. HH. responde
do $$
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(public.subcontratos_costo_por_aprobar() = 2, 'a Gerencia le cuentan los dos que esperan');
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, false, 3000, ''no'')', pg_temp.id('sc_mo')),
    'observar pide su motivo', 'por qué observas');
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), false, 3000, 'El precio del metro de soldadura está alto');
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), false, 3000, 'El precio del metro de soldadura está alto');
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'OBSERVADO'
    and (select count(*) from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo') and accion = 'OBSERVADO') = 1,
    'queda observado una sola vez aunque el envío llegue dos veces');
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3000, null)', pg_temp.id('sc_mo')),
    'lo observado no se aprueba hasta que RR. HH. responda', 'ya quedó observado');
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_pago_recibo_honorarios(%L, %L, current_date, null, %L, %L, null)',
      pg_temp.id('pago1'), pg_temp.id('rec1'), current_setting('prueba.voucher1'), current_setting('prueba.caja')),
    'lo observado tampoco se paga', 'Gerencia observó');
  reset role;

  perform test.afirmar(exists (select 1 from public.notificaciones
                                where usuario_id = pg_temp.id('recursos_humanos') and origen_id = pg_temp.id('sc_mo')
                                  and titulo like 'Costo observado:%' and cuerpo like '%metro de soldadura%'),
    'a RR. HH. le llega la observación con su motivo');

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.subcontratos_reenviar_costo(%L, ''Lo revisé con el taller'')', pg_temp.id('sc_mo')),
    'Administración no responde por RR. HH.', 'subcontratos.mano_obra');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.subcontratos_reenviar_costo(%L, ''ok'')', pg_temp.id('sc_mo')),
    'la respuesta lleva texto', 'Escribe tu respuesta');
  perform public.subcontratos_reenviar_costo(pg_temp.id('sc_mo'), 'Es el precio de mercado: lo cotizamos con tres soldadores');
  perform public.subcontratos_reenviar_costo(pg_temp.id('sc_mo'), 'Es el precio de mercado: lo cotizamos con tres soldadores');
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'POR_APROBAR'
    and (select count(*) from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo') and accion = 'REENVIADO') = 1,
    'RR. HH. responde y vuelve a Gerencia, una sola vez');
  reset role;
end $$;

-- ============================================ 5. Gerencia aprueba lo que vio; Tesorería paga
do $$
declare v uuid;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 2800, null)', pg_temp.id('sc_mo')),
    'no se aprueba un monto que no es el del subcontrato', 'cambió a S/ 3,000.00');
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), true, 3000, null);
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), true, 3000, null);
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'APROBADO' and (pg_temp.sc('sc_mo')).costo_monto = 3000
    and (pg_temp.sc('sc_mo')).costo_decidido_por = pg_temp.id('gerente') and (pg_temp.sc('sc_mo')).costo_motivo is null,
    'queda aprobado por 3,000, a nombre de Gerencia');
  reset role;

  perform test.afirmar(exists (select 1 from public.notificaciones
                                where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('sc_mo') and titulo like 'Recibos por pagar:%'),
    'a Tesorería le avisan que ya puede pagar el recibo que esperaba');

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  v := public.registrar_pago_recibo_honorarios(pg_temp.id('pago1'), pg_temp.id('rec1'), (now() at time zone 'America/Lima')::date,
         '00564001', current_setting('prueba.voucher1'), current_setting('prueba.caja')::uuid, null);
  perform test.afirmar((select count(*) from public.pagos_recibo_honorarios where id = v and anulado_en is null) = 1,
    'aprobado, Tesorería paga el recibo');
  reset role;
end $$;

-- ============================================ 6. El costo final cambia: vuelve a Gerencia
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.corregir_subcontrato(pg_temp.id('sc_mo'), 'PLANTA', 'Soldadura de la tolva, con el adicional', 3600, null, null, null);
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'POR_APROBAR',
    'RR. HH. cambia el monto de uno aprobado y vuelve a Gerencia');
  perform test.afirmar(exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo')
                         and accion = 'PEDIDO' and monto = 3600 and motivo = 'El monto cambió de S/ 3,000.00 a S/ 3,600.00.'),
    'el historial dice de cuánto a cuánto');
  perform public.corregir_subcontrato(pg_temp.id('sc_mo'), 'PLANTA', 'Soldadura de la tolva, con el adicional y fotos', 3600, null, null, null);
  perform test.afirmar((select count(*) from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo') and accion = 'PEDIDO') = 2,
    'corregir la descripción sin tocar el monto no lo vuelve a pedir');
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3000, null)', pg_temp.id('sc_mo')),
    'lo que vio antes ya no vale', 'cambió a S/ 3,600.00');
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), true, 3600, null);
  perform test.afirmar(public.subcontratos_costo_por_aprobar() = 1, 'queda uno por aprobar');
  reset role;

  perform test.debe_fallar(format('delete from public.subcontrato_costo_historial where subcontrato_id = %L', pg_temp.id('sc_mo')),
    'el historial no se borra', 'queda como evidencia');
end $$;

-- ============================================ 7. Lo registrado antes de la regla no se frena
do $$
declare v_ruta text;
begin
  -- El armazón: el subcontrato de antes de la migración, sin estado de costo.
  perform set_config('metalwork.costo', 'si', true);
  update public.subcontratos set costo_estado = null, costo_pedido_en = null where id = pg_temp.id('sc_viejo');
  perform set_config('metalwork.costo', '', true);

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_viejo'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec2'), pg_temp.id('sc_viejo'), 'E001-2',
    (now() at time zone 'America/Lima')::date, null, 800, false, v_ruta);
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago2'), pg_temp.id('rec2'), (now() at time zone 'America/Lima')::date,
    '00564002', pg_temp.subir('subcontratos', current_setting('prueba.sc_viejo'), 'image/jpeg'), current_setting('prueba.caja')::uuid, null);
  perform test.afirmar(exists (select 1 from public.pagos_recibo_honorarios where id = pg_temp.id('pago2')),
    'el de antes de la regla se sigue pagando');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.corregir_subcontrato(pg_temp.id('sc_viejo'), 'PLANTA', 'Refuerzo del piso', 950, null, null, null);
  perform test.afirmar((pg_temp.sc('sc_viejo')).costo_estado = 'POR_APROBAR',
    'pero si le cambian el monto, pasa por Gerencia');
  reset role;
end $$;

-- ============================================ 7b. Las otras puertas: el aviso, el recibo que pasa lo aprobado, el pase de oficina
do $$
declare v_ruta text;
begin
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('rec1')),
    'el recibo que llegó mientras el costo esperaba no le avisó a Tesorería (le avisaron al aprobarse)');
  perform test.afirmar(exists (select 1 from public.notificaciones
                                where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('rec2')
                                  and titulo like 'Recibo por honorarios por pagar:%'),
    'el del subcontrato que no espera a Gerencia sí le avisa');

  -- sc_mo está aprobado por 3,600 y tiene un recibo de 1,000: uno de 3,000 lo pasa.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_mo'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec4'), pg_temp.id('sc_mo'), 'E001-4',
    (now() at time zone 'America/Lima')::date, 'Adicional no pactado', 3000, false, v_ruta);
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'POR_APROBAR',
    'el recibo que hace pasar lo aprobado devuelve el costo a Gerencia');
  perform test.afirmar(exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo')
                                and accion = 'PEDIDO' and monto = 4000 and motivo like 'El recibo E001-4 hace que los recibos sumen S/ 4,000.00%'),
    'el historial pide los 4,000 que suman los recibos y dice por qué');
  reset role;
  perform test.afirmar(not exists (select 1 from public.notificaciones
                                    where usuario_id = pg_temp.id('tesoreria') and origen_id = pg_temp.id('rec4')),
    'Tesorería no recibe el aviso de un recibo que no puede pagar');

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_pago_recibo_honorarios(%L, %L, current_date, null, %L, %L, null)',
      pg_temp.id('pago4'), pg_temp.id('rec4'), pg_temp.subir('subcontratos', current_setting('prueba.sc_mo'), 'image/jpeg'),
      current_setting('prueba.caja')),
    'lo que pasa lo aprobado no se paga hasta que Gerencia lo apruebe', 'Gerencia todavía no aprueba');
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 3600, null)', pg_temp.id('sc_mo')),
    'Gerencia aprueba lo que suman los recibos, no lo pactado', 'cambió a S/ 4,000.00');
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), true, 4000, 'Se acepta el adicional de la tolva');
  perform test.afirmar((pg_temp.sc('sc_mo')).costo_estado = 'APROBADO' and (pg_temp.sc('sc_mo')).costo_monto = 4000,
    'Gerencia aprueba los 4,000');
  perform test.afirmar(exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo')
                                and accion = 'APROBADO' and monto = 4000 and motivo = 'Se acepta el adicional de la tolva'),
    'la nota de Gerencia al aprobar queda en el historial');
  reset role;
  perform test.afirmar(exists (select 1 from public.notificaciones
                                where usuario_id = pg_temp.id('recursos_humanos') and origen_id = pg_temp.id('sc_mo')
                                  and titulo like 'Costo aprobado:%' and cuerpo like '%Nota: Se acepta el adicional de la tolva'),
    'y le llega a RR. HH. en el aviso');

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago4'), pg_temp.id('rec4'), (now() at time zone 'America/Lima')::date,
    '00565004', pg_temp.subir('subcontratos', current_setting('prueba.sc_mo'), 'image/jpeg'), current_setting('prueba.caja')::uuid, null);
  perform test.afirmar(exists (select 1 from public.pagos_recibo_honorarios where id = pg_temp.id('pago4')),
    'aprobados los 4,000, Tesorería lo paga');
  reset role;

  -- sc_viejo espera a Gerencia desde la sección 7: con un recibo sin pagar, su contratista no pasa a Administración.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_viejo'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec3'), pg_temp.id('sc_viejo'), 'E001-3',
    (now() at time zone 'America/Lima')::date, null, 150, false, v_ruta);
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''OTRO'', ''Ahora lo lleva Administración'')', pg_temp.id('sub_mo')),
    'lo que espera a Gerencia no se escapa pasándolo a Administración', 'espera que Gerencia apruebe su costo');
  reset role;

  -- Al revés: el de Administración terminado con un recibo sin pagar pide la aprobación al pasar a mano de obra.
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_ot2'), current_setting('prueba.ruc_ot2'), 'Carlos Soldador de Oficina', null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_ot2'), pg_temp.id('sub_ot2'), 'PLANTA', 'Soldadura de la reja', 'PEN', 1500, null, null, 'MTZ');
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_ot2'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec5'), pg_temp.id('sc_ot2'), 'E005-1',
    (now() at time zone 'America/Lima')::date, null, 1500, false, v_ruta);
  reset role;
  update public.subcontratos set estado = 'TERMINADO', terminado_en = now(), terminado_por = pg_temp.id('administracion')
   where id = pg_temp.id('sc_ot2');  -- el armazón
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.pasar_subcontratista_de_tipo(pg_temp.id('sub_ot2'), 'MANO_OBRA', 'Es soldador: lo lleva RR. HH.');
  reset role;
  perform test.afirmar((pg_temp.sc('sc_ot2')).tipo = 'MANO_OBRA' and (pg_temp.sc('sc_ot2')).costo_estado = 'POR_APROBAR',
    'el terminado con un recibo sin pagar que pasa a mano de obra espera a Gerencia');
end $$;

-- ============================================ 7c. Ninguna salida de la aprobación, y el mismo envío es todo lo que lleva
do $$
declare v_ruta text; v_avisos integer;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo3'), current_setting('prueba.ruc_mo3'),
    'Mario Esmerilador Quispe', null, 'BCP', '1919876543012', null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo3'), pg_temp.id('sub_mo3'),
    'PLANTA', 'Esmerilado de la estructura', 'PEN', 5000, null, null, 'PRD');
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo3'), false, 5000, 'El precio es el doble del de mercado');
  reset role;

  -- Observado y sin un solo recibo: tampoco sale de Gerencia pasándolo a Administración.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''OTRO'', ''Ahora lo lleva Administración'')', pg_temp.id('sub_mo3')),
    'el observado sin recibos no se lleva a Administración', 'tiene su costo observado');
  perform public.subcontratos_reenviar_costo(pg_temp.id('sc_mo3'), 'Lo cotizamos con tres esmeriladores');
  perform test.debe_fallar(format('select public.subcontratos_reenviar_costo(%L, ''Otra respuesta distinta'')', pg_temp.id('sc_mo3')),
    'la respuesta repetida con otro texto no se da por guardada', 'la primera vez que lo enviaste');
  reset role;

  -- Gerencia: la misma aprobación con otra nota no se da por guardada.
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo'), true, 4000, 'Se acepta el adicional de la tolva');
  perform test.debe_fallar(format('select public.subcontratos_decidir_costo(%L, true, 4000, ''Otra nota'')', pg_temp.id('sc_mo')),
    'la aprobación repetida con otra nota lo dice', 'la primera vez que lo enviaste');
  reset role;

  -- Mientras espera, el recibo que sube lo que hay que aprobar se lo vuelve a avisar con la cifra nueva.
  v_avisos := (select count(*) from public.notificaciones where usuario_id = pg_temp.id('gerente') and origen_id = pg_temp.id('sc_mo3'));
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_mo3'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec6'), pg_temp.id('sc_mo3'), 'E006-1',
    (now() at time zone 'America/Lima')::date, null, 5600, false, v_ruta);
  reset role;
  perform test.afirmar((pg_temp.sc('sc_mo3')).costo_estado = 'POR_APROBAR'
    and exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo3')
                 and accion = 'PEDIDO' and monto = 5600 and motivo like 'El recibo E006-1 hace que los recibos sumen S/ 5,600.00%'),
    'el recibo que sube lo que espera a Gerencia queda en el historial');
  perform test.afirmar((select count(*) from public.notificaciones where usuario_id = pg_temp.id('gerente') and origen_id = pg_temp.id('sc_mo3')) = v_avisos + 1,
    'y Gerencia recibe el aviso con la cifra nueva');

  -- El de antes de la regla, sin estado de costo: el recibo que pasa lo pactado lo lleva a Gerencia, con todos sus recibos sin pagar.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_viejo3'), pg_temp.id('sub_mo3'),
    'PLANTA', 'Pulido de soldaduras', 'PEN', 1000, null, null, 'PRD');
  reset role;
  perform set_config('metalwork.costo', 'si', true);
  update public.subcontratos set costo_estado = null, costo_pedido_en = null where id = pg_temp.id('sc_viejo3');  -- el armazón
  perform set_config('metalwork.costo', '', true);
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_viejo3'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec7'), pg_temp.id('sc_viejo3'), 'E007-1',
    (now() at time zone 'America/Lima')::date, null, 1200, false, v_ruta);
  reset role;
  perform test.afirmar((pg_temp.sc('sc_viejo3')).costo_estado = 'POR_APROBAR'
    and exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_viejo3')
                 and accion = 'PEDIDO' and monto = 1200 and motivo like '%más de los S/ 1,000.00 pactados.'),
    'el de antes de la regla con recibos por encima de lo pactado pasa por Gerencia');
end $$;

-- ============================================ 7d. Cerrado, pasa a Administración; el terminado que se reabre vuelve a Gerencia
do $$
declare v_ruta text;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo4'), current_setting('prueba.ruc_mo4'),
    'Luis Pintor Huamán', null, 'BCP', '1919876543099', null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo4'), pg_temp.id('sub_mo4'),
    'PLANTA', 'Pintura de la tolva', 'PEN', 2000, null, null, 'PRD');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo5'), pg_temp.id('sub_mo4'),
    'PLANTA', 'Masillado de la tolva', 'PEN', 500, null, null, 'PRD');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo4'), true, 2000, null);
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_mo5'), true, 500, null);
  reset role;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_mo4'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec8'), pg_temp.id('sc_mo4'), 'E008-1',
    (now() at time zone 'America/Lima')::date, null, 2000, false, v_ruta);
  reset role;
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago8'), pg_temp.id('rec8'), (now() at time zone 'America/Lima')::date,
    '00565008', pg_temp.subir('subcontratos', current_setting('prueba.sc_mo4'), 'image/jpeg'), current_setting('prueba.caja')::uuid, null);
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_mo4'), 'TERMINADO');
  -- sc_mo4 ya está cerrado; sc_mo5, aprobado pero vigente, todavía traba.
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''OTRO'', ''Ahora pinta para Administración'')', pg_temp.id('sub_mo4')),
    'el aprobado que sigue vigente traba el pase', 'sigue vigente');
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_mo5'), 'TERMINADO');
  perform public.pasar_subcontratista_de_tipo(pg_temp.id('sub_mo4'), 'OTRO', 'Ahora pinta para Administración');
  reset role;
  perform test.afirmar((pg_temp.sc('sc_mo4')).tipo = 'OTRO' and (pg_temp.sc('sc_mo4')).costo_estado is null
    and (pg_temp.sc('sc_mo5')).tipo = 'OTRO',
    'cerrados (aprobados, pagados y terminados), pasan a Administración con su contratista');
  perform test.afirmar(exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_mo4') and accion = 'APROBADO'),
    'y la aprobación de Gerencia queda en su historial');
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.cambiar_estado_subcontrato(%L, ''VIGENTE'')', pg_temp.id('sc_mo4')),
    'Administración no reabre el que Gerencia aprobó: lo pagaría por encima sin que lo viera', 'no se reabre');
  reset role;

  -- El terminado de Administración, sin recibos, pasa a RR. HH. sin pedir nada; al reabrirlo, lo pide.
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_ot4'), current_setting('prueba.ruc_ot4'), 'Pedro Soldador de Planta', null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_ot4'), pg_temp.id('sub_ot4'), 'PLANTA', 'Soldadura de la baranda', 'PEN', 3000, null, null, 'MTZ');
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_ot4'), 'TERMINADO');
  perform public.pasar_subcontratista_de_tipo(pg_temp.id('sub_ot4'), 'MANO_OBRA', 'Es soldador: lo lleva RR. HH.');
  reset role;
  perform test.afirmar((pg_temp.sc('sc_ot4')).tipo = 'MANO_OBRA' and (pg_temp.sc('sc_ot4')).costo_estado is null,
    'el terminado sin recibos pasa a RR. HH. sin esperar a Gerencia');
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_ot4'), 'VIGENTE');
  v_ruta := pg_temp.subir('subcontratos', current_setting('prueba.sc_ot4'), 'application/pdf');
  perform public.registrar_recibo_honorarios(pg_temp.id('rec9'), pg_temp.id('sc_ot4'), 'E009-1',
    (now() at time zone 'America/Lima')::date, null, 3000, false, v_ruta);
  reset role;
  perform test.afirmar((pg_temp.sc('sc_ot4')).costo_estado = 'POR_APROBAR'
    and exists (select 1 from public.subcontrato_costo_historial where subcontrato_id = pg_temp.id('sc_ot4')
                 and accion = 'PEDIDO' and motivo = 'Se reabrió.'),
    'reabierto en RR. HH., espera a Gerencia y lo dice el historial');
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_pago_recibo_honorarios(%L, %L, %L::date, ''00565009'', %L, %L, null)',
      pg_temp.id('pago9'), pg_temp.id('rec9'), (now() at time zone 'America/Lima')::date,
      pg_temp.subir('subcontratos', current_setting('prueba.sc_ot4'), 'image/jpeg'), current_setting('prueba.caja')),
    'y Tesorería no paga su recibo sin Gerencia', 'Gerencia todavía no aprueba');
  reset role;
end $$;

-- ============================================ 8. La foto del contratista
do $$
declare v_ruta text; v_ruta2 text; v_antes text;
begin
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.subir(''subcontratistas'', %L, ''image/jpeg'')', current_setting('prueba.sub_mo')),
    'Administración no sube la foto del contratista de RR. HH.', 'row-level security');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  v_ruta := pg_temp.subir('subcontratistas', current_setting('prueba.sub_mo'), 'image/jpeg');
  perform test.debe_fallar(format('select public.subcontratistas_poner_foto(%L, %L)', pg_temp.id('sub_ot'), v_ruta),
    'RR. HH. no le pone foto al de Administración', 'subcontratos.gestionar');
  v_antes := public.subcontratistas_poner_foto(pg_temp.id('sub_mo'), v_ruta);
  perform test.afirmar(v_antes is null and (select foto_ruta from public.subcontratistas where id = pg_temp.id('sub_mo')) = v_ruta,
    'RR. HH. le pone su foto');
  perform test.afirmar(public.subcontratistas_poner_foto(pg_temp.id('sub_mo'), v_ruta) is null, 'la misma foto otra vez no cambia nada');
  v_ruta2 := pg_temp.subir('subcontratistas', current_setting('prueba.sub_mo'), 'image/jpeg');
  perform test.afirmar(public.subcontratistas_poner_foto(pg_temp.id('sub_mo'), v_ruta2) = v_ruta,
    'al cambiarla devuelve la de antes, para quitarla');
  delete from storage.objects where bucket_id = 'subcontratistas' and name = v_ruta;
  perform test.afirmar(not exists (select 1 from storage.objects where bucket_id = 'subcontratistas' and name = v_ruta),
    'la de antes, que ya nadie nombra, la quita quien la subió');
  delete from storage.objects where bucket_id = 'subcontratistas' and name = v_ruta2;
  perform test.afirmar(exists (select 1 from storage.objects where bucket_id = 'subcontratistas' and name = v_ruta2),
    'la que el padrón nombra no se quita');
  perform test.debe_fallar(format('select public.subcontratistas_poner_foto(%L, %L)', pg_temp.id('sub_mo'),
      pg_temp.subir('subcontratistas', current_setting('prueba.sub_mo'), 'application/pdf')),
    'un PDF no es una foto', 'terminó de subir');
  perform test.debe_fallar(format('select public.subcontratistas_poner_foto(%L, %L)', pg_temp.id('sub_mo'),
      pg_temp.subir('subcontratos', current_setting('prueba.sc_mo'), 'image/jpeg')),
    'ni la foto de otra carpeta', 'Vuelve a adjuntar');
  perform set_config('prueba.foto', v_ruta2, true);
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(exists (select 1 from storage.objects where bucket_id = 'subcontratistas' and name = current_setting('prueba.foto')),
    'Gerencia ve la foto del contratista');
  reset role;

  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.afirmar(not exists (select 1 from storage.objects where bucket_id = 'subcontratistas'),
    'el supervisor no ve las fotos del padrón');
  reset role;
end $$;

rollback;
