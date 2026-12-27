'use client'

import { ReactNode, useState } from 'react'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { show as mark, spoken } from '@/lib/util'
import { Given } from './given'
import { Choose, places } from './train-bits'
import { GridFilter, useShown } from './more'
import css from './lab.module.css'

/** a long alphabet shows its first letters, the rest on request */
const ROWS = 6

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
/** a negative number in a multiplication wears brackets */
const br = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v))

type Cell = { sum?: ReactNode; value: number }

/** Every letter against every question, with the multiplication written inside its box, then added and divided. */
function Grid({ show, g, set, way, col, title, explain, given, cell, only, pickOnly }: {
  /** the sum of one box, with its values named */
  explain: (j: number, k: number) => ReactNode
  /** one question looked at by itself */
  only?: number
  pickOnly: (v: number) => void
  show: CardShow; g: number; set: CardSetName; way: 1 | 2; col: number; title: string
  /** the number each question brings to the whole column */
  given?: { name: string; value: (k: number) => number }
  cell: (j: number, k: number) => Cell
}) {
  const [over, setOver] = useState<number>()
  const many = show.total
  const across = useShown(many, 4, 1)
  const down = useShown(show.letters.length, ROWS)
  const listed = only === undefined ? upTo(across.n).map((k) => (g + k) % many) : [only]
  const others = only === undefined ? upTo(many).map((k) => (g + k) % many).slice(listed.length) : []
  const rows = upTo(down.n)
  // the box whose sum is written out above: the one last pointed at. k below zero is the column of averages
  const [at, setAt] = useState<{ j: number; k: number }>()
  const spot = { j: at?.j ?? 0, k: at && (at.k < 0 || listed.includes(at.k)) ? at.k : listed[0] }
  const part = (j: number, k: number) => show.parts(k, set, j, col)[way === 1 ? 'way1' : 'way2']
  return (
    <>
      {spot.k >= 0 ? explain(spot.j, spot.k) : (() => {
        const total = only === undefined ? upTo(many).reduce((s, k) => s + part(spot.j, k), 0) : part(spot.j, only)
        return <Given name={only === undefined ? <>average blame of {mark(show.letters[spot.j])}, number {col + 1}</> : <>this question&apos;s part of the average</>} sum={['A', '÷', 'B']} result={total / many} values={[
          ['A', only === undefined ? `the blames of all ${many} questions, added` : `the blame from question ${only + 1}`, total],
          ['B', 'questions', many],
        ]} />
      })()}
      <GridFilter rows={down} rowName="letters" cols={across} colName="questions" question={{ value: only === undefined ? 0 : only + 1, total: many, set: pickOnly }} />
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <table className={css.avgGrid}>
          <thead>
            <tr>
              <th scope="col">letter</th>
              {listed.map((k) => <th key={k} scope="col" data-over={over === k || undefined}>question {k + 1}<small>{show.titleOf(k)}</small></th>)}
              {others.length > 0 && <th scope="col">other {others.length}<small>added</small></th>}
              <th scope="col" className={css.avgResult}>{only === undefined ? <>all {many} added<small>÷ {many} = average</small></> : <>÷ {many}<small>its part of the average</small></>}</th>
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
              const total = only === undefined ? upTo(many).reduce((s, k) => s + part(j, k), 0) : part(j, only)
              return (
                <tr key={j}>
                  <th scope="row" aria-label={spoken(show.letters[j])}>{mark(show.letters[j])}</th>
                  {listed.map((k) => {
                    const c = cell(j, k)
                    return (
                      <td key={k} data-none={!c.sum || undefined} data-over={over === k || undefined} onMouseEnter={() => { setOver(k); setAt({ j, k }) }} onClick={() => setAt({ j, k })} onMouseLeave={() => setOver(undefined)}>
                        {c.sum ? <><span>{c.sum}</span><b>= {fmt(c.value)}</b></> : <span>not in clue</span>}
                      </td>
                    )
                  })}
                  {others.length > 0 && <td><b>{fmt(others.reduce((s, k) => s + part(j, k), 0))}</b></td>}
                  <td className={css.avgResult} onMouseEnter={() => setAt({ j, k: -1 })} onClick={() => setAt({ j, k: -1 })}><span>{br(total)} ÷ {many}</span><b>= {fmt(total / many)}</b></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** What comes out of this screen: one average blame for every number on every card, shaped like the cards. The
 *  column worked out below is lit; pressing a heading works out another. */
function Out({ show, set, col, pick, only, way, pickOnly }: { show: CardShow; set: CardSetName; col: number; pick: (d: number) => void; only?: number; way?: 1 | 2; pickOnly: (v: number) => void }) {
  // one question by itself: what it alone puts on each number
  const value = (j: number, d: number) => {
    if (only === undefined) return show.weightBlame(set, j, d)
    const { way1, way2 } = show.parts(only, set, j, d)
    return way === 1 && !show.one ? way1 : way === 2 && !show.one ? way2 : way1 + way2
  }
  const width = show.table(show.before, set)[0].length
  const down = useShown(show.letters.length, ROWS)
  const across = useShown(width, 4, 1)
  const cols = [...upTo(across.n), ...(col >= across.n ? [col] : [])]
  const title = only === undefined ? `Result: the average blame of every ${show.setName(set)}` : `Question ${only + 1} alone, ${show.titleOf(only)}: its blame for every ${show.setName(set)}`
  return (
    <>
      <p className={css.plainLead}><b>{title}</b></p>
      <GridFilter rows={down} rowName="letters" cols={across} colName="numbers" question={{ value: only === undefined ? 0 : only + 1, total: show.total, set: pickOnly }} />
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <table className={css.avgGrid}>
          <thead><tr><th scope="col">letter</th>{cols.map((d) => <th key={d} scope="col"><button type="button" className={css.link} aria-pressed={d === col} onClick={() => pick(d)}>number {d + 1}</button></th>)}</tr></thead>
          <tbody>
            {upTo(down.n).map((j) => (
              <tr key={j}>
                <th scope="row" aria-label={spoken(show.letters[j])}>{mark(show.letters[j])}</th>
                {cols.map((d) => <td key={d} data-over={d === col || undefined}><b>{fmt(value(j, d))}</b></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={css.plainLead}>The lit column, <b>number {col + 1}</b>, worked out:</p>
    </>
  )
}

/** The average blame as grids, one way to a screen: Way 1 for the answer cards, Way 2 for the clue cards. One card
 *  does both jobs, so the second screen ends by adding the two. */
export function AverageGrids({ show, g, start, way, children }: { show: CardShow; g: number; start: number; way: 1 | 2
  /** what belongs under the grids of all the questions, and not under one alone */
  children?: ReactNode }) {
  const [chosen, setChosen] = useState(0) // 0 is all the questions, then one by one
  const only = chosen ? chosen - 1 : undefined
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
  const who = (j: number) => mark(show.letters[j])
  const explain1 = (j: number, k: number) => {
    const q = show.question(k)
    return <Given name={<>blame from question {k + 1} for number {col1 + 1} of {who(j)}</>} sum={['A', '×', 'B']} result={q.blame[j] * q.pool[col1]} values={[
      ['A', <>blame of {who(j)} in question {k + 1}</>, q.blame[j]],
      ['B', `pool number ${col1 + 1} of question ${k + 1}`, q.pool[col1]],
    ]} />
  }
  const explain2 = (j: number, k: number) => {
    const q = show.question(k)
    const at = q.ids.flatMap((id, p) => (id === j ? [p] : []))
    const result = show.parts(k, 'clue', j, col2).way2
    const name = <>blame from question {k + 1} for number {col2 + 1} of {who(j)}</>
    if (!at.length) return <Given name={name} sum={['A']} result={0} values={[['A', <>{who(j)} is not in the clue {show.titleOf(k)}</>, 0]]} />
    if (show.join) return <Given name={name} sum={at.flatMap((_, i) => (i ? ['+', 'ABCDEFGHIJKL'[i]] : ['A']))} result={result} values={at.map((p, i) => ['ABCDEFGHIJKL'[i], `pool blame ${p * show.size + col2 + 1}: place ${p + 1} of the clue`, q.poolBlame[p * show.size + col2]])} />
    return <Given name={name} sum={at.length > 1 ? ['A', '÷', 'B', '×', 'C'] : ['A', '÷', 'B']} result={result} values={[
      ['A', `pool blame ${col2 + 1} of question ${k + 1}`, q.poolBlame[col2]],
      ['B', 'letters in the clue', q.ids.length],
      ...(at.length > 1 ? [['C', <>times {who(j)} is in the clue</>, at.length] as [string, ReactNode, number]] : []),
    ]} />
  }
  return (
    <>
      {one && way === 2 && <section className={css.block}><Out show={show} set="clue" col={col1} pick={pick1} only={only} pickOnly={setChosen} /></section>}
      {way === 1 && <section className={css.block}>
        <h2>Way 1: the {one ? 'card' : 'answer card'} as an answer</h2>
        {!one && <Out show={show} set={answerSet} col={col1} pick={pick1} pickOnly={setChosen} only={only} way={1} />}
        {one && <Choose label="number" items={places(width(answerSet))} value={col1} onChange={pick1} />}
        <Grid only={only} pickOnly={setChosen} show={show} g={g} set={answerSet} way={1} col={col1} title={`Way 1, number ${col1 + 1}`}
          explain={explain1}
          given={{ name: `pool number ${col1 + 1}`, value: (k) => show.question(k).pool[col1] }} cell={way1} />
      </section>}
      {way === 2 && <section className={css.block}>
        <h2>Way 2: the {one ? 'card' : 'clue card'} as a clue</h2>
        {!one && <Out show={show} set="clue" col={col2} pick={pick2} pickOnly={setChosen} only={only} way={2} />}
        <Grid only={only} pickOnly={setChosen} show={show} g={g} set="clue" way={2} col={col2} title={`Way 2, number ${col2 + 1}`}
          explain={explain2}
          given={show.join ? undefined : { name: `pool blame ${col2 + 1}`, value: (k) => show.question(k).poolBlame[col2] }} cell={way2} />
      </section>}
      {one && way === 2 && <Both show={show} col={col1} only={only} />}
      {only === undefined ? children : <p className={css.note}>This is one question of {show.total}. The average adds the parts of all of them: choose “all {show.total} added” in the filter to see it.</p>}
    </>
  )
}

/** one card does both jobs, so each of its numbers gets the blame of both ways */
function Both({ show, col, only }: { show: CardShow; col: number; only?: number }) {
  const many = show.total
  const down = useShown(show.letters.length, ROWS)
  return (
    <section className={css.block}>
      <h2>Way 1 + Way 2: {only === undefined ? <>the card&apos;s average blame</> : <>the blame from question {only + 1}</>}</h2>
      <GridFilter rows={down} rowName="letters" />
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={`Average blame, number ${col + 1}`}>
        <table className={css.avgGrid}>
          <thead><tr><th scope="col">letter</th><th scope="col">Way 1{only === undefined && ' added'}</th><th scope="col">Way 2{only === undefined && ' added'}</th><th scope="col" className={css.avgResult}>{only === undefined ? `(Way 1 + Way 2) ÷ ${many}` : 'Way 1 + Way 2'}</th></tr></thead>
          <tbody>
            {show.letters.slice(0, down.n).map((letter, j) => {
              let one = 0, two = 0
              for (const k of only === undefined ? upTo(many) : [only]) { const p = show.parts(k, 'clue', j, col); one += p.way1; two += p.way2 }
              return (
                <tr key={j}>
                  <th scope="row" aria-label={spoken(letter)}>{mark(letter)}</th>
                  <td><b>{fmt(one)}</b></td>
                  <td><b>{fmt(two)}</b></td>
                  <td className={css.avgResult}><span>{only === undefined ? <>({fmt(one)} + {br(two)}) ÷ {many}</> : <>{fmt(one)} + {br(two)}</>}</span><b>= {fmt(only === undefined ? show.weightBlame('clue', j, col) : one + two)}</b></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** the numbers of a long card written out before the rest are asked for */
const COLS = 2

/** Every card of one set, as three grids of the same shape: old numbers − step × average blame = new numbers. A
 *  place pointed at lights up in all three. */
export function ChangeGrid({ show, set }: { show: CardShow; set: CardSetName }) {
  const [over, setOver] = useState<string>()
  // the box whose sum is written out: the one last pointed at
  const [at, setAt] = useState({ j: 0, d: 0 })
  const old = show.table(show.before, set)
  const after = show.table(show.after, set)
  const width = old[0].length
  const step = show.before.step
  const down = useShown(show.letters.length, ROWS)
  const across = useShown(width, COLS, 1)
  const rows = upTo(down.n)
  const cols = upTo(across.n)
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
              <td key={d} className={result ? css.gridResult : undefined} data-over={over === `${j}:${d}` || undefined} onMouseEnter={() => { setOver(`${j}:${d}`); setAt({ j, d }) }} onClick={() => setAt({ j, d })} onMouseLeave={() => setOver(undefined)}>{cell(j, d)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
  return (
    <section className={css.block}>
      <h2>{title}</h2>
      <Given name={<>new number {at.d + 1} on the {show.setName(set)} of {mark(show.letters[at.j])}</>} sum={['A', '−', 'B', '×', 'C']} result={after[at.j][at.d]} values={[
        ['A', 'old number', old[at.j][at.d]],
        ['B', 'step size', step],
        ['C', 'average blame', show.weightBlame(set, at.j, at.d)],
      ]} more="Point at any box for its own sum. ↑ the number went up, ↓ it went down." />
      <GridFilter rows={down} rowName="letters" cols={across} colName="numbers" />
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <div className={css.gridSum}>
          {grid('old numbers', (j, d) => <b>{fmt(old[j][d])}</b>)}
          <i>−</i>
          {grid(`${step} × average blame`, (j, d) => <><span>{step} × {br(show.weightBlame(set, j, d))}</span><b>{fmt(step * show.weightBlame(set, j, d))}</b></>)}
          <i>=</i>
          {grid('new numbers', (j, d) => <b>{fmt(after[j][d])} {after[j][d] > old[j][d] ? '↑' : after[j][d] < old[j][d] ? '↓' : ''}</b>, true)}
        </div>
      </div>
    </section>
  )
}
