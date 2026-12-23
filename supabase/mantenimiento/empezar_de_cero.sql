-- EMPEZAR DE CERO: borra todo lo cargado de prueba.
--
-- Se borra (y NO se puede recuperar):
--   - todas las ventas y pedidos (también los abiertos) con sus productos
--   - todos los gastos
--   - todas las cajas (aperturas y cierres)
--   - todo el historial de movimientos de stock
-- y el stock de todos los productos vuelve a 0.
-- Los números de venta, caja y gasto vuelven a empezar desde 1.
--
-- Se mantiene: la carta (productos, precios y categorías), las mesas con su
-- lugar en el plano, y los proveedores.
--
-- Cómo correrlo: Supabase → SQL Editor → New query → pegar todo → Run.

begin;

truncate table stock_movements, order_items, orders, expenses, cash_sessions, daily_money restart identity;

update products set stock = 0;

commit;

-- Para revisar que quedó vacío (tiene que dar todo 0):
select
  (select count(*) from orders) as ventas,
  (select count(*) from expenses) as gastos,
  (select count(*) from cash_sessions) as cajas,
  (select count(*) from stock_movements) as movimientos_stock,
  (select count(*) from products where stock <> 0) as productos_con_stock;
