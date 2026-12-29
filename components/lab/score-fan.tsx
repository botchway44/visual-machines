'use client'

// The list the cards are multiplied with, listed downwards on the left, flowing into the biggest scores on the
// right. "See how it guesses" and the training walk-through draw the same one.

import { ReactNode } from 'react'
import { CardName } from './card-name'
import { Wire, Wires } from './stage'
import type { wording } from '@/lib/wording'
import { num, show, spoken } from '@/lib/util'
import css from './lab.module.css'

type Props = {
  tokens: string[]
  /** the pool, or the final list */
  values: number[]
  /** the answer card of every letter or word */
  cards: number[][]
  scores: number[]
  shares: number[]
  say: ReturnType<typeof wording>
  leftTitle: ReactNode
  rightTitle: string
  /** the one being looked at: it is shown among the scores and only its lines are lit */
  chosen?: number
  /** also list the chosen one's answer card next to the numbers it is multiplied with */
  answerCard?: boolean
  /** a score that is not in here is not worked out yet, and is left empty; all are known without it */
  seen?: ReadonlySet<number>
  /** left out where the numbers are only to be read */
  onValue?: (d: number, v: number) => void
  onCard?: (j: number, d: number, v: number) => void
}

export function ScoreFan({ tokens, values, cards, scores, shares, say, leftTitle, rightTitle, chosen, answerCard, seen, onValue, onCard }: Props) {
  const ranked = tokens.map((_, j) => j).sort((a, b) => shares[b] - shares[a])
  const top = ranked.slice(0, 5)
  // the five biggest, and the chosen one; the sixth biggest when it is among the five already
  const shown = chosen === undefined ? top : [...top, top.includes(chosen) ? ranked[5] : chosen].filter((j) => j !== undefined)
  const wires: Wire[] = shown.flatMap((j, at) =>
    values.map((v, d) => ({
      from: d,
      to: at,
      weight: cards[j][d] * v,
      said: say('walk.scores.wire', { number: d + 1, value: num(v), letter: spoken(tokens[j]), weight: num(cards[j][d]), added: num(cards[j][d] * v) }),
    }))
  )
  const beside = answerCard && chosen !== undefined
  return (
    <Wires
      trace="mul"
      leftTitle={leftTitle}
      // a long word has no room over the column; it is lit on the right
      besideTitle={beside ? show(tokens[chosen]).length > 2 ? 'its card' : <><b className={css.fanLetter}>{show(tokens[chosen])}</b> card</> : undefined}
      rightTitle={rightTitle}
      left={values.map((v, d) => ({ name: `${d + 1}`, value: v, onChange: onValue && ((x: number) => onValue(d, x)) }))}
      beside={beside ? cards[chosen].map((v, d) => ({ name: '×', value: v, onChange: onCard && ((x: number) => onCard(chosen, d, x)) })) : undefined}
      focus={chosen === undefined ? undefined : shown.indexOf(chosen)}
      right={shown.map((j) => {
        const known = !seen || seen.has(j)
        return { name: show(tokens[j]), label: <CardName t={tokens[j]} />, value: known ? scores[j] : 0, text: known ? num(scores[j]) : '·' }
      })}
      wires={wires}
      longest={Math.max(...tokens.map((t) => show(t).length))}
    />
  )
}
