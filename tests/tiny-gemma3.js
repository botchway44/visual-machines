// A Gemma 3 small enough to make up in a test, and the same sums written out a second time, straight from
// transformers' modeling_gemma3.py, so that the engine has something independent to agree with.

const shape = { vocab: 262, size: 8, hidden: 10, heads: 4, head: 6, window: 32, reach: 3 }
const marks = { '<pad>': 0, '<eos>': 1, '<bos>': 2, '<unk>': 3 }

/** SentencePiece-style word pieces: a few glued ones, one for each plain letter, one for each byte. */
function words() {
  const pieces = [...Object.keys(marks), '▁', 'h', 'e', 'n', 't', 'he', '▁he', 'hen']
  for (let c = 97; c <= 122; c++) if (!pieces.includes(String.fromCharCode(c))) pieces.push(String.fromCharCode(c))
  for (let b = 0; pieces.length < shape.vocab - 1; b++) pieces.push(`<0x${b.toString(16).toUpperCase().padStart(2, '0')}>`)
  return {
    model: { type: 'BPE', byte_fallback: true, unk_token: '<unk>', vocab: Object.fromEntries(pieces.map((p, i) => [p, i])), merges: [['h', 'e'], '▁ he', 'he n'] },
    added_tokens: [...Object.entries(marks).map(([content, id]) => ({ id, content, special: true, normalized: false })), { id: shape.vocab - 1, content: '\n\n', special: false, normalized: false }],
    normalizer: { type: 'Replace', pattern: { String: ' ' }, content: '▁' },
    post_processor: { type: 'TemplateProcessing', single: [{ SpecialToken: { id: '<bos>', type_id: 0 } }, { Sequence: { id: 'A', type_id: 0 } }], special_tokens: { '<bos>': { id: '<bos>', ids: [2], tokens: ['<bos>'] } } },
  }
}

/** a number as 16 bits, rounded to what 16 bits can hold, and that rounded number */
function half(x, dtype) {
  const f = new Float32Array([x])
  const bits = new Uint32Array(f.buffer)
  if (dtype === 'BF16') {
    const top = bits[0] >>> 16
    bits[0] = top << 16
    return [top, f[0]]
  }
  const sign = (bits[0] >>> 16) & 0x8000
  const power = ((bits[0] >>> 23) & 255) - 112
  if (power <= 0) return [sign, sign ? -0 : 0]
  const top = sign | (power << 10) | ((bits[0] >>> 13) & 1023)
  bits[0] &= 0xffffe000
  return [top, f[0]]
}

function files({ layers = 3, dtype = 'BF16', config = {} } = {}) {
  const { vocab, size, hidden, heads, head, window, reach } = shape
  let seed = 7
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5)
  const shapes = { 'embed_tokens': [vocab, size], 'norm': [size] }
  for (let b = 0; b < layers; b++) {
    for (const [name, s] of Object.entries({
      'input_layernorm': [size], 'post_attention_layernorm': [size], 'pre_feedforward_layernorm': [size], 'post_feedforward_layernorm': [size],
      'self_attn.q_proj': [heads * head, size], 'self_attn.k_proj': [head, size], 'self_attn.v_proj': [head, size], 'self_attn.o_proj': [size, heads * head],
      'self_attn.q_norm': [head], 'self_attn.k_norm': [head],
      'mlp.gate_proj': [hidden, size], 'mlp.up_proj': [hidden, size], 'mlp.down_proj': [size, hidden],
    })) shapes[`layers.${b}.${name}`] = s
  }
  const header = {}
  const parts = []
  const grids = {}
  let offset = 0
  for (const [name, s] of Object.entries(shapes)) {
    const many = s.reduce((a, n) => a * n, 1)
    const data = dtype === 'F32' ? Float32Array.from({ length: many }, random) : new Uint16Array(many)
    const kept = new Float32Array(many)
    for (let i = 0; i < many; i++) {
      if (dtype === 'F32') kept[i] = data[i]
      else [data[i], kept[i]] = half(random(), dtype)
    }
    grids[name] = s.length === 1 ? Array.from(kept) : Array.from({ length: s[0] }, (_, r) => Array.from(kept.subarray(r * s[1], (r + 1) * s[1])))
    header[`model.${name}.weight`] = { dtype, shape: s, data_offsets: [offset, (offset += data.byteLength)] }
    parts.push(Buffer.from(data.buffer))
  }
  const json = Buffer.from(JSON.stringify(header))
  const length = Buffer.alloc(8)
  length.writeBigUInt64LE(BigInt(json.length))
  const all = Buffer.concat([length, json, ...parts])
  const settings = {
    model_type: 'gemma3_text', hidden_activation: 'gelu_pytorch_tanh', num_hidden_layers: layers, num_attention_heads: heads, num_key_value_heads: 1,
    head_dim: head, hidden_size: size, intermediate_size: hidden, max_position_embeddings: window, query_pre_attn_scalar: 9,
    sliding_window: reach, _sliding_window_pattern: 3, rope_theta: 1000000, rope_local_base_freq: 100, rms_norm_eps: 1e-6,
    attention_bias: false, attn_logit_softcapping: null, final_logit_softcapping: null, rope_scaling: null, ...config,
  }
  return { weights: all.buffer.slice(all.byteOffset, all.byteOffset + all.length), words: JSON.stringify(words()), config: JSON.stringify(settings), grids, settings }
}

