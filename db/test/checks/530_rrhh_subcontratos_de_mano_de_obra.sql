-- Subcontratos de mano de obra (migración 20261201500000): Recursos Humanos da de
-- alta al subcontratista de mano de obra, registra el subcontrato por código
-- interno y área, sube sus recibos y su contrato; Administración sigue con los
-- demás terceros; Tesorería paga los dos; Gerencia consulta; el supervisor del
-- área lo ve sin montos. Cada paso con el rol que lo da —nunca ADMIN— y
-- `set local role authenticated`. Termina en rollback.
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:ADM', 'ADMINISTRACION:ADM', 'TESORERIA:TES', 'GERENTE:GGE', 'CONTABILIDAD:CON', 'SUPERVISOR:MTZ'] loop
    if split_part(v, ':', 1) = 'SUPERVISOR' then
      select u.id into v_id from public.usuarios u
        join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
        join public.areas a on a.id = u.area_id and a.codigo = split_part(v, ':', 2)
       where u.activo limit 1;
      if found then
        perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
        continue;
      end if;
    end if;
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.530@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 530', lower(replace(v, ':', '.')) || '.530@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.ruc_mo', (select '1071234567' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1071234567' || d) limit 1), true);
  perform set_config('prueba.ruc_ot', (select '1040000000' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1040000000' || d) limit 1), true);
  foreach v in array array['sub_mo', 'sub_ot', 'sc_mo', 'sc_mo2', 'sc_ot', 'rec1', 'rec2', 'pago1', 'con1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;
select set_config('prueba.caja', test.crear_caja()::text, true);
select set_config('prueba.arch1', current_setting('prueba.sc_mo') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.arch2', current_setting('prueba.sc_mo') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.arch_ot', current_setting('prueba.sc_ot') || '/' || gen_random_uuid() || '.pdf', true);
select set_config('prueba.voucher1', current_setting('prueba.sc_mo') || '/' || gen_random_uuid() || '.jpg', true);
select set_config('prueba.contrato1', current_setting('prueba.sc_mo') || '/' || gen_random_uuid() || '.pdf', true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.subir(p_ruta text, p_mime text) returns void language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('subcontratos', p_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', p_mime, 'size', 84000));
end $$;

-- ============================================ 1. Cada puesto con su permiso
do $$
begin
  perform pg_temp.como('recursos_humanos');
  perform test.afirmar(public.tiene_permiso('subcontratos.mano_obra')
    and not public.tiene_permiso('subcontratos.gestionar') and not public.tiene_permiso('subcontratos.pagar'),
    'RR. HH. lleva la mano de obra, no gestiona lo de Administración ni paga');
  perform pg_temp.como('administracion');
  perform test.afirmar(public.tiene_permiso('subcontratos.gestionar') and not public.tiene_permiso('subcontratos.mano_obra'),
    'Administración gestiona lo suyo, no la mano de obra');
  perform pg_temp.como('tesoreria');
  perform test.afirmar(public.tiene_permiso('subcontratos.pagar') and not public.tiene_permiso('subcontratos.mano_obra'),
    'Tesorería paga y no gestiona la mano de obra');
  perform test.afirmar((select count(*) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                         where rp.permiso_codigo = 'subcontratos.mano_obra') = 1
    and exists (select 1 from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
                 where rp.permiso_codigo = 'subcontratos.mano_obra' and r.codigo = 'RECURSOS_HUMANOS'),
    'el permiso lo tiene solo RR. HH. (no queda tapiado)');
end $$;

-- ============================================ 2. El padrón: cada tipo con el suyo
do $$
declare v uuid;
begin
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.guardar_subcontratista_mano_obra(%L, %L, ''Luis Soldador'', null, null, null, null, true)',
      current_setting('prueba.sub_mo'), current_setting('prueba.ruc_mo')),
    'Administración no da de alta a un subcontratista de mano de obra', 'subcontratos.mano_obra');
  v := public.guardar_subcontratista(current_setting('prueba.sub_ot')::uuid, current_setting('prueba.ruc_ot'),
         'Pedro Pintor', null, null, null, null, true);
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.guardar_subcontratista_mano_obra(%L, %L, ''Luis Soldador'', null, null, null, null, true)',
      current_setting('prueba.sub_mo'), current_setting('prueba.ruc_mo')),
    'Tesorería tampoco', 'subcontratos.mano_obra');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.guardar_subcontratista(%L, %L, ''Luis Soldador'', null, null, null, null, true)',
      current_setting('prueba.sub_mo'), current_setting('prueba.ruc_mo')),
    'RR. HH. no usa la puerta de Administración', 'subcontratos.gestionar');
  perform test.debe_fallar(format('select public.guardar_subcontratista_mano_obra(%L, %L, ''Otro nombre'', null, null, null, null, true)',
      current_setting('prueba.sub_mo'), current_setting('prueba.ruc_ot')),
    'el RUC de un subcontratista de Administración no entra, y no dice su nombre', 'ya está en el padrón de Administración');
  v := public.guardar_subcontratista_mano_obra(current_setting('prueba.sub_mo')::uuid, ' ' || current_setting('prueba.ruc_mo') || ' ',
         'Luis  Soldador', '999 111 222', 'BCP', '191-1234567-0-12', null, true);
  perform test.afirmar((select tipo = 'MANO_OBRA' and nombre = 'Luis Soldador' and numero_cuenta = '1911234567012'
                          from public.subcontratistas where id = v), 'entra como mano de obra, con el nombre y la cuenta limpios');
  perform test.debe_fallar(format('select public.guardar_subcontratista_mano_obra(%L, %L, ''Pedro Pintor II'', null, null, null, null, true)',
      current_setting('prueba.sub_ot'), current_setting('prueba.ruc_ot')),
    'RR. HH. no corrige a un subcontratista de Administración', 'lo lleva Administración');
  perform test.debe_fallar('insert into public.subcontratistas (ruc, nombre, tipo) values (''10400000001'', ''Directo'', ''MANO_OBRA'')',
    'nadie escribe el padrón por fuera de la función', 'permission denied');
  -- Ve solo el suyo.
  perform test.afirmar((select count(*) from public.subcontratistas where creado_en >= now()) = 1
    and (select tipo from public.subcontratistas where creado_en >= now()) = 'MANO_OBRA',
    'RR. HH. ve a su subcontratista y no al de Administración');
  reset role;

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.guardar_subcontratista(%L, %L, ''Luis Soldador 2'', null, null, null, null, true)',
      current_setting('prueba.sub_mo'), current_setting('prueba.ruc_mo')),
    'Administración no corrige a un subcontratista de RR. HH.', 'lo lleva Recursos Humanos');
  perform test.afirmar((select count(*) from public.subcontratistas where creado_en >= now()) = 2,
    'Administración consulta los dos padrones');
  reset role;

  perform test.debe_fallar(format('update public.subcontratistas set tipo = ''OTRO'' where id = %L', current_setting('prueba.sub_mo')),
    'el tipo del subcontratista no cambia ni por debajo', 'no cambia');
