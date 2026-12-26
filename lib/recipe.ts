// Runs a downloaded model from its own files and a recipe: a JSON list saying which sums to do, in which
// order, on which grids. The code here only knows the sums. A new architecture is a new recipe.

import gpt2 from './recipes/gpt2.json'
import joined from './recipes/sankofa-8.json'
import averaged from './recipes/cards-average.json'

export type Do = {
  do: 'card' | 'place' | 'join' | 'average' | 'rescale' | 'grid' | 'cut' | 'look' | 'add' | 'bend'
  in?: string | string[]
  out: string | string[]
  table?: string
  with?: string
  ask?: string
  label?: string
  content?: string
  kind?: string
  say?: string
}
export type Recipe = {
  name: string
  match: Record<string, string>
  shape: { blocks: string; heads: string; size: string; window: string }
  drop: string
  words: string
  start: Do[]
  block: Do[]
  end: Do[]
  score: { in: string; with: string[] }
}

/** the recipes that come with the playground */
export const RECIPES: Recipe[] = [gpt2 as Recipe]

type Nums = Float32Array | Float64Array
type Tensor = { shape: number[]; data: Nums }

/** safetensors: 8 bytes of length, that much JSON saying where each grid is, then the raw numbers. */
function readTensors(buffer: ArrayBuffer, drop: string) {
  const length = Number(new DataView(buffer).getBigUint64(0, true))
  if (!(length > 0 && length < buffer.byteLength)) throw new Error('This is not a safetensors file.')
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as Record<string, { dtype: string; shape: number[]; data_offsets: [number, number] }>
  const out = new Map<string, Tensor>()
  for (const [name, t] of Object.entries(header)) {
    if (name === '__metadata__') continue
    if (t.dtype !== 'F32') throw new Error(`Only 32-bit numbers are read for now, and “${name}” is ${t.dtype}.`)
    // copied out, because the numbers may not start on a multiple of 4
    const data = new Float32Array(buffer.slice(8 + length + t.data_offsets[0], 8 + length + t.data_offsets[1]))
    out.set(name.startsWith(drop) ? name.slice(drop.length) : name, { shape: t.shape, data })
  }
  return out
}

/** Every byte written as one visible character, the way GPT-2's word pieces are stored. */
function byteChars() {
  const chars: string[] = []
  let spare = 0
  for (let b = 0; b < 256; b++) {
    const visible = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174
    chars.push(String.fromCharCode(visible ? b : 256 + spare++))
  }
  return chars
}

function tokenizer(json: { model: { type: string; vocab: Record<string, number>; merges: (string | [string, string])[] }; added_tokens?: { id: number; content: string }[] }) {
  if (json.model?.type !== 'BPE') throw new Error('Only GPT-2 style (BPE) word pieces are read for now.')
  const { vocab, merges } = json.model
  const chars = byteChars()
  const byteOf = new Map(chars.map((c, b) => [c, b]))
  const rank = new Map(merges.map((m, i) => [typeof m === 'string' ? m : m.join(' '), i]))
  const pieces = new Map<number, string>(Object.entries(vocab).map(([p, id]) => [id, p]))
  const special = new Set((json.added_tokens ?? []).map((t) => t.id))
  const split = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu
  const utf8 = new TextEncoder()

  const encode = (text: string) => (text.match(split) ?? []).flatMap((word) => {
    const parts = Array.from(utf8.encode(word), (b) => chars[b])
    for (;;) {
      // glue the neighbouring pair that was learned first, until no pair is known
      let best = -1
      let at = -1
      for (let i = 0; i + 1 < parts.length; i++) {
        const r = rank.get(`${parts[i]} ${parts[i + 1]}`)
        if (r !== undefined && (best < 0 || r < best)) { best = r; at = i }
      }
      if (at < 0) break
      parts.splice(at, 2, parts[at] + parts[at + 1])
    }
    return parts.map((p) => vocab[p]).filter((id) => id !== undefined)
  })

  const decode = (ids: number[]) => new TextDecoder().decode(new Uint8Array(
    ids.filter((id) => !special.has(id)).flatMap((id) => Array.from(pieces.get(id) ?? '', (c) => byteOf.get(c) ?? 63)),
  ))
  return { encode, decode }
}

