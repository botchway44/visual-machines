'use client'

// The pieces the training walk-through is drawn with: a sum written out one term at a time, a row of choices,
// and a few small tables.

import { ReactNode, useContext, useEffect, useId, useRef, useState } from 'react'
import { br, Calc, fmt } from '@/lib/train-show'
import { maxAbs } from '@/lib/util'
import { Numbers } from './parts'
import { PlayContext, SpeedContext } from './stage'
import { useLight, useLit } from './linked'
import css from './lab.module.css'

/** how many terms are written out before the rest are added in one line */
const SHORT = 6

/** One calculation: its terms appear one after another and the total grows, up to the result. */
export function CalcView({ calc, quiet }: { calc: Calc; quiet?: boolean }) {
  const [speed] = useContext(SpeedContext)
  const { mode } = useContext(PlayContext)
  const [all, setAll] = useState(false)
  // each line of the sum is one term: pointing at it, or clicking it, sets it apart from the others
  const group = useId()
  const terms = calc.terms ?? []
  const listed = all || terms.length <= SHORT + 2 ? terms : terms.slice(0, SHORT)
  const rest = terms.slice(listed.length)
  const lines = listed.length + (rest.length ? 1 : 0)
  const id = `${calc.title} ${calc.result}`
  // how far this very sum has come; a new sum starts at nothing, with no moment of the old one's end
  const [step, setStep] = useState({ id: '', n: 0 })
  const shown = quiet ? 999 : step.id === id ? step.n : 0
  // a pause holds the sum that was being written; one that is chosen during the pause is written out as usual
  const held = mode === 'paused' && shown > 0
  useEffect(() => {
    if (quiet || held) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setStep({ id, n: 999 })
    let n = shown
    const t: ReturnType<typeof setInterval> = setInterval(() => {
      if (n > lines) return clearInterval(t)
      n++
      setStep({ id, n })
    }, Math.min(450, 2200 / (lines + 1)) / speed)
    return () => clearInterval(t)
  }, [id, speed, quiet, mode])
  const product = (t: { a: number; b?: number }) => t.a * (t.b ?? 1)
  const running = terms.slice(0, shown >= lines ? terms.length : shown).reduce((s, t) => s + product(t), 0)
  const done = shown > lines
  return (
    <figure className={css.calc}>
      <figcaption>{calc.title}</figcaption>
      {calc.line !== undefined && <p className={css.calcLine}>{calc.line}</p>}
      {lines > 0 && (
        <ul>
          {listed.map((t, i) => (
            <li key={i} data-in={i < shown} data-term={`${group}:${i}`}>
              <span>{t.name}</span>
              <b>{t.b === undefined ? fmt(t.a) : <>{br(t.a)} × {br(t.b)} = {fmt(product(t))}</>}</b>
            </li>
          ))}
          {rest.length > 0 && (
            <li data-in={shown >= lines}>
              <button type="button" className={css.link} onClick={() => setAll(true)}>the other {rest.length} terms, added up (show them)</button>
              <b>{fmt(rest.reduce((s, t) => s + product(t), 0))}</b>
            </li>
          )}
        </ul>
      )}
      <p className={css.calcTotal}>
        {calc.terms && terms.length > 0 && (calc.divide ? <span>total {fmt(running)}{done && <> ÷ {Number.isInteger(calc.divide) ? calc.divide : fmt(calc.divide)} {calc.after}</>}</span> : <span>total</span>)}
        {/* a total that is still to be divided is not the answer yet */}
        <output>= {done || !terms.length ? fmt(calc.result) : calc.divide ? '…' : fmt(running)}</output>
      </p>
    </figure>
  )
}

/** how many places of a long card are shown before the rest are asked for */
const PLACES = 6

