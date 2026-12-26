// The example files shown to readers, and the parts of an uploaded card machine that the training uses.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { engine } = require('../.test-build/engine.js')

for (const file of ['components/lab/setup.tsx', 'app/docs/page.tsx']) {
  test(`${file}: the card machine shown there can be used once its rows are filled in`, () => {
    const source = readFileSync(join(__dirname, '..', file), 'utf8')
    const shown = source.match(/`(\{\n  "id": "mine"[^`]*)`/)[1]
    const letters = shown.match(/"alphabet": "([^"]*)"/)[1].length
    const made = JSON.parse(
      shown.replace(/\/\/.*/g, '').replace(/\[(\[[^\]]*\]), \.\.\.\]/g, (_, row) => `[${Array(letters).fill(row).join()}]`)
    )
    assert.strictEqual(engine.validate(made), null)
    assert.ok(engine.trainRound(made).total > 0)
  })
}

test('a card machine with a "training" entry that cannot be used is turned down', () => {
  const card = { id: 'a', name: 'a', about: '', alphabet: 'ab', context: 1, pooling: 'average', clue: [[1], [2]], answer: null, step: 1, text: 'abab' }
  assert.strictEqual(engine.validate({ ...card, training: { rounds: 50, seed: 3 } }), null)
  assert.match(engine.validate({ ...card, training: null }), /"training" must be/)
  assert.match(engine.validate({ ...card, training: { rounds: 'many' } }), /training.rounds/)
  assert.match(engine.validate({ ...card, training: { seed: 0.5 } }), /training.seed/)
})
