// The recipes give the card machines the same scores as the sums written for the articles.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { loadLibrary } = require('../.test-build/library.js')
const { cardMachine, reader } = require('../.test-build/recipe.js')
const { engine } = require('../.test-build/engine.js')
const golden = require('./fixtures/card-scores.json')

const library = loadLibrary(async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8')))

for (const id of Object.keys(golden)) {
  test(`${id}: scores from the recipe`, async () => {
    const machine = (await library).cards.find((m) => m.id === id)
    assert.ok(golden[machine.id].length > 0)
    for (const { clue, scores } of golden[machine.id]) {
      const run = reader(cardMachine(machine))
      const step = Array.from(clue, (ch) => run.read(machine.alphabet.indexOf(ch))).at(-1)
      assert.deepStrictEqual(Array.from(step.scores), scores)
      assert.deepStrictEqual(engine.forward(machine, clue).scores, scores)
    }
  })
}
