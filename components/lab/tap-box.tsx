'use client'

// What is typed for a machine whose cards stand for things. They have no letters of their own to type, so the
// reader writes their names, as text in the same box as any other machine, or taps one to add it. A name written
// in full turns into its picture, which is a character like any other to move over and delete. The machine is
// still given one letter for each thing.

import { ReactNode, useState } from 'react'
import { apartOf, followNames, Named, readNames, signNames } from '@/lib/vocab'
import { boxes } from './boxed'
import { CardName, useFaceOf } from './card-name'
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
  const faceOf = useFaceOf()
  const pictures = p.choices.every((c) => c.sign)
  /** a stretch of the box's text, with each thing's character drawn as its picture */
  const draw = (part: string): ReactNode => (pictures ? Array.from(part, (ch, i) => {
    const thing = p.choices.find((c) => c.sign === ch)
    const src = thing && faceOf(thing.name)
    // the character stays, unseen, so that the drawing takes the same room as the text in the box
    // eslint-disable-next-line @next/next/no-img-element
    return src ? <bdi key={i} className={css.inBox}><i>{ch}</i><img src={src} alt="" /></bdi> : ch
  }) : part)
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
  const apart = !typed || /\s$/.test(typed) ? '' : typed.endsWith(',') ? ' ' : apartOf(p.choices)
  const guess = p.choices.find((c) => c.name === p.guess)?.sign ?? p.guess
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
        onEnter={partial ? () => change(typed.slice(0, partial.from) + (partial.sign ?? partial.name)) : p.onEnter}
        mirror={boxes(typed, read.spans.slice(-p.context), draw)}
        ghost={partial ? partial.rest : draw(apart + guess)}
        rewrite={pictures ? (text, caret) => signNames(p.choices, text, caret) : undefined}
        drawn={pictures}
        long={!pictures}
      />
      <div role="status">{read.unknown.length > 0 && <p className={css.warn}>Nothing here is called {read.unknown.slice(0, 8).map((w) => `'${w}'`).join(', ')}, so it is skipped.</p>}</div>
    </>
  )
}
