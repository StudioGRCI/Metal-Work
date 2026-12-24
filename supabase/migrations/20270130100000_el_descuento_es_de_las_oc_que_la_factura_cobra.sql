-- =============================================================================
-- EL DESCUENTO DE UNA NOTA DE CRÉDITO ES DE LAS OC QUE SU FACTURA COBRA
-- -----------------------------------------------------------------------------
-- Contabilidad corrige una factura y le quita una OC que no era suya. La OC deja
-- de estar facturada por ella, pero el costeo le seguía dando su parte de la nota
-- de crédito de esa factura: la unidad de la OC quitada salía más barata de lo que
-- costó, y las que sí cobra la factura, más caras.
--
-- `compras_de_la_factura` da las OC que la factura «puede estar pagando»: también
-- las que se le quitaron, la de otra compra cuyo pago a cuenta tomó y la que lleva
-- su número en un anexo equivocado. Tesorería la necesita así para no pagar dos
-- veces. Para el costo hace falta otra pregunta, cuáles cobra hoy, que ya contestaba
-- `compras_que_ven_la_factura` (la principal, las ligadas que siguen y las que van
-- con boleta y tienen su anexo). `compras_que_cobra_la_factura` la da como lista, y
-- la usan las tres cuentas del costeo:
--
--   1. El descuento que va en «Materiales» (OC de Logística).
--   2. La nota de crédito de la OC de un área.
--   3. Lo anotado en la caja que tomó el pago de una factura: si la única OC que la
--      hacía contar se le quitó, nadie más la suma y vuelve a valer lo de la caja.
--
-- La OC que Contabilidad le vuelve a poner a la factura cuenta otra vez. No toca
-- ninguna fila: lo congelado en un costeo cerrado no se mueve. Idempotente.
-- =============================================================================

create or replace function public.compras_que_cobra_la_factura(p_factura public.adquisiciones)
returns uuid[]
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(array_agg(v.orden_compra_id), '{}') from public.compras_que_ven_la_factura(p_factura.id) v(orden_compra_id);
$function$;
comment on function public.compras_que_cobra_la_factura(public.adquisiciones) is
  'Las OC que esa factura cobra hoy (compras_que_ven_la_factura, como lista). Para el costo; el pago usa compras_de_la_factura, que trae también las quitadas y las de los pagos a cuenta que tomó. Ayudante interno.';
revoke all on function public.compras_que_cobra_la_factura(public.adquisiciones) from public, anon, authenticated;

-- Las tres cuentas, por el trozo que cambia -----------------------------------------------------------
do $$
declare
  x record;
  v_def text;
begin
  for x in
    select * from (values
      ('public.codigo_interno_lineas_nota_credito(text)',
       'public.compras_de_la_factura(a) as compras,',
       'public.compras_que_cobra_la_factura(a) as compras,'),
      ('public.codigo_interno_lineas_nota_credito(text)',
       'where c.id = any (public.compras_de_la_factura(a))',
       'where c.id = any (public.compras_que_cobra_la_factura(a))'),
      ('public.codigo_interno_lineas_compra_area(text)',
       'select public.compras_de_la_factura(f) as ids',
       'select public.compras_que_cobra_la_factura(f) as ids'),
      ('public.codigo_interno_lineas_compra_area(text)',
       $t$    -- reparte en proporción. compras_de_la_factura trae también la OC que Contabilidad quitó
    -- después de la factura: como en codigo_interno_lineas_nota_credito, a esa también le toca.
$t$,
       $t$    -- reparte en proporción. A la OC que Contabilidad le quitó a la factura no le toca (20270130100000).
$t$),
      ('public.caja_su_documento_suma_al_costeo(text, uuid)',
       'select public.compras_de_la_factura(a) from public.pagos_adquisicion p',
       'select public.compras_que_cobra_la_factura(a) from public.pagos_adquisicion p')
    ) v(funcion, antes, ahora)
  loop
    v_def := replace(pg_get_functiondef(x.funcion::regprocedure), E'\r', '');
    continue when position(x.ahora in v_def) > 0;
    if (char_length(v_def) - char_length(replace(v_def, x.antes, ''))) / char_length(x.antes) <> 1 then
      raise exception 'La función % no es la que esta migración conoce: alguien la cambió. Compárala antes de aplicarla.', x.funcion;
    end if;
    execute replace(v_def, x.antes, x.ahora);
  end loop;
end $$;
