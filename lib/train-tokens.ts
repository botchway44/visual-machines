// Training for the attention and transformer lesson machines: the guess, the loss, the blame passed back step
// by step, and the change to every weight. The sums are those of recipes/lesson.json and of the course's Python
// (training/write_and_answer.py), written out on flat lists so that a round is quick.

import { pyRandom } from './py-random'
import { forwardTokens, practiceOf, stagesOf, type Example, type Practice } from './tokens'
import type { Norm, TokenModel } from './types'

/** a table of numbers, row after row */
type Table = { data: Float64Array; rows: number; cols: number }
type BlockTables = { ask: Table; label: Table; content: Table; think: Table[] | null; norms: Table[] | null; add: boolean }
/** every table of a machine, in the shape of the machine; used for the weights and for their blame */
type Tables = { cards: Table; places: Table | null; blocks: BlockTables[]; lastNorm: Table | null; answers: Table }

const table = (rows: number, cols: number): Table => ({ data: new Float64Array(rows * cols), rows, cols })
const from = (lists: number[][]): Table => {
  const t = table(lists.length, lists[0].length)
  lists.forEach((row, i) => t.data.set(row, i * t.cols))
  return t
}
const lists = (t: Table) => Array.from({ length: t.rows }, (_, i) => Array.from(t.data.subarray(i * t.cols, (i + 1) * t.cols)))
/** a rescale is kept as two rows: scale, then shift */
const fromNorm = (n: Norm) => from([n.scale, n.shift])
const norm = (t: Table): Norm => {
  const [scale, shift] = lists(t)
  return { scale, shift }
}

function tablesOf(model: TokenModel): Tables {
  return {
    cards: from(model.cards),
    places: model.places && from(model.places),
    blocks: model.blocks.map((b) => ({
      ask: from(b.ask), label: from(b.label), content: from(b.content), add: b.add,
      think: b.think && b.think.map(from),
      norms: b.norms && b.norms.map(fromNorm),
    })),
    lastNorm: model.lastNorm && fromNorm(model.lastNorm),
    answers: from(model.answers),
  }
}

/** the tables put back into the shape of the machine */
function modelOf(base: TokenModel, t: Tables): TokenModel {
  return {
    ...base,
    cards: lists(t.cards),
    places: t.places && lists(t.places),
    blocks: t.blocks.map((b) => ({
      ask: lists(b.ask), label: lists(b.label), content: lists(b.content), add: b.add,
      think: b.think && b.think.map(lists),
      norms: b.norms && b.norms.map(norm),
    })),
    lastNorm: t.lastNorm && norm(t.lastNorm),
    answers: lists(t.answers),
  }
}

function every(t: Tables): Table[] {
  return [
    t.cards, ...(t.places ? [t.places] : []),
    ...t.blocks.flatMap((b) => [b.ask, b.label, b.content, ...(b.think ?? []), ...(b.norms ?? [])]),
    ...(t.lastNorm ? [t.lastNorm] : []), t.answers,
  ]
}

/** The same machine with random weights, as the course's Python starts: cards within ±0.5, grids within ±0.3 (or
 *  the block's "grids"), every rescale at scale 1, shift 0 — and, with the same seed, the very same numbers. */
export function freshTokens(model: TokenModel, seed: number): TokenModel {
  const random = pyRandom(seed)
  const grids = model.training?.grids ?? 0.3
  const t = tablesOf(model)
  const fill = (x: Table, size: number) => x.data.forEach((_, i) => (x.data[i] = random.uniform(-size, size)))
  const reset = (x: Table) => x.data.forEach((_, i) => (x.data[i] = i < x.cols ? 1 : 0))
  // the order matters: it is the order in which the course's Python makes its tables
  fill(t.cards, 0.5)
  if (t.places) fill(t.places, 0.5)
  fill(t.answers, 0.5)
  for (const b of t.blocks) {
    for (const g of [b.ask, b.label, b.content, ...(b.think ?? [])]) fill(g, grids)
    b.norms?.forEach(reset)
  }
  if (t.lastNorm) reset(t.lastNorm)
  return modelOf(model, t)
}

