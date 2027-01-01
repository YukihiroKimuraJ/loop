import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { statusLineFile } from '../server/statusline.ts'
import { dataDir } from '../server/providers.ts'
process.umask(0o077)
const root = fileURLToPath(new URL('..', import.meta.url))
if (!existsSync(join(root, 'dist/index.html'))) throw Error('先に npm run build を実行してください')
const install = process.argv.includes('--install')
const dir = install ? join(homedir(), 'Library/LaunchAgents') : join(root, '.local/launchd')
mkdirSync(dir, { recursive: true })
mkdirSync(dataDir, { recursive: true, mode: 0o700 })
const xml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
for (const job of ['server', 'backup']) {
  const label = 'local.loop.' + job
  const file = join(dir, label + '.plist')
  const log = join(dataDir, job + '.log')
  const schedule =
    job === 'server'
      ? '<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>30</integer>'
      : '<key>StartCalendarInterval</key><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>10</integer></dict>'
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
 <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
 <plist version="1.0"><dict>
 <key>Label</key><string>${label}</string>
 <key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${job === 'server' ? 'server/main.ts' : 'scripts/backup.ts'}</string></array>
 <key>WorkingDirectory</key><string>${xml(root)}</string>
 <key>EnvironmentVariables</key><dict>
 <key>PATH</key><string>${xml(join(homedir(), '.local/bin'))}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
 ${job === 'server' ? '<key>LOOP_CLAUDE_STATUS_FILE</key><string>' + xml(statusLineFile) + '</string>' : ''}
 ${job === 'server' && process.env.LOOP_CLAUDE_DESKTOP === '0' ? '<key>LOOP_CLAUDE_DESKTOP</key><string>0</string>' : ''}
 <key>LOOP_DATA_DIR</key><string>${xml(dataDir)}</string></dict>
 <key>StandardOutPath</key><string>${xml(log)}</string><key>StandardErrorPath</key><string>${xml(log)}</string>
 ${schedule}
 </dict></plist>`
  writeFileSync(file + '.tmp', plist, { mode: 0o600 })
  execFileSync('/usr/bin/plutil', ['-lint', file + '.tmp'])
  renameSync(file + '.tmp', file)
  console.log(file)
  if (install) execFileSync('launchctl', ['bootstrap', 'gui/' + process.getuid!(), file])
}
