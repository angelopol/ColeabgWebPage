import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

const cookie = 'cab_compras_access'
const maxAge = 90 * 24 * 60 * 60
const path = '/api/compras'

const credentials = (event: H3Event) => {
  const config = useRuntimeConfig(event)
  const password = String(config.comprasPassword || '')
  const secret = String(config.sessionSecret || '')
  if (!password || !secret || ['change-this-secret', 'change-this-secret-now'].includes(secret)) {
    return null
  }
  return { password, secret }
}

const sign = (value: string, secret: string) =>
  createHmac('sha256', secret).update(value).digest()

const sessionSignature = (expires: string, config: { password: string; secret: string }) =>
  createHmac('sha256', config.secret)
    .update(`cab-compras:${expires}:${config.password}`)
    .digest()

export const openComprasSession = (event: H3Event, password: string) => {
  const config = credentials(event)
  if (!config) {
    throw createError({ statusCode: 503, statusMessage: 'El acceso al libro de compras no está configurado.' })
  }
  if (!timingSafeEqual(sign(password, config.secret), sign(config.password, config.secret))) {
    throw createError({ statusCode: 401, statusMessage: 'Contraseña incorrecta.' })
  }

  const expires = String(Math.floor(Date.now() / 1000) + maxAge)
  setCookie(event, cookie, `${expires}.${sessionSignature(expires, config).toString('base64url')}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production' || getRequestURL(event).protocol === 'https:',
    path,
    maxAge
  })
  return Number(expires) * 1000
}

export const comprasAccessExpiration = (event: H3Event) => {
  const token = getCookie(event, cookie)
  const config = credentials(event)
  if (!config || !token || !/^\d{10,}\.[\w-]{43}$/.test(token)) return null

  const [expires, signature] = token.split('.')
  if (Number(expires) <= Math.floor(Date.now() / 1000)) return null
  return timingSafeEqual(Buffer.from(signature, 'base64url'), sessionSignature(expires, config))
    ? Number(expires) * 1000 : null
}

export const requireComprasAccess = (event: H3Event) => {
  if (!comprasAccessExpiration(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Ingrese la contraseña del libro de compras.' })
  }
}

export const closeComprasSession = (event: H3Event) => deleteCookie(event, cookie, {
  path,
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production' || getRequestURL(event).protocol === 'https:'
})
