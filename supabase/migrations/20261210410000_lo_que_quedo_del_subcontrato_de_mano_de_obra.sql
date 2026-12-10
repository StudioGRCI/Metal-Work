-- =============================================================================
-- LO QUE QUEDÓ PENDIENTE DEL SUBCONTRATO DE MANO DE OBRA
-- -----------------------------------------------------------------------------
-- El hilo que pasó los subcontratos de mano de obra a Recursos Humanos (migración
-- 20261201500000, PR 326) dejó anotados tres arreglos chicos para después.
-- StudioGRCI pidió el 2026-12-10 «realiza lo faltante de subcontrato»:
--
--   1. Cuando el supervisor marca que el subcontrato terminó (su fecha real de
--      fin), la lista decía «Terminó según el supervisor», pero a nadie le
--      llegaba un aviso. Ahora importa más: desde la migración 20261210400000 lo
--      pactado sin recibo de un subcontrato de mano de obra vigente suma al
--      costo de su código, y solo deja de sumar cuando quien lo lleva lo da por
--      terminado. El aviso va a quien lo lleva: RR. HH. (subcontratos.mano_obra)
--      si es de mano de obra, Administración (subcontratos.gestionar) si no.
--   2. El reporte diario que intenta reportar un subcontrato ya terminado decía
--      «Administración lo cerró», también cuando lo cerró RR. HH.
--   3. Anular un subcontrato ya anulado devolvía «listo» sin guardar el segundo
--      motivo. Ahora el mismo envío repetido (la misma persona, el mismo motivo)
--      sigue devolviendo «listo», y otro motivo lo dice en vez de callarlo.
--
-- Las dos funciones que cambian solo cambian esas líneas: se reescriben desde el
-- texto que tiene la base, y si no es el que se espera se detiene en vez de
-- pisar un cambio hecho a mano.
--
-- Por eso el texto completo de `reporte_diario_insertar` y `anular_subcontrato`
-- ya no está en ninguna migración: quien vuelva a definir una de las dos
-- copiando la última que la trae entera (20261204700000 y 20261201500000) tiene
-- que traer también este cambio, o vuelve «Administración lo cerró» y la
-- anulación repetida que calla. El check 558 lo detecta.
-- =============================================================================

-- 1. El aviso cuando el supervisor marca que terminó ------------------------------------------
create or replace function public.fn_subcontrato_avisa_que_termino()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_mano_obra boolean := new.tipo = 'MANO_OBRA';
  v_area text;
begin
  -- Solo la primera vez que se marca, con el subcontrato todavía vigente: si ya lo
  -- dieron por terminado, no hay nada que hacer.
  if new.fin_real is null or old.fin_real is not null or new.estado <> 'VIGENTE' then
    return new;
  end if;
  select a.nombre into v_area from public.areas a where a.id = new.area_id;
  perform public.notificar_a_permiso(
    case when v_mano_obra then 'subcontratos.mano_obra' else 'subcontratos.gestionar' end,
    'Terminó según el supervisor: ' || new.numero,
    'El supervisor de ' || coalesce(v_area, 'su área') || ' marcó que terminó el ' || to_char(new.fin_real, 'DD/MM/YYYY')
      || ' (' || new.codigo_interno || '). Si ya llegó su último recibo, dalo por terminado'
      || case when v_mano_obra
              then ': mientras siga vigente, lo pactado sin recibo sigue sumando al costo del código.'
              else '.' end,
    case when v_mano_obra then '/rrhh/subcontratos/' else '/subcontratos/' end || new.id,
    'subcontratos', new.id, public.usuario_actual());
  return new;
end;
$$;
revoke all on function public.fn_subcontrato_avisa_que_termino() from public, anon, authenticated;
comment on function public.fn_subcontrato_avisa_que_termino() is
  'Cuando el supervisor marca la fecha real de fin de un subcontrato vigente, avisa a quien lo lleva (RR. HH. si es de mano de obra, Administración si no) para que lo dé por terminado. Migración 20261210410000.';
-- Sin lista de columnas: la fecha real la escribe una función, y el disparador decide adentro.
create or replace trigger trg_subcontrato_avisa_que_termino
  after update on public.subcontratos
  for each row execute function public.fn_subcontrato_avisa_que_termino();

-- 2 y 3. Las dos funciones, solo en sus líneas ------------------------------------------------
do $$
declare
  v_def   text;
  v_nuevo text;
begin
  -- reporte_diario_insertar: quién cerró el subcontrato, según su tipo.
  v_def := pg_get_functiondef('public.reporte_diario_insertar(uuid, date, text, text, text, jsonb, jsonb, jsonb, uuid)'::regprocedure);
  if position('Administración lo cerró' in v_def) > 0 then
    v_nuevo := replace(v_def,
      $a$raise exception 'El subcontrato % ya está terminado: Administración lo cerró y no se reporta más.', v_sub.numero$a$,
      $a$raise exception 'El subcontrato % ya está terminado: % lo cerró y no se reporta más.', v_sub.numero, case when v_sub.tipo = 'MANO_OBRA' then 'Recursos Humanos' else 'Administración' end$a$);
    if v_nuevo = v_def or position('Administración lo cerró' in v_nuevo) > 0 then
      raise exception 'reporte_diario_insertar no tiene el mensaje que se esperaba: no se cambia. Avisa antes de seguir.';
    end if;
    execute v_nuevo;
  end if;

  -- anular_subcontrato: el ya anulado no devuelve «listo» a otro motivo.
  v_def := pg_get_functiondef('public.anular_subcontrato(uuid, text)'::regprocedure);
  if position('la primera vez que lo enviaste' in v_def) = 0 then
    v_nuevo := replace(v_def,
      $a$  if v_sc.estado = 'ANULADO' then return p_id; end if;$a$,
      $a$  if v_sc.estado = 'ANULADO' then
    -- El mismo envío repetido (la respuesta se perdió) es «listo»; otro motivo no se guarda y se dice.
    if v_sc.anulado_por = public.usuario_actual() and v_sc.motivo_anulacion = btrim(p_motivo) then
      return p_id;
    end if;
    if v_sc.anulado_por = public.usuario_actual() then
      raise exception 'El subcontrato % ya quedó anulado la primera vez que lo enviaste, con su primer motivo: recarga la pantalla para ver cómo quedó.', v_sc.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'El subcontrato % ya estaba anulado: queda como evidencia, con el motivo de quien lo anuló.', v_sc.numero
      using errcode = 'check_violation';
  end if;$a$);
    if v_nuevo = v_def then
      raise exception 'anular_subcontrato no tiene la línea que se esperaba: no se cambia. Avisa antes de seguir.';
    end if;
    execute v_nuevo;
  end if;
end $$;
