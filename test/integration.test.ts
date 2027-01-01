import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { Store } from '../server/store.ts'
import { createApp } from '../server/api.ts'
import { Collector } from '../server/collector.ts'
import { classifyFailure, parseCodex, type UsageProvider } from '../server/providers.ts'
import { day } from '../shared/model.ts'
import { weekdayAverages, reducePoints } from '../shared/history.ts'
const sample = (at = Date.now(), end = at + day, used = 5) => ({
  ...parseCodex({
    rateLimits: { primary: { usedPercent: used, windowDurationMins: 10080, resetsAt: end / 1000 } },
  }),
  fetchedAt: at,
})
const mock: UsageProvider = {
  id: 'codex',
  name: 'Codex',
  isAvailable: () => true,
  fetchUsage: async () => sample(),
}

test('SQLite survives restart, expires old readings and keeps the last success on failure', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'db')
  const a = new Store(file),
    at = Date.now()
  a.record('codex', 'ok', null, sample(at))
  a.db.close()
  const b = new Store(file)
  assert.equal(b.usage('codex', at).status, 'ok')
  assert.equal(b.usage('codex', at + 1200001).status, 'stale')
  b.record('codex', 'error', '失敗')
  const view = b.usage('codex')
  assert.equal(view.status, 'error')
  assert.equal(view.windows[0].pace, '取得エラー')
  assert.equal(view.fetchedAt, at)
  assert.equal(b.history(1).samples.length, 1)
  b.db.close()
})
test('Revised reset times do not manufacture resets. Keep actual last observation and time', () => {
  const db = new Store(':memory:'),
    now = Date.now()
  for (const s of [
    sample(now - 2 * day, now - 5000, 3),
    sample(now - day, now - 3000, 6),
    sample(now - 10000, now - 3000, 14),
    sample(now, now + day, 0),
  ])
    db.record('codex', 'ok', null, s)
  const history = db.history(1, now)
  assert.equal(history.resets.length, 1)
  assert.equal(history.resets[0].observedAt, now - 10000)
  assert.equal(history.resets[0].remainingPercent, 86)
  db.db.close()
})
test('Scheduler deduplicates, retries independently, backs off and redacts errors', async () => {
  const db = new Store(':memory:')
  let calls = 0
  const c = new Collector(
    db,
    [
      mock,
      {
        ...mock,
        id: 'claude',
        async fetchUsage() {
          calls++
          throw classifyFailure('503 private')
        },
      },
      { ...mock, id: 'antigravity', isAvailable: () => false },
    ],
    1,
  )
  await Promise.all([c.tick(), c.tick(true)])
  assert.equal(calls, 2)
  assert.deepEqual(
    c.view().map((u) => u.status),
    ['ok', 'error', 'unavailable'],
  )
  assert.doesNotMatch(JSON.stringify(c.view()), /private/)
  await c.tick()
  assert.equal(calls, 2)
  assert.equal(c.failures.get('claude'), 1)
  db.db.close()
})
test('API isolated on loopback, settings, async refresh, history and contract lifecycle', async (t) => {
  const db = new Store(':memory:'),
    c = new Collector(db, [mock])
  const app = createApp(c)
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => {
    app.close()
    db.db.close()
  })
  const addr = app.address()
  if (!addr || typeof addr === 'string') throw Error()
  const base = 'http://127.0.0.1:' + addr.port
  const get = (path: string) => fetch(base + path)
  const write = (path: string, data: unknown, method = 'POST') =>
    fetch(base + '/api/' + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  assert.equal((await get('/health')).status, 200)
  assert.equal(
    (await fetch(base + '/api/usage', { headers: { Origin: 'https://example.org' } })).status,
    403,
  )
  assert.equal((await fetch(base + '/api/refresh', { method: 'POST' })).status, 415)
  assert.equal((await get('/server/main.ts')).status, 404)
  assert.equal((await write('refresh', { provider: 'unknown' })).status, 400)
  assert.equal((await write('refresh', {})).status, 202)
  await c.tick()
  assert.equal((await (await get('/api/usage/codex')).json()).status, 'ok')
  assert.equal((await (await get('/api/recommendations')).json()).length, 1)
  assert.equal((await get('/api/history?days=2')).status, 400)
  for (const days of [1, 7, 30, 90])
    assert.equal((await (await get('/api/history?days=' + days)).json()).samples.length, 1)
  assert.equal((await write('settings', { id: 'codex', minutes: 2 }, 'PUT')).status, 400)
  assert.equal((await write('settings', { id: 'codex', minutes: 15 }, 'PUT')).status, 200)
  assert.equal(db.minutes('codex'), 15)
  const limited = await write('refresh', { provider: 'codex' })
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('Retry-After')) > 0)
  assert.equal((await write('settings', { id: 'codex', enabled: false }, 'PUT')).status, 200)
  assert.equal((await write('refresh', {})).status, 409)
  assert.equal((await (await get('/api/usage/codex')).json()).status, 'paused')
  assert.equal((await write('settings', { id: 'codex', enabled: true }, 'PUT')).status, 200)
  assert.equal((await write('settings', { id: 'claude', enabled: false }, 'PUT')).status, 200)
  assert.equal((await write('settings', { id: 'claude', minutes: 15 }, 'PUT')).status, 400)
  const sub = {
    name: 'Test',
    status: 'active',
    currency: 'USD',
    amount: 120,
    cycle: 'year',
    renewal: '2027-01-01',
    url: 'https://example.org/',
    plan: 'Test',
  }
  for (const url of ['javascript:alert(1)', 'https://example.org/?secret=1', 'https://u:p@example.org'])
    assert.equal((await write('subscriptions', { ...sub, url })).status, 400)
  const saved = await (await write('subscriptions', sub)).json()
  assert.equal(db.history(7).costs.at(-1)?.amount, 10)
  assert.equal(
    (await write('subscriptions/' + saved.id, { ...sub, status: 'cancelled' }, 'PUT')).status,
    200,
  )
  assert.equal((await (await get('/api/subscriptions')).json()).length, 4)
  assert.equal((await (await get('/api/dashboard')).json()).usage.length, 1)
})
test('Historical monthly prices are separated by currency and reflect revisions', () => {
  const db = new Store(':memory:')
  const initial = db.subscriptions()[0]
  const at = new Date(2026, 8, 1).getTime()
  db.save(
    {
      ...initial,
      id: 'example',
      provider: null,
      status: 'active',
      amount: 240,
      cycle: 'year',
      currency: 'USD',
    },
    at,
  )
  db.save(
    { ...initial, id: 'example2', provider: null, status: 'active', amount: 500, currency: 'JPY' },
    at,
  )
  db.save(
    { ...initial, id: 'example', provider: null, status: 'cancelled', amount: 240, currency: 'USD' },
    at + 35 * day,
  )
  assert.deepEqual(
    db
      .history(90, at + 40 * day)
      .costs.filter((c) => c.currency === 'USD')
      .map((c) => c.amount),
    [20, 0],
  )
  db.db.close()
})
test('Weekday consumption excludes reset boundaries and long gaps, chart preserves spikes', () => {
  const data = [
    { at: 1000, usedPercent: 5, end: 3000 },
    { at: 2000, usedPercent: 11, end: 3000 },
    { at: 4000, usedPercent: 51, end: 6000 },
  ]
  assert.equal(weekdayAverages(data).find((d) => d.value !== null)?.value, 6)
  const series = Array.from({ length: 10000 }, (_, i) => ({
    at: i,
    remainingPercent: i === 1589 ? 92 : 8,
    end: 10000,
  }))
  const reduced = reducePoints(series)
  assert.ok(reduced.length < 1000)
  assert.ok(reduced.some((v) => v.remainingPercent === 92))
})

