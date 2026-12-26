// The attention and transformer lesson machines: their guesses come from the engine and recipes/lesson.json.
// What is here besides explains those numbers step by step, and checks a pasted file.

import { br, longSum, num, percent, tex, vector } from './engine'
import { Machine, Nums, Recipe, run, Tensor } from './recipe'
import lessonRecipe from './recipes/lesson.json'
import { courseLines } from './course-practice'
import type { Norm, Pieces, Stage, Step, TokenModel, Training, Value } from './types'
import { wording } from './wording'
import defaults from './wording/tokens.json'

export const TOKEN_LIMITS = { tokens: 200, window: 64, size: 64, hidden: 256, blocks: 8, numbers: 200000 }

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const dot = (a: number[], b: number[]) => {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return sum
}
const add = (a: number[], b: number[]) => a.map((x, i) => x + b[i])

function softmax(scores: number[]) {
  const top = Math.max(...scores)
  const e = scores.map((s) => Math.exp(s - top))
  const total = e.reduce((a, b) => a + b, 0)
  return { e, total, top, shares: e.map((x) => x / total) }
}

/** Take away the average, divide by the spread, then times scale plus shift. */
function rescale(v: number[], norm: Norm) {
  const average = v.reduce((a, b) => a + b, 0) / v.length
  const spread = Math.sqrt(v.reduce((a, b) => a + (b - average) ** 2, 0) / v.length + 1e-5)
  return { average, spread, out: v.map((x, d) => (norm.scale[d] * (x - average)) / spread + norm.shift[d]) }
}

export type BlockTrace = {
  input: number[][] // what came in, one list per token
  asked: number[][] // what is looked at (rescaled when the block rescales)
  ask: number[][]
  label: number[][]
  content: number[][]
  looks: number[][][] // [head][asking token][looked-at token]
  looked: number[][] // the pool of every token
  middle: number[][] // after the look (added or replaced)
  thinker: number[][] | null // what goes into the think step
  hidden: number[][] | null // before negative numbers become 0
  thought: number[][] | null
  out: number[][]
}

export type TokenForward = {
  ids: number[]
  inputs: number[][]
  blocks: BlockTrace[]
  last: number[][] // every token's final list
  final: number[] // the last token's final list: the answer cards score it
  scores: number[]
  shares: number[]
  guess: number
}

const smallOf = (model: TokenModel) => model.cards[0].length / model.heads

/** The machine's tables under the names its recipe uses. */
export function lessonMachine(model: TokenModel): Machine {
  const tensors = new Map<string, Tensor>()
  const table = (name: string, rows: number[][]) => {
    const data = new Float64Array(rows.length * rows[0].length)
    rows.forEach((row, i) => data.set(row, i * row.length))
    tensors.set(`${name}.weight`, { data, shape: [rows.length, rows[0].length] })
  }
  const norm = (name: string, n: Norm) => {
    tensors.set(`${name}.weight`, { data: Float64Array.from(n.scale), shape: [n.scale.length] })
    tensors.set(`${name}.bias`, { data: Float64Array.from(n.shift), shape: [n.shift.length] })
  }
  const flags = new Set<string>()
  table('cards', model.cards)
  table('answers', model.answers)
  if (model.places) table('places', model.places)
  if (model.lastNorm) norm('last', model.lastNorm)
  model.blocks.forEach((block, b) => {
    table(`b.${b}.ask`, block.ask)
    table(`b.${b}.label`, block.label)
    table(`b.${b}.content`, block.content)
    if (block.add) flags.add(`b.${b}.add`)
    if (block.norms) {
      norm(`b.${b}.norm_look`, block.norms[0])
      norm(`b.${b}.norm_think`, block.norms[1])
    }
    if (block.think) {
      table(`b.${b}.think_in`, block.think[0])
      table(`b.${b}.think_out`, block.think[1])
    }
  })
  return {
    recipe: lessonRecipe as Recipe,
    blocks: model.blocks.length, heads: model.heads, size: model.cards[0].length, window: model.window,
    vocab: model.tokens.length, tensors, flags, causal: model.mask, divide: model.divide,
  }
}

