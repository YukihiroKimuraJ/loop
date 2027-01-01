import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Collector } from '../server/collector.ts'
import { claudeProvider, collectors } from '../server/providers.ts'
import { Store } from '../server/store.ts'
import {
  parseDesktop,
  desktopSource,
  parseStatusLine,
  readStatusLine,
  statusLineSource,
} from '../server/statusline.ts'

const at = Date.now() - 60_000
const reset = Math.floor(at / 1000) + 3600
const input = {
  session_id: 'PRIVATE',
  workspace: { current_dir: 'PRIVATE' },
  rate_limits: {
    five_hour: { used_percentage: 0, resets_at: reset, other: 'PRIVATE' },
    seven_day: { used_percentage: 12.5, resets_at: reset + 86400 },
    unknown: { used_percentage: 1 },
  },
}
test('statusLine only reads known limits, including zero, and converts seconds to ms', () => {
  const s = parseStatusLine(input, at)!
  assert.equal(s.fetchedAt, at)
  assert.equal(s.plan, null)
  assert.doesNotMatch(JSON.stringify(s), /PRIVATE/)
  assert.deepEqual(
    s.windows.map((w) => [w.name, w.windowDuration, w.usedPercent, w.remainingPercent, w.resetsAt]),
    [
      ['5時間', 300, 0, 100, reset * 1000],
      ['週次', 10080, 12.5, 87.5, (reset + 86400) * 1000],
    ],
  )
  assert.equal(
    parseStatusLine({ rate_limits: { seven_day: { used_percentage: 100 } } }, at)?.windows[0].resetsAt,
    null,
  )
  assert.ok(collectors.some((p) => p.id === 'claude' && 'readLatest' in p && !('fetchUsage' in p)))
})
test('Missing, invalid and expired windows are ignored independently', () => {
  for (const value of [
    null,
    {},
    { rate_limits: {} },
    { rate_limits: { five_hour: { resets_at: reset } } },
  ]) {
    assert.equal(parseStatusLine(value, at), null)
  }
  for (const used_percentage of [-1, 101, Infinity, NaN, '0', null]) {
    assert.equal(parseStatusLine({ rate_limits: { five_hour: { used_percentage } } }, at), null)
  }
  for (const resets_at of [reset * 1000, '123', Math.floor(at / 1000) + 1]) {
    const s = parseStatusLine(
      {
        rate_limits: {
          five_hour: { used_percentage: 0, resets_at },
          seven_day: input.rate_limits.seven_day,
        },
      },
      at,
    )
    assert.deepEqual(
      s?.windows.map((w) => w.name),
      ['週次'],
    )
  }
})
test('Local scans preserve history, replace the legacy error and never freshen an unchanged file', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-status-'))
  const file = join(dir, 'input.json')
  const db = new Store(':memory:')
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const c = new Collector(db, [claudeProvider(file)])
  const view = () => c.view()[0]
  const previous = { ...parseStatusLine(input, at - 60000)!, source: 'CodexBar' }
  db.record('claude', 'ok', null, previous)
  db.record('claude', 'error', 'Timeout')
  await c.tick()
  assert.equal(view().status, 'waiting')
  assert.equal(view().minutes, null)
  assert.equal(view().error, null)
  assert.equal(view().fetchedAt, null)
  assert.deepEqual(view().windows, [])
  assert.deepEqual(db.history(1).samples, [previous])
  const write = (content: string, time = at) => {
    writeFileSync(file, content, { mode: 0o600 })
    utimesSync(file, new Date(time), new Date(time))
  }
  write(JSON.stringify(input), at - 120000)
  await c.tick()
  assert.equal(view().status, 'waiting')
  write(JSON.stringify(input))
  await Promise.all([c.tick(), c.tick(true, 'claude')])
  const first = view()
  assert.equal(first.status, 'ok')
  assert.ok(Math.abs(first.fetchedAt! - at) <= 1)
  assert.equal(first.attemptedAt, first.fetchedAt)
  assert.equal(first.source, statusLineSource)
  assert.equal(first.windows.length, 2)
  await c.tick(true, 'claude')
  for (const content of ['', '{"rate_limits":', '{}']) {
    write(content, at + 10000)
    await c.tick()
    assert.equal(view().fetchedAt, first.fetchedAt)
  }
  assert.equal(db.history(1).samples.length, 2)
  assert.equal(db.usage('claude', at + 1200001).status, 'stale')
  write(JSON.stringify({ rate_limits: { seven_day: input.rate_limits.seven_day } }), at + 20000)
  chmodSync(file, 0o666)
  await c.tick()
  assert.equal(view().status, 'error')
  assert.equal(view().fetchedAt, first.fetchedAt)
  assert.equal(c.failures.size, 0)
  chmodSync(file, 0o600)
  await c.tick()
  assert.equal(view().status, 'ok')
  assert.equal(view().windows.length, 1)
  assert.equal(db.history(1).samples.length, 3)
  assert.doesNotMatch(JSON.stringify(db.history(1)), /PRIVATE/)
})
test('Refuse symlinks, oversized files and future timestamps', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-status-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'cache')
  writeFileSync(file, JSON.stringify(input), { mode: 0o600 })
  symlinkSync(file, file + '.link')
  await assert.rejects(readStatusLine(file + '.link', 0))
  utimesSync(file, new Date(), new Date(Date.now() + 3600000))
  assert.equal(await readStatusLine(file, 0), null)
  writeFileSync(file, Buffer.alloc(256 * 1024 + 1))
  await assert.rejects(readStatusLine(file, 0))
})

