<script setup lang="ts">
const props = defineProps<{ title: string; busy?: boolean; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const titleId = useId()

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())

const close = () => {
  if (!props.busy) emit('close')
}
</script>

<template>
  <dialog
    ref="dialog" :aria-labelledby="titleId" :aria-busy="busy"
    class="max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1rem)] max-w-3xl overflow-y-auto rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/65 sm:w-[calc(100%-3rem)]"
    :class="wide ? '!max-w-6xl' : ''"
    @cancel.prevent="close"
  >
    <header class="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
      <h2 :id="titleId" class="text-2xl font-semibold text-vino-900">{{ title }}</h2>
      <button class="compras-action" type="button" :disabled="busy" @click="close">Cerrar</button>
    </header>
    <slot />
  </dialog>
</template>
