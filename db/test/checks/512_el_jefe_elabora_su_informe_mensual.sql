\set ON_ERROR_STOP on
-- El informe mensual del jefe de cada área (migración 20261201400000, entrega 2
-- del plan de informes mensuales). Cada puesto con su rol real y `set local
-- role authenticated`: el informe se abre solo cuando RR. HH. registra lo que
-- rige este mes y le avisa al jefe; el jefe guarda, adjunta evidencia y envía;
-- RR. HH. recibe el aviso; Gerencia y RR. HH. leen y no escriben; el
-- administrador mira y no elabora; otro puesto no lee nada. Se usa un área de
-- prueba propia para no depender de lo que ya haya en la base. Todo se deshace.
begin;

select id as sede_id from public.sedes order by nombre limit 1 \gset
select test.crear_usuario('QA', 'Admin', 'qa-im-admin@demo.pe', 'ADMIN', :'sede_id') as admin_id \gset
select test.crear_usuario('QA', 'Rrhh', 'qa-im-rrhh@demo.pe', 'RECURSOS_HUMANOS', :'sede_id') as rrhh_id \gset
select test.crear_usuario('QA', 'Gerencia', 'qa-im-gerencia@demo.pe', 'GERENTE', :'sede_id') as gerencia_id \gset
select test.crear_usuario('QA', 'Jefe', 'qa-im-jefe@demo.pe', 'ALMACENERO', :'sede_id') as jefe_id \gset
select test.crear_usuario('QA', 'Ventas', 'qa-im-ventas@demo.pe', 'VENDEDOR', :'sede_id') as ventas_id \gset

-- Un área de prueba con su jefe, y otra sin jefe.
insert into public.areas (codigo, nombre, orden_secuencia, jefe_id)
values ('QIM', 'Área de prueba del informe', (select max(orden_secuencia) + 1 from public.areas), :'jefe_id')
returning id as area_id \gset
insert into public.areas (codigo, nombre, orden_secuencia)
values ('QIS', 'Área de prueba sin jefe', (select max(orden_secuencia) + 1 from public.areas))
returning id as sin_jefe_id \gset
select id as gge_id from public.areas where codigo = 'GGE' \gset

select set_config('prueba.admin', :'admin_id', true);
select set_config('prueba.rrhh', :'rrhh_id', true);
select set_config('prueba.gerencia', :'gerencia_id', true);
select set_config('prueba.jefe', :'jefe_id', true);
select set_config('prueba.ventas', :'ventas_id', true);
select set_config('prueba.area', :'area_id', true);
select set_config('prueba.sin_jefe', :'sin_jefe_id', true);
select set_config('prueba.gge', :'gge_id', true);

-- El % de logro de un objetivo.
do $$
begin
  perform test.afirmar(public.logro_del_objetivo(76, 95, 'MAS') = 80, 'más es mejor: 76 de 95 es 80 %');
  perform test.afirmar(public.logro_del_objetivo(120, 95, 'MAS') = 100, 'pasarse de la meta cuenta 100 %, no más');
  perform test.afirmar(public.logro_del_objetivo(0, 95, 'MAS') = 0, 'nada de la meta es 0 %');
  perform test.afirmar(public.logro_del_objetivo(3, 0, 'MAS') = 100, 'una meta de 0 con más es mejor se cumple con lo que sea');
  perform test.afirmar(public.logro_del_objetivo(1, 2, 'MENOS') = 100, 'menos es mejor: no pasar de la meta es 100 %');
  perform test.afirmar(public.logro_del_objetivo(2, 2, 'MENOS') = 100, 'menos es mejor: llegar justo a la meta es 100 %');
  perform test.afirmar(public.logro_del_objetivo(4, 2, 'MENOS') = 50, 'menos es mejor: el doble de la meta es 50 %');
  perform test.afirmar(public.logro_del_objetivo(5, 0, 'MENOS') = 0, 'menos es mejor con meta 0: pasarla es 0 %');
  perform test.afirmar(public.logro_del_objetivo(null, 2, 'MENOS') is null, 'sin resultado no hay logro');
end $$;

