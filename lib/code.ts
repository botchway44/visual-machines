// The Python that does one step of what is on screen, with the Python library. It is shown only where running it
// gives the same numbers. A machine's file says so ("python"): "fresh" for one that started from the library's own
// random cards, which is then made from the file's own settings, or the lines that make it ("make").
// The lines themselves are in wording/code.json.

import defaults from './wording/code.json'
import type { Model } from './types'
import { asTyped } from './vocab'
import { wording } from './wording'

const join = (...lines: (string | false | undefined)[]) => lines.filter(Boolean).join('\n')

const WIDTH = 60

/** a long text as Python strings one under another, broken after a space */
function lines(text: string): string {
  const parts = text.split(/(?<= )/).reduce<string[]>((done, word) => {
    const last = done[done.length - 1]
    if (last !== undefined && last.length + word.length <= WIDTH) done[done.length - 1] = last + word
    else done.push(word)
    return done
  }, [])
  return parts.map((line) => JSON.stringify(line)).join('\n        ')
}

/** the lines that make the machine and its questions, and those that bring it to what is on screen */
function making(model: Model): [string, string?] | undefined {
  const { python, training, text, clue } = model
  if (python?.make !== undefined) return [python.make, python.ready]
  if (!python?.fresh || !training || !text) return undefined
  const names = model.things ? JSON.stringify(model.things.map((t) => t.name.replaceAll(' ', '-'))).replaceAll('","', '", "') : JSON.stringify(model.alphabet)
  const say = wording(defaults, model.wording, {
    names,
    book: lines(asTyped(model, text)),
    kind: model.pooling === 'join' ? 'JOINED' : 'AVERAGE',
    lookback: model.context,
    size: clue[0].length,
    step: model.step ?? 1,
    seed: training.seed ?? 42,
    rounds: training.rounds ?? 0,
  })
  const twoCards = model.pooling !== 'join' && model.answer !== null
  return [say(twoCards ? 'make.two-cards' : 'make'), say('ready')]
}

/** a step of the walk-through: the machine as it is on screen, reading `clue` */
export function walkCode(model: Model, step: string, clue: string): string | undefined {
  // a joined machine reads an empty box as spaces, which Python has to be given
  const say = wording(defaults, model.wording, { clue: JSON.stringify(asTyped(model, clue || ' '.repeat(model.context))) })
  const line = say(`walk.${step}`)
  const made = making(model)
  if (!made || !line) return undefined
  return join(...made, say('walk.clue'), '', line)
}

/** a step of a training round that began from the library's own random cards, after `before` rounds, following
 *  question number `at` */
export function trainCode(model: Model, step: string, at: number, before: number): string | undefined {
  const say = wording(defaults, model.wording, { at, before })
  const line = say(`train.${step}`)
  const made = model.python?.fresh ? making(model) : undefined
  if (!made || !line) return undefined
  return join(made[0], before > 0 && say('train.before'), say('train.asked'), '', line)
}
