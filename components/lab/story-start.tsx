// The first screen of the story: say what has happened so far, see what the machine guesses, then walk through it.

import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Story } from '@/lib/story'
import { spoken } from '@/lib/util'
import { Held, Pick, Shares } from './story-bits'
import lab from './lab.module.css'
import css from './story.module.css'

export function StoryStart({ story, head, held, text, onText, cards, max, shares, onAdd, unknown, filled, onWalk, onLearn, extra }: {
  story: Story; head: ReactNode; held: number[]
  text: string; onText: (text: string) => void
  cards: number[][]; max: number; shares: number[]; onAdd: (i: number) => void
  /** what was typed that has no card, and how many places at the front are filled with spaces */
  unknown: string[]; filled: number
  onWalk: () => void; onLearn: () => void; extra: ReactNode
}) {
  return (
    <div className={`${lab.root} ${css.start}`}>
      {head}
      <h1>{story.title}</h1>
      <p className={css.note}>{story.words.type}</p>
      {extra}
      {story.typing
        // a box of lines, because a new line is one of the letters
        ? <textarea className={css.input} aria-label="Your text" rows={2} value={text} onChange={(e) => onText(e.target.value)} spellCheck={false} />
        : <Pick things={story.things} onPick={onAdd} />}
      <div role="status">
        {unknown.length > 0 && <p className={css.note}>No card for {unknown.map(spoken).join(', ')}, so it is left out.</p>}
        {filled > 0 && <p className={css.note}>Too little typed: {filled === 1 ? 'a space fills' : `${filled} spaces fill`} the front.</p>}
      </div>
      <h2 className={css.head}>{story.words.held}</h2>
      <Held things={story.things} held={held} cards={cards} max={max} />
      <h2 className={css.head}>What comes next?</h2>
      <Shares things={story.things} values={shares} top={5} onPick={onAdd} />
      <div className={css.choose}>
        <button type="button" onClick={onWalk}>{story.words.watch} →</button>
        <button type="button" onClick={onLearn}>{story.words.learn} →</button>
      </div>
      <p className={css.note}><Link href="/">← Back to the lab</Link></p>
    </div>
  )
}
