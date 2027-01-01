import { copyFileSync, statSync, truncateSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir } from './providers.ts'

// launchd keeps its output descriptors open. Copy then truncate the same inode.
export function rotateLogs() {
  for (const file of ['server.log', 'backup.log']) {
    const path = join(dataDir, file)
    try {
      if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) >= 1024 * 1024) {
        copyFileSync(path, path + '.1')
        truncateSync(path)
      }
    } catch {
      console.error('ログのローテーションに失敗しました。')
    }
  }
}
