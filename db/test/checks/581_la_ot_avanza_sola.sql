-- La OT avanza sola (migración 20261221100000; entrega 2 del plan «áreas
-- conectadas pero independientes», decisión 4: «el estado de la OT sale de lo
-- registrado y el acta la registra Administración»). Cada paso con la cuenta
-- del puesto que lo da y `set local role authenticated`:
--   * Supervisión reporta por el código y la OT pasa sola a «En proceso», sin el
--     permiso de cambiar estados; si anula sus reportes, la OT vuelve a donde
--     dicen los registros. Desde la migración 20270101100000 termina sola cuando
--     las áreas de la unidad cierran su etapa, y la de un código sin etapas la da
--     por terminada Administración (el detalle, en los checks 610 a 612);
--   * lo mismo con la etapa del código que marca cada área (inicio, fin y
--     reabrir), con el visto bueno de un accesorio, con el primer paso de la
--     verificación y, en la OT sin código, con su hoja;
--   * Administración registra el acta (con la liberación de Tesorería, que
--     sigue pidiéndose) y la OT queda entregada;
--   * se registra la salida del vehículo y la OT queda entregada; si ese
--     registro se anula, vuelve a terminada;
--   * el mantenimiento termina cuando Administración lo da por terminado; la
--     garantía y el mantenimiento solo cambian de estado: su vehículo sale por
--     su camino y la OT no pide la liberación, el acta ni la factura;
--   * lo que una persona pone a mano no se deshace solo, la OT reabierta queda
--     en sus manos, nadie escribe de dónde salió el estado, y la marca del
--     sistema no vale en un cambio que llega directo; la reabierta que va por
--     su código se vuelve a terminar aunque tenga etapas propias abiertas, y la
--     que va por sus etapas sigue pidiéndolas;
--   * con cada regla de vuelta en «Frena», su candado queda como antes;
--   * la revisión de cada hora corre sin sesión y recoge lo que cambió por un
--     camino sin disparador; las funciones internas y la tabla de la señal
--     están cerradas a la gente;
--   * el acta registrada no se reescribe por la API ni se registra con el
--     número, la fecha o el autor escritos a mano (ni Administración ni el
--     administrador); el avance escrito a mano en la OT no la termina; cuando
--     la unidad sale sin acta el aviso pide el acta, y el de facturar sale al
--     llegar el acta; y si mover una OT falla, queda anotado y se avisa al
--     administrador del sistema.
-- El cierre de cada transacción (donde se atiende lo anotado) se hace con
-- `pg_temp.cierre()`: adelanta lo diferido como lo hace el commit.
-- El armazón lo pone el administrador. Termina en rollback.
\set ON_ERROR_STOP on
begin;

alter table storage.objects enable row level security;
grant select, insert, delete on storage.objects to authenticated;

insert into public.empresa (ruc, razon_social)
select '20100000581', 'PRUEBAS 581 S.A.C.' where not exists (select 1 from public.empresa);
insert into public.sedes (codigo, nombre) values ('QA581', 'Taller prueba 581') on conflict (codigo) do nothing;
select id as sede_id from public.sedes where codigo = 'QA581' \gset
select test.crear_usuario('Ada', 'Admin', 'admin581@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('Gera', 'Gerente', 'gerente581@demo.pe', 'GERENTE', :'sede_id') as gerente_id \gset
select test.crear_usuario('Vera', 'Ventas', 'ventas581@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset
select test.crear_usuario('Olga', 'Oficina', 'oficina581@demo.pe', 'ADMINISTRACION', :'sede_id') as oficina_id \gset
select test.crear_usuario('Reni', 'Requerimientos', 'req581@demo.pe', 'REQUERIMIENTOS', :'sede_id') as req_id \gset
select test.crear_usuario('Teo', 'Tesoro', 'tesoreria581@demo.pe', 'TESORERIA', :'sede_id') as tes_id \gset
select test.crear_usuario('Rosa', 'Humanos', 'rrhh581@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('Dina', 'Diseño', 'diseno581@demo.pe', 'DISENO', :'sede_id') as diseno_id \gset
-- Una sola Supervisión activa por área: si la base ya tiene la de Maestranza, se usa esa.
select coalesce(
  (select u.id from public.usuarios u join public.roles r on r.id = u.rol_id and r.codigo = 'SUPERVISOR'
     join public.areas a on a.id = u.area_id and a.codigo = 'MTZ' where u.activo limit 1),
  test.crear_usuario('Mario', 'Maestranza', 'sup.mtz581@demo.pe', 'SUPERVISOR', :'sede_id')) as sup_id \gset

select test.como_usuario(:'admin_id');
update public.usuarios set area_id = (select id from public.areas where codigo = 'MTZ') where id = :'sup_id';
insert into public.clientes (tipo_documento, numero_documento, razon_social) values ('RUC', '20990000581', 'QA CLIENTE DE LA OT 581');

select set_config('prueba.admin', :'admin_id', true), set_config('prueba.gerente', :'gerente_id', true),
       set_config('prueba.ventas', :'ventas_id', true), set_config('prueba.oficina', :'oficina_id', true),
       set_config('prueba.req', :'req_id', true), set_config('prueba.tes', :'tes_id', true),
       set_config('prueba.rrhh', :'rrhh_id', true), set_config('prueba.diseno', :'diseno_id', true),
       set_config('prueba.sup', :'sup_id', true), set_config('prueba.sede', :'sede_id', true),
       set_config('prueba.cliente', (select id::text from public.clientes where numero_documento = '20990000581'), true),
       set_config('prueba.carroceria', (select id::text from public.tipos_carroceria where activo order by orden_secuencia, id limit 1), true),
       set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date)::text, true);

create function pg_temp.id(p_clave text) returns uuid language sql as $$
  select current_setting('prueba.' || p_clave)::uuid;
$$;
create function pg_temp.txt(p_clave text) returns text language sql as $$
  select current_setting('prueba.' || p_clave);
$$;
create function pg_temp.dia(p_dias_atras integer) returns date language sql as $$
  select current_setting('prueba.hoy')::date - p_dias_atras;
$$;
create function pg_temp.como(p_clave text) returns void language sql as $$
  select test.como_usuario(current_setting('prueba.' || p_clave)::uuid);
$$;
-- El cierre de la transacción: atiende lo diferido, como el commit, y lo deja
-- diferido otra vez para el paso siguiente.
create function pg_temp.cierre() returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
end $$;
create function pg_temp.ot(p_clave text) returns public.ordenes_trabajo language sql as $$
  select t from public.ordenes_trabajo t where t.id = current_setting('prueba.' || p_clave)::uuid;
$$;
-- El último evento del historial de una OT cuya descripción empieza así.
create function pg_temp.eventos(p_clave text, p_empieza text) returns bigint language sql as $$
  select count(*) from public.ot_bitacora b
   where b.orden_id = current_setting('prueba.' || p_clave)::uuid and b.descripcion like p_empieza || '%';
$$;
create function pg_temp.subir(p_ot text) returns text language plpgsql as $$
declare v_ruta text := 'ot/' || p_ot || '/' || gen_random_uuid()::text || '.pdf';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('adjuntos-ot', v_ruta, current_setting('prueba.oficina'), '{"mimetype": "application/pdf", "size": 2048}');
  return v_ruta;
end $$;

-- Ventas sube la cotización, Gerencia la aprueba y Administración emite la OT
-- con el código de su unidad: la OT de una cotización, como las de la empresa.
create function pg_temp.emitir(p_clave text, p_codigo text) returns void language plpgsql as $$
declare
  v_cot  uuid := gen_random_uuid();
  v_ot   uuid := gen_random_uuid();
  v_num  text;
  v_ruta text;
begin
  perform pg_temp.como('ventas');
  set local role authenticated;
  insert into public.cotizaciones_pdf (id, numero, cliente_id, tipo_carroceria_id, nombre_archivo, ruta_storage,
                                       mime_type, tamano_bytes, registrado_por, monto_venta, moneda, cantidad_unidades)
  values (v_cot, 'QA-581-' || p_clave, pg_temp.id('cliente'), pg_temp.id('carroceria'),
          'cot.pdf', 'cot/' || v_cot || '/cot.pdf', 'application/pdf', 120, pg_temp.id('ventas'), 9000, 'PEN', 1);
  reset role;
  perform pg_temp.como('gerente');
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id = v_cot;
  reset role;
  perform pg_temp.como('oficina');
  set local role authenticated;
  v_num := public.numero_de_la_proxima_ot();
  v_ruta := pg_temp.subir(v_ot::text);
  perform public.crear_ot_de_cotizacion_en_el_sistema(v_cot, v_ot, v_num, p_codigo, 'SEMIRREMOLQUE', null, v_ruta,
    'MW-OT-' || v_num || '.pdf', 2048, 'Volvo', 'FMX', null, null,
    '[{"seccion":"DATOS GENERALES","etiqueta":"Marca","detalle":"METAL WORK"}]'::jsonb,
    '[{"descripcion":"Porta llantas","cantidad":"1","unidad":"unid","incluye":true}]'::jsonb);
  perform pg_temp.cierre();
  reset role;
  perform set_config('prueba.' || p_clave, v_ot::text, true);
  perform set_config('prueba.num_' || p_clave, v_num, true);
  perform set_config('prueba.cod_' || p_clave, public.normalizar_codigo_interno(p_codigo), true);
end $$;

select pg_temp.emitir('ot_a', 'QA581A SR/1');
select pg_temp.emitir('ot_b', 'QA581B SR/2');
select pg_temp.emitir('ot_c', 'QA581C SR/3');
select pg_temp.emitir('ot_m', 'QA581M SR/4');
select pg_temp.emitir('ot_f', 'QA581F SR/5');
select pg_temp.emitir('ot_g', 'QA581G SR/6');
select pg_temp.emitir('ot_j', 'QA581J SR/7');

-- RR. HH. registra a Juan, de Maestranza: el reporte diario lleva gente de taller.
select id as mtz_id from public.areas where codigo = 'MTZ' \gset
select pg_temp.como('rrhh');
set local role authenticated;
select public.rrhh_guardar_trabajador(gen_random_uuid(), 'Juan', 'Habilitador 581', '70000581', 'Habilitador',
  :'mtz_id', '08:00', '18:00', 'Banco de Pruebas', 'AHORROS', '191-0000000-0-81', null) as juan_id \gset
reset role;
select set_config('prueba.juan', :'juan_id', true);

-- El reporte diario de Supervisión: un trabajo con su avance y una persona.
-- `p_trabajo` lleva «descripcion» (trabajo nuevo) o «actividad_id» (uno que ya está).
create function pg_temp.reportar(p_clave text, p_codigo text, p_dias_atras integer, p_trabajo jsonb) returns void language plpgsql as $$
begin
  perform set_config('prueba.' || p_clave, gen_random_uuid()::text, true);
  perform public.registrar_reporte_diario(current_setting('prueba.' || p_clave)::uuid, pg_temp.dia(p_dias_atras), p_codigo,
    'Avance del día', 'Trabajo del día en la unidad.',
    jsonb_build_array(p_trabajo || jsonb_build_object('personal',
      jsonb_build_array(jsonb_build_object('trabajador_id', current_setting('prueba.juan'), 'horas', 1)))), null, null);
end $$;
create function pg_temp.actividad(p_codigo text, p_descripcion text) returns text language sql as $$
  select a.id::text from public.codigo_actividades a
   where public.normalizar_codigo_interno(a.codigo_interno) = public.normalizar_codigo_interno(p_codigo)
     and lower(a.descripcion) = lower(p_descripcion);
$$;

-- Administración da por terminada la OT de un código sin etapas, y lo deshace.
create function pg_temp.la_termina_administracion(p_clave text, p_nota text) returns void language plpgsql as $$
begin
  perform pg_temp.como('oficina');
  set local role authenticated;
  perform public.dar_por_terminada_la_ot(pg_temp.id(p_clave), p_nota);
  perform pg_temp.cierre();
  reset role;
end $$;
-- Recursos Humanos le da a Maestranza la única etapa de la unidad y marca que no
-- lleva las otras dos áreas.
create function pg_temp.solo_maestranza(p_clave text, p_codigo text) returns void language plpgsql as $$
begin
  perform pg_temp.como('rrhh');
  set local role authenticated;
  perform set_config('prueba.' || p_clave,
    public.guardar_etapa_codigo(null, p_codigo, 'Habilitado', (select a.id from public.areas a where a.codigo = 'MTZ'),
                                pg_temp.dia(4), pg_temp.dia(-5))::text, true);
  perform public.marcar_area_que_no_lleva(p_codigo, a.id, 'Check 581: la unidad es solo de Maestranza')
    from public.areas a where a.codigo in ('PRD', 'ACB');
  perform pg_temp.cierre();
  reset role;
end $$;
-- Supervisión da por terminada la etapa de Maestranza.
create function pg_temp.cierra_maestranza(p_clave text, p_dias_atras integer) returns void language plpgsql as $$
begin
  perform pg_temp.como('sup');
  set local role authenticated;
  perform public.marcar_etapa_codigo(pg_temp.id(p_clave), 'FIN', pg_temp.dia(p_dias_atras), null);
  perform pg_temp.cierre();
  reset role;
end $$;

-- ============================================================ 0. Lo que quedó al aplicar
select test.afirmar(
  (select bool_and(modo = 'SE_QUITA' and gobernada) and count(*) = 3 from public.reglas_entre_areas
    where codigo in ('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD')),
  'las reglas 7, 8 y 33 quedan quitadas y gobiernan su candado');
select test.afirmar(
  (select count(*) = 3 and bool_and(c.cambiado_por is null and c.modo_antes = 'FRENA' and c.modo_despues = 'SE_QUITA') from public.reglas_entre_areas_cambios c
    where c.regla_codigo in ('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD')),
  'cada una con su fila en el historial, como entrega del sistema');
select test.afirmar(
  (select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
    where rp.permiso_codigo = 'ordenes.entregar') = array['ADMINISTRACION', 'JEFE_TALLER'],
  'el acta la registran Administración y la jefatura de taller');
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun is null and estado_segun_detalle is null and estado_desde is not null
          and plan_etapas_manual and cotizacion_pdf_id is not null from pg_temp.ot('ot_a')),
  'la OT recién emitida está aprobada desde que nació, sin etapas, y todavía nadie puso su estado');
