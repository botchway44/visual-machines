// Numbers drawn as boxes: the colour says above or below zero, the strength says how far. The digits can be
// hidden, so that a sum can be followed by its shape first and read number by number afterwards.

import { createContext, useContext, type ReactNode } from 'react'
import { heat, num } from '@/lib/util'
import css from './boxes.module.css'

const Digits = createContext(false)
export const BoxDigits = Digits.Provider
export const useDigits = () => useContext(Digits)

export function Box({ v, max, places = 2 }: { v: number; max: number; places?: number }) {
  const digits = useDigits()
  return (
    <b className={css.box} data-digits={digits || undefined} data-below={v < 0 || undefined} style={{ background: heat(v, max, digits ? 55 : 95) }} title={num(v, 3)}>
      {digits ? num(v, places) : <span className={css.hidden}>{num(v, places)}</span>}
    </b>
  )
}

/** A list of numbers, one box each. With `group`, a gap falls after every so many boxes. */
export function Vec({ values, max, group }: { values: number[]; max: number; group?: number }) {
  return (
    <span className={css.vec}>
      {values.map((v, d) => (
        <span key={d} data-gap={(group && d > 0 && d % group === 0) || undefined}><Box v={v} max={max} /></span>
      ))}
    </span>
  )
}

/** One line of a sum: what it is, then the boxes and signs that make it. `written` shows with the digits. */
export function Row({ label, children, written, strong }: { label: ReactNode; children: ReactNode; written?: ReactNode; strong?: boolean }) {
  const digits = useDigits()
  return (
    <li className={css.row} data-strong={strong || undefined}>
      <span className={css.label}>{label}</span>
      <span className={css.sum}>{children}</span>
      {digits && written && <span className={css.written}>{written}</span>}
    </li>
  )
}

export const Rows = ({ children }: { children: ReactNode }) => <ol className={css.rows}>{children}</ol>

/** A long sum written out, with the middle left out when there are many parts. */
export function written(parts: string[]) {
  const shown = parts.length > 8 ? [...parts.slice(0, 3), '…', parts[parts.length - 1]] : parts
  return shown.join(' + ')
}
