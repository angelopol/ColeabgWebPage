import { comprasAccessExpiration } from '~/server/utils/compras-access'

export default defineEventHandler((event) => {
  const expiresAt = comprasAccessExpiration(event)
  return { granted: Boolean(expiresAt), expiresAt }
})