// ---------- the steps, forward and back ----------
// A "list" below is n lists of D numbers, one after the other.

/** every list times a grid */
function times(x: Float64Array, grid: Table, n: number) {
  const { rows: a, cols: b, data } = grid
  const out = new Float64Array(n * b)
  for (let i = 0; i < n; i++)
    for (let d = 0; d < a; d++) {
      const v = x[i * a + d]
      for (let k = 0; k < b; k++) out[i * b + k] += v * data[d * b + k]
    }
  return out
}

/** the blame of times(): adds to the grid's blame, and to the blame of what came in */
function timesBack(x: Float64Array, grid: Table, out: Float64Array, gridBlame: Table, xBlame: Float64Array, n: number) {
  const { rows: a, cols: b, data } = grid
  for (let i = 0; i < n; i++)
    for (let d = 0; d < a; d++) {
      const v = x[i * a + d]
      let sum = 0
      for (let k = 0; k < b; k++) {
        const o = out[i * b + k]
        gridBlame.data[d * b + k] += v * o
        sum += data[d * b + k] * o
      }
      xBlame[i * a + d] += sum
    }
}

/** take away the average, divide by the spread, then times scale plus shift */
function rescale(x: Float64Array, norm: Table, n: number) {
  const D = norm.cols
  const out = new Float64Array(n * D)
  const z = new Float64Array(n * D)
  const spread = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let average = 0
    for (let d = 0; d < D; d++) average += x[i * D + d]
    average /= D
    let squares = 0
    for (let d = 0; d < D; d++) squares += (x[i * D + d] - average) ** 2
    spread[i] = Math.sqrt(squares / D + 1e-5)
    for (let d = 0; d < D; d++) {
      z[i * D + d] = (x[i * D + d] - average) / spread[i]
      out[i * D + d] = norm.data[d] * z[i * D + d] + norm.data[D + d]
    }
  }
  return { out, z, spread }
}

function rescaleBack(kept: { z: Float64Array; spread: Float64Array }, norm: Table, out: Float64Array, normBlame: Table, xBlame: Float64Array, n: number) {
  const D = norm.cols
  const g = new Float64Array(D)
  for (let i = 0; i < n; i++) {
    let average = 0
    let along = 0
    for (let d = 0; d < D; d++) {
      const blame = out[i * D + d]
      normBlame.data[d] += blame * kept.z[i * D + d]
      normBlame.data[D + d] += blame
      g[d] = blame * norm.data[d]
      average += g[d]
      along += g[d] * kept.z[i * D + d]
    }
    average /= D
    along /= D
    for (let d = 0; d < D; d++) xBlame[i * D + d] += (g[d] - average - kept.z[i * D + d] * along) / kept.spread[i]
  }
}

const plus = (a: Float64Array, b: Float64Array) => {
  const out = new Float64Array(a.length)
  for (let i = 0; i < a.length; i++) out[i] = a[i] + b[i]
  return out
}
const addTo = (a: Float64Array, b: Float64Array) => {
  for (let i = 0; i < a.length; i++) a[i] += b[i]
}

// ---------- keeping the blame of one piece, so that it can be shown ----------

/** n lists of numbers */
type Lists = number[][]
const cut = (x: Float64Array, n: number): Lists => Array.from({ length: n }, (_, i) => Array.from(x.subarray(i * (x.length / n), (i + 1) * (x.length / n))))

export type BlockBlame = {
  /** the blame of the block's result */
  out: Lists
  /** of the middle numbers of the think step, 0 where the number was below zero */
  kept: Lists | null
  /** of the list that went into the think step */
  thinker: Lists | null
  /** of the list after looking (and adding) */
  middle: Lists
  ask: Lists
  label: Lists
  content: Lists
  /** of the list that was looked at (rescaled when the block rescales) */
  asked: Lists
  /** of what came into the block */
  in: Lists
  /** of every look score: [head][asking token][looked-at token] */
  score: number[][][]
}

