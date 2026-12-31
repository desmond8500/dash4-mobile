import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { IonicVue } from '@ionic/vue'

import '@ionic/vue/css/core.css'
import '@ionic/vue/css/normalize.css'
import '@ionic/vue/css/structure.css'
import '@ionic/vue/css/typography.css'
import '@ionic/vue/css/padding.css'
import '@ionic/vue/css/flex-utils.css'
import '@ionic/vue/css/display.css'
import '@ionic/vue/css/palettes/dark.class.css'
import '@fontsource-variable/montserrat'
import '@fontsource-variable/inter'
import './theme/variables.css'
import './theme/cards.css'
import './theme/design.css'
import './theme/tabler.css'
import { applyLightStyle, storedLightStyle } from './utils/theme'
import App from './App.vue'
import { router } from './router'
import { useSyncStore } from './stores/sync'
import { useProximityStore } from './stores/proximity'
import { setupNotifications } from './services/geo'
import { usePreloadStore } from './stores/preload'
import { clearOpenedFiles } from './utils/openBlob'
import { registerSW } from 'virtual:pwa-register'

// Style clair TYTO (Mineral, Paper ou Tabler) gardé sur le téléphone
applyLightStyle(storedLightStyle(), false)

// Apparence iOS partout (Android compris) : titres, listes, onglets, boutons et animations façon iPhone
const app = createApp(App).use(IonicVue, { mode: 'ios' }).use(createPinia()).use(router)

router.isReady().then(() => {
  app.mount('#app')
  void useSyncStore().start()
  // Rappels de proximité : toucher la notification ouvre la tâche, le projet ou le fournisseur
  void setupNotifications((route) => void router.push(route)).catch(() => undefined)
  void useProximityStore().start().catch(() => undefined)
  // Hors ligne : tout ce que le compte peut voir est copié sur le téléphone, en tâche de fond
  usePreloadStore().start()
  void clearOpenedFiles().catch(() => undefined)
})

// Application et photos gardées pour le hors ligne (mise à jour automatique)
if ('serviceWorker' in navigator && import.meta.env.PROD) registerSW({ immediate: true })
