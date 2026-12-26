'use client'

import { RefObject, useEffect, useLayoutEffect, useState } from 'react'
import { labelSpots } from '@/lib/label-spots'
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

/** A dot riding along one line, so that the way out is seen to move while the numbers stay put. */
function Riding({ path, delay }: { path: string; delay: number }) {
  const timing = { dur: `${SECONDS}s`, begin: `${-delay * SECONDS}s`, repeatCount: 'indefinite' }
  return (
    <circle r="2.5" className={css.guessDot}>
      <animateMotion path={path} {...timing} />
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.85;1" {...timing} />
    </circle>
  )
}

/** The room each score takes. The letters are all one width, so it follows from how many there are. */
function room(texts: string[]) {
  const scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1
  return texts.map((t): Point => [(t.length * 6.8 + 8) * scale, 15 * scale])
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
  const texts = drawn ? scores.slice(0, drawn.to.length).map((s) => num(s)) : []
  const sizes = drawn ? room(texts) : []
  const places = drawn ? labelSpots(drawn.meet, drawn.to.slice(0, texts.length), sizes, drawn.width) : []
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
              {!still && drawn.to.map((p, i) => <Riding key={`dot${i}`} path={curve(drawn.meet, p)} delay={i / 7} />)}
              {/* only the answers carry numbers: each score is written on its own line, near its guess,
                  and the places are chosen so that no two touch */}
              {places.map(([x, y], i) => (
                // on its own patch of paper, so that a thick line does not run through the digits
                <g key={`b${i}`}>
                  <rect className={css.guessPatch} x={x - sizes[i][0] / 2 + 1} y={y - sizes[i][1] / 2 + 0.5} width={sizes[i][0] - 2} height={sizes[i][1] - 1} rx="4" />
                  <text className={`${css.guessNumber} ${css.guessScore}`} textAnchor="middle" x={x} y={y} dy="0.32em">{texts[i]}</text>
                </g>
              ))}
              <circle cx={drawn.meet[0]} cy={drawn.meet[1]} r="4" className={css.guessMeet} />
            </svg>
          )}
        </div>
      )}
    </>
  )
}