select test.afirmar(
  public.ot_como_se_lleva('MANTENIMIENTO', null, null) = 'POR_SU_OT'
  and public.ot_como_se_lleva('GARANTIA', gen_random_uuid(), 'QA581A SR/1') = 'POR_SU_OT'
  and public.ot_como_se_lleva('FABRICACION', gen_random_uuid(), 'QA581A SR/1') = 'POR_CODIGO'
  and public.ot_como_se_lleva('FABRICACION', gen_random_uuid(), 'PLANTA') = 'POR_ETAPAS'
  and public.ot_como_se_lleva('FABRICACION', gen_random_uuid(), null) = 'POR_ETAPAS'
  and public.ot_como_se_lleva('FABRICACION', null, 'QA581A SR/1') = 'POR_ETAPAS'
  and (select clase = 'POR_CODIGO' and codigo = pg_temp.txt('cod_ot_a') from public.ot_lo_registrado(pg_temp.id('ot_a'))),
  'cómo se lleva una OT: la garantía y el mantenimiento, por su número; la de cotización con código, por su código; las demás, por sus etapas');

-- ============================================================ 1. El taller reporta y la OT avanza
select pg_temp.como('sup');
set local role authenticated;
select test.afirmar(not public.tiene_permiso('ordenes.cambiar_estado') and public.tiene_permiso('reporte_diario.registrar'),
  'Supervisión reporta y no tiene el permiso de cambiar el estado de la OT');
select pg_temp.reportar('r1', 'qa581a sr/1', 3, jsonb_build_object('descripcion', 'Armado de la tolva', 'avance', 60));
select test.afirmar((select estado = 'APROBADA' from public.ordenes_trabajo where id = pg_temp.id('ot_a')),
  'dentro de la transacción del reporte la OT todavía no se mueve');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
          and estado_segun_detalle = format('El taller registró su primer reporte diario del código %s el %s.',
                                            pg_temp.txt('cod_ot_a'), to_char(pg_temp.dia(3), 'DD/MM/YYYY'))
          and estado_desde is not null
          and (fecha_inicio_real at time zone 'America/Lima')::date = pg_temp.dia(3)
          and fecha_fin_real is null
     from pg_temp.ot('ot_a')),
  'al cerrar, el primer reporte del taller pasa la OT a «En proceso», con su porqué y la fecha del reporte');
select test.afirmar(pg_temp.eventos('ot_a', 'Estado de la OT: APROBADA → EN_PROCESO') = 1
  and (select count(*) = 1 and bool_and(b.datos ->> 'automatico' = 'true' and b.datos ->> 'segun' = 'PRIMER_REGISTRO'
                                        and b.usuario_id = pg_temp.id('sup') and b.tipo_evento = 'CAMBIO_ESTADO')
         from public.ot_bitacora b where b.orden_id = pg_temp.id('ot_a')
          and b.descripcion like 'El estado salió de lo registrado. El taller registró su primer reporte diario%'),
  'el historial guarda el paso y, aparte, que salió de lo registrado');
select test.afirmar((select count(*) = 0 from public.ot_estados_por_revisar), 'la señal del cierre se va con él');

select pg_temp.como('oficina');
set local role authenticated;
select test.afirmar(public.la_ot_avanzo(pg_temp.id('ot_a')) = 'la OT ya está en proceso',
  'y la ficha ya no se corrige: la OT ya está en proceso');
reset role;

-- Su código no tiene etapas: con el 100 % de lo reportado sigue en proceso, y la
-- da por terminada Administración. Tesorería y quien entrega reciben su aviso.
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r2', 'QA581A SR/1', 2,
  jsonb_build_object('actividad_id', pg_temp.actividad('QA581A SR/1', 'Armado de la tolva'), 'avance', 100));
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO' and fecha_fin_real is null from pg_temp.ot('ot_a'))
  and (select avance = 100 and not termino from public.ot_lo_registrado(pg_temp.id('ot_a'))),
  'el 100 % de lo reportado, sin etapas, no pasa la OT a «Terminada»');
select pg_temp.la_termina_administracion('ot_a', null);
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO'
          and estado_segun_detalle = format('El código %s no tiene etapas: Administración dio por terminada la OT el %s.',
                                            pg_temp.txt('cod_ot_a'), to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
          and (fecha_fin_real at time zone 'America/Lima')::date = pg_temp.dia(0)
          and (fecha_inicio_real at time zone 'America/Lima')::date = pg_temp.dia(3)
     from pg_temp.ot('ot_a')),
  'Administración la da por terminada y la OT pasa a «Terminada»');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('tes') and n.origen_id = pg_temp.id('ot_a')
           and n.titulo = 'Orden ' || pg_temp.txt('num_ot_a') || ' terminada: falta liberar la salida')
  and not exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('oficina') and n.origen_id = pg_temp.id('ot_a')
                   and n.titulo = 'Orden ' || pg_temp.txt('num_ot_a') || ' terminada'),
  'Tesorería recibe el aviso de siempre, sin que nadie cambie el estado a mano; a quien la dio por terminada no se le repite');

-- ============================================================ 2. Y de vuelta, si el registro se anula
select pg_temp.como('oficina');
set local role authenticated;
select public.deshacer_el_termino_de_la_ot(pg_temp.id('ot_a'), 'Check 581: se marcó la unidad equivocada');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'AVANCE_INCOMPLETO'
          and estado_segun_detalle = 'Administración deshizo el término que le había dado a la OT: Check 581: se marcó la unidad equivocada.'
          and fecha_fin_real is null and fecha_inicio_real is not null
     from pg_temp.ot('ot_a')),
  'deshecho el término, la OT vuelve a «En proceso» y dice por qué');
select pg_temp.como('sup');
set local role authenticated;
select public.anular_reporte_diario(pg_temp.id('r2'), 'Check 581: se reportó en la unidad equivocada');
select pg_temp.cierre();
select test.afirmar((select estado = 'EN_PROCESO' from public.ordenes_trabajo where id = pg_temp.id('ot_a')),
  'anulado uno de sus reportes, sigue en proceso por el otro');
select public.anular_reporte_diario(pg_temp.id('r1'), 'Check 581: tampoco era de esta unidad');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun = 'SIN_REGISTROS'
          and estado_segun_detalle = 'Ya no hay registros del taller: se anuló el que la había iniciado.'
          and fecha_inicio_real is null and fecha_fin_real is null
     from pg_temp.ot('ot_a')),
  'sin ningún registro del taller, vuelve a «Aprobada»');

-- Vuelve a empezar y a terminar, cada paso con su fila.
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r3', 'QA581A SR/1', 1,
  jsonb_build_object('actividad_id', pg_temp.actividad('QA581A SR/1', 'Armado de la tolva'), 'avance', 100));
select pg_temp.cierre();
reset role;
select pg_temp.la_termina_administracion('ot_a', null);
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO'
          and (fecha_inicio_real at time zone 'America/Lima')::date = pg_temp.dia(1) from pg_temp.ot('ot_a'))
  and pg_temp.eventos('ot_a', 'Estado de la OT: APROBADA → EN_PROCESO') = 2
  and pg_temp.eventos('ot_a', 'Estado de la OT: EN_PROCESO → TERMINADA') = 2
  and pg_temp.eventos('ot_a', 'El estado salió de lo registrado.') = 6,
  'un reporte nuevo la inicia otra vez y Administración la termina, paso por paso');

-- ============================================================ 3. El acta la registra Administración
create function pg_temp.acta_sql(p_clave text) returns text language sql as $$
  select format($q$insert into public.ot_entregas (orden_id, recibe_nombre, recibe_documento, recibe_cargo, garantia_meses, conforme)
                   values (%L, 'Carlos Recibe', '40000581', 'Jefe de flota', 12, true)$q$, current_setting('prueba.' || p_clave));
$$;
create function pg_temp.acta(p_clave text) returns void language plpgsql as $$
begin
  execute pg_temp.acta_sql(p_clave);
end $$;
create function pg_temp.liberar(p_clave text) returns void language sql as $$
  insert into public.liberaciones_tesoreria (orden_id, observacion)
  values (current_setting('prueba.' || p_clave)::uuid, 'El cliente está al día (check 581)');
$$;
-- Quiénes tienen el permiso del acta.
create function pg_temp.entregan() returns text[] language sql as $$
  select array_agg(r.codigo order by r.codigo) from public.roles_permisos rp join public.roles r on r.id = rp.rol_id
   where rp.permiso_codigo = 'ordenes.entregar';
$$;

select pg_temp.como('oficina');
set local role authenticated;
select test.afirmar(public.tiene_permiso('ordenes.entregar') and not public.tiene_permiso('ordenes.cambiar_estado'),
  'Administración registra el acta y no tiene el permiso de cambiar el estado de la OT');
select test.debe_fallar(pg_temp.acta_sql('ot_a'),
  'sin la liberación de Tesorería el acta no entra: ese candado sigue', 'tesorería todavía no confirma');
reset role;

select pg_temp.como('tes');
set local role authenticated;
select pg_temp.liberar('ot_a');
reset role;