end $$;

-- ============================================ 3. El subcontrato: RR. HH. el de mano de obra, Administración el resto
do $$
declare v uuid; r public.subcontratos;
begin
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_subcontrato_mano_obra(%L, %L, ''PLANTA'', ''Soldadura de la tolva'', ''PEN'', 3000, null, null, ''PRD'')',
      current_setting('prueba.sc_mo'), current_setting('prueba.sub_mo')),
    'Administración no registra mano de obra', 'subcontratos.mano_obra');
  perform test.debe_fallar(format('select public.registrar_subcontrato(%L, %L, ''PLANTA'', ''Soldadura de la tolva'', ''PEN'', 3000, null, null, ''PRD'')',
      current_setting('prueba.sc_mo'), current_setting('prueba.sub_mo')),
    'ni con la puerta suya: el subcontratista es de RR. HH.', 'lo lleva Recursos Humanos');
  v := public.registrar_subcontrato(current_setting('prueba.sc_ot')::uuid, current_setting('prueba.sub_ot')::uuid,
         'PLANTA', 'Pintura de la estructura del galpón', 'PEN', 1500, null, null, 'ACB');
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_subcontrato_mano_obra(%L, %L, ''PLANTA'', ''Soldadura de la tolva'', ''PEN'', 3000, null, null, ''PRD'')',
      current_setting('prueba.sc_mo'), current_setting('prueba.sub_mo')), 'Tesorería no registra', 'subcontratos.mano_obra');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_subcontrato_mano_obra(%L, %L, ''PLANTA'', ''Pintura del galpón'', ''PEN'', 1500, null, null, ''ACB'')',
      current_setting('prueba.sc_mo'), current_setting('prueba.sub_ot')),
    'RR. HH. no le da trabajo a un subcontratista de Administración', 'lo lleva Administración');
  perform test.debe_fallar(format('select public.registrar_subcontrato_mano_obra(%L, %L, '' '', ''Soldadura de la tolva'', ''PEN'', 3000, null, null, ''PRD'')',
      current_setting('prueba.sc_mo'), current_setting('prueba.sub_mo')), 'sin código interno no se registra', 'código interno');
  perform test.debe_fallar(format('select public.registrar_subcontrato_mano_obra(%L, %L, ''PLANTA'', ''Soldadura de la tolva'', ''PEN'', 3000, null, null, ''ALM'')',
      current_setting('prueba.sc_mo'), current_setting('prueba.sub_mo')), 'sin un área del taller no se registra', 'Maestranza');
  v := public.registrar_subcontrato_mano_obra(current_setting('prueba.sc_mo')::uuid, current_setting('prueba.sub_mo')::uuid,
         '  pla_sr_o4_1_26/28 ', 'Soldadura de la tolva y refuerzos del piso', 'PEN', 3000, null, null, 'prd');
  -- El mismo formulario dos veces no registra otro.
  v := public.registrar_subcontrato_mano_obra(current_setting('prueba.sc_mo')::uuid, current_setting('prueba.sub_mo')::uuid,
         'PLA_SR_O4_1_26/28', 'Soldadura de la tolva y refuerzos del piso', 'PEN', 3000, null, null, 'PRD');
  select * into r from public.subcontratos where id = v;
  perform test.afirmar(r.tipo = 'MANO_OBRA' and r.codigo_interno = 'PLA_SR_O4_1_26/28' and r.numero ~ '^SC-[0-9]{4}-[0-9]{4}$'
    and r.area_id = (select id from public.areas where codigo = 'PRD')
    and (select count(*) from public.subcontratos where creado_en >= now() and tipo = 'MANO_OBRA') = 1,
    'queda uno de mano de obra, con su número SC y el código en mayúsculas: ' || r.numero);
  perform test.debe_fallar(format('update public.subcontratos set monto = 1 where id = %L', v),
    'nadie lo cambia por fuera de la función', 'permission denied');
  perform test.afirmar('PLA_SR_O4_1_26/28' in (select codigo from public.subcontratos_codigos_internos()),
    'su código sale en la lista para elegir');
  -- Ve solo el de mano de obra.
  perform test.afirmar((select count(*) from public.subcontratos where creado_en >= now()) = 1,
    'RR. HH. ve su subcontrato y no el de Administración');
  -- Corregir: el suyo sí, el de Administración no.
  perform test.debe_fallar(format('select public.corregir_subcontrato(%L, ''PLANTA'', ''Pintura del galpón corregida'', 1600, null, null, null)',
      current_setting('prueba.sc_ot')), 'RR. HH. no corrige el de Administración', 'subcontratos.gestionar');
  perform test.debe_fallar(format('select public.cambiar_estado_subcontrato(%L, ''TERMINADO'')', current_setting('prueba.sc_ot')),
    'ni lo termina', 'subcontratos.gestionar');
  perform test.debe_fallar(format('select public.anular_subcontrato(%L, ''Se registró por error, no era de RR. HH.'')', current_setting('prueba.sc_ot')),
    'ni lo anula', 'subcontratos.gestionar');
  perform public.corregir_subcontrato(current_setting('prueba.sc_mo')::uuid, 'PLA_SR_O4_1_26/28',
    'Soldadura de la tolva y refuerzos del piso, ampliada', 3500, null, null, null);
  perform test.afirmar((select monto = 3500 from public.subcontratos where id = current_setting('prueba.sc_mo')::uuid),
    'RR. HH. corrige el suyo: queda en 3,500 (lo vio la pantalla y la base, no solo «listo»)');
  reset role;

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.corregir_subcontrato(%L, ''PLANTA'', ''Soldadura corregida por Administración'', 100, null, null, null)',
      current_setting('prueba.sc_mo')), 'Administración no corrige el de mano de obra', 'subcontratos.mano_obra');
  perform test.debe_fallar(format('select public.cambiar_estado_subcontrato(%L, ''TERMINADO'')', current_setting('prueba.sc_mo')),
    'ni lo termina', 'subcontratos.mano_obra');
  perform test.debe_fallar(format('select public.anular_subcontrato(%L, ''Intento de Administración, no es suyo'')', current_setting('prueba.sc_mo')),
    'ni lo anula', 'subcontratos.mano_obra');
  perform test.afirmar((select count(*) from public.subcontratos where creado_en >= now()) = 2,
    'Administración consulta los dos subcontratos');
  perform test.afirmar('PLANTA' in (select codigo from public.subcontratos_codigos_internos()), 'y sigue eligiendo sus códigos');
  reset role;

  perform test.debe_fallar(format('update public.subcontratos set tipo = ''OTRO'' where id = %L', current_setting('prueba.sc_mo')),
    'el tipo del subcontrato no cambia ni por debajo', 'no cambian');
