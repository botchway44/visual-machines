// The stories' numbers are the ones the articles and the Python library give.
const test = require('node:test')
const assert = require('node:assert')
const { join } = require('node:path')
const s = require('../.test-build/story.js')
const { evaluate } = require('../.test-build/engine.js')
const { readStories } = require('../.test-build/story-files.js')

const root = join(__dirname, '..')
const stories = readStories(root)
const [meals, letters] = ['meals', 'letters'].map((id) => stories.find((story) => story.id === id))
/** the letters of some dishes */
const dishes = (...names) => names.map((name) => meals.alphabet[meals.things.findIndex((t) => t.name === name)]).join('')
const name = (story, i) => story.things[i].name

test('the first guess is fries, with the article\'s shares', () => {
  const out = s.guess(s.startModel(meals, 1), meals.start)
  assert.strictEqual(name(meals, out.guess), 'fries')
  assert.strictEqual((100 * out.shares[out.guess]).toFixed(1), '11.1')
})

test('the trained letter machine guesses c after "the "', () => {
  const out = s.guess(s.readyModel(letters), letters.start)
  assert.strictEqual(name(letters, out.guess), 'c')
  assert.strictEqual((100 * out.shares[out.guess]).toFixed(1), '29.3')
})

test('random letter cards are the library\'s', () => {
  const model = s.startModel(letters, 2)
  assert.deepStrictEqual(model.clue[0], [0.2788535969157675, -0.9499784895546661])
  assert.strictEqual(model.answer[0].length, 8)
  assert.ok(Math.abs(model.answer[0][0] - 0.27136888852880037) < 1e-15)
})

test('what cannot be read is named, and short text is filled with spaces', () => {
  const out = s.guess(s.readyModel(letters), 'z9')
  assert.deepStrictEqual(out.unknown, ['z', '9'])
  assert.strictEqual(out.filled, 4)
})

test('training lowers the loss in both stories', () => {
  for (const story of stories) {
    const start = s.startModel(story, story.ready.size)
    assert.ok(evaluate(s.train(start, 50)).loss < evaluate(start).loss)
  }
})

test('the trained meal machine follows the mood', () => {
  const model = s.readyModel(meals)
  const after = (...names) => name(meals, s.guess(model, dishes(...names)).guess)
  assert.strictEqual(after('pizza', 'cola', 'fries', 'burger'), 'cola')
  assert.strictEqual(after('salad', 'apple', 'salad', 'apple'), 'salad')
})

test('every story has every page, and no other', () => {
  for (const story of stories) assert.deepStrictEqual(story.parts.map((p) => p.key), [...s.PAGES])
})

test('the code on a page follows the screen', () => {
  const part = (story, key) => story.parts.find((p) => p.key === key)
  const state = { held: [5, 6, 7, 8], size: 8, rounds: 3, at: 2, ready: false }
  const meal = s.pageCode(meals, part(meals, 'wrong'), state)
  assert.match(meal.setup, /clue = "cola salad cake green-tea"/)
  assert.match(meal.setup, /train_on\(questions, rounds=3\)/)
  assert.match(meal.code, /questions\[2\]/)
  // a new line among the letters stays inside its quotes
  const newline = letters.alphabet.indexOf('\n')
  assert.match(s.pageCode(letters, part(letters, 'pick'), { ...state, held: [1, 2, 3, newline] }).setup, /clue = "the\\n"/)
})
