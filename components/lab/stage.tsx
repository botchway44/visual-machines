'use client'

// The moving pictures of the walk-through. Everything here can be touched, and everything
// follows the numbers at once. The styles switch the movement off for people who ask for less.

import { CardName, useFaceOf } from './card-name'
import { CSSProperties, PointerEvent, ReactNode, useEffect, useRef, useState, createContext, useId } from 'react'
import { heat, maxAbs, num, percent, pickAt, spoken } from '@/lib/util'
import { AllCards } from './all-cards'
import { useMore } from './more'
import css from './lab.module.css'

/** Delays one item of an entrance, so things arrive one after another. */
export const step = (i: number) => ({ '--i': Math.min(i, 24) }) as CSSProperties

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A number that counts to its new value. */
export function Count({ value, text = (v: number) => num(v) }: { value: number; text?: (v: number) => string }) {
  const [shown, setShown] = useState(value)
  const from = useRef(0)
  useEffect(() => {
    if (still()) {
      from.current = value
      setShown(value)
      return
    }
    const start = from.current
    const began = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 600)
      from.current = start + (value - start) * (1 - (1 - t) ** 3)
      setShown(from.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{text(shown)}</>
}

const clamp = (v: number) => Math.round(Math.max(-10, Math.min(10, v)) * 100) / 100

/** the speed chosen at the bottom of the walk-through, shared with the animations inside a part */
/** true where every step is on one page: nothing starts to move until it is asked to */
export const StillContext = createContext(false)
export const SpeedContext = createContext<[number, (speed: number) => void]>([1, () => {}])

/** How far Play has come in the step on the screen, in milliseconds at ×1. A pause keeps it. */
export type Clock = { key: string; ms: number }
/** Play in the training walk-through. "on": the sums go on by themselves. "paused": they stand still where they
 *  are. "off": the reader goes by hand, and a sum is written out once. `brief`: one sum of every step is enough. */
export const PlayContext = createContext<{ mode: 'on' | 'paused' | 'off'; clock: Clock; brief: boolean }>({ mode: 'off', clock: { key: '', ms: 0 }, brief: false })

/** A number you can change: drag it left or right, press it to type, or use the arrow keys. */
export function Dial({ value, max, label, onChange, under }: { value: number; max: number; label: string; onChange?: (v: number) => void; under?: ReactNode }) {
  const drag = useRef<{ x: number; value: number; moved: boolean } | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const body = (
    <>
      <span>{num(value)}</span>
      {under && <small>{under}</small>}
    </>
  )
  if (!onChange) return <span className={css.dial} style={{ background: heat(value, max) }} title={label}>{body}</span>
  const done = (keep: boolean) => {
    const v = Number((draft ?? '').replace('−', '-').replace(',', '.'))
    if (keep && draft?.trim() && Number.isFinite(v)) onChange(Math.max(-1000, Math.min(1000, v)))
    setDraft(null)
  }
  if (draft !== null)
    return (
      <input
        className={`${css.dial} ${css.dialInput}`}
        autoFocus
        inputMode="text"
        aria-label={`${label}. Type a number.`}
        value={draft}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          done(e.key === 'Enter')
          requestAnimationFrame(() => box.current?.focus())
        }}
      />
    )
  const type = () => setDraft(String(Number(value.toFixed(3))))
  return (
    <span
      ref={box}
      className={`${css.dial} ${css.dialLive}`}
      style={{ background: heat(value, max) }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={Math.min(-10, clamp(value))}
      aria-valuemax={Math.max(10, clamp(value))}
      aria-valuenow={clamp(value)}
      title="Drag, or press to type a number"
      onPointerDown={(e: PointerEvent<HTMLSpanElement>) => {
        drag.current = { x: e.clientX, value, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 4)) return
        d.moved = true
        onChange(clamp(d.value + (e.clientX - d.x) / 40))
      }}
      onPointerUp={(e) => {
        const d = drag.current
        drag.current = null
        if (d && !d.moved) {
          e.preventDefault()
          type()
        }
      }}
      onPointerCancel={() => (drag.current = null)}
      // the press that opens the box must not take the focus back from it
      onMouseDown={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          type()
          return
        }
        const by = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 1, PageDown: -1 }[e.key]
        if (by === undefined) return
        e.preventDefault()
        onChange(clamp(value + by))
      }}
    >
      {body}
    </span>
  )
}

/** Change any row of a table of weights: every letter, every word, every row of a grid. */
export function Editor({ title, note, names, rows, onChange, onReset }: {
  title: string
  note?: string
  names: string[]
  rows: number[][]
  onChange: (row: number, col: number, v: number) => void
  /** the row that matters at this step */
  first?: number
  /** there when something was changed */
  onReset?: () => void
}) {
  return (
    <section className={`${css.block} ${css.editBox}`} style={{ ['--n' as string]: rows[0].length }}>
      <h2>✎ {title}</h2>
      <p className={css.note}>{note ?? 'One row for each. Drag a number, or press it and type.'} The scores and shares change at once.</p>
      <AllCards tokens={names} cards={rows} name={title} groups={rows[0].length > 8 ? 8 : rows[0].length} onChange={onChange} />
      {onReset && <button type="button" className={css.btn} onClick={onReset}>Put all weights back</button>}
    </section>
  )
}

