import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import {
  addDays,
  adjustmentLabel,
  itemDiscount,
  itemDiscountLabel,
  money as formatMoney,
  paymentDetail,
  paymentLabel,
  paymentParts,
  placeLabel,
  qty
} from './format.js'
import { groupSalesByDay } from './print.js'

// Reportes en PDF para hoja A4: el resumen del período y las ventas de
// cada día, pedido por pedido. Se descargan como archivo para guardarlos
// en una carpeta o imprimirlos en cualquier impresora común.

const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 16
const CONTENT_W = PAGE_W - MARGIN * 2

const CARBON = [31, 26, 23]
const BRASA = [217, 83, 30]
const CREMA = [245, 239, 230]
const GRAY = [110, 104, 100]
const STRIPE = [250, 247, 242]

// Las fuentes del PDF no tienen los espacios finos que usa el formato de
// pesos ni el signo menos tipográfico.
function clean(text) {
  return String(text ?? '')
    .replace(/[  ]/g, ' ')
    .replace(/−/g, '-')
}

const money = (value) => clean(formatMoney(value))

function parseDay(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// "Miércoles 26 de noviembre de 2026"
function longDate(iso) {
  const text = parseDay(iso).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// "Mié 26/11"
function shortDay(iso) {
  const d = parseDay(iso)
  const w = d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return `${w.charAt(0).toUpperCase()}${w.slice(1, 3)} ${String(d.getDate()).padStart(2, '0')}/${String(
    d.getMonth() + 1
  ).padStart(2, '0')}`
}

// "26/11/2026"
function numericDate(iso) {
  return parseDay(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function fileDate(iso) {
  return numericDate(iso).replace(/\//g, '-')
}

function periodLabel(from, to) {
  return from === to ? longDate(from) : `Del ${numericDate(from)} al ${numericDate(to)}`
}

function hhmm(timestamp) {
  const d = new Date(timestamp)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function nowLabel() {
  return new Date().toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

// El logo, achicado para que el PDF no pese de más.
async function loadLogo() {
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = reject
      i.src = '/logo.png'
    })
    const scale = Math.min(1, 300 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    return { data: canvas.toDataURL('image/png'), ratio: img.width / img.height }
  } catch {
    return null
  }
}

function newDoc() {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setLineHeightFactor(1.25)
  return doc
}

// Encabezado de la primera hoja de cada reporte. Devuelve dónde sigue.
function header(doc, logo, title, subtitle) {
  let x = MARGIN
  if (logo) {
    const h = 22
    doc.addImage(logo.data, 'PNG', MARGIN, 12, h * logo.ratio, h, 'logo')
    x = MARGIN + h * logo.ratio + 6
  }
  doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(...BRASA)
  doc.text('PARRILLA & PARADOR DON BLAS', x, 17, { charSpace: 0.4 })
  doc.setFontSize(20).setTextColor(...CARBON)
  doc.text(clean(title), x, 25.5)
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(...GRAY)
  doc.text(clean(subtitle), x, 31.5)

  doc.setFontSize(8).text(`Generado el ${clean(nowLabel())}`, PAGE_W - MARGIN, 17, { align: 'right' })

  doc.setDrawColor(...BRASA).setLineWidth(0.8).line(MARGIN, 38, PAGE_W - MARGIN, 38)
  return 46
}

// Fila de recuadros con los números principales.
function kpis(doc, y, items) {
  const gap = 4
  const w = (CONTENT_W - gap * (items.length - 1)) / items.length
  items.forEach((item, i) => {
    const x = MARGIN + i * (w + gap)
    doc.setFillColor(...(item.accent ? BRASA : CREMA))
    doc.roundedRect(x, y, w, 20, 2, 2, 'F')
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...(item.accent ? [255, 255, 255] : GRAY))
    doc.text(clean(item.label).toUpperCase(), x + 4, y + 7)
    doc.setFont('helvetica', 'bold').setFontSize(item.value.length > 12 ? 12 : 14)
    doc.setTextColor(...(item.accent ? [255, 255, 255] : CARBON))
    doc.text(clean(item.value), x + 4, y + 15)
  })
  return y + 28
}

// Título de una sección. Si no entra con un poco de lugar abajo, pasa a
// la hoja siguiente.
function section(doc, y, text, right) {
  if (y > PAGE_H - 50) {
    doc.addPage()
    y = MARGIN + 4
  }
  doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...CARBON)
  doc.text(clean(text), MARGIN, y)
  if (right) {
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...GRAY)
    doc.text(clean(right), PAGE_W - MARGIN, y, { align: 'right' })
  }
  doc.setDrawColor(220, 212, 200).setLineWidth(0.3).line(MARGIN, y + 2, PAGE_W - MARGIN, y + 2)
  return y + 5
}

function table(doc, y, options) {
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN, top: MARGIN + 4, bottom: 20 },
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, textColor: CARBON, cellPadding: { top: 1.8, bottom: 1.8, left: 2.5, right: 2.5 } },
    headStyles: { fillColor: CARBON, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.5 },
    footStyles: { fillColor: CREMA, textColor: CARBON, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: STRIPE },
    showFoot: 'lastPage',
    ...options
  })
  return doc.lastAutoTable.finalY + 9
}