/** ids: at most `window` token numbers, the first one is at place 1. The sums follow recipes/lesson.json. */
export function forwardTokens(model: TokenModel, ids: number[]): TokenForward {
  if (!ids.length || ids.length > model.window) throw new Error('The clue has the wrong length.')
  const pass = run(lessonMachine(model), ids)
  const plain = (lists: Nums[]) => lists.map((v) => Array.from(v))
  const inputs = plain(pass.start.x)
  const blocks: BlockTrace[] = pass.blocks.map(({ lists, looks }) => ({
    input: plain(lists.input),
    asked: plain(lists.asked),
    ask: plain(lists.ask),
    label: plain(lists.label),
    content: plain(lists.content),
    // a masked piece sees only as far as itself, so these rows have different lengths
    looks,
    looked: plain(lists.looked),
    middle: plain(lists.middle),
    thinker: lists.thinker ? plain(lists.thinker) : null,
    hidden: lists.hidden ? plain(lists.hidden) : null,
    thought: lists.thought ? plain(lists.thought) : null,
    out: plain(lists.x),
  }))
  const out = blocks[blocks.length - 1].out
  const final = Array.from(pass.last)
  const last = model.lastNorm ? out.map((v) => rescale(v, model.lastNorm!).out) : out
  const scores = Array.from(pass.scores)
  const { shares } = softmax(scores)
  let guess = 0
  for (let j = 1; j < shares.length; j++) if (shares[j] > shares[guess]) guess = j
  last[last.length - 1] = final
  return { ids, inputs, blocks, last, final, scores, shares, guess }
}

// ---------- the explained trace (of the guess after the last token) ----------

const numbered = (values: number[], from = 0): Value[] => values.map((value, d) => ({ label: `number ${from + d + 1}`, value }))
const stack = (parts: [string, number[]][]) =>
  `\\begin{aligned} ${parts.map(([name, v]) => `\\text{${name}} &= ${vector(v)}`).join(' \\\\ ')} \\end{aligned}`

