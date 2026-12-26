// Training happens here, away from the page. Rounds run in short bursts, so that a pause is heard at once.

import { forwardTokens } from './tokens'
import { freshTokens, scoresOf, trainer, writes, type Score, type TokenRound } from './train-tokens'
import { stagesOf } from './tokens'
import type { TrainAnswer, TrainAsk } from './train-messages'
import type { TokenModel } from './types'

let model: TokenModel
let training: ReturnType<typeof trainer>
let ids: number[] = []
let left = 0
let running = false
let unsent: TokenRound[] = []
let stages: ReturnType<typeof stagesOf> = []

const say = (answer: TrainAnswer) => self.postMessage(answer)

function report(restarted = false, scores?: Score[] | null) {
  const now = training.now()
  // the tests take a moment, so they are done at a start, at the end of a stage, and when the rounds stop
  if (scores === undefined) scores = restarted || !left ? scoresOf(now) : null
  // a machine that learned with only the last one asking has one guess to give, not a whole text
  const said = writes(now, ids, now.everyAsks ? (now.unit === 'word' ? 14 : 60) : 1)
  say({ type: 'state', restarted, rounds: unsent, left, now, last: training.last(), where: training.where(), scores, said, shares: forwardTokens(now, ids.slice(-now.window)).shares })
  unsent = []
}

async function run() {
  if (running) return
  running = true
  try {
    while (left > 0) {
      const until = performance.now() + 100
      let ended = false
      do {
        unsent.push(training.round())
        left--
        // stop the burst at the end of a stage, so that it can be tested before the next one changes it
        const { stage, done } = training.where()
        ended = done === stages[stage].rounds
      } while (left > 0 && !ended && performance.now() < until)
      report(false, ended || !left ? scoresOf(training.now()) : null)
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
      stages = stagesOf(model.training!)
      // a new start goes through the stages; the machine as it was has been through them, so it goes on with the last
      training = data.fresh ? trainer(freshTokens(model, model.training!.seed)) : trainer(model, true)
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
