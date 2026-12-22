import {
  adjustmentLabel,
  dateTimeLabel,
  itemDiscount,
  itemDiscountLabel,
  money,
  paymentDetail,
  paymentLabel,
  pickupLabel,
  placeLabel,
  qty,
  todayISO
} from './format.js'
import { Ticket } from './escpos.js'
import { loadLogoRaster } from './logo.js'
import { shiftOf } from './summary.js'
import { printsDirectly, sendToPrinter } from './printers.js'

// Impresión de comandas y cuentas en impresoras de ticket (térmicas).
// - En la app de escritorio: va directo a la impresora en ESC/POS, con la
//   letra de la impresora y corte automático.
// - En el navegador: con el diálogo de impresión (ahí se elige la
//   impresora y Chrome recuerda la última que se usó).

// Ancho del papel. Para impresoras de 58 mm cambiar a 58 y 48.
const PAPER_MM = 80
const PRINT_MM = 72

export const STATIONS = {
  parrilla: 'Parrilla',
  cocina: 'Cocina'
}

// Cómo se agrupan los ítems en pantalla y en la cuenta. Lo que no tiene
// estación (bebidas y otros) no sale en ninguna comanda.
const GROUPS = [
  { station: 'parrilla', label: 'Parrilla' },
  { station: 'ambas', label: 'Parrilla y cocina' },
  { station: 'cocina', label: 'Cocina' },
  { station: null, label: 'Bebidas' }
]

export function stationOf(item) {
  return item.products?.print_station ?? null
}

// ¿Este producto sale en la comanda de esa estación? Los de "ambas" (ej.
// matambre a la pizza) salen en la de parrilla y en la de cocina.
export function goesTo(item, station) {
  const s = stationOf(item)
  return s === station || s === 'ambas'
}

// "parrilla", "cocina" o "parrilla y cocina", para los avisos.
export function stationName(station) {
  return station === 'ambas' ? 'parrilla y cocina' : STATIONS[station]?.toLowerCase() ?? ''
}

export function groupItems(items) {
  return GROUPS.map((g) => ({ ...g, items: items.filter((i) => stationOf(i) === g.station) })).filter(
    (g) => g.items.length > 0
  )
}

// Las impresoras térmicas reciben la hoja como imagen: las letras finas o
// grises salen cortadas. Por eso todo va en negro puro, negrita y una
// letra sin serifa, sin suavizado de bordes.
const CSS = `
  @page { size: ${PAPER_MM}mm auto; margin: 0; }
  * { box-sizing: border-box; color: #000 !important; -webkit-font-smoothing: none; }
  body { width: ${PRINT_MM}mm; margin: 0 auto; padding: 2mm 0 4mm;
         font-family: Arial, Helvetica, sans-serif; font-size: 14px; font-weight: 700;
         line-height: 1.25; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1 { font-size: 22px; font-weight: 900; text-align: center; margin: 0 0 2px; }
  h2 { font-size: 14px; font-weight: 900; margin: 6px 0 2px; text-transform: uppercase; }
  p { margin: 2px 0; }
  hr { border: 0; border-top: 2px dashed #000; margin: 6px 0; }
  .center { text-align: center; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .item { font-size: 18px; font-weight: 900; margin: 5px 0; }
  .cancel { font-size: 18px; font-weight: 900; margin: 5px 0; text-decoration: underline; }
  .note { font-size: 16px; font-weight: 900; margin: -3px 0 5px 14px; }
  .total { font-size: 22px; font-weight: 900; }
  .small { font-size: 12px; }
  .logo { display: block; width: 30mm; margin: 0 auto 2mm; filter: grayscale(1) contrast(1.3); }
`

function escape(text) {
  return String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
}

function orderOrigin(order) {
  const place = placeLabel(order)
  return place === 'Mostrador' ? `MOSTRADOR #${order.id}` : place.toUpperCase()
}

