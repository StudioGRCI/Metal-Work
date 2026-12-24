-- =============================================================================
-- DATOS DE DEMOSTRACIÓN
-- -----------------------------------------------------------------------------
-- Carga un taller de ejemplo para recorrer el sistema antes de cargar la
-- información real: el personal, los clientes y sus unidades, las cotizaciones
-- y las OT que salieron de ellas, lo que Diseño lleva de cada código, el
-- almacén y las compras, la plata y el personal, y lo que el taller hace hasta
-- entregar una unidad.
--
--   PGOPTIONS='-c demo.base_de_prueba=si' psql "$URL_DE_LA_BASE_DE_PRUEBA" -f db/demo/datos-demo.sql
--
-- Requisitos previos: la empresa, una sede y al menos un usuario administrador
-- creados (ver el README). No borra nada: solo agrega lo que falte.
--
-- Solo en una base de prueba. Las OT, los RQ, las OC y las OS toman números de
-- las series reales, y un documento numerado no se borra nunca: cargados en la
-- base de la empresa, dejarían huecos que nadie podría explicar. Por eso el
-- archivo se detiene si no se le dice a propósito que la base es de prueba.
--
-- Cada paso va con las funciones reales y la sesión del puesto que lo da, para
-- que cada número salga de su serie y cada regla se cumpla; lo que solo da la
-- jefatura de taller, que la demostración no tiene, va con la sesión del
-- administrador, y cada sección lo dice. Al final de cada una, las fechas van
-- hacia atrás, a su día de la historia. Las personas, las
-- empresas, los RUC, los DNI y los teléfonos son inventados: los RUC de
-- empresa llevan el prefijo 2099 y los DNI son de la serie 999999xx, que la
-- SUNAT y el RENIEC no han asignado.
-- =============================================================================

\set ON_ERROR_STOP on
do $$
begin
  if coalesce(current_setting('demo.base_de_prueba', true), '') <> 'si' then
    raise exception 'Los datos de demostración van solo en una base de prueba: toman números de las series reales y no se borran. Si esta es una base de prueba, cárgalos con PGOPTIONS=''-c demo.base_de_prueba=si''.';
  end if;
  -- Sobre una base con la demostración de antes (las OT sin cotización, los
  -- clientes con RUC 2051…) las secciones nuevas no vuelven a correr porque su
  -- centinela ya está: mejor detenerse aquí diciendo qué hacer que dejar media
  -- historia de una versión y media de otra.
  -- La hora en que empezó esta carga: la sección final la usa para hallar lo
  -- que nació en ella, aunque se vuelva a correr más tarde.
  perform set_config('demo.inicio', now()::text, false);
  if exists (select 1 from public.ordenes_trabajo)
     and not exists (select 1 from public.cotizaciones_pdf where numero = '9583-2026') then
    raise exception 'Esta base tiene los datos de demostración de una versión anterior: rehazla (en el banco, herramientas/banco/preparar.sh) antes de cargar esta.';
  end if;
end $$;

-- ---------------------------------------------------------------- ayudantes
-- Toda la carga va con la sesión del puesto que da cada paso.
create or replace function pg_temp.demo_como(p_usuario uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_usuario::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true);
end;
$f$;

-- La ficha del puesto que da cada paso: la de la demostración
-- (@metalworkperusac.com) antes que cualquier otra del mismo puesto.
create or replace function pg_temp.demo_puesto(p_rol text, p_area text) returns uuid language sql as $f$
  select u.id from public.usuarios u
    join public.roles r on r.id = u.rol_id
    left join public.areas a on a.id = u.area_id
   where u.activo and r.codigo = p_rol and a.codigo is not distinct from p_area
   order by (u.correo like '%@metalworkperusac.com') desc, u.creado_en
   limit 1;
$f$;

-- Un RUC inventado que pasa el dígito verificador. Los de empresa llevan el
-- prefijo 2099, que la SUNAT no ha llegado a asignar; los de persona natural
-- llevan dentro los DNI 99999990 y 99999989, que el RENIEC tampoco (va por los
-- 80 millones).
-- Así no se escribe el número de nadie.
create or replace function pg_temp.demo_ruc(p_base text) returns text language plpgsql as $f$
declare d int;
begin
  for d in 0..9 loop
    if public.ruc_es_valido(p_base || d) then return p_base || d; end if;
  end loop;
  raise exception 'No hay dígito verificador para %', p_base;
end;
$f$;

-- Un archivo en Storage a nombre de quien lo sube, con el rol de la sesión
-- (`authenticated`) para que pase por la política de su cubeta como desde la
-- pantalla: si la política deja de aceptar al puesto, la carga se detiene. El
-- banco local le pone el archivo de muestra (`herramientas/banco/preparar.sh`).
create or replace function pg_temp.demo_archivo(p_cubeta text, p_ruta text, p_dueno uuid, p_tipo text)
returns void language plpgsql as $f$
begin
  perform pg_temp.demo_como(p_dueno);
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values (p_cubeta, p_ruta, p_dueno::text, jsonb_build_object('mimetype', p_tipo, 'size', 4096));
  reset role;
end;
$f$;

-- El día de trabajo (de lunes a sábado) que va `p_atras` días hábiles antes de
-- hoy; con 0, hoy, y con un número negativo, los días hábiles que vienen (lo
-- planeado que todavía no llega).
create or replace function pg_temp.demo_habil(p_atras int) returns date language sql as $f$
  select case
    when p_atras = 0 then (now() at time zone 'America/Lima')::date
    when p_atras > 0 then (
      select d::date
        from generate_series((now() at time zone 'America/Lima')::date - 1,
                             (now() at time zone 'America/Lima')::date - 180, interval '-1 day') d
       where extract(isodow from d) < 7
       offset p_atras - 1 limit 1)
    else (
      select d::date
        from generate_series((now() at time zone 'America/Lima')::date + 1,
                             (now() at time zone 'America/Lima')::date + 180, interval '1 day') d
       where extract(isodow from d) < 7
       offset -p_atras - 1 limit 1) end;
$f$;

-- Un archivo de muestra en la carpeta que pide la función que lo recibe
-- (`<carpeta>/<uuid>.pdf`), a nombre de quien lo sube. Devuelve la ruta.
create or replace function pg_temp.demo_subir(p_cubeta text, p_carpeta text, p_dueno uuid, p_ext text default 'pdf')
returns text language plpgsql as $f$
declare v_ruta text := p_carpeta || '/' || gen_random_uuid() || '.' || p_ext;
begin
  perform pg_temp.demo_archivo(p_cubeta, v_ruta, p_dueno,
                               case p_ext when 'pdf' then 'application/pdf' when 'dxf' then 'application/dxf'
                                          else 'image/jpeg' end);
  return v_ruta;
end;
$f$;

-- Si un evento de la bitácora lo dejó la hoja del taller (la tarea, el reporte
-- o lo que el reporte le cambió a la etapa): esos van al día del reporte.
create or replace function pg_temp.demo_de_la_hoja(p_tipo text, p_etapa uuid, p_descripcion text, p_datos jsonb)
returns boolean language sql immutable as $f$
  select coalesce(p_datos->>'tabla', '') in ('ot_actividad_avances', 'ot_actividades')
      or (p_etapa is not null and p_tipo in ('CAMBIO_ESTADO', 'AVANCE'))
      or (p_datos->>'tabla' = 'ot_etapas' and p_descripcion like '%avance_porcentaje%');
$f$;

-- La hora de un día hábil de la historia, en Lima.
create or replace function pg_temp.demo_en(p_atras int, p_hora time) returns timestamptz language sql as $f$
  select least((pg_temp.demo_habil(p_atras) + p_hora) at time zone 'America/Lima', now() - interval '1 minute');
$f$;

-- ------------------------------------------------- personal y materiales
-- Las fichas del personal, como Recursos Humanos las da de alta: la cuenta queda
-- sin contraseña, así que ninguna de estas personas puede entrar hasta que
-- Administración le asigne una. El costo por hora lo pone Recursos Humanos
-- (migración 20261020165000): la carga va sin sesión, como dueño de la base.
-- Los roles de almacén, compras, calidad y costos siguen en el catálogo aunque
-- sus módulos se fueron: son gente del organigrama, no del sistema.
do $$
declare
  v_sede    uuid;
  v_usuario uuid;
  v_cuenta  uuid;
  v_persona record;
begin
  select id into v_sede from public.sedes where activo order by creado_en limit 1;
  -- El administrador del sistema, no la primera cuenta: la migración 042 crea
  -- antes la de Administración.
  select u.id into v_usuario from public.usuarios u
    join public.roles r on r.id = u.rol_id
   where u.activo and r.codigo = 'ADMIN' order by u.creado_en limit 1;
  if v_sede is null or v_usuario is null then
    raise exception 'Antes de cargar la demostración hay que registrar la empresa, una sede y un usuario. Ver el README.';
  end if;

  if to_regclass('auth.users') is not null then
    perform set_config('request.jwt.claim.sub', '', true);
    for v_persona in
      select * from (values
        ('gerencia@metalworkperusac.com',     'Aníbal',   'Sologuren','GERENTE',     'GGE', false,  0.0, 'Gerente general'),
        ('ventas@metalworkperusac.com',       'Karina',   'Bardales', 'VENDEDOR',    'GCO', false,  0.0, 'Ejecutiva comercial'),
        ('diseno@metalworkperusac.com',       'Fiorella', 'Cárdenas', 'DISENO',      'DIS', false,  0.0, 'Jefa de diseño'),
        ('diseno.colaborador@metalworkperusac.com', 'Iván', 'Palomino', 'DISENO_COLABORADOR', 'DIS', false, 0.0, 'Dibujante proyectista'),
        ('supervisor.maestranza@metalworkperusac.com', 'Aurelio', 'Ramírez', 'SUPERVISOR', 'MTZ', false, 22.0, 'Supervisor de maestranza'),
        ('supervisor@metalworkperusac.com',   'Teodoro',  'Alva',     'SUPERVISOR',  'PRD', false, 18.0, 'Supervisor de producción'),
        ('supervisor.acabados@metalworkperusac.com', 'Rocío', 'Benavides', 'SUPERVISOR', 'ACB', false, 18.0, 'Supervisora de acabados'),
        ('soldador1@metalworkperusac.com',    'Elmer',    'Chávez',   'OPERARIO',    'PRD', true,  14.0, 'Soldador estructural'),
        ('soldador2@metalworkperusac.com',    'Máximo',   'Vargas',   'OPERARIO',    'PRD', true,  14.0, 'Soldador estructural'),
        ('almacen@metalworkperusac.com',      'Rosa',     'Yupanqui', 'ALMACENERO',  'ALM', false, 12.0, 'Almacenera'),
        ('compras@metalworkperusac.com',      'Nelson',   'Ibáñez',   'COMPRADOR',   'LOG', false,  0.0, 'Comprador'),
        ('calidad@metalworkperusac.com',      'Lucía',    'Ferrer',   'CALIDAD',     'CAL', false,  0.0, 'Inspectora de calidad'),
        ('requerimientos@metalworkperusac.com', 'Gloria', 'Huamaní',  'REQUERIMIENTOS', 'REQ', false, 0.0, 'Asistente de requerimientos'),
        ('costos@metalworkperusac.com',       'Gabriel',  'Ponce',    'COSTOS',      'CON', false,  0.0, 'Analista de costos'),
        -- Los puestos de la plata y el personal, sin área en el organigrama.
        ('contabilidad@metalworkperusac.com', 'Patricia', 'Lozano',   'CONTABILIDAD', null, false, 0.0, 'Contadora'),
        ('tesoreria@metalworkperusac.com',    'Hernán',   'Quiroz',   'TESORERIA',   null,  false, 0.0, 'Tesorero'),
        ('rrhh@metalworkperusac.com',         'Silvia',   'Montoya',  'RECURSOS_HUMANOS', null, false, 0.0, 'Jefa de recursos humanos')
      ) as p(correo, nombres, apellidos, rol, area, operario, costo, cargo)
    loop
      -- La supervisión es una por área: el banco local le cambia el correo a la
      -- de la demostración (`preparar.sh`), y al volver a cargar no se crea otra.
      -- Lo mismo a la de Diseño y a la del colaborador, que se reconocen por el
      -- nombre.
      if exists (select 1 from public.roles where codigo = v_persona.rol)
         and not exists (select 1 from public.usuarios where correo = v_persona.correo)
         and not (v_persona.rol = 'SUPERVISOR' and exists (
               select 1 from public.usuarios u join public.roles r on r.id = u.rol_id
                 join public.areas a on a.id = u.area_id
                where u.activo and r.codigo = 'SUPERVISOR' and a.codigo = v_persona.area))
         and not (v_persona.rol in ('DISENO', 'DISENO_COLABORADOR') and exists (
               select 1 from public.usuarios u join public.roles r on r.id = u.rol_id
                where r.codigo = v_persona.rol and u.nombres = v_persona.nombres
                  and u.apellidos = v_persona.apellidos)) then
        v_cuenta := gen_random_uuid();
        insert into auth.users (id, email, raw_user_meta_data)
        values (v_cuenta, v_persona.correo,
                jsonb_build_object('nombres', v_persona.nombres, 'apellidos', v_persona.apellidos))
        on conflict do nothing;
        insert into public.usuarios
          (id, nombres, apellidos, correo, cargo, rol_id, sede_id, area_id, es_operario, costo_hora)
        values (v_cuenta, v_persona.nombres, v_persona.apellidos, v_persona.correo, v_persona.cargo,
                (select id from public.roles where codigo = v_persona.rol),
                v_sede,
                (select id from public.areas where codigo = v_persona.area),
                v_persona.operario, v_persona.costo);
      end if;
    end loop;
  end if;

  -- El catálogo chico del que Diseño elige al desglosar una unidad.
  insert into public.materiales
    (codigo, descripcion, categoria_id, unidad_medida_id, espesor_mm, calidad_acero)
  select v.codigo, v.descripcion, c.id, u.id, v.espesor, v.calidad
    from (values
      ('PL-A36-6',   'Plancha LAC ASTM A36 6 mm 1.20 x 2.40 m',  'ACERO_LAC',  'KG',  6.0,  'ASTM A36'),
      ('PL-A36-4',   'Plancha LAC ASTM A36 4 mm 1.20 x 2.40 m',  'ACERO_LAC',  'KG',  4.0,  'ASTM A36'),
      ('PL-HRD-8',   'Plancha antidesgaste Hardox 450 de 8 mm',  'ACERO_ANTIDESG', 'KG', 8.0, 'HARDOX 450'),
      ('TUB-100x50', 'Tubo estructural 100 x 50 x 3 mm',         'ACERO_TUBO', 'M',   3.0,  'ASTM A500'),
      ('ANG-2X2',    'Ángulo estructural 2" x 2" x 1/4"',        'ACERO_PERFIL','M',  6.35, 'ASTM A36'),
      ('ELE-7018',   'Electrodo 7018 de 1/8"',                   'SOLDADURA',  'KG',  null, null),
      ('ALA-MIG',    'Alambre MIG ER70S-6 de 1.2 mm',            'SOLDADURA',  'KG',  null, null),
      ('PIN-BASE',   'Base anticorrosiva epóxica gris',          'PINTURA',    'GAL', null, null),
      ('PIN-ESM',    'Esmalte poliuretano acabado',              'PINTURA',    'GAL', null, null),
      ('THI-ACR',    'Thinner acrílico',                         'PINTURA',    'GAL', null, null),
      ('DIS-CORTE',  'Disco de corte 7" x 1/8"',                 'CONSUMIBLES','UND', null, null),
      ('DIS-DESB',   'Disco de desbaste 7" x 1/4"',              'CONSUMIBLES','UND', null, null),
      ('PIS-HID-5',  'Pistón hidráulico telescópico de 5 etapas','HIDRAULICO', 'UND', null, null),
      ('BOM-HID',    'Bomba hidráulica de engranajes',           'HIDRAULICO', 'UND', null, null),
      ('MAN-HID',    'Manguera hidráulica de alta presión 1/2"', 'HIDRAULICO', 'M',  null, null),
      ('ARN-ELE',    'Arnés eléctrico completo para carrocería', 'ELECTRICO',  'JGO', null, null),
      ('LUZ-LED',    'Faro LED de posición 24 V',                'ELECTRICO',  'UND', null, null),
      ('PER-58',     'Perno hexagonal grado 8.8 de 5/8" x 2"',   'FERRETERIA', 'UND', null, null)
    ) as v(codigo, descripcion, cat, um, espesor, calidad)
    join public.categorias_material c on c.codigo = v.cat
    join public.unidades_medida u     on u.codigo = v.um
  on conflict (codigo) do nothing;
end;
$$;

-- ---------------------------------------------- venta, OT y Diseño
-- Cómo llega una unidad al taller: Ventas da de alta al cliente con sus
-- contactos y sube la cotización firmada; Gerencia la aprueba, la rechaza (y
-- Ventas la corrige) o la anula; Administración carga el código interno y la
-- OT de la cotización aprobada, con el PDF de su papel, y le pone fechas; Ventas
-- completa la placa y los datos del vehículo; Diseño pone las etapas de cada
-- código, sube los planos y la lista de materiales y manda los DXF al corte, y
-- cada área recibe sus planos y marca sus etapas: con la primera que se marca,
-- la OT pasa sola a «En proceso» (migración 20261221100000). Una cotización de cada
-- estado: aprobadas con su OT, una de dos unidades con una OT por cargar, una
-- rechazada, una corregida que espera otra vez a Gerencia, una anulada y dos
-- recién subidas. Y una orden sin cotización (una reparación de una persona
-- natural), que espera la aprobación de Gerencia.
-- Las fechas son las de la historia: lo que se registra hoy se corre al día en
-- que pasó al final del bloque. Centinela: las cotizaciones, que solo llena
-- esta sección.
do $$
declare
  v_hoy   date := (now() at time zone 'America/Lima')::date;
  v_admin uuid;
  v_sede  uuid := (select id from public.sedes where activo order by creado_en limit 1);
  v_ven   uuid := pg_temp.demo_puesto('VENDEDOR', 'GCO');
  v_ger   uuid := pg_temp.demo_puesto('GERENTE', 'GGE');
  v_adm   uuid := pg_temp.demo_puesto('ADMINISTRACION', 'ADM');
  v_dis   uuid := pg_temp.demo_puesto('DISENO', 'DIS');
  v_rrh   uuid := pg_temp.demo_puesto('RECURSOS_HUMANOS', null);
  v_sup_prd uuid := pg_temp.demo_puesto('SUPERVISOR', 'PRD');
  v_sup_mtz uuid := pg_temp.demo_puesto('SUPERVISOR', 'MTZ');
  v_sup_acb uuid := pg_temp.demo_puesto('SUPERVISOR', 'ACB');
  v_mtz   uuid := (select id from public.areas where codigo = 'MTZ');
  v_prd   uuid := (select id from public.areas where codigo = 'PRD');
  v_acb   uuid := (select id from public.areas where codigo = 'ACB');
  -- Los clientes: cuatro empresas y una persona natural.
  v_ruc   text[];
  v_cli   uuid[];
  -- Las cotizaciones, en el orden de su número.
  v_cot   uuid[] := array(select gen_random_uuid() from generate_series(1, 10));
  -- Las OT 0001 a 0006.
  v_ot    uuid[] := array(select gen_random_uuid() from generate_series(1, 6));
  v_cod   text[] := array['VPP_CM_N3_10_26/41', 'REP_CM_N3_10_26/42', 'FUL_CM_N3_10_26/43',
                          'PLA_CM_N3_10_26/44', null, 'VSC_SR_O4_11_26/45'];
  v_c     record;
  v_e     record;
  v_i     int;
  v_n     int;
  v_m     int;
  v_id    uuid;
  v_id2   uuid;
  v_ruta  text;
  v_env   uuid;
  v_unidad uuid;
  v_acb4  uuid;
  v_avisos uuid[];
