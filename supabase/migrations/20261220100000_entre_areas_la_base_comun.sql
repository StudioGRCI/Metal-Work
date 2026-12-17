-- =============================================================================
-- ENTRE ÁREAS: LA BASE COMÚN (entrega 1 del plan «áreas conectadas pero
-- independientes», aprobado por DKS con las recomendaciones el 2026-12-16)
-- -----------------------------------------------------------------------------
-- Hoy el sistema es una cadena: si un área no hace su paso, la siguiente no
-- puede registrar el suyo, y nadie ve junto lo que está detenido: cada espera
-- vive en la pantalla del puesto que no la está atendiendo.
--
-- El plan cambia eso en ocho entregas. Esta es la primera y NO cambia ningún
-- candado: deja la pieza común por la que van a pasar todos.
--
--   1. LAS REGLAS. Los 38 candados entre áreas que están vivos en la base, cada
--      uno con su nombre («Almacén espera a Logística»), lo que dice hoy el
--      sistema, el modo en que está y el modo que se aprobó para él:
--        · FRENA:    no deja seguir, como hoy. Se quedan así la firma, la plata
--                    y la evidencia (20 reglas).
--        · ESPERA:   frena unos días hábiles y después deja seguir con un motivo
--                    (2 reglas, 2 días: decisión 2).
--        · AVISA:    deja seguir con un motivo corto, y el pendiente queda a
--                    nombre del área que debe (13 reglas).
--        · SE_QUITA: el paso deja de pedirse (3 reglas).
--      Todas nacen en FRENA, que es lo que la base hace hoy. Cada entrega que
--      conecte un candado a su regla la marca `gobernada`, dice a qué puesto le
--      queda el pendiente y cuál es su paso, de qué documento es, con qué
--      permiso se puede decir por qué se sigue y con qué función se sabe si
--      quien sigue ve ese documento, y le pone su modo.
--      Una regla solo la cambia el administrador del sistema, con motivo y con
--      historial (decisión 6); Gerencia la consulta. El modo se cambia con
--      `cambiar_regla_entre_areas`: un disparador detiene el cambio que se
--      escribe en la tabla sin pasar por ella (una migración apurada, una
--      corrección a mano), para que no quede sin su fila en el historial; y
--      mientras la regla deja seguir, detiene también el cambio de lo que la
--      conecta a su candado, que esa función comprobó. El código de la regla
--      no se cambia nunca: es su llave, la que su candado lleva escrita. El
--      disparador detiene el descuido, no a quien administra la base: la
--      marca que deja pasar el cambio de modo es solo de esa función, y
--      ponerla a mano o apagar los disparadores es saltarse el historial a
--      sabiendas. Y solo se puede cambiar la que ya gobierna su candado:
--      cambiar la otra no cambiaría nada, y una pantalla que dice «listo» sin
--      haber hecho nada es lo que más caro ha costado aquí.
--
--   2. EL REGISTRO DE PENDIENTES. Cuando una regla deja seguir, queda anotado
--      qué documento siguió, quién lo hizo seguir (su puesto), por qué, qué
--      área quedó debiendo y cuál es su paso. El pendiente se cierra solo cuando
--      esa área lo hace, y no se borra nunca: queda cuántos días hábiles tardó.
--      Cada puesto registra solo lo suyo: el porqué lo dice quien tiene el
--      permiso del paso que se queda esperando, sobre un documento que ve, y
--      nadie toca el motivo de otro. Lo ven Gerencia, quien siguió y, desde que
--      el documento sigue, el puesto que debe. En la bitácora de auditoría, que
--      copia la fila entera, solo Gerencia y el administrador.
--
--   3. LO QUE LA PANTALLA «ENTRE ÁREAS» NECESITA Y NO HABÍA: los días hábiles
--      de una espera (los días de calendario ya los daba `dias_en_espera_de`),
--      y cuántos y cuáles pendientes debe el puesto de quien mira (su «Te
--      toca») y cuántos hizo seguir él.
--
-- Quién tiene cada documento y desde cuándo ya lo calcula la base desde
-- noviembre (`recorrido_de_*`, migración 20261125130000): la pantalla lo lee de
-- ahí y esta migración no lo repite.
-- =============================================================================

-- 1. El permiso de la pantalla ---------------------------------------------------------------------
-- Gerencia consulta lo de todas las áreas. Cada puesto ve lo suyo sin este
-- permiso: lo que otra área espera de él.

insert into public.permisos (codigo, modulo, descripcion) values
  ('entre_areas.ver', 'Entre áreas', 'Ver qué espera a quién entre todas las áreas, con sus días, y el registro de pendientes')
on conflict (codigo) do update set modulo = excluded.modulo, descripcion = excluded.descripcion;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'entre_areas.ver' from public.roles r where r.codigo = 'GERENTE'
on conflict do nothing;

-- 2. Las reglas -------------------------------------------------------------------------------------

create table if not exists public.reglas_entre_areas (
  -- La auditoría guarda el id de la fila: va un uuid. El código es la llave que usa el sistema.
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null unique check (codigo ~ '^[A-Z0-9_]{5,60}$'),
  -- El número del inventario de candados del plan (1 a 38).
  numero           smallint not null unique check (numero between 1 and 999),
  grupo            text not null check (grupo in ('VENTA_Y_GARANTIAS', 'TALLER_Y_VEHICULOS', 'MATERIALES',
                                                  'COMPRAS_Y_PAGOS', 'PERSONAL', 'ENTREGA_Y_OTROS')),
  -- «Almacén espera a Logística»: quién espera a quién, en una línea.
  nombre           text not null check (char_length(btrim(nombre)) between 5 and 200),
  espera           text not null check (char_length(btrim(espera)) between 2 and 120),
  debe             text not null check (char_length(btrim(debe)) between 2 and 120),
  -- Lo que hoy le dice el sistema a quien se queda esperando.
  que_dice         text not null check (char_length(btrim(que_dice)) between 5 and 500),
  -- El modo en que está hoy, y cuántos días hábiles frena si es ESPERA.
  modo             text not null default 'FRENA' check (modo in ('FRENA', 'ESPERA', 'AVISA', 'SE_QUITA')),
  dias_de_espera   smallint check (dias_de_espera between 1 and 30),
  -- Lo que se aprobó en el plan: el modo, sus días, qué pasará y en qué entrega cambia.
  modo_aprobado    text not null check (modo_aprobado in ('FRENA', 'ESPERA', 'AVISA', 'SE_QUITA')),
  dias_aprobados   smallint check (dias_aprobados between 1 and 30),
  que_pasara       text not null check (char_length(btrim(que_pasara)) between 5 and 500),
  entrega          smallint check (entrega between 1 and 8),
  -- El candado de la base ya le pregunta a esta regla antes de frenar.
  gobernada        boolean not null default false,
  -- Seguir pide que la persona escriba por qué (un dato «por confirmar» no lo pide).
  pide_motivo      boolean not null default true,
  -- El permiso de quien debe el paso: a esos puestos les queda el pendiente.
  permiso_que_debe text references public.permisos (codigo) on update cascade on delete restrict,
  -- El paso que queda debiendo esa área, con el verbo delante y sin nombrarla,
  -- como en el tablero: «Marca la entrega de la compra a Almacén.»
  paso             text check (char_length(btrim(paso)) between 5 and 200),
  -- De qué documento es la regla («ORDEN_COMPRA», «REQUERIMIENTO»…): el candado
  -- y quien dice por qué sigue nombran ese y no otro.
  documento_tipo   text check (documento_tipo ~ '^[A-Z_]{3,40}$'),
  -- La tabla donde vive ese documento, con su `id`: con ella se comprueba que
  -- existe antes de anotar por qué sigue.
  documento_tabla  text check (documento_tabla ~ '^[a-z][a-z0-9_]{2,62}$'),
  -- El permiso del paso que se queda esperando, el mismo que pide su función:
  -- solo quien lo tiene dice por qué sigue. Cada puesto registra solo lo suyo.
  permiso_que_espera text references public.permisos (codigo) on update cascade on delete restrict,
  -- La función que dice si quien llama ve ese documento, con la regla de
  -- siempre de su pantalla: recibe su id y devuelve sí o no. Quien no ve el
  -- documento no deja anotado por qué sigue.
  funcion_que_ve   text check (funcion_que_ve ~ '^[a-z][a-z0-9_]{2,62}$'),
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  constraint ck_reglas_entre_areas_dias check ((modo = 'ESPERA') = (dias_de_espera is not null)),
  constraint ck_reglas_entre_areas_dias_aprobados check ((modo_aprobado = 'ESPERA') = (dias_aprobados is not null)),
  -- Lo que se queda frenando no tiene entrega; lo que cambia, sí.
  constraint ck_reglas_entre_areas_entrega check ((modo_aprobado = 'FRENA') = (entrega is null)),
  -- La regla que todavía no gobierna su candado sigue como está la base: frena.
  constraint ck_reglas_entre_areas_gobernada check (gobernada or modo = 'FRENA'),
  -- La regla que puede dejar un pendiente dice a quién le queda, qué paso es y
  -- de qué documento; y la que pide un motivo, quién puede darlo, dónde está
  -- el documento y con qué función se sabe si quien sigue lo ve.
  constraint ck_reglas_entre_areas_quien_debe
    check (modo in ('FRENA', 'SE_QUITA')
           or (permiso_que_debe is not null and paso is not null and documento_tipo is not null
               and (not pide_motivo or (permiso_que_espera is not null and documento_tabla is not null
                                        and funcion_que_ve is not null))))
);
comment on table public.reglas_entre_areas is
  'Cada candado entre áreas es una regla con nombre: quién espera a quién, en qué modo está (FRENA, ESPERA, AVISA, SE_QUITA) y qué modo se aprobó. La cambia solo el administrador con cambiar_regla_entre_areas, y solo si ya gobierna su candado: escribiendo en la tabla no se cambia su código, ni su modo, ni, mientras deja seguir, lo que la conecta a su candado; lo detiene un disparador.';
