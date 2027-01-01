import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import codex from '@lobehub/icons-static-svg/icons/openai.svg'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import antigravity from '@lobehub/icons-static-svg/icons/antigravity-color.svg'
import { type Provider, type Pace, type Usage, type Subscription } from '../shared/model.ts'
export const colors = { codex: '#ad98ff', claude: '#f69872', antigravity: '#71b6ff' }
export const pct = (v: number | null) =>
  v === null
    ? '—'
    : (v > 0 && v < 0.05 ? '<0.1' : v < 100 && v > 99.95 ? '>99.9' : Number(v.toFixed(1))) + '%'
export const money = (amount: number | null, currency: string) =>
  amount === null
    ? '未設定'
    : new Intl.NumberFormat('ja-JP', { style: 'currency', currency, maximumFractionDigits: 2 }).format(
        amount,
      )
export const plan = (s: Subscription, u?: Usage) =>
  s.plan || (u?.plan === 'prolite' ? 'Pro Lite' : u?.plan) || 'プラン未設定'
export const date = (at: number | null, full = false) =>
  at
    ? new Date(at).toLocaleString('ja-JP', {
        ...(full ? { year: 'numeric' } : {}),
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '未提供'
export const clock = (at: number) =>
  new Date(at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
export function left(end: number | null, now: number) {
  if (!end) return '未提供'
  const min = Math.ceil((end - now) / 60000),
    h = Math.floor(min / 60)
  return min <= 0
    ? 'リセット時刻経過'
    : h >= 24
      ? Math.floor(h / 24) + '日 ' + (h % 24) + '時間'
      : h
        ? h + '時間 ' + (min % 60) + '分'
        : min + '分'
}
export function Logo({ id, size = 23 }: { id: Provider; size?: number }) {
  return (
    <img
      className={'logo ' + id}
      src={{ codex, claude, antigravity }[id]}
      alt=""
      width={size}
      height={size}
    />
  )
}
export const statusTitle = {
  ok: '取得成功',
  paused: '収集停止中',
  stale: '古いデータ',
  error: '取得エラー',
  waiting: '受信待ち',
  unavailable: '取得不可',
}
export function PaceBadge({ pace }: { pace: Pace }) {
  const style =
    pace === '余裕あり'
      ? 'mint'
      : pace === '理想的'
        ? 'purple'
        : pace === 'データ不足'
          ? 'muted'
          : pace === '上限注意' || pace === '古いデータ'
            ? 'amber'
            : 'red'
  return (
    <span className={'badge ' + style}>
      <i />
      {pace}
    </span>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal">
        <div className="flex between modalTitle">
          <h2>{title}</h2>
          <button aria-label="閉じる" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const r = await fetch('/api/' + path, {
    method,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!r.ok && !(path === 'refresh' && [409, 429].includes(r.status))) throw Error('通信に失敗しました')
  return r.json()
}
