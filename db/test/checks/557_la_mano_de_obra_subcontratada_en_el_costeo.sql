-- La mano de obra subcontratada entra al costeo de su código con su nombre
-- (migración 20261210610000): lo pactado suma desde que RR. HH. registra el
-- subcontrato; cada recibo pasa de «por pagar» a pagado; si los recibos pasan lo
-- pactado, cuentan los recibos; terminado, cuesta lo facturado. Los subcontratos
-- de Administración siguen sumando solo sus recibos. Gerencia lo ve en el costeo,
-- en la lista y en su costo; Requerimientos y RR. HH. no lo leen por esa puerta.
-- Cada paso con el rol que lo da —nunca ADMIN— y `set local role authenticated`.
-- Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:ADM', 'ADMINISTRACION:ADM', 'TESORERIA:TES', 'GERENTE:GGE', 'REQUERIMIENTOS:REQ'] loop
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.557@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 557', lower(replace(v, ':', '.')) || '.557@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.ruc_mo', (select '1071234567' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1071234567' || d) limit 1), true);
  perform set_config('prueba.ruc_ot', (select '1040000000' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1040000000' || d) limit 1), true);
  foreach v in array array['sub_mo', 'sub_ot', 'sc_a', 'sc_b', 'sc_planta', 'sc_ot', 'rec1', 'rec2', 'rec_ot', 'pago1'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
  perform set_config('prueba.codigo', 'CHK557_SR_O4_1_26/28', true);
end $$;
select set_config('prueba.caja', test.crear_caja()::text, true);

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.subir(p_subcontrato text, p_mime text) returns text language plpgsql as $$
declare v_ruta text := current_setting('prueba.' || p_subcontrato) || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('subcontratos', v_ruta, public.usuario_actual()::text, jsonb_build_object('mimetype', p_mime, 'size', 84000));
  return v_ruta;
end $$;
-- Lo que Gerencia ve del código: las líneas de la mano de obra subcontratada y el costo en soles.
create or replace function pg_temp.mo(p_fuente text) returns numeric language sql as $$
  select coalesce(sum(k.monto), 0) from public.codigo_interno_costeo(current_setting('prueba.codigo')) k
   where k.fuente = p_fuente and k.moneda = 'PEN';
$$;
create or replace function pg_temp.costo() returns numeric language sql as $$
  select coalesce((select k.costo_pen from public.codigos_internos_costo() k where k.codigo = current_setting('prueba.codigo')), 0);
$$;

-- ============================================ 1. RR. HH. registra; todavía sin recibos
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo'), current_setting('prueba.ruc_mo'), 'Soldador de prueba 557',
                                                  null, null, null, null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_a'), pg_temp.id('sub_mo'), current_setting('prueba.codigo'),
                                                 'Soldadura de la tolva', 'PEN', 3000, current_date - 5, null, 'PRD');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_b'), pg_temp.id('sub_mo'), current_setting('prueba.codigo'),
                                                 'Pintura de la cabina', 'USD', 500, null, null, 'ACB');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_planta'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Reparación de la mesa de corte', 'PEN', 700, null, null, 'MTZ');
  reset role;

  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_ot'), current_setting('prueba.ruc_ot'), 'Electricista de prueba 557',
                                        null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_ot'), pg_temp.id('sub_ot'), current_setting('prueba.codigo'),
                                       'Instalación eléctrica', 'PEN', 800, null, null, 'ACB');
  reset role;
end $$;

do $$
declare r record;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select * into r from public.codigo_interno_costeo(current_setting('prueba.codigo')) k where k.referencia_id = pg_temp.id('sc_a');
  perform test.afirmar(r.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' and r.monto = 3000 and r.moneda = 'PEN'
      and r.unidad = 'saldo' and r.fecha = current_date - 5 and r.documento ~ '^SC-[0-9]{4}-[0-9]{4}$'
      and r.detalle ~ ' · Soldador de prueba 557$',
    'sin recibos, lo pactado suma como mano de obra subcontratada, con la fecha de su inicio: ' || coalesce(r.fuente, '—'));
  select * into r from public.codigo_interno_costeo(current_setting('prueba.codigo')) k where k.referencia_id = pg_temp.id('sc_b');
  perform test.afirmar(r.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' and r.monto = 500 and r.moneda = 'USD'
      and r.fecha = (now() at time zone 'America/Lima')::date,
    'en dólares va en dólares, y sin inicio lleva el día en que se registró');
  perform test.afirmar(not exists (select 1 from public.codigo_interno_costeo(current_setting('prueba.codigo')) k
                                    where k.referencia_id = pg_temp.id('sc_ot')),
    'el subcontrato de Administración sin recibo sigue sin sumar');
  perform test.afirmar(pg_temp.costo() = 3000,
    'el costo del código ya lleva los S/ 3,000 pactados (los dólares esperan su cambio): ' || pg_temp.costo());
  reset role;
end $$;

