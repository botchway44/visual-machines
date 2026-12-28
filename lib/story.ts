// The story's machine. A story is a small card machine, so every number comes from the same engine as the lab.
// Its cards stand either for things with a picture, or for letters. Nothing here names a story.
import { engine } from './engine'
import { pyRandom } from './py-random'
import type { Model } from './types'
import { makeClue } from './util'

/** `card` is the numbers written by hand, when a story has them; a smaller card is the first few of them */
export type Thing = { name: string; spoken?: string; face?: string; card?: number[] }

/** the pages, and those that only read the cards; the others learn */
export const GUESSING = ['menu', 'orders', 'slip', 'scores', 'shares', 'pick'] as const
export const PAGES = [...GUESSING, 'book', 'wrong', 'complaint', 'blame', 'change', 'rounds', 'again'] as const
export type PageKey = (typeof PAGES)[number]
export const onlyReads = (key: PageKey) => (GUESSING as readonly string[]).includes(key)

export type StoryPart = { key: PageKey; title: string; say: string; code: string }

/** A story as readStory gives it: every thing is one letter of `alphabet`, and text is written in them. */
export type Story = {
  id: string
  /** what the button that picks this story says */
  label: string
  title: string
  alphabet: string
  things: Thing[]
  /** true when the reader types text; false when they tap the things */
  typing: boolean
  /** true: the cards are laid side by side and every thing has a second card; false: the cards are averaged */
  join: boolean
  /** what has happened so far */
  start: string
  /** what happened before, to learn from */
  text: string
  /** how many numbers a card may have */
  sizes: number[]
  seed: number
  step: number
  /** the cards that have learned already: trained here from the start cards, or given */
  ready: { size: number; rounds?: number; cards?: Pick<Model, 'clue' | 'answer'> }
  words: Record<string, string>
  /** the Python: how to make the machine, how to load the trained one, and what it reads */
  code: { make: string; ready?: string; data: string }
  parts: StoryPart[]
  kinds: { name: string; say: string; code: string }[]
}

/** The written cards at this size, or null when there are none. */
export function writtenCards(story: Story, size: number): number[][] | null {
  if (!story.things.every((t) => t.card && size <= t.card.length)) return null
  return story.things.map((t) => t.card!.slice(0, size))
}

/** The machine at the start: the written cards, or random ones drawn as the Python library draws them. */
export function startModel(story: Story, size: number): Model {
  const r = pyRandom(story.seed)
  const draw = (width: number) =>
    Array.from({ length: story.alphabet.length }, () => Array.from({ length: width }, () => r.uniform(-1, 1)))
  const context = story.start.length
  // the library makes every clue card first, then every answer card
  const clue = writtenCards(story, size) ?? draw(size)
  return {
    id: 'story', name: story.title, about: story.title, alphabet: story.alphabet, context,
    pooling: story.join ? 'join' : 'average', clue, answer: story.join ? draw(size * context) : null,
    step: story.step, text: story.text,
  }
}

export function train(model: Model, rounds: number): Model {
  for (let i = 0; i < rounds; i++) model = engine.trainRound(model).model
  return model
}

export function readyModel(story: Story): Model {
  const start = startModel(story, story.ready.size)
  return story.ready.cards ? { ...start, ...story.ready.cards } : train(start, story.ready.rounds ?? 0)
}

/** The guess for what was typed, read the way the lab reads it. `ids` are the things it really reads. */
export function guess(model: Model, typed: string) {
  const clue = makeClue(model, typed)
  const out = engine.forward(model, clue.letters)
  // every score the same: there is no best guess
  const tie = Math.max(...out.scores) - Math.min(...out.scores) < 1e-9
  return { ...out, tie, unknown: clue.unknown, filled: model.context - Math.min(clue.typed, model.context) }
}

// ---------- the code on each page ----------

export type CodeState = {
  /** what the machine reads now, as places in `things` */
  held: number[]
  /** the size and rounds of the reader's own cards */
  size: number
  rounds: number
  /** the question of the book that is being followed */
  at: number
  /** true when the page reads the trained cards */
  ready: boolean
}

const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (hole, key) => values[key] ?? hole)

/** The names as one word each, as a word machine of the library reads them, or the letters as Python writes them. */
function written(story: Story, ids: number[]) {
  if (story.typing) return JSON.stringify(ids.map((i) => story.alphabet[i]).join('')).slice(1, -1)
  return ids.map((i) => story.things[i].name.replaceAll(' ', '-')).join(' ')
}

/** The set-up and the step's own lines. Run one after the other they give the numbers on the screen. */
export function pageCode(story: Story, page: StoryPart, state: CodeState) {
  const size = state.ready ? story.ready.size : state.size
  const rounds = state.ready ? story.ready.rounds : state.rounds
  const cards = state.ready ? null : writtenCards(story, size)
  const book = [...story.text].map((ch) => story.alphabet.indexOf(ch))
  const lines = Array.from({ length: Math.ceil(book.length / 8) }, (_, i) => written(story, book.slice(8 * i, 8 * i + 8)))
  const values = {
    size: String(size),
    step: String(story.step),
    at: String(state.at),
    clue: written(story, state.held),
    things: JSON.stringify(story.things.map((t) => t.name.replaceAll(' ', '-'))).replaceAll(',', ', '),
    book: lines.join(' "\n        "'),
  }
  const setup = [
    (state.ready && story.code.ready) || story.code.make,
    cards && `machine.brain.cards[:] = ${JSON.stringify(cards).replaceAll(',', ', ')}`,
    story.code.data,
    rounds && `machine.train_on(questions, rounds=${rounds})`,
  ].filter(Boolean).join('\n')
  return { setup: fill(setup, values), code: fill(page.code, values), say: fill(page.say, values) }
}
