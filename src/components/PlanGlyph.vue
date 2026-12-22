<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { codeFontSize, isTintableIcon, planSymbol, type PlanIcon } from '@dash4/shared'
import { tintedImageUrl } from '@/utils/iconTint'

/** Symbole d'un repère ou d'une ligne de légende : image de l'icône, ou forme colorée avec son code (DOF, CDI…). */
const props = defineProps<{ icon: PlanIcon | null; color: string; image?: string | null; rotation?: number; mirrored?: boolean; uid: string }>()
// Image à couleur modifiable : recolorée dans la couleur du repère (nuances gardées)
const tinted = ref<string>()
watchEffect(() => {
  const src = props.image
  const color = props.color
  tinted.value = undefined
  if (!src || !isTintableIcon(props.icon)) return
  void tintedImageUrl(src, color).then((u) => {
    if (props.image === src && props.color === color) tinted.value = u
  }).catch(() => undefined)
})
const src = computed(() => (isTintableIcon(props.icon) ? (tinted.value ?? props.image) : props.image))
</script>

<template>
  <img v-if="props.icon?.file_path && props.image" :src="src ?? undefined" alt="" class="glyph" :style="{ transform: `rotate(${props.rotation ?? 0}deg)${props.mirrored ? ' scaleX(-1)' : ''}` }" loading="lazy" />
  <svg v-else class="glyph" viewBox="-1 -1 26 26" aria-hidden="true" :style="{ transform: `rotate(${props.rotation ?? 0}deg)` }">
    <!-- Miroir : seule la forme est retournée, le code (DOF, NC2…) reste lisible -->
    <g :transform="props.mirrored ? 'matrix(-1 0 0 1 24 0)' : undefined">
    <path :d="planSymbol(props.icon?.symbol).path" fill-rule="evenodd" :fill="props.color" stroke="#fff" stroke-width="1.4" paint-order="stroke" />
    <template v-if="props.icon?.secondary_color">
      <clipPath :id="`half-${props.uid}`"><rect x="-1" y="12" width="26" height="13" /></clipPath>
      <path :d="planSymbol(props.icon.symbol).path" fill-rule="evenodd" :fill="props.icon.secondary_color" :clip-path="`url(#half-${props.uid})`" />
    </template>
    </g>
    <text
      v-if="props.icon?.code"
      x="12"
      :y="12 + codeFontSize(props.icon.code, props.icon.symbol) * 0.36"
      text-anchor="middle"
      font-family="Arial, Helvetica, sans-serif"
      font-weight="700"
      :font-size="codeFontSize(props.icon.code, props.icon.symbol)"
      :fill="props.icon.text_color ?? '#ffffff'"
    >{{ props.icon.code }}</text>
  </svg>
</template>

<style scoped>
.glyph {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