comment on column public.reglas_entre_areas.gobernada is
  'El candado de la base ya pasa por esta regla (entre_areas_deja_seguir). Mientras sea falso, cambiar el modo no cambia nada y la función no lo permite.';
comment on column public.reglas_entre_areas.permiso_que_debe is
  'El permiso del paso que falta: a quienes lo tienen les queda el pendiente en «Te toca» y por aviso.';
comment on column public.reglas_entre_areas.paso is
  'El paso que queda debiendo el área, con las palabras de su pantalla, el verbo delante y sin nombrarla: «Registra la factura de la compra.» Así se lee igual en el tablero de Gerencia (el área va en el título) que dicho al puesto que lo debe, en su «Te toca» y en su aviso. Lo pone la entrega que conecta el candado.';
comment on column public.reglas_entre_areas.documento_tipo is
  'De qué documento es la regla (ORDEN_COMPRA, REQUERIMIENTO…). El candado y entre_areas_seguir tienen que nombrar ese: con otro no dejan nada anotado. Lo pone la entrega que conecta el candado.';
comment on column public.reglas_entre_areas.documento_tabla is
  'La tabla de public donde vive el documento de la regla (ordenes_compra_materiales, requerimientos…), con su id: entre_areas_seguir comprueba ahí que el documento existe. La regla que no pide motivo no la lleva.';
comment on column public.reglas_entre_areas.permiso_que_espera is
  'El permiso del paso que se queda esperando, el mismo que pide su función: solo quien lo tiene puede decir por qué sigue (entre_areas_seguir). La regla que no pide motivo no lo lleva: su pendiente lo deja el candado.';
comment on column public.reglas_entre_areas.funcion_que_ve is
  'La función de public que dice si quien llama ve el documento de la regla: recibe su id (uuid) y devuelve boolean, con la misma regla que su pantalla. entre_areas_seguir corre como dueña y el RLS no se le aplica: por eso la función decide con usuario_actual() y los permisos, nunca con una lectura que dependa del RLS de la tabla. Por lo mismo, es la única función de public con su nombre y su search_path termina en pg_temp (set search_path to ''public'', ''pg_temp''), para que una tabla temporal del mismo nombre no conteste por la de verdad: esas dos cosas las comprueba cambiar_regla_entre_areas antes de dejar que la regla avise o espere. Que además nombre sus tablas con «public.» queda a cargo de quien la escribe: la base no lo comprueba. La pone la entrega que conecta el candado; la regla que no pide motivo no la lleva.';

alter table public.reglas_entre_areas enable row level security;
-- Las políticas de esta migración se crean cerradas si faltan y se ponen al día
-- con `alter policy`: aquí ninguna migración suelta una política (skill `datos`),
-- y así, reaplicada, deja la de ahora y no la de la primera vez.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'reglas_entre_areas' and policyname = 'ver_reglas_entre_areas') then
    create policy ver_reglas_entre_areas on public.reglas_entre_areas
      for select to authenticated using (false);
  end if;
end $$;
-- Toda pantalla con un candado necesita saber en qué modo está su regla: la lee cualquier cuenta activa.
alter policy ver_reglas_entre_areas on public.reglas_entre_areas
  to authenticated
  using ((select public.es_usuario_activo()));
-- Se cambia solo con la función, que lleva quién, cuándo y por qué.
revoke all on public.reglas_entre_areas from public, anon, authenticated;
grant select on public.reglas_entre_areas to authenticated;

select public.activar_timestamps('reglas_entre_areas');
select public.activar_auditoria('reglas_entre_areas');
select public.activar_registro_de_prueba('reglas_entre_areas');

-- Las 38 reglas del inventario aprobado. Reaplicada, pone al día lo que describe
-- a cada regla y deja como esté lo que se mueve con el uso o pone la entrega que
-- conecta su candado: su modo, sus días, si ya lo gobierna, a quién le queda el
-- pendiente y cuál es su paso, de qué documento es, quién dice por qué sigue y
-- con qué función se sabe si lo ve. La que ya dice lo mismo no se toca: ni su
-- fecha de cambio se mueve.
insert into public.reglas_entre_areas as r
  (numero, codigo, grupo, nombre, espera, debe, que_dice, modo_aprobado, dias_aprobados, que_pasara, entrega)
