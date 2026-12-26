// Draws public/og.png, the picture shown when a link to the site is shared: what the start screen does,
// with Sankofa-8's own numbers for "the ". Run:  node scripts/og.mjs
import { readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// sharp comes with Next.js
const store = 'node_modules/.pnpm'
const sharp = createRequire(import.meta.url)(join(process.cwd(), store, readdirSync(store).filter((n) => n.startsWith('sharp@')).sort().at(-1), 'node_modules/sharp'))

const [paper, ink, muted, blue] = ['#0e0e0d', '#f2f2ef', '#8d8d88', '#6fa8f0']
const mono = `font-family="Menlo, monospace"`
const sans = `font-family="Helvetica Neue, Arial, sans-serif"`
const curve = (x1, y1, x2, y2) => `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`

const typed = ['t', 'h', 'e', '␣']
const guesses = [['c', 29.3, 7.45], ['d', 23.8, 7.24], ['m', 16.8, 6.89], ['b', 15.9, 6.84], ['l', 7.5, 6.09]]
const letterX = typed.map((_, i) => 600 + (i - 1.5) * 92)
const guessX = guesses.map((_, i) => 600 + (i - 2) * 150)
const meet = [600, 367]

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<rect width="1200" height="630" fill="${paper}"/>
<text x="600" y="92" text-anchor="middle" font-size="62" font-weight="500" fill="${ink}" ${sans}>Visual Machines</text>
<text x="600" y="138" text-anchor="middle" font-size="27" fill="${muted}" ${sans}>See how a tiny language model guesses</text>
${typed.map((t, i) => `<rect x="${letterX[i] - 40}" y="180" width="80" height="80" rx="10" fill="${blue}" fill-opacity="0.12"/>
<rect x="${letterX[i] - 40}" y="257" width="80" height="3" fill="${blue}"/>
<text x="${letterX[i]}" y="237" text-anchor="middle" font-size="48" fill="${ink}" ${mono}>${t}</text>`).join('')}
${letterX.map((x) => `<path d="${curve(x, 270, ...meet)}" fill="none" stroke="${blue}" stroke-opacity="0.65" stroke-width="2.5" stroke-dasharray="10 6"/>`).join('')}
${guesses.map(([, share], i) => `<path d="${curve(...meet, guessX[i], 464)}" fill="none" stroke="${blue}" stroke-opacity="${0.3 + share / 45}" stroke-width="${1.5 + share / 4}" stroke-dasharray="12 7"/>`).join('')}
<circle cx="${meet[0]}" cy="${meet[1]}" r="8" fill="${blue}"/>
${guesses.map(([letter, share, score], i) => `<text x="${guessX[i]}" y="452" text-anchor="middle" font-size="20" fill="${ink}" stroke="${paper}" stroke-width="6" paint-order="stroke" ${mono}>${score.toFixed(2)}</text>
<rect x="${guessX[i] - 62}" y="468" width="124" height="112" rx="14" fill="${i ? paper : '#1a2029'}" stroke="${i ? '#34342f' : blue}" stroke-width="2"/>
<text x="${guessX[i]}" y="525" text-anchor="middle" font-size="46" fill="${ink}" ${mono}>${letter}</text>
<text x="${guessX[i]}" y="560" text-anchor="middle" font-size="22" fill="${muted}" ${mono}>${share}%</text>`).join('')}
</svg>`

writeFileSync('public/og.png', await sharp(Buffer.from(svg)).png().toBuffer())
