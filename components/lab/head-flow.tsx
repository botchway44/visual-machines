'use client'

import { RefObject, useLayoutEffect, useState } from 'react'
import { curve, Moving } from './guess-lines'
import css from './lab.module.css'

type Point = [number, number]

/**
 * The chosen head pours into the table under it: a line from its button to every column, carrying the
 * share the last asker gives that column.
 */
export function HeadFlow({ area, head, carried }: { area: RefObject<HTMLDivElement | null>; head: number; carried: string[] }) {
  const [drawn, setDrawn] = useState<{ width: number; height: number; from: Point; to: Point[] } | null>(null)

  useLayoutEffect(() => {
    const box = area.current
    if (!box) return
    const measure = () => {
      const gap = box.querySelector('[data-pg-headgap]')?.getBoundingClientRect()
      const button = box.querySelector('[aria-pressed="true"]')?.getBoundingClientRect()
      const table = box.querySelector('table')
      if (!gap?.height || !button || !table) return setDrawn(null)
      const across = (r: DOMRect) => r.left + r.width / 2 - gap.left
      const to = [...table.querySelectorAll('thead th')]
        .slice(1) // the first names the askers
        .map((th): Point => [across(th.getBoundingClientRect()), gap.height])
      setDrawn({ width: gap.width, height: gap.height, from: [across(button), 0], to })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    // a wide table scrolls sideways, and the lines follow their columns
    box.addEventListener('scroll', measure, true)
    return () => {
      watch.disconnect()
      box.removeEventListener('scroll', measure, true)
    }
  }, [area, head, carried.length])

  return (
    <div className={css.headGap} data-pg-headgap="" aria-hidden="true">
      {drawn && (
        // a new one for every head, so the flow starts again from the button chosen
        <svg key={head} width={drawn.width} height={drawn.height}>
          {drawn.to.map((p, i) => (
            <path key={i} d={curve(drawn.from, p)} className={css.guessIn} />
          ))}
          {drawn.to.map((p, i) => carried[i] !== undefined && <Moving key={`n${i}`} path={curve(drawn.from, p)} text={carried[i]} delay={i / drawn.to.length} />)}
        </svg>
      )}
    </div>
  )
}
