import { isClaudeSource } from './statusline.ts'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir, sources } from './providers.ts'
import {
  analyze,
  day,
  ids,
  monthly,
  providers,
  type Snapshot,
  type Usage,
  type Subscription,
  type Provider,
  type History,
  type State,
  type FailureKind,
} from '../shared/model.ts'

export const dbFile = join(dataDir, 'loop.sqlite')
const decode = <T>(r: Record<string, unknown>) => JSON.parse(String(r.body)) as T
const monthOf = (date: Date) => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
export class Store {
  db: DatabaseSync
  constructor(file = dbFile) {
    if (file === dbFile) mkdirSync(dataDir, { mode: 0o700, recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS samples (id TEXT,at INTEGER,body TEXT NOT NULL,PRIMARY KEY(id,at));
      CREATE INDEX IF NOT EXISTS by_time ON samples(at);
      CREATE TABLE IF NOT EXISTS probes (id TEXT PRIMARY KEY,at INTEGER,status TEXT,error TEXT);
      CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY,minutes INTEGER);
      CREATE TABLE IF NOT EXISTS controls (id TEXT PRIMARY KEY,enabled INTEGER DEFAULT 1,manualAt INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS contracts (id TEXT,at INTEGER,body TEXT NOT NULL,PRIMARY KEY(id,at));
    `)
    if (!this.db.prepare("SELECT 1 FROM pragma_table_info('probes') WHERE name='kind'").get())
      this.db.exec('ALTER TABLE probes ADD COLUMN kind TEXT')
    for (const id of ids) {
      if (!this.db.prepare('SELECT 1 FROM contracts WHERE id=?').get(id))
        this.save({
          id,
          provider: id,
          name: providers[id],
          plan: '',
          currency: 'JPY',
          amount: null,
          cycle: 'month',
          renewal: '',
          url: '',
          status: 'pending',
        })
    }
  }
  save(s: Subscription, at = Date.now()) {
    this.db.prepare('INSERT OR REPLACE INTO contracts VALUES (?,?,?)').run(s.id, at, JSON.stringify(s))
  }
  subscriptions(before = Date.now()) {
    return this.db
      .prepare('SELECT body,max(at) FROM contracts WHERE at<=? GROUP BY id')
      .all(before)
      .map(decode<Subscription>)
  }
  minutes(id: Provider) {
    return Number(
      this.db.prepare('SELECT minutes FROM settings WHERE id=?').get(id)?.minutes ??
        (id === 'antigravity' ? 15 : 10),
    )
  }
  setMinutes(id: Provider, value: number) {
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES (?,?)').run(id, value)
  }
  enabled(id: Provider) {
    return this.db.prepare('SELECT enabled FROM controls WHERE id=?').get(id)?.enabled !== 0
  }
  setEnabled(id: Provider, value: boolean) {
    this.db
      .prepare(
        'INSERT INTO controls(id,enabled) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled',
      )
      .run(id, Number(value))
  }
  markManual(id: Provider, at: number) {
    this.db
      .prepare(
        'INSERT INTO controls(id,manualAt) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET manualAt=excluded.manualAt',
      )
      .run(id, at)
  }
  record(
    id: Provider,
    status: State,
    error: string | null,
    sample?: Snapshot,
    at = Date.now(),
    kind: FailureKind | null = null,
  ) {
    this.db.exec('BEGIN')
    try {
      if (sample)
        this.db
          .prepare('INSERT OR IGNORE INTO samples VALUES (?,?,?)')
          .run(id, sample.fetchedAt, JSON.stringify(sample))
      this.db
        .prepare('INSERT OR REPLACE INTO probes(id,at,status,error,kind) VALUES (?,?,?,?,?)')
        .run(id, at, status, error, kind)
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  latest(id: Provider) {
    const row = this.db.prepare('SELECT body FROM samples WHERE id=? ORDER BY at DESC LIMIT 1').get(id)
    return row ? decode<Snapshot>(row) : null
  }
  probe(id: Provider) {
    return this.db.prepare('SELECT * FROM probes WHERE id=?').get(id)
  }
  usage(id: Provider, now = Date.now()): Usage {
    const probe = this.probe(id)
    const last = this.latest(id)
    // Keep legacy Claude samples in history only, separate from current local sources.
    const sample = id === 'claude' && !isClaudeSource(last?.source) ? null : last
    const minutes = id === 'claude' ? null : this.minutes(id)
    const control = this.db.prepare('SELECT * FROM controls WHERE id=?').get(id)
    const enabled = control?.enabled !== 0
    const failureKind = (probe?.kind ?? null) as FailureKind | null
    const refreshAfter = Math.max(
      Number(control?.manualAt ?? 0) + 60000,
      id === 'claude' ? 0 : Number(probe?.at ?? 0) + (failureKind === 'rate_limit' ? 1800000 : 60000),
    )
    let status = (enabled ? (probe?.status ?? 'waiting') : 'paused') as State
    if (
      status === 'ok' &&
      (!sample ||
        now - sample.fetchedAt > (minutes === null ? 20 * 60000 : minutes * 120000) ||
        sample.windows.every((w) => w.resetsAt !== null && w.resetsAt <= now))
    )
      status = 'stale'
    return {
      provider: id,
      source: sample?.source ?? sources[id],
      enabled,
      refreshAfter,
      failureKind,
      plan: sample?.plan ?? null,
      account: null,
      status,
      minutes,
      refreshing: false,
      attemptedAt: status === 'waiting' ? null : probe ? Number(probe.at) : null,
      fetchedAt: sample?.fetchedAt ?? null,
      error: probe?.error ? String(probe.error) : null,
      windows: (sample?.windows ?? []).map((w) => ({
        ...w,
        ...analyze(w, now, status, sample?.fetchedAt),
      })),
    }
  }
  history(days: number, now = Date.now()): History {
    const start = now - days * day
    const samples = this.db
      .prepare('SELECT body FROM samples WHERE at>=? AND at<=? ORDER BY at')
      .all(start, now)
      .map(decode<Snapshot>)
    // Include the last measurement before the range if the reset itself is inside it.
    const last = new Map<string, History['resets'][number]>()
    const resets: History['resets'] = []
    const previous = ids
      .map((id) =>
        this.db
          .prepare('SELECT body FROM samples WHERE at<? AND id=? ORDER BY at DESC LIMIT 1')
          .get(start, id),
      )
      .filter((r) => !!r)
      .map(decode<Snapshot>)
    for (const s of [...previous, ...samples])
      for (const w of s.windows) {
        // A provider can revise a pending reset. Keep only the last schedule
        // observed before its deadline and skip expired responses.
        const key = JSON.stringify([s.provider, w.modelGroup, w.name])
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
      for (const s of this.subscriptions(Math.min(now, until))) {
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
}
