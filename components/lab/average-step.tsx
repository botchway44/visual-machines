'use client'

import { ReactNode, useEffect, useState } from 'react'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { show as mark } from '@/lib/util'
import { GridFilter, useShown } from './more'
import { AverageStep, br, Line, Matrix, Sign } from './steps'
import { Choose } from './train-bits'
import css from './lab.module.css'

/* The average of all the questions' blames, laid out in several ways so that one can be chosen. Each question has
 * already been finished by Way 1 and Way 2: here its results are only added, and divided. */

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
const LAYOUTS = ['A. as in the lesson', 'B. grids with +', 'C. one card at a time', 'D. four parts (before)']
const SAVED = 'vm-average-layout'

type Props = { show: CardShow; g: number; set: CardSetName; blameStep: string; from: string }

export function AverageLayouts(props: Props) {
  const [layout, setLayout] = useState(0)
  // the choice stays when the page is loaded again
  useEffect(() => setLayout(Number(sessionStorage.getItem(SAVED)) || 0), [])
  const choose = (i: number) => { setLayout(i); sessionStorage.setItem(SAVED, String(i)) }
  return (
    <>
      <div className={css.weightChoice}><Choose label="layout" items={LAYOUTS} value={layout} onChange={choose} /></div>
      {layout === 3 ? <AverageStep {...props} /> : <Layout {...props} layout={layout} />}
    </>
  )
}