end $$;

-- ============================================ 4. Los recibos y el contrato los sube RR. HH.
do $$
declare v uuid; r public.recibos_honorarios;
begin
  -- Un archivo para el subcontrato de Administración: RR. HH. no lo sube.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.subir(%L, ''application/pdf'')', current_setting('prueba.arch_ot')),
    'RR. HH. no sube archivos al subcontrato de Administración', 'row-level security');
  reset role;

  -- Y Administración no sube al de mano de obra.
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select pg_temp.subir(%L, ''application/pdf'')', current_setting('prueba.arch1')),
    'Administración no sube archivos al subcontrato de mano de obra', 'row-level security');
  perform pg_temp.subir(current_setting('prueba.arch_ot'), 'application/pdf');
  perform test.debe_fallar(format('select public.registrar_recibo_honorarios(%L, %L, ''E002-1'', current_date, null, 1000, false, %L)',
      current_setting('prueba.rec2'), current_setting('prueba.sc_mo'), current_setting('prueba.arch_ot')),
    'Administración no sube el recibo de mano de obra', 'subcontratos.mano_obra');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform pg_temp.subir(current_setting('prueba.arch1'), 'application/pdf');
  perform test.debe_fallar(format('select public.registrar_recibo_honorarios(%L, %L, ''E002-1'', current_date, null, 1000, false, %L)',
      current_setting('prueba.rec2'), current_setting('prueba.sc_ot'), current_setting('prueba.arch_ot')),
    'RR. HH. no sube el recibo del subcontrato de Administración', 'subcontratos.gestionar');
  v := public.registrar_recibo_honorarios(current_setting('prueba.rec1')::uuid, current_setting('prueba.sc_mo')::uuid,
         ' e001-25 ', (now() at time zone 'America/Lima')::date - 2, 'Primer avance: tolva', 2000, true, current_setting('prueba.arch1'));
  select * into r from public.recibos_honorarios where id = v;
  perform test.afirmar(r.numero = 'E001-25' and r.retencion_monto = 160 and r.monto_neto = 1840,
    'RR. HH. sube el recibo: 2,000 brutos, 160 retenidos y 1,840 netos');
  perform pg_temp.subir(current_setting('prueba.contrato1'), 'application/pdf');
  perform test.debe_fallar(format('select public.adjuntar_contrato_subcontrato(%L, %L, %L, ''Contrato.pdf'')',
      gen_random_uuid(), current_setting('prueba.sc_ot'), current_setting('prueba.contrato1')),
    'RR. HH. no adjunta contrato al de Administración', 'subcontratos.gestionar');
  perform public.adjuntar_contrato_subcontrato(current_setting('prueba.con1')::uuid, current_setting('prueba.sc_mo')::uuid,
    current_setting('prueba.contrato1'), 'Contrato del soldador.pdf');
  perform test.afirmar((select count(*) from public.subcontrato_contratos where subcontrato_id = current_setting('prueba.sc_mo')::uuid) = 1,
    'RR. HH. adjunta y ve el contrato del suyo');
  reset role;

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.anular_recibo_honorarios(%L, ''No es de Administración, intento'')', current_setting('prueba.rec1')),
    'Administración no anula el recibo de mano de obra', 'subcontratos.mano_obra');
  reset role;

  -- Mientras el costo espera a Gerencia (migración 20261214100000), Tesorería no
  -- recibe el aviso de un recibo que todavía no puede pagar: le llega al aprobarse.
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.tesoreria')::uuid and ruta = '/tesoreria/recibos-por-honorarios'
                           and creado_en >= now()) = 0,
    'a Tesorería no le llega el aviso del recibo mientras el costo espera a Gerencia');
