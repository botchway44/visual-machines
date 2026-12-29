import type { ReactNode } from 'react'
import { idOf } from '@/lib/tokens'
import type { TokenModel } from '@/lib/types'
import css from './lab.module.css'

/** The typed text again, with a box around the letters or words the machine reads. */
export function boxed(model: TokenModel, text: string): ReactNode[] {
  const found: [number, number][] = []
  const each = model.unit === 'word' ? /[A-Za-z]+|[^\sA-Za-z]/g : /[\s\S]/g
  for (let m = each.exec(text); m; m = each.exec(text)) if (idOf(model, m[0]) >= 0) found.push([m.index, m.index + m[0].length])
  return boxes(text, found.slice(-model.window))
}

/** the text with a box around each of these stretches; `draw` says how a stretch of it looks */
export function boxes(text: string, spans: [number, number][], draw: (part: string) => ReactNode = (part) => part): ReactNode[] {
  const out: ReactNode[] = []
  let at = 0
  for (const [from, to] of spans) {
    out.push(draw(text.slice(at, from)), <span key={from} className={css.boxed}>{draw(text.slice(from, to))}</span>)
    at = to
  }
  out.push(draw(text.slice(at)))
  return out
}