// Imprime un HTML en un iframe oculto. En Chrome, print() espera a que
// se cierre el diálogo, así que varias llamadas seguidas salen en orden.
function printHtml(title, body) {
  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument
  doc.open()
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`
  )
  doc.close()
  const print = () => {
    iframe.contentWindow.focus()
    iframe.contentWindow.print()
    setTimeout(() => iframe.remove(), 1000)
  }
  // Si hay imágenes (el logo), espera a que carguen, como mucho 2 segundos.
  const pending = [...doc.images].filter((img) => !img.complete)
  if (pending.length === 0) return print()
  const loaded = Promise.all(pending.map((img) => new Promise((ok) => (img.onload = img.onerror = ok))))
  Promise.race([loaded, new Promise((ok) => setTimeout(ok, 2000))]).then(print)
}

// lines: [{ name, quantity, note, changed }] — quantity negativa = algo que
// se sacó después de haberlo mandado (sale como "ANULAR"); changed = ya se
// había mandado pero le cambiaron el comentario (sale como "CAMBIO").
// Devuelve una promesa: en la app de escritorio, se resuelve cuando la
// impresora recibió el ticket.
export async function printComanda({ station, order, lines }) {
  if (printsDirectly()) {
    const t = new Ticket().align('center').size('big').bold(true).line(STATIONS[station].toUpperCase())
    t.size('tall').line(orderOrigin(order))
    if (order.customer_name) t.line(order.customer_name.toUpperCase())
    if (pickupLabel(order)) t.size('big').line(`RETIRA ${pickupLabel(order)}`)
    t.size('normal').bold(false).line(dateTimeLabel(new Date()))
    t.align('left').separator().size('tall').bold(true)
    for (const l of lines) {
      t.line(comandaLine(l))
      if (l.note) t.wrap(`> ${l.note}`, '   ')
    }
    t.size('normal').bold(false)
    if (order.notes) t.separator().bold(true).text('Nota: ').bold(false).line(order.notes)
    return sendToPrinter(station, t.cut())
  }

  const items = lines
    .map(
      (l) =>
        `<p class="${l.quantity > 0 ? 'item' : 'cancel'}">${escape(comandaLine(l))}</p>` +
        (l.note ? `<p class="note">&gt; ${escape(l.note)}</p>` : '')
    )
    .join('')

  printHtml(
    `Comanda ${STATIONS[station]}`,
    `<h1>${escape(STATIONS[station].toUpperCase())}</h1>
     <p class="center"><strong>${escape(orderOrigin(order))}</strong> · ${escape(dateTimeLabel(new Date()))}</p>
     ${order.customer_name ? `<p class="center item">${escape(order.customer_name.toUpperCase())}</p>` : ''}
     ${pickupLabel(order) ? `<h1>RETIRA ${escape(pickupLabel(order))}</h1>` : ''}
     <hr>${items}
     ${order.notes ? `<hr><p><strong>Nota:</strong> ${escape(order.notes)}</p>` : ''}`
  )
}

function comandaLine(l) {
  if (l.quantity < 0) return `ANULAR ${qty(-l.quantity)} x ${l.name}`
  return `${l.changed ? 'CAMBIO ' : ''}${qty(l.quantity)} x ${l.name}`
}

// La cuenta para el cliente, con los ítems agrupados (las bebidas van en
// su propio grupo). Si la venta ya se cobró, sale con la fecha del cobro
// y el medio de pago.
export async function printBill(order) {
  if (printsDirectly()) return sendToPrinter('cuenta', billTicket(order, await loadLogoRaster()))

  const rows = groupItems(order.order_items)
    .map(
      (g) =>
        `<h2>${escape(g.label)}</h2>` +
        g.items
          .map(
            (i) =>
              `<div class="row"><span>${qty(i.quantity)} x ${escape(i.product_name)}</span><span>${money(
                i.quantity * i.unit_price
              )}</span></div>` +
              (i.note ? `<p class="small">&nbsp;&nbsp;&nbsp;${escape(i.note)}</p>` : '') +
              (itemDiscount(i) > 0
                ? `<div class="row small"><span>&nbsp;&nbsp;&nbsp;${escape(itemDiscountLabel(i))}</span><span>- ${money(itemDiscount(i))}</span></div>`
                : '')
          )
          .join('')
    )
    .join('')

  printHtml(
    'Cuenta',
    `<img class="logo" src="${window.location.origin}/logo.png" alt="">
     <h1>PARRILLA DON BLAS</h1>
     <p class="center">${escape(orderOrigin(order))} · ${escape(dateTimeLabel(order.paid_at ?? new Date()))}</p>
     ${order.customer_name ? `<p class="center">${escape(order.customer_name)}</p>` : ''}
     ${order.paid_at ? `<p class="center">Venta #${order.id}</p>` : ''}
     <hr>${rows}<hr>
     ${
       adjustmentLabel(order)
         ? `<div class="row"><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
            <div class="row"><span>${escape(adjustmentLabel(order))}</span><span>${
              Number(order.total) >= Number(order.subtotal) ? '+' : '-'
            } ${money(Math.abs(order.total - order.subtotal))}</span></div>`
         : ''
     }
     <div class="row total"><span>TOTAL</span><span>${money(order.total)}</span></div>
     ${order.payment_method ? `<p>Pago: ${escape(paymentDetail(order))}</p>` : ''}
     <hr>
     <p class="center small">NO VÁLIDO COMO FACTURA</p>
     <p class="center">¡Gracias por su visita!</p>`
  )
}

// "Mié 26/11"
function dayLabel(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number)
  const w = new Date(y, m - 1, d).toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${w.charAt(0).toUpperCase()}${w.slice(1, 3)} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

// Tres columnas en un renglón de 48: texto, cantidad y monto.
function columns(left, middle, right) {
  return String(left).slice(0, 24).padEnd(24) + String(middle).padStart(8) + String(right).padStart(16)
}

// Resumen del período (por ejemplo, la semana) para el dueño.
// summary: resultado de summarizeSales(); report: report_summary (lo más
// vendido). Los gastos van aparte: no salen acá.
export async function printSummary({ from, to, summary, report }) {
  const top = report.top_productos.slice(0, 10)

  if (printsDirectly()) {
    const t = new Ticket().align('center').size('big').bold(true).line('DON BLAS')
    t.size('tall').line('RESUMEN DE VENTAS').size('normal').bold(false)
    t.line(from === to ? dayLabel(from) : `${dayLabel(from)} al ${dayLabel(to)}`)
    t.line(`Impreso: ${dateTimeLabel(new Date())}`).align('left').separator()

    t.size('tall').bold(true).pair(`VENTAS (${summary.count})`, money(summary.total)).size('normal').bold(false)
    t.pair('Ticket promedio', money(summary.average)).separator()

    t.bold(true).line(columns('POR DIA Y TURNO', 'VENTAS', 'TOTAL')).bold(false)
    for (const r of summary.byShift) t.line(columns(`${dayLabel(r.day)} ${r.shift}`, r.count, money(r.total)))
    if (summary.byShift.length === 0) t.line('Sin ventas en el período')
    t.separator()

    t.bold(true).line(columns('MEDIOS DE PAGO', 'VENTAS', 'TOTAL')).bold(false)
    for (const m of summary.byMethod) t.line(columns(m.label, m.count, money(m.total)))
    t.separator()

    if (top.length > 0) {
      t.bold(true).line('LO MAS VENDIDO').bold(false)
      for (const p of top) t.pair(`${qty(p.cantidad)} x ${p.nombre}`, money(p.total))
      t.separator()
    }

    t.size('tall').bold(true).pair('TOTAL VENTAS', money(summary.total)).size('normal').bold(false)
    return sendToPrinter('cuenta', t.cut())
  }

  const rows = (list, render) => list.map(render).join('')
  printHtml(
    'Resumen de ventas',
    `<h1>DON BLAS</h1>
     <p class="center"><strong>RESUMEN DE VENTAS</strong></p>
     <p class="center">${escape(from === to ? dayLabel(from) : `${dayLabel(from)} al ${dayLabel(to)}`)}</p>
     <hr>
     <div class="row total"><span>VENTAS (${summary.count})</span><span>${money(summary.total)}</span></div>
     <div class="row"><span>Ticket promedio</span><span>${money(summary.average)}</span></div>
     <hr><h2>Por día y turno</h2>
     ${rows(summary.byShift, (r) => `<div class="row"><span>${escape(`${dayLabel(r.day)} ${r.shift}`)} (${r.count})</span><span>${money(r.total)}</span></div>`)}
     <hr><h2>Medios de pago</h2>
     ${rows(summary.byMethod, (m) => `<div class="row"><span>${escape(m.label)} (${m.count})</span><span>${money(m.total)}</span></div>`)}
     <hr><h2>Lo más vendido</h2>
     ${rows(top, (p) => `<div class="row"><span>${qty(p.cantidad)} x ${escape(p.nombre)}</span><span>${money(p.total)}</span></div>`)}
     <hr>
     <div class="row total"><span>TOTAL VENTAS</span><span>${money(summary.total)}</span></div>`
  )
}

// Lista de RESERVAS de un día: hora y nombre a la izquierda, cuántas
// personas a la derecha. Las canceladas no salen.
// date: 'AAAA-MM-DD'; reservations: las del día (de getReservations).
export async function printReservations({ date, reservations }) {
  const list = reservations.filter((r) => r.status !== 'cancelada')
  const people = (r) => (r.people ? `${r.people} pers.` : '-')
  const totalPeople = list.reduce((sum, r) => sum + (Number(r.people) || 0), 0)
  const footer = `${list.length} ${list.length === 1 ? 'reserva' : 'reservas'} · ${totalPeople} personas`
  const extra = (r) => [r.tables?.number != null ? `Mesa ${r.tables.number}` : '', r.notes ?? ''].filter(Boolean).join(' · ')

  if (printsDirectly()) {
    const t = new Ticket().align('center').size('big').bold(true).line('DON BLAS')
    t.size('tall').line('RESERVAS').line(dayLabel(date)).size('normal').bold(false)
    t.line(`Impreso: ${dateTimeLabel(new Date())}`).align('left').separator()
    for (const r of list) {
      t.size('tall').bold(true).pair(`${String(r.time).slice(0, 5)} ${r.name}`, people(r)).size('normal').bold(false)
      if (extra(r)) t.wrap(extra(r), '      ')
    }
    if (list.length === 0) t.line('Sin reservas')
    t.separator().bold(true).line(footer).bold(false)
    return sendToPrinter('cuenta', t.cut())
  }

  printHtml(
    `Reservas ${dayLabel(date)}`,
    `<h1>DON BLAS</h1><p class="center"><strong>RESERVAS</strong></p><p class="center">${escape(dayLabel(date))}</p><hr>
     ${list
       .map(
         (r) =>
           `<div class="row item"><span>${escape(String(r.time).slice(0, 5))} ${escape(r.name)}</span><span>${escape(people(r))}</span></div>` +
           (extra(r) ? `<p class="small">&nbsp;&nbsp;&nbsp;${escape(extra(r))}</p>` : '')
       )
       .join('') || '<p>Sin reservas</p>'}
     <hr><p><strong>${escape(footer)}</strong></p>`
  )
}

// GASTOS de un día: local y total de cada uno (los que no se pagaron
// dicen "SE DEBE"), el total del día, y abajo todo lo que se debe con los
// días que van sin pagar. Va aparte de las ventas.
// date: 'AAAA-MM-DD'; expenses: los gastos de ese día; unpaid: todos los
// que se deben (de getUnpaidExpenses).
// cash: la plata que hay ese día (o null): se le restan los gastos pagados.
export async function printExpenses({ date, expenses, unpaid, cash = null }) {
  const sum = (list) => list.reduce((s, e) => s + Number(e.amount), 0)
  const owedToday = expenses.filter((e) => !e.paid)
  const paidToday = sum(expenses) - sum(owedToday)
  const owedTotal = sum(unpaid)
  const days = (iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const [ty, tm, td] = todayISO().split('-').map(Number)
    return Math.max(0, Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86400000))
  }
  const daysText = (iso) => {
    const n = days(iso)
    return n === 0 ? 'sin pagar desde hoy' : n === 1 ? 'hace 1 dia sin pagar' : `hace ${n} dias sin pagar`
  }
  const shortDate = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7)

  if (printsDirectly()) {
    const t = new Ticket().align('center').size('big').bold(true).line('DON BLAS')
    t.size('tall').line('GASTOS').line(dayLabel(date)).size('normal').bold(false)
    t.line(`Impreso: ${dateTimeLabel(new Date())}`).align('left').separator()
    for (const e of expenses) {
      t.bold(true).pair(e.description, money(e.amount)).bold(false)
      const extra = [e.paid ? '' : 'SE DEBE', e.notes ?? ''].filter(Boolean).join(' - ')
      if (extra) t.wrap(extra, '   ')
    }
    if (expenses.length === 0) t.line('Sin gastos este dia')
    t.separator()
    t.size('tall').bold(true).pair('TOTAL DEL DIA', money(sum(expenses))).size('normal').bold(false)
    if (owedToday.length > 0) {
      t.pair('Pagado', money(paidToday))
      t.pair('Se debe', money(sum(owedToday)))
    }
    if (cash != null) {
      t.separator().pair('Plata que tenemos', money(cash))
      t.pair('Gastos pagados del dia', `- ${money(paidToday)}`)
      t.size('tall').bold(true).pair('NOS QUEDA', money(cash - paidToday)).size('normal').bold(false)
    }
    if (unpaid.length > 0) {
      t.separator().bold(true).line('TODO LO QUE SE DEBE').bold(false)
      for (const e of unpaid) {
        t.pair(`${shortDate(e.date)} ${e.description}`, money(e.amount))
        t.line(`   ${daysText(e.date)}`)
      }
      t.separator().size('tall').bold(true).pair('TOTAL QUE SE DEBE', money(owedTotal)).size('normal').bold(false)
    }
    return sendToPrinter('cuenta', t.cut())
  }

  const row = (l, r, cls = '') => `<div class="row ${cls}"><span>${escape(l)}</span><span>${escape(r)}</span></div>`
  printHtml(
    `Gastos ${dayLabel(date)}`,
    `<h1>DON BLAS</h1><p class="center"><strong>GASTOS</strong></p><p class="center">${escape(dayLabel(date))}</p><hr>
     ${
       expenses
         .map((e) => {
           const extra = [e.paid ? '' : 'SE DEBE', e.notes ?? ''].filter(Boolean).join(' - ')
           return row(e.description, money(e.amount), 'item') + (extra ? `<p class="small">&nbsp;&nbsp;&nbsp;${escape(extra)}</p>` : '')
         })
         .join('') || '<p>Sin gastos este día</p>'
     }
     <hr>${row('TOTAL DEL DÍA', money(sum(expenses)), 'total')}
     ${owedToday.length > 0 ? row('Pagado', money(paidToday)) + row('Se debe', money(sum(owedToday))) : ''}
     ${cash != null ? '<hr>' + row('Plata que tenemos', money(cash)) + row('Gastos pagados del día', `- ${money(paidToday)}`) + row('NOS QUEDA', money(cash - paidToday), 'total') : ''}
     ${
       unpaid.length > 0
         ? `<hr><h2>Todo lo que se debe</h2>${unpaid
             .map((e) => row(`${shortDate(e.date)} ${e.description}`, money(e.amount)) + `<p class="small">&nbsp;&nbsp;&nbsp;${escape(daysText(e.date))}</p>`)
             .join('')}<hr>${row('TOTAL QUE SE DEBE', money(owedTotal), 'total')}`
         : ''
     }`
  )
}

const SHORT_PAYMENT = { efectivo: 'Efectivo', transferencia: 'Transf.', debito: 'Débito', credito: 'Crédito', mixto: 'Ef+Transf' }

// "20:15" (24 h, para que entre en el renglón)
function hhmm(timestamp) {
  const d = new Date(timestamp)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function shortPlace(order) {
  const place = placeLabel(order)
  return place === 'Mostrador' ? `Mostr. #${order.id}` : place
}

