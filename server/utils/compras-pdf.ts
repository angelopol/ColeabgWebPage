import {
  camposMonto, columnasCompras, esMontoCompra, fechaDeReporte, gruposCompras,
  montoDeReporte, resumenCompras, tituloCompras, type ReporteCompras
} from '~/utils/compras'

const width = 1152
const height = 612
const margin = 20
const bodySize = 7.5
const lineHeight = 10
const scale = (width - margin * 2) / columnasCompras.reduce((sum, col) => sum + col.width, 0)
const widths = columnasCompras.map((col) => col.width * scale)
const positions = [margin]
for (const w of widths) positions.push(positions[positions.length - 1] + w)

// The report uses the PDF standard Helvetica fonts with WinAnsi encoding.
const ansi = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/gu, '?')

const measure = (text: string, size: number) => [...ansi(text).normalize('NFD').replace(/\p{M}/gu, '')]
  .reduce((sum, char) => {
    if ('MW@%'.includes(char)) return sum + 0.95
    if ('mw'.includes(char)) return sum + 0.85
    if ("ijlI.,:;!|\x27".includes(char)) return sum + 0.29
    if (' -/()'.includes(char)) return sum + 0.37
    return sum + (/[A-Z]/.test(char) ? 0.72 : 0.57)
  }, 0) * size

const wrap = (text: string, max: number, size: number) => {
  const lines: string[] = []
  let line = ''
  for (let word of text.trim().split(/\s+/)) {
    if (line && measure(`${line} ${word}`, size) > max) {
      lines.push(line)
      line = ''
    }
    while (measure(word, size) > max) {
      let count = 1
      while (count < word.length && measure(word.slice(0, count + 1), size) <= max) count++
      lines.push(word.slice(0, count))
      word = word.slice(count)
    }
    if (word) line += line ? ` ${word}` : word
  }
  return [...lines, line]
}

export const buildComprasPdf = (report: ReporteCompras) => {
  const pages: string[][] = []
  let page: string[] = []
  let y = 0
  const box = (x: number, top: number, w: number, h: number, gray: number) =>
    page.push(`${gray} g ${x.toFixed(2)} ${height - top - h} ${w.toFixed(2)} ${h} re f`)

  const text = (value: string, x: number, top: number, size = bodySize, bold = false, align = 'left') => {
    const advance = measure(value, size)
    const left = align === 'right' ? x - advance : align === 'center' ? x - advance / 2 : x
    const encoded = Buffer.from(ansi(value), 'latin1').toString('hex')
    page.push(`0 g BT /${bold ? 'FB' : 'FR'} ${size} Tf 1 0 0 1 ${left.toFixed(2)} ${height - top} Tm <${encoded}> Tj ET`)
  }

  const fit = (line: string, column: number, size: number) =>
    Math.min(size, size * (widths[column] - 6) / Math.max(1, measure(line, size)))

  const nextPage = () => {
    page = []
    pages.push(page)
    text(report.entidad.nombre, margin, 29, 12, true)
    text(report.entidad.direccion, margin, 40, 8)
    text(report.entidad.rif, margin, 50, 8)
    text(`Fecha de emisión: ${fechaDeReporte(report.emitido)}`, width - margin, 44, 8, false, 'right')
    text(tituloCompras, width / 2, 61, 13, true, 'center')
    text(`Desde el ${fechaDeReporte(report.desde)} hasta el ${fechaDeReporte(report.hasta)}`, width / 2, 75, 8, false, 'center')
    let start = 0
    for (const { label, span } of gruposCompras) {
      const x = positions[start]
      const w = positions[start + span] - x
      box(x, 84, w - 0.5, 14, 0.89)
      text(label, x + w / 2, 94, 7, true, 'center')
      start += span
    }
    columnasCompras.forEach(({ label }, i) => {
      box(positions[i], 98, widths[i] - 0.5, 24, 0.76)
      const lines = label.includes(' ') ? wrap(label, widths[i] - 6, 7) : [label]
      lines.forEach((line, lineIndex) =>
        text(line, positions[i] + 3, 108 + lineIndex * 9, fit(line, i, 7), true))
    })
    y = 124
  }

  nextPage()
  report.compras.forEach((compra, index) => {
    const cells = columnasCompras.map(({ key }, i) => {
      if (key === 'linea') return [String(index + 1)]
      if (esMontoCompra(key)) return [montoDeReporte(compra[key])]
      if (key === 'fechaOperacion') return [fechaDeReporte(compra.fechaOperacion || compra.fecha)]
      if (key !== 'proveedor' && compra[key].length <= 20) return [compra[key]]
      return wrap(compra[key], widths[i] - 6, bodySize)
    })
    const rowHeight = Math.max(1, ...cells.map((cell) => cell.length)) * lineHeight + 2
    if (y + rowHeight > height - margin) nextPage()
    if (index % 2) box(margin, y, width - margin * 2, rowHeight, 0.97)
    cells.forEach((lines, column) => {
      const right = esMontoCompra(columnasCompras[column].key)
      lines.forEach((line, index) => {
        text(line, right ? positions[column + 1] - 3 : positions[column] + 3,
          y + 8 + index * lineHeight, fit(line, column, bodySize), false, right ? 'right' : 'left')
      })
    })
    y += rowHeight
  })
  if (!report.compras.length) {
    text('Sin compras en este período.', margin + 3, y + 10)
    y += 16
  }
  if (y + 123 > height - margin) nextPage()
  box(margin, y, width - margin * 2, 15, 0.85)
  text('Totales del período', margin + 3, y + 10, bodySize, true)
  camposMonto.forEach(({ key }, i) => {
    const column = gruposCompras[0].span + i
    const value = montoDeReporte(report.totales[key])
    text(value, positions[column + 1] - 3, y + 10, fit(value, column, bodySize), true, 'right')
  })

  const summaryLeft = width - margin - 420
  const right = [summaryLeft + 257, summaryLeft + 337, width - margin - 4]
  y += 29
  box(summaryLeft, y, 420, 14, 0.76)
  text('Resumen del período', summaryLeft + 4, y + 10, bodySize, true)
  const summaryColumns = ['Base / exento', 'IVA', 'IVA retenido']
  summaryColumns.forEach((label, i) => text(label, right[i], y + 10, bodySize, true, 'right'))
  y += 14
  resumenCompras(report).forEach(({ label, base, iva, retenido }, index, rows) => {
    const total = index === rows.length - 1
    if (total) box(summaryLeft, y, 420, 14, 0.85)
    text(label, summaryLeft + 4, y + 10, bodySize, total)
    const metrics = [base, iva, retenido]
    metrics.forEach((value, i) => text(montoDeReporte(value), right[i], y + 10, bodySize, total, 'right'))
    y += 14
  })

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ]
  pages.forEach((commands, index) => {
    page = commands
    text(`Página ${index + 1} de ${pages.length}`, width - margin, 29, 8, false, 'right')
    const contents = commands.join('\n')
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /FR 3 0 R /FB 4 0 R >> >> /Contents ${6 + index * 2} 0 R >>`,
      `<< /Length ${contents.length} >>\nstream\n${contents}\nendstream`
    )
  })
  let output = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = output.length
    output += `${i + 1} 0 obj\n${object}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  const startXref = output.length
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`
  return Buffer.from(output, 'ascii')
}
