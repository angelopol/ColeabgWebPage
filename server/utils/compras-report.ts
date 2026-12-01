import type { H3Event } from 'h3'
import { camposMonto, fechaLocalCompras, type ReporteCompras } from '~/utils/compras'
import { listCompras } from '~/server/utils/compras-repository'
import { parseRangoCompras } from '~/server/utils/compras-validation'
import { requireComprasAccess } from '~/server/utils/compras-access'

export const getComprasReport = async (event: H3Event): Promise<ReporteCompras> => {
  requireComprasAccess(event)
  const rango = parseRangoCompras(getQuery(event))
  const compras = await listCompras(rango)
  const totales = Object.fromEntries(camposMonto.map(({ key }) => [
    key,
    Number(compras.reduce((sum, compra) => sum + BigInt(Math.round(compra[key] * 10000)), BigInt(0))) / 10000
  ])) as ReporteCompras['totales']

  return {
    ...rango, compras, totales, emitido: fechaLocalCompras(),
    entidad: {
      nombre: 'COLEGIO DE ABOGADOS DEL ESTADO CARABOBO',
      rif: 'J-07534479-0',
      direccion: 'Autopista Valencia Pto. Cabello - Las Clavellinas'
    }
  }
}
