<script setup lang="ts">
import CardList from '@/components/CardList.vue'
import ViewModeButton from '@/components/ViewModeButton.vue'
import { useViewMode } from '@/composables/useViewMode'
import { markdownToText } from '@dash4/shared'
import MarkdownView from '@/components/MarkdownView.vue'
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/vue'
import {
  addCircleOutline,
  callOutline,
  cloudUploadOutline,
  createOutline,
  locationOutline,
  mailOutline,
  personAddOutline,
} from 'ionicons/icons'
import type { Contact } from '@dash4/shared'
import { useAuthStore } from '@/stores/auth'
import { useClientsStore } from '@/stores/clients'
import { useSyncStore } from '@/stores/sync'
import { useClientRequestsStore } from '@/stores/clientRequests'
import { useProjectsStore } from '@/stores/projects'
import { mailHref, telHref } from '@/utils/links'
import ClientLogo from '@/components/ClientLogo.vue'
import QuoteList from '@/components/QuoteList.vue'
import InvoiceList from '@/components/InvoiceList.vue'
import { useInvoicesStore } from '@/stores/invoices'
import { useQuotesStore } from '@/stores/quotes'
import { useSiteSurveysStore } from '@/stores/siteSurveys'
import { surveyItemCount } from '@dash4/shared'
import { TAB_SLUGS, clientTabs, tabFromSlug, type ClientTab } from '@/utils/clientTabs'
import PullToRefresh from '@/components/PullToRefresh.vue'

const props = defineProps<{ id: string }>()
const contactsView = useViewMode('contacts')
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
const auth = useAuthStore()
const store = useClientsStore()
const requests = useClientRequestsStore()
const projects = useProjectsStore()
const clientProjects = computed(() => projects.ofClient(Number(props.id)))
const quotes = useQuotesStore()
const clientQuotes = computed(() => quotes.ofClient(Number(props.id)))
const invoices = useInvoicesStore()
const clientInvoices = computed(() => invoices.ofClient(Number(props.id)))
const clientRequests = computed(() => requests.sorted.filter((r) => r.client_id === Number(props.id)))

const clientId = computed(() => Number(props.id))
const client = computed(() => store.findClient(clientId.value))
const contacts = computed(() => store.contactsOf(clientId.value))
const sync = useSyncStore()
const canEdit = computed(() => auth.can('clients.update'))
// Modification faite sur le téléphone pas encore arrivée sur le serveur (ou refusée par lui)
const clientEdits = computed(() => store.pendingEdits(`clients/${clientId.value}`))
const contactEdit = (id: number) => store.pendingEdits(`contacts/${id}`)[0]
const pendingContacts = computed(() =>
  store.pendingContacts.filter((item) => item.payload.client_id === clientId.value),
)

function contactPhones(contact: Contact): string[] {
  return [contact.phone, ...(contact.phones ?? []).map((p) => p.number)].filter((v): v is string => !!v)
}

function contactEmails(contact: Contact): string[] {
  return [contact.email, ...(contact.emails ?? []).map((e) => e.address)].filter((v): v is string => !!v)
}

const route = useRoute()
const router = useRouter()
const surveys = useSiteSurveysStore()
const clientSurveys = computed(() => surveys.list.filter((s) => s.client_id === clientId.value))

const tabs = computed(() =>
  clientTabs(
    {
      projects: projects.allowed(),
      quotes: quotes.allowed(),
      invoices: invoices.allowed(),
      requests: auth.canAny(['client_requests.view', 'client_requests.view.own', 'client_requests.create']),
      surveys: surveys.allowed(),
    },
    {
      contacts: contacts.value.length + pendingContacts.value.length,
      projects: clientProjects.value.length,
      quotes: clientQuotes.value.length,
      invoices: clientInvoices.value.length,
      requests: clientRequests.value.length,
      surveys: clientSurveys.value.length,
    },
  ),
)
// Onglet gardé dans l'adresse (`?onglet=devis`) : le retour depuis un devis rouvre le bon onglet
const tab = computed<ClientTab>({
  get: () => tabFromSlug(route.query.onglet, tabs.value),
  set: (value) => void router.replace({ query: { ...route.query, onglet: value === 'info' ? undefined : TAB_SLUGS[value] } }),
})