end $$;

-- ============================================ 5. Tesorería paga; RR. HH. ve el pago pero no paga
do $$
declare v uuid;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.registrar_pago_recibo_honorarios(%L, %L, current_date, null, %L, current_setting(''prueba.caja'')::uuid, null)',
      current_setting('prueba.pago1'), current_setting('prueba.rec1'), current_setting('prueba.voucher1')),
    'RR. HH. no paga', 'subcontratos.pagar');
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform pg_temp.subir(current_setting('prueba.voucher1'), 'image/jpeg');
  -- Gerencia todavía no aprueba el costo (migración 20261214100000): no se paga.
  perform test.debe_fallar(format('select public.registrar_pago_recibo_honorarios(%L, %L, current_date, null, %L, current_setting(''prueba.caja'')::uuid, null)',
      current_setting('prueba.pago1'), current_setting('prueba.rec1'), current_setting('prueba.voucher1')),
    'sin la aprobación de Gerencia, Tesorería no paga', 'Gerencia todavía no aprueba');
  reset role;

  perform pg_temp.como('gerente');
  set local role authenticated;
  perform public.subcontratos_decidir_costo(current_setting('prueba.sc_mo')::uuid, true, 3500, null);
  reset role;
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.tesoreria')::uuid and ruta = '/tesoreria/recibos-por-honorarios'
                           and creado_en >= now()) >= 1,
    'aprobado el costo, a Tesorería le llega el aviso para pagar el recibo de mano de obra');

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  v := public.registrar_pago_recibo_honorarios(current_setting('prueba.pago1')::uuid, current_setting('prueba.rec1')::uuid,
         (now() at time zone 'America/Lima')::date, '00123456', current_setting('prueba.voucher1'), current_setting('prueba.caja')::uuid, null);
  perform test.afirmar((select monto = 1840 from public.pagos_recibo_honorarios where id = v), 'Tesorería paga el neto del recibo de mano de obra');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.pagos_recibo_honorarios where id = v) = 1
    and (select count(*) from storage.objects where bucket_id = 'subcontratos' and name = current_setting('prueba.voucher1')) = 1,
    'RR. HH. ve el pago y su voucher');
  perform test.debe_fallar(format('select public.anular_recibo_honorarios(%L, ''Ya pagado: no se puede anular'')', current_setting('prueba.rec1')),
    'el recibo pagado no se anula sin que Tesorería anule el pago', 'Tesorería ya pagó');
  reset role;
