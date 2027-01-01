import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readStatusLine } from '../server/statusline.ts'

test('Claude helper preserves existing output and writes only valid quota fields', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'loop-writer-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const file = join(home, 'Library/Application Support/Loop/claude-limits.json')
  const run = (input: string, args: string[] = []) =>
    execFileSync('/bin/sh', ['scripts/claude-statusline.sh', ...args], {
      env: { HOME: home, PATH: process.env.PATH },
      input,
      encoding: 'utf8',
    })
  const reset = Math.floor(Date.now() / 1000) + 3600
  const input = JSON.stringify({
    session_id: 'PRIVATE',
    rate_limits: {
      five_hour: { used_percentage: 0, resets_at: reset, extra: 'PRIVATE' },
      seven_day: { used_percentage: 8.5, resets_at: 'PRIVATE' },
      unknown: { used_percentage: 25 },
    },
  })
  assert.equal(run(input), '5h 0% · 7d 8.5%\n')
  assert.equal(statSync(file).mode & 0o777, 0o600)
  const saved = readFileSync(file, 'utf8')
  assert.doesNotMatch(saved, /PRIVATE|unknown/)
  const sample = await readStatusLine(file, 0)
  assert.deepEqual(
    sample?.windows.map((w) => w.resetsAt),
    [reset * 1000, null],
  )
  for (const payload of [
    '{}',
    '{',
    '{"rate_limits":{}}',
    '{"rate_limits":{"five_hour":{"used_percentage":101}}}',
  ]) {
    assert.equal(run(payload), '')
    assert.equal(readFileSync(file, 'utf8'), saved)
  }
  assert.equal(run('{"rate_limits":{"seven_day":{"used_percentage":45}}}', ['--quiet']), '')
  assert.equal((await readStatusLine(file, 0))?.windows[0].usedPercent, 45)
})
