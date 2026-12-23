import { useCallback, useEffect, useRef, useState } from 'react'
import ExpenseFormModal from '../components/ExpenseFormModal.jsx'
import DateRangeFilter from '../components/DateRangeFilter.jsx'
import MoneyCard from '../components/MoneyCard.jsx'
import {
  createExpense,
  deleteExpense,
  getExpenses,
  getOldDebtsPaidOn,
  getUnpaidExpenses,
  markExpensePaid,
  updateExpense
} from '../lib/api/expenses.js'
import { getMoneyByDay, setDailyMoney } from '../lib/api/cash.js'
import { addDays, dateLabel, firstOfMonthISO, money, parseISODate, todayISO } from '../lib/format.js'
import { printExpenses } from '../lib/print.js'
import { btnPrimary, btnSmall, card, emptyBox } from '../lib/ui.js'

// Días desde el gasto hasta hoy.
export function daysSince(isoDate, today = todayISO()) {
  return Math.max(0, Math.round((parseISODate(today) - parseISODate(isoDate)) / 86400000))
}

export function daysLabel(days) {
  if (days === 0) return 'de hoy'
  return days === 1 ? 'hace 1 día' : `hace ${days} días`
}

// Más días sin pagar, más rojo.
function daysClass(days) {
  if (days >= 30) return 'bg-estado-ocupada text-white'
  if (days >= 15) return 'bg-estado-ocupada/15 text-estado-ocupada'
  if (days >= 7) return 'bg-estado-preparacion/25 text-carbon'
  return 'bg-carbon/5 text-carbon/70'
}

// Un gasto pagado desde una caja vieja ya cerrada no se puede tocar.
const isLocked = (e) => e.cash_sessions?.status === 'cerrada'

