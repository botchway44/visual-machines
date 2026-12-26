// What the training walk-through and its worker say to each other. A round is worked out in the worker, with
// every round before it; the page gets the weights of the one round it shows.

import type { ShownRound } from './train-tokens'
import type { Model, TokenModel } from './types'

export type WalkAsk =
  | { type: 'start'; model: Model | TokenModel; /** random weights, or the machine as it was */ random: boolean }
  /** show this round, counted from 1 */
  | { type: 'go'; round: number }

/** loss and right guesses of some of the rounds done so far, for a chart */
export type History = { round: number; loss: number; right: number }[]

export type Done = { round: number; loss: number; right: number; total: number; history: History } & (
  | { kind: 'card'; before: Model; after: Model }
  | { kind: 'token'; shown: ShownRound; /** which stage of practice, from 0 */ stage: number }
)

export type WalkAnswer = ({ type: 'round' } & Done) | { type: 'busy'; done: number; target: number } | { type: 'error'; message: string }
