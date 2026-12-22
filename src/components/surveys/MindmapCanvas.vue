<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { IonIcon } from '@ionic/vue'
import { add, expandOutline, remove } from 'ionicons/icons'
import { layoutMindmap, type SiteSurveyNode } from '@dash4/shared'

/**
 * Carte mentale d'une visite de chantier, au doigt comme à la souris : glisser pour se déplacer, pincer (ou la
 * molette) pour zoomer, toucher un nœud pour le choisir, toucher la pastille d'une branche pour la replier.
 */
const props = defineProps<{ title: string; nodes: SiteSurveyNode[]; selected: string | null; collapsed: Set<string> }>()
const emit = defineEmits<{ select: [id: string | null]; toggle: [id: string] }>()

const ROOT = 'root'
const W = 170
const ROOT_W = 190
const COLUMN = 215
const ROOT_GAP = 220
const ROW = 54

const layout = computed(() => layoutMindmap(props.nodes, { row: ROW, column: COLUMN, rootGap: ROOT_GAP, collapsed: props.collapsed }))
const byId = computed(() => new Map(props.nodes.map((n) => [n.id, n])))
const placed = computed(() => new Map(layout.value.placements.map((p) => [p.id, p])))
const childCount = computed(() => {
  const counts = new Map<string, number>()
  for (const n of props.nodes) if (n.parent_id) counts.set(n.parent_id, (counts.get(n.parent_id) ?? 0) + 1)
  return counts
})

const el = ref<HTMLDivElement | null>(null)
const scale = ref(1)
const tx = ref(0)
const ty = ref(0)

function isItem(n: SiteSurveyNode): boolean {
  return n.article_id !== null || n.quantity !== null
}
function height(n: SiteSurveyNode): number {
  return isItem(n) ? 46 : 36
}
function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
function detail(n: SiteSurveyNode): string {
  const qty = n.quantity !== null ? `× ${String(n.quantity).replace('.', ',')}${n.unit ? ` ${n.unit}` : ''}` : '× 1'
  return clip(n.article ? `${qty} · ${n.article.reference ?? n.article.designation}` : qty, 26)
}

const nodesView = computed(() =>
  layout.value.placements.map((p) => {
    const n = byId.value.get(p.id)!
    const h = height(n)
    return {
      id: p.id,
      x: p.x - W / 2,
      y: p.y - h / 2,
      h,
      side: p.side,
      cx: p.x,
      cy: p.y,
      label: clip(n.label || 'Sans titre', 22),
      empty: !n.label,
      item: isItem(n),
      detail: isItem(n) ? detail(n) : '',
      color: n.color ?? 'var(--ion-color-primary, #3880ff)',
      kids: childCount.value.get(n.id) ?? 0,
      hidden: p.hidden,
    }
  }),
)
const edges = computed(() =>
  layout.value.edges.map((e) => {
    const child = placed.value.get(e.to)!
    const parent = e.from ? placed.value.get(e.from) : null
    const sx = parent ? parent.x + child.side * (W / 2) : child.side * (ROOT_W / 2)
    const sy = parent ? parent.y : 0
    const ex = child.x - child.side * (W / 2)
    const ey = child.y
    const mx = (sx + ex) / 2
    return { id: e.to, d: `M ${sx} ${sy} C ${mx} ${sy}, ${mx} ${ey}, ${ex} ${ey}`, color: byId.value.get(e.to)?.color ?? 'var(--ion-color-primary, #3880ff)' }
  }),
)

