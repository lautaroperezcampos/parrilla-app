// Don Blas App de escritorio: abre la app publicada en una ventana propia
// y le agrega impresión directa (ESC/POS) en las impresoras de tickets.
// La app web es la misma de siempre; esto solo suma la impresión.

const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')

const APP_URL = process.env.DON_BLAS_URL || 'https://parrilla-app-nine.vercel.app'
const APP_ORIGIN = new URL(APP_URL).origin

// El script de impresión no puede quedar dentro del paquete comprimido
// (PowerShell no lo podría leer), por eso va como recurso aparte.
const SCRIPT = app.isPackaged
  ? path.join(process.resourcesPath, 'print-raw.ps1')
  : path.join(__dirname, 'print-raw.ps1')

function runScript(args, input = '') {
  return new Promise((resolve, reject) => {
    const ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, ...args],
      { windowsHide: true }
    )
    let out = ''
    let err = ''
    ps.stdout.on('data', (d) => (out += d))
    ps.stderr.on('data', (d) => (err += d))
    ps.on('error', reject)
    ps.on('close', (code) => {
      if (code === 0) resolve(out.trim())
      else reject(new Error(cleanError(err) || `La impresión falló (código ${code})`))
    })
    ps.stdin.end(input)
  })
}

// PowerShell devuelve el error con mucho detalle técnico: nos quedamos
// con el mensaje.
// Ej: 'Exception calling "Send" with "2" argument(s): "No se encontró..."'
function cleanError(text) {
  const first = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? ''
  const quoted = first.match(/:\s*"(.+)"\s*$/)
  return quoted ? quoted[1] : first
}

ipcMain.handle('printers:list', async () => {
  const json = await runScript(['-List'])
  const list = JSON.parse(json || '[]')
  return Array.isArray(list) ? list : [list]
})

ipcMain.handle('printer:raw', async (event, printerName, base64) => {
  // Solo la app de la parrilla puede pedir impresiones.
  if (new URL(event.senderFrame.url).origin !== APP_ORIGIN) throw new Error('Origen no permitido')
  if (typeof printerName !== 'string' || printerName.length > 200) throw new Error('Impresora inválida')
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(base64) || base64.length > 2_000_000) {
    throw new Error('Ticket inválido')
  }
  const dll = path.join(app.getPath('userData'), 'DonBlasRawPrinter.dll')
  const args = ['-DllPath', dll]
  if (printerName) args.push('-Printer', printerName)
  await runScript(args, base64)
  return true
})

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Don Blas App',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#1F1A17',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.maximize()

  // Todo lo que no sea la app (por ejemplo, el link de WhatsApp de un
  // proveedor) se abre en el navegador común.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== APP_ORIGIN) {
      e.preventDefault()
      if (/^https?:/.test(url)) shell.openExternal(url)
    }
  })

  // Si no hay internet al abrir, se muestra un aviso y se reintenta.
  win.webContents.on('did-fail-load', (_e, code, _desc, url) => {
    if (code === -3 || !url.startsWith(APP_ORIGIN)) return
    win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          `<body style="background:#1F1A17;color:#F5EFE6;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center">
           <div><h2>Sin conexión</h2><p>No se pudo abrir Don Blas App. Revisá internet.</p><p>Reintentando en 10 segundos...</p></div></body>`
        )
    )
    setTimeout(() => win.loadURL(APP_URL), 10000)
  })

  win.loadURL(APP_URL)
}

Menu.setApplicationMenu(null)

// Una sola ventana: si se abre de nuevo, se trae la que ya está.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.whenReady().then(createWindow)
  app.on('window-all-closed', () => app.quit())
}
