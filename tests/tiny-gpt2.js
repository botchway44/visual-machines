// A GPT-2 small enough to make up in a test: random weights, one byte per piece.

function files({ layers = 2, heads = 2, size = 4, window = 8, dtype = 'F32', model_type = 'gpt2', without, extra = {} } = {}) {
  let seed = 1
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5)
  const chars = []
  for (let b = 0, spare = 0; b < 256; b++) {
    const visible = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174
    chars.push(String.fromCharCode(visible ? b : 256 + spare++))
  }
  const shapes = { wte: [256, size], wpe: [window, size], 'ln_f.weight': [size], 'ln_f.bias': [size] }
  for (let b = 0; b < layers; b++) {
    const at = `h.${b}.`
    for (const [name, shape] of Object.entries({
      'ln_1.weight': [size], 'ln_1.bias': [size], 'ln_2.weight': [size], 'ln_2.bias': [size],
      'attn.c_attn.weight': [size, 3 * size], 'attn.c_attn.bias': [3 * size],
      'attn.c_proj.weight': [size, size], 'attn.c_proj.bias': [size],
      'mlp.c_fc.weight': [size, 4 * size], 'mlp.c_fc.bias': [4 * size],
      'mlp.c_proj.weight': [4 * size, size], 'mlp.c_proj.bias': [size],
    })) shapes[at + name] = shape
  }
  const header = {}
  const parts = []
  let offset = 0
  for (const [key, shape] of Object.entries(shapes)) {
    const name = key.includes('.') ? key : `${key}.weight`
    if (name === without) continue
    const data = Float32Array.from({ length: shape.reduce((a, n) => a * n, 1) }, random)
    header[`transformer.${name}`] = { dtype, shape, data_offsets: [offset, (offset += data.byteLength)] }
    parts.push(Buffer.from(data.buffer))
  }
  // one byte each, in kinds the engine does not read
  for (const [name, kind] of Object.entries(extra)) {
    header[name] = { dtype: kind, shape: [4], data_offsets: [offset, (offset += 4)] }
    parts.push(Buffer.alloc(4))
  }
  const json = Buffer.from(JSON.stringify(header))
  const length = Buffer.alloc(8)
  length.writeBigUInt64LE(BigInt(json.length))
  const all = Buffer.concat([length, json, ...parts])
  return [
    all.buffer.slice(all.byteOffset, all.byteOffset + all.length),
    JSON.stringify({ model: { type: 'BPE', vocab: Object.fromEntries(chars.map((c, i) => [c, i])), merges: [] } }),
    JSON.stringify({ model_type, activation_function: 'gelu_new', n_layer: layers, n_head: heads, n_embd: size, n_positions: window }),
  ]
}

module.exports = { files }
