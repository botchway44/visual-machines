// The story's numbers are the ones the article and the Python library give.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { guess, learn } = require('../.test-build/story.js')

const story = JSON.parse(readFileSync(join(__dirname, '../public/story/cook.json'), 'utf8'))
const cards = story.dishes.map((d) => d.card)
const place = (name) => story.dishes.findIndex((d) => d.name === name)
const percent = (x) => (100 * x).toFixed(1)

test('the first guess is fries, with the article\'s shares', () => {
  const out = guess(story, cards, story.orders)
  assert.strictEqual(out.guess, place('fries'))
  assert.deepStrictEqual([percent(out.shares[place('fries')]), percent(out.shares[place('burger')]), percent(out.shares[place('pizza')])], ['11.1', '10.4', '9.8'])
})

test('one change after cola gives cola a bigger share, and leaves the old cards alone', () => {
  const came = place('cola')
  const next = learn(story, cards, story.orders, came)
  assert.strictEqual(percent(guess(story, cards, story.orders).shares[came]), '8.6')
  assert.strictEqual(percent(guess(story, next, story.orders).shares[came]), '10.3')
  assert.deepStrictEqual(cards, story.dishes.map((d) => d.card))
})

test('with one number only fries or salad can win; with two, eight dishes can', () => {
  const n = story.dishes.length
  const winners = (table) => {
    const won = new Set()
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
      const out = guess(story, table, [a, b, c, d])
      if (!out.tie) won.add(story.dishes[out.guess].name)
    }
    return [...won].sort()
  }
  assert.deepStrictEqual(winners(cards), ['fries', 'salad'])
  assert.strictEqual(winners(story.dishes.map((d) => d.two)).length, 8)
})
