-- ============================================================
-- 011: GASTOS PAGADOS Y SIN PAGAR
-- ============================================================
-- Gastos queda como una libreta aparte (local, total y si se pagó o
-- no). Ya no se mezcla con las ventas, la caja ni los reportes: eso lo
-- hace la app, acá solo se agregan dos datos a cada gasto.
--
--   paid     ¿ya se pagó?  (los gastos que ya había quedan como pagados)
--   paid_on  el día que se pagó
--
-- Se puede correr más de una vez sin problema.

alter table expenses add column if not exists paid boolean not null default true;
alter table expenses add column if not exists paid_on date;

update expenses set paid_on = date where paid and paid_on is null;

create index if not exists expenses_sin_pagar_idx on expenses (date) where not paid;
