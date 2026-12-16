<script setup lang="ts">
import {
  calcularCompra, camposMonto, camposTexto, conceptos, construirReporteCompras, fechaDeReporte, fechaLocalCompras,
  montoDeReporte, montoMaximoCompra, type Compra, type ProveedorCompra, type RangoCompras, type ReporteCompras
} from '~/utils/compras'
import { abrirAlmacenCompras, guardarPeriodoCompras, leerPeriodoCompras, type CompraEntrada } from '~/utils/compras-offline'

definePageMeta({ fullWidth: true })
useHead({ title: 'Libro de compras | Colegio de Abogados', meta: [{ name: 'robots', content: 'noindex' }] })

const today = fechaLocalCompras()
const [year, month] = today.split('-')
const monthRange = {
  desde: `${year}-${month}-01`,
  hasta: new Date(Date.UTC(Number(year), Number(month), 0)).toISOString().slice(0, 10)
}
const filters = reactive({ ...monthRange })
const granted = ref(false)
const checking = ref(true)
const busy = ref(false)
const password = ref('')
const listing = ref<ReporteCompras | null>(null)
const error = ref('')
const feedback = ref('')
const dialogError = ref('')
const modal = ref<'editor' | 'delete' | 'report' | null>(null)
const selected = ref<Compra | null>(null)
const suppliers = ref<ProveedorCompra[]>([])
const search = ref('')
const activeRange = ref<RangoCompras>({ ...monthRange })
const complete = ref(false)
const connected = ref(true)
const offlineReady = ref(false)
const storageAvailable = ref(false)
const syncing = ref(false)
type AlmacenCompras = Awaited<ReturnType<typeof abrirAlmacenCompras>>
let store: AlmacenCompras | undefined
type Queue = Awaited<ReturnType<AlmacenCompras['read']>>['queue']
const queue = ref<Queue>([])
let registration: ServiceWorkerRegistration | undefined
let channel: BroadcastChannel | undefined
let timer: ReturnType<typeof setInterval> | undefined
let mounted = false
const pendingIds = computed(() => new Set(queue.value.map(({ id }) => id)))
const problems = computed(() => queue.value.filter(({ problem }) => problem))
const retryable = computed(() => {
  const blocked = new Set(problems.value.map(({ id }) => id))
  return queue.value.some(({ id }) => !blocked.has(id))
})
const canExport = computed(() => connected.value && !queue.value.length)

const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const rows = computed(() => {
  const term = normalize(search.value.trim())
  return (listing.value?.compras || []).filter((compra) =>
    !term || normalize([compra.proveedor, compra.rif, compra.factura, compra.nota, compra.control].join(' ')).includes(term)
  ).slice().reverse()
})
const metrics = computed(() => {
  if (!listing.value) return []
  const { compras, totales } = listing.value
  return [
    { label: 'Documentos', value: String(compras.length) },
    { label: 'Total con IVA', value: `Bs. ${montoDeReporte(totales.total)}` },
    { label: 'IVA total', value: `Bs. ${montoDeReporte(totales.ivaGeneral + totales.ivaReducido + totales.ivaAdicional)}` },
    { label: 'IVA retenido', value: `Bs. ${montoDeReporte(totales.ivaRetenido)}` }
  ]
})

const documento = (compra: Compra) => compra.concepto === 'FC' ? compra.factura : compra.nota
const tipoDocumento = (compra: Compra) => conceptos.find(({ key }) => key === compra.concepto)?.label || compra.concepto

const closeModal = () => {
  modal.value = null
  selected.value = null
  dialogError.value = ''
}
const resetSession = () => {
  closeModal()
  granted.value = false
  listing.value = null
  suppliers.value = []
  queue.value = []
  complete.value = false
  search.value = ''
  Object.assign(filters, monthRange)
}
const expired = () => {
  resetSession()
  error.value = 'Tu sesión expiró. Ingresa la contraseña para continuar.'
}

