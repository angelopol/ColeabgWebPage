<script setup lang="ts">
import type { RangoCompras, ReporteCompras } from '~/utils/compras'

const props = defineProps<{ range: RangoCompras }>()
const emit = defineEmits<{ close: []; expired: [] }>()
const filters = reactive({ ...props.range })
const report = ref<ReporteCompras | null>(null)
const busy = ref(false)
const error = ref('')

const generar = async () => {
  busy.value = true
  report.value = null
  error.value = ''
  try {
    report.value = await $fetch<ReporteCompras>('/api/compras/reporte', { query: { ...filters } })
  } catch (issue) {
    const response = issue as { statusCode?: number; data?: { message?: string; statusMessage?: string } }
    if (response.statusCode === 401) emit('expired')
    error.value = response.statusCode === 400 || response.statusCode === 503
      ? response.data?.statusMessage || response.data?.message || 'No se pudo generar el reporte.'
      : 'No se pudo generar el reporte. Intenta nuevamente.'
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
          <div class="flex flex-wrap gap-2">
            <a class="compras-action" :href="exportUrl('pdf', true)" target="_blank" rel="noopener">Abrir PDF</a>
            <a class="compras-action" :href="exportUrl('pdf')" download>Descargar PDF</a>
            <a class="compras-action compras-action-primary" :href="exportUrl('xlsx')" download>Descargar Excel</a>
          </div>
        </div>
        <AppComprasReporte :report="report" />
      </div>
    </div>
  </AppComprasModal>
</template>
