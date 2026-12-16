<script setup lang="ts">
import {
  alicuotasCompra, calcularCompra, camposMonto, camposTexto, conceptos,
  montoDeReporte, montoMaximoCompra, tasasInicialesCompra,
  type BasesCompra, type Compra, type CompraDatos, type ProveedorCompra, type TasasCompra
} from '~/utils/compras'

const props = withDefaults(defineProps<{ compra: Compra | null; proveedores?: ProveedorCompra[]; today: string; busy: boolean; error: string }>(), {
  proveedores: () => []
})
const emit = defineEmits<{
  close: []
  save: [record: CompraDatos & { calculo?: TasasCompra }]
}>()

const blank = {
  ...Object.fromEntries(camposTexto.map(({ key }) => [key, ''])),
  ...Object.fromEntries(camposMonto.map(({ key }) => [key, 0])),
  fecha: props.today,
  fechaOperacion: props.today,
  concepto: 'FC'
} as CompraDatos
const form = reactive<CompraDatos>(props.compra
  ? { ...props.compra, fechaOperacion: props.compra.fechaOperacion || props.compra.fecha }
  : blank)
watch(() => form.fecha, (fecha, anterior) => {
  if (!form.fechaOperacion || form.fechaOperacion === anterior) form.fechaOperacion = fecha
})
const buscarProveedor = ref('')
const normalizarBusqueda = (value: string) =>
  value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '')
const proveedoresVisibles = computed(() => {
  const consulta = normalizarBusqueda(buscarProveedor.value.trim())
  const consultaRif = consulta.replace(/[ .-]/g, '')
  return (props.proveedores || []).filter(({ rif, proveedor }) =>
    normalizarBusqueda(proveedor).includes(consulta)
    || (consultaRif && normalizarBusqueda(rif).replace(/[ .-]/g, '').includes(consultaRif))
  )
})
const elegirProveedor = (event: Event) => {
  const rif = (event.target as HTMLSelectElement).value
  const seleccionado = (props.proveedores || []).find((item) => item.rif === rif)
  if (seleccionado) {
    form.rif = seleccionado.rif
    form.proveedor = seleccionado.proveedor
    buscarProveedor.value = ''
  }
}
const manual = ref(Boolean(props.compra))
const tasas = reactive({ ...tasasInicialesCompra })
const montosPrincipales = camposMonto.filter(({ key }) => ['baseGeneral', 'ivaGeneral', 'total'].includes(key))
const montosOpcionales = camposMonto.filter((campo) => !montosPrincipales.some(({ key }) => key === campo.key))
const gruposMontos = [
  { opcional: false, montos: montosPrincipales, alicuotas: alicuotasCompra.slice(0, 1) },
  { opcional: true, montos: montosOpcionales, alicuotas: alicuotasCompra.slice(1) }
]
const abreOpcionales = Boolean(props.compra?.comprobante || montosOpcionales.some(({ key }) => form[key]))
const mostrarCampoInvalido = (event: Event) => {
  if (event.currentTarget instanceof HTMLDetailsElement) event.currentTarget.open = true
}
const documento = [
  { key: 'factura', label: 'N.º de factura' },
  { key: 'nota', label: 'N.º de nota' },
  { key: 'control', label: 'N.º de control' },
  { key: 'afectado', label: 'Documento afectado' }
] as const

const numero = (value: unknown, max = montoMaximoCompra) => {
  const n = Number(value)
  return Math.abs(n) <= max ? n : 0
}
const bases = (): BasesCompra => ({
  exento: numero(form.exento),
  baseGeneral: numero(form.baseGeneral),
  baseReducida: numero(form.baseReducida),
  baseAdicional: numero(form.baseAdicional)
})
const porcentajes = () => ({
  general: numero(tasas.general, 100), reducida: numero(tasas.reducida, 100),
  adicional: numero(tasas.adicional, 100), retencion: numero(tasas.retencion, 100)
})
const calculado = computed(() => calcularCompra(bases(), porcentajes(), form.concepto))
const iva = computed(() => manual.value
  ? numero(form.ivaGeneral) + numero(form.ivaReducido) + numero(form.ivaAdicional)
  : calculado.value.ivaGeneral + calculado.value.ivaReducido + calculado.value.ivaAdicional)
const retenido = computed(() => manual.value ? numero(form.ivaRetenido) : calculado.value.ivaRetenido)
const total = computed(() => manual.value ? numero(form.total) : calculado.value.total)

