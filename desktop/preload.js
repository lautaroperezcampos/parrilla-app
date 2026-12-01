// Lo único que la app web puede pedirle a la compu: listar impresoras e
// imprimir un ticket. Nada más (ni archivos, ni programas).
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('donBlas', {
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  printRaw: (printerName, base64) => ipcRenderer.invoke('printer:raw', printerName, base64)
})
