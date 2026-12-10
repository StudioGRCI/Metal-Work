-- Lo que quedó pendiente del subcontrato de mano de obra (migración 20261210620000):
-- el aviso a quien lo lleva cuando el supervisor marca que terminó, el reporte
-- diario que dice quién cerró el subcontrato y la segunda anulación que ya no
-- devuelve «listo» a otro motivo. Cada paso con el rol que lo da —nunca ADMIN— y
-- `set local role authenticated`. Termina en rollback.
\set ON_ERROR_STOP on
begin;

do $$
declare v text; v_id uuid;
begin
  foreach v in array array['RECURSOS_HUMANOS:ADM', 'ADMINISTRACION:ADM', 'SUPERVISOR:MTZ'] loop
    if split_part(v, ':', 1) = 'SUPERVISOR' then
      select u.id into v_id from public.usuarios u
        join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
        join public.areas a on a.id = u.area_id and a.codigo = split_part(v, ':', 2)
       where u.activo limit 1;
      if found then
        perform set_config('prueba.supervisor', v_id::text, true);
        continue;
      end if;
    end if;
    v_id := gen_random_uuid();
    insert into auth.users (id, email) values (v_id, lower(replace(v, ':', '.')) || '.558@prueba.local');
    insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
    select v_id, split_part(v, ':', 1), 'Check 558', lower(replace(v, ':', '.')) || '.558@prueba.local', r.id,
           (select id from public.areas where codigo = split_part(v, ':', 2))
      from public.roles r where r.codigo = split_part(v, ':', 1);
    perform set_config('prueba.' || lower(split_part(v, ':', 1)), v_id::text, true);
  end loop;
  perform set_config('prueba.ruc_mo', (select '1071234558' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1071234558' || d) limit 1), true);
  perform set_config('prueba.ruc_ot', (select '1040000558' || d from generate_series(0, 9) d
                                        where public.ruc_es_valido('1040000558' || d) limit 1), true);
  foreach v in array array['sub_mo', 'sub_ot', 'sc_mo', 'sc_ot', 'sc_anular'] loop
    perform set_config('prueba.' || v, gen_random_uuid()::text, true);
  end loop;
end $$;

create or replace function pg_temp.como(p_clave text) returns void language plpgsql as $$
begin
  perform test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
end $$;
create or replace function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create or replace function pg_temp.avisos(p_clave text, p_sub text) returns integer language sql as $$
  select count(*)::integer from public.notificaciones
   where usuario_id = current_setting('prueba.' || p_clave)::uuid
     and titulo like 'Terminó según el supervisor:%'
     and ruta like '%/' || current_setting('prueba.' || p_sub);
$$;

-- ============================================ 1. El aviso cuando el supervisor marca que terminó
do $$
declare v_hoy date := (now() at time zone 'America/Lima')::date;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.guardar_subcontratista_mano_obra(pg_temp.id('sub_mo'), current_setting('prueba.ruc_mo'), 'Soldador de prueba 558',
                                                  null, null, null, null, true);
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_mo'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Soldadura del piso del cajón', 'PEN', 1500, null, null, 'MTZ');
  perform public.registrar_subcontrato_mano_obra(pg_temp.id('sc_anular'), pg_temp.id('sub_mo'), 'PLANTA',
                                                 'Registrado dos veces', 'PEN', 100, null, null, 'MTZ');
  reset role;
  perform pg_temp.como('administracion');
  set local role authenticated;
  perform public.guardar_subcontratista(pg_temp.id('sub_ot'), current_setting('prueba.ruc_ot'), 'Electricista de prueba 558',
                                        null, null, null, null, true);
  perform public.registrar_subcontrato(pg_temp.id('sc_ot'), pg_temp.id('sub_ot'), 'PLANTA',
                                       'Instalación eléctrica del galpón', 'PEN', 800, null, null, 'MTZ');
  reset role;

  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform public.marcar_fechas_reales_subcontrato(pg_temp.id('sc_mo'), v_hoy - 3, null);
  reset role;
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'sc_mo') = 0, 'marcar solo el inicio no avisa nada');

  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform public.marcar_fechas_reales_subcontrato(pg_temp.id('sc_mo'), v_hoy - 3, v_hoy);
  perform public.marcar_fechas_reales_subcontrato(pg_temp.id('sc_ot'), v_hoy - 3, v_hoy);
  reset role;
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'sc_mo') = 1
      and exists (select 1 from public.notificaciones
                   where usuario_id = pg_temp.id('recursos_humanos') and ruta = '/rrhh/subcontratos/' || pg_temp.id('sc_mo')
                     and cuerpo like '%lo pactado sin recibo sigue sumando al costo del código%'),
    'el fin que marca el supervisor le avisa a RR. HH., a su pantalla, con por qué importa');
  perform test.afirmar(pg_temp.avisos('administracion', 'sc_mo') = 0, 'y a Administración no');
  perform test.afirmar(pg_temp.avisos('administracion', 'sc_ot') = 1 and pg_temp.avisos('recursos_humanos', 'sc_ot') = 0,
    'el de Administración le avisa a Administración y no a RR. HH.');
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = pg_temp.id('supervisor') and titulo like 'Terminó según el supervisor:%') = 0,
    'al supervisor que lo marcó no le llega');

  -- Corregir la fecha no vuelve a avisar.
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform public.marcar_fechas_reales_subcontrato(pg_temp.id('sc_mo'), v_hoy - 3, v_hoy - 1);
  reset role;
  perform test.afirmar(pg_temp.avisos('recursos_humanos', 'sc_mo') = 1, 'corregir el día de fin no repite el aviso');