function Layout({ show, g, set, layout }: Props & { layout: number }) {
  const many = show.total
  const width = show.table(show.before, set)[0].length
  const asked = useShown(many, 5, 1)
  const down = useShown(show.letters.length, 6)
  const across = useShown(width, 4, 1)
  const listed = upTo(asked.n).map((k) => (g + k) % many)
  const others = upTo(many).filter((k) => !listed.includes(k))
  const rows = upTo(down.n).map((j) => ({ j, label: mark(show.letters[j]) }))
  const cols = upTo(across.n).map((d) => ({ d, label: d + 1 }))
  const of = (k: number, j: number, d: number) => { const part = show.parts(k, set, j, d); return part.way1 + part.way2 }
  const added = (ks: number[], j: number, d: number) => ks.reduce((sum, k) => sum + of(k, j, d), 0)
  const all = upTo(many)
  const name = show.setName(set)
  // the box that is followed (B) and the card that is opened (C): changed by a click, never by pointing
  const [box, setBox] = useState<{ j: number; d: number }>({ j: 0, d: 0 })
  const one = { j: Math.min(box.j, down.n - 1), d: Math.min(box.d, across.n - 1) }
  const [card, setCard] = useState(0)

  /** one card's sum the way the lesson writes it: a row for each question, the sum, then the average */
  const table = (j: number) => (
    <table key={j} className={css.lessonTable}>
      <caption>{name} of <b>{mark(show.letters[j])}</b></caption>
      <thead><tr><th scope="col" />{cols.map((c) => <th key={c.d} scope="col">number {c.d + 1}</th>)}</tr></thead>
      <tbody>
        {listed.map((k, i) => <tr key={k}><th scope="row">{layout === 2 && (i ? '+ ' : '  ')}question {k + 1}{layout === 0 && <small>{i ? 'same steps' : 'the one you followed'}</small>}</th>{cols.map((c) => <td key={c.d}>{fmt(of(k, j, c.d))}</td>)}</tr>)}
        {others.length > 0 && <tr><th scope="row">{layout === 2 && '+ '}the other {others.length}</th>{cols.map((c) => <td key={c.d}>{fmt(added(others, j, c.d))}</td>)}</tr>}
        <tr className={css.sumRow}><th scope="row">sum of all {many}</th>{cols.map((c) => <td key={c.d}>{fmt(added(all, j, c.d))}</td>)}</tr>
        <tr className={css.averageRow}><th scope="row">average (sum ÷ {many})</th>{cols.map((c) => <td key={c.d}><b>{fmt(added(all, j, c.d) / many)}</b></td>)}</tr>
      </tbody>
    </table>
  )
  const result = (title: ReactNode, value: (j: number, d: number) => { sum?: ReactNode; value: ReactNode }, at?: { j: number; d: number }) => (
    <Matrix name={title} rows={rows} cols={cols} at={at} pick={(to) => to?.j !== undefined && to.d !== undefined && setBox({ j: to.j, d: to.d })} cell={value} />
  )
  const filters = (
    <>
      {many > 5 && <GridFilter rows={asked} rowName="questions" />}
      <GridFilter rows={down} rowName="letters" cols={across} colName="numbers" />
    </>
  )
  const source = <p className={css.worked}>Each question’s row is already worked out, by {show.one ? 'Way 1 and Way 2' : set === 'answer' ? 'Way 1' : 'Way 2'}. Nothing is left but to add and divide.</p>

  if (layout === 0) return (
    <section className={css.block}>
      {many === 1 ? <p className={css.said}>There is one question, so its blame is the average.</p> : (
        <ol className={css.said}>
          <li>You followed <b>question {g + 1}</b> through every step. That gave its blame for every number on every {name}.</li>
          <li><b>{many === 2 ? `Question ${listed[1] + 1}` : `The other ${many - 1} questions`}</b> {many === 2 ? 'goes' : 'go'} through the same steps, each on its own, with the same cards.</li>
          <li>Now <b>sum</b> the {many} results, and <b>divide by {many}</b>.</li>
        </ol>
      )}
      {filters}
      <div className={css.lessonCards}>{rows.map((r) => table(r.j))}</div>
    </section>
  )

  if (layout === 2) return (
    <section className={css.block}>
      <Choose label="card of" items={show.letters.map(mark)} value={card} onChange={setCard} />
      {many > 5 && <GridFilter rows={asked} rowName="questions" />}
      <GridFilter rows={down} rowName="letters" cols={across} colName="numbers" />
      {source}
      <div className={css.lessonCards}>{table(card)}</div>
      <Sign down op="↓" how="every card, the same way" />
      <Line label={`Average blame for every ${name}`}>
        {result(`average blame for every ${name}`, (j, d) => ({ value: fmt(added(all, j, d) / many) }))}
      </Line>
    </section>
  )

  const total = added(all, one.j, one.d)
  return (
    <section className={css.block}>
      {filters}
      <p className={css.worked}>The blue box is the same place in every grid: those numbers are added together. Click any box to follow it.</p>
      <div className={`${css.gridSum} ${css.gridWrap}`} role="group" aria-label={`Each question’s blame for every ${name}`}>
        {listed.map((k, i) => (
          <div key={k} className={css.addend}>
            {i > 0 && <Sign op="+" />}
            {result(<>question {k + 1} <span>{show.titleOf(k)}</span></>, (j, d) => ({ value: fmt(of(k, j, d)) }), one)}
          </div>
        ))}
        {others.length > 0 && <div className={css.addend}><Sign op="+" />{result(<>the other {others.length}, added</>, (j, d) => ({ value: fmt(added(others, j, d)) }), one)}</div>}
        <div className={css.addend}><Sign op="=" />{result('total', (j, d) => ({ value: fmt(added(all, j, d)) }), one)}</div>
      </div>
      <Sign down op="↓" how={`total ÷ ${many} questions`} />
      <Line label={`Average blame for every ${name}`}>
        {result(`average blame for every ${name}`, (j, d) => ({ sum: <>{br(added(all, j, d))} ÷ {many}</>, value: fmt(added(all, j, d) / many) }), one)}
      </Line>
      <table className={css.lessonTable}>
        <caption>the blue box: card of <b>{mark(show.letters[one.j])}</b>, number {one.d + 1}</caption>
        <tbody>
          {listed.map((k, i) => <tr key={k}><th scope="row">{i ? '+ ' : ''}question {k + 1}</th><td>{fmt(of(k, one.j, one.d))}</td></tr>)}
          {others.length > 0 && <tr><th scope="row">+ the other {others.length}</th><td>{fmt(added(others, one.j, one.d))}</td></tr>}
          <tr className={css.sumRow}><th scope="row">total</th><td>{fmt(total)}</td></tr>
          <tr className={css.averageRow}><th scope="row">÷ {many} questions</th><td><b>{fmt(total / many)}</b></td></tr>
        </tbody>
      </table>
    </section>
  )
}
