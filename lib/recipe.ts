// The engine. A recipe is a JSON list saying which sums to do, in which order, on which grids. The code here
// only knows the sums, so a new architecture built from them is a new recipe and no new code.

import averaged from './recipes/cards-average.json'
import gptNeo from './recipes/gpt-neo.json'
import gpt2 from './recipes/gpt2.json'
import lesson from './recipes/lesson.json'
import joined from './recipes/cards-joined.json'

export type Do = {
  do: 'card' | 'place' | 'join' | 'average' | 'rescale' | 'grid' | 'cut' | 'look' | 'add' | 'bend' | 'copy'
  in?: string | string[]
  out: string | string[]
  table?: string
  with?: string
  ask?: string
  label?: string
  content?: string
  kind?: string
  /** skip the step when the machine does not have this */
  if?: string
  /** "rescale": pass the list on unchanged when the machine has no such grid */
  optional?: boolean
  /** "add": add only when the machine has this, otherwise the second list takes the place of the first */
  keep?: string
  say?: string
  /** "grid": the file stores this grid as out by in (PyTorch's Linear), so it is turned round on reading */
  turned?: boolean
  /** "look": how far back each block looks. `each` is a list in config.json with a kind for every block;
   *  `of` gives for each kind the setting holding how many pieces it sees, or null for all of them. */
  reach?: { each: string; of: Record<string, string | null> }
}
export type Recipe = {
  name: string
  match: Record<string, string>
  shape: { blocks: string; heads: string; size: string; window: string }
  drop: string
  words: string
  /** titles and sentences for the screen of a downloaded model, in place of the ones in lib/wording/real.json */
  wording?: Record<string, string>
  start: Do[]
  block: Do[]
  end: Do[]
  score: { in: string; with: string[] }
  /** false: look scores are not divided by the square root of the size of a head */
  divide?: boolean
}

const SUMS = ['card', 'place', 'join', 'average', 'rescale', 'grid', 'cut', 'look', 'add', 'bend', 'copy']

/** Says in plain words what is wrong with a recipe somebody wrote, or nothing. */
export function validateRecipe(json: unknown): string | null {
  const r = json as Partial<Recipe> | null
  if (!r || typeof r !== 'object') return 'A recipe must be a JSON object.'
  for (const key of ['name', 'drop', 'words'] as const) if (typeof r[key] !== 'string') return `The recipe needs "${key}" as text.`
  for (const key of ['blocks', 'heads', 'size', 'window'] as const) if (typeof r.shape?.[key] !== 'string') return `The recipe needs "shape.${key}": the name of that setting in config.json.`
  for (const part of ['start', 'block', 'end'] as const) {
    const steps = r[part]
    if (!Array.isArray(steps)) return `The recipe needs "${part}", a list of steps.`
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]
      if (!step || !SUMS.includes(step.do)) return `Step ${i + 1} of "${part}" is not one of: ${SUMS.join(', ')}.`
      const at = `Step ${i + 1} of "${part}" (${step.do})`
      const text = (v: unknown) => typeof v === 'string' && v !== ''
      const two = (v: unknown) => Array.isArray(v) && v.length >= 2 && v.every(text)
      if (step.do === 'cut' ? !two(step.out) : !text(step.out)) return `${at} needs "out": ${step.do === 'cut' ? 'a list of names' : 'a name'}.`
      if (step.do === 'add' ? !two(step.in) : !['card', 'look'].includes(step.do) && !text(step.in)) return `${at} needs "in": ${step.do === 'add' ? 'two names' : 'a name'}.`
      if ((step.do === 'grid' || step.do === 'rescale') && !text(step.with)) return `${at} needs "with": the name of the grid.`
      if ((step.do === 'card' || step.do === 'place') && !text(step.table)) return `${at} needs "table".`
      if (step.do === 'look' && !(text(step.ask) && text(step.label) && text(step.content))) return `${at} needs "ask", "label" and "content".`
      if (step.do === 'bend' && !text(step.kind)) return `${at} needs "kind".`
      if (step.reach !== undefined && !(text(step.reach?.each) && step.reach.of && typeof step.reach.of === 'object')) return `${at} needs "reach.each" and "reach.of".`
    }
  }
  if (r.start![0]?.do !== 'card' || !r.start![0].table) return 'The first step of "start" must be "card", with a "table".'
  if (typeof r.score?.in !== 'string' || !Array.isArray(r.score.with)) return 'The recipe needs "score": { "in": a list, "with": the grids of answer cards }.'
  return null
}