select pg_temp.como('ventas');
set local role authenticated;
select test.debe_fallar(pg_temp.acta_sql('ot_a'), 'Ventas no registra el acta', 'row-level security');
reset role;

select pg_temp.como('oficina');
set local role authenticated;
select pg_temp.acta('ot_a');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select t.estado = 'ENTREGADA' and t.estado_segun = 'ACTA'
          and t.estado_segun_detalle = format('Acta de conformidad %s del %s.', e.numero, to_char(e.fecha_entrega, 'DD/MM/YYYY'))
     from public.ordenes_trabajo t join public.ot_entregas e on e.orden_id = t.id where t.id = pg_temp.id('ot_a')),
  'con el acta de Administración la OT queda entregada, y dice con qué acta');
select test.afirmar(pg_temp.eventos('ot_a', 'Estado de la OT: TERMINADA → ENTREGADA') = 1
  and pg_temp.eventos('ot_a', 'El estado salió de lo registrado.') = 6,
  'ese paso lo deja el acta en el historial, como siempre');

-- 3.1 El acta es un documento numerado: registrada, la sesión no la reescribe
-- ni la pasa a otra orden, y al registrarla escribe solo lo del formulario. Con
-- Administración, que es quien hoy tiene el permiso, y con el administrador.
select test.afirmar(
  (select e.numero <> '' and e.creado_por = pg_temp.id('oficina')
          and e.salida_confirmada_por is null and e.salida_confirmada_en is null
     from public.ot_entregas e where e.orden_id = pg_temp.id('ot_a')),
  'el acta de Administración sale con el número de su serie y a su nombre');
select test.afirmar(
  not has_any_column_privilege('authenticated', 'public.ot_entregas', 'update')
  and not has_table_privilege('authenticated', 'public.ot_entregas', 'insert')
  and not has_table_privilege('authenticated', 'public.ot_entregas', 'delete')
  and (select array_agg(a.attname::text order by a.attname::text collate "C")
         from pg_attribute a
        where a.attrelid = 'public.ot_entregas'::regclass and a.attnum > 0 and not a.attisdropped
          and has_column_privilege('authenticated', 'public.ot_entregas', a.attname, 'insert'))
      = array['conforme', 'garantia_meses', 'observaciones', 'orden_id', 'recibe_cargo', 'recibe_documento', 'recibe_nombre']
  and not exists (select 1 from pg_policies p
                   where p.schemaname = 'public' and p.tablename = 'ot_entregas' and p.cmd = 'UPDATE'),
  'la sesión no actualiza ni borra actas, y al registrar una escribe solo las siete columnas del formulario');
create function pg_temp.acta_cambia(p_set text) returns text language sql as $$
  select format('update public.ot_entregas set %s where orden_id = %L', p_set, current_setting('prueba.ot_a'));
$$;
create function pg_temp.acta_con(p_columnas text, p_valores text) returns text language sql as $$
  select format('insert into public.ot_entregas (orden_id, recibe_nombre, %s) values (%L, %L, %s)',
                p_columnas, current_setting('prueba.ot_a'), 'Nadie', p_valores);
$$;
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(pg_temp.acta_cambia($q$numero = 'ACTA-A-MANO'$q$),
  'Administración no le cambia el número a un acta registrada', 'permission denied');
select test.debe_fallar(pg_temp.acta_cambia($q$fecha_entrega = date '2020-01-01', garantia_meses = 120$q$),
  'ni la fecha ni la garantía', 'permission denied');
select test.debe_fallar(pg_temp.acta_cambia($q$recibe_nombre = 'Otra persona', conforme = false$q$),
  'ni quién recibió ni si recibió conforme', 'permission denied');
select test.debe_fallar(pg_temp.acta_cambia('orden_id = gen_random_uuid()'),
  'ni la pasa a otra orden', 'permission denied');
select test.debe_fallar(pg_temp.acta_cambia('salida_confirmada_por = null, salida_confirmada_en = null'),
  'ni le toca el aviso a portería', 'permission denied');
select test.debe_fallar(pg_temp.acta_con('numero', $q$'ACTA-INVENTADA'$q$),
  'no registra un acta con el número escrito a mano', 'permission denied');
select test.debe_fallar(pg_temp.acta_con('fecha_entrega', $q$date '2020-01-01'$q$),
  'ni con la fecha escrita a mano', 'permission denied');
select test.debe_fallar(pg_temp.acta_con('creado_por', quote_literal(pg_temp.txt('ventas'))),
  'ni a nombre de otra persona', 'permission denied');
select test.debe_fallar(pg_temp.acta_con('salida_confirmada_por, salida_confirmada_en', quote_literal(pg_temp.txt('ventas')) || ', now()'),
  'ni con el aviso a portería ya dado', 'permission denied');
reset role;
select pg_temp.como('admin');
set local role authenticated;
select test.debe_fallar(pg_temp.acta_cambia($q$numero = 'ACTA-A-MANO'$q$),
  'tampoco el administrador del sistema reescribe un acta', 'permission denied');
reset role;
-- Lo único que se le escribe después, el aviso a portería, sale por su función.
select pg_temp.como('oficina');
set local role authenticated;
select public.confirmar_salida_porteria((select e.id from public.ot_entregas e where e.orden_id = pg_temp.id('ot_a')));
reset role;
select test.afirmar(
  (select e.salida_confirmada_por = pg_temp.id('oficina') and e.salida_confirmada_en is not null
     from public.ot_entregas e where e.orden_id = pg_temp.id('ot_a')),
  'el aviso a portería sigue saliendo por su función, sellado con quién y cuándo');

select pg_temp.como('sup');
set local role authenticated;
select public.anular_reporte_diario(pg_temp.id('r3'), 'Check 581: se anula con la OT ya entregada');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'ACTA' from pg_temp.ot('ot_a')),
  'entregada con su acta, la OT ya no se mueve aunque se anule un reporte');

-- ============================================================ 4. Con la regla de vuelta en «Frena», su candado queda como antes
-- Las reglas las cambia el administrador del sistema, con su motivo.
create function pg_temp.regla(p_codigo text, p_modo text, p_motivo text) returns void language plpgsql as $$
begin
  perform pg_temp.como('admin');
  set local role authenticated;
  perform public.cambiar_regla_entre_areas(p_codigo, p_modo, null, p_motivo);
  reset role;
end $$;

-- 4.1 La regla 7: el estado lo cambia quien tiene el permiso. Estas dos unidades
-- son solo de Maestranza: terminan cuando Supervisión cierra su etapa.
select pg_temp.solo_maestranza('etapa_b', 'QA581B SR/2');
select pg_temp.solo_maestranza('etapa_c', 'QA581C SR/3');
select pg_temp.regla('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'FRENA', 'Check 581: el estado lo vuelve a cambiar quien tiene el permiso.');
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r4', 'QA581B SR/2', 2, jsonb_build_object('descripcion', 'Armado del furgón', 'avance', 100));
select pg_temp.reportar('r5', 'QA581C SR/3', 2, jsonb_build_object('descripcion', 'Armado de la plataforma', 'avance', 60));
select pg_temp.cierre();
reset role;
select pg_temp.cierra_maestranza('etapa_b', 2);
select test.afirmar(
  (select bool_and(estado = 'APROBADA' and estado_segun is null) and count(*) = 2 from public.ordenes_trabajo
    where id in (pg_temp.id('ot_b'), pg_temp.id('ot_c'))),
  'con la regla 7 en «Frena» el reporte entra y la OT no se mueve sola');

-- Con la 33 quitada, el acta de Administración no espera a quien cambia el
-- estado: pone al día la OT que el taller terminó. La que va a medias, no.
select pg_temp.como('tes');
set local role authenticated;
select pg_temp.liberar('ot_b');
select pg_temp.liberar('ot_c');
reset role;
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(pg_temp.acta_sql('ot_c'), 'el acta de una unidad que va en 60 % no entra', 'todavía no se puede entregar');
select test.afirmar((select estado = 'APROBADA' and estado_segun is null from public.ordenes_trabajo where id = pg_temp.id('ot_c')),
  'y esa OT queda como estaba');
select pg_temp.acta('ot_b');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'ENTREGADA' and estado_segun = 'ACTA' and fecha_inicio_real is not null and fecha_fin_real is not null
     from pg_temp.ot('ot_b'))
  and pg_temp.eventos('ot_b', 'Estado de la OT: APROBADA → EN_PROCESO') = 1
  and pg_temp.eventos('ot_b', 'Estado de la OT: EN_PROCESO → TERMINADA') = 1
  and pg_temp.eventos('ot_b', 'Estado de la OT: TERMINADA → ENTREGADA') = 1
  and pg_temp.eventos('ot_b', 'El estado salió de lo registrado.') = 1,
  'el acta (regla 33) pone al día la OT que el taller terminó y la entrega, paso por paso');

-- Al quitarla otra vez, la revisión recoge en el acto lo que quedó atrás.
select pg_temp.regla('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'SE_QUITA', 'Check 581: el estado vuelve a salir de lo registrado.');
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO' from pg_temp.ot('ot_c')),
  'al quitar la regla 7 otra vez, la OT que había quedado atrás se pone al día en el acto');
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r6', 'QA581C SR/3', 1,
  jsonb_build_object('actividad_id', pg_temp.actividad('QA581C SR/3', 'Armado de la plataforma'), 'avance', 100));
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'EN_PROCESO' from pg_temp.ot('ot_c')),
  'con su etapa abierta, el reporte al 100 % todavía no la termina');