const perform = async (action: () => Promise<void>, fallback: string, accessAction = false) => {
  if (busy.value) return
  busy.value = true
  error.value = ''
  dialogError.value = ''
  feedback.value = ''
  try {
    await action()
  } catch (issue) {
    const response = issue as { statusCode?: number; status?: number; data?: { statusMessage?: string; message?: string } }
    const status = response.statusCode || response.status
    if (!accessAction && status === 401) {
      expired()
    } else {
      const message = status && (status < 500 || status === 503)
        ? response.data?.message || response.data?.statusMessage || fallback
        : fallback
      if (modal.value === 'editor' || modal.value === 'delete') dialogError.value = message
      else error.value = message
    }
  } finally {
    busy.value = false
  }
}

const loadLocal = async () => {
  if (!granted.value || !store) return
  if (!(Number(await store.session()) > Date.now())) {
    expired()
    return
  }
  // An earlier response must not paint over a period selected while IndexedDB was reading.
  const current = activeRange.value
  const data = await store.read(current)
  if (!granted.value || current !== activeRange.value) return
  queue.value = data.queue
  suppliers.value = data.suppliers
  complete.value = data.complete
  listing.value = construirReporteCompras(current, data.records)
}
const loadRemote = async (range: RangoCompras) => {
  if (!navigator.onLine) {
    connected.value = false
    return
  }
  let status: number
  try {
    if (store) status = await store.refresh(range)
    else {
      const [report, catalog] = await Promise.all([
        $fetch<ReporteCompras>('/api/compras/reporte', { query: range, retry: 0, timeout: 10000 }),
        $fetch<ProveedorCompra[]>('/api/compras/proveedores', { retry: 0, timeout: 10000 })
      ])
      if (activeRange.value.desde === range.desde && activeRange.value.hasta === range.hasta) {
        listing.value = report
        suppliers.value = Array.isArray(catalog) ? catalog : []
        complete.value = true
      }
      status = 200
    }
  } catch (issue) {
    if ((issue as { statusCode?: number }).statusCode === 401) expired()
    connected.value = false
    return
  }
  if (status === 401) {
    expired()
    return
  }
  connected.value = status === 200
}
const load = async () => {
  activeRange.value = { ...filters }
  guardarPeriodoCompras(activeRange.value)
  await loadLocal()
  await loadRemote(activeRange.value)
  await loadLocal()
}
const refresh = () => perform(load, 'No se pudo cargar el libro de compras.')

const registerRetry = async () => {
  const background = (registration as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined)?.sync
  if (background && store && granted.value && retryable.value) {
    await background.register(store.syncTag).catch(() => {})
  }
}
const synchronize = async () => {
  if (!granted.value || !store || syncing.value || !navigator.onLine) return
  syncing.value = true
  try {
    const result = await store.synchronize()
    if (result === 'locked') expired()
    else if (result === 'retry') connected.value = false
    else {
      await loadRemote(activeRange.value)
      if (!mounted) return
    }
    await loadLocal()
    await registerRetry()
  } catch {
    error.value = 'No se pudo leer la cola de compras de este dispositivo.'
  } finally {
    syncing.value = false
  }
}
const changed = () => void loadLocal().catch(() => {
  error.value = 'No se pudo leer el libro guardado en este dispositivo.'
})
const online = () => {
  if (store) void synchronize()
  else if (granted.value) void loadRemote(activeRange.value)
}
const offline = () => {
  connected.value = false
  void registerRetry()
}
const visible = () => {
  if (document.visibilityState !== 'visible') return
  changed()
  if (!connected.value || retryable.value) online()
}
const prepareWorker = async () => {
  if (import.meta.dev || !('serviceWorker' in navigator)) return
  const worker = await navigator.serviceWorker.register('/compras-sw.js?v=3', {
    scope: '/compras', updateViaCache: 'none'
  })
  if (worker.active) registration = worker
  else registration = await navigator.serviceWorker.ready
  offlineReady.value = true
  await registerRetry()
}

