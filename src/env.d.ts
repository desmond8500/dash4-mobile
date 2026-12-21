/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL de l'API sans /v1, ex. https://api.dash4.yonkou.info/api */
  readonly VITE_API_URL: string
}

/** Version de package.json au moment du build. */
declare const __APP_VERSION__: string

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}
