'use client'

// The whole machine on one page, pulled in from the side: every stage, joined by arrows, all live.

import { unitValues } from '@/lib/vocab'
import { tokensOf } from '@/lib/vocab'
import { CardName } from './card-name'
import { Fragment, ReactNode, useEffect, useRef, useState } from 'react'
import type { TokenForward } from '@/lib/tokens'
import type { Forward, Model, TokenModel } from '@/lib/types'
import { answerCards, heat, maxAbs, num, percent, spoken } from '@/lib/util'
import css from './lab.module.css'

/** the letter or word whose path is lit */
type Hot = { id: number | null; set: (id: number | null) => void }

export type FlowStage = {
  /** the walk-through part it belongs to */
  key: string
  title: string
  /** what the arrow into this box does */
  arrow?: string
  body: (hot: Hot) => ReactNode
}

/** Point at it, focus it or tap it to light its path. */
function Tag({ hot, id, name, className = '', children }: { hot: Hot; id: number; name: string; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`${css.tag2} ${hot.id === id ? css.hot : ''} ${className}`}
      aria-label={name}
      aria-pressed={hot.id === id}
      onPointerEnter={(e) => e.pointerType === 'mouse' && hot.set(id)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && hot.set(null)}
      onClick={() => hot.set(id)}
    >
      {children}
    </button>
  )
}

function Cells({ values, max, lit }: { values: number[]; max?: number; lit?: boolean }) {
  const top = max ?? maxAbs([values])
  return (
    <span className={`${css.flowCells} ${lit ? css.hot : ''}`} style={{ gridTemplateColumns: `repeat(${Math.min(8, values.length)}, minmax(0, 1fr))` }}>
      {values.map((v, i) => (
        <i key={i} data-heat="" style={{ background: heat(v, top) }} title={`number ${i + 1}: ${num(v)}`}>{num(v, 1)}</i>
      ))}
    </span>
  )
}

const best = (shares: number[], n = 5) => shares.map((_, i) => i).sort((a, b) => shares[b] - shares[a]).slice(0, n)

/** Scores, shares and the pick look the same on every machine. */
function ending(tokens: string[], cards: number[][], scores: number[], shares: number[], picked: number, into: string): FlowStage[] {
  const top = best(shares)
  const max = maxAbs(cards)
  const rows = (hot: Hot) => (hot.id !== null && !top.includes(hot.id) ? [...top, hot.id] : top)
  const line = (hot: Hot, j: number, rest: ReactNode) => (
    <Tag key={j} hot={hot} id={j} name={`${spoken(tokens[j])}, score ${num(scores[j])}, share ${percent(shares[j])}`} className={css.flowRow}>
      <b><CardName t={tokens[j]} /></b>
      {rest}
    </Tag>
  )
  return [
    { key: 'scores', title: 'Answer cards (top 5)', arrow: into, body: (hot) => rows(hot).map((j) => line(hot, j, <Cells values={cards[j]} max={max} />)) },
    { key: 'scores', title: 'Scores', arrow: 'multiply and add', body: (hot) => rows(hot).map((j) => line(hot, j, <span>{num(scores[j])}</span>)) },
    {
      key: 'shares', title: 'Shares', arrow: 'e to the score, divide',
      body: (hot) => rows(hot).map((j) => line(hot, j, (
        <>
          <span className={css.bar}><span style={{ width: `${(shares[j] * 100).toFixed(2)}%` }} /></span>
          <span>{percent(shares[j])}</span>
        </>
      ))),
    },
    {
      key: 'pick', title: 'Pick', arrow: 'take one',
      body: (hot) => (
        <Tag hot={hot} id={picked} name={`The pick is ${spoken(tokens[picked])}`} className={css.flowPick}>
          <CardName t={tokens[picked]} /> <small>{percent(shares[picked])}</small>
        </Tag>
      ),
    },
  ]
}

const chips = (hot: Hot, tokens: string[], ids: number[]) => (
  <div className={css.flowChips}>
    {ids.map((id, p) => (
      <Tag key={p} hot={hot} id={id} name={`Place ${p + 1}: ${spoken(tokens[id])}, ID ${id}`}>
        <b><CardName t={tokens[id]} /></b>
        <small>{id}</small>
      </Tag>
    ))}
  </div>
)

const lines = (hot: Hot, tokens: string[], ids: number[], lists: number[][]) => {
  const max = maxAbs(lists)
  return ids.map((id, p) => (
    <Tag key={p} hot={hot} id={id} name={`Place ${p + 1}: ${spoken(tokens[id])}`} className={css.flowRow}>
      <b><CardName t={tokens[id]} /></b>
      <Cells values={lists[p]} max={max} />
    </Tag>
  ))
}

export function cardFlow(model: Model, forward: Forward, picked: number): FlowStage[] {
  const tokens = tokensOf(model)
  const ids = forward.ids
  const size = model.clue[0].length
  const join = model.pooling === 'join'
  return [
    { key: 'letters', title: `${unitValues(model).Units} typed`, body: (hot) => chips(hot, tokens, ids) },
    { key: 'cards', title: model.answer ? 'Clue cards' : 'Cards', arrow: 'look up', body: (hot) => lines(hot, tokens, ids, ids.map((id) => model.clue[id])) },
    {
      key: 'pool', title: 'Pool', arrow: join ? 'join' : 'average',
      body: (hot) =>
        join ? (
          ids.map((id, p) => <Cells key={p} values={forward.pool.slice(p * size, (p + 1) * size)} max={maxAbs([forward.pool])} lit={hot.id === id} />)
        ) : (
          <Cells values={forward.pool} lit={hot.id !== null && ids.includes(hot.id)} />
        ),
    },
    ...ending(tokens, answerCards(model), forward.scores, forward.shares, picked, model.answer ? 'bring the answer cards' : 'use the cards again'),
  ]
}

