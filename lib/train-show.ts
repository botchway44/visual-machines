// Every sum the training walk-through puts on the screen. The numbers come from the passes that train the
// machine (cardBlame in engine.ts, blameOf in train-tokens.ts). Each sum says what it comes to in those
// passes (`result`) and what the numbers written out come to (`check`); the tests hold the two together.

import { answerCards, cardBlame, lossOf, questionsOf, type ClueGuess } from './engine'
import { pyRandom } from './py-random'
import { quoted, tokensOf, unitOf } from './vocab'
import { forwardTokens, type TokenForward } from './tokens'
import { blameOf, type PieceBlame, type ShownRound } from './train-tokens'
import type { Model, Norm, TokenModel } from './types'

export type Term = { name: string; a: number; b?: number }
export type Calc = {
  title: string
  /** added up: each a, or a × b */
  terms?: Term[]
  /** the sum is then divided by this */
  divide?: number
  /** what is still done after that, in words */
  after?: string
  /** the calculation in one line, when it is not a sum */
  line?: string
  /** what the training gets */
  result: number
  /** what the numbers shown come to */
  check: number
}

/** enough places that a small number is not shown as nothing */
export function fmt(v: number): string {
  if (!Number.isFinite(v)) return '–'
  const size = Math.abs(v)
  // what is left of a sum that comes to nothing
  if (size < 1e-16) return '0.00'
  if (size < 1e-7) {
    const [digits, power] = v.toExponential(2).split('e-')
    return `${digits.replace('-', '−')}×10⁻${Array.from(power, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')}`
  }
  const places = size >= 10 ? 2 : size >= 0.1 ? 3 : size >= 0.001 ? 4 : size >= 0.00001 ? 6 : 9
  const text = v.toFixed(places)
  return Number(text) === 0 ? '0.00' : text.replace('-', '−')
}
/** in brackets when below zero, so that "× −2" can be read */
export const br = (v: number) => (fmt(v).startsWith('−') ? `(${fmt(v)})` : fmt(v))

export const total = (terms: Term[]) => terms.reduce((sum, t) => sum + t.a * (t.b ?? 1), 0)

const sum = (title: string, terms: Term[], result: number, divide?: number): Calc => ({ title, terms, divide, result, check: total(terms) / (divide ?? 1) })
const line = (title: string, text: string, result: number, check: number): Calc => ({ title, line: text, result, check })

/** e to every score, as the table of shares shows it: when the scores are large, the biggest is taken away first */
export function powers(scores: number[]) {
  const top = Math.max(...scores)
  const less = top > 20 ? top : 0
  const e = scores.map((s) => Math.exp(s - less))
  return { e, all: e.reduce((a, b) => a + b, 0), less, of: (j: number) => (less ? `e^(${br(scores[j])} − ${br(less)})` : `e^${br(scores[j])}`) }
}
const shareLine = (title: string, scores: number[], j: number, result: number): Calc => {
  const p = powers(scores)
  return line(`${title} = ${p.less ? 'e^(score − biggest score)' : 'e^score'} ÷ total`, `${p.of(j)} ÷ total = ${fmt(p.e[j])} ÷ ${fmt(p.all)}`, result, p.e[j] / p.all)
}
const totalSum = (scores: number[], names: string[]): Calc => {
  const p = powers(scores)
  return sum(`total = every ${p.less ? 'e^(score − biggest score)' : 'e^score'}, added`, scores.map((_, j) => ({ name: `${names[j]}: ${p.of(j)}`, a: p.e[j] })), p.all)
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i)

const named = (ch: string) => (ch === ' ' ? 'space' : ch === '\n' ? 'new line' : `'${ch}'`)

/** the number with the biggest blame, to begin with, among those the question we follow puts blame on */
function biggest(tables: number[][][], touched: (table: number, row: number, col: number) => boolean) {
  let at = { table: 0, row: 0, col: 0 }
  let top = -1
  tables.forEach((rows, table) => rows.forEach((r, row) => r.forEach((v, col) => {
    if (Math.abs(v) > top && touched(table, row, col)) { top = Math.abs(v); at = { table, row, col } }
  })))
  return at
}

// ---------- card machines ----------

/** the same machine with random cards, drawn from a seed so that everyone sees the same start */
export function freshCards(model: Model, seed: number): Model {
  let s = seed % 2147483646 || 1
  let random = () => (s = (s * 48271) % 2147483647) / 2147483647 - 0.5
  // where the Python of this machine is shown, start from the cards that the Python library draws
  if (model.python?.fresh) {
    const r = pyRandom(seed)
    random = () => r.uniform(-1, 1)
  }
  const again = (table: number[][]) => table.map((row) => row.map(random))
  return { ...model, clue: again(model.clue), answer: model.answer && again(model.answer) }
}

export type CardSetName = 'clue' | 'answer'

