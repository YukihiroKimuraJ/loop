import type { Dashboard, History, Provider, Subscription } from '../shared/model.ts'

export interface Client {
  dashboard(): Promise<Dashboard>
  history(days: number): Promise<History>
  save(s: Subscription): Promise<void>
}

export interface LiveClient extends Client {
  refresh(provider?: Provider): Promise<void>
  settings(update: { id: Provider; enabled?: boolean; minutes?: number }): Promise<void>
}
