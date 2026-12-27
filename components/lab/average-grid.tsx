'use client'

import { ReactNode, useState } from 'react'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { show as mark, spoken } from '@/lib/util'
import { Line, Matrix, Sign } from './steps'
import { GridFilter, useShown } from './more'
import css from './lab.module.css'

/** a long alphabet shows its first letters, the rest on request */
const ROWS = 6

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
/** a negative number in a multiplication wears brackets */
const br = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v))

type Cell = { sum?: ReactNode; value: number }

/** Every letter against every question, with the multiplication written inside its box, then added and divided. */
function Grid({ show, g, set, way, col, title, lead, cell, only, pickOnly, inputs }: {
  /** the numbers that go into the boxes, as grids of their own, for the same letters and questions */
  inputs: (rows: number[], questions: number[]) => ReactNode
  /** one question looked at by itself */
  only?: number
  pickOnly: (v: number) => void
  show: CardShow; g: number; set: CardSetName; way: 1 | 2; col: number; title: string; lead: ReactNode
  cell: (j: number, k: number) => Cell
}) {
  const [over, setOver] = useState<number>()
  const many = show.total
  const across = useShown(many, 4, 1)
  const down = useShown(show.letters.length, ROWS)
  const listed = only === undefined ? upTo(across.n).map((k) => (g + k) % many) : [only]
  const others = only === undefined ? upTo(many).map((k) => (g + k) % many).slice(listed.length) : []
  const rows = upTo(down.n)
  const part = (j: number, k: number) => show.parts(k, set, j, col)[way === 1 ? 'way1' : 'way2']
  return (
    <>
      <Sign down op="↓" how="the lit column needs these, from every question" />
      <GridFilter rows={down} rowName="letters" cols={across} colName="questions" question={{ value: only === undefined ? 0 : only + 1, total: many, set: pickOnly }} />
      {inputs(rows, listed)}
      <Sign down op="↓" how={way === 1 ? 'multiply for each question, add, divide' : 'share out for each question, add, divide'} />
      <p className={css.plainLead}>{lead}</p>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <table className={css.avgGrid}>
          <thead>
            <tr>
              <th scope="col">letter</th>
              {listed.map((k) => <th key={k} scope="col" data-over={over === k || undefined}>question {k + 1}<small>{show.titleOf(k)}</small></th>)}
              {others.length > 0 && <th scope="col">other {others.length}<small>added</small></th>}
              <th scope="col" className={css.avgResult}>{only === undefined ? <>all {many} added<small>÷ {many} = average</small></> : <>÷ {many}<small>its part of the average</small></>}</th>
            </tr>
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
    </>
  )
}

/** What comes out of this screen: one average blame for every number on every card, shaped like the cards. The
 *  column worked out above is lit; pressing a heading works out another. */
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
  const title = only === undefined ? `So, the average blame of every ${show.setName(set)}` : `Question ${only + 1} alone, ${show.titleOf(only)}: its blame for every ${show.setName(set)}`
  return (
    <>
      <Sign down op="↓" how="the same for every column" />
      <p className={css.plainLead}><b>{title}</b>. It has the same shape as the {show.setName(set)}s: one row for each letter, one box for each number on its card.</p>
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
    </>
  )
}

/** The cards whose numbers are about to change, as they are now. The lit column is the one worked out below;
 *  any number of another column, or its heading, picks that one. */
