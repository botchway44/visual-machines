'use client'

import { Fragment, ReactNode } from 'react'
import { fmt } from '@/lib/train-show'
import css from './lab.module.css'

export type Value = [letter: string, what: ReactNode, value: number]

/** a count, or a step size such as 1.5, is written as it is; a long number as everywhere else */
const said = (v: number) => (Number.isInteger(v * 10) ? String(v).replace('-', '−') : fmt(v))

/** One sum, always written the same way: the sum in letters, what each letter stands for and its value, then the
 *  sum again with the values in their places. */
export function Given({ name, values, sum, result, more }: {
  /** what the sum gives */
  name: ReactNode
  values: Value[]
  /** the sum, piece by piece: a piece that is one of the letters above becomes its value */
  sum: string[]
  result: number
  /** what happens to the other places, or what comes next, in a few words */
  more?: ReactNode
}) {
  const by = new Map(values.map(([letter, , value]) => [letter, value]))
  const filled = sum.map((piece) => {
    const v = by.get(piece)
    return v === undefined ? piece : v < 0 ? `(${said(v)})` : said(v)
  })
  return (
    <figure className={css.given}>
      <figcaption>{name} = <b>{sum.join(' ')}</b></figcaption>
      <dl>
        {values.map(([letter, what, value]) => (
          <Fragment key={letter}>
            <dt>{letter}</dt>
            <dd>{what}</dd>
            <dd>= {said(value)}</dd>
          </Fragment>
        ))}
      </dl>
      <p>{sum.join(' ')} = {filled.join(' ')} = <b>{fmt(result)}</b></p>
      {more && <p className={css.givenMore}>{more}</p>}
    </figure>
  )
}