const disableStorage = () => {
  store = undefined
  storageAvailable.value = false
  offlineReady.value = false
  channel?.close()
  channel = undefined
}

const prepareStorage = async () => {
  try {
    const local = await abrirAlmacenCompras()
    if (!mounted) return
    store = local
    storageAvailable.value = true
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(store.name)
      channel.onmessage = changed
    }
  } catch {
    disableStorage()
  }
}

const restoreLocalAccess = async (expiresAt?: number | null) => {
  try {
    if (!store) return
    if (expiresAt !== undefined) await store.setSession(expiresAt)
    else granted.value = Number(await store.session()) > Date.now()
    await loadLocal()
  } catch {
    disableStorage()
  }
}

onMounted(async () => {
  mounted = true
  connected.value = navigator.onLine
  Object.assign(filters, leerPeriodoCompras() || monthRange)
  activeRange.value = { ...filters }
  window.addEventListener('online', online)
  window.addEventListener('offline', offline)
  document.addEventListener('visibilitychange', visible)
  timer = setInterval(() => {
    changed()
    if (!connected.value || retryable.value) online()
  }, 15000)
  const storage = prepareStorage()
  const status = navigator.onLine
    ? await $fetch<{ granted: boolean; expiresAt: number | null }>('/api/compras/acceso', {
        retry: 0, timeout: 5000, cache: 'no-store'
      }).catch(() => undefined)
    : undefined
  await storage
  if (!mounted) return
  if (store) void prepareWorker().catch(() => {})
  connected.value = Boolean(status)
  granted.value = status?.granted === true
  await restoreLocalAccess(status ? status.granted ? status.expiresAt : null : undefined)
  checking.value = false
  if (granted.value) online()
  else if (!connected.value) {
    error.value = 'Conéctate a internet para iniciar o renovar el acceso en este dispositivo.'
  }
})

onBeforeUnmount(() => {
  mounted = false
  window.removeEventListener('online', online)
  window.removeEventListener('offline', offline)
  document.removeEventListener('visibilitychange', visible)
  if (timer) clearInterval(timer)
  channel?.close()
})

const login = async () => {
  await perform(async () => {
    const response = await $fetch<{ expiresAt: number }>('/api/compras/acceso', {
      method: 'POST', body: { password: password.value }, timeout: 5000
    })
    connected.value = true
    password.value = ''
    granted.value = true
    await restoreLocalAccess(response.expiresAt)
    online()
  }, 'No se pudo verificar el acceso. Comprueba tu conexión y vuelve a intentar.', true)
}

const openEditor = (compra: Compra | null = null) => {
  selected.value = compra
  dialogError.value = ''
  modal.value = 'editor'
}

const save = (record: CompraEntrada) =>
  perform(async () => {
    if (store && !(Number(await store.session()) > Date.now())) return expired()
    if (!store && !connected.value) throw new Error('Sin conexión no se puede guardar en este navegador. Conéctate e intenta de nuevo.')
    const previous = selected.value
    const id = previous?.id || crypto.randomUUID()
    const { calculo, ...values } = record
    const snapshot = { ...values, id }
    delete (snapshot as Compra).revision
    for (const { key } of camposTexto) snapshot[key] = values[key].trim()
    if (calculo) Object.assign(snapshot, calcularCompra(values, calculo, values.concepto))
    if (camposMonto.some(({ key }) => Math.abs(snapshot[key]) > montoMaximoCompra)) {
      dialogError.value = 'El total o alguno de los importes supera el máximo permitido.'
      return
    }
    if (store) {
      await store.enqueue({ id, kind: previous ? 'update' : 'create', revision: previous?.revision, compra: record, snapshot })
    } else {
      await $fetch(previous ? `/api/compras/registros/${id}` : '/api/compras/registros', {
        method: previous ? 'PUT' : 'POST', body: record, retry: 0, timeout: 10000
      })
    }
    closeModal()
    feedback.value = store
      ? previous ? 'Cambios guardados en este dispositivo.' : 'Compra guardada en este dispositivo.'
      : previous ? 'Cambios guardados.' : 'Compra registrada.'
    const { desde, hasta } = activeRange.value
    filters.desde = record.fechaOperacion < desde ? record.fechaOperacion : desde
    filters.hasta = record.fechaOperacion > hasta ? record.fechaOperacion : hasta
    activeRange.value = { ...filters }
    guardarPeriodoCompras(activeRange.value)
    search.value = ''
    if (store) {
      await loadLocal()
      void registerRetry()
      online()
    } else await loadRemote(activeRange.value)
  }, 'No se pudo guardar la compra en este dispositivo.')