// Pie de cada hoja con el nombre del reporte y el número de hoja.
// labelOf(page) devuelve el texto de la izquierda.
function footers(doc, labelOf) {
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setDrawColor(220, 212, 200).setLineWidth(0.3).line(MARGIN, PAGE_H - 13, PAGE_W - MARGIN, PAGE_H - 13)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRAY)
    doc.text(clean(labelOf(p)), MARGIN, PAGE_H - 8.5)
    doc.text(`Hoja ${p} de ${pages}`, PAGE_W - MARGIN, PAGE_H - 8.5, { align: 'right' })
  }
}

const right = { halign: 'right' }

// Resumen del período (la semana, el mes...): totales, cada día por turno,
// medios de pago, lo más vendido y gastos.
// summary: summarizeSales(); report: report_summary.
export async function downloadSummaryPdf({ from, to, summary, report }) {
  const doc = newDoc()
  const logo = await loadLogo()
  const gastos = Number(report.gastos_total)
  const resultado = summary.total - gastos

  let y = header(doc, logo, 'Resumen de ventas', periodLabel(from, to))
  y = kpis(doc, y, [
    { label: 'Total vendido', value: money(summary.total), accent: true },
    { label: 'Ventas', value: String(summary.count) },
    { label: 'Ticket promedio', value: money(summary.average) },
    { label: 'Gastos', value: money(gastos) },
    { label: 'Ventas - gastos', value: money(resultado) }
  ])

  // Todos los días del período, aunque no haya habido ventas.
  const byDay = new Map()
  for (let d = from; d <= to; d = addDays(d, 1)) {
    byDay.set(d, { Mediodía: null, Noche: null })
    if (byDay.size > 92) break
  }
  for (const r of summary.byShift) {
    if (!byDay.has(r.day)) byDay.set(r.day, { Mediodía: null, Noche: null })
    byDay.get(r.day)[r.shift] = r
  }
  const shiftCell = (r) => (r ? `${money(r.total)}  (${r.count})` : '-')
  const dayRows = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, s]) => {
      const count = (s.Mediodía?.count ?? 0) + (s.Noche?.count ?? 0)
      const total = (s.Mediodía?.total ?? 0) + (s.Noche?.total ?? 0)
      return [shortDay(day), shiftCell(s.Mediodía), shiftCell(s.Noche), count || '-', count ? money(total) : '-']
    })
  const shiftTotal = (shift) => summary.byShift.filter((r) => r.shift === shift).reduce((sum, r) => sum + r.total, 0)
  const shiftCount = (shift) => summary.byShift.filter((r) => r.shift === shift).reduce((sum, r) => sum + r.count, 0)

  y = section(doc, y, 'Ventas por día y turno', 'Monto (cantidad de ventas)')
  y = table(doc, y, {
    head: [['Día', 'Mediodía', 'Noche', 'Ventas', 'Total']],
    body: dayRows,
    foot: [
      [
        'Total',
        `${money(shiftTotal('Mediodía'))}  (${shiftCount('Mediodía')})`,
        `${money(shiftTotal('Noche'))}  (${shiftCount('Noche')})`,
        summary.count,
        money(summary.total)
      ]
    ],
    columnStyles: { 0: { fontStyle: 'bold' }, 1: right, 2: right, 3: right, 4: { ...right, fontStyle: 'bold' } },
    didParseCell: alignHeads([1, 2, 3, 4])
  })

  y = section(doc, y, 'Medios de pago')
  y = table(doc, y, {
    head: [['Medio de pago', 'Ventas', 'Total', '% del total']],
    body: summary.byMethod.map((m) => [
      m.label,
      m.count,
      money(m.total),
      summary.total ? `${Math.round((m.total / summary.total) * 100)}%` : '-'
    ]),
    foot: [['Total', summary.count, money(summary.total), summary.total ? '100%' : '-']],
    columnStyles: { 1: right, 2: right, 3: right },
    didParseCell: alignHeads([1, 2, 3])
  })

  const top = report.top_productos ?? []
  y = section(doc, y, 'Lo más vendido')
  y = table(doc, y, {
    head: [['#', 'Producto', 'Cantidad', 'Total']],
    body: top.length ? top.map((p, i) => [i + 1, p.nombre, qty(p.cantidad), money(p.total)]) : [['', 'Sin ventas en el período', '', '']],
    columnStyles: { 0: { cellWidth: 10, textColor: GRAY }, 2: right, 3: right },
    didParseCell: alignHeads([2, 3])
  })

  const categorias = report.gastos_por_categoria ?? []
  y = section(doc, y, 'Gastos por categoría')
  y = table(doc, y, {
    head: [['Categoría', 'Total']],
    body: categorias.length ? categorias.map((c) => [c.categoria, money(c.total)]) : [['Sin gastos cargados', '']],
    foot: [['Total de gastos', money(gastos)]],
    columnStyles: { 1: right },
    didParseCell: alignHeads([1])
  })

  // Cierre: el resultado del período.
  y = section(doc, y, 'Resultado del período')
  y = table(doc, y, {
    body: [
      ['Total vendido', money(summary.total)],
      ['Gastos', `- ${money(gastos)}`]
    ],
    foot: [['Ventas - gastos', money(resultado)]],
    alternateRowStyles: {},
    footStyles: { fillColor: CARBON, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 11 },
    columnStyles: { 1: right },
    didParseCell: alignHeads([1])
  })

  notes(doc, y)
  footers(doc, () => `Don Blas App · Resumen de ventas · ${periodLabel(from, to)}`)
  doc.save(from === to ? `Don Blas - Resumen ${fileDate(from)}.pdf` : `Don Blas - Resumen ${fileDate(from)} al ${fileDate(to)}.pdf`)
}