begin
  if exists (select 1 from public.cotizaciones_pdf) then
    return;
  end if;
  -- El estado de la OT sale de lo registrado (migración 20261221100000), y eso
  -- se atiende al cerrar la transacción de cada paso. Aquí la sección entera es
  -- una sola transacción: se atiende al momento, para que cada OT cambie con el
  -- registro que la mueve y a nombre de quien lo registró, como en la pantalla.
  -- Solo ese disparador: los demás diferidos de la sección siguen al cierre.
  set constraints public.trg_ot_estados_por_revisar_al_cerrar immediate;
  select u.id into v_admin from public.usuarios u join public.roles r on r.id = u.rol_id
   where u.activo and r.codigo = 'ADMIN' order by u.creado_en limit 1;
  if num_nulls(v_admin, v_ven, v_ger, v_adm, v_dis, v_sup_prd, v_sup_mtz, v_sup_acb) > 0 then
    raise exception 'Venta y OT: faltan las fichas del personal de la demostración (Ventas, Gerencia, Administración, Diseño y las supervisiones de Producción, Maestranza y Acabados).';
  end if;
  v_ruc := array[pg_temp.demo_ruc('2099200001'), pg_temp.demo_ruc('2099200002'), pg_temp.demo_ruc('2099200003'),
                 pg_temp.demo_ruc('2099200004'), '99999968'];

  -- ------------------------------------------------------------ clientes
  -- Ventas da de alta a cada cliente (razón social en mayúsculas, como en la
  -- empresa) con su contacto, y la flota que ya conoce. Teléfonos de la serie
  -- 000 y correos .example: no son de nadie. Entra con el rol de la sesión, por
  -- la política de Ventas.
  perform pg_temp.demo_como(v_ven);
  set local role authenticated;
  insert into public.clientes
    (tipo_documento, numero_documento, razon_social, nombre_comercial, direccion_fiscal, distrito, provincia,
     departamento, telefono, correo)
  values
    ('RUC', v_ruc[1], 'TRANSPORTES ANDINOS S.A.C.', 'TRANSANDINOS', 'Av. Néstor Gambetta 1450', 'Callao', 'Callao', 'Callao',
     '(01) 000-0201', 'logistica@transandinos.example'),
    ('RUC', v_ruc[2], 'CONTRATISTAS MINEROS ALTIPLANO S.A.C.', 'CMA', 'Carretera Variante de Uchumayo km 12', 'Uchumayo',
     'Arequipa', 'Arequipa', '(054) 000-0202', 'compras@cmaltiplano.example'),
    ('RUC', v_ruc[3], 'CONSTRUCTORA DEL SUR E.I.R.L.', 'CONSTRUSUR', 'Av. Los Constructores 890', 'Ate', 'Lima', 'Lima',
     '(01) 000-0203', 'administracion@construsur.example'),
    ('RUC', v_ruc[4], 'AGROINDUSTRIAS LA JOYA S.A.', 'AGRO LA JOYA', 'Fundo La Joya s/n', 'La Joya', 'Arequipa', 'Arequipa',
     '(054) 000-0204', 'operaciones@agrolajoya.example'),
    ('DNI', v_ruc[5], 'CARLOS MENDOZA QUISPE', null, 'Jr. Los Olivos 235', 'San Martín de Porres', 'Lima', 'Lima',
     '(01) 000-0305', 'cmendoza@correo.example');
  reset role;
  v_cli := array(select (select id from public.clientes where numero_documento = r) from unnest(v_ruc) with ordinality x(r, n) order by n);
  perform pg_temp.demo_como(v_ven);
  set local role authenticated;
  insert into public.contactos_cliente (cliente_id, nombre, cargo, telefono, correo, es_principal, observaciones)
  values
    (v_cli[1], 'JULIO RAMÍREZ SOTO', 'Jefe de flota', '(01) 000-0311', 'jramirez@transandinos.example', true, null),
    (v_cli[1], 'MÓNICA SALAS VERA', 'Asistente de compras', '(01) 000-0312', 'compras@transandinos.example', false,
     'Pide las cotizaciones y lleva las facturas.'),
    (v_cli[2], 'ERNESTO QUISPE LAURA', 'Superintendente de equipos', '(01) 000-0321', 'equipos@cmaltiplano.example', true,
     'Atiende en la mina de lunes a viernes; los sábados, por correo.'),
    (v_cli[3], 'ROSARIO PAREDES DÍAZ', 'Gerente general', '(01) 000-0331', 'gerencia@construsur.example', true, null),
    (v_cli[4], 'MANUEL TICONA CHOQUE', 'Jefe de operaciones', '(01) 000-0341', 'mticona@agrolajoya.example', true, null),
    (v_cli[4], 'LIZ ZEVALLOS ARCE', 'Tesorería', '(01) 000-0342', 'tesoreria@agrolajoya.example', false,
     'A quien se le envía la factura para el pago.'),
    (v_cli[5], 'CARLOS MENDOZA QUISPE', 'Propietario', '(01) 000-0305', 'cmendoza@correo.example', true, null);
  -- La flota que Ventas ya conoce: un tracto y un semirremolque sin trabajo, y
  -- el remolque de la reparación.
  insert into public.unidades (cliente_id, placa, tipo_vehiculo, marca, modelo, anio, numero_chasis, capacidad_toneladas)
  values (v_cli[1], 'B7T-329', 'TRACTO', 'SCANIA', 'R450', 2020, '9BSR4X200000000X2', 40),
         (v_cli[2], 'D8M-506', 'SEMIRREMOLQUE', 'RANDON', 'SR CA', 2022, '9AJSR34280000000X4', 35),
         (v_cli[5], 'H5R-903', 'REMOLQUE', 'FAMECO', 'RC 3E', 2018, '9AFRC3E0000000X07', 28);
  reset role;

  -- --------------------------------------------------------- cotizaciones
  -- Ventas sube cada cotización firmada con su PDF y confirma si su monto va
  -- con IGV, como en su pantalla.
  for v_c in
    select * from (values
      (1,  '9571-2026', 1, 'VPP', 80240,  'Tolva volquete de 18 m³ con piso Hardox'),
      (2,  '9574-2026', 2, 'REPOTENCIACION', 23600, 'Repotenciación de la tolva'),
      (3,  '9578-2026', 3, 'FUL', 59000,  'Furgón liso de 6.20 m con puerta lateral'),
      (4,  '9580-2026', 4, 'PLA', 38940,  'Plataforma con barandas abatibles de 5.00 m'),
      (5,  '9581-2026', 3, 'BAR', 27500,  'Baranda para el segundo camión'),
      (6,  '9583-2026', 1, 'VSC', 171100, 'Dos semirremolques tolva de piso semicircular'),
      (7,  '9585-2026', 2, 'VOM', 96760,  'Tolva metalera para el volquete nuevo'),
      (8,  '9586-2026', 4, 'FRG', 74340,  'Furgón frigorífico para la fruta'),
      (9,  '9590-2026', 1, 'CIA', 64900,  'Cisterna de agua de 5 000 galones'),
      (10, '9591-2026', 3, 'VPC', 88500,  'Tolva de piso circular')
    ) as c(n, numero, cliente, tipo, monto, que)
  loop
    v_ruta := 'cot/' || v_cot[v_c.n] || '/' || gen_random_uuid() || '.pdf';
    perform pg_temp.demo_archivo('cotizaciones-pdf', v_ruta, v_ven, 'application/pdf');
    set local role authenticated;
    insert into public.cotizaciones_pdf (id, numero, cantidad_unidades, cliente_id, tipo_carroceria_id, monto_venta, moneda,
                                         nombre_archivo, ruta_storage, mime_type, tamano_bytes, registrado_por)
    values (v_cot[v_c.n], v_c.numero, case when v_c.n = 6 then 2 else 1 end, v_cli[v_c.cliente],
            (select id from public.tipos_carroceria where codigo = v_c.tipo), v_c.monto, 'PEN',
            'Cotización ' || v_c.numero || '.pdf', v_ruta, 'application/pdf', 4096, v_ven);
    reset role;
    perform public.confirmar_igv_cotizacion(v_cot[v_c.n], true);
  end loop;

  -- Gerencia revisa: aprueba seis (la de los semirremolques es de dos unidades),
  -- rechaza dos y deja tres por revisar.
  perform pg_temp.demo_como(v_ger);
  set local role authenticated;
  update public.cotizaciones_pdf set estado = 'APROBADA' where id in (v_cot[1], v_cot[2], v_cot[3], v_cot[4], v_cot[6], v_cot[8]);
  get diagnostics v_n = row_count;
  update public.cotizaciones_pdf
     set estado = 'RECHAZADA',
         observacion = case id when v_cot[5] then 'El precio no es el que se conversó con el cliente: tenía 10 % de descuento por ser su segunda unidad.'
                               else 'Falta el detalle del piso: el cliente pidió Hardox de 10 mm y la cotización dice 8 mm.' end
   where id in (v_cot[5], v_cot[7]);
  get diagnostics v_i = row_count;
  reset role;
  if v_n <> 6 or v_i <> 2 then
    raise exception 'Venta y OT: la política de cotizaciones ya no deja a Gerencia revisarlas (aprobó % de 6 y rechazó % de 2).', v_n, v_i;
  end if;

  -- Ventas corrige la tolva metalera con el piso que pidió el cliente: vuelve a
  -- esperar a Gerencia, con su versión anterior guardada.
  v_ruta := 'cot/' || v_cot[7] || '/' || gen_random_uuid() || '.pdf';
  perform pg_temp.demo_archivo('cotizaciones-pdf', v_ruta, v_ven, 'application/pdf');
  set local role authenticated;
  update public.cotizaciones_pdf
     set estado = 'POR_REVISAR', motivo_correccion = 'Piso en Hardox de 10 mm, como pidió el cliente; el precio sube por la plancha.',
         nombre_archivo = 'Cotización 9585-2026 corregida.pdf', ruta_storage = v_ruta, mime_type = 'application/pdf',
         tamano_bytes = 4096, monto_venta = 101480, moneda = 'PEN'
   where id = v_cot[7] and version = 1;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then
    raise exception 'Venta y OT: la política de cotizaciones ya no deja a Ventas corregir la rechazada.';
  end if;

  -- El cliente del frigorífico desistió antes de que se cargara su OT: Gerencia
  -- la anula con su motivo, y queda como evidencia.
  perform pg_temp.demo_como(v_ger);
  set local role authenticated;
  update public.cotizaciones_pdf
     set estado = 'ANULADA', observacion = 'El cliente desistió de la compra: consiguió un furgón frigorífico de segunda.'
   where id = v_cot[8];
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then
    raise exception 'Venta y OT: la política de cotizaciones ya no deja a Gerencia anular la aprobada.';
  end if;

  -- ----------------------------------------------------- las OT aprobadas
  -- Administración carga el código interno y la OT de cada cotización aprobada,
  -- con el número que trae su papel y el PDF; de los semirremolques, la primera
  -- unidad (la segunda espera su chasis). Después le pone a cada una sus fechas
  -- y lo que pide el cliente.
  for v_c in
    select * from (values
      (1, 1, '0001-2026', 'CARROCERIA_MONTADA', 12, 'VOLVO', 'FMX 440'),
      (2, 2, '0002-2026', 'CARROCERIA_MONTADA', -3, 'MERCEDES-BENZ', 'AXOR 3344'),
      (3, 3, '0003-2026', 'CARROCERIA_MONTADA', 28, 'HINO', 'GH 500'),
      (4, 4, '0004-2026', 'CARROCERIA_MONTADA', -3, 'HYUNDAI', 'HD 120'),
      (6, 6, '0006-2026', 'SEMIRREMOLQUE', 45, null, null)
    ) as c(ot, cot, numero, tipo, entrega, marca, modelo)
  loop
    v_ruta := 'ot/' || v_ot[v_c.ot] || '/' || gen_random_uuid() || '.pdf';
    perform pg_temp.demo_archivo('adjuntos-ot', v_ruta, v_adm, 'application/pdf');
    perform public.cargar_codigo_y_ot_de_cotizacion(v_cot[v_c.cot], v_ot[v_c.ot], v_cod[v_c.ot], v_c.numero,
      v_c.tipo::public.tipo_unidad_carroceria, v_hoy + v_c.entrega, v_ruta, 'OT ' || v_c.numero || '.pdf', 4096,
      v_c.marca, v_c.modelo, case when v_c.ot = 6 then 1 end);
  end loop;

  perform pg_temp.demo_como(v_adm);
  set local role authenticated;
  update public.ordenes_trabajo o
     set prioridad = x.prioridad::public.prioridad_ot,
         fecha_inicio_programada = pg_temp.demo_habil(x.inicio), fecha_fin_programada = v_hoy + x.fin,
         especificaciones_tecnicas = x.especificaciones
    from (values
      (v_ot[1], 'ALTA', 44, 10,
       E'Largo 5.60 m, ancho 2.40 m, alto 1.55 m.\nPiso en Hardox 450 de 8 mm, laterales en A36 de 6 mm.\nCompuerta trasera con seguros hidráulicos.\nPistón telescópico de 5 etapas.\nPintura: base epóxica y acabado poliuretano rojo institucional.'),
      (v_ot[2], 'NORMAL', 40, -5,
       E'Cambio del piso por Hardox 450 de 8 mm.\nRefuerzo de laterales con perfiles de 4 mm.\nCambio de seguros de la compuerta.'),
      (v_ot[3], 'URGENTE', 36, 25,
       E'Furgón liso de 6.20 x 2.45 x 2.40 m.\nPuerta lateral de 1.20 m y puertas posteriores de dos hojas.\nPiso de madera tornillo con refuerzo de ángulo.\nLuces LED perimétricas.'),
      (v_ot[4], 'NORMAL', 32, -5,
       E'Plataforma de 5.00 x 2.40 m en A36.\nBarandas abatibles de 0.60 m en tubo de 100 x 50.\nGanchos de amarre a cada lado.\nPintura negra en el chasis y gris en las barandas.'),
      (v_ot[6], 'NORMAL', -5, 40,
       E'Semirremolque tolva de 3 ejes, piso semicircular en Hardox 450 de 6 mm.\nSuspensión neumática y frenos ABS.\nCompuerta de descarga posterior.')
    ) as x(id, prioridad, inicio, fin, especificaciones)
   where o.id = x.id;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 5 then
    raise exception 'Venta y OT: la política de órdenes ya no deja a Administración completar las OT (completó % de 5).', v_n;
  end if;

  -- Ventas completa la placa y los datos del vehículo que el cliente trajo.
  perform pg_temp.demo_como(v_ven);
  set local role authenticated;
  update public.unidades u
     set placa = x.placa, tipo_vehiculo = x.tipo::public.tipo_vehiculo, anio = x.anio, numero_chasis = x.chasis,
         capacidad_toneladas = x.ton, color = x.color
    from (values
      ('VPP_CM_N3_10_26/41', 'V2G-841', 'VOLQUETE', 2021, '9BVRW40A0000000X1', 30, 'BLANCO'),
      ('REP_CM_N3_10_26/42', 'C4L-118', 'VOLQUETE', 2019, 'WDB95832100000X03', 25, 'AMARILLO'),
      ('FUL_CM_N3_10_26/43', 'F3P-772', 'CAMION',   2021, 'JHDGH8JM00000X005', 12, 'BLANCO'),
      ('PLA_CM_N3_10_26/44', 'G9K-284', 'CAMION',   2023, 'KMFGA17JP0000X006',  8, 'AZUL')
    ) as x(codigo, placa, tipo, anio, chasis, ton, color)
   where u.codigo_interno = x.codigo;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 4 then
    raise exception 'Venta y OT: la política de unidades ya no deja a Ventas completar la placa (completó % de 4).', v_n;
  end if;

  -- La reparación del remolque de una persona natural: no tiene cotización,
  -- Administración la registra con el PDF de su papel y espera la aprobación de
  -- Gerencia.
  v_ruta := 'ot/' || v_ot[5] || '/' || gen_random_uuid() || '.pdf';
  perform pg_temp.demo_archivo('adjuntos-ot', v_ruta, v_adm, 'application/pdf');
  perform public.registrar_orden_sin_cotizacion(v_ot[5], '0005-2026', v_cli[5],
    (select id from public.unidades where placa = 'H5R-903'), v_sede,
    (select id from public.tipos_carroceria where codigo = 'BAR'), 'REPARACION', 'BAJA',
    'Reparación de estructura y cambio de barandas del remolque',
    E'Enderezar el larguero izquierdo.\nCambiar las cuatro barandas por tubo de 100 x 50.\nPintura del chasis.',
    v_hoy + 3, v_hoy + 12, v_hoy + 14, null, 'El cliente trae el remolque el lunes.', v_ruta, 'OT 0005-2026.pdf', 4096);

  -- --------------------------------------------------------- el taller
  -- Antes de que el taller empiece, Diseño reparte la OT en etapas por área de
  -- la planta (habilitado, ensamblaje y pintura), con su peso, y Administración le pone inicio y fin a cada una, seguidas
  -- entre el inicio y el fin de la orden.
  for v_id in select unnest(array[v_ot[1], v_ot[2], v_ot[3], v_ot[4], v_ot[6]]) loop
    perform pg_temp.demo_como(v_dis);
    perform public.guardar_etapas_libres(v_id, (
      select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'nombre', e.nombre,
                                          'area_id', (select id from public.areas where codigo = e.area), 'peso_pct', e.peso)
                       order by e.n)
        from (values (1, 'Habilitado', 'MTZ', 30), (2, 'Ensamblaje', 'PRD', 45), (3, 'Arenado y pintura', 'ACB', 25))
             as e(n, nombre, area, peso)),
      null);
    perform pg_temp.demo_como(v_adm);
    for v_e in
      select e.id, o.fecha_inicio_programada as ini, o.fecha_fin_programada as fin,
             sum(e.peso_pct) over (order by e.orden_secuencia) as hasta, e.peso_pct
        from public.ot_etapas e join public.ordenes_trabajo o on o.id = e.orden_id
       where e.orden_id = v_id
       order by e.orden_secuencia
    loop
      perform public.programar_etapa_administracion(v_e.id,
        v_e.ini + floor((v_e.fin - v_e.ini) * (v_e.hasta - v_e.peso_pct) / 100)::int,
        v_e.ini + floor((v_e.fin - v_e.ini) * v_e.hasta / 100)::int);
    end loop;
  end loop;

  -- El taller ya no espera a nadie para empezar: cada OT pasa sola a «En
  -- proceso» con el primer registro de su área (más abajo, cuando Maestranza
  -- marca el inicio de su etapa). «Programada» sigue siendo un paso a mano, de
  -- la jefatura de taller, que la demostración no tiene: los semirremolques,
  -- que todavía no entran al taller, van con la sesión del administrador.
  perform pg_temp.demo_como(v_admin);
  update public.ordenes_trabajo set estado = 'PROGRAMADA' where id = v_ot[6];

  -- La ficha de taller de cada OT en el taller; la de la tolva, a medio llenar:
  -- medidas tomadas, media lista de verificación marcada y los accesorios ya
  -- montados con su V°B°. Diseño la arma (`diseno.planos`) y la llena
  -- Administración (`ordenes.editar`), como en la pantalla; cada paso cuenta
  -- las filas: una política que no la deje escribir no pasa en silencio.
  perform pg_temp.demo_como(v_dis);
  for v_id in select unnest(array[v_ot[1], v_ot[2], v_ot[3], v_ot[4], v_ot[6]]) loop
    perform public.armar_ficha_ot(v_id);
  end loop;
  perform pg_temp.demo_como(v_adm);
  set local role authenticated;
  update public.ordenes_trabajo
     set largo_m = 5.60, ancho_m = 2.40, alto_m = 1.55,
         capacidad_carga = '18 M3', ruedas = '10 ruedas',
         tipo_llantas = '295/80 R22.5', cantidad_ejes = 3,
         tipo_suspension = 'Muelles reforzados',
         colores = 'Cabina blanca, tolva rojo institucional',
         caracteristicas_especiales = 'Compuerta posterior con apertura mecánica automática. '
                                      || 'Visera protectora de cabina en plancha de 2.5 mm.',
         encargado_produccion_id = v_sup_prd
   where id = v_ot[1];
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception 'Venta y OT: la política de órdenes ya no deja a Administración llenar la ficha de taller.';
  end if;
  insert into public.ot_repuestos (orden_id, orden, cantidad, descripcion, marca)
  values (v_ot[1], 1, 2, 'Pistón hidráulico telescópico de repuesto', 'HYVA'),
         (v_ot[1], 2, 4, 'Faro lateral LED 24V',                     'HELLA'),
         (v_ot[1], 3, 1, 'Kit de mangueras hidráulicas',             'PARKER');
  -- La lista de pasos ya no la arma `armar_ficha_ot` (migración 20260928131100):
  -- la escribe Administración paso por paso, como «Agregar paso» de la ficha;
  -- aquí, la de su tipo de carrocería, con el responsable de los ocho primeros.
  insert into public.ot_verificaciones (orden_id, numero, descripcion, responsable_id)
  select v_ot[1], p.numero, p.descripcion, case when p.numero <= 8 then v_sup_prd end
    from public.plantillas_verificacion p
   where p.tipo_carroceria_id = (select tipo_carroceria_id from public.ordenes_trabajo where id = v_ot[1])
   order by p.numero;
  get diagnostics v_n = row_count;
  if v_n < 9 then
    raise exception 'Venta y OT: Administración no pudo escribir los pasos de verificación de la tolva (escribió % de al menos 9).', v_n;
  end if;
  update public.ot_verificaciones
     set observaciones = 'Falta el sello de la válvula; se pidió al proveedor.'
   where orden_id = v_ot[1] and numero = 9;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then
    raise exception 'Venta y OT: la política de la ficha ya no deja a Administración anotar la observación de un paso.';
  end if;
  -- El V°B° de los accesorios ya montados va más abajo, después de que el
  -- taller empezó: un visto bueno también cuenta como registro del taller, y
  -- el primero de la tolva fue el inicio del habilitado, no este.

  -- Los pasos quedan sin V°B°: el disparador solo se lo acepta a Supervisión,
  -- que hoy no ve la OT (no tiene `ordenes.ver`) y ya no tiene el botón desde
  -- la migración 20261016120000. Lo que la aplicación no deja hacer, la
  -- demostración no lo muestra hecho (hueco anotado en la skill `esquema`).

  -- ------------------------------------------------------- Diseño por código
  -- Recursos Humanos reparte el trabajo de cada código entre las áreas
  -- (habilitado en Maestranza, ensamblaje en Producción) con su fecha
  -- comprometida (migración 20261201300000). Diseño sube los planos de cada
  -- área y la lista de materiales, y manda al corte los DXF. Los
  -- semirremolques recién llegan: Diseño todavía les debe todo.
  perform pg_temp.demo_como(v_dis);
  -- El colaborador entra al equipo de Diseño de cada OT en taller (pestaña
  -- Planos): sin eso no puede anotar sus actividades del informe semanal.
  set local role authenticated;
  insert into public.ot_equipo_diseno (orden_id, nombre, funcion)
  select x, 'IVÁN PALOMINO', 'COLABORADOR' from unnest(array[v_ot[1], v_ot[2], v_ot[3], v_ot[4]]) x;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 4 then
    raise exception 'Venta y OT: la política del equipo de Diseño ya no deja a Diseño armarlo (entraron % de 4).', v_n;
  end if;
  for v_c in
    select * from (values
      (1, 44, 30, 30, -8), (2, 40, 30, 30, 5), (3, 36, -3, -4, -20), (4, 32, 24, 23, 10)
    ) as c(ot, hab_ini, hab_fin, ens_ini, ens_fin)
  loop
    perform pg_temp.demo_como(v_rrh);
    perform public.par_de_etapas_codigo(v_cod[v_c.ot], null);
    for v_e in select id, nombre, area_id from public.codigo_etapas where codigo_interno = v_cod[v_c.ot] and quitada_en is null loop
      perform public.guardar_etapa_codigo(v_e.id, v_cod[v_c.ot], v_e.nombre, v_e.area_id,
        case when v_e.area_id = v_mtz then pg_temp.demo_habil(v_c.hab_ini) else pg_temp.demo_habil(v_c.ens_ini) end,
        case when v_e.area_id = v_mtz then pg_temp.demo_habil(v_c.hab_fin) else pg_temp.demo_habil(v_c.ens_fin) end);
    end loop;
  end loop;
  -- La etapa de pintura también la da Recursos Humanos, a Acabados: la de la
  -- plataforma y la de la tolva. Va antes de que las áreas marquen las suyas:
  -- con ella puesta, el código de la plataforma no llega al 100 % (y su OT no
  -- se termina sola) al cerrar el ensamblaje.
  perform pg_temp.demo_como(v_rrh);
  v_acb4 := public.guardar_etapa_codigo(null, v_cod[4], 'Arenado y pintura', v_acb, pg_temp.demo_habil(10), pg_temp.demo_habil(5));
  perform public.guardar_etapa_codigo(null, v_cod[1], 'Arenado y pintura', v_acb, pg_temp.demo_habil(0) + 4, v_hoy + 9);
  perform pg_temp.demo_como(v_dis);

  -- Los planos: el de habilitado para Maestranza y el de ensamblaje para
  -- Producción. El de la tolva tuvo una segunda revisión.
  for v_c in
    select * from (values
      (1, 'P-01', 'Habilitado de piso, laterales y frontal', 'MTZ'),
      (1, 'P-02', 'Ensamble de la tolva y compuerta', 'PRD'),
      (2, 'P-01', 'Despiece del piso nuevo y refuerzos', 'MTZ'),
      (3, 'P-01', 'Habilitado de paneles y marcos del furgón', 'MTZ'),
      (3, 'P-02', 'Ensamble de la caja y puertas', 'PRD'),
      (4, 'P-01', 'Habilitado de la plataforma y barandas', 'MTZ'),
      (4, 'P-02', 'Ensamble de la plataforma', 'PRD')
    ) as c(ot, numero, nombre, area)
  loop
    v_id := gen_random_uuid();
    v_id2 := gen_random_uuid();
    perform pg_temp.demo_archivo('planos-codigo', v_id || '/' || v_id2 || '.pdf', v_dis, 'application/pdf');
    perform pg_temp.demo_como(v_dis);
    perform public.registrar_plano_codigo(v_id, v_id2, v_cod[v_c.ot], v_c.numero, v_c.nombre,
      (select id from public.areas where codigo = v_c.area), null,
      replace(v_cod[v_c.ot], '/', '-') || ' ' || v_c.numero || '.pdf', case v_c.area when 'MTZ' then 30 else 40 end);
    -- El área lo recibe (el ensamblaje del furgón todavía no le toca).
    if not (v_c.ot = 3 and v_c.area = 'PRD') then
      perform pg_temp.demo_como(case v_c.area when 'MTZ' then v_sup_mtz else v_sup_prd end);
      perform public.recibir_plano_codigo(v_id2);
    end if;
    if v_c.ot = 1 and v_c.numero = 'P-01' then
      v_id2 := gen_random_uuid();
      perform pg_temp.demo_archivo('planos-codigo', v_id || '/' || v_id2 || '.pdf', v_dis, 'application/pdf');
      perform pg_temp.demo_como(v_dis);
      perform public.subir_revision_plano(v_id, v_id2,
        'El frontal sube 10 cm para la visera de la cabina, como pidió el cliente.',
        replace(v_cod[1], '/', '-') || ' P-01 rev B.pdf');
      perform pg_temp.demo_como(v_sup_mtz);
      perform public.recibir_plano_codigo(v_id2);
    end if;
  end loop;

  -- La lista de materiales (el metrado) de la tolva y de la plataforma: lo que
  -- el taller pide para esos códigos tiene que caber en ella.
  perform pg_temp.demo_como(v_dis);
  for v_c in
    select * from (values
      (1, 'PL-HRD-8', 1450), (1, 'PL-A36-6', 1820), (1, 'TUB-100x50', 36), (1, 'ANG-2X2', 24), (1, 'PIS-HID-5', 1),
      (1, 'ELE-7018', 45), (1, 'DIS-CORTE', 10), (1, 'DIS-DESB', 12), (1, 'PIN-BASE', 8), (1, 'THI-ACR', 6), (1, 'PIN-ESM', 5),
      (4, 'PL-A36-4', 980), (4, 'TUB-100x50', 48), (4, 'ANG-2X2', 30), (4, 'ALA-MIG', 15), (4, 'PIN-ESM', 4),
      (4, 'ELE-7018', 25), (4, 'DIS-CORTE', 12)
    ) as c(ot, material, cantidad)
  loop
    perform public.guardar_material_codigo(null, v_cod[v_c.ot], (select id from public.materiales where codigo = v_c.material),
      v_c.cantidad, null, null);
  end loop;

  -- Un envío de DXF al corte para la tolva y otro para el furgón.
  for v_c in
    select * from (values
      (1, 'Corte de planchas del piso y laterales', array['piso-hardox.dxf', 'laterales-a36.dxf']),
      (3, 'Corte de paneles del furgón', array['paneles-laterales.dxf', 'techo.dxf', 'marcos-puerta.dxf'])
    ) as c(ot, descripcion, archivos)
  loop
    v_env := gen_random_uuid();
    for v_i in 1..cardinality(v_c.archivos) loop
      v_id := gen_random_uuid();
      perform pg_temp.demo_archivo('dxf-codigo', v_id || '.dxf', v_dis, 'application/dxf');
      perform pg_temp.demo_como(v_dis);
      perform public.registrar_dxf_codigo(v_id, v_cod[v_c.ot], v_c.descripcion, v_c.archivos[v_i], v_env);
    end loop;
  end loop;

  -- Cada área marca sus etapas: la tolva terminó el habilitado y está en
  -- ensamblaje; la repotenciación quedó a medio ensamblar cuando se pausó; el
  -- furgón está en habilitado; la plataforma terminó las dos y Acabados ya la
  -- pinta. Con la primera marca de cada código (el inicio del habilitado, que
  -- pone Maestranza) su OT pasa sola de «Aprobada» a «En proceso»: nadie le
  -- cambia el estado a mano, y el historial dice con qué registro empezó.
  for v_c in
    select * from (values
      (1, 'MTZ', 44, 31, null::text),
      (1, 'PRD', 29, null, null),
      (2, 'MTZ', 40, 32, null),
      (2, 'PRD', 28, null, null),
      (3, 'MTZ', 30, null, null),
      (4, 'MTZ', 32, 25, null),
      (4, 'PRD', 23, 11, 'Se esperó dos días el tubo de las barandas.')
    ) as c(ot, area, inicio, fin, nota)
  loop
    select e.id into v_id from public.codigo_etapas e
      join public.areas a on a.id = e.area_id
     where e.codigo_interno = v_cod[v_c.ot] and a.codigo = v_c.area and e.quitada_en is null and not e.de_area;
    perform pg_temp.demo_como(case v_c.area when 'MTZ' then v_sup_mtz else v_sup_prd end);
    perform public.marcar_etapa_codigo(v_id, 'INICIO', pg_temp.demo_habil(v_c.inicio), null);
    if v_c.fin is not null then
      perform public.marcar_etapa_codigo(v_id, 'FIN', pg_temp.demo_habil(v_c.fin), v_c.nota);
    end if;
  end loop;
  -- Acabados empezó la pintura de la plataforma. Su etapa sigue abierta: la
  -- cierra cuando Calidad levanta la observación de la pintura (sección «taller
  -- y documentos»), y con eso el código llega al 100 % y la OT queda terminada.
  perform pg_temp.demo_como(v_sup_acb);
  perform public.marcar_etapa_codigo(v_acb4, 'INICIO', pg_temp.demo_habil(10), null);
  select count(*) into v_n from public.ordenes_trabajo
   where id in (v_ot[1], v_ot[2], v_ot[3], v_ot[4]) and estado = 'EN_PROCESO' and estado_segun = 'PRIMER_REGISTRO';
  if v_n <> 4 then
    raise exception 'Venta y OT: las OT ya no pasan solas a «En proceso» con el primer registro del taller (pasaron % de 4).', v_n;
  end if;

  -- La repotenciación se quedó sin plancha: Administración la pausa (la pausa
  -- es suya, con `ordenes.pausar`), y eso no cambia de dónde salió su estado.
  perform pg_temp.demo_como(v_adm);
  set local role authenticated;
  update public.ordenes_trabajo
     set estado = 'PAUSADA', motivo_pausa = 'Se agotó la plancha Hardox de 8 mm; el proveedor confirma entrega en 5 días'
   where id = v_ot[2];
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then
    raise exception 'Venta y OT: la política de órdenes ya no deja a Administración pausar la OT.';
  end if;

  -- Y anteayer dio el V°B° de los tres primeros accesorios de la tolva, ya
  -- montados.
  perform pg_temp.demo_como(v_adm);
  set local role authenticated;
  update public.ot_accesorios
     set verificado = true, verificado_en = pg_temp.demo_en(2, '11:00'), verificado_por = v_adm
   where orden_id = v_ot[1]
     and id in (select id from public.ot_accesorios where orden_id = v_ot[1] order by orden limit 3);
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 3 then
    raise exception 'Venta y OT: la política de la ficha ya no deja a Administración dar el V°B° de los accesorios (dio % de 3).', v_n;
  end if;

  -- La hoja de cada área en la OT: el supervisor pone su tarea en la etapa de
  -- su área, y lo que se avanzó cada día lo reporta la jefatura de taller, con
  -- la foto (la supervisión no ve las OT: lleva su avance en el reporte diario
  -- de su código). La demostración no tiene esa jefatura: el reporte va con la
  -- sesión del administrador. La hoja de la plataforma quedó completa; el
  -- último avance de pintura es del día en que se corrigió lo que observó
  -- Calidad. La OT no se termina por la hoja: termina sola cuando Maestranza,
  -- Producción y Acabados cierran la etapa de su código.
  for v_c in
    select * from (values
      (4, 'MTZ', 'Habilitado de la plataforma y las barandas', array[30, 25], array[50, 50]),
      (4, 'PRD', 'Ensamble de la plataforma', array[22, 16, 11], array[40, 30, 30]),
      (4, 'ACB', 'Arenado y pintura', array[6, 5, 4], array[50, 40, 10])
    ) as c(ot, area, tarea, dias, avances)
  loop
    v_unidad := case v_c.area when 'MTZ' then v_sup_mtz when 'PRD' then v_sup_prd else v_sup_acb end;
    perform pg_temp.demo_como(v_unidad);
    v_id := gen_random_uuid();
    select e.id into v_id2 from public.ot_etapas e join public.areas a on a.id = e.area_id
     where e.orden_id = v_ot[v_c.ot] and a.codigo = v_c.area;
    set local role authenticated;
    insert into public.ot_actividades (id, orden_id, area_id, etapa_id, nombre, peso_pct, orden_secuencia, creado_por)
    values (v_id, v_ot[v_c.ot], (select id from public.areas where codigo = v_c.area), v_id2, v_c.tarea, 100, 1, v_unidad);
    reset role;
    for v_i in 1..cardinality(v_c.dias) loop
      v_ruta := pg_temp.demo_subir('fotos-avance', 'ot/' || v_ot[v_c.ot] || '/taller', v_admin, 'jpg');
      perform pg_temp.demo_como(v_admin);
      set local role authenticated;
      insert into public.ot_actividad_avances (actividad_id, orden_id, fecha, avance_pct, nota, foto_ruta, reportado_por)
      values (v_id, v_ot[v_c.ot], pg_temp.demo_habil(v_c.dias[v_i]), v_c.avances[v_i],
              case when v_i = cardinality(v_c.dias) and v_c.avances[v_i] + coalesce((select sum(x) from unnest(v_c.avances[1:v_i - 1]) x), 0) = 100
                   then 'Tarea terminada.' else 'Avance del día.' end,
              v_ruta, v_admin);
      reset role;
    end loop;
  end loop;

  -- Solo en la demostración: lo de este bloque no nació hoy. Cada paso va a su
  -- día de la historia (en días hábiles hacia atrás): el cliente se registró
  -- antes de cotizar, la cotización se subió en la mañana y Gerencia la revisó
  -- al día siguiente, la OT se cargó dos días después de aprobada, Diseño puso
  -- las etapas al otro día y el taller la empezó cuando la programó. Con
  -- `session_replication_role = replica` no corren los disparadores (los que
  -- congelan lo registrado): por eso va al final y solo toca fechas.
  v_avisos := array(select id from public.notificaciones where creado_en >= now());
  perform set_config('session_replication_role', 'replica', true);
  update public.clientes set creado_en = pg_temp.demo_en(case when tipo_documento = 'DNI' then 4 else 50 end, '10:00')
   where id = any (v_cli);
  update public.contactos_cliente k set creado_en = c.creado_en + interval '10 minutes'
    from public.clientes c where c.id = k.cliente_id and k.creado_en >= now();
  update public.unidades set creado_en = pg_temp.demo_en(case placa when 'H5R-903' then 4 else 50 end, '10:30')
   where placa in ('B7T-329', 'D8M-506', 'H5R-903');
  update public.cotizaciones_pdf c
     set creado_en = pg_temp.demo_en(x.sube, '10:00'),
         archivo_subido_en = pg_temp.demo_en(coalesce(x.corrige, x.sube), case when x.corrige is null then time '10:00' else time '15:00' end),
         revisado_en = case when c.revisado_en is not null then pg_temp.demo_en(x.revisa, '09:30') end,
         anulado_en = case when c.anulado_en is not null then pg_temp.demo_en(x.anula, '12:00') end
    from (values (1, 48, 47, null::int, null::int), (2, 44, 43, null, null), (3, 40, 39, null, null), (4, 36, 35, null, null),
                 (5, 30, 29, null, null), (6, 12, 11, null, null), (7, 10, 9, 6, null), (8, 8, 7, null, 4),
                 (9, 2, null, null, null), (10, 0, null, null, null)) as x(n, sube, revisa, corrige, anula)
   where c.id = v_cot[x.n];
  -- La de hoy, en la mañana.
  update public.cotizaciones_pdf set creado_en = now() - interval '3 hours', archivo_subido_en = now() - interval '3 hours'
   where id = v_cot[10];
  update public.cotizaciones_pdf_versiones v
     set subido_en = pg_temp.demo_en(10, '10:00'), rechazado_en = pg_temp.demo_en(9, '09:30'), creado_en = pg_temp.demo_en(6, '15:00')
   where v.cotizacion_id = v_cot[7];
  update public.cotizaciones_pdf_igv i set creado_en = c.creado_en, confirmado_en = c.creado_en
    from public.cotizaciones_pdf c where c.id = i.cotizacion_id and i.cotizacion_id = any (v_cot);
  -- El inicio real ya lo puso el sistema, con la fecha del registro que inició
  -- cada OT (la primera etapa que marcó su área): se deja ese día, a las ocho.
  update public.ordenes_trabajo o
     set creado_en = pg_temp.demo_en(x.carga, '11:00'),
         fecha_registro = (pg_temp.demo_en(x.carga, '11:00') at time zone 'America/Lima')::date,
         fecha_inicio_real = ((o.fecha_inicio_real at time zone 'America/Lima')::date + time '08:00') at time zone 'America/Lima'
    from (values (1, 46), (2, 42), (3, 38), (4, 34), (5, 3), (6, 2)) as x(n, carga)
   where o.id = v_ot[x.n];
  -- La unidad que nace con la OT (y su alta con el código en la auditoría, que
  -- el recorrido de la cotización lee para saber desde cuándo espera) es de
  -- ese día; lo que Ventas le completó, de una hora después.
  update public.unidades u set creado_en = o.creado_en
    from public.ordenes_trabajo o where o.unidad_id = u.id and o.id = any (v_ot) and u.creado_en >= now();
  update public.audit_log a
     set creado_en = u.creado_en + case when a.accion = 'INSERT' then interval '0' else interval '1 hour' end
    from public.unidades u
   where a.tabla = 'unidades' and a.registro_id = u.id and a.creado_en >= now()
     and u.id in (select o.unidad_id from public.ordenes_trabajo o where o.id = any (v_ot));
  update public.ot_adjuntos a set creado_en = o.creado_en from public.ordenes_trabajo o
   where o.id = a.orden_id and a.orden_id = any (v_ot);
  update public.ot_etapas e set creado_en = o.creado_en + interval '1 day'
    from public.ordenes_trabajo o where o.id = e.orden_id and e.orden_id = any (v_ot);
  update public.ot_accesorios a set creado_en = o.creado_en + interval '1 day 2 hours'
    from public.ordenes_trabajo o where o.id = a.orden_id and a.orden_id = any (v_ot) and a.creado_en >= now();
  update public.ot_repuestos a set creado_en = o.creado_en + interval '1 day 2 hours'
    from public.ordenes_trabajo o where o.id = a.orden_id and a.orden_id = any (v_ot);
  update public.ot_equipo_diseno a set creado_en = o.creado_en + interval '1 day 3 hours'
    from public.ordenes_trabajo o where o.id = a.orden_id and a.orden_id = any (v_ot);
  update public.ot_verificaciones a set creado_en = o.creado_en + interval '1 day 2 hours'
    from public.ordenes_trabajo o where o.id = a.orden_id and a.orden_id = any (v_ot) and a.creado_en >= now();
  update public.ot_bitacora b
     set creado_en = case
           when b.tipo_evento = 'CREACION' then o.creado_en
           when b.descripcion like 'Etapa agregad%' then o.creado_en + interval '1 day'
           when b.descripcion like 'Etapa modificad%' then o.creado_en + interval '1 day 1 hour'
           when b.descripcion like '%→ PROGRAMADA' then o.creado_en + interval '1 day 3 hours'
           -- La OT que el taller inició: el paso y su porqué («El estado salió
           -- de lo registrado…»), a la hora en que empezó.
           when b.descripcion like '%→ EN_PROCESO'
                or (b.datos->>'automatico' = 'true' and b.datos->>'estado_nuevo' = 'EN_PROCESO')
             then coalesce(o.fecha_inicio_real, o.creado_en + interval '2 days')
           when b.tipo_evento = 'PAUSA' or b.descripcion like '%→ PAUSADA' then pg_temp.demo_en(9, '10:00')
           else o.creado_en + interval '1 day 3 hours' end
    from public.ordenes_trabajo o
   where o.id = b.orden_id and b.orden_id = any (v_ot) and b.creado_en >= now()
     and not pg_temp.demo_de_la_hoja(b.tipo_evento::text, b.etapa_id, b.descripcion, b.datos);
  -- Desde cuándo está cada OT en su estado: desde su último cambio (la que
  -- nunca cambió no lo lleva).
  update public.ordenes_trabajo o
     set estado_desde = (select max(b.creado_en) from public.ot_bitacora b
                          where b.orden_id = o.id and b.tipo_evento in ('CAMBIO_ESTADO', 'PAUSA', 'REANUDACION')
                            and b.datos ? 'estado_nuevo' and not (b.datos ? 'etapa') and b.etapa_id is null)
   where o.id = any (v_ot) and o.estado_desde is not null;
  update public.ot_actividad_avances set creado_en = (fecha + time '17:30') at time zone 'America/Lima'
   where orden_id = any (v_ot) and creado_en >= now();
  update public.ot_actividades a
     set creado_en = coalesce((select min(x.creado_en) - interval '1 hour' from public.ot_actividad_avances x where x.actividad_id = a.id),
                              now() - interval '6 hours')
   where a.orden_id = any (v_ot) and a.creado_en >= now();
  update public.ot_etapas e
     set fecha_inicio_real = case when e.fecha_inicio_real is not null then
           (select (min(x.fecha) + time '08:00') at time zone 'America/Lima' from public.ot_actividad_avances x
              join public.ot_actividades a on a.id = x.actividad_id where a.etapa_id = e.id) end,
         fecha_fin_real = case when e.fecha_fin_real is not null then
           (select (max(x.fecha) + time '17:30') at time zone 'America/Lima' from public.ot_actividad_avances x
              join public.ot_actividades a on a.id = x.actividad_id where a.etapa_id = e.id) end
   where e.orden_id = any (v_ot);
  -- Lo que la hoja dejó en la bitácora, al día de cada reporte: la etapa
  -- empezada y terminada cuando lo dice ella, su avance a medio camino, y la
  -- tarea y cada reporte a su hora.
  update public.ot_bitacora b
     set creado_en = coalesce(case
           when b.descripcion like '%fecha_fin_real%' or b.datos->>'estado_nuevo' = 'TERMINADA' then e.fecha_fin_real
           when b.descripcion like '%fecha_inicio_real%' or b.datos->>'estado_nuevo' = 'EN_PROCESO' then e.fecha_inicio_real
           -- Un avance a medio camino: el reporte que dejó la etapa en esa cifra
           -- (el que no la empezó ni la terminó).
           else (select x.creado_en from public.ot_actividad_avances x join public.ot_actividades a on a.id = x.actividad_id
                  where a.etapa_id = e.id order by x.fecha desc offset 1 limit 1) end,
         o.fecha_inicio_real, b.creado_en)
    from public.ot_etapas e, public.ordenes_trabajo o
   where o.id = b.orden_id and e.id = coalesce(b.etapa_id, (b.datos->>'registro_id')::uuid)
     and b.orden_id = any (v_ot) and b.creado_en >= now()
     and pg_temp.demo_de_la_hoja(b.tipo_evento::text, b.etapa_id, b.descripcion, b.datos);
  update public.ot_bitacora b set creado_en = x.creado_en
    from public.ot_actividad_avances x
   where b.orden_id = any (v_ot) and b.creado_en >= now() and b.datos->>'tabla' = 'ot_actividad_avances'
     and x.id = (b.datos->>'registro_id')::uuid;
  update public.ot_bitacora b set creado_en = a.creado_en
    from public.ot_actividades a
   where b.orden_id = any (v_ot) and b.creado_en >= now() and b.datos->>'tabla' = 'ot_actividades'
     and a.id = (b.datos->>'registro_id')::uuid;
  -- Lo de Diseño de cada código: las etapas al día siguiente de la OT, los
  -- planos y la lista de materiales dos días después, recibidos al otro día.
  update public.codigo_etapas e set creado_en = o.creado_en + interval '1 day'
    from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
   where u.codigo_interno = e.codigo_interno and e.creado_en >= now() and o.id = any (v_ot) and not e.de_area;
  update public.codigo_etapas e
     set creado_en = case when e.inicio_real is not null then (e.inicio_real - 1 + time '16:00') at time zone 'America/Lima'
                          else now() - interval '5 hours' end
   where e.de_area and e.creado_en >= now();
  update public.codigo_planos p set creado_en = o.creado_en + interval '2 days'
    from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
   where u.codigo_interno = p.codigo_interno and o.id = any (v_ot) and p.creado_en >= now();
  update public.codigo_plano_revisiones r
     set subido_en = case when r.revision = 1 then p.creado_en else pg_temp.demo_en(35, '15:00') end,
         creado_en = case when r.revision = 1 then p.creado_en else pg_temp.demo_en(35, '15:00') end,
         recibido_en = case when r.recibido_en is null then null
                            when r.revision = 1 then p.creado_en + interval '1 day' else pg_temp.demo_en(35, '17:00') end
    from public.codigo_planos p where p.id = r.plano_id and r.creado_en >= now();
  update public.codigo_materiales m set creado_en = o.creado_en + interval '2 days 1 hour'
    from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
   where u.codigo_interno = m.codigo_interno and o.id = any (v_ot) and m.creado_en >= now();
  update public.codigo_dxf d set subido_en = o.creado_en + interval '3 days'
    from public.unidades u join public.ordenes_trabajo o on o.unidad_id = u.id
   where u.codigo_interno = d.codigo_interno and o.id = any (v_ot) and d.subido_en >= now();

  -- Cada aviso con la hora del paso que anuncia.
  update public.notificaciones n
     set creado_en = case
           when n.titulo like 'Cotización corregida%' then c.archivo_subido_en
           when n.titulo like 'Gerencia rechazó%' then coalesce((select max(v.rechazado_en) from public.cotizaciones_pdf_versiones v
                                                                  where v.cotizacion_id = c.id), c.revisado_en)
           when n.titulo like 'Gerencia anuló%' then c.anulado_en
           when n.titulo like 'Gerencia aprobó%' or n.titulo like 'Cotización aprobada%' then
             coalesce(c.revisado_en, c.creado_en + interval '1 day')
           when n.titulo like 'Tu cotización ya tiene%' then (select min(o.creado_en) from public.ordenes_trabajo o
                                                               where o.cotizacion_pdf_id = c.id)
           when n.titulo like 'Por facturar: %' then (select min(o.creado_en) from public.ordenes_trabajo o
                                                        join public.unidades u on u.id = o.unidad_id
                                                       where o.cotizacion_pdf_id = c.id
                                                         and n.titulo = 'Por facturar: ' || public.normalizar_codigo_interno(u.codigo_interno))
           else c.creado_en end
    from public.cotizaciones_pdf c
   where n.id = any (v_avisos) and n.origen_tabla = 'cotizaciones_pdf' and n.origen_id = c.id;
  update public.notificaciones n set creado_en = o.creado_en
    from public.ordenes_trabajo o
   where n.id = any (v_avisos) and n.origen_tabla = 'ordenes_trabajo' and n.origen_id = o.id;
  update public.notificaciones n
     set creado_en = case when n.titulo like 'Plano recibido%'
                          then (select max(r.recibido_en) from public.codigo_plano_revisiones r where r.plano_id = p.id)
                          when n.titulo like 'Revisión%'
                          then (select max(r.subido_en) from public.codigo_plano_revisiones r where r.plano_id = p.id)
                          else p.creado_en end
    from public.codigo_planos p
   where n.id = any (v_avisos) and n.origen_tabla = 'codigo_planos' and n.origen_id = p.id;
  update public.notificaciones n set creado_en = d.subido_en
    from public.codigo_dxf d where n.id = any (v_avisos) and n.origen_tabla = 'codigo_dxf' and n.origen_id = d.id;
  update public.notificaciones n set creado_en = (e.fin_real + time '17:00') at time zone 'America/Lima'
    from public.codigo_etapas e
   where n.id = any (v_avisos) and n.origen_tabla = 'codigo_etapas' and n.origen_id = e.id and e.fin_real is not null;
  -- Los de Recursos Humanos al área (etapa nueva, su fecha): cuando armó las etapas.
  update public.notificaciones n
     set creado_en = e.creado_en + case when n.titulo like 'Etapa nueva%' then interval '0' else interval '10 minutes' end
    from public.codigo_etapas e
   where n.id = any (v_avisos) and n.origen_tabla = 'codigo_etapas' and n.origen_id = e.id
     and (n.titulo like 'Etapa nueva%' or n.titulo like 'Fecha para%' or n.titulo like 'Cambió la fecha%');
  -- Lo ya atendido va leído; lo que sigue esperando a quien lo recibe, no: las
  -- cotizaciones por revisar, la de dos unidades que espera su segunda OT, la
  -- orden sin cotización por aprobar, el código de los semirremolques y lo que
  -- falta facturar, que se da por leído solo cuando su factura lo cubre.
  update public.notificaciones n
     set leida_en = least(n.creado_en + interval '1 hour', now() - interval '5 minutes')
   where n.id = any (v_avisos) and n.leida_en is null and n.creado_en < now() - interval '2 hours'
     and not (n.origen_tabla = 'cotizaciones_pdf' and n.origen_id in (v_cot[6], v_cot[7], v_cot[9], v_cot[10])
              and (n.titulo like 'Cotización por revisar%' or n.titulo like 'Cotización corregida%'
                   or n.titulo like 'Cotización aprobada: faltan%'))
     and not (n.origen_tabla = 'ordenes_trabajo' and n.origen_id in (v_ot[5], v_ot[6]))
     and n.titulo not like 'Por facturar: %';
  perform set_config('session_replication_role', 'origin', true);
  if exists (select 1 from public.notificaciones n where n.id = any (v_avisos) and n.creado_en >= now()) then
    raise exception 'Venta y OT deja avisos con la hora de la carga: %',
      (select string_agg(distinct n.origen_tabla || ' · ' || n.titulo, ' | ')
         from public.notificaciones n where n.id = any (v_avisos) and n.creado_en >= now());
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- ------------------------------------------------------------------- SSOMA
-- Tres reportes de seguridad (Plan 15, migración 20261125150100), cada uno con
-- la sesión de quien lo reporta: la función da el número RI y anota quién fue.
-- Sin fotos, porque el archivo vive en Storage. El primero se hizo hace tres
-- días, para que la lista muestre desde cuándo espera.
do $$
declare
  v_quien uuid;
  v_id    uuid;
