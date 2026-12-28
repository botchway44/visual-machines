'use client'

import { tokensOf, unitOf } from '@/lib/vocab'
import { CardName } from './card-name'
import { ReactNode, useEffect, useMemo, useState } from 'react'
import { engine } from '@/lib/engine'
import { Files } from './files'
import { flatten } from '@/lib/debug-tree'
import { Tex } from './tex'
import type { Forward, Model, TokenModel } from '@/lib/types'
import { answerCards, Cell, heat, maxAbs, num, ordinal, percent, spoken } from '@/lib/util'
import css from './lab.module.css'

type Props = {
  model: Model
  models: Model[]
  clue: string
  forward: Forward
  changed: boolean
  selected: Cell | null
  onSelect: (cell: Cell | null) => void
  onLoad: (model: Model) => void
  /** a loaded file of the other kind (attention or transformer) */
  onOther: (model: TokenModel) => void
  onReset: () => void
}

type View = 'card' | 'score' | 'all'

export function Weights(p: Props & {
  /** what goes under the machine's description and above the closer looks */
  between?: ReactNode
}) {
  const { model, forward } = p
  const [view, setView] = useState<View>('card')
  const [letter, setLetter] = useState<number | null>(null)
  const names = tokensOf(model)
  const unit = unitOf(model)
  const row = letter !== null && letter < model.alphabet.length ? letter : forward.ids[forward.ids.length - 1]

  const pickLetter = (label: string) => (
    <label className={css.field}>
      {label}
      <select value={row} onChange={(e) => setLetter(Number(e.target.value))}>
        {names.map((name, i) => (
          <option key={i} value={i}>{spoken(name)}</option>
        ))}
      </select>
    </label>
  )

  return (
    <>
      <label className={css.field}>
        Which machine
        <select
          value={p.models.some((m) => m.id === model.id) ? model.id : ''}
          onChange={(e) => {
            const next = p.models.find((m) => m.id === e.target.value)
            if (next) p.onLoad(next)
          }}
        >
          {!p.models.some((m) => m.id === model.id) && <option value="">{model.name} (yours)</option>}
          {p.models.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      </label>
      <p className={css.note}>{model.about}</p>
      <p className={css.note}>
        {model.alphabet.length} {unit.many} · reads {model.context} · {model.pooling === 'join' ? 'joins' : 'averages'} the cards ·{' '}
        {model.clue[0].length} numbers on a card · {model.answer ? `two cards per ${unit.one}` : `one card per ${unit.one}`}
      </p>
      <button type="button" className={css.btn} onClick={p.onReset} disabled={!p.changed}>
        Reset the weights
      </button>

      {p.between}

      <div className={css.tabs} role="group" aria-label="How to look at the weights">
        {([['card', 'One card'], ['score', 'One score'], ['all', 'All weights']] as const).map(([v, name]) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{name}</button>
        ))}
      </div>
      {view === 'card' && (
        <>
          {pickLetter('Letter')}
          <OneCard {...p} row={row} />
        </>
      )}
      {view === 'score' && (
        <>
          {pickLetter('Score of')}
          <OneScore {...p} row={row} />
        </>
      )}
      {view === 'all' && <AllWeights {...p} />}

      <Files model={model} onLoad={(m) => ('kind' in m ? p.onOther(m) : p.onLoad(m))} />
    </>
  )
}

