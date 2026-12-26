// Training for the walk-through, away from the page. It keeps a saved place every so often, so that going back
// to an earlier round does not mean starting again.

import { engine } from './engine'
import { freshCards } from './train-show'
import { freshTokens, trainer } from './train-tokens'
import type { Model, TokenModel } from './types'
import type { History, WalkAnswer, WalkAsk } from './walk-messages'

const SEED = 7
const EVERY = 100
/** the last few rounds are kept too, so that one round back is quick */
const RECENT = 12

let cards: Model | null = null
let tokens: ReturnType<typeof trainer> | null = null
/** rounds done */
let done = 0
let loss: number[] = []
let right: number[] = []
let saved = new Map<number, () => void>()
let wanted = 0
let working = false

const say = (answer: WalkAnswer) => self.postMessage(answer)

function save() {
  const old = done - RECENT
  if (old % EVERY) saved.delete(old)
  if (saved.has(done)) return
  if (cards) {
    const kept = cards
    saved.set(done, () => (cards = kept))
  } else saved.set(done, tokens!.save())
}

/** one more round; says how it did */
function step() {
  let r: { loss: number; right: number; total: number }
  let before: Model | null = null
  if (cards) {
    before = cards
    const next = engine.trainRound(cards)
    if (!Number.isFinite(next.loss)) throw new Error('The numbers grew too large. Start again.')
    cards = next.model
    r = next
  } else r = tokens!.round()
  loss[done] = r.loss
  right[done] = r.right / (r.total || 1)
  done++
  save()
  return { ...r, before }
}

function history(): History {
  const thin = Math.max(1, Math.ceil(done / 150))
  const out: History = []
  for (let i = 0; i < done; i++) if (i % thin === 0 || i === done - 1) out.push({ round: i + 1, loss: loss[i], right: right[i] })
  return out
}

async function work() {
  if (working) return
  working = true
  try {
    while (wanted) {
      const round = wanted
      if (done > round - 1) {
        const back = Math.max(...Array.from(saved.keys()).filter((k) => k <= round - 1))
        saved.get(back)!()
        done = back
      }
      const until = performance.now() + 100
      while (done < round - 1 && performance.now() < until) step()
      if (done < round - 1) {
        say({ type: 'busy', done, target: round - 1 })
        // let a newer wish in
        await new Promise((go) => setTimeout(go, 0))
        continue
      }
      const r = step()
      const base = { round, loss: r.loss, right: r.right, total: r.total, history: history() }
      if (cards) say({ type: 'round', kind: 'card', ...base, before: r.before!, after: cards })
      else say({ type: 'round', kind: 'token', ...base, shown: tokens!.shown(), stage: tokens!.where().stage })
      if (wanted === round) wanted = 0
    }
  } catch (e) {
    wanted = 0
    say({ type: 'error', message: e instanceof Error ? e.message : 'Training stopped.' })
  }
  working = false
}

self.onmessage = ({ data }: MessageEvent<WalkAsk>) => {
  try {
    if (data.type === 'start') {
      const { model, random } = data
      wanted = 0
      done = 0
      loss = []
      right = []
      saved = new Map()
      if ('kind' in model) {
        const m = model as TokenModel
        cards = null
        tokens = random ? trainer(freshTokens(m, m.training!.seed)) : trainer(m, true)
      } else {
        tokens = null
        cards = random ? freshCards(model, model.training?.seed ?? SEED) : model
      }
      save()
    } else {
      wanted = data.round
      void work()
    }
  } catch (e) {
    wanted = 0
    say({ type: 'error', message: e instanceof Error ? e.message : 'Training stopped.' })
  }
}
