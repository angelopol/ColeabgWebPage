<script setup lang="ts">
import type { RangoCompras, ReporteCompras } from '~/utils/compras'

const props = defineProps<{
  range: RangoCompras
  canExport: boolean
  consultar: (range: RangoCompras) => Promise<{ report: ReporteCompras; complete: boolean } | null>
}>()
const emit = defineEmits<{ close: [] }>()
const filters = reactive({ ...props.range })
const report = ref<ReporteCompras | null>(null)
const busy = ref(false)
const error = ref('')
const complete = ref(false)

const generar = async () => {
  busy.value = true
  report.value = null
  error.value = ''
  try {
    const result = await props.consultar({ ...filters })
    if (!result) return
    report.value = result.report
    complete.value = result.complete
  } catch {
    error.value = 'No se pudo generar la vista previa. Intenta nuevamente.'
  } finally {
    busy.value = false
  }
}

const actual = computed(() => report.value && report.value.desde === filters.desde && report.value.hasta === filters.hasta)

const exportUrl = (formato: 'xlsx' | 'pdf', vista = false) => {
  if (!report.value || !actual.value) return ''
  const { desde, hasta } = report.value
  const params = new URLSearchParams({ desde, hasta, formato })
  if (vista) params.set('vista', '1')
  return `/api/compras/exportar?${params}`
}
</script>

<template>
  <AppComprasModal title="Generar reporte" :wide="Boolean(actual)" @close="emit('close')">
    <div class="space-y-4 px-4 py-5 sm:px-6">
      <form class="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" @submit.prevent="generar">
        <label class="min-w-0 text-sm font-semibold">Desde
          <input v-model="filters.desde" class="compras-field" type="date" :max="filters.hasta" :disabled="busy" required autofocus />
        </label>
        <label class="min-w-0 text-sm font-semibold">Hasta
          <input v-model="filters.hasta" class="compras-field" type="date" :min="filters.desde" :disabled="busy" required />
        </label>
        <button class="compras-action compras-action-primary" type="submit" :disabled="busy">
          {{ busy ? 'Generando…' : 'Generar vista previa' }}
        </button>
      </form>
      <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{{ error }}</p>
      <div v-if="report && actual" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3" aria-live="polite">
          <p class="text-sm text-slate-600">{{ report.compras.length }} {{ report.compras.length === 1 ? 'compra' : 'compras' }} en el período</p>
          <div v-if="canExport && complete" class="flex flex-wrap gap-2">
            <a class="compras-action" :href="exportUrl('pdf', true)" target="_blank" rel="noopener">Abrir PDF</a>
            <a class="compras-action" :href="exportUrl('pdf')" download>Descargar PDF</a>
            <a class="compras-action compras-action-primary" :href="exportUrl('xlsx')" download>Descargar Excel</a>
          </div>
        </div>
        <p v-if="!complete" class="text-sm text-amber-900">La vista previa incluye únicamente las compras disponibles en este dispositivo.</p>
        <p v-if="!canExport" class="text-sm text-slate-600">El PDF y el Excel estarán disponibles cuando haya conexión y termine la sincronización.</p>
        <AppComprasReporte :report="report" />
      </div>
    </div>
  </AppComprasModal>
</template>
