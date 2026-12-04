-- ============================================================
-- CARTA "DON BLAS" (diciembre 2026) Y 25 MESAS
-- Correr en Supabase: SQL Editor > New query > pegar todo > Run.
--
-- - Reemplaza la carta: borra los productos que había y carga estos.
--   (Si algún producto viejo ya tiene ventas, no se borra: queda
--   desactivado, así no aparece en la carta.)
-- - Los que no tienen precio en la carta van a $1, para corregirlos
--   después en Stock > Editar.
-- - Bebidas y vinos descuentan stock al vender; los platos no.
-- - Comandas: Parrilla sale en la comanda de parrilla; Entradas, Cocina
--   rápida y Postres en la de cocina; Bebidas y Vinos no salen.
-- - Mesas: deja de la 1 a la 25. Las que ya existían conservan su lugar
--   en el plano.
-- ============================================================

begin;

insert into categories (name, type)
select v.name, 'producto'
from (values ('Entradas'), ('Parrilla'), ('Cocina rápida'), ('Bebidas'), ('Vinos'), ('Postres')) as v(name)
where not exists (select 1 from categories c where c.name = v.name and c.type = 'producto');

-- Saca la carta vieja.
update products set active = false
 where id in (select product_id from order_items where product_id is not null)
    or id in (select product_id from stock_movements);
delete from products
 where id not in (select product_id from order_items where product_id is not null)
   and id not in (select product_id from stock_movements);

insert into products (name, category_id, unit, sale_price, track_stock, is_sellable, print_station)
select p.name,
       (select id from categories c where c.name = p.cat and c.type = 'producto' order by id limit 1),
       'unidad',
       p.price,
       p.cat in ('Bebidas', 'Vinos'),
       true,
       case when p.cat = 'Parrilla' then 'parrilla'
            when p.cat in ('Entradas', 'Cocina rápida', 'Postres') then 'cocina' end
from (values
  -- Entrada
  ('Picada (salame, queso, aceitunas, papas fritas)', 'Entradas', 6500),

  -- Parrilla
  ('Asado vacuno c/guarnición',          'Parrilla', 27000),
  ('Chorizo',                            'Parrilla',  4000),
  ('Morcilla',                           'Parrilla',  3000),
  ('Matambre de cerdo c/guarnición',     'Parrilla', 29000),
  ('Matambre de cerdo a la pizza',       'Parrilla', 33000),
  ('Pata muslo deshuesada c/guarnición', 'Parrilla', 16000),
  ('Pata muslo a la pizza',              'Parrilla', 22000),

  -- Cocina rápida
  ('Milanesa de carne c/guarnición',   'Cocina rápida', 19000),
  ('Milanesa de pollo c/guarnición',   'Cocina rápida', 17000),
  ('Milanesa napolitana c/guarnición', 'Cocina rápida', 23000),
  ('Canelones c/estofado',             'Cocina rápida', 20000),
  ('Tallarines c/estofado',            'Cocina rápida', 16000),
  ('Ravioles c/estofado',              'Cocina rápida', 19000),
  ('Sorrentinos',                      'Cocina rápida', 19000),
  ('Lasaña',                           'Cocina rápida', 22000),

  -- Vinos
  ('Vino Nampe',                'Vinos',  7000),
  ('Vino Chacabuco',            'Vinos',  8000),
  ('Vino Emilia',               'Vinos', 12000),
  ('Vino Alma Mora',            'Vinos', 10000),
  ('Vino Fond de Cave',         'Vinos', 15000),
  ('Vino Trumpeter',            'Vinos', 17000),
  ('Vino Cosecha Tardía',       'Vinos',     1),  -- sin precio en la carta
  ('Vino Don Valentín Lacrado', 'Vinos',  8000),
  ('Vino Portillo',             'Vinos', 10000),
  ('Vino Catena',               'Vinos', 25000),
  ('Vino Fabré',                'Vinos', 12000),
  ('Champagne',                 'Vinos', 20000),
  ('Champagne Chandon',         'Vinos', 40000),
  ('Sidra',                     'Vinos', 12000),

  -- Bebidas
  ('Cerveza lata',             'Bebidas',  3500),
  ('Cerveza Santa Fe 1 L',     'Bebidas',  6500),
  ('Cerveza Budweiser 1 L',    'Bebidas',  6500),
  ('Cerveza Heineken 1 L',     'Bebidas', 10000),
  ('Cerveza Miller',           'Bebidas',     1),  -- sin precio en la carta
  ('Cerveza Stella Artois',    'Bebidas',     1),  -- sin precio en la carta
  ('Cerveza Corona 710',       'Bebidas', 10000),
  ('Fernet c/cola',            'Bebidas',  7000),
  ('Gancia',                   'Bebidas',  5000),
  ('Gaseosa 500 cc',           'Bebidas',  3500),
  ('Gaseosa 1.500 cc',         'Bebidas',  6500),
  ('Agua mineral 500 cc',      'Bebidas',  3000),
  ('Agua mineral 1.500 cc',    'Bebidas',  6000),
  ('Agua saborizada 500 cc',   'Bebidas',  3000),
  ('Agua saborizada 1.500 cc', 'Bebidas',  6000),
  ('Limonada',                 'Bebidas',  6000),

  -- Postres
  ('Escocés / Almendrado / Casata',      'Postres',  6000),
  ('Flan casero',                        'Postres',  6000),
  ('Zapallo / Higos en almíbar',         'Postres', 10000),
  ('Vigilante',                          'Postres',  6000),
  ('Durazno c/dulce de leche',           'Postres',  6000),
  ('Bocha de helado',                    'Postres',  4500),
  ('Adicional (crema / dulce de leche)', 'Postres',  1000),
  ('Frutilla c/crema',                   'Postres',  9000),
  ('Ensalada de frutas',                 'Postres',     1),  -- sin precio en la carta
  ('Budín casero',                       'Postres',     1)   -- sin precio en la carta
) as p(name, cat, price);

-- Mesas de la 1 a la 25.
insert into tables (number)
select n from generate_series(1, 25) as n
where not exists (select 1 from tables t where t.number = n);
update tables set active = true where number between 1 and 25;

commit;

-- Para revisar: tiene que dar 56 productos y 25 mesas.
select
  (select count(*) from products where active) as productos,
  (select count(*) from tables where active and number between 1 and 25) as mesas;