end $$;

-- ============================================ 6. Quién ve qué
do $$
declare k text;
begin
  foreach k in array array['tesoreria', 'gerente', 'contabilidad', 'administracion'] loop
    perform pg_temp.como(k);
    set local role authenticated;
    perform test.afirmar((select count(*) from public.subcontratos where creado_en >= now()) = 2
      and (select count(*) from public.subcontratistas where creado_en >= now()) = 2
      and (select count(*) from public.recibos_honorarios where creado_en >= now()) = 1
      and (select count(*) from public.pagos_recibo_honorarios where creado_en >= now()) = 1,
      k || ' ve los dos tipos de subcontrato');
    reset role;
  end loop;

  -- RR. HH. ve su subcontrato, su recibo, su pago y sus archivos: y nada del otro tipo.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.subcontratos where creado_en >= now()) = 1
    and (select count(*) from public.subcontratos where creado_en >= now() and tipo = 'OTRO') = 0
    and (select count(*) from public.recibos_honorarios where creado_en >= now()) = 1
    and (select count(*) from public.pagos_recibo_honorarios where creado_en >= now()) = 1
    and (select count(*) from storage.objects where bucket_id = 'subcontratos' and name like current_setting('prueba.sc_ot') || '/%') = 0,
    'RR. HH. solo ve lo de mano de obra');
  reset role;

  -- El supervisor no ve las tablas: solo la lista de su área, sin montos.
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.subcontratos) = 0 and (select count(*) from public.recibos_honorarios) = 0
    and (select count(*) from public.subcontratistas) = 0 and (select count(*) from public.pagos_recibo_honorarios) = 0,
    'el supervisor NO ve las tablas de subcontratos');
  perform test.debe_fallar('select * from public.subcontratos_codigos_internos()', 'ni la lista de códigos', 'subcontratos.gestionar');
  reset role;
