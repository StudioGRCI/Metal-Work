-- Contabilidad ve los clientes (observaciones de Administración, entrega 2;
-- decisión de StudioGRCI del 2026-12-11: «Sí, darle ver clientes»).
--
-- Desde la entrega 2 Contabilidad ve la venta de cada OT y su OC del cliente,
-- pero no tenía `clientes.ver`: la OT y el reporte de órdenes le decían el
-- monto con el cliente «Reservado», y un monto sin saber de quién es no le
-- sirve para cuadrar la facturación. Con este permiso lee, en consulta, los
-- clientes, sus contactos y sus unidades (políticas `ver_clientes`,
-- `ver_contactos_cliente` y `ver_unidades`); no registra ni corrige ninguno,
-- que sigue con `clientes.crear` y `clientes.editar`.
--
-- Idempotente: volver a correrla deja lo mismo.

insert into public.roles_permisos (rol_id, permiso_codigo)
select r.id, 'clientes.ver' from public.roles r
 where r.codigo = 'CONTABILIDAD'
on conflict do nothing;