begin
  if exists (select 1 from public.ssoma_reportes) then
    return;
  end if;

  select u.id into v_quien from public.usuarios u where u.correo = 'supervisor@metalworkperusac.com' and u.activo;
  if v_quien is not null then
    perform set_config('request.jwt.claim.sub', v_quien::text, true);
    v_id := gen_random_uuid();
    perform public.ssoma_reportar(v_id, 'INCIDENTE', (select id from public.areas where codigo = 'PRD'),
      'Nave 2, zona de soldadura',
      'Se soltó la manguera del compresor al cambiar de herramienta y golpeó la mesa de trabajo. No había nadie al lado. Se cerró la llave y se retiró la manguera.',
      now() - interval '3 days 2 hours', null, null, '[]'::jsonb);
    -- Solo en la demostración: la fecha del reporte se corre a mano.
    perform set_config('session_replication_role', 'replica', true);
    update public.ssoma_reportes set creado_en = now() - interval '3 days' where id = v_id;
    perform set_config('session_replication_role', 'origin', true);
  end if;

  select u.id into v_quien from public.usuarios u where u.correo = 'almacen@metalworkperusac.com' and u.activo;
  if v_quien is not null then
    perform set_config('request.jwt.claim.sub', v_quien::text, true);
    perform public.ssoma_reportar(gen_random_uuid(), 'CONDICION_INSEGURA', (select id from public.areas where codigo = 'ALM'),
      'Pasillo de planchas, junto al estante 3',
      'Hay aceite derramado en el piso desde la mañana y las planchas apiladas pasan la altura del estante. Se puso un cono, falta limpiar y reacomodar.',
      now() - interval '1 day 4 hours', null, null, '[]'::jsonb);
  end if;

  select u.id into v_quien from public.usuarios u where u.correo = 'supervisor.maestranza@metalworkperusac.com' and u.activo;
  if v_quien is not null then
    perform set_config('request.jwt.claim.sub', v_quien::text, true);
    perform public.ssoma_reportar(gen_random_uuid(), 'ACCIDENTE', (select id from public.areas where codigo = 'MTZ'),
      'Plegadora hidráulica',
      'Al retirar una plancha recién cortada, la rebaba alcanzó al operario. Tenía guantes de badana, no los de corte. Se le llevó al tópico y se paró la plegadora hasta revisar las planchas.',
      now() - interval '5 hours', true, null, '[]'::jsonb);
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- SSOMA 15.2 (migración 20261126151500): la condición insegura de Almacén ya
-- clasificada, con su causa y dos acciones correctivas a cargo de Almacén, una
-- de ellas vencida, para que la lista las ponga arriba. Las encarga la cuenta
-- de administrador de la demostración: aquí todavía no están las del banco.
do $$
declare
  v_admin uuid;
  v_alm   uuid;
  v_rep   uuid;
  v_acc   uuid := gen_random_uuid();
  v_hoy   date := (now() at time zone 'America/Lima')::date;
begin
  if exists (select 1 from public.ssoma_acciones) then
    return;
  end if;
  select u.id into v_admin from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo limit 1;
  select u.id into v_alm from public.usuarios u where u.correo = 'almacen@metalworkperusac.com' and u.activo;
  select id into v_rep from public.ssoma_reportes where tipo = 'CONDICION_INSEGURA' and estado = 'REPORTADO' order by creado_en limit 1;
  if v_admin is null or v_alm is null or v_rep is null then
    return;
  end if;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.ssoma_clasificar(v_rep, 'CONDICION_INSEGURA', null, null,
    'Las planchas se apilan sobre la altura del estante porque falta espacio, y nadie revisa el piso al empezar el turno.');
  perform public.ssoma_crear_accion(gen_random_uuid(), v_rep,
    'Limpiar el aceite del pasillo de planchas y dejar arena absorbente junto al estante 3.', v_alm, v_hoy);
  perform public.ssoma_crear_accion(v_acc, v_rep,
    'Reacomodar las planchas para que no pasen la altura del estante y marcar en el piso el límite de apilado.', v_alm, v_hoy + 5);
  -- Solo en la demostración: la primera acción quedó vencida hace dos días.
  perform set_config('session_replication_role', 'replica', true);
  update public.ssoma_acciones set fecha_limite = v_hoy - 2 where reporte_id = v_rep and id <> v_acc;
  perform set_config('session_replication_role', 'origin', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- El padrón de equipos de la planta (Plan 16). Códigos con la forma de la hoja
-- de máquinas del taller y personas inventadas: unos operativos, uno con
-- observación, dos parados y uno dado de baja, para que Mantenimiento, Almacén
-- y Gerencia tengan qué mirar. El código lo pone la base cuando va vacío.
-- -----------------------------------------------------------------------------
do $$
declare
  e record;
begin
  if exists (select 1 from public.equipos) then
    return;
  end if;
  for e in select * from (values
    ('Máquina de soldar',   'MIG 350 trifásica',            'MILLER',    'MK120455Y', 'MK118820W', 'PRD', 'Nave 1, puesto 3',   'JORGE QUISPE',     'OPERATIVO',       null),
    ('Máquina de soldar',   'MIG 350 trifásica',            'MILLER',    'MK120461Y', 'MK118827W', 'PRD', 'Nave 1, puesto 5',   'LUIS TORRES',      'PARADO',          'No arrastra el alambre: el cabezal se traba.'),
    ('Máquina de soldar',   'Inversora de arco 250 A',      'LINCOLN',   'U1190833',  null,        'MTZ', 'Banco de trabajo 2', null,               'OPERATIVO',       null),
    ('Tronzadora de 14"',   'Tronzadora de disco de 14"',   'DEWALT',    null,        null,        'MTZ', 'Zona de corte',      null,               'OPERATIVO',       null),
    ('Tronzadora de 14"',   'Tronzadora de disco de 14"',   'DEWALT',    null,        null,        'MTZ', 'Zona de corte',      null,               'CON_OBSERVACION', 'La guarda del disco está floja.'),
    ('Rectificadora',       'Rectificadora recta',          'BOSCH',     null,        null,        'ACB', 'Cabina de pintura',  'PEDRO CCAMA',      'OPERATIVO',       null),
    ('Amoladora de 4 1/2"', 'Amoladora angular de 4 1/2"',  'BOSCH',     null,        null,        'PRD', 'Nave 1',             'JORGE QUISPE',     'OPERATIVO',       null),
    ('Amoladora de 4 1/2"', 'Amoladora angular de 4 1/2"',  'BOSCH',     null,        null,        'PRD', 'Nave 1',             'LUIS TORRES',      'OPERATIVO',       null),
    ('Amoladora de 4 1/2"', 'Amoladora angular de 4 1/2"',  'DEWALT',    null,        null,        'PRD', 'Nave 2',             'CONTRATISTA RAMOS','PARADO',          'Se quemó el motor.'),
    ('Amoladora de 4 1/2"', 'Amoladora angular de 4 1/2"',  'DEWALT',    null,        null,        'ALM', 'Estante de herramientas', null,          'OPERATIVO',       null),
    ('Amoladora de 7"',     'Amoladora angular de 7"',      'BOSCH',     null,        null,        'PRD', 'Nave 2',             'CONTRATISTA RAMOS','OPERATIVO',       null),
    ('Amoladora de 7"',     'Amoladora angular de 7"',      'MAKITA',    null,        null,        'ACB', 'Zona de masillado',  'PEDRO CCAMA',      'OPERATIVO',       null),
    ('Taladro',             'Taladro percutor de 1/2"',     'BOSCH',     null,        null,        'PRD', 'Nave 1',             null,               'OPERATIVO',       null),
    ('Taladro',             'Taladro atornillador a batería','BOSCH',    null,        null,        'ALM', 'Estante de herramientas', null,          'OPERATIVO',       null),
    ('Equipo de cómputo',   'Laptop de Diseño',             'LENOVO',    'PF3K7Q2M',  null,        'DIS', 'Oficina de Diseño',  'DISEÑO',           'OPERATIVO',       null)
  ) as t(categoria, descripcion, marca, serie, cabezal, area, ubicacion, a_cargo, estado, nota)
  loop
    insert into public.equipos
      (codigo, descripcion, categoria_id, marca, serie_maquina, serie_cabezal, area_id, ubicacion, a_cargo_de, estado, estado_nota)
    values
      ('', e.descripcion,
       (select id from public.equipo_categorias where nombre = e.categoria),
       e.marca, e.serie, e.cabezal,
       (select id from public.areas where codigo = e.area),
       e.ubicacion, e.a_cargo, e.estado, e.nota);
  end loop;

  -- Uno que ya no existe: no se borra, queda dado de baja con su motivo.
  insert into public.equipos (codigo, descripcion, categoria_id, marca, area_id, ubicacion)
  values ('', 'Amoladora angular de 7"',
          (select id from public.equipo_categorias where nombre = 'Amoladora de 7"'),
          'DEWALT', (select id from public.areas where codigo = 'PRD'), 'Nave 2');
  update public.equipos
     set activo = false, baja_motivo = 'Carcasa rota, no tiene arreglo.'
   where codigo = 'AM-07-03';
end;
$$;

-- -----------------------------------------------------------------------------
-- SSOMA 15.3 (migración 20261126985000): el personal de la planta que lista
-- RR. HH., con nombres y DNI inventados, y dos charlas para que la lista y «No
-- asistieron» tengan qué mostrar: una de este mes con seis de las diez
-- personas y una inducción del mes pasado. Se insertan a mano y no con
-- `ssoma_registrar_charla`, que exige fotos ya subidas a Storage: aquí no hay.
-- -----------------------------------------------------------------------------
do $$
declare
  v_quien uuid;
  v_hoy   date := (now() at time zone 'America/Lima')::date;
  v_charla uuid := gen_random_uuid();
  v_induccion uuid := gen_random_uuid();
begin
  if exists (select 1 from public.ssoma_charlas) then
    return;
  end if;
  select u.id into v_quien
    from public.usuarios u join public.roles r on r.id = u.rol_id
   where r.codigo in ('SSOMA', 'ADMIN') and u.activo
   order by r.codigo = 'SSOMA' desc, u.creado_en
   limit 1;
  if v_quien is null then
    return;
  end if;
  perform set_config('request.jwt.claim.sub', v_quien::text, true);

  if not exists (select 1 from public.trabajadores) then
    insert into public.trabajadores (nombres, apellidos, dni, cargo, area_id)
    select t.nombres, t.apellidos, t.dni, t.cargo, (select id from public.areas where codigo = t.area)
      from (values
        ('JORGE',   'QUISPE MAMANI',   '99999901', 'Soldador',             'PRD'),
        ('LUIS',    'TORRES CHÁVEZ',   '99999902', 'Soldador',             'PRD'),
        ('MARCO',   'HUAMÁN ROJAS',    '99999903', 'Armador',              'PRD'),
        ('PEDRO',   'CCAMA FLORES',    '99999904', 'Pintor',               'ACB'),
        ('RAÚL',    'MENDOZA SALAS',   '99999905', 'Masillador',           'ACB'),
        ('ÓSCAR',   'NÚÑEZ PAREDES',   '99999906', 'Operario de plegadora','MTZ'),
        ('CARLOS',  'VARGAS LEÓN',     '99999907', 'Cortador',             'MTZ'),
        ('ANA',     'RAMOS QUISPE',    '99999908', 'Auxiliar de almacén',  'ALM'),
        ('WILMER',  'CHOQUE APAZA',    '99999909', 'Electricista',         'MNT'),
        ('JULIO',   'PARI CONDORI',    '99999910', 'Ayudante',             'PRD')
      ) as t(nombres, apellidos, dni, cargo, area);
    -- Alguien que se fue hace veinte días: en la lista para marcar va aparte, y
    -- cuenta en «No asistieron» del mes en que estuvo.
    insert into public.trabajadores (nombres, apellidos, dni, cargo, area_id, activo, fecha_ingreso, fecha_baja)
    values ('ELSA', 'ROJAS VERA', '99999911', 'Ayudante', (select id from public.areas where codigo = 'PRD'),
            false, v_hoy - 400, v_hoy - 20);
  end if;

  insert into public.ssoma_charlas (id, tipo, tema, expositor, fecha, creado_por)
  values (v_charla, 'CHARLA', 'Uso correcto de la amoladora y sus guardas', 'Supervisión de SSOMA',
          greatest(date_trunc('month', v_hoy)::date, v_hoy - 3), v_quien),
         (v_induccion, 'INDUCCION', 'Inducción de seguridad para personal nuevo', 'Supervisión de SSOMA',
          (date_trunc('month', v_hoy) - interval '10 days')::date, v_quien);
  insert into public.ssoma_charla_asistentes (charla_id, trabajador_id)
  select v_charla, t.id from public.trabajadores t where t.activo and t.dni in
    ('99999901', '99999902', '99999903', '99999904', '99999906', '99999908');
  insert into public.ssoma_charla_asistentes (charla_id, trabajador_id)
  select v_induccion, t.id from public.trabajadores t where t.activo and t.dni in ('99999909', '99999910');

  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- SSOMA 15.4 (migración 20261126997500): dos puntos propios de un área y dos
-- inspecciones, para que la lista, «Por área» y la ficha tengan qué mostrar:
-- una de Producción con dos hallazgos (una acción vencida y otra en plazo) y
-- una de Almacén con todo conforme. Maestranza queda sin inspeccionar. Con la
-- cuenta de administrador de la demostración: las del banco todavía no están.
-- -----------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_alm   uuid;
  v_prd   uuid := (select id from public.areas where codigo = 'PRD');
  v_almac uuid := (select id from public.areas where codigo = 'ALM');
  v_mtz   uuid := (select id from public.areas where codigo = 'MTZ');
  v_ins   uuid := gen_random_uuid();
  v_hoy   date := (now() at time zone 'America/Lima')::date;
begin
  if exists (select 1 from public.ssoma_inspecciones) then
    return;
  end if;
  select u.id into v_admin from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo limit 1;
  select u.id into v_alm from public.usuarios u where u.correo = 'almacen@metalworkperusac.com' and u.activo;
  if v_admin is null or v_alm is null or v_prd is null or v_almac is null or v_mtz is null then
    return;
  end if;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.ssoma_agregar_punto(gen_random_uuid(), v_prd, 'Máquinas de soldar con su cable de tierra y su pinza en buen estado');
  perform public.ssoma_agregar_punto(gen_random_uuid(), v_mtz, 'Plegadora y guillotina con su parada de emergencia probada');

  perform public.ssoma_registrar_inspeccion(v_ins, v_prd, v_hoy - 6, 'PLANEADA', 'Recorrido con el supervisor del turno.',
    (select jsonb_agg(
       case p.id
         when '5a150001-0000-4000-8000-000000000001' then jsonb_build_object('punto', p.id, 'resultado', 'NO_CONFORME',
           'hallazgo', 'Dos soldadores trabajando sin lentes en la nave 1.',
           'accion', jsonb_build_object('que', 'Entregar lentes a los soldadores de la nave 1 y recordar su uso antes de empezar el turno.',
                                        'responsable', v_alm, 'fecha_limite', v_hoy))
         when '5a150001-0000-4000-8000-000000000004' then jsonb_build_object('punto', p.id, 'resultado', 'NO_CONFORME',
           'hallazgo', 'El extintor de la columna 4 está tapado por parihuelas y con la carga vencida.',
           'accion', jsonb_build_object('que', 'Despejar el acceso al extintor de la columna 4 y mandarlo a recargar.',
                                        'responsable', v_alm, 'fecha_limite', v_hoy + 4))
         when '5a150001-0000-4000-8000-000000000009' then jsonb_build_object('punto', p.id, 'resultado', 'NO_APLICA')
         else jsonb_build_object('punto', p.id, 'resultado', 'CONFORME')
       end)
       from public.ssoma_lista_puntos p where p.activo and (p.area_id is null or p.area_id = v_prd)));
  perform public.ssoma_registrar_inspeccion(gen_random_uuid(), v_almac, v_hoy - 20, 'NO_PLANEADA', null,
    (select jsonb_agg(jsonb_build_object('punto', p.id, 'resultado', 'CONFORME'))
       from public.ssoma_lista_puntos p where p.activo and (p.area_id is null or p.area_id = v_almac)));

  -- Solo en la demostración: la primera acción quedó vencida hace dos días.
  perform set_config('session_replication_role', 'replica', true);
  update public.ssoma_acciones a set fecha_limite = v_hoy - 2
    from public.ssoma_inspeccion_respuestas r
   where r.id = a.respuesta_id and r.inspeccion_id = v_ins and r.punto_id = '5a150001-0000-4000-8000-000000000001';
  perform set_config('session_replication_role', 'origin', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- SSOMA 15.5 (migración 20261126999100): salidas del almacén de EPP y a quién
-- le tocó cada equipo, para que «Por renovar», «Por persona», «Salidas de
-- Almacén» y la hoja de una persona tengan qué mostrar: cascos vencidos y uno
-- ya renovado, guantes por vencer, lentes a medio repartir, respiradores sin
-- repartir y unas lunas que no van por persona. Las salidas se insertan a mano
-- y no con `registrar_salida_material`, que exige una foto ya subida a Storage.
-- Con la cuenta de administrador de la demostración: las del banco todavía no están.
-- -----------------------------------------------------------------------------
do $$
declare
  v_admin  uuid;
  v_alm    uuid;
  v_hoy    date := (now() at time zone 'America/Lima')::date;
  v_casco  uuid := (select id from public.materiales where codigo = 'EP-PC-CA-PO-00021');
  v_guante uuid := (select id from public.materiales where codigo = 'EP-PM-GU-CU-00002');
  v_lente  uuid := (select id from public.materiales where codigo = 'EP-PV-LE-PO-00023');
  v_resp   uuid := (select id from public.materiales where codigo = 'EP-PR-RE-FS-00027');
  v_luna   uuid := (select id from public.materiales where codigo = 'EP-PF-LU-VI-00035');
  v_s1 uuid := gen_random_uuid();
  v_s2 uuid := gen_random_uuid();
  v_s3 uuid := gen_random_uuid();
  v_s4 uuid := gen_random_uuid();
  v_s5 uuid := gen_random_uuid();
  v_s6 uuid := gen_random_uuid();
  v_e4 uuid := gen_random_uuid();
begin
  if exists (select 1 from public.ssoma_epp_entregas) then
    return;
  end if;
  select u.id into v_admin from public.usuarios u join public.roles r on r.id = u.rol_id where r.codigo = 'ADMIN' and u.activo limit 1;
  select u.id into v_alm from public.usuarios u where u.correo = 'almacen@metalworkperusac.com' and u.activo;
  if v_admin is null or v_alm is null or v_casco is null or v_guante is null or v_lente is null or v_resp is null or v_luna is null
     or (select count(*) from public.trabajadores where dni between '99999901' and '99999911') < 11 then
    return;
  end if;

  -- Lo que Almacén tenía y lo que entregó. Los números de salida los da la base.
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, documento_referencia, registrado_por, registrado_en)
  select gen_random_uuid(), 'INGRESO', 'INGRESO_GENERAL', m, 60, 'Ingreso de la demostración', v_alm, now() - interval '420 days'
    from unnest(array[v_casco, v_guante, v_lente, v_resp, v_luna]) as m;
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, documento_referencia, recibido_por_nombre, codigo_unidad, registrado_por, registrado_en)
  values (v_s1, 'SALIDA', 'SALIDA_GENERAL', v_casco,  3,  'Vale de EPP 0101', 'Jorge Quispe',  'PLANTA', v_alm, now() - interval '400 days'),
         (v_s3, 'SALIDA', 'SALIDA_GENERAL', v_guante, 5,  'Vale de EPP 0188', 'Luis Torres',   'PLANTA', v_alm, now() - interval '80 days'),
         (v_s2, 'SALIDA', 'SALIDA_GENERAL', v_casco,  1,  'Vale de EPP 0240', 'Jorge Quispe',  'PLANTA', v_alm, now() - interval '5 days'),
         (v_s6, 'SALIDA', 'SALIDA_GENERAL', v_luna,   10, 'Vale de EPP 0241', 'Luis Torres',   'PLANTA', v_alm, now() - interval '3 days'),
         (v_s4, 'SALIDA', 'SALIDA_GENERAL', v_lente,  6,  'Vale de EPP 0242', 'Pedro Ccama',   'PLANTA', v_alm, now() - interval '2 days'),
         (v_s5, 'SALIDA', 'SALIDA_GENERAL', v_resp,   2,  'Vale de EPP 0243', 'Raúl Mendoza',  'PLANTA', v_alm, now() - interval '3 hours');
  insert into public.movimientos_materiales (id, tipo, origen, material_id, cantidad, documento_referencia, devolucion_de, registrado_por, registrado_en)
  values (gen_random_uuid(), 'INGRESO', 'DEVOLUCION', v_lente, 1, 'Devolución: un lente rayado', v_s4, v_alm, now() - interval '1 day');

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  -- Cascos de hace más de un año, por un año: vencidos. A Jorge ya se le dio otro.
  perform public.ssoma_registrar_entregas_epp(gen_random_uuid(), v_s1, ((now() - interval '400 days') at time zone 'America/Lima')::date + 365,
    (select jsonb_agg(jsonb_build_object('trabajador', id, 'cantidad', 1)) from public.trabajadores where dni in ('99999901', '99999902', '99999903')));
  perform public.ssoma_registrar_entregas_epp(gen_random_uuid(), v_s2, v_hoy - 5 + 365,
    (select jsonb_agg(jsonb_build_object('trabajador', id, 'cantidad', 1)) from public.trabajadores where dni = '99999901'));
  -- Guantes de hace 80 días, por 90: vencen en 10. Elsa ya dejó la planta; Óscar pasó a otra máquina.
  perform public.ssoma_registrar_entregas_epp(gen_random_uuid(), v_s3, v_hoy - 80 + 90,
    (select jsonb_agg(jsonb_build_object('trabajador', id, 'cantidad', 1)) from public.trabajadores
      where dni in ('99999901', '99999902', '99999910', '99999911', '99999906')));
  perform public.ssoma_epp_no_se_renueva(
    (select e.id from public.ssoma_epp_entregas e join public.trabajadores t on t.id = e.trabajador_id where e.movimiento_id = v_s3 and t.dni = '99999906'),
    'Pasó a la plegadora y ya no suelda.');
  -- Lentes de anteayer: dos repartidos y uno anotado a quien no era; quedan tres por asignar.
  perform public.ssoma_registrar_entregas_epp(v_e4, v_s4, v_hoy - 2 + 180,
    (select jsonb_agg(jsonb_build_object('trabajador', id, 'cantidad', 1)) from public.trabajadores where dni in ('99999904', '99999905', '99999908')));
  perform public.ssoma_anular_entrega_epp(
    (select e.id from public.ssoma_epp_entregas e join public.trabajadores t on t.id = e.trabajador_id where e.envio_id = v_e4 and t.dni = '99999908'),
    'Se anotó a Ana por error: esos lentes siguen en la caseta.');
  -- Las lunas son del área, no de una persona.
  perform public.ssoma_epp_salida_sin_reparto(v_s6, 'Lunas de repuesto del área de soldadura.');
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- ------------------------------------------------- compras y almacén
-- Un circuito de requerimientos para que Atención, Por comprar, las órdenes de
-- compra y de servicio, Aprobación, Gestión de compras, Recojos, el kardex,
-- Reposición, Control de compras, Proveedores y Subcontratos salgan llenos, con
-- dos o tres documentos en cada estado: RQ por revisar, por comprar, en compra,
-- listos, entregados (uno con faltante) y anulados; OC por aprobar, rechazadas,
-- anuladas, por recoger, en recojo, recogidas y dejadas en almacén (por
-- validar, recibidas en parte y enteras); OS por aprobar, rechazadas,
-- aprobadas, en ejecución, conformes y anuladas; subcontratos vigentes,
-- terminados y anulados. Todo con las funciones reales y la sesión del puesto
-- que da cada paso, así que cada número sale de su serie y cada regla se cumple.
-- Lo que va a Contabilidad y Tesorería (la factura registrada, el pago) es de la
-- sección de plata y personal.
-- Los números salen de las series reales y un documento numerado no se borra
-- nunca: esta sección corre solo donde se pide a propósito, con
-- `PGOPTIONS='-c demo.base_de_prueba=si'` (lo pone `herramientas/banco/preparar.sh`).
-- Centinela: los requerimientos, que solo llena esta sección.

-- El material del catálogo por su código.
create or replace function pg_temp.demo_mat(p_codigo text) returns uuid language sql as $f$
  select id from public.materiales where codigo = p_codigo;
$f$;

-- Una línea de RQ con un material del catálogo.
create or replace function pg_temp.demo_linea(p_codigo text, p_cantidad numeric) returns jsonb language sql as $f$
  select jsonb_build_object('material_id', pg_temp.demo_mat(p_codigo), 'cantidad', p_cantidad);
$f$;

-- Una línea de RQ de Administración con algo que no está en el catálogo.
create or replace function pg_temp.demo_linea_nueva(p_nombre text, p_cantidad numeric) returns jsonb language sql as $f$
  select jsonb_build_object('descripcion', p_nombre, 'cantidad', p_cantidad,
    'unidad_medida_id', (select id from public.unidades_medida where codigo = 'UND'),
    'categoria_id', (select id from public.categorias_material where codigo = 'ALM_CONSUMIBLES_E_INSUMOS'));
$f$;

-- La salida del kardex de lo pendiente de un RQ, como Almacén, con su foto.
-- La foto es una fila de Storage: el banco local le pone la imagen de muestra
-- (`herramientas/banco/preparar.sh`); fuera del banco no se ve.
create or replace function pg_temp.demo_sacar(p_rq uuid, p_alm uuid, p_recibe text, p_hasta numeric default null)
returns void language plpgsql as $f$
declare
  l record;
  v_id uuid;
  v_cant numeric;
begin
  for l in
    select x.linea_id, x.pendiente, coalesce(x.material_comprado, d.material_id, x.material_id) as material
      from public.v_rq_lineas_para_salida x
      join public.requerimiento_lineas rl on rl.id = x.linea_id
      left join public.orden_compra_material_detalles d on d.id = rl.orden_compra_detalle_id
     where x.requerimiento_id = p_rq and x.pendiente > 0
     order by rl.item
  loop
    v_cant := least(l.pendiente, coalesce(p_hasta, l.pendiente));
    v_id := gen_random_uuid();
    perform pg_temp.demo_archivo('evidencias-almacen', p_alm || '/' || v_id || '.jpg', p_alm, 'image/jpeg');
    perform public.registrar_salida_material(v_id, l.material, v_cant, null, null,
      'Entrega del requerimiento', p_recibe, p_alm || '/' || v_id || '.jpg', l.linea_id);
  end loop;
end;
$f$;

-- La factura de una compra, como la anexa Logística: el PDF en Storage (el
-- banco le pone el de muestra) y su fila con el número y la fecha. Va a mano
-- porque la pantalla sube el archivo antes de anotarlo y desde SQL no hay
-- archivo que subir; los disparadores de la tabla revisan lo mismo, y la fila
-- entra con el rol de la sesión, por la política de Logística.
create or replace function pg_temp.demo_factura(p_compra uuid, p_log uuid, p_numero text) returns void language plpgsql as $f$
declare v_id uuid := gen_random_uuid();
begin
  perform pg_temp.demo_archivo('documentos-compras', 'compra/' || p_compra || '/' || v_id || '.pdf', p_log,
                               'application/pdf');
  set local role authenticated;
  insert into public.documentos_compra_material
    (id, orden_compra_id, tipo, nombre_archivo, ruta_storage, mime_type, tamano_bytes, subido_por,
     numero_documento, fecha_emision)
  values (v_id, p_compra, 'FACTURA', p_numero || '.pdf', 'compra/' || p_compra || '/' || v_id || '.pdf',
          'application/pdf', 4096, p_log, p_numero, current_date);
  reset role;
end;
$f$;

do $$
declare
  v_ger     uuid;
  v_log     uuid;
  v_alm     uuid;
  v_adm     uuid;
  v_cond    uuid;
  v_sup_prd uuid;
  v_sup_mtz uuid;
  v_prd     uuid := (select id from public.areas where codigo = 'PRD');
  v_mtz     uuid := (select id from public.areas where codigo = 'MTZ');
  v_area_adm uuid := (select id from public.areas where codigo = 'ADM');
  v_ot1     uuid;
  v_ot3     uuid;
  v_cod1    text;
  v_cod3    text;
  v_cod4    text;
  v_rq4     uuid := gen_random_uuid();
  v_aceros  uuid;
  v_ferre   uuid;
  v_pintu   uuid;
  v_hidra   uuid;
  v_arenado uuid;
  v_torno   uuid;
  v_sub     uuid;
  v_sub2    uuid;
  -- Requerimientos valida el pedido de cada supervisión antes de que pase a Almacén (20261201100000).
  v_req     uuid;
  -- Los RQ en el orden en que se emiten, que es el de su número y su fecha.
  v_rq      uuid[] := array(select gen_random_uuid() from generate_series(1, 11));
  v_rqa     uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  -- Los dos que su supervisor anula.
  v_rqn     uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  v_pint    uuid;
  v_plan    uuid;
  v_disc    uuid;
  v_mig     uuid;
  v_guan    uuid;
  -- Las dos de hoy que Gerencia aprobó y Logística todavía no programa.
  v_ang     uuid;
  v_led     uuid;
  -- Los avisos que deja esta carga, para tocar solo esos al ponerles su hora.
  v_avisos  uuid[];
  -- Las directas que siguen el resto de los pasos de la compra.
  v_esm     uuid;
  v_hard    uuid;
  v_desb    uuid;
  v_per     uuid;
  v_thi     uuid;
  v_ele     uuid;
  v_pl4     uuid;
  v_base    uuid;
  v_rech    uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  v_anu     uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  -- Las doce OS en el orden en que se emiten.
  v_os      uuid[] := array(select gen_random_uuid() from generate_series(1, 12));
  v_sc      uuid[] := array(select gen_random_uuid() from generate_series(1, 6));
  v_id      uuid;
  v_ruta    text;