export function traceTokens(model: TokenModel, ids: number[], answer?: number): Step[] {
  const f = forwardTokens(model, ids)
  const n = ids.length
  const last = n - 1
  const size = model.cards[0].length
  const small = smallOf(model)
  const word = model.unit
  const many = model.blocks.length > 1
  const name = (id: number) => {
    const t = model.tokens[id]
    return t === ' ' ? 'space' : t === '\n' ? 'new line' : `'${t}'`
  }
  const at = (i: number) => `${name(ids[i])} (place ${i + 1})`
  const say = wording(defaults, model.wording, { word, size, small, heads: model.heads, count: model.tokens.length })
  const steps: Step[] = []

  steps.push({
    id: 'ids', phase: 'ids', title: say('calc.ids.title'),
    explain: say('calc.ids.explain'),
    result: ids.map((id, i) => ({ label: at(i), value: id })),
  })

  steps.push({
    id: 'cards', phase: 'cards', title: say(`calc.cards.title.${model.places ? 'places' : 'no-places'}`),
    explain: say(`calc.cards.explain.${model.places ? 'places' : 'no-places'}`),
    formula: model.places ? '\\text{input} = \\text{card} + \\text{place card}' : undefined,
    children: ids.map((id, i): Step => ({
      id: `cards/${i}`, phase: 'cards', title: say('calc.card.title', { at: at(i) }),
      explain: say(`calc.card.explain.${model.places ? 'places' : 'no-places'}`, { letter: name(id), place: i + 1, id }),
      numbers: model.places
        ? stack([['card', model.cards[id]], ['place', model.places[i]], ['input', f.inputs[i]]])
        : `\\text{input} = ${vector(f.inputs[i])}`,
      result: numbered(f.inputs[i]),
    })),
  })

  // "take away the average, divide by the spread" for one token's list
  const rescaled = (id: string, phase: Step['phase'], chip: string | undefined, v: number[], norm: Norm, who: string): Step => {
    const r = rescale(v, norm)
    return {
      id, phase, chip, title: say('calc.rescale.title', { at: who }),
      explain: say('calc.rescale.explain'),
      formula: '\\text{new} = \\text{scale} \\times \\dfrac{\\text{number} - \\text{average}}{\\text{spread}} + \\text{shift}',
      numbers: `\\text{average} = ${num(r.average)}, \\quad \\text{spread} = ${num(r.spread)}`,
      result: numbered(r.out),
      children: r.out.map((value, d): Step => ({
        id: `${id}/${d}`, phase, chip, title: say('calc.rescale-number.title', { number: d + 1 }),
        explain: say('calc.rescale-number.explain'),
        numbers: `${br(norm.scale[d])} \\times \\dfrac{${br(v[d])} - ${br(r.average)}}{${num(r.spread)}} + ${br(norm.shift[d])} = ${num(value)}`,
        result: [{ label: `number ${d + 1}`, value }],
      })),
    }
  }

  const added = (id: string, phase: Step['phase'], chip: string | undefined, a: number[], b: number[], what: string): Step => ({
    id, phase, chip, title: say('calc.add-back.title'),
    explain: say(`calc.add-back.explain.${what}`),
    formula: `\\text{new list} = \\text{list that came in} + \\text{${what}}`,
    numbers: stack([['came in', a], [what, b], ['new list', add(a, b)]]),
    result: numbered(add(a, b)),
  })

  model.blocks.forEach((block, b) => {
    const t = f.blocks[b]
    const pre = `b${b + 1}`
    const lookChip = many ? `Look ${b + 1}` : undefined
    const thinkChip = many ? `Think ${b + 1}` : undefined
    const L = { phase: 'look' as const, chip: lookChip }
    const T = { phase: 'think' as const, chip: thinkChip }
    const root = model.divide ? Math.sqrt(small) : 1

    // one new list: what is looked at, times a grid
    const made = (id: string, what: 'ask' | 'label' | 'content', i: number): Step => ({
      ...L, id, title: say(`calc.${what}.title`, { at: at(i) }), explain: say(`calc.${what}.explain`, { letter: name(ids[i]) }),
      formula: `\\text{${what}}_k = \\text{list} \\cdot \\text{column } k \\text{ of the ${what} grid}`,
      result: numbered(t[what][i]),
      children: range(size).map((k): Step => ({
        ...L, id: `${id}/${k}`, title: say(`calc.${what}-number.title`, { number: k + 1 }),
        explain: say('calc.grid-number.explain', { number: k + 1 }),
        numbers: longSum(`\\text{${what}}_{${k + 1}}`, block[what].map((row, d) => `${br(t.asked[i][d])} \\times ${br(row[k])}`), num(t[what][i][k]), 2),
        result: [{ label: `number ${k + 1}`, value: t[what][i][k] }],
      })),
    })

    const heads = range(model.heads).map((h): Step[] => {
      const id = model.heads > 1 ? `${pre}/head${h + 1}` : `${pre}/mix`
      const piece = (v: number[]) => v.slice(h * small, (h + 1) * small)
      const shares = t.looks[h][last]
      const scores = shares.map((_, j) => dot(piece(t.ask[last]), piece(t.label[j])) / root)
      const s = softmax(scores)
      // the sums are shown with plain e^score when the numbers allow it
      const plain = Math.max(...scores) < 30
      const e = plain ? scores.map(Math.exp) : s.e
      const total = e.reduce((a, c) => a + c, 0)
      return [
        {
          ...L, id: `${id}/scores`, title: say('calc.look-scores.title'),
          explain: say(`calc.look-scores.explain${model.divide ? '.divide' : ''}`, { asker: name(ids[last]) }),
          formula: model.divide ? '\\text{look score} = \\dfrac{\\text{ask} \\cdot \\text{label}}{\\sqrt{D}}' : '\\text{look score} = \\text{ask} \\cdot \\text{label}',
          result: scores.map((value, j) => ({ label: at(j), value })),
          children: scores.map((value, j): Step => ({
            ...L, id: `${id}/scores/${j}`, title: say('calc.look-score.title', { at: at(j) }),
            explain: say('calc.look-score.explain'),
            numbers: longSum('\\text{score}', piece(t.ask[last]).map((q, d) => `${br(q)} \\times ${br(piece(t.label[j])[d])}`), num(value) + (model.divide ? ` \\quad (\\text{after } \\div \\sqrt{${small}})` : ''), 2),
            result: [{ label: 'look score', value }],
          })),
        },
        {
          ...L, id: `${id}/shares`, title: say('calc.look-shares.title'),
          explain: say(`calc.look-shares.explain${plain ? '' : '.large'}`, { asker: name(ids[last]) }),
          formula: '\\text{share} = \\dfrac{e^{\\text{score}}}{\\text{total of all } e^{\\text{score}}}',
          numbers: longSum('\\text{total}', e.map(num), num(total), 3),
          result: s.shares.map((value, j) => ({ label: at(j), value })),
          children: s.shares.map((value, j): Step => ({
            ...L, id: `${id}/shares/${j}`, title: say('calc.look-share.title', { at: at(j) }),
            explain: say('calc.look-share.explain'),
            numbers: `\\dfrac{${num(e[j])}}{${num(total)}} = ${num(value)} = ${percent(value)}`,
            result: [{ label: 'look share', value }],
          })),
        },
        {
          ...L, id: `${id}/pool`, title: say('calc.mix.title'),
          explain: say('calc.mix.explain'),
          formula: '\\text{pool} = \\sum \\text{look share} \\times \\text{content}',
          result: numbered(piece(t.looked[last]), h * small),
          children: range(small).map((d): Step => ({
            ...L, id: `${id}/pool/${d}`, title: say('calc.mix-number.title', { number: h * small + d + 1 }),
            explain: say('calc.mix-number.explain', { number: h * small + d + 1 }),
            numbers: longSum('\\text{pool}', shares.map((x, j) => `${num(x)} \\times ${br(t.content[j][h * small + d])}`), num(t.looked[last][h * small + d]), 2),
            result: [{ label: `number ${h * small + d + 1}`, value: t.looked[last][h * small + d] }],
          })),
        },
      ]
    })

    const look: Step[] = [
      ...(block.norms ? [rescaled(`${pre}/rescale-look`, 'look', lookChip, t.input[last], block.norms[0], at(last))] : []),
      made(`${pre}/ask`, 'ask', last),
      {
        ...L, id: `${pre}/labels`, title: say('calc.labels.title'),
        explain: say(`calc.labels.explain${block.norms ? '.rescaled' : ''}`),
        children: ids.map((_, i) => made(`${pre}/label${i}`, 'label', i)),
      },
      {
        ...L, id: `${pre}/contents`, title: say('calc.contents.title'),
        explain: say('calc.contents.explain'),
        children: ids.map((_, i) => made(`${pre}/content${i}`, 'content', i)),
      },
      ...(model.heads === 1
        ? heads[0]
        : [
            ...heads.map((children, h): Step => ({
              ...L, id: `${pre}/head${h + 1}`, title: say('calc.head.title', { head: h + 1, from: h * small + 1, to: (h + 1) * small }),
              explain: say('calc.head.explain', { head: h + 1 }),
              result: t.looks[h][last].map((value, j) => ({ label: at(j), value })),
              children,
            })),
            {
              ...L, id: `${pre}/join`, title: say('calc.join-heads.title'),
              explain: say('calc.join-heads.explain'),
              numbers: `\\text{pool} = ${vector(t.looked[last])}`,
              result: numbered(t.looked[last]),
            },
          ]),
      ...(block.add ? [added(`${pre}/add-look`, 'look', lookChip, t.input[last], t.looked[last], 'pool')] : []),
    ]
    if (model.mask && b < model.blocks.length - 1)
      look.push({
        ...L, id: `${pre}/others`, title: say('calc.others.title'),
        explain: say('calc.others.explain'),
        children: range(last).map((i): Step => ({
          ...L, id: `${pre}/others/${i}`, title: say('calc.other.title', { at: at(i) }),
          explain: say('calc.other.explain', { letter: name(ids[i]), place: i + 1 }),
          numbers: `\\text{pool} = ${vector(t.looked[i])}`,
          result: t.looks[0][i].map((value, j) => ({ label: at(j), value })),
        })),
      })
    steps.push({
      ...L, id: `${pre}/look`, title: say(`calc.look.title${many ? '.block' : ''}`, { block: b + 1 }),
      explain: say('calc.look.explain'),
      result: model.heads === 1 ? t.looks[0][last].map((value, j) => ({ label: at(j), value })) : undefined,
      children: look,
    })

    if (block.think && t.thinker && t.hidden && t.thought) {
      const [g1, g2] = block.think
      const hidden = t.hidden[last]
      const kept = hidden.map((x) => (x > 0 ? x : 0))
      const think: Step[] = [
        ...(block.norms ? [rescaled(`${pre}/rescale-think`, 'think', thinkChip, t.middle[last], block.norms[1], at(last))] : []),
        {
          ...T, id: `${pre}/wide`, title: say('calc.wide.title', { hidden: g1[0].length }),
          explain: say('calc.wide.explain'),
          result: numbered(hidden),
          children: hidden.map((value, k): Step => ({
            ...T, id: `${pre}/wide/${k}`, title: say('calc.wide-number.title', { number: k + 1 }),
            explain: say('calc.wide-number.explain', { number: k + 1 }),
            numbers: longSum('\\text{number}', g1.map((row, d) => `${br(t.thinker![last][d])} \\times ${br(row[k])}`), num(value), 2),
            result: [{ label: `number ${k + 1}`, value }],
          })),
        },
        {
          ...T, id: `${pre}/relu`, title: say('calc.relu.title'),
          explain: say('calc.relu.explain', { below: hidden.filter((x) => x <= 0).length, hidden: hidden.length }),
          formula: '\\text{new} = \\max(0, \\text{number})',
          result: numbered(kept),
        },
        {
          ...T, id: `${pre}/narrow`, title: say('calc.narrow.title'),
          explain: say('calc.narrow.explain'),
          result: numbered(t.thought[last]),
          children: t.thought[last].map((value, k): Step => ({
            ...T, id: `${pre}/narrow/${k}`, title: say('calc.narrow-number.title', { number: k + 1 }),
            explain: say('calc.narrow-number.explain', { number: k + 1 }),
            numbers: longSum('\\text{number}', kept.flatMap((x, d) => (x > 0 ? [`${num(x)} \\times ${br(g2[d][k])}`] : [])).concat(kept.some((x) => x > 0) ? [] : ['0']), num(value), 2),
            result: [{ label: `number ${k + 1}`, value }],
          })),
        },
        ...(block.add ? [added(`${pre}/add-think`, 'think', thinkChip, t.middle[last], t.thought[last], 'thought')] : []),
      ]
      steps.push({
        ...T, id: `${pre}/think`, title: say(`calc.think.title${many ? '.block' : ''}`, { block: b + 1 }),
        explain: say('calc.think.explain'),
        result: numbered(t.out[last]),
        children: think,
      })
    }
  })

  const before = f.blocks[f.blocks.length - 1].out[last]
  steps.push({
    id: 'final', phase: 'pool', chip: 'Final list', title: say('calc.final.title'),
    explain: say(`calc.final.explain${model.lastNorm ? '.rescaled' : ''}`),
    numbers: `\\text{final list} = ${vector(f.final)}`,
    result: numbered(f.final),
    children: model.lastNorm ? [rescaled('final/rescale', 'pool', 'Final list', before, model.lastNorm, at(last))] : undefined,
  })

  steps.push({
    id: 'scores', phase: 'scores', title: say('calc.scores.title'),
    explain: say('calc.scores.explain'),
    formula: '\\text{score} = \\text{answer card} \\cdot \\text{final list}',
    result: f.scores.map((value, j) => ({ label: name(j), value })),
    children: model.answers.map((card, j): Step => ({
      id: `score/${j}`, phase: 'scores', title: say('calc.score.title', { letter: name(j) }), letter: j,
      explain: say('calc.score.explain', { letter: name(j) }),
      numbers: longSum(`\\text{score}(${tex(model.tokens[j])})`, card.map((a, d) => `${br(a)} \\times ${br(f.final[d])}`), num(f.scores[j]), 2),
      result: [{ label: 'score', value: f.scores[j] }],
    })),
  })

  const s = softmax(f.scores)
  const plain = Math.max(...f.scores) < 30
  const e = plain ? f.scores.map(Math.exp) : s.e
  const total = e.reduce((a, c) => a + c, 0)
  steps.push({
    id: 'shares', phase: 'shares', title: say('calc.shares.title'),
    explain: say(`calc.shares.explain${plain ? '' : '.large'}`),
    formula: '\\text{share} = \\dfrac{e^{\\text{score}}}{\\text{total of all } e^{\\text{score}}}',
    numbers: longSum('\\text{total}', e.map(num), num(total), 3),
    result: f.shares.map((value, j) => ({ label: name(j), value })),
    children: model.tokens.map((_, j): Step => ({
      id: `share/${j}`, phase: 'shares', title: say('calc.share.title', { letter: name(j) }), letter: j,
      explain: say('calc.share.explain'),
      numbers: `\\dfrac{${num(e[j])}}{${num(total)}} = ${num(f.shares[j])} = ${percent(f.shares[j])}`,
      result: [{ label: name(j), value: f.shares[j] }],
    })),
  })

  steps.push({
    id: 'guess', phase: 'guess', title: say('calc.guess.title', { letter: name(f.guess) }), letter: f.guess,
    explain: say('calc.guess.explain'),
    numbers: `\\text{biggest share} = ${percent(f.shares[f.guess])} \\text{ for } ${tex(model.tokens[f.guess])}`,
    result: [{ label: name(f.guess), value: f.shares[f.guess] }],
  })

  if (answer !== undefined) {
    const loss = f.shares[answer] > 1e-300 ? -Math.log(f.shares[answer]) : Math.log(s.total) + s.top - f.scores[answer]
    steps.push({
      id: 'loss', phase: 'loss', title: say('calc.loss.title'), letter: answer,
      explain: say('calc.loss.explain', { letter: name(answer) }),
      formula: '\\text{loss} = -\\ln(\\text{share of the right answer})',
      numbers: `-\\ln(${num(f.shares[answer])}) = ${num(loss)}`,
      result: [{ label: 'loss', value: loss }],
    })
  }
  return steps
}

