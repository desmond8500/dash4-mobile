<script setup lang="ts">
import { computed, ref } from 'vue'
import { IonIcon } from '@ionic/vue'
import { alertCircleOutline, banOutline, checkmarkCircleOutline, checkmarkOutline, closeOutline, shieldCheckmarkOutline } from 'ionicons/icons'
import {
  EXTINGUISHER_FIT_LABELS,
  EXTINGUISHER_REMINDERS,
  EXTINGUISHER_STEPS,
  FIRE_CLASSES,
  extinguishersFor,
  type ExtinguisherFit,
  type FireClassKey,
} from '@dash4/shared'

/** Fiche de référence (hors ligne) : quel extincteur pour quel feu, comment l'utiliser, rappels de sécurité. */
const selected = ref<FireClassKey>('A')
const fireClass = computed(() => FIRE_CLASSES.find((c) => c.key === selected.value)!)
const ranked = computed(() => extinguishersFor(selected.value))
const FIT_ICON: Record<ExtinguisherFit, string> = { yes: checkmarkCircleOutline, limited: alertCircleOutline, no: banOutline }
</script>

<template>
  <div class="ext">
    <h2>Quel feu ?</h2>
    <div class="classes" role="radiogroup" aria-label="Classe de feu">
      <button
        v-for="c in FIRE_CLASSES"
        :key="c.key"
        type="button"
        role="radio"
        :aria-checked="selected === c.key"
        class="class"
        :class="{ active: selected === c.key }"
        :style="{ '--c': c.color, '--t': c.textColor }"
        @click="selected = c.key"
      >
        <span class="badge">{{ c.label }}</span>
        <span class="cname">{{ c.name }}</span>
      </button>
    </div>
    <p class="examples">{{ fireClass.examples }}</p>

    <h2>Extincteurs</h2>
    <article v-for="r in ranked" :key="r.extinguisher.key" class="card" :class="r.fit">
      <header :style="{ borderColor: r.extinguisher.color }">
        <strong>{{ r.extinguisher.name }}</strong>
        <span class="fit"><IonIcon :icon="FIT_ICON[r.fit]" aria-hidden="true" /> {{ EXTINGUISHER_FIT_LABELS[r.fit] }}</span>
      </header>
      <p v-if="r.note" class="note">{{ r.note }}</p>
      <template v-if="r.fit !== 'no'">
        <div class="chips">
          <span
            v-for="c in FIRE_CLASSES.filter((fc) => r.extinguisher.fit[fc.key] !== 'no')"
            :key="c.key"
            class="badge mini"
            :class="{ dim: r.extinguisher.fit[c.key] === 'limited' }"
            :style="{ '--c': c.color, '--t': c.textColor }"
          >{{ c.label }}</span>
        </div>
        <ul class="list">
          <li v-for="p in r.extinguisher.pros" :key="p"><IonIcon :icon="checkmarkOutline" color="success" aria-hidden="true" /> {{ p }}</li>
          <li v-for="p in r.extinguisher.cons" :key="p"><IonIcon :icon="closeOutline" color="danger" aria-hidden="true" /> {{ p }}</li>
        </ul>
        <p class="muted">Où : {{ r.extinguisher.where }}</p>
      </template>
    </article>
    <p class="muted">Toujours se fier à l'étiquette de l'appareil : classes de feu et limite sur l'électricité.</p>

    <h2>Utiliser un extincteur</h2>
    <ol class="steps">
      <li v-for="(s, i) in EXTINGUISHER_STEPS" :key="s.title">
        <span class="num">{{ i + 1 }}</span>
        <div><strong>{{ s.title }}</strong><p>{{ s.text }}</p></div>
      </li>
    </ol>

    <h2>Rappels de sécurité</h2>
    <ul class="list">
      <li v-for="r in EXTINGUISHER_REMINDERS" :key="r"><IonIcon :icon="shieldCheckmarkOutline" color="primary" aria-hidden="true" /> {{ r }}</li>
    </ul>
  </div>
</template>

<style scoped>
.ext {
  padding: 0 16px 24px;
}

h2 {
  font-size: 1.05rem;
  margin: 20px 0 10px;
}

.classes {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.class {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 4px;
  border: 2px solid var(--ion-color-step-150, #e5e7eb);
  border-radius: 12px;
  background: var(--ion-card-background, #fff);
  color: inherit;
  font: inherit;
  font-size: 0.78rem;
  text-align: center;
}

.class.active {
  border-color: var(--c);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 25%, transparent);
}

.cname {
  font-weight: 600;
  line-height: 1.2;
}

.examples {
  margin: 8px 0 0;
  color: var(--ion-color-medium);
  font-size: 0.85rem;
}

.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--c);
  color: var(--t);
  font-weight: 800;
}

.badge.mini {
  min-width: 24px;
  height: 24px;
  font-size: 0.8rem;
}

.badge.dim {
  opacity: 0.45;
}

.card {
  margin-bottom: 10px;
  padding: 12px;
  border-radius: 12px;
  background: var(--ion-card-background, #fff);
  border: 1px solid var(--ion-color-step-150, #e5e7eb);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.card.no {
  opacity: 0.65;
}

.card header {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  border-left: 4px solid;
  padding-left: 8px;
}

.fit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  font-size: 0.8rem;
  font-weight: 600;
}

.card.yes .fit {
  color: var(--ion-color-success);
}

.card.limited .fit {
  color: var(--ion-color-warning-shade, #b45309);
}

.card.no .fit {
  color: var(--ion-color-danger);
}

.note {
  margin: 0;
  padding: 8px;
  border-radius: 8px;
  background: color-mix(in srgb, #f59e0b 16%, transparent);
  font-size: 0.85rem;
}

.chips {
  display: flex;
  gap: 4px;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 6px;
  font-size: 0.88rem;
}

.list li {
  display: flex;
  gap: 6px;
  align-items: flex-start;
}

.list ion-icon {
  flex: none;
  margin-top: 2px;
}

.muted {
  margin: 0;
  color: var(--ion-color-medium);
  font-size: 0.8rem;
}

.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.steps li {
  display: flex;
  gap: 10px;
}

.steps p {
  margin: 2px 0 0;
  font-size: 0.88rem;
}

.num {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #dc2626;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
}
</style>
