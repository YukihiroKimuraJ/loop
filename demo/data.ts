import {
  analyze,
  day,
  ids,
  providers,
  recommend,
  windowName,
  type Provider,
  type Subscription,
  type Usage,
  type Snapshot,
} from '../shared/model.ts'
import { summarizeHistory } from '../shared/history.ts'
import type { Client } from '../src/client.ts'

export const scenarios = [
  { name: 'いつもの週', weekly: [36, 22, 73], short: [24, 15, 51] },
  { name: 'Claude を多用', weekly: [12, 94, 73], short: [10, 85, 51] },
  { name: 'Codex を多用', weekly: [96, 82, 15], short: [92, 51, 25] },
]
const hour = day / 24
const profile = {
  codex: { plan: 'Plus', weekly: 6340, short: 227 },
  claude: { plan: 'Pro', weekly: 1590, short: 201 },
  antigravity: { plan: 'Google AI Pro', weekly: 4380, short: 138 },
}

function snapshot(
  now: number,
  at: number,
  provider: Provider,
  scene: (typeof scenarios)[number],
): Snapshot {
  const index = ids.indexOf(provider)
  const windows = (['weekly', 'short'] as const).map((key) => {
    const duration = key === 'weekly' ? 7 * day : 5 * hour
    const remaining = profile[provider][key] * 60000
    const cycle = Math.ceil((now - at + remaining) / duration) - 1
    const resetsAt = now + remaining - cycle * duration
    const start = resetsAt - duration
    // Anchor each open window to the card value. Completed windows have their own peaks.
    const peak = cycle === 0 ? scene[key][index] : 44 + ((cycle * 31 + index * 17) % 56)
    const t = (at - start) / (Math.min(now, resetsAt) - start)
    const progress = t - Math.sin(t * 8 * Math.PI) / (8 * Math.PI)
    const usedPercent = Math.round(peak * progress)
    const windowDuration = duration / 60000
    return {
      name: windowName(windowDuration),
      modelGroup: provider === 'antigravity' ? 'Gemini Models' : '',
      windowDuration,
      usedPercent,
      remainingPercent: 100 - usedPercent,
      resetsAt,
    }
  })
  return {
    provider,
    account: null,
    source: 'デモ用サンプル',
    plan: profile[provider].plan,
    windows,
    fetchedAt: at,
  }
}

function contracts(now: number): Subscription[] {
  return [...ids, null].map((provider, i) => {
    const date = new Date(now + (i * 6 + 3) * day)
    return {
      id: provider ?? 'music',
      provider,
      name: provider ? providers[provider] : 'Music',
      plan: provider ? profile[provider].plan : 'Individual',
      cycle: provider ? 'month' : 'year',
      amount: provider ? 20 : 120,
      currency: 'USD',
      status: 'active',
      url: '',
      renewal: new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    }
  })
}

export function createDemo(now: number) {
  const initial = contracts(now)
  let subscriptions = initial
  const monthStart = new Date(now)
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const atMonth = (at: number) =>
    at >= monthStart.getTime()
      ? subscriptions
      : initial.filter((_, i) => now - at < [365, 255, 105, 180][i] * day)

  return (scene: (typeof scenarios)[number]): Client => {
    const read = (at: number) => ids.map((id) => snapshot(now, at, id, scene))
    const usage: Usage[] = read(now).map((sample) => ({
      ...sample,
      status: 'ok',
      enabled: true,
      refreshing: false,
      error: null,
      failureKind: null,
      attemptedAt: now,
      refreshAfter: 0,
      minutes: null,
      windows: sample.windows.map((w) => ({ ...w, ...analyze(w, now, 'ok') })),
    }))
    return {
      async dashboard() {
        return { usage, recommendations: recommend(usage), subscriptions }
      },
      async history(days) {
        const start = now - days * day
        const samples: Snapshot[] = []
        for (let at = start; at <= now; at += hour) samples.push(...read(at))
        return summarizeHistory(samples, read(start - hour), start, now, atMonth)
      },
      async save(input) {
        const s = { ...input, url: '' }
        subscriptions = s.id
          ? subscriptions.map((v) => (v.id === s.id ? s : v))
          : [...subscriptions, { ...s, id: 'sample-' + subscriptions.length }]
      },
    }
  }
}