export type PieceBlame = {
  ids: number[]
  targets: number[]
  /** share − 1 for the right one, share for the others; null where nothing is guessed */
  letters: (number[] | null)[]
  /** of every token's final list, as the answer cards see it */
  final: Lists
  /** of the list that came out of the last block */
  top: Lists
  blocks: BlockBlame[]
  /** of what the cards put in */
  cards: Lists
}

/** Runs one block. Gives back its result, and a function that takes the blame of that result, adds blame to the
 *  block's own tables, and gives back the blame of what came in. */
function block(x: Float64Array, w: BlockTables, b: BlockTables, n: number, model: TokenModel) {
  const D = w.ask.rows
  const heads = model.heads
  const small = D / heads
  const root = model.divide ? Math.sqrt(small) : 1
  const first = w.norms ? rescale(x, w.norms[0], n) : null
  const asked = first ? first.out : x
  const ask = times(asked, w.ask, n)
  const label = times(asked, w.label, n)
  const content = times(asked, w.content, n)
  const looked = new Float64Array(n * D)
  const shares: Float64Array[] = [] // [head * n + asking token]
  for (let h = 0; h < heads; h++)
    for (let i = 0; i < n; i++) {
      const seen = model.mask ? i + 1 : n
      const s = new Float64Array(seen)
      let top = -Infinity
      for (let j = 0; j < seen; j++) {
        let sum = 0
        for (let d = h * small; d < (h + 1) * small; d++) sum += ask[i * D + d] * label[j * D + d]
        s[j] = sum / root
        if (s[j] > top) top = s[j]
      }
      let total = 0
      for (let j = 0; j < seen; j++) total += s[j] = Math.exp(s[j] - top)
      for (let j = 0; j < seen; j++) {
        s[j] /= total
        for (let d = h * small; d < (h + 1) * small; d++) looked[i * D + d] += s[j] * content[j * D + d]
      }
      shares.push(s)
    }
  const middle = w.add ? plus(x, looked) : looked

  const second = w.think && w.norms ? rescale(middle, w.norms[1], n) : null
  const thinker = second ? second.out : middle
  let hidden: Float64Array | null = null
  let kept: Float64Array | null = null
  let out = middle
  if (w.think) {
    hidden = times(thinker, w.think[0], n)
    kept = hidden.map((v) => (v > 0 ? v : 0))
    const thought = times(kept, w.think[1], n)
    out = w.add ? plus(middle, thought) : thought
  }

  const back = (outBlame: Float64Array, keep?: { to: BlockBlame[]; at: number }) => {
    const middleBlame = new Float64Array(n * D)
    let keptSeen: Float64Array | null = null
    let thinkerSeen: Float64Array | null = null
    const scoreSeen: number[][][] = Array.from({ length: heads }, () => [])
    if (w.think) {
      if (w.add) addTo(middleBlame, outBlame)
      const keptBlame = new Float64Array(kept!.length)
      timesBack(kept!, w.think[1], outBlame, b.think![1], keptBlame, n)
      for (let i = 0; i < keptBlame.length; i++) if (!(hidden![i] > 0)) keptBlame[i] = 0
      const thinkerBlame = new Float64Array(n * D)
      timesBack(thinker, w.think[0], keptBlame, b.think![0], thinkerBlame, n)
      keptSeen = keptBlame
      thinkerSeen = thinkerBlame
      if (second) rescaleBack(second, w.norms![1], thinkerBlame, b.norms![1], middleBlame, n)
      else addTo(middleBlame, thinkerBlame)
    } else addTo(middleBlame, outBlame)

    // the two roads through the look: the content that was taken, and the scores that chose it
    const askBlame = new Float64Array(n * D)
    const labelBlame = new Float64Array(n * D)
    const contentBlame = new Float64Array(n * D)
    for (let h = 0; h < heads; h++)
      for (let i = 0; i < n; i++) {
        const s = shares[h * n + i]
        const pull = new Float64Array(s.length)
        let usual = 0
        for (let j = 0; j < s.length; j++) {
          for (let d = h * small; d < (h + 1) * small; d++) pull[j] += content[j * D + d] * middleBlame[i * D + d]
          usual += s[j] * pull[j]
        }
        for (let j = 0; j < s.length; j++) {
          const score = (s[j] * (pull[j] - usual)) / root
          if (keep) (scoreSeen[h][i] ??= [])[j] = score
          for (let d = h * small; d < (h + 1) * small; d++) {
            askBlame[i * D + d] += score * label[j * D + d]
            labelBlame[j * D + d] += score * ask[i * D + d]
            contentBlame[j * D + d] += s[j] * middleBlame[i * D + d]
          }
        }
      }
    const askedBlame = new Float64Array(n * D)
    timesBack(asked, w.ask, askBlame, b.ask, askedBlame, n)
    timesBack(asked, w.label, labelBlame, b.label, askedBlame, n)
    timesBack(asked, w.content, contentBlame, b.content, askedBlame, n)
    const inBlame = new Float64Array(n * D)
    if (w.add) addTo(inBlame, middleBlame)
    if (first) rescaleBack(first, w.norms![0], askedBlame, b.norms![0], inBlame, n)
    else addTo(inBlame, askedBlame)
    if (keep)
      keep.to[keep.at] = {
        out: cut(outBlame, n), kept: keptSeen && cut(keptSeen, n), thinker: thinkerSeen && cut(thinkerSeen, n), middle: cut(middleBlame, n),
        ask: cut(askBlame, n), label: cut(labelBlame, n), content: cut(contentBlame, n), asked: cut(askedBlame, n), in: cut(inBlame, n), score: scoreSeen,
      }
    return inBlame
  }
  return { out, back }
}

