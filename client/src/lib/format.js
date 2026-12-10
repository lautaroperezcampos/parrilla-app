// Formatos y fechas usados en toda la app. Las fechas se manejan en la
// hora local del dispositivo (Argentina), no en UTC.

const moneyFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0
})

export function money(value) {
  return moneyFormatter.format(Number(value) || 0)
}

export function qty(value) {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(Number(value) || 0)
}

// "2026-10-29" de un objeto Date, en hora local.
export function toISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// El día de trabajo termina a las 4 de la mañana: lo que se cobra entre
// las 00:00 y las 04:00 cuenta para el día anterior (la noche no se parte).
// Tiene que coincidir con report_summary en Supabase (migración 007).
export const DAY_START_HOUR = 4

// Día de trabajo ("2026-12-04") al que pertenece un momento.
export function workDayOf(timestamp = new Date()) {
  const d = new Date(timestamp)
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1)
  return toISODate(d)
}

// "Hoy" para la app: a la 1 de la mañana sigue siendo el día anterior.
export function todayISO() {
  return workDayOf(new Date())
}

export function addDays(isoDate, days) {
  const d = parseISODate(isoDate)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function parseISODate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function firstOfMonthISO(date = parseISODate(todayISO())) {
  return toISODate(new Date(date.getFullYear(), date.getMonth(), 1))
}

// Rango de los días de trabajo [desde, hasta] en timestamps, para filtrar
// columnas de fecha y hora (paid_at...): desde las 4 de la mañana del
// primer día hasta las 4 de la mañana del día siguiente al último.
export function dayRangeToTimestamps(fromISO, toISO) {
  const start = parseISODate(fromISO)
  const end = parseISODate(addDays(toISO, 1))
  start.setHours(DAY_START_HOUR)
  end.setHours(DAY_START_HOUR)
  return { start: start.toISOString(), end: end.toISOString() }
}

export function dateLabel(isoDate) {
  return parseISODate(isoDate).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })
}

export function dateTimeLabel(timestamp) {
  if (!timestamp) return '—'
  return new Date(timestamp).toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function timeLabel(timestamp) {
  if (!timestamp) return '—'
  return new Date(timestamp).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
}

// "hace 25 min", "hace 1 h 10 min"
export function elapsedLabel(timestamp) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

// "Mesa 4" o "Mostrador". table_number queda guardado en el pedido aunque
// la mesa se haya borrado después.
export function placeLabel(order) {
  const number = order?.tables?.number ?? order?.table_number
  return number != null ? `Mesa ${number}` : 'Mostrador'
}

// Pedido de mostrador: hora de retiro "21:30" (o null).
export function pickupLabel(order) {
  return order?.pickup_time ? String(order.pickup_time).slice(0, 5) : null
}

// "Descuento 10%", "Recargo", o null si el pedido no tiene ajuste.
// El monto del ajuste es total - subtotal.
export function adjustmentLabel(order) {
  if (!order?.adjustment_kind || Number(order.adjustment_value) === 0) return null
  const value = Number(order.adjustment_value)
  const name = value < 0 ? 'Descuento' : 'Recargo'
  return order.adjustment_kind === 'porcentaje' ? `${name} ${qty(Math.abs(value))}%` : name
}

// Descuento de un producto solo (ej. los ravioles con 10% menos).
// Pesos que se descuentan del renglón: el mismo cálculo que hace la base
// (discount_amount, migración 007).
export function itemDiscount(item) {
  const gross = Number(item.quantity) * Number(item.unit_price)
  const value = Number(item.discount_value) || 0
  if (item.discount_kind === 'porcentaje') return Math.round((gross * value) / 100)
  if (item.discount_kind === 'monto') return Math.min(value, Math.max(gross, 0))
  return 0
}

// Lo que se cobra por el renglón, ya con su descuento.
export function itemTotal(item) {
  return Number(item.quantity) * Number(item.unit_price) - itemDiscount(item)
}

// "Descuento 10%" o "Descuento" (monto fijo); null si no tiene.
export function itemDiscountLabel(item) {
  if (!item?.discount_kind || !(Number(item.discount_value) > 0)) return null
  return item.discount_kind === 'porcentaje' ? `Descuento ${qty(item.discount_value)}%` : 'Descuento'
}

export const PAYMENT_METHODS = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'debito', label: 'Tarjeta de débito' },
  { value: 'credito', label: 'Tarjeta de crédito' }
]

// 'mixto': parte en efectivo y parte por transferencia (cash_amount y
// transfer_amount). 'tarjeta' y 'otro' solo aparecen en ventas y gastos viejos.
const OLD_PAYMENT_LABELS = { mixto: 'Efectivo + transferencia', tarjeta: 'Tarjeta', otro: 'Otro' }

export function paymentLabel(value) {
  return PAYMENT_METHODS.find((m) => m.value === value)?.label ?? OLD_PAYMENT_LABELS[value] ?? '—'
}

// Una venta partida en sus medios de pago: [{ method, amount }]. Una venta
// mixta da dos partes (efectivo y transferencia), cada una con su monto.
export function paymentParts(sale) {
  if (sale.payment_method === 'mixto') {
    return [
      { method: 'efectivo', amount: Number(sale.cash_amount) || 0 },
      { method: 'transferencia', amount: Number(sale.transfer_amount) || 0 }
    ]
  }
  return [{ method: sale.payment_method, amount: Number(sale.total) || 0 }]
}

// "Efectivo" o "Efectivo $ 20.000 + Transferencia $ 30.000".
export function paymentDetail(sale) {
  if (sale?.payment_method !== 'mixto') return paymentLabel(sale?.payment_method)
  return `Efectivo ${money(sale.cash_amount)} + Transferencia ${money(sale.transfer_amount)}`
}
