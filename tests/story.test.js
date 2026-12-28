// The story's numbers are the ones the article and the Python library give.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const s = require('../.test-build/story.js')

const story = JSON.parse(readFileSync(join(__dirname, '../public/story/cook.json'), 'utf8'))
const place = (name) => story.dishes.findIndex((d) => d.name === name)

test('the first guess is fries, with the article\'s shares', () => {
  const out = s.guess(story, s.startCards(story, 1), story.orders)
  assert.strictEqual(out.guess, place('fries'))
  assert.strictEqual((100 * out.shares[place('fries')]).toFixed(1), '11.1')
})

test('the blame taken apart is the blame the engine trains with', () => {
  for (const size of story.sizes) {
    const cards = s.startCards(story, size)
    const each = s.questions(story).map((q) => s.blameOf(story, cards, q).blame)
    s.round(story, cards).forEach((card, i) => card.forEach((now, d) => {
      const average = each.reduce((sum, b) => sum + b[i][d], 0) / each.length
      assert.ok(Math.abs(now - (cards[i][d] - story.step * average)) < 1e-9)
    }))
  }
})

test('training lowers the loss, and more numbers learn more', () => {
  const after = story.sizes.map((size) => {
    let cards = s.startCards(story, size)
    const before = s.score(story, cards)
    for (let i = 0; i < 100; i++) cards = s.round(story, cards)
    const now = s.score(story, cards)
    assert.ok(now.loss < before.loss)
    return now.right
  })
  assert.ok(after[2] > after[0])
})
