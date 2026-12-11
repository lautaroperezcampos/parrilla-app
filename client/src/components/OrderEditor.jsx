import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import SearchInput from './SearchInput.jsx'
import {
  addOrderItem,
  cancelOrder,
  discardEmptyOrder,
  getOrder,
  markOrderSent,
  payOrder,
  payOrderMixed,
  removeOrderItem,
  setOrderAdjustment,
  setOrderItemDiscount,
  setOrderItemNote,
  setOrderNotes,
  setOrderPickup,
  setOrderStatus,
  updateOrderItemQuantity
} from '../lib/api/orders.js'
import { getProducts } from '../lib/api/products.js'
import { adjustmentLabel, itemDiscount, itemDiscountLabel, itemTotal, money, qty, PAYMENT_METHODS } from '../lib/format.js'
import { goesTo, groupItems, printBill, printComanda, stationName, stationOf, STATIONS } from '../lib/print.js'
import { printsDirectly } from '../lib/printers.js'
import { btnPrimary, btnSecondary, btnSmall, inputClass } from '../lib/ui.js'

const STATUS_STEPS = [
  { value: 'abierto', label: 'Tomando pedido' },
  { value: 'en_preparacion', label: 'En preparación' },
  { value: 'listo', label: 'Listo' },
  { value: 'pagando', label: 'Pidió la cuenta' }
]

function pendingOf(item) {
  return Number(item.quantity) - Number(item.sent_quantity ?? 0)
}

// Ya se mandó a la comanda, pero después le cambiaron el comentario.
function noteChanged(item) {
  return pendingOf(item) === 0 && Number(item.sent_quantity) > 0 && (item.note ?? '') !== (item.sent_note ?? '')
}

