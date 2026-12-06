// El logo de Don Blas para los tickets de la impresora térmica.
// La impresora solo imprime puntos negros: el logo se pasa a blanco y
// negro con "tramado" (puntitos), que imita los grises. Se recorta el
// círculo blanco del centro, así no sale el fondo de madera.

// Ancho del logo en puntos de la impresora (8 puntos = 1 mm): unos 3 cm.
export const LOGO_DOTS = 240

// Parte del logo que se usa: el plato blanco, sin el borde de madera.
const PLATE_RADIUS = 0.86

// Niveles: debajo de LOW es negro, arriba de HIGH es blanco.
const LOW = 110
const HIGH = 215

// rgba: píxeles del logo ya escalado a size x size (como los da un canvas).
// Devuelve { width, height, data }: una fila tras otra, 8 puntos por byte
// (el bit más alto es el punto de la izquierda), 1 = negro.
export function rasterizeLogo(rgba, size) {
  const gray = new Float32Array(size * size)
  const center = (size - 1) / 2
  const radius = (size / 2) * PLATE_RADIUS
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const outside = Math.hypot(x - center, y - center) > radius
      const r = rgba[i * 4]
      const g = rgba[i * 4 + 1]
      const b = rgba[i * 4 + 2]
      // Más contraste: lo casi blanco queda blanco y lo oscuro, negro.
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      gray[i] = outside ? 255 : Math.min(255, Math.max(0, ((lum - LOW) * 255) / (HIGH - LOW)))
    }
  }

  // Tramado de Floyd-Steinberg.
  const black = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const old = gray[i]
      const ink = old < 140
      black[i] = ink ? 1 : 0
      const err = old - (ink ? 0 : 255)
      if (x + 1 < size) gray[i + 1] += (err * 7) / 16
      if (y + 1 < size) {
        if (x > 0) gray[i + size - 1] += (err * 3) / 16
        gray[i + size] += (err * 5) / 16
        if (x + 1 < size) gray[i + size + 1] += err / 16
      }
    }
  }

  // Borde del plato: una línea fina para que se vea el círculo.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - center, y - center)
      if (d <= radius && d > radius - 2) black[y * size + x] = 1
    }
  }

  const bytesPerRow = Math.ceil(size / 8)
  const data = new Uint8Array(bytesPerRow * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (black[y * size + x]) data[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7)
    }
  }
  return { width: size, height: size, data }
}

let cached = null

// Carga /logo.png y lo deja listo para imprimir. Si algo falla devuelve
// null y el ticket sale sin logo (con el nombre en letras).
export function loadLogoRaster() {
  if (!cached) {
    cached = new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = LOGO_DOTS
          canvas.height = LOGO_DOTS
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 0, LOGO_DOTS, LOGO_DOTS)
          ctx.drawImage(img, 0, 0, LOGO_DOTS, LOGO_DOTS)
          resolve(rasterizeLogo(ctx.getImageData(0, 0, LOGO_DOTS, LOGO_DOTS).data, LOGO_DOTS))
        } catch {
          resolve(null)
        }
      }
      img.onerror = () => resolve(null)
      img.src = '/logo.png'
    }).then((r) => {
      if (!r) cached = null
      return r
    })
  }
  return cached
}