-- Lo que abre el informe y lo que lo escribe está cerrado a la gente.
do $$
begin
  perform test.afirmar(not has_function_privilege('authenticated', 'public.informe_mensual_abrir(uuid, date)', 'execute')
    and not has_function_privilege('authenticated', 'public.abrir_informes_mensuales()', 'execute')
    and not has_function_privilege('anon', 'public.informe_mensual_guardar(uuid, jsonb, text, text)', 'execute')
    and not has_function_privilege('anon', 'public.informe_mensual_enviar(uuid)', 'execute'),
    'abrir el informe lo hace el sistema; anon no guarda ni envía');
  perform test.afirmar(not has_table_privilege('authenticated', 'public.informes_mensuales', 'insert')
    and not has_table_privilege('authenticated', 'public.informes_mensuales', 'update')
    and not has_table_privilege('authenticated', 'public.informe_mensual_renglones', 'update')
    and not has_table_privilege('authenticated', 'public.informe_mensual_archivos', 'insert'),
    'nadie escribe en las tablas del informe directo: todo pasa por las funciones');
end $$;

-- Sin nada que rija, no hay informe; RR. HH. registra y se abre en el acto, con aviso al jefe.
do $$
declare
  v_mes date := public.mes_en_curso_lima();
  v_inf public.informes_mensuales%rowtype;
begin
  perform test.afirmar(public.informe_mensual_abrir(current_setting('prueba.area')::uuid, v_mes) is null,
    'un área sin nada que rija este mes no abre informe');

  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform public.rrhh_registrar_objetivo_area(gen_random_uuid(), current_setting('prueba.area')::uuid, 'FUNCION',
    'Recibir y entregar los materiales con su documento', null, null, null, null, null, v_mes);
  perform public.rrhh_registrar_objetivo_area(gen_random_uuid(), current_setting('prueba.area')::uuid, 'FUNCION',
    'Mantener el kardex al día', null, null, null, null, null, v_mes);
  perform public.rrhh_registrar_objetivo_area(gen_random_uuid(), current_setting('prueba.area')::uuid, 'OBJETIVO',
    'Atender los RQ a tiempo', 'RQ atendidos en 48 h / RQ recibidos', 95, 'PORCENTAJE', 'MAS', 60, v_mes);
  perform public.rrhh_registrar_objetivo_area(gen_random_uuid(), current_setting('prueba.area')::uuid, 'OBJETIVO',
    'Diferencias de inventario', 'Ítems con diferencia en el conteo', 2, 'UNIDADES', 'MENOS', 40, v_mes);
  -- Lo que rige desde el mes siguiente no entra en este.
  perform public.rrhh_registrar_objetivo_area(gen_random_uuid(), current_setting('prueba.area')::uuid, 'OBJETIVO',
    'Objetivo del mes que viene', 'Algo', 10, 'UNIDADES', 'MAS', 10, (v_mes + interval '1 month')::date);
  reset role;

  select * into v_inf from public.informes_mensuales where area_id = current_setting('prueba.area')::uuid;
  perform test.afirmar(v_inf.id is not null and v_inf.codigo = 'IM-QIM-' || to_char(v_mes, 'YYYY-MM')
    and v_inf.estado = 'BORRADOR' and v_inf.version = 1 and v_inf.mes = v_mes
    and v_inf.vence_el = (v_mes + interval '1 month')::date + 4,
    'el primer renglón que rige abre el informe IM-QIM-AAAA-MM, en borrador, que vence el 5 del mes siguiente');
  perform test.afirmar((select count(*) from public.informes_mensuales where area_id = current_setting('prueba.area')::uuid) = 1,
    'los demás renglones no abren otro');
  perform test.afirmar((select count(*) from public.notificaciones
                         where usuario_id = current_setting('prueba.jefe')::uuid and origen_id = v_inf.id
                           and ruta = '/mi-informe/' || v_inf.id) = 1,
    'al jefe le llega un aviso que lleva a su informe');
  perform set_config('prueba.informe', v_inf.id::text, true);

  perform test.afirmar(public.informe_mensual_abrir(current_setting('prueba.area')::uuid, v_mes) is null,
    'abrirlo otra vez no hace nada');
  perform test.afirmar(public.informe_mensual_abrir(current_setting('prueba.area')::uuid, (v_mes + interval '1 month')::date) is null,
    'el del mes que viene no se abre antes de tiempo');
  perform test.afirmar(public.informe_mensual_abrir(current_setting('prueba.gge')::uuid, v_mes) is null,
    'Gerencia General no presenta informe');
