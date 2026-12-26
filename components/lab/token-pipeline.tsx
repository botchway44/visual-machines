'use client'

import { ReactNode, useState } from 'react'
import type { TokenForward } from '@/lib/tokens'
import type { TokenModel } from '@/lib/types'
import { heat, maxAbs, num, percent, show } from '@/lib/util'
import css from './playground.module.css'

type Props = {
  model: TokenModel
  forward: TokenForward
  /** the debugger's current phase button */
  focus: string | null
  answerIndex: number
  onPhase: (chip: string) => void
}

/** Rows of numbers as coloured boxes. Scrolls sideways when the lists are long. */
function Rows({ names, rows, lit }: { names: string[]; rows: number[][]; lit?: number }) {
  const max = maxAbs(rows)
  const long = rows[0].length > 8
  return (
    <div className={css.mapScroll} tabIndex={0} data-scroll>
      <table className={css.numbers}>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className={i === lit ? css.litRow : ''}>
              <th scope="row">{names[i]}</th>
              {row.map((v, d) => (
                <td key={d} style={{ background: heat(v, max) }} title={`number ${d + 1}: ${num(v, 3)}`} className={long ? css.tiny : ''}>
                  {long ? (v < 0 ? '−' : '') : num(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TokenPipeline({ model, forward, focus, answerIndex, onPhase }: Props) {
  const [head, setHead] = useState(0)
  const [all, setAll] = useState(false)
  const many = model.blocks.length > 1
  const names = forward.ids.map((id) => show(model.tokens[id]))
  const last = names.length - 1
  const word = model.unit
  const h = Math.min(head, model.heads - 1)

  let stage = 0
  const box = (chip: string, title: string, note: string, children: ReactNode) => {
    stage += 1
    return (
      <div key={chip} className={`${css.stage} ${css.gapped} ${focus === chip ? css.active : ''}`}>
        <header className={css.stageHead}>
          <span className={css.stageNum}>{stage}</span>
          <div>
            <h3>{title}</h3>
            <p>{note}</p>
          </div>
          <button type="button" className={css.trace} onClick={() => onPhase(chip)} aria-label={`Step through: ${title}`}>trace</button>
        </header>
        {children}
      </div>
    )
  }

  const order = model.tokens.map((_, i) => i).sort((a, b) => forward.shares[b] - forward.shares[a])
  const shown = all ? order : order.slice(0, 8)

  return (
    <>
      <p className={css.legend}>
        <span className={css.keyPos} /> above zero <span className={css.keyNeg} /> below zero (marked −). Stronger means further from zero.
      </p>
      {box('ids', `${word === 'word' ? 'Words' : 'Letters'} become IDs`, `Each ${word} has a fixed number.`, (
        <div className={css.tokenRow}>
          {forward.ids.map((id, i) => (
            <span key={i} className={css.token}>
              <b>{names[i]}</b>
              <small>ID {id}</small>
            </span>
          ))}
        </div>
      ))}
      {box('cards', model.places ? 'Word card + place card' : 'Cards',
        model.places ? `Each ${word}'s card and the card of its place, added. These lists go in.` : `Each ${word}'s card. This machine has no place cards.`,
        <Rows names={names} rows={forward.inputs} lit={last} />
      )}
      {model.blocks.flatMap((block, b) => {
        const t = forward.blocks[b]
        const askers = model.everyAsks ? names.map((_, i) => i) : [last]
        const look = box(many ? `Look ${b + 1}` : 'look', many ? `Block ${b + 1}: look` : `Who looks at whom`,
          `Each row is one ${word} asking. The boxes are its look shares: they add to 100%. ${model.mask ? `No ${word} may look at a later one.` : ''}${model.everyAsks ? ' The last row makes the guess.' : ` Only the last ${word} asks in this machine.`}`,
          <>
            {model.heads > 1 && (
              <div className={css.tabs} role="group" aria-label="Which head">
                {Array.from({ length: model.heads }, (_, k) => (
                  <button key={k} type="button" aria-pressed={h === k} onClick={() => setHead(k)}>Head {k + 1}</button>
                ))}
              </div>
            )}
            <div className={css.mapScroll} tabIndex={0} data-scroll>
              <table className={css.looks}>
                <thead>
                  <tr>
                    <td>asks ↓ looks at →</td>
                    {names.map((n, j) => <th key={j} scope="col">{n}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {askers.map((i) => (
                    <tr key={i} className={i === last ? css.litRow : ''}>
                      <th scope="row">{names[i]}</th>
                      {names.map((_, j) => {
                        const s = t.looks[h][i][j]
                        return s === undefined ? (
                          <td key={j} className={css.hidden} aria-label="hidden" />
                        ) : (
                          <td key={j} style={{ background: `color-mix(in srgb, var(--pg-pos) ${Math.round(s * 55)}%, transparent)` }} title={`${names[i]} looks at ${names[j]}: ${percent(s)}`}>
                            {Math.round(s * 100)}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details>
              <summary className={css.note}>The ask of the last {word}, every label and every content</summary>
              <p className={css.note}>ask: what the last {word} is looking for</p>
              <Rows names={[names[last]]} rows={[t.ask[last]]} />
              <p className={css.note}>labels: what each {word} says about itself</p>
              <Rows names={names} rows={t.label} />
              <p className={css.note}>contents: what you get if you look there</p>
              <Rows names={names} rows={t.content} />
              <p className={css.note}>pool of the last {word}: the contents mixed by the look shares</p>
              <Rows names={[names[last]]} rows={[t.looked[last]]} />
            </details>
          </>
        )
        if (!block.think) return [look]
        const think = box(many ? `Think ${b + 1}` : 'think', many ? `Block ${b + 1}: think` : 'Think',
          `The last ${word} works alone: a first grid makes ${block.think[0][0].length} numbers, negative ones become 0, a second grid makes ${model.cards[0].length} again.${block.add ? ' The result is added to what came in.' : ''}`,
          <>
            <p className={css.note}>the middle numbers</p>
            <Rows names={[names[last]]} rows={[t.hidden![last].map((x) => Math.max(0, x))]} />
            <p className={css.note}>the {word}'s list after this block</p>
            <Rows names={[names[last]]} rows={[t.out[last]]} />
          </>
        )
        return [look, think]
      })}
      {box('Final list', 'The list that makes the guess', `${model.lastNorm ? 'Rescaled once more. ' : ''}All the machine knows when it guesses.`,
        <Rows names={[names[last]]} rows={[forward.final]} />
      )}
      {box('scores', 'Scores, then shares', `Each answer card times the final list gives a score. Softmax turns the scores into shares of 100%.`, (
        <>
          <table className={css.scores}>
            <thead>
              <tr><th scope="col">{word}</th><th scope="col">score</th><th scope="col" colSpan={2}>share</th></tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i} className={i === answerIndex ? css.litRow : ''}>
                  <th scope="row">{show(model.tokens[i])}{i === answerIndex ? ' (right)' : ''}</th>
                  <td>{num(forward.scores[i])}</td>
                  <td><span className={css.bar}><span style={{ width: `${(forward.shares[i] * 100).toFixed(2)}%` }} /></span></td>
                  <td>{percent(forward.shares[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {order.length > 8 && (
            <button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'Show only the top 8' : `Show all ${order.length}`}
            </button>
          )}
        </>
      ))}
      {box('guess', 'The guess', `The ${word} with the biggest share.`, (
        <p className={css.guess}>
          <span className={css.guessCh}>{show(model.tokens[forward.guess])}</span>
          <span>{percent(forward.shares[forward.guess])}</span>
        </p>
      ))}
      {answerIndex >= 0 && box('loss', 'How wrong', 'The loss: −ln of the share of the right answer.', (
        <p className={css.guess}>{num(-Math.log(Math.max(forward.shares[answerIndex], 1e-300)), 3)}</p>
      ))}
    </>
  )
}
