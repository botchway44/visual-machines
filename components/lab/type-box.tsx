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
}) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const area = box?.querySelector('textarea')
    if (box && area && area.selectionStart >= area.value.length - 1) box.scrollTop = box.scrollHeight
  }, [p.value])
  return (
    <>
      {p.label && <label htmlFor="pg-text" className={css.invite}>{p.label}</label>}
      <div className={`${css.writeBox} ${css.startBox} ${p.long ? css.longText : ''}`} ref={scroller}>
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
            onChange={(e) => p.onChange(e.target.value)}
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