end $$;

-- Un área sin jefe no abre informe aunque tenga renglones.
do $$
begin
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform public.rrhh_registrar_objetivo_area(gen_random_uuid(), current_setting('prueba.sin_jefe')::uuid, 'FUNCION',
    'Una función del área sin jefe', null, null, null, null, null, public.mes_en_curso_lima());
  reset role;
  perform test.afirmar(not exists (select 1 from public.informes_mensuales where area_id = current_setting('prueba.sin_jefe')::uuid),
    'un área sin jefe no abre informe: nadie lo elaboraría');
end $$;

-- Quién lee el informe.
do $$
declare v_n integer;
begin
  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.informes_mensuales where id = current_setting('prueba.informe')::uuid) = 1,
    'el jefe lee su informe');
  reset role;

  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.informes_mensuales where id = current_setting('prueba.informe')::uuid) = 1,
    'RR. HH. lee el informe');
  reset role;

  perform test.como_usuario(current_setting('prueba.gerencia')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.informes_mensuales where id = current_setting('prueba.informe')::uuid) = 1,
    'Gerencia lee el informe');
  reset role;

  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  select count(*) into v_n from public.informes_mensuales;
  perform test.afirmar(v_n = 0, 'Ventas, que no es jefe de ningún área, no lee ningún informe');
  reset role;
end $$;

-- Quién no lo elabora.
do $$
declare v_q text := format($q$select public.informe_mensual_guardar(%L, '[]', 'x', 'y')$q$, current_setting('prueba.informe'));
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.debe_fallar(v_q, 'otro puesto no guarda el informe', 'Solo el jefe de');
  perform test.debe_fallar(format('select public.informe_mensual_enviar(%L)', current_setting('prueba.informe')),
    'otro puesto no envía el informe', 'Solo el jefe de');
  reset role;

  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform test.debe_fallar(v_q, 'RR. HH. recibe el informe, no lo elabora', 'Solo el jefe de');
  reset role;

  perform test.como_usuario(current_setting('prueba.gerencia')::uuid);
  set local role authenticated;
  perform test.debe_fallar(v_q, 'Gerencia consulta, no elabora', 'Solo el jefe de');
  reset role;

  perform test.como_usuario(current_setting('prueba.admin')::uuid);
  set local role authenticated;
  perform test.debe_fallar(v_q, 'el administrador mira y no elabora', 'El administrador ve el informe');
  reset role;

  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format($q$update public.informes_mensuales set plan_siguiente = 'x' where id = %L$q$, current_setting('prueba.informe')),
    'el jefe tampoco escribe directo en la tabla', 'permission denied');
  reset role;
end $$;

-- El jefe guarda, por partes, y la base rechaza lo que no vale.
do $$
declare
  v_inf  uuid := current_setting('prueba.informe')::uuid;
  v_f1 uuid; v_f2 uuid; v_o1 uuid; v_o2 uuid; v_futuro uuid; v_otra uuid;
