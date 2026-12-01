<script setup lang="ts">
import {
  camposMonto, camposTexto, conceptos, fechaLocalCompras,
  type Compra, type CompraDatos, type RangoCompras, type ReporteCompras
} from '~/utils/compras'

useHead({ title: 'Libro de compras | Colegio de Abogados', meta: [{ name: 'robots', content: 'noindex' }] })

const today = fechaLocalCompras()
const [year, month] = today.split('-')
const monthRange = {
  desde: `${year}-${month}-01`,
  hasta: new Date(Date.UTC(Number(year), Number(month), 0)).toISOString().slice(0, 10)
}
const exampleRange = { desde: '2026-10-01', hasta: '2026-10-15' }
const filters = reactive({ ...monthRange })
const granted = ref(false)
const checking = ref(true)
const busy = ref(false)
const password = ref('')
const example = ref(false)
const report = ref<ReporteCompras | null>(null)
const error = ref('')
const feedback = ref('')
const editor = ref(false)
const editId = ref('')
const deleting = ref<Compra | null>(null)
const form = reactive<CompraDatos>({
  fecha: today, concepto: 'FC', factura: '', nota: '', control: '', afectado: '',
  rif: '', proveedor: '', comprobante: '', total: 0, exento: 0, baseGeneral: 0,
  ivaGeneral: 0, baseReducida: 0, ivaReducido: 0, baseAdicional: 0,
  ivaAdicional: 0, ivaRetenido: 0
})
const blank = { ...form }

const messageFrom = (issue: unknown, fallback: string) => {
  const response = issue as { statusCode?: number; status?: number; data?: { statusMessage?: string; message?: string } }
  const status = response?.statusCode || response?.status
  return status && (status < 500 || status === 503)
    ? response.data?.statusMessage || response.data?.message || fallback
    : fallback
}

const perform = async (action: () => Promise<void>, fallback: string, requireSession = true) => {
  if (busy.value) return
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    await action()
  } catch (issue) {
    if (requireSession && (issue as { statusCode?: number }).statusCode === 401) {
      granted.value = false
      report.value = null
      editor.value = false
      deleting.value = null
    }
    error.value = messageFrom(issue, fallback)
  } finally {
    busy.value = false
  }
}

const load = async (range: RangoCompras = filters, demo = example.value) => {
  report.value = await $fetch<ReporteCompras>('/api/compras/reporte', {
    query: { desde: range.desde, hasta: range.hasta, ...(demo ? { ejemplo: '1' } : {}) }
  })
}

const refresh = () => perform(() => load(), 'No se pudo cargar el libro de compras.')

onMounted(async () => {
  await perform(async () => {
    const status = await $fetch<{ granted: boolean }>('/api/compras/acceso')
    granted.value = status.granted
    if (granted.value) await load()
  }, 'No se pudo cargar el libro de compras.')
  checking.value = false
})

const login = async () => {
  await perform(async () => {
    await $fetch('/api/compras/acceso', { method: 'POST', body: { password: password.value } })
    password.value = ''
    granted.value = true
  }, 'No se pudo verificar la contraseña.', false)
  if (granted.value) await refresh()
}

const logout = () => perform(async () => {
  await $fetch('/api/compras/acceso', { method: 'DELETE' })
  granted.value = false
  example.value = false
  editor.value = false
  deleting.value = null
  report.value = null
  Object.assign(filters, monthRange)
  Object.assign(form, blank)
}, 'No se pudo cerrar el acceso.', false)

const switchBook = () => {
  example.value = !example.value
  editor.value = false
  deleting.value = null
  report.value = null
  Object.assign(filters, example.value ? exampleRange : monthRange)
  return refresh()
}

const openEditor = (compra?: Compra) => {
  if (busy.value) return
  feedback.value = ''
  error.value = ''
  deleting.value = null
  editId.value = compra?.id || ''
  for (const { key } of camposTexto) form[key] = (compra || blank)[key]
  for (const { key } of camposMonto) form[key] = (compra || blank)[key]
  editor.value = true
}

const save = () => perform(async () => {
  const record = { ...form }
  for (const { key } of camposMonto) record[key] = Number(record[key])
  await $fetch(editId.value ? `/api/compras/registros/${editId.value}` : '/api/compras/registros', {
    method: editId.value ? 'PUT' : 'POST',
    body: record
  })
  editor.value = false
  feedback.value = editId.value ? 'Compra actualizada.' : 'Compra registrada.'
  if (record.fecha < filters.desde) filters.desde = record.fecha
  if (record.fecha > filters.hasta) filters.hasta = record.fecha
  await load()
}, 'No se pudo completar la operación.')

const askRemove = (compra: Compra) => {
  if (busy.value) return
  error.value = ''
  feedback.value = ''
  editor.value = false
  deleting.value = compra
}

const remove = () => perform(async () => {
  if (!deleting.value) return
  await $fetch(`/api/compras/registros/${deleting.value.id}`, { method: 'DELETE' })
  deleting.value = null
  feedback.value = 'Compra eliminada.'
  await load()
}, 'No se pudo completar la operación.')

const exportUrl = (formato: 'xlsx' | 'pdf', vista = false) => {
  if (!report.value) return ''
  const { desde, hasta, ejemplo } = report.value
  const params = new URLSearchParams({ desde, hasta, formato })
  if (ejemplo) params.set('ejemplo', '1')
  if (vista) params.set('vista', '1')
  return `/api/compras/exportar?${params}`
}
</script>

