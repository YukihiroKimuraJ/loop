import { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight, Clock3, Info, RefreshCw, Sparkles } from 'lucide-react'
import {
  monthly,
  providers,
  category,
  type Usage,
  type Dashboard,
  type Subscription,
  type Provider,
} from '../shared/model.ts'
import { Logo, Modal, PaceBadge, colors, pct, left, date, plan, money, statusTitle } from './ui'
type W = Usage['windows'][number]
type Selection = { id: Provider; index: number }
function Gauge({ value, color }: { value: number | null; color: string }) {
  const count = 72
  return (
    <div className="gauge">
      <svg viewBox="0 0 220 180" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => {
          const a = ((-126 + (252 * i) / (count - 1)) * Math.PI) / 180
          const coord = (r: number) => ({ x: 110 + Math.sin(a) * r, y: 108 - Math.cos(a) * r })
          const p = coord(82),
            q = coord(103)
          const fill = Math.max(0, Math.min(1, ((value ?? 0) / 100) * count - i))
          return (
            <g key={i} strokeWidth="4" strokeLinecap="round">
              <line x1={p.x} x2={q.x} y1={p.y} y2={q.y} stroke="#34353d" />
              <line x1={p.x} x2={q.x} y1={p.y} y2={q.y} stroke={color} opacity={fill} />
            </g>
          )
        })}
      </svg>
      <div className="reading">
        <span>残り</span>
        <strong className={value !== null && pct(value).length > 4 ? 'fraction' : ''}>
          {value === null ? '—' : pct(value).slice(0, -1)}
          {value !== null && <small>%</small>}
        </strong>
      </div>
    </div>
  )
}
function Card({
  usage: u,
  sub,
  now,
  show,
  edit,
}: {
  usage: Usage
  sub: Subscription
  now: number
  show: (s: Selection) => void
  edit: () => void
}) {
  const [selected, set] = useState('')
  const id = u.provider
  const key = (w: W) => [w.name, w.modelGroup].join('-')
  const w =
    u.windows.find((v) => key(v) === selected) ??
    u.windows.find((v) => v.windowDuration === 10080) ??
    u.windows[0]
  const bad = u.status !== 'ok' || w?.pace === '古いデータ'
  const label = u.refreshing ? '更新中' : u.status === 'ok' && bad ? '古いデータ' : statusTitle[u.status]
  return (
    <article className={'card ' + (bad ? 'dim' : '')}>
      <div className="flex between">
        <button
          className="brand flex"
          onClick={edit}
          title={'月額 ' + money(monthly(sub), sub.currency) + ' · 契約を編集'}
        >
          <Logo id={id} size={30} />
          <span>
            <b>{providers[id]}</b>
            <small>
              {plan(sub, u)}
              {sub.amount !== null ? (
                ' · ' + money(monthly(sub), sub.currency) + '/月'
              ) : (
                <span className="noCost"> · 月額未設定</span>
              )}
            </small>
          </span>
        </button>
        {w && (
          <label className="choose">
            {w.name}
            {u.windows.length > 1 && (
              <>
                <ChevronDown size={13} />
                <select
                  aria-label={providers[id] + ' の表示枠'}
                  value={key(w)}
                  onChange={(e) => set(e.target.value)}
                >
                  {u.windows.map((v, i) => (
                    <option key={i} value={key(v)}>
                      {v.modelGroup} {v.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </label>
        )}
      </div>
      {w ? (
        <button
          className="cardBody"
          onClick={() => show({ id, index: u.windows.indexOf(w) })}
          aria-label={providers[id] + ' ' + w.modelGroup + ' ' + w.name + 'の詳細'}
        >
          <Gauge value={w.remainingPercent} color={bad ? '#777984' : colors[id]} />
          <div className="timer">
            <Clock3 size={15} />
            {w.resetsAt && w.resetsAt > now ? 'あと ' : ''}
            {w.resetsAt ? left(w.resetsAt, now) : 'リセット日時未提供'}
          </div>
          <div className="reset">
            {w.resetsAt ? date(w.resetsAt) + ' にリセット' : u.provider === 'claude' ? u.source : '—'}
          </div>
        </button>
      ) : (
        <div className="missing">
          <Info size={24} />
          {!u.enabled
            ? '収集設定から再開できます。'
            : u.error ||
              (u.minutes === null
                ? 'Claude Code または Desktop の利用履歴を待っています。'
                : '利用枠を取得しています')}
        </div>
      )}
      <div className="foot flex between">
        <span
          className={bad && u.status !== 'waiting' ? 'amber' : ''}
          title={u.error || u.source + ' · ' + label}
        >
          {bad || u.refreshing ? (
            label
          ) : (
            <>
              {w?.modelGroup && <span className="groupName">{w.modelGroup}</span>}消費{' '}
              {pct(w?.usedPercent ?? null)}
            </>
          )}
        </span>
        {bad && u.fetchedAt ? <span>前回 {date(u.fetchedAt)}</span> : w && <PaceBadge pace={w.pace} />}
      </div>
    </article>
  )
}
function Detail({
  usage: u,
  w,
  now,
  close,
  refresh,
}: {
  usage: Usage
  w: W
  now: number
  close: () => void
  refresh?: () => void
}) {
  return (
    <Modal title={providers[u.provider] + ' · ' + w.name} close={close}>
      <div className="flex between">
        <span>{w.modelGroup || '利用ペース'}</span>
        <PaceBadge pace={w.pace} />
      </div>
      <dl>
        {[
          ['消費率 / 残り', pct(w.usedPercent) + ' / ' + pct(w.remainingPercent)],
          ['リセットまで', left(w.resetsAt, now)],
          ['リセット日時', date(w.resetsAt, true)],
          ['期間の経過率', pct(w.elapsed)],
          ['消費率と経過率の差', w.delta === null ? '—' : w.delta.toFixed(1) + ' pt'],
          ['最終消費率の予測', pct(w.forecast)],
          ['余る見込み', pct(w.unused)],
          ['上限到達の予測', w.exhaustsAt ? date(w.exhaustsAt, true) : '—'],
          ['1日あたりの残り枠', pct(w.perDay)],
          ['取得元', u.source],
          ['取得状態', statusTitle[u.status]],
          ['最終成功', u.fetchedAt ? date(u.fetchedAt, true) : '—'],
        ].map(([a, b]) => (
          <div key={a}>
            <dt>{a}</dt>
            <dd>{b}</dd>
          </div>
        ))}
      </dl>
      {u.error && <p className="amber">{u.error}</p>}
      <small>
        消費率と経過率の差が −10 pt 以下なら余裕あり、+10 pt
        以上なら上限注意です。予測は開始からの平均ペースを使います。
      </small>
      {refresh && (
        <div className="actions">
          <button
            className="btn"
            onClick={refresh}
            disabled={!u.enabled || u.refreshing || u.refreshAfter > now}
          >
            <RefreshCw size={14} />
            {!u.enabled
              ? '収集停止中'
              : u.refreshAfter > now
                ? '更新待ち'
                : u.minutes === null
                  ? '再読み込み'
                  : '再取得'}
          </button>
        </div>
      )}
    </Modal>
  )
}
export default function Overview({
  data,
  now,
  edit,
  refresh,
}: {
  data: Dashboard
  now: number
  edit: (s: Subscription) => void
  refresh?: (id: Provider) => void
}) {
  const [filter, setFilter] = useState('すべて')
  const [detail, show] = useState<Selection | null>(null)
  const u = data.usage.find((v) => v.provider === detail?.id)
  const w = u?.windows[detail?.index ?? 0]
  const rec = data.recommendations[0]
  const rows = data.usage.flatMap((u) => u.windows.map((w, index) => ({ w, u, index })))
  const filters = ['すべて', ...new Set(rows.map(({ w }) => category(w.windowDuration)))]
  const active = filters.includes(filter) ? filter : 'すべて'
  const available = rows.filter(({ w }) => active === 'すべて' || category(w.windowDuration) === active)
  return (
    <>
      <div className="cards">
        {data.usage.map((u) => (
          <Card
            key={u.provider}
            usage={u}
            now={now}
            show={show}
            sub={data.subscriptions.find((s) => s.provider === u.provider)!}
            edit={() => edit(data.subscriptions.find((s) => s.provider === u.provider)!)}
          />
        ))}
      </div>
      {rec && (
        <button
          className="suggest flex"
          onClick={() =>
            show({
              id: rec.provider,
              index: data.usage
                .find((u) => u.provider === rec.provider)!
                .windows.findIndex((w) => w.name === rec.window && w.modelGroup === rec.modelGroup),
            })
          }
        >
          <strong>
            <Sparkles size={17} />
            今のおすすめ
          </strong>
          <span>
            <b>{providers[rec.provider]}</b>
            {rec.modelGroup ? '（' + rec.modelGroup + '）' : ''} の{rec.window}
            枠に余裕があります。今のペースではリセット時に <b>{pct(rec.unused)}</b> 余る見込みです。
          </span>
          <ArrowUpRight size={17} />
        </button>
      )}
      <div className="section flex between">
        <h2>利用枠の詳細</h2>
        <div className="tabs">
          {filters.map((f) => (
            <button key={f} onClick={() => setFilter(f)} aria-pressed={active === f}>
              {f}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        <div className="row columns">
          <span>サービス</span>
          <span>利用枠</span>
          <span>残り</span>
          <span>消費率</span>
          <span>リセットまで</span>
          <span>利用ペース</span>
          <span>最終取得</span>
        </div>
        {available.map(({ w, u, index }) => (
          <button
            key={u.provider + index}
            className="row entry"
            onClick={() => show({ id: u.provider, index })}
          >
            <span className="flex rowBrand">
              <Logo id={u.provider} size={21} />
              <span>
                {providers[u.provider]}
                {w.modelGroup && <small>{w.modelGroup}</small>}
              </span>
            </span>
            <span className="window">{w.name}</span>
            <span className="remaining">
              <span className="track">
                <span style={{ width: w.remainingPercent + '%', backgroundColor: colors[u.provider] }} />
              </span>
              {pct(w.remainingPercent)}
            </span>
            <span className="consumed">{pct(w.usedPercent)}</span>
            <span className="deadline">
              {w.resetsAt ? (
                <>
                  {left(w.resetsAt, now)}
                  <small>{date(w.resetsAt)}</small>
                </>
              ) : (
                '未提供'
              )}
            </span>
            <span className="pace">
              <PaceBadge pace={w.pace} />
            </span>
            <span className="observed" title={date(u.fetchedAt, true) + ' · ' + statusTitle[u.status]}>
              {date(u.fetchedAt)}
            </span>
            <ChevronRight className="arrow" size={15} />
          </button>
        ))}
        {!available.length && <div className="empty">表示できる利用枠がありません</div>}
      </div>
      {detail && u && w && (
        <Detail
          usage={u}
          w={w}
          now={now}
          close={() => show(null)}
          refresh={refresh && (() => refresh(u.provider))}
        />
      )}
    </>
  )
}
