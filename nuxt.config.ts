import { defineNuxtConfig } from 'nuxt/config'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default defineNuxtConfig({
  compatibilityDate: '2025-01-15',
  modules: ['@nuxtjs/tailwindcss'],
  css: ['~/assets/css/main.postcss'],
  devtools: { enabled: true },
  app: {
    head: {
      title: 'Colegio de Abogados del Estado Carabobo',
      meta: [
        {
          name: 'description',
          content:
            'Plataforma oficial para consultas de operaciones, solvencias y asistencia de trabajadores.'
        },
        {
          name: 'theme-color',
          content: '#5f213e'
        }
      ],
      link: [
        {
          rel: 'icon',
          type: 'image/png',
          href: '/favicon.png'
        },
        {
          rel: 'apple-touch-icon',
          href: '/logo.png'
        }
      ]
    }
  },
  runtimeConfig: {
    sessionSecret: process.env.NUXT_SESSION_SECRET || 'change-this-secret',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpSecure: (process.env.SMTP_SECURE || 'true') === 'true',
    supportEmail: process.env.SUPPORT_EMAIL || process.env.SMTP_USER || '',
    dbUser: process.env.DB_USER || '',
    dbPass: process.env.DB_PASS || '',
    dbServer: process.env.DB_SERVER || '',
    dbPort: Number(process.env.DB_PORT || 1433),
    dbName: process.env.DB_NAME || '',
    solvenciaPassword: process.env.SOLVENCIA_PSSWD || '',
    soportePassword: process.env.SOPORTE_PSSWD || '',
    comprasPassword: '',
    dbEncrypt: (process.env.DB_ENCRYPT || 'false') === 'true',
    dbTrustServerCertificate:
      (process.env.DB_TRUST_SERVER_CERTIFICATE || 'true') === 'true',
    public: {
      appName: 'Colegio de Abogados del Estado Carabobo'
    }
  },
  nitro: {
    routeRules: {
      '/api/**': { cors: true },
      '/api/compras/**': { cors: false }
    }
  },
  hooks: {
    async 'nitro:build:public-assets'(nitro) {
      if (nitro.options.dev) return
      const directory = nitro.options.output.publicDir
      const clientDirectory = join(directory, '_nuxt')
      const assets = (await readdir(clientDirectory, { recursive: true }))
        .filter((file) => /\.(?:m?js|css|woff2?|json)$/.test(file))
        .map((file) => '/_nuxt/' + file.replace(/\\/g, '/'))
        .sort()
      const staticFiles = [
        '/compras-offline-db.js', '/manifest-compras.json', '/logo.png', '/favicon.png',
        '/canchabeisbol.jpg', '/domo.jpg', '/entrada.jpg', '/piscina.jpg', '/salonestudiosjuridicos.jpg'
      ]
      const hash = createHash('sha256').update(assets.join('\n'))
      for (const file of [...staticFiles, '/compras-sw.js']) hash.update(await readFile(join(directory, file)))
      const urls = [...assets, ...staticFiles.map((file) => file === '/compras-offline-db.js' ? file + '?v=3' : file)]
      const manifest = { version: hash.digest('hex').slice(0, 16), urls }
      await writeFile(join(directory, 'compras-offline-assets.js'), 'self.comprasOfflineAssets = ' + JSON.stringify(manifest) + '\n')
    }
  },
  typescript: {
    strict: true
  }
})
