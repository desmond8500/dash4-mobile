<script setup lang="ts">
import { computed } from 'vue'

/** Anneau d'avancement TYTO (0 à 100 %), avec un libellé facultatif dessous. */
const props = withDefaults(defineProps<{ value: number; size?: number; label?: string }>(), { size: 72, label: '' })
const pct = computed(() => Math.max(0, Math.min(100, Math.round(props.value || 0))))
const R = 42
const C = 2 * Math.PI * R
</script>

<template>
  <div class="ring" :style="{ width: `${props.size}px` }" role="img" :aria-label="`${props.label || 'Avancement'} : ${pct} %`">
    <svg :width="props.size" :height="props.size" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" :r="R" class="track" />
      <circle cx="50" cy="50" :r="R" class="value" :stroke-dasharray="C" :stroke-dashoffset="C * (1 - pct / 100)" />
    </svg>
    <span class="pct" :style="{ fontSize: `${Math.round(props.size * 0.24)}px` }">{{ pct }} %</span>
    <small v-if="props.label">{{ props.label }}</small>
  </div>
</template>

<style scoped>
.ring {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
}

svg {
  transform: rotate(-90deg);
}

circle {
  fill: none;
  stroke-width: 9;
}

.track {
  stroke: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
}

.value {
  stroke: var(--ion-color-primary);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.4s ease;
}

.pct {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  font-weight: 800;
  color: var(--ion-text-color);
}

small {
  margin-top: 0.15rem;
  font-size: 0.72rem;
  color: var(--ion-color-medium);
}
</style>
