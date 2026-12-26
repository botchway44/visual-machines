// Reading a downloaded model's files: the weights (safetensors), the word pieces and the settings.

import { checkScores, Machine, RECIPES, Recipe, run, Tensor, validateRecipe } from './recipe'
import { tokenizer } from './tokenizer'
import { isZip, readTorch } from './torch-file'

export type Real = Machine & {
  weights: number
  encode: (text: string) => number[]
  decode: (ids: number[]) => string
}

/** safetensors: 8 bytes of length, that much JSON saying where each grid is, then the raw numbers. */
function readTensors(buffer: ArrayBuffer, drop: string, wanted: (name: string) => boolean) {
  const damaged = new Error('This is not a whole safetensors file.')
  if (buffer.byteLength < 8) throw damaged
  const length = Number(new DataView(buffer).getBigUint64(0, true))
  if (!(length > 0 && 8 + length <= buffer.byteLength)) throw damaged
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as Record<string, { dtype: string; shape: number[]; data_offsets: [number, number] }>
  const out = new Map<string, Tensor>()
  for (const [name, t] of Object.entries(header)) {
    if (name === '__metadata__') continue
    const short = name.startsWith(drop) ? name.slice(drop.length) : name
    if (!wanted(short)) continue
    if (t.dtype !== 'F32') throw new Error(`Only 32-bit numbers are read for now, and “${name}” is ${t.dtype}.`)
    const [from, to] = t.data_offsets
    const many = t.shape.reduce((a, n) => a * n, 1)
    if (!(from >= 0 && to - from === many * 4 && 8 + length + to <= buffer.byteLength)) throw damaged
    // copied out, because the numbers may not start on a multiple of 4
    const data = new Float32Array(buffer.slice(8 + length + t.data_offsets[0], 8 + length + t.data_offsets[1]))
    out.set(short, { shape: t.shape, data })
  }
  return out
}

/** A grid stored as out by in, turned to in by out, the way the engine multiplies. */
function turn({ shape: [rows, cols], data }: Tensor): Tensor {
  const out = new Float32Array(data.length)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out[c * rows + r] = data[r * cols + c]
  return { shape: [cols, rows], data: out }
}

/** How far each block looks, from the list of kinds in config.json. */
function reaches(recipe: Recipe, config: Record<string, unknown>, blocks: number) {
  const reach = recipe.block.find((s) => s.reach)?.reach
  if (!reach) return undefined
  const kinds = config[reach.each]
  if (!Array.isArray(kinds) || kinds.length !== blocks) throw new Error(`config.json needs a list called “${reach.each}”, one for each of the ${blocks} blocks.`)
  return kinds.map((kind) => {
    if (!Object.hasOwn(reach.of, String(kind))) throw new Error(`This model has a block that looks in a way called “${kind}”, which the recipe does not know.`)
    const setting = reach.of[String(kind)]
    if (setting === null) return Infinity
    const many = config[setting]
    if (!Number.isInteger(many) || (many as number) < 1) throw new Error(`config.json needs a whole number called “${setting}”.`)
    return many as number
  })
}

/** A recipe handed over with the files wins; otherwise the one whose "match" fits config.json. */
export function readReal(weights: ArrayBuffer, tokenizerJson: string, configJson: string, recipeJson?: string): Real {
  const config = JSON.parse(configJson)
  const recipe = recipeJson
    ? (JSON.parse(recipeJson) as Recipe)
    : RECIPES.find((r) => r.match.model_type !== undefined && Object.entries(r.match).every(([k, v]) => config[k] === v))
  if (!recipe) throw new Error(`There is no recipe for “${config.model_type}” yet. Add a recipe.json with the files.`)
  const wrong = validateRecipe(recipe)
  if (wrong) throw new Error(wrong)
  if (recipe.words !== 'byte-bpe') throw new Error(`The way of cutting text called “${recipe.words}” is not known yet.`)
  const bend = config.activation_function
  if (bend && !['gelu', 'gelu_new', 'gelu_pytorch_tanh'].includes(bend) && recipe.block.some((s) => s.kind === 'gelu'))
    throw new Error(`This recipe bends numbers with GELU, and this model uses “${bend}”.`)
  if (config.scale_attn_by_inverse_layer_idx) throw new Error('This model scales its looks block by block, which is not known yet.')
  const setting = (name: keyof Recipe['shape']) => {
    const value = config[recipe.shape[name]]
    if (!Number.isInteger(value) || value < 1) throw new Error(`config.json needs a whole number called “${recipe.shape[name]}”.`)
    return value as number
  }
  const [blocks, heads, size, window] = [setting('blocks'), setting('heads'), setting('size'), setting('window')]
  // the grids the recipe names, block by block, plus one block more to notice a file that has too many
  const names = new Set<string>()
  for (const step of [...recipe.start, ...recipe.block, ...recipe.end]) {
    const named = step.table ?? step.with
    if (!named) continue
    for (let b = 0; b <= (named.includes('{b}') ? blocks : 0); b++) for (const part of ['weight', 'bias']) names.add(`${named.replace('{b}', String(b))}.${part}`)
  }
  for (const answers of recipe.score.with) names.add(`${answers}.weight`)
  const tensors = (isZip(weights) ? readTorch : readTensors)(weights, recipe.drop, (name) => names.has(name))
  for (const step of recipe.block.concat(recipe.start, recipe.end)) {
    if (!step.turned || !step.with) continue
    for (let b = 0; b < (step.with.includes('{b}') ? blocks : 1); b++) {
      const name = `${step.with.replace('{b}', String(b))}.weight`
      const grid = tensors.get(name)
      if (grid?.shape.length === 2) tensors.set(name, turn(grid))
    }
  }
  const rows = (name: string, many?: number) => {
    const table = tensors.get(`${name}.weight`)
    if (!table) throw new Error(`The table “${name}” this recipe asks for is not in this file.`)
    if (table.shape.length !== 2 || table.shape[1] !== size || (many !== undefined && table.shape[0] !== many))
      throw new Error(`The table “${name}” is ${table.shape.join(' by ')}, which does not agree with config.json.`)
    return table.shape[0]
  }
  if (size % heads) throw new Error(`${size} numbers cannot be shared equally between ${heads} heads. config.json does not fit this model.`)
  const vocab = rows(recipe.start[0].table!)
  for (const step of recipe.start) if (step.do === 'place' && (!step.if || tensors.has(`${step.if}.weight`))) rows(step.table!, window)
  // blocks in the file that config.json does not count would be skipped without a word
  const beyond = recipe.block.some((s) => s.with?.includes('{b}') && tensors.has(`${s.with.replace('{b}', String(blocks))}.weight`))
  if (beyond) throw new Error(`This file has more than the ${blocks} blocks config.json says.`)
  const real: Real = {
    recipe, blocks, heads, size, window, vocab, tensors,
    divide: recipe.divide !== false && config.scale_attn_weights !== false,
    reach: reaches(recipe, config, blocks),
    eps: typeof config.layer_norm_epsilon === 'number' ? config.layer_norm_epsilon : 1e-5,
    weights: Array.from(tensors.values()).reduce((sum, t) => sum + t.data.length, 0),
    ...tokenizer(JSON.parse(tokenizerJson)),
  }
  checkScores(run(real, [0]).scores) // one piece through every step, so that a wrong fit is found now
  return real
}
