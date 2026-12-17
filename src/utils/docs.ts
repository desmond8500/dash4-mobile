/**
 * Documentation de l'application (guide utilisateur), écrite en Markdown dans `src/docs/*.md`.
 *
 * Un fichier = une page. Son nom donne l'ordre et l'adresse : `03-devis.md` → 3e page, `devis`.
 * La première ligne `# Titre` donne le titre ; le texte avant le premier `## ` est l'introduction ;
 * chaque `## ` ouvre une section (les `### ` restent dans la section). Une ligne
 * `<!-- mots-clés : remise, acompte -->` ajoute des mots pour la recherche sans les afficher.
 */

export interface DocSection {
  /** Ancre unique : `page--section`. */
  id: string
  title: string
  body: string
}

export interface DocPage {
  slug: string
  order: number
  title: string
  intro: string
  keywords: string
  sections: DocSection[]
}

export interface SnippetPart {
  text: string
  hit: boolean
}

export interface DocHit {
  page: DocPage
  /** Section trouvée ; `null` : titre ou introduction de la page. */
  section: DocSection | null
  snippet: SnippetPart[]
  score: number
}

/** Sans accents ni majuscules. */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Identifiant lisible pour une ancre : « Créer un devis » → `creer-un-devis`. */
export function slugify(s: string): string {
  return fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const KEYWORDS_RE = /<!--\s*mots[- ]cl[ée]s\s*:\s*([\s\S]*?)-->/gi

/** Lit un fichier Markdown de la documentation. */
export function parseDocPage(fileName: string, raw: string): DocPage {
  const base = fileName.replace(/^.*\//, '').replace(/\.md$/, '')
  const m = base.match(/^(\d+)[-_](.+)$/)
  const order = m ? Number(m[1]) : 999
  const slug = m ? m[2]! : base

  const keywords: string[] = []
  const text = raw.replace(/\r\n?/g, '\n').replace(KEYWORDS_RE, (_, k: string) => {
    keywords.push(k.trim())
    return ''
  })

  let title = slug
  const intro: string[] = []
  const sections: DocSection[] = []
  let current: { title: string; lines: string[] } | null = null
  const used = new Set<string>()

  const close = () => {
    if (!current) return
    let id = `${slug}--${slugify(current.title) || 'section'}`
    for (let i = 2; used.has(id); i++) id = `${slug}--${slugify(current.title)}-${i}`
    used.add(id)
    sections.push({ id, title: current.title, body: current.lines.join('\n').trim() })
  }

  let titleSeen = false
  for (const line of text.split('\n')) {
    const h1 = line.match(/^#\s+(.+?)\s*$/)
    const h2 = line.match(/^##\s+(.+?)\s*$/)
    if (h1 && !titleSeen) {
      title = h1[1]!
      titleSeen = true
    } else if (h2) {
      close()
      current = { title: h2[1]!, lines: [] }
    } else if (current) {
      current.lines.push(line)
    } else {
      intro.push(line)
    }
  }
  close()

  return { slug, order, title, intro: intro.join('\n').trim(), keywords: keywords.join(', '), sections }
}

/** Toutes les pages, dans l'ordre (fichiers chargés par `import.meta.glob`). */
export function loadDocs(files: Record<string, string>): DocPage[] {
  return Object.entries(files)
    .map(([name, raw]) => parseDocPage(name, raw))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'fr'))
}

/** Texte brut d'un Markdown, pour les extraits. */
export function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Extrait de `length` caractères autour du premier mot trouvé, avec les mots cherchés marqués. */
export function snippet(text: string, words: string[], length = 160): SnippetPart[] {
  const folded = fold(text)
  let start = 0
  for (const w of words) {
    const i = folded.indexOf(w)
    if (i >= 0) {
      start = Math.max(0, i - Math.floor(length / 3))
      break
    }
  }
  // Commencer sur un début de mot
  if (start > 0) {
    const space = text.indexOf(' ', start)
    if (space > 0 && space - start < 20) start = space + 1
  }
  let excerpt = text.slice(start, start + length)
  if (start + length < text.length) {
    const cut = excerpt.lastIndexOf(' ')
    if (cut > length / 2) excerpt = excerpt.slice(0, cut)
    excerpt += ' …'
  }
  if (start > 0) excerpt = `… ${excerpt}`
  return markWords(excerpt, words)
}

/** Découpe un texte en morceaux, `hit` sur les mots cherchés (sans tenir compte des accents). */
export function markWords(text: string, words: string[]): SnippetPart[] {
  const folded = fold(text)
  // `fold` garde la longueur pour les lettres latines courantes (é → e) : les positions correspondent
  const marks: Array<[number, number]> = []
  for (const w of words) {
    if (!w) continue
    for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + w.length)) marks.push([i, i + w.length])
  }
  if (!marks.length || folded.length !== text.length) return [{ text, hit: false }]
  marks.sort((a, b) => a[0] - b[0])
  const parts: SnippetPart[] = []
  let pos = 0
  for (const [s, e] of marks) {
    if (e <= pos) continue
    const from = Math.max(s, pos)
    if (from > pos) parts.push({ text: text.slice(pos, from), hit: false })
    parts.push({ text: text.slice(from, e), hit: true })
    pos = e
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), hit: false })
  return parts
}

/**
 * Recherche dans toute la documentation : chaque mot doit se trouver dans la section
 * (titre de la page, titre de la section, texte ou mots-clés). Les titres comptent davantage.
 */
export function searchDocs(pages: DocPage[], query: string, limit = 30): DocHit[] {
  const words = fold(query).split(/\s+/).filter((w) => w.length > 1 || /\d/.test(w))
  if (!words.length) return []
  const hits: DocHit[] = []

  /** 0 si un mot manque ; titre principal : 10, contexte (titre de la page, mots-clés) : 2, texte : 1 par occurrence. */
  const score = (mainTitle: string, context: string, bodyText: string) => {
    const t = fold(mainTitle)
    const c = fold(context)
    const b = fold(bodyText)
    let total = 0
    for (const w of words) {
      const inTitle = t.includes(w)
      const inContext = c.includes(w)
      const count = b.split(w).length - 1
      if (!inTitle && !inContext && !count) return 0
      total += (inTitle ? 10 : 0) + (inContext ? 2 : 0) + Math.min(count, 5)
    }
    return total
  }

  for (const page of pages) {
    const introText = plainText(page.intro)
    const s = score(page.title, page.keywords, introText)
    if (s) hits.push({ page, section: null, snippet: snippet(introText || page.title, words), score: s + 1 })
    for (const section of page.sections) {
      const bodyText = plainText(section.body)
      const sc = score(section.title, `${page.title} ${page.keywords}`, bodyText)
      // Seul le titre de la page correspond : la page elle-même suffit, pas chacune de ses sections
      if (sc && sc > 2 * words.length) hits.push({ page, section, snippet: snippet(bodyText, words), score: sc })
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit)
}
