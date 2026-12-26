'use client'

// A downloaded model, run by its recipe.

import { ReactNode, useEffect, useState } from 'react'
import type { FlowStage } from './flow'
import { HeadView } from './head-view'
import { Select } from './select'
import { Dial, step, Wires } from './stage'
import { maxAbs } from '@/lib/util'
import { Numbers, Reload, Row } from './parts'
import { Part, Shell, Start, View, Walk } from './walk'
import { NUMBERED } from '@/lib/model-messages'
import type { RealFiles } from '@/lib/real-store'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/real.json'
import { useModel } from './use-model'
import type { Do } from '@/lib/recipe'
import css from './lab.module.css'

// A piece can be a part of a letter (one byte of several) or a code that draws nothing. Say so in words.
const shown = (piece: string) => {
  if (piece.includes('\uFFFD')) return '‹part letter›'
  return piece
    .replace(/ /g, '␣')
    .replace(/\n/g, '⏎')
    .replace(/\t/g, '⇥')
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028\u2029\ufeff]/g, (c) => `‹code ${c.charCodeAt(0)}›`)
}
const count = (n: number) => n.toLocaleString('en-US')

export function RealScreen({ files, onBack }: { files: RealFiles; onBack: () => void }) {
  const { info: model, reading: seen, error, broken, read } = useModel(files)
  const [text, setText] = useState('Once upon a time')
  const [more, setMore] = useState(0) // pieces it still has to write
  const [extra, setExtra] = useState<number[]>([]) // pieces written after the typed text
  const [block, setBlock] = useState(0)
  const [head, setHead] = useState(0)
  const [every, setEvery] = useState(false) // every number of a list, or the first few
  const [which, setWhich] = useState(0) // the guess whose score is drawn with lines
  // where the reader is, the same as on our own machines
  const [view, setView] = useState<View>('start')
  const [part, setPart] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [setup, setSetup] = useState(false)
  const [flow, setFlow] = useState(false)
  const [flowWidth, setFlowWidth] = useState(320)
  const shell: Shell = { view, setView, part, setPart, drawer, setDrawer, setup, setSetup, flow, setFlow, flowWidth, setFlowWidth }

  // ask a moment after typing stops; at once while the model is writing
  useEffect(() => {
    if (!model) return
    const wait = window.setTimeout(() => read(text, extra), more > 0 ? 0 : 250)
    return () => clearTimeout(wait)
  }, [model, text, extra, read])

  // when the answer for the newest text is in, write the next piece if asked to
  useEffect(() => {
    if (more <= 0 || !seen || seen.text !== text || seen.extra.length !== extra.length) return
    // full, or the model chose a piece that spells nothing: its way of saying the text has ended
    if (seen.full || !seen.guesses[0].piece) return setMore(0)
    setMore(more - 1)
    setExtra([...extra, seen.guesses[0].id])
  }, [seen, more])

  useEffect(() => { if (error || (!text && !extra.length)) setMore(0) }, [error, text, extra])

  const whole = text + (seen && seen.text === text && extra.length ? seen.written : '')
  const type = (value: string) => { setMore(0); setExtra([]); setText(value) }
  const add = (id: number) => { setMore(0); setExtra([...extra, id]) }

  const guesses = seen?.guesses ?? []
  const look = seen?.looks[block]?.[head] ?? []
  const pieces = seen ? seen.pieces.map(shown) : []

  const say = wording(defaults, model?.recipe.wording, model ? {
    blocks: model.blocks, heads: model.heads, size: model.size, vocab: count(model.vocab), weights: count(model.weights), recipe: model.recipe.name,
  } : {})
  // a recipe is somebody's file: only text is shown
  const steps = (list: Do[]) => list.filter((s) => typeof s.say === 'string' && s.say)

  const chevron = <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
  const out = <button type="button" className={css.back} aria-label="Back to our machines" title="Back to our machines" onClick={onBack}>{chevron}</button>

  if (!model) {
    return (
      <div className={`${css.root} ${css.screen}`} data-pg-screen="">
        <header className={css.walkHead}>
          <div className={css.headLeft}>{out}</div>
          <p className={css.realName}>{files.name}</p>
          <div />
        </header>
        <div className={css.walkStage}>
          <div className={css.part}>
            <h1>{say('real.title')}</h1>
            {error ? <><p className={css.say} role="alert">{error}</p>{broken && <div className={css.actions} style={{ justifyContent: 'center' }}><Reload /></div>}</> : <p className={css.say} role="status">{say('real.loading')}</p>}
          </div>
        </div>
      </div>
    )
  }

  // what was typed, with a box around each piece the model reads, when the pieces spell it out exactly
  const read1 = seen ? seen.pieces.join('') : ''
  const mirror = read1 && whole.endsWith(read1)
    ? [whole.slice(0, whole.length - read1.length), ...seen!.pieces.map((p, i) => <span key={i} className={css.boxed}>{p}</span>)]
    : whole

  // the biggest bar fills the space and the others are drawn against it; the number beside it says the real share
  const bars = (rows: { name: string; share: number; text: string }[]) => {
    const most = Math.max(...rows.map((r) => r.share), 0) || 1
    return (
    <ul className={css.realLooks}>
      {rows.map((r, i) => (
        <li key={i}>
          <b>{r.name}</b>
          <span><i style={{ width: `${((Math.max(0, r.share) / most) * 100).toFixed(1)}%` }} /></span>
          <em>{r.text}</em>
        </li>
      ))}
    </ul>
    )
  }
  const percent = (share: number) => `${(share * 100).toFixed(1)}%`
  // a score can be below zero, so the bars compare these few with each other
  const high = Math.max(...guesses.map((g) => g.score))
  const low = Math.min(...guesses.map((g) => g.score))
  const scoreBars = bars(guesses.map((g) => ({ name: shown(g.piece), share: 0.15 + (0.85 * (g.score - low)) / (high - low || 1), text: g.score.toFixed(2) })))
  const shareBars = bars(guesses.map((g) => ({ name: shown(g.piece), share: g.share, text: percent(g.share) })))
  const last = pieces[pieces.length - 1] ?? ''
  // the last few pieces have all their numbers here; a long list leads with its first 12
  const near = pieces.slice(-NUMBERED)
  const cut = (values: number[]) => (every ? values : values.slice(0, 12))
  const table = (title: string, rows: Row[]) => (
    <>
      <Numbers title={title} rows={rows.map((r) => ({ ...r, values: cut(r.values) }))} />
      {model.size > 12 && (
        <div className={css.actions} style={{ justifyContent: 'center' }}>
          <button type="button" className={css.btn} aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Show the first 12' : `Show all ${count(model.size)} numbers`}</button>
        </div>
      )}
    </>
  )
  const named = (name: string, values: number[], strong = false): Row => ({ name, said: name, values, strong })
  // the same cards as on the transformer: one for each piece, its numbers coloured by size and sign
  const cardMax = maxAbs(seen?.cards ?? [[1]])
  const deck = (
    <div className={css.deck}>
      {(seen?.cards ?? []).map((values, i) => (
        <div key={i} className={css.flip} style={step(i)}>
          <b>{near[i]}</b>
          <div>{values.slice(0, 8).map((v, d) => <Dial key={d} value={v} max={cardMax} label={`card of ${near[i]}, number ${d + 1}`} under={d + 1} />)}</div>
        </div>
      ))}
    </div>
  )
  const cardTable = table('One row for each piece', (seen?.cards ?? []).map((values, i) => named(near[i], values, i === near.length - 1)))
  const states = seen?.states ?? []
  const stateTable = table(`The list of “${last}”, block by block`, states.map((values, i) =>
    named(i === 0 ? 'its card' : i === states.length - 1 ? 'scored' : `after block ${i}`, values, i === states.length - 1)))
  const scoreTable = table('Each score’s answer card', (seen?.answers ?? []).map((values, i) =>
    named(`${shown(guesses[i].piece)}  ${guesses[i].score.toFixed(2)}`, values, i === 0)))

  // one score, drawn: each number of the last list times the same place on the answer card. The biggest
  // fifteen get a line of their own, and all the others share one, so the lines add up to the score.
  const chosen = Math.min(which, guesses.length - 1)
  const final = seen?.states.at(-1) ?? []
  const card = seen?.answers[chosen] ?? []
  const products = card.map((v, d) => v * final[d])
  const order = products.map((_, d) => d).sort((a, b) => Math.abs(products[b]) - Math.abs(products[a]))
  const own = order.slice(0, 15).sort((a, b) => a - b)
  const others = order.slice(15).reduce((sum, d) => sum + products[d], 0)
  const rest = order.length - own.length
  const pieceName = shown(guesses[chosen]?.piece ?? '')
  const rows_ = [
    ...own.map((d) => ({ name: `${d + 1}`, last: final[d], times: card[d], added: products[d], said: `Number ${d + 1}: ${final[d].toFixed(2)} × ${card[d].toFixed(2)} = ${products[d].toFixed(2)}, added to the score of “${pieceName}”.` })),
    ...(rest > 0 ? [{ name: `+${count(rest)}`, last: undefined, times: undefined, added: others, said: `The other ${count(rest)} numbers, multiplied the same way, add ${others.toFixed(2)} together.` }] : []),
  ]
  const scoreLines = card.length > 0 && final.length === card.length && (
    <>
      <div className={css.openAs} style={{ justifyContent: 'center' }}>
        <Select label="Draw the score of" value={chosen} options={guesses.map((g) => shown(g.piece))} onChange={setWhich} />
      </div>
      <Wires
        key={chosen}
        leftTitle="Last list"
        besideTitle={`× card of ${pieceName}`}
        rightTitle="Score"
        left={rows_.map((r) => ({ name: r.name, value: r.last ?? 0, text: r.last === undefined ? 'rest' : undefined }))}
        beside={rows_.map((r) => ({ name: '×', value: r.times ?? 0, text: r.times === undefined ? 'rest' : undefined }))}
        right={[{ name: pieceName, value: guesses[chosen].score, text: guesses[chosen].score.toFixed(2) }]}
        wires={rows_.map((r, i) => ({ from: i, to: 0, weight: r.added, said: r.said }))}
      />
    </>
  )

  // inside the chosen block, for the newest piece: the recipe says which step is shown on which page
  const made = seen?.inside[block] ?? []
  const sized = (title: string, rows: Row[]) => {
    // lists of different lengths get tables of their own, so the numbered columns stay true
    const lengths = Array.from(new Set(rows.map((r) => cut(r.values).length)))
    return <>{lengths.map((n) => <Numbers key={n} title={lengths.length > 1 ? `${title}, ${count(n)} of each` : title} rows={rows.filter((r) => cut(r.values).length === n).map((r) => ({ ...r, values: cut(r.values) }))} />)}</>
  }
  const all = model.size > 12 && (
    <div className={css.actions} style={{ justifyContent: 'center' }}>
      <button type="button" className={css.btn} aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Show the first 12' : 'Show every number'}</button>
    </div>
  )
  const blockPick = (
    <div className={css.openAs} style={{ justifyContent: 'center' }}>
      <Select label="Block" value={block} options={Array.from({ length: model.blocks }, (_, b) => `${b + 1}`)} onChange={setBlock} />
    </div>
  )
  const rowsOf = (key: string) => made.filter((m) => m.part === key).flatMap((m, i, all) => {
    const result = named(m.say, m.list, i === all.length - 1)
    // an addition also shows the two lists that went into it
    return m.from ? [named('what came in', m.from[0]), named('what is added', m.from[1]), result] : [result]
  })
  const inner: Part[] = (model.recipe.parts ?? []).map((p) => ({
    key: `in-${p.key}`, title: p.title, say: p.note ?? '',
    body: <>{blockPick}{sized(`${p.title}, block ${block + 1}`, rowsOf(p.key))}{all}</>,
  }))

  // the chosen head, drawn as on our own machines: a line from each piece to the newest one
  const contents = seen?.contents[block] ?? []
  const small = model.size / model.heads
  const drawn = contents.length > 0 && contents[0].length === model.size && Number.isInteger(small)
  const to = near.length - 1
  const sharesOf = (h: number) => (seen?.looks[block]?.[h] ?? []).slice(-near.length)
  const looked = drawn
    ? Array.from({ length: model.size }, (_, d) => sharesOf(Math.floor(d / small)).reduce((sum, share, j) => sum + share * contents[j][d], 0))
    : []
  const headView = drawn && (
    <HeadView
      names={near} said={near} askers={[to]} asker={to} onAsker={() => {}} head={head} heads={model.heads} onHead={setHead}
      looks={near.map((_, i) => (i === to ? sharesOf(head) : []))} content={contents} looked={near.map((_, i) => (i === to ? looked : []))}
    />
  )
  const tiles = (
    <div className={css.tiles}>
      {seen?.ids.map((id, i) => <div key={i} className={css.tile}><b>{pieces[i]}</b><span>ID {id}</span></div>)}
    </div>
  )
  const lookBars = bars(look.map((share, i) => ({ name: pieces[i], share, text: percent(share) })))
  const recipe = (
    <ol className={css.realRecipe}>
      {steps(model.recipe.start).map((s, i) => <li key={`start ${i}`}><span>{s.say}</span></li>)}
      <li className={css.realBlock}>
        <b>{say('real.recipe.blocks')}</b>
        <ol>
          {steps(model.recipe.block).map((s, i) => {
            const grid = s.with ? model.shapes[`${s.with.replace('{b}', String(block))}.weight`] : undefined
            return <li key={i}><span>{s.say}</span>{grid && <b>{(s.flip ? [...grid].reverse() : grid).map(count).join(' × ')}</b>}{s.with && <code>{s.with.replace('{b}', String(block))}</code>}</li>
          })}
        </ol>
      </li>
      {steps(model.recipe.end).map((s, i) => <li key={`end ${i}`}><span>{s.say}</span></li>)}
      <li><span>{say('real.recipe.score')}</span></li>
    </ol>
  )
  const writing = (
    <div className={css.openAs} style={{ justifyContent: 'center' }}>
      <button type="button" disabled={!whole} onClick={() => setMore(more > 0 ? 0 : 40)}>{more > 0 ? `Stop (${more} to go)` : 'Write 40 more pieces'}</button>
    </div>
  )
  const pick = guesses[0]

  const parts: Part[] = [
    { key: 'ids', title: say('real.read.title'), say: say('real.read.note'), body: tiles },
    { key: 'cards', title: say('real.card.title'), say: say('real.card.note'), body: <>{deck}{cardTable}</> },
    {
      key: 'look', title: say('real.look.title'), say: say('real.look.note'),
      body: (
        <>
          <div className={css.openAs} style={{ justifyContent: 'center' }}>
            <Select label="Block" value={block} options={Array.from({ length: model.blocks }, (_, b) => `${b + 1}`)} onChange={setBlock} />
            <Select label="Head" value={head} options={Array.from({ length: model.heads }, (_, h) => `${h + 1}`)} onChange={setHead} />
          </div>
          {headView || lookBars}
          {headView && pieces.length > near.length && <p className={css.note}>The last {near.length} pieces are drawn. The shares of earlier ones are not shown.</p>}
        </>
      ),
    },
    ...inner,
    { key: 'blocks', title: say('real.recipe.title'), say: say('real.recipe.note'), body: recipe },
    { key: 'final', title: say('real.final.title'), say: say('real.final.note'), body: stateTable },
    { key: 'scores', title: say('real.scores.title'), say: say('real.scores.note'), body: <>{scoreLines}{scoreBars}{scoreTable}</> },
    { key: 'shares', title: say('real.shares.title'), say: say('real.shares.note'), body: shareBars },
    {
      key: 'pick', title: say('real.pick.title'), say: say('real.pick.note'),
      body: pick && (
        <>
          <div className={css.winner}>
            <button type="button" className={css.winnerCh} onClick={() => { add(pick.id); setPart(0) }} aria-label={`Add ${shown(pick.piece)} and read again`}>{shown(pick.piece)}</button>
            <p>{percent(pick.share)}</p>
          </div>
          <div className={css.actions}>
            <button type="button" className={css.primary} onClick={() => { add(pick.id); setPart(0) }}>Add it and read again</button>
          </div>
          {writing}
        </>
      ),
    },
  ]

  const stage = (key: string, title: string, arrow: string | undefined, body: ReactNode): FlowStage => ({ key, title, arrow, body: () => body })
  const flowStages = [
    stage('ids', 'Pieces', undefined, <p>{pieces.join(' ')}</p>),
    stage('cards', 'Cards', 'look up', <p>{count(model.size)} numbers each</p>),
    stage('look', 'Looking', 'ask and label', <p>{count(model.heads)} heads</p>),
    ...(model.recipe.parts ?? []).map((p) => stage(`in-${p.key}`, p.title, undefined, <p>in every block</p>)),
    stage('blocks', 'Blocks', 'again and again', <p>{count(model.blocks)} blocks</p>),
    stage('scores', 'Scores', 'multiply and add', scoreBars),
    stage('shares', 'Shares', 'e to the score, divide', shareBars),
    stage('pick', 'Pick', 'take one', <p>{pick ? shown(pick.piece) : ''}</p>),
  ]

  const machine = <p className={css.realName}>{files.name}</p>
  const inside: [string, string][] = [
    ['word pieces it knows (vocabulary)', count(model.vocab)],
    ['numbers on a card (embedding size)', count(model.size)],
    ['heads in each look', count(model.heads)],
    ['blocks (layers)', count(model.blocks)],
    ['numbers it learned (parameters)', count(model.weights)],
  ]
  const settings = (
    <>
      <p className={css.note}>On screen: <strong>{files.name}</strong>. {say('real.about')}</p>
      <details className={css.info} open>
        <summary>What is inside</summary>
        <dl>{inside.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      </details>
      <div className={css.openAs}><button type="button" onClick={onBack}>Back to our machines</button></div>
    </>
  )

  if (view === 'start') {
    return (
      <Start
        shell={shell}
        machine={machine}
        setup={settings}
        flow={flowStages}
        back={out}
        label={say('real.type')}
        value={whole}
        onChange={type}
        onEnter={() => pick && add(pick.id)}
        mirror={mirror}
        ghost={pick ? (shown(pick.piece).includes('‹') ? '' : pick.piece) : ''}
        guesses={guesses.slice(0, 5).map((g) => ({ name: shown(g.piece), share: g.share }))}
        scores={guesses.slice(0, 5).map((g) => g.score)}
        onPick={(i) => add(guesses[i].id)}
        warn={error && <p className={css.warn}>{error} {broken && <Reload />}</p>}
        missing={null}
        learn={writing}
        onGo={() => { setPart(0); setView('walk') }}
        onJump={(key) => { setPart(Math.max(0, parts.findIndex((p) => p.key === key))); setView('walk') }}
      />
    )
  }
  return <Walk shell={shell} machine={machine} setup={settings} flow={flowStages} parts={parts} drawer={recipe} sheet={null} onSheetClose={() => {}} />
}