export type Node = {
  name: string
  /** what is drawn for the name, when that is more than its letters */
  label?: ReactNode
  /** shown in the box; drag to change it when onChange is there */
  value: number
  text?: string
  onChange?: (v: number) => void
  /** the name under which this number glides here from the step before */
  moves?: string
}

export type Wire = { from: number; to: number; weight: number; said?: string }

/** a colour of its own for each row, far from its neighbours' */
const own = (i: number) => `hsl(${(212 + i * 137.5) % 360} 68% 60%)`

/** Two columns of boxes and the lines between them. A thick, strongly coloured line is a big number; blue or grey is its sign.
 *  Point at a box to see only its lines. */
export function Wires({ left, right, wires, leftTitle, rightTitle, beside: second, besideTitle, focus, byRow, longest, trace }: {
  left: Node[]
  right: Node[]
  wires: Wire[]
  leftTitle: ReactNode
  rightTitle: string
  /** a second column next to the left one: what each left number is multiplied with. Left out where the lines
   *  would have no room beside it, as with long words on a phone */
  beside?: Node[]
  besideTitle?: ReactNode
  /** the right box whose lines are lit while nothing is pointed at */
  focus?: number
  /** colour each line by the left box it starts at, so that it can be followed */
  byRow?: boolean
  /** letters in the longest name the right side can come to show, so that the columns stay where they are */
  longest?: number
  /** joins these rows with the sum boxes and table that hold the same multiplications */
  trace?: string
}) {
  const id = useId()
  const group = trace ?? id
  // a row is one multiplication when two numbers stand side by side, or when its line runs straight across
  const straight = wires.every((w) => w.from === w.to)
  const term = (i: number | string) => (second || straight ? `${group}:${i}` : undefined)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hot, setHot] = useState<{ side: 'from' | 'to'; i: number } | null>(null)
  useEffect(() => {
    const el = box.current!
    const see = new ResizeObserver(() => setWidth(el.clientWidth))
    see.observe(el)
    return () => see.disconnect()
  }, [])

  const long = Math.max(left.length, right.length)
  const [limit, more] = useMore(long, 16, 16, 'rows', 0)
  const lefts = left.slice(0, limit)
  const rights = right.slice(0, limit)
  const rows = Math.max(lefts.length, rights.length)
  const gap = rows > 24 ? 22 : rows > 16 ? 24 : 36
  const height = rows * gap
  const y = (n: number, i: number) => ((i + 0.5) * height) / n
  const node = Math.min(120, Math.max(84, width * 0.24))
  // names on the left, such as “noodle soup 8”, are read whole too
  const start = Math.max(node, Math.min(width * 0.42, 78 + 7 * Math.max(0, ...left.map((n) => n.name.length))))
  // words on the right are given the room to be read whole
  const end = Math.max(node, Math.min(width * 0.48, 64 + 11 * (longest ?? Math.max(0, ...rights.map((n) => n.name.length)))))
  const top = maxAbs([wires.map((w) => w.weight)])
  const lit = (w: Wire) => (hot ? w[hot.side] === hot.i : focus === undefined || w.to === focus)
  const said = hot ? wires.filter(lit).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0]?.said : undefined

  const beside = width && width - start - end - 74 < 60 ? undefined : second
  const extra = beside ? 74 : 0
  const column = (list: Node[], side: 'from' | 'to', wide = side === 'to' ? end : start) => {
    const max = maxAbs([list.map((n) => n.value)])
    return (
      <div className={css.wireCol} style={{ width: wide, height }}>
        {list.map((n, i) => (
          <div
            key={i}
            data-term={side === 'from' || straight ? term(i) : undefined}
            className={`${css.wireNode} ${hot?.side === side && hot.i === i ? css.hot : ''} ${side === 'to' && focus === i ? css.focused : ''}`}
            style={{ top: y(list.length, i) - (gap - 4) / 2, height: gap - 4, ...step(i) }}
            onPointerEnter={() => setHot({ side, i })}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}
            onPointerDown={() => setHot({ side, i })}
            onFocus={() => setHot({ side, i })}
            onBlur={() => setHot(null)}
            tabIndex={n.onChange ? -1 : 0}
          >
            <b>{n.label ?? n.name}</b>
            {n.text !== undefined ? (
              <span className={css.dial} data-heat="" style={byRow && side === 'from' ? { borderColor: own(i), background: `color-mix(in srgb, ${own(i)} 30%, transparent)` } : { background: heat(n.value, max) }}>{n.text}</span>
            ) : (
              <span className={css.moves} style={n.moves ? { viewTransitionName: n.moves } : undefined}>
                <Dial value={n.value} max={max} label={`${n.name}: ${num(n.value)}`} onChange={n.onChange} />
              </span>
            )}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className={`${css.wires} ${beside ? css.paired : ''}`}>
      {/* each heading sits over its own column of boxes */}
      <div className={css.wireTitles}>
        <span className={css.wireHead} style={{ width: start }}><span>{leftTitle}</span></span>
        {beside && <span className={css.wireHead} style={{ width: extra }}><span>{besideTitle}</span></span>}
        <span className={`${css.wireHead} ${css.wireHeadEnd}`} style={{ width: end }}><span>{rightTitle}</span></span>
      </div>
      <div className={css.wireBox} ref={box}>
        {column(lefts, 'from')}
        {beside && column(beside.slice(0, limit), 'from', extra)}
        <svg width={Math.max(0, width - start - end - extra)} height={height} aria-hidden="true">
          {width > 0 && wires.filter((w) => w.from < lefts.length && w.to < rights.length).map((w, i) => {
            const span = width - start - end - extra
            const a = y(lefts.length, w.from)
            const b = y(rights.length, w.to)
            const size = Math.abs(w.weight) / top
            return (
              <path
                key={i}
                data-term={term(straight || focus === undefined || w.to === focus ? w.from : 'x')}
                d={`M 0 ${a} C ${span / 2} ${a}, ${span / 2} ${b}, ${span} ${b}`}
                className={`${css.line} ${w.weight < 0 ? css.lineNeg : css.linePos}`}
                
                style={{ stroke: `color-mix(in srgb, ${byRow ? own(w.from) : `var(${w.weight < 0 ? '--pg-neg' : '--pg-pos'})`} ${Math.round(20 + size * 80)}%, var(--color-paper))`, strokeWidth: 0.6 + size * 6, opacity: lit(w) ? 1 : 0.06 }}
              />
            )
          })}
        </svg>
        {column(rights, 'to')}
      </div>
      {more}
      <p className={css.note} aria-live="polite">
        {said ?? `${byRow ? 'Each row on the left has its own colour. A thick, strong line is a big number.' : 'Thick, strong line: a big number. Grey line: below zero.'} Point at a box, or tap it, to see only its lines.`}
      </p>
    </div>
  )
}

/** Signed bars, one for every place in a list. */
export function Columns({ title, values, max, mode }: { title: string; values: number[]; max?: number; mode?: 'drop' | 'fly' }) {
  const top = max ?? maxAbs([values])
  return (
    <div className={css.columnsRow}>
      <p>{title}</p>
      <div className={`${css.columns} ${mode === 'fly' ? css.fly : ''}`} role="img" aria-label={`${title}: ${values.map((v) => num(v)).join(', ')}`}>
        {values.map((v, i) => (
          <span key={i} title={`${i + 1}: ${num(v)}`} style={step(i)}>
            <i
              className={`${v < 0 ? css.colNeg : css.colPos} ${mode === 'drop' && v < 0 ? css.vanish : ''}`}
              style={{ height: `${((Math.abs(v) / top) * 50).toFixed(2)}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  )
}

/** All the shares side by side make one line from 0 to 1. A marker drops on the pick. */
export function Ruler({ tokens, shares, picked, onPick, drop }: {
  tokens: string[]
  shares: number[]
  picked: number
  onPick: (j: number) => void
  /** show the marker, at this place between 0 and 1 */
  drop: number | null
}) {
  const middle = shares.slice(0, picked).reduce((a, b) => a + b, 0) + shares[picked] / 2
  const at = drop !== null && pickAt(shares, drop) === picked ? drop : middle
  const faceOf = useFaceOf()
  /** what fits in a piece of the line: a picture needs less room than a letter does */
  const piece = (t: string, s: number) => {
    const src = faceOf(t)
    // eslint-disable-next-line @next/next/no-img-element
    if (src) return s > 0.032 && <img className={css.face} src={src} alt="" />
    return s > 0.05 && <CardName t={t} />
  }
  return (
    <div className={css.rulerWrap}>
      <div className={css.marker} style={{ left: `${(at * 100).toFixed(2)}%`, visibility: drop === null ? 'hidden' : 'visible' }} aria-hidden="true">
        <b key={picked}><CardName t={tokens[picked]} /></b>
        <span>▼</span>
      </div>
      <div className={css.ruler}>
        {shares.map((s, j) => (
          <button
            key={j}
            type="button"
            tabIndex={s > 0.02 ? 0 : -1}
            className={j === picked ? css.picked : ''}
            style={{ width: `${(s * 100).toFixed(3)}%` }}
            title={`${spoken(tokens[j])}: ${percent(s)}`}
            aria-label={`${spoken(tokens[j])}: ${percent(s)}. Pick it.`}
            aria-pressed={j === picked}
            onClick={() => onPick(j)}
          >
            {piece(tokens[j], s)}
          </button>
        ))}
      </div>
      <div className={css.ends} aria-hidden="true"><span>0</span><span>1</span></div>
    </div>
  )
}