/** Toute la carte dans la fenêtre. */
function fit(): void {
  const box = el.value?.getBoundingClientRect()
  if (!box || !box.width) return
  const b = layout.value.bounds
  const minX = b.minX - W / 2 - 40
  const maxX = b.maxX + W / 2 + 40
  const minY = b.minY - 50
  const maxY = b.maxY + 50
  const s = Math.min(1.2, Math.max(0.3, Math.min(box.width / (maxX - minX), box.height / (maxY - minY))))
  scale.value = s
  tx.value = box.width / 2 - ((minX + maxX) / 2) * s
  ty.value = box.height / 2 - ((minY + maxY) / 2) * s
}
function zoomAt(factor: number, px: number, py: number): void {
  const next = Math.min(2.5, Math.max(0.25, scale.value * factor))
  const k = next / scale.value
  tx.value = px - (px - tx.value) * k
  ty.value = py - (py - ty.value) * k
  scale.value = next
}
function zoom(factor: number): void {
  const box = el.value?.getBoundingClientRect()
  if (box) zoomAt(factor, box.width / 2, box.height / 2)
}
/** Amène un nœud au milieu de la fenêtre s'il en sort (après un ajout). */
function reveal(id: string): void {
  const p = placed.value.get(id)
  const box = el.value?.getBoundingClientRect()
  if (!p || !box) return
  const sx = p.x * scale.value + tx.value
  const sy = p.y * scale.value + ty.value
  if (sx < W || sx > box.width - W || sy < 40 || sy > box.height - 40) {
    tx.value += box.width / 2 - sx
    ty.value += box.height / 2 - sy
  }
}
defineExpose({ fit, reveal })

// Gestes : un doigt déplace, deux doigts zooment ; un toucher sans déplacement choisit
const pointers = new Map<number, { x: number; y: number }>()
let moved = 0
let pinch: { distance: number } | null = null

function local(e: PointerEvent): { x: number; y: number } {
  const box = el.value!.getBoundingClientRect()
  return { x: e.clientX - box.left, y: e.clientY - box.top }
}
function onDown(e: PointerEvent): void {
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, local(e))
  if (pointers.size === 1) moved = 0
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }]
    pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) }
  }
}
function onMove(e: PointerEvent): void {
  const prev = pointers.get(e.pointerId)
  if (!prev) return
  const cur = local(e)
  pointers.set(e.pointerId, cur)
  if (pointers.size === 1) {
    tx.value += cur.x - prev.x
    ty.value += cur.y - prev.y
    moved += Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y)
  } else if (pointers.size === 2 && pinch) {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }]
    const distance = Math.hypot(a.x - b.x, a.y - b.y)
    if (pinch.distance > 0) zoomAt(distance / pinch.distance, (a.x + b.x) / 2, (a.y + b.y) / 2)
    pinch.distance = distance
    moved += 100
  }
}
function onUp(e: PointerEvent): void {
  const wasSingle = pointers.size === 1
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinch = null
  if (!wasSingle || moved > 6) return
  const target = (e.target as Element | null)?.closest('[data-toggle], [data-node]') as HTMLElement | SVGElement | null
  const toggle = target?.getAttribute('data-toggle')
  if (toggle) return emit('toggle', toggle)
  const node = target?.getAttribute('data-node')
  emit('select', node ?? null)
}
function onWheel(e: WheelEvent): void {
  const p = { x: e.offsetX, y: e.offsetY }
  zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, p.x, p.y)
}

onMounted(fit)
watch(
  () => props.nodes.length === 0,
  (empty) => empty && fit(),
)
</script>

