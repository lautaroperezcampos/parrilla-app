import { useEffect, useState } from 'react'
import StatCard from '../components/StatCard.jsx'
import DateRangeFilter from '../components/DateRangeFilter.jsx'
import { HorizontalBars, SalesExpensesChart } from '../components/Charts.jsx'
import { getReport } from '../lib/api/cash.js'
import { getSales, getSalesWithItems } from '../lib/api/orders.js'
import { dateLabel, firstOfMonthISO, money, parseISODate, paymentLabel, qty, todayISO } from '../lib/format.js'
import { groupSalesByDay, printSalesDetail, printSummary } from '../lib/print.js'
import { shiftRange, summarizeSales } from '../lib/summary.js'
import { btnPrimary, btnSecondary, card } from '../lib/ui.js'

export default function Reportes() {
  const [range, setRange] = useState({ from: firstOfMonthISO(), to: todayISO() })
  const [report, setReport] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [printMsg, setPrintMsg] = useState('')

  useEffect(() => {
    let cancelled = false
    setErrorMsg('')
    getReport(range.from, range.to)
      .then((r) => !cancelled && setReport(r))
      .catch((err) => !cancelled && setErrorMsg('No se pudo cargar el reporte: ' + err.message))
    return () => {
      cancelled = true
    }
  }, [range])

  async function run(key, failText, action) {
    setBusy(key)
    setErrorMsg('')
    setPrintMsg('')
    try {
      setPrintMsg(await action())
    } catch (err) {
      setErrorMsg(`${failText}: ${err.message}`)
    } finally {
      setBusy('')
    }
  }

  // Resumen del período: turnos, medios de pago, lo más vendido y gastos.
  async function loadSummary() {
    const [sales, rep] = await Promise.all([getSales(shiftRange(range.from, range.to)), getReport(range.from, range.to)])
    return { from: range.from, to: range.to, summary: summarizeSales(sales), report: rep }
  }

  // Cada venta del período con lo que se pidió.
  async function loadDetail() {
    const sales = await getSalesWithItems(shiftRange(range.from, range.to))
    if (sales.length === 0) throw new Error('no hay ventas en este período')
    return sales
  }

  const actions = {
    summaryTicket: () =>
      run('summaryTicket', 'No se pudo imprimir el resumen', async () => {
        await printSummary(await loadSummary())
        return 'Resumen enviado a la impresora'
      }),
    summaryPdf: () =>
      run('summaryPdf', 'No se pudo armar el PDF', async () => {
        const [data, { downloadSummaryPdf }] = await Promise.all([loadSummary(), import('../lib/pdf.js')])
        await downloadSummaryPdf(data)
        return 'PDF del resumen descargado'
      }),
    detailTicket: () =>
      run('detailTicket', 'No se pudo imprimir el detalle', async () => {
        const sales = await loadDetail()
        await printSalesDetail({ sales })
        const days = groupSalesByDay(sales).length
        return `${days === 1 ? '1 ticket' : `${days} tickets (uno por día)`} con ${sales.length} ventas enviados a la impresora`
      }),
    detailPdf: () =>
      run('detailPdf', 'No se pudo armar el PDF', async () => {
        const [sales, { downloadSalesDetailPdf }] = await Promise.all([loadDetail(), import('../lib/pdf.js')])
        await downloadSalesDetailPdf({ from: range.from, to: range.to, sales })
        const days = groupSalesByDay(sales).length
        return `PDF descargado: ${days === 1 ? '1 día' : `${days} días (cada uno en su hoja)`} con ${sales.length} ventas`
      })
  }

  return (
    <div>
      <div>
        <h2 className="text-2xl text-carbon">Reportes</h2>
        <p className="mt-1 text-sm text-carbon/60">Cómo viene el negocio en el período elegido.</p>
      </div>

      <div className="mt-6">
        <DateRangeFilter value={range} onChange={setRange} />
      </div>

      <p className="mt-3 text-sm text-carbon/70">
        Período elegido: <strong>{periodLabel(range)}</strong>. Cada día va de las 4 de la mañana a las 4 de la
        mañana siguiente: lo cobrado después de las 12 de la noche cuenta para ese día.
      </p>

      <div className={`mt-3 ${card} divide-y divide-carbon/5`}>
        <ExportRow
          title="Resumen del período"
          hint="Totales, cada día por turno, medios de pago, lo más vendido y gastos."
          busy={busy}
          ticketKey="summaryTicket"
          pdfKey="summaryPdf"
          actions={actions}
        />
        <ExportRow
          title="Ventas por día"
          hint="Cada venta, una por una, con lo que se pidió. Un ticket (o una hoja) por día."
          busy={busy}
          ticketKey="detailTicket"
          pdfKey="detailPdf"
          actions={actions}
        />
      </div>

      {errorMsg && <p className="mt-4 text-sm text-estado-ocupada">{errorMsg}</p>}
      {printMsg && !errorMsg && <p className="mt-4 text-sm text-estado-libre">{printMsg}</p>}

      {!report ? (
        !errorMsg && <p className="mt-6 text-sm text-carbon/50">Cargando...</p>
      ) : (
        <ReportBody report={report} range={range} />
      )}
    </div>
  )
}

