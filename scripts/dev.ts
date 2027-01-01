// Use the production HTTP boundary in development too. No second public port or CORS exception.
import { spawn } from 'node:child_process'
import { build } from 'vite'
const watcher = await build({ build: { watch: {} } })
if (!('on' in watcher)) throw Error('watch unavailable')
let server: ReturnType<typeof spawn> | undefined
watcher.on('event', (event) => {
  if (event.code === 'END' && !server) {
    server = spawn(process.execPath, ['--watch', 'server/main.ts'], { stdio: 'inherit' })
    server.on('exit', (code) => {
      process.exitCode = code ?? 0
      void watcher.close()
    })
  }
})
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    server?.kill(signal)
    void watcher.close()
  })
