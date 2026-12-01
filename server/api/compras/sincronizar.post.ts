import { z } from 'zod'
import { requireComprasAccess } from '~/server/utils/compras-access'
import { syncCompra } from '~/server/utils/compras-repository'
import { parseCompra } from '~/server/utils/compras-validation'

const operationSchema = z.object({
  operationId: z.string().uuid(),
  id: z.string().uuid(),
  kind: z.enum(['create', 'update', 'delete']),
  revision: z.string().regex(/^[0-9a-f]{16}$/i).optional(),
  after: z.string().uuid().optional(),
  compra: z.unknown().optional()
}).refine(({ kind, after, revision }) => kind === 'create' ? !after && !revision : Boolean(after || revision))

export default defineEventHandler(async (event) => {
  requireComprasAccess(event)
  const parsed = operationSchema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, message: 'Cambio pendiente inválido.' })
  const { compra, ...operation } = parsed.data
  const result = await syncCompra({
    ...operation,
    compra: operation.kind === 'delete' ? undefined : parseCompra(compra)
  })
  if (result.conflict) {
    throw createError({
      statusCode: 409,
      message: 'Esta compra cambió en el servidor mientras trabajabas sin conexión.',
      data: { revision: result.revision }
    })
  }
  return { revision: result.revision }
})
