import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { getOrder, voidOrder } from '../lib/api/orders.js'
import {
  adjustmentLabel,
  dateTimeLabel,
  itemDiscount,
  itemDiscountLabel,
  itemTotal,
  money,
  paymentDetail,
  placeLabel,
  qty
} from '../lib/format.js'
import { btnPrimary, btnSecondary, inputClass, labelClass } from '../lib/ui.js'
import { printBill } from '../lib/print.js'

export default function SaleDetailModal({ orderId, onClose, onVoided }) {
  const [order, setOrder] = useState(null)
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    getOrder(orderId)
      .then(setOrder)
      .catch((err) => setErrorMsg(err.message))
  }, [orderId])

  // El motivo se pide en la misma ventana (no con prompt(): el programa de
  // escritorio no lo muestra y el botón parecía no andar).
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')

  async function handleVoid() {
    setBusy(true)
    setErrorMsg('')
    try {
      await voidOrder(orderId, reason)
      onVoided()
    } catch (err) {
      setErrorMsg(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`Venta #${orderId}`} onClose={onClose}>
      {!order ? (
        <p className="text-sm text-carbon/50">{errorMsg || 'Cargando...'}</p>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2 text-carbon/70">
            <span>{placeLabel(order)}</span>
            <span className="text-right">{dateTimeLabel(order.paid_at)}</span>
            <span>Pago: {paymentDetail(order)}</span>
            <span className="text-right">
              {order.status === 'cancelado' ? (
                <span className="font-medium text-estado-ocupada">Anulada</span>
              ) : (
                'Cobrada'
              )}
            </span>
          </div>

          <ul className="divide-y divide-carbon/5 rounded-md border border-carbon/10">
            {order.order_items.map((i) => (
              <li key={i.id} className="flex justify-between px-3 py-2">
                <span>
                  {qty(i.quantity)} × {i.product_name}
                  {i.note && <span className="block text-xs italic text-carbon/60">{i.note}</span>}
                  {itemDiscount(i) > 0 && (
                    <span className="block text-xs text-estado-libre">
                      {itemDiscountLabel(i)} (− {money(itemDiscount(i))})
                    </span>
                  )}
                </span>
                <span>{money(itemTotal(i))}</span>
              </li>
            ))}
            {adjustmentLabel(order) && (
              <li className="flex justify-between px-3 py-2 text-carbon/70">
                <span>
                  {adjustmentLabel(order)} (subtotal {money(order.subtotal)})
                </span>
                <span>
                  {Number(order.total) >= Number(order.subtotal) ? '+ ' : '− '}
                  {money(Math.abs(order.total - order.subtotal))}
                </span>
              </li>
            )}
            <li className="flex justify-between px-3 py-2 font-medium">
              <span>Total</span>
              <span>{money(order.total)}</span>
            </li>
          </ul>

          {order.notes && <p className="text-carbon/60">Notas: {order.notes}</p>}
          {errorMsg && <p className="text-estado-ocupada">{errorMsg}</p>}

          {order.status === 'pagado' && voiding && (
            <div className="space-y-2 rounded-md bg-crema p-3">
              <p className="font-medium">
                Vas a anular esta venta: se devuelve el stock y deja de contar en las ventas y los reportes.
              </p>
              <label className={labelClass}>Motivo (opcional)</label>
              <input
                autoFocus
                className={inputClass}
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !busy && handleVoid()}
              />
              <div className="flex gap-2">
                <button onClick={handleVoid} disabled={busy} className={`${btnPrimary} flex-1`}>
                  {busy ? 'Anulando...' : 'Sí, anular'}
                </button>
                <button onClick={() => setVoiding(false)} disabled={busy} className={btnSecondary}>
                  Volver
                </button>
              </div>
            </div>
          )}

          {order.status === 'pagado' && !voiding && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => printBill(order).catch((err) => setErrorMsg('No se pudo imprimir: ' + err.message))}
                className={btnSecondary}
              >
                Reimprimir ticket
              </button>
              <button onClick={() => setVoiding(true)} disabled={busy} className={`${btnSecondary} text-estado-ocupada`}>
                Anular venta
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
