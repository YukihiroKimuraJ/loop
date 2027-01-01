import { createRoot } from 'react-dom/client'
import App from './App'
import type { LiveClient } from './client'

async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const r = await fetch('/api/' + path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!r.ok && !(path === 'refresh' && [409, 429].includes(r.status))) throw Error('通信に失敗しました')
  return r.json()
}

const client: LiveClient = {
  dashboard: () => api('dashboard'),
  history: (days) => api('history?days=' + days),
  save: (s) => api('subscriptions' + (s.id ? '/' + s.id : ''), s.id ? 'PUT' : 'POST', s),
  refresh: (provider) => api('refresh', 'POST', { provider }),
  settings: (update) => api('settings', 'PUT', update),
}

createRoot(document.getElementById('root')!).render(<App client={client} />)
