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
import './theme/variables.css'
import './theme/cards.css'
import './theme/design.css'
import { applyLightStyle, storedLightStyle } from './utils/theme'
import App from './App.vue'
import { router } from './router'
import { useSyncStore } from './stores/sync'

// Style clair TYTO (Mineral ou Paper) gardé sur le téléphone
applyLightStyle(storedLightStyle(), false)

// Apparence iOS partout (Android compris) : titres, listes, onglets, boutons et animations façon iPhone
const app = createApp(App).use(IonicVue, { mode: 'ios' }).use(createPinia()).use(router)

router.isReady().then(() => {
  app.mount('#app')
  void useSyncStore().start()
})