begin
  if exists (select 1 from public.requerimientos) then
    return;
  end if;
  v_ger     := pg_temp.demo_puesto('GERENTE', 'GGE');
  v_log     := pg_temp.demo_puesto('COMPRADOR', 'LOG');
  v_alm     := pg_temp.demo_puesto('ALMACENERO', 'ALM');
  v_adm     := pg_temp.demo_puesto('ADMINISTRACION', 'ADM');
  v_cond    := pg_temp.demo_puesto('CONDUCTOR', 'LOG');
  v_sup_prd := pg_temp.demo_puesto('SUPERVISOR', 'PRD');
  v_sup_mtz := pg_temp.demo_puesto('SUPERVISOR', 'MTZ');
  v_req     := pg_temp.demo_puesto('REQUERIMIENTOS', 'REQ');
  if v_log is null or v_alm is null or v_cond is null or v_sup_prd is null or v_sup_mtz is null
     or v_adm is null or v_ger is null or v_req is null then
    raise exception 'Compras y almacén: faltan las fichas del personal de la demostración (Gerencia, Logística, Almacén, Administración, el conductor y las supervisiones de Producción y Maestranza).';
  end if;
  -- Si una compra necesita el visto de Gerencia lo decide un disparador
  -- diferido, que sin esto correría recién al terminar la carga: la compra ya
  -- recibida quedaba «no requerida» sin que Gerencia la viera. Aquí se decide
  -- en cada paso, como cuando Logística la emite desde su pantalla.
  set constraints all immediate;

  -- La tolva y el furgón, por el número de su OT, con el código interno que les
  -- dio Administración al cargarlas: es la llave con la que el RQ, la compra y
  -- la salida les cargan el costo.
  select o.id, u.codigo_interno into v_ot1, v_cod1
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0001-2026';
  select o.id, u.codigo_interno into v_ot3, v_cod3
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0003-2026';
  select u.codigo_interno into v_cod4
    from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.numero = '0004-2026';
  if v_cod1 is null or v_cod3 is null or v_cod4 is null then
    raise exception 'Compras y almacén: faltan las OT 0001-2026, 0003-2026 y 0004-2026, con su código, de la sección de venta.';
  end if;

  -- ------------------------------------------------------- proveedores
  -- Logística los da de alta; razón social en mayúsculas, como en la empresa.
  -- Teléfonos de la serie 000 y correos .example: no son de nadie. Entra con el
  -- rol de la sesión, por la política de Logística.
  perform pg_temp.demo_como(v_log);
  set local role authenticated;
  insert into public.proveedores
    (numero_documento, razon_social, nombre_comercial, rubro, contacto, telefono, correo, direccion,
     condicion_pago, dias_credito, creado_por)
  values
    (pg_temp.demo_ruc('2099100001'), 'ACEROS DEL PACÍFICO S.A.C.', 'Aceros del Pacífico', 'Planchas, tubos y perfiles',
     'Julio Cárdenas', '(01) 000-0101', 'ventas@acerosdelpacifico.example', 'Av. Argentina 2450, Cercado de Lima', 'CREDITO', 30, v_log),
    (pg_temp.demo_ruc('2099100002'), 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.', 'Ferretería San Jorge', 'Pernos, discos y consumibles',
     'Milagros Paz', '(01) 000-0102', 'pedidos@sanjorge.example', 'Jr. Paruro 1180, Cercado de Lima', 'CONTADO', 0, v_log),
    (pg_temp.demo_ruc('2099100003'), 'PINTURAS Y RECUBRIMIENTOS DEL NORTE S.A.', 'Recubrimientos del Norte', 'Pinturas y solventes',
     'Óscar Lazo', '(01) 000-0103', 'comercial@recunorte.example', 'Av. Industrial 655, Independencia', 'CREDITO', 15, v_log),
    (pg_temp.demo_ruc('2099100004'), 'HIDRÁULICA ANDINA S.A.C.', 'Hidráulica Andina', 'Pistones, bombas y mangueras',
     'Renzo Villar', '(01) 000-0104', 'ventas@hidraulicaandina.example', 'Av. Los Ingenieros 310, Ate', 'CREDITO', 30, v_log),
    (pg_temp.demo_ruc('2099100005'), 'ARENADOS Y PINTURA INDUSTRIAL CHAVÍN S.A.C.', 'Arenados Chavín', 'Servicio de arenado y pintado',
     'Edwin Rojas', '(01) 000-0105', 'servicios@arenadoschavin.example', 'Calle Los Hornos 220, Lurín', 'CONTADO', 0, v_log),
    (pg_temp.demo_ruc('2099100006'), 'MAESTRANZA Y TORNO SANTA ROSA S.A.C.', 'Torno Santa Rosa', 'Torno, fresado, doblado y corte',
     'Wilmer Cáceres', '(01) 000-0107', 'taller@tornosantarosa.example', 'Av. Separadora Industrial 1820, Ate', 'CREDITO', 15, v_log)
  on conflict do nothing;
  reset role;
  select id into v_aceros  from public.proveedores where razon_social = 'ACEROS DEL PACÍFICO S.A.C.';
  select id into v_ferre   from public.proveedores where razon_social = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.';
  select id into v_pintu   from public.proveedores where razon_social = 'PINTURAS Y RECUBRIMIENTOS DEL NORTE S.A.';
  select id into v_hidra   from public.proveedores where razon_social = 'HIDRÁULICA ANDINA S.A.C.';
  select id into v_arenado from public.proveedores where razon_social = 'ARENADOS Y PINTURA INDUSTRIAL CHAVÍN S.A.C.';
  select id into v_torno   from public.proveedores where razon_social = 'MAESTRANZA Y TORNO SANTA ROSA S.A.C.';
  -- Su cuenta para el pago, que sale en el PDF de la OC: números en cero.
  perform public.guardar_cuentas_proveedor(v.id, jsonb_build_array(jsonb_build_object(
            'banco', v.banco, 'numero_cuenta', '000-' || lpad(v.n::text, 10, '0'),
            'titular', (select razon_social from public.proveedores where id = v.id), 'moneda', 'PEN')))
     from (values (v_aceros, 'BCP', 1), (v_ferre, 'BBVA', 2), (v_pintu, 'INTERBANK', 3), (v_hidra, 'BCP', 4),
                  (v_arenado, 'SCOTIABANK', 5), (v_torno, 'BCP', 6)) as v(id, banco, n);

  -- ------------------------------------------- lo que Almacén ya tenía
  -- El saldo con que arranca el kardex, un ingreso general por material, y el
  -- stock mínimo que dispara Reposición.
  perform pg_temp.demo_como(v_alm);
  perform public.registrar_ingreso_almacen(gen_random_uuid(), pg_temp.demo_mat(v.codigo), v.cantidad,
            'INGRESO_GENERAL', 'Inventario inicial', v.precio, 'PEN')
     from (values ('ELE-7018', 40, 18.50), ('DIS-CORTE', 60, 6.80), ('DIS-DESB', 35, 9.20),
                  ('PER-58', 12, 3.10), ('PL-A36-4', 480, 4.60)) as v(codigo, cantidad, precio);
  perform public.fijar_stock_minimo(pg_temp.demo_mat(v.codigo), v.minimo)
     from (values ('ELE-7018', 50), ('DIS-DESB', 40), ('DIS-CORTE', 50), ('PL-A36-6', 300),
                  ('ALA-MIG', 20), ('PER-58', 30)) as v(codigo, minimo);

  -- ------------------------------------------------- los requerimientos
  -- El de la plataforma va primero y aparte: el electrodo y los discos para
  -- soldar los ganchos de amarre, del stock, entregados el último día de su
  -- ensamblaje (hace dos semanas), para que su costo lleve materiales.
  perform pg_temp.demo_como(v_sup_prd);
  perform public.emitir_requerimiento(v_rq4, 'OPERACION', v_prd, v_cod4,
    'Electrodo y discos para los ganchos de amarre y los refuerzos de las barandas', null,
    jsonb_build_array(pg_temp.demo_linea('ELE-7018', 15), pg_temp.demo_linea('DIS-CORTE', 10)));
  -- El RQ de la supervisión es un pedido: Requerimientos lo valida y pasa a Almacén.
  perform pg_temp.demo_como(v_req);
  perform public.validar_requerimiento(v_rq4, null);
  perform pg_temp.demo_como(v_alm);
  perform public.rq_marcar_listo_en_almacen(v_rq4, 'En el estante C, con el electrodo');
  perform pg_temp.demo_sacar(v_rq4, v_alm, 'Teodoro Alva');
  perform pg_temp.demo_como(v_alm);
  perform public.rq_marcar_entregado(v_rq4, 'Teodoro Alva');

  -- Trece RQ de las supervisiones y dos de Administración, emitidos del más
  -- antiguo al más nuevo. Lo que pasa con cada uno (los anulados no cuentan en
  -- esta lista: van después del 4 y del 9):
  --   1, 4    entregados (la pintura se compró; el electrodo había)
  --   3       entregado con faltante: de veinte pernos había doce
  --   2, 5    en compra: la OC del pistón espera a Gerencia; la de planchas,
  --           al conductor
  --   6, 7    por comprar, y el RQA 1
  --   8, 9    listos en almacén
  --   10      por revisar, y el RQA 2
  --   11      pedido que Requerimientos todavía no valida (20261201100000)
  -- Requerimientos valida cada pedido de las supervisiones antes que Almacén;
  -- el que anula su supervisor el mismo día no llega a validarse.
  --   los dos anulados por su supervisor: uno se pidió dos veces, el otro lo
  --           trae el cliente
  perform pg_temp.demo_como(v_sup_prd);
  perform public.emitir_requerimiento(v_rq[1], 'OPERACION', v_prd, v_cod1,
    'Base anticorrosiva y thinner para el fondeado de la tolva', null,
    jsonb_build_array(pg_temp.demo_linea('PIN-BASE', 8), pg_temp.demo_linea('THI-ACR', 6)));
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.emitir_requerimiento(v_rq[2], 'OPERACION', v_mtz, v_cod3,
    'Sistema de volteo del furgón: pistón y bomba', null,
    jsonb_build_array(pg_temp.demo_linea('PIS-HID-5', 1), pg_temp.demo_linea('BOM-HID', 1)));
  perform public.emitir_requerimiento(v_rq[3], 'OPERACION', v_mtz, v_cod3,
    'Pernos para el anclaje de la estructura del furgón al chasis', null,
    jsonb_build_array(pg_temp.demo_linea('PER-58', 20)));
  perform pg_temp.demo_como(v_sup_prd);
  perform public.emitir_requerimiento(v_rq[4], 'OPERACION', v_prd, v_cod3,
    'Electrodo para el armado de los parantes del furgón', null,
    jsonb_build_array(pg_temp.demo_linea('ELE-7018', 10)));
  perform public.emitir_requerimiento(v_rqn[1], 'OPERACION', v_prd, v_cod3,
    'Esmalte para el acabado de las puertas del furgón', null,
    jsonb_build_array(pg_temp.demo_linea('PIN-ESM', 4)));
  perform public.anular_requerimiento(v_rqn[1],
    'Se pidió dos veces: el esmalte de las puertas va con el del acabado del furgón');
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.emitir_requerimiento(v_rq[5], 'OPERACION', v_mtz, v_cod1,
    'Planchas de 6 mm para el piso de la tolva', null,
    jsonb_build_array(pg_temp.demo_linea('PL-A36-6', 180)));
  perform public.emitir_requerimiento(v_rq[6], 'OPERACION', v_mtz, v_cod3,
    'Mangueras del volteo y faros de posición del furgón', null,
    jsonb_build_array(pg_temp.demo_linea('MAN-HID', 12), pg_temp.demo_linea('LUZ-LED', 6)));
  perform pg_temp.demo_como(v_adm);
  perform public.emitir_requerimiento(v_rqa[1], 'ADMINISTRACION', v_area_adm, 'PLANTA',
    'Tóner para la impresora de las órdenes de trabajo', null,
    jsonb_build_array(pg_temp.demo_linea_nueva('Tóner para impresora láser de oficina', 2)));
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.emitir_requerimiento(v_rq[7], 'OPERACION', v_mtz, v_cod1,
    'Bastidor del chasis: tubos y ángulos para las vigas transversales', null,
    jsonb_build_array(pg_temp.demo_linea('TUB-100x50', 36), pg_temp.demo_linea('ANG-2X2', 24)));
  perform pg_temp.demo_como(v_sup_prd);
  perform public.emitir_requerimiento(v_rq[8], 'OPERACION', v_prd, v_cod1,
    'Discos para el esmerilado de los cordones del piso', null,
    jsonb_build_array(pg_temp.demo_linea('DIS-DESB', 12)));
  perform public.emitir_requerimiento(v_rq[9], 'OPERACION', v_prd, v_cod3,
    'Discos para el corte de los perfiles del techo del furgón', null,
    jsonb_build_array(pg_temp.demo_linea('DIS-CORTE', 8)));
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.emitir_requerimiento(v_rqn[2], 'OPERACION', v_mtz, v_cod1,
    'Plancha antidesgaste para el piso de la tolva', null,
    jsonb_build_array(pg_temp.demo_linea('PL-HRD-8', 6)));
  perform pg_temp.demo_como(v_req);
  perform public.validar_requerimiento(v_rqn[2], null);
  perform pg_temp.demo_como(v_alm);
  perform public.rq_marcar_sin_stock(v_rqn[2], 'No se tiene Hardox de 8 mm');
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.anular_requerimiento(v_rqn[2],
    'El cliente trae su propia plancha antidesgaste para el piso de la tolva');
  perform pg_temp.demo_como(v_adm);
  perform public.emitir_requerimiento(v_rqa[2], 'ADMINISTRACION', v_area_adm, 'PLANTA',
    'Útiles para el archivo de las órdenes de trabajo del año', null,
    jsonb_build_array(pg_temp.demo_linea_nueva('Archivador de palanca lomo ancho', 12)));
  perform pg_temp.demo_como(v_sup_prd);
  perform public.emitir_requerimiento(v_rq[10], 'OPERACION', v_prd, v_cod1,
    'Soldadura del tolvín y del faldón trasero de la tolva', null,
    jsonb_build_array(pg_temp.demo_linea('ELE-7018', 15), pg_temp.demo_linea('DIS-CORTE', 10)));
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.emitir_requerimiento(v_rq[11], 'OPERACION', v_mtz, v_cod3,
    'Arnés eléctrico para la instalación de luces del furgón', null,
    jsonb_build_array(pg_temp.demo_linea('ARN-ELE', 1)));

  -- Requerimientos valida los pedidos: el último (el arnés) todavía espera.
  perform pg_temp.demo_como(v_req);
  perform public.validar_requerimiento(v_rq[i],
            case i when 7 then 'Confirmado con Maestranza: van las vigas transversales de las dos tolvas' end)
     from generate_series(1, 10) i;
  -- Almacén revisa el stock de los que no están por revisar.
  perform pg_temp.demo_como(v_alm);
  perform public.rq_marcar_sin_stock(v_rq[1], 'No queda base epóxica ni thinner');
  perform public.rq_marcar_sin_stock(v_rq[2], 'El pistón y la bomba no se tienen en stock');
  perform public.rq_marcar_listo_en_almacen(v_rq[3], 'Hay doce pernos; el resto se pide');
  perform public.rq_marcar_listo_en_almacen(v_rq[4], 'En el estante A, con la soldadura');
  perform public.rq_marcar_sin_stock(v_rq[5], 'No hay plancha de 6 mm');
  perform public.rq_marcar_sin_stock(v_rq[6], 'No hay manguera de 1/2" ni faros LED');
  perform public.rq_marcar_sin_stock(v_rqa[1], 'No se guarda tóner en el almacén');
  perform public.rq_marcar_sin_stock(v_rq[7], 'No hay tubo de 100 x 50 ni ángulo de 2"');
  perform public.rq_marcar_listo_en_almacen(v_rq[8], 'En el estante C, junto a los discos de corte');
  perform public.rq_marcar_listo_en_almacen(v_rq[9], 'En el estante C');

  -- ------------------------------------------------ órdenes de compra
  -- Toda OC de Logística pasa por el visto de Gerencia y, aprobada, sale sola a
  -- la lista del conductor (`fn_compra_recojo`): él la recoge, la deja en
  -- almacén y Almacén valida lo que llegó. Se emiten en el orden de su fecha,
  -- cada una con la fecha que prometió el proveedor (tres ya vencidas, para que
  -- Control de compras muestre atrasos).
  perform pg_temp.demo_como(v_log);
  -- (Los números de estas notas son el orden en `v_rq`; en la pantalla van uno
  -- más, porque el RQ-0001-2026 es el de la plataforma: el RQ 1 es el RQ-0002.)
  -- RQ 1: llega entera y sale al área.
  v_pint := public.emitir_compra_del_requerimiento(gen_random_uuid(), v_rq[1], null, v_pintu, 'PROF-2207',
    jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PIN-BASE'), 'cantidad', 8, 'precio', 96),
      jsonb_build_object('material_id', pg_temp.demo_mat('THI-ACR'), 'cantidad', 6, 'precio', 38)),
    current_date, 'CREDITO', 15, 'PEN', true);
  -- RQ 2: espera la aprobación de Gerencia.
  perform public.emitir_compra_del_requerimiento(gen_random_uuid(), v_rq[2], null, v_hidra, 'COT-HA-0412',
    jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PIS-HID-5'), 'cantidad', 1, 'precio', 6850),
      jsonb_build_object('material_id', pg_temp.demo_mat('BOM-HID'), 'cantidad', 1, 'precio', 2380)),
    current_date + 10, 'CREDITO', 30, 'PEN', true);
  -- Las directas, sin RQ, para el stock de planta.
  v_desb := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-104',
    'Reposición del stock mínimo de discos de desbaste', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('DIS-DESB'), 'cantidad', 50, 'precio', 8.90)),
    current_date - 2, 'CONTADO', 0, 'PEN', true, 'PLANTA');
  v_pl4 := public.emitir_compra_directa(gen_random_uuid(), v_aceros, 'COT-AP-2281',
    'Planchas de 4 mm para el stock de forros', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PL-A36-4'), 'cantidad', 200, 'precio', 4.55)),
    current_date - 1, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  v_hard := public.emitir_compra_directa(gen_random_uuid(), v_aceros, 'COT-AP-2285',
    'Plancha antidesgaste para los pisos de las tolvas del mes', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PL-HRD-8'), 'cantidad', 12, 'precio', 610)),
    current_date, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  -- RQ 5: aprobada, en la lista del conductor y con la fecha ya vencida.
  v_plan := public.emitir_compra_del_requerimiento(gen_random_uuid(), v_rq[5], null, v_aceros, 'COT-AP-2290',
    jsonb_build_array(jsonb_build_object('material_id', pg_temp.demo_mat('PL-A36-6'), 'cantidad', 180, 'precio', 4.75)),
    current_date - 1, 'CREDITO', 30, 'PEN', true);
  v_ele := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-109',
    'Reposición del stock mínimo de electrodo 7018', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('ELE-7018'), 'cantidad', 40, 'precio', 18.20)),
    current_date, 'CONTADO', 0, 'PEN', true, 'PLANTA');
  v_anu[1] := public.emitir_compra_directa(v_anu[1], v_aceros, 'COT-AP-2287',
    'Tubos para el stock de bastidores', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('TUB-100x50'), 'cantidad', 30, 'precio', 92)),
    current_date + 3, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  -- Discos: de cien llegaron sesenta.
  v_disc := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-118',
    'Reposición del stock mínimo de discos de corte', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('DIS-CORTE'), 'cantidad', 100, 'precio', 6.50)),
    current_date - 1, 'CONTADO', 0, 'PEN', true, 'PLANTA');
  v_per := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-121',
    'Reposición del stock mínimo de pernos de 5/8"', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PER-58'), 'cantidad', 60, 'precio', 3.05)),
    current_date, 'CONTADO', 0, 'PEN', true, 'PLANTA');
  v_anu[2] := public.emitir_compra_directa(v_anu[2], v_hidra, 'COT-HA-0418',
    'Mangueras hidráulicas de repuesto para los volteos', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('MAN-HID'), 'cantidad', 20, 'precio', 48)),
    current_date + 4, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  v_esm := public.emitir_compra_directa(gen_random_uuid(), v_pintu, 'PROF-2231',
    'Esmalte de acabado para el stock de pintura', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PIN-ESM'), 'cantidad', 12, 'precio', 118)),
    current_date + 2, 'CREDITO', 15, 'PEN', true, 'PLANTA');
  v_thi := public.emitir_compra_directa(gen_random_uuid(), v_pintu, 'PROF-2234',
    'Thinner para la limpieza de las pistolas de pintura', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('THI-ACR'), 'cantidad', 20, 'precio', 36)),
    current_date + 1, 'CREDITO', 15, 'PEN', true, 'PLANTA');
  v_rech[1] := public.emitir_compra_directa(v_rech[1], v_aceros, 'COT-AP-2296',
    'Plancha antidesgaste de reserva para el próximo trimestre', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PL-HRD-8'), 'cantidad', 30, 'precio', 690)),
    current_date + 7, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  -- Alambre MIG: el conductor la dejó y Almacén todavía no la valida.
  v_mig := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-131',
    'Alambre para la soldadora MIG del área de producción', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('ALA-MIG'), 'cantidad', 25, 'precio', 14.20)),
    current_date, 'CONTADO', 0, 'PEN', true, 'PLANTA');
  v_base := public.emitir_compra_directa(gen_random_uuid(), v_pintu, 'PROF-2240',
    'Base anticorrosiva para el stock de pintura', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('PIN-BASE'), 'cantidad', 10, 'precio', 95)),
    current_date, 'CREDITO', 15, 'PEN', true, 'PLANTA');
  v_rech[2] := public.emitir_compra_directa(v_rech[2], v_hidra, 'COT-HA-0425',
    'Bomba hidráulica de repuesto para el almacén', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('BOM-HID'), 'cantidad', 1, 'precio', 2650)),
    current_date + 5, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  -- Guantes: espera la aprobación de Gerencia.
  v_guan := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-140',
    'Guantes de soldador para el cambio de mes del personal', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('EP-PM-GU-CU-00002'), 'cantidad', 24, 'precio', 18.90)),
    current_date + 5, 'CONTADO', 0, 'PEN', true, 'PLANTA');
  -- Dos de hoy, que Gerencia aprueba y Logística todavía no pone en la lista
  -- del conductor: lo que espera en «Por programar».
  v_ang := public.emitir_compra_directa(gen_random_uuid(), v_aceros, 'COT-AP-2302',
    'Ángulos para el stock de bastidores', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('ANG-2X2'), 'cantidad', 40, 'precio', 58)),
    current_date + 3, 'CREDITO', 30, 'PEN', true, 'PLANTA');
  v_led := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-146',
    'Faros LED de repuesto para el stock de luces', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('LUZ-LED'), 'cantidad', 16, 'precio', 42)),
    current_date + 2, 'CONTADO', 0, 'PEN', true, 'PLANTA');

  -- Gerencia aprueba casi todas, rechaza dos con su motivo y deja en su bandeja
  -- la del pistón y la de los guantes. Después anula dos que ya había
  -- aprobado, antes de que el conductor las recoja.
  perform pg_temp.demo_como(v_ger);
  foreach v_id in array array[v_pint, v_desb, v_pl4, v_hard, v_plan, v_ele, v_anu[1], v_disc, v_per,
                              v_anu[2], v_esm, v_thi, v_mig, v_base, v_ang, v_led] loop
    perform public.aprobar_compra(v_id);
  end loop;
  perform public.rechazar_compra(v_rech[1],
    'Todavía hay Hardox del mes: se vuelve a pedir cuando baje del mínimo');
  perform public.rechazar_compra(v_rech[2],
    'No se compra una bomba de repuesto: la del volteo se cambia cuando falle');
  perform public.anular_orden_compra(v_anu[1],
    'El proveedor no tiene el tubo hasta fin de mes: se compra con el RQ del bastidor');
  perform public.anular_orden_compra(v_anu[2],
    'Se duplicó con las mangueras del RQ del volteo, que se compran aparte');

  -- Logística anexa la factura de las que llegan, y a cada una le pone su peso
  -- y su lugar en la lista del conductor (menos las dos de hoy).
  perform pg_temp.demo_factura(v_pint, v_log, 'F002-004518');
  perform pg_temp.demo_factura(v_pl4, v_log, 'F001-008842');
  perform pg_temp.demo_factura(v_ele, v_log, 'F001-011254');
  perform pg_temp.demo_factura(v_disc, v_log, 'F001-011273');
  perform pg_temp.demo_factura(v_mig, v_log, 'F001-011390');
  perform pg_temp.demo_factura(v_base, v_log, 'F002-004602');
  perform pg_temp.demo_como(v_log);
  perform public.programar_recojo(v.id, v.peso)
     from (values (v_pint, 62), (v_pl4, 450), (v_ele, 20), (v_disc, 35), (v_mig, 25), (v_base, 40),
                  (v_per, 8), (v_thi, 70), (v_hard, 760), (v_desb, 18), (v_plan, 180), (v_esm, 50))
          as v(id, peso);

  -- El conductor: seis dejadas en almacén, dos recogidas que todavía lleva en
  -- el camión y dos en camino a recogerlas. La de planchas y la de esmalte
  -- siguen por recoger.
  perform pg_temp.demo_como(v_cond);
  foreach v_id in array array[v_pint, v_pl4, v_ele, v_disc, v_mig, v_base, v_per, v_thi, v_hard, v_desb] loop
    perform public.marcar_compra_en_recojo(v_id);
    if v_id not in (v_hard, v_desb) then
      perform public.marcar_compra_recogida(v_id);
    end if;
    if v_id not in (v_hard, v_desb, v_per, v_thi) then
      perform public.marcar_compra_dejada_almacen(v_id);
    end if;
  end loop;

  -- Almacén valida enteras la de pintura y la de electrodo, y en parte la de
  -- discos (sesenta de cien) y la de planchas (ciento cincuenta de doscientas).
  -- La de alambre MIG y la de base siguen por validar.
  perform pg_temp.demo_como(v_alm);
  perform public.validar_ingresos_compra(v.id,
    (select jsonb_agg(jsonb_build_object('id', i.id, 'movimiento_id', gen_random_uuid(),
              'cantidad', coalesce(v.llego, i.cantidad), 'observacion', v.nota))
       from public.ingresos_pendientes_almacen i where i.orden_compra_id = v.id and i.estado = 'PENDIENTE'),
    v.guia)
     from (values (v_pint, null::numeric, null::text, 'GR 0003-001245'),
                  (v_ele, null, null, 'GR 0001-000869'),
                  (v_disc, 60, 'Llegaron 60 discos; el proveedor manda los 40 que faltan la próxima semana', 'GR 0001-000877'),
                  (v_pl4, 150, 'Llegaron 150 planchas; las 50 restantes salen en el próximo despacho', 'GR 0002-003318'))
          as v(id, llego, nota, guia);
  perform public.rq_marcar_listo_en_almacen(v_rq[1], 'Llegó la base y el thinner');

  -- Las entregas, con su salida del kardex: el RQ 1 y el 4 enteros, el 3 con
  -- doce pernos de veinte.
  perform pg_temp.demo_sacar(v_rq[1], v_alm, 'Teodoro Alva');
  perform pg_temp.demo_sacar(v_rq[4], v_alm, 'Teodoro Alva');
  perform pg_temp.demo_sacar(v_rq[3], v_alm, 'Aurelio Ramírez', 12);
  perform pg_temp.demo_como(v_alm);
  perform public.rq_marcar_entregado(v_rq[1], 'Teodoro Alva');
  perform public.rq_marcar_entregado(v_rq[4], 'Teodoro Alva');
  perform public.rq_entregar_con_faltante(v_rq[3], 'Aurelio Ramírez',
    'Los ocho pernos que faltan se compran con la próxima reposición');

  -- El conteo del mes: de los discos de desbaste se contaron dos menos.
  perform public.registrar_conteo_almacen(gen_random_uuid(), pg_temp.demo_mat('DIS-DESB'), 33,
    'Conteo mensual del estante C: faltan dos discos');

  -- ------------------------------------------------ órdenes de servicio
  -- Doce servicios del arenador y del torno para las dos OT, emitidos del más
  -- antiguo al más nuevo: dos conformes, dos en ejecución, dos aprobados por
  -- empezar, dos rechazados, dos anulados y dos que esperan a Gerencia.
  perform pg_temp.demo_como(v_log);
  perform public.emitir_orden_servicio(v.id, v.prov, v.ot, v.area, v.cod, v.descripcion, v.ref,
            current_date - v.dias + 2, current_date - v.dias + 6, 'PEN', v.monto,
            v.condicion, v.plazo, v.detraccion, v.motivo)
     from (values
       (v_os[1],  v_torno,   v_ot1, v_prd, v_cod1, 'Corte de las cartelas y planchas de refuerzo de la tolva', 'COT-TSR-311', 13, 1850, 'CREDITO', 15, '025', null::text),
       (v_os[2],  v_torno,   v_ot1, v_prd, v_cod1, 'Mecanizado de las bocinas y pines de la compuerta de la tolva', 'COT-TSR-318', 11, 1320, 'CREDITO', 15, '025', null),
       (v_os[3],  v_arenado, v_ot1, v_prd, v_cod1, 'Arenado comercial y fondeado de la tolva', 'COT-ACH-093', 9, 3200, 'CONTADO', 0, '025', null),
       (v_os[4],  v_arenado, v_ot3, v_mtz, v_cod3, 'Arenado del chasis del furgón antes del montaje', 'COT-ACH-096', 8, 4100, 'CONTADO', 0, '025', null),
       (v_os[5],  v_arenado, v_ot3, v_mtz, v_cod3, 'Pintado al horno de los guardafangos del furgón', 'COT-ACH-098', 7, 2600, 'CONTADO', 0, '025', null),
       (v_os[6],  v_torno,   v_ot1, v_prd, v_cod1, 'Doblado de los perfiles laterales de la tolva', 'COT-TSR-322', 7, 780, 'CREDITO', 15, '025', null),
       (v_os[7],  v_torno,   v_ot1, v_prd, v_cod1, 'Rolado de los tubos del parachoques de la tolva', 'COT-TSR-327', 5, 1150, 'CREDITO', 15, '025', null),
       (v_os[8],  v_torno,   v_ot3, v_mtz, v_cod3, 'Torneado de los bujes de las bisagras del furgón', 'COT-TSR-330', 4, 640, 'CREDITO', 15, 'NO_SUJETA', 'El servicio no llega a S/ 700, el mínimo de la detracción'),
       (v_os[9],  v_arenado, v_ot3, v_mtz, v_cod3, 'Arenado de las puertas traseras del furgón', 'COT-ACH-099', 4, 900, 'CONTADO', 0, '025', null),
       (v_os[10], v_torno,   v_ot1, v_prd, v_cod1, 'Fresado de las placas de apoyo de la tolva', 'COT-TSR-334', 3, 2950, 'CREDITO', 15, '025', null),
       (v_os[11], v_torno,   v_ot3, v_mtz, v_cod3, 'Doblado de las planchas del techo del furgón', 'COT-TSR-336', 2, 950, 'CREDITO', 15, '025', null),
       (v_os[12], v_torno,   v_ot3, v_mtz, v_cod3, 'Corte de las planchas del piso del furgón', 'COT-TSR-339', 0, 1480, 'CREDITO', 15, '025', null))
       as v(id, prov, ot, area, cod, descripcion, ref, dias, monto, condicion, plazo, detraccion, motivo);
  perform pg_temp.demo_como(v_ger);
  foreach v_id in array v_os[1:9] loop
    if v_id <> v_os[4] then
      perform public.aprobar_orden_servicio(v_id);
    end if;
  end loop;
  perform public.rechazar_orden_servicio(v_os[4],
    'El chasis se arena en el taller, con el equipo propio');
  perform public.rechazar_orden_servicio(v_os[10],
    'Cotiza con otro proveedor: el precio dobla el de la última placa');
  -- Logística los inicia, da la conformidad de los terminados y anula los que
  -- ya no van.
  perform pg_temp.demo_como(v_log);
  foreach v_id in array array[v_os[1], v_os[2], v_os[3], v_os[5]] loop
    perform public.avanzar_orden_servicio(v_id, 'EN_EJECUCION', null);
  end loop;
  perform public.avanzar_orden_servicio(v_os[1], 'CONFORME', 'Cartelas recibidas completas y a medida');
  perform public.avanzar_orden_servicio(v_os[2], 'CONFORME', null);
  perform public.avanzar_orden_servicio(v_os[6], 'ANULADA',
    'El taller dobló los perfiles con la plegadora nueva: ya no hace falta el servicio');
  perform public.avanzar_orden_servicio(v_os[9], 'ANULADA',
    'Las puertas se arenan con el chasis, en el taller');
  -- La factura de los dos conformes y el contrato de uno en ejecución: lo que
  -- Logística adjunta a la OS.
  foreach v_id in array array[v_os[1], v_os[2], v_os[3]] loop
    perform pg_temp.demo_archivo('documentos-servicio', v_id || '/' || v_id || '.pdf', v_log, 'application/pdf');
  end loop;
  perform pg_temp.demo_como(v_log);
  perform public.adjuntar_documento_servicio(gen_random_uuid(), v_os[1], 'FACTURA', 'F001-000731',
    'F001-000731.pdf', v_os[1] || '/' || v_os[1] || '.pdf', current_date - 7);
  perform public.adjuntar_documento_servicio(gen_random_uuid(), v_os[2], 'FACTURA', 'F001-000744',
    'F001-000744.pdf', v_os[2] || '/' || v_os[2] || '.pdf', current_date - 5);
  perform public.adjuntar_documento_servicio(gen_random_uuid(), v_os[3], 'CONTRATO', null,
    'Contrato del arenado.pdf', v_os[3] || '/' || v_os[3] || '.pdf', null);

  -- ------------------------------------------------------ subcontratos
  -- Dos personas naturales con recibo por honorarios: dos encargos vigentes,
  -- dos terminados y dos anulados, del más antiguo al más nuevo. Los de la tolva
  -- son de Producción y los del furgón de Maestranza, como sus RQ: cada
  -- supervisión ve los suyos.
  perform pg_temp.demo_como(v_adm);
  v_sub := gen_random_uuid();
  v_sub2 := gen_random_uuid();
  perform public.guardar_subcontratista(v_sub, pg_temp.demo_ruc('1099999990'), 'RICARDO HUAMÁN QUISPE',
    '(01) 000-0106', 'BCP', '0000000000000', '00000000000000000000', true);
  perform public.guardar_subcontratista(v_sub2, pg_temp.demo_ruc('1099999989'), 'JULIO MAMANI TICONA',
    '(01) 000-0108', 'BBVA', '0000000000000000', '00000000000000000000', true);
  perform public.registrar_subcontrato(v.id, v.persona, v.cod, v.descripcion, 'PEN', v.monto,
            current_date - v.dias, current_date - v.dias + v.plazo, v.area)
     from (values
       (v_sc[1], v_sub2, v_cod1, 'Soldadura de las cartelas de refuerzo de la tolva', 1800, 12, 5, 'PRD'),
       (v_sc[2], v_sub,  v_cod3, 'Instalación de la alarma de retroceso del furgón', 450, 10, 3, 'MTZ'),
       (v_sc[3], v_sub2, v_cod3, 'Pintado de los logos del cliente en el furgón', 600, 8, 4, 'MTZ'),
       (v_sc[4], v_sub2, v_cod1, 'Armado del tolvín de la tolva', 950, 6, 4, 'PRD'),
       (v_sc[5], v_sub,  v_cod3, 'Instalación del sistema eléctrico y luces del furgón', 2400, 2, 9, 'MTZ'),
       (v_sc[6], v_sub,  v_cod1, 'Cableado de las luces de la tolva', 1100, 1, 6, 'PRD'))
       as v(id, persona, cod, descripcion, monto, dias, plazo, area);
  -- El contrato firmado de cada encargo que sigue en pie.
  foreach v_id in array array[v_sc[1], v_sc[2], v_sc[5], v_sc[6]] loop
    perform pg_temp.demo_archivo('subcontratos', v_id || '/' || v_id || '.pdf', v_adm, 'application/pdf');
    perform public.adjuntar_contrato_subcontrato(gen_random_uuid(), v_id, v_id || '/' || v_id || '.pdf',
      'Contrato firmado.pdf');
  end loop;
  -- Los dos que terminan dejan antes su recibo por honorarios, del día en que
  -- acabaron: un subcontrato terminado ya no recibe recibos. Tesorería paga el
  -- los dos en la sección de plata y personal. La
  -- alarma no llega al mínimo de la retención del 8 %.
  foreach v_id in array array[v_sc[1], v_sc[2]] loop
    v_ruta := v_id || '/' || gen_random_uuid() || '.pdf';
    perform pg_temp.demo_archivo('subcontratos', v_ruta, v_adm, 'application/pdf');
    perform public.registrar_recibo_honorarios(gen_random_uuid(), v_id,
      case when v_id = v_sc[1] then 'E001-27' else 'E001-14' end, (now() at time zone 'America/Lima')::date - 7,
      (select descripcion from public.subcontratos where id = v_id),
      (select monto from public.subcontratos where id = v_id), v_id = v_sc[1], v_ruta);
  end loop;
  perform public.cambiar_estado_subcontrato(v_sc[1], 'TERMINADO');
  perform public.cambiar_estado_subcontrato(v_sc[2], 'TERMINADO');
  perform public.anular_subcontrato(v_sc[3], 'El cliente pidió los logos en vinil: ya no se pintan');
  perform public.anular_subcontrato(v_sc[4], 'El tolvín lo armó el personal del área de producción');

  -- Solo en la demostración: los documentos no nacieron todos hoy. Se corre
  -- hacia atrás cuándo se emitió cada RQ, cuándo lo revisó Almacén (un día
  -- después) y cuándo lo tomó Logística (dos días después, el día de su OC),
  -- para que Atención y Control de compras muestren días de espera; la fecha de
  -- la OC sigue a la de su RQ, y las directas van por la suya; las OS y los
  -- subcontratos, por la suya. Con `session_replication_role = replica` no
  -- corren los disparadores, ni el que congela un RQ entregado
  -- (`fn_rq_guardia`): por eso va al final y solo toca fechas.
  perform set_config('session_replication_role', 'replica', true);
  with d(id, dias) as (
    select v_rq[i], (array[14, 11, 10, 9, 8, 6, 5, 4, 3, 1, 0])[i] from generate_subscripts(v_rq, 1) i
    union all values (v_rqa[1], 6), (v_rqa[2], 2), (v_rqn[1], 9), (v_rqn[2], 3), (v_rq4, 15)
  )
  update public.requerimientos q
     set creado_en           = now() - make_interval(days => d.dias),
         -- Requerimientos valida el pedido tres horas después de que se registró.
         validado_en         = case when q.validado_en is not null then now() - make_interval(days => d.dias) + interval '3 hours' end,
         revision_stock_en   = case when q.revision_stock_en is not null then now() - make_interval(days => d.dias - 1) end,
         en_atencion_en      = case when q.en_atencion_en is not null then now() - make_interval(days => d.dias - 2) end,
         listo_en_almacen_en = case when q.listo_en_almacen_en is not null and q.en_atencion_en is null
                                    then now() - make_interval(days => d.dias - 1) else q.listo_en_almacen_en end,
         anulado_en          = case when q.anulado_en is not null
                                    then now() - make_interval(days => d.dias - 1) end
    from d
   where q.id = d.id;
  update public.requerimiento_lineas l
     set creado_en = q.creado_en,
         stock_revisado_en = case when l.stock_revisado_en is not null then q.revision_stock_en end
    from public.requerimientos q
   where q.id = l.requerimiento_id;
  with f(id, creado) as (
    select l.orden_compra_id, min(q.en_atencion_en)
      from public.requerimiento_lineas l join public.requerimientos q on q.id = l.requerimiento_id
     where l.orden_compra_id is not null group by 1
    union all
    select v.id, now() - v.hace
      from (values (v_desb, interval '7 days'), (v_pl4, '7 days'), (v_hard, '6 days'), (v_ele, '6 days'),
                   (v_anu[1], '6 days'), (v_disc, '5 days'), (v_per, '5 days'), (v_anu[2], '5 days'),
                   (v_esm, '4 days'), (v_thi, '4 days'), (v_rech[1], '4 days'), (v_mig, '3 days'),
                   (v_base, '3 days'), (v_rech[2], '2 days'), (v_guan, '300 minutes'), (v_ang, '240 minutes'),
                   (v_led, '200 minutes')) as v(id, hace)
  )
  update public.ordenes_compra_materiales c
     set creado_en = f.creado,
         aprobacion_pedida_en = case when c.aprobacion_pedida_en is not null then f.creado end,
         -- La de hoy se aprueba a la media hora; las de antes, al día siguiente.
         aprobado_en  = case when c.aprobado_en is not null then f.creado + case when f.creado > now() - interval '1 day'
                               then interval '30 minutes' else interval '1 day' end end,
         rechazado_en = case when c.rechazado_en is not null then f.creado + interval '1 day' end,
         anulada_en   = case when c.anulada_en is not null then f.creado + interval '2 days' end
    from f
   where c.id = f.id;
  -- El proveedor factura al día siguiente de la OC, aunque Logística la anexe
  -- hoy, cuando llega la mercadería: así el vencimiento de cada factura corre
  -- desde su fecha, como en las cuentas por pagar de la empresa.
  update public.documentos_compra_material d
     set fecha_emision = least((c.creado_en at time zone 'America/Lima')::date + 1
                                 -- El proveedor no factura en domingo.
                                 + (extract(isodow from (c.creado_en at time zone 'America/Lima')::date + 1) = 7)::int,
                               (now() at time zone 'America/Lima')::date)
    from public.ordenes_compra_materiales c
   where c.id = d.orden_compra_id and d.tipo = 'FACTURA';
  update public.ordenes_servicio s
     set creado_en       = now() - make_interval(days => v.dias) - interval '200 minutes',
         aprobado_en     = case when s.aprobado_en is not null then now() - make_interval(days => v.dias - 1) end,
         rechazado_en    = case when s.rechazado_en is not null then now() - make_interval(days => v.dias - 1) end,
         iniciado_en     = case when s.iniciado_en is not null then now() - make_interval(days => v.dias - 2) end,
         conformidad_en  = case when s.conformidad_en is not null then now() - make_interval(days => v.dias - 6) end,
         anulado_en      = case when s.anulado_en is not null then now() - make_interval(days => v.dias - 2) end
    from (select v_os[i] as id, (array[13, 11, 9, 8, 7, 7, 5, 4, 4, 3, 2, 0])[i] as dias
            from generate_subscripts(v_os, 1) i) v
   where s.id = v.id;
  update public.subcontratos s
     set creado_en   = now() - make_interval(days => v.dias),
         terminado_en = case when s.terminado_en is not null then now() - make_interval(days => v.dias - v.plazo) end,
         anulado_en   = case when s.anulado_en is not null then now() - make_interval(days => v.dias - 2) end
    from (values (v_sc[1], 12, 5), (v_sc[2], 10, 3), (v_sc[3], 8, 4), (v_sc[4], 6, 4), (v_sc[5], 2, 9),
                 (v_sc[6], 1, 6)) as v(id, dias, plazo)
   where s.id = v.id;
  -- La compra sale a la lista del conductor cuando Gerencia la aprueba
  -- (`fn_compra_recojo`), así que su pedido de recojo lleva esa fecha. Lo de
  -- hoy va en el orden en que pasó, en minutos (para que no caiga en el día
  -- anterior si la carga corre de madrugada): Logística programa los recojos y
  -- anexa las facturas, el conductor sale, recoge y deja en almacén, Almacén
  -- valida lo que llegó (el ingreso al kardex), deja listo el RQ 1 y entrega,
  -- y al final cuenta. En una sola carga todo tendría la misma hora: el kardex
  -- ordena por ella, y la salida podía salir antes que su ingreso y dejar el
  -- saldo en negativo. El inventario inicial y los proveedores van antes de todo.
  update public.proveedores set creado_en = now() - interval '20 days' where creado_en = now();
  update public.proveedor_cuentas set creado_en = now() - interval '20 days' where creado_en = now();
  update public.programacion_recojo set programado_en = now() - interval '100 minutes' where programado_en = now();
  -- La factura la anexa Logística el día en que el proveedor la manda, después
  -- de que Gerencia aprueba la compra y antes de que el conductor salga.
  update public.documentos_compra_material d
     set creado_en = least(greatest((d.fecha_emision + time '10:00') at time zone 'America/Lima',
                                    coalesce(c.aprobado_en, now()) + interval '20 minutes'),
                           now() - interval '100 minutes')
    from public.ordenes_compra_materiales c
   where c.id = d.orden_compra_id and d.creado_en = now();
  update public.ordenes_compra_materiales
     set recojo_pedido_en = case when recojo_pedido_en = now() then coalesce(aprobado_en, now() - interval '100 minutes')
                                 else recojo_pedido_en end,
         en_recojo_en     = case when en_recojo_en = now() then now() - interval '90 minutes' else en_recojo_en end,
         recogido_en      = case when recogido_en = now() then now() - interval '75 minutes' else recogido_en end,
         dejado_en        = case when dejado_en = now() then now() - interval '60 minutes' else dejado_en end,
         entregado_almacen_en = case when entregado_almacen_en = now() then now() - interval '45 minutes'
                                     else entregado_almacen_en end
   where now() in (recojo_pedido_en, en_recojo_en, recogido_en, dejado_en, entregado_almacen_en);
  update public.ingresos_pendientes_almacen
     set creado_en   = case when creado_en = now() then now() - interval '60 minutes' else creado_en end,
         dejado_en   = case when dejado_en = now() then now() - interval '60 minutes' else dejado_en end,
         validado_en = case when validado_en = now() then now() - interval '45 minutes' else validado_en end
   where now() in (creado_en, dejado_en, validado_en);
  update public.movimientos_materiales m
     set registrado_en = case
           when m.origen = 'INGRESO_GENERAL' then now() - interval '15 days'
           when m.tipo = 'INGRESO' then now() - interval '45 minutes'
           else now() - interval '30 minutes' end
   where m.registrado_en = now();
  update public.requerimientos
     set listo_en_almacen_en = case when listo_en_almacen_en = now() then now() - interval '40 minutes'
                                    else listo_en_almacen_en end,
         entregado_en        = case when entregado_en = now() then now() - interval '25 minutes' else entregado_en end
   where now() in (listo_en_almacen_en, entregado_en);
  -- El de la plataforma salió hace dos semanas, después del inventario inicial.
  update public.requerimientos set entregado_en = now() - interval '14 days' + interval '70 minutes' where id = v_rq4;
  update public.movimientos_materiales m set registrado_en = now() - interval '14 days' + interval '1 hour'
   where m.requerimiento_linea_id in (select l.id from public.requerimiento_lineas l where l.requerimiento_id = v_rq4);
  update public.requerimiento_lineas l
     set atendida_en = coalesce(q.entregado_en, q.listo_en_almacen_en, q.en_atencion_en)
    from public.requerimientos q
   where q.id = l.requerimiento_id and l.atendida_en = now();
  update public.conteos_inventario c set registrado_en = now() - interval '15 minutes'
   where c.registrado_en = now();
  update public.documentos_orden_servicio d
     set creado_en = coalesce(s.conformidad_en, s.iniciado_en)
    from public.ordenes_servicio s
   where s.id = d.orden_servicio_id and d.creado_en = now();
  update public.subcontrato_contratos c
     set creado_en = s.creado_en + interval '1 hour'
    from public.subcontratos s
   where s.id = c.subcontrato_id and c.creado_en = now();
  -- El recibo, una hora antes de que Administración diera el encargo por terminado.
  update public.recibos_honorarios r
     set creado_en = s.terminado_en - interval '1 hour'
    from public.subcontratos s
   where s.id = r.subcontrato_id and r.creado_en = now();

  v_avisos := array(select id from public.notificaciones where creado_en = now());
  -- Cada aviso lleva la hora del paso que anuncia, y lo que ya se atendió o es
  -- de días atrás va leído: la campana de Gerencia no muestra como pendiente
  -- una compra que ya aprobó.
  update public.notificaciones n
     set creado_en = coalesce(case
           when n.titulo like 'Compra por aprobar%' then c.aprobacion_pedida_en
           when n.titulo like 'Compra aprobada%'    then c.aprobado_en
           when n.titulo like 'Compra rechazada%'   then c.rechazado_en
           when n.titulo like 'Compra anulada%'     then c.anulada_en
           when n.titulo like 'Recojo programado%' or n.titulo like 'Guía de remisión por emitir%'
             then (select max(p.programado_en) from public.programacion_recojo p where p.orden_compra_id = c.id)
           when n.titulo like 'Ingreso por validar%' then c.dejado_en
           when n.titulo like 'Almacén observó%'    then c.entregado_almacen_en
         end, n.creado_en)
    from public.ordenes_compra_materiales c
   where n.origen_tabla = 'ordenes_compra_materiales' and n.origen_id = c.id and n.creado_en = now();
  update public.notificaciones n
     set creado_en = coalesce(case
           when n.titulo like 'Servicio por aprobar%' then s.creado_en
           when n.titulo like 'Servicio aprobado%'    then s.aprobado_en
           when n.titulo like 'Servicio rechazado%'   then s.rechazado_en
         end, n.creado_en)
    from public.ordenes_servicio s
   where n.origen_tabla = 'ordenes_servicio' and n.origen_id = s.id and n.creado_en = now();
  update public.notificaciones n
     set creado_en = coalesce(case
           when n.titulo like 'Requerimiento por revisar%' then coalesce(q.validado_en, q.creado_en)
           when n.titulo like 'Pedido por validar%'        then q.creado_en
           when n.titulo like 'Pedido validado%'           then q.validado_en
           when n.titulo like 'Pedido anulado%' or n.titulo like 'Pedido rechazado%' then q.anulado_en
           when n.titulo like 'Requerimiento por comprar%' or n.titulo like 'Por comprar%' then q.revision_stock_en
           when n.titulo like 'Listo en almacén%'      then q.listo_en_almacen_en
           when n.titulo like 'Requerimiento anulado%' then q.anulado_en
           when n.titulo like 'En compra%'             then q.en_atencion_en
           when n.titulo like 'Entregado%'             then q.entregado_en
         end, n.creado_en)
    from public.requerimientos q
   where n.origen_tabla = 'requerimientos' and n.origen_id = q.id and n.creado_en = now();
  update public.notificaciones n
     set creado_en = s.creado_en
    from public.subcontratos s
   where n.origen_tabla = 'subcontratos' and n.origen_id = s.id and n.creado_en = now();
  update public.notificaciones n
     set creado_en = d.creado_en
    from public.documentos_orden_servicio d
   where n.origen_tabla = 'documentos_orden_servicio' and n.origen_id = d.id and n.creado_en = now();
  update public.notificaciones n
     set creado_en = r.creado_en
    from public.recibos_honorarios r
   where n.origen_tabla = 'recibos_honorarios' and n.origen_id = r.id and n.creado_en = now();
  update public.notificaciones n
     set leida_en = n.creado_en + interval '1 hour'
   where n.leida_en is null and n.id = any (v_avisos)
     and n.origen_tabla in ('ordenes_compra_materiales', 'ordenes_servicio', 'requerimientos', 'subcontratos')
     and (n.creado_en < now() - interval '1 day'
          or (n.titulo like 'Compra por aprobar%' and exists (select 1 from public.ordenes_compra_materiales c
                where c.id = n.origen_id and c.aprobacion <> 'POR_APROBAR'))
          or (n.titulo like 'Servicio por aprobar%' and exists (select 1 from public.ordenes_servicio s
                where s.id = n.origen_id and s.aprobacion <> 'POR_APROBAR'))
          or (n.titulo like 'Requerimiento por revisar%' and exists (select 1 from public.requerimientos q
                where q.id = n.origen_id and q.estado <> 'POR_ATENDER'))
          or (n.titulo like 'Pedido por validar%' and exists (select 1 from public.requerimientos q
                where q.id = n.origen_id and q.estado <> 'PEDIDO'))
          or ((n.titulo like 'Recojo programado%' or n.titulo like 'Guía de remisión por emitir%')
              and exists (select 1 from public.ordenes_compra_materiales c
                where c.id = n.origen_id and c.recojo in ('EN_RECOJO', 'RECOGIDO', 'DEJADO')))
          or (n.titulo like 'Listo en almacén%' and exists (select 1 from public.requerimientos q
                where q.id = n.origen_id and q.estado = 'ENTREGADO'))
          or (n.titulo like 'Ingreso por validar%' and not exists (select 1 from public.ingresos_pendientes_almacen i
                where i.orden_compra_id = n.origen_id and i.estado = 'PENDIENTE')));
  perform set_config('session_replication_role', 'origin', true);

  -- Un aviso que se quedó con la hora de la carga es un título que el bloque de
  -- arriba ya no reconoce (cambió su texto): se le busca su paso.
  if exists (select 1 from public.notificaciones n
              where n.id = any (v_avisos) and n.creado_en = now()
                and n.origen_tabla in ('ordenes_compra_materiales', 'ordenes_servicio', 'requerimientos',
                                       'subcontratos', 'documentos_orden_servicio', 'recibos_honorarios')
                and n.origen_id is distinct from v_rq[11]) then
    raise exception 'La demostración deja avisos con la hora de la carga: revisa los títulos que reconoce el bloque de fechas.';
  end if;
  if exists (select 1 from public.v_kardex_almacen where saldo < 0) then
    raise exception 'La demostración deja un saldo negativo en el kardex: revisa el orden de los movimientos.';
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------ plata y personal
-- Lo que sigue a las compras: Contabilidad registra las facturas que anexó
-- Logística y carga las guías de remisión, Tesorería abre sus cuentas, paga
-- (facturas, servicios, una OC con boleta, recibos por honorarios y la planilla
-- diaria), cobra y cierra los días; Contabilidad factura el adelanto de tres
-- OT y la venta entera de la que se termina; Recursos Humanos pone
-- el costo y la remuneración del personal, la portería marca un mes de
-- asistencia, la supervisión sube sus reportes diarios y de ahí salen las horas
-- extras, la planilla diaria y el costeo; y una planilla del mes cerrada y otra
-- en borrador. Todo con las funciones reales y la sesión del puesto que da cada
-- paso, en el orden en que pasó: un día cerrado en la caja ya no acepta
-- movimientos, así que cada pago va antes del cierre de su día.
-- Lo que se escribe a mano lo dice en su sitio, con el porqué.
-- Centinela: las cuentas de Tesorería, que solo llena esta sección.