type Tally = { loss: number; right: number; total: number }

/** One piece of practice: adds its blame (a sum, not yet an average) and its loss to the tally. */
function addBlame(model: TokenModel, w: Tables, b: Tables, { ids, targets }: Example, tally: Tally, keep?: PieceBlame[]) {
  const n = ids.length
  const D = w.cards.cols
  const V = w.answers.rows
  let x = new Float64Array(n * D)
  ids.forEach((id, i) => {
    for (let d = 0; d < D; d++) x[i * D + d] = w.cards.data[id * D + d] + (w.places ? w.places.data[i * D + d] : 0)
  })
  const backs: ReturnType<typeof block>['back'][] = []
  w.blocks.forEach((tables, k) => {
    const ran = block(x, tables, b.blocks[k], n, model)
    x = ran.out
    backs.push(ran.back)
  })
  const last = w.lastNorm ? rescale(x, w.lastNorm, n) : null
  const final = last ? last.out : x

  const finalBlame = new Float64Array(n * D)
  const scores = new Float64Array(V)
  const letters: (number[] | null)[] = targets.map(() => null)
  targets.forEach((y, i) => {
    if (y < 0) return
    let guess = 0
    for (let j = 0; j < V; j++) {
      let sum = 0
      for (let d = 0; d < D; d++) sum += w.answers.data[j * D + d] * final[i * D + d]
      scores[j] = sum
      if (sum > scores[guess]) guess = j
    }
    const top = scores[guess]
    let total = 0
    for (let j = 0; j < V; j++) total += Math.exp(scores[j] - top)
    tally.loss += Math.log(total) + top - scores[y]
    tally.right += guess === y ? 1 : 0
    tally.total++
    for (let j = 0; j < V; j++) {
      const blame = Math.exp(scores[j] - top) / total - (j === y ? 1 : 0)
      if (keep) (letters[i] ??= [])[j] = blame
      for (let d = 0; d < D; d++) {
        b.answers.data[j * D + d] += blame * final[i * D + d]
        finalBlame[i * D + d] += blame * w.answers.data[j * D + d]
      }
    }
  })

  let blame = finalBlame
  if (last) {
    blame = new Float64Array(n * D)
    rescaleBack(last, w.lastNorm!, finalBlame, b.lastNorm!, blame, n)
  }
  const topBlame = blame
  const blocks: BlockBlame[] = []
  for (let k = backs.length - 1; k >= 0; k--) blame = backs[k](blame, keep && { to: blocks, at: k })
  keep?.push({ ids, targets, letters, final: cut(finalBlame, n), top: cut(topBlame, n), blocks, cards: cut(blame, n) })
  ids.forEach((id, i) => {
    for (let d = 0; d < D; d++) {
      b.cards.data[id * D + d] += blame[i * D + d]
      if (b.places) b.places.data[i * D + d] += blame[i * D + d]
    }
  })
}

