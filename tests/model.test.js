// The engine following the GPT-2 recipe, and the session that remembers what it has read.
const test = require('node:test')
const assert = require('node:assert')
const { readReal } = require('../.test-build/model-files.js')
const { reader } = require('../.test-build/recipe.js')
const { session } = require('../.test-build/session.js')
const { files } = require('./tiny-gpt2.js')
const { engine } = require('../.test-build/engine.js')

const fresh = () => readReal(...files())
const whole = (model, text) => {
  const run = reader(model)
  return model.encode(text).map((id) => run.read(id)).at(-1)
}

test('text is cut into pieces and put back', () => {
  const model = fresh()
  assert.strictEqual(model.decode(model.encode('a hen, é!')), 'a hen, é!')
})

test('every piece gets a score, and each head shares out 100%', () => {
  const step = whole(fresh(), 'hen')
  assert.strictEqual(step.scores.length, 256)
  assert.strictEqual(step.looks.length, 2)
  for (const block of step.looks) for (const head of block) {
    assert.strictEqual(head.length, 3)
    assert.ok(Math.abs(head.reduce((a, s) => a + s, 0) - 1) < 1e-9)
  }
})

test('going back and reading again gives what a fresh reading gives', async () => {
  const talk = session(fresh())
  for (const text of ['the', 'then', 'thin', 'thin', 'th', 'a']) {
    const got = await talk.take(text)
    const want = whole(fresh(), text)
    assert.deepStrictEqual(got.looks, want.looks, text)
    assert.strictEqual(got.guesses[0].id, want.scores.indexOf(Math.max(...want.scores)), text)
  }
})

test('a reading that is interrupted can be picked up again', async () => {
  const talk = session(fresh())
  let pieces = 0
  assert.strictEqual(await talk.take('hello', () => ++pieces < 3), undefined)
  assert.deepStrictEqual((await talk.take('hello')).looks, whole(fresh(), 'hello').looks)
})

test('it says when the model cannot read further, and reads the newest pieces', async () => {
  const got = await session(fresh()).take('abcdefghij')
  assert.strictEqual(got.full, true)
  assert.strictEqual(got.pieces.join(''), 'cdefghij')
})

test('files it cannot run are refused with a plain message', () => {
  assert.throws(() => readReal(...files({ model_type: 'llama' })), /no recipe for “llama”/)
  assert.throws(() => readReal(...files({ dtype: 'I32' })), /16-bit and 32-bit/)
  assert.throws(() => whole(readReal(...files({ without: 'h.1.mlp.c_fc.weight' })), 'a'), /h\.1\.mlp\.c_fc/)
})

test('after an interrupted reading, going back gives the right numbers', async () => {
  const talk = session(fresh())
  await talk.take('abc')
  await talk.take('abd', () => false)
  assert.deepStrictEqual((await talk.take('ab')).looks, whole(fresh(), 'ab').looks)
  assert.strictEqual((await talk.take('ab')).guesses[0].share, (await session(fresh()).take('ab')).guesses[0].share)
})

test('written pieces are read as pieces, even half a letter', async () => {
  const got = await session(fresh()).take('a', undefined, [0xe2, 0x80, 0x99])
  assert.deepStrictEqual(got.ids, [97, 0xe2, 0x80, 0x99])
  assert.strictEqual(got.written, '\u2019')
})

test('files that do not belong together say so', () => {
  const [weights, words, config] = files()
  const changed = (more) => JSON.stringify({ ...JSON.parse(config), ...more })
  assert.throws(() => readReal(new ArrayBuffer(0), words, config), /whole safetensors/)
  assert.throws(() => readReal(weights.slice(0, weights.byteLength - 8), words, config), /whole safetensors/)
  assert.throws(() => readReal(weights, words, changed({ n_head: 3 })), /shared equally/)
  assert.throws(() => readReal(weights, words, changed({ n_embd: 8 })), /does not agree/)
  assert.throws(() => readReal(weights, words, changed({ n_positions: 16 })), /does not agree/)
  assert.throws(() => readReal(weights, words, changed({ n_layer: 1 })), /more than the 1 blocks/)
  assert.throws(() => readReal(weights, words, config, '{"name":"x","drop":"","words":"byte-bpe"}'), /shape/)
})

test('a tensor the recipe never names is left alone, whatever its type', () => {
  const [weights, words, config] = files({ extra: { 'transformer.h.0.attn.bias': 'BOOL' } })
  const model = readReal(weights, words, config)
  assert.strictEqual(model.weights, fresh().weights)
})

test('a recipe with a missing part says which', () => {
  const recipe = require('../lib/recipes/gpt2.json')
  const broken = (change) => {
    const copy = structuredClone(recipe)
    change(copy.block)
    return () => readReal(...files(), JSON.stringify(copy))
  }
  assert.throws(broken((b) => delete b[1].with), /needs "with"/)
  assert.throws(broken((b) => (b[2].out = 'ask')), /list of names/)
  assert.throws(broken((b) => (b[5].in = 'x')), /two names/)
})

test('training with far too big a step ends in numbers that are not numbers, without a crash', () => {
  const machine = { id: 'm', name: 'm', about: '', alphabet: 'ab', context: 1, pooling: 'average', step: 100000, text: 'abab', clue: [[0.1], [0.2]], answer: [[0.3], [0.1]] }
  let now = machine
  for (let i = 0; i < 40; i++) {
    const round = engine.trainRound(now)
    if (!Number.isFinite(round.loss)) break
    now = round.model
    assert.doesNotThrow(() => engine.forward(now, 'a'))
  }
  assert.doesNotThrow(() => engine.forward({ ...machine, clue: [[1e200], [1]], answer: [[1e200], [1]] }, 'a'))
})
