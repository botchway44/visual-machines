// Word pieces from a file that does not name its kind, as GPT-2's own does not.
const test = require('node:test')
const assert = require('node:assert')
const { tokenizer } = require('../.test-build/tokenizer.js')

const model = { vocab: { h: 0, i: 1, hi: 2 }, merges: ['h i'] }

test('a file with merges and no kind is read as BPE', () => {
  const t = tokenizer({ model })
  assert.deepStrictEqual(t.encode('hi'), [2])
  assert.strictEqual(t.decode([2]), 'hi')
})

test('another kind is still refused', () => {
  assert.throws(() => tokenizer({ model: { ...model, type: 'Unigram' } }), /Only BPE/)
  assert.throws(() => tokenizer({ model: { vocab: {} } }), /Only BPE/)
})
