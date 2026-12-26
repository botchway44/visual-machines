// A code block with a little colour. It knows only what the docs page shows: JSON (with // comments) and a
// few lines of Python.

import { ReactNode } from 'react'
import css from './docs.module.css'

const PARTS = /(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*")(\s*:)?|\b(true|false|null|True|False|None)\b|(-?\b\d+(?:\.\d+)?\b)|\.([a-z_]+)(?=\()/g

function colour(text: string) {
  const out: ReactNode[] = []
  let from = 0
  for (const m of text.matchAll(PARTS)) {
    const [all, comment, string, colon, word, number, call] = m
    out.push(text.slice(from, m.index))
    const span = (kind: string, inside: string) => <span key={m.index} className={kind}>{inside}</span>
    if (comment) out.push(span(css.comment, comment))
    else if (string) out.push(span(colon ? css.key : css.string, string), colon ?? '')
    else if (word) out.push(span(css.word, word))
    else if (number) out.push(span(css.number, number))
    else out.push('.', span(css.key, call))
    from = m.index! + all.length
  }
  out.push(text.slice(from))
  return out
}

/** `bare`: inside a box that already has the title. */
export function Code({ title, bare, children }: { title: string; bare?: boolean; children: string }) {
  return (
    <figure className={css.code}>
      {!bare && <figcaption>{title}</figcaption>}
      <pre tabIndex={0} aria-label={title}><code>{colour(children)}</code></pre>
    </figure>
  )
}