/** For downloaded files: scores that are not numbers mean the files are wrong. Our own machines may
 *  blow up while a reader trains or edits them, and their screens say so themselves. */
export function checkScores(scores: Float64Array) {
  if (!scores.every(Number.isFinite)) throw new Error('The sums do not come out as numbers. The files are damaged or do not belong together.')
}

/** the recipes that come with the lab */
export const RECIPES: Recipe[] = [gpt2 as Recipe, gptNeo as Recipe, lesson as Recipe, joined as Recipe, averaged as Recipe]

export type Nums = Float32Array | Float64Array
export type Tensor = { shape: number[]; data: Nums }

export type Machine = {
  recipe: Recipe
  blocks: number
  heads: number
  size: number
  window: number
  vocab: number
  tensors: Map<string, Tensor>
  /** yes-or-no settings a recipe can ask about, besides the grids */
  flags?: Set<string>
  /** false: every piece may look at later ones too. Then a text has to be read all at once. */
  causal?: boolean
  /** false: look scores are not divided by the square root of the size of a head */
  divide?: boolean
  /** for each block, how many pieces a look sees, counting the newest; all of them when missing */
  reach?: number[]
  /** the tiny number that keeps a rescale from dividing by nothing */
  eps?: number
}

/** what has to be remembered to read one more piece */
export type Memory = {
  length: number
  seen: Map<string, { labels: Nums[]; contents: Nums[] }>
  recent: Nums[]
}
export const emptyMemory = (): Memory => ({ length: 0, seen: new Map(), recent: [] })

export type Lists = Record<string, Nums[]>
export type Pass = {
  /** every list after the start steps, one per piece */
  start: Lists
  /** for each block: what came in, and every list it made */
  blocks: { lists: Lists; looks: number[][][] }[]
  /** the list the scores were made from */
  last: Nums
  scores: Float64Array
}

/** list x grid + shift */
function times(v: Nums, grid: Tensor, shift?: Tensor): Nums {
  const [rows, cols] = grid.shape
  if (grid.shape.length !== 2 || rows !== v.length || (shift && shift.data.length !== cols)) throw new Error(`A grid of ${grid.shape.join(' by ')} does not fit a list of ${v.length} numbers.`)
  const out = shift ? shift.data.slice() : sameKind(grid.data, cols)
  const g = grid.data
  for (let r = 0, at = 0; r < rows; r++, at += cols) {
    const x = v[r]
    for (let c = 0; c < cols; c++) out[c] += x * g[at + c]
  }
  return out
}

/** Take away the average, divide by the spread, then times scale plus shift. */
function rescale(v: Nums, scale: Tensor, shift: Tensor, eps: number) {
  if (scale.data.length !== v.length || shift.data.length !== v.length) throw new Error(`A rescale of ${scale.data.length} numbers does not fit a list of ${v.length}.`)
  let mean = 0
  for (let i = 0; i < v.length; i++) mean += v[i]
  mean /= v.length
  let spread = 0
  for (let i = 0; i < v.length; i++) spread += (v[i] - mean) ** 2
  spread = Math.sqrt(spread / v.length + eps)
  return v.map((x, i) => (scale.data[i] * (x - mean)) / spread + shift.data[i])
}

const gelu = (x: number) => 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3)))

const bends: Record<string, (x: number) => number> = { gelu, relu: (x) => (x > 0 ? x : 0) }

const sameKind = (like: Nums, length: number): Nums => (like instanceof Float64Array ? new Float64Array(length) : new Float32Array(length))