select pg_temp.cierra_maestranza('etapa_c', 1);
select test.afirmar((select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO' from pg_temp.ot('ot_c')),
  'y al cerrar Maestranza su etapa, termina');
select test.afirmar(
  exists (select 1 from public.notificaciones n where n.usuario_id = pg_temp.id('oficina') and n.origen_id = pg_temp.id('ot_c')
              and n.titulo = 'Orden ' || pg_temp.txt('num_ot_c') || ' terminada'),
  'y Administración recibe el aviso de siempre');

-- 4.2 La regla 33: el acta, de quien tiene el permiso.
select pg_temp.regla('PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD', 'FRENA', 'Check 581: el acta vuelve a quien tiene el permiso.');
select test.afirmar(pg_temp.entregan() = array['JEFE_TALLER'],
  'con la regla 33 en «Frena», Administración deja de tener el permiso del acta');
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(pg_temp.acta_sql('ot_c'), 'y su acta ya no entra', 'row-level security');
reset role;
select pg_temp.regla('PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD', 'SE_QUITA', 'Check 581: el acta vuelve a registrarla Administración.');
select test.afirmar(pg_temp.entregan() = array['ADMINISTRACION', 'JEFE_TALLER'], 'al quitarla, lo recupera');

-- 4.3 La regla 8: iniciar pide etapas y fechas.
select pg_temp.regla('ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'FRENA', 'Check 581: iniciar vuelve a pedir etapas y fechas.');
-- A mano solo la cambia hoy el administrador: las jefaturas de taller no tienen cuenta.
select pg_temp.como('admin');
set local role authenticated;
select test.debe_fallar(format($q$update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = %L$q$, pg_temp.txt('ot_f')),
  'con la regla 8 en «Frena», iniciar a mano vuelve a pedir las etapas de Diseño', 'Diseño debe definir las etapas');
reset role;
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r7', 'QA581F SR/5', 1, jsonb_build_object('descripcion', 'Armado del chasis', 'avance', 30));
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_f')),
  'el reporte del taller entra igual, sin error, y la OT espera aprobada');
select pg_temp.regla('ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'SE_QUITA', 'Check 581: iniciar ya no pide etapas ni fechas.');
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO' from pg_temp.ot('ot_f')),
  'al quitar la regla 8, la OT que esperaba pasa a «En proceso»');

-- ============================================================ 5. La salida del vehículo entrega la OT
select set_config('prueba.todo_ingreso', (select jsonb_object_agg(codigo, jsonb_build_object('ingreso', 'CONFORME'))::text
                                            from public.control_vehicular_items), true),
       set_config('prueba.todo_salida', (select jsonb_object_agg(codigo, jsonb_build_object('salida', 'CONFORME'))::text
                                           from public.control_vehicular_items), true);
-- La foto ya subida a Storage por Requerimientos, en la carpeta del registro.
create function pg_temp.foto(p_registro text, p_momento text) returns jsonb language plpgsql as $$
declare v_ruta text := current_setting('prueba.req') || '/' || current_setting('prueba.' || p_registro) || '/' || p_momento
                       || '/' || gen_random_uuid() || '.jpg';
begin
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fotos-vehiculos', v_ruta, current_setting('prueba.req'), '{"mimetype": "image/jpeg", "size": 150000}');
  return jsonb_build_array(v_ruta);
end $$;
-- Requerimientos, que lleva el registro de vehículos (`vehiculos.registrar`),
-- registra el ingreso por el código de la unidad.
create function pg_temp.entra_el_vehiculo(p_reg text, p_codigo text) returns void language plpgsql as $$
begin
  perform set_config('prueba.' || p_reg, gen_random_uuid()::text, true);
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_ingreso_vehiculo(pg_temp.id(p_reg), null, null, p_codigo, '', '', 'FABRICACION', null,
    'Llega para su carrocería', pg_temp.foto(p_reg, 'ingreso'));
  perform pg_temp.cierre();
  reset role;
end $$;
-- La salida de siempre: la ficha cerrada y firmada, el pedido a Tesorería, su
-- respuesta y la salida que marca Requerimientos.
create function pg_temp.sale_el_vehiculo(p_reg text) returns void language plpgsql as $$
declare
  v_pdf text := pg_temp.txt(p_reg) || '/' || gen_random_uuid() || '.pdf';
  v_rev uuid := gen_random_uuid();
begin
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.guardar_ficha_vehiculo(pg_temp.id(p_reg), 'CERRAR_INGRESO', jsonb_build_object(
    'marca', 'Volvo', 'conductor_ingreso', 'Juan Prueba', 'dni_ingreso', '00000000', 'fecha_ingreso', current_date,
    'combustible_ingreso', '1/2', 'items', pg_temp.txt('todo_ingreso')::jsonb));
  perform public.guardar_ficha_vehiculo(pg_temp.id(p_reg), 'CERRAR_SALIDA', jsonb_build_object(
    'conductor_salida', 'Ana Prueba', 'dni_salida', '11111111', 'fecha_salida', current_date, 'combustible_salida', '1/4',
    'items', pg_temp.txt('todo_salida')::jsonb));
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('fichas-vehiculos', v_pdf, pg_temp.txt('req'), '{"mimetype": "application/pdf", "size": 350000}');
  perform public.adjuntar_ficha_vehiculo_firmada(pg_temp.id(p_reg), v_pdf, 'ficha.pdf');
  perform public.solicitar_revision_salida(v_rev, pg_temp.id(p_reg), 'Revisar si el cliente pagó');
  reset role;
  perform pg_temp.como('tes');
  set local role authenticated;
  perform public.responder_revision_salida(v_rev, 'ATENDIDA', 'Está al día');
  reset role;
  perform pg_temp.como('req');
  set local role authenticated;
  perform public.registrar_salida_vehiculo(pg_temp.id(p_reg), null, 'Sale terminada', pg_temp.foto(p_reg, 'salida'));
  perform pg_temp.cierre();
  reset role;
end $$;

select pg_temp.entra_el_vehiculo('v_c', 'QA581C SR/3');
select test.afirmar((select orden_id = pg_temp.id('ot_c') from public.registro_vehiculos where id = pg_temp.id('v_c'))
  and (select estado = 'TERMINADA' from pg_temp.ot('ot_c')),
  'el ingreso por el código queda con su OT, y entrar no mueve nada');
select pg_temp.sale_el_vehiculo('v_c');
select test.afirmar(
  (select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO'
          and estado_segun_detalle = format('El vehículo salió de la planta el %s.', to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_c'))
  and not exists (select 1 from public.ot_entregas where orden_id = pg_temp.id('ot_c')),
  'la salida del vehículo, al registrarse, deja la OT entregada, sin esperar el acta');
-- Cuándo salió la unidad es un dato de la OT: lo lee quien la ve, aunque no vea
-- el registro de vehículos, y la pantalla no le dice «Pendiente» con la unidad
-- afuera. Tesorería ve la OT y no los vehículos; Requerimientos, al revés.
select pg_temp.como('tes');
set local role authenticated;
select test.afirmar(
  not exists (select 1 from public.registro_vehiculos where id = pg_temp.id('v_c'))
  and (select count(*) = 1 and bool_and((s.salida_en at time zone 'America/Lima')::date = pg_temp.dia(0))
         from public.ot_salida_del_vehiculo(pg_temp.id('ot_c')) s),
  'Tesorería no lee el registro de vehículos, y sí lee en la OT cuándo salió su unidad');
select test.afirmar(
  (select count(*) = 0 from public.ot_salida_del_vehiculo(pg_temp.id('ot_a')) s)
  and (select count(*) = 0 from public.ot_salida_del_vehiculo(null) s),
  'de la OT cuya unidad no salió, y sin OT, no devuelve nada');
select test.debe_fallar($q$select public.ot_cuando_salio_su_vehiculo(pg_temp.id('ot_c'))$q$,
  'la lectura interna de la salida no se llama por la API', 'permission denied');
reset role;
select pg_temp.como('req');
set local role authenticated;
select test.afirmar(
  exists (select 1 from public.registro_vehiculos where id = pg_temp.id('v_c') and salida_en is not null)
  and (select count(*) = 0 from public.ot_salida_del_vehiculo(pg_temp.id('ot_c')) s),
  'a quien no ve la OT no se la cuenta, aunque vea el registro del vehículo');
reset role;
select test.afirmar(
  (select count(*) = 1 and bool_and(b.usuario_id = pg_temp.id('req') and b.datos ->> 'segun' = 'SALIDA_DEL_VEHICULO')
     from public.ot_bitacora b
    where b.orden_id = pg_temp.id('ot_c') and b.descripcion like 'El estado salió de lo registrado. El vehículo salió de la planta el %'),
  'y el historial dice que salió de la salida del vehículo');
-- El aviso de ese paso pide el acta a quien la registra: no manda a facturar
-- lo que todavía no se puede facturar.
select test.afirmar(
  exists (select 1 from public.notificaciones n
           where n.usuario_id = pg_temp.id('oficina') and n.origen_id = pg_temp.id('ot_c')
             and n.titulo = 'Orden ' || (select numero from pg_temp.ot('ot_c')) || ' entregada: falta el acta'
             and n.cuerpo = 'La unidad ya salió de la planta. Registra su acta de conformidad: sin acta no se puede facturar.')
  and not exists (select 1 from public.notificaciones n
                   where n.origen_id = pg_temp.id('ot_c') and n.titulo like '%entregada: falta facturar'),
  'cuando la unidad sale sin acta, Administración recibe el aviso de registrar el acta, y nadie el de facturar');
select set_config('prueba.avisos_c',
  (select count(*)::text from public.notificaciones n where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_c')), true);

select pg_temp.como('req');
set local role authenticated;
select public.anular_registro_vehiculo(pg_temp.id('v_c'), 'Check 581: se marcó la salida del vehículo equivocado');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'SALIDA_ANULADA'
          and estado_segun_detalle = 'La salida del vehículo ya no figura: se anuló su registro, o el vehículo volvió a entrar.'
     from pg_temp.ot('ot_c')),
  'anulada esa salida, la OT vuelve a «Terminada»');
select pg_temp.como('tes');
set local role authenticated;
select test.afirmar((select count(*) = 0 from public.ot_salida_del_vehiculo(pg_temp.id('ot_c')) s),
  'y la OT deja de decir que su unidad salió');
reset role;
select test.afirmar(
  (select count(*)::text from public.notificaciones n where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_c'))
    = pg_temp.txt('avisos_c'),
  'y esa vuelta no avisa otra vez que el taller la dio por terminada');
select pg_temp.como('oficina');
set local role authenticated;
select pg_temp.acta('ot_c');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'ACTA' from pg_temp.ot('ot_c')),
  'y después se entrega con su acta');

-- El acta que llega cuando la unidad ya salió: la OT queda entregada por el acta.
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r8', 'QA581F SR/5', 0,
  jsonb_build_object('actividad_id', pg_temp.actividad('QA581F SR/5', 'Armado del chasis'), 'avance', 100));
select pg_temp.cierre();
reset role;
select pg_temp.entra_el_vehiculo('v_f', 'QA581F SR/5');
select pg_temp.sale_el_vehiculo('v_f');
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO' from pg_temp.ot('ot_f')),
  'otra unidad sale de la planta y su OT queda entregada');
select test.afirmar(
  exists (select 1 from public.notificaciones n
           where n.usuario_id = pg_temp.id('oficina') and n.origen_id = pg_temp.id('ot_f')
             and n.titulo like '%entregada: falta el acta'
             and n.cuerpo like '%Tesorería todavía no libera la salida%'),
  'si salió sin la liberación de Tesorería, el aviso del acta lo dice');
-- Sin acta no se factura: lo que el acta frenaba pasó de la entrega a la factura.
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(format($q$update public.ordenes_trabajo set estado = 'FACTURADA' where id = %L$q$, pg_temp.txt('ot_f')),
  'la OT que entregó la salida del vehículo no se marca facturada mientras no tenga su acta', 'todavía no tiene acta de conformidad');
reset role;
-- La unidad salió hace tres días (armazón sin disparadores: en esta prueba el
-- ingreso es de hoy, y una salida no se registra con fecha anterior a su ingreso).
set session_replication_role = replica;
update public.registro_vehiculos set ingreso_en = ingreso_en - interval '4 days', salida_en = salida_en - interval '3 days'
 where id = pg_temp.id('v_f');
set session_replication_role = origin;
select pg_temp.como('tes');
set local role authenticated;
select pg_temp.liberar('ot_f');
reset role;
select pg_temp.como('oficina');
set local role authenticated;
select pg_temp.acta('ot_f');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select t.estado = 'ENTREGADA' and t.estado_segun = 'ACTA'
          and t.estado_segun_detalle = format('Acta de conformidad %s del %s.', e.numero, to_char(e.fecha_entrega, 'DD/MM/YYYY'))
     from public.ordenes_trabajo t join public.ot_entregas e on e.orden_id = t.id where t.id = pg_temp.id('ot_f'))
  and pg_temp.eventos('ot_f', 'Estado de la OT: TERMINADA → ENTREGADA') = 1,
  'el acta que llega después de la salida deja la OT entregada por el acta, sin otro cambio de estado');
select test.afirmar(
  (select e.fecha_entrega = pg_temp.dia(3) and e.garantia_vence = (pg_temp.dia(3) + make_interval(months => 12))::date
     from public.ot_entregas e where e.orden_id = pg_temp.id('ot_f')),
  'y esa acta lleva la fecha en que la unidad salió de la planta: la garantía corre desde ese día');
select pg_temp.como('tes');
set local role authenticated;
select test.afirmar(
  (select count(*) = 1 and bool_and((s.salida_en at time zone 'America/Lima')::date = pg_temp.dia(3))
     from public.ot_salida_del_vehiculo(pg_temp.id('ot_f')) s),
  'con el acta ya registrada, quien ve la OT sigue leyendo cuándo salió su unidad');
