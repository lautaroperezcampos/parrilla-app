import { useState } from 'react'
import { addDays, dateLabel, money, parseISODate, todayISO } from '../lib/format.js'
import { btnPrimary, btnSecondary, btnSmall, card, inputClass } from '../lib/ui.js'

// "350.000" o "350000,50" -> número; vacío -> null
export function parseMoney(text) {
  const clean = String(text ?? '').replace(/[^\d,]/g, '').replace(',', '.')
  if (clean === '') return null
  const n = Number(clean)
  return Number.isFinite(n) ? n : null
}

// Al revés: 1234.5 -> "1234,5", para corregir un monto ya cargado.
const moneyInput = (value) => (value == null ? '' : String(value).replace('.', ','))

function weekday(iso) {
  const w = parseISODate(iso).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${dateLabel(iso)}`
}

// Antes la plata del día se anotaba solo en esta compu: si quedó algo de
// ese día, se ofrece para arrancar la cuenta.
function oldLocalCash(day) {
  try {
    const v = localStorage.getItem(`gastos-plata-${day}`)
    return v ? Number(v) : null
  } catch {
    return null
  }
}

// La plata, día por día: lo que quedó ayer + lo que se ganó ayer es lo que
// hay hoy para comprar, y a eso se le resta lo que se paga hoy.
// rows: los últimos días hasta "day" (de getMoneyByDay).
export default function MoneyCard({ day, rows, onDay, onSave, onPrint, printing }) {
  const [form, setForm] = useState(null) // null o { day, field, text, title }
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const today = todayISO()
  const isToday = day === today
  const current = rows.find((r) => r.day === day)
  const before = rows.find((r) => r.day === addDays(day, -1))
  const started = current?.opening != null
  const chained = started && !current.opening_set && before?.remaining != null
  const local = started ? null : oldLocalCash(day)

  function go(next) {
    setForm(null)
    setErrorMsg('')
    onDay(next)
  }

  function open(row, field, title, value) {
    setErrorMsg('')
    setForm({ day: row, field, title, text: moneyInput(value) })
  }

  async function save(value) {
    setSaving(true)
    setErrorMsg('')
    try {
      await onSave(form.day, form.field, value)
      setForm(null)
    } catch (err) {
      setErrorMsg('No se pudo guardar: ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  function submit(e) {
    e.preventDefault()
    const value = parseMoney(form.text)
    if (value == null) return setErrorMsg('Escribí un monto')
    save(value)
  }

  const isManual = form && rows.find((r) => r.day === form.day)?.[`${form.field}_set`]

  return (
    <div className={`mt-4 ${card} p-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1 text-lg">La plata</h3>
        <button onClick={() => go(addDays(day, -1))} className={btnSecondary} aria-label="Día anterior">
          ←
        </button>
        <input
          type="date"
          aria-label="Día"
          className={`${inputClass} !w-auto`}
          max={today}
          value={day}
          onChange={(e) => go(e.target.value && e.target.value <= today ? e.target.value : today)}
        />
        <button onClick={() => go(addDays(day, 1))} disabled={isToday} className={btnSecondary} aria-label="Día siguiente">
          →
        </button>
        {!isToday && (
          <button onClick={() => go(today)} className={btnSmall}>
            Hoy
          </button>
        )}
        <button onClick={onPrint} disabled={printing} className={`${btnSecondary} ml-auto`}>
          {printing ? 'Imprimiendo...' : 'Imprimir ticket del día'}
        </button>
      </div>

      {form && (
        <form onSubmit={submit} className="mt-3 rounded-md bg-brasa/10 p-3">
          <label className="text-sm font-medium">
            {form.title}
            <input
              autoFocus
              inputMode="decimal"
              placeholder="Ej: 350000"
              className={`${inputClass} mt-1 max-w-xs`}
              value={form.text}
              onChange={(e) => setForm({ ...form, text: e.target.value })}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
            {isManual && (
              <button type="button" disabled={saving} onClick={() => save(null)} className={btnSecondary}>
                {form.field === 'earned' ? 'Usar lo de Ventas' : 'Sacar este monto'}
              </button>
            )}
            <button type="button" onClick={() => setForm(null)} className={btnSecondary}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {errorMsg && <p className="mt-2 text-sm text-estado-ocupada">{errorMsg}</p>}

      {!current ? null : !started ? (
        <div className="mt-3 rounded-md bg-crema/60 p-4">
          <p className="text-sm">
            Para empezar la cuenta, poné con cuánta plata arrancaron el {weekday(day)}. Se pone una sola vez:
            después cada día sale solo del anterior.
          </p>
          {local != null && (
            <p className="mt-1 text-sm text-carbon/70">En esta compu habías anotado {money(local)} para ese día.</p>
          )}
          <button
            onClick={() => open(day, 'opening', `Plata con la que arrancaron el ${weekday(day)}`, local)}
            className={`${btnPrimary} mt-3`}
          >
            Poner plata
          </button>
        </div>
      ) : (
        <>
          <dl className="mt-4 space-y-2 text-sm">
            {chained ? (
              <>
                <Line label={`Quedó del ${weekday(before.day)}`} value={money(before.remaining)} />
                <Line
                  label={`Se ganó el ${weekday(before.day)}`}
                  hint={before.earned_set ? 'puesto a mano' : 'según Ventas'}
                  value={`+ ${money(before.earned)}`}
                  onChange={() =>
                    open(before.day, 'earned', `Lo que se ganó el ${weekday(before.day)}`, before.earned)
                  }
                />
              </>
            ) : null}
            <Line
              label={isToday ? 'Tenemos hoy para comprar' : 'Había para comprar'}
              hint={current.opening_set ? 'puesto a mano' : ''}
              value={money(current.opening)}
              onChange={() => open(day, 'opening', `Plata con la que arrancaron el ${weekday(day)}`, current.opening)}
              strong
              line={chained}
            />
            <Line label={isToday ? 'Pagado hoy en gastos' : 'Pagado ese día en gastos'} value={`− ${money(current.spent)}`} />
          </dl>
          <div
            className={`mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-md p-3 ${
              current.remaining < 0 ? 'bg-estado-ocupada/10 text-estado-ocupada' : 'bg-estado-libre/10 text-estado-libre'
            }`}
          >
            <span className="font-medium">{isToday ? 'Nos queda hoy' : 'Quedó ese día'}</span>
            <span className="text-2xl font-bold">{money(current.remaining)}</span>
          </div>
          <dl className="mt-3 space-y-2 text-sm">
            <Line
              label={isToday ? 'Se va ganando hoy' : 'Se ganó ese día'}
              hint={current.earned_set ? 'puesto a mano' : 'según Ventas'}
              value={`+ ${money(current.earned)}`}
              onChange={() => open(day, 'earned', `Lo que se ganó el ${weekday(day)}`, current.earned)}
            />
            <Line
              label={isToday ? 'Para comprar mañana (por ahora)' : 'Pasó al día siguiente'}
              value={money(current.remaining + current.earned)}
              strong
              line
            />
          </dl>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-xs text-carbon/50">
                  <th className="py-2 pr-3 text-left">Día</th>
                  <th className="px-3 py-2">Había</th>
                  <th className="px-3 py-2">Pagado</th>
                  <th className="px-3 py-2">Quedó</th>
                  <th className="py-2 pl-3">Ganado</th>
                </tr>
              </thead>
              <tbody>
                {[...rows]
                  .reverse()
                  .filter((r) => r.opening != null)
                  .map((r) => (
                    <tr key={r.day} className={`border-t border-carbon/5 text-right ${r.day === day ? 'font-semibold' : ''}`}>
                      <td className="whitespace-nowrap py-2 pr-3 text-left">
                        <button onClick={() => go(r.day)} className="hover:underline">
                          {weekday(r.day)}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{money(r.opening)}</td>
                      <td className="whitespace-nowrap px-3 py-2">− {money(r.spent)}</td>
                      <td className="whitespace-nowrap px-3 py-2">{money(r.remaining)}</td>
                      <td className="whitespace-nowrap py-2 pl-3">+ {money(r.earned)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

function Line({ label, hint, value, onChange, strong, line }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-2 ${line ? 'border-t border-carbon/10 pt-2' : ''}`}>
      <dt className={strong ? 'font-semibold' : 'text-carbon/70'}>
        {label}
        {hint && <span className="ml-1 text-xs font-normal text-carbon/45">({hint})</span>}
      </dt>
      {onChange && (
        <button onClick={onChange} className={btnSmall}>
          Cambiar
        </button>
      )}
      <dd className={`ml-auto whitespace-nowrap ${strong ? 'text-lg font-semibold' : 'font-medium'}`}>{value}</dd>
    </div>
  )
}
