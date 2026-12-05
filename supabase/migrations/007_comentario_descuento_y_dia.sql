-- ============================================================
-- 007: COMENTARIO Y DESCUENTO EN CADA PRODUCTO, Y EL DÍA HASTA LAS 4
--
-- 1. Comentario en cada producto del pedido.
--    Ej: "Ensalada" con el comentario "rúcula, huevo y tomate".
--    Sale abajo del producto en la pantalla, en la comanda y en la cuenta.
-- 2. Descuento en un producto solo (Ej: los ravioles con 10% menos).
--    El cliente lo ve en la cuenta, abajo de ese producto.
-- 3. El día de trabajo termina a las 4 de la mañana: lo cobrado entre las
--    00:00 y las 04:00 cuenta para el día anterior en los reportes.
--
-- Correr en Supabase: SQL Editor > New query > pegar todo > Run.
-- Se puede correr más de una vez sin problema.
-- ============================================================

-- ------------------------------------------------------------
-- 1. COMENTARIO
-- ------------------------------------------------------------
alter table order_items add column if not exists note text;

-- El comentario con el que salió la última comanda: si después se cambia,
-- la próxima comanda lo vuelve a mandar como "CAMBIO".
alter table order_items add column if not exists sent_note text;

create or replace function mark_order_sent(p_order_id bigint) returns void
language plpgsql as $$
begin
  update order_items
     set sent_quantity = quantity,
         sent_note = note
   where order_id = p_order_id
     and (sent_quantity <> quantity or sent_note is distinct from note);
  update orders set status = 'en_preparacion'
   where id = p_order_id and status = 'abierto';
end $$;

-- ------------------------------------------------------------
-- 2. DESCUENTO POR PRODUCTO
-- ------------------------------------------------------------
-- discount_kind: 'porcentaje' o 'monto' (vacío = sin descuento).
-- discount_value: cuánto (10 = 10% o $10). Siempre positivo.
-- discount_amount: los pesos que se descuentan de ese renglón (lo calcula
-- la base sola; nunca más que lo que vale el renglón).
alter table order_items add column if not exists discount_kind text;
alter table order_items add column if not exists discount_value numeric not null default 0;

do $$ begin
  alter table order_items add constraint order_items_discount_valido check (
    (discount_kind is null and discount_value = 0)
    or (discount_kind = 'porcentaje' and discount_value > 0 and discount_value <= 100)
    or (discount_kind = 'monto' and discount_value > 0)
  );
exception when duplicate_object then null; end $$;

alter table order_items add column if not exists discount_amount numeric
  generated always as (
    case discount_kind
      when 'porcentaje' then round(quantity * unit_price * discount_value / 100)
      when 'monto' then least(discount_value, greatest(quantity * unit_price, 0))
      else 0
    end
  ) stored;

-- El subtotal ahora resta los descuentos de cada producto. Después se
-- aplica el descuento o recargo de toda la cuenta, como antes.
create or replace function compute_order_total(p_order_id bigint) returns void
language plpgsql as $$
declare
  v_subtotal numeric;
begin
  select coalesce(sum(quantity * unit_price - discount_amount), 0) into v_subtotal
    from order_items where order_id = p_order_id;

  update orders
     set subtotal = v_subtotal,
         total = greatest(0, round(v_subtotal + case adjustment_kind
                   when 'porcentaje' then v_subtotal * adjustment_value / 100
                   when 'monto' then adjustment_value
                   else 0
                 end))
   where id = p_order_id;
end $$;

-- ------------------------------------------------------------
-- 3. REPORTES: EL DÍA VA DE 4 A 4
-- ------------------------------------------------------------
create or replace function report_summary(p_from date, p_to date) returns json
language sql stable as $$
  with o as (
    select *,
           ((paid_at at time zone 'America/Argentina/Buenos_Aires') - interval '4 hours')::date as dia
      from orders
     where status = 'pagado'
       and ((paid_at at time zone 'America/Argentina/Buenos_Aires') - interval '4 hours')::date
           between p_from and p_to
  ),
  e as (
    select * from expenses where date between p_from and p_to
  )
  select json_build_object(
    'ventas_total', (select coalesce(sum(total), 0) from o),
    'ventas_cantidad', (select count(*) from o),
    'gastos_total', (select coalesce(sum(amount), 0) from e),
    'costo_mercaderia', (select coalesce(sum(oi.quantity * oi.unit_cost), 0)
                           from order_items oi join o on o.id = oi.order_id),
    'ventas_por_dia', coalesce((select json_agg(d order by d.dia) from (
        select dia, sum(total) as total, count(*) as cantidad
          from o group by 1) d), '[]'::json),
    'gastos_por_dia', coalesce((select json_agg(d order by d.dia) from (
        select date as dia, sum(amount) as total from e group by 1) d), '[]'::json),
    'por_metodo', coalesce((select json_agg(m order by m.total desc) from (
        select payment_method as metodo, sum(total) as total, count(*) as cantidad
          from o group by 1) m), '[]'::json),
    'top_productos', coalesce((select json_agg(t order by t.total desc) from (
        select oi.product_name as nombre, sum(oi.quantity) as cantidad,
               sum(oi.quantity * oi.unit_price - oi.discount_amount) as total
          from order_items oi join o on o.id = oi.order_id
         group by 1 order by 3 desc limit 10) t), '[]'::json),
    'gastos_por_categoria', coalesce((select json_agg(c order by c.total desc) from (
        select coalesce(cat.name, 'Sin categoría') as categoria, sum(e.amount) as total
          from e left join categories cat on cat.id = e.category_id
         group by 1) c), '[]'::json)
  )
$$;

-- ------------------------------------------------------------
-- Solo usuarios logueados pueden usar estas funciones.
-- ------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('mark_order_sent', 'compute_order_total', 'report_summary')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
