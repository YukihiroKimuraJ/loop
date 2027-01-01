import { backup, DatabaseSync } from 'node:sqlite'
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir } from '../server/providers.ts'
import { dbFile } from '../server/store.ts'
process.umask(0o077)
const dir = join(dataDir, 'backups')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const source = new DatabaseSync(dbFile, { readOnly: true })
const name = 'loop-' + new Date().toISOString().replaceAll(':', '-') + '.sqlite'
const target = join(dir, name)
try {
  await backup(source, target)
  const copy = new DatabaseSync(target)
  copy.exec('PRAGMA journal_mode=DELETE')
  const result = copy.prepare('PRAGMA integrity_check').get()
  copy.close()
  if (result?.integrity_check !== 'ok') throw Error('バックアップ整合性エラー')
  for (const file of readdirSync(dir)
    .filter((n) => /^loop-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.sqlite$/.test(n))
    .sort()
    .reverse()
    .slice(14))
    unlinkSync(join(dir, file))
  console.info('バックアップ検証完了', name)
} finally {
  source.close()
}
