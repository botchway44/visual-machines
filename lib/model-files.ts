// Reading a downloaded model's files: the weights (safetensors), the word pieces and the settings.

import { Machine, RECIPES, Recipe, Tensor } from './recipe'
import { tokenizer } from './tokenizer'

export type Real = Machine & {
  weights: number
  encode: (text: string) => number[]
  decode: (ids: number[]) => string
}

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

/** A recipe handed over with the files wins; otherwise the one whose "match" fits config.json. */
export function readReal(weights: ArrayBuffer, tokenizerJson: string, configJson: string, recipeJson?: string): Real {
  const config = JSON.parse(configJson)
  const recipe = recipeJson
    ? (JSON.parse(recipeJson) as Recipe)
    : RECIPES.find((r) => r.match.model_type !== undefined && Object.entries(r.match).every(([k, v]) => config[k] === v))
  if (!recipe) throw new Error(`There is no recipe for “${config.model_type}” yet. Add a recipe.json with the files.`)
  if (recipe.words !== 'byte-bpe') throw new Error(`The way of cutting text called “${recipe.words}” is not known yet.`)
  const bend = config.activation_function
  if (bend && !/gelu/.test(bend) && recipe.block.some((s) => s.kind === 'gelu')) throw new Error(`This recipe bends numbers with GELU, and this model uses “${bend}”.`)
  const tensors = readTensors(weights, recipe.drop)
  const table = tensors.get(`${recipe.start[0].table}.weight`)
  if (!table) throw new Error('The word cards this recipe asks for are not in this file.')
  const setting = (name: keyof Recipe['shape']) => {
    const value = config[recipe.shape[name]]
    if (!Number.isInteger(value) || value < 1) throw new Error(`config.json needs a whole number called “${recipe.shape[name]}”.`)
    return value as number
  }
  return {
    recipe,
    blocks: setting('blocks'), heads: setting('heads'), size: setting('size'), window: setting('window'),
    vocab: table.shape[0],
    weights: Array.from(tensors.values()).reduce((sum, t) => sum + t.data.length, 0),
    tensors,
    ...tokenizer(JSON.parse(tokenizerJson)),
  }
}
