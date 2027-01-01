import { memo, useEffect, useState } from 'react'
import {
  ResponsiveContainer,
  CartesianGrid,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts'
import { providers, type History } from '../shared/model.ts'
import { seriesId, points, weekdayAverages, reducePoints } from '../shared/history.ts'
import type { Client } from './client'
import { date, pct, money, colors } from './ui'
const axis = { tick: { fill: '#999ba9', fontSize: 11 }, tickLine: false, axisLine: false }
const tip = {
  contentStyle: { background: '#1c1d24', border: '1px solid #41414a', borderRadius: 8, fontSize: 12 },
  cursor: { fill: '#ffffff08', stroke: '#494953' },
}
function HistoryView({ last, client }: { last: number; client: Client }) {
  const [days, setDays] = useState(7),
    [selection, select] = useState('')
  const [history, save] = useState<History>(),
    [error, fail] = useState(false)
  const [limit, setLimit] = useState(30)
  const [currency, choose] = useState('')
  useEffect(() => {
    let active = true
    client
      .history(days)
      .then((h) => {
        if (active) {
          save(h)
          fail(false)
        }
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [days, last, client])
  if (error) return <div className="empty panel">履歴の取得に失敗しました</div>
  if (!history) return <div className="empty">履歴を読み込み中…</div>
  const options = new Map<string, { name: string; color: string }>()
  for (const s of history.samples)
    for (const w of s.windows) {
      options.set(seriesId(s.provider, w), {
        name: [providers[s.provider], w.modelGroup, w.name].filter(Boolean).join(' · '),
        color: colors[s.provider],
      })
    }
  const key = options.has(selection) ? selection : [...options.keys()][0]
  const color = options.get(key)?.color ?? colors.codex
  const samples = points(history, key),
    data = reducePoints(samples)
  const daysOfWeek = weekdayAverages(samples)
  const currencies = [...new Set(history.costs.map((c) => c.currency))]
  const cur = currencies.includes(currency) ? currency : currencies[0]
  const costs = history.costs.filter((c) => c.currency === cur)
  const short = (at: number) =>
    new Date(at).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })
  const time = (at: number) =>
    new Date(at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
  const fmt = (at: number) =>
    days === 1 || short(data[0].at) === short(data.at(-1)!.at) ? time(at) : short(at)
  return (
    <>
      <div className="flex between historyBar">
        <select aria-label="グラフの利用枠" value={key} onChange={(e) => select(e.target.value)}>
          {[...options].map(([id, x]) => (
            <option key={id} value={id}>
              {x.name}
            </option>
          ))}
        </select>
        <div className="tabs">
          {[1, 7, 30, 90].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => {
                if (n !== days) {
                  setLimit(30)
                  setDays(n)
                  save(undefined)
                }
              }}
            >
              {n === 1 ? '24時間' : n + '日間'}
            </button>
          ))}
        </div>
      </div>
      <section className="chartBox">
        <div className="flex between">
          <h2>消費率の推移</h2>
          <h2 style={{ color }}>{pct(data.at(-1)?.value ?? null)}</h2>
        </div>
        <small>
          {data.length
            ? date(data[0].at) + ' 〜 ' + date(data.at(-1)!.at) + '　·　' + samples.length + ' 回の観測'
            : '選択期間に観測はありません'}
        </small>
        {data.length > 0 && (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={data} margin={{ top: 10, bottom: 0, right: 24 }}>
              <CartesianGrid stroke="#2c2d35" vertical={false} />
              <XAxis
                {...axis}
                type="number"
                dataKey="at"
                domain={
                  data.length === 1 ? [data[0].at - 60000, data[0].at + 60000] : ['dataMin', 'dataMax']
                }
                tickFormatter={fmt}
                minTickGap={48}
              />
              <YAxis {...axis} unit="%" width={48} domain={[0, 100]} />
              <Tooltip
                {...tip}
                labelFormatter={(v) => date(Number(v), true)}
                formatter={(v) => pct(Number(v))}
              />
              <Line
                dataKey="value"
                name="消費率"
                type="stepAfter"
                strokeWidth={2.5}
                stroke={color}
                isAnimationActive={false}
                dot={data.length < 30 ? { r: 4, fill: color, stroke: '#17181c' } : false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </section>
      <div className="charts">
        <section className="chartBox">
          <h2>曜日別の消費傾向</h2>
          <small>観測できた日の平均消費量（ポイント）</small>
          {daysOfWeek.some((d) => d.value !== null) && !daysOfWeek.some((d) => d.value) ? (
            <div className="empty">観測間の消費率の増加は 0 pt です</div>
          ) : daysOfWeek.some((d) => d.value !== null) ? (
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={daysOfWeek}>
                <CartesianGrid vertical={false} stroke="#2c2d35" />
                <XAxis {...axis} dataKey="name" />
                <YAxis {...axis} width={40} domain={[0, (v: number) => Math.max(1, v)]} />
                <Tooltip {...tip} formatter={(v) => Number(v).toFixed(2) + ' pt'} />
                <Bar
                  dataKey="value"
                  name="平均消費"
                  fill={color}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty">同じ期間の観測が2回以上必要です</div>
          )}
        </section>
        <section className="chartBox">
          <div className="flex between">
            <h2>月額料金の推移</h2>
            {currencies.length > 1 && (
              <select aria-label="集計通貨" value={cur} onChange={(e) => choose(e.target.value)}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </div>
          <small>過去12か月 · 月末時点の契約中プラン {cur && '（' + cur + '）'}</small>
          {costs.length ? (
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={costs}>
                <CartesianGrid vertical={false} stroke="#2c2d35" />
                <XAxis {...axis} dataKey="month" />
                <YAxis {...axis} width={62} />
                <Tooltip {...tip} formatter={(v) => money(Number(v), cur)} />
                <Bar dataKey="amount" name="月額" fill="#ad98ff" maxBarSize={36} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty">
              <a href="#contracts">契約管理で料金を登録する ↗</a>
            </div>
          )}
        </section>
      </div>
      <section className="chartBox">
        <h2>リセット前の残り枠</h2>
        <small>
          全サービス · リセット予定時刻より前の最終観測値です。実際の終了時点とは異なる場合があります。
        </small>
        {!history.resets.length ? (
          <div className="empty">この期間にリセットを迎えた利用枠はありません</div>
        ) : (
          history.resets.slice(0, limit).map((r, i) => (
            <div key={i} className="histRow">
              <b>
                {providers[r.provider]} {r.modelGroup} · {r.name}
              </b>
              <span>
                消費 {pct(r.usedPercent)} / 残り {pct(r.remainingPercent)}
              </span>
              <span>最終観測 {date(r.observedAt)}</span>
              <span>リセット {date(r.resetsAt)}</span>
            </div>
          ))
        )}
        {history.resets.length > limit && (
          <button className="btn" onClick={() => setLimit(limit + 30)}>
            さらに表示（残り{history.resets.length - limit}件）
          </button>
        )}
      </section>
    </>
  )
}

export default memo(HistoryView)
