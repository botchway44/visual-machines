// What the screen and the worker say to each other. The worker does the sums, so typing and scrolling
// never wait for the model.

import type { Recipe } from './recipe'
import type { RealFiles } from './real-store'

export type ModelInfo = {
  recipe: Recipe
  blocks: number
  heads: number
  size: number
  vocab: number
  weights: number
  /** the size of every grid in the file, by name */
  shapes: Record<string, number[]>
}

export type Reading = {
  /** the text this answers, so that old answers can be ignored */
  text: string
  /** pieces written after the text, and what they spell */
  extra: number[]
  written: string
  ids: number[]
  pieces: string[]
  guesses: { id: number; share: number; piece: string }[]
  /** [block][head]: how much the newest piece looks at each piece so far */
  looks: number[][][]
  /** true when the model cannot read any further */
  full: boolean
}

export type Ask = { type: 'load'; files: RealFiles } | { type: 'read'; text: string; extra: number[] }
export type Answer = { type: 'ready'; info: ModelInfo } | { type: 'reading'; reading: Reading | null } | { type: 'error'; message: string }
