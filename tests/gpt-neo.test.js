// The GPT-Neo recipe, the reader of pytorch_model.bin, and fetching from the ready list.
const test = require('node:test')
const assert = require('node:assert')
const { readReal } = require('../.test-build/model-files.js')
const { reader, run } = require('../.test-build/recipe.js')
const { readTorch } = require('../.test-build/torch-file.js')
const { fetchModel } = require('../.test-build/ready.js')
const { files, torchFile, zip } = require('./tiny-gpt-neo.js')

/** GPT-Neo's sums written out plainly, after transformers' modeling_gpt_neo.py */
function byHand({ grids, settings }, ids) {
  const g = (n) => grids[n].data
  const linear = (v, n) => {
    const [out, inside] = grids[`${n}.weight`].shape
    return Array.from({ length: out }, (_, o) => v.reduce((sum, x, i) => sum + x * g(`${n}.weight`)[o * inside + i], grids[`${n}.bias`]?.data[o] ?? 0))
  }
  const norm = (v, n) => {
    const mean = v.reduce((a, x) => a + x, 0) / v.length
    const spread = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / v.length + 1e-5)
    return v.map((x, i) => (g(`${n}.weight`)[i] * (x - mean)) / spread + g(`${n}.bias`)[i])
  }
  const gelu = (x) => 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3)))
  const size = settings.hidden_size
  const small = size / settings.num_heads
  let x = ids.map((id, p) => Array.from({ length: size }, (_, d) => g('transformer.wte.weight')[id * size + d] + g('transformer.wpe.weight')[p * size + d]))
  settings.attention_layers.forEach((kind, b) => {
    const at = `transformer.h.${b}.`
    const n = x.map((v) => norm(v, `${at}ln_1`))
    const [q, k, v] = ['q_proj', 'k_proj', 'v_proj'].map((p) => n.map((l) => linear(l, `${at}attn.attention.${p}`)))
    x = x.map((own, i) => {
      const found = new Array(size).fill(0)
      for (let from = 0; from < size; from += small) {
        const sees = ids.map((_, j) => j <= i && (kind === 'global' || j > i - settings.window_size))
        // no dividing by the square root: GPT-Neo does not
        const e = sees.map((yes, j) => (yes ? Math.exp(q[i].slice(from, from + small).reduce((a, s, d) => a + s * k[j][from + d], 0)) : 0))
        const total = e.reduce((a, s) => a + s, 0)
        e.forEach((s, j) => { for (let d = from; d < from + small; d++) found[d] += (s / total) * v[j][d] })
      }
      return linear(found, `${at}attn.attention.out_proj`).map((m, d) => own[d] + m)
    })
    x = x.map((own) => linear(linear(norm(own, `${at}ln_2`), `${at}mlp.c_fc`).map(gelu), `${at}mlp.c_proj`).map((m, d) => own[d] + m))
  })
  const last = norm(x.at(-1), 'transformer.ln_f')
  return Array.from({ length: 256 }, (_, t) => last.reduce((a, s, d) => a + s * g('transformer.wte.weight')[t * size + d], 0))
}

const ids = [3, 1, 4, 1, 5, 9, 2]

test('a GPT-Neo from a pytorch_model.bin gives the scores its own sums give', () => {
  const made = files({ layers: ['global', 'local', 'global', 'local'] })
  const model = readReal(...made.read)
  const got = run(model, ids).scores
  byHand(made, ids).forEach((want, t) => assert.ok(Math.abs(got[t] - want) < 1e-4, `piece ${t}: ${got[t]} is not ${want}`))
})

test('a local block sees only the newest pieces, a global one all of them', () => {
  const model = readReal(...files().read)
  const talk = reader(model)
  const step = ids.map((id) => talk.read(id)).at(-1)
  assert.strictEqual(step.looks[0][0].length, 7)
  assert.ok(step.looks[0][0].every((s) => s > 0))
  assert.deepStrictEqual(step.looks[1][0].slice(0, 4), [0, 0, 0, 0])
  assert.ok(step.looks[1][0].slice(4).every((s) => s > 0))
  assert.deepStrictEqual(step.scores, run(model, ids).scores) // one at a time or all at once
})

