import archiver from 'archiver'
import {
  camposMonto, columnasCompras, esMontoCompra, fechaDeReporte, gruposCompras,
  resumenCompras, tituloCompras, type ReporteCompras
} from '~/utils/compras'

const xml = (text: string) =>
  text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships'
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const column = (index: number) => String.fromCharCode(65 + index)
const excelDate = (date: string) => {
  const serial = Date.parse(date) / 86400000 + 25569
  // Excel reserves serial 60 for the fictitious 1900-02-29.
  return serial >= 61 ? serial : serial - 1
}

const styles = `<styleSheet xmlns="${spreadsheet}">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0.00##"/>
    <numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="15"/><name val="Arial"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFC4C4C4"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECECEC"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="9">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="1" fillId="3" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

export const buildComprasXlsx = async (report: ReporteCompras) => {
  const rows: string[] = []
  const merges: string[] = []
  const row = (cells: string[], height = 14) => rows.push(
    `<row r="${rows.length + 1}" ht="${height}" customHeight="1">${cells.join('')}</row>`
  )
  const cell = (index: number, value: string | number, style = 0, formula?: string) => {
    const start = `<c r="${column(index)}${rows.length + 1}" s="${style}"`
    return typeof value === 'number'
      ? `${start}>${formula ? `<f>${formula}</f>` : ''}<v>${value}</v></c>`
      : `${start} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`
  }
  const merge = (from: number, to: number) => {
    const n = rows.length + 1
    merges.push(`${column(from)}${n}:${column(to)}${n}`)
  }
  const titleRow = (value: string, style = 0, height = 14) => {
    merge(0, 18)
    row([cell(0, value, style)], height)
  }

  merge(0, 12)
  merge(13, 18)
  row([cell(0, report.entidad.nombre, 6), cell(13, `Emisión: ${fechaDeReporte(report.emitido)}`)])
  titleRow(`${report.entidad.rif} · ${report.entidad.direccion}`)
  titleRow(report.ejemplo ? `${tituloCompras} (ejemplo)` : tituloCompras, 5, 23)
  titleRow(`Desde el ${fechaDeReporte(report.desde)} hasta el ${fechaDeReporte(report.hasta)}`, 6)

  let first = 0
  row(gruposCompras.flatMap(({ label, span }) => {
    const start = first
    first += span
    merge(start, first - 1)
    return Array.from({ length: span }, (_, offset) => cell(start + offset, offset ? '' : label, 1))
  }), 18)
  row(columnasCompras.map(({ label }, index) => cell(index, label, 1)), 30)
  const firstData = rows.length + 1
  report.compras.forEach((compra, line) => {
    row(columnasCompras.map(({ key }, index) => {
      if (key === 'linea') return cell(index, line + 1)
      if (key === 'fecha' && compra.fecha >= '1900-01-01') return cell(index, excelDate(compra.fecha), 3)
      if (esMontoCompra(key)) return cell(index, compra[key], 2)
      return cell(index, key === 'fecha' ? fechaDeReporte(compra.fecha) : compra[key], 7)
    }), Math.max(14, Math.ceil(compra.proveedor.length / 29) * 13,
      ...(['factura', 'nota', 'control', 'afectado', 'comprobante'] as const)
        .map((key) => Math.ceil(compra[key].length / 12) * 13)))
  })
  if (!report.compras.length) titleRow('Sin compras en este período.')
  const lastData = firstData + report.compras.length - 1
  const totalsRow = rows.length + 1
  merge(0, 8)
  row([cell(0, 'Totales del período', 8), ...camposMonto.map(({ key }, index) => {
    const n = index + 9
    const formula = report.compras.length ? `ROUND(SUM(${column(n)}${firstData}:${column(n)}${lastData}),4)` : undefined
    return cell(n, report.totales[key], 4, formula)
  })])
  row([])
  merge(6, 8)
  row([cell(6, 'Resumen del período', 1), cell(9, 'Base / exento', 1), cell(10, 'IVA', 1), cell(11, 'IVA retenido', 1)], 20)
  const bases = ['K', 'L', 'N', 'P']
  const taxes = ['', 'M', 'O', 'Q']
  const summaryStart = rows.length + 1
  resumenCompras(report).forEach(({ label, base, iva, retenido }, index) => {
    merge(6, 8)
    const total = index === bases.length
    const style = total ? 4 : 2
    row([
      cell(6, label, total ? 8 : 0),
      cell(9, Number(base.toFixed(4)), style, total ? `ROUND(SUM(J${summaryStart}:J${summaryStart + 3}),4)` : `${bases[index]}${totalsRow}`),
      cell(10, Number(iva.toFixed(4)), style, total ? `ROUND(SUM(K${summaryStart}:K${summaryStart + 3}),4)` : taxes[index] ? `${taxes[index]}${totalsRow}` : undefined),
      cell(11, retenido, style, total ? `R${totalsRow}` : undefined)
    ])
  })

  const archive = archiver('zip', { zlib: { level: 6 } })
  const files: Record<string, string> = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${spreadsheet}" xmlns:r="${relationships}"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Libro de compras" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'Libro de compras'!$1:$6</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relationships}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${spreadsheet}">
      <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
      <sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="6" topLeftCell="A7" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A7" sqref="A7"/></sheetView></sheetViews>
      <cols>${columnasCompras.map(({ width }, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(5, Math.round(width / 5))}" customWidth="1"/>`).join('')}</cols>
      <sheetData>${rows.join('')}</sheetData>
      ${report.compras.length ? `<autoFilter ref="A6:S${lastData}"/>` : ''}
      <mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>
      <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/>
      <pageSetup paperSize="8" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
    </worksheet>`
  }
  const output = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    archive.on('data', (chunk: Buffer) => chunks.push(chunk))
    archive.once('error', reject)
    archive.once('end', () => resolve(Buffer.concat(chunks)))
  })
  for (const [name, contents] of Object.entries(files)) archive.append(declaration + contents, { name })
  archive.finalize().catch((error: Error) => archive.destroy(error))
  return output
}