function Bars({ set, row, from, values, max, selected, onSelect }: { set: Cell['set']; row: number; from: number; values: number[]; max: number; selected: Cell | null; onSelect: (c: Cell) => void }) {
  return (
    <ul className={css.bars}>
      {values.map((v, i) => {
        const col = from + i
        const on = selected?.set === set && selected.row === row && selected.col === col
        return (
          <li key={col}>
            <button type="button" aria-pressed={on} aria-label={`Number ${col + 1}: ${num(v)}. Change it.`} onClick={() => onSelect({ set, row, col })}>
              <span className={css.muted}>{col + 1}</span>
              <span className={css.signed}>
                <span
                  className={v < 0 ? css.neg : css.pos}
                  style={{ width: `${(Math.min(1, Math.abs(v) / max) * 50).toFixed(2)}%`, [v < 0 ? 'right' : 'left']: '50%' }}
                />
              </span>
              <span className={css.mono}>{num(v)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function OneCard({ model, row, selected, onSelect }: Props & { row: number }) {
  const answers = answerCards(model)
  const size = model.clue[0].length
  const groups = model.pooling === 'join' && answers[row].length === size * model.context && model.context > 1
  const answerMax = maxAbs(answers)
  return (
    <>
      <h3 className={css.h3}>{model.answer ? 'Clue card' : 'Card (does both jobs)'}</h3>
      <Bars set="clue" row={row} from={0} values={model.clue[row]} max={maxAbs(model.clue)} selected={selected} onSelect={onSelect} />
      {model.answer && (
        <>
          <h3 className={css.h3}>Answer card</h3>
          {groups ? (
            <div className={css.groups} tabIndex={0} role="group" aria-label="Answer card numbers" data-scroll>
            {Array.from({ length: model.context }, (_, k) => (
              <div key={k}>
                <p className={css.note}>for the {ordinal(k + 1)} {unitOf(model).one}</p>
                <Bars set="answer" row={row} from={k * size} values={answers[row].slice(k * size, (k + 1) * size)} max={answerMax} selected={selected} onSelect={onSelect} />
              </div>
            ))}
            </div>
          ) : (
            <Bars set="answer" row={row} from={0} values={answers[row]} max={answerMax} selected={selected} onSelect={onSelect} />
          )}
        </>
      )}
    </>
  )
}

function OneScore({ model, row, clue, forward }: Props & { row: number }) {
  // The engine does the sums. We only pick out the steps that belong to this letter's score.
  const steps = useMemo(() => {
    const nodes = flatten(engine.trace(model, clue))
    const main = nodes.find((n) => n.step.phase === 'scores' && n.step.letter === row)
    return main ? nodes.slice(main.index, main.end).map((n) => n.step) : []
  }, [model, clue, row])
  const card = answerCards(model)[row]
  const strip = (name: string, values: number[]) => {
    const max = maxAbs([values])
    return (
      <div>
        <p className={css.note}>{name}</p>
        <div className={css.swatches}>
          {values.map((v, i) => (
            <span key={i} className={css.cell} style={{ background: heat(v, max) }} title={`${i + 1}: ${num(v, 3)}`}>{v < 0 ? '−' : ''}</span>
          ))}
        </div>
      </div>
    )
  }
  return (
    <>
      {strip('the pool', forward.pool)}
      {strip(`${model.answer ? 'answer card' : 'card'} of ${spoken(tokensOf(model)[row])}`, card)}
      <p className={css.note}>
        Multiply the two lists place by place, then add up. Score <b className={css.mono}>{num(forward.scores[row])}</b>, share{' '}
        <b className={css.mono}>{percent(forward.shares[row])}</b>.
      </p>
      {steps.slice(0, 1).map((s) => (
        <div key={s.id}>
          {s.formula && <Tex tex={s.formula} />}
          {s.numbers && <Tex tex={s.numbers} />}
        </div>
      ))}
      {steps.length > 1 && (
        <details>
          <summary className={css.note}>Each part ({steps.length - 1})</summary>
          {steps.slice(1).map((s) => (
            <div key={s.id}>
              <p className={css.note}>{s.title}</p>
              {s.numbers && <Tex tex={s.numbers} />}
            </div>
          ))}
        </details>
      )}
    </>
  )
}

function AllWeights({ model, forward, selected, onSelect }: Props) {
  const [opened, setOpened] = useState(false)
  const [byShare, setByShare] = useState(false)
  const tables: [Cell['set'], string, number[][]][] = model.answer
    ? [['clue', 'Clue cards', model.clue], ['answer', 'Answer cards', model.answer]]
    : [['clue', 'Cards', model.clue]]
  const count = tables.reduce((a, t) => a + t[2].length * t[2][0].length, 0)
  const max = Math.max(...tables.map((t) => maxAbs(t[2])))
  if (!opened) {
    return (
      <button type="button" className={css.btn} onClick={() => setOpened(true)}>
        Show all {count} weights
      </button>
    )
  }
  const order = Array.from(model.alphabet).map((_, i) => i)
  if (byShare) order.sort((a, b) => forward.shares[b] - forward.shares[a])
  return (
    <>
      <p className={css.note}>
        One colour scale for all: the strongest colour means {num(max)} or −{num(max)}. A thin gap after every 8 numbers.
      </p>
      <label className={css.check}>
        <input type="checkbox" checked={byShare} onChange={(e) => setByShare(e.target.checked)} /> Sort rows by share
      </label>
      {tables.map(([set, name, table]) => (
        <div key={set}>
          <h3 className={css.h3}>{name}</h3>
          <div className={css.mapScroll}>
            {order.map((row) => (
              <div key={row} className={css.heatRow}>
                <span className={css.mono}><CardName t={tokensOf(model)[row]} /></span>
                {table[row].map((v, col) => (
                  <button
                    key={col}
                    type="button"
                    tabIndex={col === 0 ? 0 : -1}
                    className={`${col % 8 === 7 ? css.gap : ''} ${selected?.set === set && selected.row === row && selected.col === col ? css.selected : ''}`}
                    style={{ background: heat(v, max) }}
                    aria-label={`${spoken(tokensOf(model)[row])}, number ${col + 1}: ${num(v)}`}
                    title={`${spoken(tokensOf(model)[row])} ${col + 1}: ${num(v)}`}
                    onClick={() => onSelect({ set, row, col })}
                    onKeyDown={(e) => {
                      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                      if (!d) return
                      e.preventDefault()
                      const to = (d > 0 ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling) as HTMLElement | null
                      to?.focus()
                    }}
                  >
                    {v < 0 ? '−' : ''}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  )
}

/** A small bar under the screen for changing the one weight that was pressed. */
export function WeightEditor({ model, cell, onChange, onClose }: { model: Model; cell: Cell; onChange: (v: number) => void; onClose: () => void }) {
  const table = cell.set === 'answer' ? model.answer : model.clue
  const value = table?.[cell.row]?.[cell.col]
  const [draft, setDraft] = useState<string | null>(null)
  useEffect(() => setDraft(null), [cell.set, cell.row, cell.col])
  if (value === undefined) return null
  const reach = Math.max(3, Math.ceil(maxAbs(table!)))
  const letter = spoken(tokensOf(model)[cell.row])
  const card = !model.answer ? 'card' : cell.set === 'clue' ? 'clue card' : 'answer card'
  return (
    <div className={css.editor} role="group" aria-label="Change one weight" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <p>
        Number {cell.col + 1} on the {card} of <b className={css.mono}>{letter}</b> is <b className={css.mono}>{num(value, 3)}</b>.{' '}
        {cell.set === 'answer' ? `It is used for the score of ${letter}.` : `It is used when ${letter} is in the clue${model.answer ? '' : ', and for its score'}.`}
      </p>
      <input type="range" min={-reach} max={reach} step={0.05} value={value} aria-label="Weight" onChange={(e) => { setDraft(null); onChange(Number(e.target.value)) }} />
      <input
        type="number"
        step={0.1}
        aria-label="Weight as a number"
        value={draft ?? Number(value.toFixed(3))}
        onChange={(e) => {
          setDraft(e.target.value)
          const v = Number(e.target.value)
          if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(v)
        }}
        onBlur={() => setDraft(null)}
      />
      <button type="button" className={css.btn} onClick={onClose}>Done</button>
    </div>
  )
}
