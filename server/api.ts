import { createServer, type IncomingMessage } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ids, recommend, type Subscription } from '../shared/model.ts'
import type { Collector } from './collector.ts'
const provider = z.enum(ids)
const contract = z.object({
  name: z.string().trim().min(1).max(70),
  plan: z.string().trim().max(80),
  currency: z.string().regex(/^[A-Z]{3}$/),
  cycle: z.enum(['year', 'month']),
  amount: z.number().nonnegative().max(1e10).nullable(),
  status: z.enum(['pending', 'active', 'cancelled']),
  renewal: z.union([z.literal(''), z.iso.date()]),
  url: z.union([
    z.literal(''),
    z
      .url({ protocol: /^https$/ })
      .max(500)
      .refine((v) => {
        const u = new URL(v)
        return !u.username && !u.password && !u.search && !u.hash
      }),
  ]),
})
async function body(req: IncomingMessage) {
  req.setEncoding('utf8')
  let raw = ''
  for await (const part of req) {
    raw += part
    if (raw.length > 16384) throw new SyntaxError()
  }
  return JSON.parse(raw || '{}')
}
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
export function createApp(collector: Collector, root = 'dist') {
  const store = collector.store
  return createServer(async (req, res) => {
    const json = (value: unknown, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(value))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    )
    const host = req.headers.host,
      method = req.method
    if (
      !host ||
      !['localhost', '127.0.0.1'].includes(host.split(':')[0]) ||
      host.split(':')[1] !== String(req.socket.localPort) ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      (req.headers['sec-fetch-site'] === 'cross-site' &&
        !(method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' && req.url === '/'))
    )
      return json({ error: 'Forbidden' }, 403)
    try {
      const url = new URL(req.url!, 'http://' + host),
        path = url.pathname
      if (method === 'GET') {
        if (path === '/health') return json({ status: 'ok' })
        if (path === '/api/usage') return json(collector.view())
        if (path.startsWith('/api/usage/')) {
          const item = collector.view().find((x) => path === '/api/usage/' + x.provider)
          return item ? json(item) : json({ error: '未対応のサービスです' }, 404)
        }
        if (path === '/api/recommendations') return json(recommend(collector.view()))
        if (path === '/api/history') {
          const days = Number(url.searchParams.get('days') ?? 7)
          if (![1, 7, 30, 90].includes(days)) return json({ error: '期間が不正です' }, 400)
          return json(store.history(days))
        }
        if (path === '/api/subscriptions') return json(store.subscriptions())
        if (path === '/api/dashboard') {
          const usage = collector.view()
          return json({ usage, recommendations: recommend(usage), subscriptions: store.subscriptions() })
        }
        if (path === '/' || path === '/loop.svg' || /^\/assets\/[\w.-]+$/.test(path)) {
          const file = join(root, path === '/' ? 'index.html' : path)
          const data = await readFile(file).catch(() => null)
          if (data) {
            res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
            return res.end(data)
          }
        }
      } else {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json')
          return json({ error: 'JSON required' }, 415)
        const input = await body(req)
        if (path === '/api/refresh' && method === 'POST') {
          const id = provider.optional().parse(input.provider)
          const accepted = collector.refresh(id)
          if (!accepted.length) {
            const targets = collector.view().filter((u) => u.enabled && (!id || u.provider === id))
            if (!targets.length) return json({ error: '収集を停止しています。' }, 409)
            const retry = Math.max(
              1,
              Math.ceil((Math.min(...targets.map((u) => u.refreshAfter)) - Date.now()) / 1000),
            )
            res.setHeader('Retry-After', retry)
            return json({ error: '更新間隔を空けてください。', retryAfter: retry }, 429)
          }
          return json({ accepted: true, providers: accepted }, 202)
        }
        if (path === '/api/settings' && method === 'PUT') {
          const { id, minutes, enabled } = z
            .object({
              id: provider,
              minutes: z.number().int().min(5).max(60).optional(),
              enabled: z.boolean().optional(),
            })
            .strict()
            .parse(input)
          if (minutes === undefined && enabled === undefined)
            return json({ error: '設定が必要です。' }, 400)
          if (minutes !== undefined) {
            if (id === 'claude') return json({ error: 'Claude はローカル更新時に受信します。' }, 400)
            store.setMinutes(id, minutes)
          }
          if (enabled !== undefined) {
            store.setEnabled(id, enabled)
            if (enabled) void collector.tick(false, id)
          }
          return json({ id, minutes, enabled: store.enabled(id) })
        }
        if (path === '/api/subscriptions' && method === 'POST') {
          const s: Subscription = { ...contract.parse(input), provider: null, id: randomUUID() }
          store.save(s)
          return json(s, 201)
        }
        if (path.startsWith('/api/subscriptions/') && method === 'PUT') {
          const old = store.subscriptions().find((s) => path === '/api/subscriptions/' + s.id)
          if (old) {
            const s = { ...old, ...contract.parse(input) }
            store.save(s)
            return json(s)
          }
        }
      }
      json({ error: 'Not found' }, 404)
    } catch (e) {
      const invalid = e instanceof z.ZodError || e instanceof SyntaxError
      json(
        { error: invalid ? '入力値を確認してください。' : '処理に失敗しました。' },
        invalid ? 400 : 500,
      )
    }
  })
}
