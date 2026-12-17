<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { IonBackButton, IonButtons, IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/vue'
import MarkdownView from '@/components/MarkdownView.vue'
import { DOCS } from '@/docs'

/** Une page de la documentation ; `?section=` fait défiler jusqu'à la section trouvée par la recherche. */
const props = defineProps<{ slug: string }>()
const route = useRoute()
const page = computed(() => DOCS.find((p) => p.slug === props.slug) ?? null)
const content = ref<InstanceType<typeof IonContent> | null>(null)
const flashed = ref<string | null>(null)

async function scrollToSection() {
  const id = typeof route.query.section === 'string' ? route.query.section : ''
  if (!id) return
  await nextTick()
  const el = document.getElementById(id)
  const scroller = content.value?.$el as HTMLIonContentElement | undefined
  if (!el || !scroller) return
  const area = await scroller.getScrollElement()
  const top = el.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop
  await scroller.scrollToPoint(0, Math.max(0, top - 8), 300)
  flashed.value = id
  setTimeout(() => (flashed.value = null), 1600)
}

onMounted(scrollToSection)
watch(() => [props.slug, route.query.section], scrollToSection)
</script>

<template>
  <IonPage>
    <IonHeader>
      <IonToolbar>
        <IonButtons slot="start"><IonBackButton default-href="/documentation" text="Retour" /></IonButtons>
        <IonTitle>{{ page?.title ?? 'Documentation' }}</IonTitle>
      </IonToolbar>
    </IonHeader>

    <IonContent ref="content" class="ion-padding">
      <article v-if="page" class="doc">
        <MarkdownView :text="page.intro" />
        <nav v-if="page.sections.length > 2" class="toc" aria-label="Sommaire de la page">
          <a v-for="s in page.sections" :key="s.id" :href="`#${s.id}`" @click.prevent="$router.replace({ query: { section: s.id } })">{{ s.title }}</a>
        </nav>
        <section v-for="s in page.sections" :id="s.id" :key="s.id" class="doc-section" :class="{ flash: flashed === s.id }">
          <h2>{{ s.title }}</h2>
          <MarkdownView :text="s.body" />
        </section>
      </article>
      <p v-else>Page introuvable.</p>
    </IonContent>
  </IonPage>
</template>

<style scoped>
.doc {
  line-height: 1.55;
}
.toc {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.75rem 0 0.25rem;
}
.toc a {
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: rgba(var(--ion-color-primary-rgb), 0.1);
  color: var(--ion-color-primary);
  font-size: 0.85rem;
  text-decoration: none;
}
.doc-section {
  margin: 1.1rem -0.5rem 0;
  padding: 0.5rem;
  border-radius: 8px;
  transition: background 0.6s;
}
.doc-section.flash {
  background: rgba(var(--ion-color-primary-rgb), 0.14);
}
.doc-section h2 {
  margin: 0 0 0.35rem;
  font-size: 1.1rem;
  color: var(--ion-color-primary);
}
</style>
