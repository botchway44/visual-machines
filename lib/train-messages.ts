// What the training room and its worker say to each other.

import type { LastRound, Score, TokenRound, Where } from './train-tokens'
import type { TokenModel } from './types'

export type TrainAsk = { type: 'start'; model: TokenModel; fresh: boolean; /** what its writing begins with */ ids: number[] } | { type: 'run'; rounds: number } | { type: 'pause' }

export type TrainAnswer =
  | {
      type: 'state'
      /** this is a new start: what was on the charts goes away */
      restarted: boolean
      /** the rounds since the last message */
      rounds: TokenRound[]
      left: number
      now: TokenModel
      last: LastRound | null
      where: Where
      /** on pieces never practised; null while rounds are running inside a stage */
      scores: Score[] | null
      /** what it writes now after the text on the screen, and its shares for the next token */
      said: number[]
      shares: number[]
    }
  | { type: 'error'; message: string }