values
  (1, 'COTIZACION_APROBADA_PARA_CARGAR_LA_OT', 'VENTA_Y_GARANTIAS',
   'Administración espera a Gerencia', 'Administración', 'Gerencia',
   '«La cotización … todavía no está aprobada: su código y su OT se cargan cuando se apruebe.»',
   'FRENA', null, 'Es una firma.', null),
  (2, 'CODIGO_INTERNO_PARA_FACTURAR', 'VENTA_Y_GARANTIAS',
   'Contabilidad espera a Administración', 'Contabilidad', 'Administración',
   '«La cotización … todavía no tiene código interno: lo pone Administración al cargar la OT.»',
   'AVISA', null, 'Contabilidad factura contra la cotización aprobada. La factura se une al código cuando Administración carga la OT.', 6),
  (3, 'CORRECCION_APROBADA_PARA_FACTURAR', 'VENTA_Y_GARANTIAS',
   'Contabilidad espera a Gerencia', 'Contabilidad', 'Gerencia',
   '«La cotización … tiene una corrección que Gerencia todavía no aprueba: se factura cuando la apruebe.»',
   'FRENA', null, 'Es una firma.', null),
  (4, 'UNIDAD_REGISTRADA_PARA_LA_GARANTIA', 'VENTA_Y_GARANTIAS',
   'Ventas espera a Diseño', 'Ventas', 'Diseño',
   '«Elige la unidad de la lista: si no está, regístrala primero en Unidades.»',
   'AVISA', null, 'Ventas registra el reclamo con la unidad «por confirmar». Diseño la confirma.', 6),
  (5, 'GARANTIA_TERMINADA_PARA_ANOTAR_LA_CAUSA', 'VENTA_Y_GARANTIAS',
   'Calidad espera a Administración', 'Calidad', 'Administración',
   '«La garantía del reclamo … todavía no está terminada: la causa se anota cuando Administración la da por terminada.»',
   'AVISA', null, 'Calidad anota la causa cuando la conoce.', 6),
  (6, 'OT_APROBADA_PARA_TERMINAR_LA_GARANTIA', 'VENTA_Y_GARANTIAS',
   'Administración espera a Gerencia', 'Administración', 'Gerencia',
   '«La OT de … espera la aprobación de Gerencia: se da por terminada después.»',
   'FRENA', null, 'Es una firma.', null),

  (7, 'PERMISO_PARA_EL_ESTADO_DE_LA_OT', 'TALLER_Y_VEHICULOS',
   'Todos esperan a un puesto sin cuenta', 'Todos', 'Jefe de Producción y Jefe de Taller',
   'Pasar la OT a «En proceso» o «Terminada» pide un permiso que solo tienen Jefe de Producción y Jefe de Taller.',
   'SE_QUITA', null, 'El estado sale de lo registrado.', 2),
  (8, 'ETAPAS_Y_FECHAS_PARA_INICIAR_LA_OT', 'TALLER_Y_VEHICULOS',
   'El taller espera a Diseño y a Administración', 'El taller', 'Diseño y Administración',
   '«Diseño debe definir las etapas de la OT … antes de iniciar el taller» y «Administración debe poner inicio y fin a todas las etapas de la OT …»',
   'SE_QUITA', null, 'El inicio lo marca el primer registro del taller.', 2),
  (9, 'ETAPA_DEL_AREA_ARMADA_POR_RRHH', 'TALLER_Y_VEHICULOS',
   'El supervisor espera a Recursos Humanos', 'El supervisor', 'Recursos Humanos',
   '«Las etapas de cada área las arma Recursos Humanos. Tú agregas las subetapas debajo de la etapa de tu área.»',
   'AVISA', null, 'El supervisor arma la etapa de su área como provisional. Recursos Humanos la confirma o la ajusta.', 5),
  (10, 'PLAZO_DEL_AREA_PARA_LA_ACTIVIDAD', 'TALLER_Y_VEHICULOS',
   'El supervisor espera a Recursos Humanos', 'El supervisor', 'Recursos Humanos',
   '«… queda fuera del plazo de …. Ajusta sus fechas, o pide a Recursos Humanos que amplíe el plazo de tu área.»',
   'AVISA', null, 'La actividad se guarda marcada «fuera de plazo». Recursos Humanos decide si amplía.', 5),
  (11, 'FICHA_DE_TALLER_PARA_EL_REPORTE_DIARIO', 'TALLER_Y_VEHICULOS',
   'El supervisor espera a Recursos Humanos', 'El supervisor', 'Recursos Humanos',
   '«… no es de la planilla de taller … y no va en el reporte diario. Si trabaja en el taller, pídele a Recursos Humanos que corrija su ficha.»',
   'AVISA', null, 'La persona entra al reporte «por confirmar». Sus horas no van a planilla hasta que Recursos Humanos confirme.', 5),
  (12, 'PLANOS_SIN_PESO_PARA_EL_CRONOGRAMA', 'TALLER_Y_VEHICULOS',
   'Quien pasa un área a reportar por cronograma espera a Diseño', 'Quien pasa un área a reportar por cronograma', 'Diseño',
   '«… tiene … plano(s) con porcentaje de la unidad: Diseño tiene que quitárselo antes de que el área reporte por su cronograma.»',
   'FRENA', null, 'Es evidencia: el avance no puede contarse dos veces. El área sigue reportando por sus planos.', null),
  (13, 'ANULAR_EL_REPORTE_PASADOS_7_DIAS', 'TALLER_Y_VEHICULOS',
   'El supervisor espera a Recursos Humanos', 'El supervisor', 'Recursos Humanos',
   '«Pasaron más de 7 días desde que lo subiste: pídele a Recursos Humanos que lo anule.»',
   'FRENA', null, 'Es deshacer un reporte que ya se usó.', null),
  (14, 'OT_VIGENTE_PARA_EL_INGRESO_DEL_VEHICULO', 'TALLER_Y_VEHICULOS',
   'Requerimientos espera a Administración', 'Requerimientos', 'Administración',
   '«El código interno … no tiene una OT vigente: sin OT el vehículo no entra a trabajo.»',
   'AVISA', null, 'El vehículo entra con su placa, «OT por enlazar». Administración lo une al cargar la OT.', 5),

  (15, 'PEDIDO_VALIDADO_PARA_ALMACEN', 'MATERIALES',
   'Almacén espera a Requerimientos', 'Almacén', 'Requerimientos',
   '«El pedido … pasa a Almacén cuando Requerimientos lo valida.»',
   'ESPERA', 2, 'Después pasa a Almacén marcado «sin validar», y la validación queda pendiente.', 4),
  (16, 'VISTO_DE_LO_QUE_PASA_DEL_METRADO', 'MATERIALES',
   'Almacén y Logística esperan a Requerimientos', 'Almacén y Logística', 'Requerimientos',
   '«El insumo … pide más de lo que dice el metrado de Diseño y Requerimientos todavía no lo autoriza: no sale hasta que lo autorice.»',
   'FRENA', null, 'Es una firma sobre plata: el insumo pide más de lo que mide el metrado.', null),
  (17, 'STOCK_REVISADO_PARA_COMPRAR', 'MATERIALES',
   'Logística espera a Almacén', 'Logística', 'Almacén',
   '«Almacén todavía no revisó el stock del requerimiento ….»',
   'ESPERA', 2, 'Después Logística compra desde el RQ. La OC llega a Gerencia marcada «sin revisión de stock».', 4),
  (18, 'ENTREGA_MARCADA_PARA_RECIBIR_LA_COMPRA', 'MATERIALES',
   'Almacén espera a Logística', 'Almacén', 'Logística',
   '«Logística debe marcar la entrega de la compra a Almacén antes de recibirla.»',
   'AVISA', null, 'Almacén recibe. La entrega se da por hecha con su recepción y Logística recibe el aviso.', 3),
  (19, 'RECOJO_PROGRAMADO_PARA_SALIR', 'MATERIALES',
   'El conductor espera a Logística', 'El conductor', 'Logística',
   '«Logística todavía no programa el recojo de la …: espera a que la ponga en tu lista.»',
   'FRENA', null, 'Es evidencia: la guía de remisión se emite antes del traslado.', null),
  (20, 'UNIDAD_CONFIRMADA_DEL_MATERIAL', 'MATERIALES',
   'Logística espera a Almacén', 'Logística', 'Almacén',
   '«… ya está en el catálogo, pero Almacén todavía no confirma su unidad: pídele que la confirme y vuelve a elegirlo.»',
   'AVISA', null, 'Logística lo usa con la unidad «por confirmar». Almacén la confirma al recibir.', 4),
  (21, 'UNIDAD_EN_LA_OT_PARA_DESPACHAR', 'MATERIALES',
   'Almacén espera a Administración', 'Almacén', 'Administración',
   '«La OT … no tiene vehículo ni código de unidad. Pide a Administración que registre la unidad en la OT antes de despachar.»',
   'FRENA', null, 'Es evidencia: toda salida dice a qué unidad fue el material.', null),

  (22, 'OC_APROBADA_PARA_SEGUIR', 'COMPRAS_Y_PAGOS',
   'Logística y las áreas esperan a Gerencia', 'Logística y las áreas', 'Gerencia',
   'Toda OC pasa por la aprobación de Gerencia: la regla está activa desde S/ 0.00.',
   'FRENA', null, 'Es una firma.', null),
  (23, 'OC_APROBADA_PARA_PAGAR', 'COMPRAS_Y_PAGOS',
   'Tesorería espera a Gerencia', 'Tesorería', 'Gerencia',
   '«La … no está aprobada por Gerencia: no se paga.»',
   'FRENA', null, 'Es una firma.', null),
  (24, 'FACTURA_REGISTRADA_PARA_PAGAR', 'COMPRAS_Y_PAGOS',
   'Tesorería espera a Contabilidad', 'Tesorería', 'Contabilidad',
   '«La … va con factura: se paga en Cuentas por pagar cuando Contabilidad la registra.»',
   'AVISA', null, 'Tesorería registra un pago a cuenta de la OC aprobada, con su voucher. Al registrarse la factura, el pago ya figura descontado.', 3),
  (25, 'BOLETA_ACLARADA_PARA_PAGAR', 'COMPRAS_Y_PAGOS',
   'Tesorería espera a Contabilidad', 'Tesorería', 'Contabilidad',
   '«La factura … es de la …, que va con boleta y se dio por pagada fuera del sistema: espera que Contabilidad diga en Adquisiciones si ya se pagó o si falta pagarla.»',
   'FRENA', null, 'Evita pagar dos veces.', null),
  (26, 'PRECIOS_COMPLETOS_PARA_PAGAR', 'COMPRAS_Y_PAGOS',
   'Tesorería espera a Logística', 'Tesorería', 'Logística',
   '«La … tiene líneas sin precio: Logística tiene que completarlas antes del pago.»',
   'FRENA', null, 'Sin precio no hay monto que pagar.', null),
  (27, 'COSTO_APROBADO_PARA_PAGAR_EL_RECIBO', 'COMPRAS_Y_PAGOS',
   'Tesorería espera a Gerencia', 'Tesorería', 'Gerencia',
   '«Gerencia todavía no aprueba el costo del subcontrato …: el recibo se paga cuando lo apruebe.»',
   'FRENA', null, 'Es una firma.', null),
  (28, 'CUENTA_BANCARIA_PARA_APROBAR', 'COMPRAS_Y_PAGOS',
   'Gerencia espera a Logística', 'Gerencia', 'Logística',
   '«La … no se puede aprobar: … no tiene una cuenta bancaria registrada para el pago. Pide a Logística que la agregue en el padrón de proveedores.»',
   'AVISA', null, 'Gerencia aprueba. La cuenta se pide recién al pagar.', 3),
  (29, 'PESO_PARA_LA_GUIA_DE_REMISION', 'COMPRAS_Y_PAGOS',
   'Contabilidad espera a Logística', 'Contabilidad', 'Logística',
   '«Logística todavía no pone el peso de la …: la guía de remisión se emite con ese peso.»',
   'FRENA', null, 'Es evidencia: la guía de remisión lleva el peso, y solo lo conoce Logística.', null),

  (30, 'PERSONA_REGISTRADA_PARA_LA_ASISTENCIA', 'PERSONAL',
   'Portería espera a Recursos Humanos', 'Portería', 'Recursos Humanos',
   '«Esa persona no está en el personal activo: pídele a Recursos Humanos que la registre.»',
   'AVISA', null, 'Portería marca la asistencia de la persona «por confirmar». Recursos Humanos la confirma.', 5),
  (31, 'VISTOS_PARA_LA_PLANILLA_DIARIA', 'PERSONAL',
   'La planilla diaria espera dos vistos', 'La planilla diaria', 'Gerencia y Recursos Humanos',
   '«No hay horas validadas por pagar: la planilla sale de los reportes con el visto de Gerencia y de Recursos Humanos.»',
   'FRENA', null, 'Es una firma sobre plata.', null),
  (32, 'BOLETA_ADJUNTA_PARA_RECURSOS_HUMANOS', 'PERSONAL',
   'Recursos Humanos espera a Tesorería', 'Recursos Humanos', 'Tesorería',
   '«Tesorería todavía no adjunta la boleta de ….»',
   'FRENA', null, 'Es evidencia: la boleta todavía no existe.', null),

  (33, 'PERMISO_PARA_EL_ACTA_DE_CONFORMIDAD', 'ENTREGA_Y_OTROS',
   'Todos esperan a un puesto sin cuenta', 'Todos', 'Jefe de Taller',
   'Registrar el acta pide un permiso que solo tiene Jefe de Taller. Además la OT debe estar «Terminada»: «La OT … está en estado … y todavía no se puede entregar».',
   'SE_QUITA', null, 'El acta la registra Administración y «Terminada» sale del avance.', 2),
  (34, 'LIBERACION_PARA_LA_SALIDA', 'ENTREGA_Y_OTROS',
   'Quien entrega espera a Tesorería', 'Quien entrega', 'Tesorería',
   '«La unidad no puede salir: tesorería todavía no confirma que el cliente esté al día. Pide la liberación de la orden.»',
   'FRENA', null, 'Es plata: la unidad no sale sin liberación.', null),
  (35, 'EQUIPO_EN_EL_PADRON_PARA_LA_AVERIA', 'ENTREGA_Y_OTROS',
   'Quien reporta una avería espera a Mantenimiento', 'Quien reporta una avería', 'Mantenimiento',
   '«Elige el equipo de la lista: si no está, pídele a Mantenimiento que lo agregue al padrón.»',
   'AVISA', null, 'El equipo se registra «por confirmar». Mantenimiento lo confirma al atender.', 5),
  (36, 'EVALUACION_DEVUELTA_PARA_CORREGIR', 'ENTREGA_Y_OTROS',
   'Quien envió una evaluación espera a Recursos Humanos', 'Quien envió una evaluación', 'Recursos Humanos',
   '«La evaluación ya se envió a Recursos Humanos y está cerrada. Para corregirla, Recursos Humanos tiene que devolverla.»',
   'FRENA', null, 'Lo enviado es evidencia: se devuelve para corregir.', null),
  (37, 'VISTO_PARA_ANULAR_EL_TRAMITE', 'ENTREGA_Y_OTROS',
   'Quien lleva un trámite espera a Gerencia', 'Quien lleva un trámite', 'Gerencia',
   '«El trámite … espera el visto de Gerencia para anularse: no se cambia hasta que responda.»',
   'FRENA', null, 'Es una firma.', null),
  (38, 'COSTEO_COMPLETO_PARA_CERRAR', 'ENTREGA_Y_OTROS',
   'Quien cierra un costeo espera a varias áreas', 'Quien cierra un costeo', 'Varias áreas',
   '«El costeo de … todavía no está completo: falta ….»',
   'FRENA', null, 'Es plata. Lo que falta, y de quién, se ve antes en «Entre áreas».', null)
