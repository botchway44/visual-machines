// A GPT-Neo small enough to make up in a test, saved the way torch.save saves it: a zip holding a pickle
// and one file of numbers per grid. Written here byte by byte, so no PyTorch is needed.

const [, words] = require('./tiny-gpt2.js').files()

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }

/** a zip that stores its files as they are */
function zip(entries, method = 0) {
  const bodies = []
  const list = []
  let at = 0
  for (const [name, data] of entries) {
    const n = Buffer.from(name)
    const pad = Buffer.alloc(8) // PyTorch pads the local header, and only that one
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(method), u32(0), u32(0), u32(data.length), u32(data.length), u16(n.length), u16(pad.length), n, pad, data])
    list.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(method), u32(0), u32(0), u32(data.length), u32(data.length), u16(n.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(at), n]))
    bodies.push(local)
    at += local.length
  }
  const central = Buffer.concat(list)
  const all = Buffer.concat([...bodies, central, u32(0x06054b50), u16(0), u16(0), u16(list.length), u16(list.length), u32(central.length), u32(at), u16(0)])
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length)
}

const op = (...codes) => Buffer.from(codes)
const text = (s) => Buffer.concat([op(0x58), u32(Buffer.byteLength(s)), Buffer.from(s)])
const name = (module, n) => Buffer.from(`c${module}\n${n}\n`)
const int = (n) => Buffer.concat([op(0x4a), u32(n)])
const tuple = (...items) => Buffer.concat([op(0x28), ...items, op(0x74)])
const ordered = Buffer.concat([name('collections', 'OrderedDict'), op(0x29, 0x52)])

/** `grids` is a list of [name, shape, storage kind, key of the numbers] */
function pickle(grids) {
  const items = grids.map(([key, shape, kind, data]) => {
    const many = shape.reduce((a, n) => a * n, 1)
    const stride = shape.map((_, d) => shape.slice(d + 1).reduce((a, n) => a * n, 1))
    const where = Buffer.concat([tuple(text('storage'), name('torch', kind), text(data), text('cpu'), int(many)), op(0x51)])
    return Buffer.concat([text(key), name('torch._utils', '_rebuild_tensor_v2'), tuple(where, int(0), tuple(...shape.map(int)), tuple(...stride.map(int)), op(0x89), ordered), op(0x52)])
  })
  return Buffer.concat([op(0x80, 2), ordered, op(0x71, 0, 0x28), ...items, op(0x75), op(0x7d), op(0x62), op(0x2e)])
}

/** `grids` maps a name to { shape, data }; grids named in `tied` share the numbers of another */
function torchFile(grids, { tied = {}, flags = [], method } = {}) {
  const keys = Object.keys(grids)
  const rows = keys.map((key, i) => [key, grids[key].shape, 'FloatStorage', String(i)])
  for (const [key, of] of Object.entries(tied)) rows.push([key, grids[of].shape, 'FloatStorage', String(keys.indexOf(of))])
  flags.forEach((key, i) => rows.push([key, [2, 2], 'BoolStorage', String(keys.length + i)]))
  return zip([
    ['archive/data.pkl', pickle(rows)],
    ['archive/byteorder', Buffer.from('little')],
    ...keys.map((key, i) => [`archive/data/${i}`, Buffer.from(grids[key].data.buffer)]),
    ...flags.map((_, i) => [`archive/data/${keys.length + i}`, Buffer.from([1, 0, 1, 1])]),
    ['archive/version', Buffer.from('3\n')],
  ], method)
}

function files({ layers = ['global', 'local'], heads = 2, size = 4, window = 8, near = 3, config = {} } = {}) {
  let seed = 7
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5)
  const grid = (...shape) => ({ shape, data: Float32Array.from({ length: shape.reduce((a, n) => a * n, 1) }, random) })
  const grids = { 'transformer.wte.weight': grid(256, size), 'transformer.wpe.weight': grid(window, size) }
  const rescale = (n) => { grids[`${n}.weight`] = grid(size); grids[`${n}.bias`] = grid(size) }
  // PyTorch's Linear keeps a grid as out by in
  const linear = (n, inside, out, bias = true) => { grids[`${n}.weight`] = grid(out, inside); if (bias) grids[`${n}.bias`] = grid(out) }
  layers.forEach((_, b) => {
    const at = `transformer.h.${b}.`
    rescale(`${at}ln_1`)
    for (const n of ['k_proj', 'v_proj', 'q_proj']) linear(`${at}attn.attention.${n}`, size, size, false)
    linear(`${at}attn.attention.out_proj`, size, size)
    rescale(`${at}ln_2`)
    linear(`${at}mlp.c_fc`, size, 4 * size)
    linear(`${at}mlp.c_proj`, 4 * size, size)
  })
  rescale('transformer.ln_f')
  const settings = {
    model_type: 'gpt_neo', activation_function: 'gelu_new', num_layers: layers.length, num_heads: heads, hidden_size: size,
    max_position_embeddings: window, window_size: near, attention_layers: layers, layer_norm_epsilon: 1e-5, ...config,
  }
  const weights = torchFile(grids, { tied: { 'lm_head.weight': 'transformer.wte.weight' }, flags: layers.map((_, b) => `transformer.h.${b}.attn.attention.bias`) })
  return { grids, settings, read: [weights, words, JSON.stringify(settings)] }
}

module.exports = { files, torchFile, zip }
