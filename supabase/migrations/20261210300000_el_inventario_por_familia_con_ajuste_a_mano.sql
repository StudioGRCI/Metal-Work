-- Almacén ajusta a mano su inventario, varios materiales a la vez (2026-12-10).
--
-- Almacén pidió dejar de subir el Excel de inventario: «yo tengo permiso de
-- disminuir o aumentar si me llegó», con la lista «organizado por familia».
-- StudioGRCI aprobó el plan el 2026-12-09 («Ok, con las 7 recomendaciones»);
-- esta es su entrega 2. La entrega 1 dejó las subfamilias (20261210100000).
--
-- El ajuste a mano ya existía, uno por uno: el conteo físico del kardex
-- (`registrar_conteo_almacen`), que guarda en `conteos_inventario` la cantidad
-- contada y la diferencia con el saldo. El saldo, el kardex (cada conteo sale
-- como AJUSTE), el stock libre y la reposición ya suman esa diferencia. Aquí se
-- guardan varios cambios juntos, en la misma tabla y con lo que faltaba saber:
--
--   · `lote_id`: los cambios que se guardaron juntos, para verlos agrupados en
--     «Cambios» y para que un reenvío no los duplique.
--   · `clase`: qué pasó (decisión 2 del plan): LLEGO (llegó material), CONSUMO
--     (se usó en el taller), CONTEO (se contó) o CORRECCION (con nota). Las
--     filas de antes son del conteo físico: CONTEO.
--   · `saldo_antes`: cuánto decía el sistema antes del cambio, para leer
--     «antes 12 → ahora 15» sin recalcular la historia.
--
-- Permiso nuevo `almacen.ajustar`, solo para Almacén (ALMACENERO). Gerencia y
-- los demás que leen el almacén lo consultan sin ajustar. Un ajuste no se borra
-- ni se corrige: se corrige con otro ajuste.
--
-- Solo agrega columnas, un permiso y una función: las filas que ya están no
-- cambian (la clase de las de antes nace con su valor por omisión).

-- ============================================================ las columnas
alter table public.conteos_inventario
  add column if not exists lote_id uuid,
  add column if not exists clase text not null default 'CONTEO',
  add column if not exists saldo_antes numeric;
comment on column public.conteos_inventario.lote_id is
  'Los cambios que Almacén guardó juntos desde el inventario por familia. Vacío en el conteo físico de uno en uno. Migración 20261210300000.';
comment on column public.conteos_inventario.clase is
  'Qué pasó: LLEGO, CONSUMO, CONTEO o CORRECCION. El conteo físico y las filas de antes son CONTEO. Migración 20261210300000.';
comment on column public.conteos_inventario.saldo_antes is
  'El saldo que decía el sistema justo antes del cambio. Vacío en las filas de antes de la migración 20261210300000.';

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.conteos_inventario'::regclass
                    and conname = 'ck_conteos_inventario_clase') then
    alter table public.conteos_inventario
      add constraint ck_conteos_inventario_clase check (clase in ('CONTEO', 'LLEGO', 'CONSUMO', 'CORRECCION'));
  end if;
end $$;

-- El reenvío busca las filas de su guardado por `lote_id` (razón b de la skill
-- `esquema`: la función filtra por esa columna en cada guardado). Parcial: el
-- conteo de uno en uno no lo lleva.
create index if not exists idx_conteos_inventario_lote
  on public.conteos_inventario(lote_id) where lote_id is not null;

-- ============================================================ el permiso
insert into public.permisos (codigo, modulo, descripcion) values
  ('almacen.ajustar', 'Almacén',
   'Ajustar a mano la cantidad de varios materiales desde el inventario por familia')
on conflict (codigo) do nothing;

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'almacen.ajustar' from public.roles r
 where r.codigo = 'ALMACENERO'
on conflict do nothing;

-- ============================================================ la función
-- Un cambio del guardado, ya leído del JSON.
do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'ajuste_de_inventario') then
    create type public.ajuste_de_inventario as (orden int, id uuid, material uuid, saldo_visto numeric, cantidad numeric);
  end if;
end $$;