on conflict (codigo) do update
  set numero = excluded.numero, grupo = excluded.grupo, nombre = excluded.nombre, espera = excluded.espera,
      debe = excluded.debe, que_dice = excluded.que_dice, modo_aprobado = excluded.modo_aprobado,
      dias_aprobados = excluded.dias_aprobados, que_pasara = excluded.que_pasara, entrega = excluded.entrega
  where (r.numero, r.grupo, r.nombre, r.espera, r.debe, r.que_dice, r.modo_aprobado, r.dias_aprobados, r.que_pasara, r.entrega)
        is distinct from
        (excluded.numero, excluded.grupo, excluded.nombre, excluded.espera, excluded.debe, excluded.que_dice, excluded.modo_aprobado,
         excluded.dias_aprobados, excluded.que_pasara, excluded.entrega);

-- 3. El historial de cada regla ---------------------------------------------------------------------

create table if not exists public.reglas_entre_areas_cambios (
  id              uuid primary key default gen_random_uuid(),
  regla_codigo    text not null references public.reglas_entre_areas (codigo) on update cascade on delete restrict,
  modo_antes      text not null check (modo_antes in ('FRENA', 'ESPERA', 'AVISA', 'SE_QUITA')),
  dias_antes      smallint,
  modo_despues    text not null check (modo_despues in ('FRENA', 'ESPERA', 'AVISA', 'SE_QUITA')),
  dias_despues    smallint,
  motivo          text not null check (char_length(btrim(motivo)) between 10 and 500),
  -- Vacío: la cambió una entrega del sistema, no una persona.
  cambiado_por    uuid references public.usuarios (id) on delete restrict,
  cambiado_puesto text,
  cambiado_en     timestamptz not null default now(),
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);
comment on table public.reglas_entre_areas_cambios is
  'Cada cambio de modo de una regla entre áreas: de qué a qué, por qué, quién (su puesto) y cuándo. No se borra ni se corrige.';

alter table public.reglas_entre_areas_cambios enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'reglas_entre_areas_cambios' and policyname = 'ver_cambios_de_reglas_entre_areas') then
    create policy ver_cambios_de_reglas_entre_areas on public.reglas_entre_areas_cambios
      for select to authenticated using (false);
  end if;
end $$;
alter policy ver_cambios_de_reglas_entre_areas on public.reglas_entre_areas_cambios
  to authenticated
  using ((select public.es_admin()) or (select public.tiene_permiso('entre_areas.ver')));
revoke all on public.reglas_entre_areas_cambios from public, anon, authenticated;
grant select on public.reglas_entre_areas_cambios to authenticated;

select public.activar_timestamps('reglas_entre_areas_cambios');
select public.activar_auditoria('reglas_entre_areas_cambios');
select public.activar_registro_de_prueba('reglas_entre_areas_cambios');

