<script setup lang="ts">
import { computed, ref } from 'vue'
import { IonSegment, IonSegmentButton, IonLabel } from '@ionic/vue'
import { rackFreeUnits, rackItemColor, rackItemName, rackItemTop, rackItemType, rackTextColor, type Rack, type RackFace, type RackItem } from '@dash4/shared'

/** Schéma d'une baie (lecture), face avant ou arrière ; toucher un élément montre ses détails. */
const props = defineProps<{ rack: Rack; equipmentName: (id: number | null) => string | null }>()
const face = ref<RackFace>('front')
const hasRear = computed(() => props.rack.items.some((i) => i.face === 'rear'))
const items = computed(() => props.rack.items.filter((i) => i.face === face.value))
const units = computed(() => Array.from({ length: props.rack.height_u }, (_, i) => props.rack.height_u - i))
const U = 18
const selected = ref<RackItem | null>(null)
</script>

<template>
  <div class="rack-view">
    <IonSegment v-if="hasRear" :value="face" @ion-change="face = $event.detail.value as RackFace">
      <IonSegmentButton value="front"><IonLabel>Avant</IonLabel></IonSegmentButton>
      <IonSegmentButton value="rear"><IonLabel>Arrière</IonLabel></IonSegmentButton>
    </IonSegment>
    <div class="frame" :style="{ height: `${rack.height_u * U}px` }">
      <div class="nums"><span v-for="n in units" :key="n" :style="{ height: `${U}px` }">{{ n }}</span></div>
      <div class="bay">
        <button
          v-for="i in items"
          :key="i.id"
          type="button"
          class="item"
          :class="{ active: selected?.id === i.id }"
          :style="{ bottom: `${(i.position_u - 1) * U}px`, height: `${i.height_u * U - 2}px`, background: rackItemColor(i), color: rackTextColor(rackItemColor(i)) }"
          @click="selected = selected?.id === i.id ? null : i"
        >
          {{ rackItemName(i) }}
        </button>
      </div>
      <div class="nums"><span v-for="n in units" :key="n" :style="{ height: `${U}px` }">{{ n }}</span></div>
    </div>
    <p class="hint">{{ items.length }} élément(s) · {{ rackFreeUnits(rack, face) }} U libre(s) sur {{ rack.height_u }}</p>
    <div v-if="selected" class="detail">
      <strong>{{ rackItemName(selected) }}</strong>
      <span>{{ rackItemType(selected.type).label }} · U{{ selected.position_u }}<template v-if="selected.height_u > 1">–U{{ rackItemTop(selected) }}</template> ({{ selected.height_u }} U)</span>
      <span v-if="equipmentName(selected.equipment_id)">Équipement : {{ equipmentName(selected.equipment_id) }}</span>
      <span v-if="selected.notes" class="notes">{{ selected.notes }}</span>
    </div>
  </div>
</template>

<style scoped>
.rack-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 8px 16px 16px;
}

.frame {
  display: flex;
  box-sizing: content-box;
  border: 8px solid #111827;
  border-radius: 6px;
  background: #111827;
  width: min(100%, 320px);
}

.nums {
  display: flex;
  flex-direction: column;
  width: 22px;
}

.nums span {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: #9ca3af;
  border-bottom: 1px solid #1f2937;
  box-sizing: border-box;
}

.bay {
  position: relative;
  flex: 1;
  background: #e5e7eb;
}

.item {
  position: absolute;
  left: 2px;
  right: 2px;
  margin-bottom: 1px;
  border: none;
  border-radius: 3px;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 35%);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  text-align: left;
  padding: 0 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item.active {
  outline: 2px solid var(--ion-color-primary);
}

.hint {
  margin: 0;
  color: var(--ion-color-medium);
  font-size: 12px;
}

.detail {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border-radius: 10px;
  background: var(--ion-color-step-50, #f3f4f6);
  font-size: 13px;
}

.notes {
  white-space: pre-line;
  color: var(--ion-color-medium-shade);
}
</style>