export function cardShow(before: Model, after: Model) {
  const guesses: ClueGuess[] = []
  const round = cardBlame(before, guesses)
  const letters = tokensOf(before)
  const { one: unit } = unitOf(before)
  const size = before.clue[0].length
  const answers = answerCards(before)
  const join = before.pooling === 'join'
  const one = !before.answer
  const sets: CardSetName[] = one ? ['clue'] : ['clue', 'answer']
  const setName = (set: CardSetName) => (one ? 'card' : `${set} card`)
  const blameSums = (set: CardSetName) => (set === 'answer' && !one ? round.answerBlame : round.clueBlame)
  const name = (j: number) => quoted(before, j)
  const sign = (id: number) => (letters[id] === ' ' ? '␣' : letters[id] === '\n' ? '⏎' : letters[id])

  // Every question of the practice has its own turn, in the order of the text. Two with the same clue share a
  // guess, and nothing else.
  const guessOf = new Map(guesses.map((r) => [r.clue, {
    ...r,
    // every letter's share × its answer card, added: the pool blame, before the 1 of the right letter
    sent: r.pool.map((_, d) => r.shares.reduce((s, share, j) => s + share * answers[j][d], 0)),
  }]))
  const questions = questionsOf(before).map(({ clue, answer }) => ({ clue, y: before.alphabet.indexOf(answer) }))
  const q = (g: number) => {
    const { clue, y } = questions[g]
    const r = guessOf.get(clue)!
    return { ...r, y, loss: lossOf(r, y), blame: r.shares.map((s, j) => s - (j === y ? 1 : 0)), poolBlame: r.sent.map((v, d) => v - answers[y][d]) }
  }
  const nameOf = (g: number) => guessOf.get(questions[g].clue)!.ids.map(sign).join(before.things ? ', ' : '')
  /** the clue and the right letter, as the articles write a question */
  const titleOf = (g: number) => `“${nameOf(g)}” → ${sign(questions[g].y)}`

  const pool = (g: number, d: number): Calc => {
    const { ids, pool } = q(g)
    if (join) {
      const p = Math.floor(d / size)
      return line(`Pool number ${d + 1}: copied from the card`, `number ${(d % size) + 1} of the clue card of ${name(ids[p])}, ${unit} ${p + 1}: ${fmt(before.clue[ids[p]][d % size])}`, pool[d], before.clue[ids[p]][d % size])
    }
    return sum(`Pool number ${d + 1}: the ${ids.length} cards added, ÷ ${ids.length}`, ids.map((id, p) => ({ name: `${name(id)}, ${unit} ${p + 1}`, a: before.clue[id][d] })), pool[d], ids.length)
  }
  const score = (g: number, j: number): Calc =>
    sum(`Score of ${name(j)} = its ${setName('answer')} × pool, place by place, added`, q(g).pool.map((v, d) => ({ name: `number ${d + 1}`, a: answers[j][d], b: v })), q(g).scores[j])
  const share = (g: number, j: number): Calc => shareLine(`Share of ${name(j)}`, q(g).scores, j, q(g).shares[j])
  const shareTotal = (g: number): Calc => totalSum(q(g).scores, letters.map((_, j) => name(j)))
  const questionLoss = (g: number): Calc => {
    const { y, shares, loss } = q(g)
    return line(`loss = −ln(share of the right ${unit}, ${name(y)})`, `−ln(${fmt(shares[y])})`, loss, -Math.log(shares[y]))
  }
  const letterBlame = (g: number, j: number): Calc => {
    const { shares, y, blame } = q(g)
    const want = j === y ? 1 : 0
    return line(`Blame of ${name(j)} = share it got − share it should have got`, `${fmt(shares[j])} − ${want}`, blame[j], shares[j] - want)
  }
  const poolBlame = (g: number, d: number): Calc =>
    sum(`Pool blame ${d + 1} = every ${unit}'s blame × number ${d + 1} on its ${setName('answer')}, added`, letters.map((_, j) => ({ name: name(j), a: q(g).blame[j], b: answers[j][d] })), q(g).poolBlame[d])
  /** what one question puts on one number: from being an answer card (Way 1) and from being in the clue (Way 2) */
  const parts = (g: number, set: CardSetName, row: number, d: number) => {
    const { clue, y } = questions[g]
    const { ids, pool, shares, sent } = guessOf.get(clue)!
    const way1 = one || set === 'answer' ? (shares[row] - (row === y ? 1 : 0)) * pool[d] : 0
    let way2 = 0
    if (one || set === 'clue')
      ids.forEach((id, p) => {
        const at = join ? p * size + d : d
        if (id === row) way2 += (sent[at] - answers[y][at]) / (join ? 1 : ids.length)
      })
    return { way1, way2 }
  }
  const part = (g: number, set: CardSetName, row: number, d: number) => {
    const { way1, way2 } = parts(g, set, row, d)
    return way1 + way2
  }
  const way1 = (g: number, j: number, d: number): Calc =>
    line(`Way 1, ${setName('answer')} of ${name(j)}, number ${d + 1} = blame of the ${unit} × pool number`, `${br(q(g).blame[j])} × ${br(q(g).pool[d])}`, parts(g, one ? 'clue' : 'answer', j, d).way1, q(g).blame[j] * q(g).pool[d])
  const way2 = (g: number, j: number, d: number): Calc => {
    const { ids, poolBlame } = q(g)
    const places = range(ids.length).filter((p) => ids[p] === j)
    const terms = places.map((p) => ({ name: join ? `${unit} ${p + 1} of the clue: pool blame ${p * size + d + 1}` : `${unit} ${p + 1} of the clue: pool blame ${d + 1} ÷ ${ids.length}`, a: join ? poolBlame[p * size + d] : poolBlame[d] / ids.length }))
    return sum(`Way 2, ${setName('clue')} of ${name(j)}, number ${d + 1}`, terms, parts(g, 'clue', j, d).way2)
  }
  /** what the question we follow puts on one number, multiplied out */
  const questionPart = (g: number, set: CardSetName, row: number, d: number): Calc => {
    const { blame, pool, poolBlame, ids } = q(g)
    const terms: Term[] = []
    if (one || set === 'answer') terms.push({ name: `Way 1: blame of ${name(row)} × pool number ${d + 1}`, a: blame[row], b: pool[d] })
    if (one || set === 'clue')
      ids.forEach((id, p) => {
        if (id === row) terms.push({ name: `Way 2: ${unit} ${p + 1} of the clue, pool blame ${join ? p * size + d + 1 : `${d + 1} ÷ ${ids.length}`}`, a: join ? poolBlame[p * size + d] : poolBlame[d] / ids.length })
      })
    return sum(terms.length ? `Blame from the question we followed${one ? ': Way 1 + Way 2' : ''}` : `${name(row)} is not in the clue we followed, so this clue card gets no blame from it`, terms, part(g, set, row, d))
  }
  const weightBlame = (set: CardSetName, row: number, d: number) => blameSums(set)[row][d] / round.total
  /** The blame of one number, over every question: the one we follow, the ones that come after it, and the rest
   *  added together. */
  const average = (set: CardSetName, row: number, d: number, first = 0, shown = 4): Calc => {
    const n = questions.length
    const blames = questions.map((_, k) => part((first + k) % n, set, row, d))
    const terms = blames.slice(0, shown).map((v, k) => ({ name: `question ${((first + k) % n) + 1}, ${titleOf((first + k) % n)}${k ? '' : ' (the one we followed)'}`, a: v }))
    if (n > shown) terms.push({ name: `the other ${n - shown} questions, done the same way`, a: blames.slice(shown).reduce((s, v) => s + v, 0) })
    return sum(n === 1 ? 'Average blame: there is one question' : `Average blame = the blames of the ${n} questions, added, ÷ ${n}`, terms, weightBlame(set, row, d), n)
  }
  const table = (model: Model, set: CardSetName) => (set === 'answer' && model.answer ? model.answer : model.clue)
  const change = (set: CardSetName, row: number, d: number): Calc => {
    const old = table(before, set)[row][d]
    const blame = weightBlame(set, row, d)
    return line(`${setName(set)[0].toUpperCase()}${setName(set).slice(1)} of ${name(row)}, number ${d + 1}: new number = old number − step size × average blame`, `${fmt(old)} − ${before.step} × ${br(blame)}`, table(after, set)[row][d], old - before.step * blame)
  }
  const start = () => {
    const at = biggest(sets.map(blameSums), (t, row, d) => part(0, sets[t], row, d) !== 0)
    return { set: sets[at.table], row: at.row, col: at.col }
  }

  return {
    before, after, questions, question: q, letters, size, join, one, sets, answers, setName, nameOf, titleOf, name, table,
    loss: round.loss / round.total, right: round.right, total: round.total,
    pool, score, share, shareTotal, questionLoss, letterBlame, poolBlame, parts, way1, way2, questionPart, weightBlame, average, change, start,
  }
}

