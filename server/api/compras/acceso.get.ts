import { hasComprasAccess } from '~/server/utils/compras-access'

export default defineEventHandler((event) => ({ granted: hasComprasAccess(event) }))