-- El cierre del día de una cuenta, como Tesorería: con el saldo que da la caja
-- (o el del banco, si no cuadra, con su porqué) y la captura del aplicativo.
create or replace function pg_temp.demo_cerrar(p_caja uuid, p_fecha date, p_tes uuid,
                                               p_diferencia numeric default 0, p_obs text default null)
returns void language plpgsql as $f$
declare
  v_ruta  text;
  v_final numeric;
begin
  if (select tipo from public.cajas where id = p_caja) = 'BANCO' then
    v_ruta := pg_temp.demo_subir('cierre-caja', p_caja::text, p_tes, 'jpg');
  end if;
  v_final := public.caja_saldo_al_empezar(p_caja, p_fecha)
           + coalesce((select sum(case when m.tipo = 'INGRESO' then m.monto else -m.monto end)
                         from public.movimientos_caja m
                        where m.caja_id = p_caja and m.fecha = p_fecha and m.anulado_en is null), 0);
  perform pg_temp.demo_como(p_tes);
  perform public.cerrar_dia_caja(gen_random_uuid(), p_caja, p_fecha, v_final + p_diferencia, p_obs, v_ruta);
end;
$f$;

do $$
declare
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_con     uuid;
  v_tes     uuid;
  v_rrhh    uuid;
  v_adm     uuid;
  v_ger     uuid;
  v_alm     uuid;
  v_ven     uuid;
  v_por     uuid;
  v_sup_prd uuid;
  v_sup_mtz uuid;
  v_prd     uuid := (select id from public.areas where codigo = 'PRD');
  v_mtz     uuid := (select id from public.areas where codigo = 'MTZ');
  v_area_adm uuid := (select id from public.areas where codigo = 'ADM');
  -- Las compras de la sección anterior, por su cotización.
  v_pint    uuid := (select id from public.ordenes_compra_materiales where referencia = 'PROF-2207');
  v_pl4     uuid := (select id from public.ordenes_compra_materiales where referencia = 'COT-AP-2281');
  v_ele     uuid := (select id from public.ordenes_compra_materiales where referencia = 'COT-SJ-109');
  v_disc    uuid := (select id from public.ordenes_compra_materiales where referencia = 'COT-SJ-118');
  v_mig     uuid := (select id from public.ordenes_compra_materiales where referencia = 'COT-SJ-131');
  v_plan    uuid := (select id from public.ordenes_compra_materiales where referencia = 'COT-AP-2290');
  v_esm     uuid := (select id from public.ordenes_compra_materiales where referencia = 'PROF-2231');
  v_os1     uuid := (select id from public.ordenes_servicio where referencia = 'COT-TSR-311');
  v_os2     uuid := (select id from public.ordenes_servicio where referencia = 'COT-TSR-318');
  v_os8     uuid := (select id from public.ordenes_servicio where referencia = 'COT-TSR-330');
  v_ferre   uuid := (select id from public.proveedores where razon_social = 'FERRETERÍA INDUSTRIAL SAN JORGE E.I.R.L.');
  v_pintu   uuid := (select id from public.proveedores where razon_social = 'PINTURAS Y RECUBRIMIENTOS DEL NORTE S.A.');
  v_sc1     uuid := (select id from public.subcontratos where descripcion = 'Soldadura de las cartelas de refuerzo de la tolva');
  v_sc5     uuid := (select id from public.subcontratos where descripcion = 'Instalación del sistema eléctrico y luces del furgón');
  v_ot1     uuid := (select id from public.ordenes_trabajo where numero = '0001-2026');
  v_ot2     uuid := (select id from public.ordenes_trabajo where numero = '0002-2026');
  v_ot3     uuid := (select id from public.ordenes_trabajo where numero = '0003-2026');
  v_ot4     uuid := (select id from public.ordenes_trabajo where numero = '0004-2026');
  v_cod1    text;
  v_cod3    text;
  -- Las tres cuentas de Tesorería.
  v_bcp     uuid := gen_random_uuid();
  v_bbva    uuid := gen_random_uuid();
  v_chica   uuid := gen_random_uuid();
  -- Las facturas que registra Contabilidad, por la OC de cada una.
  v_adq     jsonb := '{}';
  v_nc_ele  uuid := gen_random_uuid();
  v_bol1    uuid;
  v_bol2    uuid;
  -- Las cotizaciones de la tolva, la repotenciación, el furgón y la plataforma,
  -- de la sección de venta.
  v_cot     uuid[] := array(select (select id from public.cotizaciones_pdf where numero = n)
                              from unnest(array['9571-2026', '9574-2026', '9578-2026', '9580-2026']) with ordinality x(n, i)
                             order by i);
  v_fv      uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v_rec     uuid;
  v_rec_sc5 uuid := gen_random_uuid();
  v_pd1     uuid := gen_random_uuid();
  v_pd2     uuid := gen_random_uuid();
  v_pla_taller uuid := gen_random_uuid();
  v_pla_ofi uuid := gen_random_uuid();
  v_ofi1    uuid := gen_random_uuid();
  v_ofi2    uuid := gen_random_uuid();
  v_perm    uuid := gen_random_uuid();
  -- Los días de los reportes diarios, del más antiguo al de ayer.
  v_dias    date[];
  v_avisos  uuid[];
  v_saldo   record;
  v_t       record;
  v_d       date;
  v_i       int;
  v_id      uuid;
  v_ruta    text;
  v_act     jsonb;
  v_n       int;
  v_fva     uuid := gen_random_uuid();
  v_cob     uuid := gen_random_uuid();
  v_pag     uuid := gen_random_uuid();
  v_mov     uuid := gen_random_uuid();
  v_fv4     uuid := gen_random_uuid();
  v_fv5     uuid := gen_random_uuid();
  v_sup_acb uuid;
  v_cod4    text;
  v_guia0   uuid := gen_random_uuid();
