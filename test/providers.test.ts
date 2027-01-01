import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAgy, parseCodex, run } from '../server/providers.ts'
import { analyze, day, recommend, type Usage, type WindowData } from '../shared/model.ts'

test('Codex primary can be weekly. Preserve all buckets once, including null periods', () => {
  const primary = { usedPercent: 37, windowDurationMins: 10080, resetsAt: 1800000000 }
  const group = { primary, planType: 'prolite' }
  const s = parseCodex({
    rateLimits: group,
    rateLimitsByLimitId: { codex: group, review: { secondary: { usedPercent: 0 } } },
  })
  assert.equal(s.windows.length, 2)
  assert.equal(s.plan, 'prolite')
  assert.equal(s.windows[0].name, '週次')
  assert.equal(s.windows[0].resetsAt, 1800000000000)
  assert.equal(s.windows[1].modelGroup, 'review')
  assert.equal(s.windows[1].windowDuration, null)
  assert.equal(parseCodex({ rateLimits: group }).windows.length, 1)
  assert.throws(() => parseCodex({ rateLimits: { primary: { usedPercent: 101 } } }))
})
test('agy group names, fraction, absent reset, disabled buckets and unknown amounts', () => {
  const groups = [
    {
      name: 'Gemini Models',
      buckets: [
        { window: 'weekly', remaining_fraction: 0.75, reset_time: '2027-01-01T01:00:00Z' },
        { window: '5h', remainingFraction: 0 },
        { disabled: true, remaining_fraction: 1 },
        { remaining_count: 3 },
      ],
    },
  ]
  const s = parseAgy({ status: 'SUCCESS', command: { name: 'usage', data: { groups } } })
  assert.deepEqual(
    s.windows.map((w) => w.usedPercent),
    [25, 100],
  )
  assert.equal(s.windows[0].modelGroup, 'Gemini Models')
  assert.equal(s.windows[1].resetsAt, null)
  assert.throws(() => parseAgy({ status: 'ERROR', groups }))
  assert.throws(() => parseAgy({ groups: [{ buckets: [{ remaining_fraction: 1.1 }] }] }))
})
test('RPC sends initialize then read without any model turn. Process timeout discards stderr', async () => {
  const result = await run(
    process.execPath,
    [
      '-e',
      `
 let seen=[]
 require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const msg=JSON.parse(line);seen.push(msg.method==="account/rateLimits/read"?msg.params:msg.method)
 if(msg.id)console.log(JSON.stringify({id:msg.id,result:seen}))})`,
    ],
    true,
    3000,
  )
  assert.deepEqual(result, ['initialize', 'initialized', { excludeResetCreditDetails: true }])
  await assert.rejects(
    run(process.execPath, ['-e', 'console.error("private");setInterval(()=>{},1000)'], false, 100),
    /タイムアウト/,
  )
})
const now = 1800000000000
function win(used = 20): WindowData {
  return {
    name: '週次',
    modelGroup: '',
    windowDuration: 10080,
    resetsAt: now + 1.4 * day,
    usedPercent: used,
    remainingPercent: 100 - used,
  }
}
test('80% elapsed vs 20% consumed. Forecast 25%, 75% left, -60pt', () => {
  const a = analyze(win(), now, 'ok')
  assert.equal(a.pace, '余裕あり')
  assert.equal(a.delta, -60)
  assert.equal(a.forecast, 25)
  assert.equal(a.unused, 75)
  assert.ok(Math.abs(a.perDay! - 80 / 1.4) < 1e-6)
  assert.equal(analyze(win(80), now, 'ok').pace, '理想的')
  const fast = analyze(win(95), now, 'ok')
  assert.equal(fast.pace, '上限注意')
  assert.ok(fast.exhaustsAt! > now && fast.exhaustsAt! < win().resetsAt!)
  assert.equal(analyze(win(100), now, 'ok').pace, '上限到達')
})
test('No extrapolation of invalid, expired, missing and failed readings', () => {
  for (const w of [
    { ...win(), resetsAt: null },
    { ...win(), windowDuration: null },
    { ...win(), resetsAt: now + 8 * day },
  ]) {
    assert.equal(analyze(w, now, 'ok').pace, 'データ不足')
    assert.equal(analyze(w, now, 'ok').forecast, null)
  }
  assert.equal(analyze(win(), now + 2 * day, 'ok').pace, '古いデータ')
  assert.equal(analyze(win(), now, 'error').pace, '取得エラー')
  assert.equal(analyze(win(), now, 'stale').unused, null)
})
test('Recommendations omit exhausted sibling windows and failed providers', () => {
  const sample = {
    status: 'ok',
    provider: 'claude',
    windows: [{ ...win(), ...analyze(win(), now, 'ok') }],
  } as Usage
  assert.equal(recommend([sample]).length, 1)
  assert.equal(recommend([{ ...sample, status: 'error' }]).length, 0)
  sample.windows.push({ ...win(100), ...analyze(win(100), now, 'ok') })
  assert.equal(recommend([sample]).length, 0)
})