// ---------- reading text ----------

/** The tokens in typed text: words and marks for a word machine, single letters for a letter machine. */
export function tokensIn(model: TokenModel, text: string): string[] {
  return model.unit === 'word' ? text.toLowerCase().match(/[a-z]+|[^\sa-z]/g) ?? [] : Array.from(text)
}

export function idOf(model: TokenModel, token: string): number {
  const id = model.tokens.indexOf(token)
  return id >= 0 ? id : model.tokens.indexOf(token.toLowerCase())
}

/** The last tokens the machine knows, at most `window` of them. */
export function readClue(model: TokenModel, text: string): { ids: number[]; unknown: string[]; typed: number } {
  const unknown: string[] = []
  const ids: number[] = []
  for (const token of tokensIn(model, text)) {
    const id = idOf(model, token)
    if (id >= 0) ids.push(id)
    else if (!unknown.includes(token)) unknown.push(token)
  }
  const typed = ids.length
  if (!typed) ids.push(Math.max(0, model.tokens.indexOf(model.unit === 'letter' ? ' ' : '.')))
  return { ids: ids.slice(-model.window), unknown, typed }
}

// ---------- practice ----------

/** One piece of practice: what is read, and at which places the next token is guessed (-1: no guess there). */
export type Example = { ids: number[]; targets: number[] }