// ---- the second writing of the sums, a whole text at once ----

const linear = (grid, v) => grid.map((row) => row.reduce((sum, w, i) => sum + w * v[i], 0))
const plus = (a, b) => a.map((x, i) => x + b[i])
const rmsNorm = (v, weight, eps) => {
  const variance = v.reduce((s, x) => s + x * x, 0) / v.length
  return v.map((x, i) => x * (1 / Math.sqrt(variance + eps)) * (1 + weight[i]))
}
const rotateHalf = (x) => [...x.slice(x.length / 2).map((n) => -n), ...x.slice(0, x.length / 2)]
const rotary = (x, position, base) => {
  const dim = x.length
  const invFreq = Array.from({ length: dim / 2 }, (_, i) => 1 / base ** ((2 * i) / dim))
  const emb = [...invFreq, ...invFreq].map((f) => position * f)
  const rotated = rotateHalf(x)
  return x.map((n, i) => n * Math.cos(emb[i]) + rotated[i] * Math.sin(emb[i]))
}
// erf-free GELU, "gelu_pytorch_tanh"
const gelu = (x) => 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3)))
const softmax = (s) => {
  const e = s.map((x) => Math.exp(x - Math.max(...s)))
  const total = e.reduce((a, x) => a + x, 0)
  return e.map((x) => x / total)
}

/** scores for the piece after `ids`, and how much the newest piece looks at each one, block by block */
function reference({ grids, settings }, ids) {
  const { num_attention_heads: heads, head_dim: head, num_hidden_layers: layers, rms_norm_eps: eps } = settings
  const w = (name) => grids[name]
  let states = ids.map((id) => grids.embed_tokens[id].map((x) => x * settings.hidden_size ** 0.5))
  const looks = []
  for (let b = 0; b < layers; b++) {
    const at = `layers.${b}.`
    const sliding = (b + 1) % settings._sliding_window_pattern !== 0
    const base = sliding ? settings.rope_local_base_freq : settings.rope_theta
    const normed = states.map((s) => rmsNorm(s, w(`${at}input_layernorm`), eps))
    const split = (flat) => Array.from({ length: flat.length / head }, (_, h) => flat.slice(h * head, (h + 1) * head))
    const prepare = (grid, norm) => normed.map((s, p) => split(linear(w(at + grid), s)).map((part) => rotary(rmsNorm(part, w(at + norm), eps), p, base)))
    const query = prepare('self_attn.q_proj', 'self_attn.q_norm')
    const key = prepare('self_attn.k_proj', 'self_attn.k_norm')
    const value = normed.map((s) => split(linear(w(`${at}self_attn.v_proj`), s)))
    const block = []
    const attended = query.map((q, qIdx) => {
      // causal, and in a sliding block also kv_idx > q_idx - sliding_window
      const seen = ids.map((_, kv) => kv).filter((kv) => kv <= qIdx && (!sliding || kv > qIdx - settings.sliding_window))
      return Array.from({ length: heads }, (_, h) => {
        const shares = softmax(seen.map((kv) => q[h].reduce((s, x, d) => s + x * key[kv][0][d], 0) * settings.query_pre_attn_scalar ** -0.5))
        if (qIdx === ids.length - 1) block.push(ids.map((_, kv) => (seen.includes(kv) ? shares[seen.indexOf(kv)] : 0)))
        return Array.from({ length: head }, (_, d) => seen.reduce((s, kv, j) => s + shares[j] * value[kv][0][d], 0))
      }).flat()
    })
    looks.push(block)
    states = states.map((s, p) => plus(s, rmsNorm(linear(w(`${at}self_attn.o_proj`), attended[p]), w(`${at}post_attention_layernorm`), eps)))
    states = states.map((s) => {
      const n = rmsNorm(s, w(`${at}pre_feedforward_layernorm`), eps)
      const up = linear(w(`${at}mlp.up_proj`), n)
      const gated = linear(w(`${at}mlp.gate_proj`), n).map((g, i) => gelu(g) * up[i])
      return plus(s, rmsNorm(linear(w(`${at}mlp.down_proj`), gated), w(`${at}post_feedforward_layernorm`), eps))
    })
  }
  const last = rmsNorm(states.at(-1), grids.norm, eps)
  return { scores: linear(grids.embed_tokens, last), looks }
}

module.exports = { files, reference, shape }
