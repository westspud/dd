/// <reference types="vite/client" />

export interface ExposedApi {
  feedPort: number
}

declare global {
  interface Window {
    api: ExposedApi
  }
}
