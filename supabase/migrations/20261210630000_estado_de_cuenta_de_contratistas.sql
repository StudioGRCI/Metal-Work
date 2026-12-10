-- =============================================================================
-- EL ESTADO DE CUENTA DE LOS CONTRATISTAS, COMO LO LLEVA LA EMPRESA
-- -----------------------------------------------------------------------------
-- StudioGRCI, 2026-12-10: «quieren un botón en subcontratos para descargar un
-- excel con este modelo». El modelo es el «ESTADO DE CUENTA GENERAL CONTRATISTAS
-- 2026»: una hoja por cada sábado de pago, un bloque por contratista y una fila
-- por trabajo con lo pactado, el % de avance de la semana pasada y el de hoy, lo
-- pagado a cuenta, lo pagado esa semana y lo que se le debe.
--
-- Todo eso ya está en el sistema: el subcontrato de mano de obra (lo pactado),
-- el avance que reporta Producción en el reporte diario, y los recibos que paga
-- Tesorería. Esta función lo junta para una fecha de corte; el Excel lo arma la
-- aplicación con las fórmulas del modelo.
--
-- - Lo pagado va en bruto, como en «Cómo va» del subcontrato: Tesorería deposita
--   el neto y la retención va a SUNAT a nombre del contratista; las dos partes
--   descuentan de lo pactado. «De la semana» es lo pagado en los siete días que
--   terminan en el corte; «a cuenta», lo de antes.
-- - El avance es el del reporte diario hasta el día de corte, y el de siete días
--   antes. Sin reportes, va vacío: el Excel lo dice en vez de inventar un 0.
-- - El costo total es el del costeo del código (migración 20261210610000): lo
--   pactado, o lo facturado si lo pasa; terminado, lo facturado.
-- - Entran los subcontratos que ya habían empezado al corte (su inicio pactado,
--   el día en que se registraron, o antes si el trabajo empezó de hecho: inicio
--   real marcado, avance reportado, recibo emitido o adelanto pagado) y seguían
--   vigentes, y los terminados que todavía deben algo, terminaron esa semana o
--   se pagaron en ella. Los anulados no, ni los de Administración (tipo OTRO).
-- - Los descuentos por EPP, mal trabajo o SCTR y los préstamos no se registran
--   todavía en el sistema: el Excel los deja en blanco, con sus fórmulas, para
--   llenar a mano, y es solo de Metal Work (lo confirmó DKS el 2026-12-10).
-- =============================================================================

create or replace function public.estado_de_cuenta_contratistas(p_corte date)
returns table (
  subcontrato_id uuid,
  numero text,
  subcontratista_id uuid,
  subcontratista text,
  codigo_interno text,
  ot text,
  cliente text,
  descripcion text,
  moneda text,
  monto numeric,
  estado text,
  avance_antes numeric,
  avance_corte numeric,
  ultimo_reporte date,
  pagado_antes numeric,
  pagado_semana numeric
)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
declare
  v_antes date := p_corte - 7;