create or replace function public.cambiar_regla_entre_areas(p_codigo text, p_modo text, p_dias integer, p_motivo text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo     constant uuid := public.usuario_actual();
  v_motivo constant text := btrim(coalesce(p_motivo, ''));
  -- La regla pasa a dejar seguir: ahí se comprueba todo lo que la conecta a su candado.
  v_deja   constant boolean := coalesce(p_modo in ('ESPERA', 'AVISA'), false);
  r        public.reglas_entre_areas%rowtype;
begin
  -- Sin sesión y sin entrar por la API es una entrega del sistema (una
  -- migración): ahí el control lo da el acceso a la base. Con sesión, o por la
  -- API aunque la llamada no traiga cuenta, solo el administrador (decisión 6).
  -- El rol de la sesión se lee igual dentro de una función `security definer`.
  if (v_yo is not null or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon'))
     and not public.es_admin() then
    raise exception 'Una regla entre áreas la cambia solo quien administra el sistema.' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.reglas_entre_areas where codigo = p_codigo for update;
  if not found then
    raise exception 'No existe la regla entre áreas «%».', coalesce(p_codigo, '') using errcode = 'no_data_found';
  end if;
  if not r.gobernada then
    raise exception 'La regla «%» todavía no gobierna su candado: cambiarla aquí no cambiaría lo que hace el sistema.', r.nombre
      using errcode = 'check_violation';
  end if;
  if p_modo is null or p_modo not in ('FRENA', 'ESPERA', 'AVISA', 'SE_QUITA') then
    raise exception 'Elige el modo de la regla: frena, espera unos días, avisa o se quita.' using errcode = 'check_violation';
  end if;
  if p_modo = 'ESPERA' and (p_dias is null or p_dias not between 1 and 30) then
    raise exception 'Una regla que espera lleva sus días hábiles: de 1 a 30.' using errcode = 'check_violation';
  end if;
  if v_deja and r.permiso_que_debe is null then
    raise exception 'La regla «%» no dice a qué puesto le queda el pendiente: sin eso no puede dejar seguir.', r.nombre
      using errcode = 'check_violation';
  end if;
  -- El pendiente les queda a los puestos que tienen ese permiso (la misma
  -- cuenta de `entre_areas_me_toca`, con su salvedad). Si no lo tiene ninguno,
  -- o solo quien administra el sistema, no le quedaría a nadie: un permiso sin
  -- puesto es una puerta tapiada. Se mira el puesto y no la cuenta: el puesto
  -- vacante sigue debiendo su paso, y eso lo dice el tablero.
  if v_deja and not exists (
       select 1 from public.roles_permisos rp join public.roles ro on ro.id = rp.rol_id
        where rp.permiso_codigo = r.permiso_que_debe and ro.codigo <> 'ADMIN'
          and not (r.permiso_que_debe = 'compras.crear'
                   and exists (select 1 from public.roles_permisos x
                                where x.rol_id = rp.rol_id and x.permiso_codigo = 'requerimientos.administracion'))) then
    raise exception 'El permiso del paso que falta en la regla «%» (%) no lo tiene ningún puesto: el pendiente no le quedaría a nadie.', r.nombre, r.permiso_que_debe
      using errcode = 'check_violation';
  end if;
  if v_deja and r.paso is null then
    raise exception 'La regla «%» no dice qué paso queda debiendo %: sin eso no puede dejar seguir.', r.nombre, r.debe
      using errcode = 'check_violation';
  end if;
  if v_deja and r.documento_tipo is null then
    raise exception 'La regla «%» no dice de qué documento es: sin eso no puede dejar seguir.', r.nombre
      using errcode = 'check_violation';
  end if;
  if v_deja and r.pide_motivo and r.permiso_que_espera is null then
    raise exception 'La regla «%» no dice qué puesto puede decir por qué sigue: sin eso no puede dejar seguir.', r.nombre
      using errcode = 'check_violation';
  end if;
  -- Y ese permiso lo tiene algún puesto: si no, nadie podría hacerla seguir.
  if v_deja and r.pide_motivo and not exists (
       select 1 from public.roles_permisos rp join public.roles ro on ro.id = rp.rol_id
        where rp.permiso_codigo = r.permiso_que_espera and ro.codigo <> 'ADMIN') then
    raise exception 'El permiso con que se dice por qué sigue en la regla «%» (%) no lo tiene ningún puesto: nadie podría hacerla seguir.', r.nombre, r.permiso_que_espera
      using errcode = 'check_violation';
  end if;
  -- La tabla del documento tiene que existir y llevar su `id`: ahí se comprueba
  -- que el documento existe antes de anotar por qué sigue.
  if v_deja and r.pide_motivo
     and not exists (select 1 from information_schema.columns c
                      where c.table_schema = 'public' and c.table_name = r.documento_tabla
                        and c.column_name = 'id' and c.data_type = 'uuid') then
    raise exception 'La regla «%» no dice en qué tabla está su documento, o esa tabla no existe: sin eso no puede dejar seguir.', r.nombre
      using errcode = 'check_violation';
  end if;
  -- Y la función que dice si quien sigue ve ese documento: recibe su id y
  -- contesta sí o no. Sin ella, cualquiera con el permiso del paso dejaría un
  -- motivo sobre un documento de otra área.
  if v_deja and r.pide_motivo then
    if r.funcion_que_ve is null then
      raise exception 'La regla «%» no dice con qué función se sabe si quien sigue ve su documento: sin eso no puede dejar seguir.', r.nombre
        using errcode = 'check_violation';
    end if;
    if not exists (select 1 from pg_proc f
                    where f.pronamespace = 'public'::regnamespace and f.proname = r.funcion_que_ve and f.prokind = 'f'
                      and f.pronargs = 1 and f.proargtypes[0] = 'uuid'::regtype and f.prorettype = 'boolean'::regtype
                      and not f.proretset) then
      raise exception 'La función «%» de la regla «%» no existe, o no recibe el id del documento y contesta sí o no: sin eso no puede dejar seguir.', r.funcion_que_ve, r.nombre
        using errcode = 'check_violation';
    end if;
    -- Una sola con ese nombre: con dos, la llamada no sabría a cuál preguntar y
    -- quien sigue recibiría el error del motor en vez de su respuesta.
    if (select count(*) from pg_proc f
         where f.pronamespace = 'public'::regnamespace and f.proname = r.funcion_que_ve) <> 1 then
      raise exception 'Hay más de una función «%» en la base: la regla «%» no sabría a cuál preguntar si quien sigue ve su documento.', r.funcion_que_ve, r.nombre
        using errcode = 'check_violation';
    end if;
    -- Corre como dueña (la llama `entre_areas_seguir`). Con el `search_path` de
    -- siempre, una tabla temporal con el nombre de la suya se lee antes que la
    -- de verdad; con `pg_temp` al final, no.
    if not exists (select 1 from pg_proc f, unnest(coalesce(f.proconfig, '{}'::text[])) c
                    where f.pronamespace = 'public'::regnamespace and f.proname = r.funcion_que_ve
                      and c ~ '^search_path=.+,\s*"?pg_temp"?$') then
      raise exception 'La función «%» de la regla «%» corre como dueña cuando alguien dice por qué sigue: su search_path tiene que terminar en pg_temp (set search_path to ''public'', ''pg_temp''), para que una tabla temporal no conteste por la de verdad.', r.funcion_que_ve, r.nombre
        using errcode = 'check_violation';
    end if;
  end if;
  if char_length(v_motivo) < 10 then
    raise exception 'Escribe por qué cambia la regla, en al menos 10 letras: queda en su historial.' using errcode = 'check_violation';
  end if;
  if char_length(v_motivo) > 500 then
    raise exception 'El motivo del cambio va en hasta 500 letras.' using errcode = 'check_violation';
  end if;
  if r.modo = p_modo and r.dias_de_espera is not distinct from (case when p_modo = 'ESPERA' then p_dias end) then
    raise exception 'La regla «%» ya está así: no hay nada que cambiar.', r.nombre using errcode = 'check_violation';
  end if;

  -- El disparador de la tabla deja cambiar el modo solo con esta marca, que
  -- vale dentro de esta transacción y se quita en cuanto el cambio entró.
  perform set_config('entre_areas.cambia_regla', 'si', true);
  update public.reglas_entre_areas
     set modo = p_modo, dias_de_espera = case when p_modo = 'ESPERA' then p_dias end
   where id = r.id;
  perform set_config('entre_areas.cambia_regla', '', true);
  -- Con sesión solo llega aquí quien administra el sistema, y eso es lo que el
  -- historial dice: el cargo de su ficha (en algunas cuentas, «Gerencia») haría
  -- leer que la cambió Gerencia, que solo consulta (decisión 6).
  insert into public.reglas_entre_areas_cambios
    (regla_codigo, modo_antes, dias_antes, modo_despues, dias_despues, motivo, cambiado_por, cambiado_puesto)
  values
    (r.codigo, r.modo, r.dias_de_espera, p_modo, case when p_modo = 'ESPERA' then p_dias end, v_motivo, v_yo,
     case when v_yo is null then null else 'Administrador del sistema' end);
end;
$$;
comment on function public.cambiar_regla_entre_areas(text, text, integer, text) is
  'Cambia el modo de una regla entre áreas que ya gobierna su candado, con motivo e historial; es la única forma de cambiarlo. Antes de dejar que avise o espere comprueba lo que la conecta a su candado: que algún puesto tiene el permiso del paso que falta y el de quien dice por qué sigue, que la tabla del documento existe y que su función es una sola, contesta sí o no y termina su search_path en pg_temp. Solo el administrador, o una entrega del sistema (una migración: sin sesión y sin entrar por la API).';
revoke all on function public.cambiar_regla_entre_areas(text, text, integer, text) from public, anon;
grant execute on function public.cambiar_regla_entre_areas(text, text, integer, text) to authenticated;

-- El modo de una regla cambia solo por esa función, que pide el motivo y deja la
-- fila del historial (decisión 6). Escribirlo en la tabla —una migración
-- apurada, una corrección a mano— cambiaría lo que hace el sistema sin dejar
-- quién ni por qué: este disparador lo detiene. Y una regla nace frenando, como
-- está la base. La entrega que conecta un candado escribe en la tabla lo demás
-- (si ya lo gobierna, a quién le queda, su paso, su documento) y después llama
-- a la función, que lo comprueba. Si más adelante cambia algo de eso en una
-- regla que ya deja seguir, la pasa antes a FRENA y le vuelve a poner su modo,
-- para que se compruebe de nuevo: el disparador detiene también ese cambio
-- hecho sin volver a FRENA, que dejaría la regla avisando con un permiso que
-- no tiene ningún puesto o con una función que nadie comprobó. El texto del
-- paso sí se corrige en la tabla: la regla que deja seguir no lo admite vacío,
-- y es lo único que la función mira de él. Ese cambio se detiene igual cuando
-- llega por la llave de un permiso que se renombra (`on update cascade`): el
-- permiso que nombra una regla que deja seguir no se renombra sin pasarla
-- antes a FRENA.
-- Y el código de la regla no se cambia en ningún modo. Su candado lo lleva
-- escrito —con otro código no la encontraría y, en vez de frenar, se caería
-- para todos— y la siembra de esta migración la reconoce por él.
create or replace function public.fn_reglas_entre_areas_modo_con_historial()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if tg_op = 'INSERT' then
    if new.modo <> 'FRENA' then
      raise exception 'Una regla entre áreas nace frenando, que es lo que hace la base: su modo se pone después con cambiar_regla_entre_areas, que deja el historial.'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if new.codigo is distinct from old.codigo then
    raise exception 'El código de la regla «%» no se cambia: es su llave, la que su candado lleva escrita y la que nombran sus pendientes y su historial.', old.nombre
      using errcode = 'check_violation';
  end if;
  if (new.modo is distinct from old.modo or new.dias_de_espera is distinct from old.dias_de_espera)
     and coalesce(current_setting('entre_areas.cambia_regla', true), '') <> 'si' then
    raise exception 'El modo de la regla «%» se cambia con cambiar_regla_entre_areas, que pide el motivo y deja el historial: no escribiendo en la tabla.', old.nombre
      using errcode = 'check_violation';
  end if;
  -- Lo que conecta la regla a su candado lo comprobó esa función al dejarla
  -- avisar o esperar. La marca no lo abre: la función solo escribe el modo.
  if old.modo in ('ESPERA', 'AVISA')
     and (new.gobernada is distinct from old.gobernada
          or new.pide_motivo is distinct from old.pide_motivo
          or new.permiso_que_debe is distinct from old.permiso_que_debe
          or new.documento_tipo is distinct from old.documento_tipo
          or new.documento_tabla is distinct from old.documento_tabla
          or new.permiso_que_espera is distinct from old.permiso_que_espera
          or new.funcion_que_ve is distinct from old.funcion_que_ve) then
    raise exception 'La regla «%» ya deja seguir: lo que la conecta a su candado (a qué puesto le queda el pendiente, de qué documento es, quién dice por qué sigue y cómo se comprueba) no se cambia escribiendo en la tabla. Pásala antes a FRENA con cambiar_regla_entre_areas, conéctala de nuevo y vuelve a ponerle su modo, que lo comprueba otra vez.', old.nombre
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.fn_reglas_entre_areas_modo_con_historial() from public, anon, authenticated;
create or replace trigger trg_reglas_entre_areas_modo_con_historial
  before insert or update on public.reglas_entre_areas
  for each row execute function public.fn_reglas_entre_areas_modo_con_historial();

-- 4. El registro de pendientes ----------------------------------------------------------------------

create table if not exists public.pendientes_entre_areas (
  id                     uuid primary key default gen_random_uuid(),
  regla_codigo           text not null references public.reglas_entre_areas (codigo) on update cascade on delete restrict,
  -- De qué documento es: «ORDEN_COMPRA», «REQUERIMIENTO», «COTIZACION»… y su id.
  documento_tipo         text not null check (documento_tipo ~ '^[A-Z_]{3,40}$'),
  documento_id           uuid not null,
  -- Como lo lee la gente («OC-0001-MW»): lo pone el candado al dejar seguir, no quien escribe el motivo.
  documento_nombre       text check (char_length(documento_nombre) between 1 and 200),
  codigo_interno         text check (char_length(codigo_interno) between 1 and 60),
  motivo                 text not null check (char_length(btrim(motivo)) between 5 and 300),
  -- AUTORIZADO: se dijo por qué y el documento todavía no siguió. ABIERTO: siguió, y el área debe su paso.
  -- CERRADO: el área hizo su paso. SIN_USAR: se dijo por qué, y el paso llegó antes de que hiciera falta.
  estado                 text not null default 'AUTORIZADO' check (estado in ('AUTORIZADO', 'ABIERTO', 'CERRADO', 'SIN_USAR')),
  -- Quién siguió sin esperar: su cuenta y su puesto, que es lo único que se muestra.
  avanzo_por             uuid not null references public.usuarios (id) on delete restrict,
  avanzo_puesto          text not null check (char_length(btrim(avanzo_puesto)) between 1 and 120),
  autorizado_en          timestamptz not null default now(),
  -- El área que quedó debiendo, como se llamaba, el paso que debía y su permiso.
  debe                   text not null check (char_length(btrim(debe)) between 2 and 120),
  paso                   text not null check (char_length(btrim(paso)) between 5 and 200),
  permiso_que_debe       text not null,
  -- Desde cuándo esperaba el documento a esa área, si el candado lo sabe.
  esperaba_desde         timestamptz,
  abierto_en             timestamptz,
  cerrado_en             timestamptz,
  cerrado_por            uuid references public.usuarios (id) on delete restrict,
  cerrado_puesto         text,
  -- Días hábiles desde que el documento esperaba (o desde que siguió) hasta que el área hizo su paso.
  dias_habiles_que_tardo integer check (dias_habiles_que_tardo >= 0),
  creado_en              timestamptz not null default now(),
  actualizado_en         timestamptz not null default now(),
  constraint ck_pendientes_entre_areas_estado check (
       (estado in ('AUTORIZADO', 'SIN_USAR') and abierto_en is null and cerrado_en is null)
    or (estado = 'ABIERTO' and abierto_en is not null and cerrado_en is null and documento_nombre is not null)
    or (estado = 'CERRADO' and abierto_en is not null and cerrado_en is not null and documento_nombre is not null)
  )
);
comment on table public.pendientes_entre_areas is
  'Lo que quedó debiendo un área cuando otra siguió sin esperarla: qué documento, quién siguió (su puesto), por qué, qué paso debía el área y cuánto tardó en hacerlo. Se cierra solo y no se borra. Lo escriben entre_areas_seguir, entre_areas_deja_seguir y entre_areas_cerrar.';

-- Un solo pendiente abierto por regla y documento: el segundo que sigue con el
-- mismo documento ya encuentra dicho por qué. Y un solo motivo sin usar por
-- persona: cada cuenta escribe y corrige el suyo, y ninguna toca el de otra (con
-- un índice común a los dos estados, quien llegaba después pisaba el motivo y el
-- nombre del primero, y el primero se quedaba frenado). Empiezan por el
-- documento, que es por donde se busca (el candado, con los tres; la ficha del
-- documento, con los dos primeros).
--
-- Las llaves hacia la regla y hacia quien siguió no llevan índice propio, y
-- estos no empiezan por ellas a propósito: son parciales, y la integridad no
-- puede usar un índice parcial (check 190). No cumplen ninguna de las tres de la
-- skill `esquema`: ni la regla ni la cuenta se borran en ningún flujo, hoy nada
-- lee la tabla entera por regla, y quien busca lo suyo pasa por la política, que
-- mira cada fila con `entre_areas_me_toca`. Si la entrega 7 muestra el historial
-- de cada regla, se decide ahí con su consulta.
create unique index if not exists uq_pendientes_entre_areas_abierto
  on public.pendientes_entre_areas (documento_tipo, documento_id, regla_codigo)
  where estado = 'ABIERTO';
create unique index if not exists uq_pendientes_entre_areas_autorizado
  on public.pendientes_entre_areas (documento_tipo, documento_id, regla_codigo, avanzo_por)
  where estado = 'AUTORIZADO';

-- A quién le queda un pendiente: al puesto que tiene el permiso del paso que
-- falta. Es la misma regla con la que sale su aviso (`avisar_a_permiso`), y por
-- eso lleva su misma salvedad: `compras.crear` de Administración es solo para la
-- OC de su RQA (migración 20261026160000), así que lo que debe Logística no le
-- toca a Administración ni lo ve. Una sola definición para la política, la
-- cuenta de «Te toca» y la pantalla: el check 580 la cruza con quién recibió el
-- aviso, para que no se separen.
create or replace function public.entre_areas_me_toca(p_permiso text)
returns boolean
language plpgsql
stable
set search_path to 'public'
as $$
begin
  return coalesce(
    public.tiene_permiso(p_permiso)
    and not (p_permiso = 'compras.crear' and public.tiene_permiso('requerimientos.administracion')),
    false);
end;
$$;
comment on function public.entre_areas_me_toca(text) is
  'Si al puesto de quien llama le queda el pendiente de un paso: tiene su permiso, con la misma salvedad que los avisos (compras.crear de Administración no cuenta). La usan la política de pendientes_entre_areas y lo que cuenta «Te toca».';
revoke all on function public.entre_areas_me_toca(text) from public, anon;
grant execute on function public.entre_areas_me_toca(text) to authenticated;

alter table public.pendientes_entre_areas enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'pendientes_entre_areas' and policyname = 'ver_pendientes_entre_areas') then
    create policy ver_pendientes_entre_areas on public.pendientes_entre_areas
      for select to authenticated using (false);
  end if;
end $$;
-- Lo ve Gerencia (todo), quien siguió (lo suyo) y el puesto que debe el paso:
-- lo que le toca, desde que el documento sigue. El motivo que alguien dio y
-- todavía no usó, o no llegó a usar, no dejó nada a su nombre: no lo lee. Y
-- siempre con la cuenta activa: la que se dio de baja no sigue leyendo lo que
-- hizo seguir (las otras tres ramas ya lo piden dentro de su función).
alter policy ver_pendientes_entre_areas on public.pendientes_entre_areas
  to authenticated
  using ((select public.es_admin())
         or (select public.tiene_permiso('entre_areas.ver'))
         or (avanzo_por = (select public.usuario_actual()) and (select public.es_usuario_activo()))
         or (estado in ('ABIERTO', 'CERRADO') and public.entre_areas_me_toca(permiso_que_debe)));
-- Se escribe solo con las funciones: nadie anota ni cierra un pendiente a mano.
revoke all on public.pendientes_entre_areas from public, anon, authenticated;
grant select on public.pendientes_entre_areas to authenticated;
-- Para las entregas que conecten un candado: la marca «siguió sin esperar a …»
-- en la pantalla del documento no se lee de esta tabla, que solo ven Gerencia,
-- quien siguió y quien debe. Cada entrega la saca con una función suya, con la
-- misma visibilidad que su documento, para que la vea todo el que ve el documento.

select public.activar_timestamps('pendientes_entre_areas');
select public.activar_auditoria('pendientes_entre_areas');
select public.activar_registro_de_prueba('pendientes_entre_areas');

-- La auditoría copia la fila entera: el motivo con que alguien siguió, quién fue
-- y por qué cambió una regla. Se lee con lo mismo que el tablero, no solo con
-- `auditoria.ver` (Supervisión General la tiene y no ve el tablero). Restrictiva,
-- como `cuentas_solo_rrhh`, para no reescribir la política general. Quien siguió
-- y quien debe ven su fila en la tabla, no en la bitácora.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'audit_log' and policyname = 'entre_areas_con_su_permiso') then
    -- Nace cerrada solo para esas dos tablas: lo demás de la bitácora no se toca ni un instante.
    create policy entre_areas_con_su_permiso on public.audit_log as restrictive for select to authenticated
      using (tabla not in ('pendientes_entre_areas', 'reglas_entre_areas_cambios'));
  end if;
