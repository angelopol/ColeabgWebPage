import { randomUUID } from 'node:crypto'
import { dbRequest, sql, type DbRequest } from '~/server/utils/db'
import { camposMonto, camposTexto, type Compra, type CompraDatos, type ProveedorCompra, type RangoCompras } from '~/utils/compras'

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
      CONVERT(varchar(16), CONVERT(binary(8), revision), 2) AS revision,
      CONVERT(varchar(10), COALESCE(fechaOperacion, fecha), 23) AS fechaOperacion,
      ${fields.filter((key) => key !== 'fecha' && key !== 'fechaOperacion').map((key) => `[${key}]`).join(', ')}
    FROM dbo.ComprasIVA
    WHERE fechaOperacion BETWEEN @desde AND @hasta
       OR (fechaOperacion IS NULL AND fecha BETWEEN @desde AND @hasta)
    ORDER BY COALESCE(fechaOperacion, fecha), creada, id
  `)
  return recordset
}

export const listProveedoresCompras = async () => {
  const request = await comprasRequest()
  const { recordset } = await request.query<ProveedorCompra>(
    'SELECT rif, proveedor FROM dbo.ComprasIVAProveedores ORDER BY proveedor, rif'
  )
  return recordset
}

const bindCompra = (request: DbRequest, compra?: CompraDatos) => {
  for (const { key, max } of camposTexto) {
    const isDate = key === 'fecha' || key === 'fechaOperacion'
    request.input(key, isDate ? sql.Date : sql.NVarChar(max), compra?.[key] ?? null)
  }
  for (const { key } of camposMonto) request.input(key, sql.Decimal(15, 4), compra?.[key] ?? null)
}

export const saveCompra = async (compra: CompraDatos, id?: string) => {
  const request = await comprasRequest()
  const target = id || randomUUID()
  request.input('id', sql.UniqueIdentifier, target)
  bindCompra(request, compra)

  const statement = id
    ? `UPDATE dbo.ComprasIVA SET ${fields.map((key) => `[${key}] = @${key}`).join(', ')}
       OUTPUT inserted.id INTO @changed WHERE id = @id`
    : `INSERT INTO dbo.ComprasIVA (id, ${fields.map((key) => `[${key}]`).join(', ')})
       OUTPUT inserted.id INTO @changed VALUES (@id, ${fields.map((key) => `@${key}`).join(', ')})`
  const { recordset } = await request.query<{ id: string }>(`
    SET NOCOUNT ON;
    DECLARE @changed TABLE (id uniqueidentifier);
    ${statement};
    SELECT id FROM @changed;
  `)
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

export const syncCompra = async (operation: {
  operationId: string
  id: string
  kind: 'create' | 'update' | 'delete'
  revision?: string
  after?: string
  compra?: CompraDatos
}) => {
  const request = await comprasRequest()
  request.input('operationId', sql.UniqueIdentifier, operation.operationId)
    .input('id', sql.UniqueIdentifier, operation.id)
    .input('kind', sql.VarChar(6), operation.kind)
    .input('revision', sql.NVarChar(16), operation.revision || null)
    .input('after', sql.UniqueIdentifier, operation.after || null)
  bindCompra(request, operation.compra)

  const { recordset } = await request.query<{ conflict: boolean; revision: string | null }>(`
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
      BEGIN TRANSACTION;
      DECLARE @resource nvarchar(255) = CONCAT('cab.ComprasIVA.sync:', CONVERT(varchar(36), @id));
      DECLARE @lockResult int;
      EXEC @lockResult = sys.sp_getapplock
        @Resource = @resource, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
      IF @lockResult < 0 THROW 50003, 'No se pudo bloquear la compra para sincronizar.', 1;

      IF EXISTS (SELECT 1 FROM dbo.ComprasIVASync WHERE operationId = @operationId AND compraId = @id)
      BEGIN
        COMMIT TRANSACTION;
        SELECT CAST(0 AS bit) AS conflict,
          CASE WHEN DATALENGTH(revision) = 8 THEN CONVERT(varchar(16), CONVERT(binary(8), revision), 2)
            ELSE revision END AS revision
        FROM dbo.ComprasIVASync WHERE operationId = @operationId;
        RETURN;
      END;

      DECLARE @current varchar(16), @legacy nvarchar(16), @expected nvarchar(16) = @revision;
      SELECT @current = CONVERT(varchar(16), CONVERT(binary(8), revision), 2),
        @legacy = CONVERT(varchar(16), revision, 2)
      FROM dbo.ComprasIVA WITH (UPDLOCK, HOLDLOCK) WHERE id = @id;
      IF @after IS NOT NULL
      BEGIN
        SET @expected = NULL;
        SELECT @expected = revision FROM dbo.ComprasIVASync WHERE operationId = @after AND compraId = @id;
      END;

      DECLARE @matches bit = 0;
      IF CONVERT(varbinary(32), UPPER(@expected)) = CONVERT(varbinary(32), CONVERT(nvarchar(16), @current))
         OR CONVERT(varbinary(32), @expected) = CONVERT(varbinary(32), @legacy)
        SET @matches = 1;
      IF (@kind = 'create' AND @current IS NOT NULL)
         OR (@kind = 'update' AND @matches = 0)
         OR (@kind = 'delete' AND @current IS NOT NULL AND @matches = 0)
      BEGIN
        COMMIT TRANSACTION;
        SELECT CAST(1 AS bit) AS conflict, @current AS revision;
        RETURN;
      END;

      DECLARE @changed TABLE (revision varchar(16));
      IF @kind = 'create'
        INSERT INTO dbo.ComprasIVA (id, ${fields.map((key) => `[${key}]`).join(', ')})
        OUTPUT CONVERT(varchar(16), CONVERT(binary(8), inserted.revision), 2) INTO @changed
        VALUES (@id, ${fields.map((key) => `@${key}`).join(', ')});
      ELSE IF @kind = 'update'
        UPDATE dbo.ComprasIVA SET ${fields.map((key) => `[${key}] = @${key}`).join(', ')}
        OUTPUT CONVERT(varchar(16), CONVERT(binary(8), inserted.revision), 2) INTO @changed WHERE id = @id;
      ELSE
        DELETE FROM dbo.ComprasIVA WHERE id = @id;

      DECLARE @newRevision varchar(16) = (SELECT revision FROM @changed);
      INSERT INTO dbo.ComprasIVASync (operationId, compraId, revision) VALUES (@operationId, @id, @newRevision);
      COMMIT TRANSACTION;
      SELECT CAST(0 AS bit) AS conflict, @newRevision AS revision;
    END TRY
    BEGIN CATCH
      IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
      THROW;
    END CATCH;
  `)
  return recordset[0]
}
