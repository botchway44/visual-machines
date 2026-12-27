'use client'

import { ReactNode, useState } from 'react'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { show as mark, spoken } from '@/lib/util'
import { Choose, places } from './train-bits'
import { useMore } from './more'
import css from './lab.module.css'

/** a long alphabet shows its first letters, the rest on request */
const ROWS = 6

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
/** a negative number in a multiplication wears brackets */
const br = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v))

type Cell = { sum?: ReactNode; value: number }

/** Every letter against every question, with the multiplication written inside its box, then added and divided. */
function Grid({ show, g, set, way, col, title, lead, given, cell }: {
  show: CardShow; g: number; set: CardSetName; way: 1 | 2; col: number; title: string; lead: ReactNode
  /** the number each question brings to the whole column */
  given?: { name: string; value: (k: number) => number }
  cell: (j: number, k: number) => Cell
}) {
  const [over, setOver] = useState<number>()
  const many = show.total
  const [asked, moreQuestions] = useMore(many, 4, 4, 'questions', 1)
  const [shownRows, moreRows] = useMore(show.letters.length, ROWS, ROWS, 'letters')
  const listed = upTo(asked).map((k) => (g + k) % many)
  const others = upTo(many).map((k) => (g + k) % many).slice(listed.length)
  const rows = upTo(shownRows)
  const part = (j: number, k: number) => show.parts(k, set, j, col)[way === 1 ? 'way1' : 'way2']
  return (
    <>
      <p className={css.plainLead}>{lead}</p>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <table className={css.avgGrid}>
          <thead>
            <tr>
              <th scope="col">letter</th>
              {listed.map((k) => <th key={k} scope="col" data-over={over === k || undefined}>question {k + 1}<small>{show.titleOf(k)}</small></th>)}
              {others.length > 0 && <th scope="col">other {others.length}<small>added</small></th>}
              <th scope="col" className={css.avgResult}>all {many} added<small>÷ {many} = average</small></th>
            </tr>
            {given && <tr className={css.avgGiven}>
              <th scope="row">{given.name}</th>
              {listed.map((k) => <td key={k} data-over={over === k || undefined}>{fmt(given.value(k))}</td>)}
              {others.length > 0 && <td data-empty />}
              <td data-empty />
            </tr>}
          </thead>
          <tbody>
            {rows.map((j) => {
              const total = upTo(many).reduce((s, k) => s + part(j, k), 0)
              return (
                <tr key={j}>
                  <th scope="row" aria-label={spoken(show.letters[j])}>{mark(show.letters[j])}</th>
                  {listed.map((k) => {
                    const c = cell(j, k)
                    return (
                      <td key={k} data-none={!c.sum || undefined} data-over={over === k || undefined} onMouseEnter={() => setOver(k)} onMouseLeave={() => setOver(undefined)}>
                        {c.sum ? <><span>{c.sum}</span><b>= {fmt(c.value)}</b></> : <span>not in clue</span>}
                      </td>
                    )
                  })}
                  {others.length > 0 && <td><b>{fmt(others.reduce((s, k) => s + part(j, k), 0))}</b></td>}
                  <td className={css.avgResult}><span>{br(total)} ÷ {many}</span><b>= {fmt(total / many)}</b></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {moreQuestions}
      {moreRows}
    </>
  )
}

/** What comes out of this screen: one average blame for every number on every card, shaped like the cards. The
 *  column worked out below is lit; pressing a heading works out another. */
function Out({ show, set, col, pick }: { show: CardShow; set: CardSetName; col: number; pick: (d: number) => void }) {
  const width = show.table(show.before, set)[0].length
  const [shownRows, moreRows] = useMore(show.letters.length, ROWS, ROWS, 'letters')
  const [shownCols, moreCols] = useMore(width, 4, 4, 'numbers on a card', 1)
  const cols = [...upTo(shownCols), ...(col >= shownCols ? [col] : [])]
  const title = `Result: the average blame of every ${show.setName(set)}`
  return (
    <>
      <p className={css.plainLead}><b>{title}</b>. It has the same shape as the {show.setName(set)}s: one row for each letter, one box for each number on its card.</p>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <table className={css.avgGrid}>
          <thead><tr><th scope="col">letter</th>{cols.map((d) => <th key={d} scope="col"><button type="button" className={css.link} aria-pressed={d === col} onClick={() => pick(d)}>number {d + 1}</button></th>)}</tr></thead>
          <tbody>
            {upTo(shownRows).map((j) => (
              <tr key={j}>
                <th scope="row" aria-label={spoken(show.letters[j])}>{mark(show.letters[j])}</th>
                {cols.map((d) => <td key={d} data-over={d === col || undefined}><b>{fmt(show.weightBlame(set, j, d))}</b></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {moreRows}
      {moreCols}
      <p className={css.plainLead}>How the lit column, <b>number {col + 1}</b>, is worked out:</p>
    </>
  )
}

/** The average blame as grids, one way to a screen: Way 1 for the answer cards, Way 2 for the clue cards. One card
 *  does both jobs, so the second screen ends by adding the two. */
export function AverageGrids({ show, g, start, way }: { show: CardShow; g: number; start: number; way: 1 | 2 }) {
  const width = (set: CardSetName) => show.table(show.before, set)[0].length
  const one = show.one
  const answerSet: CardSetName = one ? 'clue' : 'answer'
  const [picked, setPicked] = useState({ one: start, two: start })
  const col1 = Math.min(picked.one, width(answerSet) - 1)
  const col2 = one ? col1 : Math.min(picked.two, width('clue') - 1)
  const pick1 = (d: number) => setPicked(one ? { one: d, two: d } : { ...picked, one: d })
  const pick2 = (d: number) => setPicked({ ...picked, two: d })

  const way1 = (j: number, k: number): Cell => {
    const q = show.question(k)
    return { sum: <>{br(q.blame[j])} × {br(q.pool[col1])}</>, value: q.blame[j] * q.pool[col1] }
  }
  const way2 = (j: number, k: number): Cell => {
    const q = show.question(k)
    const at = q.ids.flatMap((id, p) => (id === j ? [p] : []))
    const value = show.parts(k, 'clue', j, col2).way2
    if (!at.length) return { value: 0 }
    // joined cards: each place in the clue has its own pool blame, and nothing is divided
    if (show.join) return { sum: at.map((p) => `place ${p + 1}: ${fmt(q.poolBlame[p * show.size + col2])}`).join(' + '), value }
    return { sum: <>{br(q.poolBlame[col2])} ÷ {q.ids.length}{at.length > 1 && <> × {at.length}</>}</>, value }
  }
  return (
    <>
      {one && way === 2 && <section className={css.block}><Out show={show} set="clue" col={col1} pick={pick1} /></section>}
      {way === 1 && <section className={css.block}>
        <h2>Way 1: the {one ? 'card' : 'answer card'} as an answer</h2>
        {!one && <Out show={show} set={answerSet} col={col1} pick={pick1} />}
        {one && <Choose label="number" items={places(width(answerSet))} value={col1} onChange={pick1} />}
        <Grid show={show} g={g} set={answerSet} way={1} col={col1} title={`Way 1, number ${col1 + 1}`}
          lead={<>In each box: the <b>blame of the letter</b> × the question&apos;s <b>pool number {col1 + 1}</b>.</>}
          given={{ name: `pool number ${col1 + 1}`, value: (k) => show.question(k).pool[col1] }} cell={way1} />
      </section>}
      {way === 2 && <section className={css.block}>
        <h2>Way 2: the {one ? 'card' : 'clue card'} as a clue</h2>
        {!one && <Out show={show} set="clue" col={col2} pick={pick2} />}
        <Grid show={show} g={g} set="clue" way={2} col={col2} title={`Way 2, number ${col2 + 1}`}
          lead={show.join
            ? <>Only letters in the clue get blame. The cards sit side by side here, so each place in the clue has its own <b>pool blame</b>, and the letter takes the one of its place.</>
            : <>Only letters in the clue get blame: the question&apos;s <b>pool blame {col2 + 1}</b> ÷ the letters in the clue, once for each time the letter is there.</>}
          given={show.join ? undefined : { name: `pool blame ${col2 + 1}`, value: (k) => show.question(k).poolBlame[col2] }} cell={way2} />
      </section>}
      {one && way === 2 && <Both show={show} col={col1} />}
    </>
  )
}

/** one card does both jobs, so each of its numbers gets the blame of both ways */
function Both({ show, col }: { show: CardShow; col: number }) {
  const many = show.total
  const [shownRows, moreRows] = useMore(show.letters.length, ROWS, ROWS, 'letters')
  return (
    <section className={css.block}>
      <h2>Way 1 + Way 2: the card&apos;s average blame</h2>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={`Average blame, number ${col + 1}`}>
        <table className={css.avgGrid}>
          <thead><tr><th scope="col">letter</th><th scope="col">Way 1 added</th><th scope="col">Way 2 added</th><th scope="col" className={css.avgResult}>(Way 1 + Way 2) ÷ {many}</th></tr></thead>
          <tbody>
            {show.letters.slice(0, shownRows).map((letter, j) => {
              let one = 0, two = 0
              for (let k = 0; k < many; k++) { const p = show.parts(k, 'clue', j, col); one += p.way1; two += p.way2 }
              return (
                <tr key={j}>
                  <th scope="row" aria-label={spoken(letter)}>{mark(letter)}</th>
                  <td><b>{fmt(one)}</b></td>
                  <td><b>{fmt(two)}</b></td>
                  <td className={css.avgResult}><span>({fmt(one)} + {br(two)}) ÷ {many}</span><b>= {fmt(show.weightBlame('clue', j, col))}</b></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {moreRows}
    </section>
  )
}

/** the numbers of a long card written out before the rest are asked for */
const COLS = 2

/** Every card of one set, as three grids of the same shape: old numbers − step × average blame = new numbers. A
 *  place pointed at lights up in all three. */
export function ChangeGrid({ show, set }: { show: CardShow; set: CardSetName }) {
  const [over, setOver] = useState<string>()
  const old = show.table(show.before, set)
  const after = show.table(show.after, set)
  const width = old[0].length
  const step = show.before.step
  const [shownRows, moreRows] = useMore(show.letters.length, ROWS, ROWS, 'letters')
  const [shownCols, moreCols] = useMore(width, COLS, 4, 'numbers on a card', 1)
  const rows = upTo(shownRows)
  const cols = upTo(shownCols)
  const title = `Every ${show.setName(set)}, before and after this change`
  const grid = (name: string, cell: (j: number, d: number) => ReactNode, result?: boolean) => (
    <table className={css.avgGrid}>
      <caption>{name}</caption>
      <thead><tr><th scope="col" aria-label="letter" />{cols.map((d) => <th key={d} scope="col">{d + 1}</th>)}</tr></thead>
      <tbody>
        {rows.map((j) => (
          <tr key={j}>
            <th scope="row" aria-label={spoken(show.letters[j])}>{mark(show.letters[j])}</th>
            {cols.map((d) => (
              <td key={d} className={result ? css.gridResult : undefined} data-over={over === `${j}:${d}` || undefined} onMouseEnter={() => setOver(`${j}:${d}`)} onMouseLeave={() => setOver(undefined)}>{cell(j, d)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <section className={css.block}>
      <h2>{title}</h2>
      <p className={css.plainLead}><b>Old numbers</b> − <b>step size</b> ({step}) × <b>average blame</b> = <b>new numbers</b>. The three grids have the same shape: take the box in one place, and do the sum with the box in the same place of the next. ↑ it went up, ↓ it went down.</p>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <div className={css.gridSum}>
          {grid('old numbers', (j, d) => <b>{fmt(old[j][d])}</b>)}
          <i>−</i>
          {grid(`${step} × average blame`, (j, d) => <><span>{step} × {br(show.weightBlame(set, j, d))}</span><b>{fmt(step * show.weightBlame(set, j, d))}</b></>)}
          <i>=</i>
          {grid('new numbers', (j, d) => <b>{fmt(after[j][d])} {after[j][d] > old[j][d] ? '↑' : after[j][d] < old[j][d] ? '↓' : ''}</b>, true)}
        </div>
      </div>
      {moreRows}
      {moreCols}
    </section>
  )
}
