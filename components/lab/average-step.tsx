'use client'

import { CardName, useUnit } from './card-name'
import { useState } from 'react'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { show as mark } from '@/lib/util'
import { useMore } from './more'
import { Line, Matrix, Sign } from './steps'
import { Choose } from './train-bits'
import css from './lab.module.css'

/* The average, written the way the lesson writes it. One question was followed through every step; the others are
 * done the same way. So all that is left is to add each question's result, and divide. One letter at a time. */

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

export function AverageStep({ show, g }: { show: CardShow; g: number }) {
  const many = show.total
  const { one: unit } = useUnit()
  // to begin with, a letter of the clue just followed, so that the first line is not all zero
  const [letter, setLetter] = useState(() => show.question(g).ids[0])
  // or every letter at once: only the averages, as grids the shape of the cards
  const [all, setAll] = useState(false)
  const last = many === 2 ? 2 : many
  // the same questions are listed in every table, so that their rows stay level
  const [shown, moreQuestions] = useMore(many, 4, 20, 'questions', 2, true)
  return (
    <section className={css.block}>
      <p className={css.said}>
        {many === 1 ? 'There is one question, so its blame is already the average.' : <>
          You did <b>question {g + 1}</b>. {many === 2 ? `Question ${2 - g} is` : `The other questions are`} done the same way.
          Now <b>add</b> the {last} results, and <b>divide by {many}</b>.
        </>}
      </p>
      <Choose label={unit} items={['all', ...show.letters.map((t) => <CardName key={t} t={t} />)]} value={all ? 0 : letter + 1} onChange={(i) => { setAll(i === 0); if (i) setLetter(i - 1) }} />
      {!all && <>
        <div className={css.sideBySide}>{show.sets.map((set) => <Sum key={set} show={show} g={g} set={set} letter={letter} shown={shown} />)}</div>
        {moreQuestions}
        {many > 1 && <Sign down op="↓" how={`the average rows: ${mark(show.letters[letter])}’s row in the result. Every ${unit} is done the same way.`} />}
      </>}
      {(all || many > 1) && <Results show={show} lit={all ? undefined : letter} />}
    </section>
  )
}

/** the results for every letter: one grid for each kind of card, side by side where there is room */
function Results({ show, lit }: { show: CardShow; lit?: number }) {
  // the same letters are shown in every grid, so that their rows stay level
  const { many: units } = useUnit()
  const [height, moreLetters] = useMore(show.letters.length, 8, 8, units)
  return (
    <>
      <div className={css.sideBySide}>{show.sets.map((set) => <Every key={set} show={show} set={set} height={height} lit={lit} />)}</div>
      {moreLetters}
    </>
  )
}

/** the average blame for every number on every card of one kind */
function Every({ show, set, height, lit }: { show: CardShow; set: CardSetName; height: number; lit?: number }) {
  const [width, moreNumbers] = useMore(show.table(show.before, set)[0].length, 4, 4, 'numbers')
  const title = `Average blame for every ${show.setName(set)}`
  // the lit letter is always in the grid, even when it comes after the letters shown
  const rows = [...upTo(height), ...(lit !== undefined && lit >= height ? [lit] : [])]
  return (
    <div>
      <Line label={title}>
        <Matrix name={title.toLowerCase()} rows={rows.map((j) => ({ j, label: <CardName t={show.letters[j]} /> }))} at={{ j: lit }} cols={upTo(width).map((d) => ({ d, label: d + 1 }))}
          cell={(j, d) => ({ value: fmt(show.weightBlame(set, j, d)) })} />
      </Line>
      {moreNumbers}
    </div>
  )
}

/** one card: a row for each question, the sum of them all, and the average */
function Sum({ show, g, set, letter, shown }: { show: CardShow; g: number; set: CardSetName; letter: number; shown: number }) {
  const many = show.total
  const [width, more] = useMore(show.table(show.before, set)[0].length, 4, 4, 'numbers')
  const listed = upTo(shown).map((k) => (g + k) % many)
  const others = upTo(many).filter((k) => !listed.includes(k))
  const cols = upTo(width)
  const of = (k: number, d: number) => { const part = show.parts(k, set, letter, d); return part.way1 + part.way2 }
  const added = (ks: number[], d: number) => ks.reduce((sum, k) => sum + of(k, d), 0)
  const sum = (d: number) => added(upTo(many), d)
  return (
    <div>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={`Average blame on the ${show.setName(set)}`}>
        <table className={css.lessonTable}>
          <caption>{show.setName(set)} of <b><CardName t={show.letters[letter]} /></b><small>from {show.one ? 'Way 1 + Way 2' : set === 'answer' ? 'Way 1' : 'Way 2'}</small></caption>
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
    </div>
  )
}