end $$;

-- ============================================ 7. Sin que la pantalla mienta: lo que RR. HH. «hizo» quedó en la base
do $$
begin
  perform test.afirmar((select tipo = 'MANO_OBRA' from public.subcontratos where id = current_setting('prueba.sc_mo')::uuid)
    and (select tipo = 'OTRO' from public.subcontratos where id = current_setting('prueba.sc_ot')::uuid)
    and (select estado = 'VIGENTE' from public.subcontratos where id = current_setting('prueba.sc_ot')::uuid),
    'el de Administración sigue vigente y como «otro»: nada de lo que RR. HH. intentó le llegó');

  -- Terminar: el suyo sí.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(current_setting('prueba.sc_mo')::uuid, 'TERMINADO');
  reset role;
  perform test.afirmar((select estado = 'TERMINADO' from public.subcontratos where id = current_setting('prueba.sc_mo')::uuid),
    'RR. HH. da por terminado su subcontrato y queda en la base');
  -- El avance que Producción reporta, para quien lleva la mano de obra: solo de lo suyo.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.afirmar((select avance = 100 from public.subcontratos_de_mano_obra_con_avance() where id = current_setting('prueba.sc_mo')::uuid),
    'RR. HH. ve el avance de su subcontrato (terminado, 100)');
  perform test.afirmar((select count(*) from public.subcontratos_de_mano_obra_con_avance() where id = current_setting('prueba.sc_ot')::uuid) = 0,
    'y la función no le devuelve el de Administración');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar('select * from public.subcontratos_de_mano_obra_con_avance()', 'Administración no la lee', 'subcontratos.mano_obra');
  reset role;
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.debe_fallar('select * from public.subcontratos_de_mano_obra_con_avance()', 'ni el supervisor', 'subcontratos.mano_obra');
  reset role;
end $$;