reset role;
select test.afirmar(
  exists (select 1 from public.notificaciones n
           where n.usuario_id = pg_temp.id('admin') and n.origen_id = pg_temp.id('ot_f')
             and n.titulo like '%entregada: falta facturar' and n.cuerpo like '%su acta de conformidad ya está registrada%')
  and not exists (select 1 from public.notificaciones n
                   where n.usuario_id = pg_temp.id('oficina') and n.origen_id = pg_temp.id('ot_f')
                     and n.titulo like '%entregada: falta facturar'),
  'con el acta registrada sale el aviso de facturar, y no a quien acaba de registrarla');
select pg_temp.como('req');
set local role authenticated;
select public.anular_registro_vehiculo(pg_temp.id('v_f'), 'Check 581: se anula la salida con el acta ya registrada');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'ENTREGADA' and estado_segun = 'ACTA' from pg_temp.ot('ot_f')),
  'y con su acta ya no vuelve aunque se anule la salida');
-- Con su acta sí se factura. Se deshace para que las secciones que siguen la
-- encuentren entregada.
savepoint antes_de_facturar;
select pg_temp.como('oficina');
set local role authenticated;
update public.ordenes_trabajo set estado = 'FACTURADA' where id = pg_temp.id('ot_f');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'FACTURADA' and estado_segun = 'A_MANO' from pg_temp.ot('ot_f')),
  'y con su acta, Administración la marca facturada');
rollback to savepoint antes_de_facturar;

-- ============================================================ 6. El mantenimiento va por su OT
-- Armazón: la OT de mantenimiento, sin unidad, como en el check 455.
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values ('9581-2026', pg_temp.id('cliente'), pg_temp.id('sede'), 'MANTENIMIENTO', 'NORMAL', 'Mantenimiento de prueba 581', 'APROBADA')
returning id as mant_id \gset
select set_config('prueba.ot_t', :'mant_id', true),
       set_config('prueba.cod_ot_t', public.normalizar_codigo_interno(public.codigo_de_la_ot('9581-2026')), true);

-- Su vehículo entra con la OT, no con el código de una unidad.
select set_config('prueba.v_t', gen_random_uuid()::text, true);
select pg_temp.como('req');
set local role authenticated;
select public.registrar_ingreso_vehiculo(pg_temp.id('v_t'), 'QAT 581', null, null, 'Camión', '', 'MANTENIMIENTO', null,
  'Viene por frenos', pg_temp.foto('v_t', 'ingreso'), pg_temp.id('ot_t'));
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select orden_id = pg_temp.id('ot_t') from public.registro_vehiculos where id = pg_temp.id('v_t'))
  and (select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_t')),
  'el vehículo del mantenimiento entra con su OT, y entrar no la inicia');

select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r9', 'OT 9581-2026', 1, jsonb_build_object('descripcion', 'Cambio de frenos', 'avance', 100));
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
          and estado_segun_detalle = format('El taller registró su primer reporte diario del código %s el %s.',
                                            pg_temp.txt('cod_ot_t'), to_char(pg_temp.dia(1), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_t')),
  'el reporte con el código de la OT inicia el mantenimiento y, aunque vaya al 100 %, no lo termina');
select pg_temp.como('oficina');
set local role authenticated;
select public.dar_por_terminada_la_garantia(pg_temp.id('ot_t'), 'Frenos cambiados');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO'
          and estado_segun_detalle = format('Administración dio por terminado el mantenimiento el %s.', to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_t')),
  'lo termina Administración cuando da por terminado el trabajo');

-- 6.1 La garantía y el mantenimiento solo cambian de estado. Su vehículo sale
-- por su camino de siempre: el trabajo terminado y el visto de Tesorería en el
-- registro del vehículo. Su OT no le pide a Tesorería la liberación, ni a
-- Administración el acta ni la factura; a la de fabricación sí (secciones 1 y 5).
select test.afirmar(
  exists (select 1 from public.notificaciones n
           where n.usuario_id = pg_temp.id('req') and n.origen_id = pg_temp.id('v_t')
             and n.titulo = 'El mantenimiento de la OT 9581-2026 está terminado'),
  'al terminarlo se avisa a quien lleva el registro del vehículo, como siempre');
select test.afirmar(
  not exists (select 1 from public.notificaciones n
               where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_t')),
  'y la OT no le pide a Tesorería la liberación ni avisa que está lista para entregar');

-- Lo que sigue se deshace, para que las secciones de abajo encuentren el
-- mantenimiento terminado.
savepoint sale_el_mantenimiento;
select pg_temp.sale_el_vehiculo('v_t');
select test.afirmar(
  (select estado = 'ENTREGADA' and estado_segun = 'SALIDA_DEL_VEHICULO'
          and estado_segun_detalle = format('El vehículo salió de la planta el %s.', to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_t'))
  and not exists (select 1 from public.liberaciones_tesoreria where orden_id = pg_temp.id('ot_t'))
  and not exists (select 1 from public.ot_entregas where orden_id = pg_temp.id('ot_t')),
  'el vehículo del mantenimiento sale con el visto de Tesorería en su registro y la OT queda entregada, sin liberación de la OT ni acta');
select test.afirmar(
  not exists (select 1 from public.notificaciones n
               where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_t')),
  'y esa entrega no le pide a nadie el acta ni la factura');
-- El acta sigue ahí para el mantenimiento que la necesite, con la liberación
-- de Tesorería como toda acta, y tampoco manda a facturar.
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(pg_temp.acta_sql('ot_t'),
  'el acta del mantenimiento, si se quiere, pide la liberación de Tesorería como toda acta', 'tesorería todavía no confirma');
reset role;
select pg_temp.como('tes');
set local role authenticated;
select pg_temp.liberar('ot_t');
reset role;
select pg_temp.como('oficina');
set local role authenticated;
select pg_temp.acta('ot_t');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'ENTREGADA' and estado_segun = 'ACTA' from pg_temp.ot('ot_t'))
  and not exists (select 1 from public.notificaciones n
                   where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_t')),
  'con su acta queda entregada por el acta, y tampoco sale el aviso de facturar');

-- La garantía, igual: Administración la da por terminada y la OT queda
-- «Terminada» sin pedirle nada a Tesorería.
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
select '9582-2026', t.cliente_id, t.unidad_id, t.sede_id, 'GARANTIA', 'NORMAL', 'Garantía de prueba 581', 'APROBADA'
  from public.ordenes_trabajo t where t.id = pg_temp.id('ot_a')
returning id as gar_id \gset
select set_config('prueba.ot_w', :'gar_id', true);
select pg_temp.como('oficina');
set local role authenticated;
select public.dar_por_terminada_la_garantia(pg_temp.id('ot_w'), 'Soldadura repasada');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO'
          and estado_segun_detalle = format('Administración dio por terminada la garantía el %s.', to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_w'))
  and (select clase = 'POR_SU_OT' from public.ot_lo_registrado(pg_temp.id('ot_w')))
  and not exists (select 1 from public.notificaciones n
                   where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_w')),
  'la garantía que Administración da por terminada queda «Terminada», y tampoco pide la liberación ni avisa que está lista para entregar');

-- 6.2 Con la regla 7 otra vez en «Frena», vuelve lo de antes (decisión 6 del
-- plan): el estado de la garantía lo cambia una persona, y su OT terminada a
-- mano le pide a Tesorería la liberación, como todas.
select pg_temp.regla('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'FRENA', 'Check 581: la garantía vuelve al circuito de todas.');
select pg_temp.como('admin');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
select '9583-2026', t.cliente_id, t.unidad_id, t.sede_id, 'GARANTIA', 'NORMAL', 'Garantía de prueba 581, con la regla en «Frena»', 'APROBADA'
  from public.ordenes_trabajo t where t.id = pg_temp.id('ot_a')
returning id as gar_frena_id \gset
select set_config('prueba.ot_wf', :'gar_frena_id', true);
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_wf');
update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot_wf');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'A_MANO' from pg_temp.ot('ot_wf'))
  and exists (select 1 from public.notificaciones n
               where n.origen_tabla = 'ordenes_trabajo' and n.origen_id = pg_temp.id('ot_wf')
                 and n.titulo = 'Orden 9583-2026 terminada: falta liberar la salida'),
  'con la regla 7 en «Frena», la garantía terminada a mano le pide a Tesorería la liberación, como antes');
select pg_temp.regla('PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'SE_QUITA', 'Check 581: vuelve a quitarse.');
rollback to savepoint sale_el_mantenimiento;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO' from pg_temp.ot('ot_t'))
  and (select salida_en is null from public.registro_vehiculos where id = pg_temp.id('v_t')),
  'deshecho lo anterior, el mantenimiento sigue terminado y su vehículo en la planta');

-- ============================================================ 7. Lo que se pone a mano
-- A mano, hoy solo cambia el estado el administrador del sistema (las jefaturas
-- de taller ya no tienen cuenta); Administración pausa y reanuda.
create function pg_temp.intenta(p_sql text) returns text language plpgsql as $$
declare v integer;
begin
  execute p_sql;
  get diagnostics v = row_count;
  return case when v = 0 then 'CERO FILAS' else 'PASÓ' end;
exception when others then
  return 'ERROR: ' || sqlerrm;
end $$;
create function pg_temp.a_estado(p_clave text, p_estado text) returns text language sql as $$
  select format('update public.ordenes_trabajo set estado = %L where id = %L', p_estado, current_setting('prueba.' || p_clave));
$$;
-- Con la cuenta de ese puesto, la sentencia no cambia nada: da error o no ve la fila.
create function pg_temp.no_puede(p_quien text, p_sql text) returns boolean language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_quien);
  set local role authenticated;
  v := pg_temp.intenta(p_sql);
  reset role;
  return v <> 'PASÓ';
end $$;

-- 7.1 Quién no la inicia a mano.
select test.afirmar(
  pg_temp.no_puede('gerente', pg_temp.a_estado('ot_m', 'EN_PROCESO'))
  and pg_temp.no_puede('ventas', pg_temp.a_estado('ot_m', 'EN_PROCESO'))
  and pg_temp.no_puede('sup', pg_temp.a_estado('ot_m', 'EN_PROCESO'))
  and pg_temp.no_puede('oficina', pg_temp.a_estado('ot_m', 'EN_PROCESO'))
  and (select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_m')),
  'a mano no la inician Gerencia, Ventas, Supervisión ni Administración');

-- 7.2 Lo que el administrador pone a mano no se deshace solo.
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'A_MANO' and estado_segun_detalle is null and estado_desde is not null
     from pg_temp.ot('ot_m')),
  'la OT iniciada a mano, ya sin pedir etapas, queda anotada «a mano» y al cerrar no vuelve aunque no tenga registros');

-- 7.3 Administración pausa y reanuda, y eso no cambia de dónde salió el estado.
select pg_temp.como('oficina');
set local role authenticated;
update public.ordenes_trabajo set estado = 'PAUSADA', motivo_pausa = 'Falta material (check 581)' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
select test.afirmar((select estado = 'PAUSADA' and estado_segun = 'A_MANO' from public.ordenes_trabajo where id = pg_temp.id('ot_m')),
  'Administración la pausa, y la pausa no cambia de dónde salió su estado');
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'A_MANO' and motivo_pausa is null from pg_temp.ot('ot_m')),
  'y al reanudarla vuelve a ser la de antes');

-- 7.4 De dónde salió el estado no lo escribe nadie, y la marca del sistema no
-- vale en un cambio que llega directo.
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(format($q$update public.ordenes_trabajo set estado_segun = 'AVANCE_COMPLETO' where id = %L$q$, pg_temp.txt('ot_m')),
  'Administración, que edita la OT, no escribe de dónde salió su estado', 'lo anota el sistema');
select test.debe_fallar(format($q$update public.ordenes_trabajo set estado_desde = now() - interval '9 days' where id = %L$q$, pg_temp.txt('ot_m')),
  'ni desde cuándo', 'lo anota el sistema');
select set_config('metalwork.estado_por_lo_registrado', pg_temp.txt('ot_m'), true);
select test.debe_fallar(format($q$update public.ordenes_trabajo set estado = 'TERMINADA', estado_segun = 'AVANCE_COMPLETO' where id = %L$q$, pg_temp.txt('ot_m')),
  'la marca del sistema, puesta por una persona, no le abre el cambio de estado', 'ordenes.cambiar_estado');
reset role;
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'TERMINADA', estado_segun = 'AVANCE_COMPLETO', estado_segun_detalle = 'Inventado'
 where id = pg_temp.id('ot_m');
select set_config('metalwork.estado_por_lo_registrado', '', true);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'A_MANO' and estado_segun_detalle is null from pg_temp.ot('ot_m')),
  'y al administrador, que sí cambia el estado, esa marca no le deja escribir de dónde salió: queda «a mano», y no vuelve sola');

