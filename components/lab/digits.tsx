'use client'

// Numbers as coloured boxes, or as digits. With boxes, the shape of a sum can be followed first: the colour says
// above or below zero and the strength says how far. The choice is kept, and the style sheet does the hiding, only
// on the walk-through that has the button. The grids that spell a sum out keep their digits: the sum is the point.

import { useEffect, useRef, useState } from 'react'
import css from './lab.module.css'

const KEPT = 'pg-boxes'

export function DigitsButton() {
  const [boxes, setBoxes] = useState<boolean>()
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let kept = false
    try { kept = localStorage.getItem(KEPT) === '1' } catch {}
    setBoxes(kept)
  }, [])
  useEffect(() => {
    if (boxes === undefined) return
    button.current?.closest(`.${css.screen}`)?.toggleAttribute('data-boxes', boxes)
    try { localStorage.setItem(KEPT, boxes ? '1' : '0') } catch {}
  }, [boxes])
  return (
    <button ref={button} type="button" className={css.pillDigits} aria-pressed={!!boxes} title={boxes ? 'Show the numbers' : 'Show the numbers as boxes'} onClick={() => setBoxes(!boxes)}>
      {boxes ? '123' : 'Boxes'}
    </button>
  )
}