/** Reads the pieces `ids`, which follow whatever `memory` already holds, and remembers them. */
export function run(machine: Machine, ids: number[], memory: Memory = emptyMemory()): Pass {
  const { recipe, size, heads } = machine
  const causal = machine.causal !== false
  if (!ids.length) throw new Error('There is nothing to read.')
  if (memory.length + ids.length > machine.window) throw new Error('The model cannot read further than this.')
  if (!causal && memory.length) throw new Error('This machine has to read its whole text at once.')

  const need = (name: string) => {
    const found = machine.tensors.get(name)
    if (!found) throw new Error(`The recipe asks for “${name}”, which this model does not have.`)
    return found
  }
  const has = (name: string) => machine.tensors.has(`${name}.weight`) || !!machine.flags?.has(name)

  const steps = (list: Do[], lists: Lists, block: number, looks: number[][][]) => {
    list.forEach((step, at) => {
      const name = (n: string) => n.replace('{b}', String(block))
      if (step.if && !has(name(step.if))) return
      const read = (n: string) => {
        const found = lists[n]
        if (!found) throw new Error(`The recipe uses “${n}” before making it.`)
        return found
      }
      const input = () => read(step.in as string)
      const named = step.with ? name(step.with) : ''
      const put = (value: Nums[]) => { lists[step.out as string] = value }
      switch (step.do) {
        case 'card':
        case 'place': {
          const table = need(`${step.table}.weight`).data
          const row = (r: number) => {
            if (!(r >= 0 && (r + 1) * size <= table.length)) throw new Error(`The table “${step.table}” has no row ${r + 1}.`)
            return table.subarray(r * size, (r + 1) * size)
          }
          if (step.do === 'card') return put(ids.map((id) => row(id).slice()))
          return put(input().map((v, i) => { const p = row(memory.length + i); return v.map((x, d) => x + p[d]) }))
        }
        case 'join':
        case 'average': {
          memory.recent.push(...input())
          const last = memory.recent.slice(-machine.window)
          const whole = new Float64Array(step.do === 'join' ? last.reduce((n, l) => n + l.length, 0) : size)
          if (step.do === 'join') last.reduce((from, l) => (whole.set(l, from), from + l.length), 0)
          else for (let d = 0; d < size; d++) {
            let sum = 0
            for (let p = 0; p < last.length; p++) sum += last[p][d]
            whole[d] = sum / last.length
          }
          return put([whole])
        }
        case 'copy':
          return put(input())
        case 'rescale':
          if (step.optional && !has(named)) return put(input())
          return put(input().map((v) => rescale(v, need(`${named}.weight`), need(`${named}.bias`), machine.eps ?? 1e-5)))
        case 'grid': {
          const grid = need(`${named}.weight`)
          const shift = machine.tensors.get(`${named}.bias`)
          return put(input().map((v) => times(v, grid, shift)))
        }
        case 'cut': {
          const names = step.out as string[]
          const whole = input()
          if (whole.some((v) => v.length % names.length)) throw new Error(`A list of ${whole[0].length} numbers cannot be cut into ${names.length} equal parts.`)
          names.forEach((n, i) => { lists[n] = whole.map((v) => v.slice((i * v.length) / names.length, ((i + 1) * v.length) / names.length)) })
          return
        }
        case 'add': {
          const [a, b] = (step.in as string[]).map(read)
          if (step.keep && !has(name(step.keep))) return put(b)
          if (a.some((v, i) => v.length !== b[i]?.length)) throw new Error('Two lists of different lengths cannot be added.')
          return put(a.map((v, i) => v.map((x, d) => x + b[i][d])))
        }
        case 'bend': {
          const bend = bends[step.kind ?? '']
          if (!bend) throw new Error(`The bend called “${step.kind}” is not known yet.`)
          return put(input().map((v) => v.map(bend)))
        }
        case 'look': {
          const key = `${block}:${at}`
          const seen = memory.seen.get(key) ?? { labels: [], contents: [] }
          memory.seen.set(key, seen)
          const asks = read(step.ask!)
          seen.labels.push(...read(step.label!))
          seen.contents.push(...read(step.content!))
          if (!Number.isInteger(size / heads) || [asks[0], seen.labels[0], seen.contents[0]].some((v) => v.length !== size))
            throw new Error(`Looking needs lists of ${size} numbers that ${heads} heads can share equally.`)
          const small = size / heads
          const reach = step.reach ? (machine.reach?.[block] ?? Infinity) : Infinity
          const root = machine.divide === false ? 1 : Math.sqrt(small)
          const found = asks.map((ask) => sameKind(ask, size))
          for (let head = 0; head < heads; head++) {
            const from = head * small
            looks.push(asks.map((ask, i) => {
              // a piece sees itself and the ones before it, or everything
              const many = causal ? seen.labels.length - asks.length + i + 1 : seen.labels.length
              const first = Math.max(0, many - reach)
              const scores: number[] = []
              for (let j = first; j < many; j++) {
                let sum = 0
                for (let d = from; d < from + small; d++) sum += ask[d] * seen.labels[j][d]
                scores.push(sum / root)
              }
              let top = -Infinity
              for (const s of scores) if (s > top) top = s
              const e = scores.map((s) => Math.exp(s - top))
              const total = e.reduce((a, s) => a + s, 0)
              const shares = e.map((s) => s / total)
              shares.forEach((share, j) => {
                for (let d = from; d < from + small; d++) found[i][d] += share * seen.contents[first + j][d]
              })
              // pieces out of reach get nothing, and keep their place in the list
              return first ? new Array<number>(first).fill(0).concat(shares) : shares
            }))
          }
          return put(found)
        }
        default:
          throw new Error(`The recipe step “${step.do}” is not known.`)
      }
    })
  }

  const lists: Lists = {}
  steps(recipe.start, lists, 0, [])
  const start = { ...lists }
  const blocks = Array.from({ length: machine.blocks }, (_, b) => {
    const input = lists.x
    const made: Lists = { x: input }
    const looks: number[][][] = []
    steps(recipe.block, made, b, looks)
    lists.x = made.x
    return { lists: { ...made, input }, looks }
  })
  steps(recipe.end, lists, 0, [])
  memory.length += ids.length

  const scored = lists[recipe.score.in]
  if (!scored) throw new Error(`The recipe scores “${recipe.score.in}”, which it never makes.`)
  const last = scored[scored.length - 1]
  // the first of the named grids that the model has holds the answer cards
  const answers = need(`${recipe.score.with.find((n) => machine.tensors.has(`${n}.weight`))}.weight`).data
  if (answers.length !== machine.vocab * last.length) throw new Error('The answer cards do not fit the list that is scored.')
  const scores = new Float64Array(machine.vocab)
  for (let t = 0, at = 0; t < machine.vocab; t++, at += last.length) {
    let sum = 0
    for (let d = 0; d < last.length; d++) sum += answers[at + d] * last[d]
    scores[t] = sum
  }
  return { start, blocks, last, scores }
}