-- ============================================ 7b. Producción reporta y RR. HH. lo ve (la cadena que DKS preguntó)
-- «Producción agarra al subcontratista y reporta su avance; RR. HH. lo gestiona»: el
-- supervisor del área elige el subcontrato de mano de obra en su reporte diario, y el
-- avance que puso llega a quien lo lleva. Con el rol de cada puesto, no con ADMIN.
do $$
declare v_dia date := (now() at time zone 'America/Lima')::date - 1;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_subcontrato_mano_obra(current_setting('prueba.sc_mo2')::uuid, current_setting('prueba.sub_mo')::uuid,
    'PLANTA', 'Soldadura del piso del cajón', 'PEN', 1500, null, null, 'MTZ');
  reset role;
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.subcontratos_del_area() where id = current_setting('prueba.sc_mo2')::uuid) = 1,
    'el supervisor de Maestranza ve el subcontrato de mano de obra de su área');
  perform public.registrar_reportes_diarios(v_dia, 'Avance del día', 'La soldadura del piso', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid()::text, 'codigo_interno', 'PLANTA', 'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb,
      'trabajos', jsonb_build_array(jsonb_build_object('subcontrato_id', current_setting('prueba.sc_mo2'), 'avance', 25, 'personal', '[]'::jsonb)))));
  reset role;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.afirmar((select avance = 25 and reportes = 1 and ultimo_reporte = v_dia
                          from public.subcontratos_de_mano_obra_con_avance() where id = current_setting('prueba.sc_mo2')::uuid),
    'RR. HH. ve el 25 % que reportó el supervisor, con su fecha y su único reporte');
  reset role;
end $$;

-- ============================================ 8. Los avisos del pago van a quien lleva el recibo
do $$
declare v_pago uuid;
begin
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.recursos_humanos')::uuid
                           and ruta = '/rrhh/subcontratos/' || current_setting('prueba.sc_mo')
                           and titulo like 'Recibo por honorarios pagado:%') = 1,
    'el aviso «recibo pagado» de un recibo de mano de obra le llega a RR. HH., a su pantalla');
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.administracion')::uuid
                           and ruta = '/subcontratos/' || current_setting('prueba.sc_mo')
                           and titulo like 'Recibo por honorarios pagado:%') = 0,
    'y a Administración no');
  -- La anulación del pago avisa igual.
  perform pg_temp.como('tesoreria');
  set local role authenticated;
  select id into v_pago from public.pagos_recibo_honorarios where recibo_id = current_setting('prueba.rec1')::uuid and anulado_en is null;
  perform public.anular_pago_recibo_honorarios(v_pago, 'El voucher era de otra transferencia');
  reset role;
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.recursos_humanos')::uuid
                           and ruta = '/rrhh/subcontratos/' || current_setting('prueba.sc_mo')
                           and titulo like 'Pago anulado:%') = 1
    and (select count(*) from public.notificaciones
          where usuario_id = current_setting('prueba.administracion')::uuid
            and titulo like 'Pago anulado:%' and ruta like '%' || current_setting('prueba.sc_mo')) = 0,
    'el aviso «pago anulado» también va a RR. HH. y no a Administración');
end $$;

