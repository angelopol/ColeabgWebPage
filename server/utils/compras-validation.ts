import { z } from 'zod'
import { camposMonto, camposTexto, conceptos, type CompraDatos, type RangoCompras } from '~/utils/compras'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value: string) => {
  const date = new Date(value)
  return !value.startsWith('0000') && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
})

const rangeSchema = z.object({ desde: fecha, hasta: fecha })
  .refine(({ desde, hasta }: RangoCompras) => desde <= hasta)

const monto = z.number().finite().min(-99999999999.9999).max(99999999999.9999).refine((value: number) =>
  Number(value.toFixed(4)) === value
)

const compraSchema = z.object({
  ...Object.fromEntries(camposTexto.map((campo) => [
    campo.key, z.string().trim().min('required' in campo ? 1 : 0).max(campo.max)
  ])),
  ...Object.fromEntries(camposMonto.map(({ key }) => [key, monto])),
  fecha,
  concepto: z.enum(conceptos.map(({ key }) => key) as ['FC', 'ND', 'NC'])
}).refine((compra: CompraDatos) => compra.concepto === 'FC' ? compra.factura : compra.nota)

export const parseRangoCompras = (input: unknown): RangoCompras => {
  const result = rangeSchema.safeParse(input)
  if (!result.success) {
    throw createError({ statusCode: 400, statusMessage: 'Indique un rango de fechas válido.' })
  }
  return result.data
}

export const parseCompra = (input: unknown): CompraDatos => {
  const result = compraSchema.safeParse(input)
  if (!result.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Revise la fecha, el proveedor, el RIF, el número de factura o nota y los montos con hasta cuatro decimales.'
    })
  }
  return result.data
}

export const parseCompraId = (value: string | undefined): string => {
  if (!value || !z.string().uuid().safeParse(value).success) {
    throw createError({ statusCode: 400, statusMessage: 'Compra inválida.' })
  }
  return value
}