// ---------- attention and transformer machines ----------

export type TableRef = { key: string; name: string; rows: (m: TokenModel) => number[][]; rowName: (row: number) => string }

/** every table of weights a machine learns, by name */
export function tablesShown(model: TokenModel): TableRef[] {
  const token = (j: number) => named(model.tokens[j])
  const nth = (word: string) => (i: number) => `${word} ${i + 1}`
  const norm = (key: string, name: string, of: (m: TokenModel) => Norm): TableRef => ({
    key, name, rows: (m) => [of(m).scale, of(m).shift], rowName: (i) => (i ? 'shift' : 'scale'),
  })
  const out: TableRef[] = [{ key: 'cards', name: `${model.unit} cards`, rows: (m) => m.cards, rowName: token }]
  if (model.places) out.push({ key: 'places', name: 'place cards', rows: (m) => m.places!, rowName: nth('place') })
  model.blocks.forEach((block, b) => {
    const at = model.blocks.length > 1 ? `, block ${b + 1}` : ''
    for (const what of ['ask', 'label', 'content'] as const) out.push({ key: `${b}-${what}`, name: `${what} grid${at}`, rows: (m) => m.blocks[b][what], rowName: nth('row') })
    block.think?.forEach((_, g) => out.push({ key: `${b}-think${g}`, name: `think grid ${g + 1}${at}`, rows: (m) => m.blocks[b].think![g], rowName: nth('row') }))
    if (block.norms) {
      out.push(norm(`${b}-norm0`, `normalise before looking${at}`, (m) => m.blocks[b].norms![0]))
      if (block.think) out.push(norm(`${b}-norm1`, `normalise before thinking${at}`, (m) => m.blocks[b].norms![1]))
    }
  })
  if (model.lastNorm) out.push(norm('last', 'last normalise', (m) => m.lastNorm!))
  out.push({ key: 'answers', name: 'answer cards', rows: (m) => m.answers, rowName: token })
  return out
}