end $$;
alter policy entre_areas_con_su_permiso on public.audit_log
  to authenticated
  using (tabla not in ('pendientes_entre_areas', 'reglas_entre_areas_cambios')
         or (select public.es_admin())
         or (select public.tiene_permiso('entre_areas.ver')));

-- Nada de esto se borra, tampoco por fuera de la aplicación: el historial de una
-- regla y lo que un área quedó debiendo son evidencia.
create or replace function public.fn_entre_areas_no_se_borra()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  raise exception 'Las reglas entre áreas, su historial y sus pendientes no se borran: quedan como evidencia.'
    using errcode = 'restrict_violation';
end;
$$;
revoke all on function public.fn_entre_areas_no_se_borra() from public, anon, authenticated;
create or replace trigger trg_reglas_entre_areas_no_se_borra before delete on public.reglas_entre_areas
  for each row execute function public.fn_entre_areas_no_se_borra();
create or replace trigger trg_reglas_entre_areas_cambios_no_se_borra before delete on public.reglas_entre_areas_cambios
  for each row execute function public.fn_entre_areas_no_se_borra();
create or replace trigger trg_pendientes_entre_areas_no_se_borra before delete on public.pendientes_entre_areas
  for each row execute function public.fn_entre_areas_no_se_borra();
-- Ni se vacían de una vez: `truncate` no pasa por el disparador de cada fila.
create or replace trigger trg_reglas_entre_areas_no_se_vacia before truncate on public.reglas_entre_areas
  for each statement execute function public.fn_entre_areas_no_se_borra();
create or replace trigger trg_reglas_entre_areas_cambios_no_se_vacia before truncate on public.reglas_entre_areas_cambios
  for each statement execute function public.fn_entre_areas_no_se_borra();
create or replace trigger trg_pendientes_entre_areas_no_se_vacia before truncate on public.pendientes_entre_areas
  for each statement execute function public.fn_entre_areas_no_se_borra();

-- 4.1 Quien se queda esperando dice por qué sigue -------------------------------------------------
-- La pantalla lo llama antes de la acción de siempre: la acción no cambia de
-- forma, y el candado de adentro encuentra el motivo ya dicho. Si la acción
-- falla por otra cosa, nada siguió y el motivo queda sin usar.
--
-- Cada puesto registra solo lo suyo: lo dice quien tiene el permiso del paso que
-- se queda esperando, sobre el documento de la regla y solo si existe y es de
-- los que ve. Y cada cuenta tiene su propio motivo sin usar: ninguna escribe
-- encima del de otra.
--
-- Devuelve el pendiente y si el documento ya había seguido (`ya_seguia`): en
-- ese caso vale el motivo de entonces y el de ahora no se guarda, y la pantalla
-- lo sabe para no dar por anotado un motivo que no quedó.
create or replace function public.entre_areas_seguir(p_regla text, p_tipo text, p_documento uuid, p_motivo text)
returns table (pendiente uuid, ya_seguia boolean)
language plpgsql
security definer
rows 1
set search_path to 'public'
as $$
declare
  v_yo     constant uuid := public.usuario_actual();
  v_motivo constant text := btrim(coalesce(p_motivo, ''));
  r        public.reglas_entre_areas%rowtype;
  v_id     uuid;
  v_lo_ve  boolean;
