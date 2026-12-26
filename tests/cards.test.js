// The recipes give the card machines the same scores as the sums written for the articles.
const test = require('node:test')
const assert = require('node:assert')
const { presets } = require('../.test-build/presets.js')
const { cardMachine, reader } = require('../.test-build/recipe.js')
const { engine } = require('../.test-build/engine.js')
const golden = require('./fixtures/card-scores.json')

for (const machine of presets) {
  test(`${machine.id}: scores from the recipe`, () => {
    assert.ok(golden[machine.id].length > 0)
    for (const { clue, scores } of golden[machine.id]) {
      const run = reader(cardMachine(machine))
      const step = Array.from(clue, (ch) => run.read(machine.alphabet.indexOf(ch))).at(-1)
      assert.deepStrictEqual(Array.from(step.scores), scores)
      assert.deepStrictEqual(engine.forward(machine, clue).scores, scores)
    }
  })
}