/** what a rescale did to one token's list */
function measure(x: number[]) {
  const average = x.reduce((a, b) => a + b, 0) / x.length
  const spread = Math.sqrt(x.reduce((a, b) => a + (b - average) ** 2, 0) / x.length + 1e-5)
  return { average, spread, z: x.map((v) => (v - average) / spread) }
}

export type Rescaling = 'look' | 'think' | 'last'

export function tokenShow(round: ShownRound) {
  const { before, after, examples } = round
  const pieces: PieceBlame[] = []
  const got = blameOf(before, examples, pieces)
  const forwards: TokenForward[] = []
  const forward = (e: number) => (forwards[e] ??= forwardTokens(before, examples[e].ids))
  const small = before.cards[0].length / before.heads
  const D = before.cards[0].length
  const root = before.divide ? Math.sqrt(small) : 1
  const head = (d: number) => Math.floor(d / small)
  const name = (j: number) => named(before.tokens[j])
  const place = (e: number, i: number) => `${name(examples[e].ids[i])} (place ${i + 1})`
  const n = (e: number) => examples[e].ids.length
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)

  // ----- forward -----

  const input = (e: number, i: number, d: number): Calc => {
    const id = examples[e].ids[i]
    const terms: Term[] = [{ name: `card of ${name(id)}`, a: before.cards[id][d] }]
    if (before.places) terms.push({ name: `place card ${i + 1}`, a: before.places[i][d] })
    return sum(`Input of ${place(e, i)}, number ${d + 1}`, terms, forward(e).inputs[i][d])
  }
  const rescaleParts = (e: number, kind: Rescaling, b: number) => {
    const f = forward(e)
    if (kind === 'last') return { from: f.blocks[f.blocks.length - 1].out, to: f.last, norm: before.lastNorm! }
    const t = f.blocks[b]
    return kind === 'look' ? { from: t.input, to: t.asked, norm: before.blocks[b].norms![0] } : { from: t.middle, to: t.thinker!, norm: before.blocks[b].norms![1] }
  }
  const rescaled = (e: number, kind: Rescaling, b: number, i: number, d: number): Calc => {
    const { from, to, norm } = rescaleParts(e, kind, b)
    const m = measure(from[i])
    return line(`Normalise ${place(e, i)}, number ${d + 1}: scale × (number − average) ÷ spread + shift`,
      `${fmt(norm.scale[d])} × (${fmt(from[i][d])} − ${br(m.average)}) ÷ ${fmt(m.spread)} + ${br(norm.shift[d])}`,
      to[i][d], (norm.scale[d] * (from[i][d] - m.average)) / m.spread + norm.shift[d])
  }
  const averageOf = (e: number, kind: Rescaling, b: number, i: number): Calc => {
    const x = rescaleParts(e, kind, b).from[i]
    return sum(`The average of the list of ${place(e, i)}: add its ${D} numbers, divide by ${D}`, x.map((v, d) => ({ name: `number ${d + 1}`, a: v })), measure(x).average, D)
  }
  const spreadOf = (e: number, kind: Rescaling, b: number, i: number): Calc => {
    const x = rescaleParts(e, kind, b).from[i]
    const m = measure(x)
    const terms = x.map((v, d) => ({ name: `number ${d + 1}: (${fmt(v)} − ${br(m.average)}) × itself`, a: v - m.average, b: v - m.average }))
    return { title: 'The spread of the list: how far its numbers are from the average', terms, divide: D, after: '+ 0.00001, then √', result: m.spread, check: Math.sqrt(total(terms) / D + 1e-5) }
  }
  const made = (e: number, what: 'ask' | 'label' | 'content', b: number, i: number, k: number): Calc => {
    const t = forward(e).blocks[b]
    return sum(`The ${what} of ${place(e, i)}, number ${k + 1}: its list × column ${k + 1} of the ${what} grid`,
      t.asked[i].map((v, d) => ({ name: `number ${d + 1}`, a: v, b: before.blocks[b][what][d][k] })), t[what][i][k])
  }
  const seen = (e: number, i: number) => range(before.mask ? i + 1 : n(e))
  const scoreValue = (e: number, b: number, h: number, i: number, j: number) => {
    const t = forward(e).blocks[b]
    return dot(t.ask[i].slice(h * small, (h + 1) * small), t.label[j].slice(h * small, (h + 1) * small)) / root
  }
  const lookScore = (e: number, b: number, h: number, i: number, j: number): Calc => {
    const t = forward(e).blocks[b]
    return sum(`Look score of ${place(e, i)} at ${place(e, j)} = ${before.divide ? `(ask · label) ÷ √${small}` : 'ask · label'}`,
      range(small).map((k) => ({ name: `number ${h * small + k + 1}`, a: t.ask[i][h * small + k], b: t.label[j][h * small + k] })), scoreValue(e, b, h, i, j), before.divide ? root : undefined)
  }
  const lookScores = (e: number, b: number, h: number, i: number) => seen(e, i).map((k) => scoreValue(e, b, h, i, k))
  const lookShare = (e: number, b: number, h: number, i: number, j: number): Calc =>
    shareLine(`Look share of ${place(e, j)}, when ${place(e, i)} asks,`, lookScores(e, b, h, i), j, forward(e).blocks[b].looks[h][i][j])
  const lookTotal = (e: number, b: number, h: number, i: number): Calc => totalSum(lookScores(e, b, h, i), seen(e, i).map((j) => place(e, j)))
  const mix = (e: number, b: number, i: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    return sum(`Pool of ${place(e, i)}, number ${d + 1} = sum of ( look share × content )`,
      seen(e, i).map((j) => ({ name: place(e, j), a: t.looks[head(d)][i][j], b: t.content[j][d] })), t.looked[i][d])
  }
  const middle = (e: number, b: number, i: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    const terms: Term[] = [{ name: 'the pool', a: t.looked[i][d] }]
    if (before.blocks[b].add) terms.unshift({ name: 'the number that came in', a: t.input[i][d] })
    return sum(`${place(e, i)} after looking, number ${d + 1}`, terms, t.middle[i][d])
  }
  const hidden = (e: number, b: number, i: number, k: number): Calc => {
    const t = forward(e).blocks[b]
    return sum(`Middle number ${k + 1} of ${place(e, i)}: its list × column ${k + 1} of grid 1`,
      t.thinker![i].map((v, d) => ({ name: `number ${d + 1}`, a: v, b: before.blocks[b].think![0][d][k] })), t.hidden![i][k])
  }
  const thought = (e: number, b: number, i: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    return sum(`Thought of ${place(e, i)}, number ${d + 1}: middle numbers (a negative one is 0) × column ${d + 1} of grid 2`,
      t.hidden![i].map((v, k) => ({ name: `middle ${k + 1}`, a: Math.max(0, v), b: before.blocks[b].think![1][k][d] })), t.thought![i][d])
  }
  const out = (e: number, b: number, i: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    const terms: Term[] = [{ name: 'the thought', a: t.thought![i][d] }]
    if (before.blocks[b].add) terms.unshift({ name: 'the list after looking', a: t.middle[i][d] })
    return sum(`${place(e, i)} after the block, number ${d + 1}`, terms, t.out[i][d])
  }
  const scoresAt = (e: number, i: number) => before.answers.map((card) => dot(card, forward(e).last[i]))
  const sharesOf = (scores: number[]) => {
    const top = Math.max(...scores)
    const all = scores.reduce((a, s) => a + Math.exp(s - top), 0)
    return scores.map((s) => Math.exp(s - top) / all)
  }
  const sharesAt = (e: number, i: number) => sharesOf(scoresAt(e, i))
  const share = (e: number, i: number, j: number): Calc => shareLine(`Share of ${name(j)}`, scoresAt(e, i), j, sharesAt(e, i)[j])
  const shareTotal = (e: number, i: number): Calc => totalSum(scoresAt(e, i), before.tokens.map((_, j) => name(j)))
  const lossValue = (e: number, i: number) => {
    const scores = scoresAt(e, i)
    const top = Math.max(...scores)
    return Math.log(scores.reduce((a, s) => a + Math.exp(s - top), 0)) + top - scores[examples[e].targets[i]]
  }
  const pieceLoss = (e: number, i: number): Calc => {
    const y = examples[e].targets[i]
    const share = sharesAt(e, i)[y]
    return line(`loss at ${place(e, i)} = −ln(share of the right ${before.unit}, ${name(y)})`, `−ln(${fmt(share)})`, lossValue(e, i), -Math.log(share))
  }

  // ----- the blame, back -----

  const letterBlame = (e: number, i: number, j: number): Calc => {
    const share = sharesAt(e, i)[j]
    const want = examples[e].targets[i] === j ? 1 : 0
    return line(`Blame of ${name(j)} at ${place(e, i)} = share it got − share it should have got`, `${fmt(share)} − ${want}`, pieces[e].letters[i]![j], share - want)
  }
  const finalBlame = (e: number, i: number, d: number): Calc =>
    sum(`Blame of number ${d + 1} of the final list of ${place(e, i)} = every ${before.unit}'s blame × number ${d + 1} on its answer card, added`,
      pieces[e].letters[i] ? before.answers.map((card, j) => ({ name: name(j), a: pieces[e].letters[i]![j], b: card[d] })) : [], pieces[e].final[i][d])
  /** what one guess puts on one number of an answer card */
  const answerPart = (e: number, i: number, j: number, d: number): Calc => {
    const blame = pieces[e].letters[i]![j]
    const v = forward(e).last[i][d]
    return line(`Way 1, answer card of ${name(j)}, number ${d + 1} = blame of the ${before.unit} × number ${d + 1} of the final list`, `${fmt(blame)} × ${br(v)}`, blame * v, total([pieceTerms(e, 'answers', j, d)[range(i).filter((p) => pieces[e].letters[p]).length]]))
  }
  /** the blame before a rescale, from the blame after it */
  const unrescaled = (e: number, kind: Rescaling, b: number, i: number) => {
    const { from, norm } = rescaleParts(e, kind, b)
    const p = pieces[e]
    const later = kind === 'last' ? p.final[i] : kind === 'look' ? p.blocks[b].asked[i] : p.blocks[b].thinker![i]
    const m = measure(from[i])
    const g = later.map((v, d) => v * norm.scale[d])
    const average = g.reduce((a, v) => a + v, 0) / D
    const along = g.reduce((a, v, d) => a + v * m.z[d], 0) / D
    return { later, norm, m, average, along, value: (d: number) => (g[d] - average - m.z[d] * along) / m.spread }
  }
  const rescaleBlame = (e: number, kind: Rescaling, b: number, i: number, d: number, result?: number): Calc => {
    const u = unrescaled(e, kind, b, i)
    return line(`Back through the normalise, ${place(e, i)}, number ${d + 1}: (blame × scale − average 1 − normalised number × average 2) ÷ spread`,
      `(${fmt(u.later[d])} × ${br(u.norm.scale[d])} − ${br(u.average)} − ${br(u.m.z[d])} × ${br(u.along)}) ÷ ${fmt(u.m.spread)}`,
      result ?? u.value(d), (u.later[d] * u.norm.scale[d] - u.average - u.m.z[d] * u.along) / u.m.spread)
  }
  /** the two averages the way back needs. A normalised number, before scale and shift, is (number − average) ÷ spread */
  const backAverage = (e: number, kind: Rescaling, b: number, i: number, which: 1 | 2): Calc => {
    const u = unrescaled(e, kind, b, i)
    if (which === 1) return sum(`Average 1: blame × scale, over the ${D} numbers of ${place(e, i)}`, u.later.map((v, d) => ({ name: `number ${d + 1}`, a: v, b: u.norm.scale[d] })), u.average, D)
    return sum(`Average 2: (blame × scale) × normalised number, which is (number − average) ÷ spread`, u.later.map((v, d) => ({ name: `number ${d + 1}`, a: v * u.norm.scale[d], b: u.m.z[d] })), u.along, D)
  }
  /** the blame that arrives at the last block's result */
  const topBlame = (e: number, i: number, d: number): Calc =>
    before.lastNorm ? rescaleBlame(e, 'last', 0, i, d, pieces[e].top[i][d]) : line(`Blame of number ${d + 1} of ${place(e, i)}`, 'the same as the blame of the final list', pieces[e].top[i][d], pieces[e].final[i][d])

  const keptBlame = (e: number, b: number, i: number, k: number): Calc => {
    const t = forward(e).blocks[b]
    const p = pieces[e].blocks[b]
    const grid = before.blocks[b].think![1]
    return t.hidden![i][k] > 0
      ? sum(`Blame of middle number ${k + 1} of ${place(e, i)}: blame of each result number × row ${k + 1} of grid 2`, p.out[i].map((v, d) => ({ name: `number ${d + 1}`, a: v, b: grid[k][d] })), p.kept![i][k])
      : line(`Blame of middle number ${k + 1} of ${place(e, i)}`, `It was ${fmt(t.hidden![i][k])}, not above zero, so it became 0 and gets no blame`, p.kept![i][k], 0)
  }
  const thinkerBlame = (e: number, b: number, i: number, d: number): Calc => {
    const p = pieces[e].blocks[b]
    const grid = before.blocks[b].think![0]
    return sum(`Blame of number ${d + 1} going into the think step of ${place(e, i)}: each middle blame × row ${d + 1} of grid 1`,
      p.kept![i].map((v, k) => ({ name: `middle ${k + 1}`, a: v, b: grid[d][k] })), p.thinker![i][d])
  }
  const middleBlame = (e: number, b: number, i: number, d: number): Calc => {
    const p = pieces[e].blocks[b]
    const block = before.blocks[b]
    const title = `Blame of ${place(e, i)} after looking, number ${d + 1}`
    if (!block.think) return line(title, 'there is no think step, so it is the blame of the block’s result', p.middle[i][d], p.out[i][d])
    const terms: Term[] = []
    if (block.add) terms.push({ name: 'straight from the result (it was added, so it gets the same blame)', a: p.out[i][d] })
    terms.push({ name: block.norms ? 'through the think step, then back through its normalise' : 'through the think step', a: block.norms ? unrescaled(e, 'think', b, i).value(d) : p.thinker![i][d] })
    return sum(title, terms, p.middle[i][d])
  }
  const contentBlame = (e: number, b: number, j: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    const askers = range(n(e)).filter((i) => !before.mask || j <= i)
    return sum(`Content blame of ${place(e, j)}, number ${d + 1} = look share × pool blame, added over every ${before.unit} that looked`,
      askers.map((i) => ({ name: place(e, i), a: t.looks[head(d)][i][j], b: pieces[e].blocks[b].middle[i][d] })), pieces[e].blocks[b].content[j][d])
  }
  const pullOf = (e: number, b: number, h: number, i: number) => {
    const t = forward(e).blocks[b]
    const p = pieces[e].blocks[b]
    const pull = (k: number) => range(small).reduce((a, x) => a + t.content[k][h * small + x] * p.middle[i][h * small + x], 0)
    return { pull, usual: seen(e, i).reduce((a, k) => a + t.looks[h][i][k] * pull(k), 0) }
  }
  const pullCalc = (e: number, b: number, h: number, i: number, j: number): Calc => {
    const t = forward(e).blocks[b]
    return sum(`Pull of ${place(e, j)} = its content · the pool blame of ${place(e, i)}`,
      range(small).map((x) => h * small + x).map((d) => ({ name: `number ${d + 1}`, a: t.content[j][d], b: pieces[e].blocks[b].middle[i][d] })), pullOf(e, b, h, i).pull(j))
  }
  const usualPull = (e: number, b: number, h: number, i: number): Calc => {
    const { pull, usual } = pullOf(e, b, h, i)
    return sum('Average pull = sum of ( look share × pull )', seen(e, i).map((j) => ({ name: place(e, j), a: pull(j), b: forward(e).blocks[b].looks[h][i][j] })), usual)
  }
  /** The training keeps this blame already divided by √D. The articles divide one step later, in the ask and
   *  label blames, and so do the sums shown here. */
  const lookScoreBlame = (e: number, b: number, h: number, i: number, j: number) => pieces[e].blocks[b].score[h][i][j] * root
  const overRoot = before.divide ? ` ÷ √${small}` : ''
  const scoreBlame = (e: number, b: number, h: number, i: number, j: number): Calc => {
    const { pull, usual } = pullOf(e, b, h, i)
    const share = forward(e).blocks[b].looks[h][i][j]
    return line(`Look score blame of ${place(e, i)} at ${place(e, j)} = look share × ( pull − average pull )`,
      `${fmt(share)} × (${fmt(pull(j))} − ${br(usual)})`,
      lookScoreBlame(e, b, h, i, j), share * (pull(j) - usual))
  }
  const askBlame = (e: number, b: number, i: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    const p = pieces[e].blocks[b]
    return sum(`Ask blame of ${place(e, i)}, number ${d + 1} = sum of ( look score blame × label )${overRoot}`,
      seen(e, i).map((j) => ({ name: place(e, j), a: lookScoreBlame(e, b, head(d), i, j), b: t.label[j][d] })), p.ask[i][d], before.divide ? root : undefined)
  }
  const labelBlame = (e: number, b: number, j: number, d: number): Calc => {
    const t = forward(e).blocks[b]
    const p = pieces[e].blocks[b]
    return sum(`Label blame of ${place(e, j)}, number ${d + 1} = sum of ( look score blame × ask )${overRoot}`,
      range(n(e)).filter((i) => !before.mask || j <= i).map((i) => ({ name: place(e, i), a: lookScoreBlame(e, b, head(d), i, j), b: t.ask[i][d] })), p.label[j][d], before.divide ? root : undefined)
  }
  const askedBlame = (e: number, b: number, i: number, d: number): Calc => {
    const p = pieces[e].blocks[b]
    const terms = (['ask', 'label', 'content'] as const).flatMap((what) => p[what][i].map((v, k) => ({ name: `${what} blame ${k + 1}`, a: v, b: before.blocks[b][what][d][k] })))
    return sum(`Blame of number ${d + 1} of the list that was looked at, ${place(e, i)}: ask, label and content blames, each × its grid`, terms, p.asked[i][d])
  }
  const inBlame = (e: number, b: number, i: number, d: number): Calc => {
    const p = pieces[e].blocks[b]
    const block = before.blocks[b]
    const terms: Term[] = []
    if (block.add) terms.push({ name: 'straight past the look (it was added, so the same blame)', a: p.middle[i][d] })
    terms.push({ name: block.norms ? 'through the look, then back through its normalise' : 'through the look', a: block.norms ? unrescaled(e, 'look', b, i).value(d) : p.asked[i][d] })
    return sum(`Blame of what came into the block at ${place(e, i)}, number ${d + 1}`, terms, p.in[i][d])
  }
  const cardBlameCalc = (e: number, id: number, d: number): Calc => {
    const at = range(n(e)).filter((i) => examples[e].ids[i] === id)
    return sum(`Blame on the card of ${name(id)}, number ${d + 1}, from this piece`, at.map((i) => ({ name: `what arrived at place ${i + 1}`, a: pieces[e].cards[i][d] })),
      at.reduce((a, i) => a + pieces[e].cards[i][d], 0))
  }

  // ----- the weights -----

  const tables = tablesShown(before)
  const guesses = got.total

  /** what one piece puts on one number, as the values that were multiplied there */
  const pieceTerms = (e: number, key: string, row: number, d: number): Term[] => {
    const p = pieces[e]
    const f = forward(e)
    const at = range(n(e))
    const terms = (list: (i: number) => number[]): Term[] => at.map((i) => { const [a, b] = list(i); return { name: place(e, i), a, b } })
    if (key === 'cards') return at.filter((i) => p.ids[i] === row).map((i) => ({ name: place(e, i), a: p.cards[i][d] }))
    if (key === 'places') return row < n(e) ? [{ name: place(e, row), a: p.cards[row][d] }] : []
    if (key === 'answers') return at.filter((i) => p.letters[i]).map((i) => ({ name: place(e, i), a: p.letters[i]![row], b: f.last[i][d] }))
    if (key === 'last') return terms((i) => (row === 0 ? [p.final[i][d], measure(f.blocks[f.blocks.length - 1].out[i]).z[d]] : [p.final[i][d]]))
    const [bText, what] = key.split('-')
    const b = Number(bText)
    const t = f.blocks[b]
    const back = p.blocks[b]
    if (what === 'ask' || what === 'label' || what === 'content') return terms((i) => [t.asked[i][row], back[what][i][d]])
    if (what === 'think0') return terms((i) => [t.thinker![i][row], back.kept![i][d]])
    if (what === 'think1') return terms((i) => [Math.max(0, t.hidden![i][row]), back.out[i][d]])
    const norm = what === 'norm0' ? { from: t.input, blame: back.asked } : { from: t.middle, blame: back.thinker! }
    return terms((i) => (row === 0 ? [norm.blame[i][d], measure(norm.from[i]).z[d]] : [norm.blame[i][d]]))
  }
  const table = (key: string) => tables.find((t) => t.key === key)!
  const weightBlame = (key: string, row: number, d: number) => table(key).rows(got.blame)[row][d]
  const piecePart = (e: number, key: string, row: number, d: number): Calc => {
    const terms = pieceTerms(e, key, row, d)
    return sum(terms.length ? 'Blame from the piece we followed' : 'The piece we followed does not use this number, so it gives no blame', terms, total(terms))
  }
  const averaged = (first: number, key: string, row: number, d: number, shown = 6): Calc => {
    const all = examples.map((_, e) => ({ e, v: total(pieceTerms(e, key, row, d)) }))
    const rest = all.filter((x) => x.e !== first).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
    const terms = [all[first], ...rest.slice(0, shown - 1)].map((x) => ({ name: `piece ${x.e + 1}${x.e === first ? ' (the one we followed)' : ''}`, a: x.v }))
    const others = rest.slice(shown - 1)
    if (others.length) terms.push({ name: `the other ${others.length} pieces, done the same way`, a: others.reduce((s, x) => s + x.v, 0) })
    return sum(`Average blame = the blames of the ${examples.length} pieces, added, ÷ their ${guesses} guesses`, terms, weightBlame(key, row, d), guesses)
  }
  /** the change to one number: one line for plain training, four for Adam */
  const change = (key: string, row: number, d: number): Calc[] => {
    const ref = table(key)
    const old = ref.rows(before)[row][d]
    const now = ref.rows(after)[row][d]
    const g = weightBlame(key, row, d)
    const title = `${ref.name}, ${ref.rowName(row)}, number ${d + 1}`
    if (round.method === 'plain') return [line(`${title}: new number = old number − step size × average blame`, `${fmt(old)} − ${round.step} × ${br(g)}`, now, old - round.step * g)]
    const m0 = ref.rows(round.mean)[row][d]
    const v0 = ref.rows(round.square)[row][d]
    const m = 0.9 * m0 + 0.1 * g
    const v = 0.999 * v0 + 0.001 * g * g
    const f1 = 1 - 0.9 ** round.since
    const f2 = 1 - 0.999 ** round.since
    const move = (round.step * (m / f1)) / (Math.sqrt(v / f2) + 1e-8)
    return [
      line('Adam 1. The average blame, over the rounds: 0.9 × the average before + 0.1 × the blame of this round', `0.9 × ${br(m0)} + 0.1 × ${br(g)}`, m, 0.9 * m0 + 0.1 * g),
      line('Adam 2. For the usual size, the average of blame × blame: 0.999 × the average before + 0.001 × blame × blame', `0.999 × ${fmt(v0)} + 0.001 × ${br(g)} × ${br(g)}`, v, 0.999 * v0 + 0.001 * g * g),
      line(`Adam 3. change = step size × (average blame ÷ usual size). The usual size is the square root of Adam 2. Both averages started at 0, so they are first divided by ${fmt(f1)} and ${fmt(f2)} (round ${round.since} of this memory)`,
        `${round.step} × (${br(m)} ÷ ${fmt(f1)}) ÷ √(${fmt(v)} ÷ ${fmt(f2)})`, old - now, move),
      line(`${title}: new = old − change`, `${fmt(old)} − ${br(move)}`, now, old - move),
    ]
  }
  const start = () => {
    const at = biggest(tables.map((t) => t.rows(got.blame)), (t, row, d) => total(pieceTerms(0, tables[t].key, row, d)) !== 0)
    return { key: tables[at.table].key, row: at.row, col: at.col }
  }

  return {
    loss: got.loss, right: got.right, total: got.total, blame: got.blame,
    before, after, round, examples, pieces, forward, small, root, tables, table, start,
    name, place, seen, head, scoresAt, sharesAt, sharesOf, lossValue,
    input, averageOf, spreadOf, rescaled, made, lookScore, lookShare, lookTotal, share, shareTotal, mix, middle, hidden, thought, out, pieceLoss,
    letterBlame, finalBlame, answerPart, backAverage, pullCalc, usualPull, rescaleBlame, topBlame, keptBlame, thinkerBlame, middleBlame, contentBlame, scoreBlame, askBlame, labelBlame, askedBlame, inBlame,
    cardBlame: cardBlameCalc, piecePart, averaged, change, weightBlame,
  }
}

export type CardShow = ReturnType<typeof cardShow>
export type TokenShow = ReturnType<typeof tokenShow>
