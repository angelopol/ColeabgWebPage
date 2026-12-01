<script setup lang="ts">
import {
  columnasCompras, esMontoCompra, fechaDeReporte, gruposCompras, montoDeReporte,
  resumenCompras, tituloCompras, type Compra, type ReporteCompras
} from '~/utils/compras'

defineProps<{ report: ReporteCompras }>()
const emit = defineEmits<{ edit: [compra: Compra]; remove: [compra: Compra] }>()

const valor = (compra: Compra, key: Exclude<(typeof columnasCompras)[number]['key'], 'linea'>) => {
  if (key === 'fecha') return fechaDeReporte(compra.fecha)
  return esMontoCompra(key) ? montoDeReporte(compra[key]) : compra[key]
}
</script>

<template>
  <article class="rounded-xl border border-slate-200 bg-white p-4 font-sans text-slate-900 sm:p-6">
    <header class="flex flex-wrap justify-between gap-2 text-sm">
      <div>
        <p class="font-bold">{{ report.entidad.nombre }}</p>
        <p>{{ report.entidad.direccion }}</p>
        <p>{{ report.entidad.rif }}</p>
      </div>
      <p>Emisión {{ fechaDeReporte(report.emitido) }}</p>
    </header>
    <div class="mb-5 mt-3 text-center">
      <h2 class="font-sans text-lg font-bold">{{ tituloCompras }}<span v-if="report.ejemplo"> · Ejemplo</span></h2>
      <p class="text-sm">Desde el {{ fechaDeReporte(report.desde) }} hasta el {{ fechaDeReporte(report.hasta) }}</p>
    </div>

    <div class="overflow-x-auto" tabindex="0" role="region" aria-label="Detalle de compras">
      <table class="ledger w-full border-collapse text-sm">
        <thead class="bg-slate-200 text-left">
          <tr class="bg-slate-100 text-center">
            <th v-for="group in gruposCompras" :key="group.label" scope="colgroup" :colspan="group.span">{{ group.label }}</th>
            <th v-if="!report.ejemplo" rowspan="2" scope="col">Acciones</th>
          </tr>
          <tr>
            <th v-for="column in columnasCompras" :key="column.key" scope="col">{{ column.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(compra, index) in report.compras" :key="compra.id" class="even:bg-slate-50">
            <td v-for="{ key } in columnasCompras" :key="key" :class="esMontoCompra(key) && 'text-right tabular-nums'">
              {{ key === 'linea' ? index + 1 : valor(compra, key) }}
            </td>
            <td v-if="!report.ejemplo">
              <div class="flex items-center gap-3">
                <button class="font-medium text-vino-800 underline" type="button" @click="emit('edit', compra)">Editar</button>
                <button class="font-medium text-red-800 underline" type="button" @click="emit('remove', compra)">Eliminar</button>
              </div>
            </td>
          </tr>
          <tr v-if="!report.compras.length">
            <td :colspan="columnasCompras.length + (report.ejemplo ? 0 : 1)" class="text-center">Sin compras en este período.</td>
          </tr>
        </tbody>
        <tfoot class="bg-slate-200 font-semibold">
          <tr>
            <th colspan="9" scope="row" class="text-left">Totales del período</th>
            <td v-for="column in columnasCompras.slice(9, 18)" :key="column.key" class="text-right tabular-nums">
              {{ esMontoCompra(column.key) ? montoDeReporte(report.totales[column.key]) : '' }}
            </td>
            <td :colspan="report.ejemplo ? 1 : 2"></td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="mt-5 overflow-x-auto">
      <table class="ledger ml-auto text-sm">
        <thead class="bg-slate-200">
          <tr>
            <th scope="col" class="text-left">Resumen del período</th>
            <th scope="col">Base / exento</th>
            <th scope="col">IVA</th>
            <th scope="col">IVA retenido</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in resumenCompras(report)" :key="row.label" class="last:bg-slate-200 last:font-bold">
            <th scope="row" class="text-left font-medium">{{ row.label }}</th>
            <td class="text-right tabular-nums">{{ montoDeReporte(row.base) }}</td>
            <td class="text-right tabular-nums">{{ montoDeReporte(row.iva) }}</td>
            <td class="text-right tabular-nums">{{ montoDeReporte(row.retenido) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </article>
</template>

<style scoped>
.ledger :is(th, td) {
  padding: 0.45rem 0.55rem;
  white-space: nowrap;
}
</style>
