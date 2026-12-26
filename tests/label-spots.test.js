// The score labels on the start screen never lie on top of each other.
const test = require('node:test')
const assert = require('node:assert')
const { labelSpots } = require('../.test-build/label-spots.js')

const clear = (spots, sizes) => spots.forEach(([x, y], i) => spots.slice(i + 1).forEach(([x2, y2], j) => {
  const [w, h] = sizes[i]
  const [w2, h2] = sizes[i + 1 + j]
  assert.ok(Math.abs(x - x2) >= (w + w2) / 2 || Math.abs(y - y2) >= (h + h2) / 2, `labels ${i} and ${i + 1 + j} touch`)
}))

const layouts = {
  'five in a row': [600, [130, 215, 300, 385, 470].map((x) => [x, 128])],
  'five on a phone': [335, [45, 106, 167, 228, 289].map((x) => [x, 128])],
  'wrapped, one under another': [335, [60, 168, 275, 60, 168].map((x) => [x, 128])],
  'all five at one place': [335, [168, 168, 168, 168, 168].map((x) => [x, 128])],
}

test('a score with room for it is centred over its guess, and wide scores on a phone still fit', () => {
  const ends = [45, 106, 167, 228, 289].map((x) => [x, 128])
  const at = (w) => labelSpots([167.5, 64], ends, ends.map(() => [w, 15]), 335)
  assert.deepStrictEqual(at(42).map(([x]) => x), ends.map(([x]) => x))
  clear(at(63), ends.map(() => [63, 15])) // −102.34 takes this much
})

for (const [name, [width, ends]] of Object.entries(layouts)) {
  test(`score labels stay apart: ${name}`, () => {
    const sizes = ends.map(() => [42, 15])
    const spots = labelSpots([width / 2, 64], ends, sizes, width)
    clear(spots, sizes)
    for (const [x, y] of spots) assert.ok(x >= 21 && x <= width - 21 && y >= 40 && y <= 128)
  })
}