/** « Tirer pour actualiser » : recharge les données de l'écran depuis le serveur. */
async function refreshPage(): Promise<void> {
  await Promise.all([store.refresh(), requests.refresh(), projects.refresh(), quotes.refresh(), invoices.refresh(), surveys.refresh()])
}

onMounted(() => {
  void surveys.load()
  void store.load()
  void requests.load()
  void projects.load()
  void quotes.load().then(() => quotes.refresh()).catch(() => undefined)
  void invoices.load().then(() => invoices.refresh()).catch(() => undefined)
})
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start">
          <IonBackButton default-href="/clients" text="Clients" />
        </IonButtons>
        <IonTitle>{{ client?.name ?? 'Client' }}</IonTitle>
        <IonButtons v-if="client && canEdit" slot="end">
          <IonButton :router-link="{ name: 'client-edit', params: { id: client.id } }" aria-label="Modifier le client">
            <IonIcon slot="icon-only" :icon="createOutline" aria-hidden="true" />
          </IonButton>
        </IonButtons>
      </IonToolbar>
      <IonToolbar v-if="client">
        <IonSegment :value="tab" scrollable @ion-change="(e) => (tab = e.detail.value as ClientTab)">
          <IonSegmentButton v-for="t in tabs" :key="t.value" :value="t.value">
            <IonLabel>{{ t.label }}<span v-if="t.count" class="count">{{ t.count }}</span></IonLabel>
          </IonSegmentButton>
        </IonSegment>
      </IonToolbar>
    </IonHeader>

    <IonContent>
      <PullToRefresh :refresh="refreshPage" />
      <div v-if="!client" class="ion-padding ion-text-center">
        <IonText color="medium"><p>Ce client n'est pas disponible sur le téléphone.</p></IonText>
      </div>

      <template v-else>
        <IonList v-if="tab === 'info'" inset>
          <IonItem v-for="edit in clientEdits" :key="edit.id" lines="full">
            <IonIcon slot="start" :icon="cloudUploadOutline" :color="edit.lastError ? 'danger' : 'warning'" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">
              <p>{{ edit.lastError ? `Modification refusée : ${edit.lastError}` : sync.online ? 'Modification en cours d\'envoi' : 'Modification en attente d\'envoi' }}</p>
            </IonLabel>
          </IonItem>
          <IonItem>
            <ClientLogo slot="start" :name="client.name" :url="client.logo_url" :size="56" />
            <IonLabel>
              <h1>{{ client.name }}</h1>
              <p>{{ client.type.label }} · {{ client.status.label }}</p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="client.address">
            <IonIcon slot="start" :icon="locationOutline" aria-hidden="true" />
            <IonLabel class="ion-text-wrap">{{ client.address }}</IonLabel>
          </IonItem>
          <IonItem v-for="phone in client.phones" :key="`p${phone.id}`" :href="telHref(phone.number)">
            <IonIcon slot="start" :icon="callOutline" color="primary" aria-hidden="true" />
            <IonLabel>{{ phone.number }}</IonLabel>
            <IonNote v-if="phone.label" slot="end">{{ phone.label }}</IonNote>
          </IonItem>
          <IonItem v-for="email in client.emails" :key="`e${email.id}`" :href="mailHref(email.address)">
            <IonIcon slot="start" :icon="mailOutline" color="primary" aria-hidden="true" />
            <IonLabel>{{ email.address }}</IonLabel>
            <IonNote v-if="email.label" slot="end">{{ email.label }}</IonNote>
          </IonItem>
          <IonItem v-if="client.description">
            <IonLabel class="ion-text-wrap"><MarkdownView :text="client.description" /></IonLabel>
          </IonItem>
        </IonList>

        <template v-if="tab === 'quotes'">
          <QuoteList :quotes="clientQuotes" />
          <p v-if="!clientQuotes.length" class="empty">Aucun devis pour ce client.</p>
        </template>
        <template v-if="tab === 'invoices'">
          <InvoiceList :invoices="clientInvoices" />
          <p v-if="!clientInvoices.length" class="empty">Aucune facture pour ce client.</p>
        </template>
        <div v-if="tab === 'projects' && auth.can('projects.create')" class="ion-padding-horizontal">
          <IonButton expand="block" fill="outline" :router-link="{ name: 'project-new', query: { client: client.id } }">Nouveau projet</IonButton>
        </div>
        <p v-if="tab === 'projects' && !clientProjects.length" class="empty">Aucun projet pour ce client.</p>
        <IonList v-if="tab === 'projects' && clientProjects.length" inset>
          <IonListHeader><IonLabel>Projets</IonLabel></IonListHeader>
          <IonItem v-for="p in clientProjects" :key="p.id" :router-link="{ name: 'project', params: { id: p.id } }" detail>
            <IonLabel>
              <h3>{{ p.name }}</h3>
              <p>{{ p.status.label }}<template v-if="p.parent"> · sous-projet de {{ p.parent.name }}</template></p>
            </IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="tab === 'requests'" inset>
          <IonListHeader>
            <IonLabel>Demandes</IonLabel>
            <IonButton
              v-if="auth.can('client_requests.create')"
              :router-link="{ name: 'client-request-new', query: { client_id: client.id } }"
            >
              <IonIcon slot="start" :icon="addCircleOutline" aria-hidden="true" />
              Noter
            </IonButton>
          </IonListHeader>
          <IonItem
            v-for="r in clientRequests"
            :key="r.id"
            :router-link="{ name: 'client-request', params: { id: r.id } }"
            detail
          >
            <IonLabel class="ion-text-wrap">
              <h3>{{ markdownToText(r.body) }}</h3>
              <p>{{ r.status.label }} · {{ r.created_at ? new Date(r.created_at).toLocaleDateString('fr-FR') : '' }}</p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="!clientRequests.length">
            <IonLabel color="medium">Aucune demande.</IonLabel>
          </IonItem>
        </IonList>

        <IonList v-if="tab === 'surveys'" inset>
          <IonItem v-for="v in clientSurveys" :key="v.uuid" :router-link="`/visites/${v.uuid}`" detail>
            <IonLabel class="ion-text-wrap">
              <h3>{{ v.title }}</h3>
              <p>
                {{ v.visited_at ? new Date(`${v.visited_at}T12:00:00`).toLocaleDateString('fr-FR') : '' }} · {{ surveyItemCount(v.nodes) }} ligne(s)<template v-if="v.quote"> · devis {{ v.quote.number }}</template>
              </p>
            </IonLabel>
          </IonItem>
          <IonItem v-if="!clientSurveys.length">
            <IonLabel color="medium">Aucune visite de chantier.</IonLabel>
          </IonItem>
        </IonList>
        <IonList v-if="tab === 'contacts'" inset>
          <IonListHeader>
            <IonLabel>Contacts</IonLabel>
            <ViewModeButton v-if="contacts.length" v-model="contactsView" />
            <IonButton
              v-if="auth.can('clients.create')"
              :router-link="{ name: 'contact-new', params: { id: client.id } }"
            >
              <IonIcon slot="start" :icon="personAddOutline" aria-hidden="true" />
              Ajouter
            </IonButton>
          </IonListHeader>

          <IonItem v-for="item in pendingContacts" :key="item.id">
            <IonIcon slot="start" :icon="cloudUploadOutline" color="warning" aria-hidden="true" />
            <IonLabel>
              <h3>{{ item.payload.firstname }} {{ item.payload.lastname ?? '' }}</h3>
              <p>{{ item.lastError ?? 'En attente d\'envoi' }}</p>
            </IonLabel>
          </IonItem>

          <CardList v-if="contactsView === 'cards'" :items="contacts" card-class="contact-badge" min-width="14rem">
            <template #card="{ item }">
              <div class="badge-band" />
              <div class="badge-avatar" aria-hidden="true">{{ initials(item.full_name) }}</div>
              <div class="badge-body">
                <span class="badge-name">{{ item.civility ? `${item.civility.label} ` : '' }}{{ item.full_name }}</span>
                <span v-if="item.job_title" class="badge-job">{{ item.job_title }}</span>
                <span v-if="item.company" class="badge-company">{{ item.company }}</span>
              </div>
              <div v-if="contactPhones(item).length || contactEmails(item).length" class="badge-channels">
                <IonButton v-if="contactPhones(item)[0]" size="small" fill="outline" :href="telHref(contactPhones(item)[0]!)">
                  <IonIcon slot="start" :icon="callOutline" aria-hidden="true" /> Appeler
                </IonButton>
                <IonButton v-if="contactEmails(item)[0]" size="small" fill="outline" :href="mailHref(contactEmails(item)[0]!)">
                  <IonIcon slot="start" :icon="mailOutline" aria-hidden="true" /> E-mail
                </IonButton>
                <IonButton
                  v-if="canEdit"
                  size="small"
                  fill="clear"
                  :router-link="{ name: 'contact-edit', params: { id: client.id, contactId: item.id } }"
                  :aria-label="`Modifier ${item.full_name}`"
                >
                  <IonIcon slot="icon-only" :icon="createOutline" aria-hidden="true" />
                </IonButton>
              </div>
            </template>
          </CardList>
          <IonItem v-for="contact in contactsView === 'cards' ? [] : contacts" :key="contact.id">
            <IonLabel class="ion-text-wrap">
              <h3>{{ contact.civility ? `${contact.civility.label} ` : '' }}{{ contact.full_name }}</h3>
              <p v-if="contact.job_title">{{ contact.job_title }}</p>
              <p v-if="contactEdit(contact.id)" :class="contactEdit(contact.id)!.lastError ? 'edit-error' : 'edit-pending'">
                {{ contactEdit(contact.id)!.lastError ? `Modification refusée : ${contactEdit(contact.id)!.lastError}` : 'Modification en attente d\'envoi' }}
              </p>
              <p v-for="number in contactPhones(contact)" :key="number">
                <a :href="telHref(number)">{{ number }}</a>
              </p>
              <p v-for="address in contactEmails(contact)" :key="address">
                <a :href="mailHref(address)">{{ address }}</a>
              </p>
            </IonLabel>
            <IonButton
              v-if="contactPhones(contact)[0]"
              slot="end"
              fill="clear"
              :href="telHref(contactPhones(contact)[0]!)"
              aria-label="Appeler"
            >
              <IonIcon slot="icon-only" :icon="callOutline" aria-hidden="true" />
            </IonButton>
            <IonButton
              v-if="canEdit"
              slot="end"
              fill="clear"
              :router-link="{ name: 'contact-edit', params: { id: client.id, contactId: contact.id } }"
              :aria-label="`Modifier ${contact.full_name}`"
            >
              <IonIcon slot="icon-only" :icon="createOutline" aria-hidden="true" />
            </IonButton>
          </IonItem>

          <IonItem v-if="!contacts.length && !pendingContacts.length">
            <IonLabel color="medium">Aucun contact.</IonLabel>
          </IonItem>
        </IonList>
      </template>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.count {
  margin-left: 0.35rem;
  padding: 0 0.4rem;
  border-radius: 0.6rem;
  font-size: 0.75em;
  background: var(--ion-color-light-shade, #d7d8da);
  color: var(--ion-text-color);
}
.empty {
  text-align: center;
  color: var(--ion-color-medium);
  padding: 1rem;
}
.edit-pending {
  color: var(--tyto-warning-text);
}
.edit-error {
  color: var(--ion-color-danger);
}
.notes {
  white-space: pre-line;
}

a {
  color: var(--ion-color-primary);
  text-decoration: none;
}
</style>
