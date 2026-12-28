<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonNote,
  IonPage,
  IonSearchbar,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  toastController,
} from '@ionic/vue'
import { dashcadEquipment, filterDashcadEquipment, isDashcadMessage } from '@dash4/shared'
import type { DashcadEquipment, DashcadToHost, HostToDashcad } from '@dash4/shared'
import { kv } from '@/offline/db'
import { useSitesStore } from '@/stores/sites'
import { useSyncStore } from '@/stores/sync'
import { cadBaseRevision, cadToOpen, pendingCadKey, type PendingCad } from '@/utils/planCad'

/**
 * Plan DashCAD sur le téléphone, hors ligne : DashCAD embarqué dans l'application (public/dashcad).
 * Ouverture depuis la copie du téléphone ; un enregistrement part dans la file d'attente (copie sur le serveur
 * si le plan a changé ailleurs entre-temps, rien n'est perdu).
 */
const props = defineProps<{ projectId: string; planId: string }>()
const store = useSitesStore()
const sync = useSyncStore()

const frame = ref<HTMLIFrameElement | null>(null)
const ready = ref(false)
const opened = ref(false)
const dirty = ref(false)
const local = ref(false)
const failed = ref<string | null>(null)

const projectId = computed(() => Number(props.projectId))
const plan = computed(() => (store.plans[projectId.value] ?? []).find((p) => p.id === Number(props.planId)) ?? null)
const site = computed(() => store.sites[projectId.value] ?? null)
const readOnly = computed(() => !site.value?.can.manage)
const equipment = computed<DashcadEquipment[]>(() => dashcadEquipment(site.value?.systems ?? []))
let doc: string | null = null

const send = (msg: HostToDashcad) => frame.value?.contentWindow?.postMessage(msg, window.location.origin)
const toast = async (message: string) => (await toastController.create({ message, duration: 3500 })).present()

async function pendingVersion(): Promise<{ pending: PendingCad | null; stillPending: boolean }> {
  const pending = (await kv.get<PendingCad>(pendingCadKey(Number(props.planId)))) ?? null
  await sync.refreshPending()
  const stillPending = !!pending && sync.pending.some((i) => i.id === pending.outboxId)
  if (pending && !stillPending) await kv.delete(pendingCadKey(Number(props.planId)))
  return { pending, stillPending }
}

async function load(): Promise<void> {
  try {
    await Promise.all([store.load(projectId.value), store.loadPlans(projectId.value)])
    void store.refresh(projectId.value).catch(() => undefined)
    if (!plan.value) throw new Error("Plan introuvable sur le téléphone : ouvrez-le une fois avec du réseau.")
    const { pending, stillPending } = await pendingVersion()
    let serverDoc: string | null = null
    if (!(pending && stillPending)) serverDoc = await (await store.planFile(plan.value)).text()
    const chosen = cadToOpen(pending, stillPending, serverDoc)
    doc = chosen.doc
    local.value = chosen.local
    loaded = true
    openWhenReady()
  } catch (e) {
    failed.value = (e as Error).message || 'Plan illisible'
  }
}

let loaded = false
function openWhenReady(): void {
  if (!ready.value || opened.value || !loaded || !plan.value) return
  opened.value = true
  send({ dash4: 1, type: 'open', doc, name: plan.value.name, readOnly: readOnly.value, equipment: equipment.value.map((e) => ({ id: e.id, label: e.label, article_id: e.article_id ?? null })) })
}

/** Enregistrement : dans la file d'attente, en remplaçant un enregistrement de ce plan pas encore envoyé. */
async function save(msg: Extract<DashcadToHost, { type: 'save' }>): Promise<void> {
  if (!plan.value) return
  try {
    const { pending, stillPending } = await pendingVersion()
    const replaceable = stillPending && !sync.syncing
    if (pending && replaceable) await sync.discard(pending.outboxId)
    const base = cadBaseRevision(pending, replaceable, plan.value.revision)
    const name = msg.name || plan.value.name
    const item = await sync.enqueue({
      type: 'plan_cad',
      label: `Plan « ${name} »`,
      method: 'PUT',
      path: `plans/${plan.value.id}/cad`,
      payload: {
        doc: msg.doc,
        base_revision: base,
        name,
        render: msg.render?.url ?? null,
        render_width: msg.render?.width ?? null,
        render_height: msg.render?.height ?? null,
        markers: msg.markers,
        on_conflict: 'copy',
        client_uuid: crypto.randomUUID(),
      },
    })
    await kv.set(pendingCadKey(plan.value.id), { doc: msg.doc, name, base_revision: base, outboxId: item.id, savedAt: Date.now() } satisfies PendingCad)
    doc = msg.doc
    local.value = true
    dirty.value = false
    send({ dash4: 1, type: 'saved', revision: base })
    await toast(sync.online ? 'Plan enregistré, envoi en cours.' : 'Plan enregistré sur le téléphone : il partira au retour du réseau.')
  } catch (e) {
    send({ dash4: 1, type: 'save-failed', message: (e as Error).message })
    await toast(`Enregistrement impossible : ${(e as Error).message}`)
  }
}

