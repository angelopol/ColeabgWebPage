import { readFile } from 'node:fs/promises'
import sql from 'mssql'

const databaseEnv = (name, fallback = '') =>
  process.env[`NUXT_DB_${name}`] ?? process.env[`DB_${name}`] ?? fallback

const migrate = async () => {
  if (process.argv.includes('--vercel')) {
    const environment = process.env.VERCEL_ENV
    if (!environment) throw new Error('Habilite las variables de sistema de Vercel (VERCEL_ENV).')
    if (environment !== 'production') {
      console.log('Migración de ComprasIVA omitida fuera de producción.')
      return
    }
  }

  const config = {
    server: databaseEnv('SERVER'),
    port: Number(databaseEnv('PORT', '1433')),
    database: databaseEnv('NAME'),
    user: databaseEnv('USER'),
    password: databaseEnv('PASS'),
    options: {
      encrypt: databaseEnv('ENCRYPT', 'false') === 'true',
      trustServerCertificate: databaseEnv('TRUST_SERVER_CERTIFICATE', 'true') === 'true',
      enableArithAbort: true
    }
  }
  if (!config.server || !config.database || !config.user || !config.password) {
    throw new Error('Configure DB_SERVER, DB_NAME, DB_USER y DB_PASS para ejecutar la migración.')
  }
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('DB_PORT debe ser un puerto TCP válido.')
  }

  const migrations = ['20261201_create_compras_iva', '20261201_compras_offline', '20261216_compras_proveedores_fecha']
  const pool = new sql.ConnectionPool(config)
  try {
    await pool.connect()
    for (const name of migrations) {
      const migration = await readFile(new URL(`../server/migrations/${name}.sql`, import.meta.url), 'utf8')
      await pool.request().batch(migration)
      console.log(`Migración ${name} aplicada.`)
    }
  } catch (error) {
    const code = error.code || 'SQL'
    const details = error.number ? ` / ${error.number}` : ''
    throw new Error(`SQL Server rechazó la migración (${code}${details}). Revise la conexión y los permisos de la cuenta.`)
  } finally {
    await pool.close()
  }
}

migrate().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