/** One number times a whole row: the row, that number under every place of it, and the results under that. */
export function Times({ name, values, by, byName, result, said, open, wide, format }: { name: string; values: number[]; by: number; byName: ReactNode; result: ReactNode; said: string; open?: (d: number) => void
  /** every place or only the first few, where one button rules several of these */
  wide?: boolean
  format?: (v: number) => string }) {
  const [own, setAll] = useState(false)
  const all = wide ?? own
  const shown = all || values.length <= PLACES + 2 ? values.length : PLACES
  const row = values.slice(0, shown)
  const results = row.map((v) => v * by)
  return (
    <>
      <Numbers termCol={`times-${said}`} max={maxAbs([values, values.map((v) => v * by)])} rows={[
        { name, said: name, values: row, format },
        { name: <>× {byName}</>, said: 'times', values: row.map(() => by), format: format ? String : fmt },
        { name: <>= {result}</>, said, values: results, strong: true, open, format },
      ]} />
      {wide === undefined && values.length > PLACES + 2 && <p className={css.note}><button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show the first ${PLACES}` : `Show all ${values.length}`}</button></p>}
    </>
  )
}

/** A row of buttons to choose which one is written out in full. */
export function Choose({ label, items, value, onChange }: { label: string; items: ReactNode[]; value: number; onChange: (i: number) => void }) {
  const row = useRef<HTMLDivElement>(null)
  // places are numbers, so they light a column; letters light a row
  useLight(typeof items[0] === 'number' ? 'col' : 'row', label === 'which sum' || label === 'cards' ? 0 : items.length, value)
  // the chosen one stays in sight; only sideways, so that the page does not move
  useEffect(() => {
    const box = row.current!
    const on = box.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!on || box.scrollWidth <= box.clientWidth) return
    const a = on.getBoundingClientRect(), b = box.getBoundingClientRect()
    if (a.left < b.left || a.right > b.right) box.scrollLeft += a.left - b.left - b.width / 2 + a.width / 2
  }, [value])
  return (
    <div className={css.choose} role="group" aria-label={label}>
      <span>{label}</span>
      <div ref={row} data-scroll="" tabIndex={0}>
        {items.map((item, i) => (
          <button key={i} type="button" aria-pressed={i === value} onClick={() => onChange(i)}>{item}</button>
        ))}
      </div>
    </div>
  )
}

/** how long play stays on one sum, in milliseconds at ×1: the sum is written out, then it can be read */
export const TURN = 3600

/** While Play is on, go from one sum to the next: go(0), go(1) … up to `count` of them. After a pause, or at
 *  another speed, it goes on from the sum it had come to. */
function useTour(count: number, go: (k: number) => void) {
  const { mode, clock, brief } = useContext(PlayContext)
  const [speed] = useContext(SpeedContext)
  const to = useRef(go)
  to.current = go
  useEffect(() => {
    if (mode !== 'on' || count < 1) return
    if (clock.ms === 0) to.current(0)
    if (brief) return
    const timers: ReturnType<typeof setTimeout>[] = []
    for (let k = 1; k < count; k++)
      if (k * TURN > clock.ms) timers.push(setTimeout(() => to.current(k), (k * TURN - clock.ms) / speed))
    return () => timers.forEach(clearTimeout)
  }, [mode, count, speed, brief, clock.key])
}

/** Choose a number, and see it written out. Play goes through the first `tour` of them. */
export function Each({ label = 'number', items, start = 0, tour = 0, children }: { label?: string; items: ReactNode[]; start?: number; tour?: number; children: (i: number) => ReactNode }) {
  const [chosen, setChosen] = useState(start)
  const from = useRef(start)
  const i = Math.min(chosen, items.length - 1)
  useTour(Math.min(tour, items.length), (k) => {
    if (k === 0) from.current = i
    else setChosen((from.current + k) % items.length)
  })
  return (
    <>
      {items.length > 1 && <Choose label={label} items={items} value={i} onChange={setChosen} />}
      {children(i)}
    </>
  )
}

export type Kind = { name: string; n: number; of?: string; items?: ReactNode[]; calc: (i: number) => Calc }

/** what play shows of several kinds of sum: every kind, and two numbers of each when there are few kinds */
const planOf = (kinds: Kind[]) => kinds.flatMap((k, a) => Array.from({ length: Math.min(kinds.length > 3 ? 1 : 2, k.n) }, (_, d) => ({ a, d })))
export const kindsWait = (kinds: Kind[]) => planOf(kinds).length * TURN

/** several kinds of sum in one place; one is on the screen at a time */
export function Kinds({ label = 'which sum', kinds, tour = true }: { label?: string; kinds: Kind[]; tour?: boolean }) {
  const [at, setAt] = useState({ a: 0, d: 0 })
  const plan = planOf(kinds)
  useTour(tour ? plan.length : 0, (k) => setAt(plan[k]))
  const kind = kinds[Math.min(at.a, kinds.length - 1)]
  const d = Math.min(at.d, kind.n - 1)
  return (
    <>
      <Choose label={label} items={kinds.map((k) => k.name)} value={kinds.indexOf(kind)} onChange={(a) => setAt({ a, d: 0 })} />
      {kind.n > 1 && <Choose label={kind.of ?? 'number'} items={kind.items ?? places(kind.n)} value={d} onChange={(to) => setAt({ a: kinds.indexOf(kind), d: to })} />}
      <CalcView calc={kind.calc(d)} />
    </>
  )
}

export const places = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

/** a table with a name on the left of every row */
export function Small({ label, head, rows }: { label: string; head: ReactNode[]; rows: { name: ReactNode; cells: ReactNode[]; strong?: boolean }[] }) {
  const [all, setAll] = useState(false)
  // a long table: its first rows and the lit ones, the others on request
  const long = rows.length > 10
  const pick = useLit('row', rows.length)
  const shown = long && !all ? rows.filter((r, i) => i < 6 || r.strong || i === pick) : rows
  return (
    <>
    <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={label}>
      <table className={`${css.sheet} ${css.smallSheet}`}>
        <thead>
          <tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i} className={r.strong ? css.strong : ''} style={{ ['--i' as string]: Math.min(i, 24) }}>
              <th scope="row">{r.name}</th>
              {r.cells.map((c, d) => <td key={d} className={css.smallCell} data-pick={rows.indexOf(r) === pick || undefined}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {long && <p className={css.note}><button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button></p>}
    </>
  )
}