begin
  select id into v_f1 from public.area_objetivos where area_id = current_setting('prueba.area')::uuid and descripcion like 'Recibir%';
  select id into v_f2 from public.area_objetivos where area_id = current_setting('prueba.area')::uuid and descripcion like 'Mantener%';
  select id into v_o1 from public.area_objetivos where area_id = current_setting('prueba.area')::uuid and descripcion like 'Atender%';
  select id into v_o2 from public.area_objetivos where area_id = current_setting('prueba.area')::uuid and descripcion like 'Diferencias%';
  select id into v_futuro from public.area_objetivos where area_id = current_setting('prueba.area')::uuid and descripcion like 'Objetivo del mes que viene';
  select id into v_otra from public.area_objetivos where area_id = current_setting('prueba.sin_jefe')::uuid;
  perform set_config('prueba.f1', v_f1::text, true);
  perform set_config('prueba.f2', v_f2::text, true);
  perform set_config('prueba.o1', v_o1::text, true);
  perform set_config('prueba.o2', v_o2::text, true);

  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;

  perform test.debe_fallar(format($q$select public.informe_mensual_guardar(%L, %L, null, null)$q$, v_inf,
      jsonb_build_array(jsonb_build_object('objetivo', v_otra, 'cumplimiento', 'CUMPLIDA'))),
    'un renglón de otra área no entra', 'Vuelve a cargar');
  -- Lo que no rige en este mes se salta, no se guarda: así un renglón que RR. HH.
  -- retira con la pantalla abierta no impide guardar lo demás.
  perform public.informe_mensual_guardar(v_inf, jsonb_build_array(jsonb_build_object('objetivo', v_futuro, 'resultado', '3')), null, null);
  perform test.afirmar(not exists (select 1 from public.informe_mensual_renglones where informe_id = v_inf and objetivo_id = v_futuro),
    'lo que rige desde el mes que viene no entra en este');
  perform test.debe_fallar(format($q$select public.informe_mensual_guardar(%L, %L, null, null)$q$, v_inf,
      jsonb_build_array(jsonb_build_object('objetivo', v_o1, 'resultado', 'muchos'))),
    'el resultado es un número', 'es un número');
  perform test.debe_fallar(format($q$select public.informe_mensual_guardar(%L, %L, null, null)$q$, v_inf,
      jsonb_build_array(jsonb_build_object('objetivo', v_o1, 'resultado', '-1'))),
    'el resultado no es negativo', 'de 0 para arriba');
  perform test.debe_fallar(format($q$select public.informe_mensual_guardar(%L, %L, null, null)$q$, v_inf,
      jsonb_build_array(jsonb_build_object('objetivo', v_f1, 'cumplimiento', 'A_MEDIAS'))),
    'el cumplimiento es uno de los tres', 'se cumplió, en parte o no');

  -- Primero solo las funciones; la primera, en parte y sin comentario.
  perform public.informe_mensual_guardar(v_inf, jsonb_build_array(
    jsonb_build_object('objetivo', v_f1, 'cumplimiento', 'PARCIAL'),
    jsonb_build_object('objetivo', v_f2, 'cumplimiento', 'CUMPLIDA', 'comentario', '  Sin   pendientes  ')), null, null);
  perform test.afirmar((select comentario from public.informe_mensual_renglones where informe_id = v_inf and objetivo_id = v_f2) = 'Sin pendientes',
    'el comentario se guarda sin espacios de más');
  perform test.debe_fallar(format('select public.informe_mensual_enviar(%L)', v_inf),
    'sin el resultado de cada objetivo no se envía', 'Falta el resultado de «Atender los RQ a tiempo», «Diferencias de inventario»');

  -- Después los objetivos; lo que no se manda queda como estaba.
  perform public.informe_mensual_guardar(v_inf, jsonb_build_array(
    jsonb_build_object('objetivo', v_o1, 'resultado', '76'),
    jsonb_build_object('objetivo', v_o2, 'resultado', 4, 'comentario', 'Faltó el conteo cíclico de la segunda quincena')),
    'Se cayó el sistema dos días', null);
  perform test.afirmar((select cumplimiento from public.informe_mensual_renglones where informe_id = v_inf and objetivo_id = v_f1) = 'PARCIAL'
    and (select resultado from public.informe_mensual_renglones where informe_id = v_inf and objetivo_id = v_o1) = 76,
    'guardar una parte no borra lo guardado antes');
  perform test.debe_fallar(format('select public.informe_mensual_enviar(%L)', v_inf),
    'parcial o no cumplida lleva su comentario', 'Cuenta por qué no se cumplió del todo «Recibir');

  perform public.informe_mensual_guardar(v_inf, jsonb_build_array(
    jsonb_build_object('objetivo', v_f1, 'cumplimiento', 'PARCIAL', 'comentario', 'Dos entregas sin guía firmada')),
    'Se cayó el sistema dos días', 'corto');
  perform test.debe_fallar(format('select public.informe_mensual_enviar(%L)', v_inf),
    'el plan del mes siguiente es obligatorio', 'plan del mes siguiente');
  perform public.informe_mensual_guardar(v_inf, '[]', 'Se cayó el sistema dos días',
    'Conteo cíclico cada quincena y guía firmada en cada entrega');
  perform test.afirmar((select dificultades is not null and plan_siguiente like 'Conteo%' from public.informes_mensuales where id = v_inf),
    'las dificultades y el plan quedan en el informe');
  reset role;
end $$;

