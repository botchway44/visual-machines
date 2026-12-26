// Draws public/og.png, the picture shown when a link to the site is shared: what the start screen does,
// with Sankofa-8's own numbers for "the ". In the app's own fonts.   Run:  node scripts/og.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { ImageResponse } from 'next/og.js'

const font = (family, file) => readFileSync(`node_modules/geist/dist/fonts/${family}/${file}.ttf`)
const [ink, muted, blue, line] = ['#f4f4f1', '#9a9a95', '#6fa8f0', '#2a2c30']
const curve = (x1, y1, x2, y2) => `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`

const typed = ['t', 'h', 'e', '␣']
const guesses = [['c', 29.3, '7.45'], ['d', 23.8, '7.24'], ['m', 16.8, '6.89'], ['b', 15.9, '6.84'], ['l', 7.5, '6.09']]

// the picture's right side: letters at the top, one point, the guesses at the bottom
const LEFT = 590
const letterX = typed.map((_, i) => LEFT + 271 + (i - 1.5) * 92)
const guessX = guesses.map((_, i) => LEFT + 271 + (i - 2) * 112)
const meet = [LEFT + 271, 302]

const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<defs>
<radialGradient id="glow"><stop offset="0" stop-color="${blue}" stop-opacity="0.30"/><stop offset="1" stop-color="${blue}" stop-opacity="0"/></radialGradient>
<pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#ffffff" fill-opacity="0.07"/></pattern>
</defs>
<rect width="1200" height="630" fill="url(#dots)"/>
<circle cx="${meet[0]}" cy="${meet[1]}" r="300" fill="url(#glow)"/>
${letterX.map((x) => `<path d="${curve(x, 176, ...meet)}" fill="none" stroke="${blue}" stroke-opacity="0.75" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="9 8"/>`).join('')}
${guesses.map(([, share], i) => `<path d="${curve(...meet, guessX[i], 440)}" fill="none" stroke="${blue}" stroke-opacity="${0.35 + share / 46}" stroke-width="${2 + share / 3.6}" stroke-linecap="round"/>`).join('')}
<circle cx="${meet[0]}" cy="${meet[1]}" r="22" fill="${blue}" fill-opacity="0.22"/>
<circle cx="${meet[0]}" cy="${meet[1]}" r="10" fill="${blue}"/>
</svg>`

const box = (style, ...children) => h('div', { style: { display: 'flex', ...style } }, ...children)
const at = (left, top, width, height, style, ...children) => box({ position: 'absolute', left, top, width, height, alignItems: 'center', justifyContent: 'center', ...style }, ...children)

const picture = box(
  { width: 1200, height: 630, position: 'relative', background: 'linear-gradient(135deg, #15171c 0%, #0c0c0c 60%)', color: ink, fontFamily: 'Geist' },
  h('img', { src: `data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}`, width: 1200, height: 630, style: { position: 'absolute', left: 0, top: 0 } }),
  box(
    { position: 'absolute', left: 72, top: 0, height: 630, flexDirection: 'column', justifyContent: 'center' },
    box({ flexDirection: 'column', fontSize: 92, fontWeight: 700, lineHeight: 1.02, letterSpacing: -3 }, box({}, 'Visual'), box({}, 'Machines')),
    box({ width: 72, height: 6, borderRadius: 3, background: blue, marginTop: 30, marginBottom: 30 }),
    box({ flexDirection: 'column', fontSize: 34, lineHeight: 1.35, color: '#c6c6c1' }, box({}, 'See how a tiny'), box({}, 'language model guesses')),
    box({ fontSize: 24, color: muted, marginTop: 44, fontFamily: 'Geist Mono' }, 'visualmachines.app'),
  ),
  ...typed.map((t, i) => at(letterX[i] - 39, 92, 78, 84, { fontFamily: 'Geist Mono', fontSize: 48, fontWeight: 500, background: '#1b2533', borderRadius: 14, borderBottom: `4px solid ${blue}` }, t === '␣' ? box({ width: 30, height: 12, borderLeft: `4px solid ${ink}`, borderRight: `4px solid ${ink}`, borderBottom: `4px solid ${ink}`, marginTop: 18 }) : t)),
  ...guesses.map(([letter, share], i) =>
    at(guessX[i] - 50, 440, 100, 124, { flexDirection: 'column', fontFamily: 'Geist Mono', borderRadius: 18, border: `2px solid ${i ? line : blue}`, background: i ? '#121316' : '#1b2533', boxShadow: i ? 'none' : '0 0 34px rgba(111,168,240,0.45)' },
      box({ fontSize: 52, fontWeight: 500, lineHeight: 1.1 }, letter),
      box({ fontSize: 21, color: i ? muted : blue }, `${share}%`))),
  ...guesses.map(([, , score], i) => at(guessX[i] - 34, 398, 68, 30, { fontFamily: 'Geist Mono', fontSize: 19, color: ink, background: '#14171c', border: `1px solid ${line}`, borderRadius: 15 }, score)),
)

const made = new ImageResponse(picture, {
  width: 1200,
  height: 630,
  fonts: [
    { name: 'Geist', data: font('geist-sans', 'Geist-Regular'), weight: 400 },
    { name: 'Geist', data: font('geist-sans', 'Geist-Bold'), weight: 700 },
    { name: 'Geist Mono', data: font('geist-mono', 'GeistMono-Regular'), weight: 400 },
    { name: 'Geist Mono', data: font('geist-mono', 'GeistMono-Medium'), weight: 500 },
  ],
})
writeFileSync('public/og.png', Buffer.from(await made.arrayBuffer()))
