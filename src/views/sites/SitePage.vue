<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  IonAccordion,
  IonAccordionGroup,
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonProgressBar,
  IonSearchbar,
  IonText,
  IonThumbnail,
  IonTitle,
  IonToolbar,
  actionSheetController,
  alertController,
  toastController,
  IonIcon,
} from '@ionic/vue'
import { attachOutline, documentTextOutline, gitNetworkOutline, listOutline, serverOutline } from 'ionicons/icons'
import { EQUIPMENT_STATUSES, QUANTITY_PDF_MODES, equipmentTotals, equipmentTree, imagePaddingStyle, placeLabel } from '@dash4/shared'
import type { Equipment, InstalledSystem, QuantityPdfMode } from '@dash4/shared'
import { useSitesStore } from '@/stores/sites'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import RackDrawing from '@/components/RackDrawing.vue'
import { api } from '@/services/api'
import { keepFile, keptFile, openDocument } from '@/offline/files'
import { cachedFetch } from '@/offline/cache'
import { equipmentMatches, statusColor } from '@/utils/sites'
import PullToRefresh from '@/components/PullToRefresh.vue'

/** Chantier d'un projet sur le téléphone : systèmes, équipements et caractéristiques, lisibles sans réseau. */
const props = defineProps<{ projectId: string }>()
const store = useSitesStore()
const sync = useSyncStore()
const id = computed(() => Number(props.projectId))
const site = computed(() => store.sites[id.value] ?? null)
const search = ref('')
/** Photos d'articles qui ne se chargent pas (hors ligne, pas encore en cache) : la vignette est masquée. */
const brokenImages = ref(new Set<string>())

onMounted(async () => {
  await store.load(id.value)
  void store.refresh(id.value)
  void store.loadPlans(id.value)
})
const plans = computed(() => store.plans[id.value] ?? [])
async function refreshPage(): Promise<void> {
  await store.refresh(id.value)
}

/**
 * Synoptique des bâtiments (PDF) : un bâtiment ou tous, avec ou sans les équipements, anonyme ou non
 * (sans les informations de l'entreprise : logo, nom, coordonnées, mentions).
 * Gardé sur le téléphone une fois ouvert (relisible hors ligne).
 */
async function openSynoptic(anonymous = false): Promise<void> {
  const s = site.value
  if (!s?.buildings.length) return
  const buildings = s.buildings.length > 1 ? [{ id: null as number | null, name: 'Tous les bâtiments' }, ...s.buildings] : s.buildings
  const pick = await actionSheetController.create({
    header: anonymous ? 'Synoptique anonyme (PDF)' : 'Synoptique (PDF)',
    subHeader: anonymous ? "Sans les informations de l'entreprise" : undefined,
    buttons: [
      ...buildings.flatMap((b) => [
        { text: `${b.name} — avec les équipements`, data: { buildingId: b.id, equipment: true, anonymous } },
        { text: `${b.name} — sans les équipements`, data: { buildingId: b.id, equipment: false, anonymous } },
      ]),
      ...(anonymous ? [] : [{ text: 'Version anonyme…', data: 'anonymous' as const }]),
      { text: 'Annuler', role: 'cancel' },
    ],
  })
  await pick.present()
  const { data } = await pick.onDidDismiss<{ buildingId: number | null; equipment: boolean; anonymous: boolean } | 'anonymous'>()
  if (data === 'anonymous') return openSynoptic(true)
  if (!data) return
  const key = `synoptic-${id.value}-${data.buildingId ?? 'all'}-${data.equipment ? 'eq' : 'plain'}${data.anonymous ? '-anon' : ''}`
  try {
    let blob: Blob | null = null
    if (sync.online) {
      blob = await api.synoptic(id.value, data)
      await keepFile(key, data.anonymous ? 'Synoptique anonyme' : 'Synoptique', blob).catch(() => false)
    } else {
      blob = await keptFile(key)
    }
    if (!blob) throw new Error("Synoptique pas encore sur le téléphone : ouvrez-le une fois avec le réseau.")
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    const toast = await toastController.create({ message: (e as Error).message, duration: 3000, position: 'top', color: 'warning' })
    await toast.present()
  }
}

/**
 * Systèmes du chantier (PDF, sans prix ni équipements retirés) : tous ou un seul, fusionnés et/ou
 * détaillés par niveau. Gardé sur le téléphone une fois ouvert (relisible hors ligne).
 */