-- 7.5 La OT reabierta queda en manos de quien la reabrió.
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
reset role;
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r11', 'QA581M SR/4', 1, jsonb_build_object('descripcion', 'Retrabajo de la baranda', 'avance', 100));
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'REABIERTA' from pg_temp.ot('ot_m')),
  'la OT reabierta para retrabajo no se termina sola aunque el avance llegue al 100 %');
select pg_temp.como('oficina');
set local role authenticated;
update public.ordenes_trabajo set estado = 'PAUSADA', motivo_pausa = 'Espera al cliente (check 581)' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'REABIERTA' from pg_temp.ot('ot_m')),
  'ni después de pausarla y reanudarla');

-- 7.6 Los dos pasos de vuelta son solo del sistema.
select pg_temp.como('admin');
set local role authenticated;
select test.debe_fallar(pg_temp.a_estado('ot_m', 'APROBADA'),
  'de «En proceso» a «Aprobada» no la vuelve nadie a mano, tampoco el administrador', 'no vuelve de «En proceso» a «Aprobada» a mano');
select test.debe_fallar(pg_temp.a_estado('ot_b', 'TERMINADA'),
  'ni de «Entregada» a «Terminada»', 'no vuelve de «Entregada» a «Terminada» a mano');
-- 7.7 Quien la reabrió la da por terminada.
update public.ordenes_trabajo set estado = 'TERMINADA' where id = pg_temp.id('ot_m');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'TERMINADA' and estado_segun = 'A_MANO' from pg_temp.ot('ot_m')),
  'y quien la reabrió la da por terminada');

-- 7.8 La reabierta que va por su código no se queda sin salida. Una OT de
-- cotización puede tener, además de su código, etapas propias que Diseño le
-- puso y que nadie marca, porque el taller reporta por el código. La OT termina
-- por su código con esas etapas abiertas. Si después una
-- persona la reabre, el sistema ya no la toca, y la regla de siempre («termine
-- u omita todas las etapas») la dejaba sin poder cerrarse otra vez.
select pg_temp.emitir('ot_r', 'QA581R SR/10');
select set_config('prueba.etapa_r', gen_random_uuid()::text, true);
select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_etapas_libres(pg_temp.id('ot_r'), jsonb_build_array(
  jsonb_build_object('id', pg_temp.id('etapa_r'), 'nombre', 'Habilitado', 'area_id', :'mtz_id', 'peso_pct', 100)), null);
select pg_temp.cierre();
reset role;
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r13', 'QA581R SR/10', 2, jsonb_build_object('descripcion', 'Armado de la cisterna', 'avance', 60));
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO' from pg_temp.ot('ot_r'))
  and (select clase = 'POR_CODIGO' from public.ot_lo_registrado(pg_temp.id('ot_r')))
  and (select count(*) = 1 and bool_and(e.estado = 'PENDIENTE') from public.ot_etapas e where e.orden_id = pg_temp.id('ot_r')),
  'la OT de cotización con una etapa propia va por su código: el reporte la inicia y su etapa propia sigue pendiente');
-- La que nadie reabrió sigue con la regla de siempre.
select pg_temp.como('admin');
set local role authenticated;
select test.debe_fallar(pg_temp.a_estado('ot_r', 'TERMINADA'),
  'a mano, la que nadie reabrió no se da por terminada con etapas abiertas: la regla de siempre', 'tiene etapas sin terminar');
reset role;
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r14', 'QA581R SR/10', 1,
  jsonb_build_object('actividad_id', pg_temp.actividad('QA581R SR/10', 'Armado de la cisterna'), 'avance', 100));
select pg_temp.cierre();
reset role;
select pg_temp.la_termina_administracion('ot_r', null);
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO' from pg_temp.ot('ot_r'))
  and (select count(*) = 1 and bool_and(e.estado = 'PENDIENTE') from public.ot_etapas e where e.orden_id = pg_temp.id('ot_r')),
  'Administración la da por terminada, porque su código no tiene etapas, con su etapa propia todavía abierta');
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_r');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'REABIERTA' from pg_temp.ot('ot_r')),
  'una persona la reabre para retrabajo y queda en sus manos');
select pg_temp.como('admin');
set local role authenticated;
select test.afirmar(pg_temp.intenta(pg_temp.a_estado('ot_r', 'TERMINADA')) = 'PASÓ',
  'quien la reabrió la vuelve a dar por terminada aunque su etapa propia siga abierta: esa OT va por su código');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'A_MANO' from pg_temp.ot('ot_r'))
  and (select count(*) = 1 and bool_and(e.estado = 'PENDIENTE') from public.ot_etapas e where e.orden_id = pg_temp.id('ot_r')),
  'y queda «Terminada», a mano, sin que nadie haya tenido que inventarle un cierre a su etapa');

-- ============================================================ 8. El código que ya tuvo otra OT, y la revisión de cada hora
-- Armazón sin disparadores: dos reportes de días atrás que entraron por un
-- camino sin señal. El de la sexta unidad es de su trabajo de ahora. El código
-- de la séptima ya tuvo una OT, facturada hace tres meses, y el reporte es de
-- aquel trabajo.
set session_replication_role = replica;
insert into public.reportes_diarios (id, fecha, codigo_interno, asunto, descripcion, registrado_por, area_id, creado_en, actualizado_en)
values (gen_random_uuid(), pg_temp.dia(5), 'QA581G SR/6', 'Avance del día', 'Trabajo de hace cinco días.', pg_temp.id('sup'),
        (select id from public.areas where codigo = 'MTZ'), now() - interval '5 days', now() - interval '5 days'),
       (gen_random_uuid(), pg_temp.dia(80), 'QA581J SR/7', 'Avance del día', 'Del trabajo anterior de la unidad.', pg_temp.id('sup'),
        (select id from public.areas where codigo = 'MTZ'), now() - interval '80 days', now() - interval '80 days');
insert into public.ordenes_trabajo (numero, cliente_id, unidad_id, tipo_carroceria_id, sede_id, tipo_trabajo, prioridad, descripcion, estado,
                                    creado_en, actualizado_en)
select '8581-2026', t.cliente_id, t.unidad_id, t.tipo_carroceria_id, t.sede_id, 'FABRICACION', 'NORMAL',
       'El trabajo anterior de la unidad (check 581)', 'FACTURADA', now() - interval '90 days', now() - interval '90 days'
  from public.ordenes_trabajo t where t.id = pg_temp.id('ot_j');
set session_replication_role = origin;

-- La revisión de cada hora corre sin sesión.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);
select revisadas as barrido_revisadas, movidas as barrido_movidas, fallaron as barrido_fallaron from public.ot_poner_al_dia_todas() \gset
select test.afirmar(:barrido_fallaron = 0 and :barrido_movidas = 1 and :barrido_revisadas >= 2,
  'la revisión de cada hora corre sin sesión, no falla en ninguna OT y mueve solo la que quedó atrás');
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
          and estado_segun_detalle = format('El taller registró su primer reporte diario del código %s el %s.',
                                            pg_temp.txt('cod_ot_g'), to_char(pg_temp.dia(5), 'DD/MM/YYYY'))
          and (fecha_inicio_real at time zone 'America/Lima')::date = pg_temp.dia(5)
     from pg_temp.ot('ot_g'))
  and (select count(*) = 1 and bool_and(b.usuario_id is null) from public.ot_bitacora b
        where b.orden_id = pg_temp.id('ot_g') and b.descripcion like 'El estado salió de lo registrado.%'),
  'recoge el reporte que entró sin señal, con la fecha del reporte, y el historial lo deja sin nombre de persona');
select test.afirmar((select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_j')),
  'el reporte del trabajo anterior del código no inicia la OT nueva');
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'A_MANO' from pg_temp.ot('ot_m'))
  and (select estado = 'TERMINADA' and estado_segun = 'TRABAJO_TERMINADO' from pg_temp.ot('ot_t'))
  and (select bool_and(estado = 'ENTREGADA' and estado_segun = 'ACTA') and count(*) = 4 from public.ordenes_trabajo
        where id in (pg_temp.id('ot_a'), pg_temp.id('ot_b'), pg_temp.id('ot_c'), pg_temp.id('ot_f'))),
  'y las demás quedan como estaban');

select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r10', 'QA581J SR/7', 0, jsonb_build_object('descripcion', 'Armado de la baranda', 'avance', 40));
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
          and estado_segun_detalle = format('El taller registró su primer reporte diario del código %s el %s.',
                                            pg_temp.txt('cod_ot_j'), to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_j')),
  'el primer reporte de este trabajo sí la inicia, con su fecha y no la del trabajo anterior');

-- ============================================================ 9. Las etapas que marca cada área
-- Lo de todos los días: Recursos Humanos le da al área su etapa del código y
-- Supervisión marca cuándo empezó y cuándo terminó. Con eso solo, la OT se
-- inicia y se termina, si las otras dos áreas no van en la unidad.
select pg_temp.emitir('ot_e', 'QA581E SR/8');
select pg_temp.como('rrhh');
set local role authenticated;
select public.guardar_etapa_codigo(null, 'QA581E SR/8', 'Habilitado', :'mtz_id', pg_temp.dia(4), pg_temp.dia(-5)) as etapa_e \gset
select pg_temp.cierre();
reset role;
select set_config('prueba.etapa_e', :'etapa_e', true);
select pg_temp.como('rrhh');
set local role authenticated;
select public.marcar_area_que_no_lleva('QA581E SR/8', a.id, 'Check 581: la unidad es solo de Maestranza')
  from public.areas a where a.codigo in ('PRD', 'ACB');
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_e')),
  'la etapa que Recursos Humanos arma, todavía sin empezar, no inicia la OT');

select pg_temp.como('sup');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('etapa_e'), 'INICIO', pg_temp.dia(3), null);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
          and estado_segun_detalle = format('Empezó una etapa del código %s el %s.',
                                            pg_temp.txt('cod_ot_e'), to_char(pg_temp.dia(3), 'DD/MM/YYYY'))
          and (fecha_inicio_real at time zone 'America/Lima')::date = pg_temp.dia(3)
     from pg_temp.ot('ot_e')),
  'cuando Supervisión marca el inicio de su etapa, la OT pasa a «En proceso» con la fecha que marcó');

-- El reporte diario de antier deja la etapa en 90 %: todavía no termina.
select pg_temp.como('sup');
set local role authenticated;
select pg_temp.reportar('r12', 'QA581E SR/8', 2, jsonb_build_object('descripcion', 'Habilitado de planchas', 'avance', 90));
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO' and fecha_fin_real is null from pg_temp.ot('ot_e'))
  and (select avance = 90 and not termino from public.ot_lo_registrado(pg_temp.id('ot_e'))),
  'con la etapa abierta y su reporte diario en 90 %, sigue en proceso');