<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <h1 class="text-4xl text-white">Libro de compras</h1>
      <div v-if="granted" class="flex flex-wrap gap-2">
        <button class="btn-secondary" type="button" :disabled="busy" @click="switchBook">
          {{ example ? 'Volver al libro del Colegio' : 'Ver ejemplo de Banadora' }}
        </button>
        <button class="btn-secondary" type="button" :disabled="busy" @click="logout">Cerrar acceso</button>
      </div>
    </header>

    <p v-if="checking" class="panel" role="status">Verificando acceso…</p>
    <form v-else-if="!granted" class="panel max-w-md space-y-4" @submit.prevent="login">
      <h2 class="text-2xl">Acceso de contabilidad</h2>
      <label class="block text-sm">
        Contraseña
        <input v-model="password" class="field mt-1" type="password" autocomplete="current-password" maxlength="200" required />
      </label>
      <p v-if="error" class="text-sm text-red-200" role="alert">{{ error }}</p>
      <button class="btn-primary" type="submit" :disabled="busy">{{ busy ? 'Verificando…' : 'Ingresar' }}</button>
    </form>

    <template v-else>
      <div class="panel space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-2xl">{{ example ? 'Ejemplo de Banadora Market' : 'Compras del Colegio' }}</h2>
            <p v-if="example" class="mt-1 text-sm text-slate-200">Datos de la primera quincena de octubre de 2026.</p>
          </div>
          <button v-if="!example" class="btn-primary" type="button" :disabled="busy" @click="openEditor()">Registrar compra</button>
        </div>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="refresh">
          <label class="text-sm">Desde
            <input v-model="filters.desde" class="field mt-1" type="date" :max="filters.hasta" :disabled="busy" required />
          </label>
          <label class="text-sm">Hasta
            <input v-model="filters.hasta" class="field mt-1" type="date" :min="filters.desde" :disabled="busy" required />
          </label>
          <button class="btn-secondary" type="submit" :disabled="busy">Consultar período</button>
        </form>
      </div>

      <form v-if="editor" class="panel space-y-5" @submit.prevent="save">
        <h2 class="text-2xl">{{ editId ? 'Editar compra' : 'Registrar compra' }}</h2>
        <fieldset :disabled="busy" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend class="mb-2 text-sm font-semibold text-slate-100">Documento y proveedor</legend>
          <label v-for="field in camposTexto" :key="field.key" class="text-sm">
            {{ field.label }}
            <select v-if="field.key === 'concepto'" v-model="form.concepto" class="field mt-1 [&>option]:bg-vino-950" required>
              <option v-for="concept in conceptos" :key="concept.key" :value="concept.key">{{ concept.label }}</option>
            </select>
            <input
              v-else v-model="form[field.key]" class="field mt-1" :maxlength="field.max"
              :type="field.key === 'fecha' ? 'date' : 'text'"
              :required="'required' in field || (field.key === 'factura' && form.concepto === 'FC') || (field.key === 'nota' && form.concepto !== 'FC')"
            />
          </label>
        </fieldset>
        <fieldset :disabled="busy" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend class="mb-2 text-sm font-semibold text-slate-100">Montos en bolívares</legend>
          <label v-for="field in camposMonto" :key="field.key" class="text-sm">
            {{ field.label }}
            <input v-model.number="form[field.key]" class="field mt-1" type="number" inputmode="decimal" step="0.0001" required />
          </label>
        </fieldset>
        <div class="flex flex-wrap gap-2">
          <button class="btn-primary" type="submit" :disabled="busy">Guardar compra</button>
          <button class="btn-secondary" type="button" :disabled="busy" @click="editor = false">Cancelar</button>
        </div>
      </form>

      <div v-if="deleting" class="panel space-y-3" role="alert">
        <h2 class="text-xl">Eliminar compra</h2>
        <p>¿Eliminar el documento {{ deleting.nota || deleting.factura }} de {{ deleting.proveedor }}?</p>
        <div class="flex flex-wrap gap-2">
          <button class="btn-secondary !border-red-300/50 !bg-red-900/70" type="button" :disabled="busy" @click="remove">Eliminar compra</button>
          <button class="btn-secondary" type="button" :disabled="busy" @click="deleting = null">Cancelar</button>
        </div>
      </div>

      <p v-if="error" class="rounded-xl border border-red-200/30 bg-red-950/50 p-3 text-red-100" role="alert">{{ error }}</p>
      <p v-if="feedback" class="text-sm text-verde-100" role="status">{{ feedback }}</p>
      <p v-if="busy" class="text-sm" role="status">Procesando…</p>

      <div v-if="report" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm">{{ report.compras.length }} {{ report.compras.length === 1 ? 'compra' : 'compras' }} en el período</p>
          <div v-if="!busy" class="flex flex-wrap gap-2">
            <a class="btn-secondary" :href="exportUrl('pdf', true)" target="_blank" rel="noopener">Vista PDF</a>
            <a class="btn-secondary" :href="exportUrl('pdf')" download>Descargar PDF</a>
            <a class="btn-primary" :href="exportUrl('xlsx')" download>Descargar Excel</a>
          </div>
        </div>
        <AppComprasReporte :report="report" @edit="openEditor" @remove="askRemove" />
      </div>
    </template>
  </section>
</template>

<style scoped>
input[type='date'] {
  color-scheme: dark;
}
button:disabled {
  opacity: 0.65;
}
</style>
