// Training happens here, away from the page. Rounds run in short bursts, so that a pause is heard at once.

import { forwardTokens } from './tokens'
import { freshTokens, trainer, writes, type TokenRound } from './train-tokens'
import type { TrainAnswer, TrainAsk } from './train-messages'
import type { TokenModel } from './types'

let model: TokenModel
let training: ReturnType<typeof trainer>
let ids: number[] = []
let left = 0
let running = false
let unsent: TokenRound[] = []

const say = (answer: TrainAnswer) => self.postMessage(answer)

function report(restarted = false) {
  const now = training.now()
  // a machine that learned with only the last one asking has one guess to give, not a whole text
  const said = writes(now, ids, now.everyAsks ? (now.unit === 'word' ? 14 : 60) : 1)
  say({ type: 'state', restarted, rounds: unsent, left, now, last: training.last(), said, shares: forwardTokens(now, ids.slice(-now.window)).shares })
  unsent = []
}

async function run() {
  if (running) return
  running = true
  try {
    while (left > 0) {
      const until = performance.now() + 100
      do {
        unsent.push(training.round())
        left--
      } while (left > 0 && performance.now() < until)
      report()
      // let a pause or a new start in
      await new Promise((go) => setTimeout(go, 0))
    }
  } catch (e) {
    fail(e)
  }
  running = false
}

function fail(e: unknown) {
  left = 0
  say({ type: 'error', message: e instanceof Error ? e.message : 'Training stopped.' })
}

self.onmessage = ({ data }: MessageEvent<TrainAsk>) => {
  try {
    if (data.type === 'start') {
      left = 0
      unsent = []
      model = data.model
      ids = data.ids
      training = trainer(data.fresh ? freshTokens(model, model.training!.seed) : model)
      report(true)
    } else if (data.type === 'run') {
      left = data.rounds
      void run()
    } else {
      left = 0
      report()
    }
  } catch (e) {
    fail(e)
  }
}
