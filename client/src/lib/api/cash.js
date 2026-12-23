import { supabase } from '../supabaseClient'

// Reportes y la plata día por día. Los cálculos se hacen en la base (ver
// supabase/migrations/009 y 012).

export async function getReport(from, to) {
  const { data, error } = await supabase.rpc('report_summary', { p_from: from, p_to: to })
  if (error) throw error
  return data
}

// Una fila por día: con cuánto arranca (opening), lo ganado (earned), lo
// pagado (spent) y lo que queda (remaining). opening y remaining vienen
// vacíos si todavía no se puso con cuánta plata se empieza.
export async function getMoneyByDay(from, to) {
  const { data, error } = await supabase.rpc('money_by_day', { p_from: from, p_to: to })
  if (error) throw error
  const num = (v) => (v == null ? null : Number(v))
  return data.map((d) => ({
    ...d,
    opening: num(d.opening),
    earned: num(d.earned),
    earned_sales: num(d.earned_sales),
    spent: num(d.spent),
    remaining: num(d.remaining)
  }))
}

// field: 'opening' o 'earned'. value null = volver a la cuenta automática.
export async function setDailyMoney(day, field, value) {
  const { error } = await supabase.from('daily_money').upsert({ day, [field]: value }, { onConflict: 'day' })
  if (error) throw error
}
