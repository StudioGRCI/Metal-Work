-- =============================================================================
-- La base de insumos de Administración, cargada con sus códigos (observaciones
-- de Administración, entrega 3, pedido 24; 2026-12-11).
--
-- Administración lleva su base en «REQUERIMIENTOS DE ADMINISTRACION.xlsx»
-- (OneDrive de la empresa, hoja «Datos»), con la codificación de su hoja
-- «Control»: ADM-<tipo>-<categoría>-<correlativo>. Aquí se cargan esos
-- insumos para que el RQ de oficina los ofrezca desde el primer día, con el
-- mismo código que ya usa su formato MW-FOR-ADM-0030.
--
-- Al pasarlos se corrigió lo que la hoja traía torcido:
--   * «ADMI-MAT.LIB-001» y «-002» van como ADM-MAT-LIB-001 y -002, con la
--     forma de los demás.
--   * ADM-ACC-TIC-001 a 004 repetían las laptops y computadoras de
--     ADM-EQP-TIC-001 a 003 como accesorios: no se cargan dos veces. La serie
--     de accesorios sigue desde el 005, como en la hoja.
--   * La hoja no dice la unidad de cada insumo: va por unidad (UND), salvo el
--     papel bond (caja) y las micas (paquete), que es como los piden sus RQ.
--
-- Si un insumo ya está en el catálogo con el mismo nombre y la misma unidad, o
-- con el mismo código, no se crea otro: se suma a la base de oficina.
-- Idempotente: volver a correrla no repite nada. Sin borrados.
-- =============================================================================

-- El paquete, por si la base no lo tiene todavía (producción ya lo tiene).
insert into public.unidades_medida (codigo, nombre, magnitud, decimales, factor_conversion, activo)
values ('PQT', 'Paquete', 'UNIDAD', 0, 1, true)
on conflict (codigo) do nothing;

do $$
declare
  v record;
  v_categoria uuid;
  v_unidad uuid;
  v_existe uuid;