// Pantalla para cargar productos a un pedido (de mesa o de mostrador),
// cambiar su estado y cobrarlo.
export default function OrderEditor({ orderId, onClose }) {
  const [order, setOrder] = useState(null)
  const [products, setProducts] = useState([])
  const [search, setSearch] = useState('')
  const searchRef = useRef(null)

  // Teclado, para cargar rápido:
  // - Control (tocado solo, sin otra tecla) o Esc borran lo escrito en el
  //   buscador. Esc ya no cierra el pedido, así no se sale sin querer.
  // - Si no estás escribiendo en otro campo, cualquier letra o número va
  //   directo al buscador.
  useEffect(() => {
    let ctrlAlone = false

    function clearSearch() {
      setSearch('')
      searchRef.current?.focus()
    }

    function typingElsewhere() {
      const active = document.activeElement
      return active && active !== searchRef.current && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
    }

    function onKeyDown(e) {
      const input = searchRef.current
      if (!input) return
      ctrlAlone = e.key === 'Control' && !e.repeat
      if (e.key === 'Escape' && !typingElsewhere()) {
        e.preventDefault()
        clearSearch()
        return
      }
      if (
        !typingElsewhere() &&
        document.activeElement !== input &&
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        input.focus()
      }
    }

    function onKeyUp(e) {
      if (e.key === 'Control' && ctrlAlone && !typingElsewhere()) clearSearch()
      ctrlAlone = false
    }

    function onMouseDown() {
      ctrlAlone = false
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('mousedown', onMouseDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('mousedown', onMouseDown, true)
    }
  }, [])
  const [category, setCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [paying, setPaying] = useState(false)
  const [adjusting, setAdjusting] = useState(false)

  async function reload() {
    setOrder(await getOrder(orderId))
  }

  useEffect(() => {
    Promise.all([getOrder(orderId), getProducts()])
      .then(([o, p]) => {
        setOrder(o)
        setProducts(p.filter((prod) => prod.is_sellable))
      })
      .catch((err) => setErrorMsg('No se pudo cargar el pedido: ' + err.message))
  }, [orderId])

  // Ejecuta una acción, muestra el error si falla y recarga el pedido.
  async function run(action) {
    setBusy(true)
    setErrorMsg('')
    try {
      await action()
      await reload()
      return true
    } catch (err) {
      setErrorMsg(err.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleClose() {
    // Si se abrió la mesa pero no se cargó nada, no dejamos un pedido vacío.
    try {
      await discardEmptyOrder(orderId)
    } catch {
      // Si falla no pasa nada: queda como pedido vacío y se puede cancelar.
    }
    onClose()
  }

  function handleAdd(product) {
    // Si ya está en el pedido sin comentario ni descuento, se suma uno. Si
    // tiene comentario o descuento, va en otro renglón (puede ser distinto).
    const existing = order.order_items.find((i) => i.product_id === product.id && !i.note && !i.discount_kind)
    run(() =>
      existing
        ? updateOrderItemQuantity(existing.id, Number(existing.quantity) + 1)
        : addOrderItem(orderId, product)
    )
  }

  function handleQuantity(item, newQuantity) {
    if (!(newQuantity > 0)) {
      if (stationOf(item) && Number(item.sent_quantity) > 0) {
        const ok = confirm(
          `"${item.product_name}" ya se mandó a ${stationName(stationOf(item))}. ¿Sacarlo igual? Avisá para que no lo preparen.`
        )
        if (!ok) return
      }
      return run(() => removeOrderItem(item.id))
    }
    return run(() => updateOrderItemQuantity(item.id, newQuantity))
  }

  // Imprime una comanda por estación con lo nuevo desde la última vez.
  async function handleSendComanda() {
    const comandas = Object.keys(STATIONS)
      .map((station) => ({
        station,
        lines: order.order_items
          .filter((i) => goesTo(i, station) && (pendingOf(i) !== 0 || noteChanged(i)))
          .map((i) =>
            pendingOf(i) !== 0
              ? { name: i.product_name, quantity: pendingOf(i), note: i.note }
              : { name: i.product_name, quantity: Number(i.quantity), note: i.note, changed: true }
          )
      }))
      .filter((c) => c.lines.length > 0)

    if (comandas.length === 0) {
      setErrorMsg('No hay nada nuevo para mandar a la parrilla ni a la cocina.')
      return
    }
    setErrorMsg('')

    // App de escritorio: si la impresora recibió todo, queda como enviado.
    if (printsDirectly()) {
      try {
        for (const c of comandas) await printComanda({ ...c, order })
      } catch (err) {
        setErrorMsg('No se pudo imprimir la comanda: ' + err.message)
        return
      }
      return run(() => markOrderSent(orderId))
    }

    for (const c of comandas) printComanda({ ...c, order })
    if (confirm('¿Salieron bien las comandas?\n\nAceptar: quedan como enviadas.\nCancelar: se pueden volver a imprimir.')) {
      run(() => markOrderSent(orderId))
    }
  }

  function handlePrintBill() {
    setErrorMsg('')
    printBill(order).catch((err) => setErrorMsg('No se pudo imprimir la cuenta: ' + err.message))
  }

  async function handlePay(method) {
    setBusy(true)
    setErrorMsg('')
    try {
      await payOrder(orderId, method)
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
      setBusy(false)
    }
  }

  async function handlePayMixed(cashAmount) {
    setBusy(true)
    setErrorMsg('')
    try {
      await payOrderMixed(orderId, cashAmount)
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
      setBusy(false)
    }
  }

  async function handleCancel() {
    if (!confirm('¿Cancelar este pedido? No se cobra y la mesa queda libre.')) return
    setBusy(true)
    try {
      await cancelOrder(orderId)
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
      setBusy(false)
    }
  }

  const categories = useMemo(() => {
    const names = new Set(products.map((p) => p.categories?.name).filter(Boolean))
    return [...names].sort()
  }, [products])

  const visibleProducts = products.filter(
    (p) =>
      (!category || p.categories?.name === category) &&
      p.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  const title = !order
    ? 'Pedido'
    : order.table_id
      ? `Mesa ${order.tables?.number}`
      : `Mostrador · pedido #${order.id}${order.customer_name ? ` · ${order.customer_name}` : ''}`

  const closed = order && ['pagado', 'cancelado'].includes(order.status)

  return (
    <Modal title={title} onClose={handleClose} size="full" closeOnEscape={false}>
      {!order ? (
        <p className="text-sm text-carbon/50">{errorMsg || 'Cargando...'}</p>
      ) : closed ? (
        <p className="text-sm text-carbon/60">Este pedido ya está cerrado.</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-[1fr_420px] xl:grid-cols-[1fr_480px]">
          {/* Productos para agregar */}
          <div>
            <SearchInput value={search} onChange={setSearch} inputRef={searchRef} placeholder="Buscar producto... (Control borra)" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {['', ...categories].map((c) => (
                <button
                  key={c || 'todas'}
                  onClick={() => setCategory(c)}
                  className={`rounded-full px-3 py-1 text-xs ${
                    category === c ? 'bg-carbon text-crema' : 'bg-carbon/5 text-carbon/70'
                  }`}
                >
                  {c || 'Todas'}
                </button>
              ))}
            </div>
            {products.length === 0 ? (
              <p className="mt-4 text-sm text-carbon/50">
                No hay productos para vender. Cargalos en Stock (marcá "Se vende en la carta").
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {visibleProducts.map((p) => (
                  <button
                    key={p.id}
                    disabled={busy}
                    onClick={() => handleAdd(p)}
                    className="rounded-md border border-carbon/10 bg-crema/40 p-3 text-left hover:border-brasa disabled:opacity-60"
                  >
                    <span className="block text-sm font-medium leading-tight">{p.name}</span>
                    <span className="mt-1 block text-xs text-carbon/60">{money(p.sale_price)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Detalle del pedido */}
          <div className="flex flex-col gap-4">
            {!order.table_id && (
              <PickupFields
                key={order.id}
                order={order}
                onSave={(fields) => run(() => setOrderPickup(orderId, fields))}
              />
            )}
            <div className="flex flex-wrap gap-1.5">
              {STATUS_STEPS.map((s) => (
                <button
                  key={s.value}
                  disabled={busy}
                  onClick={() => run(() => setOrderStatus(orderId, s.value))}
                  className={`rounded-full px-3 py-1 text-xs ${
                    order.status === s.value ? 'bg-brasa text-white' : 'bg-carbon/5 text-carbon/70'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="rounded-md border border-carbon/10">
              {order.order_items.length === 0 ? (
                <p className="p-4 text-sm text-carbon/50">Tocá un producto para agregarlo.</p>
              ) : (
                groupItems(order.order_items).map((group) => (
                <div key={group.label}>
                <p className="bg-carbon/5 px-3 py-1 text-xs font-medium text-carbon/60">
                  {group.label}
                  {!group.station && <span className="font-normal"> · no sale en comanda</span>}
                </p>
                <ul className="divide-y divide-carbon/5">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium leading-snug">{item.product_name}</p>
                        <p className="text-xs text-carbon/50">
                          {qty(item.quantity)} × {money(item.unit_price)}
                          {group.station && pendingOf(item) > 0 && (
                            <span className="ml-1.5 font-medium text-brasa">· sin enviar {qty(pendingOf(item))}</span>
                          )}
                          {group.station && pendingOf(item) < 0 && (
                            <span className="ml-1.5 font-medium text-estado-ocupada">· anular {qty(-pendingOf(item))}</span>
                          )}
                          {group.station && noteChanged(item) && (
                            <span className="ml-1.5 font-medium text-brasa">· comentario sin enviar</span>
                          )}
                        </p>
                        <div className="flex flex-wrap items-start gap-x-3">
                          <ItemNote
                            key={item.note ?? ''}
                            note={item.note ?? ''}
                            disabled={busy}
                            onSave={(note) => run(() => setOrderItemNote(item.id, note))}
                          />
                          <ItemDiscount
                            item={item}
                            disabled={busy}
                            onApply={(kind, value) => run(() => setOrderItemDiscount(item.id, kind, value))}
                          />
                        </div>
                      </div>
                      <button
                        disabled={busy}
                        className={btnSmall}
                        onClick={() => handleQuantity(item, Number(item.quantity) - 1)}
                        aria-label="Restar uno"
                      >
                        −
                      </button>
                      <QuantityInput
                        value={item.quantity}
                        disabled={busy}
                        onCommit={(v) => handleQuantity(item, v)}
                      />
                      <button
                        disabled={busy}
                        className={btnSmall}
                        onClick={() => handleQuantity(item, Number(item.quantity) + 1)}
                        aria-label="Sumar uno"
                      >
                        +
                      </button>
                      <span className="w-20 text-right font-medium">
                        {itemDiscount(item) > 0 && (
                          <span className="block text-xs font-normal text-carbon/40 line-through">
                            {money(item.quantity * item.unit_price)}
                          </span>
                        )}
                        {money(itemTotal(item))}
                      </span>
                    </li>
                  ))}
                </ul>
                </div>
                ))
              )}
              <div className="space-y-1 border-t border-carbon/10 px-3 py-3">
                {adjustmentLabel(order) && (
                  <>
                    <div className="flex justify-between text-sm text-carbon/60">
                      <span>Subtotal</span>
                      <span>{money(order.subtotal)}</span>
                    </div>
                    <div
                      className={`flex justify-between text-sm ${
                        Number(order.adjustment_value) < 0 ? 'text-estado-libre' : 'text-brasa'
                      }`}
                    >
                      <span>{adjustmentLabel(order)}</span>
                      <span>
                        {Number(order.total) >= Number(order.subtotal) ? '+ ' : '− '}
                        {money(Math.abs(order.total - order.subtotal))}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-carbon/60">Total</span>
                  <span className="font-display text-xl">{money(order.total)}</span>
                </div>
              </div>
            </div>

            {adjusting ? (
              <AdjustmentPanel
                order={order}
                busy={busy}
                onApply={(kind, value) =>
                  run(() => setOrderAdjustment(orderId, kind, value)).then((ok) => ok && setAdjusting(false))
                }
                onClose={() => setAdjusting(false)}
              />
            ) : (
              <button
                disabled={busy || order.order_items.length === 0}
                onClick={() => setAdjusting(true)}
                className="self-start text-sm text-brasa underline disabled:opacity-50"
              >
                {adjustmentLabel(order) ? 'Cambiar descuento / recargo' : '+ Descuento / recargo'}
              </button>
            )}

            <NotesInput
              key={order.id}
              initial={order.notes ?? ''}
              onSave={(notes) => run(() => setOrderNotes(orderId, notes))}
            />

            {errorMsg && <p className="text-sm text-estado-ocupada">{errorMsg}</p>}

            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={busy || order.order_items.length === 0}
                onClick={handleSendComanda}
                className={btnSecondary}
              >
                Enviar comanda
              </button>
              <button
                disabled={busy || order.order_items.length === 0}
                onClick={handlePrintBill}
                className={btnSecondary}
              >
                Imprimir cuenta
              </button>
            </div>

            {paying ? (
              <div className="rounded-md bg-crema p-3">
                <p className="text-sm font-medium">¿Cómo paga? ({money(order.total)})</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m.value}
                      disabled={busy}
                      onClick={() => handlePay(m.value)}
                      className={btnPrimary}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <MixedPayment total={Number(order.total)} busy={busy} onPay={handlePayMixed} />
                <button
                  onClick={() => setPaying(false)}
                  className="mt-2 w-full text-xs text-carbon/60 underline"
                >
                  Volver
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button disabled={busy} onClick={handleCancel} className={btnSecondary}>
                  Cancelar pedido
                </button>
                <button
                  disabled={busy || order.order_items.length === 0}
                  onClick={() => setPaying(true)}
                  className={btnPrimary}
                >
                  Cobrar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

// Pagan una parte en efectivo y otra por transferencia: se escribe una de
// las dos y la otra se completa sola con lo que falta para el total.
function MixedPayment({ total, busy, onPay }) {
  const [open, setOpen] = useState(false)
  const [cash, setCash] = useState('')
  const [transfer, setTransfer] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  // "20.000", "$ 20000" o "20000,50" -> 20000 / 20000.5. Se sacan los
  // puntos de miles y cualquier otra cosa que no sea número o coma.
  const toNumber = (text) => Number(String(text).replace(/[^\d,]/g, '').replace(',', '.'))
  const rest = (text) => (String(text).trim() === '' ? '' : String(Math.max(0, total - toNumber(text))))

  function pay() {
    const c = toNumber(cash)
    const t = toNumber(transfer)
    if (!(c > 0) || !(t > 0)) return setErrorMsg('Poné cuánto en efectivo y cuánto por transferencia')
    if (Math.abs(c + t - total) > 0.01) return setErrorMsg(`Efectivo + transferencia tiene que dar ${money(total)}`)
    setErrorMsg('')
    onPay(c)
  }

  if (!open) {
    return (
      <button disabled={busy} onClick={() => setOpen(true)} className={`${btnSecondary} mt-2 w-full`}>
        Efectivo + transferencia
      </button>
    )
  }

  return (
    <div className="mt-2 space-y-2 rounded-md bg-white p-3 ring-1 ring-carbon/10">
      <p className="text-sm font-medium">Efectivo + transferencia ({money(total)})</p>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-carbon/60">En efectivo $</label>
          <input
            autoFocus
            inputMode="numeric"
            className={inputClass}
            value={cash}
            onChange={(e) => {
              setCash(e.target.value)
              setTransfer(rest(e.target.value))
            }}
          />
        </div>
        <div>
          <label className="text-xs text-carbon/60">Por transferencia $</label>
          <input
            inputMode="numeric"
            className={inputClass}
            value={transfer}
            onChange={(e) => {
              setTransfer(e.target.value)
              setCash(rest(e.target.value))
            }}
            onKeyDown={(e) => e.key === 'Enter' && pay()}
          />
        </div>
      </div>
      {errorMsg && <p className="text-sm text-estado-ocupada">{errorMsg}</p>}
      <div className="flex gap-2">
        <button disabled={busy} onClick={pay} className={`${btnPrimary} flex-1`}>
          Cobrar
        </button>
        <button onClick={() => setOpen(false)} className={btnSecondary}>
          Volver
        </button>
      </div>
    </div>
  )
}

// Descuento o recargo, por porcentaje o por monto fijo.
function AdjustmentPanel({ order, busy, onApply, onClose }) {
  const current = Number(order.adjustment_value)
  const [mode, setMode] = useState(current > 0 ? 'recargo' : 'descuento')
  const [kind, setKind] = useState(order.adjustment_kind ?? 'porcentaje')
  const [value, setValue] = useState(order.adjustment_kind ? String(Math.abs(current)) : '')
  const [errorMsg, setErrorMsg] = useState('')

  const amount = Number(String(value).replace(',', '.'))
  const subtotal = Number(order.subtotal)
  const delta = kind === 'porcentaje' ? (subtotal * amount) / 100 : amount
  const preview = Math.max(0, Math.round(subtotal + (mode === 'descuento' ? -delta : delta)))

  function handleApply() {
    if (!(amount > 0)) return setErrorMsg('Ingresá un valor mayor a cero')
    if (kind === 'porcentaje' && amount > 100) return setErrorMsg('El porcentaje no puede pasar de 100')
    setErrorMsg('')
    onApply(kind, mode === 'descuento' ? -amount : amount)
  }

  const toggle = (active) =>
    `flex-1 rounded-md px-3 py-1.5 text-sm ${active ? 'bg-carbon text-crema' : 'bg-white text-carbon/70 ring-1 ring-carbon/10'}`

  return (
    <div className="space-y-2 rounded-md bg-crema p-3">
      <div className="flex gap-2">
        <button className={toggle(mode === 'descuento')} onClick={() => setMode('descuento')}>
          Descuento
        </button>
        <button className={toggle(mode === 'recargo')} onClick={() => setMode('recargo')}>
          Recargo
        </button>
      </div>
      <div className="flex gap-2">
        <button className={toggle(kind === 'porcentaje')} onClick={() => setKind('porcentaje')}>
          Porcentaje (%)
        </button>
        <button className={toggle(kind === 'monto')} onClick={() => setKind('monto')}>
          Monto ($)
        </button>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-carbon/60">{kind === 'porcentaje' ? '%' : '$'}</span>
        <input
          inputMode="decimal"
          autoFocus
          className={inputClass}
          placeholder={kind === 'porcentaje' ? 'Ej: 10' : 'Ej: 2000'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleApply()}
        />
      </div>
      {amount > 0 && (
        <p className="text-sm text-carbon/70">
          Total con {mode}: <strong>{money(preview)}</strong>
        </p>
      )}
      {errorMsg && <p className="text-sm text-estado-ocupada">{errorMsg}</p>}
      <div className="flex gap-2">
        <button disabled={busy} onClick={handleApply} className={`${btnPrimary} flex-1`}>
          Aplicar
        </button>
        {order.adjustment_kind && (
          <button disabled={busy} onClick={() => onApply(null, null)} className={btnSecondary}>
            Quitar
          </button>
        )}
        <button onClick={onClose} className={btnSecondary}>
          Volver
        </button>
      </div>
    </div>
  )
}

// Color de fondo de la cantidad: cada número tiene su color, así al
// repasar el pedido se ve enseguida cuántos van de cada cosa.
const QTY_COLORS = ['#D9531E', '#2F6FB0', '#2E8B57', '#7B4FA6', '#C0392B', '#B7791F']

function qtyColor(value) {
  const n = Math.round(Number(value))
  return n >= 1 ? QTY_COLORS[Math.min(n, QTY_COLORS.length) - 1] : '#6B6259'
}

// Permite escribir cantidades con decimales (ej. 0.5 kg de vacío).
function QuantityInput({ value, disabled, onCommit }) {
  const [text, setText] = useState(String(Number(value)))
  useEffect(() => setText(String(Number(value))), [value])

  function commit() {
    const n = Number(text.replace(',', '.'))
    if (text.trim() === '' || Number.isNaN(n)) {
      setText(String(Number(value)))
      return
    }
    if (n !== Number(value)) onCommit(n)
  }

  return (
    <input
      inputMode="decimal"
      disabled={disabled}
      style={{ backgroundColor: qtyColor(value) }}
      className="h-9 w-11 rounded-md border-0 px-1 text-center text-base font-bold text-white"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

// Comentario de un producto: se toca "+ comentario", se escribe y se
// guarda con Enter o al salir del campo. Vacío = sin comentario.
function ItemNote({ note, disabled, onSave }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note)

  function save() {
    setEditing(false)
    if (text.trim() !== note) onSave(text.trim())
  }

  if (editing) {
    return (
      <input
        autoFocus
        maxLength={200}
        className="mt-1 w-full rounded border border-brasa/40 px-2 py-1 text-xs"
        placeholder="Ej: solo lechuga y tomate"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(note)
            setEditing(false)
          }
        }}
      />
    )
  }

  return note ? (
    <button
      disabled={disabled}
      onClick={() => setEditing(true)}
      className="mt-0.5 block w-full text-left text-xs italic text-carbon/70 hover:text-brasa"
      title="Tocá para cambiar el comentario"
    >
      » {note}
    </button>
  ) : (
    <button
      disabled={disabled}
      onClick={() => setEditing(true)}
      className="mt-0.5 text-xs text-brasa/80 hover:text-brasa hover:underline"
    >
      + comentario
    </button>
  )
}

// Descuento de un producto solo (ej. los ravioles): "+ descuento", se
// elige % o $ y se aplica. En la cuenta sale abajo de ese producto.
function ItemDiscount({ item, disabled, onApply }) {
  const [editing, setEditing] = useState(false)
  const [kind, setKind] = useState(item.discount_kind ?? 'porcentaje')
  const [value, setValue] = useState(item.discount_kind ? String(Number(item.discount_value)) : '')
  const [errorMsg, setErrorMsg] = useState('')
  const label = itemDiscountLabel(item)

  function open() {
    setKind(item.discount_kind ?? 'porcentaje')
    setValue(item.discount_kind ? String(Number(item.discount_value)) : '')
    setErrorMsg('')
    setEditing(true)
  }

  async function apply() {
    const amount = Number(String(value).replace(',', '.'))
    if (!(amount > 0)) return setErrorMsg('Poné un número mayor a cero')
    if (kind === 'porcentaje' && amount > 100) return setErrorMsg('No puede pasar de 100%')
    if (await onApply(kind, amount)) setEditing(false)
  }

  async function remove() {
    if (await onApply(null, null)) setEditing(false)
  }

  if (editing) {
    const toggle = (active) =>
      `rounded px-2 py-1 text-xs ${active ? 'bg-carbon text-crema' : 'bg-white text-carbon/70 ring-1 ring-carbon/10'}`
    return (
      <div className="mt-1 w-full space-y-1.5 rounded bg-crema p-2">
        <div className="flex items-center gap-1.5">
          <button className={toggle(kind === 'porcentaje')} onClick={() => setKind('porcentaje')}>
            %
          </button>
          <button className={toggle(kind === 'monto')} onClick={() => setKind('monto')}>
            $
          </button>
          <input
            autoFocus
            inputMode="decimal"
            className="w-20 rounded border border-carbon/15 px-2 py-1 text-xs"
            placeholder={kind === 'porcentaje' ? 'Ej: 10' : 'Ej: 2000'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') apply()
              if (e.key === 'Escape') setEditing(false)
            }}
          />
        </div>
        {errorMsg && <p className="text-xs text-estado-ocupada">{errorMsg}</p>}
        <div className="flex gap-1.5">
          <button disabled={disabled} onClick={apply} className="rounded bg-brasa px-2 py-1 text-xs text-white">
            Aplicar
          </button>
          {item.discount_kind && (
            <button disabled={disabled} onClick={remove} className="rounded px-2 py-1 text-xs ring-1 ring-carbon/15">
              Quitar
            </button>
          )}
          <button onClick={() => setEditing(false)} className="rounded px-2 py-1 text-xs ring-1 ring-carbon/15">
            Volver
          </button>
        </div>
      </div>
    )
  }

  return label ? (
    <button
      disabled={disabled}
      onClick={open}
      className="mt-0.5 text-left text-xs font-medium text-estado-libre hover:underline"
      title="Tocá para cambiar el descuento"
    >
      {label} (− {money(itemDiscount(item))})
    </button>
  ) : (
    <button disabled={disabled} onClick={open} className="mt-0.5 text-xs text-brasa/80 hover:text-brasa hover:underline">
      + descuento
    </button>
  )
}

// Pedido de mostrador: a nombre de quién es y a qué hora lo vienen a
// buscar. Sale grande en la comanda, así la cocina se guía con la hora.
function PickupFields({ order, onSave }) {
  const [name, setName] = useState(order.customer_name ?? '')
  const [time, setTime] = useState(order.pickup_time ? String(order.pickup_time).slice(0, 5) : '')

  return (
    <div className="grid grid-cols-[1fr_auto] gap-2 rounded-md bg-crema p-3">
      <div>
        <label className="text-xs text-carbon/60">Nombre o seña del pedido</label>
        <input
          className={inputClass}
          maxLength={60}
          placeholder="Ej: García, el de la moto roja"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== (order.customer_name ?? '') && onSave({ customer_name: name })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
      <div>
        <label className="text-xs text-carbon/60">Lo retiran a las</label>
        <input
          type="time"
          className={`${inputClass} w-32`}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onBlur={() =>
            time !== (order.pickup_time ? String(order.pickup_time).slice(0, 5) : '') && onSave({ pickup_time: time })
          }
        />
      </div>
    </div>
  )
}

function NotesInput({ initial, onSave }) {
  const [notes, setNotes] = useState(initial)
  return (
    <input
      className={inputClass}
      placeholder="Notas (ej: sin sal, punto jugoso)"
      value={notes}
      onChange={(e) => setNotes(e.target.value)}
      onBlur={() => notes !== initial && onSave(notes)}
    />
  )
}
