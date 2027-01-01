export const providers = { codex: 'Codex', claude: 'Claude Code', antigravity: 'Antigravity' } as const
export type Provider = keyof typeof providers
export const ids = Object.keys(providers) as Provider[]
export const otherAI = [
  'Gemini アプリ',
  'Muse from Meta',
  'Grok',
  'Cursor',
  'GitHub Copilot',
  'Perplexity',
]
export const general = ['Spotify', 'Netflix', 'YouTube Premium', 'Xbox Game Pass', 'NeetCode Pro']
export const day = 86400000
export type WindowData = {
  name: string
  modelGroup: string
  usedPercent: number
  remainingPercent: number
  windowDuration: number | null
  resetsAt: number | null
}
export interface Snapshot {
  provider: Provider
  account: null
  plan: string | null
  windows: WindowData[]
  fetchedAt: number
  source: string
}
export type FailureKind = 'auth' | 'rate_limit' | 'temporary' | 'unknown'
export type State = 'paused' | 'ok' | 'stale' | 'error' | 'waiting' | 'unavailable'
export type Pace =
  '余裕あり' | '理想的' | '上限注意' | '上限到達' | 'データ不足' | '古いデータ' | '取得エラー'
export type Usage = Omit<Snapshot, 'fetchedAt' | 'windows'> & {
  status: State
  fetchedAt: number | null
  attemptedAt: number | null
  error: string | null
  enabled: boolean
  failureKind: FailureKind | null
  refreshAfter: number
  minutes: number | null
  refreshing: boolean
  windows: Array<WindowData & Analysis>
}
export interface Subscription {
  id: string
  provider: Provider | null
  name: string
  plan: string
  amount: number | null
  currency: string
  cycle: 'month' | 'year'
  renewal: string
  url: string
  status: 'active' | 'cancelled' | 'pending'
}
export const monthly = (s: Subscription) =>
  s.amount === null ? null : s.amount / (s.cycle === 'year' ? 12 : 1)
export const category = (minutes: number | null) =>
  minutes === 10080
    ? '週次'
    : minutes && minutes < 1440
      ? '短時間'
      : minutes === 1440
        ? '日次'
        : minutes && minutes >= 40320 && minutes <= 44640
          ? '月次'
          : 'その他'
export function windowName(minutes: number | null) {
  if (!minutes) return '期間不明'
  if (minutes < 1440) return minutes % 60 === 0 ? minutes / 60 + '時間' : minutes + '分'
  return category(minutes) === 'その他' ? minutes / 1440 + '日' : category(minutes)
}
export interface Analysis {
  pace: Pace
  elapsed: number | null
  delta: number | null
  forecast: number | null
  unused: number | null
  exhaustsAt: number | null
  perDay: number | null
}
export function analyze(w: WindowData, now: number, state: State, observedAt = now): Analysis {
  const { resetsAt: end, windowDuration: minutes, usedPercent: used } = w
  const result: Analysis = {
    pace: 'データ不足',
    elapsed: null,
    delta: null,
    forecast: null,
    unused: null,
    exhaustsAt: null,
    perDay: null,
  }
  if (state === 'error' || state === 'unavailable') return { ...result, pace: '取得エラー' }
  if (state === 'paused') return result
  if (state === 'stale' || (end !== null && end <= now)) return { ...result, pace: '古いデータ' }
  if (used >= 100) result.pace = '上限到達'
  if (!end || !minutes || state !== 'ok') return result
  const duration = minutes * 60000
  const elapsed = 1 - (end - observedAt) / duration
  if (elapsed <= 0 || elapsed > 1) return result
  result.elapsed = elapsed * 100
  result.perDay = Math.min(w.remainingPercent, (w.remainingPercent * day) / (end - now))
  const delta = Number((used - elapsed * 100).toFixed(8))
  result.delta = delta
  if (elapsed < 0.01) return result
  result.forecast = Math.min(100, used / elapsed)
  result.unused = 100 - result.forecast
  if (used < 100) {
    result.pace = delta <= -10 ? '余裕あり' : delta >= 10 ? '上限注意' : '理想的'
    if (used > elapsed * 100) result.exhaustsAt = end - duration + (duration * elapsed * 100) / used
  }
  return result
}
export function recommend(usage: Usage[]) {
  return usage
    .flatMap((u) =>
      u.status !== 'ok'
        ? []
        : u.windows.flatMap((w) => {
            const peers = u.windows.filter(
              (v) => !v.modelGroup || !w.modelGroup || v.modelGroup === w.modelGroup,
            )
            if (
              !w.resetsAt ||
              w.pace !== '余裕あり' ||
              !w.unused ||
              peers.some(
                (v) => v.remainingPercent < 10 || v.pace === '古いデータ' || v.pace === '上限注意',
              )
            )
              return []
            return [
              {
                provider: u.provider,
                modelGroup: w.modelGroup,
                window: w.name,
                unused: w.unused,
                remaining: w.remainingPercent,
                resetsAt: w.resetsAt,
                delta: w.delta!,
              },
            ]
          }),
    )
    .sort((a, b) => a.delta - b.delta || a.resetsAt - b.resetsAt)
}
export type Dashboard = {
  usage: Usage[]
  recommendations: ReturnType<typeof recommend>
  subscriptions: Subscription[]
}
export type History = {
  samples: Snapshot[]
  resets: Array<WindowData & { provider: Provider; observedAt: number }>
  costs: Array<{ month: string; currency: string; amount: number }>
}