const remove = () => perform(async () => {
  if (store && !(Number(await store.session()) > Date.now())) return expired()
  if (!store && !connected.value) throw new Error('Sin conexión no se puede eliminar en este navegador. Conéctate e intenta de nuevo.')
  if (!selected.value) return
  const snapshot = { ...selected.value }
  if (store) await store.enqueue({ id: snapshot.id, kind: 'delete', revision: snapshot.revision, snapshot })
  else await $fetch(`/api/compras/registros/${snapshot.id}`, { method: 'DELETE', retry: 0, timeout: 10000 })
  closeModal()
  feedback.value = store ? 'Eliminación guardada en este dispositivo.' : 'Compra eliminada.'
  if (store) {
    await loadLocal()
    void registerRetry()
    online()
  } else await loadRemote(activeRange.value)
}, 'No se pudo guardar la eliminación en este dispositivo.')

const discard = (id: string) => perform(async () => {
  if (!store) return
  if (!window.confirm('¿Descartar los cambios pendientes de esta compra en este dispositivo?')) return
  await store.discard(id)
  await loadLocal()
  online()
}, 'No se pudieron descartar los cambios pendientes.')

const preview = async (range: RangoCompras) => {
  if (!granted.value) return null
  if (!store) {
    if (!connected.value) return null
    try {
      const report = await $fetch<ReporteCompras>('/api/compras/reporte', {
        query: range, retry: 0, timeout: 10000
      })
      return { report, complete: true }
    } catch (issue) {
      if ((issue as { statusCode?: number }).statusCode === 401) expired()
      connected.value = false
      return null
    }
  }
  if (connected.value) await loadRemote(range)
  if (!granted.value) return null
  const data = await store.read(range)
  return { report: construirReporteCompras(range, data.records), complete: data.complete }
}
</script>

