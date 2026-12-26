'use client'

import { useState } from 'react'
import type { Forward, Model, Step } from '@/lib/types'
import { answerCards, Cell, Clue, heat, maxAbs, num, percent, show, spoken } from '@/lib/util'
import css from './playground.module.css'

export type Focus = { phase: Step['phase']; letter: number | null; refs: NonNullable<Step['refs']> }

type Props = {
  model: Model
  clue: Clue
  forward: Forward
  focus: Focus | null
  hover: number | null
  selected: Cell | null
  answerIndex: number
  onHover: (letter: number | null) => void
  onSelect: (cell: Cell) => void
  onPhase: (phase: Step['phase']) => void
}

/** Is this number one the current debugger step reads or writes? */
export function isRef(focus: Focus | null, table: NonNullable<Step['refs']>[number]['table'], row?: number, col?: number) {
  return !!focus?.refs.some(
    (r) => r.table === table && (r.row === undefined || row === undefined || r.row === row) && (!r.cols || col === undefined || r.cols.includes(col))
  )
}

export function Pipeline(p: Props) {
  const { model, clue, forward, focus, hover, selected, answerIndex } = p
  const [sorted, setSorted] = useState(true)
  const ids = forward.ids
  const n = ids.length
  const filler = model.pooling === 'join' ? Math.max(0, n - clue.typed) : 0
  const joined = model.pooling === 'join'
  const size = model.clue[0].length
  const answers = answerCards(model)
  const width = forward.pool.length
  const clueMax = maxAbs(model.clue)
  const answerMax = maxAbs(answers)
  const poolMax = maxAbs([forward.pool])

  const lit = (i: number) => (hover === i || (hover === null && focus?.letter === i) ? css.lit : '')
  const on = (...phases: Step['phase'][]) => !!focus && phases.includes(focus.phase)
  const hoverProps = (i: number) => ({ onMouseEnter: () => p.onHover(i), onMouseLeave: () => p.onHover(null) })

  const cells = (set: Cell['set'], row: number, values: number[], max: number, withNumbers: boolean) => (
    <span className={withNumbers ? css.cells : css.swatches}>
      {values.map((v, col) => {
        const real = set === 'answer' && !model.answer ? 'clue' : set
        const isSelected = selected && selected.set === real && selected.row === row && selected.col === col
        const label = `${model.answer ? (set === 'clue' ? 'Clue card' : 'Answer card') : 'Card'} of ${spoken(model.alphabet[row])}, number ${col + 1}: ${num(v)}. Change it.`
        return (
          <button
            key={col}
            type="button"
            className={`${css.cell} ${isSelected ? css.selected : ''} ${isRef(focus, real, row, col) ? css.ref : ''}`}
            style={{ background: heat(v, max) }}
            title={label}
            aria-label={label}
            aria-pressed={!!isSelected}
            onClick={() => p.onSelect({ set: real, row, col })}
          >
            {withNumbers ? num(v) : v < 0 ? '−' : ''}
          </button>
        )
      })}
    </span>
  )

  const head = (step: number, title: string, note: string, phase: Step['phase']) => (
    <header className={css.stageHead}>
      <span className={css.stageNum}>{step}</span>
      <div>
        <h3>{title}</h3>
        <p>{note}</p>
      </div>
      <button type="button" className={css.trace} onClick={() => p.onPhase(phase)} aria-label={`Step through: ${title}`}>
        trace
      </button>
    </header>
  )

  const flow = (lines: [number, number, number][], live: boolean) => (
    <svg className={css.flow} viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
      {lines.map(([from, to, letter], i) => (
        <path
          key={i}
          d={`M ${from} 0 C ${from} 13, ${to} 11, ${to} 24`}
          className={`${css.wire} ${live ? css.wireLive : ''} ${letter >= 0 && lit(letter) ? css.wireLit : ''}`}
        />
      ))}
    </svg>
  )
  const column = (i: number) => ((i + 0.5) / n) * 100
  const columns = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }

  const order = model.alphabet.split('').map((_, i) => i)
  if (sorted) order.sort((a, b) => forward.shares[b] - forward.shares[a])
  const numbersInPool = width <= 8

  return (
    <>
      <p className={css.legend}>
        <span className={css.keyPos} /> above zero <span className={css.keyNeg} /> below zero (marked −). Stronger means further from zero. Press a box on a card to change that weight.
      </p>

      <div className={`${css.stage} ${on('ids') ? css.active : ''}`}>
        {head(1, 'Letters become IDs', 'Each letter has a fixed number: its place in the alphabet, counting from 0.', 'ids')}
        <div className={css.cols} style={columns}>
          {ids.map((id, i) => (
            <div key={i} className={`${css.letterCol} ${lit(id)} ${i < filler ? css.filler : ''}`} {...hoverProps(id)}>
              <span className={css.bigCh}>{show(model.alphabet[id])}</span>
              <span className={css.muted}>ID {id}</span>
              {(i < filler || clue.typed === 0) && <span className={css.muted}>filler</span>}
            </div>
          ))}
        </div>
      </div>
      {flow(ids.map((id, i) => [column(i), column(i), id]), on('cards'))}

      <div className={`${css.stage} ${on('cards', 'update') ? css.active : ''}`}>
        {head(2, `Each ID picks its ${model.answer ? 'clue ' : ''}card`, `A card is a list of ${size} number${size > 1 ? 's' : ''}. These numbers are the weights. (The usual name: embedding.)`, 'cards')}
        <div className={css.cols} style={columns}>
          {ids.map((id, i) => (
            <div key={i} className={`${css.card} ${lit(id)} ${i < filler ? css.filler : ''}`} {...hoverProps(id)}>
              <span className={css.cardName}>{show(model.alphabet[id])}</span>
              {cells('clue', id, model.clue[id], clueMax, size <= 8)}
            </div>
          ))}
        </div>
      </div>
      {flow(ids.map((id, i) => [column(i), joined ? column(i) : 50, id]), on('pool'))}

      <div className={`${css.stage} ${on('pool') ? css.active : ''}`}>
        {head(
          3,
          joined ? 'Join the cards into the pool' : 'Average the cards into the pool',
          joined
            ? 'We put the cards side by side, first letter first. So the order of the letters is kept.'
            : 'For each place, add the numbers of the cards and divide by how many cards. The order of the letters is lost.',
          'pool'
        )}
        <div className={css.pool} style={joined ? columns : undefined}>
          {(joined ? ids.map((_, i) => forward.pool.slice(i * size, (i + 1) * size)) : [forward.pool]).map((part, k) => (
            <span key={k} className={numbersInPool ? css.cells : css.swatches}>
              {part.map((v, i) => (
                <span
                  key={i}
                  className={`${css.cell} ${isRef(focus, 'pool', undefined, k * size + i) ? css.ref : ''}`}
                  style={{ background: heat(v, poolMax) }}
                  title={`Pool number ${k * size + i + 1}: ${num(v, 3)}`}
                >
                  {numbersInPool ? num(v) : v < 0 ? '−' : ''}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
      {flow([[50, 50, -1]], on('scores'))}

      <div className={`${css.stage} ${on('scores', 'shares') ? css.active : ''}`}>
        {head(
          4,
          'Scores, then shares',
          `Multiply each ${model.answer ? 'answer card' : 'card (the same card again)'} with the pool, place by place, and add up: the score. Then turn the scores into shares of 100%. (The usual name: softmax.)`,
          'scores'
        )}
        <button type="button" className={css.link} onClick={() => setSorted(!sorted)}>
          {sorted ? 'Sorted by share. Sort by ID instead' : 'Sorted by ID. Sort by share instead'}
        </button>
        <div className={css.board} role="table" aria-label="Score and share of every letter">
          <div className={css.boardHead} role="row">
            <span role="columnheader">letter</span>
            <span role="columnheader">{model.answer ? 'answer card' : 'card'}</span>
            <span role="columnheader" className={on('scores') ? css.colOn : ''}>score</span>
            <span role="columnheader" className={on('shares') ? css.colOn : ''}>share</span>
          </div>
          {order.map((i) => (
            <div key={i} role="row" className={`${css.boardRow} ${lit(i)} ${i === answerIndex ? css.right : ''}`} {...hoverProps(i)}>
              <span role="cell" className={css.boardCh}>
                {show(model.alphabet[i])}
                <small>{i === answerIndex ? 'right' : i}</small>
              </span>
              <span role="cell">{cells('answer', i, answers[i], answerMax, width <= 4)}</span>
              <span role="cell" className={`${css.mono} ${isRef(focus, 'score', i) ? css.ref : ''}`}>{num(forward.scores[i])}</span>
              <span role="cell" className={`${css.shareCell} ${isRef(focus, 'share', i) || focus?.refs.some((r) => r.table === 'blame' && r.row === i) ? css.ref : ''}`}>
                <span className={css.bar}>
                  <span style={{ width: `${(forward.shares[i] * 100).toFixed(2)}%` }} />
                </span>
                <span className={css.mono}>{percent(forward.shares[i])}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      {flow([[50, 50, forward.guess]], on('guess'))}

      <div className={`${css.stage} ${on('guess') ? css.active : ''}`}>
        {head(5, 'The guess', 'The letter with the biggest share.', 'guess')}
        <p className={`${css.guess} ${lit(forward.guess)}`} {...hoverProps(forward.guess)}>
          <span className={css.guessCh}>{show(model.alphabet[forward.guess])}</span>
          <span>{percent(forward.shares[forward.guess])}</span>
        </p>
      </div>
    </>
  )
}
