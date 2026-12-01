import { requireComprasAccess } from '~/server/utils/compras-access'
import { buildComprasPdf } from '~/server/utils/compras-pdf'
import { getComprasReport } from '~/server/utils/compras-report'
import { buildComprasXlsx } from '~/server/utils/compras-xlsx'

export default defineEventHandler(async (event) => {
  requireComprasAccess(event)
  const { formato, vista } = getQuery(event)
  if (formato !== 'pdf' && formato !== 'xlsx') {
    throw createError({ statusCode: 400, statusMessage: 'Formato de reporte inválido.' })
  }
  const report = await getComprasReport(event)
  const fileName = `libro-compras${report.ejemplo ? '-ejemplo' : ''}-${report.desde}-${report.hasta}.${formato}`
  const content = formato === 'pdf' ? buildComprasPdf(report) : await buildComprasXlsx(report)
  setResponseHeader(event, 'Content-Type', formato === 'pdf'
    ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  setResponseHeader(event, 'Content-Disposition', `${vista === '1' && formato === 'pdf' ? 'inline' : 'attachment'}; filename="${fileName}"`)
  return content
})
