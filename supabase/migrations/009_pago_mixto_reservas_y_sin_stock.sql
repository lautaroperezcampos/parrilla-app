-- ============================================================
-- 009: PAGO CON EFECTIVO + TRANSFERENCIA, RESERVAS Y STOCK APAGADO
--
-- 1. Cobrar una cuenta parte en efectivo y parte por transferencia
--    (medio de pago "mixto"). Se guarda cuánto fue de cada uno, y en la
--    caja y los reportes cada parte suma en su medio de pago.
-- 2. Reservas de mesa: día, hora, nombre, cuántos son, teléfono, mesa y
--    una nota.
-- 3. El control de stock queda apagado: ningún producto descuenta stock
--    al vender. (Para volver a usarlo, se marca de nuevo en cada producto.)
--
-- Correr en Supabase: SQL Editor > New query > pegar todo > Run.
-- Se puede correr más de una vez sin problema.
-- ============================================================

-- ------------------------------------------------------------
-- 1. PAGO MIXTO
-- ------------------------------------------------------------
alter table orders add column if not exists cash_amount numeric;
alter table orders add column if not exists transfer_amount numeric;

alter table orders drop constraint if exists orders_payment_method_check;
alter table orders add constraint orders_payment_method_check
  check (payment_method in ('efectivo', 'transferencia', 'debito', 'credito', 'mixto', 'tarjeta', 'otro'));

-- Cobrar (igual que antes, ahora acepta 'mixto').
create or replace function pay_order(p_order_id bigint, p_payment_method text)
returns orders
language plpgsql as $$
declare
  v_order orders;
  v_session_id bigint;
  v_before numeric;
  r record;
begin
  if p_payment_method not in ('efectivo', 'transferencia', 'debito', 'credito', 'mixto') then
    raise exception 'Método de pago inválido';
  end if;

  select * into v_order from orders where id = p_order_id for update;
  if not found then
    raise exception 'El pedido no existe';
  end if;
  if v_order.status in ('pagado', 'cancelado') then
    raise exception 'Este pedido ya está cerrado';
  end if;
  if not exists (select 1 from order_items where order_id = p_order_id) then
    raise exception 'El pedido no tiene productos';
  end if;

  select id into v_session_id from cash_sessions where status = 'abierta';
  if v_session_id is null then
    raise exception 'La caja está cerrada. Abrí la caja para poder cobrar';
  end if;

  for r in
    select oi.product_id, sum(oi.quantity) as cantidad
      from order_items oi
      join products p on p.id = oi.product_id
     where oi.order_id = p_order_id and p.track_stock
     group by oi.product_id
     order by oi.product_id
  loop
    select stock into v_before from products where id = r.product_id for update;
    update products set stock = v_before - r.cantidad where id = r.product_id;
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after, order_id, reason)
    values (r.product_id, 'venta', r.cantidad, v_before, v_before - r.cantidad, p_order_id,
            'Venta #' || p_order_id);
  end loop;

  perform compute_order_total(p_order_id);

  update orders
     set status = 'pagado',
         paid_at = now(),
         payment_method = p_payment_method,
         cash_amount = null,
         transfer_amount = null,
         cash_session_id = v_session_id
   where id = p_order_id
  returning * into v_order;
  return v_order;
end $$;

-- Cobrar con los dos: p_cash_amount en efectivo y el resto por
-- transferencia. Si algo no cierra, no se cobra nada.
create or replace function pay_order_mixed(p_order_id bigint, p_cash_amount numeric)
returns orders
language plpgsql as $$
declare
  v_order orders;
begin
  v_order := pay_order(p_order_id, 'mixto');
  if p_cash_amount is null or p_cash_amount <= 0 or p_cash_amount >= v_order.total then
    raise exception 'El efectivo tiene que ser más de $0 y menos que el total ($%)', v_order.total;
  end if;
  update orders
     set cash_amount = p_cash_amount,
         transfer_amount = total - p_cash_amount
   where id = p_order_id
  returning * into v_order;
  return v_order;
end $$;

-- Cada venta partida en sus medios de pago: una venta mixta aparece una
-- vez como efectivo y otra como transferencia, cada una con su monto.
create or replace function order_payments(p_order orders)
returns table (metodo text, monto numeric)
language sql immutable as $$
  select 'efectivo', p_order.cash_amount where p_order.payment_method = 'mixto'
  union all
  select 'transferencia', p_order.transfer_amount where p_order.payment_method = 'mixto'
  union all
  select p_order.payment_method, p_order.total where p_order.payment_method <> 'mixto'
$$;

-- Resumen de la caja con los medios de pago partidos.
create or replace function cash_session_summary(p_session_id bigint) returns json
language sql stable as $$
  select json_build_object(
    'opening_amount', s.opening_amount,
    'ventas_total', coalesce((select sum(total) from orders
                               where cash_session_id = s.id and status = 'pagado'), 0),
    'ventas_cantidad', (select count(*) from orders
                         where cash_session_id = s.id and status = 'pagado'),
    'por_metodo', coalesce((select json_agg(m order by m.total desc) from (
                    select p.metodo, sum(p.monto) as total, count(*) as cantidad
                      from orders o, order_payments(o) p
                     where o.cash_session_id = s.id and o.status = 'pagado'
                     group by p.metodo) m), '[]'::json),
    'gastos_caja', coalesce((select sum(amount) from expenses
                              where cash_session_id = s.id and paid_from_cash), 0),
    'esperado', cash_expected(s.id)
  )
  from cash_sessions s
  where s.id = p_session_id
$$;

-- Reportes con los medios de pago partidos (el resto, igual que en la 007).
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
        select p.metodo, sum(p.monto) as total, count(*) as cantidad
          from orders oo, order_payments(oo) p
         where oo.id in (select id from o)
         group by 1) m), '[]'::json),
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
-- 2. RESERVAS DE MESA
-- ------------------------------------------------------------
create table if not exists reservations (
  id bigint generated always as identity primary key,
  date date not null,
  time time not null,
  name text not null,
  people integer,
  phone text,
  table_id bigint references tables(id) on delete set null,
  notes text,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'llego', 'cancelada')),
  created_at timestamptz not null default now()
);

create index if not exists reservations_date_idx on reservations (date, time);

alter table reservations enable row level security;
drop policy if exists "solo usuarios logueados" on reservations;
create policy "solo usuarios logueados" on reservations
  for all to authenticated using (true) with check (true);

-- Que se actualice sola en todas las pantallas.
do $$ begin
  begin alter publication supabase_realtime add table reservations;
  exception when others then null; end;
end $$;

-- ------------------------------------------------------------
-- 3. STOCK APAGADO
-- ------------------------------------------------------------
update products set track_stock = false where track_stock;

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
       and p.proname in ('pay_order', 'pay_order_mixed', 'order_payments',
                         'cash_session_summary', 'report_summary')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
