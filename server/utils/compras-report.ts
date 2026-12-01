import type { H3Event } from 'h3'
import { camposMonto, fechaLocalCompras, type ReporteCompras } from '~/utils/compras'
import comprasEjemplo from '~/server/data/compras-ejemplo.json'
import { listCompras } from '~/server/utils/compras-repository'
import { parseRangoCompras } from '~/server/utils/compras-validation'
import { requireComprasAccess } from '~/server/utils/compras-access'

export const getComprasReport = async (event: H3Event): Promise<ReporteCompras> => {
  requireComprasAccess(event)
  const query = getQuery(event)
  const rango = parseRangoCompras(query)
  const ejemplo = query.ejemplo === '1'
  const compras = ejemplo
    ? comprasEjemplo.filter(({ fecha }) => fecha >= rango.desde && fecha <= rango.hasta)
    : await listCompras(rango)
  const totales = Object.fromEntries(camposMonto.map(({ key }) => [
    key,
    Number(compras.reduce((sum, compra) => sum + BigInt(Math.round(compra[key] * 10000)), BigInt(0))) / 10000
  ])) as ReporteCompras['totales']

  return {
    ...rango, compras, totales, ejemplo, emitido: fechaLocalCompras(),
    entidad: ejemplo
      ? {
          nombre: 'BANADORA MARKET, C.A.',
          rif: 'J411837644',
          direccion: 'Calle 89, CC A4 nivel PB, local 01. Urb. Industrial Carabobo'
        }
      : {
          nombre: 'COLEGIO DE ABOGADOS DEL ESTADO CARABOBO',
          rif: 'J-07534479-0',
          direccion: 'Autopista Valencia Pto. Cabello - Las Clavellinas'
        }
  }
}
