import type { PenApi } from '../shared/types'

declare global {
  interface Window {
    api: PenApi
  }
}

export const api = (): PenApi => window.api
