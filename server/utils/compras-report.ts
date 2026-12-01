import type { H3Event } from 'h3'
import { construirReporteCompras, type ReporteCompras } from '~/utils/compras'
import { listCompras } from '~/server/utils/compras-repository'
import { parseRangoCompras } from '~/server/utils/compras-validation'
import { requireComprasAccess } from '~/server/utils/compras-access'

export const getComprasReport = async (event: H3Event): Promise<ReporteCompras> => {
  requireComprasAccess(event)
  const rango = parseRangoCompras(getQuery(event))
  return construirReporteCompras(rango, await listCompras(rango))
}