-- La evidencia: sube el jefe a su informe en borrador; nadie más.
do $$
declare
  v_inf  uuid := current_setting('prueba.informe')::uuid;
  v_ruta text := current_setting('prueba.informe') || '/' || gen_random_uuid()::text || '.pdf';
  v_suelta text := current_setting('prueba.informe') || '/' || gen_random_uuid()::text || '.jpg';
  v_arch uuid := gen_random_uuid();
  v_n integer;
begin
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format($q$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('informes-mensuales', %L, %L, '{"mimetype":"application/pdf","size":10}')$q$,
      current_setting('prueba.informe') || '/' || gen_random_uuid()::text || '.pdf', current_setting('prueba.ventas')),
    'otro puesto no sube a la carpeta del informe', 'row-level security');
  reset role;

  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('informes-mensuales', v_ruta, current_setting('prueba.jefe'), '{"mimetype":"application/pdf","size":2048}'),
         ('informes-mensuales', v_suelta, current_setting('prueba.jefe'), '{"mimetype":"image/jpeg","size":2048}');
  perform test.debe_fallar(format($q$select public.informe_mensual_adjuntar(%L, %L, 'x', %L, 'kardex.pdf')$q$, gen_random_uuid(), v_inf, v_ruta),
    'la evidencia dice qué muestra', 'Cuenta qué muestra el archivo');
  perform test.afirmar(public.informe_mensual_adjuntar(v_arch, v_inf, 'Kardex de diciembre', v_ruta, 'kardex.pdf') = v_arch,
    'el jefe suma la evidencia a su informe');
  perform test.afirmar(public.informe_mensual_adjuntar(v_arch, v_inf, 'Kardex de diciembre', v_ruta, 'kardex.pdf') = v_arch
    and (select count(*) from public.informe_mensual_archivos where informe_id = v_inf) = 1,
    'el mismo envío repetido no la duplica');
  perform test.debe_fallar(format($q$select public.informe_mensual_adjuntar(%L, %L, 'Otra cosa', %L, 'otra.jpg')$q$, v_arch, v_inf, v_suelta),
    'el mismo id con otro archivo lo dice', 'ya quedó en el informe');
  delete from storage.objects where bucket_id = 'informes-mensuales' and name = v_ruta;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 0, 'el archivo que está en el informe no se quita de Storage');
  delete from storage.objects where bucket_id = 'informes-mensuales' and name = v_suelta;
  get diagnostics v_n = row_count;
  perform test.afirmar(v_n = 1, 'el que quedó suelto lo quita quien lo subió');

  perform test.afirmar(public.informe_mensual_retirar_evidencia(v_arch) = v_arch, 'el jefe retira la evidencia');
  -- En otra sentencia: la misma no ve lo que su función acaba de escribir.
  perform test.afirmar((select retirado_en is not null and retirado_por = current_setting('prueba.jefe')::uuid from public.informe_mensual_archivos where id = v_arch),
    'la evidencia que subió por error se retira, con quién y cuándo, sin borrarse');
  reset role;

  perform test.como_usuario(current_setting('prueba.gerencia')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from public.informe_mensual_archivos where informe_id = v_inf) = 1
    and (select count(*) from storage.objects where bucket_id = 'informes-mensuales' and name = v_ruta) = 1,
    'Gerencia ve la evidencia del informe y abre su archivo');
  reset role;
  perform test.como_usuario(current_setting('prueba.ventas')::uuid);
  set local role authenticated;
  perform test.afirmar((select count(*) from storage.objects where bucket_id = 'informes-mensuales' and name = v_ruta) = 0,
    'otro puesto no abre la evidencia');
  reset role;
end $$;

-- Enviar: con atraso, copia lo que decía cada renglón, calcula el logro y avisa a RR. HH.
do $$
declare
  v_inf public.informes_mensuales%rowtype;
  v_n   integer;