const zeroed = (model: TokenModel) => {
  const t = tablesOf(model)
  every(t).forEach((x) => x.data.fill(0))
  return t
}

/** The average loss of some pieces of practice, and the average blame of every number. Nothing is changed. */
export function blameOf(model: TokenModel, examples: Example[], keep?: PieceBlame[]) {
  const w = tablesOf(model)
  const b = zeroed(model)
  const tally = { loss: 0, right: 0, total: 0 }
  for (const example of examples) addBlame(model, w, b, example, tally, keep)
  for (const t of every(b)) for (let i = 0; i < t.data.length; i++) t.data[i] /= tally.total
  return { loss: tally.loss / tally.total, right: tally.right, total: tally.total, blame: modelOf(model, b) }
}

// ---------- training ----------

export type TokenRound = { loss: number; right: number; total: number }

export type ShownRound = {
  before: TokenModel
  after: TokenModel
  /** Adam's memory of each number before the round */
  mean: TokenModel
  square: TokenModel
  /** which round of Adam's memory this was, from 1 */
  since: number
  step: number
  method: 'plain' | 'adam'
  examples: Example[]
}

/** what the last round did to every number: new = old - move */
export type LastRound = { before: TokenModel; blame: TokenModel; move: TokenModel }

/** which stage the rounds are in (from 0), and how many of its rounds are done */
export type Where = { stage: number; done: number }

/** how often the last guess of pieces never practised is right */
export type Score = { name: string; right: number; total: number }

export function scoresOf(model: TokenModel): Score[] {
  return (model.training?.test ?? []).map((test) => {
    const pieces = practiceOf(model, test)
    let right = 0
    for (let i = 0; i < pieces.count; i++) {
      const { ids, targets } = pieces.get(i)
      if (forwardTokens(model, ids).guess === targets[targets.length - 1]) right++
    }
    return { name: test.name, right, total: pieces.count }
  })
}

/** A machine being trained. It keeps its own copy of the weights; the machine it was made from is not touched.
 *  A new start goes through the stages; `trained` goes straight on with the last one. */
