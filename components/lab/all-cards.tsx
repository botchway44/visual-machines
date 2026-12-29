'use client'

// Every card the machine has, on one screen: one row for each letter.

import { CardName, useUnit } from './card-name'
import { Dial } from './stage'
import { step } from './parts'
import { maxAbs, spoken } from '@/lib/util'
import css from './lab.module.css'

export function AllCards({ tokens, cards, name, groups, onChange, picked }: {
  tokens: string[]
  cards: number[][]
  /** what one card is called */
  name: string
  /** how many numbers belong together, one group for each place in the pool */
  groups: number
  onChange: (row: number, col: number, v: number) => void
  /** the letters typed, by ID, first place first: their rows are lit and the others stand back */
  picked?: number[]
}) {
  const size = cards[0].length
  const unit = useUnit().one
  const max = maxAbs(cards)
  return (
    <div className={css.allCards} data-wide={size > 12} data-picking={!!picked} tabIndex={0} data-scroll="" role="group" aria-label={`Every ${name}`}>
      <table>
        <thead>
          <tr>
            <th scope="col">{picked ? `ID, ${unit}` : unit}</th>
            {cards[0].map((_, d) => <th key={d} scope="col" data-edge={d > 0 && d % groups === 0}>{d + 1}</th>)}
          </tr>
        </thead>
        <tbody>
          {tokens.map((t, id) => {
            // a letter typed twice is picked twice; the numbers travel from its row to its first place
            const place = picked ? picked.indexOf(id) : -1
            return (
            <tr key={id} style={{ ...step(id), ...(place >= 0 && { '--p': place }) }} data-picked={place >= 0}>
              <th scope="row">
                {picked && <small>{id}</small>}
                <span style={place >= 0 ? { viewTransitionName: `pg-letter-${place}` } : undefined}><CardName t={t} /></span>
              </th>
              {cards[id].map((v, d) => (
                <td key={d} data-edge={d > 0 && d % groups === 0} style={place >= 0 ? { viewTransitionName: `pg-n-${place}-${d}` } : undefined}>
                  <Dial value={v} max={max} label={`${name} of ${spoken(t)}, number ${d + 1}`} onChange={(x) => onChange(id, d, x)} />
                </td>
              ))}
            </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