begin
  if exists (select 1 from public.cajas) then
    return;
  end if;
  v_con     := pg_temp.demo_puesto('CONTABILIDAD', null);
  v_tes     := pg_temp.demo_puesto('TESORERIA', null);
  v_rrhh    := pg_temp.demo_puesto('RECURSOS_HUMANOS', null);
  v_adm     := pg_temp.demo_puesto('ADMINISTRACION', 'ADM');
  v_ger     := pg_temp.demo_puesto('GERENTE', 'GGE');
  v_alm     := pg_temp.demo_puesto('ALMACENERO', 'ALM');
  v_ven     := pg_temp.demo_puesto('VENDEDOR', 'GCO');
  v_por     := pg_temp.demo_puesto('PORTERO', 'RRH');
  v_sup_prd := pg_temp.demo_puesto('SUPERVISOR', 'PRD');
  v_sup_mtz := pg_temp.demo_puesto('SUPERVISOR', 'MTZ');
  v_sup_acb := pg_temp.demo_puesto('SUPERVISOR', 'ACB');
  if num_nulls(v_con, v_tes, v_rrhh, v_adm, v_ger, v_alm, v_ven, v_por, v_sup_prd, v_sup_mtz, v_sup_acb) > 0 then
    raise exception 'Plata y personal: faltan las fichas del personal de la demostración (Contabilidad, Tesorería, Recursos Humanos, Administración, Gerencia, Almacén, Ventas, la portería y las supervisiones de Producción, Maestranza y Acabados).';
  end if;
  if num_nulls(v_pint, v_pl4, v_ele, v_disc, v_mig, v_plan, v_esm, v_os1, v_os2, v_os8, v_sc1, v_sc5, v_ot1, v_ot2, v_ot3, v_ot4) > 0
     or cardinality(array_remove(v_cot, null)) <> 4 then
    raise exception 'Plata y personal: faltan las compras, los servicios, las cotizaciones o las OT de las secciones anteriores.';
  end if;
  select u.codigo_interno into v_cod1 from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = v_ot1;
  select u.codigo_interno into v_cod3 from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = v_ot3;
  select u.codigo_interno into v_cod4 from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = v_ot4;
  set constraints all immediate;

  -- ----------------------------------------------------- tipo de cambio
  -- Contabilidad anota el de SUNAT de cada día de las últimas tres semanas. La
  -- pantalla lo inserta directo en la tabla, por su política: va igual.
  perform pg_temp.demo_como(v_con);
  set local role authenticated;
  insert into public.tipos_de_cambio (fecha, compra, venta, fuente, registrado_por)
  select d::date, 3.738 + (extract(doy from d)::int % 7) * 0.002, 3.744 + (extract(doy from d)::int % 7) * 0.002, 'SUNAT', v_con
    from generate_series(v_hoy - 21, v_hoy, interval '1 day') d
   where extract(isodow from d) < 7;
  reset role;

  -- -------------------------------------------------- guías de remisión
  -- Contabilidad emite la guía con que el conductor lleva lo que recoge: dos de
  -- las compras que siguen por recoger (al conductor le llega el aviso) y dos de
  -- las que ya dejó en almacén. La primera de la pintura salió con el peso de
  -- otra compra y se anuló.
  perform pg_temp.demo_archivo('guias-remision', 'compra/' || v_pint || '/' || v_guia0 || '.pdf', v_con, 'application/pdf');
  perform public.cargar_guia_remision(v_guia0, v_pint, 'T001-00009409', v_hoy, 'T001-00009409.pdf');
  perform public.anular_guia_remision(v_guia0, 'Salió con el peso de otra compra: la reemplaza la T001-00009410.');
  for v_t in
    select * from (values (v_plan, 'T001-00009412'), (v_esm, 'T001-00009413'),
                          (v_pint, 'T001-00009410'), (v_pl4, 'T001-00009411')) as g(oc, numero)
  loop
    v_id := gen_random_uuid();
    perform pg_temp.demo_archivo('guias-remision', 'compra/' || v_t.oc || '/' || v_id || '.pdf', v_con, 'application/pdf');
    perform public.cargar_guia_remision(v_id, v_t.oc, v_t.numero, v_hoy, v_t.numero || '.pdf');
  end loop;

  -- Almacén anota lo que llegó con tres compras: la pintura vino por agencia y
  -- en dos facturas. Los bujes se pagaron de la caja chica, sin comprobante.
  perform pg_temp.demo_como(v_alm);
  perform public.anotar_documentos_recibidos(v_ele, null, array['F001-011254'], false, 'EG01-000869', 'LOCAL', null, null);
  perform public.anotar_documentos_recibidos(v_disc, null, array['F001-011273'], false, 'EG01-000877', 'LOCAL',
    'La factura llegó por los cien discos; la guía, por los sesenta que entraron', null);
  perform public.anotar_documentos_recibidos(v_pint, null, array['F002-004518', 'F002-004519'], false, '0003-001245', 'ENVIADO',
    'La segunda factura es del flete de la agencia', null);
  perform public.anotar_documentos_recibidos(null, v_os8, '{}', true, null, null,
    'Se pagó de la caja chica al recogerlos: el tornero no dio comprobante', null);

  -- ------------------------------------------- facturas de compra registradas
  -- Contabilidad registra las facturas que anexó Logística, con los datos de
  -- cada una; la de base queda por registrar («esperan a Contabilidad»). Va como
  -- la pantalla: el borrador con el rol de la sesión y su paso a registrada, por
  -- las políticas de Contabilidad; el PDF es el que anexó Logística.
  perform pg_temp.demo_como(v_con);
  for v_t in
    select c.id as oc, c.proveedor, p.numero_documento as ruc, c.condicion_pago, c.dias_credito, c.moneda,
           public.total_orden_compra(c.id) as total, d.id as documento, d.numero_documento, d.fecha_emision
      from public.ordenes_compra_materiales c
      join public.proveedores p on p.id = c.proveedor_id
      join public.documentos_compra_material d on d.orden_compra_id = c.id and d.tipo = 'FACTURA' and d.anulado_en is null
     where c.id in (v_pint, v_pl4, v_ele, v_disc, v_mig)
     order by d.fecha_emision
  loop
    v_id := gen_random_uuid();
    set local role authenticated;
    insert into public.adquisiciones
      (id, tipo, proveedor, ruc_proveedor, numero_documento, fecha_emision, fecha_vencimiento, moneda, total,
       condicion_pago, orden_compra_id, documento_compra_id, observacion)
    values (v_id, 'FACTURA_COMPRA', v_t.proveedor, v_t.ruc, v_t.numero_documento, v_t.fecha_emision,
            v_t.fecha_emision + case when v_t.condicion_pago = 'CREDITO' then v_t.dias_credito else 0 end,
            v_t.moneda, v_t.total, v_t.condicion_pago, v_t.oc, v_t.documento, '');
    update public.adquisiciones set estado = 'REGISTRADA' where id = v_id;
    if not found then
      raise exception 'Plata y personal: la política de adquisiciones ya no deja a Contabilidad registrar la factura %.', v_t.numero_documento;
    end if;
    reset role;
    v_adq := v_adq || jsonb_build_object(v_t.oc::text, v_id);
  end loop;

  -- ---------------------------------------------------- cuentas y su apertura
  -- Tesorería abre sus tres cuentas hace un mes, con la captura del saldo de ese
  -- día (la cuenta en efectivo no la lleva).
  v_ruta := pg_temp.demo_subir('apertura-caja', v_bcp::text, v_tes, 'jpg');
  perform pg_temp.demo_como(v_tes);
  perform public.guardar_caja(v_bcp, 'BCP soles', 'BANCO', 'BCP', 'PEN', 85000, v_hoy - 30, true, v_ruta, true);
  v_ruta := pg_temp.demo_subir('apertura-caja', v_bbva::text, v_tes, 'jpg');
  perform pg_temp.demo_como(v_tes);
  perform public.guardar_caja(v_bbva, 'BBVA dólares', 'BANCO', 'BBVA', 'USD', 6500, v_hoy - 30, true, v_ruta, true);
  perform public.guardar_caja(v_chica, 'Caja chica', 'EFECTIVO', null, 'PEN', 1500, v_hoy - 30, true, null, true);

  -- ------------------------------------------------------------ venta
  -- Contabilidad factura lo que vendió Ventas, por la cotización aprobada de
  -- cada OT (sección de venta).
  -- La primera factura de la repotenciación salió por el total y Contabilidad
  -- la anuló: la que vale es la del adelanto.
  v_ruta := pg_temp.demo_subir('facturas-venta', v_fva::text, v_con);
  perform public.registrar_factura_venta_de_unidad(v_fva, v_cot[2], 'E001-9404', pg_temp.demo_habil(14), pg_temp.demo_habil(14) + 7,
    'PEN', 23600, 'Repotenciación de la tolva', v_ruta, 'E001-9404.pdf', 1);
  perform public.anular_factura_venta(v_fva, 'Salió por el total y el cliente paga primero el 50 %: la reemplaza la E001-9405.');
  -- Contabilidad factura el adelanto de cada una: el de la tolva al contado, el
  -- de la repotenciación a siete días (ya vencido) y el del furgón a quince.
  for v_i in 1..3 loop
    v_ruta := pg_temp.demo_subir('facturas-venta', v_fv[v_i]::text, v_con);
    perform public.registrar_factura_venta_de_unidad(v_fv[v_i], v_cot[v_i],
      (array['E001-9412', 'E001-9405', 'E001-9419'])[v_i],
      pg_temp.demo_habil((array[10, 13, 5])[v_i]), pg_temp.demo_habil((array[10, 13, 5])[v_i]) + (array[0, 7, 15])[v_i],
      'PEN', (array[40120, 11800, 29500])[v_i], 'Adelanto 50 %', v_ruta,
      (array['E001-9412', 'E001-9405', 'E001-9419'])[v_i] || '.pdf', 1);
  end loop;
  -- Y el saldo de la tolva, al contado: con su cobro, la OT queda facturada y
  -- cobrada entera.
  v_ruta := pg_temp.demo_subir('facturas-venta', v_fv4::text, v_con);
  perform public.registrar_factura_venta_de_unidad(v_fv4, v_cot[1], 'E001-9426', pg_temp.demo_habil(4), pg_temp.demo_habil(4),
    'PEN', 40120, 'Saldo 50 %', v_ruta, 'E001-9426.pdf', 1);
  -- La plataforma, que termina esta semana, se factura entera y al contado: el
  -- cliente la paga para que Tesorería libere la entrega.
  v_ruta := pg_temp.demo_subir('facturas-venta', v_fv5::text, v_con);
  perform public.registrar_factura_venta_de_unidad(v_fv5, v_cot[4], 'E001-9417', pg_temp.demo_habil(6), pg_temp.demo_habil(6),
    'PEN', 38940, 'Plataforma con barandas abatibles: valor total', v_ruta, 'E001-9417.pdf', 1);

  -- ---------------------------------------------- OC con boleta, de hoy
  -- Dos compras chicas a la ferretería y a la de pinturas que van con boleta:
  -- Tesorería las paga por su OC, sin factura de por medio.
  perform pg_temp.demo_como(pg_temp.demo_puesto('COMPRADOR', 'LOG'));
  v_bol1 := public.emitir_compra_directa(gen_random_uuid(), v_ferre, 'COT-SJ-149',
    'Discos de corte para el taller', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('DIS-CORTE'), 'cantidad', 10, 'precio', 9.50)),
    v_hoy + 1, 'CONTADO', 0, 'PEN', false, 'PLANTA');
  v_bol2 := public.emitir_compra_directa(gen_random_uuid(), v_pintu, 'PROF-2246',
    'Thinner acrílico para la limpieza de las pistolas', jsonb_build_array(
      jsonb_build_object('material_id', pg_temp.demo_mat('THI-ACR'), 'cantidad', 6, 'precio', 32)),
    v_hoy + 2, 'CONTADO', 0, 'PEN', false, 'PLANTA');
  perform pg_temp.demo_como(v_ger);
  perform public.aprobar_compra(v_bol1);
  perform public.aprobar_compra(v_bol2);

  -- ------------------------------------------------- recibos por honorarios
  -- Administración registra el adelanto del encargo eléctrico del furgón, que sigue vigente.
  v_ruta := pg_temp.demo_subir('subcontratos', v_sc5::text, v_adm);
  perform public.registrar_recibo_honorarios(v_rec_sc5, v_sc5, 'E001-31', pg_temp.demo_habil(3),
    'Adelanto del 50 % de la instalación eléctrica del furgón', 1200, false, v_ruta);
  v_ruta := pg_temp.demo_subir('subcontratos', v_sc5::text, v_adm);
  perform public.registrar_recibo_honorarios(gen_random_uuid(), v_sc5, 'E001-32', pg_temp.demo_habil(1),
    'Segundo pago a cuenta: el cableado del techo', 600, false, v_ruta);

  -- --------------------------------------------------- Recursos Humanos
  -- La cuenta de sueldo, el costo para la empresa y la remuneración de cada
  -- persona del taller, y su fecha de ingreso. Dos personas de la oficina, de
  -- planilla administrativa. Los DNI de la oficina son de la serie 9999997x,
  -- que el RENIEC no ha asignado.
  perform pg_temp.demo_como(v_rrhh);
  perform public.rrhh_guardar_trabajador(v_ofi1, 'MILAGROS', 'SALAZAR RÍOS', '99999970', 'Asistente contable', v_area_adm,
    '08:30', '17:30', 'BCP', 'SUELDO', '0000000000000', '00000000000000000000');
  perform public.rrhh_guardar_trabajador(v_ofi2, 'RENZO', 'CÁRDENAS LUNA', '99999971', 'Asistente administrativo', v_area_adm,
    '08:30', '17:30', 'BBVA', 'SUELDO', '0000000000000000', '00000000000000000000');
  perform public.rrhh_guardar_planilla_trabajador(v_ofi1, 'ADMINISTRATIVA');
  perform public.rrhh_guardar_planilla_trabajador(v_ofi2, 'ADMINISTRATIVA');
  for v_t in
    select t.id, t.nombres, t.apellidos, t.cargo, t.area_id, t.hora_entrada, t.hora_salida, x.dni,
           row_number() over (order by x.dni) as n
      from public.trabajadores t
      join (select id, dni from public.trabajadores) x on x.id = t.id
     where t.activo
  loop
    if v_t.id not in (v_ofi1, v_ofi2) then
      perform public.rrhh_guardar_trabajador(v_t.id, v_t.nombres, v_t.apellidos, v_t.dni, v_t.cargo, v_t.area_id,
        v_t.hora_entrada, v_t.hora_salida, case when v_t.n % 3 = 0 then 'BBVA' else 'BCP' end, 'SUELDO',
        '0000000000000', null);
    end if;
    perform public.rrhh_guardar_ingreso_trabajador(v_t.id, v_hoy - 200 - 37 * v_t.n::int);
    perform public.rrhh_guardar_remuneracion_trabajador(v_t.id,
      case when v_t.cargo ilike 'soldador%' or v_t.cargo ilike 'electricista%' then 2600
           when v_t.cargo ilike 'asistente%' then 2300 when v_t.cargo ilike 'ayudante%' then 1600 else 2100 end);
    perform public.rrhh_guardar_costo_trabajador(v_t.id,
      case when v_t.cargo ilike 'soldador%' or v_t.cargo ilike 'electricista%' then 3380
           when v_t.cargo ilike 'asistente%' then 2990 when v_t.cargo ilike 'ayudante%' then 2080 else 2730 end);
  end loop;

  -- Un mes de asistencia, de lunes a sábado. `marcar_asistencia` toma la hora
  -- del reloj y solo marca hoy, así que las marcas de los días anteriores (y las
  -- de hoy que ya pasaron) se anotan como las deja esa
  -- función: a nombre de la portería, con la tardanza contada contra la hora de
  -- entrada de cada persona y la tolerancia de la regla de Recursos Humanos.
  -- Carlos llega tarde cuatro veces, Julio faltó un día y Elsa marca hasta su baja.
  -- Va como `postgres`: `authenticated` no inserta en `asistencias`, solo la
  -- función.
  -- Los días de los reportes diarios van antes, para que la portería cuadre con
  -- ellos: Marco entra dos horas tarde el día de su permiso y Jorge y Luis
  -- salen dos horas después los dos días de horas extras.
  v_dias := array(select pg_temp.demo_habil(n) from generate_series(6, 1, -1) n);
  insert into public.asistencias (trabajador_id, fecha, tipo, marcado_en, hora, tardanza_minutos, es_tardanza,
                                  registrado_por, creado_en)
  select m.trabajador_id, m.fecha, m.tipo, (m.fecha + m.hora) at time zone 'America/Lima', m.hora,
         m.tarde, m.tarde > (select coalesce(tolerancia_minutos, 0) from public.rrhh_regla_tardanza where id),
         v_por, (m.fecha + m.hora) at time zone 'America/Lima'
    from (
      select t.id as trabajador_id, d::date as fecha, k.tipo,
             case when k.tipo = 'INGRESO' and t.apellidos = 'HUAMÁN ROJAS' and d::date = v_dias[2]
                    then t.hora_entrada + interval '2 hours' - interval '8 minutes'
                  when k.tipo = 'INGRESO' then t.hora_entrada + make_interval(mins => e.llega)
                  when t.apellidos in ('QUISPE MAMANI', 'TORRES CHÁVEZ') and d::date in (v_dias[1], v_dias[3])
                    then t.hora_salida + interval '2 hours' + make_interval(mins => length(t.nombres))
                  else t.hora_salida + make_interval(mins => (extract(day from d)::int * 7 + length(t.apellidos)) % 12) end as hora,
             case when k.tipo = 'INGRESO' and not (t.apellidos = 'HUAMÁN ROJAS' and d::date = v_dias[2])
                  then greatest(e.llega, 0) else 0 end as tarde
        from public.trabajadores t
        cross join generate_series(v_hoy - 30, v_hoy, interval '1 day') d
        cross join (values ('INGRESO'), ('SALIDA')) as k(tipo)
        cross join lateral (
          select case
                   when t.apellidos = 'VARGAS LEÓN' and d::date in (pg_temp.demo_habil(20), pg_temp.demo_habil(13), pg_temp.demo_habil(7), pg_temp.demo_habil(3))
                     then 9 + (extract(day from d)::int % 4) * 7
                   else -15 + (extract(day from d)::int * 3 + length(t.nombres)) % 17
                 end as llega) e
       where extract(isodow from d) < 7
         and (t.fecha_ingreso is null or d::date >= t.fecha_ingreso)
         and (t.fecha_baja is null or d::date <= t.fecha_baja)
         and not (t.apellidos = 'PARI CONDORI' and d::date = pg_temp.demo_habil(11))
    ) m
   -- Hoy, solo lo que ya pasó: el ingreso de la mañana y, si la carga corre de
   -- noche, también la salida.
   where m.fecha < v_hoy or m.fecha + m.hora <= (now() at time zone 'America/Lima') - interval '10 minutes';

  -- Los reportes diarios de la última semana de trabajo (se suben hasta siete
  -- días después): Producción en la tolva, Maestranza en el furgón y, los dos
  -- primeros días, Acabados en la pintura de la plataforma (el segundo la deja
  -- en 90 %: falta el retoque que Calidad observó esa mañana), con las horas de
  -- cada persona. Jorge y Luis se quedan dos horas más dos días. Marco
  -- pidió dos horas de permiso el segundo día.
  for v_i in 1..6 loop
    v_d := v_dias[v_i];
    if v_i <= 2 then
      perform pg_temp.demo_como(v_sup_acb);
      perform public.registrar_reporte_diario(gen_random_uuid(), v_d, v_cod4, 'Pintura de la plataforma',
        case v_i when 1 then 'Arenado del chasis y base epóxica.'
                 else 'Acabado de poliuretano. Queda el retoque de la baranda izquierda que observó Calidad.' end,
        jsonb_build_array(coalesce(
          (select jsonb_build_object('actividad_id', a.id) from public.codigo_actividades a
            where a.codigo_interno = public.normalizar_codigo_interno(v_cod4)
              and a.descripcion = 'Arenado y pintura de la plataforma'),
          jsonb_build_object('descripcion', 'Arenado y pintura de la plataforma'))
          || jsonb_build_object('avance', case v_i when 1 then 50 else 90 end, 'personal', (
             select jsonb_agg(jsonb_build_object('trabajador_id', t.id, 'horas', 8))
               from public.trabajadores t
              where t.activo and t.apellidos in ('CCAMA FLORES', 'MENDOZA SALAS')))),
        null, null);
    end if;
    perform pg_temp.demo_como(v_sup_prd);
    select coalesce(jsonb_agg(jsonb_build_object('actividad_id', a.id)), '[]') into v_act
      from public.codigo_actividades a
     where a.codigo_interno = public.normalizar_codigo_interno(v_cod1) and a.descripcion = 'Armado y soldadura de la estructura de la tolva';
    perform public.registrar_reporte_diario(gen_random_uuid(), v_d, v_cod1, 'Avance de la tolva',
      'Armado de la estructura y montaje de cartelas.',
      jsonb_build_array(
        (case when jsonb_array_length(v_act) = 0
              then jsonb_build_object('descripcion', 'Armado y soldadura de la estructura de la tolva')
              else v_act->0 end)
        || jsonb_build_object('avance', 12 * v_i, 'personal', (
             select jsonb_agg(jsonb_build_object('trabajador_id', t.id, 'horas',
                      case when t.apellidos in ('QUISPE MAMANI', 'TORRES CHÁVEZ') and v_i in (1, 3) then 10
                           when t.apellidos = 'HUAMÁN ROJAS' and v_i = 2 then 6 else 8 end))
               from public.trabajadores t
              where t.activo and t.apellidos in ('QUISPE MAMANI', 'TORRES CHÁVEZ', 'HUAMÁN ROJAS', 'PARI CONDORI')))),
      null, null);
    perform pg_temp.demo_como(v_sup_mtz);
    select coalesce(jsonb_agg(jsonb_build_object('actividad_id', a.id)), '[]') into v_act
      from public.codigo_actividades a
     where a.codigo_interno = public.normalizar_codigo_interno(v_cod3) and a.descripcion = 'Corte y plegado de las planchas del furgón';
    perform public.registrar_reporte_diario(gen_random_uuid(), v_d, v_cod3, 'Avance del furgón',
      'Corte y plegado de las planchas del techo y los laterales.',
      jsonb_build_array(
        (case when jsonb_array_length(v_act) = 0
              then jsonb_build_object('descripcion', 'Corte y plegado de las planchas del furgón')
              else v_act->0 end)
        || jsonb_build_object('avance', 10 * v_i, 'personal', (
             select jsonb_agg(jsonb_build_object('trabajador_id', t.id, 'horas', 8))
               from public.trabajadores t
              where t.activo and t.apellidos in ('NÚÑEZ PAREDES', 'VARGAS LEÓN')))),
      null, null);
  end loop;

  -- El permiso de Marco, que Recursos Humanos descuenta.
  perform pg_temp.demo_como(v_rrhh);
  perform public.rrhh_registrar_permiso(v_perm, (select id from public.trabajadores where apellidos = 'HUAMÁN ROJAS'),
    v_dias[2], 2, 'Cita médica en EsSalud a primera hora');
  perform public.rrhh_descontar_permiso(gen_random_uuid(), v_perm);

  -- Gerencia y Recursos Humanos dan su visto a los reportes de los dos primeros
  -- días; Recursos Humanos decide las horas extras del primero (las de Jorge se
  -- pagan, las de Luis se reservan) y arma la planilla diaria, que Tesorería paga
  -- entera. Después, el visto de los dos días siguientes, otra decisión y la
  -- segunda planilla, que Tesorería paga en parte. El quinto día lleva solo el
  -- visto de Gerencia y el sexto espera los dos.
  for v_i in 1..5 loop
    for v_id in select r.id from public.reportes_diarios r where r.fecha = v_dias[v_i] and r.anulado_en is null loop
      perform pg_temp.demo_como(v_ger);
      perform public.validar_reporte_diario(v_id, 'GERENCIA');
      if v_i <= 4 then
        perform pg_temp.demo_como(v_rrhh);
        perform public.validar_reporte_diario(v_id, 'RRHH');
      end if;
    end loop;
    if v_i = 2 then
      perform pg_temp.demo_como(v_rrhh);
      perform public.rrhh_decidir_horas_extras(gen_random_uuid(), t.id, v_dias[1],
                                               case when t.apellidos = 'QUISPE MAMANI' then 'PAGAR' else 'RESERVAR' end)
         from public.trabajadores t where t.apellidos in ('QUISPE MAMANI', 'TORRES CHÁVEZ');
      if not found then raise exception 'Plata y personal: faltan Jorge y Luis en el personal de la demostración.'; end if;
      perform public.enviar_planilla_diaria(v_pd1);
    elsif v_i = 4 then
      perform pg_temp.demo_como(v_rrhh);
      perform public.rrhh_decidir_horas_extras(gen_random_uuid(), t.id, v_dias[3], 'PAGAR')
         from public.trabajadores t where t.apellidos = 'QUISPE MAMANI';
      if not found then raise exception 'Plata y personal: falta Jorge en el personal de la demostración.'; end if;
      perform public.enviar_planilla_diaria(v_pd2);
    end if;
  end loop;

  -- Un permiso de Óscar para pasado mañana, que espera.
  perform pg_temp.demo_como(v_rrhh);
  perform public.rrhh_registrar_permiso(gen_random_uuid(), (select id from public.trabajadores where apellidos = 'NÚÑEZ PAREDES'),
    (select d::date from generate_series(v_hoy + 2, v_hoy + 3, interval '1 day') d where extract(isodow from d) < 7 limit 1),
    3, 'Trámite de su brevete en el MTC');
  -- Observaciones del mes.
  perform public.rrhh_registrar_observacion(gen_random_uuid(), (select id from public.trabajadores where apellidos = 'VARGAS LEÓN'),
    pg_temp.demo_habil(3), 'AMONESTACION_VERBAL', 'TARDANZAS', 'Cuarta tardanza del mes: se le recordó la hora de entrada y el descuento.', null, null);
  perform public.rrhh_registrar_observacion(gen_random_uuid(), (select id from public.trabajadores where apellidos = 'PARI CONDORI'),
    v_dias[3], 'OBSERVACION', 'EPP', 'Trabajaba en la tolva sin sus lentes de seguridad; se le dieron unos de la caseta.', v_cod1, null);

  -- El sueldo del mes pasado de las dos personas de la oficina: Tesorería deposita uno, más abajo, y el otro
  -- la espera en «Sueldos de la oficina».
  perform public.rrhh_registrar_pago_oficina(gen_random_uuid(), v_ofi1, (date_trunc('month', v_hoy) - interval '1 month')::date,
    (date_trunc('month', v_hoy) - interval '1 day')::date, 2300, 207, null);
  perform public.rrhh_registrar_pago_oficina(gen_random_uuid(), v_ofi2, (date_trunc('month', v_hoy) - interval '1 month')::date,
    (date_trunc('month', v_hoy) - interval '1 day')::date, 2300, 207, null);

  -- La planilla del taller del mes pasado, repartida entre las cuatro OT que
  -- estaban en el taller (la tolva, la repotenciación hoy en pausa, el furgón y
  -- la plataforma que se entrega esta semana) y cerrada, con quien
  -- trabajó ese mes aunque ya no esté (Elsa salió en noviembre); la de la oficina de este mes, en borrador. La pantalla
  -- inserta la planilla y sus personas en la tabla, por sus políticas: va igual.
  -- El DNI de cada persona lo trae la pantalla, que lo lee por su función: aquí
  -- se lee antes de tomar el rol de la sesión.
  select jsonb_agg(jsonb_build_object(
           'planilla_id', case when t.planilla = 'TALLER' then v_pla_taller else v_pla_ofi end,
           'nombre', t.nombres || ' ' || t.apellidos, 'documento', t.dni, 'monto', coalesce(r.remuneracion_mensual, 2100)))
    into v_act
    from public.trabajadores t left join public.trabajador_remuneraciones r on r.trabajador_id = t.id
   where r.trabajador_id is not null
      or (t.planilla = 'TALLER' and t.fecha_baja >= (date_trunc('month', v_hoy) - interval '1 month')::date);
  set local role authenticated;
  insert into public.planillas (id, tipo, periodo, moneda, observacion, registrado_por)
  values (v_pla_taller, 'TALLER', (date_trunc('month', v_hoy) - interval '1 month')::date, 'PEN',
          'Planilla del taller del mes', v_rrhh),
         (v_pla_ofi, 'ADMINISTRATIVA', date_trunc('month', v_hoy)::date, 'PEN', '', v_rrhh);
  insert into public.planilla_personas (planilla_id, nombre, documento, monto, registrado_por)
  select x.planilla_id, x.nombre, x.documento, x.monto, v_rrhh
    from jsonb_to_recordset(v_act) as x(planilla_id uuid, nombre text, documento text, monto numeric);
  reset role;
  perform public.repartir_planilla_en_partes_iguales(v_pla_taller,
    array(select id from public.planilla_personas where planilla_id = v_pla_taller), array[v_ot1, v_ot2, v_ot3, v_ot4]);
  perform public.cerrar_planilla(v_pla_taller);

  -- ---------------------------------------------------------- costeo
  -- Administración carga los gastos del local de este mes y del anterior.
  perform pg_temp.demo_como(v_adm);
  perform public.registrar_gasto_general(gen_random_uuid(), g.periodo, g.concepto, g.descripcion, g.monto, 'PEN', 'HORAS', null)
     from (values
       (date_trunc('month', v_hoy)::date, 'ELECTRICIDAD', 'Recibo de Hidrandina del mes', 1850.40),
       (date_trunc('month', v_hoy)::date, 'AGUA', 'Recibo de Sedalib del mes', 318.70),
       (date_trunc('month', v_hoy)::date, 'INTERNET', 'Fibra óptica de la oficina y del taller', 289.00),
       ((date_trunc('month', v_hoy) - interval '1 month')::date, 'ELECTRICIDAD', 'Recibo de Hidrandina del mes', 1924.10),
       ((date_trunc('month', v_hoy) - interval '1 month')::date, 'SEGURIDAD', 'Monitoreo de las cámaras y la alarma', 450.00))
       as g(periodo, concepto, descripcion, monto);
  -- El costeo de la plataforma se cierra en la sección del taller, cuando se
  -- entrega: antes de eso todavía le llegan horas.

  -- -------------------------------------------------- la caja, día por día
  -- Cada pago y cobro mueve su cuenta en su fecha, de lunes a sábado; los días
  -- ya revisados se cierran después, en orden.
  perform pg_temp.demo_como(v_tes);
  -- Hace diez días: el mantenimiento de la cuenta.
  perform public.registrar_movimiento_caja(gen_random_uuid(), v_bcp, pg_temp.demo_habil(9), 'EGRESO', 42.60,
    'Mantenimiento de cuenta e ITF', null, null, null);
  -- Hace nueve: entra el adelanto de la tolva, al contado.
  v_ruta := pg_temp.demo_subir('cobros-venta', v_fv[1]::text, v_tes);
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fv[1], pg_temp.demo_habil(8), 40120, true, '004127788', v_ruta, v_bcp, null);
  -- Hace ocho: se repone la caja chica.
  perform public.registrar_transferencia_caja(gen_random_uuid(), v_bcp, v_chica, pg_temp.demo_habil(7), 800, null,
    'Reposición de la caja chica', '004129015');
  -- Hace siete: gastos menores en efectivo.
  perform public.registrar_movimiento_caja(gen_random_uuid(), v_chica, pg_temp.demo_habil(6), 'EGRESO', 45,
    'Movilidad del conductor para los recojos', 'PLANTA', null, null);
  perform public.registrar_movimiento_caja(gen_random_uuid(), v_chica, pg_temp.demo_habil(6), 'EGRESO', 68.50,
    'Útiles de oficina', null, null, null);
  -- Hace seis: el cliente de la plataforma paga su factura entera.
  v_ruta := pg_temp.demo_subir('cobros-venta', v_fv5::text, v_tes);
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fv5, pg_temp.demo_habil(5), 38940, true, '004130870', v_ruta, v_bcp, null);
  -- Hace cinco: la factura de los electrodos, al contado.
  v_ruta := pg_temp.demo_subir('pagos-facturas', (v_adq->>v_ele::text), v_tes);
  perform public.registrar_pago_factura(gen_random_uuid(), (v_adq->>v_ele::text)::uuid, pg_temp.demo_habil(4), 859.04, '004131562', v_ruta, v_bcp, null);
  -- Hace tres: dólares a soles para los pagos de la semana, y Contabilidad
  -- registra la nota de crédito de los electrodos.
  perform public.registrar_transferencia_caja(gen_random_uuid(), v_bbva, v_bcp, pg_temp.demo_habil(3), 1000, 3752,
    'Cambio de dólares para los pagos de la semana', '0011-7724');
  v_ruta := pg_temp.demo_subir('notas-credito', (v_adq->>v_ele::text), v_con);
  perform public.registrar_nota_credito(v_nc_ele, (v_adq->>v_ele::text)::uuid, 'FC01-000318', pg_temp.demo_habil(3), 59.04, 'DESCUENTO', null,
    'Diferencia con el precio de lista de los electrodos', v_ruta);
  -- Hace dos: la comisión del cambio que el banco cobró (la diferencia del
  -- cierre de ayer), a cuenta de la pintura, la detracción del corte de cartelas y el
  -- recibo de la soldadura de cartelas.
  perform pg_temp.demo_como(v_tes);
  perform public.registrar_movimiento_caja(gen_random_uuid(), v_bcp, pg_temp.demo_habil(2), 'EGRESO', 12.50,
    'Comisión del cambio de dólares del día anterior', null, null, null);
  v_ruta := pg_temp.demo_subir('pagos-facturas', (v_adq->>v_pint::text), v_tes);
  perform public.registrar_pago_factura(gen_random_uuid(), (v_adq->>v_pint::text)::uuid, pg_temp.demo_habil(2), 500, '004133870', v_ruta, v_bcp, null);
  select * into v_saldo from public.saldos_de_servicios(array[v_os1]);
  v_ruta := pg_temp.demo_subir('pagos-servicio', v_os1::text, v_tes);
  perform public.registrar_pago_servicio(gen_random_uuid(), v_os1, pg_temp.demo_habil(2), v_saldo.saldo_detraccion, false, '00093418',
    null, v_ruta, v_bcp, null, 'DETRACCION');
  select id into v_rec from public.recibos_honorarios where subcontrato_id = v_sc1 and anulado_en is null;
  v_ruta := pg_temp.demo_subir('subcontratos', v_sc1::text, v_tes);
  perform public.registrar_pago_recibo_honorarios(gen_random_uuid(), v_rec, pg_temp.demo_habil(2), '004133902', v_ruta, v_bcp, null);
  -- El sueldo de una de las dos personas de la oficina, menos el 13 % de ONP que se le retuvo.
  perform public.tesoreria_pagar_sueldo_oficina(gen_random_uuid(), p.id, pg_temp.demo_habil(2), round(p.monto * 0.87, 2), '004133911', v_bcp, null)
     from public.oficina_pagos p where p.trabajador_id = v_ofi1 and p.anulado_en is null;
  if not found then raise exception 'Plata y personal: falta el sueldo de la oficina que Tesorería deposita.'; end if;
  -- Ayer: el saldo del corte de cartelas, la detracción de las bocinas, la
  -- devolución de la ferretería y parte del adelanto del furgón; y Pinturas
  -- descuenta el galón abollado.
  select * into v_saldo from public.saldos_de_servicios(array[v_os1]);
  v_ruta := pg_temp.demo_subir('pagos-servicio', v_os1::text, v_tes);
  perform public.registrar_pago_servicio(gen_random_uuid(), v_os1, pg_temp.demo_habil(1), v_saldo.saldo_proveedor, true, '004135011',
    'F001-000731', v_ruta, v_bcp, null, 'PROVEEDOR');
  select * into v_saldo from public.saldos_de_servicios(array[v_os2]);
  v_ruta := pg_temp.demo_subir('pagos-servicio', v_os2::text, v_tes);
  perform public.registrar_pago_servicio(gen_random_uuid(), v_os2, pg_temp.demo_habil(1), v_saldo.saldo_detraccion, false, '00093502',
    null, v_ruta, v_bcp, null, 'DETRACCION');
  v_ruta := pg_temp.demo_subir('notas-credito', v_nc_ele::text, v_tes);
  perform public.registrar_reembolso_nota_credito(gen_random_uuid(), v_nc_ele, pg_temp.demo_habil(1), 59.04, '004135240', v_ruta, v_bcp, null);
  v_ruta := pg_temp.demo_subir('cobros-venta', v_fv[3]::text, v_tes);
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fv[3], pg_temp.demo_habil(1), 15000, false, '004135377', v_ruta, v_bcp, null);
  v_ruta := pg_temp.demo_subir('notas-credito', (v_adq->>v_pint::text), v_con);
  perform public.registrar_nota_credito(gen_random_uuid(), (v_adq->>v_pint::text)::uuid, 'FC02-000104', pg_temp.demo_habil(1), 100, 'DESCUENTO', null,
    'Descuento por un galón de base que llegó con la lata abollada', v_ruta);
  -- También ayer: a cuenta de los discos (vencida, queda en parte), el recibo
  -- de la tolva, el saldo de la tolva, una parte de la repotenciación vencida y
  -- lo que se anuló: un cobro de la repotenciación que era de otro
  -- cliente y un pago anotado en la factura de la pintura que era de otra.
  perform pg_temp.demo_como(v_tes);
  v_ruta := pg_temp.demo_subir('pagos-facturas', (v_adq->>v_disc::text), v_tes);
  perform public.registrar_pago_factura(gen_random_uuid(), (v_adq->>v_disc::text)::uuid, pg_temp.demo_habil(1), 300, '004135418', v_ruta, v_bcp, null);
  select id into v_rec from public.recibos_honorarios where numero = 'E001-14' and anulado_en is null;
  v_ruta := pg_temp.demo_subir('subcontratos', (select subcontrato_id from public.recibos_honorarios where id = v_rec)::text, v_tes);
  perform public.registrar_pago_recibo_honorarios(gen_random_uuid(), v_rec, pg_temp.demo_habil(1), '004135431', v_ruta, v_bcp, null);
  v_ruta := pg_temp.demo_subir('cobros-venta', v_fv4::text, v_tes);
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fv4, pg_temp.demo_habil(1), 40120, true, '004135390', v_ruta, v_bcp, null);
  v_ruta := pg_temp.demo_subir('cobros-venta', v_fv[2]::text, v_tes);
  perform public.registrar_cobro_factura(gen_random_uuid(), v_fv[2], pg_temp.demo_habil(1), 5000, false, '004135396', v_ruta, v_bcp, null);
  v_ruta := pg_temp.demo_subir('cobros-venta', v_fv[2]::text, v_tes);
  perform public.registrar_cobro_factura(v_cob, v_fv[2], pg_temp.demo_habil(1), 6800, true, '004135402', v_ruta, v_bcp, null);
  perform public.anular_cobro_factura(v_cob, 'El depósito era de otro cliente con el mismo monto: lo aclaró el banco.');
  v_ruta := pg_temp.demo_subir('pagos-facturas', (v_adq->>v_pint::text), v_tes);
  perform public.registrar_pago_factura(v_pag, (v_adq->>v_pint::text)::uuid, pg_temp.demo_habil(1), 200, '004135455', v_ruta, v_bcp, null);
  perform public.anular_pago_factura(v_pag, 'El voucher era del pago a otro proveedor: se anotó en la factura equivocada.');
  -- Hoy: la OC con boleta de la ferretería, en efectivo, y las dos planillas
  -- diarias; y un taxi que se anotó en la caja chica y se pagó con la tarjeta.
  perform public.registrar_movimiento_caja(v_mov, v_chica, v_hoy, 'EGRESO', 25, 'Taxi al banco', null, null, null);
  perform public.anular_movimiento_caja(v_mov, 'Se pagó con la tarjeta de la empresa, no con la caja chica.');
  v_ruta := pg_temp.demo_subir('pagos-compras', v_bol1::text, v_tes);
  perform public.registrar_pago_compra(gen_random_uuid(), v_bol1, v_hoy, public.total_orden_compra(v_bol1), true, null,
    'B001-004512', v_ruta, v_chica, null);
  v_ruta := pg_temp.demo_subir('planilla-diaria', v_pd1::text, v_tes);
  perform public.registrar_pago_planilla_diaria(gen_random_uuid(), v_pd1,
    array(select id from public.planilla_diaria_personas where planilla_id = v_pd1), v_hoy, '004136120', v_ruta, v_bcp, null);
  v_ruta := pg_temp.demo_subir('planilla-diaria', v_pd2::text, v_tes);
  perform public.registrar_pago_planilla_diaria(gen_random_uuid(), v_pd2,
    array(select id from public.planilla_diaria_personas where planilla_id = v_pd2 order by nombre limit 2), v_hoy, '004136188', v_ruta, v_bcp, null);

  -- Los cierres: el BCP hasta hace tres días (ese no cuadró por la comisión del
  -- cambio, que el banco cobró al día siguiente), la caja chica hasta hace siete
  -- y la cuenta en dólares hasta hace tres. Del BCP quedan abiertos los tres
  -- últimos días, y de la caja chica, hoy.
  perform pg_temp.demo_cerrar(v_bcp, d, v_tes)
     from unnest(array[pg_temp.demo_habil(9), pg_temp.demo_habil(8), pg_temp.demo_habil(7), pg_temp.demo_habil(5),
                       pg_temp.demo_habil(4)]) d;
  perform pg_temp.demo_cerrar(v_bcp, pg_temp.demo_habil(3), v_tes, -12.50,
    'El banco cobró S/ 12,50 de comisión por el cambio; sale en el estado de cuenta de mañana.');
  perform pg_temp.demo_cerrar(v_chica, d, v_tes) from unnest(array[pg_temp.demo_habil(7), pg_temp.demo_habil(6)]) d;
  perform pg_temp.demo_cerrar(v_bbva, pg_temp.demo_habil(3), v_tes);

  -- Solo en la demostración: lo que tiene fecha no nació todo hoy. Cada pago,
  -- cobro y movimiento se anotó la tarde de su día y cada cierre a la mañana
  -- siguiente; la factura de compra, al día siguiente de su fecha; la
  -- cotización, dos días antes de su factura de venta, y Gerencia la aprobó al
  -- día siguiente; el reporte diario, la tarde de su día. Lo de hoy va en
  -- minutos, en el orden en que pasó: los vistos de los reportes, las horas
  -- extras, las dos planillas diarias y su pago. Con `session_replication_role
  -- = replica` no corren los disparadores (los que congelan lo registrado): por
  -- eso va al final y solo toca fechas.
  -- `>=`: el pago de la compra sella su hora con `clock_timestamp()`.
  v_avisos := array(select id from public.notificaciones where creado_en >= now());
  perform set_config('session_replication_role', 'replica', true);
  update public.tipos_de_cambio set creado_en = (fecha + time '09:00') at time zone 'America/Lima'
   where creado_en = now() and fecha < v_hoy;
  update public.cajas set creado_en = (fecha_inicio + time '09:00') at time zone 'America/Lima' where creado_en = now();
  update public.adquisiciones
     set creado_en = least((fecha_emision + 1 + time '11:00') at time zone 'America/Lima', now() - interval '6 hours')
   where creado_en = now();
  update public.pagos_adquisicion set creado_en = (fecha + time '16:30') at time zone 'America/Lima'
   where creado_en = now() and fecha < v_hoy;
  update public.notas_credito_compra set creado_en = (fecha_emision + time '12:00') at time zone 'America/Lima'
   where creado_en = now() and fecha_emision < v_hoy;
  update public.reembolsos_nota_credito set creado_en = (fecha + time '16:40') at time zone 'America/Lima'
   where creado_en = now() and fecha < v_hoy;
  update public.pagos_orden_servicio set creado_en = (fecha_pago + time '16:00') at time zone 'America/Lima'
   where creado_en = now() and fecha_pago < v_hoy;
  update public.pagos_recibo_honorarios set creado_en = (fecha_pago + time '16:10') at time zone 'America/Lima'
   where creado_en = now() and fecha_pago < v_hoy;
  update public.recibos_honorarios set creado_en = (fecha_emision + time '15:00') at time zone 'America/Lima'
   where creado_en = now() and fecha_emision < v_hoy;
  update public.cobros_factura_venta set creado_en = (fecha + time '15:30') at time zone 'America/Lima'
   where creado_en = now() and fecha < v_hoy;
  update public.movimientos_caja set creado_en = (fecha + time '17:00') at time zone 'America/Lima'
   where creado_en = now() and fecha < v_hoy;
  update public.cierres_caja set creado_en = (fecha + 1 + time '08:30') at time zone 'America/Lima'
   where creado_en = now();
  update public.facturas_venta set creado_en = (fecha_emision + time '12:00') at time zone 'America/Lima'
   where creado_en = now();
  update public.facturas_venta set anulada_en = (fecha_emision + 1 + time '10:00') at time zone 'America/Lima'
   where anulada_en >= now();
  update public.observaciones_personal set creado_en = (fecha + time '12:00') at time zone 'America/Lima'
   where creado_en = now();
  update public.permisos_personal set creado_en = least((fecha + time '07:50') at time zone 'America/Lima', now())
   where creado_en = now() and fecha < v_hoy;
  update public.permisos_personal set creado_en = now() - interval '4 hours' where creado_en = now();
  update public.tipos_de_cambio set creado_en = least((fecha + time '09:00') at time zone 'America/Lima', now() - interval '1 minute')
   where creado_en = now();
  update public.recepcion_documentos_compra r set creado_en = coalesce(c.dejado_en, now() - interval '100 minutes') + interval '5 minutes'
    from public.ordenes_compra_materiales c where c.id = r.orden_compra_id and r.creado_en = now();
  update public.recepcion_documentos_compra set creado_en = now() - interval '90 minutes'
   where orden_servicio_id is not null and creado_en = now();
  update public.trabajador_costos set creado_en = (v_hoy - 29 + time '10:00') at time zone 'America/Lima' where creado_en = now();
  update public.trabajadores set creado_en = (fecha_ingreso + time '09:00') at time zone 'America/Lima'
   where id in (v_ofi1, v_ofi2) and creado_en = now();
  update public.trabajador_remuneraciones set creado_en = (v_hoy - 29 + time '10:00') at time zone 'America/Lima' where creado_en = now();
  update public.oficina_pagos_tesoreria set creado_en = (fecha_pago + time '16:20') at time zone 'America/Lima'
   where creado_en = now();
  update public.oficina_pagos o set creado_en = least((o.hasta + 3 + time '11:00') at time zone 'America/Lima',
     coalesce((select min(p.creado_en) from public.oficina_pagos_tesoreria p where p.pago_id = o.id), now()) - interval '4 hours')
   where o.creado_en = now();
  update public.planillas
     set creado_en = case when periodo < date_trunc('month', v_hoy) then ((periodo + interval '1 month')::date + 1 + time '10:00') at time zone 'America/Lima'
                          else now() - interval '7 hours' end,
         cerrado_en = case when cerrado_en = now() then ((periodo + interval '1 month')::date + 3 + time '16:00') at time zone 'America/Lima' else cerrado_en end
   where creado_en = now();
  update public.planilla_personas p set creado_en = l.creado_en
    from public.planillas l where l.id = p.planilla_id and p.creado_en = now();
  update public.planilla_distribuciones d set creado_en = l.creado_en + interval '1 hour'
    from public.planilla_personas p join public.planillas l on l.id = p.planilla_id
   where p.id = d.persona_id and d.creado_en = now();
  update public.gastos_generales_mes
     set creado_en = case when periodo < date_trunc('month', v_hoy) then (periodo + 24 + (extract(isodow from periodo + 24) = 7)::int + time '10:00') at time zone 'America/Lima'
                          else now() - interval '8 hours' end
   where creado_en = now();
  update public.reportes_diarios
     set creado_en = (fecha + time '18:30') at time zone 'America/Lima',
         visto_gerencia_en = case when visto_gerencia_en = now() then now() - interval '300 minutes' end,
         visto_rrhh_en = case when visto_rrhh_en = now() then now() - interval '240 minutes' end
   where creado_en = now();
  update public.reporte_diario_personal l set creado_en = r.creado_en
    from public.reportes_diarios r where r.id = l.reporte_id and l.creado_en = now();
  update public.reporte_diario_trabajos t set creado_en = r.creado_en
    from public.reportes_diarios r where r.id = t.reporte_id and t.creado_en = now();
  update public.codigo_actividades a set creado_en = r.creado_en
    from public.reporte_diario_trabajos t join public.reportes_diarios r on r.id = t.reporte_id
   where t.actividad_id = a.id and a.creado_en = now();
  update public.tareos set creado_en = (fecha + time '18:30') at time zone 'America/Lima' where creado_en = now();
  -- La guía la emite Contabilidad apenas Logística programa el recojo, antes
  -- de que el conductor salga.
  update public.guias_remision_compra g
     set creado_en = coalesce((select max(p.programado_en) from public.programacion_recojo p
                                where p.orden_compra_id = g.orden_compra_id), now() - interval '100 minutes')
                     + interval '5 minutes',
         cargada_en = coalesce((select max(p.programado_en) from public.programacion_recojo p
                                 where p.orden_compra_id = g.orden_compra_id), now() - interval '100 minutes')
                      + interval '5 minutes'
   where g.creado_en = now();
  update public.horas_extras_decisiones set creado_en = now() - interval '200 minutes' where creado_en = now();
  update public.permisos_descontados set creado_en = now() - interval '200 minutes' where creado_en = now();
  update public.planillas_diarias
     set creado_en = case when id = v_pd1 then now() - interval '190 minutes' else now() - interval '150 minutes' end
   where creado_en = now();
  update public.planilla_diaria_personas p set creado_en = d.creado_en
    from public.planillas_diarias d where d.id = p.planilla_id and p.creado_en = now();
  update public.planilla_diaria_detalle set creado_en = now() - interval '190 minutes' where creado_en = now();
  update public.descuentos_del_pago set creado_en = now() - interval '200 minutes' where creado_en = now();
  update public.planilla_diaria_pagos set creado_en = now() - interval '60 minutes' where creado_en = now();
  update public.movimientos_caja set creado_en = now() - interval '60 minutes' where creado_en = now();
  update public.pagos_orden_compra set creado_en = now() - interval '60 minutes' where creado_en >= now();
  -- Las dos OC con boleta: Logística las emite en la mañana y Gerencia las
  -- aprueba una hora después; la de la ferretería se paga en la tarde.
  update public.ordenes_compra_materiales
     set creado_en = now() - interval '7 hours', aprobacion_pedida_en = now() - interval '7 hours',
         aprobado_en = now() - interval '6 hours',
         recojo_pedido_en = case when recojo_pedido_en is not null then now() - interval '6 hours' end
   where id in (v_bol1, v_bol2);
  update public.orden_compra_material_detalles set creado_en = now() - interval '7 hours' where orden_compra_id in (v_bol1, v_bol2);
  update public.guias_remision_compra set anulada_en = creado_en + interval '3 minutes' where anulada_en >= now();
  update public.facturas_venta_unidades u set creado_en = f.creado_en
    from public.facturas_venta f where f.id = u.factura_id and u.creado_en = now();
  update public.adquisiciones_ordenes_compra l set creado_en = a.creado_en
    from public.adquisiciones a where a.id = l.adquisicion_id and l.creado_en = now();
  update public.pagos_adquisicion set anulado_en = creado_en + interval '40 minutes' where anulado_en >= now();
  update public.cobros_factura_venta set anulado_en = creado_en + interval '40 minutes' where anulado_en >= now();
  update public.movimientos_caja set anulado_en = creado_en + interval '40 minutes' where anulado_en >= now();

  -- Cada aviso con la hora del paso que anuncia. Lo ya atendido, o de días
  -- atrás, va leído; el reporte diario queda por leer para el lado que todavía
  -- no le da su visto.
  update public.notificaciones n set creado_en = x.creado_en
    from (select 'adquisiciones' as t, id, creado_en from public.adquisiciones
          union all select 'pagos_adquisicion', id, creado_en from public.pagos_adquisicion
          union all select 'notas_credito_compra', id, creado_en from public.notas_credito_compra
          union all select 'pagos_orden_servicio', id, creado_en from public.pagos_orden_servicio
          union all select 'pagos_orden_compra', id, creado_en from public.pagos_orden_compra
          union all select 'cobros_factura_venta', id, creado_en from public.cobros_factura_venta
          union all select 'facturas_venta', id, creado_en from public.facturas_venta
          union all select 'reportes_diarios', id, creado_en from public.reportes_diarios
          union all select 'planillas_diarias', id, creado_en from public.planillas_diarias
          union all select 'guias_remision_compra', id, creado_en from public.guias_remision_compra
          union all select 'oficina_pagos', id, creado_en from public.oficina_pagos) x
   where n.id = any (v_avisos) and n.origen_tabla = x.t and n.origen_id = x.id;
  update public.notificaciones n set creado_en = p.creado_en
    from public.oficina_pagos_tesoreria p
   where n.id = any (v_avisos) and n.origen_tabla = 'oficina_pagos' and n.origen_id = p.pago_id
     and n.titulo like 'Sueldo de la oficina pagado: %';
  -- Lo que se anuló, a la hora en que se anuló: el cobro, y la factura cuyo código espera otra.
  update public.notificaciones n set creado_en = c.anulado_en
    from public.cobros_factura_venta c
   where n.id = any (v_avisos) and n.origen_tabla = 'cobros_factura_venta' and n.origen_id = c.id and n.titulo like 'Cobro anulado: %';
  update public.notificaciones n set creado_en = f.anulada_en
    from public.facturas_venta f
   where n.id = any (v_avisos) and n.origen_tabla = 'cotizaciones_pdf' and n.origen_id = f.cotizacion_pdf_id
     and n.titulo like 'Por facturar: %' and n.cuerpo like 'Se anuló la factura ' || f.numero || ':%';
  update public.notificaciones n
     set creado_en = case when n.titulo like 'Recibo por honorarios pagado%'
                          then (select max(p.creado_en) from public.pagos_recibo_honorarios p where p.recibo_id = r.id)
                          else r.creado_en end
    from public.recibos_honorarios r
   where n.id = any (v_avisos) and n.origen_tabla = 'recibos_honorarios' and n.origen_id = r.id;
  update public.notificaciones n
     set creado_en = coalesce(case when n.titulo like 'Guía de remisión lista%'
                                   then (select max(g.creado_en) from public.guias_remision_compra g where g.orden_compra_id = c.id)
                                   when n.titulo like 'Compra por aprobar%' then c.aprobacion_pedida_en
                                   when n.titulo like 'Compra aprobada%' then c.aprobado_en end, n.creado_en)
    from public.ordenes_compra_materiales c
   where n.id = any (v_avisos) and n.origen_tabla = 'ordenes_compra_materiales' and n.origen_id = c.id;
  update public.notificaciones n
     set leida_en = least(n.creado_en + interval '1 hour', now() - interval '5 minutes')
   where n.leida_en is null
     and ((n.id = any (v_avisos) and n.creado_en < now() - interval '2 hours'
           -- Lo que sigue esperando a quien lo recibe queda por leer.
           and not (n.titulo like 'Reporte diario por validar%'
                    and exists (select 1 from public.reportes_diarios r
                                 where r.id = n.origen_id
                                   and ((r.visto_gerencia_en is null
                                         and exists (select 1 from public.usuarios u join public.roles_permisos rp on rp.rol_id = u.rol_id
                                                      where u.id = n.usuario_id and rp.permiso_codigo = 'reporte_diario.validar_gerencia'))
                                     or (r.visto_rrhh_en is null
                                         and exists (select 1 from public.usuarios u join public.roles_permisos rp on rp.rol_id = u.rol_id
                                                      where u.id = n.usuario_id and rp.permiso_codigo = 'reporte_diario.validar_rrhh')))))
           and n.titulo not like 'Por facturar: %'
           and not (n.titulo like 'Sueldo de la oficina por pagar: %'
                    and not exists (select 1 from public.oficina_pagos_tesoreria p
                                     where p.pago_id = n.origen_id and p.anulado_en is null))
           and not (n.titulo like 'Factura por cobrar%'
                    and not exists (select 1 from public.cobros_factura_venta c
                                     where c.factura_id = n.origen_id and c.cancela and c.anulado_en is null))
           and not (n.titulo like 'Recibo por honorarios por pagar%'
                    and not exists (select 1 from public.pagos_recibo_honorarios p
                                     where p.recibo_id = n.origen_id and p.anulado_en is null))
           and not (n.titulo like 'Saldo a favor%'
                    and exists (select 1 from public.notas_credito_compra c
                                 where c.id = n.origen_id and public.saldo_de_la_nota_credito(c.id) > 0)))
          -- Lo ya atendido, aunque sea de hoy o lo haya dejado la sección de compras.
          or (n.titulo like 'Guía de remisión por emitir%'
              and exists (select 1 from public.guias_remision_compra g
                           where g.orden_compra_id = n.origen_id and g.anulada_en is null))
          or (n.titulo like 'Recibo por honorarios por pagar%'
              and exists (select 1 from public.pagos_recibo_honorarios p
                           where p.recibo_id = n.origen_id and p.anulado_en is null))
          or (n.titulo like 'Sueldo de la oficina por pagar: %'
              and exists (select 1 from public.oficina_pagos_tesoreria p
                           where p.pago_id = n.origen_id and p.anulado_en is null))
          or (n.titulo like 'Comprobante de servicio por pagar%'
              and exists (select 1 from public.documentos_orden_servicio d
                            join public.pagos_orden_servicio p on p.orden_servicio_id = d.orden_servicio_id
                           where d.id = n.origen_id and p.cancela and p.anulado_en is null))
          or (n.id = any (v_avisos) and n.titulo like 'Guía de remisión lista%'
              and exists (select 1 from public.ordenes_compra_materiales c
                           where c.id = n.origen_id and c.recojo in ('RECOGIDO', 'DEJADO'))));
  perform set_config('session_replication_role', 'origin', true);

  if exists (select 1 from public.ordenes_compra_materiales where id in (v_bol1, v_bol2) and creado_en >= now()) then
    raise exception 'Plata y personal deja las OC con boleta con la hora de la carga.';
  end if;
  if exists (select 1 from public.notificaciones n where n.id = any (v_avisos) and n.creado_en >= now()) then
    raise exception 'Plata y personal deja avisos con la hora de la carga: %',
      (select string_agg(distinct n.origen_tabla || ' · ' || n.titulo, ' | ')
         from public.notificaciones n where n.id = any (v_avisos) and n.creado_en >= now());
  end if;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------ taller y documentos