-- Ayer Supervisión dio la etapa por terminada: el día que vale es ese, no el
-- del último reporte diario.
select pg_temp.como('sup');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('etapa_e'), 'FIN', pg_temp.dia(1), null);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO'
          and estado_segun_detalle = format('El código %s completó su avance y sus áreas cerraron sus etapas el %s.',
                                            pg_temp.txt('cod_ot_e'), to_char(pg_temp.dia(1), 'DD/MM/YYYY'))
          and (fecha_fin_real at time zone 'America/Lima')::date = pg_temp.dia(1)
     from pg_temp.ot('ot_e')),
  'al marcar el fin de la etapa, la OT queda «Terminada» con el día en que se cerró la etapa, no el del último reporte diario');

select pg_temp.como('sup');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('etapa_e'), 'REABRIR', null, 'Check 581: faltó un cordón de soldadura');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'AVANCE_INCOMPLETO'
          and estado_segun_detalle = format('El avance del código %s ya no está completo: va en 90 %%.', pg_temp.txt('cod_ot_e'))
          and fecha_fin_real is null
     from pg_temp.ot('ot_e')),
  'si Supervisión reabre la etapa, la OT vuelve a «En proceso» y dice por qué');

select pg_temp.como('sup');
set local role authenticated;
select public.marcar_etapa_codigo(pg_temp.id('etapa_e'), 'FIN', pg_temp.dia(0), null);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO'
          and (fecha_fin_real at time zone 'America/Lima')::date = pg_temp.dia(0) from pg_temp.ot('ot_e')),
  'y cerrada otra vez, vuelve a «Terminada» con la fecha nueva');

-- ============================================================ 10. Los otros registros que la inician
-- El visto bueno de un accesorio de la ficha (lo da quien completa la ficha de
-- taller) y el primer paso de la verificación (Supervisión) también son
-- registros del trabajo: cada uno inicia la OT y, si se quita, la OT vuelve.
select pg_temp.emitir('ot_h', 'QA581H SR/9');
select pg_temp.como('oficina');
set local role authenticated;
update public.ot_accesorios set verificado = true, verificado_en = now(), verificado_por = pg_temp.id('oficina')
 where orden_id = pg_temp.id('ot_h');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select count(*) = 1 from public.ot_accesorios where orden_id = pg_temp.id('ot_h') and verificado)
  and (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
              and estado_segun_detalle = format('Se dio el primer visto bueno a un accesorio de la ficha el %s.',
                                                to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
         from pg_temp.ot('ot_h')),
  'el visto bueno de un accesorio de la ficha inicia la OT');

select pg_temp.como('oficina');
set local role authenticated;
update public.ot_accesorios set verificado = false, verificado_en = null, verificado_por = null
 where orden_id = pg_temp.id('ot_h');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select count(*) = 0 from public.ot_accesorios where orden_id = pg_temp.id('ot_h') and verificado)
  and (select estado = 'APROBADA' and estado_segun = 'SIN_REGISTROS' and fecha_inicio_real is null from pg_temp.ot('ot_h')),
  'quitado ese visto bueno, que era su único registro, vuelve a «Aprobada»');

select pg_temp.como('oficina');
set local role authenticated;
insert into public.ot_verificaciones (orden_id, numero, descripcion)
values (pg_temp.id('ot_h'), 1, 'Soldadura del bastidor revisada');
select pg_temp.cierre();
reset role;
select set_config('prueba.paso_h',
  (select id::text from public.ot_verificaciones where orden_id = pg_temp.id('ot_h') and numero = 1), true);
select test.afirmar((select estado = 'APROBADA' from pg_temp.ot('ot_h')),
  'el paso de verificación que Administración escribe, sin visto bueno, no la inicia');
select pg_temp.como('sup');
set local role authenticated;
select public.marcar_vobo_verificacion(pg_temp.id('paso_h'), 2::smallint, true);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
          and estado_segun_detalle = format('El taller marcó su primer paso de la verificación el %s.',
                                            to_char(pg_temp.dia(0), 'DD/MM/YYYY'))
     from pg_temp.ot('ot_h')),
  'el primer visto bueno de Supervisión en la verificación inicia la OT');
select pg_temp.como('sup');
set local role authenticated;
select public.marcar_vobo_verificacion(pg_temp.id('paso_h'), 2::smallint, false);
select pg_temp.cierre();
reset role;
select test.afirmar((select estado = 'APROBADA' and estado_segun = 'SIN_REGISTROS' from pg_temp.ot('ot_h')),
  'y quitado, vuelve a «Aprobada»');

-- ============================================================ 11. La OT sin código va por su hoja
-- La OT que no nació de una cotización con código (las de antes) no tiene
-- reporte diario ni etapas del código: se mide por su hoja. Diseño le pone la
-- etapa y Supervisión reporta su tarea con foto. El armazón (la OT ya
-- aprobada y las fotos en el almacenamiento) lo pone el administrador.
select gen_random_uuid() as ot_p \gset
select gen_random_uuid() as etapa_p \gset
select test.como_usuario(:'admin_id');
insert into public.ordenes_trabajo (id, numero, cliente_id, sede_id, tipo_trabajo, prioridad, descripcion, estado)
values (:'ot_p', '7581-2026', pg_temp.id('cliente'), pg_temp.id('sede'), 'FABRICACION', 'NORMAL',
        'OT sin código (check 581)', 'APROBADA');
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'fotos-avance', 'ot/' || :'ot_p' || '/taller/qa-581-' || n || '.jpg', :'sup_id', '{"mimetype":"image/jpeg","size":100}'::jsonb
  from unnest(array['a', 'b']) n;
select set_config('prueba.ot_p', :'ot_p', true), set_config('prueba.etapa_p', :'etapa_p', true);
select test.afirmar((select estado_desde is not null and estado_segun is null from pg_temp.ot('ot_p')),
  'la OT que nace dice desde cuándo está en su estado, y nadie lo puso todavía');

-- El avance escrito a mano en la OT no la mueve. Quien edita la OT puede
-- escribir esa columna por la API (aquí lo intenta Administración); para que
-- la prueba no dependa de eso, el armazón la deja en 100 de todos modos.
select pg_temp.como('oficina');
set local role authenticated;
select pg_temp.intenta(format('update public.ordenes_trabajo set avance_porcentaje = 100 where id = %L', pg_temp.txt('ot_p')));
select pg_temp.cierre();
reset role;
select test.como_usuario(:'admin_id');
update public.ordenes_trabajo set avance_porcentaje = 100 where id = pg_temp.id('ot_p');
select pg_temp.cierre();
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun is null and avance_porcentaje = 100 from pg_temp.ot('ot_p'))
  and (select clase = 'POR_ETAPAS' and not termino and avance = 0 from public.ot_lo_registrado(pg_temp.id('ot_p'))),
  'un 100 escrito a mano en el avance de la OT no la termina: sin etapas no hay avance');

select pg_temp.como('diseno');
set local role authenticated;
select public.guardar_etapas_libres(pg_temp.id('ot_p'), jsonb_build_array(
  jsonb_build_object('id', pg_temp.id('etapa_p'), 'nombre', 'Habilitado', 'area_id', :'mtz_id', 'peso_pct', 100)), null);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_p'))
  and (select clase = 'POR_ETAPAS' and not empezo from public.ot_lo_registrado(pg_temp.id('ot_p'))),
  'la OT sin código se mide por su hoja, y con la etapa recién puesta sigue aprobada');
select test.como_usuario(:'admin_id');
update public.ordenes_trabajo set avance_porcentaje = 100 where id = pg_temp.id('ot_p');
select pg_temp.cierre();
select test.afirmar(
  (select estado = 'APROBADA' and estado_segun is null from pg_temp.ot('ot_p'))
  and (select not termino and avance = 0 from public.ot_lo_registrado(pg_temp.id('ot_p'))),
  'ni con la etapa ya puesta y sin empezar: el avance se calcula de las etapas, no se lee de la OT');
update public.ordenes_trabajo set avance_porcentaje = 0 where id = pg_temp.id('ot_p');
select pg_temp.cierre();

select pg_temp.como('sup');
set local role authenticated;
insert into public.ot_actividades (orden_id, area_id, etapa_id, orden_secuencia, nombre, peso_pct)
values (pg_temp.id('ot_p'), :'mtz_id', pg_temp.id('etapa_p'), 1, 'Habilitado del bastidor', 100);
insert into public.ot_actividad_avances (actividad_id, orden_id, fecha, avance_pct, nota, foto_ruta)
select a.id, a.orden_id, pg_temp.dia(2), 60, 'Planchas cortadas', 'ot/' || a.orden_id || '/taller/qa-581-a.jpg'
  from public.ot_actividades a where a.orden_id = pg_temp.id('ot_p');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select count(*) = 1 from public.ot_actividad_avances where orden_id = pg_temp.id('ot_p'))
  and (select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO'
              and estado_segun_detalle = format('El taller reportó su primer avance en la OT el %s.', to_char(pg_temp.dia(2), 'DD/MM/YYYY'))
              and (fecha_inicio_real at time zone 'America/Lima')::date = pg_temp.dia(2)
         from pg_temp.ot('ot_p')),
  'el primer avance de su hoja la pasa a «En proceso»');

select pg_temp.como('sup');
set local role authenticated;
insert into public.ot_actividad_avances (actividad_id, orden_id, fecha, avance_pct, nota, foto_ruta)
select a.id, a.orden_id, pg_temp.dia(1), 40, 'Bastidor armado', 'ot/' || a.orden_id || '/taller/qa-581-b.jpg'
  from public.ot_actividades a where a.orden_id = pg_temp.id('ot_p');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select count(*) = 2 from public.ot_actividad_avances where orden_id = pg_temp.id('ot_p'))
  and (select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO'
              and estado_segun_detalle = format('El avance de la OT llegó al 100 %% y todas sus etapas están terminadas (%s).',
                                                to_char(pg_temp.dia(1), 'DD/MM/YYYY'))
              and (fecha_fin_real at time zone 'America/Lima')::date = pg_temp.dia(1)
              and avance_porcentaje = 100
         from pg_temp.ot('ot_p')),
  'con la hoja al 100 % y su etapa terminada, queda «Terminada»');

-- La reabierta que va por sus etapas sigue pidiéndolas: la salida de la 7.8 es
-- solo para la OT que no se mide por ellas. Se deshace.
savepoint reabierta_por_sus_etapas;
select pg_temp.como('admin');
set local role authenticated;
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_p');
select pg_temp.cierre();
reset role;
select pg_temp.como('sup');
set local role authenticated;
delete from public.ot_actividad_avances where orden_id = pg_temp.id('ot_p') and fecha = pg_temp.dia(1);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select estado = 'EN_PROCESO' and estado_segun = 'REABIERTA' from pg_temp.ot('ot_p'))
  and exists (select 1 from public.ot_etapas e
               where e.orden_id = pg_temp.id('ot_p') and e.estado not in ('TERMINADA', 'OMITIDA')),
  'la OT sin código, reabierta y con su etapa otra vez abierta, sigue en manos de quien la reabrió');
select pg_temp.como('admin');
set local role authenticated;
select test.debe_fallar(pg_temp.a_estado('ot_p', 'TERMINADA'),
  'y esa, que se mide por sus etapas, no se da por terminada con una abierta', 'tiene etapas sin terminar');
reset role;
rollback to savepoint reabierta_por_sus_etapas;
select test.afirmar((select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO' from pg_temp.ot('ot_p')),
  'deshecho lo anterior, la OT sin código sigue terminada por su avance');

select pg_temp.como('sup');
set local role authenticated;
delete from public.ot_actividad_avances where orden_id = pg_temp.id('ot_p') and fecha = pg_temp.dia(1);
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select count(*) = 1 from public.ot_actividad_avances where orden_id = pg_temp.id('ot_p'))
  and (select estado = 'EN_PROCESO' and estado_segun = 'AVANCE_INCOMPLETO'
              and estado_segun_detalle = 'El avance de la OT ya no está completo.' and fecha_fin_real is null
         from pg_temp.ot('ot_p')),
  'y si Supervisión borra el reporte que la completó, vuelve a «En proceso»');

