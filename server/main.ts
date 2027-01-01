import { watchFile } from 'node:fs'
import { statusLineFile, desktopFile } from './statusline.ts'
import { Store } from './store.ts'
import { Collector } from './collector.ts'
import { collectors } from './providers.ts'
import { createApp } from './api.ts'
import { rotateLogs } from './logs.ts'
process.umask(0o077)
const port = Number(process.env.LOOP_PORT || 4317)
const store = new Store()
const worker = new Collector(store, collectors)
const app = createApp(worker)
app.listen(port, '127.0.0.1', () => {
  rotateLogs()
  setInterval(rotateLogs, 3600000).unref()
  console.info('Loop http://127.0.0.1:' + port)
  const files =
    process.env.LOOP_CLAUDE_DESKTOP === '0' ? [statusLineFile] : [statusLineFile, desktopFile]
  for (const file of files)
    watchFile(file, { persistent: false, interval: 2000 }, () => void worker.tick(false, 'claude'))
  void worker.tick()
  setInterval(() => void worker.tick(), 15000).unref()
})