// "el 04/12" o "del 02/12 al 04/12 (3 días)"
function periodLabel({ from, to }) {
  if (from === to) return `el ${dateLabel(from)}`
  const days = Math.round((parseISODate(to) - parseISODate(from)) / 86400000) + 1
  return `del ${dateLabel(from)} al ${dateLabel(to)} (${days} días)`
}

// Un reporte, con sus dos formatos: ticket (impresora térmica) y PDF A4
// (para guardar en una carpeta o imprimir en hoja).
function ExportRow({ title, hint, busy, ticketKey, pdfKey, actions }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="font-medium text-carbon">{title}</p>
        <p className="text-xs text-carbon/55">{hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={actions[ticketKey]} disabled={!!busy} className={btnSecondary}>
          {busy === ticketKey ? 'Imprimiendo...' : 'Imprimir ticket'}
        </button>
        <button onClick={actions[pdfKey]} disabled={!!busy} className={btnPrimary}>
          {busy === pdfKey ? 'Armando PDF...' : 'Descargar PDF (A4)'}
        </button>
      </div>
    </div>
  )
}

function ReportBody({ report, range }) {
  const ventas = Number(report.ventas_total)
  const gastos = Number(report.gastos_total)
  const costo = Number(report.costo_mercaderia)
  const ticket = report.ventas_cantidad > 0 ? ventas / report.ventas_cantidad : 0

  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-5">
        <StatCard label={`Ventas (${report.ventas_cantidad})`} value={money(ventas)} accent />
        <StatCard label="Gastos" value={money(gastos)} />
        <StatCard label="Ventas − gastos" value={money(ventas - gastos)} />
        <StatCard label="Ticket promedio" value={money(ticket)} />
        <StatCard
          label="Margen sobre costo"
          value={ventas > 0 && costo > 0 ? `${Math.round(((ventas - costo) / ventas) * 100)}%` : '—'}
        />
      </div>
      <p className="mt-2 text-xs text-carbon/50">
        "Margen sobre costo" usa el precio de compra cargado en cada producto
        {costo > 0 ? ` (costo de lo vendido: ${money(costo)})` : ''}. Si un producto no tiene precio de compra, no
        se cuenta.
      </p>

      <div className={`mt-6 ${card} p-5`}>
        <h3 className="text-lg">Ventas y gastos por día</h3>
        <div className="mt-3">
          <SalesExpensesChart
            from={range.from}
            to={range.to}
            ventasPorDia={report.ventas_por_dia}
            gastosPorDia={report.gastos_por_dia}
          />
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className={`${card} p-5`}>
          <h3 className="text-lg">Productos más vendidos</h3>
          {report.top_productos.length === 0 ? (
            <p className="mt-2 text-sm text-carbon/50">Sin ventas en este período.</p>
          ) : (
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-carbon/50">
                  <th className="pb-2">Producto</th>
                  <th className="pb-2 text-right">Cantidad</th>
                  <th className="pb-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {report.top_productos.map((p) => (
                  <tr key={p.nombre} className="border-t border-carbon/5">
                    <td className="py-1.5">{p.nombre}</td>
                    <td className="py-1.5 text-right">{qty(p.cantidad)}</td>
                    <td className="py-1.5 text-right">{money(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className={`${card} p-5`}>
          <h3 className="text-lg">Medios de pago</h3>
          <div className="mt-3">
            <HorizontalBars
              name="Ventas"
              rows={report.por_metodo.map((m) => ({ label: paymentLabel(m.metodo), total: Number(m.total) }))}
            />
          </div>
        </div>

        <div className={`${card} p-5 lg:col-span-2`}>
          <h3 className="text-lg">Gastos por categoría</h3>
          <div className="mt-3">
            <HorizontalBars
              name="Gastos"
              color="#2F6FB0"
              rows={report.gastos_por_categoria.map((c) => ({ label: c.categoria, total: Number(c.total) }))}
            />
          </div>
        </div>
      </div>
    </>
  )
}