-- Lo que el taller hace hasta que la unidad sale, y lo que sigue después:
-- Calidad inspecciona las etapas (una observación se corrige y se levanta, otra
-- sigue abierta); Acabados cierra la pintura de la plataforma, la última etapa
-- de sus tres áreas, y con eso la OT queda terminada sola; Tesorería la libera
-- porque el cliente pagó, Administración registra su acta de conformidad y la
-- salida, y Requerimientos registra la salida del vehículo. Al terminar se
-- abre su trámite de la tarjeta de propiedad, que la tramitadora presenta; el
-- certificado de Defensa Civil de la empresa está por vencer. Ventas registra el
-- primer reclamo de garantía de la plataforma. Requerimientos anota los
-- vehículos que entran y salen de la planta; tres reportes de avería, cada uno
-- en un punto de su atención, y Diseño evalúa a su personal y recibe el informe
-- semanal de su colaborador.
-- Cada paso con las funciones reales y la sesión del puesto que lo da. Desde
-- la migración 20261221100000 ninguno necesita al administrador: «Terminada»
-- sale del avance, y el acta, la confirmación de la salida y la salida física
-- las registra Administración (`ordenes.entregar`).
-- Al final, cada paso va a su día de la historia, como en la venta.
-- Centinela: las inspecciones de calidad, que solo llena esta sección.

-- Las fotos de muestra que pide un registro (`<carpeta>/<uuid>.jpg`), a nombre
-- de quien las toma: la lista de rutas que recibe su función.
create or replace function pg_temp.demo_fotos(p_cubeta text, p_carpeta text, p_dueno uuid, p_cuantas int default 1)
returns jsonb language sql as $f$
  select jsonb_agg(pg_temp.demo_subir(p_cubeta, p_carpeta, p_dueno, 'jpg')) from generate_series(1, p_cuantas);
$f$;

do $$
declare
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_ven     uuid := pg_temp.demo_puesto('VENDEDOR', 'GCO');
  v_ger     uuid := pg_temp.demo_puesto('GERENTE', 'GGE');
  v_adm     uuid := pg_temp.demo_puesto('ADMINISTRACION', 'ADM');
  v_tes     uuid := pg_temp.demo_puesto('TESORERIA', null);
  v_cal     uuid := pg_temp.demo_puesto('CALIDAD', 'CAL');
  v_dis     uuid := pg_temp.demo_puesto('DISENO', 'DIS');
  v_col     uuid := pg_temp.demo_puesto('DISENO_COLABORADOR', 'DIS');
  v_req     uuid := pg_temp.demo_puesto('REQUERIMIENTOS', 'REQ');
  v_tra     uuid := pg_temp.demo_puesto('TRAMITADOR', 'ADM');
  v_mnt     uuid := pg_temp.demo_puesto('MANTENIMIENTO', 'MNT');
  v_sup_prd uuid := pg_temp.demo_puesto('SUPERVISOR', 'PRD');
  v_sup_mtz uuid := pg_temp.demo_puesto('SUPERVISOR', 'MTZ');
  v_sup_acb uuid := pg_temp.demo_puesto('SUPERVISOR', 'ACB');
  v_ot1     uuid := (select id from public.ordenes_trabajo where numero = '0001-2026');
  v_ot3     uuid := (select id from public.ordenes_trabajo where numero = '0003-2026');
  v_ot4     uuid := (select id from public.ordenes_trabajo where numero = '0004-2026');
  v_cod1    text;
  v_cod4    text;
  v_ins     uuid := gen_random_uuid();
  v_entrega uuid;
  v_rev     uuid;
  v_tram    uuid;
  v_id      uuid;
  v_av      uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  v_veh     uuid[] := array(select gen_random_uuid() from generate_series(1, 4));
  v_ev      uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  v_tram2   uuid := gen_random_uuid();
  v_gar     uuid := gen_random_uuid();
  v_informes uuid[] := '{}';
  v_inf     uuid;
  v_c       record;
  v_avisos  uuid[];
  v_lunes   date;
  v_n       integer;
  v_m       integer;
  v_flota   uuid := gen_random_uuid();
  v_fa      uuid[] := array[gen_random_uuid(), gen_random_uuid()];