// Agrupa las ventas por día y, dentro del día, por turno.
// Devuelve [{ day, total, count, shifts: [{ shift, total, sales }] }].
export function groupSalesByDay(sales) {
  const days = new Map()
  for (const s of sales) {
    const { day, shift } = shiftOf(s.paid_at)
    if (!days.has(day)) days.set(day, { day, total: 0, count: 0, shifts: new Map() })
    const d = days.get(day)
    d.total += Number(s.total)
    d.count += 1
    if (!d.shifts.has(shift)) d.shifts.set(shift, { shift, total: 0, sales: [] })
    const sh = d.shifts.get(shift)
    sh.total += Number(s.total)
    sh.sales.push(s)
  }
  const order = { Mediodía: 0, Noche: 1 }
  return [...days.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => ({ ...d, shifts: [...d.shifts.values()].sort((a, b) => order[a.shift] - order[b.shift]) }))
}

// El detalle de cada venta, una por una: UN TICKET POR DÍA, cada uno con
// sus turnos (hora, mesa, medio de pago, total y lo que se pidió).
// sales: ventas cobradas con order_items, ordenadas por hora.
export async function printSalesDetail({ sales }) {
  for (const d of groupSalesByDay(sales)) {
    if (printsDirectly()) {
      await sendToPrinter('cuenta', dayDetailTicket(d))
      continue
    }
    const body = d.shifts
      .map(
        (sh) =>
          `<hr><h2>${escape(sh.shift)} (${sh.sales.length}) · ${money(sh.total)}</h2>` +
          sh.sales
            .map(
              (s) =>
                `<div class="row"><strong>${hhmm(s.paid_at)} ${escape(shortPlace(s))} · ${escape(paymentDetail(s))}</strong><strong>${money(s.total)}</strong></div>` +
                (s.order_items ?? []).map((i) => `<p class="small">&nbsp;&nbsp;${qty(i.quantity)} x ${escape(i.product_name)}${i.note ? ` (${escape(i.note)})` : ''}${itemDiscount(i) > 0 ? ` · ${escape(itemDiscountLabel(i))} -${money(itemDiscount(i))}` : ''}</p>`).join('')
            )
            .join('')
      )
      .join('')
    printHtml(
      `Ventas ${dayLabel(d.day)}`,
      `<h1>DON BLAS</h1><p class="center"><strong>VENTAS DEL DÍA</strong></p><p class="center">${escape(dayLabel(d.day))}</p>
       ${body}<hr><div class="row total"><span>TOTAL (${d.count})</span><span>${money(d.total)}</span></div>`
    )
  }
}

