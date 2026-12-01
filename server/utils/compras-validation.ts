import { z } from 'zod'
import {
  alicuotasCompra, calcularCompra, camposMonto, camposTexto, conceptos, montoMaximoCompra,
  type CompraDatos, type RangoCompras
} from '~/utils/compras'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value: string) => {
  const date = new Date(value)
  return !value.startsWith('0000') && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
})

const rangeSchema = z.object({ desde: fecha, hasta: fecha })
  .refine(({ desde, hasta }: RangoCompras) => desde <= hasta)

const monto = z.number().finite().min(-montoMaximoCompra).max(montoMaximoCompra).refine((value: number) =>
  Number(value.toFixed(4)) === value
)

const tasa = z.number().finite().min(0).max(100).refine((value: number) =>
  Number(value.toFixed(4)) === value
)
const automatico = z.object({
  exento: monto.refine((value: number) => value >= 0),
  baseGeneral: monto.refine((value: number) => value >= 0),
  baseReducida: monto.refine((value: number) => value >= 0),
  baseAdicional: monto.refine((value: number) => value >= 0),
  concepto: z.enum(['FC', 'ND', 'NC']),
  calculo: z.object({ general: tasa, reducida: tasa, adicional: tasa, retencion: tasa })
}).refine(({ calculo, ...bases }) =>
  alicuotasCompra.every(({ tasa, base }) => !bases[base] || calculo[tasa] > 0)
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
  if (input && typeof input === 'object' && 'calculo' in input) {
    const result = automatico.safeParse(input)
    if (!result.success) {
      throw createError({
        statusCode: 400,
        message: 'Ingrese bases positivas y una tasa de IVA mayor que cero para cada base usada. Los porcentajes admiten hasta cuatro decimales.'
      })
    }
    const { calculo, concepto, ...bases } = result.data
    input = { ...input, ...calcularCompra(bases, calculo, concepto) }
  }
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