const cambiarModo = () => {
  if (manual.value) {
    const valores = bases()
    for (const key of Object.keys(valores) as (keyof BasesCompra)[]) form[key] = Math.abs(valores[key])
  } else {
    Object.assign(form, calculado.value)
  }
  manual.value = !manual.value
}

const save = () => {
  const record = { ...form }
  for (const { key } of camposMonto) record[key] = numero(record[key])
  emit('save', manual.value ? record : { ...record, calculo: porcentajes() })
}
</script>

<template>
  <AppComprasModal :title="compra ? 'Editar compra' : 'Registrar compra'" :busy="busy" @close="emit('close')">
    <form @submit.prevent="save">
      <fieldset :disabled="busy" class="space-y-6 px-4 py-5 sm:px-6">
        <section class="space-y-3" aria-labelledby="compras-documento-heading">
          <h3 id="compras-documento-heading" class="font-sans text-base font-bold">Documento y proveedor</h3>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="text-sm font-medium">Tipo de documento
              <select v-model="form.concepto" class="compras-field" required>
                <option v-for="concepto in conceptos" :key="concepto.key" :value="concepto.key">{{ concepto.label }}</option>
              </select>
            </label>
            <label class="text-sm font-medium">Fecha de emisión
              <input v-model="form.fecha" class="compras-field" type="date" required autofocus />
            </label>
            <label class="text-sm font-medium">Fecha de operación
              <input v-model="form.fechaOperacion" class="compras-field" type="date" required />
              <span class="mt-1 block font-normal text-slate-600">Determina el período del Libro de compras.</span>
            </label>
            <div v-if="(proveedores || []).length" class="grid gap-3 rounded-lg bg-slate-50 p-3 sm:col-span-2 sm:grid-cols-2">
              <label class="text-sm font-medium">Buscar proveedor guardado
                <input v-model="buscarProveedor" class="compras-field" type="search" placeholder="RIF o razón social" />
              </label>
              <label class="min-w-0 text-sm font-medium">Seleccionar proveedor
                <select :value="form.rif" class="compras-field" @change="elegirProveedor">
                  <option value="">{{ proveedoresVisibles.length ? 'Selecciona un proveedor' : 'Sin coincidencias' }}</option>
                  <option v-for="item in proveedoresVisibles" :key="item.rif" :value="item.rif">{{ item.proveedor }} · {{ item.rif }}</option>
                </select>
              </label>
            </div>
            <label class="text-sm font-medium">RIF del proveedor
              <input v-model.trim="form.rif" class="compras-field" type="text" maxlength="24" spellcheck="false" required />
            </label>
            <label class="text-sm font-medium">Razón social
              <input v-model.trim="form.proveedor" class="compras-field" type="text" maxlength="200" required />
            </label>
            <template v-for="campo in documento" :key="campo.key">
              <label
                v-if="campo.key === 'control'
                  || (campo.key === 'factura' && (form.concepto === 'FC' || form.factura))
                  || (campo.key === 'nota' && (form.concepto !== 'FC' || form.nota))
                  || (campo.key === 'afectado' && (form.concepto !== 'FC' || form.afectado))"
                class="text-sm font-medium"
              >
                {{ campo.label }}
                <input
                  v-model="form[campo.key]" class="compras-field" type="text" maxlength="60"
                  :required="(campo.key === 'factura' && form.concepto === 'FC') || (campo.key === 'nota' && form.concepto !== 'FC')"
                />
              </label>
            </template>
          </div>
        </section>

        <section class="space-y-3 border-t border-slate-200 pt-5" aria-labelledby="compras-montos-heading">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 id="compras-montos-heading" class="font-sans text-base font-bold">Montos en bolívares</h3>
            <button class="compras-action" type="button" @click="cambiarModo">
              {{ manual ? 'Usar cálculo automático' : 'Ajustar montos manualmente' }}
            </button>
          </div>
          <p v-if="manual" class="text-sm text-slate-600">Modo manual. Ingresa los importes tal como deben figurar en el libro.</p>
          <p v-else-if="form.concepto === 'NC'" class="text-sm text-slate-600">Ingresa las bases en positivo. La nota de crédito se guardará con importes negativos.</p>
          <component
            :is="grupo.opcional ? 'details' : 'div'"
            v-for="grupo in gruposMontos" :key="String(grupo.opcional)"
            :open="grupo.opcional && abreOpcionales ? true : undefined"
            class="rounded-xl border border-slate-200 bg-slate-50"
            @invalid.capture="mostrarCampoInvalido"
          >
            <summary v-if="grupo.opcional" class="cursor-pointer px-3 py-3 text-sm font-semibold text-slate-900">
              Importes opcionales
              <span class="mt-1 block text-sm font-normal text-slate-600">Compras exentas, alícuotas reducida y adicional, y retención de IVA</span>
            </summary>
            <div class="space-y-3 p-3" :class="{ 'border-t border-slate-200': grupo.opcional }">
              <div v-if="manual" class="grid gap-3 sm:grid-cols-3">
                <label v-for="campo in grupo.montos" :key="campo.key" class="text-sm font-medium">
                  {{ campo.label }}
                  <input v-model.number="form[campo.key]" class="compras-field" type="number" inputmode="decimal" :min="-montoMaximoCompra" :max="montoMaximoCompra" step="0.0001" />
                </label>
              </div>
              <template v-else>
                <label v-if="grupo.opcional" class="grid grid-cols-2 items-center gap-2 text-sm font-medium sm:grid-cols-4">
                  Compras exentas
                  <input v-model.number="form.exento" class="compras-field !mt-0" type="number" inputmode="decimal" min="0" :max="montoMaximoCompra" step="0.0001" />
                </label>
                <div
                  v-for="item in grupo.alicuotas" :key="item.base"
                  class="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-4"
                  :class="{ 'border-t border-slate-200 pt-3': grupo.opcional }"
                >
                  <span class="col-span-2 self-center text-sm font-semibold sm:col-span-1">{{ item.label }}</span>
                  <label class="text-sm text-slate-700">Base imponible
                    <input v-model.number="form[item.base]" :aria-label="`Base ${item.label.toLowerCase()}`" class="compras-field" type="number" inputmode="decimal" min="0" :max="montoMaximoCompra" step="0.0001" />
                  </label>
                  <label class="text-sm text-slate-700">IVA %
                    <input
                      v-model.number="tasas[item.tasa]" :aria-label="`IVA ${item.label.toLowerCase()} (%)`" class="compras-field"
                      type="number" inputmode="decimal" :min="form[item.base] > 0 ? 0.0001 : 0" max="100" step="0.0001"
                      :required="form[item.base] > 0"
                    />
                  </label>
                  <div class="col-span-2 flex justify-between gap-2 text-sm text-slate-700 sm:col-span-1 sm:flex-col sm:justify-start">
                    <span>IVA calculado</span>
                    <span class="font-semibold tabular-nums sm:mt-2">{{ montoDeReporte(calculado[item.iva]) }}</span>
                  </div>
                </div>
              </template>
              <div v-if="grupo.opcional" class="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
                <label v-if="!manual" class="text-sm font-medium">Retención de IVA (%)
                  <input v-model.number="tasas.retencion" class="compras-field" type="number" inputmode="decimal" min="0" max="100" step="0.0001" />
                </label>
                <label class="text-sm font-medium">N.º de comprobante de retención
                  <input v-model="form.comprobante" class="compras-field" type="text" maxlength="60" />
                </label>
              </div>
            </div>
          </component>
        </section>
        <dl class="grid grid-cols-2 gap-3 rounded-xl bg-verde-50 p-4 text-verde-900" :class="{ 'sm:grid-cols-4': retenido }" aria-live="polite">
          <div><dt class="text-sm">IVA total</dt><dd class="text-lg font-semibold tabular-nums">{{ montoDeReporte(iva) }}</dd></div>
          <div v-if="retenido"><dt class="text-sm">IVA retenido</dt><dd class="text-lg font-semibold tabular-nums">{{ montoDeReporte(retenido) }}</dd></div>
          <div><dt class="text-sm">Total con IVA</dt><dd class="text-lg font-bold tabular-nums">{{ montoDeReporte(total) }}</dd></div>
          <div v-if="retenido"><dt class="text-sm">Total menos retención</dt><dd class="text-lg font-semibold tabular-nums">{{ montoDeReporte(total - retenido) }}</dd></div>
        </dl>
        <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{{ error }}</p>
      </fieldset>
      <footer class="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
        <button class="compras-action" type="button" :disabled="busy" @click="emit('close')">Cancelar</button>
        <button class="compras-action compras-action-primary" type="submit" :disabled="busy">{{ busy ? 'Guardando…' : 'Guardar compra' }}</button>
      </footer>
    </form>
  </AppComprasModal>
</template>
