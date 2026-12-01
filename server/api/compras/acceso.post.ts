import { openComprasSession } from '~/server/utils/compras-access'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  if (typeof body?.password !== 'string' || !body.password || body.password.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Ingrese la contraseña.' })
  }
  const expiresAt = openComprasSession(event, body.password)
  return { granted: true, expiresAt }
})
