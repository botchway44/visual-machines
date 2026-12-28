// The small pieces the story's pages are made of. A thing is a picture with a name, or one letter.

import type { ReactNode } from 'react'
import type { Thing } from '@/lib/story'
import { percent } from '@/lib/util'
import { Box, Vec } from './boxes'
import css from './story.module.css'

export function Face({ thing, size = 22 }: { thing: Thing; size?: number }) {
  if (!thing.face) return <span className={css.tile} style={{ width: size, height: size, fontSize: size * 0.62 }}>{thing.name}</span>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/story/dishes/${thing.face}.svg`} alt="" width={size} height={size} />
}

export const said = (thing: Thing) => thing.spoken ?? thing.name

/** a picture with its name beside it; a letter is its own name */
export const Named = ({ thing, size = 18 }: { thing: Thing; size?: number }) => (
  <>
    <Face thing={thing} size={size} />
    {thing.face && <span>{thing.name}</span>}
  </>
)

/** a table with one row for each thing, and its numbers as boxes */
export function Grid({ things, table, max, head, lit, onPick }: {
  things: Thing[]; table: number[][]; max: number; head: string; lit?: number; onPick?: (i: number) => void
}) {
  return (
    <div className={css.scroll} data-scroll="">
      <table className={css.grid}>
        <caption>{head}</caption>
        <tbody>
          {table.map((row, i) => (
            <tr key={i} data-lit={lit === i || undefined}>
              <th>
                <button type="button" aria-label={said(things[i])} onClick={onPick && (() => onPick(i))} disabled={!onPick}>
                  <Named thing={things[i]} />
                </button>
              </th>
              {row.map((v, d) => <td key={d}><Box v={v} max={max} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** what has been picked up, in order, each with its card */
export function Held({ things, held, cards, max }: { things: Thing[]; held: number[]; cards: number[][]; max: number }) {
  return (
    <ul className={css.held}>
      {held.map((i, at) => (
        <li key={at}>
          <Named thing={things[i]} size={30} />
          <Vec values={cards[i]} max={max} />
        </li>
      ))}
    </ul>
  )
}

/** every thing's share, as a bar. `top` shows only the biggest, biggest first. */
export function Shares({ things, values, came, top, onPick }: {
  things: Thing[]; values: number[]; came?: number; top?: number; onPick?: (i: number) => void
}) {
  const best = Math.max(...values)
  const all = values.map((v, i) => ({ v, i }))
  const shown = top ? all.sort((a, b) => b.v - a.v).slice(0, top) : all
  return (
    <ul className={css.shares}>
      {shown.map(({ v, i }) => {
        const inside: ReactNode = (
          <>
            <span className={css.who}><Named thing={things[i]} /></span>
            <i><b style={{ width: `${((100 * v) / best).toFixed(2)}%` }} /></i>
            <em>{percent(v)}</em>
          </>
        )
        return (
          <li key={i} data-strong={v === best || came === i || undefined}>
            {onPick ? <button type="button" aria-label={`Add ${said(things[i])}, ${percent(v)}`} onClick={() => onPick(i)}>{inside}</button> : <div>{inside}</div>}
          </li>
        )
      })}
    </ul>
  )
}

export function Choices({ label, options, value, onChange }: {
  label: string; options: [string, ReactNode][]; value: string; onChange: (key: string) => void
}) {
  return (
    <div className={css.choose} role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => key !== value && onChange(key)}>{text}</button>
      ))}
    </div>
  )
}

/** buttons to add one more thing */
export function Pick({ things, onPick }: { things: Thing[]; onPick: (i: number) => void }) {
  return (
    <div className={css.pickRow}>
      {things.map((thing, i) => (
        <button key={thing.name} type="button" title={said(thing)} aria-label={`Add ${said(thing)}`} onClick={() => onPick(i)}>
          <Face thing={thing} size={thing.face ? 30 : 24} />
        </button>
      ))}
    </div>
  )
}