-- ============================================ 9. Pasar un subcontratista de una oficina a la otra
do $$
begin
  -- Quien no lo lleva, no lo pasa; quien lo lleva, sí, con su motivo.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''MANO_OBRA'', ''Lo llevamos nosotros desde ahora'')', current_setting('prueba.sub_ot')),
    'RR. HH. no puede quitarle a Administración un subcontratista', 'subcontratos.gestionar');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''MANO_OBRA'', ''corto'')', current_setting('prueba.sub_ot')),
    'pasarlo pide su motivo', 'por qué se pasa');
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''OTRA_COSA'', ''Es soldador de planta, lo lleva RR. HH.'')', current_setting('prueba.sub_ot')),
    'ni a una oficina que no existe', 'Elige a qué oficina');
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''OTRO'', ''Es soldador de planta, lo lleva RR. HH.'')', current_setting('prueba.sub_mo')),
    'Administración no pasa uno de RR. HH.', 'subcontratos.mano_obra');
  reset role;
  -- Directo a la tabla no se puede cambiar el tipo.
  perform test.debe_fallar(format('update public.subcontratistas set tipo = ''MANO_OBRA'' where id = %L', current_setting('prueba.sub_ot')),
    'el tipo no cambia por un UPDATE suelto', 'pásalo con');
  perform test.debe_fallar(format('update public.subcontratos set tipo = ''MANO_OBRA'' where id = %L', current_setting('prueba.sc_ot')),
    'ni el del subcontrato', 'no cambian');

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.pasar_subcontratista_de_tipo(current_setting('prueba.sub_ot')::uuid, 'MANO_OBRA', 'Es soldador de planta: lo lleva RR. HH.');
  -- Si la respuesta se perdió y repite el envío, no le dice «sin permiso»: ya quedó, y contesta lo mismo.
  perform test.afirmar(public.pasar_subcontratista_de_tipo(current_setting('prueba.sub_ot')::uuid, 'MANO_OBRA', 'Es soldador de planta: lo lleva RR. HH.')
    = current_setting('prueba.sub_ot')::uuid, 'quien hizo el pase puede repetirlo y recibe el mismo resultado');
  reset role;
  -- Repetirlo (ya lo lleva RR. HH. y pide lo mismo) no cambia nada ni avisa otra vez.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.pasar_subcontratista_de_tipo(current_setting('prueba.sub_ot')::uuid, 'MANO_OBRA', 'Repetirlo no hace nada');
  reset role;
  perform test.afirmar((select tipo = 'MANO_OBRA' from public.subcontratistas where id = current_setting('prueba.sub_ot')::uuid)
    and (select tipo = 'MANO_OBRA' from public.subcontratos where id = current_setting('prueba.sc_ot')::uuid),
    'Administración pasó al subcontratista y a su subcontrato vigente a mano de obra');
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.recursos_humanos')::uuid
                           and titulo like 'Subcontratista pasado a Recursos Humanos:%') = 1,
    'RR. HH. recibe el aviso, con una sola vez aunque se repita la orden');

  -- Ahora lo lleva RR. HH. y Administración ya no lo toca.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.afirmar((select count(*) from public.subcontratos where id = current_setting('prueba.sc_ot')::uuid) = 1
    and (select count(*) from public.subcontratistas where id = current_setting('prueba.sub_ot')::uuid) = 1,
    'RR. HH. ya lo ve');
  perform public.cambiar_estado_subcontrato(current_setting('prueba.sc_ot')::uuid, 'TERMINADO');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform test.debe_fallar(format('select public.cambiar_estado_subcontrato(%L, ''VIGENTE'')', current_setting('prueba.sc_ot')),
    'y Administración ya no lo reabre', 'subcontratos.mano_obra');
  reset role;

  -- Y se puede devolver: lo pasa quien lo lleva ahora. Su subcontrato, que ya
  -- pide la aprobación de Gerencia (migración 20261214100000), no sale de ella
  -- pasándolo: se anula con su motivo, queda como evidencia en RR. HH., y el
  -- subcontratista vuelve solo.
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar(format('select public.pasar_subcontratista_de_tipo(%L, ''OTRO'', ''Se pasó por error a RR. HH.'')', current_setting('prueba.sub_ot')),
    'el subcontrato que espera a Gerencia no se lleva a Administración', 'pasa a Administración cerrado');
  perform public.anular_subcontrato(current_setting('prueba.sc_ot')::uuid, 'Se registró en RR. HH. por error: lo lleva Administración');
  perform public.pasar_subcontratista_de_tipo(current_setting('prueba.sub_ot')::uuid, 'OTRO', 'Se pasó por error a RR. HH.');
  reset role;
  perform test.afirmar((select tipo = 'OTRO' from public.subcontratistas where id = current_setting('prueba.sub_ot')::uuid)
    and (select tipo = 'MANO_OBRA' and estado = 'ANULADO' from public.subcontratos where id = current_setting('prueba.sc_ot')::uuid),
    'RR. HH. lo devolvió a Administración; su subcontrato anulado queda donde se anuló');
end $$;

rollback;