export function tokenFlow(model: TokenModel, f: TokenForward, picked: number): FlowStage[] {
  const tokens = model.tokens
  const ids = f.ids
  const last = ids.length - 1
  const many = model.blocks.length > 1
  const stages: FlowStage[] = [
    { key: 'ids', title: model.unit === 'word' ? 'Words typed' : 'Letters typed', body: (hot) => chips(hot, tokens, ids) },
    { key: 'cards', title: model.places ? 'Word card + place card' : 'Cards', arrow: 'look up', body: (hot) => lines(hot, tokens, ids, f.inputs) },
  ]
  model.blocks.forEach((block, b) => {
    const t = f.blocks[b]
    const of = many ? `, block ${b + 1}` : ''
    stages.push(
      {
        key: `b${b + 1}-look`, title: `Who the last one looks at${of}`, arrow: 'ask and label',
        body: (hot) =>
          ids.map((id, p) => {
            const share = t.looks.reduce((a, head) => a + head[last][p], 0) / model.heads
            return (
              <Tag key={p} hot={hot} id={id} name={`${spoken(tokens[id])}: ${percent(share)} of the looking`} className={css.flowRow}>
                <b><CardName t={tokens[id]} /></b>
                <span className={css.bar}><span style={{ width: `${(share * 100).toFixed(2)}%` }} /></span>
                <span>{Math.round(share * 100)}%</span>
              </Tag>
            )
          }),
      },
      { key: `b${b + 1}-mix`, title: `The mix${of}`, arrow: 'mix the contents', body: () => <Cells values={t.looked[last]} /> }
    )
    if (block.add) stages.push({ key: `b${b + 1}-add`, title: `Added${of}`, arrow: 'add to what came in', body: () => <Cells values={t.middle[last]} /> })
    if (block.think) stages.push({ key: `b${b + 1}-think`, title: `After thinking${of}`, arrow: 'think', body: () => <Cells values={t.out[last]} /> })
  })
  return [...stages, ...ending(tokens, model.answers, f.scores, f.shares, picked, model.lastNorm ? 'rescale, bring the answer cards' : 'bring the answer cards')]
}

export function useNarrow() {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const q = window.matchMedia('(max-width: 640px)')
    const see = () => setNarrow(q.matches)
    see()
    q.addEventListener('change', see)
    return () => q.removeEventListener('change', see)
  }, [])
  return narrow
}

export function Flow({ stages, current, onGo }: { stages: FlowStage[]; current: string | null; onGo: (key: string) => void }) {
  const [id, set] = useState<number | null>(null)
  const hot = { id, set }
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <ol className={css.flowList} ref={box}>
      {stages.map((s, i) => (
        <Fragment key={i}>
          {s.arrow && (
            <li className={css.arrow}>
              <svg viewBox="0 0 16 28" width="16" height="28" aria-hidden="true">
                <path d="M8 0v24" />
                <path d="M2 18l6 7 6-7" />
              </svg>
              <span>{s.arrow}</span>
            </li>
          )}
          <li className={`${css.flowBox} ${s.key === current ? css.here : ''}`} aria-current={s.key === current ? 'step' : undefined}>
            <button type="button" className={css.flowTitle} onClick={() => onGo(s.key)}>
              {s.title}
              <span aria-hidden="true">›</span>
            </button>
            {s.body(hot)}
          </li>
        </Fragment>
      ))}
    </ol>
  )
}

/** The side panel on a wide screen. Its left edge drags, and takes the arrow keys. */
export function FlowSide({ width, onWidth, onClose, children }: { width: number; onWidth: (w: number) => void; onClose: () => void; children: ReactNode }) {
  const limit = (w: number) => Math.max(240, Math.min(Math.max(240, window.innerWidth - 320), 640, w))
  const drag = useRef(false)
  return (
    <aside className={css.flowSide} style={{ width }} aria-label="The whole flow" data-flow="">
      <div
        className={css.grip}
        role="separator"
        aria-orientation="vertical"
        aria-label="Width of the flow panel. Use the left and right arrow keys."
        aria-valuenow={width}
        aria-valuemin={240}
        aria-valuemax={640}
        tabIndex={0}
        onPointerDown={(e) => {
          drag.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => drag.current && onWidth(limit(window.innerWidth - e.clientX))}
        onPointerUp={() => (drag.current = false)}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowLeft' ? 32 : e.key === 'ArrowRight' ? -32 : 0
          if (!by) return
          e.preventDefault()
          onWidth(limit(width + by))
        }}
      />
      <div className={css.flowIn}>
        <header className={css.modalHead}>
          <h2>The whole flow</h2>
          <button type="button" className={css.closeX} aria-label="Close" onClick={onClose}>×</button>
        </header>
        {children}
      </div>
    </aside>
  )
}