export type Practice = { count: number; get: (i: number) => Example; sampled: boolean; /** pieces of one long text */ text: boolean; lines?: string[] }

/** the stages of a "training" block, in order; `seed` is the stage's own addition to the block's seed */
export function stagesOf(t: Training): Stage[] {
  const { name, rounds, step, part, text, lines, make } = t
  return [{ name, rounds, step, part, text, lines, make }, ...(Array.isArray(t.then) ? t.then : [])]
}

/** The pieces of some practice of a machine. Says in plain words what is wrong with it. */
export function practiceOf(model: TokenModel, from: Pieces = model.training!): Practice {
  const t = model.training!
  const ids = (text: string) =>
    tokensIn(model, text).map((token) => {
      const id = idOf(model, token)
      if (id < 0) throw new Error(`The practice has '${token}', and this machine has no card for it.`)
      return id
    })
  /** tokens to an example; `from` is the first token that is guessed */
  const piece = (all: number[], from: number): Example => {
    const cut = all.slice(0, model.window + 1)
    const read = cut.slice(0, -1)
    return { ids: read, targets: read.map((_, i) => (i + 1 >= from && (model.everyAsks || i === read.length - 1) ? cut[i + 1] : -1)) }
  }
  if (typeof from.text === 'string') {
    const all = ids(from.text)
    const count = all.length - model.window
    if (count < 1) throw new Error('The practice text is shorter than what the machine reads at once.')
    return { count, get: (i) => piece(all.slice(i, i + model.window + 1), 1), sampled: count > t.batch, text: true }
  }
  const lines = from.make ? courseLines(from.make, model.window) : from.lines
  if (!Array.isArray(lines) || !lines.length) throw new Error('"training" needs "text", "lines" or "make".')
  const made = new Map<number, Example>()
  const get = (i: number) => {
    let example = made.get(i)
    if (example) return example
    const line = lines[i]
    if (typeof line !== 'string') throw new Error('Every line of practice must be text.')
    const bar = line.indexOf('|')
    const before = bar < 0 ? [] : ids(line.slice(0, bar))
    const all = before.concat(ids(bar < 0 ? line : line.slice(bar + 1)))
    if (all.length > model.window + 1) throw new Error(`The practice line “${line}” is too long: this machine reads ${model.window} ${model.unit}s and guesses one more.`)
    example = piece(all, bar < 0 ? 1 : before.length)
    if (example.targets.every((y) => y < 0)) throw new Error(`The practice line “${line}” has nothing to guess.`)
    made.set(i, example)
    return example
  }
  // lines written in a file are all checked now; made ones are read when their turn comes
  if (!from.make) lines.forEach((_, i) => get(i))
  return { count: lines.length, get, sampled: lines.length > t.batch, text: false, lines }
}