// Las ventas de cada día, pedido por pedido: cada día empieza en una hoja
// nueva. sales: ventas cobradas con order_items, ordenadas por hora.
export async function downloadSalesDetailPdf({ from, to, sales }) {
  const doc = newDoc()
  const logo = await loadLogo()
  const days = groupSalesByDay(sales)
  const pageDay = [] // en qué día empieza cada hoja, para el pie

  days.forEach((d, index) => {
    if (index > 0) doc.addPage()
    pageDay[doc.getNumberOfPages()] = d.day

    let y = header(doc, logo, 'Ventas del día', longDate(d.day))
    const shift = (name) => d.shifts.find((s) => s.shift === name)
    y = kpis(doc, y, [
      { label: 'Total del día', value: money(d.total), accent: true },
      { label: 'Ventas', value: String(d.count) },
      { label: 'Mediodía', value: shift('Mediodía') ? money(shift('Mediodía').total) : '-' },
      { label: 'Noche', value: shift('Noche') ? money(shift('Noche').total) : '-' }
    ])

    for (const sh of d.shifts) {
      y = section(doc, y, sh.shift, `${sh.sales.length} ${sh.sales.length === 1 ? 'venta' : 'ventas'} · ${money(sh.total)}`)
      y = table(doc, y, {
        head: [['Hora', 'Lugar', 'Detalle', 'Pago', 'Total']],
        body: sh.sales.map((s) => {
          const items = (s.order_items ?? []).map(
            (i) =>
              `${qty(i.quantity)} x ${i.product_name}${i.note ? ` (${i.note})` : ''}` +
              (itemDiscount(i) > 0 ? ` - ${itemDiscountLabel(i)} -${money(itemDiscount(i))}` : '')
          )
          if (adjustmentLabel(s)) items.push(`${adjustmentLabel(s)} (subtotal ${money(s.subtotal)})`)
          return [hhmm(s.paid_at), placeLabel(s), clean(items.join('\n')), clean(paymentDetail(s)), money(s.total)]
        }),
        foot: [['', '', `Total ${sh.shift.toLowerCase()}`, '', money(sh.total)]],
        rowPageBreak: 'avoid',
        columnStyles: {
          0: { cellWidth: 15, fontStyle: 'bold' },
          1: { cellWidth: 26 },
          2: { cellWidth: 'auto', fontSize: 9 },
          3: { cellWidth: 32 },
          4: { cellWidth: 26, ...right, fontStyle: 'bold' }
        },
        didParseCell: alignHeads([4])
      })
    }

    // Medios de pago del día.
    const methods = new Map()
    for (const sh of d.shifts) {
      for (const s of sh.sales) {
        for (const part of paymentParts(s)) {
          const m = methods.get(part.method) ?? { label: paymentLabel(part.method), count: 0, total: 0 }
          m.count += 1
          m.total += part.amount
          methods.set(part.method, m)
        }
      }
    }
    y = section(doc, y, 'Medios de pago del día')
    table(doc, y, {
      head: [['Medio de pago', 'Ventas', 'Total']],
      body: [...methods.values()].sort((a, b) => b.total - a.total).map((m) => [m.label, m.count, money(m.total)]),
      foot: [['Total del día', d.count, money(d.total)]],
      footStyles: { fillColor: CARBON, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 11 },
      columnStyles: { 1: right, 2: right },
      didParseCell: alignHeads([1, 2])
    })
  })

  let current = days[0]?.day
  footers(doc, (page) => {
    current = pageDay[page] ?? current
    return `Don Blas App · Ventas del día · ${longDate(current)}`
  })
  doc.save(
    from === to || days.length === 1
      ? `Don Blas - Ventas ${fileDate(days[0].day)}.pdf`
      : `Don Blas - Ventas por día ${fileDate(from)} al ${fileDate(to)}.pdf`
  )
}

// Alinea a la derecha los títulos y totales de las columnas con números.
function alignHeads(cols) {
  return (data) => {
    if (data.section !== 'body' && cols.includes(data.column.index)) data.cell.styles.halign = 'right'
  }
}

// Recuadro para anotar a mano, si queda lugar en la última hoja.
function notes(doc, y) {
  const h = 32
  if (y + h + 8 > PAGE_H - 20) return
  doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...GRAY)
  doc.text('OBSERVACIONES', MARGIN, y)
  doc.setDrawColor(220, 212, 200).setLineWidth(0.3).roundedRect(MARGIN, y + 2.5, CONTENT_W, h, 2, 2, 'S')
  for (let line = y + 12.5; line < y + h; line += 9) doc.line(MARGIN + 4, line, PAGE_W - MARGIN - 4, line)
}
