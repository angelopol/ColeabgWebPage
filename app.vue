<script setup lang="ts">
const route = useRoute()

const installManifestHref = computed(() => {
  if (route.path.startsWith('/compras')) return '/manifest-compras.json'
  if (route.path.startsWith('/support')) return '/manifest-support.json'
  return '/manifest-search.json'
})

useHead(() => ({
  link: [
    {
      key: 'app-manifest',
      rel: 'manifest',
      href: installManifestHref.value
    }
  ]
}))
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