function checkTraining(model: TokenModel): string | null {
  const t = model.training as unknown as Record<string, unknown>
  if (!t || typeof t !== 'object') return '"training" must be an object.'
  const whole = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max
  if (!whole(t.batch, 256)) return '"training.batch" must be a whole number from 1 to 256.'
  if (!Number.isInteger(t.seed)) return '"training.seed" must be a whole number.'
  if (t.method !== 'plain' && t.method !== 'adam') return '"training.method" must be "plain" or "adam".'
  if (t.note !== undefined && typeof t.note !== 'string') return '"training.note" must be text.'
  if (t.grids !== undefined && !(typeof t.grids === 'number' && t.grids > 0 && isFinite(t.grids))) return '"training.grids" must be a number above 0.'
  if (t.then !== undefined && (!Array.isArray(t.then) || t.then.length > 8 || t.then.some((x) => !x || typeof x !== 'object'))) return '"training.then" must be a list of up to 8 stages.'
  if (t.test !== undefined && (!Array.isArray(t.test) || t.test.length > 4 || t.test.some((x) => !x || typeof x.name !== 'string'))) return '"training.test" must be a list of up to 4 tests, each with a "name".'
  const stages = stagesOf(model.training!)
  const tests = model.training!.test ?? []
  for (const stage of stages) {
    if (!whole(stage.rounds, 100000)) return '"training.rounds" must be a whole number from 1 to 100000.'
    if (typeof stage.step !== 'number' || !(stage.step > 0) || !isFinite(stage.step)) return '"training.step" must be a number above 0.'
    if (stage.part !== undefined && !whole(stage.part, 100000)) return '"training.part" must be a whole number from 1 to 100000.'
    if (stage.seed !== undefined && !Number.isInteger(stage.seed) && stage !== stages[0]) return 'The "seed" of a stage must be a whole number.'
  }
  const long = [...stages, ...tests].reduce((a, p) => a + (typeof p.text === 'string' ? p.text.length : Array.isArray(p.lines) ? p.lines.join('').length : 0), 0)
  if (long > 200000) return 'The practice is too long for this page.'
  try {
    for (const pieces of [...stages, ...tests]) practiceOf(model, pieces)
  } catch (e) {
    return (e as Error).message
  }
  return null
}