export function trainer(model: TokenModel, trained = false) {
  const t = model.training
  if (!t) throw new Error('These weights came without practice, so they cannot be trained.')
  const stages = stagesOf(t)
  const w = tablesOf(model)
  const weights = every(w)
  const blameTables = zeroed(model)
  const blames = every(blameTables)
  const sizes = () => weights.map((x) => new Float64Array(x.data.length))
  const mean = sizes() // Adam: the average of recent blames
  const square = sizes() // Adam: the average of recent blames times themselves
  const before = sizes()
  let rounds = 0 // in all
  let at = trained ? stages.length - 1 : 0
  let done = 0 // rounds of this stage
  let since = 0 // rounds since Adam's memory was last emptied
  let practice: Practice
  let random: ReturnType<typeof pyRandom>
  // Adam's memory as it was before the last round, the pieces that round read, and its step size
  const meanBefore = sizes()
  const squareBefore = sizes()
  let picked: Example[] = []

  /** as the course's train(): Adam starts with an empty memory, and the picking starts again */
  const begin = (part: number) => {
    since = 0
    mean.forEach((x) => x.fill(0))
    square.forEach((x) => x.fill(0))
    random = pyRandom(t.seed + (at ? stages[at].seed ?? 0 : 0) + part + 100)
  }
  const enter = () => {
    practice = practiceOf(model, stages[at])
    done = 0
    begin(0)
  }
  enter()

  /** which pieces this round reads: from a long text, places that may come twice; from lines, different ones */
  const pick = () => {
    if (!practice.sampled) return Array.from({ length: practice.count }, (_, i) => practice.get(i))
    const chosen = practice.text ? Array.from({ length: t.batch }, () => random.below(practice.count)) : random.sample(practice.count, t.batch)
    return chosen.map((i) => practice.get(i))
  }

  const round = (): TokenRound => {
    // the next stage begins with the round after the last one of this stage
    if (done >= stages[at].rounds && at < stages.length - 1) {
      at++
      enter()
    }
    const stage = stages[at]
    if (stage.part && done && done % stage.part === 0 && done < stage.rounds) begin(done / stage.part)
    for (const x of blames) x.data.fill(0)
    const tally = { loss: 0, right: 0, total: 0 }
    picked = pick()
    for (const example of picked) addBlame(model, w, blameTables, example, tally)
    const loss = tally.loss / tally.total
    if (!Number.isFinite(loss)) throw new Error('The numbers grew too large. Start again.')
    rounds++
    done++
    since++
    const fix1 = 1 - 0.9 ** since
    const fix2 = 1 - 0.999 ** since
    weights.forEach(({ data }, k) => {
      const g = blames[k].data
      before[k].set(data)
      meanBefore[k].set(mean[k])
      squareBefore[k].set(square[k])
      for (let i = 0; i < data.length; i++) {
        g[i] /= tally.total
        if (t.method === 'plain') data[i] -= stage.step * g[i]
        else {
          mean[k][i] = 0.9 * mean[k][i] + 0.1 * g[i]
          square[k][i] = 0.999 * square[k][i] + 0.001 * g[i] * g[i]
          data[i] -= (stage.step * (mean[k][i] / fix1)) / (Math.sqrt(square[k][i] / fix2) + 1e-8)
        }
      }
    })
    return { loss, right: tally.right, total: tally.total }
  }

  const now = () => modelOf(model, w)

  const last = (): LastRound | null => {
    if (!rounds) return null
    const old = zeroed(model)
    const move = zeroed(model)
    every(old).forEach((x, k) => x.data.set(before[k]))
    every(move).forEach((x, k) => x.data.forEach((_, i) => (x.data[i] = before[k][i] - weights[k].data[i])))
    return { before: modelOf(model, old), blame: modelOf(model, blameTables), move: modelOf(model, move) }
  }

  const where = (): Where => ({ stage: at, done })

  const shaped = (values: Float64Array[]) => {
    const out = zeroed(model)
    every(out).forEach((x, k) => x.data.set(values[k]))
    return modelOf(model, out)
  }
  /** everything the last round used, so that its sums can be shown */
  const shown = (): ShownRound => ({
    before: shaped(before),
    after: now(),
    mean: shaped(meanBefore),
    square: shaped(squareBefore),
    since,
    step: stages[at].step,
    method: t.method,
    examples: picked,
  })

  /** where the training is, to come back to later */
  const save = () => {
    const state = { weights: weights.map((x) => x.data.slice()), mean: mean.map((x) => x.slice()), square: square.map((x) => x.slice()), rounds, at, done, since, random: random.state() }
    return () => {
      state.weights.forEach((v, k) => weights[k].data.set(v))
      state.mean.forEach((v, k) => mean[k].set(v))
      state.square.forEach((v, k) => square[k].set(v))
      ;({ rounds, at, done, since } = state)
      practice = practiceOf(model, stages[at])
      random.restore(state.random)
    }
  }

  return { round, now, last, where, shown, save }
}

/** What the machine writes from `ids`, always taking its biggest share. */
export function writes(model: TokenModel, ids: number[], count: number) {
  const all = ids.slice()
  for (let i = 0; i < count; i++) all.push(forwardTokens(model, all.slice(-model.window)).guess)
  return all.slice(ids.length)
}
