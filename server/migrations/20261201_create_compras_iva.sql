SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
  BEGIN TRANSACTION;

  DECLARE @lockResult int;
  EXEC @lockResult = sys.sp_getapplock
    @Resource = 'cab.ComprasIVA.schema',
    @LockMode = 'Exclusive',
    @LockOwner = 'Transaction',
    @LockTimeout = 10000;
  IF @lockResult < 0 THROW 50001, 'No se pudo bloquear el esquema de ComprasIVA.', 1;

  IF OBJECT_ID('dbo.ComprasIVA', 'U') IS NULL
  BEGIN
    CREATE TABLE dbo.ComprasIVA (
      id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_ComprasIVA PRIMARY KEY,
      creada DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
      fecha DATE NOT NULL,
      concepto NVARCHAR(12) NOT NULL,
      factura NVARCHAR(60) NOT NULL,
      nota NVARCHAR(60) NOT NULL,
      control NVARCHAR(60) NOT NULL,
      afectado NVARCHAR(60) NOT NULL,
      rif NVARCHAR(24) NOT NULL,
      proveedor NVARCHAR(200) NOT NULL,
      comprobante NVARCHAR(60) NOT NULL,
      total DECIMAL(15,4) NOT NULL,
      exento DECIMAL(15,4) NOT NULL,
      baseGeneral DECIMAL(15,4) NOT NULL,
      ivaGeneral DECIMAL(15,4) NOT NULL,
      baseReducida DECIMAL(15,4) NOT NULL,
      ivaReducido DECIMAL(15,4) NOT NULL,
      baseAdicional DECIMAL(15,4) NOT NULL,
      ivaAdicional DECIMAL(15,4) NOT NULL,
      ivaRetenido DECIMAL(15,4) NOT NULL
    );
  END;

  IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('dbo.ComprasIVA', 'U') AND name = 'IX_ComprasIVA_fecha'
  )
    CREATE INDEX IX_ComprasIVA_fecha ON dbo.ComprasIVA (fecha, creada, id);

  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
