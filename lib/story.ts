// The story screen's sums. A story is a small card machine whose cards stand for things with a picture,
// so every number comes from the same engine as the lab. Nothing here names a story.
import { engine } from './engine'
import type { Model } from './types'

export type Thing = { face: string; name: string; card: number[]; two?: number[] }
export type StoryStep = { key: string; title: string; say: string; code: string }
export type Story = {
  title: string
  /** what has happened so far, as places in `dishes` */
  orders: number[]
  step: number
  dishes: Thing[]
  setup: string
  steps: StoryStep[]
  change: { key: string; title: string; code: string }
  kinds: { name: string; say: string; code: string }[]
}

/** one letter stands for each thing, in order */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
export const letters = (orders: number[]) => orders.map((i) => LETTERS[i]).join('')

export function storyMachine(story: Story, cards: number[][]): Model {
  return {
    id: 'story', name: story.title, about: story.title,
    alphabet: LETTERS.slice(0, story.dishes.length), context: story.orders.length,
    pooling: 'average', clue: cards, answer: null, step: story.step,
  }
}

export function guess(story: Story, cards: number[][], orders: number[]) {
  const out = engine.forward(storyMachine(story, cards), letters(orders))
  // every score the same: there is no best guess
  const tie = Math.max(...out.scores) - Math.min(...out.scores) < 1e-9
  return { ...out, tie }
}

/** The cards after one change, when `came` was what really happened next. */
export function learn(story: Story, cards: number[][], orders: number[], came: number): number[][] {
  const question = { clue: letters(orders), answer: LETTERS[came] }
  return engine.trainRound({ ...storyMachine(story, cards), questions: [question] }).model.clue
}
