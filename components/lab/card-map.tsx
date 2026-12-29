'use client'

import { tokensOf } from '@/lib/vocab'
import { useFaceOf } from './card-name'
import { useRef, useState } from 'react'
import type { Forward, Model } from '@/lib/types'
import { answerCards, Cell, num, setWeight, show, spoken } from '@/lib/util'
import css from './lab.module.css'

type Props = {
  model: Model
  forward: Forward
  hover: number | null
  onHover: (letter: number | null) => void
  onModel: (model: Model) => void
}

/** For cards with 2 numbers: every card is a point on a flat map. */
export function CardMap({ model, forward, hover, onHover, onModel }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const faceOf = useFaceOf()
  const drag = useRef<{ cell: Cell; extent: number } | null>(null)
  const [frozen, setFrozen] = useState<number | null>(null)
  if (model.clue[0].length !== 2) {
    return <p className={css.note}>A flat map can only show cards with 2 numbers. These cards have {model.clue[0].length}, so there is no map.</p>
  }
  const answers = answerCards(model)
  const names = tokensOf(model)
  const flat = forward.pool.length === 2 // answer cards and pool live on the same map
  const two = !!model.answer && flat

  let reach = 1
  for (const row of model.clue) reach = Math.max(reach, Math.abs(row[0]), Math.abs(row[1]))
  if (flat) for (const row of answers) reach = Math.max(reach, Math.abs(row[0]), Math.abs(row[1]))
  const extent = frozen ?? reach * 1.15
  const x = (v: number) => 200 + (v / extent) * 184
  const y = (v: number) => 200 - (v / extent) * 184

  const move = (cell: Cell, a: number, b: number) => {
    const round = (v: number) => Math.round(v * 1000) / 1000
    onModel(setWeight(setWeight(model, { ...cell, col: 0 }, round(a)), { ...cell, col: 1 }, round(b)))
  }

  const pointer = (e: React.PointerEvent) => {
    const at = drag.current
    const el = svg.current
    if (!at || !el) return
    const box = el.getBoundingClientRect()
    const limit = (v: number) => Math.max(-at.extent, Math.min(at.extent, v))
    const a = ((((e.clientX - box.left) / box.width) * 400 - 200) / 184) * at.extent
    const b = ((200 - ((e.clientY - box.top) / box.height) * 400) / 184) * at.extent
    move(at.cell, limit(a), limit(b))
  }

  const stop = () => {
    drag.current = null
    setFrozen(null)
  }

  const points = (set: Cell['set'], table: number[][]) =>
    table.map((row, i) => {
      const used = set === 'clue' && forward.ids.includes(i)
      const cell: Cell = { set, row: i, col: 0 }
      const name = `${set === 'answer' ? 'Answer card' : model.answer ? 'Clue card' : 'Card'} of ${spoken(names[i])}`
      return (
        <g
          key={set + i}
          className={`${css.point} ${set === 'answer' ? css.pointAnswer : ''} ${used ? css.pointUsed : ''} ${hover === i ? css.pointLit : ''}`}
          transform={`translate(${x(row[0])} ${y(row[1])})`}
          tabIndex={0}
          role="button"
          aria-label={`${name}: ${num(row[0])}, ${num(row[1])}. Move with the arrow keys.`}
          onMouseEnter={() => onHover(i)}
          onMouseLeave={() => onHover(null)}
          onFocus={() => onHover(i)}
          onBlur={() => onHover(null)}
          onPointerDown={(e) => {
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { cell, extent }
            setFrozen(extent)
          }}
          onPointerMove={pointer}
          onPointerUp={stop}
          onPointerCancel={stop}
          onKeyDown={(e) => {
            const by: Record<string, [number, number]> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }
            const d = by[e.key]
            if (!d) return
            e.preventDefault()
            move(cell, row[0] + d[0], row[1] + d[1])
          }}
        >
          <title>{`${name}: ${num(row[0])}, ${num(row[1])}`}</title>
          <circle r={10} />
          {faceOf(names[i]) ? <image href={faceOf(names[i])} x={-9} y={-9} width={18} height={18} /> : <text dy="0.35em">{show(names[i])}</text>}
        </g>
      )
    })

  return (
    <div className={css.map}>
      <p className={css.note}>
        Each card has 2 numbers, so it is a point: first number left to right, second number down to up. Drag a point and watch the shares change.
      </p>
      <svg ref={svg} viewBox="0 0 400 400" className={css.mapSvg}>
        <defs>
          <marker id="pg-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" className={css.arrowHead} />
          </marker>
        </defs>
        <line x1={0} x2={400} y1={200} y2={200} className={css.axis} />
        <line y1={0} y2={400} x1={200} x2={200} className={css.axis} />
        <text x={396} y={194} textAnchor="end" className={css.axisText}>{num(extent, 1)}</text>
        <text x={206} y={13} className={css.axisText}>{num(extent, 1)}</text>
        {flat && <line x1={200} y1={200} x2={x(forward.pool[0])} y2={y(forward.pool[1])} className={css.poolArrow} markerEnd="url(#pg-arrow)" />}
        {points('clue', model.clue)}
        {two && points('answer', answers)}
      </svg>
      <p className={css.note}>
        ● {model.answer ? 'clue card' : 'card'} (dark when it is in the clue now){two ? ' · ○ answer card' : ''}
        {flat
          ? ' · the arrow is the pool. A card far along the arrow gets a high score; a card behind it gets a low one. A longer arrow makes the differences bigger.'
          : ` · The pool here has ${forward.pool.length} numbers (the cards are joined), so the pool and the scores cannot be drawn on this map.`}
      </p>
    </div>
  )
}