begin
  for v in
    select * from (values
    ('ADM-MAT-PAP-001', 'Papel bond A4 75 g', 'CAJA'),
    ('ADM-MAT-PAP-002', 'Papel bond A3 75 g', 'CAJA'),
    ('ADM-MAT-PAP-003', 'Papel membretado A4', 'UND'),
    ('ADM-MAT-PAP-004', 'Sobre manila A4', 'UND'),
    ('ADM-MAT-LIB-001', 'Libro de actas', 'UND'),
    ('ADM-MAT-LIB-002', 'Libro de matrícula de acciones', 'UND'),
    ('ADM-UTL-ESC-001', 'Lapicero azul', 'UND'),
    ('ADM-UTL-ESC-002', 'Lapicero negro', 'UND'),
    ('ADM-UTL-ESC-003', 'Lapicero rojo', 'UND'),
    ('ADM-UTL-ESC-004', 'Lápiz HB', 'UND'),
    ('ADM-UTL-ESC-005', 'Resaltador amarillo', 'UND'),
    ('ADM-UTL-ESC-006', 'Plumón permanente negro', 'UND'),
    ('ADM-UTL-ESC-007', 'Tampón para huella color negro', 'UND'),
    ('ADM-UTL-ESC-008', 'Perforador', 'UND'),
    ('ADM-UTL-ESC-009', 'Plumón para pizarra', 'UND'),
    ('ADM-UTL-ESC-010', 'Recarga de plumón', 'UND'),
    ('ADM-UTL-ESC-011', 'Tablero oficio', 'UND'),
    ('ADM-UTL-ARC-001', 'Folder manila A4', 'UND'),
    ('ADM-UTL-ARC-002', 'Archivador lomo ancho', 'UND'),
    ('ADM-UTL-ARC-003', 'Mica A4', 'PQT'),
    ('ADM-UTL-ARC-004', 'Separador A4', 'UND'),
    ('ADM-UTL-ADH-001', 'Cinta masking', 'UND'),
    ('ADM-UTL-ADH-002', 'Cinta transparente', 'UND'),
    ('ADM-UTL-ADH-003', 'Pegamento en barra', 'UND'),
    ('ADM-MAT-IMP-001', 'Tóner HP', 'UND'),
    ('ADM-MAT-IMP-002', 'Tinta negra', 'UND'),
    ('ADM-MAT-SEL-001', 'Almohadilla para sello', 'UND'),
    ('ADM-MAT-SEL-002', 'Tinta para sello', 'UND'),
    ('ADM-MAT-SEL-003', 'Sello', 'UND'),
    ('ADM-EQP-TIC-001', 'Laptop de gerencia', 'UND'),
    ('ADM-EQP-TIC-002', 'Laptop de oficina', 'UND'),
    ('ADM-EQP-TIC-003', 'Computadora de oficina', 'UND'),
    ('ADM-EQP-TIC-004', 'PC de escritorio gamer', 'UND'),
    ('ADM-EQP-TIC-005', 'PC de escritorio básica', 'UND'),
    ('ADM-EQP-TIC-006', 'Monitor gamer', 'UND'),
    ('ADM-EQP-TIC-007', 'Monitor básico', 'UND'),
    ('ADM-EQP-TIC-008', 'Impresora', 'UND'),
    ('ADM-EQP-TIC-009', 'Proyector', 'UND'),
    ('ADM-EQP-TIC-010', 'Fotocopiadora', 'UND'),
    ('ADM-MOB-OFI-001', 'Escritorio de gerencia', 'UND'),
    ('ADM-MOB-OFI-002', 'Escritorio ejecutivo', 'UND'),
    ('ADM-MOB-OFI-003', 'Silla de gerencia', 'UND'),
    ('ADM-MOB-OFI-004', 'Silla de oficina básica', 'UND'),
    ('ADM-MOB-OFI-005', 'Sillón ejecutivo', 'UND'),
    ('ADM-MOB-OFI-006', 'Archivador metálico', 'UND'),
    ('ADM-MOB-OFI-007', 'Estante metálico', 'UND'),
    ('ADM-MOB-OFI-008', 'Mesa de reuniones', 'UND'),
    ('ADM-MOB-OFI-009', 'Credenza', 'UND'),
    ('ADM-MOB-OFI-010', 'Mueble auxiliar', 'UND'),
    ('ADM-MOB-OFI-011', 'Estante de melamina para archivadores', 'UND'),
    ('ADM-ACC-TIC-005', 'Mouse de gerencia', 'UND'),
    ('ADM-ACC-TIC-006', 'Mouse básico', 'UND'),
    ('ADM-ACC-TIC-007', 'Teclado', 'UND'),
    ('ADM-ACC-TIC-008', 'Disco sólido', 'UND'),
    ('ADM-ACC-TIC-009', 'USB', 'UND'),
    ('ADM-ACC-TIC-010', 'Audífonos', 'UND'),
    ('ADM-ACC-TIC-011', 'Mouse pad', 'UND')
    ) as t(codigo, descripcion, unidad)
  loop
    select c.id into v_categoria from public.categorias_material c where c.codigo = 'ADM_' || split_part(v.codigo, '-', 3);
    select u.id into v_unidad from public.unidades_medida u where u.codigo = v.unidad;
    if v_categoria is null or v_unidad is null then
      raise exception 'Falta la categoría o la unidad de %: corre antes la migración 20261212100000.', v.codigo;
    end if;

    select m.id into v_existe from public.materiales m
     where m.codigo = v.codigo
        or (m.activo and m.unidad_medida_id = v_unidad
            and public.unaccent(public.nombre_de_material(m.descripcion)) = public.unaccent(public.nombre_de_material(v.descripcion)))
     order by (m.codigo = v.codigo) desc, m.creado_en
     limit 1;

    if v_existe is not null then
      update public.materiales m set de_oficina = true where m.id = v_existe and not m.de_oficina;
    else
      insert into public.materiales (codigo, descripcion, categoria_id, unidad_medida_id, unidad_pendiente, activo, observaciones, de_oficina)
      values (v.codigo, v.descripcion, v_categoria, v_unidad, false, true,
              'Base de insumos de Administración (REQUERIMIENTOS DE ADMINISTRACION.xlsx, 2026-12-11).', true);
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Solo Administración mueve su base (pedido 24: «solo Administración agrega un
-- insumo nuevo», y su base no se mezcla con la de Ingeniería).
--
-- Las políticas de `materiales` dejan crear y corregir con `diseno.planos`, en
-- cualquier columna: por la API, Diseño podía marcar un material como de
-- oficina, sacarlo de la base o pasar un insumo ADM a una categoría del taller
-- (con lo que volvía a salir en las OC de Logística). Este disparador lo cierra
-- para quien escribe por la API sin el permiso de Administración. Las funciones
-- de la base (`registrar_insumo_de_oficina`, `insumo_de_oficina`) corren como
-- su dueño y piden ellas el permiso, así que no pasan por aquí; tampoco las
-- migraciones. Un insumo de categoría ADM_ solo lo corrige o lo retira
-- Administración; el material del taller que ella sumó a su base (el tóner, una
-- cinta) lo sigue corrigiendo quien ya podía.
-- -----------------------------------------------------------------------------
create or replace function public.fn_materiales_base_de_oficina()
returns trigger
language plpgsql
set search_path to 'public'
as $$
declare
  v_categoria_adm_nueva boolean;
  v_categoria_adm_antes boolean := false;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if public.es_admin() or public.tiene_permiso('requerimientos.administracion') then
    return new;
  end if;

  select coalesce(c.codigo like 'ADM\_%', false) into v_categoria_adm_nueva
    from public.categorias_material c where c.id = new.categoria_id;
  v_categoria_adm_nueva := coalesce(v_categoria_adm_nueva, false);

  if tg_op = 'INSERT' then
    if new.de_oficina or v_categoria_adm_nueva then
      raise exception 'Solo Administración da de alta un insumo de oficina: lo hace desde su base de Insumos de oficina.';
    end if;
    return new;
  end if;

  select coalesce(c.codigo like 'ADM\_%', false) into v_categoria_adm_antes
    from public.categorias_material c where c.id = old.categoria_id;
  v_categoria_adm_antes := coalesce(v_categoria_adm_antes, false);

  -- Un insumo de categoría ADM_ es de Administración entero: nadie más lo
  -- renombra, le cambia el código o la unidad, ni lo retira (su serie de
  -- códigos y su RQ dependen de eso).
  if v_categoria_adm_antes
     or new.de_oficina is distinct from old.de_oficina
     or (new.categoria_id is distinct from old.categoria_id and v_categoria_adm_nueva) then
    raise exception 'Solo Administración cambia su base de insumos de oficina: el material % sigue como estaba.', coalesce(old.codigo, old.descripcion);
  end if;
  return new;
end;
$$;

revoke all on function public.fn_materiales_base_de_oficina() from public, anon, authenticated;

create or replace trigger materiales_base_de_oficina
  before insert or update on public.materiales
  for each row execute function public.fn_materiales_base_de_oficina();

comment on function public.fn_materiales_base_de_oficina() is
  'Solo Administración (requerimientos.administracion) o el administrador marcan un material como de oficina, lo sacan de la base, lo mueven hacia una categoría ADM_ o tocan un insumo de categoría ADM_. Las funciones security definer no pasan por aquí.';
