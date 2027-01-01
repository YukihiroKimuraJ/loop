import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, Shuffle } from 'lucide-react'
import App from '../src/App'
import { createDemo, scenarios } from './data'
import './style.css'

const now = Date.now()
const clientFor = createDemo(now)

function Demo() {
  const [scene, choose] = useState(0)
  const client = useMemo(() => clientFor(scenarios[scene]), [scene])
  return (
    <App
      client={client}
      demo={{
        now,
        tools: (
          <a
            className="tools btn install"
            href="https://github.com/YukihiroKimuraJ/loop#クイックスタート"
            target="_blank"
            rel="noreferrer"
          >
            <span>
              GitHub<span className="installText"> で導入手順を見る</span>
            </span>{' '}
            <ArrowUpRight />
          </a>
        ),
        controls: (
          <label className="flex scenario">
            <Shuffle size={14} />
            サンプル
            <select
              aria-label="サンプルの利用パターン"
              value={scene}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {scenarios.map((s, i) => (
                <option value={i} key={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ),
      }}
    />
  )
}
createRoot(document.getElementById('root')!).render(<Demo />)
