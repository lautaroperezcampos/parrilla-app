import { DAY_START_HOUR, dayRangeToTimestamps, paymentLabel, paymentParts, workDayOf } from './format.js'

// Resumen de ventas para imprimir (por ejemplo, la semana).
//
// Turnos: antes de las 17 h es "Mediodía" y desde las 17 h "Noche". Lo
// cobrado de madrugada (antes de las 4) cuenta para la noche del día
// anterior, así una noche que termina pasada la medianoche no se parte.

const NIGHT_FROM_HOUR = 17

export function shiftOf(timestamp) {
  const hour = new Date(timestamp).getHours()
  const night = hour < DAY_START_HOUR || hour >= NIGHT_FROM_HOUR
  return { day: workDayOf(timestamp), shift: night ? 'Noche' : 'Mediodía' }
}

// Rango de horarios de los días [from, to]: de las 4 de la mañana del
// primer día a las 4 de la mañana del día siguiente al último.
export function shiftRange(fromISO, toISO) {
  return dayRangeToTimestamps(fromISO, toISO)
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

    for (const part of paymentParts(s)) {
      const m = methods.get(part.method) ?? { label: paymentLabel(part.method), count: 0, total: 0 }
      m.count += 1
      m.total += part.amount
      methods.set(part.method, m)
    }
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