begin
  if v_yo is null or not public.es_usuario_activo() then
    raise exception 'Entra con tu cuenta para seguir.' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.reglas_entre_areas where codigo = p_regla;
  if not found then
    raise exception 'No existe la regla entre áreas «%».', coalesce(p_regla, '') using errcode = 'no_data_found';
  end if;
  if not r.gobernada or r.modo not in ('AVISA', 'ESPERA') then
    raise exception 'Este paso espera a %: todavía no se puede seguir sin eso.', r.debe using errcode = 'check_violation';
  end if;
  -- El dato «por confirmar» no pide un motivo escrito: su pendiente lo deja el candado.
  if not r.pide_motivo then
    raise exception 'Este paso no pide un motivo: se registra con su botón de siempre.' using errcode = 'check_violation';
  end if;
  -- Solo el puesto que registra el paso que se queda esperando (y el
  -- administrador, que también puede registrarlo).
  if not (public.es_admin() or coalesce(public.tiene_permiso(r.permiso_que_espera), false)) then
    raise exception 'Tu puesto no registra este paso: no puede hacerlo seguir sin esperar a %.', r.debe
      using errcode = 'insufficient_privilege';
  end if;
  if p_documento is null or p_tipo is null or p_tipo is distinct from r.documento_tipo then
    raise exception 'Falta decir con qué documento sigues.' using errcode = 'check_violation';
  end if;
  if char_length(v_motivo) < 5 then
    raise exception 'Escribe en pocas palabras por qué sigues sin esperar a %.', r.debe using errcode = 'check_violation';
  end if;
  if char_length(v_motivo) > 300 then
    raise exception 'El motivo va en una línea: hasta 300 letras.' using errcode = 'check_violation';
  end if;
  -- El documento tiene que existir y ser de los que ve quien llama: un motivo
  -- sobre nada no se podría usar, y aquí nada se borra; y esta función corre
  -- como dueña, así que sin preguntar dejaría anotar sobre el documento de otra
  -- área. La tabla y la función las pone la entrega que conecta el candado, y
  -- `cambiar_regla_entre_areas` no deja pasar la regla a este modo sin ellas.
  -- Un solo mensaje para los dos casos: no dice si existe a quien no lo ve.
  if r.documento_tabla is null or r.funcion_que_ve is null then
    raise exception 'La regla «%» no dice cómo comprobar su documento: avisa a quien administra el sistema.', r.nombre
      using errcode = 'check_violation';
  end if;
  begin
    execute format('select exists (select 1 from public.%I d where d.id = $1) and coalesce(public.%I($1), false)',
                   r.documento_tabla, r.funcion_que_ve)
      into v_lo_ve using p_documento;
  exception
    -- La tabla o la función cambiaron después de conectar la regla (otra función
    -- con su nombre, otra forma, una que ahora contesta varias filas o es un
    -- procedimiento, una tabla que ya no está): se dice en castellano y con el
    -- nombre de la regla, no con el error del motor.
    when undefined_function or ambiguous_function or datatype_mismatch or undefined_table or undefined_column
         or feature_not_supported or wrong_object_type then
      raise exception 'La regla «%» ya no puede comprobar su documento: avisa a quien administra el sistema.', r.nombre
        using errcode = 'check_violation', detail = sqlerrm;
  end;
  if not coalesce(v_lo_ve, false) then
    raise exception 'Ese documento no existe o no es de los que ve tu puesto: recarga la pantalla y vuelve a intentar.'
      using errcode = 'no_data_found';
  end if;

  -- Ya siguió una vez: el pendiente sigue abierto con el motivo de entonces, y
  -- el de ahora no se guarda. Se dice, para que nadie lo dé por anotado.
  select p.id into v_id from public.pendientes_entre_areas p
   where p.regla_codigo = r.codigo and p.documento_tipo = p_tipo and p.documento_id = p_documento and p.estado = 'ABIERTO';
  if found then
    pendiente := v_id;
    ya_seguia := true;
    return next;
    return;
  end if;

  -- Su motivo, todavía sin usar. Si ya había dado uno con este documento, lo
  -- corrige: es el suyo (el índice lleva la cuenta), nunca el de otra persona.
  insert into public.pendientes_entre_areas
    (regla_codigo, documento_tipo, documento_id, motivo, estado, avanzo_por, avanzo_puesto, debe, paso, permiso_que_debe)
  values
    (r.codigo, p_tipo, p_documento, v_motivo, 'AUTORIZADO', v_yo, coalesce(public.puesto_de(v_yo), 'Sin puesto'),
     r.debe, r.paso, r.permiso_que_debe)
  on conflict (documento_tipo, documento_id, regla_codigo, avanzo_por) where estado = 'AUTORIZADO'
  do update set motivo = excluded.motivo, avanzo_puesto = excluded.avanzo_puesto, debe = excluded.debe,
                paso = excluded.paso, permiso_que_debe = excluded.permiso_que_debe, autorizado_en = now()
  returning id into v_id;
  pendiente := v_id;
  ya_seguia := false;
  return next;
end;
$$;
comment on function public.entre_areas_seguir(text, text, uuid, text) is
  'Quien se queda esperando a otra área dice por qué sigue: solo el puesto que registra ese paso (permiso_que_espera de la regla), sobre el documento de la regla, si existe y lo ve (funcion_que_ve). Solo anota su motivo: el documento sigue cuando la acción de siempre llama a su candado (entre_areas_deja_seguir), y recién ahí queda el pendiente. Devuelve el pendiente y ya_seguia: verdadero si el documento ya había seguido, y entonces vale el motivo de entonces y el de ahora no se guarda.';
revoke all on function public.entre_areas_seguir(text, text, uuid, text) from public, anon;
grant execute on function public.entre_areas_seguir(text, text, uuid, text) to authenticated;

-- 4.2 El candado pregunta si deja seguir ------------------------------------------------------------
-- La llama la función que antes frenaba, en el lugar donde frenaba. Devuelve
-- falso si hay que frenar como siempre (el mensaje lo pone quien llama, que es
-- quien conoce el documento) y verdadero si el documento puede seguir; en ese
-- caso ya dejó el pendiente abierto y avisó al área que debe.
--
-- Para la entrega que conecte un candado:
--   · Es interna, sin `execute` para la gente: se llama desde una función
--     `security definer`. Un disparador `security invoker` sobre una tabla que
--     la gente escribe directo (el de las etapas de la OT, reglas 7 y 8) no
--     puede llamarla: pasa a `security definer` o la llama por un envoltorio suyo.
--   · El candado y el paso que se debe leen la misma fila del documento con
--     `for update` antes de decidir si el paso ya está hecho. Sin eso, el paso
--     puede terminar un instante antes de que el candado abra el pendiente, y
--     ese pendiente no lo cerraría nadie.
--   · El paso que se debe llama a `entre_areas_cerrar` al final, ya hecho. Y lo
--     llama cada camino por el que el área da ese paso: su función, y también
--     la corrección, la anulación o el disparador que lo dé por hecho. El check
--     de la entrega lo prueba camino por camino: el pendiente que nadie cierra
--     se queda en el «Te toca» del área para siempre.
--   · La regla que pide un motivo dice con qué función se sabe si quien sigue
--     ve su documento (`funcion_que_ve`: recibe el id y contesta sí o no). Esa
--     función decide con `usuario_actual()` y los permisos: `entre_areas_seguir`
--     corre como dueña, y una lectura que dependa del RLS ahí lo vería todo.
--     Es la única con su nombre, nombra sus tablas con `public.` y lleva
--     `set search_path to 'public', 'pg_temp'`.
--   · El permiso del paso que falta (`permiso_que_debe`) es uno que tiene el
--     área que lo debe y no los puestos que solo consultan: el pendiente le
--     queda a todo puesto que lo tenga, y con un permiso de consulta que
--     también lleva Gerencia le saldría a Gerencia en su «Te toca» como si el
--     paso fuera suyo. El check de la entrega lo afirma con el catálogo.
create or replace function public.entre_areas_deja_seguir(
  p_regla          text,
  p_tipo           text,
  p_documento      uuid,
  p_nombre         text,
  p_codigo_interno text default null,
  p_desde          timestamptz default null,
  p_motivo         text default null
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo      constant uuid := public.usuario_actual();
  v_nombre  constant text := left(btrim(coalesce(p_nombre, '')), 200);
  v_codigo  constant text := nullif(left(btrim(coalesce(p_codigo_interno, '')), 60), '');
  r         public.reglas_entre_areas%rowtype;
  v_id      uuid;
  v_puesto  text;
  v_motivo  text;
  -- Lo que quedó anotado en el pendiente: el aviso sale de ahí, no de la regla.
  v_debe    text;
  v_paso    text;
  v_permiso text;
  -- El aviso: lo que va antes del motivo y las letras que le quedan.
  v_cabeza  text;
  v_sitio   integer;
begin
  select * into r from public.reglas_entre_areas where codigo = p_regla;
  if not found then
    raise exception 'No existe la regla entre áreas «%».', coalesce(p_regla, '') using errcode = 'no_data_found';
  end if;
  if r.modo = 'SE_QUITA' then
    return true;
  end if;
  if r.modo = 'FRENA' then
    return false;
  end if;
  -- ESPERA: frena hasta cumplir sus días hábiles; sin saber desde cuándo espera, frena.
  if r.modo = 'ESPERA'
     and (p_desde is null
          or public.dias_habiles_entre((p_desde at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date)
             < r.dias_de_espera) then
    return false;
  end if;
  -- El candado nombra el documento de su regla, y no otro.
  if p_documento is null or p_tipo is null or p_tipo is distinct from r.documento_tipo or v_nombre = '' then
    raise exception 'El candado de la regla «%» no dijo qué documento sigue.', r.nombre using errcode = 'check_violation';
  end if;
  if r.permiso_que_debe is null or r.paso is null then
    raise exception 'La regla «%» no dice a qué puesto le queda el pendiente o cuál es su paso.', r.nombre using errcode = 'check_violation';
  end if;

  -- En fila por regla y documento, con quien abre y con quien cierra: dos que
  -- siguen a la vez con el mismo documento no abren dos pendientes ni chocan.
  perform pg_advisory_xact_lock(hashtextextended('entre_areas:' || r.codigo || ':' || p_documento::text, 0));

  -- Ya siguió una vez con este documento: el pendiente está abierto y dice por qué.
  if exists (select 1 from public.pendientes_entre_areas p
              where p.regla_codigo = r.codigo and p.documento_tipo = p_tipo and p.documento_id = p_documento and p.estado = 'ABIERTO') then
    return true;
  end if;
  -- Sin sesión no hay quién diga por qué: frena.
  if v_yo is null then
    return false;
  end if;

  -- El motivo que acaba de dar quien avanza (entre_areas_seguir): el suyo, y reciente.
  update public.pendientes_entre_areas p
     set estado = 'ABIERTO', abierto_en = now(), documento_nombre = v_nombre, codigo_interno = v_codigo, esperaba_desde = p_desde
   where p.regla_codigo = r.codigo and p.documento_tipo = p_tipo and p.documento_id = p_documento and p.estado = 'AUTORIZADO'
     and p.avanzo_por = v_yo and p.autorizado_en > now() - interval '30 minutes'
  returning p.id, p.avanzo_puesto, p.motivo, p.debe, p.paso, p.permiso_que_debe
       into v_id, v_puesto, v_motivo, v_debe, v_paso, v_permiso;

  -- La regla que no pide motivo escrito (un dato «por confirmar»): lo dice el candado.
  if v_id is null and not r.pide_motivo then
    v_puesto := coalesce(public.puesto_de(v_yo), 'Sin puesto');
    v_motivo := coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 300), ''), 'Registrado por confirmar');
    v_debe := r.debe;
    v_paso := r.paso;
    v_permiso := r.permiso_que_debe;
    insert into public.pendientes_entre_areas
      (regla_codigo, documento_tipo, documento_id, documento_nombre, codigo_interno, motivo, estado,
       avanzo_por, avanzo_puesto, debe, paso, permiso_que_debe, esperaba_desde, abierto_en)
    values
      (r.codigo, p_tipo, p_documento, v_nombre, v_codigo, v_motivo, 'ABIERTO',
       v_yo, v_puesto, r.debe, r.paso, r.permiso_que_debe, p_desde, now())
    returning id into v_id;
  end if;

  -- Nadie dijo por qué (o lo dijo hace más de media hora): frena como siempre.
  if v_id is null then
    return false;
  end if;

  -- El área que debe lo recibe por aviso; en «Te toca» lo cuenta la pantalla.
  -- Primero su paso, que es lo que tiene que hacer; después quién siguió y por
  -- qué. Un aviso guarda 200 letras de título y 500 de cuerpo: si no cabe
  -- entero se acorta el nombre o el motivo, que quedan completos en el
  -- pendiente, y no el final de la frase (con un paso y un motivo largos el
  -- aviso terminaba a media palabra y sin cerrar las comillas).
  v_cabeza := v_paso || ' ' || v_puesto || ' siguió sin esperar a ' || v_debe || ': «';
  v_sitio := 500 - char_length(v_cabeza) - char_length('».');
  perform public.avisar_a_permiso(
    v_permiso,
    (case when char_length(v_nombre) > 181 then left(v_nombre, 180) || '…' else v_nombre end) || ' siguió sin tu paso',
    v_cabeza
      || (case when char_length(v_motivo) > v_sitio then left(v_motivo, greatest(v_sitio - 1, 0)) || '…' else v_motivo end)
      || '».',
    '/entre-areas', 'pendientes_entre_areas', v_id);
  return true;
