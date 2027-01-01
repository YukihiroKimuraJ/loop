import { appendFile, copyFile, readdir, readFile, lstat } from 'node:fs/promises'
import { build } from 'vite'

const output = 'dist-demo'
await build({
  root: 'demo',
  base: './',
  publicDir: '../public',
  envDir: false,
  build: {
    outDir: '../' + output,
    license: { fileName: 'third-party.txt' },
    emptyOutDir: true,
    modulePreload: { polyfill: false },
  },
})
// The icon package declares MIT but ships without the notice.
await appendFile(
  output + '/third-party.txt',
  '\n## Lobe Icons\n\n' + (await readFile('demo/lobe-icons.LICENSE', 'utf8')),
)
await copyFile('LICENSE', output + '/LICENSE.txt')
await copyFile('docs/media/social-preview.png', output + '/social-preview.png')
for (const file of await readdir(output, { recursive: true })) {
  if (
    (await lstat(output + '/' + file)).isSymbolicLink() ||
    !/^(LICENSE\.txt|third-party\.txt|index\.html|loop\.svg|social-preview\.png|assets|assets\/[\w.-]+\.(js|css|svg))$/.test(
      file,
    )
  ) {
    throw new Error('Unexpected demo file: ' + file)
  }
  if (file.endsWith('.js') && (await readFile(output + '/' + file, 'utf8')).includes('/api/')) {
    throw new Error('Local API reference in demo bundle')
  }
}
