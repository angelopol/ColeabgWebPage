export default defineEventHandler((event) => {
  if (getRequestURL(event).pathname.startsWith('/api/compras/')) {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
  }
})