export default function Gastos() {
  const [range, setRange] = useState({ from: firstOfMonthISO(), to: todayISO() })
  const [unpaid, setUnpaid] = useState([])
  const [paid, setPaid] = useState([])
  const [day, setDay] = useState(todayISO()) // el día elegido en "La plata"
  const [moneyRows, setMoneyRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [moneyError, setMoneyError] = useState('')
  const [printMsg, setPrintMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null) // null=cerrado, {}=nuevo, {...}=editar

  const loadExpenses = useCallback(async () => {
    try {
      const [u, p] = await Promise.all([
        getUnpaidExpenses(),
        getExpenses({ from: range.from, to: range.to, paid: true })
      ])
      setUnpaid(u)
      setPaid(p)
      setErrorMsg('')
    } catch (err) {
      setErrorMsg('No se pudieron cargar los gastos: ' + err.message)
    } finally {
      setLoading(false)
    }
  }, [range])

  // La plata: el día elegido y los 6 anteriores.
  const moneyRequest = useRef(0) // si se cambia de día rápido, vale el último pedido
  const loadMoney = useCallback(async () => {
    const request = ++moneyRequest.current
    try {
      const rows = await getMoneyByDay(addDays(day, -6), day)
      if (request !== moneyRequest.current) return
      setMoneyRows(rows)
      setMoneyError('')
    } catch (err) {
      if (request === moneyRequest.current) setMoneyError('No se pudo cargar la plata: ' + err.message)
    }
  }, [day])

  const loadAll = () => Promise.all([loadExpenses(), loadMoney()])

  useEffect(() => {
    loadExpenses()
  }, [loadExpenses])

  useEffect(() => {
    loadMoney()
  }, [loadMoney])

  async function handleSaveMoney(date, field, value) {
    await setDailyMoney(date, field, value)
    await loadMoney()
  }

  async function act(action) {
    setErrorMsg('')
    setPrintMsg('')
    try {
      await action()
      await loadAll()
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

  async function handleSave(form) {
    if (editing?.id) await updateExpense(editing.id, form)
    else await createExpense(form)
    setEditing(null)
    await loadAll()
  }

  function handlePaid(e) {
    if (!confirm(`¿Marcar como pagado lo de ${e.description} (${money(e.amount)})?`)) return
    act(() => markExpensePaid(e.id, todayISO()))
  }

  function handleDelete(e) {
    if (!confirm(`¿Borrar el gasto de ${e.description} (${money(e.amount)})?`)) return
    act(() => deleteExpense(e.id))
  }

  async function handlePrint() {
    setBusy(true)
    setErrorMsg('')
    setPrintMsg('')
    try {
      const [ofDay, owed, paidOld, [dayMoney]] = await Promise.all([
        getExpenses({ from: day, to: day }),
        getUnpaidExpenses(),
        getOldDebtsPaidOn(day),
        getMoneyByDay(day, day)
      ])
      await printExpenses({ date: day, expenses: [...ofDay].reverse(), unpaid: owed, paidOld, day: dayMoney })
      setPrintMsg('Ticket de gastos enviado a la impresora')
    } catch (err) {
      setErrorMsg('No se pudo imprimir: ' + err.message)
    } finally {
      setBusy(false)
    }
  }

  const today = todayISO()
  const owedTotal = unpaid.reduce((sum, e) => sum + Number(e.amount), 0)
  const paidTotal = paid.reduce((sum, e) => sum + Number(e.amount), 0)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl text-carbon">Gastos</h2>
          <p className="mt-1 text-sm text-carbon/60">
            Lo que se gasta en cada local y la plata que va quedando día a día.
          </p>
        </div>
        <button onClick={() => setEditing({})} className={btnPrimary}>
          + Nuevo gasto
        </button>
      </div>

      <MoneyCard
        day={day}
        rows={moneyRows}
        onDay={setDay}
        onSave={handleSaveMoney}
        onPrint={handlePrint}
        printing={busy}
      />

      {moneyError && <p className="mt-4 text-sm text-estado-ocupada">{moneyError}</p>}
      {errorMsg && <p className="mt-4 text-sm text-estado-ocupada">{errorMsg}</p>}
      {printMsg && !errorMsg && <p className="mt-4 text-sm text-estado-libre">{printMsg}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-carbon/50">Cargando...</p>
      ) : (
        <>
          <section className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-lg">Sin pagar</h3>
              {unpaid.length > 0 && (
                <p className="text-sm">
                  <span className="text-carbon/60">Se debe en total: </span>
                  <strong className="text-estado-ocupada">{money(owedTotal)}</strong>
                </p>
              )}
            </div>
            {unpaid.length === 0 ? (
              <div className={`mt-2 ${emptyBox}`}>No se debe nada.</div>
            ) : (
              <ul className={`mt-2 ${card} divide-y divide-carbon/5`}>
                {unpaid.map((e) => {
                  const days = daysSince(e.date, today)
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-3 p-4">
                      <div
                        className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center rounded-md ${daysClass(days)}`}
                        title={`Sin pagar ${daysLabel(days)}`}
                      >
                        <span className="text-xl font-bold leading-none">{days}</span>
                        <span className="text-[11px]">{days === 1 ? 'día' : 'días'}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-carbon">{e.description}</p>
                        <p className="text-xs text-carbon/55">
                          Desde el {dateLabel(e.date)} · {daysLabel(days)}
                          {e.notes ? ` · ${e.notes}` : ''}
                        </p>
                      </div>
                      <p className="text-lg font-semibold">{money(e.amount)}</p>
                      {!isLocked(e) && (
                        <div className="flex gap-2">
                          <button onClick={() => handlePaid(e)} className={`${btnSmall} border-estado-libre text-estado-libre`}>
                            Pagado
                          </button>
                          <button onClick={() => setEditing(e)} className={btnSmall}>
                            Editar
                          </button>
                          <button onClick={() => handleDelete(e)} className={`${btnSmall} text-estado-ocupada`}>
                            Borrar
                          </button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <h3 className="text-lg">Pagados</h3>
            <div className="mt-2">
              <DateRangeFilter value={range} onChange={setRange} />
            </div>
            <p className="mt-3 text-sm">
              <span className="text-carbon/60">Total: </span>
              <strong>{money(paidTotal)}</strong> ({paid.length} {paid.length === 1 ? 'gasto' : 'gastos'})
            </p>
            {paid.length === 0 ? (
              <div className={`mt-2 ${emptyBox}`}>No hay gastos pagados en este período.</div>
            ) : (
              <div className={`mt-2 overflow-x-auto ${card}`}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-carbon/10 text-left text-xs text-carbon/50">
                      <th className="px-4 py-3">Día</th>
                      <th className="px-4 py-3">Local</th>
                      <th className="px-4 py-3">Notas</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {paid.map((e) => (
                      <tr key={e.id} className="border-b border-carbon/5 last:border-0">
                        <td className="px-4 py-3">{dateLabel(e.date)}</td>
                        <td className="px-4 py-3 font-medium">{e.description}</td>
                        <td className="px-4 py-3 text-carbon/60">
                          {e.notes ?? ''}
                          {e.paid_on && e.paid_on !== e.date && (
                            <span className="text-xs text-carbon/45">
                              {e.notes ? ' · ' : ''}pagado el {dateLabel(e.paid_on)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium">{money(e.amount)}</td>
                        <td className="px-4 py-3">
                          {isLocked(e) ? (
                            <span className="text-xs text-carbon/40" title="Se pagó desde una caja ya cerrada">
                              Caja cerrada
                            </span>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <button onClick={() => setEditing(e)} className={btnSmall}>
                                Editar
                              </button>
                              <button onClick={() => handleDelete(e)} className={`${btnSmall} text-estado-ocupada`}>
                                Borrar
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {editing !== null && (
        <ExpenseFormModal
          expense={editing.id ? editing : null}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
