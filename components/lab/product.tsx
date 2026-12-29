'use client'

import { useUnit } from './card-name'
import { ReactNode, useState } from 'react'
import { fmt } from '@/lib/train-show'
import { useShown, GridFilter } from './more'
import { Sign } from './steps'
import css from './lab.module.css'

/** a negative number in a multiplication wears brackets */
const br = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v))
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

/** from: the earlier step that worked these numbers out */
type Line = { name: string; from: string; labels: ReactNode[]; values: number[] }

/** A multiplication of two lists, the way it is read: first the two that go in, each as its own grid, then every
 *  one of the first times every one of the second. A result pointed at lights the two numbers it came from. */
export function Product({ down, across, result }: {
  /** one number for each row of the result */
  down: Line
  /** one number for each column of the result */
  across: Line
  result: string
}) {
  const [over, setOver] = useState<{ j: number; d: number }>()
  const rows = useShown(down.values.length, 6)
  const { one: unit, many: units } = useUnit()
  const cols = useShown(across.values.length, 4, 1)
  const js = upTo(rows.n), ds = upTo(cols.n)
  const sum = `${down.name} × ${across.name}`
  return (
    <section className={css.block}>
      <GridFilter rows={rows} rowName={units} cols={cols} colName="numbers" />
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={`${across.name} and ${down.name}, the numbers that go in`}>
        <div className={`${css.gridSum} ${css.gridWide}`}>
          <table className={css.avgGrid}>
            <caption><b>{down.name}</b> =<small>from “{down.from}”</small></caption>
            <tbody>{js.map((j) => <tr key={j}><th scope="row">{down.labels[j]}</th><td data-over={over?.j === j || undefined}><b>{fmt(down.values[j])}</b></td></tr>)}</tbody>
          </table>
          <Sign op="×" how="each by each" />
          <table className={css.avgGrid}>
            <caption><b>{across.name}</b> =<small>from “{across.from}”</small></caption>
            <thead><tr>{ds.map((d) => <th key={d} scope="col">{across.labels[d]}</th>)}</tr></thead>
            <tbody><tr>{ds.map((d) => <td key={d} data-over={over?.d === d || undefined}><b>{fmt(across.values[d])}</b></td>)}</tr></tbody>
          </table>
        </div>
      </div>
      <Sign down op="↓" how={`every ${down.name} × every ${across.name} number`} />
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={`${sum} = ${result}`}>
        <table className={css.avgGrid}>
          <caption><b>{sum}</b> = <b>{result}</b></caption>
          <thead><tr><th scope="col" aria-label={unit} />{ds.map((d) => <th key={d} scope="col">{across.labels[d]}</th>)}</tr></thead>
          <tbody>
            {js.map((j) => (
              <tr key={j}>
                <th scope="row">{down.labels[j]}</th>
                {ds.map((d) => (
                  <td key={d} data-over={(over?.j === j && over.d === d) || undefined} onMouseEnter={() => setOver({ j, d })} onMouseLeave={() => setOver(undefined)} onClick={() => setOver({ j, d })}>
                    <span>{br(down.values[j])} × {br(across.values[d])}</span>
                    <b>= {fmt(down.values[j] * across.values[d])}</b>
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
