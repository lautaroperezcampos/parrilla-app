-- ============================================================
-- 010: ANULAR VENTAS AUNQUE LA CAJA YA SE HAYA CERRADO
--
-- Antes solo se podía anular una venta mientras su caja siguiera
-- abierta. Ahora se puede anular cualquier venta cobrada, cuando sea.
--
-- Qué pasa al anular una venta de una caja ya cerrada:
-- - Deja de contar en las ventas, el Dashboard y los Reportes.
-- - El cierre guardado de esa caja (lo que debería haber, lo contado y la
--   diferencia) queda como se cerró: no se cambia lo que ya se contó.
--
-- Correr en Supabase: SQL Editor > New query > pegar todo > Run.
-- Se puede correr más de una vez sin problema.
-- ============================================================

create or replace function void_order(p_order_id bigint, p_reason text default null)
returns orders
language plpgsql as $$
declare
  v_order orders;
  v_before numeric;
  r record;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then
    raise exception 'La venta no existe';
  end if;
  if v_order.status <> 'pagado' then
    raise exception 'Solo se pueden anular ventas cobradas';
  end if;

  -- Devuelve el stock de lo que se había descontado (si se descontó algo).
  for r in
    select product_id, quantity from stock_movements
     where order_id = p_order_id and type = 'venta'
     order by product_id
  loop
    select stock into v_before from products where id = r.product_id for update;
    update products set stock = v_before + r.quantity where id = r.product_id;
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after, order_id, reason)
    values (r.product_id, 'ajuste', r.quantity, v_before, v_before + r.quantity, p_order_id,
            'Anulación de venta #' || p_order_id);
  end loop;

  update orders
     set status = 'cancelado',
         notes = concat_ws(' · ', notes, 'Anulada' || coalesce(': ' || nullif(trim(p_reason), ''), ''))
   where id = p_order_id
  returning * into v_order;
  return v_order;
end $$;

-- Solo usuarios logueados pueden usarla.
revoke execute on function void_order(bigint, text) from public, anon;
grant execute on function void_order(bigint, text) to authenticated;
