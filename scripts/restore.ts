// Restore a checked backup only into a new directory. Preserve existing data.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, copyFileSync, constants } from 'node:fs'
import { resolve, join } from 'node:path'
process.umask(0o077)
const [file, dest] = process.argv.slice(2)
if (!file || !dest) throw Error('npm run restore -- <backup.sqlite> <new-directory>')
const db = new DatabaseSync(resolve(file), { readOnly: true })
try {
  if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw Error('整合性エラー')
  for (const table of ['samples', 'probes', 'settings', 'contracts'])
    db.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get()
} finally {
  db.close()
}
mkdirSync(resolve(dest), { mode: 0o700 })
copyFileSync(resolve(file), join(resolve(dest), 'loop.sqlite'), constants.COPYFILE_EXCL)
console.log('新しい保存先に復元しました。')
