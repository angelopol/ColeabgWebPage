import { closeComprasSession } from '~/server/utils/compras-access'

export default defineEventHandler((event) => {
  closeComprasSession(event)
  return { granted: false }
})
