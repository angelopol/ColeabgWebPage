SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @lockResult int;
  EXEC @lockResult = sys.sp_getapplock
    @Resource = 'cab.ComprasIVA.schema', @LockMode = 'Exclusive',
    @LockOwner = 'Transaction', @LockTimeout = 10000;
  IF @lockResult < 0 THROW 50004, 'No se pudo bloquear el esquema de ComprasIVA.', 1;

  -- NULL conserva la fecha histórica y la revisión de las compras ya descargadas.
  IF COL_LENGTH('dbo.ComprasIVA', 'fechaOperacion') IS NULL
    ALTER TABLE dbo.ComprasIVA ADD fechaOperacion DATE NULL;

  IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('dbo.ComprasIVA') AND name = 'IX_ComprasIVA_fechaOperacion'
  )
    EXEC(N'CREATE INDEX IX_ComprasIVA_fechaOperacion ON dbo.ComprasIVA (fechaOperacion, creada, id);');

  IF OBJECT_ID('dbo.ComprasIVAProveedores', 'U') IS NULL
  BEGIN
    CREATE TABLE dbo.ComprasIVAProveedores (
      claveRif NVARCHAR(24) NOT NULL CONSTRAINT PK_ComprasIVAProveedores PRIMARY KEY,
      rif NVARCHAR(24) NOT NULL,
      proveedor NVARCHAR(200) NOT NULL
    );

    WITH disponibles AS (
      SELECT rif, proveedor, claveRif,
        ROW_NUMBER() OVER (PARTITION BY claveRif ORDER BY creada DESC, id DESC) AS orden
      FROM dbo.ComprasIVA
      CROSS APPLY (VALUES (UPPER(REPLACE(REPLACE(REPLACE(rif, N' ', N''), N'-', N''), N'.', N'')))) claves(claveRif)
      WHERE claveRif <> N'' AND proveedor <> N''
    )
    INSERT INTO dbo.ComprasIVAProveedores (claveRif, rif, proveedor)
    SELECT claveRif, rif, proveedor FROM disponibles WHERE orden = 1;
  END;

  EXEC(N'
    CREATE OR ALTER TRIGGER dbo.TR_ComprasIVA_Proveedores ON dbo.ComprasIVA
    AFTER INSERT, UPDATE AS
    BEGIN
      SET NOCOUNT ON;
      WITH cambios AS (
        SELECT i.rif, i.proveedor, claveRif,
          ROW_NUMBER() OVER (PARTITION BY claveRif ORDER BY i.creada DESC, i.id DESC) AS orden
        FROM inserted i
        LEFT JOIN deleted d ON d.id = i.id
        CROSS APPLY (VALUES (UPPER(REPLACE(REPLACE(REPLACE(i.rif, N'' '', N''''), N''-'', N''''), N''.'', N'''')))) claves(claveRif)
        WHERE claveRif <> N'''' AND i.proveedor <> N''''
          AND (d.id IS NULL OR i.rif <> d.rif OR i.proveedor <> d.proveedor)
      )
      MERGE dbo.ComprasIVAProveedores WITH (HOLDLOCK) AS destino
      USING (SELECT claveRif, rif, proveedor FROM cambios WHERE orden = 1) AS origen
      ON destino.claveRif = origen.claveRif
      WHEN MATCHED THEN UPDATE SET rif = origen.rif, proveedor = origen.proveedor
      WHEN NOT MATCHED THEN INSERT (claveRif, rif, proveedor)
        VALUES (origen.claveRif, origen.rif, origen.proveedor);
    END;
  ');
  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