test('Error classification is sanitized, auth waits for manual recovery, throttling survives restart', async (t) => {
  const db = new Store(':memory:')
  t.after(() => db.db.close())
  assert.equal(db.minutes('antigravity'), 15)
  for (const [message, kind] of [
    ['401', 'auth'],
    ['RESOURCE_EXHAUSTED', 'rate_limit'],
    ['503', 'temporary'],
    ['unknown', 'unknown'],
  ]) {
    const error = classifyFailure(message + ' PRIVATE')
    assert.equal(error.kind, kind)
    assert.doesNotMatch(error.message, /PRIVATE/)
  }
  let calls = 0
  const p = {
    ...mock,
    async fetchUsage() {
      calls++
      throw classifyFailure('401 PRIVATE')
    },
  }
  const c = new Collector(db, [p], 1)
  await c.tick()
  assert.equal(calls, 1)
  assert.equal(c.view()[0].failureKind, 'auth')
  db.record('codex', 'error', '認証', undefined, Date.now() - 86400000, 'auth')
  await c.tick()
  assert.equal(calls, 1)
  assert.deepEqual(c.refresh(), ['codex'])
  await c.tick()
  assert.equal(calls, 2)
  assert.deepEqual(c.refresh(), [])
  db.record('codex', 'error', '制限', undefined, Date.now() - 120000, 'rate_limit')
  const restarted = new Collector(db, [p], 1)
  await restarted.tick(true)
  assert.equal(calls, 2)
  assert.ok(restarted.view()[0].refreshAfter > Date.now() + 1500000)
  assert.deepEqual(restarted.refresh(), [])
})
test('Paused providers skip manual refresh, automatic attempts and local reads, retaining history', async (t) => {
  const db = new Store(':memory:')
  t.after(() => db.db.close())
  db.record('codex', 'ok', null, sample())
  let calls = 0
  const c = new Collector(db, [
    {
      ...mock,
      async fetchUsage() {
        calls++
        return sample()
      },
    },
    {
      id: 'claude',
      name: 'Local',
      async readLatest() {
        calls++
        return null
      },
    },
  ])
  db.setEnabled('codex', false)
  db.setEnabled('claude', false)
  await c.tick(true)
  assert.deepEqual(c.refresh(), [])
  assert.equal(calls, 0)
  assert.equal(c.view()[0].status, 'paused')
  assert.equal(c.view()[0].windows[0].pace, 'データ不足')
  assert.equal(db.history(1).samples.length, 1)
  db.setEnabled('claude', true)
  await c.tick()
  assert.equal(calls, 1)
})