begin
  -- Lo ve quien ve los subcontratos (Administración, Tesorería, Gerencia) o lleva
  -- los de mano de obra (RR. HH.), como la política de la tabla.
  if not (public.puede_ver_subcontratos() or public.tiene_permiso('subcontratos.mano_obra')) then
    raise exception 'No tiene el permiso para ver el estado de cuenta de los contratistas'
      using errcode = 'insufficient_privilege';
  end if;
  if p_corte is null then
    raise exception 'Indica la fecha de corte del estado de cuenta.';
  end if;

  return query
  with suyos as (
    select s.id, s.numero, s.subcontratista_id, s.codigo_interno, s.descripcion, s.moneda, s.monto, s.estado,
           public.normalizar_codigo_interno(s.codigo_interno) as codigo,
           case when s.estado = 'TERMINADO' then (s.terminado_en at time zone 'America/Lima')::date end as terminado
      from public.subcontratos s
     where s.tipo = 'MANO_OBRA' and s.estado <> 'ANULADO'
       -- Desde su inicio pactado, o desde que se registró: como en el costeo del código.
       -- O antes, si el trabajo ya empezó de hecho: el supervisor marcó su inicio
       -- real, Producción reportó avance, se le facturó o se le pagó un adelanto.
       and (coalesce(s.fecha_inicio, (s.creado_en at time zone 'America/Lima')::date) <= p_corte
            or s.inicio_real <= p_corte
            or exists (select 1 from public.recibos_honorarios r
                        where r.subcontrato_id = s.id and r.anulado_en is null
                          and (r.fecha_emision <= p_corte
                               or exists (select 1 from public.pagos_recibo_honorarios p
                                           where p.recibo_id = r.id and p.anulado_en is null and p.fecha_pago <= p_corte)))
            or exists (select 1 from public.codigo_actividades a
                         join public.reporte_diario_trabajos t on t.actividad_id = a.id
                         join public.reportes_diarios rd on rd.id = t.reporte_id and rd.anulado_en is null
                        where a.subcontrato_id = s.id and rd.fecha <= p_corte))
  ), facturado as (
    -- Lo facturado con recibos vigentes: el total, y lo emitido hasta el corte.
    select r.subcontrato_id, sum(r.monto_bruto) as total,
           coalesce(sum(r.monto_bruto) filter (where r.fecha_emision <= p_corte), 0) as al_corte
      from public.recibos_honorarios r
     where r.anulado_en is null and r.subcontrato_id in (select id from suyos)
     group by r.subcontrato_id
  ), costo as (
    -- El costo total, como en el costeo del código (migración 20261210610000):
    -- vigente, lo pactado, o lo facturado si lo pasa; terminado, lo facturado.
    -- Así el que terminó con un descuento no queda debiendo para siempre, y el
    -- adicional no sale como sobregiro.
    select s.id,
           case when s.terminado <= p_corte then coalesce(f.total, 0)
                else greatest(s.monto, coalesce(f.al_corte, 0)) end as monto
      from suyos s left join facturado f on f.subcontrato_id = s.id
  ), pagados as (
    -- Un recibo cuenta pagado el día de su primer pago vigente.
    select r.subcontrato_id, r.monto_bruto, min(p.fecha_pago) as fecha_pago
      from public.recibos_honorarios r
      join public.pagos_recibo_honorarios p on p.recibo_id = r.id and p.anulado_en is null
     where r.anulado_en is null and r.subcontrato_id in (select id from suyos)
     group by r.id, r.subcontrato_id, r.monto_bruto
  ), por_pago as (
    select g.subcontrato_id,
           coalesce(sum(g.monto_bruto) filter (where g.fecha_pago <= v_antes), 0) as antes,
           coalesce(sum(g.monto_bruto) filter (where g.fecha_pago > v_antes and g.fecha_pago <= p_corte), 0) as semana
      from pagados g group by g.subcontrato_id
  ), reportado as (
    -- Lo que Producción reportó de cada actividad del subcontrato, como lo lee el
    -- avance del código (codigo_interno_actividades_estado): el último de cada día.
    select a.subcontrato_id, a.id as actividad_id, t.avance, r.fecha, coalesce(r.ubicado_en, r.creado_en) as creado_en, t.orden
      from public.reporte_diario_trabajos t
      join public.reportes_diarios r on r.id = t.reporte_id and r.anulado_en is null
      join public.codigo_actividades a on a.id = t.actividad_id
     where a.subcontrato_id in (select id from suyos)
  ), al_corte as (
    select distinct on (x.subcontrato_id, x.actividad_id) x.subcontrato_id, x.avance, x.fecha
      from reportado x where x.fecha <= p_corte
     order by x.subcontrato_id, x.actividad_id, x.fecha desc, x.avance desc, x.creado_en desc, x.orden
  ), al_antes as (
    select distinct on (x.subcontrato_id, x.actividad_id) x.subcontrato_id, x.avance
      from reportado x where x.fecha <= v_antes
     order by x.subcontrato_id, x.actividad_id, x.fecha desc, x.avance desc, x.creado_en desc, x.orden
  ), av_corte as (
    select c.subcontrato_id, round(avg(c.avance), 2) as avance, max(c.fecha) as ultima from al_corte c group by c.subcontrato_id
  ), av_antes as (
    select a.subcontrato_id, round(avg(a.avance), 2) as avance from al_antes a group by a.subcontrato_id
  ), codigos as (
    select distinct s.codigo from suyos s where s.codigo is not null
  ), ot as (
    -- La OT vigente de la unidad del código, la más reciente. Se lee aquí y no
    -- con codigo_interno_documentos, que exige codigos_internos.ver: RR. HH. no
    -- lo tiene, y la función entera le caía (skill esquema › Trampas).
    select distinct on (c.codigo) c.codigo, o.id, o.numero::text as numero
      from codigos c
      join public.unidades u on u.codigo_interno is not null
                            and public.normalizar_codigo_interno(u.codigo_interno) = c.codigo
      join public.ordenes_trabajo o on o.unidad_id = u.id and o.estado <> 'ANULADA'
     order by c.codigo, o.fecha_registro desc, o.creado_en desc
  )
  select s.id, s.numero::text, s.subcontratista_id, sc.nombre::text, s.codigo_interno::text, ot.numero, cl.razon_social::text,
         s.descripcion::text, s.moneda::text, k.monto, s.estado::text,
         -- Terminado ese día o antes, va al 100 %; si terminó después, por lo reportado.
         case when s.terminado <= v_antes then 100 else aa.avance end,
         case when s.terminado <= p_corte then 100 else ac.avance end,
         ac.ultima,
         coalesce(pp.antes, 0), coalesce(pp.semana, 0)
    from suyos s
    join public.subcontratistas sc on sc.id = s.subcontratista_id
    join costo k on k.id = s.id
    left join por_pago pp on pp.subcontrato_id = s.id
    left join av_corte ac on ac.subcontrato_id = s.id
    left join av_antes aa on aa.subcontrato_id = s.id
    left join ot on ot.codigo = s.codigo
    left join public.ordenes_trabajo o on o.id = ot.id
    left join public.clientes cl on cl.id = o.cliente_id
   where s.terminado is null or s.terminado > v_antes
      or coalesce(pp.semana, 0) > 0
      or k.monto > coalesce(pp.antes, 0) + coalesce(pp.semana, 0)
   order by sc.nombre, s.subcontratista_id, s.numero;
end;
$$;

comment on function public.estado_de_cuenta_contratistas(date) is
  'El estado de cuenta de los contratistas de mano de obra a una fecha de corte (el Excel de Subcontratos): el costo total (lo pactado, o lo facturado si lo pasa; terminado, lo facturado), el avance del reporte diario en el corte y siete días antes, y lo pagado en bruto antes y en la semana del corte.';

revoke all on function public.estado_de_cuenta_contratistas(date) from public, anon;
grant execute on function public.estado_de_cuenta_contratistas(date) to authenticated;
