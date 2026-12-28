import { cleanClue } from './engine'
import type { Model } from './types'

/** How a letter is written on screen, so blanks can be seen. */
export function show(ch: string): string {
  if (ch === ' ') return '␣'
  if (ch === '\n') return '⏎'
  return ch
}

export function spoken(ch: string): string {
  if (ch === ' ') return 'space'
  if (ch === '\n') return 'new line'
  return ch
}

/** Rounding is only for the eyes. A real minus sign, so negatives are easy to see. */
export function num(v: number, places = 2): string {
  if (!Number.isFinite(v)) return '–'
  const text = v.toFixed(places)
  return Number(text) === 0 ? (0).toFixed(places) : text.replace('-', '−')
}

export const percent = (share: number) => (share > 0 && share < 0.001 ? '<0.1%' : `${(share * 100).toFixed(1)}%`)

/** The model's own form of a typed letter, or null when it has no card for it. */
export function known(model: Model, ch: string): string | null {
  if (model.alphabet.includes(ch)) return ch
  const small = ch.toLowerCase()
  return small.length === 1 && model.alphabet.includes(small) ? small : null
}

/** A model with no capital letters reads typed capitals as small letters. */
export const tidy = (model: Model, text: string) => (model.alphabet === model.alphabet.toLowerCase() ? text.toLowerCase() : text)

export type Clue = {
  /** what is handed to the engine: at most `context` letters, all known */
  letters: string
  /** places in the typed text (by character) that the model reads */
  used: Set<number>
  unknown: string[]
  typed: number
}

export function makeClue(model: Model, text: string): Clue {
  const used = new Set<number>()
  const unknown: string[] = []
  const chars = Array.from(text)
  for (let i = chars.length - 1; i >= 0 && used.size < model.context; i--) {
    if (known(model, chars[i]) !== null) used.add(i)
    else if (!unknown.includes(chars[i])) unknown.unshift(chars[i])
  }
  let letters = cleanClue(model, text)
  const typed = letters.length
  const space = model.alphabet.includes(' ')
  // The engine cannot read nothing when it averages, so we start from one space. A pasted
  // joined model without a space gets its first letter as filler.
  if (!typed && model.pooling === 'average') letters = space ? ' ' : model.alphabet[0]
  if (model.pooling === 'join' && !space) letters = letters.padStart(model.context, model.alphabet[0])
  return { letters, used, unknown, typed }
}

/** Walk along the shares until we pass the number drawn. */
export function pickAt(shares: number[], r: number): number {
  let sum = 0
  for (let i = 0; i < shares.length; i++) {
    sum += shares[i]
    if (r < sum) return i
  }
  return shares.length - 1
}

export type CardSet = 'clue' | 'answer'
export type Cell = { set: CardSet; row: number; col: number }

export function setWeight(model: Model, cell: Cell, value: number): Model {
  const set: CardSet = cell.set === 'answer' && model.answer ? 'answer' : 'clue'
  const table = model[set]!.map((row, r) => (r === cell.row ? row.map((v, c) => (c === cell.col ? value : v)) : row))
  return { ...model, [set]: table }
}

export const answerCards = (model: Model) => model.answer ?? model.clue

/** Fill for a number: accent above zero, grey ink below, stronger when further from zero. */
export function heat(v: number, max: number, most = 55): string {
  const strength = Math.round(Math.min(1, Math.abs(v) / (max || 1)) * most)
  return `color-mix(in srgb, var(${v >= 0 ? '--pg-pos' : '--pg-neg'}) ${strength}%, transparent)`
}

export function maxAbs(table: number[][]): number {
  let m = 0
  for (const row of table) for (const v of row) m = Math.max(m, Math.abs(v))
  return m || 1
}

export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 < 4 && Math.floor(n / 10) !== 1 ? n % 10 : 0]}`

/** Scores, shares and the guess again, for a list the reader changed by hand. */
export function rescore(cards: number[][], list: number[]) {
  const scores = cards.map((card) => card.reduce((sum, v, d) => sum + v * list[d], 0))
  const top = Math.max(...scores)
  const e = scores.map((s) => Math.exp(s - top))
  const total = e.reduce((a, b) => a + b, 0)
  const shares = e.map((x) => x / total)
  return { scores, shares, guess: scores.indexOf(top) }
}
