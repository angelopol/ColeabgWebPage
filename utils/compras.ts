export const camposDocumento = [
  { key: 'fecha', label: 'Fecha', width: 49, max: 10, required: true },
  { key: 'concepto', label: 'Concepto', width: 41, max: 12, required: true },
  { key: 'factura', label: 'N.º factura', width: 63, max: 60 },
  { key: 'nota', label: 'Doc. ND/NC', width: 58, max: 60 },
  { key: 'control', label: 'N.º control', width: 60, max: 60 },
  { key: 'afectado', label: 'Doc. afectado', width: 63, max: 60 },
  { key: 'rif', label: 'RIF', width: 57, max: 24, required: true },
  { key: 'proveedor', label: 'Razón social', width: 145, max: 200, required: true }
] as const

export const camposMonto = [
  { key: 'total', label: 'Total con IVA' },
  { key: 'exento', label: 'Exento' },
  { key: 'baseGeneral', label: 'Base general' },
  { key: 'ivaGeneral', label: 'IVA general' },
  { key: 'baseReducida', label: 'Base reducida' },
  { key: 'ivaReducido', label: 'IVA reducido' },
  { key: 'baseAdicional', label: 'Base adicional' },
  { key: 'ivaAdicional', label: 'IVA adicional' },
  { key: 'ivaRetenido', label: 'IVA recibido / retenido' }
] as const

export const campoComprobante = {
  key: 'comprobante', label: 'N.º comprobante', width: 73, max: 60
} as const
export const camposTexto = [...camposDocumento, campoComprobante] as const
export const conceptos = [
  { key: 'FC', label: 'Factura' },
  { key: 'ND', label: 'Nota de débito' },
  { key: 'NC', label: 'Nota de crédito' }
] as const

export type CompraDatos = Record<(typeof camposTexto)[number]['key'], string>
  & Record<(typeof camposMonto)[number]['key'], number>
export type Compra = CompraDatos & { id: string }
export type RangoCompras = { desde: string; hasta: string }
export type ReporteCompras = RangoCompras & {
  compras: Compra[]
  totales: Record<(typeof camposMonto)[number]['key'], number>
  entidad: { nombre: string; rif: string; direccion: string }
  emitido: string
  ejemplo: boolean
}

export const tituloCompras = 'Libro de compras I.V.A.'
export const columnasCompras = [
  { key: 'linea', label: 'N.º', width: 24 },
  ...camposDocumento,
  ...camposMonto.map((campo) => ({ ...campo, width: 69 })),
  campoComprobante
] as const

export const gruposCompras = [
  { label: 'Documento y proveedor', span: 9 },
  { label: 'Compras', span: 2 },
  { label: 'Alícuota general', span: 2 },
  { label: 'Alícuota reducida', span: 2 },
  { label: 'Alícuota adicional', span: 2 },
  { label: 'Retenciones', span: 2 }
] as const

export const fechaLocalCompras = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' }).format(new Date())

export const fechaDeReporte = (fecha: string) => fecha.split('-').reverse().join('/')

const formatoMonto = new Intl.NumberFormat('es-VE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4
})
export const montoDeReporte = (valor: number) => formatoMonto.format(valor)

export const esMontoCompra = (key: string): key is (typeof camposMonto)[number]['key'] =>
  camposMonto.some((campo) => campo.key === key)

export const resumenCompras = ({ totales: t }: ReporteCompras) => [
  { label: 'Compras no gravadas', base: t.exento, iva: 0, retenido: 0 },
  { label: 'Alícuota general', base: t.baseGeneral, iva: t.ivaGeneral, retenido: 0 },
  { label: 'Alícuota reducida', base: t.baseReducida, iva: t.ivaReducido, retenido: 0 },
  { label: 'Alícuota adicional', base: t.baseAdicional, iva: t.ivaAdicional, retenido: 0 },
  {
    label: 'Total general',
    base: t.exento + t.baseGeneral + t.baseReducida + t.baseAdicional,
    iva: t.ivaGeneral + t.ivaReducido + t.ivaAdicional,
    retenido: t.ivaRetenido
  }
]