test('Desktop v2 uses observation time and rejects mixed accounts, unknown versions, invalid values and future times', () => {
  const row = { org: 'PRIVATE', t: at, u: { fh: 0, sd: 7, xu: 52 } }
  const data = { version: 2, samples: [row, { ...row, t: at - 5000, u: { sd: 9 } }] }
  const sample = parseDesktop(data)!
  assert.equal(sample.source, desktopSource)
  assert.equal(sample.fetchedAt, at)
  assert.deepEqual(
    sample.windows.map((w) => [w.usedPercent, w.windowDuration, w.resetsAt]),
    [
      [0, 300, null],
      [7, 10080, null],
    ],
  )
  assert.doesNotMatch(JSON.stringify(sample), /PRIVATE|xu/)
  assert.equal(parseDesktop(data, at), null)
  assert.equal(parseDesktop({ ...data, version: 3 }), null)
  assert.equal(parseDesktop({ ...data, samples: [row, { ...row, org: 'OTHER' }] }), null)
  assert.equal(parseDesktop({ ...data, samples: [{ ...row, t: Date.now() + 60000 }] }), null)
  assert.equal(parseDesktop({ ...data, samples: [{ ...row, u: { fh: 101, sd: -1 } }] }), null)
})
test('Local sources switch by timestamp, not scan time. Do not borrow resets or lose reset history', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-pair-'))
  const file = join(dir, 'status'),
    desktop = join(dir, 'desktop')
  const db = new Store(':memory:')
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const c = new Collector(db, [claudeProvider(file, desktop)])
  const update = (time: number) =>
    writeFileSync(
      desktop,
      JSON.stringify({ version: 2, samples: [{ t: time, org: 'PRIVATE', u: { fh: 0, sd: 7 } }] }),
      { mode: 0o600 },
    )
  update(at - 3600000)
  await c.tick()
  assert.equal(c.view()[0].status, 'stale')
  writeFileSync(file, JSON.stringify(input), { mode: 0o600 })
  utimesSync(file, new Date(at), new Date(at))
  await c.tick()
  assert.equal(c.view()[0].source, statusLineSource)
  update(at + 10000)
  await c.tick()
  assert.equal(c.view()[0].source, desktopSource)
  assert.equal(c.view()[0].windows[0].resetsAt, null)
  assert.equal(c.view()[0].windows[0].forecast, null)
  assert.equal(db.history(1, reset * 1000 + 1).resets[0].observedAt, db.history(1).samples[1].fetchedAt)
  update(at - 20000)
  await c.tick()
  assert.equal(db.history(1).samples.length, 3)
  assert.equal(c.view()[0].fetchedAt, at + 10000)
  assert.doesNotMatch(JSON.stringify(db.history(1)), /PRIVATE/)
})