begin
  if exists (select 1 from public.calidad_inspecciones) then
    return;
  end if;
  -- El estado de la OT se pone al día al momento, como en la sección de venta.
  set constraints public.trg_ot_estados_por_revisar_al_cerrar immediate;
  if num_nulls(v_ven, v_ger, v_adm, v_tes, v_cal, v_dis, v_col, v_req, v_tra, v_mnt, v_sup_prd, v_sup_mtz, v_sup_acb) > 0 then
    raise exception 'Taller y documentos: faltan las fichas del personal de la demostración (Ventas, Gerencia, Administración, Tesorería, Calidad, Diseño y su colaborador, Requerimientos, Trámites, Mantenimiento y las tres supervisiones).';
  end if;
  if num_nulls(v_ot1, v_ot3, v_ot4) > 0 then
    raise exception 'Taller y documentos: faltan las OT 0001, 0003 y 0004 de la sección de venta.';
  end if;
  if not exists (select 1 from public.facturas_venta f where f.numero = 'E001-9417' and f.anulada_en is null)
     or not exists (select 1 from public.cobros_factura_venta c join public.facturas_venta f on f.id = c.factura_id
                     where f.numero = 'E001-9417' and c.anulado_en is null) then
    raise exception 'Taller y documentos: falta la factura E001-9417 de la plataforma, cobrada, de la sección de plata y personal.';
  end if;
  select u.codigo_interno into v_cod1 from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = v_ot1;
  select u.codigo_interno into v_cod4 from public.ordenes_trabajo o join public.unidades u on u.id = o.unidad_id where o.id = v_ot4;

  -- ---------------------------------------------------------- vehículos
  -- Requerimientos anota la entrada de cada vehículo que viene a montar su
  -- carrocería, con su código interno (el registro va hasta 30 días atrás).
  perform pg_temp.demo_como(v_req);
  for v_c in
    select * from (values
      (1, 'V2G-841', v_cod1, 'TRANSPORTES ANDINOS S.A.C.', 24),
      (2, 'G9K-284', v_cod4, 'AGROINDUSTRIAS LA JOYA S.A.', 23),
      (3, 'F3P-772', (select codigo_interno from public.unidades where placa = 'F3P-772'), 'CONSTRUCTORA DEL SUR E.I.R.L.', 6)
    ) as c(n, placa, codigo, empresa, dia)
  loop
    perform public.registrar_ingreso_vehiculo(v_veh[v_c.n], v_c.placa, null, v_c.codigo, null, v_c.empresa, 'FABRICACION',
      pg_temp.demo_en(v_c.dia, '08:20'), 'Llega con su conductor; se le toman las fotos de ingreso en la puerta.',
      pg_temp.demo_fotos('fotos-vehiculos', v_req || '/' || v_veh[v_c.n] || '/ingreso', v_req, 2), null);
    perform pg_temp.demo_como(v_req);
  end loop;
  -- Un camión del cliente que solo dejó planos y se fue.
  perform public.registrar_ingreso_vehiculo(v_veh[4], 'B7T-329', null, null, 'Tracto Scania R450', 'TRANSPORTES ANDINOS S.A.C.',
    'OTRO', pg_temp.demo_en(4, '09:10'), 'Trae los planos de la segunda tolva.',
    pg_temp.demo_fotos('fotos-vehiculos', v_req || '/' || v_veh[4] || '/ingreso', v_req), null);
  perform pg_temp.demo_como(v_req);
  perform public.registrar_salida_vehiculo(v_veh[4], pg_temp.demo_en(4, '09:55'), 'Dejó los planos en Diseño.',
    pg_temp.demo_fotos('fotos-vehiculos', v_req || '/' || v_veh[4] || '/salida', v_req));

  -- -------------------------------------------------------------- calidad
  -- Calidad inspecciona: el habilitado de la tolva, conforme; el ensamblaje de
  -- la plataforma, conforme; su pintura, con un escurrido que Acabados corrige
  -- y Calidad levanta; y el ensamblaje de la tolva, con una porosidad que
  -- Producción todavía no corrige.
  perform pg_temp.demo_como(v_cal);
  for v_c in
    select * from (values
      (v_cod1, 'MTZ', false, 'CONFORME', null::text),
      (v_cod4, 'PRD', false, 'CONFORME', null),
      (v_cod4, 'ACB', false, 'NO_CONFORME', 'Escurrido de pintura en la baranda izquierda y un retoque sin lijar en el gancho trasero.'),
      (v_cod1, 'PRD', false, 'NO_CONFORME', 'Cordón con porosidad en el travesaño 3 del piso: hay que esmerilar y volver a soldar.')
    ) as c(codigo, area, de_area, resultado, observacion)
  loop
    v_id := case when v_c.codigo = v_cod4 and v_c.area = 'ACB' then v_ins else gen_random_uuid() end;
    perform public.calidad_inspeccionar(v_id, v_c.codigo,
      (select e.id from public.codigo_etapas e join public.areas a on a.id = e.area_id
        where e.codigo_interno = v_c.codigo and a.codigo = v_c.area and e.quitada_en is null and e.de_area = v_c.de_area
        order by e.orden limit 1),
      (select id from public.areas where codigo = v_c.area), v_c.resultado, v_c.observacion, '[]'::jsonb);
  end loop;
  perform pg_temp.demo_como(v_sup_acb);
  perform public.calidad_registrar_paso(gen_random_uuid(), v_ins, 'CORREGIDA',
    'Se lijó y se volvió a pintar la baranda; el gancho quedó retocado.', '[]'::jsonb);
  perform pg_temp.demo_como(v_cal);
  perform public.calidad_registrar_paso(gen_random_uuid(), v_ins, 'LEVANTADA', 'Revisado en la unidad: queda conforme.', '[]'::jsonb);

  -- ----------------------------------------- el certificado por vencer
  -- La renovación del certificado de Defensa Civil de la empresa se registró
  -- hace diez días hábiles (antes que el trámite de la plataforma, por eso su
  -- número va primero) y vence en seis días.
  perform pg_temp.demo_como(v_tra);
  perform public.tramites_registrar(v_tram2, (select id from public.tramite_tipos where nombre = 'Certificado de Defensa Civil (ITSE)'),
    null, null, 'Renovación del certificado ITSE del local de la planta', 'Municipalidad', null, null, v_hoy + 6,
    'El inspector pide los extintores recargados y la señalización de las salidas.');

  -- ------------------------------------------------- la plataforma sale
  -- Levantada la observación, Acabados da por terminada su etapa: era la última
  -- de las tres áreas, y la OT pasa sola a «Terminada» (nadie le cambia el estado).
  -- Tesorería la libera porque el cliente ya pagó su factura, y Administración
  -- registra su acta de conformidad (con quién la recibe y su garantía),
  -- confirma la salida y anota la salida física.
  perform pg_temp.demo_como(v_sup_acb);
  perform public.marcar_etapa_codigo(
    (select e.id from public.codigo_etapas e
      where e.codigo_interno = v_cod4 and e.area_id = (select id from public.areas where codigo = 'ACB')
        and e.quitada_en is null and e.fin_real is null),
    'FIN', pg_temp.demo_habil(4), 'Se corrigió el escurrido de la baranda que observó Calidad.');
  if not exists (select 1 from public.ordenes_trabajo
                  where id = v_ot4 and estado = 'TERMINADA' and estado_segun = 'AVANCE_COMPLETO') then
    raise exception 'Taller y documentos: la plataforma no quedó terminada sola al cerrar sus áreas las etapas (está %).',
      (select estado || ' · ' || coalesce(estado_segun, 'sin origen') from public.ordenes_trabajo where id = v_ot4);
  end if;
  perform pg_temp.demo_como(v_tes);
  set local role authenticated;
  insert into public.liberaciones_tesoreria (orden_id, liberado_por, observacion)
  values (v_ot4, v_tes, 'Cliente al día: canceló la factura E001-9417 al contado.');
  reset role;
  perform pg_temp.demo_como(v_adm);
  set local role authenticated;
  -- Solo lo del formulario: el número, la fecha y quién la registra los pone
  -- el sistema (la sesión ya no los escribe). La fecha se corre abajo, con las demás.
  insert into public.ot_entregas (orden_id, recibe_nombre, recibe_documento, recibe_cargo, garantia_meses, conforme, observaciones)
  values (v_ot4, 'MANUEL TICONA CHOQUE', '99999967', 'Jefe de operaciones', 12, true,
          'Recibe conforme; se le entregan el manual de las barandas y el certificado de pintura.')
  returning id into v_entrega;
  reset role;
  if not exists (select 1 from public.ordenes_trabajo where id = v_ot4 and estado = 'ENTREGADA' and estado_segun = 'ACTA') then
    raise exception 'Taller y documentos: el acta de Administración no dejó entregada la plataforma.';
  end if;
  perform public.confirmar_salida_porteria(v_entrega);
  perform public.registrar_salida_fisica(v_entrega, 'La plataforma salió manejada por el conductor del cliente a las 4 de la tarde.');
  -- Requerimientos llena la ficha de control vehicular (lo que trajo al entrar
  -- y con qué sale), adjunta el escaneo firmado y le pide a Tesorería revisar
  -- la salida; Tesorería la da por revisada y recién entonces sale.
  perform pg_temp.demo_como(v_req);
  perform public.guardar_ficha_vehiculo(v_veh[2], 'CERRAR_INGRESO', jsonb_build_object(
    'marca', (select marca from public.unidades where placa = 'G9K-284'), 'conductor_ingreso', 'JULIO QUISPE MAMANI', 'dni_ingreso', '99999966',
    'fecha_ingreso', pg_temp.demo_habil(23), 'combustible_ingreso', '1/2',
    'observacion_ingreso', 'Entra el chasis con su cabina, sin carrocería.',
    'items', (select jsonb_object_agg(codigo, jsonb_build_object('ingreso', 'CONFORME')) from public.control_vehicular_items)));
  perform public.guardar_ficha_vehiculo(v_veh[2], 'CERRAR_SALIDA', jsonb_build_object(
    'conductor_salida', 'JULIO QUISPE MAMANI', 'dni_salida', '99999966', 'fecha_salida', pg_temp.demo_habil(3),
    'combustible_salida', '1/4', 'trabajos', 'Plataforma con barandas abatibles, arenada y pintada.',
    'items', (select jsonb_object_agg(codigo, jsonb_build_object('salida', 'CONFORME')) from public.control_vehicular_items)));
  perform public.adjuntar_ficha_vehiculo_firmada(v_veh[2],
    pg_temp.demo_subir('fichas-vehiculos', v_veh[2]::text, v_req), 'Ficha de control vehicular firmada.pdf');
  v_rev := gen_random_uuid();
  perform public.solicitar_revision_salida(v_rev, v_veh[2], 'Sale la plataforma entregada: revisar que la factura E001-9417 esté cobrada.');
  perform pg_temp.demo_como(v_tes);
  perform public.responder_revision_salida(v_rev, 'ATENDIDA', 'Cobrada al contado; puede salir.');
  perform pg_temp.demo_como(v_req);
  perform public.registrar_salida_vehiculo(v_veh[2], pg_temp.demo_en(3, '16:00'), 'Sale entregada con su acta.',
    pg_temp.demo_fotos('fotos-vehiculos', v_req || '/' || v_veh[2] || '/salida', v_req, 2));

  -- El costo de la plataforma no se cierra en su expediente: se costea por su
  -- código interno, y `cerrar_costo_ot` lo rechaza (20261128150000). Se cierra en
  -- Códigos internos, y la demostración lo deja abierto: con las horas del
  -- código en el mes en curso, `cerrar_costeo_codigo` espera a que termine el
  -- mes (los gastos del mes y el sueldo de la oficina se reparten por las horas
  -- de todo el mes) y a que RR. HH. registre los pagos de la oficina de ese mes,
  -- y la pantalla de Gerencia dice eso mismo. Si la carga cae en los primeros
  -- días hábiles del mes, las horas quedan en el mes anterior y Gerencia ya
  -- podría cerrarlo desde la pantalla.

  -- -------------------------------------------------------------- trámites
  -- La tarjeta de propiedad de la plataforma se abrió sola al terminarla: la
  -- tramitadora la presenta en SUNARP y anota lo que hizo.
  perform pg_temp.demo_como(v_tra);
  select id into v_tram from public.tramites where orden_id = v_ot4 and estado = 'POR_INICIAR' order by creado_en limit 1;
  if v_tram is null then
    raise exception 'Taller y documentos: al terminar la plataforma no se abrió su trámite de la tarjeta de propiedad.';
  end if;
  perform public.tramites_actualizar(v_tram, 'EN_TRAMITE', (select asunto from public.tramites where id = v_tram), 'SUNARP',
    '2026-0418833', pg_temp.demo_habil(2), (select fecha_limite from public.tramites where id = v_tram),
    'Se presentó con el acta de conformidad y la factura.', (select actualizado_en from public.tramites where id = v_tram));
  perform public.tramites_anotar_gestion(gen_random_uuid(), v_tram, pg_temp.demo_habil(1),
    'SUNARP pidió copia legalizada del DNI del representante: se llevó el mismo día.');

  -- -------------------------------------------------------------- garantía
  -- Dos días después de la entrega, el cliente de la plataforma reclama: una
  -- baranda no traba. Ventas lo registra; Administración todavía no le abre la
  -- OT de garantía.
  perform pg_temp.demo_como(v_ven);
  perform public.garantias_registrar(v_gar, (select unidad_id from public.ordenes_trabajo where id = v_ot4),
    'La baranda derecha no traba: el pestillo se abre con la vibración en la carretera.', 'MANUEL TICONA CHOQUE',
    '(01) 000-0341', '[]'::jsonb);

  -- ------------------------------------------------------ trabajo sin orden
  -- Un cliente trajo su volquete para cambiar las bisagras de la compuerta,
  -- sin cotización ni OT: Producción lo da de alta en «Trabajos sin orden» y
  -- reporta dos días. Gerencia aprueba el primero y observa el segundo, que
  -- espera la corrección. Todo como en la pantalla, con el RLS de cada puesto.
  perform pg_temp.demo_como(v_sup_prd);
  set local role authenticated;
  insert into public.flota_unidades (id, placa, cliente, trajo, trabajo, sede_id, registrado_por)
  values (v_flota, 'F5W-731', 'AGROINDUSTRIAS LA JOYA S.A.', 'Su conductor, Rubén Salas',
          'Cambio de las bisagras y del pasador de la compuerta de la tolva',
          (select sede_id from public.usuarios where id = v_sup_prd), v_sup_prd);
  insert into public.flota_avances (id, flota_id, area_id, fecha, descripcion, avance_porcentaje, registrado_por)
  values (v_fa[1], v_flota, (select id from public.areas where codigo = 'PRD'), pg_temp.demo_habil(3),
          'Se desmontó la compuerta y se cortaron las bisagras gastadas.', 40, v_sup_prd),
         (v_fa[2], v_flota, (select id from public.areas where codigo = 'PRD'), pg_temp.demo_habil(2),
          'Se soldaron las bisagras nuevas y se montó la compuerta.', 90, v_sup_prd);
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 2 then
    raise exception 'Taller y documentos: la política de los trabajos sin orden ya no deja a Producción reportar (entraron % de 2).', v_n;
  end if;
  perform pg_temp.demo_como(v_ger);
  set local role authenticated;
  update public.flota_avances set revision = 'APROBADO' where id = v_fa[1];
  get diagnostics v_n = row_count;
  update public.flota_avances
     set revision = 'OBSERVADO', observacion = 'Falta la foto de la compuerta montada con las bisagras nuevas.'
   where id = v_fa[2];
  get diagnostics v_m = row_count;
  reset role;
  if v_n <> 1 or v_m <> 1 then
    raise exception 'Taller y documentos: la política de los trabajos sin orden ya no deja a Gerencia revisarlos (aprobó %, observó %).', v_n, v_m;
  end if;

  -- --------------------------------------------------------------- averías
  -- La soldadora MS-01 se paró y Mantenimiento la arregló (quien la reportó
  -- confirmó que quedó bien); la tronzadora 2 está en atención, y la amoladora
  -- 1 se reportó hoy. Van sobre equipos que el padrón tiene operativos: la MS-02
  -- y la amoladora 3 ya están paradas por otra causa.
  perform pg_temp.demo_como(v_sup_prd);
  perform public.averias_reportar(v_av[1], (select id from public.equipos where codigo = 'MS-01'), 'AVERIA', true, false,
    'La soldadora no enciende: saltó la llave al prenderla y huele a quemado.', '[]'::jsonb);
  perform pg_temp.demo_como(v_sup_mtz);
  perform public.averias_reportar(v_av[2], (select id from public.equipos where codigo = 'TRO-14-02'), 'POSIBLE_AVERIA', false, false,
    'El disco vibra más de lo normal al cortar tubo de 100 x 50.', '[]'::jsonb);
  perform pg_temp.demo_como(v_sup_prd);
  perform public.averias_reportar(v_av[3], (select id from public.equipos where codigo = 'AM-04-01'), 'AVERIA', true, false,
    'La amoladora se apaga sola a los pocos segundos de prenderla.', '[]'::jsonb);
  perform pg_temp.demo_como(v_mnt);
  perform public.averias_atender(v_av[1], 'El condensador del rectificador está reventado y el contactor quedó pegado.');
  perform public.averias_cerrar(v_av[1], 'Se cambió el condensador y el contactor; se probó con electrodo y alambre.', 6);
  perform public.averias_atender(v_av[2], 'El eje tiene juego en el rodamiento: hay que cambiarlo.');
  perform pg_temp.demo_como(v_sup_prd);
  perform public.averias_confirmar(v_av[1], true, 'Ya suelda bien.');

  -- ---------------------------------------------------------------- Diseño
  -- La jefa de Diseño evalúa a su colaborador (enviada a Recursos Humanos, que
  -- la recibe) y a un practicante (enviada, espera a RR. HH.). Desde el
  -- 2026-12-12 las recibe RR. HH. y Administración solo las consulta
  -- (migración 20261215100000).
  perform pg_temp.demo_como(v_dis);
  set local role authenticated;
  insert into public.diseno_evaluaciones (id, evaluado_nombre, puesto, area_servicio, evaluador_cargo, fecha_ingreso,
                                          fecha_evaluacion, respuestas, comentarios, evaluador_id)
  values (v_ev[1], 'IVÁN PALOMINO', 'Dibujante proyectista', 'Diseño', 'Jefa de diseño', date '2025-03-01',
          pg_temp.demo_habil(9), '{5,4,4,4,5,4,5,5,5,4,5,4,4,5,4,4,5,4,4,5}'::smallint[],
          'Cumple con los planos a tiempo; tiene que revisar mejor las cotas antes de enviarlos.', v_dis),
         (v_ev[2], 'DIANA SOTO', 'Practicante de diseño', 'Diseño', 'Jefa de diseño', date '2026-08-01',
          pg_temp.demo_habil(3), '{4,4,3,3,4,3,4,5,5,4,5,3,4,4,3,4,4,3,4,4}'::smallint[],
          'Aprende rápido; todavía necesita que se le revise el despiece.', v_dis);
  update public.diseno_evaluaciones set estado = 'ENVIADA' where id in (v_ev[1], v_ev[2]);
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 2 then
    raise exception 'Taller y documentos: la política de evaluaciones ya no deja a Diseño enviarlas (envió % de 2).', v_n;
  end if;
  perform pg_temp.demo_como(pg_temp.demo_puesto('RECURSOS_HUMANOS', null));
  set local role authenticated;
  update public.diseno_evaluaciones set estado = 'RECIBIDA' where id = v_ev[1];
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then
    raise exception 'Taller y documentos: la política de evaluaciones ya no deja a Recursos Humanos recibirlas.';
  end if;
  -- El informe de hace dos semanas, aprobado, y el de la semana pasada, enviado
  -- a revisión. La de esta semana queda libre: el colaborador todavía la escribe.
  v_lunes := v_hoy - (extract(isodow from v_hoy)::int - 1);
  -- Antes de enviar cada informe, el colaborador anota lo que hizo esa semana
  -- (el informe lo lista): planos de la plataforma y del furgón, y sus DXF.
  perform pg_temp.demo_como(v_col);
  set local role authenticated;
  insert into public.diseno_tareas (orden_id, integrante_id, tipo, componente, fecha_inicio, fecha_entrega, observacion, creado_por)
  select e.orden_id, e.id, t.tipo, t.componente, v_lunes + t.inicio, v_lunes + t.fin, t.obs, v_col
    from (values
      ('0004-2026', 'CREACION_PLANO', 'Planos de ensamblaje de la plataforma', -14, -12, 'Con las cotas que pidió Producción.'),
      ('0004-2026', 'MODIFICACION_PLANO', 'Detalle de las bisagras de las barandas', -11, -11, ''),
      ('0003-2026', 'ENSAMBLE_3D', 'Ensamble 3D del furgón', -7, -5, ''),
      ('0003-2026', 'PLANO_CORTE_DXF', 'DXF de las planchas del techo y los laterales', -4, -3, 'Enviados al corte.')
    ) as t(ot, tipo, componente, inicio, fin, obs)
    join public.ordenes_trabajo o on o.numero = t.ot
    join public.ot_equipo_diseno e on e.orden_id = o.id and e.funcion = 'COLABORADOR';
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 4 then
    raise exception 'Taller y documentos: la política de las actividades de Diseño ya no deja al colaborador anotarlas (entraron % de 4).', v_n;
  end if;
  for v_c in
    select * from (values
      (v_lunes - 14, 'Se revisaron con Producción los planos de ensamblaje de la plataforma y se resolvieron sus consultas de cotas.',
       'Producción pidió aclarar el detalle de las bisagras de las barandas: se respondió en el mismo plano.',
       'Preparar los planos del furgón para su ensamblaje.', 'APROBADO'),
      (v_lunes - 7, 'Se preparó el ensamblaje del furgón y se ordenó el archivo de los DXF enviados al corte.',
       'Ninguna.', 'Empezar los planos de los semirremolques en cuanto llegue su OT.', 'EN_REVISION')
    ) as c(semana, resumen, incidencias, plan, estado)
  loop
    perform pg_temp.demo_como(v_col);
    set local role authenticated;
    insert into public.diseno_informes (semana_inicio, responsable, resumen, incidencias, acciones, no_conformidades,
                                        indicadores, plan_siguiente, conclusiones, creado_por, actualizado_por)
    values (v_c.semana, 'IVÁN PALOMINO', v_c.resumen, v_c.incidencias, 'Se revisó cada plano con su supervisor antes de enviarlo.',
            'Ninguna.', 'Planos entregados a tiempo: 4 de 5.', v_c.plan,
            'Semana sin retrasos de Diseño.', v_col, v_col)
    returning id into v_inf;
    reset role;
    v_informes := v_informes || v_inf;
    perform public.transitar_informe_diseno(v_inf, 'EN_REVISION', null);
    if v_c.estado = 'APROBADO' then
      perform pg_temp.demo_como(v_dis);
      perform public.transitar_informe_diseno(v_inf, 'APROBADO', null);
    end if;
  end loop;


  -- Solo en la demostración: cada paso a su día de la historia (días hábiles
  -- hacia atrás). La plataforma: Calidad observó su pintura, se corrigió al día
  -- siguiente y esa misma tarde Acabados cerró su etapa (con eso quedó
  -- terminada), salió con su acta al otro día y dos días después de la entrega
  -- el cliente reclamó. Con
  -- `session_replication_role = replica` no corren los disparadores: solo se
  -- tocan fechas.
  v_avisos := array(select id from public.notificaciones where creado_en >= now());
  perform set_config('session_replication_role', 'replica', true);
  -- Los vehículos: el registro y sus fotos, a la hora de su entrada y salida;
  -- la ficha se cerró al entrar y al salir, y Tesorería revisó la salida antes.
  update public.registro_vehiculos set creado_en = ingreso_en, actualizado_en = coalesce(salida_en, ingreso_en)
   where id = any (v_veh);
  update public.registro_vehiculo_fotos f
     set creado_en = case f.momento when 'SALIDA' then r.salida_en else r.ingreso_en end,
         actualizado_en = case f.momento when 'SALIDA' then r.salida_en else r.ingreso_en end
    from public.registro_vehiculos r where r.id = f.registro_id and r.id = any (v_veh);
  update public.registro_vehiculo_fichas
     set ingreso_cerrado_en = pg_temp.demo_en(23, '08:40'), salida_cerrada_en = pg_temp.demo_en(3, '15:20'),
         creado_en = pg_temp.demo_en(23, '08:40'), actualizado_en = pg_temp.demo_en(3, '15:25')
   where registro_id = v_veh[2];
  update public.registro_vehiculo_revisiones
     set creado_en = pg_temp.demo_en(3, '15:30'), atendido_en = pg_temp.demo_en(3, '15:45'), actualizado_en = pg_temp.demo_en(3, '15:45')
   where id = v_rev;
  -- Calidad: el habilitado de la tolva al terminarlo, el ensamblaje de la
  -- plataforma al suyo, su pintura dos días antes de la salida (corregida y
  -- levantada al día siguiente) y el ensamblaje de la tolva anteayer.
  update public.calidad_inspecciones i
     set creado_en = pg_temp.demo_en(x.dia, x.hora), actualizado_en = pg_temp.demo_en(x.dia, x.hora)
    from (values (v_cod1, 'MTZ', 31, time '15:00'), (v_cod4, 'PRD', 11, time '15:00'),
                 (v_cod4, 'ACB', 5, time '11:00'), (v_cod1, 'PRD', 2, time '10:00')) as x(codigo, area, dia, hora)
   where i.codigo_interno = x.codigo and i.area_id = (select id from public.areas where codigo = x.area);
  update public.calidad_inspeccion_pasos
     set creado_en = pg_temp.demo_en(4, case tipo when 'CORREGIDA' then time '16:00' else time '17:00' end),
         actualizado_en = pg_temp.demo_en(4, case tipo when 'CORREGIDA' then time '16:00' else time '17:00' end)
   where inspeccion_id = v_ins;
  update public.calidad_inspecciones set actualizado_en = pg_temp.demo_en(4, '17:00') where id = v_ins;
  -- La plataforma: terminada la tarde en que se levantó la observación (a la
  -- hora en que Acabados cerró su etapa), liberada y entregada al día
  -- siguiente; está «Entregada» desde su acta.
  update public.ordenes_trabajo
     set fecha_fin_real = pg_temp.demo_en(4, '17:30'), estado_desde = pg_temp.demo_en(3, '15:00'),
         actualizado_en = pg_temp.demo_en(3, '16:00')
   where id = v_ot4;
  update public.codigo_etapas e
     set actualizado_en = pg_temp.demo_en(4, '17:30')
   where e.codigo_interno = v_cod4 and e.area_id = (select id from public.areas where codigo = 'ACB')
     and e.quitada_en is null and e.actualizado_en >= now();
  update public.liberaciones_tesoreria
     set liberado_en = pg_temp.demo_en(3, '09:00'), creado_en = pg_temp.demo_en(3, '09:00'), actualizado_en = pg_temp.demo_en(3, '09:00')
   where orden_id = v_ot4;
  -- El acta nació con la fecha del día de la carga: se lleva al día en que se
  -- entregó la plataforma, y con ella lo que la nombra (de dónde salió el
  -- estado de la OT y la fila del historial, que dice hasta cuándo va la garantía).
  update public.ot_entregas
     set fecha_entrega = pg_temp.demo_habil(3),
         creado_en = pg_temp.demo_en(3, '15:00'), actualizado_en = pg_temp.demo_en(3, '15:50'),
         salida_confirmada_en = pg_temp.demo_en(3, '15:50')
   where id = v_entrega;
  update public.ordenes_trabajo t
     set estado_segun_detalle = format('Acta de conformidad %s del %s.', e.numero, to_char(e.fecha_entrega, 'DD/MM/YYYY'))
    from public.ot_entregas e
   where e.id = v_entrega and t.id = v_ot4;
  update public.ot_bitacora b
     set descripcion = regexp_replace(b.descripcion, 'hasta [0-9-]+', 'hasta ' || e.garantia_vence::text),
         datos = b.datos || jsonb_build_object('fecha_entrega', e.fecha_entrega, 'garantia_vence', e.garantia_vence)
    from public.ot_entregas e
   where e.id = v_entrega and b.orden_id = v_ot4 and b.descripcion like 'Acta %';
  update public.ot_salidas set creado_en = pg_temp.demo_en(3, '16:00'), actualizado_en = pg_temp.demo_en(3, '16:00')
   where entrega_id = v_entrega;
  -- En su historial, cada paso y su porqué («El estado salió de lo
  -- registrado…») a la misma hora.
  update public.ot_bitacora
     set creado_en = case
           when descripcion like '%→ TERMINADA'
                or (datos->>'automatico' = 'true' and datos->>'estado_nuevo' = 'TERMINADA') then pg_temp.demo_en(4, '17:30')
           when descripcion like '%→ ENTREGADA' or descripcion like 'Acta %'
                or (datos->>'automatico' = 'true' and datos->>'estado_nuevo' = 'ENTREGADA') then pg_temp.demo_en(3, '15:00')
           when descripcion like 'Salida física%' then pg_temp.demo_en(3, '16:00')
           else creado_en end
   where orden_id = v_ot4 and creado_en >= now();
  -- Los trámites: el de la tarjeta se abrió al terminar la plataforma (y su
  -- plazo corre desde ese día); el del ITSE se registró hace diez días hábiles.
  update public.tramites
     set creado_en = pg_temp.demo_en(4, '17:30'), actualizado_en = pg_temp.demo_en(2, '10:00'),
         fecha_limite = fecha_limite - (v_hoy - pg_temp.demo_habil(4))
   where id = v_tram;
  -- El aviso de «Trámite nuevo» ya dijo la fecha límite al abrirse: con el
  -- plazo corrido, dice la misma que el trámite.
  update public.notificaciones n
     set cuerpo = regexp_replace(n.cuerpo, 'Fecha límite: [0-9/]+', 'Fecha límite: ' || to_char(t.fecha_limite, 'DD/MM/YYYY'))
    from public.tramites t
   where n.origen_tabla = 'tramites' and n.origen_id = t.id and t.id = v_tram and n.cuerpo like '%Fecha límite:%';
  update public.tramite_gestiones set creado_en = pg_temp.demo_en(1, '12:00'), actualizado_en = pg_temp.demo_en(1, '12:00')
   where tramite_id = v_tram;
  update public.tramites set creado_en = pg_temp.demo_en(10, '09:00'), actualizado_en = pg_temp.demo_en(10, '09:00')
   where id = v_tram2;
  update public.garantia_reclamos set creado_en = pg_temp.demo_en(1, '10:00'), actualizado_en = pg_temp.demo_en(1, '10:00')
   where id = v_gar;
  -- Las averías: la soldadora, hace ocho días y arreglada al otro; la
  -- tronzadora, hace tres y en atención desde anteayer; la amoladora, hoy.
  update public.averias a
     set creado_en = pg_temp.demo_en(x.reporta, x.hora), actualizado_en = pg_temp.demo_en(coalesce(x.cierra, x.atiende, x.reporta), x.hora),
         diagnostico_en = case when a.diagnostico_en is not null then pg_temp.demo_en(x.atiende, '10:00') end,
         atendida_en = case when a.atendida_en is not null then pg_temp.demo_en(x.atiende, '10:00') end,
         cerrada_en = case when a.cerrada_en is not null then pg_temp.demo_en(x.cierra, '15:00') end,
         confirmada_en = case when a.confirmada_en is not null then pg_temp.demo_en(x.cierra, '16:00') end
    from (values (1, 8, 8, 7, time '08:30'), (2, 3, 2, null, time '10:00'), (3, 0, null, null, time '08:40'))
         as x(n, reporta, atiende, cierra, hora)
   where a.id = v_av[x.n];
  update public.averia_pasos p
     set hecho_en = case p.paso when 'ATENCION' then a.atendida_en when 'CIERRE' then a.cerrada_en else a.confirmada_en end,
         creado_en = case p.paso when 'ATENCION' then a.atendida_en when 'CIERRE' then a.cerrada_en else a.confirmada_en end,
         actualizado_en = case p.paso when 'ATENCION' then a.atendida_en when 'CIERRE' then a.cerrada_en else a.confirmada_en end
    from public.averias a where a.id = p.averia_id and a.id = any (v_av);
  -- Diseño: cada evaluación enviada en la tarde de su fecha, la de Iván
  -- recibida al día siguiente; cada informe, enviado el sábado de su semana, y
  -- el de hace dos semanas aprobado el lunes siguiente.
  update public.diseno_evaluaciones
     set creado_en = (fecha_evaluacion + time '16:00') at time zone 'America/Lima',
         enviada_en = (fecha_evaluacion + time '16:30') at time zone 'America/Lima',
         recibida_en = case when recibida_en is not null then pg_temp.demo_en(8, '10:00') end,
         actualizado_en = case when recibida_en is not null then pg_temp.demo_en(8, '10:00')
                               else (fecha_evaluacion + time '16:30') at time zone 'America/Lima' end
   where id = any (v_ev);
  update public.diseno_informes
     set creado_en = ((v_lunes - 9) + time '16:00') at time zone 'America/Lima',
         enviado_en = ((v_lunes - 9) + time '17:00') at time zone 'America/Lima',
         revisado_en = ((v_lunes - 7) + time '09:30') at time zone 'America/Lima',
         actualizado_en = ((v_lunes - 7) + time '09:30') at time zone 'America/Lima'
   where id = v_informes[1];
  update public.diseno_informes
     set creado_en = ((v_lunes - 2) + time '16:00') at time zone 'America/Lima',
         enviado_en = ((v_lunes - 2) + time '17:00') at time zone 'America/Lima',
         actualizado_en = ((v_lunes - 2) + time '17:00') at time zone 'America/Lima'
   where id = v_informes[2];

  -- Cada aviso con la hora del paso que anuncia.
  update public.notificaciones n
     set creado_en = case
           when n.titulo like '%terminada%' then pg_temp.demo_en(4, '17:30')
           else pg_temp.demo_en(3, '15:00') end
   where n.id = any (v_avisos) and n.origen_tabla = 'ordenes_trabajo' and n.origen_id = v_ot4;
  -- La OT terminó esa tarde con su vehículo en la planta: Requerimientos lo supo entonces.
  update public.notificaciones n set creado_en = pg_temp.demo_en(4, '17:30')
   where n.id = any (v_avisos) and n.origen_tabla = 'registro_vehiculos' and n.titulo like 'La OT % está terminada';
  -- La etapa de pintura que Acabados cerró esa tarde.
  update public.notificaciones n set creado_en = pg_temp.demo_en(4, '17:30')
    from public.codigo_etapas e
   where n.id = any (v_avisos) and n.origen_tabla = 'codigo_etapas' and n.origen_id = e.id and e.codigo_interno = v_cod4;
  update public.notificaciones n
     set creado_en = case when n.titulo like 'Revisar%' then r.creado_en else r.atendido_en end
    from public.registro_vehiculo_revisiones r
   where n.id = any (v_avisos) and n.origen_tabla = 'registro_vehiculo_revisiones' and n.origen_id = r.id;
  update public.notificaciones n
     set creado_en = case
           when n.titulo like 'El área corrigió%' then pg_temp.demo_en(4, '16:00')
           when n.titulo like 'Calidad levantó%' then pg_temp.demo_en(4, '17:00')
           else i.creado_en end
    from public.calidad_inspecciones i
   where n.id = any (v_avisos) and n.origen_tabla = 'calidad_inspecciones' and n.origen_id = i.id;
  update public.notificaciones n set creado_en = t.creado_en
    from public.tramites t where n.id = any (v_avisos) and n.origen_tabla = 'tramites' and n.origen_id = t.id;
  update public.notificaciones n set creado_en = g.creado_en
    from public.garantia_reclamos g where n.id = any (v_avisos) and n.origen_tabla = 'garantia_reclamos' and n.origen_id = g.id;
  update public.notificaciones n
     set creado_en = case when n.titulo like 'Mantenimiento cerró%' then a.cerrada_en else a.creado_en end
    from public.averias a where n.id = any (v_avisos) and n.origen_tabla = 'averias' and n.origen_id = a.id;
  update public.notificaciones n set creado_en = e.enviada_en
    from public.diseno_evaluaciones e
   where n.id = any (v_avisos) and n.origen_tabla = 'diseno_evaluaciones' and n.origen_id = e.id;
  update public.notificaciones n
     set creado_en = case when n.titulo like '%aprobado%' then i.revisado_en else i.enviado_en end
    from public.diseno_informes i
   where n.id = any (v_avisos) and n.origen_tabla = 'diseno_informes' and n.origen_id = i.id;
  -- El equipo parado por una avería lo está desde que se reportó; el que volvió
  -- a operar, desde que Mantenimiento la cerró.
  update public.averias a set equipo_parado_desde = a.creado_en
   where a.id = any (v_av) and a.equipo_parado_desde is not null;
  update public.equipos e set estado_desde = case when e.estado = 'OPERATIVO' then coalesce(a.cerrada_en, a.creado_en) else a.creado_en end
    from public.averias a
   where a.id = any (v_av) and a.equipo_id = e.id and e.estado_desde >= current_setting('demo.inicio')::timestamptz;
  -- Las actividades de Diseño, la tarde de su entrega.
  update public.diseno_tareas set creado_en = (fecha_entrega + time '17:00') at time zone 'America/Lima',
                                  actualizado_en = (fecha_entrega + time '17:00') at time zone 'America/Lima'
   where creado_en >= current_setting('demo.inicio')::timestamptz;
  -- El trabajo sin orden entró hace cuatro días; cada reporte, la tarde de su
  -- día, y Gerencia lo revisó el día hábil siguiente.
  update public.flota_unidades set ingreso = pg_temp.demo_en(4, '09:00'), creado_en = pg_temp.demo_en(4, '09:00')
   where id = v_flota;
  update public.flota_avances
     set creado_en = (fecha + time '17:30') at time zone 'America/Lima',
         revisado_en = case when id = v_fa[1] then pg_temp.demo_en(2, '10:00') else pg_temp.demo_en(1, '10:00') end
   where flota_id = v_flota;
  update public.notificaciones n set creado_en = a.revisado_en
    from public.flota_avances a
   where n.id = any (v_avisos) and n.origen_tabla = 'flota_avances' and n.origen_id = a.id;
  -- «Decisiones tomadas» lee la devolución de la auditoría, con la hora que
  -- anotó la fila (`datos_despues`): se corre también ahí.
  update public.audit_log l
     set creado_en = case when l.accion = 'INSERT' then a.creado_en else a.revisado_en end,
         datos_despues = case when l.accion = 'INSERT'
                              then l.datos_despues || jsonb_build_object('creado_en', a.creado_en)
                              else l.datos_despues || jsonb_build_object('revisado_en', a.revisado_en, 'creado_en', a.creado_en, 'actualizado_en', a.revisado_en) end
    from public.flota_avances a
   where l.tabla = 'flota_avances' and l.registro_id = a.id and a.flota_id = v_flota;
  update public.audit_log l
     set creado_en = f.creado_en,
         datos_despues = l.datos_despues || jsonb_build_object('creado_en', f.creado_en, 'ingreso', f.ingreso)
    from public.flota_unidades f where l.tabla = 'flota_unidades' and l.registro_id = f.id and f.id = v_flota;
  -- Lo ya atendido va leído; lo que sigue esperando, no: la porosidad de la
  -- tolva, la amoladora de hoy, la evaluación por recibir, el informe por
  -- revisar, el reclamo de garantía y el reporte observado del trabajo sin
  -- orden.
  update public.notificaciones n
     set leida_en = least(n.creado_en + interval '1 hour', now() - interval '5 minutes')
   where n.id = any (v_avisos) and n.leida_en is null and n.creado_en < now() - interval '2 hours'
     and not (n.origen_tabla = 'calidad_inspecciones' and n.origen_id <> v_ins)
     and not (n.origen_tabla = 'averias' and n.origen_id = v_av[3])
     and not (n.origen_tabla = 'diseno_evaluaciones' and n.origen_id = v_ev[2])
     and not (n.origen_tabla = 'diseno_informes' and n.origen_id = v_informes[2])
     and not (n.origen_tabla = 'garantia_reclamos')
     and not (n.origen_tabla = 'flota_avances' and n.origen_id = v_fa[2]);
  -- La auditoría de las OT (el Historial de cada una la mezcla con la bitácora)
  -- y la de los informes de Diseño (su recorrido lee de ahí quién y cuándo los
  -- aprobó) se llevan a la hora de lo que anotan: el alta, al registro; cada
  -- cambio de estado, a su evento de la bitácora (el que hizo el sistema lleva
  -- dos, el paso y su porqué: se toma el paso); el plan, una hora antes de
  -- programarla; la ficha, el día que empezó; y cada avance, al evento de etapa
  -- que lo movió. Todas nacieron en esta carga: desde `demo.inicio`, que pone
  -- el primer bloque del archivo.
  update public.audit_log l set creado_en = o.creado_en
    from public.ordenes_trabajo o
   where l.tabla = 'ordenes_trabajo' and l.registro_id = o.id and l.accion = 'INSERT'
     and l.creado_en >= current_setting('demo.inicio')::timestamptz;
  update public.audit_log l set creado_en = b.creado_en
    from (select l2.id, row_number() over (partition by l2.registro_id, l2.datos_antes->>'estado', l2.datos_despues->>'estado' order by l2.id) as n
            from public.audit_log l2
           where l2.tabla = 'ordenes_trabajo' and l2.accion = 'UPDATE' and 'estado' = any (l2.campos_modificados)
             and l2.creado_en >= current_setting('demo.inicio')::timestamptz) x,
         lateral (select b.creado_en from public.ot_bitacora b
                   where b.orden_id = (select registro_id from public.audit_log where id = x.id)
                     and b.tipo_evento in ('CAMBIO_ESTADO', 'PAUSA', 'REANUDACION') and not (b.datos ? 'etapa')
                     and not (b.datos ? 'automatico')
                     and b.datos->>'estado_anterior' = (select datos_antes->>'estado' from public.audit_log where id = x.id)
                     and b.datos->>'estado_nuevo' = (select datos_despues->>'estado' from public.audit_log where id = x.id)
                   order by b.creado_en offset x.n - 1 limit 1) b
   where l.id = x.id;
  update public.audit_log l set creado_en = b.creado_en - interval '1 hour'
    from public.ot_bitacora b
   where l.tabla = 'ordenes_trabajo' and l.accion = 'UPDATE' and l.creado_en >= current_setting('demo.inicio')::timestamptz
     and 'fecha_inicio_programada' = any (l.campos_modificados)
     and b.orden_id = l.registro_id and b.tipo_evento = 'CAMBIO_ESTADO' and b.datos->>'estado_nuevo' = 'PROGRAMADA'
     and not (b.datos ? 'etapa');
  -- La OT que nadie programó (el taller la inició con su primer registro) no
  -- tiene ese evento: su plan es del día siguiente al registro, a la misma hora
  -- que el de las otras.
  update public.audit_log l set creado_en = o.creado_en + interval '1 day 2 hours'
    from public.ordenes_trabajo o
   where l.tabla = 'ordenes_trabajo' and l.registro_id = o.id and l.accion = 'UPDATE'
     and l.creado_en >= current_setting('demo.inicio')::timestamptz
     and 'fecha_inicio_programada' = any (l.campos_modificados);
  update public.audit_log l set creado_en = o.fecha_inicio_real + interval '2 hours'
    from public.ordenes_trabajo o
   where l.tabla = 'ordenes_trabajo' and l.registro_id = o.id and l.accion = 'UPDATE'
     and l.creado_en >= current_setting('demo.inicio')::timestamptz and 'largo_m' = any (l.campos_modificados);
  update public.audit_log l set creado_en = b.creado_en
    from (select l2.id, l2.registro_id, row_number() over (partition by l2.registro_id order by l2.id) as n
            from public.audit_log l2
           where l2.tabla = 'ordenes_trabajo' and l2.accion = 'UPDATE' and l2.campos_modificados = array['avance_porcentaje']
             and l2.creado_en >= current_setting('demo.inicio')::timestamptz) x,
         lateral (select b.creado_en from public.ot_bitacora b
                   where b.orden_id = x.registro_id
                     and (b.tipo_evento = 'AVANCE' or (b.tipo_evento = 'CAMBIO_ESTADO' and b.datos ? 'etapa'))
                   order by b.creado_en offset x.n - 1 limit 1) b
   where l.id = x.id;
  update public.audit_log l
     set creado_en = case when l.accion = 'INSERT' then i.creado_en
                          when l.datos_despues->>'estado' = 'EN_REVISION' then i.enviado_en
                          else i.revisado_en end
    from public.diseno_informes i
   where l.tabla = 'diseno_informes' and l.registro_id = i.id and l.creado_en >= current_setting('demo.inicio')::timestamptz;
  perform set_config('session_replication_role', 'origin', true);
  if exists (select 1 from public.notificaciones n where n.id = any (v_avisos) and n.creado_en >= now()) then
    raise exception 'Taller y documentos deja avisos con la hora de la carga: %',
      (select string_agg(distinct n.origen_tabla || ' · ' || n.titulo, ' | ')
         from public.notificaciones n where n.id = any (v_avisos) and n.creado_en >= now());
  end if;

  if exists (select 1 from public.audit_log l
              where (l.tabla in ('ordenes_trabajo', 'diseno_informes', 'flota_unidades') and l.creado_en >= current_setting('demo.inicio')::timestamptz)
                 or (l.tabla = 'flota_avances' and (l.creado_en >= current_setting('demo.inicio')::timestamptz
                     or (l.datos_despues->>'revisado_en')::timestamptz >= current_setting('demo.inicio')::timestamptz))) then
    raise exception 'Taller y documentos deja la auditoría de las OT, de los informes o del trabajo sin orden con la hora de la carga: %',
      (select string_agg(l.tabla || ' ' || l.accion || ' ' || coalesce(array_to_string(l.campos_modificados, ','), ''), ' | ')
         from public.audit_log l
        where l.tabla in ('ordenes_trabajo', 'diseno_informes', 'flota_unidades', 'flota_avances')
          and (l.creado_en >= current_setting('demo.inicio')::timestamptz
               or (l.datos_despues->>'revisado_en')::timestamptz >= current_setting('demo.inicio')::timestamptz));
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
