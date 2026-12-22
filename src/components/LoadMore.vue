<script setup lang="ts">
import { IonInfiniteScroll, IonInfiniteScrollContent, type InfiniteScrollCustomEvent } from '@ionic/vue'
import { nextTick } from 'vue'

/** Bas d'une longue liste : affiche la suite au défilement (voir `useProgressive`). */
const props = defineProps<{ hasMore: boolean }>()
const emit = defineEmits<{ more: [] }>()

async function load(event: InfiniteScrollCustomEvent): Promise<void> {
  emit('more')
  await nextTick()
  await event.target.complete()
}
</script>

<template>
  <IonInfiniteScroll :disabled="!props.hasMore" threshold="600px" @ion-infinite="load">
    <IonInfiniteScrollContent loading-spinner="crescent" />
  </IonInfiniteScroll>
</template>
