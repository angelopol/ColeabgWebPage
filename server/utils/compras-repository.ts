import { randomUUID } from 'node:crypto'
import { dbRequest, sql } from '~/server/utils/db'
import { camposMonto, camposTexto, type Compra, type CompraDatos, type RangoCompras } from '~/utils/compras'

const fields = [...camposTexto, ...camposMonto].map(({ key }) => key)
const comprasRequest = () =>
  dbRequest().catch((error: unknown) => {
    const code = (error as { code?: string })?.code
    throw createError({
      statusCode: 503,
      message: code === 'ELOGIN'
        ? 'SQL Server rechazó las credenciales configuradas para la aplicación.'
        : 'El libro del Colegio no pudo conectarse a SQL Server.'
    })
  })
export const listCompras = async ({ desde, hasta }: RangoCompras) => {
  const request = await comprasRequest()
  request.input('desde', sql.Date, desde).input('hasta', sql.Date, hasta)
  const { recordset } = await request.query<Compra>(`
    SELECT id, CONVERT(varchar(10), fecha, 23) AS fecha,
      ${fields.filter((key) => key !== 'fecha').map((key) => `[${key}]`).join(', ')}
    FROM dbo.ComprasIVA
    WHERE fecha BETWEEN @desde AND @hasta
    ORDER BY fecha, creada, id
  `)
  return recordset
}

export const saveCompra = async (compra: CompraDatos, id?: string) => {
  const request = await comprasRequest()
  const target = id || randomUUID()
  request.input('id', sql.UniqueIdentifier, target)
  for (const { key, max } of camposTexto) {
    request.input(key, key === 'fecha' ? sql.Date : sql.NVarChar(max), compra[key])
  }
  for (const { key } of camposMonto) request.input(key, sql.Decimal(15, 4), compra[key])

  const { recordset } = await request.query<{ id: string }>(id
    ? `UPDATE dbo.ComprasIVA SET ${fields.map((key) => `[${key}] = @${key}`).join(', ')}
       OUTPUT inserted.id WHERE id = @id`
    : `INSERT INTO dbo.ComprasIVA (id, ${fields.map((key) => `[${key}]`).join(', ')})
       OUTPUT inserted.id VALUES (@id, ${fields.map((key) => `@${key}`).join(', ')})`)
  if (!recordset.length) throw createError({ statusCode: 404, statusMessage: 'No se encontró la compra.' })
  return { id: recordset[0].id }
}

export const deleteCompra = async (id: string) => {
  const request = await comprasRequest()
  request.input('id', sql.UniqueIdentifier, id)
  const { recordset } = await request.query('DELETE FROM dbo.ComprasIVA OUTPUT deleted.id WHERE id = @id')
  if (!recordset.length) throw createError({ statusCode: 404, statusMessage: 'No se encontró la compra.' })
  return { ok: true }
}
