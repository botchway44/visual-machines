'use client'

// What is typed for a machine whose cards stand for things. They have no letters of their own to type, so the
// box holds whole things: tap one, or type its name. Backspace takes the last one out, and a tap on one in the
// box takes that one out.

import { ReactNode, useRef, useState } from 'react'
import { CardName } from './card-name'
import css from './lab.module.css'

/** how many of the latest things the box shows */
const SHOWN = 12

export function TapBox(p: {
  label: string
  /** the machine's letters, one for each thing */
  value: string
  onChange: (value: string) => void
  /** take the machine's guess */
  onEnter: () => void
  ghost: ReactNode
  choices: { ch: string; name: string }[]
  /** the places of the value the machine reads */
  used: Set<number>
}) {
  const [typed, setTyped] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const named = (name: string) => p.choices.find((c) => c.name.toLowerCase() === name)
  const starting = (start: string) => p.choices.filter((c) => c.name.toLowerCase().startsWith(start))
  const query = typed.trim().toLowerCase()
  // the thing the letters typed so far mean
  const match = query ? named(query) ?? starting(query)[0] : undefined
  // true straight after a name went in by itself: an Enter pressed to add it must not take a guess too
  const wentIn = useRef(false)
  const add = (ch: string) => { wentIn.current = false; setTyped(''); p.onChange(p.value + ch) }
  // a whole name, that no longer name goes on from, goes in by itself
  const take = (next: string) => {
    // nothing left to read, as some browsers report once more after a name has gone in
    if (!next) return setTyped(next)
    const whole = named(next.toLowerCase())
    wentIn.current = false
    if (!whole || starting(next.toLowerCase()).length !== 1) return setTyped(next)
    add(whole.ch)
    wentIn.current = true
  }
  const takeOut = (at: number) => { wentIn.current = false; p.onChange(p.value.slice(0, at) + p.value.slice(at + 1)); input.current?.focus() }
  const from = Math.max(0, p.value.length - SHOWN)
  return (
    <>
      <label className={css.invite} htmlFor="pg-text" id="pg-tap">{p.label}</label>
      <div className={`${css.chips} ${css.tapChoices}`} role="group" aria-labelledby="pg-tap">
        {p.choices.map((c) => <button key={c.ch} type="button" className={css.pick} data-match={match === c || undefined} onClick={() => add(c.ch)}><CardName t={c.name} /></button>)}
        <button type="button" className={css.pick} disabled={!p.value} aria-label="Take the last one out" onClick={() => p.onChange(p.value.slice(0, -1))}>⌫</button>
      </div>
      <div className={`${css.writeBox} ${css.startBox} ${css.tapped}`} onClick={(e) => { if (e.target === e.currentTarget) input.current?.focus() }}>
        {Array.from(p.value.slice(from), (ch, i) => {
          const at = from + i
          const name = p.choices.find((c) => c.ch === ch)?.name ?? ch
          return (
            <button key={at} type="button" className={p.used.has(at) ? css.boxed : undefined} title={`Take out ${name}`} aria-label={`Take out ${name}`} onClick={() => takeOut(at)}>
              <CardName t={name} /><i aria-hidden="true">×</i>
            </button>
          )
        })}
        <input
          ref={input}
          id="pg-text"
          type="text"
          value={typed}
          placeholder="type here"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          onChange={(e) => {
            const next = e.target.value.trimStart()
            // a word still being composed by the keyboard is left in the box: taking it out would type it twice
            if ((e.nativeEvent as InputEvent).isComposing) setTyped(next)
            else take(next)
          }}
          onCompositionEnd={(e) => take(e.currentTarget.value.trimStart())}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Backspace' && !typed) {
              e.preventDefault()
              wentIn.current = false
              p.onChange(p.value.slice(0, -1))
            } else if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              if (match) add(match.ch)
              // a comma only separates; Enter on an empty box takes the guess
              else if (!query && e.key === 'Enter' && !wentIn.current) p.onEnter()
              wentIn.current = false
            }
          }}
        />
        <span className={css.ghost}>{p.ghost}</span>
      </div>
      <p className={css.srOnly} role="status">{query && !match ? `Nothing here is called ${query}.` : ''}</p>
    </>
  )
}
