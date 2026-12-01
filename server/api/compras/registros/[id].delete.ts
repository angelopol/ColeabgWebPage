import { requireComprasAccess } from '~/server/utils/compras-access'
import { deleteCompra } from '~/server/utils/compras-repository'
import { parseCompraId } from '~/server/utils/compras-validation'

export default defineEventHandler((event) => {
  requireComprasAccess(event)
  return deleteCompra(parseCompraId(getRouterParam(event, 'id')))
})
