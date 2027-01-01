import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { windowName, type Snapshot, type WindowData } from '../shared/model.ts'

export const statusLineSource = 'Claude Code · statusLine'
export const statusLineFile =
  process.env.LOOP_CLAUDE_STATUS_FILE || join(tmpdir(), 'claude-statusline-last.json')

// Only these fields may cross the boundary into Loop. Never persist the input JSON.
export function parseStatusLine(input: unknown, fetchedAt: number): Snapshot | null {
  if (!Number.isSafeInteger(fetchedAt) || fetchedAt <= 0 || fetchedAt > Date.now()) return null
  const limits = (input as { rate_limits?: Record<string, unknown> } | null)?.rate_limits
  const windows: WindowData[] = []
  for (const [key, minutes] of [
    ['five_hour', 300],
    ['seven_day', 10080],
  ] as const) {
    const limit = limits?.[key] as { used_percentage?: unknown; resets_at?: unknown } | undefined
    const used = limit?.used_percentage
    if (typeof used !== 'number' || !Number.isFinite(used) || used < 0 || used > 100) continue
    const seconds = limit?.resets_at
    let resetsAt: number | null = null
    if (seconds != null) {
      if (typeof seconds !== 'number' || !Number.isSafeInteger(seconds)) continue
      resetsAt = seconds * 1000
      if (resetsAt <= Date.now() || resetsAt > 253402300799999) continue
    }
    windows.push({
      name: windowName(minutes),
      modelGroup: '',
      usedPercent: used,
      remainingPercent: 100 - used,
      windowDuration: minutes,
      resetsAt,
    })
  }
  if (!windows.length) return null
  return { provider: 'claude', account: null, plan: null, source: statusLineSource, windows, fetchedAt }
}

// The existing status line writes its last input in-place. A partial write is
// retried on the next local scan. An unchanged file must never refresh the timestamp.
async function readLocal(file: string, since: number): Promise<{ input: unknown; at: number } | null> {
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(
    (e) => {
      if (e.code === 'ENOENT') return null
      throw e
    },
  )
  if (!fd) return null
  try {
    const before = await fd.stat()
    if (
      !before.isFile() ||
      before.uid !== process.getuid!() ||
      before.nlink !== 1 ||
      before.mode & 0o022 ||
      before.size > 256 * 1024
    )
      throw new Error('Unsafe statusLine file')
    const at = Math.floor(before.mtimeMs)
    if (!before.size || at <= since || at > Date.now()) return null
    const buffer = Buffer.alloc(before.size)
    const { bytesRead } = await fd.read(buffer, 0, buffer.length, 0)
    const after = await fd.stat()
    if (bytesRead !== before.size || before.size !== after.size || before.mtimeMs !== after.mtimeMs)
      return null
    try {
      return { input: JSON.parse(buffer.toString('utf8')), at }
    } catch {
      return null
    }
  } finally {
    await fd.close()
  }
}

export async function readStatusLine(file: string, since: number) {
  const data = await readLocal(file, since)
  return data ? parseStatusLine(data.input, data.at) : null
}

export const desktopSource = 'Claude Desktop · 利用履歴（参考）'
export const desktopFile = join(homedir(), 'Library/Application Support/Claude/plan-usage-history.json')
export const isClaudeSource = (source?: string) =>
  source === statusLineSource || source === desktopSource

// This format is not a public API. Never infer reset dates or merge organizations.
export function parseDesktop(input: unknown, since = 0): Snapshot | null {
  const data = input as { version?: number; samples?: unknown[] } | null
  if (data?.version !== 2 || !Array.isArray(data.samples)) return null
  let org: string | undefined
  let latest: Snapshot | null = null
  for (const value of data.samples) {
    const r = value as { t?: number; org?: string; u?: { fh?: number; sd?: number } } | null
    if (!r || typeof r.org !== 'string' || !r.org || (org && org !== r.org)) return null
    org = r.org
    if (typeof r.t !== 'number' || r.t < 1e12 || r.t <= (latest?.fetchedAt ?? since)) continue
    const sample = parseStatusLine(
      {
        rate_limits: {
          five_hour: { used_percentage: r.u?.fh },
          seven_day: { used_percentage: r.u?.sd },
        },
      },
      r.t,
    )
    if (sample) latest = { ...sample, source: desktopSource }
  }
  return latest
}
export async function readClaude(status: string, desktop: string | null, since: number) {
  const results = await Promise.allSettled([
    readStatusLine(status, since),
    desktop ? readLocal(desktop, 0).then((d) => (d ? parseDesktop(d.input, since) : null)) : null,
  ])
  let best: Snapshot | null = null
  for (const result of results) {
    if (
      result.status === 'fulfilled' &&
      result.value &&
      result.value.fetchedAt > (best?.fetchedAt ?? since)
    )
      best = result.value
  }
  if (!best && results.some((r) => r.status === 'rejected'))
    throw new Error('Local quota file unavailable')
  return best
}
