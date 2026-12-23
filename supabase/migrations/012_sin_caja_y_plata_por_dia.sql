-- ============================================================
-- 012: SIN CAJA, Y LA PLATA DÍA POR DÍA
--
-- 1. Se puede cobrar sin abrir ninguna caja.
-- 2. La plata se encadena sola, un día con el otro:
--      lo que quedó ayer + lo que se ganó ayer = lo que hay hoy
--      lo que hay hoy - lo que se pagó hoy     = lo que queda hoy
--
-- No borra nada: las cajas viejas quedan guardadas en la base.
--
-- Correr en Supabase: SQL Editor > New query > pegar todo > Run.
-- Se puede correr más de una vez sin problema.
-- ============================================================

-- ------------------------------------------------------------
-- 1. COBRAR SIN CAJA (igual que en la 009, sin pedir caja abierta)
-- ------------------------------------------------------------
create or replace function pay_order(p_order_id bigint, p_payment_method text)
returns orders
language plpgsql as $$
declare
  v_order orders;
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
         cash_session_id = null
   where id = p_order_id
  returning * into v_order;
  return v_order;
end $$;

-- ------------------------------------------------------------
-- 2. LO QUE SE ANOTA A MANO DE CADA DÍA
-- ------------------------------------------------------------
-- opening: con cuánta plata se arranca ese día (para empezar la cuenta o
--          corregirla). Vacío = sale solo del día anterior.
-- earned:  lo que se ganó ese día. Vacío = lo cobrado en Ventas.
create table if not exists daily_money (
  day date primary key,
  opening numeric check (opening >= 0),
  earned numeric check (earned >= 0)
);

alter table daily_money enable row level security;
drop policy if exists "solo usuarios logueados" on daily_money;
create policy "solo usuarios logueados" on daily_money
  for all to authenticated using (true) with check (true);
revoke all on daily_money from anon;
grant select, insert, update, delete on daily_money to authenticated;

-- ------------------------------------------------------------
-- 3. LA CUENTA, DÍA POR DÍA
-- ------------------------------------------------------------
-- Arranca en el último día con plata puesta a mano y va sumando lo
-- ganado y restando lo pagado. Una deuda resta el día que se paga.
-- Los días van de 4 a 4 de la mañana, igual que en los reportes.
create or replace function money_by_day(p_from date, p_to date)
returns table (day date, opening numeric, opening_set boolean, earned numeric,
               earned_sales numeric, earned_set boolean, spent numeric, remaining numeric)
language sql stable as $$
  with inicio as (
    select coalesce((select max(m.day) from daily_money m
                      where m.opening is not null and m.day <= p_from), p_from) as d0
  ),
  dias as (
    select g::date as d from inicio, generate_series(d0::timestamp, p_to::timestamp, interval '1 day') g
  ),
  ventas as (
    select ((o.paid_at at time zone 'America/Argentina/Buenos_Aires') - interval '4 hours')::date as d,
           sum(o.total) as total
      from orders o
     where o.status = 'pagado'
       and ((o.paid_at at time zone 'America/Argentina/Buenos_Aires') - interval '4 hours')::date
           between (select d0 from inicio) and p_to
     group by 1
  ),
  pagos as (
    select coalesce(e.paid_on, e.date) as d, sum(e.amount) as total
      from expenses e
     where e.paid and coalesce(e.paid_on, e.date) between (select d0 from inicio) and p_to
     group by 1
  ),
  base as (
    select dias.d, m.opening as puesto, m.earned as ganado_a_mano,
           coalesce(v.total, 0) as vendido,
           coalesce(m.earned, v.total, 0) as ganado,
           coalesce(p.total, 0) as pagado,
           count(m.opening) over (order by dias.d) as tramo
      from dias
      left join daily_money m on m.day = dias.d
      left join ventas v on v.d = dias.d
      left join pagos p on p.d = dias.d
  ),
  cuenta as (
    select b.*,
           max(b.puesto) over (partition by b.tramo)
           + coalesce(sum(b.ganado - b.pagado) over (partition by b.tramo order by b.d
                        rows between unbounded preceding and 1 preceding), 0) as arranca
      from base b
  )
  select c.d, c.arranca, c.puesto is not null, c.ganado, c.vendido,
         c.ganado_a_mano is not null, c.pagado, c.arranca - c.pagado
    from cuenta c
   where c.d between p_from and p_to
   order by c.d
$$;

revoke execute on function money_by_day(date, date) from public, anon;
grant execute on function money_by_day(date, date) to authenticated;

-- ------------------------------------------------------------
-- 4. ARREGLO DE LOS GASTOS CARGADOS CON FECHA ANTERIOR
-- ------------------------------------------------------------
-- Hasta hoy, un gasto pagado que se cargaba al día siguiente quedaba
-- pagado el día de la carga. Pasa a contar en el día del gasto.
update expenses
   set paid_on = date
 where paid and paid_on > date and cash_session_id is null
   and created_at < timestamptz '2026-12-24 04:00-03'
   and paid_on = ((created_at at time zone 'America/Argentina/Buenos_Aires') - interval '4 hours')::date;
