import { addDays, paymentLabel, toISODate } from './format.js'

// Resumen de ventas para imprimir (por ejemplo, la semana).
//
// Turnos: antes de las 17 h es "Mediodía" y desde las 17 h "Noche". Lo
// cobrado de madrugada (antes de las 6) cuenta para la noche del día
// anterior, así una noche que termina pasada la medianoche no se parte.

export const SHIFT_START_HOUR = 6
const NIGHT_FROM_HOUR = 17

export function shiftOf(timestamp) {
  const d = new Date(timestamp)
  const hour = d.getHours()
  if (hour < SHIFT_START_HOUR) {
    d.setDate(d.getDate() - 1)
    return { day: toISODate(d), shift: 'Noche' }
  }
  return { day: toISODate(d), shift: hour < NIGHT_FROM_HOUR ? 'Mediodía' : 'Noche' }
}

// Rango de horarios que corresponde a los días [from, to] contando
// turnos: desde las 6 del primer día hasta las 6 del día siguiente al
// último.
export function shiftRange(fromISO, toISO) {
  const [fy, fm, fd] = fromISO.split('-').map(Number)
  const [ty, tm, td] = addDays(toISO, 1).split('-').map(Number)
  return {
    start: new Date(fy, fm - 1, fd, SHIFT_START_HOUR).toISOString(),
    end: new Date(ty, tm - 1, td, SHIFT_START_HOUR).toISOString()
  }
}

// sales: ventas cobradas [{ paid_at, total, payment_method }]
export function summarizeSales(sales) {
  const paid = sales.filter((s) => s.status === undefined || s.status === 'pagado')
  const total = paid.reduce((sum, s) => sum + Number(s.total), 0)

  const shifts = new Map()
  const methods = new Map()
  for (const s of paid) {
    const { day, shift } = shiftOf(s.paid_at)
    const key = `${day}|${shift}`
    const row = shifts.get(key) ?? { day, shift, count: 0, total: 0 }
    row.count += 1
    row.total += Number(s.total)
    shifts.set(key, row)

    const m = methods.get(s.payment_method) ?? { label: paymentLabel(s.payment_method), count: 0, total: 0 }
    m.count += 1
    m.total += Number(s.total)
    methods.set(s.payment_method, m)
  }

  const order = { Mediodía: 0, Noche: 1 }
  return {
    count: paid.length,
    total,
    average: paid.length ? total / paid.length : 0,
    byShift: [...shifts.values()].sort((a, b) => a.day.localeCompare(b.day) || order[a.shift] - order[b.shift]),
    byMethod: [...methods.values()].sort((a, b) => b.total - a.total)
  }
}
