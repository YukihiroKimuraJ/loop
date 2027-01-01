import { type History, type WindowData, type Provider, day } from './model.ts'

export const seriesId = (provider: Provider, w: WindowData) =>
  JSON.stringify([provider, w.modelGroup, w.name])
export function points(history: History, key: string) {
  return history.samples.flatMap((s) =>
    s.windows
      .filter((w) => seriesId(s.provider, w) === key)
      .map((w) => ({
        at: s.fetchedAt,
        value: w.usedPercent,
        end: w.resetsAt,
      })),
  )
}
export function weekdayAverages(data: ReturnType<typeof points>) {
  const days = new Map<string, { weekday: number; total: number }>()
  for (let i = 1; i < data.length; i++) {
    const a = data[i - 1],
      b = data[i]
    const date = new Date(b.at),
      key = date.toDateString()
    if (!a.end || a.end !== b.end || b.at > a.end || b.at - a.at > (2 * day) / 24 || b.value < a.value)
      continue
    const entry = days.get(key) ?? { weekday: date.getDay(), total: 0 }
    entry.total += b.value - a.value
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
export function reducePoints(data: ReturnType<typeof points>) {
  if (data.length <= 800) return data
  const step = Math.ceil(data.length / 400)
  const result = [data[0]]
  for (let i = 1; i < data.length - 1; i += step) {
    const group = data.slice(i, Math.min(i + step, data.length - 1))
    const hi = group.reduce((a, b) => (a.value > b.value ? a : b))
    const lo = group.reduce((a, b) => (a.value < b.value ? a : b))
    if (hi === lo) result.push(lo)
    else result.push(...[hi, lo].sort((a, b) => a.at - b.at))
  }
  result.push(data.at(-1)!)
  return result
}
