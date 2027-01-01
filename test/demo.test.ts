import { points, reducePoints, resetMarkers, seriesId } from '../shared/history.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDemo, scenarios } from '../demo/data.ts'
import { day } from '../shared/model.ts'

const now = Date.UTC(2026, 11, 31, 23, 55)

test('Demo changes recommendations through the shared quota model', async () => {
  const demo = createDemo(now)
  const scenes = await Promise.all(scenarios.map((scene) => demo(scene).dashboard()))
  assert.deepEqual(
    scenes.map((d) => d.recommendations[0].provider),
    ['claude', 'codex', 'antigravity'],
  )
  assert.equal(scenes[0].recommendations[0].unused.toFixed(1), '73.9')
})

test('Demo observations stay within their reset windows and match the cards', async () => {
  const demo = createDemo(now)
  for (const scene of scenarios) {
    const client = demo(scene)
    const { usage } = await client.dashboard()
    const { samples, resets, costs } = await client.history(90)
    assert.equal(costs.length, 12)
    assert.equal(samples[0].fetchedAt, now - 90 * day)
    assert.ok(resets.length > 0)
    for (const r of resets) assert.ok(r.observedAt < r.resetsAt! && r.resetsAt! <= now)
    const previous = new Map<string, number>()
    for (const s of samples) {
      for (const w of s.windows) {
        assert.ok(w.resetsAt! > s.fetchedAt && w.resetsAt! - s.fetchedAt <= w.windowDuration! * 60000)
        const key = [s.provider, w.name, w.resetsAt].join(':')
        assert.ok(w.usedPercent >= (previous.get(key) ?? 0) && w.usedPercent <= 100)
        previous.set(key, w.usedPercent)
      }
    }
    for (const u of usage) {
      const last = samples.findLast((s) => s.provider === u.provider)!
      assert.equal(last.fetchedAt, now)
      assert.deepEqual(
        last.windows.map((w) => w.usedPercent),
        u.windows.map((w) => w.usedPercent),
      )
    }
  }
})

test('Demo edits stay in one instance and update only current costs', async () => {
  const demo = createDemo(now)
  const client = demo(scenarios[0])
  const before = await client.history(1)
  const [first] = (await client.dashboard()).subscriptions
  await client.save({ ...first, amount: 120, cycle: 'year' })
  await client.save({ ...first, id: '', provider: null, name: 'Test', amount: 5 })
  const switched = demo(scenarios[1])
  const after = await switched.history(1)
  assert.deepEqual(before.costs.slice(0, -1), after.costs.slice(0, -1))
  assert.equal(after.costs.at(-1)!.amount, 65)
  assert.equal((await switched.dashboard()).subscriptions.length, 5)
  assert.equal((await createDemo(now)(scenarios[0]).dashboard()).subscriptions.length, 4)
})

test('Remaining quota matches the demo gauge and both observations around the weekly reset', async () => {
  const client = createDemo(now)(scenarios[1])
  const history = await client.history(7)
  const weekly = (await client.dashboard()).usage[0].windows.find((w) => w.windowDuration === 10080)!
  const key = seriesId('codex', weekly)
  const readings = points(history, key)
  const markers = resetMarkers(history, key, readings)
  assert.equal(markers.length, 1)
  const [{ at, before, after }] = markers
  assert.equal(at, weekly.resetsAt! - 7 * day)
  assert.ok(before.at < at && at <= after.at)
  assert.deepEqual([before.remainingPercent, after.remainingPercent], [25, 100])
  assert.equal(readings.at(-1)!.remainingPercent, weekly.remainingPercent)
  assert.equal(weekly.remainingPercent, 88)
  assert.deepEqual(
    resetMarkers(
      history,
      key,
      readings.filter((r) => r.at < at),
    ),
    [],
  )
  assert.deepEqual(
    resetMarkers(
      history,
      key,
      readings.filter((r) => r.at >= at),
    ),
    [],
  )
  assert.deepEqual(resetMarkers({ ...history, resets: [] }, key, readings), [])
  assert.deepEqual(resetMarkers(history, key, []), [])
})

test('Short-window reset readings survive chart reduction and use actual percentages', async () => {
  const history = await createDemo(now)(scenarios[0]).history(90)
  const key = seriesId('claude', history.samples.find((s) => s.provider === 'claude')!.windows[1])
  const readings = points(history, key)
  const markers = resetMarkers(history, key, readings)
  assert.ok(markers.length > 400)
  const keep = new Set(markers.flatMap((m) => [m.before.at, m.after.at]))
  const reduced = reducePoints(readings, keep)
  const times = new Set(reduced.map((p) => p.at))
  assert.ok([...keep].every((t) => times.has(t)))
  assert.ok(reduced.every((p, i) => !i || reduced[i - 1].at < p.at))
  const { before, after, at } = markers.at(-1)!
  const changed = [
    { ...before, remainingPercent: 0 },
    { ...after, at, remainingPercent: 94 },
  ]
  const [reset] = resetMarkers(history, key, changed)
  assert.equal(reset.before.remainingPercent, 0)
  assert.equal(reset.after.remainingPercent, 94)
  assert.deepEqual(resetMarkers(history, key, [before, { ...after, end: at }]), [])
})
