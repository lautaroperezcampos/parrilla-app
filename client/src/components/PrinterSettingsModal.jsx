import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { Ticket } from '../lib/escpos.js'
import { getPrinterSettings, listPrinters, savePrinterSettings, sendToPrinter } from '../lib/printers.js'
import { dateTimeLabel } from '../lib/format.js'
import { btnPrimary, btnSmall, inputClass, labelClass } from '../lib/ui.js'

const ROLES = [
  { key: 'cuenta', label: 'Cuentas (tickets para el cliente)' },
  { key: 'parrilla', label: 'Comandas de parrilla' },
  { key: 'cocina', label: 'Comandas de cocina' }
]

// Solo en la app de escritorio: qué impresora usa cada cosa. Se guarda en
// esta compu.
export default function PrinterSettingsModal({ onClose }) {
  const [printers, setPrinters] = useState([])
  const [settings, setSettings] = useState(getPrinterSettings())
  const [msg, setMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    listPrinters()
      .then(setPrinters)
      .catch((err) => setErrorMsg('No se pudieron leer las impresoras: ' + err.message))
  }, [])

  function handleChange(key, value) {
    const next = { ...settings, [key]: value }
    setSettings(next)
    savePrinterSettings(next)
    setMsg('Guardado')
  }

  async function handleTest(role) {
    setMsg('')
    setErrorMsg('')
    const t = new Ticket()
      .align('center')
      .size('big')
      .bold(true)
      .line('PRUEBA')
      .size('normal')
      .line(ROLES.find((r) => r.key === role).label)
      .bold(false)
      .line(dateTimeLabel(new Date()))
      .line('Si se lee bien y se cortó, está todo OK')
      .cut()
    try {
      await sendToPrinter(role, t)
      setMsg('Prueba enviada')
    } catch (err) {
      setErrorMsg('No se pudo imprimir: ' + err.message)
    }
  }

  const defaultName = printers.find((p) => p.isDefault)?.name

  return (
    <Modal title="Impresoras" onClose={onClose}>
      <p className="text-sm text-carbon/60">
        Elegí qué impresora usa cada cosa. Las comandas sin impresora propia salen por la de las cuentas.
      </p>
      <div className="mt-4 space-y-4">
        {ROLES.map((r) => (
          <div key={r.key}>
            <label className={labelClass}>{r.label}</label>
            <div className="flex gap-2">
              <select
                className={inputClass}
                value={settings[r.key] ?? ''}
                onChange={(e) => handleChange(r.key, e.target.value)}
              >
                <option value="">
                  {r.key === 'cuenta'
                    ? `Predeterminada de Windows${defaultName ? ` (${defaultName})` : ''}`
                    : 'La misma que las cuentas'}
                </option>
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button className={btnSmall} onClick={() => handleTest(r.key)}>
                Probar
              </button>
            </div>
          </div>
        ))}
      </div>
      {errorMsg && <p className="mt-3 text-sm text-estado-ocupada">{errorMsg}</p>}
      {msg && !errorMsg && <p className="mt-3 text-sm text-estado-libre">{msg}</p>}
      <button onClick={onClose} className={`${btnPrimary} mt-5 w-full`}>
        Listo
      </button>
    </Modal>
  )
}
