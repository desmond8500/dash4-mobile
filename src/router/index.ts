import { createRouter, createWebHistory } from '@ionic/vue-router'
import { useAuthStore } from '@/stores/auth'
import { onUnauthorized } from '@/services/api'
import { resolveNavigation } from './guard'
import TabsLayout from '@/views/TabsLayout.vue'
import type { RouteMeta } from 'vue-router'

/** Écrans clients : gestionnaires ayant le droit de voir les clients. */
const CLIENTS_META: RouteMeta = { accountTypes: ['manager'], permissions: ['clients.view', 'clients.view.own'] }

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/connexion',
      name: 'login',
      component: () => import('@/views/LoginPage.vue'),
      meta: { public: true },
    },
    {
      path: '/',
      component: TabsLayout,
      children: [
        { path: '', redirect: { name: 'home' } },
        {
          path: 'accueil',
          name: 'home',
          component: () => import('@/views/HomePage.vue'),
        },
        {
          path: 'demandes',
          name: 'client-requests',
          component: () => import('@/views/requests/RequestsPage.vue'),
          meta: { permissions: ['client_requests.view', 'client_requests.view.own'] },
        },
        {
          path: 'demandes/nouvelle',
          name: 'client-request-new',
          component: () => import('@/views/requests/RequestFormPage.vue'),
          meta: { permissions: ['client_requests.create'] },
        },
        {
          path: 'demandes/:id(\\d+)',
          name: 'client-request',
          component: () => import('@/views/requests/RequestDetailPage.vue'),
          props: true,
          meta: { permissions: ['client_requests.view', 'client_requests.view.own'] },
        },
        {
          path: 'visites',
          name: 'site-surveys',
          component: () => import('@/views/surveys/SurveysPage.vue'),
          meta: { permissions: ['site_surveys.view', 'site_surveys.view.own'] },
        },
        {
          path: 'visites/:uuid',
          name: 'site-survey',
          component: () => import('@/views/surveys/SurveyPage.vue'),
          props: true,
          meta: { permissions: ['site_surveys.view', 'site_surveys.view.own'] },
        },
        {
          path: 'clients',
          name: 'clients',
          component: () => import('@/views/clients/ClientsPage.vue'),
          meta: CLIENTS_META,
        },
        {
          path: 'clients/nouveau',
          name: 'client-new',
          component: () => import('@/views/clients/ClientFormPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['clients.create'] },
        },
        {
          path: 'clients/:id(\\d+)',
          name: 'client',
          component: () => import('@/views/clients/ClientDetailPage.vue'),
          props: true,
          meta: CLIENTS_META,
        },
        {
          path: 'clients/:id(\\d+)/modifier',
          name: 'client-edit',
          component: () => import('@/views/clients/ClientEditPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['clients.update'] },
        },
        {
          path: 'clients/:id(\\d+)/contacts/:contactId(\\d+)/modifier',
          name: 'contact-edit',
          component: () => import('@/views/clients/ContactEditPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['clients.update'] },
        },
        {
          path: 'clients/:id(\\d+)/contacts/nouveau',
          name: 'contact-new',
          component: () => import('@/views/clients/ContactFormPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['clients.create'] },
        },
        {
          path: 'projets',
          name: 'projects',
          component: () => import('@/views/projects/ProjectsPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['projects.view', 'projects.view.own'] },
        },
        {
          path: 'projets/nouveau',
          name: 'project-new',
          component: () => import('@/views/projects/ProjectFormPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['projects.create'] },
        },
        {
          path: 'projets/:id(\\d+)',
          name: 'project',
          component: () => import('@/views/projects/ProjectDetailPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['projects.view', 'projects.view.own'] },
        },
        {
          path: 'devis/:id(\\d+)/chantier',
          name: 'quote-site',
          component: () => import('@/views/quotes/QuoteSitePage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['sites.update', 'sites.update.own'] },
        },
        {
          path: 'devis/:id(\\d+)',
          name: 'quote',
          component: () => import('@/views/quotes/QuoteDetailPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['quotes.view', 'quotes.view.own'] },
        },
        {
          path: 'outillage',
          name: 'tools',
          component: () => import('@/views/tools/ToolsPage.vue'),
          meta: { accountTypes: ['manager', 'technician'], permissions: ['tools.view', 'tools.view.own'] },
        },
        {
          path: 'outillage/:id(\\d+)',
          name: 'tool',
          component: () => import('@/views/tools/ToolPage.vue'),
          props: true,
          meta: { accountTypes: ['manager', 'technician'], permissions: ['tools.view', 'tools.view.own'] },
        },
        {
          path: 'outils-pratiques',
          name: 'practical-tools',
          component: () => import('@/views/practicalTools/PracticalToolsPage.vue'),
          meta: { accountTypes: ['manager', 'technician'], permissions: [] },
        },
        {
          path: 'outils-pratiques/:slug',
          name: 'practical-tool',
          component: () => import('@/views/practicalTools/PracticalToolPage.vue'),
          props: true,
          meta: { accountTypes: ['manager', 'technician'], permissions: [] },
        },
        {
          path: 'vehicules',
          name: 'vehicles',
          component: () => import('@/views/fleet/VehiclesPage.vue'),
          meta: { accountTypes: ['manager', 'technician'], permissions: ['vehicles.view', 'vehicles.view.own'] },
        },
        {
          path: 'vehicules/:id(\\d+)',
          name: 'vehicle',
          component: () => import('@/views/fleet/VehiclePage.vue'),
          props: true,
          meta: { accountTypes: ['manager', 'technician'], permissions: ['vehicles.view', 'vehicles.view.own'] },
        },
        {
          path: 'factures',
          name: 'invoices',
          component: () => import('@/views/invoices/InvoicesPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['invoices.view'] },
        },
        {
          path: 'factures/:id(\\d+)',
          name: 'invoice',
          component: () => import('@/views/invoices/InvoiceDetailPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['invoices.view'] },
        },
        {
          path: 'stock',
          name: 'stock',
          component: () => import('@/views/stock/StockPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['stock.view'] },
        },
        {
          path: 'fournisseurs',
          name: 'providers',
          component: () => import('@/views/providers/ProvidersPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['stock.view', 'purchases.view', 'purchases.view.own'] },
        },
        {
          path: 'fournisseurs/:id(\\d+)',
          name: 'provider',
          component: () => import('@/views/providers/ProviderPage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['stock.view', 'purchases.view', 'purchases.view.own'] },
        },
        {
          path: 'achats',
          name: 'purchases',
          component: () => import('@/views/purchases/PurchasesPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['purchases.view', 'purchases.view.own'] },
        },
        {
          path: 'achats/nouveau',
          name: 'purchase-new',
          component: () => import('@/views/purchases/PurchaseFormPage.vue'),
          meta: { accountTypes: ['manager'], permissions: ['purchases.create'] },
        },
        {
          path: 'achats/:id(\\d+)',
          name: 'purchase',
          component: () => import('@/views/purchases/PurchasePage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['purchases.view', 'purchases.view.own'] },
        },
        {
          path: 'stock/:id(\\d+)',
          name: 'stock-article',
          component: () => import('@/views/stock/ArticlePage.vue'),
          props: true,
          meta: { accountTypes: ['manager'], permissions: ['stock.view'] },
        },
        {
          path: 'depenses',
          name: 'expenses',
          component: () => import('@/views/expenses/ExpensesPage.vue'),
          meta: { permissions: ['accounting.view', 'accounting.view.own'] },
        },
        {
          path: 'depenses/nouvelle',
          name: 'expense-new',
          component: () => import('@/views/expenses/ExpenseFormPage.vue'),
          meta: { permissions: ['accounting.create', 'accounting.create.own'] },
        },
        {
          path: 'taches',
          name: 'tasks',
          component: () => import('@/views/tasks/TasksPage.vue'),
          meta: { permissions: ['tasks.view', 'tasks.view.own'] },
        },
        {
          path: 'taches/nouvelle',
          name: 'task-new',
          component: () => import('@/views/tasks/TaskFormPage.vue'),
          meta: { permissions: ['tasks.create'] },
        },
        {
          path: 'taches/:id(\\d+)',
          name: 'task',
          component: () => import('@/views/tasks/TaskPage.vue'),
          props: true,
          meta: { permissions: ['tasks.view', 'tasks.view.own'] },
        },
        {
          path: 'rapports',
          name: 'journals',
          component: () => import('@/views/journals/JournalsPage.vue'),
          meta: { permissions: ['journals.view', 'journals.view.own'] },
        },
        {
          path: 'rapports/nouveau',
          name: 'journal-new',
          component: () => import('@/views/journals/JournalFormPage.vue'),
          meta: { permissions: ['journals.create'] },
        },
        {
          path: 'rapports/:id(\\d+)/modifier',
          name: 'journal-edit',
          component: () => import('@/views/journals/JournalFormPage.vue'),
          props: true,
          meta: { permissions: ['journals.update', 'journals.update.own'] },
        },
        {
          path: 'rapports/:id(\\d+)/envoyer',
          name: 'journal-email',
          component: () => import('@/views/journals/JournalEmailPage.vue'),
          props: true,
          meta: { permissions: ['journals.update', 'journals.update.own'] },
        },
        {
          path: 'rapports/:id(\\d+)',
          name: 'journal',
          component: () => import('@/views/journals/JournalPage.vue'),
          props: true,
          meta: { permissions: ['journals.view', 'journals.view.own'] },
        },
        {
          path: 'acces',
          name: 'tech-space',
          component: () => import('@/views/tech/TechSpacePage.vue'),
          meta: { permissions: ['tech_shares.view', 'tech_shares.view.own', 'tech_access_requests.view', 'tech_access_requests.view.own'] },
        },
        {
          path: 'acces/info/:id(\\d+)',
          name: 'tech-share',
          component: () => import('@/views/tech/TechSharePage.vue'),
          props: true,
          meta: { permissions: ['tech_shares.view', 'tech_shares.view.own'] },
        },
        {
          path: 'acces/demande',
          name: 'access-request-new',
          component: () => import('@/views/tech/AccessRequestFormPage.vue'),
          meta: { permissions: ['tech_access_requests.create'] },
        },
        {
          path: 'plans',
          name: 'plans',
          component: () => import('@/views/sites/PlansPage.vue'),
          meta: { permissions: ['sites.view', 'sites.view.own'] },
        },
        {
          path: 'chantier/:projectId(\\d+)',
          name: 'site',
          component: () => import('@/views/sites/SitePage.vue'),
          props: true,
          meta: { permissions: ['sites.view', 'sites.view.own'] },
        },
        {
          // Documentation d'un article depuis un équipement du chantier (lecture, techniciens compris)
          path: 'articles/:id(\\d+)/documentation',
          name: 'article-docs',
          component: () => import('@/views/stock/ArticleDocsPage.vue'),
          props: true,
          meta: { permissions: ['stock.view'] },
        },
        {
          path: 'chantier/:projectId(\\d+)/equipements/nouveau',
          name: 'equipment-new',
          component: () => import('@/views/sites/EquipmentFormPage.vue'),
          props: true,
          meta: { permissions: ['sites.update', 'sites.update.own'] },
        },
        {
          path: 'chantier/:projectId(\\d+)/equipements/:equipmentId(\\d+)',
          name: 'equipment-edit',
          component: () => import('@/views/sites/EquipmentFormPage.vue'),
          props: true,
          meta: { permissions: ['sites.update', 'sites.update.own'] },
        },
        {
          // Plan DashCAD : DashCAD embarqué, hors ligne
          path: 'chantier/:projectId(\\d+)/plans/:planId(\\d+)/dashcad',
          name: 'site-plan-cad',
          component: () => import('@/views/sites/CadPlanPage.vue'),
          props: true,
          meta: { permissions: ['sites.view', 'sites.view.own'] },
        },
        {
          path: 'chantier/:projectId(\\d+)/plans/:planId(\\d+)',
          name: 'site-plan',
          component: () => import('@/views/sites/PlanPage.vue'),
          props: true,
          meta: { permissions: ['sites.view', 'sites.view.own'] },
        },
        {
          path: 'messages',
          name: 'messages',
          component: () => import('@/views/messages/MessagesPage.vue'),
        },
        {
          path: 'messages/:conversationKey',
          name: 'conversation',
          component: () => import('@/views/messages/ConversationPage.vue'),
          props: true,
        },
        {
          path: 'documentation',
          name: 'documentation',
          component: () => import('@/views/docs/DocsPage.vue'),
          meta: { adminOnly: true },
        },
        {
          path: 'documentation/:slug',
          name: 'documentation-page',
          component: () => import('@/views/docs/DocPage.vue'),
          props: true,
          meta: { adminOnly: true },
        },
        {
          path: 'profil',
          name: 'profile',
          component: () => import('@/views/ProfilePage.vue'),
        },
        {
          path: 'synchronisation',
          name: 'sync',
          component: () => import('@/views/sync/SyncPage.vue'),
        },
        {
          path: 'notifications',
          name: 'notifications',
          component: () => import('@/views/NotificationsPage.vue'),
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: { name: 'home' } },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.init()

  return resolveNavigation(to, {
    isAuthenticated: auth.isAuthenticated,
    accountType: auth.user?.account_type.value ?? null,
    canAny: auth.canAny,
    isAdmin: auth.isAdmin,
  })
})

// Session expirée : on garde tout sur le téléphone ; compte désactivé : tout est effacé
onUnauthorized((reason) => {
  const auth = useAuthStore()
  void (reason === 'disabled' ? auth.clear() : auth.expire())
    .then(() => router.replace({ name: 'login' }))
})