<template>
  <div ref="el" class="mindmap" @wheel.prevent="onWheel">
    <svg
      class="surface"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <g :transform="`translate(${tx} ${ty}) scale(${scale})`">
        <path v-for="e in edges" :key="e.id" :d="e.d" :stroke="e.color" class="edge" />

        <g :data-node="ROOT" class="node root" :class="{ selected: selected === ROOT }">
          <rect :x="-ROOT_W / 2" y="-26" :width="ROOT_W" height="52" rx="26" />
          <text x="0" y="5" text-anchor="middle">{{ clip(title || 'Visite sans titre', 22) }}</text>
        </g>

        <g v-for="n in nodesView" :key="n.id" :data-node="n.id" class="node" :class="{ selected: selected === n.id, item: n.item }">
          <rect :x="n.x" :y="n.y" :width="W" :height="n.h" rx="8" :stroke="n.color" />
          <rect :x="n.side === 1 ? n.x : n.x + W - 5" :y="n.y" width="5" :height="n.h" :fill="n.color" class="stripe" />
          <text :x="n.cx" :y="n.item ? n.cy - 4 : n.cy + 5" text-anchor="middle" :class="{ placeholder: n.empty }">{{ n.label }}</text>
          <text v-if="n.item" :x="n.cx" :y="n.cy + 13" text-anchor="middle" class="detail">{{ n.detail }}</text>
          <g v-if="n.kids" :data-toggle="n.id" class="toggle">
            <circle :cx="n.cx + n.side * (W / 2 + 12)" :cy="n.cy" r="11" :stroke="n.color" />
            <text :x="n.cx + n.side * (W / 2 + 12)" :y="n.cy + 4" text-anchor="middle">{{ n.hidden ? `+${n.hidden}` : '−' }}</text>
          </g>
        </g>
      </g>
    </svg>
    <div class="zoom">
      <button type="button" title="Zoom avant" aria-label="Zoom avant" @click="zoom(1.25)"><IonIcon :icon="add" aria-hidden="true" /></button>
      <button type="button" title="Zoom arrière" aria-label="Zoom arrière" @click="zoom(0.8)"><IonIcon :icon="remove" aria-hidden="true" /></button>
      <button type="button" title="Toute la carte" aria-label="Toute la carte" @click="fit"><IonIcon :icon="expandOutline" aria-hidden="true" /></button>
    </div>
  </div>
</template>

<style scoped>
.mindmap {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background:
    radial-gradient(circle, var(--ion-color-light-shade, #d7d8da) 1px, transparent 1px) 0 0 / 22px 22px,
    var(--ion-background-color, #fff);
}

.surface {
  width: 100%;
  height: 100%;
  touch-action: none;
  user-select: none;
  cursor: grab;
}

.edge {
  fill: none;
  stroke-width: 2.5;
  opacity: 0.75;
}

.node {
  cursor: pointer;
}

.node rect {
  fill: var(--ion-background-color, #fff);
  stroke-width: 1.5;
}

.node .stripe {
  stroke: none;
}

.node text {
  font-size: 13px;
  fill: var(--ion-text-color, #000);
  pointer-events: none;
}

.node text.detail {
  font-size: 11px;
  fill: var(--ion-color-medium, #92949c);
}

.node text.placeholder {
  fill: var(--ion-color-medium, #92949c);
  font-style: italic;
}

.node.item rect:first-of-type {
  fill: color-mix(in srgb, var(--ion-background-color, #fff) 92%, var(--ion-color-primary, #3880ff));
}

.node.root rect {
  fill: var(--ion-color-primary, #3880ff);
  stroke: none;
}

.node.root text {
  fill: var(--ion-color-primary-contrast, #fff);
  font-size: 15px;
  font-weight: 600;
}

.node.selected rect:first-of-type {
  stroke-width: 3.5;
}

.node.root.selected rect {
  stroke: var(--ion-text-color, #000);
  stroke-width: 3;
}

.toggle circle {
  fill: var(--ion-background-color, #fff);
  stroke-width: 1.5;
}

.toggle text {
  font-size: 11px !important;
  font-weight: 600;
}

.zoom {
  position: absolute;
  right: 0.75rem;
  bottom: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.zoom button {
  display: grid;
  place-items: center;
  font-size: 1.25rem;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  border: 1px solid var(--ion-color-light-shade, #d7d8da);
  background: var(--ion-background-color, #fff);
  color: var(--ion-text-color, #000);
  cursor: pointer;
  box-shadow: 0 1px 3px rgb(0 0 0 / 15%);
}
</style>
