// The Christmas messages again, on a card machine like Sankofa-8: a clue card and an answer card for every
// letter, the last clue cards side by side, no attention. Plain Node, no libraries.
// Run:  node training/christmas_cards.js 4    (or 8; reads the practice file, writes training/christmas-cards-4.json)
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const practice = readFileSync(join(__dirname, '../public/lessons/christmas-practice.txt'), 'utf8')
const messages = practice.split('\n').slice(2).filter(Boolean).map((m) => m.replace(/ ([,.])/g, '$1'))
const text = messages.join(' ') + ' '
const alphabet = [...new Set(' ' + text)].join('')
// how many letters it remembers: 4 is Sankofa-8's shape; 8 is there to compare
const context = Number(process.argv[2] ?? 4)
const [V, size] = [alphabet.length, 8]

let seed = 7
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5)
const table = (rows, width) => Array.from({ length: rows }, () => Array.from({ length: width }, random))
const clue = table(V, size)
const answer = table(V, size * context)
const ids = [...text].map((c) => alphabet.indexOf(c))
const examples = []
// the text goes round, so every message also begins with letters before it
for (let i = 0; i < ids.length; i++)
  examples.push([Array.from({ length: context }, (_, k) => ids[(i - context + k + ids.length) % ids.length]), ids[i]])

const zeros = (t) => t.map((r) => r.map(() => 0))
const adam = [clue, answer].map((t) => ({ t, m: zeros(t), v: zeros(t) }))
let right = 0
let loss = 0
for (let round = 1; round <= 600; round++) {
  const blame = adam.map((a) => zeros(a.t))
  right = loss = 0
  for (const [clues, want] of examples) {
    const pool = clues.flatMap((c) => clue[c])
    const scores = answer.map((card) => card.reduce((s, x, d) => s + x * pool[d], 0))
    const top = Math.max(...scores)
    const e = scores.map((s) => Math.exp(s - top))
    const total = e.reduce((a, b) => a + b, 0)
    const shares = e.map((x) => x / total)
    loss -= Math.log(shares[want])
    right += scores.indexOf(top) === want
    for (let t = 0; t < V; t++) {
      const d = (shares[t] - (t === want ? 1 : 0)) / examples.length
      for (let i = 0; i < pool.length; i++) {
        blame[1][t][i] += d * pool[i]
        blame[0][clues[Math.floor(i / size)]][i % size] += d * answer[t][i]
      }
    }
  }
  adam.forEach(({ t, m, v }, n) => t.forEach((row, r) => row.forEach((_, c) => {
    const g = blame[n][r][c]
    m[r][c] = 0.9 * m[r][c] + 0.1 * g
    v[r][c] = 0.999 * v[r][c] + 0.001 * g * g
    row[c] -= 0.03 * (m[r][c] / (1 - 0.9 ** round)) / (Math.sqrt(v[r][c] / (1 - 0.999 ** round)) + 1e-8)
  })))
  if (round % 100 === 0) console.log(`round ${round}: ${((100 * right) / examples.length).toFixed(1)} right of 100, loss ${(loss / examples.length).toFixed(3)}`)
}

const round5 = (t) => t.map((r) => r.map((x) => +x.toFixed(5)))
const four = context === 4
const machine = {
  id: four ? 'christmas-cards' : `christmas-cards-${context}`,
  name: four ? 'Christmas cards (4 letters)' : `Christmas cards (${context} letters)`,
  line: four ? 'The Christmas messages on a Sankofa-8 style card machine.' : `The same machine, remembering ${context} letters instead of 4.`,
  about: `Every letter has a clue card and an answer card, the last ${context} clue cards are joined, and it practised for 600 rounds.`,
  alphabet, context, pooling: 'join', step: 1.5, training: { rounds: 400, seed: 7 }, text, clue: round5(clue), answer: round5(answer),
}
writeFileSync(join(__dirname, `christmas-cards-${context}.json`), JSON.stringify(machine))
const write = (start, count) => {
  let s = start
  while (s.length < start.length + count) {
    const pool = [...s.padStart(context).slice(-context)].flatMap((c) => clue[alphabet.indexOf(c)])
    const scores = answer.map((card) => card.reduce((a, x, d) => a + x * pool[d], 0))
    s += alphabet[scores.indexOf(Math.max(...scores))]
  }
  return s
}
for (const start of ['merry ', 'happy ', 'may your ', 'santa ', 'i wish ']) console.log(JSON.stringify(write(start, 50)))
console.log(V, 'letters,', V * size + V * size * context, 'parameters')
