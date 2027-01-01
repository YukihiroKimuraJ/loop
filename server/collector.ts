import { isClaudeSource } from './statusline.ts'
import {
  ProbeError,
  type UsageProvider,
  type PollingProvider,
  type StatusLineProvider,
} from './providers.ts'
import type { Store } from './store.ts'
import type { Provider } from '../shared/model.ts'
import { setTimeout as delay } from 'node:timers/promises'

export class Collector {
  store: Store
  providers: UsageProvider[]
  active = new Map<Provider, Promise<void>>()
  failures = new Map<Provider, number>()
  retryDelay: number
  constructor(store: Store, providers: UsageProvider[], retryDelay = 1500) {
    this.store = store
    this.providers = providers
    this.retryDelay = retryDelay
  }
  view() {
    return this.providers.map(({ id }) => ({ ...this.store.usage(id), refreshing: this.active.has(id) }))
  }
  refresh(only?: Provider) {
    const now = Date.now()
    const targets = this.view().filter((u) => !only || u.provider === only)
    const accepted = targets.filter((u) => u.enabled && !u.refreshing && now >= u.refreshAfter)
    for (const u of accepted) {
      this.store.markManual(u.provider, now)
      void this.tick(true, u.provider)
    }
    return accepted.map((u) => u.provider)
  }
  tick(force = false, only?: Provider) {
    return Promise.allSettled(
      this.providers
        .filter((p) => !only || p.id === only)
        .map(async (p) => {
          const { id } = p
          if (!this.store.enabled(id)) return
          if (this.active.has(id)) return this.active.get(id)
          if ('readLatest' in p) {
            const job = this.receive(p).finally(() => this.active.delete(id))
            this.active.set(id, job)
            return job
          }
          const u = this.store.usage(id)
          const interval = Math.min(
            3600000,
            (u.minutes ?? 10) * 60000 * 2 ** (this.failures.get(id) ?? 0),
          )
          const now = Date.now()
          if (u.failureKind === 'auth' && !force) return
          if (u.failureKind === 'rate_limit' && now < (u.attemptedAt ?? 0) + 1800000) return
          const justReset = u.windows.some(
            (w) => w.resetsAt && w.resetsAt <= now && w.resetsAt > (u.attemptedAt ?? 0),
          )
          if (!force && u.attemptedAt && now - u.attemptedAt < interval && !justReset) return
          const job = this.collect(p).finally(() => this.active.delete(id))
          this.active.set(id, job)
          return job
        }),
    )
  }
  private async receive(p: StatusLineProvider) {
    const last = this.store.latest(p.id)
    const probe = this.store.probe(p.id)
    let sample
    try {
      sample = await p.readLatest(last?.fetchedAt ?? 0)
    } catch {
      const message = 'Claude の利用履歴ファイルを読み取れません。所有者とアクセス権を確認してください。'
      if (probe?.error !== message) this.store.record(p.id, 'error', message)
      return
    }
    if (!this.store.enabled(p.id)) return
    if (sample) {
      this.store.record(p.id, 'ok', null, sample, sample.fetchedAt)
      return
    }
    // Retire errors from the previous collector and recover after a local read error.
    const status = isClaudeSource(last?.source) ? 'ok' : 'waiting'
    if (probe?.status !== status) this.store.record(p.id, status, null, undefined, last?.fetchedAt)
  }
  async collect(p: PollingProvider) {
    if (!p.isAvailable()) {
      this.store.record(
        p.id,
        'unavailable',
        '必要なCLIがありません。セットアップ手順を確認してください。',
      )
      return
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.store.enabled(p.id)) return
      try {
        const s = await p.fetchUsage()
        if (!this.store.enabled(p.id)) return
        this.store.record(p.id, 'ok', null, s)
        this.failures.delete(p.id)
        return
      } catch (e) {
        if (!this.store.enabled(p.id)) return
        const kind = e instanceof ProbeError ? e.kind : 'unknown'
        if (!attempt && kind === 'temporary') {
          await delay(this.retryDelay)
          continue
        }
        this.failures.set(p.id, Math.min(6, (this.failures.get(p.id) ?? 0) + 1))
        this.store.record(
          p.id,
          'error',
          e instanceof ProbeError ? e.message : '取得に失敗しました。CLIの状態を確認してください。',
          undefined,
          Date.now(),
          kind,
        )
        return
      }
    }
  }
}