export function dayDetailTicket(d) {
  const t = new Ticket().align('center').size('big').bold(true).line('DON BLAS')
  t.size('tall').line('VENTAS DEL DÍA').line(dayLabel(d.day)).size('normal').bold(false)
  t.line(`Impreso: ${dateTimeLabel(new Date())}`).align('left')

  for (const sh of d.shifts) {
    t.separator().bold(true).size('tall').line(sh.shift.toUpperCase()).size('normal')
    t.pair(`${sh.sales.length} ventas`, money(sh.total)).bold(false).separator()
    for (const s of sh.sales) {
      const head = `${hhmm(s.paid_at)} ${shortPlace(s)}`.padEnd(20) + (SHORT_PAYMENT[s.payment_method] ?? paymentLabel(s.payment_method)).padEnd(10)
      t.bold(true).line(head + money(s.total).padStart(18)).bold(false)
      for (const i of s.order_items ?? []) {
        t.line(`   ${qty(i.quantity)} x ${i.product_name}`.slice(0, 48))
        if (i.note) t.wrap(i.note, '       ')
        if (itemDiscount(i) > 0) t.line(`       ${itemDiscountLabel(i)} -${money(itemDiscount(i))}`.slice(0, 48))
      }
      if (adjustmentLabel(s)) t.line(`   ${adjustmentLabel(s)}`)
      if (s.payment_method === 'mixto') t.line(`   Efectivo ${money(s.cash_amount)} + Transf. ${money(s.transfer_amount)}`.slice(0, 48))
    }
  }
  t.separator().size('tall').bold(true).pair(`TOTAL DEL DÍA (${d.count})`, money(d.total)).size('normal').bold(false)
  return t.cut()
}

