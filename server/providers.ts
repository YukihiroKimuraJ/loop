import { readClaude, desktopFile, statusLineSource, statusLineFile } from './statusline.ts'
import { spawn, execFile } from 'node:child_process'
import { accessSync, constants, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  providers,
  windowName,
  type WindowData,
  type Snapshot,
  type Provider,
  type FailureKind,
} from '../shared/model.ts'

export const dataDir =
  process.env.LOOP_DATA_DIR || join(homedir(), 'Library', 'Application Support', 'Loop')
const paths = [
  resolve('.local/bin'),
  join(homedir(), '.local/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  ...(process.env.PATH || '').split(':').filter((p) => p.startsWith('/')),
]
const cwd = join(dataDir, 'probe')
function executable(name: string) {
  for (const dir of paths) {
    const path = join(dir, name)
    try {
      accessSync(path, constants.X_OK)
      return path
    } catch {}
  }
  return null
}

export class ProbeError extends Error {
  kind: FailureKind
  constructor(message: string, kind: FailureKind = 'unknown') {
    super(message)
    this.kind = kind
  }
}
// Inspect diagnostics in memory only. Neither raw messages nor error objects leave this adapter.
export function classifyFailure(value: unknown): ProbeError {
  const detail = (typeof value === 'string' ? value : (JSON.stringify(value) ?? '')).slice(0, 8192)
  if (
    /\b429\b|too many requests|rate[ _-]?limit(?:ed|[ _-](?:exceeded|error)|\b)|resource_exhausted/i.test(
      detail,
    )
  )
    return new ProbeError('レート制限中です。30分以上待ってから再試行します。', 'rate_limit')
  if (
    /\b(401|403)\b|unauthenticated|unauthorized|forbidden|not (?:logged|signed) in|login required|invalid_grant|authentication[ _-](?:required|failed|error)|auth_required|permission_denied|token (?:has )?expired/i.test(
      detail,
    )
  )
    return new ProbeError('認証を確認し、公式CLIでログイン後に再取得してください。', 'auth')
  if (
    /\b(408|500|502|503|504)\b|timed? ?out|temporar(?:y|ily)|econnreset|enotfound|network error|unavailable/i.test(
      detail,
    )
  )
    return new ProbeError('一時的な通信障害です。時間をおいて再試行します。', 'temporary')
  return failed()
}
const failed = () =>
  new ProbeError('利用枠を取得できません。CLIのログイン状態とバージョンを確認してください。')

// Only the selected RPC response or CLI stdout is parsed. Never forward raw diagnostics.
export function run(file: string, args: string[], rpc = false, timeout = 35000): Promise<unknown> {
  mkdirSync(cwd, { recursive: true, mode: 0o700 })
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      PATH: paths.join(':'),
      HOME: homedir(),
      LANG: 'en_US.UTF-8',
      BROWSER: '/usr/bin/false',
      AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
    }
    for (const key of ['TMPDIR', 'USER', 'LOGNAME', 'CODEX_HOME', 'TZ'])
      if (process.env[key]) env[key] = process.env[key]
    const child = spawn(file, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: true })
    let diagnostics = ''
    child.stderr.on('data', (part: Buffer) => {
      if (diagnostics.length < 8192)
        diagnostics += part.toString('utf8').slice(0, 8192 - diagnostics.length)
    })
    let buffer = '',
      size = 0,
      done = false
    const timer = setTimeout(
      () => finish(null, new ProbeError('取得がタイムアウトしました。', 'temporary')),
      timeout,
    )
    function finish(value: unknown, error?: Error) {
      if (done) return
      done = true
      clearTimeout(timer)
      child.stdin.end()
      if (child.pid && child.exitCode === null) {
        try {
          process.kill(-child.pid, 'SIGTERM')
        } catch {}
        setTimeout(() => {
          try {
            if (child.exitCode === null && child.signalCode === null)
              process.kill(-child.pid!, 'SIGKILL')
          } catch {}
        }, 1200).unref()
      }
      if (error) reject(error)
      else resolve(value)
    }
    child.on('error', () => finish(null, failed()))
    child.stdin.on('error', () => finish(null, failed()))
    function send(method: string, params: unknown, id?: number) {
      child.stdin.write(JSON.stringify({ method, params, id }) + '\n')
    }
    if (rpc)
      send(
        'initialize',
        {
          clientInfo: { name: 'loop', title: 'Loop', version: '0.1.0' },
          capabilities: { experimentalApi: true },
        },
        1,
      )
    else child.stdin.end()
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      size += chunk.length
      if (size > 1048576) return finish(null, failed())
      buffer += chunk
      if (!rpc) return
      let pos
      while ((pos = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, pos)
        buffer = buffer.slice(pos + 1)
        try {
          const msg = JSON.parse(line)
          if (msg.id === 1 && msg.result) {
            send('initialized', {})
            send('account/rateLimits/read', { excludeResetCreditDetails: true }, 2)
          }
          if (msg.id === 2 && msg.result) return finish(msg.result)
          if (msg.error) return finish(null, classifyFailure(msg.error))
        } catch {
          return finish(null, failed())
        }
      }
    })
    child.on('close', (code) => {
      if (done) return
      if (code !== 0 || rpc)
        return finish(null, classifyFailure(buffer.slice(0, 4096) + ' ' + diagnostics))
      try {
        finish(JSON.parse(buffer))
      } catch {
        finish(null, failed())
      }
    })
  })
}
type ObjectMap = Record<string, unknown>
const obj = (v: unknown): ObjectMap =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as ObjectMap) : {}
const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : [])
const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : null)
const label = (x: unknown) => (typeof x === 'string' && /^[\p{L}\p{N} ._+()/-]{1,60}$/u.test(x) ? x : '')
const planName = (x: unknown) =>
  typeof x === 'string' &&
  /^(?:claude |google ai |chatgpt )?(?:free|go|plus|pro(?:lite|max)?|max(?: [0-9]+x)?|ultra|team|business|enterprise|edu)$/i.test(
    x,
  )
    ? x
    : null
