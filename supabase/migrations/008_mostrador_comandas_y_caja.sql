-- ============================================================
-- 008: MOSTRADOR, PRODUCTOS EN LAS DOS COMANDAS Y CIERRE DE CAJA
--
-- 1. Pedido de mostrador: a nombre de quién es (o algo para reconocerlo,
--    ej. "García" o "el de la moto roja") y a qué hora lo vienen a buscar.
--    Sale grande en la comanda.
-- 2. Un producto puede salir en la comanda de parrilla Y en la de cocina
--    (ej. matambre a la pizza). Se elige en Stock > Editar.
-- 3. El cierre de caja compara lo contado con TODO lo vendido (efectivo,
--    Mercado Pago, débito y crédito juntos), no solo con el efectivo.
--
-- Correr en Supabase: SQL Editor > New query > pegar todo > Run.
-- Se puede correr más de una vez sin problema.
-- ============================================================

alter table orders add column if not exists customer_name text;
alter table orders add column if not exists pickup_time time;

alter table products drop constraint if exists products_print_station_valida;
alter table products add constraint products_print_station_valida
  check (print_station in ('parrilla', 'cocina', 'ambas'));

-- ------------------------------------------------------------
-- 3. CIERRE DE CAJA CON TODO SUMADO
-- ------------------------------------------------------------
-- Al cerrar se cuenta TODO junto: el efectivo de la caja + lo que entró
-- por Mercado Pago / transferencia + débito + crédito. Entonces lo que
-- "debería haber" es: efectivo inicial + todas las ventas (cualquier medio
-- de pago) - los gastos pagados con la caja.
create or replace function cash_expected(p_session_id bigint) returns numeric
language sql stable as $$
  select s.opening_amount
       + coalesce((select sum(total) from orders
                    where cash_session_id = s.id and status = 'pagado'), 0)
       - coalesce((select sum(amount) from expenses
                    where cash_session_id = s.id and paid_from_cash), 0)
    from cash_sessions s
   where s.id = p_session_id
$$;

-- Los cierres que ya se hicieron se recalculan con la cuenta nueva (lo
-- contado no cambia; cambia lo que debería haber y la diferencia).
update cash_sessions
   set expected_amount = cash_expected(id),
       difference = counted_amount - cash_expected(id)
 where status = 'cerrada';

revoke execute on function cash_expected(bigint) from public, anon;
grant execute on function cash_expected(bigint) to authenticated;