async function openSystemsPdf(): Promise<void> {
  const s = site.value
  if (!s?.systems.length) return
  const systems = s.systems.length > 1 ? [{ id: null as number | null, name: 'Tous les systèmes' }, ...s.systems] : s.systems
  const pickSystem = await actionSheetController.create({
    header: 'Systèmes (PDF)',
    buttons: [...systems.map((x) => ({ text: x.name, data: { systemId: x.id } })), { text: 'Annuler', role: 'cancel' }],
  })
  await pickSystem.present()
  const chosen = (await pickSystem.onDidDismiss<{ systemId: number | null }>()).data
  if (!chosen) return
  const pickMode = await actionSheetController.create({
    header: 'Présentation',
    buttons: [...QUANTITY_PDF_MODES.map((m) => ({ text: m.label, data: m.value })), { text: 'Annuler', role: 'cancel' }],
  })
  await pickMode.present()
  const mode = (await pickMode.onDidDismiss<QuantityPdfMode>()).data
  if (!mode) return
  const key = `systems-${id.value}-${chosen.systemId ?? 'all'}-${mode}`
  try {
    let blob: Blob | null = null
    if (sync.online) {
      blob = await api.systemsPdf(id.value, { mode, systemId: chosen.systemId })
      await keepFile(key, 'Systèmes du chantier', blob).catch(() => false)
    } else {
      blob = await keptFile(key)
    }
    if (!blob) throw new Error('PDF pas encore sur le téléphone : ouvrez-le une fois avec le réseau.')
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    const toast = await toastController.create({ message: (e as Error).message, duration: 3000, position: 'top', color: 'warning' })
    await toast.present()
  }
}

/** Documents d'un système : ceux du chantier et ceux de référence du catalogue (gardés pour le hors ligne). */
const docsCount = (s: InstalledSystem) => (s.documents_count ?? 0) + (s.system?.documents_count ?? 0)
async function systemDocs(s: InstalledSystem): Promise<void> {
  const [own, ref] = await Promise.all([
    cachedFetch(`documents.installed-systems.${s.id}`, () => api.documents.list('installed-systems', s.id)).catch(() => ({ data: null })),
    s.system ? cachedFetch(`documents.systems.${s.system.id}`, () => api.documents.list('systems', s.system!.id)).catch(() => ({ data: null })) : Promise.resolve({ data: [] }),
  ])
  const list = [...(own.data ?? []).map((d) => ({ d, from: 'Chantier' })), ...(ref.data ?? []).map((d) => ({ d, from: 'Référence' }))]
  if (!list.length) {
    const t = await toastController.create({ message: own.data === null ? 'Documents pas encore sur le téléphone : ouvrez-les une fois avec le réseau.' : 'Aucun document pour ce système.', duration: 2500, position: 'top' })
    return void (await t.present())
  }
  const sheet = await actionSheetController.create({
    header: `Documents — ${s.name}`,
    buttons: [...list.map(({ d, from }) => ({ text: `${d.name} · ${from}`, data: d })), { text: 'Fermer', role: 'cancel' }],
  })
  await sheet.present()
  const { data } = await sheet.onDidDismiss()
  if (!data) return
  try {
    await openDocument(data)
  } catch (e) {
    const t = await toastController.create({ message: (e as Error).message, duration: 3000, position: 'top', color: 'warning' })
    await t.present()
  }
}

/** Baies : nom d'un équipement lié, et schéma PDF (gardé pour le hors ligne). */
function equipmentName(id: number | null): string | null {
  if (!id || !site.value) return null
  for (const s of site.value.systems) {
    const e = s.equipment?.find((x) => x.id === id)
    if (e) return `${e.name}${e.model ? ` (${e.model})` : ''} · ${s.name}`
  }
  return null
}
async function rackPdf(rackId: number): Promise<void> {
  const key = `rack-${rackId}`
  try {
    let blob: Blob | null = null
    if (sync.online) {
      blob = await api.sites.rackPdf(rackId)
      await keepFile(key, 'Baie', blob).catch(() => false)
    } else {
      blob = await keptFile(key)
    }
    if (!blob) throw new Error('Schéma pas encore sur le téléphone : ouvrez-le une fois avec le réseau.')
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    const t = await toastController.create({ message: (e as Error).message, duration: 3000, position: 'top', color: 'warning' })
    await t.present()
  }
}

const visibleEquipment = (s: InstalledSystem) => equipmentTree((s.equipment ?? []).filter((e) => equipmentMatches(e, search.value)))

async function copy(text: string): Promise<void> {
  await navigator.clipboard?.writeText(text).catch(() => undefined)
  const toast = await toastController.create({ message: 'Copié.', duration: 1200, position: 'top' })
  await toast.present()
}

