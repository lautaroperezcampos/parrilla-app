// Arma tickets en ESC/POS: el "idioma" de las impresoras térmicas. A
// diferencia de imprimir desde el navegador (que manda una imagen), esto
// usa la letra propia de la impresora y le da la orden de cortar.
// Lo usa la app de escritorio (ver /desktop).

// Papel de 80 mm con la letra normal: 48 caracteres por renglón.
export const COLUMNS = 48

// La impresora usa la tabla de caracteres PC850 (acentos, ñ, ¿, ¡).
const CP850 = {
  'Ç': 0x80, 'ü': 0x81, 'é': 0x82, 'â': 0x83, 'ä': 0x84, 'à': 0x85, 'ç': 0x87, 'ê': 0x88,
  'ë': 0x89, 'è': 0x8a, 'ï': 0x8b, 'î': 0x8c, 'ì': 0x8d, 'Ä': 0x8e, 'É': 0x90, 'ô': 0x93,
  'ö': 0x94, 'ò': 0x95, 'û': 0x96, 'ù': 0x97, 'Ö': 0x99, 'Ü': 0x9a, 'á': 0xa0, 'í': 0xa1,
  'ó': 0xa2, 'ú': 0xa3, 'ñ': 0xa4, 'Ñ': 0xa5, 'ª': 0xa6, 'º': 0xa7, '¿': 0xa8, '¡': 0xad,
  'Á': 0xb5, 'Â': 0xb6, 'À': 0xb7, 'Ê': 0xd2, 'Ë': 0xd3, 'È': 0xd4, 'Í': 0xd6, 'Î': 0xd7,
  'Ó': 0xe0, 'Ô': 0xe2, 'Ò': 0xe3, 'Ú': 0xe9, '°': 0xf8, '·': 0xfa
}

function encode(text) {
  const bytes = []
  // Los montos formateados traen espacios "duros" (como en "$ 21.000").
  for (const ch of String(text ?? '').replace(/[  ]/g, ' ')) {
    const code = ch.charCodeAt(0)
    if (code < 0x80) bytes.push(code)
    else bytes.push(CP850[ch] ?? 0x3f) // '?' si no existe en la tabla
  }
  return bytes
}

export class Ticket {
  constructor() {
    this.bytes = [0x1b, 0x40, 0x1b, 0x74, 0x02] // inicializar + tabla PC850
  }

  raw(...b) {
    this.bytes.push(...b)
    return this
  }

  text(s) {
    this.bytes.push(...encode(s))
    return this
  }

  line(s = '') {
    return this.text(s).raw(0x0a)
  }

  align(where) {
    return this.raw(0x1b, 0x61, { left: 0, center: 1, right: 2 }[where])
  }

  bold(on) {
    return this.raw(0x1b, 0x45, on ? 1 : 0)
  }

  // 'normal', 'tall' (doble alto), 'big' (doble alto y ancho)
  size(kind) {
    return this.raw(0x1d, 0x21, { normal: 0x00, tall: 0x01, big: 0x11 }[kind])
  }

  // Texto largo partido en renglones, cada uno con la sangría indicada.
  wrap(text, indent = '', columns = COLUMNS) {
    const room = columns - indent.length
    let current = ''
    for (const w of String(text).split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${w}` : w
      if (next.length > room && current) {
        this.line(indent + current)
        current = w
      } else {
        current = next
      }
    }
    if (current) this.line(indent + current.slice(0, room))
    return this
  }

  separator() {
    return this.line('-'.repeat(COLUMNS))
  }

  // Texto a la izquierda y monto a la derecha. Si no entra, el texto
  // sigue en el renglón de abajo.
  pair(left, right, columns = COLUMNS) {
    const r = String(right)
    const room = columns - r.length - 1
    const words = String(left).split(' ')
    const lines = []
    let current = ''
    for (const w of words) {
      const next = current ? `${current} ${w}` : w
      if (next.length > room && current) {
        lines.push(current)
        current = w
      } else {
        current = next
      }
    }
    lines.push(current)
    lines.forEach((l, i) => {
      if (i === lines.length - 1) this.line(l.slice(0, room).padEnd(room) + ' ' + r)
      else this.line(l)
    })
    return this
  }

  // Imagen en blanco y negro (ej. el logo). raster: { width, height, data }
  // con 8 puntos por byte, fila por fila (ver lib/logo.js).
  image(raster) {
    const bytesPerRow = Math.ceil(raster.width / 8)
    this.raw(0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, raster.height & 0xff, raster.height >> 8)
    for (const b of raster.data) this.bytes.push(b)
    return this
  }

  // Corta el papel después de avanzar un poco (para que el corte no
  // quede pegado al texto).
  cut() {
    return this.raw(0x1d, 0x56, 0x42, 0x03)
  }

  toBase64() {
    let s = ''
    for (const b of this.bytes) s += String.fromCharCode(b)
    return btoa(s)
  }
}
