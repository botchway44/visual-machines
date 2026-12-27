'use client'

import { useState } from 'react'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { show as mark } from '@/lib/util'
import { useMore } from './more'
import { Choose } from './train-bits'
import css from './lab.module.css'

/* The average, written the way the lesson writes it. One question was followed through every step; the others are
 * done the same way. So all that is left is to add each question's result, and divide. One letter at a time. */

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

export function AverageStep({ show, g }: { show: CardShow; g: number }) {
  const many = show.total
  // to begin with, a letter of the clue just followed, so that the first line is not all zero
  const [letter, setLetter] = useState(() => show.question(g).ids[0])
  const last = many === 2 ? 2 : many
  return (
    <section className={css.block}>
      <p className={css.said}>
        {many === 1 ? 'There is one question, so its blame is already the average.' : <>
          You did <b>question {g + 1}</b>. {many === 2 ? `Question ${2 - g} is` : `The other questions are`} done the same way.
          Now <b>add</b> the {last} results, and <b>divide by {many}</b>.
        </>}
      </p>
      <Choose label="letter" items={show.letters.map(mark)} value={letter} onChange={setLetter} />
      {show.sets.map((set) => <Sum key={set} show={show} g={g} set={set} letter={letter} />)}
    </section>
  )
}

/** one card: a row for each question, the sum of them all, and the average */
function Sum({ show, g, set, letter }: { show: CardShow; g: number; set: CardSetName; letter: number }) {
  const many = show.total
  const [width, more] = useMore(show.table(show.before, set)[0].length, 4, 4, 'numbers')
  const listed = upTo(many > 6 ? 4 : many).map((k) => (g + k) % many)
  const others = upTo(many).filter((k) => !listed.includes(k))
  const cols = upTo(width)
  const of = (k: number, d: number) => { const part = show.parts(k, set, letter, d); return part.way1 + part.way2 }
  const added = (ks: number[], d: number) => ks.reduce((sum, k) => sum + of(k, d), 0)
  const sum = (d: number) => added(upTo(many), d)
  return (
    <>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={`Average blame on the ${show.setName(set)}`}>
        <table className={css.lessonTable}>
          <caption>{show.setName(set)} of <b>{mark(show.letters[letter])}</b></caption>
          <thead><tr><th scope="col" />{cols.map((d) => <th key={d} scope="col">number {d + 1}</th>)}</tr></thead>
          <tbody>
            {listed.map((k) => <tr key={k}><th scope="row">question {k + 1}</th>{cols.map((d) => <td key={d}>{fmt(of(k, d))}</td>)}</tr>)}
            {others.length > 0 && <tr><th scope="row">the other {others.length}</th>{cols.map((d) => <td key={d}>{fmt(added(others, d))}</td>)}</tr>}
            {many > 1 && <>
              <tr className={css.sumRow}><th scope="row">sum</th>{cols.map((d) => <td key={d}>{fmt(sum(d))}</td>)}</tr>
              <tr className={css.averageRow}><th scope="row">average: sum ÷ {many}</th>{cols.map((d) => <td key={d}><b>{fmt(sum(d) / many)}</b></td>)}</tr>
            </>}
          </tbody>
        </table>
      </div>
      {more}
    </>
  )
}