end;
$$;
comment on function public.entre_areas_deja_seguir(text, text, uuid, text, text, timestamptz, text) is
  'La llama el candado donde antes frenaba, con el documento de su regla. Falso: frena como siempre. Verdadero: el documento sigue; si la regla avisa o ya esperó sus días, deja el pendiente abierto a nombre del área que debe y le avisa. Interna: no se llama desde la aplicación ni desde un disparador security invoker.';
revoke all on function public.entre_areas_deja_seguir(text, text, uuid, text, text, timestamptz, text) from public, anon, authenticated;

-- 4.3 El área hizo su paso: el pendiente se cierra solo --------------------------------------------
-- Nunca detiene el paso de quien lo hace: si no hay pendiente, no hace nada.
create or replace function public.entre_areas_cerrar(p_regla text, p_tipo text, p_documento uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo  constant uuid := public.usuario_actual();
  v_ids uuid[];
begin
  if p_regla is null or p_tipo is null or p_documento is null then
    return 0;
  end if;
  -- En la misma fila que el candado que abre (entre_areas_deja_seguir).
  perform pg_advisory_xact_lock(hashtextextended('entre_areas:' || p_regla || ':' || p_documento::text, 0));

  with cerrados as (
    update public.pendientes_entre_areas p
       set estado = 'CERRADO', cerrado_en = now(), cerrado_por = v_yo,
           cerrado_puesto = case when v_yo is null then null else coalesce(public.puesto_de(v_yo), 'Sin puesto') end,
           dias_habiles_que_tardo = greatest(public.dias_habiles_entre(
             (coalesce(p.esperaba_desde, p.abierto_en) at time zone 'America/Lima')::date,
             (now() at time zone 'America/Lima')::date), 0)
     where p.regla_codigo = p_regla and p.documento_tipo = p_tipo and p.documento_id = p_documento and p.estado = 'ABIERTO'
    returning p.id
  )
  select coalesce(array_agg(c.id), '{}'::uuid[]) into v_ids from cerrados c;

  -- El motivo que alguien dio y no llegó a usar: el paso llegó antes.
  update public.pendientes_entre_areas p
     set estado = 'SIN_USAR'
   where p.regla_codigo = p_regla and p.documento_tipo = p_tipo and p.documento_id = p_documento and p.estado = 'AUTORIZADO';

  -- El aviso que recibió el área ya está atendido: se da por leído, para que no
  -- siga en la campana de nadie como si el paso faltara.
  if cardinality(v_ids) > 0 then
    update public.notificaciones n set leida_en = now()
     where n.origen_tabla = 'pendientes_entre_areas' and n.origen_id = any (v_ids) and n.leida_en is null;
  end if;
  return cardinality(v_ids);
end;
$$;
comment on function public.entre_areas_cerrar(text, text, uuid) is
  'La llama la función del paso que faltaba, cuando el área lo hace: cierra el pendiente abierto de esa regla y documento, con quién, cuándo y cuántos días hábiles tardó, y da por leído su aviso. Sin pendiente no hace nada. Interna.';
revoke all on function public.entre_areas_cerrar(text, text, uuid) from public, anon, authenticated;

-- 5. Lo que la pantalla necesita y no había --------------------------------------------------------

-- Los días hábiles de cada espera, con el calendario de la empresa (sus días
-- laborables y sus feriados) y la fecha de Lima. En el orden en que se piden.
create or replace function public.dias_habiles_en_espera_de(p_desde timestamptz[])
returns table (posicion integer, dias integer)
language plpgsql
stable
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if cardinality(p_desde) > 1000 then
    raise exception 'Pide los días hábiles en espera de hasta 1000 filas a la vez.' using errcode = 'check_violation';
  end if;
  return query
  select t.posicion::integer,
         case when t.desde is not null then
           greatest(public.dias_habiles_entre((t.desde at time zone 'America/Lima')::date, (now() at time zone 'America/Lima')::date), 0)
         end
    from unnest(coalesce(p_desde, array[]::timestamptz[])) with ordinality as t(desde, posicion)
   order by t.posicion;
end;
$$;
comment on function public.dias_habiles_en_espera_de(timestamptz[]) is
  'Días hábiles que lleva esperando cada fila, por fecha de Lima y con el calendario de la empresa. Sin hora no hay días, no cero.';
revoke all on function public.dias_habiles_en_espera_de(timestamptz[]) from public, anon;
grant execute on function public.dias_habiles_en_espera_de(timestamptz[]) to authenticated;

-- Las dos cuentas del puesto de quien mira, de una sola lectura, para su «Te
-- toca»: cuántos pendientes abiertos debe (y el globo del menú) y cuántos hizo
-- seguir él y esperan a otra área. A quién le toca lo dice la base
-- (`entre_areas_me_toca`), igual que en la política. Quien solo consulta
-- (Gerencia) los ve todos, pero no cuentan como suyos.
create or replace function public.pendientes_entre_areas_de_mi_puesto()
returns table (me_tocan integer, hice_seguir integer)
language plpgsql
stable
rows 1
set search_path to 'public'
as $$
begin
  return query
  select count(*) filter (where t.le_toca)::integer,
         count(*) filter (where not t.le_toca and t.avanzo_por = public.usuario_actual())::integer
    from (select p.avanzo_por, public.entre_areas_me_toca(p.permiso_que_debe) as le_toca
            from public.pendientes_entre_areas p
           where p.estado = 'ABIERTO') t;
end;
$$;
comment on function public.pendientes_entre_areas_de_mi_puesto() is
  'Las dos cuentas de «Te toca» de quien llama: me_tocan, los pendientes entre áreas abiertos que debe su puesto (entre_areas_me_toca; también el globo del menú), y hice_seguir, los que hizo seguir su cuenta y esperan a otra área.';
revoke all on function public.pendientes_entre_areas_de_mi_puesto() from public, anon;
grant execute on function public.pendientes_entre_areas_de_mi_puesto() to authenticated;

-- Cuáles son: la pantalla separa con esto «Te toca» de «Hiciste seguir», sin
-- repetir en la aplicación la regla de a quién le toca.
create or replace function public.pendientes_entre_areas_que_me_tocan()
returns table (pendiente uuid)
language plpgsql
stable
set search_path to 'public'
as $$
begin
  return query
  select p.id
    from public.pendientes_entre_areas p
   where p.estado = 'ABIERTO' and public.entre_areas_me_toca(p.permiso_que_debe);
end;
$$;
comment on function public.pendientes_entre_areas_que_me_tocan() is
  'Los pendientes entre áreas abiertos que debe el puesto de quien llama: los mismos que cuenta me_tocan de pendientes_entre_areas_de_mi_puesto.';
revoke all on function public.pendientes_entre_areas_que_me_tocan() from public, anon;
grant execute on function public.pendientes_entre_areas_que_me_tocan() to authenticated;

-- La API vuelve a leer el esquema en el acto: la aplicación llama a
-- pendientes_entre_areas_de_mi_puesto en cada carga, y mientras no la vea
-- contesta que la función no existe.
notify pgrst, 'reload schema';
