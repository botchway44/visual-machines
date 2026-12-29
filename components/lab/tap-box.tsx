'use client'

// What is typed for a machine whose cards stand for things. They have no letters of their own to type, so the
// reader writes their names, as plain text in the same box as any other machine, or taps one to add it. The
// machine is still given one letter for each thing named.

import { useState } from 'react'
import { followNames, Named, readNames } from '@/lib/vocab'
import { boxes } from './boxed'
import { CardName } from './card-name'
import { TypeBox } from './type-box'
import css from './lab.module.css'

export function TapBox(p: {
  label: string
  /** the machine's letters, one for each thing */
  value: string
  onChange: (value: string) => void
  /** take the machine's guess */
  onEnter: () => void
  /** the name of the machine's guess: words only, like the rest of the box */
  guess: string
  choices: Named[]
  /** how many things the machine reads */
  context: number
}) {
  const names = p.choices.map((c) => c.name).join()
  const [box, setBox] = useState(() => ({ names, value: p.value, typed: followNames(p.choices, '', p.value) }))
  // the letters were changed from outside: a tap on a thing, a guess taken, another machine
  if (box.value !== p.value || box.names !== names) {
    setBox({ names, value: p.value, typed: followNames(p.choices, box.names === names ? box.typed : '', p.value) })
  }
  const { typed } = box
  const read = readNames(p.choices, typed)
  const { partial } = read
  const change = (next: string) => {
    const { letters } = readNames(p.choices, next)
    setBox({ names, value: letters, typed: next })
    if (letters !== p.value) p.onChange(letters)
  }
  const takeOutLast = () => {
    const from = partial ? partial.from : read.spans[read.spans.length - 1]?.[0] ?? 0
    change(typed.slice(0, from).replace(/[\s,]+$/, ''))
  }
  // what would be written next: the rest of a name begun, or the machine's guess
  const apart = !typed || /\s$/.test(typed) ? '' : typed.endsWith(',') ? ' ' : ', '
  return (
    <>
      <label className={css.invite} htmlFor="pg-text" id="pg-tap">{p.label}</label>
      {/* a tap here leaves the cursor in the box, where it was */}
      <div className={`${css.chips} ${css.tapChoices}`} role="group" aria-labelledby="pg-tap" onMouseDown={(e) => e.preventDefault()}>
        {p.choices.map((c) => <button key={c.ch} type="button" className={css.pick} data-match={partial?.ch === c.ch || undefined} onClick={() => p.onChange(read.letters + c.ch)}><CardName t={c.name} /></button>)}
        <button type="button" className={css.pick} disabled={!typed} aria-label="Take the last one out" onClick={takeOutLast}>⌫</button>
      </div>
      <TypeBox
        value={typed}
        onChange={change}
        onEnter={partial ? () => change(typed.slice(0, partial.from) + partial.name) : p.onEnter}
        mirror={boxes(typed, read.spans.slice(-p.context))}
        ghost={partial ? partial.rest : apart + p.guess}
        long
      />
      <div role="status">{read.unknown.length > 0 && <p className={css.warn}>Nothing here is called {read.unknown.slice(0, 8).map((w) => `'${w}'`).join(', ')}, so it is skipped.</p>}</div>
    </>
  )
}
