'use client'

// The pieces the walk-through is drawn with: tables of numbers, scores, shares and the pick.

import { ReactNode, useState } from 'react'
import { Count, Ruler, step } from './stage'
import { heat, maxAbs, num, percent, pickAt, show, spoken } from '@/lib/util'
import { useLit } from './linked'
import css from './lab.module.css'

export { step }

/** After a rebuild, a page that was left open asks for a worker file that is gone. Only a reload brings it back. */
export const Reload = () => <button type="button" className={css.btn} onClick={() => window.location.reload()}>Reload the page</button>

export type Row = {
  name: ReactNode
  /** said by screen readers before each number */
  said: string
  values: number[]
  strong?: boolean
  faded?: boolean
  /** how its numbers are written, where not the usual way */
  format?: (v: number) => string
  /** the multiplication this row's lit cell belongs to */
  term?: string
  /** this row's cells are one multiplication each, column by column, of this group */
  along?: string
  /** opens the calculation of number d */
  open?: (d: number) => void
}

/** Rows of numbers with a name on the left and a column for every place on a card. */
export function Numbers({ title, note, rows, from = 1, max, heads, pick, termCol }: {
  /** each column is one multiplication of this group */
  termCol?: string
 title?: string; note?: ReactNode; rows: Row[]; from?: number; max?: number; heads?: ReactNode[]
  /** a column to light, counted from 0 */
  pick?: number }) {
  const picked = useLit('col', rows[0]?.values.length ?? 0)
  if (!rows.length) return null
  const lit = pick ?? picked
  const top = max ?? maxAbs(rows.map((r) => r.values))
  return (
    <section className={css.block}>
      {title && <h2>{title}</h2>}
      {note && <p className={css.note}>{note}</p>}
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title ?? 'Numbers'}>
        <table className={css.sheet}>
          <thead>
            <tr>
              <th scope="col"><span className={css.srOnly}>row</span></th>
              {rows[0].values.map((_, d) => <th key={d} scope="col" data-term={termCol && `${termCol}:${d}`} data-pick={d === lit || undefined}>{heads?.[d] ?? from + d}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className={`${row.strong ? css.strong : ''} ${row.faded ? css.faded : ''}`} style={step(i)}>
                <th scope="row" data-term={row.term}>{typeof row.name === 'string' && row.name.length > 8 ? <span className={css.longName}>{row.name}</span> : row.name}</th>
                {row.values.map((v, d) => (
                  <td key={d} data-term={row.along ? `${row.along}:${d}` : termCol ? `${termCol}:${d}` : d === lit ? row.term : undefined} data-pick={d === lit || undefined} style={{ background: heat(v, top) }}>
                    <Num value={v} text={row.format?.(v)} label={`${row.said}, number ${from + d}: ${row.format?.(v) ?? num(v)}`} open={row.open && (() => row.open!(d))} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function Num({ value, label, open, text }: { value: number; label: string; open?: () => void; text?: string }) {
  return open ? (
    <button type="button" className={css.num} aria-label={`${label}. Show the calculation.`} onClick={open}>{text ?? num(value)}</button>
  ) : (
    <span className={css.num}>{text ?? num(value)}</span>
  )
}

/** Long lists lead with the biggest; the rest is one press away. */
const SHORT = 40

const byShare = (shares: number[]) => shares.map((_, i) => i).sort((a, b) => shares[b] - shares[a])

type Scored = {
  /** every letter or word the machine knows */
  tokens: string[]
  scores: number[]
  shares: number[]
  guess: number
  answer: number
}

/** Every answer card times the list: a score for every letter. */
/** Something big and only for reference: not drawn until it is asked for. */
export function OnRequest({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className={css.actions} style={{ justifyContent: 'center' }}>
        <button type="button" className={css.btn} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? `Hide ${label}` : `Show ${label}`}</button>
      </div>
      {open && children}
    </>
  )
}

export function Scores(p: Scored & { cards: number[][]; openScore: (j: number) => void; openCell: (j: number, d: number) => void; cardName: string }) {
  const [sorted, setSorted] = useState(true)
  const [all, setAll] = useState(false)
  const order = sorted ? byShare(p.shares) : p.tokens.map((_, i) => i)
  const shown = all ? order : order.slice(0, SHORT)
  const top = maxAbs(p.cards)
  return (
    <section className={css.block}>
      <h2>Every score, with the card it came from</h2>
      <button type="button" className={css.link} onClick={() => setSorted(!sorted)}>
        {sorted ? 'Biggest share first. Show in ID order' : 'In ID order. Show biggest share first'}
      </button>
      {all && (
        <button type="button" className={css.link} onClick={() => setAll(false)}>Show only {SHORT}</button>
      )}
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label="Scores and answer cards">
        <table className={`${css.sheet} ${css.withScore}`}>
          <thead>
            <tr>
              <th scope="col"><span className={css.srOnly}>letter</span></th>
              <th scope="col">score</th>
              {p.cards[0].map((_, d) => <th key={d} scope="col">{d + 1}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((j, i) => (
              <tr key={j} className={`${j === p.guess ? css.strong : ''} ${j === p.answer ? css.answerRow : ''}`} style={step(i)}>
                <th scope="row">{show(p.tokens[j])}</th>
                <td className={css.total}>
                  <Num value={p.scores[j]} label={`Score of ${spoken(p.tokens[j])}: ${num(p.scores[j])}`} open={() => p.openScore(j)} />
                </td>
                {p.cards[j].map((v, d) => (
                  <td key={d} style={{ background: heat(v, top) }}>
                    <Num value={v} label={`${p.cardName} of ${spoken(p.tokens[j])}, number ${d + 1}: ${num(v)}`} open={() => p.openCell(j, d)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {order.length > SHORT && (
        <button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `Show only ${SHORT}` : `Show all ${order.length}`}
        </button>
      )}
    </section>
  )
}

/** Scores to shares: e to the score, then divide by the total. */
export function Shares(p: Scored & { openPower: (j: number) => void; openShare: (j: number) => void; openTotal: () => void }) {
  const [all, setAll] = useState(false)
  const order = byShare(p.shares)
  const picked = useLit('row', p.tokens.length)
  const shown = all ? order : order.filter((j, i) => i < SHORT || j === picked)
  // Big scores would give numbers too large to read, so the biggest score is taken away first.
  const top = Math.max(...p.scores)
  const shifted = top > 20
  const e = p.scores.map((s) => Math.exp(shifted ? s - top : s))
  const total = e.reduce((a, b) => a + b, 0)
  return (
    <section className={css.block}>
      {shifted && <p className={css.note}>The scores are large, so the biggest score is taken away from each one first. The shares stay the same.</p>}
      {all && (
        <button type="button" className={css.link} onClick={() => setAll(false)}>Show only the top {SHORT}</button>
      )}
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label="Scores and shares">
        <table className={`${css.sheet} ${css.shares}`}>
          <thead>
            <tr>
              <th scope="col"><span className={css.srOnly}>letter</span></th>
              <th scope="col">score</th>
              <th scope="col">{shifted ? 'e^(score − biggest)' : 'e^score'}</th>
              <th scope="col">share</th>
              <th scope="col" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {shown.map((j, i) => (
              <tr key={j} className={`${j === p.guess ? css.strong : ''} ${j === p.answer ? css.answerRow : ''}`} style={step(i)}>
                <th scope="row">{show(p.tokens[j])}</th>
                <td data-pick={j === picked || undefined}><span className={css.num}>{num(p.scores[j])}</span></td>
                <td data-pick={j === picked || undefined}><Num value={e[j]} label={`e to the score of ${spoken(p.tokens[j])}: ${num(e[j])}`} open={() => p.openPower(j)} /></td>
                <td data-pick={j === picked || undefined}><Num value={p.shares[j]} text={percent(p.shares[j])} label={`Share of ${spoken(p.tokens[j])}: ${percent(p.shares[j])}`} open={() => p.openShare(j)} /></td>
                <td className={css.barCell} aria-hidden="true">
                  <span className={css.bar}><span className={css.grow} style={{ width: `${(p.shares[j] * 100).toFixed(2)}%` }} /></span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">total</th>
              <td />
              <td><Num value={total} label={`Total: ${num(total)}`} open={p.openTotal} /></td>
              <td><span className={css.num}>100%</span></td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {order.length > SHORT && (
        <button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `Show only the top ${SHORT}` : `Show all ${order.length}`}
        </button>
      )}
    </section>
  )
}

/** The winner: drawn on the ruler, chosen by hand, and checked against the right answer. */
export function Pick(p: Scored & {
  unit: string
  picked: number
  onPick: (j: number) => void
  onAdd: () => void
  onGuess: () => void
  onAnswer: (j: number) => void
  onLoss: () => void
}) {
  const loss = p.answer >= 0 ? -Math.log(Math.max(p.shares[p.answer], 1e-300)) : null
  const [drawn, setDrawn] = useState<number | null>(null)
  const current = drawn !== null && pickAt(p.shares, drawn) === p.picked ? drawn : null
  return (
    <>
      <div className={css.winner}>
        <button key={p.picked} type="button" className={css.winnerCh} onClick={p.onGuess} aria-label={`The pick is ${spoken(p.tokens[p.picked])}. Show how the guess is made.`}>
          {show(p.tokens[p.picked])}
        </button>
        <p>
          <Count value={p.shares[p.picked]} text={percent} />
          {p.picked !== p.guess && <span className={css.muted}> not the biggest share</span>}
        </p>
      </div>
      <Ruler tokens={p.tokens} shares={p.shares} picked={p.picked} drop={current ?? p.shares.slice(0, p.picked).reduce((a, b) => a + b, 0) + p.shares[p.picked] / 2} onPick={(j) => { setDrawn(null); p.onPick(j) }} />
      <p className={css.note}>
        {current === null
          ? `The line holds every share. Tap a piece to force that ${p.unit}, or draw a number: a wide piece wins more often.`
          : `Number drawn: ${current.toFixed(3)}. The marker dropped there.`}
      </p>
      <div className={css.actions}>
        <button type="button" className={css.btn} onClick={() => { const r = Math.random(); setDrawn(r); p.onPick(pickAt(p.shares, r)) }}>Draw again</button>
        <button type="button" className={css.btn} onClick={() => { setDrawn(null); p.onPick(p.guess) }} disabled={p.picked === p.guess && current === null}>Take the biggest</button>
        <button type="button" className={css.primary} onClick={p.onAdd}>Add it and read again</button>
      </div>
      <section className={css.block}>
        <h2>What should have come next?</h2>
        <p className={css.note}>Pick the right {p.unit}, and see how wrong the machine was.</p>
        <div className={css.chips}>
          {p.tokens.map((t, j) => (
            <button key={j} type="button" className={css.pick} aria-pressed={p.answer === j} aria-label={spoken(t)} onClick={() => p.onAnswer(p.answer === j ? -1 : j)}>
              {show(t)}
            </button>
          ))}
        </div>
        {loss !== null && (
          <p className={css.lossLine} aria-live="polite">
            The right {p.unit} got a share of <b>{percent(p.shares[p.answer])}</b>. The loss (cross-entropy) is −ln(share of the right {p.unit}): <b>{num(loss, 3)}</b>.{' '}
            <button type="button" className={css.link} onClick={p.onLoss}>Show the calculation</button>
          </p>
        )}
      </section>
    </>
  )
}
