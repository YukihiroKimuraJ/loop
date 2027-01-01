import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import type { Client, LiveClient } from './client'
import { ChartNoAxesCombined, LayoutGrid, Wallet, RefreshCw, Settings2, Settings } from 'lucide-react'
import { providers, type Dashboard, type Subscription, type Provider } from '../shared/model.ts'
import { Logo, clock, date, Modal, statusTitle } from './ui'
import { Contracts, Editor } from './Contracts'
import Overview from './Overview'
import './style.css'
const HistoryView = lazy(() => import('./History'))
const tabs = [
  ['overview', '概要', LayoutGrid],
  ['history', '履歴・分析', ChartNoAxesCombined],
  ['contracts', '契約管理', Wallet],
] as const
const current = () => tabs.findIndex(([k]) => location.hash === '#' + k)
type Props =
  | { client: LiveClient; demo?: undefined }
  | { client: Client; demo: { now: number; tools: ReactNode; controls: ReactNode } }

export default function App(props: Props) {
  const { client, demo } = props
  const live = demo ? undefined : props.client
  const [page, navigate] = useState(Math.max(0, current()))
  const [data, set] = useState<Dashboard>(),
    [now, tick] = useState(() => demo?.now ?? Date.now())
  const [settings, open] = useState(false),
    [editing, edit] = useState<Subscription | null>(null)
  const [offline, fail] = useState(false),
    [pending, wait] = useState(false)
  const req = useRef(0)
  async function load() {
    const key = ++req.current
    try {
      const d = await client.dashboard()
      if (key === req.current) {
        set(d)
        fail(false)
        tick(demo?.now ?? Date.now())
      }
    } catch {
      fail(true)
    }
  }
  const busy = pending || data?.usage.some((u) => u.refreshing)
  useEffect(() => {
    const change = () => navigate(Math.max(0, current()))
    window.addEventListener('hashchange', change)
    void load()
    if (demo) return () => window.removeEventListener('hashchange', change)
    window.addEventListener('focus', load)
    const time = setInterval(() => tick(Date.now()), 10000)
    return () => {
      clearInterval(time)
      window.removeEventListener('hashchange', change)
      window.removeEventListener('focus', load)
    }
  }, [client])
  useEffect(() => {
    if (demo) return
    const job = setInterval(load, busy ? 1500 : 15000)
    return () => clearInterval(job)
  }, [busy])
  async function refresh(provider?: Provider) {
    if (!live) return
    wait(true)
    try {
      await live.refresh(provider)
      await load()
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  const last = Math.max(...(data?.usage.map((u) => u.fetchedAt ?? 0) ?? [0]))
  const enabled = data?.usage.filter((u) => u.enabled) ?? []
  const ready = enabled.some((u) => !u.refreshing && u.refreshAfter <= now)
  const problems = enabled.some((u) => u.status !== 'ok' && u.status !== 'waiting')
  return (
    <>
      <header>
        <div className="wrap flex">
          <a className="wordmark flex" href="#overview">
            <img src="./loop.svg" width="36" height="32" alt="" />
            Loop
            {demo && <span className="demoLabel">デモ</span>}
          </a>
          <nav className="flex">
            {tabs.map(([key, name, Icon], i) => (
              <a key={key} href={'#' + key} aria-current={page === i ? 'page' : undefined}>
                <Icon />
                {name}
              </a>
            ))}
          </nav>
          {demo ? (
            demo.tools
          ) : (
            <div className="tools flex">
              <button
                className={'online flex ' + (offline || problems ? 'warn' : '')}
                onClick={() => open(true)}
              >
                <i />
                {offline
                  ? '接続エラー'
                  : problems
                    ? '一部要確認'
                    : data && !enabled.length
                      ? '収集停止中'
                      : '自動更新中'}
              </button>
              <button className="icon" aria-label="収集設定" onClick={() => open(true)}>
                <Settings size={18} />
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="wrap">
        <div className="title flex between">
          <h1>{['利用状況', '履歴・分析', '契約管理'][page]}</h1>
          {demo ? (
            demo.controls
          ) : (
            <div className="flex controls">
              {!!last && (
                <small>
                  最終取得{' '}
                  {new Date(last).toDateString() === new Date(now).toDateString()
                    ? clock(last)
                    : date(last)}
                </small>
              )}
              <button
                className="btn"
                disabled={busy || !ready}
                title="更新可能なサービスを再取得します。手動更新は各サービス60秒に1回までです。"
                onClick={() => refresh()}
              >
                <RefreshCw className={busy ? 'spin' : ''} />
                {busy ? '更新中' : enabled.length && !ready ? '更新待ち' : '更新'}
              </button>
            </div>
          )}
        </div>
        {offline ? (
          <div className="empty panel">
            {demo
              ? 'デモを読み込めません。ページを再読み込みしてください。'
              : 'Loop サーバーに接続できません。自動で再接続します。'}
          </div>
        ) : !data ? (
          <div className="empty">読み込み中…</div>
        ) : (
          <>
            {page === 0 ? (
              <Overview data={data} now={now} edit={edit} refresh={live ? refresh : undefined} />
            ) : page === 1 ? (
              <Suspense fallback={<div className="empty">履歴を読み込み中…</div>}>
                <HistoryView last={last} client={client} />
              </Suspense>
            ) : (
              <Contracts data={data} edit={edit} />
            )}
            {editing && (
              <Editor
                demo={!!demo}
                save={client.save}
                initial={editing}
                close={() => edit(null)}
                saved={load}
              />
            )}
            {live && settings && (
              <Modal title="収集設定" close={() => open(false)}>
                <div className="flex subtle">
                  <Settings2 size={16} />
                  サービスごとの更新方法
                </div>
                {data.usage.map((u) => (
                  <div key={u.provider} className="setting">
                    <div className="flex between">
                      <div className="flex">
                        <Logo id={u.provider} />
                        <b>{providers[u.provider]}</b>
                      </div>
                      {u.minutes === null ? (
                        <span className="subtle">ローカル連携</span>
                      ) : (
                        <select
                          disabled={!u.enabled}
                          aria-label={providers[u.provider] + ' の更新間隔'}
                          value={u.minutes}
                          onChange={async (e) => {
                            try {
                              await live.settings({
                                id: u.provider,
                                minutes: Number(e.target.value),
                              })
                              await load()
                            } catch {
                              fail(true)
                            }
                          }}
                        >
                          {[...new Set([5, 10, 15, 30, 60, u.minutes])].map((v) => (
                            <option key={v} value={v}>
                              {v}分ごと
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <small>
                      {u.source} · {u.refreshing ? '更新中' : statusTitle[u.status]}
                      {u.fetchedAt ? ' · ' + date(u.fetchedAt, true) : ''}
                    </small>
                    {u.minutes === null && (
                      <small>
                        statusLine と Desktop の新しい方を表示します。Desktop
                        の履歴は不定期に更新され、リセット日時は含まれません。
                      </small>
                    )}
                    {u.enabled && u.error && <p className="amber">{u.error}</p>}
                    <div className="flex between">
                      <button
                        className="btn"
                        aria-label={
                          providers[u.provider] + (u.enabled ? ' の収集を停止' : ' の収集を再開')
                        }
                        onClick={async () => {
                          try {
                            await live.settings({ id: u.provider, enabled: !u.enabled })
                            await load()
                          } catch {
                            fail(true)
                          }
                        }}
                      >
                        {u.enabled ? '収集を停止' : '収集を再開'}
                      </button>
                      {u.enabled && (
                        <button
                          className="btn"
                          disabled={u.refreshing || u.refreshAfter > now}
                          onClick={() => refresh(u.provider)}
                        >
                          {u.refreshAfter > now
                            ? clock(u.refreshAfter) + ' 以降'
                            : u.minutes === null
                              ? '再読み込み'
                              : '再取得'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <small>
                  手動更新は各サービス60秒に1回までです。定期取得に連続して失敗した場合は、再試行の間隔を延ばします。
                </small>
              </Modal>
            )}
          </>
        )}
      </main>
    </>
  )
}
