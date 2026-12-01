import { requireComprasAccess } from '~/server/utils/compras-access'
import { saveCompra } from '~/server/utils/compras-repository'
import { parseCompra, parseCompraId } from '~/server/utils/compras-validation'

export default defineEventHandler(async (event) => {
  requireComprasAccess(event)
  const id = parseCompraId(getRouterParam(event, 'id'))
  return saveCompra(parseCompra(await readBody(event)), id)
})