-- ============================================================ 11.1 Si el sistema no logra mover una OT, se sabe
-- Una tranca de prueba hace fallar el cambio de estado de esa OT. El reporte de
-- Supervisión entra igual; la falla queda anotada con su motivo y se avisa al
-- administrador del sistema, una vez; la revisión de cada hora vuelve a
-- intentar, y quitada la tranca, la OT se pone al día y lo anotado se va.
create function pg_temp.tranca() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('prueba.tranca', true), '') = new.id::text and new.estado is distinct from old.estado then
    raise exception 'Tranca de prueba del check 581';
  end if;
  return new;
end $$;
create trigger trg_zz_tranca_del_check_581 before update on public.ordenes_trabajo
  for each row execute function pg_temp.tranca();
select test.como_usuario(:'admin_id');
insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('fotos-avance', 'ot/' || :'ot_p' || '/taller/qa-581-c.jpg', :'sup_id', '{"mimetype":"image/jpeg","size":100}'::jsonb);
select set_config('prueba.tranca', pg_temp.txt('ot_p'), true);

select pg_temp.como('sup');
set local role authenticated;
insert into public.ot_actividad_avances (actividad_id, orden_id, fecha, avance_pct, nota, foto_ruta)
select a.id, a.orden_id, pg_temp.dia(1), 40, 'Bastidor armado', 'ot/' || a.orden_id || '/taller/qa-581-c.jpg'
  from public.ot_actividades a where a.orden_id = pg_temp.id('ot_p');
select pg_temp.cierre();
reset role;
select test.afirmar(
  (select count(*) = 2 from public.ot_actividad_avances where orden_id = pg_temp.id('ot_p'))
  and (select estado = 'EN_PROCESO' and avance_porcentaje = 100 from pg_temp.ot('ot_p')),
  'si mover la OT falla, el reporte de Supervisión entra igual y la OT se queda donde estaba');
select test.afirmar(
  (select count(*) = 1 and bool_and(f.motivo like 'Tranca de prueba del check 581%' and f.intentos = 1)
     from public.ot_estados_sin_poner_al_dia f where f.orden_id = pg_temp.id('ot_p')),
  'la falla queda anotada con su motivo');
select test.afirmar(
  (select count(*) = 1 from public.notificaciones n
    where n.usuario_id = pg_temp.id('admin') and n.origen_id = pg_temp.id('ot_p')
      and n.titulo = 'La OT 7581-2026 no se pudo poner al día sola'
      and n.cuerpo like '%Tranca de prueba del check 581%' and n.ruta = '/ordenes/' || pg_temp.txt('ot_p'))
  and not exists (select 1 from public.notificaciones n
                   where n.usuario_id in (pg_temp.id('sup'), pg_temp.id('oficina'), pg_temp.id('gerente'))
                     and n.titulo like '%no se pudo poner al día sola'),
  'y el administrador del sistema recibe el aviso, con el motivo; Supervisión, Administración y Gerencia, no');

-- La revisión de cada hora, sin sesión, vuelve a intentar.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);
select fallaron as tranca_fallaron from public.ot_poner_al_dia_todas() \gset
select test.afirmar(:tranca_fallaron = 1, 'la revisión de cada hora vuelve a intentar y cuenta la que falla');
select test.afirmar(
  (select f.intentos = 2 from public.ot_estados_sin_poner_al_dia f where f.orden_id = pg_temp.id('ot_p'))
  and (select count(*) = 1 from public.notificaciones n
        where n.usuario_id = pg_temp.id('admin') and n.titulo = 'La OT 7581-2026 no se pudo poner al día sola'),
  'suma el intento y no repite el aviso mientras el motivo sea el mismo');
select set_config('prueba.tranca', '', true);
select movidas as tranca_movidas, fallaron as tranca_fallaron from public.ot_poner_al_dia_todas() \gset
select test.afirmar(:tranca_fallaron = 0 and :tranca_movidas >= 1
  and (select estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO' from pg_temp.ot('ot_p'))
  and not exists (select 1 from public.ot_estados_sin_poner_al_dia),
  'quitada la tranca, la revisión pone la OT al día y lo anotado se va');
drop trigger trg_zz_tranca_del_check_581 on public.ordenes_trabajo;

-- ============================================================ 12. Las puertas
select pg_temp.como('oficina');
set local role authenticated;
select test.debe_fallar(format($q$select public.ot_poner_al_dia_su_estado(%L)$q$, pg_temp.txt('ot_j')),
  'la gente no llama a la función que mueve la OT', 'permission denied');
select test.debe_fallar($q$select * from public.ot_poner_al_dia_todas()$q$, 'ni a la revisión de todas', 'permission denied');
select test.debe_fallar($q$select public.ot_poner_al_dia_las_del_codigo('QA581J SR/7')$q$, 'ni a la de un código', 'permission denied');
select test.debe_fallar(format($q$select * from public.ot_lo_registrado(%L)$q$, pg_temp.txt('ot_j')),
  'ni a la lectura de lo registrado', 'permission denied');
select test.debe_fallar($q$select public.ot_anotar_para_poner_al_dia('O:' || gen_random_uuid())$q$,
  'ni anota una OT para revisar', 'permission denied');
select test.debe_fallar($q$select count(*) from public.ot_estados_por_revisar$q$, 'ni lee la tabla de la señal', 'permission denied');
select test.debe_fallar($q$insert into public.ot_estados_por_revisar default values$q$, 'ni escribe en ella', 'permission denied');
select test.debe_fallar(format($q$select * from public.ot_poner_al_dia_y_anotar(%L)$q$, pg_temp.txt('ot_j')),
  'ni a la que la mueve sin caerse', 'permission denied');
select test.debe_fallar(format($q$select public.ot_anotar_que_no_se_puso_al_dia(%L, 'x')$q$, pg_temp.txt('ot_j')),
  'ni anota una falla', 'permission denied');
select test.debe_fallar(format($q$select public.ot_avance_de_sus_etapas(%L)$q$, pg_temp.txt('ot_j')),
  'ni al cálculo del avance por etapas', 'permission denied');
select test.debe_fallar($q$select count(*) from public.ot_estados_sin_poner_al_dia$q$, 'ni lee la tabla de las fallas', 'permission denied');
select test.debe_fallar(format($q$insert into public.ot_estados_sin_poner_al_dia (orden_id, motivo) values (%L, 'x')$q$, pg_temp.txt('ot_j')),
  'ni escribe en ella', 'permission denied');
reset role;
select test.afirmar(
  (select count(*) = 15
          and not bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
                          or has_function_privilege('public', p.oid, 'execute'))
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('ot_poner_al_dia_su_estado', 'ot_poner_al_dia_todas', 'ot_poner_al_dia_las_del_codigo', 'ot_lo_registrado',
                        'ot_anotar_para_poner_al_dia', 'fn_ot_por_poner_al_dia', 'fn_ot_cambio_pide_ponerla_al_dia',
                        'fn_ot_pone_al_dia_lo_anotado', 'fn_acta_pone_al_dia_la_ot', 'fn_ot_anota_de_donde_sale_su_estado',
                        'fn_reglas_de_la_ot_cambian_de_modo', 'fn_ot_exigir_plan_de_etapas',
                        'ot_avance_de_sus_etapas', 'ot_anotar_que_no_se_puso_al_dia', 'ot_poner_al_dia_y_anotar')),
  'ninguna de las quince funciones internas queda abierta a la gente ni a quien no tiene sesión');
-- «Cómo se lleva una OT» sí la ejecuta la gente: la usa la regla del cambio de
-- estado, que corre con la sesión de quien lo hace. No lee ninguna tabla.
select test.afirmar(
  has_function_privilege('authenticated', 'public.ot_como_se_lleva(text,uuid,text)', 'execute')
  and not has_function_privilege('anon', 'public.ot_como_se_lleva(text,uuid,text)', 'execute')
  and not has_function_privilege('public', 'public.ot_como_se_lleva(text,uuid,text)', 'execute')
  and (select not p.prosecdef and p.provolatile = 'i' from pg_proc p where p.oid = 'public.ot_como_se_lleva(text,uuid,text)'::regprocedure),
  'la función que dice cómo se lleva una OT la ejecuta quien tiene sesión y nadie más, sin privilegios de dueño');
select test.afirmar(
  (select count(*) = 0 from public.ot_estados_por_revisar)
  and (select relrowsecurity from pg_class where oid = 'public.ot_estados_por_revisar'::regclass)
  and not has_table_privilege('authenticated', 'public.ot_estados_por_revisar', 'select')
  and not has_table_privilege('anon', 'public.ot_estados_por_revisar', 'select'),
  'la tabla de la señal termina vacía, con RLS y cerrada');
select test.afirmar(
  (select count(*) = 0 from public.ot_estados_sin_poner_al_dia)
  and (select relrowsecurity from pg_class where oid = 'public.ot_estados_sin_poner_al_dia'::regclass)
  and not has_table_privilege('authenticated', 'public.ot_estados_sin_poner_al_dia', 'select')
  and not has_table_privilege('anon', 'public.ot_estados_sin_poner_al_dia', 'select'),
  'la tabla de las fallas termina vacía, con RLS y cerrada');

-- La señal se atiende al cerrar desde su propia tabla: las tablas de trabajo no
-- llevan disparadores diferidos de esta entrega, y se pueden alterar en la
-- misma transacción en que alguien registró (lo hace `pruebas_limpiar`).
select test.afirmar(
  (select count(*) = 1 and bool_and(t.tgrelid = 'public.ot_estados_por_revisar'::regclass)
     from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where not t.tgisinternal and t.tgdeferrable
      and p.proname in ('fn_ot_pone_al_dia_lo_anotado', 'fn_ot_por_poner_al_dia', 'fn_ot_cambio_pide_ponerla_al_dia')),
  'el único disparador diferido de esta entrega es el de la tabla de la señal');
select pg_temp.como('oficina');
set local role authenticated;
update public.ordenes_trabajo set estado = 'PAUSADA', motivo_pausa = 'Pausa de prueba (check 581)' where id = pg_temp.id('ot_j');
select pg_temp.cierre();
update public.ordenes_trabajo set estado = 'EN_PROCESO' where id = pg_temp.id('ot_j');
reset role;
select test.afirmar((select count(*) = 1 from public.ot_estados_por_revisar), 'al reanudar queda una señal pendiente para el cierre');
alter table public.ordenes_trabajo disable trigger trg_ot_pide_ponerse_al_dia;
alter table public.ordenes_trabajo enable trigger trg_ot_pide_ponerse_al_dia;
alter table public.reportes_diarios disable trigger trg_reportes_diarios_anota_la_ot;
alter table public.reportes_diarios enable trigger trg_reportes_diarios_anota_la_ot;
select pg_temp.cierre();
select test.afirmar((select estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO' from pg_temp.ot('ot_j'))
  and (select count(*) = 0 from public.ot_estados_por_revisar),
  'con esa señal pendiente las tablas de trabajo se alteran sin error, y al cerrar se atiende');

do $$
declare v integer;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select count(*) from cron.job where jobname = 'ot-al-dia-con-lo-registrado' and schedule = '17 * * * *'$q$ into v;
    perform test.afirmar(v = 1, 'la revisión de cada hora queda programada');
  else
    raise notice '  (esta base no tiene pg_cron: la programación de cada hora no se mira aquí)';
  end if;
end $$;

rollback;
