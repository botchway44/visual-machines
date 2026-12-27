'use client'

import { useState } from 'react'
import css from './lab.module.css'

/** A long grid or list opens a few at a time: never everything at once, however long it is. Returns how many to
 *  show now, and the buttons that ask for more. A list only just longer than the start is shown whole. */
export function useMore(total: number, start: number, step: number, what: string, slack = 2) {
  const [steps, setSteps] = useState(0)
  const whole = total <= start + slack
  const n = whole ? total : Math.min(total, start + steps * step)
  const control = whole ? null : (
    <p className={css.note}>
      Showing {n} of {total} {what}.{' '}
      {n < total && <button type="button" className={css.link} onClick={() => setSteps(steps + 1)}>Show {Math.min(step, total - n)} more</button>}
      {n < total && steps > 0 && ' · '}
      {steps > 0 && <button type="button" className={css.link} onClick={() => setSteps(0)}>Show fewer</button>}
    </p>
  )
  return [n, control] as const
}