async function progress(s: InstalledSystem): Promise<void> {
  const alert = await alertController.create({
    header: `Avancement — ${s.name}`,
    inputs: [
      { name: 'percent', type: 'number', min: 0, max: 100, value: s.progress, placeholder: 'Pourcentage' },
      { name: 'note', type: 'textarea', placeholder: 'Note (facultatif)' },
    ],
    buttons: [
      { text: 'Annuler', role: 'cancel' },
      {
        text: 'Enregistrer',
        handler: (v: { percent?: string; note?: string }) => {
          const percent = Math.round(Number(v.percent))
          if (!Number.isFinite(percent) || percent < 0 || percent > 100) return false
          void store.addProgress(id.value, s.id, percent, v.note?.trim() || null)
          return true
        },
      },
    ],
  })
  await alert.present()
}

const router = useRouter()
const auth = useAuthStore()
const canStock = computed(() => auth.can('stock.view'))
/** Documentation (documents, liens, notes) de l'article du stock lié à l'équipement. */
function openArticleDocs(e: Equipment): void {
  if (!e.article) return
  void router.push({ name: 'article-docs', params: { id: e.article.id }, state: { articleName: e.article.designation } })
}
function edit(e: Equipment): void {
  void router.push({ name: 'equipment-edit', params: { projectId: id.value, equipmentId: e.id } })
}

