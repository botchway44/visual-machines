// The Python that does one step of what is on screen, with the Python library. It is shown only where running it
// gives the same numbers, so a machine's file has to say how to make the machine ("python").
// The lines themselves are in wording/code.json.

import defaults from './wording/code.json'
import type { Model } from './types'
import { asTyped } from './vocab'
import { wording } from './wording'

const join = (...lines: (string | false | undefined)[]) => lines.filter(Boolean).join('\n')

/** a step of the walk-through: the machine as it is on screen, reading `clue` */
export function walkCode(model: Model, step: string, clue: string): string | undefined {
  const say = wording(defaults, model.wording, { clue: JSON.stringify(asTyped(model, clue)) })
  const line = say(`walk.${step}`)
  if (!model.python || !line) return undefined
  return join(model.python.make, model.python.ready, say('walk.clue'), '', line)
}

/** a step of a training round that began from the library's own random cards, after `before` rounds, following
 *  question number `at` */
export function trainCode(model: Model, step: string, at: number, before: number): string | undefined {
  const say = wording(defaults, model.wording, { at, before })
  const line = say(`train.${step}`)
  if (!model.python?.fresh || !line) return undefined
  return join(model.python.make, before > 0 && say('train.before'), say('train.asked'), '', line)
}
