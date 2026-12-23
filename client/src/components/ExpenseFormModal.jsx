import { useState } from 'react'
import Modal from './Modal.jsx'
import { todayISO } from '../lib/format.js'
import { btnPrimary, inputClass, labelClass } from '../lib/ui.js'

// Si "expense" viene con datos, es edición. Si viene vacío, es un gasto nuevo.
// Un gasto es: el día, el local, el total y si ya se pagó o se debe.
export default function ExpenseFormModal({ expense, onSave, onClose }) {
  const editing = Boolean(expense?.id)
  const [form, setForm] = useState({
    date: expense?.date ?? todayISO(),
    description: expense?.description ?? '',
    amount: expense?.amount ?? '',
    paid: expense?.paid ?? true,
    paid_on: expense?.paid_on ?? null,
    notes: expense?.notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const amount = Number(form.amount)
    if (!form.description.trim()) return setErrorMsg('Poné el local')
    if (!(amount > 0)) return setErrorMsg('Poné el total')
    setSaving(true)
    setErrorMsg('')
    try {
      // Una deuda que se paga queda pagada hoy. Lo que se pagó en el momento
      // cuenta en el día del gasto, aunque se cargue después.
      const wasDebt = editing && (!expense.paid || expense.paid_on !== expense.date)
      const paid_on = !form.paid ? null : wasDebt ? (expense.paid ? form.paid_on : todayISO()) : form.date
      await onSave({ ...form, amount, paid_on })
    } catch (err) {
      setErrorMsg('No se pudo guardar: ' + err.message)
      setSaving(false)
    }
  }

  const choice = (active) =>
    `flex-1 rounded-md border px-3 py-2 text-sm font-medium ${
      active ? 'border-brasa bg-brasa text-white' : 'border-carbon/15 bg-white text-carbon hover:bg-crema'
    }`

  return (
    <Modal title={editing ? 'Editar gasto' : 'Nuevo gasto'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className={labelClass}>Local</label>
          <input
            className={inputClass}
            placeholder="Ej: Frigorífico Sur"
            autoFocus
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Total</label>
            <input
              type="number"
              step="0.01"
              inputMode="decimal"
              className={inputClass}
              value={form.amount}
              onChange={(e) => update('amount', e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Día del gasto</label>
            <input
              type="date"
              className={inputClass}
              value={form.date}
              onChange={(e) => update('date', e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>¿Ya se pagó?</label>
          <div className="mt-1 flex gap-2">
            <button type="button" className={choice(form.paid)} onClick={() => update('paid', true)}>
              Pagado
            </button>
            <button type="button" className={choice(!form.paid)} onClick={() => update('paid', false)}>
              Se debe
            </button>
          </div>
          {!form.paid && (
            <p className="mt-1 text-xs text-carbon/55">
              Queda arriba en "Sin pagar", contando los días desde el día del gasto.
            </p>
          )}
        </div>

        <div>
          <label className={labelClass}>Notas (opcional)</label>
          <input
            className={inputClass}
            placeholder="Ej: 20 kg de vacío"
            value={form.notes}
            onChange={(e) => update('notes', e.target.value)}
          />
        </div>

        {errorMsg && <p className="text-sm text-estado-ocupada">{errorMsg}</p>}

        <button type="submit" disabled={saving} className={`${btnPrimary} w-full`}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </form>
    </Modal>
  )
}
