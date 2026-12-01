import { requireComprasAccess } from '~/server/utils/compras-access'
import { saveCompra } from '~/server/utils/compras-repository'
import { parseCompra } from '~/server/utils/compras-validation'

export default defineEventHandler(async (event) => {
  requireComprasAccess(event)
  const result = await saveCompra(parseCompra(await readBody(event)))
  setResponseStatus(event, 201)
  return result
})
