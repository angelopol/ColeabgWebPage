import { requireComprasAccess } from '~/server/utils/compras-access'
import { listProveedoresCompras } from '~/server/utils/compras-repository'

export default defineEventHandler(async (event) => {
  requireComprasAccess(event)
  return listProveedoresCompras()
})
