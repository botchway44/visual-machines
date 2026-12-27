'use client'

import { useState } from 'react'
import css from './lab.module.css'

/** A long grid or list opens a few at a time: never everything at once, however long it is. Returns how many to
 *  show now, and the buttons that ask for more. A list only just longer than the start is shown whole. */
export function useMore(total: number, start: number, step: number, what: string, slack = 2, withAll = false) {
  const [steps, setSteps] = useState(0)
  const whole = total <= start + slack
  const n = whole ? total : Math.min(total, start + steps * step)
  const control = whole ? null : (
    <p className={css.note}>
      Showing {n} of {total} {what}.{' '}
      {n < total && <button type="button" className={css.link} onClick={() => setSteps(steps + 1)}>Show {Math.min(step, total - n)} more</button>}
      {withAll && n < total && <>{' · '}<button type="button" className={css.link} onClick={() => setSteps(Math.ceil((total - start) / step))}>Show all</button></>}
      {n < total && steps > 0 && ' · '}
      {steps > 0 && <button type="button" className={css.link} onClick={() => setSteps(0)}>Show fewer</button>}
    </p>
  )
  return [n, control] as const
}

/** How many rows or columns of a grid are on the screen: the start, until the reader asks for another number. */
export function useShown(total: number, start: number, slack = 2) {
  const [asked, set] = useState<number>()
  const n = Math.min(total, asked ?? (total <= start + slack ? total : start))
  return { n, total, set }
}
type Shown = ReturnType<typeof useShown>

function Count({ label, of }: { label: string; of: Shown }) {
  // what is being typed, which may be nothing for a moment
  const [typed, setTyped] = useState<string>()
  return (
    <label>
      <span>{label}</span>
      <input type="number" min={1} max={of.total} value={typed ?? of.n} onBlur={() => setTyped(undefined)} onChange={(e) => {
        setTyped(e.target.value)
        const v = Math.round(Number(e.target.value))
        if (v >= 1) of.set(Math.min(of.total, v))
      }} />
      <span>of {of.total}</span>
      <button type="button" className={css.link} disabled={of.n === of.total} onClick={() => { setTyped(undefined); of.set(of.total) }}>all</button>
    </label>
  )
}

/** The funnel beside a grid: which question, how many rows, how many columns. */
export function GridFilter({ rows, rowName, cols, colName, question }: {
  rows: Shown
  rowName: string
  cols?: Shown
  colName?: string
  /** 0 is every question added, then one by one */
  question?: { value: number; total: number; set: (v: number) => void }
}) {
  const [open, setOpen] = useState(false)
  const said = [
    question && question.total > 1 && (question.value ? `question ${question.value} alone` : `all ${question.total} questions`),
    `${rows.n} of ${rows.total} ${rowName}`,
    cols && !(question && colName === 'questions' && (question.value || cols.n === cols.total)) && `${cols.n} of ${cols.total} ${colName}${question && colName === 'questions' ? ' shown' : ''}`,
  ].filter(Boolean).join(' · ')
  return (
    <div className={css.filter}>
      <button type="button" aria-expanded={open} aria-label={`Filter the grid. Showing ${said}`} onClick={() => setOpen(!open)}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M2 3h12l-4.5 5.5V13l-3-1.5v-3z" /></svg>
        <span>{said}</span>
      </button>
      {open && (
        <div>
          {question && question.total > 1 && (
            <label>
              <span>question</span>
              <select value={question.value} onChange={(e) => question.set(Number(e.target.value))}>
                <option value={0}>all {question.total} added</option>
                {Array.from({ length: question.total }, (_, k) => <option key={k} value={k + 1}>question {k + 1}</option>)}
              </select>
            </label>
          )}
          <Count label={rowName} of={rows} />
          {cols && !(question?.value && colName === 'questions') && <Count label={colName!} of={cols} />}
        </div>
      )}
    </div>
  )
}
