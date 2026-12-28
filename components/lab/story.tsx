'use client'

// The story: the five steps of a guess, told with things that have pictures. The numbers stay hidden
// until asked for; a box's strength stands for its number. All of them come from the engine.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { guess, learn, type Story, type Thing } from '@/lib/story'
import css from './story.module.css'

const fmt = (x: number) => (x < -0.0005 ? '−' : '') + Math.abs(x).toFixed(Math.abs(100 * x - Math.round(100 * x)) < 1e-6 ? 2 : 3)
const pct = (x: number) => `${(100 * x).toFixed(1)}%`
const CALM = '(prefers-reduced-motion: reduce)'

function Boxes({ values, show }: { values: number[]; show: boolean }) {
  return (
    <span className={css.boxes}>
      {values.map((v, i) => (
        <span key={i} className={css.box} data-sign={v < 0 ? 'below' : 'above'} title={fmt(v)}>
          <i style={{ opacity: 0.15 + 0.85 * Math.min(1, Math.abs(v)) }} />
          {show && <b>{fmt(v)}</b>}
        </span>
      ))}
    </span>
  )
}

const Face = ({ thing, size = 30 }: { thing: Thing; size?: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/story/dishes/${thing.face}.svg`} alt={thing.name} width={size} height={size} />
)

function Code({ code, open }: { code: string; open: boolean }) {
  return (
    <details className={css.code} open={open}>
      <summary>The code for this step</summary>
      <pre><code>{code}</code></pre>
    </details>
  )
}

export function StoryScreen({ story }: { story: Story }) {
  const [two, setTwo] = useState(false)
  const [cards, setCards] = useState<number[][]>(() => story.dishes.map((d) => d.card))
  const [orders, setOrders] = useState(story.orders)
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [numbers, setNumbers] = useState(false)
  const [came, setCame] = useState<{ dish: number; before: number; after?: number } | null>(null)
  const [kind, setKind] = useState(0)
  const [left, setLeft] = useState(story.orders[0]) // the order that dropped off when the newest joined

  const out = guess(story, cards, orders)
  const top = Math.max(...out.shares)
  const last = story.steps.length - 1
  const at = story.steps[step]
  const name = (i: number) => story.dishes[i].name

  useEffect(() => {
    if (!playing) return
    if (step >= last) return setPlaying(false)
    const t = setTimeout(() => setStep(step + 1), window.matchMedia(CALM).matches ? 2600 : 2200)
    return () => clearTimeout(t)
  }, [playing, step, last])

  const restart = () => { setStep(0); setPlaying(false) }
  const place = (dish: number) => {
    setCame({ dish, before: out.shares[dish] })
    setLeft(orders[0])
    setOrders([...orders.slice(1), dish])
    restart()
  }
  // the friend really ordered `came`: change the cards once, for the orders as they were before it
  const change = () => {
    if (!came) return
    const before = [left, ...orders.slice(0, -1)]
    const next = learn(story, cards, before, came.dish)
    setCards(next)
    setCame({ ...came, after: guess(story, next, before).shares[came.dish] })
  }
  const reset = (useTwo = two) => {
    setTwo(useTwo)
    setCards(story.dishes.map((d) => (useTwo && d.two ? d.two : d.card)))
    setOrders(story.orders)
    setCame(null)
    restart()
  }

  return (
    <main className={css.page}>
      <Link href="/" className={css.back}>← The lab</Link>
      <h1>{story.title}</h1>
      <p className={css.lead}>A friend orders one dish after another. The cook looks at the last four orders and guesses the next one.</p>

      <ol className={css.steps}>
        {story.steps.map((s, i) => (
          <li key={s.key}>
            <button type="button" aria-current={i === step ? 'step' : undefined} data-done={i < step || undefined} onClick={() => { setStep(i); setPlaying(false) }}>
              <b>{i + 1}</b> {s.title}
            </button>
          </li>
        ))}
      </ol>

      <div className={css.controls}>
        <button type="button" onClick={() => { if (step >= last) setStep(0); setPlaying(!playing) }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" disabled={step === 0} onClick={() => { setStep(step - 1); setPlaying(false) }}>Back</button>
        <button type="button" disabled={step === last} onClick={() => { setStep(step + 1); setPlaying(false) }}>Next</button>
        <label><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Show the numbers</label>
      </div>

      <p className={css.say} aria-live="polite">{at.say}</p>

      <section className={css.stage} data-step={at.key}>
        <h2>The last four orders</h2>
        <ul className={css.clue}>
          {orders.map((dish, i) => (
            <li key={`${i}-${dish}`} className={css.clueCard} style={{ animationDelay: `${i * 120}ms` }}>
              <Face thing={story.dishes[dish]} />
              <span>{name(dish)}</span>
              <Boxes values={cards[dish]} show={numbers} />
            </li>
          ))}
        </ul>

        {step >= 1 && (
          <>
            <div className={css.arrow} aria-hidden="true">↓</div>
            <div className={css.slip}>
              <span>order slip (pool)</span>
              <Boxes values={out.pool} show={numbers} />
              {numbers && (
                <small>{out.pool.map((p, d) => `(${orders.map((o) => fmt(cards[o][d])).join(' + ')}) ÷ ${orders.length} = ${fmt(p)}`).join('   ')}</small>
              )}
            </div>
          </>
        )}

        {step >= 2 && (
          <>
            <div className={css.arrow} aria-hidden="true">↓</div>
            <h2>Every dish on the menu</h2>
            <ul className={css.menu}>
              {story.dishes.map((thing, i) => {
                const best = step === last && !out.tie && i === out.guess
                return (
                  <li key={thing.name} className={css.answer} data-best={best || undefined}>
                    <Face thing={thing} size={24} />
                    <span>{thing.name}</span>
                    <Boxes values={cards[i]} show={numbers} />
                    {step === 2 ? (
                      <span className={css.push} data-up={out.scores[i] >= 0 || undefined}>
                        {out.scores[i] >= 0 ? '▲' : '▼'} {numbers ? `${cards[i].map((c, d) => `${fmt(out.pool[d])} × ${fmt(c)}`).join(' + ')} = ${out.scores[i].toFixed(3)}` : out.scores[i] >= 0 ? 'up' : 'down'}
                      </span>
                    ) : (
                      <>
                        <span className={css.bar}><i style={{ width: `${(100 * out.shares[i]) / top}%` }} /></span>
                        <span className={css.share}>{numbers || best ? pct(out.shares[i]) : ''}</span>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
            {step >= 3 && <p className={css.note}>The longest bar is drawn full. All the shares together are 100%.</p>}
          </>
        )}

        {step === last && (
          <p className={css.verdict}>
            {out.tie ? 'Every score is the same, so the cook has no best guess.' : <>The cook guesses <b>{name(out.guess)}</b>.</>}
          </p>
        )}
      </section>

      <Code code={step === 0 ? `${story.setup}\n${at.code}` : at.code} open={false} />

      <section className={css.try}>
        <h2>Now the friend orders. Tap a dish</h2>
        <div className={css.order}>
          {story.dishes.map((thing, i) => (
            <button key={thing.name} type="button" onClick={() => place(i)} aria-label={`Order ${thing.name}`} title={thing.name}>
              <Face thing={thing} />
            </button>
          ))}
        </div>
        <p><b>Try this:</b> can you make the cook guess salad? Then try cola.</p>

        {came && (
          <div className={css.learn}>
            <p>
              The friend ordered <b>{name(came.dish)}</b>. The cook had given it {pct(came.before)}.
              {came.after !== undefined && <> After one change of the cards, the same four orders give it <b>{pct(came.after)}</b>.</>}
            </p>
            {came.after === undefined && <button type="button" onClick={change}>{story.change.title}</button>}
            <Code code={story.change.code} open={false} />
          </div>
        )}

        <div className={css.catch}>
          <h2>The catch</h2>
          <p>
            With one number on each card, only fries or salad can ever win: the biggest and the smallest card. Give every card
            two numbers (heavy, and sweet), and eight dishes can win.
          </p>
          <button type="button" onClick={() => reset(!two)}>{two ? 'Back to one number' : 'Give each card two numbers'}</button>
          <button type="button" onClick={() => reset()}>Start again</button>
        </div>
      </section>

      <section className={css.kinds}>
        <h2>The same walk on the other machines</h2>
        <p>Dishes become letters. Each kind of machine does the middle part its own way.</p>
        <div role="group" aria-label="Kind of machine">
          {story.kinds.map((k, i) => (
            <button key={k.name} type="button" aria-pressed={i === kind} onClick={() => setKind(i)}>{k.name}</button>
          ))}
        </div>
        <p>{story.kinds[kind].say}</p>
        <pre><code>{story.kinds[kind].code}</code></pre>
      </section>

      <p className={css.next}>Next: <Link href="/">see every number of the letter machine in the lab</Link>.</p>
    </main>
  )
}