export type Real = {
  recipe: Recipe
  blocks: number
  heads: number
  size: number
  window: number
  vocab: number
  weights: number
  tensors: Map<string, Tensor>
  encode: (text: string) => number[]
  decode: (ids: number[]) => string
}

/** A recipe handed over with the files wins; otherwise the one whose "match" fits config.json. */
export function readReal(weights: ArrayBuffer, tokenizerJson: string, configJson: string, recipeJson?: string): Real {
  const config = JSON.parse(configJson)
  const recipe = recipeJson
    ? (JSON.parse(recipeJson) as Recipe)
    : RECIPES.find((r) => Object.entries(r.match).every(([k, v]) => config[k] === v))
  if (!recipe) throw new Error(`There is no recipe for “${config.model_type}” yet. Add a recipe.json with the files.`)
  if (recipe.words !== 'byte-bpe') throw new Error(`The way of cutting text called “${recipe.words}” is not known yet.`)
  const bend = config.activation_function
  if (bend && !/gelu/.test(bend) && recipe.block.some((s) => s.kind === 'gelu')) throw new Error(`This recipe bends numbers with GELU, and this model uses “${bend}”.`)
  const tensors = readTensors(weights, recipe.drop)
  const table = tensors.get(`${recipe.start[0].table}.weight`)
  if (!table) throw new Error('The word cards this recipe asks for are not in this file.')
  return {
    recipe,
    blocks: config[recipe.shape.blocks], heads: config[recipe.shape.heads], size: config[recipe.shape.size], window: config[recipe.shape.window],
    vocab: table.shape[0],
    weights: Array.from(tensors.values()).reduce((sum, t) => sum + t.data.length, 0),
    tensors,
    ...tokenizer(JSON.parse(tokenizerJson)),
  }
}

/** list x grid + shift */
function times(v: Nums, grid: Tensor, shift?: Tensor) {
  const [rows, cols] = grid.shape
  const out = shift ? shift.data.slice() : new Float32Array(cols)
  const g = grid.data
  for (let r = 0, at = 0; r < rows; r++, at += cols) {
    const x = v[r]
    for (let c = 0; c < cols; c++) out[c] += x * g[at + c]
  }
  return out
}

/** Take away the average, divide by the spread, then times scale plus shift. */
function rescale(v: Nums, scale: Tensor, shift: Tensor) {
  let mean = 0
  for (let i = 0; i < v.length; i++) mean += v[i]
  mean /= v.length
  let spread = 0
  for (let i = 0; i < v.length; i++) spread += (v[i] - mean) ** 2
  spread = Math.sqrt(spread / v.length + 1e-5)
  return v.map((x, i) => (scale.data[i] * (x - mean)) / spread + shift.data[i])
}

const gelu = (x: number) => 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3)))

export type Step = {
  /** the list the scores were made from */
  last: Nums
  scores: Float64Array
  /** [block][head]: how much the newest piece looks at each piece so far */
  looks: number[][][]
}