test('a GPT-Neo whose config does not fit is refused in plain words', () => {
  assert.throws(() => readReal(...files({ config: { attention_layers: ['global'] } }).read), /one for each of the 2 blocks/)
  assert.throws(() => readReal(...files({ layers: ['global', 'far'] }).read), /looks in a way called “far”/)
  assert.throws(() => readReal(...files({ config: { window_size: null } }).read), /“window_size”/)
})

const one = { 'a.weight': { shape: [2, 2], data: Float32Array.from([1, 2, 3, 4]) } }
const all = () => true

test('only the wanted grids are read, and they must be 32-bit', () => {
  const file = torchFile(one, { tied: { 'b.weight': 'a.weight' }, flags: ['a.bias'] })
  const got = readTorch(file, '', (n) => n !== 'a.bias')
  assert.deepStrictEqual([...got.keys()], ['a.weight', 'b.weight'])
  assert.deepStrictEqual([...got.get('b.weight').data], [1, 2, 3, 4])
  assert.throws(() => readTorch(file, '', all), /32-bit.*BOOL/)
})

test('a pickle that asks for anything else is refused, not run', () => {
  const bad = (pickle) => () => readTorch(zip([['archive/data.pkl', Buffer.from(pickle, 'latin1')]]), '', all)
  assert.throws(bad('\x80\x02cos\nsystem\nX\x02\x00\x00\x00ls\x85R.'), /asks for “os\.system”/)
  assert.throws(bad('\x80\x02cbuiltins\neval\n.'), /asks for “builtins\.eval”/)
  assert.throws(bad('\x80\x02ctorch\n__class__\n.'), /asks for/)
  assert.throws(bad('\x80\x02\x93.'), /instructions that are not read/) // a name taken from the stack
  assert.throws(bad('\x80\x04}.'), /saved in a way/)
  assert.throws(bad('\x80\x02ccollections\nOrderedDict\nX\x01\x00\x00\x00a\x85R.'), /whole PyTorch/)
  assert.throws(bad('\x80\x02u.'), /whole PyTorch/)
})

test('a damaged or compressed zip is refused', () => {
  const file = torchFile(one)
  assert.throws(() => readTorch(file.slice(0, file.byteLength - 30), '', all), /whole PyTorch/)
  assert.throws(() => readTorch(torchFile(one, { method: 8 }), '', all), /compressed/)
})

const remote = (url, body) => [url, { url, size: body.length }, body]
const listed = () => {
  const made = [remote('https://x/config.json', '{}'), remote('https://x/tokenizer.json', '[1]'), remote('https://x/pytorch_model.bin', 'abcd')]
  const [config, words, weights] = made.map((m) => m[1])
  return { model: { name: 'Tiny', size: 9, files: { config, words, weights } }, bodies: new Map(made.map((m) => [m[0], m[2]])) }
}

test('a ready model is fetched into the three files, telling how far it is', async () => {
  const { model, bodies } = listed()
  const seen = []
  const got = await fetchModel(model, (n) => seen.push(n), undefined, async (url) => new Response(bodies.get(url)))
  assert.strictEqual(got.name, 'Tiny')
  assert.strictEqual(got.weights.name, 'pytorch_model.bin')
  assert.strictEqual(await got.weights.text(), 'abcd')
  assert.strictEqual(seen.at(-1), 9)
})

test('a fetch that fails or comes short says so', async () => {
  const { model } = listed()
  const get = (answer) => fetchModel(model, () => {}, undefined, answer)
  await assert.rejects(get(async () => new Response('', { status: 404 })), /did not give config\.json \(error 404\)/)
  await assert.rejects(get(async () => new Response('{')), /came as 1 bytes and should be 2/)
  await assert.rejects(get(async () => { throw new TypeError('offline') }), /could not be reached/)
})

test('every model in the ready list is pinned to a version and adds up', () => {
  for (const m of require('../public/models.json')) {
    assert.match(m.revision, /^[0-9a-f]{40}$/, m.name)
    const parts = Object.values(m.files)
    assert.strictEqual(parts.reduce((a, f) => a + f.size, 0), m.size, m.name)
    for (const f of parts) assert.ok(f.url.startsWith(`https://huggingface.co/${m.repo}/resolve/${m.revision}/`), f.url)
    assert.ok(m.licence && m.line, m.name)
  }
})