// La misma cuenta en ESC/POS, para la app de escritorio.
// logo: el logo ya preparado (lib/logo.js); si no está, sale el nombre.
export function billTicket(order, logo = null) {
  const t = new Ticket().align('center')
  if (logo) t.image(logo).line().bold(true)
  else t.size('big').bold(true).line('DON BLAS').size('normal')
  t.line('PARRILLA & PARADOR').bold(false)
  t.line(`${orderOrigin(order)} · ${dateTimeLabel(order.paid_at ?? new Date())}`)
  if (order.customer_name) t.line(order.customer_name)
  if (order.paid_at) t.line(`Venta #${order.id}`)
  t.align('left').separator()
  for (const g of groupItems(order.order_items)) {
    t.bold(true).line(g.label.toUpperCase()).bold(false)
    for (const i of g.items) {
      t.pair(`${qty(i.quantity)} x ${i.product_name}`, money(i.quantity * i.unit_price))
      if (i.note) t.wrap(i.note, '    ')
      if (itemDiscount(i) > 0) {
        const amount = `- ${money(itemDiscount(i))}`
        t.line(`    ${itemDiscountLabel(i)}`.padEnd(48 - amount.length) + amount)
      }
    }
  }
  t.separator()
  if (adjustmentLabel(order)) {
    const sign = Number(order.total) >= Number(order.subtotal) ? '+' : '-'
    t.pair('Subtotal', money(order.subtotal))
    t.pair(adjustmentLabel(order), `${sign} ${money(Math.abs(order.total - order.subtotal))}`)
  }
  t.size('big').bold(true).pair('TOTAL', money(order.total), 24).size('normal').bold(false)
  if (order.payment_method === 'mixto') {
    t.line('Pago:')
    t.pair('  Efectivo', money(order.cash_amount))
    t.pair('  Transferencia', money(order.transfer_amount))
  } else if (order.payment_method) t.line(`Pago: ${paymentLabel(order.payment_method)}`)
  t.separator().align('center').line('NO VÁLIDO COMO FACTURA').line('¡Gracias por su visita!')
  return t.cut()
}

