'use client'

// The story: a typing screen, then a guess and the learning, one page for each step, on the same walk-through
// as the lab. Each page ends with the library code that does what the page shows.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { evaluate } from '@/lib/engine'
import { guess, onlyReads, pageCode, readyModel, startModel, train, type Story, type StoryPart } from '@/lib/story'
import { cardShow } from '@/lib/train-show'
import type { Model } from '@/lib/types'
import { maxAbs } from '@/lib/util'
import { BoxDigits } from './boxes'
import { Choices } from './story-bits'
import { pages, roundsText } from './story-pages'
import { StoryStart } from './story-start'
import { useShell, Walk, type Part } from './walk'
import css from './story.module.css'

/** The stories, one of them open. `?text=` opens the one the reader types in, with that text. */
export function StoryScreen({ stories }: { stories: Story[] }) {
  const [open, setOpen] = useState(stories[0].id)
  // a story once opened stays, so that going to another one and back loses nothing
  const [opened, setOpened] = useState([stories[0].id])
  const [typed, setTyped] = useState<string | null>(null)
  const [digits, setDigits] = useState(false)
  const show = (id: string) => {
    setOpen(id)
    setOpened((was) => (was.includes(id) ? was : [...was, id]))
  }
  useEffect(() => {
    const text = new URLSearchParams(window.location.search).get('text')
    const typing = stories.find((s) => s.typing)
    if (text === null || !typing) return
    setTyped(text)
    show(typing.id)
  }, [stories])
  const tabs = <Choices label="Story" value={open} onChange={show} options={stories.map((s) => [s.id, s.label])} />
  const view = <Choices label="Show numbers as" value={digits ? 'numbers' : 'boxes'} onChange={(key) => setDigits(key === 'numbers')} options={[['boxes', 'Boxes'], ['numbers', 'Numbers']]} />
  return (
    <BoxDigits value={digits}>
      {stories.filter((s) => opened.includes(s.id)).map((story) => (
        <div key={story.id} hidden={story.id !== open}>
          <StoryRun key={story.typing ? typed : null} story={story} typed={story.typing ? typed : null} tabs={tabs} view={view} />
        </div>
      ))}
    </BoxDigits>
  )
}

/** the reader's own cards: where they started, where they are, and how many rounds lie between */
type Own = { start: Model; model: Model; rounds: number }
const fresh = (story: Story, size: number): Own => {
  const start = startModel(story, size)
  return { start, model: start, rounds: 0 }
}

type Run = {
  story: Story
  head: ReactNode
  /** the choice of cards, shown on the typing screen and the first page */
  which: ReactNode
  shell: ReturnType<typeof useShell>
  trained: Model
  useTrained: boolean
  own: Own
  setOwn: (own: Own) => void
  text: string
  add: (i: number) => void
}

function StoryRun({ story, typed, tabs, view }: { story: Story; typed: string | null; tabs: ReactNode; view: ReactNode }) {
  // what has happened, oldest first; for things with a picture, their letters
  const [text, setText] = useState(typed ?? story.start)
  const [own, setOwn] = useState(() => fresh(story, story.ready.size))
  const [useTrained, setUseTrained] = useState(true)
  const [walking, setWalking] = useState(false)
  const shell = useShell('walk', 300)
  const trained = useMemo(() => readyModel(story), [story])
  const reading = useTrained ? trained : own.model
  const out = guess(reading, text)
  const add = (i: number) => setText(text + story.alphabet[i])
  const goTo = (key: StoryPart['key']) => {
    shell.setPart(story.parts.findIndex((p) => p.key === key))
    setWalking(true)
  }

  const size = reading.clue[0].length
  const which = (
    <>
      <Choices
        label="Which cards"
        value={useTrained ? 'trained' : 'own'}
        onChange={(key) => setUseTrained(key === 'trained')}
        options={[['trained', 'Trained cards'], ['own', own.rounds ? `Your cards, ${roundsText(own.rounds)}` : 'New cards']]}
      />
      <Choices
        label="Numbers on a card"
        value={String(size)}
        onChange={(key) => { setOwn(fresh(story, Number(key))); setUseTrained(false) }}
        options={story.sizes.map((n) => [String(n), `${n} number${n === 1 ? '' : 's'} a card`])}
      />
    </>
  )

  const head = (
    <header className={css.top}>
      {walking ? <button type="button" onClick={() => setWalking(false)}>← Type again</button> : <span />}
      {walking ? <span>{story.title}</span> : tabs}
      {view}
    </header>
  )

  if (!walking)
    return (
      <StoryStart
        story={story} head={head} held={out.ids} text={text} onText={setText}
        cards={reading.clue} max={maxAbs(reading.clue)} shares={out.shares} onAdd={add}
        unknown={out.unknown} filled={out.filled}
        onWalk={() => goTo('orders')} onLearn={() => goTo('book')} extra={which}
      />
    )

  return <StoryWalk {...{ story, head, which, shell, trained, useTrained, own, setOwn, text, add }} />
}

/** The learning is worked out only here, so that typing stays quick. */
function StoryWalk({ story, head, which, shell, trained, useTrained, own, setOwn, text, add }: Run) {
  const [at, setAt] = useState(0)
  const show = useMemo(() => cardShow(own.model, train(own.model, 1)), [own.model])
  const start = useMemo(() => ({ model: own.start, ...evaluate(own.start) }), [own.start])
  const current = story.parts[shell.part]
  // the guessing pages read the cards that were chosen; the learning pages always read your own
  const chosen = useTrained && onlyReads(current.key)
  const model = chosen ? trained : own.model
  const out = guess(model, text)
  const bodies = pages({
    story, things: story.things, model, out, add, show, rounds: own.rounds, start, at, setAt,
    train: (times) => setOwn({ ...own, model: train(own.model, times), rounds: own.rounds + times }),
    restart: () => setOwn(fresh(story, own.model.clue[0].length)),
  })

  const parts: Part[] = story.parts.map((p) => {
    if (p !== current) return { key: p.key, title: p.title, say: '', body: null }
    const code = pageCode(story, p, { held: out.ids, size: own.model.clue[0].length, rounds: own.rounds, at, ready: chosen })
    return {
      key: p.key,
      title: p.title,
      say: code.say,
      body: (
        <>
          {p.key === 'menu' && which}
          {useTrained && !onlyReads(p.key) && <p className={css.note}>Learning starts from your own cards, not from the trained ones.</p>}
          {bodies[p.key]()}
          <details className={css.code}>
            <summary>The code for this step</summary>
            <pre className={css.pre}><code>{code.setup}</code></pre>
            <pre className={css.pre}><code>{code.code}</code></pre>
          </details>
        </>
      ),
    }
  })

  return (
    <Walk
      shell={shell}
      machine={null}
      setup={null}
      drawer={null}
      sheet={null}
      onSheetClose={() => {}}
      parts={parts}
      flow={parts.map((p) => ({ key: p.key, title: p.title, body: () => null }))}
      head={head}
    />
  )
}
