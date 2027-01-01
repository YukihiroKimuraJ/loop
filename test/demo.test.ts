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
