export const camposDocumento = [
  { key: 'fechaOperacion', label: 'Fecha', width: 49, max: 10, required: true },
  { key: 'rif', label: 'RIF proveedor', width: 69, max: 24, required: true },
  { key: 'proveedor', label: 'Razón social', width: 145, max: 200, required: true },
  { key: 'factura', label: 'N.º factura', width: 63, max: 60 },
  { key: 'nota', label: 'Doc. ND/NC', width: 58, max: 60 },
  { key: 'control', label: 'N.º control', width: 60, max: 60 },
  { key: 'afectado', label: 'Doc. afectado', width: 63, max: 60 }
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
export const camposTexto = [
  ...camposDocumento,
  { key: 'fecha', max: 10, required: true },
  { key: 'concepto', max: 12, required: true },
  campoComprobante
] as const
export const conceptos = [
  { key: 'FC', label: 'Factura' },
  { key: 'ND', label: 'Nota de débito' },
  { key: 'NC', label: 'Nota de crédito' }
] as const

export type CompraDatos = Record<(typeof camposTexto)[number]['key'], string>
  & Record<(typeof camposMonto)[number]['key'], number>
export type BasesCompra = Pick<CompraDatos, 'exento' | 'baseGeneral' | 'baseReducida' | 'baseAdicional'>
export type TasasCompra = { general: number; reducida: number; adicional: number; retencion: number }
export type Compra = CompraDatos & { id: string; revision?: string }
export type ProveedorCompra = Pick<CompraDatos, 'rif' | 'proveedor'>
export type RangoCompras = { desde: string; hasta: string }
export type ReporteCompras = RangoCompras & {
  compras: Compra[]
  totales: Record<(typeof camposMonto)[number]['key'], number>
  entidad: { nombre: string; rif: string; direccion: string }
  emitido: string
}

export const construirReporteCompras = (rango: RangoCompras, compras: Compra[]): ReporteCompras => ({
  ...rango,
  compras,
  totales: Object.fromEntries(camposMonto.map(({ key }) => [
    key, Number(compras.reduce((sum, compra) => sum + BigInt(Math.round(compra[key] * 10000)), BigInt(0))) / 10000
  ])) as ReporteCompras['totales'],
  emitido: fechaLocalCompras(),
  entidad: {
    nombre: 'COLEGIO DE ABOGADOS DEL ESTADO CARABOBO',
    rif: 'J-07534479-0',
    direccion: 'Autopista Valencia Pto. Cabello - Las Clavellinas'
  }
})

export const alicuotasCompra = [
  { tasa: 'general', base: 'baseGeneral', iva: 'ivaGeneral', label: 'General' },
  { tasa: 'reducida', base: 'baseReducida', iva: 'ivaReducido', label: 'Reducida' },
  { tasa: 'adicional', base: 'baseAdicional', iva: 'ivaAdicional', label: 'Adicional' }
] as const

export const tasasInicialesCompra: TasasCompra = { general: 16, reducida: 8, adicional: 0, retencion: 0 }
export const montoMaximoCompra = 99999999999.9999

const unidadesDeMonto = (value: number) => Math.round(value * 10000)

// Round each percentage calculation to cents, with credit notes signed afterward.
const aplicarTasa = (monto: number, tasa: number) => {
  const product = BigInt(unidadesDeMonto(monto)) * BigInt(unidadesDeMonto(tasa))
  const scale = BigInt(100000000)
  return Number((product + scale / BigInt(2)) / scale) / 100
}

export const calcularCompra = (bases: BasesCompra, tasas: TasasCompra, concepto: string) => {
  const ivaGeneral = aplicarTasa(bases.baseGeneral, tasas.general)
  const ivaReducido = aplicarTasa(bases.baseReducida, tasas.reducida)
  const ivaAdicional = aplicarTasa(bases.baseAdicional, tasas.adicional)
  const ivaRetenido = aplicarTasa(ivaGeneral + ivaReducido + ivaAdicional, tasas.retencion)
  const total = [
    bases.exento, bases.baseGeneral, bases.baseReducida, bases.baseAdicional,
    ivaGeneral, ivaReducido, ivaAdicional
  ].reduce((sum, value) => sum + unidadesDeMonto(value), 0) / 10000

  const montos = { ...bases, ivaGeneral, ivaReducido, ivaAdicional, ivaRetenido, total }
  if (concepto === 'NC') {
    for (const { key } of camposMonto) montos[key] = -montos[key] || 0
  }
  return montos
}

export const tituloCompras = 'Libro de compras I.V.A.'
export const columnasCompras = [
  { key: 'linea', label: 'N.º', width: 24 },
  ...camposDocumento,
  ...camposMonto.map((campo) => ({ ...campo, width: 69 })),
  campoComprobante
] as const

export const gruposCompras = [
  { label: 'Documento y proveedor', span: camposDocumento.length + 1 },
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