async function changeStatus(e: Equipment): Promise<void> {
  const sheet = await actionSheetController.create({
    header: e.name,
    buttons: [
      ...EQUIPMENT_STATUSES.map((s) => ({ text: s.label, handler: () => void store.setEquipmentStatus(id.value, e.id, s.value) })),
      { text: 'Annuler', role: 'cancel' },
    ],
  })
  await sheet.present()
}
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/" text="Retour" /></IonButtons>
        <IonTitle>{{ site?.project.name ?? 'Chantier' }}</IonTitle>
        <IonButtons v-if="site?.buildings.length" slot="end">
          <IonButton aria-label="Synoptique (PDF)" @click="openSynoptic()"><IonIcon slot="icon-only" :icon="gitNetworkOutline" /></IonButton>
          <IonButton v-if="site?.systems.length" aria-label="Systèmes (PDF)" @click="openSystemsPdf()"><IonIcon slot="icon-only" :icon="listOutline" /></IonButton>
        </IonButtons>
      </IonToolbar>
      <IonToolbar v-if="site?.systems.length">
        <IonSearchbar v-model="search" placeholder="Équipement, adresse IP, n° de série…" :debounce="150" />
      </IonToolbar>
    </IonHeader>
    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <div v-if="store.errors[id]" class="ion-padding-horizontal"><IonText color="danger"><p>{{ store.errors[id] }}</p></IonText></div>
      <div v-if="!site" class="ion-padding ion-text-center">
        <IonText color="medium"><p>{{ sync.online ? 'Chargement du chantier…' : "Ce chantier n'est pas encore sur le téléphone : ouvrez-le une fois avec le réseau." }}</p></IonText>
      </div>

      <template v-else>
        <div class="ion-padding summary">
          <div><strong>{{ site.progress }} %</strong><IonNote> avancement global</IonNote></div>
          <IonProgressBar :value="site.progress / 100" />
          <IonNote>{{ site.systems.length }} système(s) · {{ site.equipment_count }} équipement(s) · {{ site.buildings.length }} bâtiment(s)</IonNote>
        </div>

        <IonList v-if="plans.length" inset>
          <IonItem v-for="p in plans" :key="p.id" :router-link="{ name: 'site-plan', params: { projectId: id, planId: p.id } }" detail>
            <IonLabel>{{ p.name }}<p>{{ p.kind === 'pdf' ? 'PDF' : 'Image' }} · {{ p.markers?.length ?? 0 }} repère(s)</p></IonLabel>
          </IonItem>
        </IonList>

        <p v-if="!site.systems.length" class="ion-padding"><IonText color="medium">Aucun système installé sur ce chantier.</IonText></p>
        <IonAccordionGroup :multiple="true">
          <IonAccordion v-for="s in site.systems" :key="s.id" :value="String(s.id)">
            <IonItem slot="header">
              <IonLabel class="ion-text-wrap">
                <h2>{{ s.name }}</h2>
                <p>{{ equipmentTotals(s.equipment ?? []).map((t) => `${t.quantity} × ${t.label}`).join(' · ') || 'Aucun équipement' }}</p>
                <IonProgressBar :value="s.progress / 100" class="bar" />
              </IonLabel>
              <IonBadge slot="end" color="medium">{{ s.progress }} %</IonBadge>
            </IonItem>
            <div slot="content">
              <IonItem v-if="docsCount(s)" button :detail="true" @click="systemDocs(s)">
                <IonIcon slot="start" :icon="attachOutline" />
                <IonLabel>Documents du système ({{ docsCount(s) }})</IonLabel>
              </IonItem>
              <div v-if="site.can.manage" class="ion-padding-horizontal ion-padding-top tools">
                <IonButton size="small" fill="outline" @click="progress(s)">Relever l'avancement</IonButton>
                <IonButton size="small" fill="outline" :router-link="{ name: 'equipment-new', params: { projectId: id }, query: { system: s.id } }">Ajouter un équipement</IonButton>
              </div>
              <IonList>
                <template v-for="node in visibleEquipment(s)" :key="node.item.id">
                  <IonItem
                    v-for="e in [node.item, ...node.children]"
                    :key="e.id"
                    :class="{ child: e.parent_id }"
                    :button="site.can.manage && e.id > 0"
                    :detail="false"
                    @click="site.can.manage && e.id > 0 && edit(e)"
                  >
                    <IonThumbnail v-if="e.article?.image_url && !brokenImages.has(e.article.image_url)" slot="start" class="article-thumb">
                      <img :src="e.article.image_url" :style="imagePaddingStyle(e.article.image_padding)" :alt="e.article.designation" loading="lazy" @error="brokenImages.add(e.article.image_url)" />
                    </IonThumbnail>
                    <IonLabel class="ion-text-wrap">
                      <h3>{{ e.quantity > 1 ? `${e.quantity} × ` : '' }}{{ e.name }}</h3>
                      <p>{{ [e.type, e.model, e.serial_number ? `N° ${e.serial_number}` : null].filter(Boolean).join(' · ') }}</p>
                      <p v-if="e.id < 0"><IonText color="medium">En attente d'envoi</IonText></p>
                      <p v-if="placeLabel(site, e.level_id, e.room_id)">{{ placeLabel(site, e.level_id, e.room_id) }}</p>
                      <p v-if="e.article && canStock" class="article-doc">
                        <a href="#" @click.prevent.stop="openArticleDocs(e)"><IonIcon :icon="documentTextOutline" /> {{ e.article.designation }} · documents, liens, notes</a>
                      </p>
                      <p v-for="c in e.characteristics" :key="c.label" class="char" @click.stop="copy(c.value)">
                        <span>{{ c.label }} :</span> <strong>{{ c.value }}</strong>
                      </p>
                    </IonLabel>
                    <IonBadge slot="end" :color="statusColor(e.status.value)" @click.stop="site.can.manage && e.id > 0 && changeStatus(e)">{{ e.status.label }}</IonBadge>
                  </IonItem>
                </template>
                <IonItem v-if="search && !visibleEquipment(s).length" lines="none"><IonNote>Aucun équipement ne correspond.</IonNote></IonItem>
              </IonList>
            </div>
          </IonAccordion>
        </IonAccordionGroup>

        <template v-if="site.racks?.length">
          <h2 class="section-title ion-padding-horizontal">Baies</h2>
          <IonAccordionGroup :multiple="true">
            <IonAccordion v-for="r in site.racks" :key="r.id" :value="`rack-${r.id}`">
              <IonItem slot="header">
                <IonIcon slot="start" :icon="serverOutline" />
                <IonLabel class="ion-text-wrap">
                  <h2>{{ r.name }}</h2>
                  <p>{{ r.height_u }} U · {{ r.items.length }} élément(s)<template v-if="placeLabel(site, r.level_id, r.room_id)"> · {{ placeLabel(site, r.level_id, r.room_id) }}</template></p>
                </IonLabel>
              </IonItem>
              <div slot="content">
                <div class="ion-padding-horizontal ion-padding-top"><IonButton size="small" fill="outline" @click="rackPdf(r.id)">Schéma PDF</IonButton></div>
                <RackDrawing :rack="r" :equipment-name="equipmentName" />
              </div>
            </IonAccordion>
          </IonAccordionGroup>
        </template>
      </template>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.article-thumb {
  --size: 3rem;
  --border-radius: 6px;
  background: #fff;
}

.article-thumb img {
  object-fit: contain;
}

.summary {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.bar {
  margin-top: 0.375rem;
}

.child {
  --padding-start: 2rem;
}

.article-doc a {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--ion-color-primary);
  text-decoration: none;
}
.char {
  font-family: ui-monospace, monospace;
}
.section-title {
  font-size: 1.05rem;
  margin: 20px 0 6px;
}
</style>
