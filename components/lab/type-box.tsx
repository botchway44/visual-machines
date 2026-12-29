'use client'

import { ReactNode, useEffect, useRef } from 'react'
import css from './lab.module.css'

/** The box the reader types in. The text is drawn again behind it, to carry the boxes and the guess. */
export function TypeBox(p: {
  /** left out when the screen has named the box itself */
  label?: string
  value: string
  onChange: (value: string) => void
  onEnter: () => void
  /** the typed text again, with boxes around what is read */
  mirror: ReactNode
  ghost: ReactNode
  /** whole words go in here, so the writing is smaller */
  long?: boolean
  /** the mirror draws the writing itself (with pictures in it), and the box only holds the cursor */
  drawn?: boolean
  /** what the typed text turns into, and where the cursor then stands */
  rewrite?: (text: string, caret: number) => { text: string; caret: number }
}) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const area = box?.querySelector('textarea')
    if (box && area && area.selectionStart >= area.value.length - 1) box.scrollTop = box.scrollHeight
  }, [p.value])
  const take = (area: HTMLTextAreaElement, composing: boolean) => {
    // a word the keyboard is still composing is left alone
    if (p.rewrite && !composing) {
      const next = p.rewrite(area.value, area.selectionStart)
      if (next.text !== area.value) {
        area.value = next.text
        area.setSelectionRange(next.caret, next.caret)
      }
    }
    p.onChange(area.value)
  }
  return (
    <>
      {p.label && <label htmlFor="pg-text" className={css.invite}>{p.label}</label>}
      <div className={`${css.writeBox} ${css.startBox} ${p.long ? css.longText : ''} ${p.drawn ? css.drawnText : ''}`} ref={scroller}>
        <div className={css.writeInner}>
          <div className={css.mirror} aria-hidden="true">
            {p.mirror}
            <span className={css.ghost}>{p.ghost}</span>
            {'\u200b'}
          </div>
          <textarea
            id="pg-text"
            className={css.textarea}
            value={p.value}
            rows={1}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            onChange={(e) => take(e.target, !!(e.nativeEvent as InputEvent).isComposing)}
            onCompositionEnd={(e) => take(e.currentTarget, false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                p.onEnter()
              }
            }}
          />
        </div>
      </div>
    </>
  )
}
