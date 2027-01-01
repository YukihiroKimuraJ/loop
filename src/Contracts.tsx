import { useState, type FormEvent } from 'react'
import { ArrowUpRight, CreditCard, Pencil, Plus } from 'lucide-react'
import { otherAI, general, monthly, type Dashboard, type Subscription } from '../shared/model.ts'
import { Logo, money, Modal, plan } from './ui'
const states = { active: '契約中', pending: '確認待ち', cancelled: '解約済み' }
export const blank: Subscription = {
  id: '',
  provider: null,
  name: '',
  plan: '',
  currency: 'JPY',
  cycle: 'month',
  amount: null,
  renewal: '',
  url: '',
  status: 'pending',
}
export function Editor({
  initial,
  save,
  demo,
  close,
  saved,
}: {
  initial: Subscription
  save: (s: Subscription) => Promise<void>
  demo: boolean
  close: () => void
  saved: () => void
}) {
  const [s, set] = useState(initial)
  const [error, fail] = useState(false),
    [busy, wait] = useState(false)
  function change(p: Partial<Subscription>) {
    set({ ...s, ...p })
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    wait(true)
    fail(false)
    try {
      await save(s)
      saved()
      close()
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={s.id ? '契約を編集' : '契約を追加'} close={close}>
      <form onSubmit={submit}>
        <div className="fields">
          <label>
            サービス名
            <input
              required
              maxLength={70}
              list="services"
              value={s.name}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          <datalist id="services">
            {[...otherAI, ...general].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </datalist>
          <label>
            プラン名
            <input maxLength={80} value={s.plan} onChange={(e) => change({ plan: e.target.value })} />
          </label>
          <label>
            支払周期
            <select
              value={s.cycle}
              onChange={(e) => change({ cycle: e.target.value as Subscription['cycle'] })}
            >
              <option value="month">月払い</option>
              <option value="year">年払い</option>
            </select>
          </label>
          <label>
            通貨
            <input
              list="currencies"
              required
              pattern="[A-Z]{3}"
              maxLength={3}
              value={s.currency}
              onChange={(e) => change({ currency: e.target.value.toUpperCase() })}
            />
            <datalist id="currencies">
              {['JPY', 'USD', 'EUR', 'GBP', 'KRW', 'CAD', 'AUD'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </datalist>
          </label>
          <label>
            支払い金額
            <input
              type="number"
              min={0}
              max={1e10}
              step="any"
              value={s.amount ?? ''}
              onChange={(e) => change({ amount: e.target.value === '' ? null : e.target.valueAsNumber })}
            />
          </label>
          <label>
            月額換算
            <output>{/^[A-Z]{3}$/.test(s.currency) ? money(monthly(s), s.currency) : '—'}</output>
          </label>
          <label>
            次回更新日
            <input type="date" value={s.renewal} onChange={(e) => change({ renewal: e.target.value })} />
          </label>
          <label>
            契約状態
            <select
              value={s.status}
              onChange={(e) => change({ status: e.target.value as Subscription['status'] })}
            >
              {Object.entries(states).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {demo ? (
            <small className="wide">
              デモの変更はこのタブ内のみ有効です。ページを再読み込みすると元に戻ります。
            </small>
          ) : (
            <label className="wide">
              契約管理ページ
              <input
                type="url"
                placeholder="https://"
                value={s.url}
                onChange={(e) => change({ url: e.target.value })}
              />
              <small>認証情報やクエリを含まない HTTPS URL</small>
            </label>
          )}
        </div>
        {error && <p className="amber">保存できません。入力内容と接続を確認してください。</p>}
        <div className="actions">
          <button className="btn" type="button" onClick={close}>
            キャンセル
          </button>
          <button disabled={busy} className="btn primary">
            保存
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Contracts({ data, edit }: { data: Dashboard; edit: (s: Subscription) => void }) {
  const sums = new Map<string, number>()
  for (const s of data.subscriptions)
    if (s.status === 'active' && s.amount !== null)
      sums.set(s.currency, (sums.get(s.currency) ?? 0) + monthly(s)!)
  return (
    <>
      <div className="subTotals flex between">
        <div>
          契約中の月額合計　<b>{[...sums].map(([c, v]) => money(v, c)).join(' / ') || '未設定'}</b>
        </div>
        <button className="btn" onClick={() => edit(blank)}>
          <Plus />
          契約を追加
        </button>
      </div>
      <div className="panel">
        {data.subscriptions.map((s) => (
          <div className="contract" key={s.id}>
            <span className="flex rowBrand">
              {s.provider ? <Logo id={s.provider} /> : <CreditCard />}
              <span>
                {s.name}
                <small>
                  {plan(
                    s,
                    data.usage.find((u) => u.provider === s.provider),
                  )}
                </small>
              </span>
            </span>
            <span className={s.status === 'active' ? 'mint' : 'subtle'}>{states[s.status]}</span>
            <span>
              {money(s.amount, s.currency)}
              <small>{s.cycle === 'month' ? '月払い' : '年払い'}</small>
            </span>
            <span>
              {money(monthly(s), s.currency)}
              <small>月額換算</small>
            </span>
            <span>
              {s.renewal || '未設定'}
              <small>次回更新日</small>
            </span>
            <div className="flex end">
              {s.url && (
                <a href={s.url} target="_blank" rel="noreferrer" aria-label="管理ページ">
                  <ArrowUpRight size={17} />
                </a>
              )}
              <button aria-label={s.name + ' を編集'} onClick={() => edit(s)} className="icon">
                <Pencil size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <h2 className="section">その他のAIサービス</h2>
      <div className="panel">
        {otherAI.map((n) => (
          <div key={n} className="other flex between">
            <span>{n}</span>
            <span className="subtle">利用枠の取得不可</span>
            {data.subscriptions.some((s) => s.name === n) ? (
              <small>登録済み</small>
            ) : (
              <button className="btn" onClick={() => edit({ ...blank, name: n })}>
                契約を追加
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
