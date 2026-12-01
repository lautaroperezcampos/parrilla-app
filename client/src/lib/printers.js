// Impresión directa desde la app de escritorio (ver /desktop). Cuando la
// app corre ahí, existe window.donBlas y los tickets van directo a la
// impresora, con corte automático. En el navegador común no existe y se
// usa el diálogo de impresión.

const STORAGE_KEY = 'impresoras'

export function printsDirectly() {
  return typeof window !== 'undefined' && Boolean(window.donBlas?.printRaw)
}

export function listPrinters() {
  return window.donBlas.listPrinters()
}

// { cuenta, parrilla, cocina }: nombre de impresora de Windows para cada
// cosa. Vacío = la impresora predeterminada.
export function getPrinterSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
  } catch {
    return {}
  }
}

export function savePrinterSettings(settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
}

// role: 'cuenta', 'parrilla' o 'cocina'. Si la comanda no tiene una
// impresora propia, sale por la de la cuenta.
export function printerFor(role) {
  const s = getPrinterSettings()
  return s[role] || s.cuenta || ''
}

export function sendToPrinter(role, ticket) {
  return window.donBlas.printRaw(printerFor(role), ticket.toBase64())
}