// --- Lien symbole ↔ équipement ---------------------------------------------------------------------
const picker = ref({ open: false, index: -1, tag: '', current: null as number | null, query: '' })
const choices = computed(() => filterDashcadEquipment(equipment.value, picker.value.query))
function pick(e: DashcadEquipment | null): void {
  send({ dash4: 1, type: 'linked', index: picker.value.index, equipment: e })
  picker.value.open = false
}

function onMessage(event: MessageEvent): void {
  if (event.source !== frame.value?.contentWindow || !isDashcadMessage(event.data)) return
  const msg = event.data
  if (msg.type === 'ready') {
    ready.value = true
    opened.value = false
    openWhenReady()
  } else if (msg.type === 'dirty') dirty.value = true
  else if (msg.type === 'save') void save(msg)
  else if (msg.type === 'pick-equipment') picker.value = { open: true, index: msg.index, tag: msg.tag, current: msg.current, query: '' }
}

onMounted(() => {
  window.addEventListener('message', onMessage)
  void load()
})
onBeforeUnmount(() => window.removeEventListener('message', onMessage))
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton :default-href="`/chantier/${projectId}`" text="" /></IonButtons>
        <IonTitle>{{ plan?.name ?? 'Plan' }}</IonTitle>
        <IonButtons slot="end">
          <IonNote v-if="readOnly && opened" class="state">Lecture seule</IonNote>
          <IonNote v-else-if="dirty" class="state warn">Non enregistré</IonNote>
          <IonNote v-else-if="local" class="state">Sur le téléphone</IonNote>
          <IonButton v-if="!readOnly && opened" :disabled="!dirty" @click="send({ dash4: 1, type: 'request-save' })">Enregistrer</IonButton>
        </IonButtons>
      </IonToolbar>
    </IonHeader>
    <IonContent :scroll-y="false">
      <div v-if="failed" class="ion-padding"><IonText color="danger">{{ failed }}</IonText></div>
      <div v-else class="cad">
        <div v-if="!opened" class="center"><IonSpinner /><IonNote>Ouverture de DashCAD…</IonNote></div>
        <iframe ref="frame" src="/dashcad/index.html" title="DashCAD" :class="{ hidden: !opened }" />
      </div>

      <IonModal :is-open="picker.open" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 1]" @did-dismiss="picker.open = false">
        <IonHeader>
          <IonToolbar>
            <IonTitle>Équipement de {{ picker.tag }}</IonTitle>
            <IonButtons slot="end"><IonButton @click="picker.open = false">Fermer</IonButton></IonButtons>
          </IonToolbar>
          <IonToolbar><IonSearchbar v-model="picker.query" placeholder="Chercher un équipement" /></IonToolbar>
        </IonHeader>
        <IonContent>
          <IonList>
            <IonItem v-if="picker.current" button :detail="false" @click="pick(null)"><IonLabel color="danger">Délier l'équipement</IonLabel></IonItem>
            <IonItem v-for="e in choices" :key="e.id" button :detail="false" @click="pick(e)">
              <IonLabel>
                <h3>{{ e.label }}<span v-if="e.id === picker.current"> ✓</span></h3>
                <p>{{ e.system }}</p>
              </IonLabel>
            </IonItem>
            <IonItem v-if="!choices.length" lines="none"><IonLabel class="ion-text-wrap"><IonNote>Aucun équipement : ils s'ajoutent dans le chantier.</IonNote></IonLabel></IonItem>
          </IonList>
        </IonContent>
      </IonModal>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.cad {
  position: relative;
  height: 100%;
}

.cad iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}

.cad iframe.hidden {
  visibility: hidden;
}

.center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}

.state {
  font-size: 0.8rem;
  padding: 0 0.5rem;
}

.warn {
  color: var(--ion-color-warning-shade);
}
</style>
