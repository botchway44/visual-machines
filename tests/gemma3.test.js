// The Gemma 3 recipe against the second writing of the sums, on a made-up model. The real model has not been run.
const test = require('node:test')
const assert = require('node:assert')
const { readReal } = require('../.test-build/model-files.js')
const { reader, run, topGuesses } = require('../.test-build/recipe.js')
const { session } = require('../.test-build/session.js')
const { files, reference } = require('./tiny-gemma3.js')

const load = (made) => readReal(made.weights, made.words, made.config)
const close = (got, want, what) => {
  assert.strictEqual(got.length, want.length, what)
  got.forEach((x, i) => assert.ok(Math.abs(x - want[i]) <= 1e-3 * Math.max(1, Math.abs(want[i])), `${what} ${i}: ${x} is not ${want[i]}`))
}

for (const dtype of ['BF16', 'F16', 'F32']) {
  test(`${dtype} weights give the reference's scores and looks, piece by piece`, () => {
    const made = files({ dtype })
    const model = load(made)
    const ids = [2, 40, 9, 11, 80, 7, 30, 5, 22, 6]
    const one = reader(model)
    ids.forEach((id, i) => {
      const got = one.read(id)
      const want = reference(made, ids.slice(0, i + 1))
      close(got.scores, want.scores, `scores after ${i + 1}`)
      got.looks.forEach((block, b) => block.forEach((head, h) => close(head, want.looks[b][h], `looks ${b}.${h}`)))
    })
    close(run(model, ids).scores, reference(made, ids).scores, 'all at once')
  })
}

test('a list of block types in config.json is followed', () => {
  const by = (layer_types) => Array.from(run(load(files({ config: { layer_types } })), [2, 4, 5, 6, 7, 8]).scores)
  const usual = Array.from(run(load(files()), [2, 4, 5, 6, 7, 8]).scores)
  assert.deepStrictEqual(by(['sliding_attention', 'sliding_attention', 'full_attention']), usual)
  assert.notDeepStrictEqual(by(['full_attention', 'full_attention', 'full_attention']), usual)
})

test('spaces become marks, unknown letters become bytes, and the beginning mark leads', () => {
  const model = load(files())
  const { vocab } = JSON.parse(files().words).model
  assert.deepStrictEqual(model.encode('hen he'), [2, vocab.hen, vocab['▁he']])
  assert.deepStrictEqual(model.encode('é\n\n h'), [2, vocab['<0xC3>'], vocab['<0xA9>'], 261, vocab['▁'], vocab.h])
  assert.deepStrictEqual(model.encode('<eos>a'), [2, 1, vocab.a])
  assert.strictEqual(model.decode(model.encode('the hen é\n\n')), 'the hen é\n\n')
})

test('the screen gets a name for the beginning mark, and can go back', async () => {
  const talk = session(load(files()))
  await talk.take('the hen')
  const got = await talk.take('the h')
  assert.strictEqual(got.pieces[0], '<bos>')
  assert.deepStrictEqual(got.looks, (await session(load(files())).take('the h')).looks)
})

test('settings that need unknown sums are refused', () => {
  for (const config of [{ rope_scaling: { rope_type: 'linear', factor: 8 } }, { final_logit_softcapping: 30 }, { use_bidirectional_attention: true }])
    assert.throws(() => load(files({ config })), /not known yet/)
  assert.throws(() => load(files({ config: { sliding_window: 0 } })), /sliding_window/)
  assert.throws(() => load(files({ config: { layer_types: ['full_attention'] } })), /each of the 3 blocks/)
})

test('the likeliest pieces come out as sorting would give them, ties in card order', () => {
  const scores = Float64Array.from({ length: 500 }, (_, i) => (i * 37) % 23)
  const sorted = Array.from(scores, (s, id) => ({ s, id })).sort((a, b) => b.s - a.s).slice(0, 8)
  assert.deepStrictEqual(topGuesses(scores, 8).map((g) => g.id), sorted.map((g) => g.id))
})
