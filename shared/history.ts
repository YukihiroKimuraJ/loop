import {
  type History,
  type Subscription,
  type Snapshot,
  monthly,
  type WindowData,
  type Provider,
  day,
} from './model.ts'

export const seriesId = (provider: Provider, w: WindowData) =>
  JSON.stringify([provider, w.modelGroup, w.name])
export function points(history: History, key: string) {
  return history.samples.flatMap((s) =>
    s.windows
      .filter((w) => seriesId(s.provider, w) === key)
      .map((w) => ({
        at: s.fetchedAt,
        usedPercent: w.usedPercent,
        remainingPercent: w.remainingPercent,
        end: w.resetsAt,
      })),
  )
}
type Reading = ReturnType<typeof points>[number]

// Only the final schedule for a window counts. An increase alone is not a reset.
export function resetMarkers(history: History, key: string, readings: Reading[]) {
  const markers: { at: number; before: Reading; after: Reading }[] = []
  let i = 1
  const times = history.resets
    .filter((r) => seriesId(r.provider, r) === key)
    .map((r) => r.resetsAt)
    .filter((at): at is number => at !== null)
    .sort((a, b) => a - b)
  for (const at of times) {
    while (i < readings.length && readings[i].at < at) i++
    if (i === readings.length) break
    const before = readings[i - 1],
      after = readings[i]
    if (before && before.at < at && (after.end === null || after.end > after.at))
      markers.push({ at, before, after })
  }
  return markers
}

export function weekdayAverages(data: Pick<Reading, 'at' | 'end' | 'usedPercent'>[]) {
  const days = new Map<string, { weekday: number; total: number }>()
  for (let i = 1; i < data.length; i++) {
    const a = data[i - 1],
      b = data[i]
    const date = new Date(b.at),
      key = date.toDateString()
    if (
      !a.end ||
      a.end !== b.end ||
      b.at > a.end ||
      b.at - a.at > (2 * day) / 24 ||
      b.usedPercent < a.usedPercent
    )
      continue
    const entry = days.get(key) ?? { weekday: date.getDay(), total: 0 }
    entry.total += b.usedPercent - a.usedPercent
    days.set(key, entry)
  }
  return Array.from('日月火水木金土', (name, i) => {
    const values = [...days.values()].filter((d) => d.weekday === i)
    return {
      name,
      value: values.length ? values.reduce((s, d) => s + d.total, 0) / values.length : null,
    }
  })
}
// Retain both peaks and troughs for long time ranges.
export function reducePoints<T extends Pick<Reading, 'at' | 'remainingPercent'>>(
  data: T[],
  keep = new Set<number>(),
) {
  if (data.length <= 800) return data
  const step = Math.ceil(data.length / 400)
  const result = [data[0]]
  for (let i = 1; i < data.length - 1; i += step) {
    const group = data.slice(i, Math.min(i + step, data.length - 1))
    const hi = group.reduce((a, b) => (a.remainingPercent > b.remainingPercent ? a : b))
    const lo = group.reduce((a, b) => (a.remainingPercent < b.remainingPercent ? a : b))
    for (const p of group) if (p === hi || p === lo || keep.has(p.at)) result.push(p)
  }
  result.push(data.at(-1)!)
  return result
}

const monthOf = (date: Date) => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')

export function summarizeHistory(
  samples: Snapshot[],
  previous: Snapshot[],
  start: number,
  now: number,
  subscriptions: (at: number) => Subscription[],
): History {
  const last = new Map<string, History['resets'][number]>()
  const resets: History['resets'] = []
  for (const s of [...previous, ...samples])
    for (const w of s.windows) {
      // A provider can revise a pending reset. Keep only the last schedule
      // observed before its deadline and skip expired responses.
      const key = seriesId(s.provider, w)
      const pending = last.get(key)
      if (pending && pending.resetsAt! <= s.fetchedAt) {
        resets.push(pending)
        last.delete(key)
      }
      if (w.resetsAt && w.resetsAt >= start && w.resetsAt > s.fetchedAt)
        last.set(key, { ...w, provider: s.provider, observedAt: s.fetchedAt })
      else if (w.resetsAt !== null) last.delete(key)
    }
  for (const item of last.values()) if (item.resetsAt! <= now) resets.push(item)
  const costs: History['costs'] = []
  const date = new Date(now)
  const tracked = new Set<string>()
  for (let i = 11; i >= 0; i--) {
    const month = new Date(date.getFullYear(), date.getMonth() - i, 1)
    const until = new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime() - 1
    const sums = new Map<string, number>()
    for (const s of subscriptions(Math.min(now, until))) {
      const cost = monthly(s)
      if (s.status === 'active' && cost !== null) {
        tracked.add(s.currency)
        sums.set(s.currency, (sums.get(s.currency) ?? 0) + cost)
      }
    }
    for (const currency of tracked)
      costs.push({ month: monthOf(month), currency, amount: sums.get(currency) ?? 0 })
  }
  return { samples, resets: resets.sort((a, b) => b.resetsAt! - a.resetsAt!), costs }
}