/** Reads one piece at a time by following the recipe, remembering the labels and contents of earlier pieces. */
export function reader(model: Omit<Real, 'weights' | 'encode' | 'decode'>) {
  const { recipe, size, heads } = model
  const need = (name: string) => {
    const found = model.tensors.get(name)
    if (!found) throw new Error(`The recipe asks for “${name}”, which is not in this file.`)
    return found
  }
  // [block][look step inside the block]
  const memory = Array.from({ length: model.blocks }, () => recipe.block.map(() => ({ labels: [] as Nums[], contents: [] as Nums[] })))
  let place = 0
  /** the last few lists, for recipes that join or average them */
  const recent: Nums[] = []

  const run = (steps: Do[], lists: Map<string, Nums>, id: number, block: number, looks: number[][][]) => {
    steps.forEach((step, at) => {
      const list = (name = step.in as string) => lists.get(name)!
      const named = step.with?.replace('{b}', String(block))
      const put = (value: Nums) => lists.set(step.out as string, value)
      switch (step.do) {
        case 'card':
        case 'place': {
          const row = step.do === 'card' ? id : place
          const card = need(`${step.table}.weight`).data.subarray(row * size, (row + 1) * size)
          put(step.do === 'card' ? card.slice() : list().map((v, d) => v + card[d]))
          return
        }
        case 'join':
        case 'average': {
          recent.push(list())
          const last = recent.slice(-model.window)
          const long = step.do === 'join' ? last.reduce((n, l) => n + l.length, 0) : size
          const whole = new Float64Array(long)
          if (step.do === 'join') last.reduce((at, l) => (whole.set(l, at), at + l.length), 0)
          else for (let d = 0; d < size; d++) {
            let sum = 0
            for (let p = 0; p < last.length; p++) sum += last[p][d]
            whole[d] = sum / last.length
          }
          return put(whole)
        }
        case 'rescale':
          return put(rescale(list(), need(`${named}.weight`), need(`${named}.bias`)))
        case 'grid':
          return put(times(list(), need(`${named}.weight`), model.tensors.get(`${named}.bias`)))
        case 'cut': {
          const whole = list()
          const names = step.out as string[]
          const each = whole.length / names.length
          names.forEach((name, i) => lists.set(name, whole.slice(i * each, (i + 1) * each)))
          return
        }
        case 'add': {
          const [a, b] = (step.in as string[]).map((n) => list(n))
          return put(a.map((v, d) => v + b[d]))
        }
        case 'bend':
          if (step.kind !== 'gelu') throw new Error(`The bend called “${step.kind}” is not known yet.`)
          return put(list().map(gelu))
        case 'look': {
          const seen = memory[block][at]
          const ask = list(step.ask)
          seen.labels.push(list(step.label))
          seen.contents.push(list(step.content))
          const small = size / heads
          const found = new Float32Array(size)
          looks.push(Array.from({ length: heads }, (_, head) => {
            const from = head * small
            const scores = seen.labels.map((label) => {
              let sum = 0
              for (let d = from; d < from + small; d++) sum += ask[d] * label[d]
              return sum / Math.sqrt(small)
            })
            const top = Math.max(...scores)
            const e = scores.map((s) => Math.exp(s - top))
            const total = e.reduce((a, s) => a + s, 0)
            const shares = e.map((s) => s / total)
            shares.forEach((share, j) => {
              for (let d = from; d < from + small; d++) found[d] += share * seen.contents[j][d]
            })
            return shares
          }))
          return put(found)
        }
        default:
          throw new Error(`The recipe step “${step.do}” is not known.`)
      }
    })
  }

  const read = (id: number): Step => {
    if (place >= model.window) throw new Error('The model cannot read further than this.')
    const lists = new Map<string, Nums>()
    const looks: number[][][] = []
    run(recipe.start, lists, id, 0, looks)
    for (let b = 0; b < model.blocks; b++) run(recipe.block, lists, id, b, looks)
    run(recipe.end, lists, id, 0, looks)
    place++
    const last = lists.get(recipe.score.in)!
    // the first of the named grids that the file has holds the answer cards
    const answers = need(`${recipe.score.with.find((n) => model.tensors.has(`${n}.weight`))}.weight`).data
    const scores = new Float64Array(model.vocab)
    for (let t = 0, at = 0; t < model.vocab; t++, at += last.length) {
      let sum = 0
      for (let d = 0; d < last.length; d++) sum += answers[at + d] * last[d]
      scores[t] = sum
    }
    return { last, scores, looks }
  }
  /** forget every piece after the first `keep`, so only what changed is read again */
  const rewind = (keep: number) => {
    place = Math.min(keep, place)
    recent.length = Math.min(recent.length, place)
    for (const block of memory) for (const seen of block) { seen.labels.length = Math.min(seen.labels.length, place); seen.contents.length = seen.labels.length }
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
