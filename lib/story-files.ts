// Reads the stories from public/story, for the page at build time and for the tests. A story about letters
// takes its letters, its text and its trained cards from a lesson, so that they are written down only once.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Story, Thing } from './story'
import { show, spoken } from './util'

type Written = Omit<Story, 'id' | 'alphabet' | 'things' | 'typing' | 'start' | 'text' | 'kinds'> & {
  /** a story about things with a picture */
  things?: Thing[]
  start?: string[]
  book?: string[]
  /** a story about letters */
  from?: { lesson: string; machine: string }
  typed?: string
}

/** one letter stands for each thing with a picture, in order */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

const reader = (root: string) => (path: string) => JSON.parse(readFileSync(join(root, 'public', path), 'utf8'))

export function readStory(id: string, root = process.cwd()): Story {
  const json = reader(root)
  const { from, typed, things, start, book, ...story }: Written = json(`story/${id}.json`)
  const { kinds } = json('story/index.json')
  if (things) {
    const letters = (names: string[]) => names.map((name) => {
      const at = things.findIndex((t) => t.name === name)
      if (at < 0) throw new Error(`The story ${id} has no card for “${name}”.`)
      return LETTERS[at]
    }).join('')
    return { ...story, id, kinds, things, alphabet: LETTERS.slice(0, things.length), typing: false, start: letters(start!), text: letters(book!) }
  }
  const lesson = json(`lessons/${from!.lesson}.json`)
  const found = lesson.machines.find((m: { id: string }) => m.id === from!.machine)
  if (!found) throw new Error(`The lesson ${from!.lesson} has no machine “${from!.machine}”.`)
  const machine = { ...lesson.shared, ...found }
  return {
    ...story, id, kinds, typing: true,
    alphabet: machine.alphabet, things: [...(machine.alphabet as string)].map((ch) => ({ name: show(ch), spoken: spoken(ch) })),
    join: machine.pooling === 'join', step: machine.step, start: typed!, text: machine.text,
    ready: { ...story.ready, cards: { clue: machine.clue, answer: machine.answer } },
  }
}

export const readStories = (root = process.cwd()): Story[] => reader(root)('story/index.json').stories.map((id: string) => readStory(id, root))
