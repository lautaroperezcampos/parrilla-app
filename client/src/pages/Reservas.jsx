import { useCallback, useEffect, useState } from 'react'
import Modal from '../components/Modal.jsx'
import { getTables } from '../lib/api/orders.js'
import {
  createReservation,
  deleteReservation,
  getReservations,
  getUpcomingReservations,
  setReservationStatus,
  subscribeToReservations,
  updateReservation
} from '../lib/api/reservations.js'
import { addDays, parseISODate, todayISO } from '../lib/format.js'
import { printReservations } from '../lib/print.js'
import { btnPrimary, btnSecondary, btnSmall, card, emptyBox, inputClass, labelClass } from '../lib/ui.js'

// "Hoy", "Mañana" o "Sáb 13/12"
export function reservationDayLabel(iso) {
  const today = todayISO()
  if (iso === today) return 'Hoy'
  if (iso === addDays(today, 1)) return 'Mañana'
  const d = parseISODate(iso)
  const w = d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${w.charAt(0).toUpperCase()}${w.slice(1, 3)} ${String(d.getDate()).padStart(2, '0')}/${String(
    d.getMonth() + 1
  ).padStart(2, '0')}`
}

export const hhmm = (time) => String(time ?? '').slice(0, 5)

const STATUS = {
  pendiente: { label: 'Por llegar', className: 'bg-estado-preparacion/15 text-carbon' },
  llego: { label: 'Llegó', className: 'bg-estado-libre/15 text-estado-libre' },
  cancelada: { label: 'Cancelada', className: 'bg-carbon/10 text-carbon/50 line-through' }
}

export default function Reservas() {
  const [date, setDate] = useState(todayISO())
  const [list, setList] = useState([])
  const [upcoming, setUpcoming] = useState([])
  const [tables, setTables] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [editing, setEditing] = useState(null) // null = cerrado, {} = nueva, {...} = editar

  const loadAll = useCallback(async () => {
    try {
      const [l, u, t] = await Promise.all([getReservations(date), getUpcomingReservations(date), getTables()])
      setList(l)
      setUpcoming(u)
      setTables(t)
      setErrorMsg('')
    } catch (err) {
      setErrorMsg('No se pudieron cargar las reservas: ' + err.message)
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    loadAll()
    return subscribeToReservations(() => loadAll())
  }, [loadAll])

  async function act(action) {
    setErrorMsg('')
    try {
      await action()
      await loadAll()
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

  function handleDelete(r) {
    if (!confirm(`¿Borrar la reserva de ${r.name} (${hhmm(r.time)})?`)) return
    act(() => deleteReservation(r.id))
  }

  async function handleSave(form) {
    if (editing?.id) await updateReservation(editing.id, form)
    else await createReservation(form)
    setEditing(null)
    if (form.date !== date) setDate(form.date)
    else await loadAll()
  }

  const active = list.filter((r) => r.status !== 'cancelada')
  const people = active.reduce((sum, r) => sum + (Number(r.people) || 0), 0)
  const today = todayISO()

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl text-carbon">Reservas</h2>
          <p className="mt-1 text-sm text-carbon/60">Las reservas de mesa, por día y hora.</p>
        </div>
        <button onClick={() => setEditing({})} className={btnPrimary}>
          + Nueva reserva
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {[
          ['Hoy', today],
          ['Mañana', addDays(today, 1)]
        ].map(([label, value]) => (
          <button
            key={label}
            onClick={() => setDate(value)}
            className={`rounded-full px-3 py-1.5 text-xs ${
              date === value ? 'bg-carbon text-crema' : 'bg-white text-carbon/70 ring-1 ring-carbon/10'
            }`}
          >
            {label}
          </button>
        ))}
        <button onClick={() => setDate(addDays(date, -1))} className={btnSmall} aria-label="Día anterior">
          ◀
        </button>
        <input
          type="date"
          className={`${inputClass} w-auto`}
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        <button onClick={() => setDate(addDays(date, 1))} className={btnSmall} aria-label="Día siguiente">
          ▶
        </button>
      </div>

      {errorMsg && <p className="mt-4 text-sm text-estado-ocupada">{errorMsg}</p>}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg">
          {reservationDayLabel(date)}
          <span className="ml-2 text-sm font-normal text-carbon/60">
            {active.length === 0
              ? 'sin reservas'
              : `${active.length} ${active.length === 1 ? 'reserva' : 'reservas'}${people ? ` · ${people} personas` : ''}`}
          </span>
        </h3>
        <button
          disabled={active.length === 0}
          onClick={() =>
            printReservations({ date, reservations: list }).catch((err) =>
              setErrorMsg('No se pudo imprimir: ' + err.message)
            )
          }
          className={btnSecondary}
        >
          Imprimir lista
        </button>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-carbon/50">Cargando...</p>
      ) : list.length === 0 ? (
        <div className={`mt-3 ${emptyBox}`}>No hay reservas para este día. Tocá "+ Nueva reserva" para anotar una.</div>
      ) : (
        <div className={`mt-3 divide-y divide-carbon/5 ${card}`}>
          {list.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
              <span className="font-display text-2xl tabular-nums">{hhmm(r.time)}</span>
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${r.status === 'cancelada' ? 'text-carbon/40 line-through' : ''}`}>
                  {r.name}
                  {r.people ? <span className="font-normal text-carbon/60"> · {r.people} personas</span> : null}
                  {r.tables?.number != null && (
                    <span className="ml-2 rounded bg-brasa/10 px-1.5 py-0.5 text-xs text-brasa">Mesa {r.tables.number}</span>
                  )}
                </p>
                <p className="text-xs text-carbon/60">
                  {r.phone && <span className="mr-3">Tel: {r.phone}</span>}
                  {r.notes && <span className="italic">{r.notes}</span>}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS[r.status]?.className ?? ''}`}>
                {STATUS[r.status]?.label ?? r.status}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {r.status === 'pendiente' && (
                  <button onClick={() => act(() => setReservationStatus(r.id, 'llego'))} className={btnSmall}>
                    Llegó
                  </button>
                )}
                {r.status === 'pendiente' ? (
                  <button onClick={() => act(() => setReservationStatus(r.id, 'cancelada'))} className={btnSmall}>
                    Cancelar
                  </button>
                ) : (
                  <button onClick={() => act(() => setReservationStatus(r.id, 'pendiente'))} className={btnSmall}>
                    Volver a "por llegar"
                  </button>
                )}
                <button onClick={() => setEditing(r)} className={btnSmall}>
                  Editar
                </button>
                <button onClick={() => handleDelete(r)} className={`${btnSmall} text-estado-ocupada`}>
                  Borrar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {upcoming.length > 0 && (
        <>
          <h3 className="mt-8 text-lg">Próximas reservas</h3>
          <div className={`mt-3 divide-y divide-carbon/5 ${card}`}>
            {upcoming.map((r) => (
              <button
                key={r.id}
                onClick={() => setDate(r.date)}
                className="flex w-full flex-wrap items-center gap-x-3 px-4 py-2.5 text-left text-sm hover:bg-crema/50"
              >
                <span className="w-24 font-medium">{reservationDayLabel(r.date)}</span>
                <span className="w-12 tabular-nums">{hhmm(r.time)}</span>
                <span className="flex-1">
                  {r.name}
                  {r.people ? <span className="text-carbon/60"> · {r.people} personas</span> : null}
                  {r.tables?.number != null && <span className="text-carbon/60"> · Mesa {r.tables.number}</span>}
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {editing && (
        <ReservationForm
          reservation={editing.id ? editing : null}
          defaultDate={date}
          tables={tables}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function ReservationForm({ reservation, defaultDate, tables, onSave, onClose }) {
  const [form, setForm] = useState({
    date: reservation?.date ?? defaultDate,
    time: hhmm(reservation?.time) || '21:00',
    name: reservation?.name ?? '',
    people: reservation?.people ?? '',
    phone: reservation?.phone ?? '',
    table_id: reservation?.table_id ?? '',
    notes: reservation?.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const update = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim()) return setErrorMsg('Poné a nombre de quién es la reserva')
    if (!form.date || !form.time) return setErrorMsg('Poné el día y la hora')
    setSaving(true)
    setErrorMsg('')
    try {
      await onSave(form)
    } catch (err) {
      setErrorMsg('No se pudo guardar: ' + err.message)
      setSaving(false)
    }
  }

  return (
    <Modal title={reservation ? 'Editar reserva' : 'Nueva reserva'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Día</label>
            <input type="date" className={inputClass} value={form.date} onChange={(e) => update('date', e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Hora</label>
            <input type="time" className={inputClass} value={form.time} onChange={(e) => update('time', e.target.value)} />
          </div>
        </div>
        <div>
          <label className={labelClass}>A nombre de</label>
          <input
            autoFocus
            className={inputClass}
            maxLength={80}
            placeholder="Ej: García"
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Cuántos son</label>
            <input
              type="number"
              min="1"
              inputMode="numeric"
              className={inputClass}
              value={form.people}
              onChange={(e) => update('people', e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Teléfono (opcional)</label>
            <input
              inputMode="tel"
              className={inputClass}
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className={labelClass}>Mesa (opcional)</label>
          <select className={inputClass} value={form.table_id} onChange={(e) => update('table_id', e.target.value)}>
            <option value="">Sin asignar</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                Mesa {t.number}
                {t.seats ? ` (${t.seats} lugares)` : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Nota (opcional)</label>
          <input
            className={inputClass}
            maxLength={200}
            placeholder="Ej: cumpleaños, silla para bebé"
            value={form.notes}
            onChange={(e) => update('notes', e.target.value)}
          />
        </div>
        {errorMsg && <p className="text-sm text-estado-ocupada">{errorMsg}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={saving} className={`${btnPrimary} flex-1`}>
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Volver
          </button>
        </div>
      </form>
    </Modal>
  )
}