<template>
  <section class="w-full space-y-5" :class="{ 'mx-auto max-w-[76rem]': !granted }">
    <p v-if="checking" class="panel" role="status">Verificando acceso…</p>
    <form v-else-if="!granted" class="max-w-md space-y-4 rounded-2xl bg-white p-5 text-slate-900 shadow-panel sm:p-6" @submit.prevent="login">
      <h1 class="text-2xl text-vino-900">Acceso de contabilidad</h1>
      <label class="block text-sm font-semibold">
        Contraseña
        <input v-model="password" class="compras-field" type="password" autocomplete="current-password" maxlength="200" required />
      </label>
      <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{{ error }}</p>
      <button class="compras-action compras-action-primary w-full" type="submit" :disabled="busy">{{ busy ? 'Verificando…' : 'Ingresar' }}</button>
    </form>

    <template v-else>
      <div class="overflow-hidden rounded-2xl bg-white text-slate-900 shadow-panel">
        <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-4 py-5 sm:px-6">
          <h1 class="text-2xl font-semibold text-vino-900">Compras del Colegio</h1>
          <div class="flex flex-wrap gap-2">
            <button class="compras-action" type="button" :disabled="busy" @click="modal = 'report'">Generar reporte</button>
            <button class="compras-action compras-action-primary" type="button" :disabled="busy" @click="openEditor()">Registrar compra</button>
          </div>
        </div>

        <div class="space-y-4 bg-slate-50 px-4 py-5 sm:px-6">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" aria-live="polite">
            <strong>{{ connected ? 'En línea' : 'Trabajando sin conexión' }}</strong>
            <span v-if="syncing">Sincronizando…</span>
            <span v-else-if="queue.length === 1">1 cambio pendiente</span>
            <span v-else-if="queue.length">{{ queue.length }} cambios pendientes</span>
            <span v-else>Sin cambios pendientes</span>
            <span v-if="!storageAvailable" class="text-amber-900">Este navegador requiere conexión para guardar compras.</span>
            <span v-else class="text-slate-600">{{ offlineReady ? 'Disponible para reabrir sin conexión' : 'Preparando la reapertura sin conexión…' }}</span>
            <button v-if="retryable && !syncing && connected" class="font-semibold text-vino-800 underline" type="button" @click="synchronize">Sincronizar ahora</button>
          </div>
          <form class="grid items-end gap-2 sm:max-w-xl sm:grid-cols-[1fr_1fr_auto]" @submit.prevent="refresh">
            <label class="min-w-0 text-sm font-semibold">Desde
              <input v-model="filters.desde" class="compras-field" type="date" :max="filters.hasta" :disabled="busy" required />
            </label>
            <label class="min-w-0 text-sm font-semibold">Hasta
              <input v-model="filters.hasta" class="compras-field" type="date" :min="filters.desde" :disabled="busy" required />
            </label>
            <button class="compras-action" type="submit" :disabled="busy">{{ busy && !modal ? 'Consultando…' : 'Consultar' }}</button>
          </form>
          <p v-if="error" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">{{ error }}</p>
          <p v-if="feedback" class="rounded-lg bg-verde-50 p-3 text-sm text-verde-900" role="status">{{ feedback }}</p>
          <p v-if="listing && !complete" class="text-sm text-amber-900" role="status">Solo se muestran las compras guardadas en este dispositivo para el período.</p>
          <ul v-if="problems.length" class="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950" aria-label="Cambios que requieren revisión">
            <li v-for="entry in problems" :key="entry.operationId">
              <strong>{{ documento(entry.snapshot) }} · {{ entry.snapshot.proveedor }}.</strong> {{ entry.problem }}
              <button class="ml-2 font-semibold underline" type="button" :disabled="busy" @click="discard(entry.id)">Descartar cambios locales</button>
            </li>
          </ul>
          <dl v-if="listing" class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div v-for="metric in metrics" :key="metric.label" class="rounded-xl border border-slate-200 bg-white p-3">
              <dt class="text-sm text-slate-600">{{ metric.label }}</dt>
              <dd class="mt-1 break-words text-base font-bold tabular-nums">{{ metric.value }}</dd>
            </div>
          </dl>
        </div>

        <div v-if="listing" class="border-t border-slate-200">
          <div class="flex flex-wrap items-end justify-between gap-3 px-4 py-4 sm:px-6">
            <p class="text-sm text-slate-600">{{ fechaDeReporte(listing.desde) }} al {{ fechaDeReporte(listing.hasta) }}</p>
            <label v-if="listing.compras.length" class="block w-full text-sm font-semibold sm:max-w-xs">Buscar en el período
              <input v-model="search" class="compras-field" type="search" placeholder="Proveedor, RIF o documento" />
            </label>
          </div>
          <table v-if="rows.length" class="w-full table-fixed text-left text-sm sm:table-auto" aria-label="Compras registradas">
            <thead class="border-y border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th class="hidden px-3 py-3 md:table-cell md:pl-6" scope="col">Fecha de operación</th>
                <th class="w-[40%] px-3 py-3 sm:w-auto sm:pl-6 md:pl-3" scope="col">Proveedor</th>
                <th class="hidden px-3 py-3 sm:table-cell" scope="col">Documento</th>
                <th class="w-[32%] px-1 py-3 text-right sm:w-auto sm:px-3" scope="col">Total (Bs.)</th>
                <th class="w-[28%] py-3 pl-1 pr-3 text-right sm:w-auto sm:px-6" scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              <tr v-for="compra in rows" :key="compra.id" class="hover:bg-slate-50">
                <td class="hidden whitespace-nowrap px-3 py-3 md:table-cell md:pl-6">{{ fechaDeReporte(compra.fechaOperacion || compra.fecha) }}</td>
                <td class="break-words px-3 py-3 sm:pl-6 md:pl-3">
                  <p class="font-semibold">{{ compra.proveedor }}</p>
                  <p class="text-sm text-slate-600">{{ compra.rif }}</p>
                  <p v-if="pendingIds.has(compra.id)" class="text-sm font-medium text-amber-900">Pendiente de sincronizar</p>
                  <p class="mt-1 text-sm text-slate-600 sm:hidden">{{ documento(compra) }} · {{ fechaDeReporte(compra.fechaOperacion || compra.fecha) }}</p>
                </td>
                <td class="hidden break-all px-3 py-3 sm:table-cell">
                  <p class="font-medium">{{ documento(compra) }}</p>
                  <p class="text-sm text-slate-600">{{ tipoDocumento(compra) }}<span class="md:hidden"> · {{ fechaDeReporte(compra.fechaOperacion || compra.fecha) }}</span></p>
                  <p v-if="compra.fechaOperacion && compra.fechaOperacion !== compra.fecha" class="text-sm text-slate-600">
                    Emisión {{ fechaDeReporte(compra.fecha) }}
                  </p>
                </td>
                <td class="break-all px-1 py-3 text-right font-semibold tabular-nums sm:whitespace-nowrap sm:px-3">{{ montoDeReporte(compra.total) }}</td>
                <td class="py-2 pl-1 pr-3 text-right sm:px-6">
                  <div class="flex flex-col items-end justify-end gap-x-4 sm:flex-row">
                    <button class="min-h-11 font-semibold text-vino-800 underline decoration-vino-300 underline-offset-4 disabled:opacity-50" type="button" :disabled="busy" @click="openEditor(compra)">Editar</button>
                    <button class="min-h-11 font-medium text-red-800 underline decoration-red-300 underline-offset-4 disabled:opacity-50" type="button" :disabled="busy" @click="selected = compra; modal = 'delete'">Eliminar</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="px-4 pb-8 pt-4 text-center text-sm text-slate-600" role="status">
            {{ listing.compras.length ? 'No hay coincidencias para la búsqueda.' : 'No hay compras registradas en este período.' }}
          </p>
        </div>
      </div>

      <AppComprasEditor v-if="modal === 'editor'" :compra="selected" :proveedores="suppliers" :today="today" :busy="busy" :error="dialogError" @close="closeModal" @save="save" />
      <AppComprasDialogoReporte v-if="modal === 'report'" :range="activeRange" :consultar="preview" :can-export="canExport" @close="closeModal" />
      <AppComprasModal v-if="modal === 'delete' && selected" title="Eliminar compra" :busy="busy" @close="closeModal">
        <div class="space-y-4 px-4 py-5 sm:px-6">
          <p>¿Eliminar el documento <strong>{{ documento(selected) }}</strong> de <strong>{{ selected.proveedor }}</strong>?</p>
          <p v-if="dialogError" class="rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{{ dialogError }}</p>
          <div class="flex flex-wrap justify-end gap-2">
            <button class="compras-action" type="button" :disabled="busy" @click="closeModal">Cancelar</button>
            <button class="compras-action !border-red-800 !bg-red-800 !text-white hover:!bg-red-900" type="button" :disabled="busy" @click="remove">
              {{ busy ? 'Eliminando…' : 'Eliminar compra' }}
            </button>
          </div>
        </div>
      </AppComprasModal>
    </template>
  </section>
</template>
