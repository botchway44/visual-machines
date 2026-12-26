'use client'

// The pieces the training walk-through is drawn with: a sum written out one term at a time, a row of choices,
// and a few small tables.

import { ReactNode, useContext, useEffect, useState } from 'react'
import { br, Calc, fmt } from '@/lib/train-show'
import { SpeedContext } from './stage'
import css from './lab.module.css'

/** how many terms are written out before the rest are added in one line */
const SHORT = 6

/** One calculation: its terms appear one after another and the total grows, up to the result. */
export function CalcView({ calc, quiet }: { calc: Calc; quiet?: boolean }) {
  const [speed] = useContext(SpeedContext)
  const [all, setAll] = useState(false)
  const terms = calc.terms ?? []
  const listed = all || terms.length <= SHORT + 2 ? terms : terms.slice(0, SHORT)
  const rest = terms.slice(listed.length)
  const lines = listed.length + (rest.length ? 1 : 0)
  const [shown, setShown] = useState(0)
  const id = `${calc.title} ${calc.result}`
  useEffect(() => {
    if (quiet || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(999)
    setShown(0)
    let n = 0
    const t = setInterval(() => {
      n++
      setShown(n)
      if (n > lines) clearInterval(t)
    }, Math.min(320, 2200 / (lines + 1)) / speed)
    return () => clearInterval(t)
  }, [id, speed, quiet])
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
            <li key={i} data-in={i < shown}>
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
        {calc.terms && terms.length > 0 && (calc.divide ? <span>total {fmt(running)}{done && <> ÷ {Number.isInteger(calc.divide) ? calc.divide : fmt(calc.divide)}</>}</span> : <span>total</span>)}
        <output>= {done || !calc.terms || !terms.length ? fmt(calc.result) : fmt(running / (calc.divide ?? 1))}</output>
      </p>
    </figure>
  )
}

/** A row of buttons to choose which one is written out in full. */
export function Choose({ label, items, value, onChange }: { label: string; items: ReactNode[]; value: number; onChange: (i: number) => void }) {
  return (
    <div className={css.choose} role="group" aria-label={label}>
      <span>{label}</span>
      <div data-scroll="" tabIndex={0}>
        {items.map((item, i) => (
          <button key={i} type="button" aria-pressed={i === value} onClick={() => onChange(i)}>{item}</button>
        ))}
      </div>
    </div>
  )
}

export const places = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

/** a table with a name on the left of every row */
export function Small({ label, head, rows }: { label: string; head: ReactNode[]; rows: { name: ReactNode; cells: ReactNode[]; strong?: boolean }[] }) {
  return (
    <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={label}>
      <table className={css.sheet}>
        <thead>
          <tr>{head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.strong ? css.strong : ''} style={{ ['--i' as string]: Math.min(i, 24) }}>
              <th scope="row">{r.name}</th>
              {r.cells.map((c, d) => <td key={d} className={css.smallCell}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
