'use client'

// The story: a guess and then the learning, one page for each step, on the same walk-through as the lab.
// Each page ends with the library code that does what the page shows.

import Link from 'next/link'
import { useMemo, useState, type ReactNode } from 'react'
import { blameOf, guess, questions, round, score, startCards, type Story, type StoryPart, type Thing } from '@/lib/story'
import { heat, maxAbs } from '@/lib/util'
import { Shell, Walk, type Part } from './walk'
import css from './story.module.css'

const fmt = (x: number, places = 2) => (x < 0 && Math.abs(x) >= 0.5 * 10 ** -places ? '−' : '') + Math.abs(x).toFixed(places)
const pct = (x: number) => `${(100 * x).toFixed(1)}%`

const Face = ({ thing, size = 22 }: { thing: Thing; size?: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/story/dishes/${thing.face}.svg`} alt="" width={size} height={size} />
)

/** a table with one row for each thing, and its numbers as coloured boxes */
function Grid({ things, rows, cols, table, max, lit, onPick, extra, extraHead }: {
  things: Thing[]; rows: number[]; cols: string[]; table: number[][]; max?: number; lit?: number
  onPick?: (i: number) => void; extra?: (i: number) => ReactNode; extraHead?: string
}) {
  const top = max ?? maxAbs(table)
  return (
    <div className={css.scroll} data-scroll="">
      <table className={css.grid}>
        <thead>
          <tr><th>dish</th>{cols.map((c) => <th key={c}>{c}</th>)}{extraHead && <th>{extraHead}</th>}</tr>
        </thead>
        <tbody>
          {rows.map((i, at) => (
            <tr key={`${at}-${i}`} data-lit={lit === i || undefined}>
              <th>
                <button type="button" onClick={onPick && (() => onPick(i))} disabled={!onPick}>
                  <Face thing={things[i]} /> {things[i].name}
                </button>
              </th>
              {table[i].map((v, d) => <td key={d} style={{ background: heat(v, top) }}>{fmt(v)}</td>)}
              {extra && <td className={css.extra}>{extra(i)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function StoryScreen({ story }: { story: Story }) {
  const [size, setSize] = useState(story.sizes[story.sizes.length - 1])
  const [cards, setCards] = useState(() => startCards(story, story.sizes[story.sizes.length - 1]))
  const [start, setStart] = useState(cards)
  const [rounds, setRounds] = useState(0)
  const [orders, setOrders] = useState(story.orders)
  const [dish, setDish] = useState<number | null>(null)
  const [at, setAt] = useState(0)
  const [kind, setKind] = useState(0)
  const [view, setView] = useState<Shell['view']>('walk')
  const [part, setPart] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [setup, setSetup] = useState(false)
  const [flow, setFlow] = useState(false)
  const [flowWidth, setFlowWidth] = useState(300)
  const shell: Shell = { view, setView, part, setPart, drawer, setDrawer, setup, setSetup, flow, setFlow, flowWidth, setFlowWidth }

  const things = story.dishes
  const all = things.map((_, i) => i)
  const places = Array.from({ length: size }, (_, d) => String(d + 1))
  const asked = useMemo(() => questions(story), [story])
  const out = guess(story, cards, orders)
  const q = asked[at]
  const one = blameOf(story, cards, q)
  const each = useMemo(() => asked.map((x) => blameOf(story, cards, x).blame), [asked, cards, story])
  const average = cards.map((card, i) => card.map((_, d) => each.reduce((sum, b) => sum + b[i][d], 0) / each.length))
  const after = cards.map((card, i) => card.map((v, d) => v - story.step * average[i][d]))
  const now = score(story, cards)
  const before = score(story, start)
  const chosen = dish ?? q.came
  const first = guess(story, cards, asked[0].orders)
  const name = (i: number) => things[i].name
  const list = (ids: number[]) => ids.map(name).join(', ')

  const restart = (next: number) => {
    const fresh = startCards(story, next)
    setSize(next)
    setCards(fresh)
    setStart(fresh)
    setRounds(0)
    setOrders(story.orders)
    setDish(null)
  }
  const train = (times: number) => {
    let next = cards
    for (let i = 0; i < times; i++) next = round(story, next)
    setCards(next)
    setRounds(rounds + times)
  }

  // the numbers written into the code are the ones on screen
  const put = (text: string) => text
    .replaceAll('{size}', String(size))
    .replaceAll('{step}', String(story.step))
    .replace('{cards}', size <= 2 ? `machine.brain.cards[:] = ${JSON.stringify(startCards(story, size)).replaceAll(',', ', ')}\n` : '')

  const shares = (values: number[], came?: number) => {
    const top = Math.max(...values)
    return (
      <ul className={css.shares}>
        {all.map((i) => (
          <li key={i} data-best={values[i] === top || undefined} data-came={came === i || undefined}>
            <Face thing={things[i]} size={18} />
            <span>{name(i)}</span>
            <i><b style={{ width: `${(100 * values[i]) / top}%` }} /></i>
            <em>{pct(values[i])}</em>
          </li>
        ))}
      </ul>
    )
  }
  const clue = (ids: number[]) => (
    <ul className={css.clue}>
      {ids.map((i, k) => (
        <li key={`${k}-${i}`}>
          <Face thing={things[i]} size={30} />
          <span>{name(i)}</span>
          <div>{cards[i].map((v, d) => <b key={d} style={{ background: heat(v, maxAbs(cards)) }}>{fmt(v)}</b>)}</div>
        </li>
      ))}
    </ul>
  )
  const question = (
    <label className={css.pick}>
      Question{' '}
      <select value={at} onChange={(e) => { setAt(Number(e.target.value)); setDish(null) }}>
        {asked.map((x, i) => <option key={i} value={i}>{i + 1}: {list(x.orders)} → {name(x.came)}</option>)}
      </select>
    </label>
  )

  const bodies: Record<string, ReactNode> = {
    menu: (
      <>
        <div className={css.choose} role="group" aria-label="Numbers on a card">
          Numbers on a card:{' '}
          {story.sizes.map((n) => <button key={n} type="button" aria-pressed={n === size} onClick={() => restart(n)}>{n}</button>)}
        </div>
        <p className={css.note}>
          {size === 1 ? 'One number: from light and fresh (−1) to heavy and filling (1). We made them up.'
            : size === 2 ? 'Two numbers: heavy, and sweet. We made them up.'
              : `${size} numbers, all random. Nobody chooses them: training will.`}{' '}
          {things.length} dishes × {size} = {things.length * size} numbers.
        </p>
        <Grid things={things} rows={all} cols={places} table={cards} />
      </>
    ),
    orders: (
      <>
        {clue(orders)}
        <Grid things={things} rows={orders} cols={places} table={cards} max={maxAbs(cards)} />
      </>
    ),
    slip: (
      <>
        {clue(orders)}
        <ol className={css.sums}>
          {out.pool.map((p, d) => (
            <li key={d}>
              <span>place {d + 1}</span>
              ({orders.map((o) => fmt(cards[o][d])).join(' + ')}) ÷ {orders.length} = <b style={{ background: heat(p, maxAbs(cards)) }}>{fmt(p, 3)}</b>
            </li>
          ))}
        </ol>
      </>
    ),
    scores: (
      <ol className={css.sums}>
        {all.map((i) => (
          <li key={i}>
            <span><Face thing={things[i]} size={18} /> {name(i)}</span>
            {out.pool.map((p, d) => `${fmt(p)} × ${fmt(cards[i][d])}`).join(' + ')} = <b style={{ background: heat(out.scores[i], maxAbs([out.scores])) }}>{fmt(out.scores[i], 3)}</b>
          </li>
        ))}
      </ol>
    ),
    shares: (
      <>
        <p className={css.note}>share = e^score ÷ (e^score of every dish, added up = {out.scores.reduce((sum, v) => sum + Math.exp(v), 0).toFixed(3)})</p>
        {shares(out.shares)}
      </>
    ),
    pick: (
      <>
        {clue(orders)}
        <p className={css.verdict}>
          {out.tie ? 'Every score is the same, so the cook has no best guess.' : <>The cook guesses <Face thing={things[out.guess]} size={28} /> <b>{name(out.guess)}</b> ({pct(out.shares[out.guess])}).</>}
        </p>
        <div className={css.order}>
          {things.map((thing, i) => (
            <button key={thing.name} type="button" title={thing.name} aria-label={`Order ${thing.name}`} onClick={() => setOrders([...orders.slice(1), i])}>
              <Face thing={thing} size={30} />
            </button>
          ))}
        </div>
      </>
    ),
    book: (
      <>
        <ol className={css.book}>
          {story.book.map((i, k) => <li key={k}><Face thing={things[i]} size={26} /><span>{k + 1}</span></li>)}
        </ol>
        <p className={css.note}>{story.book.length} orders make {asked.length} questions.</p>
        <ol className={css.sums}>
          {asked.slice(0, 4).map((x, i) => <li key={i}><span>question {i + 1}</span>{list(x.orders)} → <b>{name(x.came)}</b></li>)}
          <li><span>…</span>up to question {asked.length}</li>
        </ol>
      </>
    ),
    wrong: (
      <>
        {question}
        <p className={css.verdict}>
          {name(q.came)} came next. Its share was {pct(one.shares[q.came])}. loss = −ln({one.shares[q.came].toFixed(4)}) = <b>{one.loss.toFixed(3)}</b>
        </p>
        {shares(one.shares, q.came)}
      </>
    ),
    complaint: (
      <>
        {question}
        <ol className={css.sums}>
          {all.map((i) => (
            <li key={i} data-came={i === q.came || undefined}>
              <span><Face thing={things[i]} size={18} /> {name(i)}</span>
              {one.shares[i].toFixed(3)} − {i === q.came ? 1 : 0} = <b style={{ background: heat(one.complaint[i], 1) }}>{fmt(one.complaint[i], 3)}</b>
            </li>
          ))}
        </ol>
      </>
    ),
    blame: (
      <>
        {question}
        <p className={css.note}>Tap a dish to see how its two parts are added.</p>
        <ol className={css.sums}>
          {places.map((_, d) => (
            <li key={d}>
              <span>{name(chosen)}, place {d + 1}</span>
              way 1: {fmt(one.complaint[chosen], 3)} × slip {fmt(one.pool[d])} = {fmt(one.way1[chosen][d], 3)}; way 2: {q.orders.filter((o) => o === chosen).length} × slip&apos;s blame {fmt(one.slipBlame[d], 3)} ÷ {q.orders.length} = {fmt(one.way2[chosen][d], 3)}; together <b>{fmt(one.blame[chosen][d], 3)}</b>
            </li>
          ))}
        </ol>
        <Grid things={things} rows={all} cols={places} table={one.blame} lit={chosen} onPick={setDish} />
      </>
    ),
    change: (
      <>
        <p className={css.note}>All {asked.length} questions, with the same cards. Then their average blame, then one change.</p>
        <ol className={css.sums}>
          {places.map((_, d) => (
            <li key={d}>
              <span>{name(chosen)}, place {d + 1}</span>
              {fmt(cards[chosen][d], 3)} − {story.step} × {fmt(average[chosen][d], 3)} = <b>{fmt(after[chosen][d], 3)}</b>
            </li>
          ))}
        </ol>
        <h2 className={css.head}>Average blame</h2>
        <Grid things={things} rows={all} cols={places} table={average} lit={chosen} onPick={setDish} />
      </>
    ),
    rounds: (
      <>
        <div className={css.choose}>
          <button type="button" onClick={() => train(1)}>1 round</button>
          <button type="button" onClick={() => train(10)}>10 rounds</button>
          <button type="button" onClick={() => train(100)}>100 rounds</button>
          <button type="button" onClick={() => restart(size)}>Start again</button>
        </div>
        <p className={css.verdict} aria-live="polite">
          {rounds} round{rounds === 1 ? '' : 's'}: loss <b>{now.loss.toFixed(3)}</b> (at the start {before.loss.toFixed(3)}), right <b>{now.right} of {now.total}</b> (at the start {before.right})
        </p>
        <h2 className={css.head}>The cards now</h2>
        <Grid things={things} rows={all} cols={places} table={cards} />
      </>
    ),
    again: (
      <>
        {clue(asked[0].orders)}
        <p className={css.verdict}>
          After {rounds} round{rounds === 1 ? '' : 's'} the cook guesses <Face thing={things[first.guess]} size={28} /> <b>{name(first.guess)}</b>. {name(asked[0].came)} had {pct(guess(story, start, asked[0].orders).shares[asked[0].came])} before training and has <b>{pct(first.shares[asked[0].came])}</b> now.
        </p>
        {shares(first.shares, asked[0].came)}
        <h2 className={css.head}>The same walk on the other machines</h2>
        <div className={css.choose} role="group" aria-label="Kind of machine">
          {story.kinds.map((k, i) => <button key={k.name} type="button" aria-pressed={i === kind} onClick={() => setKind(i)}>{k.name}</button>)}
        </div>
        <p className={css.note}>{story.kinds[kind].say}</p>
        <pre className={css.pre}><code>{story.kinds[kind].code}</code></pre>
        <p className={css.note}>Next: <Link href="/">see the letter machine in the lab</Link>.</p>
      </>
    ),
  }

  const code = (p: StoryPart, first: boolean) => (
    <details className={css.code} open>
      <summary>The code for this step</summary>
      <pre className={css.pre}><code>{put(p.code)}</code></pre>
      {!first && <p className={css.note}>It follows on from the code of the steps before.</p>}
      <details>
        <summary>The set-up at the top of the script</summary>
        <pre className={css.pre}><code>{put(story.setup)}</code></pre>
      </details>
    </details>
  )
  const parts: Part[] = story.parts.map((p, i) => ({
    key: p.key,
    title: p.title,
    say: put(p.say),
    body: <>{bodies[p.key]}{code(p, i === 0)}</>,
  }))

  return (
    <Walk
      shell={shell}
      machine={null}
      setup={null}
      drawer={null}
      sheet={null}
      onSheetClose={() => {}}
      parts={parts}
      flow={parts.map((p) => ({ key: p.key, title: p.title, body: () => null }))}
      head={
        <header className={css.top}>
          <Link href="/">← The lab</Link>
          <span>{story.title}</span>
          <span>{size} number{size === 1 ? '' : 's'} a card · {rounds} rounds</span>
        </header>
      }
    />
  )
}
