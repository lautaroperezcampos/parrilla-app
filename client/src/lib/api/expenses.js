import { supabase } from '../supabaseClient'

// Gastos: una libreta aparte de las ventas y la caja. Cada gasto tiene
// el local (description), el total (amount), el día y si ya se pagó.

// paid: true = solo pagados, false = solo los que se deben, sin poner = todos.
export async function getExpenses({ from, to, categoryId, supplierId, paid } = {}) {
  let query = supabase
    .from('expenses')
    .select('*, categories(name), suppliers(name), cash_sessions(status)')
    .order('date', { ascending: false })
    .order('id', { ascending: false })
    .limit(1000)
  if (from) query = query.gte('date', from)
  if (to) query = query.lte('date', to)
  if (categoryId) query = query.eq('category_id', categoryId)
  if (supplierId) query = query.eq('supplier_id', supplierId)
  if (paid !== undefined) query = query.eq('paid', paid)
  const { data, error } = await query
  if (error) throw error
  return data
}

// Deudas de días anteriores que se pagaron ese día.
export async function getOldDebtsPaidOn(day) {
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('paid', true)
    .eq('paid_on', day)
    .lt('date', day)
    .order('date', { ascending: true })
  if (error) throw error
  return data
}

// Todos los que se deben, sin importar la fecha: el más viejo primero.
export async function getUnpaidExpenses() {
  const { data, error } = await supabase
    .from('expenses')
    .select('*, cash_sessions(status)')
    .eq('paid', false)
    .order('date', { ascending: true })
    .order('id', { ascending: true })
  if (error) throw error
  return data
}

function expensePayload(expense) {
  return {
    date: expense.date,
    description: expense.description.trim(),
    amount: expense.amount,
    paid: expense.paid,
    paid_on: expense.paid ? expense.paid_on || expense.date : null,
    notes: expense.notes?.trim() || null
  }
}

// Nunca sale de la caja: los gastos van por separado.
export async function createExpense(expense) {
  const { data, error } = await supabase
    .from('expenses')
    .insert({ ...expensePayload(expense), paid_from_cash: false })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateExpense(id, expense) {
  const { error } = await supabase.from('expenses').update(expensePayload(expense)).eq('id', id)
  if (error) throw error
}

export async function markExpensePaid(id, paidOn) {
  const { error } = await supabase.from('expenses').update({ paid: true, paid_on: paidOn }).eq('id', id)
  if (error) throw error
}

export async function deleteExpense(id) {
  const { error } = await supabase.from('expenses').delete().eq('id', id)
  if (error) throw error
}

export async function getSuppliers({ includeInactive = false } = {}) {
  let query = supabase.from('suppliers').select('*').order('name')
  if (!includeInactive) query = query.eq('active', true)
  const { data, error } = await query
  if (error) throw error
  return data
}

export async function saveSupplier(id, supplier) {
  const payload = {
    name: supplier.name.trim(),
    phone: supplier.phone || null,
    products_sold: supplier.products_sold || null,
    notes: supplier.notes || null
  }
  const { error } = id
    ? await supabase.from('suppliers').update(payload).eq('id', id)
    : await supabase.from('suppliers').insert(payload)
  if (error) throw error
}

export async function deactivateSupplier(id) {
  const { error } = await supabase.from('suppliers').update({ active: false }).eq('id', id)
  if (error) throw error
}

// Total comprado y última compra de cada proveedor.
export async function getSupplierTotals() {
  const { data, error } = await supabase
    .from('expenses')
    .select('supplier_id, amount, date')
    .not('supplier_id', 'is', null)
  if (error) throw error
  const totals = {}
  for (const e of data) {
    const t = (totals[e.supplier_id] ??= { total: 0, count: 0, last: null })
    t.total += Number(e.amount)
    t.count += 1
    if (!t.last || e.date > t.last) t.last = e.date
  }
  return totals
}