-- ============================================ 2. El recibo, el pago y el recibo que se pasa
do $$
declare v_hoy date := (now() at time zone 'America/Lima')::date;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_recibo_honorarios(pg_temp.id('rec1'), pg_temp.id('sc_a'), 'E001-41', v_hoy - 1, 'Primer avance',
                                             2000, true, pg_temp.subir('sc_a', 'application/pdf'));
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_PAGAR') = 2000 and pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') = 1000
      and pg_temp.mo('MANO_OBRA_SUBCONTRATADA') = 0 and pg_temp.costo() = 3000,
    'con un recibo de 2,000: 2,000 por pagar y 1,000 por recibir; el costo sigue en 3,000');
  -- Desde la 20261214100000 el recibo de mano de obra se paga cuando Gerencia aprobó el costo (check 565).
  perform public.subcontratos_decidir_costo(pg_temp.id('sc_a'), true, 3000, null);
  reset role;

  perform pg_temp.como('tesoreria');
  set local role authenticated;
  perform public.registrar_pago_recibo_honorarios(pg_temp.id('pago1'), pg_temp.id('rec1'), v_hoy, '00123456',
                                                  pg_temp.subir('sc_a', 'application/pdf'), current_setting('prueba.caja')::uuid, null);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(pg_temp.mo('MANO_OBRA_SUBCONTRATADA') = 2000 and pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_PAGAR') = 0
      and pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') = 1000 and pg_temp.costo() = 3000,
    'pagado por Tesorería: 2,000 pagados y 1,000 por recibir');
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.registrar_recibo_honorarios(pg_temp.id('rec2'), pg_temp.id('sc_a'), 'E001-42', v_hoy, 'Refuerzos que no estaban',
                                             1500, false, pg_temp.subir('sc_a', 'application/pdf'));
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') = 0 and pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_PAGAR') = 1500
      and pg_temp.costo() = 3500,
    'si los recibos pasan lo pactado, cuentan los recibos: 3,500 y nada por recibir; salió ' || pg_temp.costo());
  reset role;

  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.anular_recibo_honorarios(pg_temp.id('rec2'), 'Se registró con el monto equivocado');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') = 1000 and pg_temp.costo() = 3000,
    'anulado el recibo, vuelve lo pactado por recibir');
  reset role;

  -- El de Administración suma su recibo, con su nombre de siempre.
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.registrar_recibo_honorarios(pg_temp.id('rec_ot'), pg_temp.id('sc_ot'), 'E005-7', v_hoy, null,
                                             800, false, pg_temp.subir('sc_ot', 'application/pdf'));
  reset role;
end $$;

-- ============================================ 3. La lista de Gerencia los trae aparte
do $$
declare r record; v jsonb;
begin
  perform pg_temp.como('gerente');
  set local role authenticated;
  select * into r from public.codigos_internos_mano_obra_subcontratada() m where m.codigo = current_setting('prueba.codigo');
  perform test.afirmar(r.subcontratos = 2 and r.recibos = 1 and r.pen = 3000 and r.usd = 500
      and r.pagado_pen = 2000 and r.por_pagar = 0 and r.por_pagar_pen = 0
      and r.por_recibir = 2 and r.por_recibir_pen = 1000 and r.por_recibir_usd = 500,
    'la mano de obra subcontratada del código: 2 subcontratos, S/ 3,000 (2,000 pagados, 1,000 por recibir) y US$ 500 por recibir');
  select * into r from public.codigos_internos_subcontratos() s where s.codigo = current_setting('prueba.codigo');
  perform test.afirmar(r.recibos = 1 and r.subcontratos_pen = 800 and r.por_pagar = 1,
    'y los subcontratos de Administración quedan aparte: un recibo de S/ 800 por pagar');
  perform test.afirmar(pg_temp.costo() = 3800, 'el costo del código lleva los dos: 3,000 + 800; salió ' || pg_temp.costo());
  v := public.codigos_internos_lista();
  perform test.afirmar(v -> 'mano_obra_subcontratada' = (select coalesce(jsonb_agg(to_jsonb(m) order by m.codigo), '[]')
                                                           from public.codigos_internos_mano_obra_subcontratada() m),
    'la lista de Códigos internos la trae en la misma lectura');
  reset role;
end $$;

-- ============================================ 4. Terminado, cuesta lo facturado
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_a'), 'TERMINADO');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(pg_temp.mo('MANO_OBRA_SUBCONTRATADA_POR_RECIBIR') = 0 and pg_temp.mo('MANO_OBRA_SUBCONTRATADA') = 2000
      and pg_temp.costo() = 2800,
    'terminado ya no recibe recibos: cuesta los 2,000 facturados (y los 800 de Administración); salió ' || pg_temp.costo());
  reset role;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_a'), 'VIGENTE');
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  perform test.afirmar(pg_temp.costo() = 3800, 'reabierto, vuelve lo pactado');
  reset role;
end $$;

-- ============================================ 5. PLANTA: el gasto operativo de su área, en su grupo
do $$
declare r record;
begin
  select * into r from public.gasto_operativo_lineas_calculado(null, null) g where g.referencia_id = pg_temp.id('sc_planta');
  perform test.afirmar(r.fuente = 'MANO_OBRA_SUBCONTRATADA_POR_RECIBIR' and r.grupo = 'MANO_OBRA_SUBCONTRATADA'
      and r.area_id = (select id from public.areas where codigo = 'MTZ') and r.suma and r.soles = 700,
    'lo pactado para PLANTA es gasto operativo de Maestranza, en el grupo de mano de obra subcontratada');
end $$;

-- ============================================ 6. Nadie más lo lee por esta puerta
do $$
begin
  perform pg_temp.como('requerimientos');
  set local role authenticated;
  perform test.debe_fallar('select * from public.codigos_internos_mano_obra_subcontratada()',
    'Requerimientos no lee la mano de obra subcontratada de Gerencia', 'codigos_internos.ver');
  perform test.afirmar((select count(*) from public.codigo_interno_gasto(current_setting('prueba.codigo'))) = 0,
    'el gasto por código de Requerimientos sigue sin los subcontratos');
  reset role;
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform test.debe_fallar('select * from public.codigos_internos_mano_obra_subcontratada()',
    'RR. HH. lleva los subcontratos, pero el costeo de los códigos es de Gerencia', 'codigos_internos.ver');
  reset role;
  perform test.afirmar(not has_function_privilege('anon', 'public.codigos_internos_mano_obra_subcontratada()', 'execute'),
    'anon no la ejecuta');
end $$;

rollback;