function Cards({ show, set, col, pick }: { show: CardShow; set: CardSetName; col: number; pick: (d: number) => void }) {
  const cards = show.table(show.before, set)
  const down = useShown(show.letters.length, ROWS)
  const across = useShown(cards[0].length, 4, 1)
  const cols = [...upTo(across.n), ...(col >= across.n ? [col] : [])]
  const name = `${show.setName(set)}s`
  return (
    <>
      <GridFilter rows={down} rowName="letters" cols={across} colName="numbers" />
      <Line label={`The ${name}, whose numbers are about to change`}>
        <table className={css.avgGrid}>
          <caption><b>{name}</b> =<small>the numbers we are about to change</small></caption>
          <thead><tr><th aria-label="letter" />{cols.map((d) => <th key={d} scope="col"><button type="button" className={css.link} aria-pressed={d === col} aria-label={`number ${d + 1}`} onClick={() => pick(d)}>{d + 1}</button></th>)}</tr></thead>
          <tbody>
            {upTo(down.n).map((j) => (
              <tr key={j}>
                <th scope="row" aria-label={spoken(show.letters[j])}>{mark(show.letters[j])}</th>
                {cols.map((d) => <td key={d} className={css.pickable} data-over={d === col || undefined} onClick={() => pick(d)}><b>{fmt(cards[j][d])}</b></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </Line>
    </>
  )
}

/** The average blame as grids, one way to a screen: Way 1 for the answer cards, Way 2 for the clue cards. One card
 *  does both jobs, so the second screen ends by adding the two. */
export function AverageGrids({ show, g, start, way, blameStep, poolStep, way2Step, children }: { show: CardShow; g: number; start: number; way: 1 | 2
  /** the steps that worked out the numbers going in */
  blameStep: string
  poolStep: string
  way2Step: string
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
  const named = (rows: number[]) => rows.map((j) => ({ j, label: mark(show.letters[j]) }))
  const asked_ = (ks: number[]) => ks.map((k, d) => ({ d, label: `question ${k + 1}` }))
  const inputs1 = (rows: number[], ks: number[]) => (
    <Line wide label="The numbers that go in">
      <Matrix name="blame" from={blameStep} rows={named(rows)} cols={asked_(ks)} cell={(i, k) => ({ value: fmt(show.question(ks[k]).blame[rows[i]]) })} />
      <Sign op="×" how="same question" />
      <Matrix name={`pool number ${col1 + 1}`} from={poolStep} rows={[{ label: 'pool' }]} cols={asked_(ks)} cell={(_, k) => ({ value: fmt(show.question(ks[k]).pool[col1]) })} />
    </Line>
  )
  const inputs2 = (rows: number[], ks: number[]) => (
    <Line wide label="The numbers that go in">
      {show.join
        ? <Matrix name={`pool blame for number ${col2 + 1} of each place`} from={way2Step} rows={upTo(show.question(ks[0]).ids.length).map((p) => ({ label: `place ${p + 1}` }))} cols={asked_(ks)} cell={(p, k) => ({ value: fmt(show.question(ks[k]).poolBlame[p * show.size + col2]) })} />
        : <Matrix name={`pool blame ${col2 + 1}`} from={way2Step} rows={[{ label: 'pool blame' }]} cols={asked_(ks)} cell={(_, k) => ({ value: fmt(show.question(ks[k]).poolBlame[col2]) })} />}
      <Sign op={show.join ? '→' : '÷'} how={show.join ? 'to the letter at that place' : 'shared, for each time there'} />
      <Matrix name={show.join ? 'where each letter stands in the clue' : 'times each letter is in the clue'} from="the question" rows={named(rows)} cols={asked_(ks)}
        cell={(i, k) => {
          const at = show.question(ks[k]).ids.flatMap((id, p) => (id === rows[i] ? [p + 1] : []))
          return { value: show.join ? at.join(', ') || '—' : at.length }
        }} />
    </Line>
  )
  return (
    <>
      {way === 1 && <section className={css.block}>
        <h2>Way 1: the {one ? 'card' : 'answer card'} as an answer</h2>
        <Cards show={show} set={answerSet} col={col1} pick={pick1} />
        <Grid inputs={inputs1} only={only} pickOnly={setChosen} show={show} g={g} set={answerSet} way={1} col={col1} title={`Way 1, number ${col1 + 1}`}
          lead={<>In each box: the <b>blame of the letter</b> × the question&apos;s <b>pool number {col1 + 1}</b>.</>}
          cell={way1} />
        {!one && <Out show={show} set={answerSet} col={col1} pick={pick1} pickOnly={setChosen} only={only} way={1} />}
      </section>}
      {way === 2 && <section className={css.block}>
        <h2>Way 2: the {one ? 'card' : 'clue card'} as a clue</h2>
        <Cards show={show} set="clue" col={col2} pick={one ? pick1 : pick2} />
        <Grid inputs={inputs2} only={only} pickOnly={setChosen} show={show} g={g} set="clue" way={2} col={col2} title={`Way 2, number ${col2 + 1}`}
          lead={show.join
            ? <>Only letters in the clue get blame. The cards sit side by side here, so each place in the clue has its own <b>pool blame</b>, and the letter takes the one of its place.</>
            : <>Only letters in the clue get blame: the question&apos;s <b>pool blame {col2 + 1}</b> ÷ the letters in the clue, once for each time the letter is there.</>}
          cell={way2} />
        {!one && <Out show={show} set="clue" col={col2} pick={pick2} pickOnly={setChosen} only={only} way={2} />}
      </section>}
      {one && way === 2 && <Sign down op="+" how="add what the card got as an answer" />}
      {one && way === 2 && <Both show={show} col={col1} only={only} />}
      {one && way === 2 && <section className={css.block}><Out show={show} set="clue" col={col1} pick={pick1} only={only} pickOnly={setChosen} /></section>}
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
