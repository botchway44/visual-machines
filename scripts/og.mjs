// Draws public/og.png, the picture shown when a link to the site is shared.
// The idea, with no words: a few pieces go in, pass through a grid of numbers, and one answer comes out.
// Run from the project folder:  node scripts/og.mjs
import { readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
const store = 'node_modules/.pnpm'
const sharp = createRequire(import.meta.url)(join(process.cwd(), store, readdirSync(store).filter((n) => n.startsWith('sharp@')).sort().at(-1), 'node_modules/sharp'))

const [paper, blue, grey] = ['#0e0e0d', '#6fa8f0', '#a9a9a2']
let seed = 11
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
const bend = (x1, y1, x2, y2) => `M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`

const [cols, rows, cell, gap] = [8, 8, 46, 10]
const side = cols * cell + (cols - 1) * gap
const [gx, gy] = [(1200 - side) / 2, (630 - side) / 2]
const rowY = (r) => gy + r * (cell + gap) + cell / 2

const inY = [183, 271, 359, 447]
const out = [[111, 26], [213, 36], [315, 88], [417, 48], [519, 30]] // place and size: the middle one wins

let s = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="${paper}"/>`
for (const y of inY) for (let r = 0; r < rows; r++)
  s += `<path d="${bend(178, y, gx - 8, rowY(r))}" fill="none" stroke="${blue}" stroke-width="1.4" stroke-opacity="${(0.08 + random() * 0.3).toFixed(2)}"/>`
for (const [y, size] of out) for (let r = 0; r < rows; r++) {
  const won = size > 60
  s += `<path d="${bend(gx + side + 8, rowY(r), 1022 - size / 2, y)}" fill="none" stroke="${blue}" stroke-width="${won ? 2.6 : 1.1}" stroke-opacity="${won ? 0.6 : (0.06 + random() * 0.12).toFixed(2)}"/>`
}
for (const y of inY) s += `<rect x="126" y="${y - 26}" width="52" height="52" rx="12" fill="${paper}" stroke="${blue}" stroke-width="3"/>`
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
  const v = random() * 2 - 1
  s += `<rect x="${gx + c * (cell + gap)}" y="${gy + r * (cell + gap)}" width="${cell}" height="${cell}" rx="9" fill="${v > 0 ? blue : grey}" fill-opacity="${(0.1 + Math.abs(v) * 0.75).toFixed(2)}"/>`
}
for (const [y, size] of out) s += `<rect x="${1022 - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" rx="${size / 4.5}" fill="${size > 60 ? blue : paper}" stroke="${size > 60 ? blue : '#4a4a45'}" stroke-width="3"/>`
writeFileSync('public/og.png', await sharp(Buffer.from(s + '</svg>')).png().toBuffer())