begin
  -- Que venció hace tres días.
  update public.informes_mensuales set vence_el = (now() at time zone 'America/Lima')::date - 3
   where id = current_setting('prueba.informe')::uuid;

  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  perform test.afirmar(public.informe_mensual_enviar(current_setting('prueba.informe')::uuid) = current_setting('prueba.informe')::uuid,
    'el jefe envía su informe completo');
  perform test.afirmar(public.informe_mensual_enviar(current_setting('prueba.informe')::uuid) = current_setting('prueba.informe')::uuid,
    'el mismo envío repetido devuelve el informe');
  perform test.debe_fallar(format($q$select public.informe_mensual_guardar(%L, '[]', null, 'Otro plan distinto')$q$, current_setting('prueba.informe')),
    'enviado, ya no se cambia', 'ya se envió');
  perform test.debe_fallar(format($q$select public.informe_mensual_adjuntar(%L, %L, 'Otra evidencia', %L, 'x.pdf')$q$,
      gen_random_uuid(), current_setting('prueba.informe'), current_setting('prueba.informe') || '/' || gen_random_uuid()::text || '.pdf'),
    'enviado, su evidencia no cambia', 'ya se envió');
  perform test.debe_fallar(format($q$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('informes-mensuales', %L, %L, '{"mimetype":"application/pdf","size":10}')$q$,
      current_setting('prueba.informe') || '/' || gen_random_uuid()::text || '.pdf', current_setting('prueba.jefe')),
    'enviado, ni se sube a su carpeta', 'row-level security');
  reset role;

  select * into v_inf from public.informes_mensuales where id = current_setting('prueba.informe')::uuid;
  -- (80 × 60 + 50 × 40) / 100 = 68
  perform test.afirmar(v_inf.estado = 'ENVIADO' and v_inf.enviado_por = current_setting('prueba.jefe')::uuid
    and v_inf.logro_pct = 68 and v_inf.dias_de_atraso = 3,
    'enviado por el jefe, con 68 % de logro por peso y 3 días de atraso');
  perform test.afirmar((select count(*) from public.informe_mensual_renglones where informe_id = v_inf.id and en_el_informe) = 4
    and (select logro_pct from public.informe_mensual_renglones where informe_id = v_inf.id and descripcion = 'Atender los RQ a tiempo') = 80
    and (select logro_pct from public.informe_mensual_renglones where informe_id = v_inf.id and descripcion = 'Diferencias de inventario') = 50
    and (select bool_and(logro_pct is null and peso is null) from public.informe_mensual_renglones where informe_id = v_inf.id and tipo = 'FUNCION'),
    'cada renglón guarda lo que decía y su logro; las funciones, sin puntaje');
  select count(*) into v_n from public.notificaciones
   where usuario_id = current_setting('prueba.rrhh')::uuid and origen_id = v_inf.id
     and titulo = 'Informe mensual recibido' and cuerpo like '%logro 68 %' and cuerpo like '%3 días de atraso%'
     and ruta = '/rrhh/informes/' || v_inf.id;
  perform test.afirmar(v_n = 1, 'a RR. HH. le llega el aviso con el logro y el atraso');
  perform test.afirmar(not exists (select 1 from public.notificaciones where usuario_id = current_setting('prueba.jefe')::uuid
                                     and origen_id = v_inf.id and titulo = 'Informe mensual recibido'),
    'al jefe que lo envió no le llega su propio aviso');

  -- Lo que RR. HH. corrija después no reescribe el informe enviado.
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform public.rrhh_corregir_objetivo_area(current_setting('prueba.o1')::uuid, 'Atender los RQ a tiempo', 'RQ atendidos en 48 h / RQ recibidos',
    80, 'PORCENTAJE', 'MAS', 60);
  reset role;
  perform test.afirmar((select meta = 95 and logro_pct = 80 from public.informe_mensual_renglones
                         where informe_id = v_inf.id and objetivo_id = current_setting('prueba.o1')::uuid),
    'el informe enviado conserva la meta con que se presentó');

  perform test.debe_fallar(format('delete from public.informes_mensuales where id = %L', v_inf.id),
    'el informe no se borra, ni por el dueño de la base', 'no se borran');
  perform test.debe_fallar(format('delete from public.informe_mensual_renglones where informe_id = %L', v_inf.id),
    'sus renglones tampoco', 'no se borran');
end $$;

-- Lo que encontró la auditoría de la entrega 2.
do $$
declare
  v_mes  date := public.mes_en_curso_lima();
  v_inf  uuid;
  v_fun  uuid;
  v_obj  uuid := gen_random_uuid();
  v_n    integer;