end $$;

-- ============================================ 2. El reporte diario dice quién lo cerró
do $$
declare v_dia date := (now() at time zone 'America/Lima')::date - 1;
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.cambiar_estado_subcontrato(pg_temp.id('sc_mo'), 'TERMINADO');
  reset role;
  perform pg_temp.como('supervisor');
  set local role authenticated;
  perform test.debe_fallar(format($f$select public.registrar_reportes_diarios(%L::date, 'Avance del día', 'El piso', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid()::text, 'codigo_interno', 'PLANTA', 'personal_general', '[]'::jsonb, 'fotos', '[]'::jsonb,
        'trabajos', jsonb_build_array(jsonb_build_object('subcontrato_id', %L, 'avance', 100, 'personal', '[]'::jsonb)))))$f$,
      v_dia, pg_temp.id('sc_mo')),
    'el subcontrato de mano de obra terminado ya no se reporta, y dice que lo cerró RR. HH.', 'Recursos Humanos lo cerró');
  reset role;
end $$;

-- ============================================ 3. La segunda anulación no se calla
do $$
begin
  perform pg_temp.como('recursos_humanos');
  set local role authenticated;
  perform public.anular_subcontrato(pg_temp.id('sc_anular'), 'Se registró dos veces por error');
  perform test.afirmar(public.anular_subcontrato(pg_temp.id('sc_anular'), 'Se registró dos veces por error') = pg_temp.id('sc_anular'),
    'el mismo envío repetido devuelve listo');
  perform test.debe_fallar(format('select public.anular_subcontrato(%L, %L)', pg_temp.id('sc_anular'), 'Otro motivo, escrito después'),
    'otro motivo de la misma persona no se guarda y lo dice', 'la primera vez que lo enviaste');
  perform test.afirmar((select motivo_anulacion from public.subcontratos where id = pg_temp.id('sc_anular')) = 'Se registró dos veces por error',
    'queda el primer motivo');
  reset role;
end $$;

-- Otra persona de RR. HH. que lo anula después: ya estaba anulado, y queda como evidencia.
do $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (v_id, 'recursos_humanos.2.558@prueba.local');
  insert into public.usuarios (id, nombres, apellidos, correo, rol_id, area_id)
  select v_id, 'RECURSOS_HUMANOS 2', 'Check 558', 'recursos_humanos.2.558@prueba.local', r.id,
         (select id from public.areas where codigo = 'ADM')
    from public.roles r where r.codigo = 'RECURSOS_HUMANOS';
  perform set_config('prueba.recursos_humanos_2', v_id::text, true);
  perform pg_temp.como('recursos_humanos_2');
  set local role authenticated;
  perform test.debe_fallar(format('select public.anular_subcontrato(%L, %L)', pg_temp.id('sc_anular'), 'Se registró dos veces por error'),
    'otra persona de RR. HH. recibe que ya estaba anulado, aun con el mismo motivo', 'ya estaba anulado');
  perform test.afirmar((select motivo_anulacion from public.subcontratos where id = pg_temp.id('sc_anular')) = 'Se registró dos veces por error',
    'y el motivo sigue siendo el primero');
  reset role;
end $$;

rollback;