// Ticket de CIERRE DE CAJA: lo que entró, lo que salió, lo que debería
// haber y lo que se contó. session: la caja (cerrada); summary:
// cash_session_summary de esa caja.
export async function printCashClose({ session, summary }) {
  const diff = Number(session.difference ?? 0)
  const diffText = diff === 0 ? 'Da justo' : diff > 0 ? 'Sobra' : 'Falta'
  const gastos = Number(summary.gastos_caja ?? 0)

  if (printsDirectly()) {
    const t = new Ticket().align('center').size('big').bold(true).line('DON BLAS')
    t.size('tall').line('CIERRE DE CAJA').size('normal').bold(false)
    t.line(`Impreso: ${dateTimeLabel(new Date())}`).align('left').separator()
    t.pair('Apertura', dateTimeLabel(session.opened_at))
    t.pair('Cierre', dateTimeLabel(session.closed_at))
    t.separator()
    t.pair('Efectivo inicial', money(summary.opening_amount))
    t.bold(true).pair(`Ventas (${summary.ventas_cantidad})`, money(summary.ventas_total)).bold(false)
    for (const m of summary.por_metodo ?? []) {
      t.pair(`- ${paymentLabel(m.metodo)} (${m.cantidad})`, money(m.total))
    }
    if (gastos > 0) t.pair('Gastos pagados con la caja', `- ${money(gastos)}`)
    t.separator().bold(true)
    t.pair('Debería haber (todo sumado)', money(session.expected_amount))
    t.pair('Contado (todo sumado)', money(session.counted_amount))
    t.separator().size('tall').pair(`DIFERENCIA: ${diffText}`, money(Math.abs(diff))).size('normal').bold(false)
    if (session.notes) t.separator().bold(true).text('Notas: ').bold(false).line(session.notes)
    t.separator().align('center').line('Firma: ____________________')
    return sendToPrinter('cuenta', t.cut())
  }

  const row = (l, r, cls = '') => `<div class="row ${cls}"><span>${escape(l)}</span><span>${escape(r)}</span></div>`
  printHtml(
    'Cierre de caja',
    `<h1>DON BLAS</h1><p class="center"><strong>CIERRE DE CAJA</strong></p>
     <p class="center small">Impreso: ${escape(dateTimeLabel(new Date()))}</p><hr>
     ${row('Apertura', dateTimeLabel(session.opened_at))}
     ${row('Cierre', dateTimeLabel(session.closed_at))}<hr>
     ${row('Efectivo inicial', money(summary.opening_amount))}
     ${row(`Ventas (${summary.ventas_cantidad})`, money(summary.ventas_total))}
     ${(summary.por_metodo ?? []).map((m) => row(`  ${paymentLabel(m.metodo)} (${m.cantidad})`, money(m.total), 'small')).join('')}
     ${gastos > 0 ? row('Gastos de la caja', `- ${money(gastos)}`) : ''}<hr>
     ${row('Debería haber', money(session.expected_amount))}
     ${row('Contado', money(session.counted_amount))}<hr>
     ${row(`DIFERENCIA: ${diffText}`, money(Math.abs(diff)), 'total')}
     ${session.notes ? `<hr><p><strong>Notas:</strong> ${escape(session.notes)}</p>` : ''}
     <hr><p class="center">Firma: ____________________</p>`
  )
}