begin
  -- Asignar el jefe abre el informe en el acto, con su aviso: sin esperar a la mañana siguiente.
  update public.areas set jefe_id = current_setting('prueba.jefe')::uuid where id = current_setting('prueba.sin_jefe')::uuid;
  select id into v_inf from public.informes_mensuales where area_id = current_setting('prueba.sin_jefe')::uuid and mes = v_mes;
  perform test.afirmar(v_inf is not null, 'asignar el jefe abre el informe del mes en el acto');
  select count(*) into v_n from public.notificaciones where usuario_id = current_setting('prueba.jefe')::uuid and origen_id = v_inf;
  perform test.afirmar(v_n = 1, 'y al jefe nuevo le llega su aviso');
  update public.areas set nombre = nombre where id = current_setting('prueba.sin_jefe')::uuid;
  perform test.afirmar((select count(*) from public.informes_mensuales where area_id = current_setting('prueba.sin_jefe')::uuid) = 1,
    'otro cambio del área no abre otro');

  -- RR. HH. suma un objetivo y retira la función con la pantalla del jefe abierta:
  -- guardar salta lo que ya no rige y guarda lo demás.
  select id into v_fun from public.area_objetivos where area_id = current_setting('prueba.sin_jefe')::uuid and tipo = 'FUNCION';
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform public.rrhh_registrar_objetivo_area(v_obj, current_setting('prueba.sin_jefe')::uuid, 'OBJETIVO',
    'Objetivo del área recién asignada', 'Cumplidos / programados', 90, 'PORCENTAJE', 'MAS', 100, v_mes);
  perform public.rrhh_retirar_objetivo_area(v_fun, v_mes, 'Se registró por error en esta área');
  reset role;
  perform test.como_usuario(current_setting('prueba.jefe')::uuid);
  set local role authenticated;
  perform test.afirmar(public.informe_mensual_guardar(v_inf,
      jsonb_build_array(jsonb_build_object('objetivo', v_fun, 'cumplimiento', 'CUMPLIDA'),
                        jsonb_build_object('objetivo', v_obj, 'resultado', '45')),
      null, 'Seguir el programa de cada semana') = v_inf,
    'con un renglón que RR. HH. retiró, guardar no se cae');
  reset role;
  perform set_config('prueba.qis_inf', v_inf::text, true);
  perform set_config('prueba.qis_obj', v_obj::text, true);
  perform set_config('prueba.qis_fun', v_fun::text, true);
end $$;

do $$
begin
  perform test.afirmar((select resultado = 45 from public.informe_mensual_renglones
                         where informe_id = current_setting('prueba.qis_inf')::uuid and objetivo_id = current_setting('prueba.qis_obj')::uuid)
    and not exists (select 1 from public.informe_mensual_renglones
                     where informe_id = current_setting('prueba.qis_inf')::uuid and objetivo_id = current_setting('prueba.qis_fun')::uuid)
    and (select plan_siguiente = 'Seguir el programa de cada semana' from public.informes_mensuales where id = current_setting('prueba.qis_inf')::uuid),
    'lo que rige quedó guardado y el retirado se saltó');
end $$;

-- Ya en el mes siguiente (se simula dentro de la transacción), con el informe
-- del mes pasado todavía en elaboración: la meta que lo mide no se corrige; el texto sí.
create or replace function public.mes_en_curso_lima()
returns date language sql stable set search_path to 'public' as $$
  select (date_trunc('month', now() at time zone 'America/Lima') + interval '1 month')::date;
$$;
do $$
begin
  perform test.como_usuario(current_setting('prueba.rrhh')::uuid);
  set local role authenticated;
  perform test.debe_fallar(format($q$select public.rrhh_corregir_objetivo_area(%L, 'Objetivo del área recién asignada',
      'Cumplidos / programados', 100, 'PORCENTAJE', 'MAS', 100)$q$, current_setting('prueba.qis_obj')),
    'con el informe del mes pasado en elaboración, la meta que lo mide no se corrige', 'todavía no se envía');
  perform test.afirmar(public.rrhh_corregir_objetivo_area(current_setting('prueba.qis_obj')::uuid, 'Objetivo del área, con su nombre corregido',
      'Cumplidos / programados', 90, 'PORCENTAJE', 'MAS', 100) = current_setting('prueba.qis_obj')::uuid,
    'el texto sí se corrige: no cambia el logro');
  reset role;
end $$;

rollback;
