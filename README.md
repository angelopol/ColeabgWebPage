# Coleabg Nuxt App (Migracion Full-Stack)

Aplicacion Nuxt 3 que reemplaza el sitio PHP legacy con:
- Backend API en `server/api/**`
- Frontend Vue 3 + Tailwind CSS
- Conexion directa a SQL Server
- Sesion segura por cookie firmada

## Estado de la migracion

### Flujo publico
- Inicio institucional: `pages/index.vue`
- Busqueda de operaciones por cedula/inpre: `pages/search/index.vue`
- Listado completo de operaciones SAFACT / SAACXC: `pages/operations/[cod].vue`
- Soporte: `pages/support.vue`

### Flujo de afiliados
- Login: `pages/auth/login.vue`
- Registro: `pages/auth/register.vue`
- Dashboard de operaciones recientes: `pages/dashboard.vue`
- Cambio de contrasena: `pages/auth/change-password.vue`

### Flujo de trabajadores
- Ingreso workers y asistencia: `pages/workers/index.vue`
- Geolocalizacion con reglas de campus y excepciones heredadas

### Flujo administrativo
- Resumen de incidencias y duplicados: `pages/admin/index.vue`
- Marcar NumeroD como resuelto
- Registrar solvencia
- Consultar asistencias por rango de fecha

## Endpoints principales

### Auth
- `POST /api/auth/login`
- `POST /api/auth/register`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/change-password`

### Operaciones y abogados
- `GET /api/lawyers/search`
- `GET /api/lawyers/details`
- `GET /api/operations/recent`
- `GET /api/operations/list`

### Acceso protegido de consulta
- `GET /api/solvencia/status`
- `POST /api/solvencia/access`

### Workers
- `POST /api/workers/login`
- `POST /api/workers/attendance/entry`
- `POST /api/workers/attendance/exit`

### Admin
- `GET /api/admin/overview`
- `GET /api/admin/diagnostics`
- `POST /api/admin/mark-solved`
- `POST /api/admin/solvency`
- `GET /api/admin/assists`

### Soporte
- `POST /api/contact`

### Libro de compras

- `/compras` abre el panel de contabilidad. Configure `NUXT_COMPRAS_PASSWORD`
  en el archivo local `.env` o en las variables de ejecución del servidor.
  El módulo necesita un `NUXT_SESSION_SECRET` propio.
- Vercel ejecuta la migración de `dbo.ComprasIVA` después de compilar y antes de
  publicar en Production. Mantenga habilitadas las variables de sistema de
  Vercel para que el comando pueda leer `VERCEL_ENV`. Si falla la migración,
  falla el despliegue. La cuenta de SQL Server configurada en Production
  necesita permisos para crear la tabla y su índice la primera vez.
- Para preparar una base local o de pruebas, ejecute `npm run migrate:compras`
  con las variables de conexión de esa base. Las compilaciones de Preview
  omiten la migración automática.
- Los registros nuevos calculan el IVA, la retención y el total a partir de
  las bases y los porcentajes indicados. Use el modo manual para ajustar los
  montos a un documento. El panel «Generar reporte» contiene la vista previa
  y las descargas del período seleccionado.
- Después del primer acceso con conexión, el módulo puede reabrirse desde la
  caché del navegador mientras siga vigente el acceso de contabilidad. Los
  períodos consultados y los cambios pendientes se conservan en IndexedDB.
  La app reintenta los envíos al recuperar conexión, y el service worker
  puede hacerlo con la app cerrada si el navegador ofrece Background Sync.
  Las exportaciones oficiales de PDF y Excel requieren conexión y que la
  cola esté sincronizada.

## Variables de entorno

Copiar `.env.example` y completar valores reales:
- `NUXT_SESSION_SECRET`
- `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`
- `SOLVENCIA_PSSWD` (clave unica para acceder al modulo de consulta de operaciones)
- `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`
- `SUPPORT_EMAIL`

## Arranque local

> En el entorno actual no hay Node/NPM instalados. Cuando tengas Node disponible:

```bash
npm install
npm run dev
```

## Instalacion de app por ruta principal

La instalacion ahora ofrece dos variantes principales segun la ruta donde abras la opcion de instalar del navegador:

1. `search`: abre la app en `/search` (manifiesto `public/manifest-search.json`).
2. `support`: abre la app en `/support` (manifiesto `public/manifest-support.json`).

Notas:

1. Si quieres instalar la app para soporte, entra primero en `/support` y luego usa "Instalar aplicacion" del navegador.
2. Si quieres instalar la app para consultas, entra primero en `/search` y luego instala.
3. Ambas variantes incluyen accesos directos a `search` y `support`.

## Notas tecnicas

- SQL Server se maneja desde `server/utils/db.ts` y `server/utils/repositories.ts`.
- Las contrasenas legacy en texto plano se auto-migran a hash bcrypt al iniciar sesion.
- La autenticacion usa cookie HTTP-only firmada (`server/utils/session.ts`).
- El acceso a consulta de operaciones usa clave `SOLVENCIA_PSSWD` y guarda cookie firmada por 90 dias.
- El diseno mantiene Tailwind pero con un sistema visual propio (sin plantilla generica).
