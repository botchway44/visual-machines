'use client'

import { RefObject, useEffect, useLayoutEffect, useState } from 'react'
import { num } from '@/lib/util'
import css from './lab.module.css'

type Point = [number, number]
type Drawn = { width: number; height: number; from: Point[]; meet: Point; to: Point[] }

export const curve = ([x1, y1]: Point, [x2, y2]: Point) => `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`

const SECONDS = 2.6

/** moving, held still, or not drawn at all: the reader's choice, remembered in this browser */
type Lines = 'moving' | 'still' | 'hidden'
const KEPT = 'pg-lines'

/** One number riding along a line, again and again. */
export function Moving({ path, text, delay }: { path: string; text: string; delay: number }) {
  const timing = { dur: `${SECONDS}s`, begin: `${-delay * SECONDS}s`, repeatCount: 'indefinite' }
  return (
    <text className={css.guessNumber} textAnchor="middle" dy="0.32em">
      {text}
      <animateMotion path={path} {...timing} />
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.85;1" {...timing} />
    </text>
  )
}

/**
 * On the start screen: a line from every letter or word the machine reads, into one point where the
 * sums happen, and out to each top guess. A thicker line out is a bigger share.
 */
export function GuessLines({ area, shares, scores }: {
  area: RefObject<HTMLDivElement | null>
  shares: number[]
  /** the score of each guess, in the order of the buttons */
  scores: number[]
}) {
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  const [lines, setLines] = useState<Lines>('moving')

  useEffect(() => {
    try {
      const kept = localStorage.getItem(KEPT)
      if (kept === 'still' || kept === 'hidden') setLines(kept)
    } catch {}
  }, [])
  const choose = (to: Lines) => {
    setLines(to)
    try { localStorage.setItem(KEPT, to) } catch {}
  }

  useLayoutEffect(() => {
    const box = area.current
    if (!box) return
    const measure = () => {
      const gap = box.querySelector('[data-pg-gap]')?.getBoundingClientRect()
      if (!gap?.height) return setDrawn(null)
      const middle = (el: Element) => {
        const r = el.getBoundingClientRect()
        return Math.max(0, Math.min(gap.width, r.left + r.width / 2 - gap.left))
      }
      const from = [...box.querySelectorAll(`.${css.boxed}`)].map((el): Point => [middle(el), 0])
      const to = [...box.querySelectorAll('[data-pg-guess]')].map((el): Point => [middle(el), gap.height])
      setDrawn(from.length ? { width: gap.width, height: gap.height, from, meet: [gap.width / 2, gap.height / 2], to } : null)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    return () => watch.disconnect()
  }, [area, shares, lines])

  const still = lines === 'still'
  return (
    <>
      <div className={css.lineTools}>
        {lines !== 'hidden' && <button type="button" onClick={() => choose(still ? 'moving' : 'still')}>{still ? 'Move the lines' : 'Pause the lines'}</button>}
        <button type="button" onClick={() => choose(lines === 'hidden' ? 'moving' : 'hidden')}>{lines === 'hidden' ? 'Show the lines' : 'Hide the lines'}</button>
      </div>
      {lines !== 'hidden' && (
        <div className={`${css.guessGap} ${still ? css.stillLines : ''}`} data-pg-gap="" aria-hidden="true">
          {drawn && (
            <svg width={drawn.width} height={drawn.height}>
              {drawn.from.map((p, i) => <path key={`in${i}`} d={curve(p, drawn.meet)} className={css.guessIn} />)}
              {drawn.to.map((p, i) => (
                <path key={`out${i}`} d={curve(drawn.meet, p)} className={css.guessOut} style={{ strokeWidth: 0.8 + (shares[i] ?? 0) * 8, opacity: 0.25 + (shares[i] ?? 0) * 0.75 }} />
              ))}
              {/* only the answers carry numbers: the scores travel from the meeting point to their guesses,
                  and when the lines are still each one waits above its own guess, where it can be read */}
              {drawn.to.map((p, i) => scores[i] !== undefined && (still
                ? <text key={`b${i}`} className={css.guessNumber} textAnchor="middle" x={p[0]} y={p[1] - 8 - (i % 2) * 14}>{num(scores[i])}</text>
                : <Moving key={`b${i}`} path={curve(drawn.meet, p)} text={num(scores[i])} delay={i / 7} />))}
              <circle cx={drawn.meet[0]} cy={drawn.meet[1]} r="4" className={css.guessMeet} />
            </svg>
          )}
        </div>
      )}
    </>
  )
}