// ---------- checking a pasted model ----------

export function validateTokens(json: unknown): string | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return 'The model must be a JSON object.'
  const m = json as Record<string, any>
  const L = TOKEN_LIMITS
  if (m.kind !== 'transformer') return '"kind" must be "transformer".'
  if (m.version !== 1) return 'This page reads "version": 1 of the file.'
  for (const key of ['id', 'name', 'about', 'start']) if (typeof m[key] !== 'string') return `"${key}" must be text.`
  if (m.unit !== 'letter' && m.unit !== 'word') return '"unit" must be "letter" or "word".'
  if (!Array.isArray(m.tokens) || m.tokens.length < 2 || m.tokens.length > L.tokens || m.tokens.some((t: unknown) => typeof t !== 'string' || !t))
    return `"tokens" must be a list of 2 to ${L.tokens} letters or words.`
  if (new Set(m.tokens).size !== m.tokens.length) return '"tokens" has the same one twice.'
  if (!Number.isInteger(m.window) || m.window < 1 || m.window > L.window) return `"window" must be a whole number from 1 to ${L.window}.`
  const size = Array.isArray(m.cards?.[0]) ? m.cards[0].length : 0
  if (size < 1 || size > L.size) return `Each card needs 1 to ${L.size} numbers.`
  if (!Number.isInteger(m.heads) || m.heads < 1 || size % m.heads) return '"heads" must divide the number of numbers on a card.'
  for (const key of ['mask', 'everyAsks', 'divide']) if (typeof m[key] !== 'boolean') return `"${key}" must be true or false.`
  if (!Array.isArray(m.blocks) || !m.blocks.length || m.blocks.length > L.blocks) return `"blocks" must be a list of 1 to ${L.blocks} blocks.`

  let count = 0
  const list = (v: unknown, length: number) => Array.isArray(v) && v.length === length && v.every((x) => typeof x === 'number' && isFinite(x))
  const table = (t: unknown, name: string, rows: number, cols: number) => {
    if (!Array.isArray(t) || t.length !== rows || !t.every((row) => list(row, cols))) return `"${name}" needs ${rows} rows of ${cols} numbers.`
    count += rows * cols
    return null
  }
  const norm = (v: any, name: string) => (v && list(v.scale, size) && list(v.shift, size) ? null : `"${name}" needs "scale" and "shift", ${size} numbers each.`)
  const V = m.tokens.length
  let bad = table(m.cards, 'cards', V, size) ?? table(m.answers, 'answers', V, size)
  if (!bad && m.places !== null) bad = table(m.places, 'places', m.window, size)
  for (let b = 0; !bad && b < m.blocks.length; b++) {
    const block = m.blocks[b]
    if (!block || typeof block.add !== 'boolean') return `Block ${b + 1} needs "add": true or false.`
    bad = table(block.ask, `block ${b + 1} ask`, size, size) ?? table(block.label, `block ${b + 1} label`, size, size) ?? table(block.content, `block ${b + 1} content`, size, size)
    if (!bad && block.norms !== null)
      bad = Array.isArray(block.norms) && block.norms.length === 2 ? norm(block.norms[0], 'norms') ?? norm(block.norms[1], 'norms') : `Block ${b + 1}: "norms" must be null or two rescales.`
    if (!bad && block.think !== null) {
      const hidden = block.think?.[0]?.[0]?.length
      if (!(hidden >= 1 && hidden <= L.hidden)) return `Block ${b + 1}: "think" must be null or two grids with at most ${L.hidden} middle numbers.`
      bad = table(block.think[0], `block ${b + 1} think, first grid`, size, hidden) ?? table(block.think[1], `block ${b + 1} think, second grid`, hidden, size)
    }
  }
  if (!bad && m.lastNorm !== null) bad = norm(m.lastNorm, 'lastNorm')
  if (bad) return bad
  if (count > L.numbers) return 'This model is too large for this page.'
  return m.training === undefined ? null : checkTraining(m as TokenModel)
}