-- p_cambios: [{"id": uuid, "material": uuid, "saldo_visto": número, "cantidad": número}, …]
create or replace function public.registrar_ajustes_de_inventario(
  p_lote uuid, p_clase text, p_nota text, p_cambios jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_yo       uuid := public.usuario_actual();
  v_clase    text := upper(btrim(coalesce(p_clase, '')));
  v_nota     text := nullif(btrim(regexp_replace(coalesce(p_nota, ''), '\s+', ' ', 'g')), '');
  v_motivo   text;
  v_n        integer;
  v_previas  integer;
  v_iguales  integer;
  v_de_otro  boolean;
  c          record;
  v_saldo    numeric;
  v_lista    public.ajuste_de_inventario[];
begin
  perform public.exigir_permiso('almacen.ajustar');

  if p_lote is null then
    raise exception 'Vuelve a abrir la ventana de guardar.' using errcode = 'check_violation';
  end if;
  if v_clase not in ('LLEGO', 'CONSUMO', 'CONTEO', 'CORRECCION') then
    raise exception 'Elige qué pasó: llegó material, se consumió, conteo o corrección.' using errcode = 'check_violation';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' then
    raise exception 'No hay cambios para guardar.' using errcode = 'check_violation';
  end if;
  v_n := jsonb_array_length(p_cambios);
  if v_n = 0 then
    raise exception 'No hay cambios para guardar.' using errcode = 'check_violation';
  end if;
  if v_n > 200 then
    raise exception 'Guarda hasta 200 cambios a la vez: llevas %.', v_n using errcode = 'check_violation';
  end if;
  if char_length(coalesce(v_nota, '')) > 250 then
    raise exception 'La nota va hasta 250 caracteres.' using errcode = 'check_violation';
  end if;
  if v_clase = 'CORRECCION' and char_length(coalesce(v_nota, '')) < 10 then
    raise exception 'Cuenta qué se corrige, en 10 a 250 caracteres.' using errcode = 'check_violation';
  end if;

  -- Cada cambio, con sus cuatro datos, leído una vez en un arreglo.
  begin
    select array_agg(row(x.orden::int, (x.e->>'id')::uuid, (x.e->>'material')::uuid,
                         (x.e->>'saldo_visto')::numeric, (x.e->>'cantidad')::numeric)::public.ajuste_de_inventario
                     order by x.orden)
      into v_lista
      from jsonb_array_elements(p_cambios) with ordinality as x(e, orden);
  exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'Uno de los cambios no se pudo leer. Recarga la lista.' using errcode = 'check_violation';
  end;
  if exists (select 1 from unnest(v_lista) a
              where a.id is null or a.material is null or a.saldo_visto is null or a.cantidad is null) then
    raise exception 'Uno de los cambios no se pudo leer. Recarga la lista.' using errcode = 'check_violation';
  end if;
  if (select count(distinct a.material) from unnest(v_lista) a) <> v_n
     or (select count(distinct a.id) from unnest(v_lista) a) <> v_n then
    raise exception 'Un material va dos veces en el mismo guardado. Recarga la lista.' using errcode = 'check_violation';
  end if;

  -- Dos envíos del mismo guardado que se cruzan: el segundo espera aquí.
  perform pg_advisory_xact_lock(hashtextextended('ajustes:' || p_lote::text, 0));

  -- El motivo, con la nota: entra en la comparación del reenvío.
  v_motivo := case v_clase
                when 'LLEGO' then 'Llegó material al almacén'
                when 'CONSUMO' then 'Se consumió en el taller'
                when 'CONTEO' then 'Conteo de la familia'
                else 'Corrección del inventario'
              end || coalesce(' · ' || v_nota, '');

  -- El mismo guardado otra vez: lo de antes.
  select count(*), count(*) filter (where c2.registrado_por is distinct from v_yo) > 0
    into v_previas, v_de_otro
    from public.conteos_inventario c2 where c2.lote_id = p_lote;
  if v_previas > 0 then
    select count(*) into v_iguales
      from public.conteos_inventario c2
      join unnest(v_lista) a on a.id = c2.id
     where c2.lote_id = p_lote and c2.material_id = a.material
       and c2.cantidad_fisica = a.cantidad and c2.clase = v_clase and c2.motivo = v_motivo;
    if not v_de_otro and v_previas = v_n and v_iguales = v_n then
      return v_n;
    end if;
    if not v_de_otro then
      raise exception 'Este guardado ya quedó registrado la primera vez que lo enviaste: recarga la pantalla para ver cómo quedó.'
        using errcode = 'unique_violation';
    end if;
    raise exception 'Este guardado ya quedó registrado con otros datos. Recarga la lista.' using errcode = 'unique_violation';
  end if;
  if exists (select 1 from public.conteos_inventario c2 join unnest(v_lista) a on a.id = c2.id) then
    raise exception 'Este guardado ya quedó registrado con otros datos. Recarga la lista.' using errcode = 'unique_violation';
  end if;

  -- Los materiales, bloqueados en orden: dos guardados a la vez no se cruzan.
  perform 1 from public.materiales m
    where m.id in (select a.material from unnest(v_lista) a)
    order by m.id for update;
  if (select count(*) from public.materiales m
       where m.activo and m.id in (select a.material from unnest(v_lista) a)) <> v_n then
    raise exception 'Uno de los materiales ya no está activo. Recarga la lista.' using errcode = 'check_violation';
  end if;


  for c in
    select a.*, m.descripcion, coalesce(u.codigo, '') as unidad
      from unnest(v_lista) a
      join public.materiales m on m.id = a.material
      left join public.unidades_medida u on u.id = m.unidad_medida_id
     order by a.orden
  loop
    v_saldo := public.saldo_material_interno(c.material);
    if v_saldo <> c.saldo_visto then
      raise exception 'El saldo de «%» cambió mientras editabas: ahora es % %. En su fila, «Empezar de nuevo» toma el saldo de ahora; lo demás queda como lo escribiste.',
        c.descripcion, trim_scale(v_saldo), c.unidad using errcode = 'check_violation';
    end if;
    if c.cantidad < 0 then
      raise exception 'La cantidad de «%» no puede bajar de 0.', c.descripcion using errcode = 'check_violation';
    end if;
    if c.cantidad <> round(c.cantidad, 3) then
      raise exception 'La cantidad de «%» va con hasta 3 decimales.', c.descripcion using errcode = 'check_violation';
    end if;
    if c.cantidad = v_saldo then
      raise exception 'La cantidad de «%» no cambió.', c.descripcion using errcode = 'check_violation';
    end if;
    if v_clase = 'LLEGO' and c.cantidad < v_saldo then
      raise exception 'Con «Llegó material» la cantidad sube: «%» baja. Usa «Se consumió» o «Corrección».', c.descripcion
        using errcode = 'check_violation';
    end if;
    if v_clase = 'CONSUMO' and c.cantidad > v_saldo then
      raise exception 'Con «Se consumió» la cantidad baja: «%» sube. Usa «Llegó material» o «Corrección».', c.descripcion
        using errcode = 'check_violation';
    end if;

    insert into public.conteos_inventario
      (id, material_id, cantidad_fisica, ajuste, motivo, registrado_por, lote_id, clase, saldo_antes)
    values (c.id, c.material, c.cantidad, c.cantidad - v_saldo, v_motivo, v_yo, p_lote, v_clase, v_saldo);
  end loop;

  return v_n;
end;
$$;
comment on function public.registrar_ajustes_de_inventario(uuid, text, text, jsonb) is
  'Almacén (almacen.ajustar) guarda juntos de 1 a 200 cambios de cantidad con qué pasó (LLEGO, CONSUMO, CONTEO, CORRECCION) y una nota; cada uno queda en conteos_inventario como un ajuste del kardex. Todo o nada; idempotente por lote. Migración 20261210300000.';
revoke all on function public.registrar_ajustes_de_inventario(uuid, text, text, jsonb) from public, anon;
grant execute on function public.registrar_ajustes_de_inventario(uuid, text, text, jsonb) to authenticated;

-- La planilla sin internet se traba solo con un conteo o una corrección --------
-- validar_fecha_planilla_almacen (migración 20261001200000) rechaza un
-- movimiento de antes del último conteo del material, porque el conteo dice
-- cuánto había y ese movimiento ya está dentro. «Llegó material» y «Se consumió»
-- no dicen cuánto había, solo cuánto entró o salió: no traban la planilla
-- (auditoría de realización, segunda pasada). Las filas de antes son CONTEO.
do $$
declare
  v_fuente text;
begin
  select prosrc into v_fuente from pg_proc where oid = to_regprocedure('public.validar_fecha_planilla_almacen(uuid, timestamptz)');
  -- La de la migración 20261001200000, la del primer borrador de esta (solo en
  -- las bases de prueba) o, al volver a correr, esta misma; si no es ninguna,
  -- alguien la cambió a mano y no se pisa.
  if md5(replace(v_fuente, E'\r', '')) not in ('2a655de3b5d006d5c71eaa108619db41', 'dd2d6acae5041f566d9d1b314c706b37')
     and position('metalwork: la planilla se traba con un conteo o una corrección' in coalesce(v_fuente, '')) = 0 then
    raise exception 'La función validar_fecha_planilla_almacen no es la que conoce el repositorio (huella %): no se reemplaza. Avisa antes de seguir.',
      md5(replace(v_fuente, E'\r', ''));
  end if;
end $$;

create or replace function public.validar_fecha_planilla_almacen(p_material uuid, p_fecha timestamptz)
returns void language plpgsql stable set search_path = 'public' as $$
declare v_conteo timestamptz;
begin
  -- metalwork: la planilla se traba con un conteo o una corrección (migración 20261210300000).
  if p_fecha is null or p_fecha > now() + interval '5 minutes' then
    raise exception 'La fecha del movimiento no puede ser posterior a hoy.';
  end if;
  if p_fecha < now() - interval '31 days' then
    raise exception 'La planilla carga movimientos de los últimos 31 días. Lo anterior regularízalo con un conteo físico.';
  end if;
  select max(c.registrado_en) into v_conteo from public.conteos_inventario c
   where c.material_id = p_material and c.clase in ('CONTEO', 'CORRECCION');
  if v_conteo is not null and p_fecha < v_conteo then
    raise exception 'Este material se contó o se corrigió el %: un movimiento de antes ya está dentro de ese saldo. Si falta, corrígelo con un nuevo conteo.',
      to_char(v_conteo at time zone 'America/Lima', 'DD/MM/YYYY HH24:MI');
  end if;
end $$;
revoke all on function public.validar_fecha_planilla_almacen(uuid, timestamptz) from public, anon, authenticated;
