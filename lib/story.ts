// The story's sums. A story is a small card machine whose cards stand for things with a picture, so every
// number comes from the same engine as the lab. Nothing here names a story.
import { engine } from './engine'
import { pyRandom } from './py-random'
import type { Model } from './types'

export type Thing = { face: string; name: string; card: number[]; two?: number[] }
export type StoryPart = { key: string; title: string; say: string; code: string }
export type Story = {
  title: string
  dishes: Thing[]
  /** what has happened so far, as places in `dishes` */
  orders: number[]
  /** what happened before, to learn from */
  book: number[]
  /** how many numbers a card may have */
  sizes: number[]
  seed: number
  step: number
  setup: string
  parts: StoryPart[]
  kinds: { name: string; say: string; code: string }[]
}

/** one letter stands for each thing, in order */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
export const letters = (places: number[]) => places.map((i) => LETTERS[i]).join('')

/** The cards at the start: the written ones, or random ones drawn as the Python library draws them. */
export function startCards(story: Story, size: number): number[][] {
  if (size === 1) return story.dishes.map((d) => [...d.card])
  if (size === 2) return story.dishes.map((d) => [...(d.two ?? d.card)])
  const r = pyRandom(story.seed)
  return story.dishes.map(() => Array.from({ length: size }, () => -1 + 2 * r.random()))
}

export function machine(story: Story, cards: number[][]): Model {
  return {
    id: 'story', name: story.title, about: story.title,
    alphabet: LETTERS.slice(0, story.dishes.length), context: story.orders.length,
    pooling: 'average', clue: cards, answer: null, step: story.step, text: letters(story.book),
  }
}

export function guess(story: Story, cards: number[][], orders: number[]) {
  const out = engine.forward(machine(story, cards), letters(orders))
  // every score the same: there is no best guess
  const tie = Math.max(...out.scores) - Math.min(...out.scores) < 1e-9
  return { ...out, tie }
}

export type Question = { orders: number[]; came: number }
export const questions = (story: Story): Question[] =>
  story.book.slice(story.orders.length).map((came, i) => ({ orders: story.book.slice(i, i + story.orders.length), came }))

/** One question taken apart: who complains, and how the complaint reaches each card. */
export function blameOf(story: Story, cards: number[][], { orders, came }: Question) {
  const out = guess(story, cards, orders)
  const complaint = out.shares.map((s, i) => s - (i === came ? 1 : 0))
  const slipBlame = out.pool.map((_, d) => complaint.reduce((sum, c, i) => sum + c * cards[i][d], 0))
  const way1 = cards.map((_, i) => out.pool.map((p) => complaint[i] * p))
  const way2 = cards.map((_, i) => slipBlame.map((b) => (orders.filter((o) => o === i).length * b) / orders.length))
  const blame = way1.map((row, i) => row.map((w, d) => w + way2[i][d]))
  return { ...out, complaint, slipBlame, way1, way2, blame, loss: -Math.log(out.shares[came]) }
}

/** One round: every question with the same cards, then the average blame, then one change. */
export function round(story: Story, cards: number[][]) {
  return engine.trainRound(machine(story, cards)).model.clue
}

export function score(story: Story, cards: number[][]) {
  const all = questions(story)
  let loss = 0
  let right = 0
  for (const q of all) {
    const out = guess(story, cards, q.orders)
    loss -= Math.log(out.shares[q.came])
    if (out.guess === q.came) right++
  }
  return { loss: loss / all.length, right, total: all.length }
}
