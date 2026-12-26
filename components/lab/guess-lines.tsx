'use client'

import { RefObject, useLayoutEffect, useState } from 'react'
import css from './lab.module.css'

type Point = [number, number]
type Drawn = { width: number; height: number; from: Point[]; meet: Point; to: Point[] }

const curve = ([x1, y1]: Point, [x2, y2]: Point) => `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`

/**
 * On the start screen: a line from every letter or word the machine reads, into one point where the
 * sums happen, and out to each top guess. A thicker line out is a bigger share.
 */
export function GuessLines({ area, shares }: { area: RefObject<HTMLDivElement | null>; shares: number[] }) {
  const [drawn, setDrawn] = useState<Drawn | null>(null)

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
  }, [area, shares])

  return (
    <div className={css.guessGap} data-pg-gap="" aria-hidden="true">
      {drawn && (
        <svg width={drawn.width} height={drawn.height}>
          {drawn.from.map((p, i) => <path key={`in${i}`} d={curve(p, drawn.meet)} className={css.guessIn} />)}
          {drawn.to.map((p, i) => (
            <path key={`out${i}`} d={curve(drawn.meet, p)} className={css.guessOut} style={{ strokeWidth: 0.8 + (shares[i] ?? 0) * 8, opacity: 0.25 + (shares[i] ?? 0) * 0.75 }} />
          ))}
          <circle cx={drawn.meet[0]} cy={drawn.meet[1]} r="4" className={css.guessMeet} />
        </svg>
      )}
    </div>
  )
}
