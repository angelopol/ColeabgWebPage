SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @lockResult int;
  EXEC @lockResult = sys.sp_getapplock
    @Resource = 'cab.ComprasIVA.schema', @LockMode = 'Exclusive',
    @LockOwner = 'Transaction', @LockTimeout = 10000;
  IF @lockResult < 0 THROW 50002, 'No se pudo bloquear el esquema de ComprasIVA.', 1;

  IF COL_LENGTH('dbo.ComprasIVA', 'revision') IS NULL
    ALTER TABLE dbo.ComprasIVA ADD revision ROWVERSION NOT NULL;

  IF OBJECT_ID('dbo.ComprasIVASync', 'U') IS NULL
    CREATE TABLE dbo.ComprasIVASync (
      operationId UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_ComprasIVASync PRIMARY KEY,
      compraId UNIQUEIDENTIFIER NOT NULL,
      revision VARCHAR(16) NULL
    );
  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