export type Step = {
  last: Nums
  scores: Float64Array
  /** [block][head]: how much the newest piece looks at each piece so far */
  looks: number[][][]
}

/** Reads one piece at a time, remembering what it needs of the earlier ones. */
export function reader(machine: Machine) {
  let memory = emptyMemory()
  const read = (id: number): Step => {
    const pass = run(machine, [id], memory)
    return { last: pass.last, scores: pass.scores, looks: pass.blocks.flatMap((b) => (b.looks.length ? [b.looks.map((head) => head[0])] : [])) }
  }
  /** forget every piece after the first `keep`, so only what changed is read again */
  const rewind = (keep: number) => {
    const length = Math.min(keep, memory.length)
    memory.seen.forEach((seen) => { seen.labels.length = Math.min(seen.labels.length, length); seen.contents.length = seen.labels.length })
    memory.recent.length = Math.min(memory.recent.length, length)
    memory.length = length
  }
  return { read, rewind }
}

/** One of our card machines as the engine sees it: the recipe that fits it, and its two tables of cards. */
export function cardMachine(machine: { clue: number[][]; answer: number[][] | null; context: number; pooling: string }) {
  const table = (rows: number[][]): Tensor => {
    const data = new Float64Array(rows.length * rows[0].length)
    rows.forEach((row, i) => data.set(row, i * row.length))
    return { data, shape: [rows.length, rows[0].length] }
  }
  const tensors = new Map([['clue.weight', table(machine.clue)]])
  if (machine.answer) tensors.set('answer.weight', table(machine.answer))
  return {
    recipe: (machine.pooling === 'join' ? joined : averaged) as Recipe,
    blocks: 0, heads: 1, size: machine.clue[0].length, window: Infinity, vocab: machine.clue.length, tensors,
  }
}

/** The likeliest pieces, biggest share first. */
export function topGuesses(scores: Float64Array, many: number) {
  let top = -Infinity
  scores.forEach((s) => { if (s > top) top = s })
  let total = 0
  scores.forEach((s) => { total += Math.exp(s - top) })
  return Array.from(scores, (s, id) => ({ id, share: Math.exp(s - top) / total }))
    .sort((a, b) => b.share - a.share)
    .slice(0, many)
}
