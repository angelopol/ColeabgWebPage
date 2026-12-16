import type { Compra, CompraDatos, ProveedorCompra, RangoCompras, TasasCompra } from '~/utils/compras'

export type CompraEntrada = CompraDatos & { calculo?: TasasCompra }

export type CambioCompra = {
  id: string
  kind: 'create' | 'update' | 'delete'
  revision?: string
  compra?: CompraEntrada
  snapshot: Compra
}

type EntradaPendiente = CambioCompra & { operationId: string; problem?: string }
type EstadoLibro = { queue: EntradaPendiente[]; records: Compra[]; suppliers: ProveedorCompra[]; complete: boolean }
type AlmacenCompras = {
  name: string
  syncTag: string
  session(): Promise<number | null | undefined>
  setSession(expiresAt: number | null): Promise<void>
  read(range: RangoCompras): Promise<EstadoLibro>
  enqueue(change: CambioCompra): Promise<void>
  discard(id: string): Promise<void>
  refresh(range: RangoCompras): Promise<number>
  synchronize(): Promise<'done' | 'retry' | 'locked'>
}

export const abrirAlmacenCompras = async () => {
  const moduleUrl = '/compras-offline-db.js?v=3'
  await import(/* @vite-ignore */ moduleUrl)
  const almacen = (globalThis as unknown as { comprasOffline: AlmacenCompras }).comprasOffline
  await almacen.session()
  return almacen
}

export const guardarPeriodoCompras = (range: RangoCompras) => {
  try { localStorage.setItem('cab-compras-periodo', JSON.stringify(range)) } catch {}
}

export const leerPeriodoCompras = (): RangoCompras | null => {
  try {
    const value = JSON.parse(localStorage.getItem('cab-compras-periodo') || 'null')
    const date = /^\d{4}-\d{2}-\d{2}$/
    return value && date.test(value.desde) && date.test(value.hasta) && value.desde <= value.hasta
      ? { desde: value.desde, hasta: value.hasta } : null
  } catch {
    return null
  }
}