function date(value: unknown) {
  const ms = typeof value === 'string' ? Date.parse(value) : (num(value) ?? 0) * 1000
  return ms > 0 && ms < 8640000000000000 ? ms : null
}
function quota(
  used: unknown,
  duration: unknown,
  reset: unknown,
  modelGroup = '',
  name = '',
): WindowData[] {
  const pct = num(used),
    mins = num(duration)
  if (pct === null || pct < 0 || pct > 100) return []
  const minutes = mins && mins > 0 && Number.isInteger(mins) ? mins : null
  return [
    {
      name: name || windowName(minutes),
      modelGroup,
      usedPercent: pct,
      remainingPercent: 100 - pct,
      windowDuration: minutes,
      resetsAt: date(reset),
    },
  ]
}
export const sources = {
  codex: 'Codex App Server',
  claude: statusLineSource,
  antigravity: 'agy usage',
}
function snapshot(
  provider: Provider,
  windows: WindowData[],
  plan: unknown,
  fetchedAt = Date.now(),
): Snapshot {
  if (!windows.length || fetchedAt > Date.now() + 60000) throw failed()
  return { provider, account: null, windows, plan: planName(plan), source: sources[provider], fetchedAt }
}
export function parseCodex(payload: unknown) {
  const j = obj(payload),
    base = obj(j.rateLimits),
    groups = Object.entries(obj(j.rateLimitsByLimitId))
  if (!groups.length) groups.push([label(base.limitId) || 'codex', base])
  const windows = groups.flatMap(([key, b]) => {
    const group = obj(b)
    return [group.primary, group.secondary].flatMap((x) => {
      const w = obj(x)
      return quota(w.usedPercent, w.windowDurationMins, w.resetsAt, key === 'codex' ? '' : label(key))
    })
  })
  return snapshot('codex', windows, base.planType ?? obj(groups[0][1]).planType)
}
export function parseAgy(payload: unknown) {
  const root = obj(payload),
    cmd = obj(root.command)
  if (root.error || (root.status && root.status !== 'SUCCESS'))
    throw classifyFailure([root.error, root.status, root.message, cmd.error])
  if (cmd.name && cmd.name !== 'usage') throw failed()
  const j = obj(cmd.data ?? root)
  const windows = list(j.groups).flatMap((g) =>
    list(g.buckets).flatMap((b) => {
      if (b.disabled) return []
      const left = num(b.remaining_fraction ?? b.remainingFraction)
      if (left === null || left < 0 || left > 1) return []
      const period = String(b.window)
      const mins = ({ weekly: 10080, '5h': 300, daily: 1440 } as Record<string, number>)[period]
      return quota(
        (1 - left) * 100,
        mins,
        b.reset_time ?? b.resetTime,
        label(g.name),
        period === 'monthly' ? '月次' : '',
      )
    }),
  )
  return snapshot('antigravity', windows, j.plan)
}
export interface PollingProvider {
  id: Provider
  name: string
  isAvailable(): boolean
  fetchUsage(): Promise<Snapshot>
}
function adapter(
  id: Provider,
  file: string,
  args: string[],
  parse: (json: unknown) => Snapshot,
): PollingProvider {
  return {
    id,
    name: providers[id],
    isAvailable: () => !!executable(file),
    async fetchUsage() {
      const path = executable(file)
      if (!path) throw failed()
      if (id === 'antigravity') {
        const version = await versionOfAgy(path)
        if (!version) throw new ProbeError('agy 1.5.22 以降が必要です。')
      }
      return parse(await run(path, args, id === 'codex'))
    },
  }
}
// Older agy releases may interpret "usage" as a prompt. Never invoke an unknown version.
function versionOfAgy(file: string) {
  return new Promise<boolean>((res) =>
    execFile(
      file,
      ['--version'],
      {
        timeout: 6000,
        maxBuffer: 4096,
        env: { HOME: homedir(), PATH: paths.join(':'), AGY_CLI_DISABLE_AUTO_UPDATE: 'true' },
      },
      (err, out) => {
        const v = out.trim().match(/^(?:(?:agy|antigravity)(?: version)? )?v?(\d+)\.(\d+)\.(\d+)$/i)
        if (err || !v) return res(false)
        const [, major, minor, patch] = v.map(Number)
        res(major > 1 || (major === 1 && (minor > 5 || (minor === 5 && patch >= 22))))
      },
    ),
  )
}
export interface StatusLineProvider {
  id: 'claude'
  name: string
  readLatest: (since: number) => Promise<Snapshot | null>
}
export type UsageProvider = PollingProvider | StatusLineProvider
export function claudeProvider(
  file = statusLineFile,
  desktop: string | null = null,
): StatusLineProvider {
  return {
    id: 'claude',
    name: providers.claude,
    readLatest: (since) => readClaude(file, desktop, since),
  }
}
export const collectors: UsageProvider[] = [
  adapter('codex', 'codex', ['app-server', '--listen', 'stdio://'], parseCodex),
  claudeProvider(statusLineFile, process.env.LOOP_CLAUDE_DESKTOP === '0' ? null : desktopFile),
  adapter('antigravity', 'agy', ['usage', '--json'], parseAgy),
]
