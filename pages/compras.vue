<script setup lang="ts">
import {
  conceptos, fechaDeReporte, fechaLocalCompras, montoDeReporte,
  type Compra, type CompraDatos, type ReporteCompras, type TasasCompra
} from '~/utils/compras'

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
const search = ref('')

const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const rows = computed(() => {
  const term = normalize(search.value.trim())
  return (listing.value?.compras || []).filter((compra) =>
    !term || normalize([compra.proveedor, compra.rif, compra.factura, compra.nota, compra.control].join(' ')).includes(term)
  ).slice().reverse()
})
const range = computed(() => listing.value
  ? { desde: listing.value.desde, hasta: listing.value.hasta }
  : { ...filters })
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
        ? response.data?.statusMessage || response.data?.message || fallback
        : fallback
      if (modal.value === 'editor' || modal.value === 'delete') dialogError.value = message
      else error.value = message
    }
  } finally {
    busy.value = false
  }
}

const load = async () => {
  listing.value = await $fetch<ReporteCompras>('/api/compras/reporte', { query: { ...filters } })
}
const refresh = () => perform(load, 'No se pudo cargar el libro de compras. Intenta nuevamente.')

onMounted(async () => {
  await perform(async () => {
    const status = await $fetch<{ granted: boolean }>('/api/compras/acceso')
    granted.value = status.granted
  }, 'No se pudo verificar el acceso.', true)
  checking.value = false
  if (granted.value) await refresh()
})

const login = async () => {
  await perform(async () => {
    await $fetch('/api/compras/acceso', { method: 'POST', body: { password: password.value } })
    password.value = ''
    granted.value = true
  }, 'No se pudo verificar la contraseña.', true)
  if (granted.value) await refresh()
}

const logout = () => perform(async () => {
  await $fetch('/api/compras/acceso', { method: 'DELETE' })
  resetSession()
}, 'No se pudo cerrar el acceso.', true)

const openEditor = (compra: Compra | null = null) => {
  selected.value = compra
  dialogError.value = ''
  modal.value = 'editor'
}

const save = (record: CompraDatos & { calculo?: TasasCompra }) =>
  perform(async () => {
    const id = selected.value?.id
    await $fetch(id ? `/api/compras/registros/${id}` : '/api/compras/registros', {
      method: id ? 'PUT' : 'POST',
      body: record
    })
    closeModal()
    feedback.value = id ? 'Compra actualizada.' : 'Compra registrada.'
    const displayedRange = range.value
    filters.desde = record.fecha < displayedRange.desde ? record.fecha : displayedRange.desde
    filters.hasta = record.fecha > displayedRange.hasta ? record.fecha : displayedRange.hasta
    search.value = ''
    await load()
  }, 'No se pudo actualizar el libro de compras.')

const remove = () => perform(async () => {
  if (!selected.value) return
  await $fetch(`/api/compras/registros/${selected.value.id}`, { method: 'DELETE' })
  closeModal()
  feedback.value = 'Compra eliminada.'
  Object.assign(filters, range.value)
  await load()
}, 'No se pudo actualizar el libro de compras.')
</script>

<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <h1 class="text-4xl text-white md:text-5xl">Libro de compras</h1>
      <button v-if="granted" class="btn-secondary min-h-11 disabled:opacity-50" type="button" :disabled="busy" @click="logout">
        Cerrar acceso
      </button>
    </header>

    <p v-if="checking" class="panel" role="status">Verificando acceso…</p>
    <form v-else-if="!granted" class="max-w-md space-y-4 rounded-2xl bg-white p-5 text-slate-900 shadow-panel sm:p-6" @submit.prevent="login">
      <h2 class="text-2xl text-vino-900">Acceso de contabilidad</h2>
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
          <h2 class="text-2xl font-semibold text-vino-900">Compras del Colegio</h2>
          <div class="flex flex-wrap gap-2">
            <button class="compras-action" type="button" :disabled="busy" @click="modal = 'report'">Generar reporte</button>
            <button class="compras-action compras-action-primary" type="button" :disabled="busy" @click="openEditor()">Registrar compra</button>
          </div>
        </div>

        <div class="space-y-4 bg-slate-50 px-4 py-5 sm:px-6">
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
                <th class="hidden px-3 py-3 md:table-cell md:pl-6" scope="col">Fecha</th>
                <th class="w-[40%] px-3 py-3 sm:w-auto sm:pl-6 md:pl-3" scope="col">Proveedor</th>
                <th class="hidden px-3 py-3 sm:table-cell" scope="col">Documento</th>
                <th class="w-[32%] px-1 py-3 text-right sm:w-auto sm:px-3" scope="col">Total (Bs.)</th>
                <th class="w-[28%] py-3 pl-1 pr-3 text-right sm:w-auto sm:px-6" scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              <tr v-for="compra in rows" :key="compra.id" class="hover:bg-slate-50">
                <td class="hidden whitespace-nowrap px-3 py-3 md:table-cell md:pl-6">{{ fechaDeReporte(compra.fecha) }}</td>
                <td class="break-words px-3 py-3 sm:pl-6 md:pl-3">
                  <p class="font-semibold">{{ compra.proveedor }}</p>
                  <p class="text-sm text-slate-600">{{ compra.rif }}</p>
                  <p class="mt-1 text-sm text-slate-600 sm:hidden">{{ documento(compra) }} · {{ fechaDeReporte(compra.fecha) }}</p>
                </td>
                <td class="hidden break-all px-3 py-3 sm:table-cell">
                  <p class="font-medium">{{ documento(compra) }}</p>
                  <p class="text-sm text-slate-600">{{ tipoDocumento(compra) }}<span class="md:hidden"> · {{ fechaDeReporte(compra.fecha) }}</span></p>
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

      <AppComprasEditor v-if="modal === 'editor'" :compra="selected" :today="today" :busy="busy" :error="dialogError" @close="closeModal" @save="save" />
      <AppComprasDialogoReporte v-if="modal === 'report'" :range="range" @close="closeModal" @expired="expired" />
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
