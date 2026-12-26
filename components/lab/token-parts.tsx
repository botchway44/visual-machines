'use client'

// The walk through an attention or transformer machine, one part at a time.

import { ReactNode, useState } from 'react'
import { Num, Numbers, OnRequest, Pick, Row, Scores, Shares, step } from './parts'
import { Multiply } from './multiply'
import { Columns, Dial, Ruler, Wires } from './stage'
import type { TokenForward } from '@/lib/tokens'
import type { TokenModel } from '@/lib/types'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/tokens.json'
import { maxAbs, num, percent, show, spoken } from '@/lib/util'
import type { Part } from './walk'
import { HeadView } from './head-view'
import css from './lab.module.css'

/** open one step of the calculation; `upto` is the place of the asking letter or word, when it is not the last */
type Open = (id: string, phase: string, upto?: number) => void

type Props = {
  model: TokenModel
  forward: TokenForward
  answer: number
  open: Open
  onAdd: () => void
  onAnswer: (j: number) => void
  picked: number
  onPick: (j: number) => void
  /** change one number on a word or letter card */
  onCard: (row: number, col: number, v: number) => void
  /** change one number of the final list, only to see what happens */
  onFinal: (d: number, v: number) => void
  bent: boolean
  onStraight: () => void
  /** change one number on an answer card */
  onAnswerCard: (row: number, col: number, v: number) => void
  /** change any row of one table of weights */
  editor: (what: string, block?: number) => ReactNode
}

export function tokenParts(props: Props): Part[] {
  const { model, forward: f, answer, open, onAdd, onAnswer, picked, onPick, onCard, onFinal, bent, onStraight, editor, onAnswerCard } = props
  const word = model.unit
  const n = f.ids.length
  const last = n - 1
  const size = model.cards[0].length
  const small = size / model.heads
  const many = model.blocks.length > 1
  const names = f.ids.map((id) => show(model.tokens[id]))
  const said = f.ids.map((id) => spoken(model.tokens[id]))
  const askers = model.everyAsks ? f.ids.map((_, i) => i) : [last]
  const scored = { tokens: model.tokens, scores: f.scores, shares: f.shares, guess: f.guess, answer }
  // A letter that may not look ahead works out the same as the last letter of a shorter clue.
  const can = (i: number) => i === last || model.mask
  const cardMax = maxAbs(model.cards)
  const top = model.tokens.map((_, j) => j).sort((a, b) => f.shares[b] - f.shares[a]).slice(0, 5)

  const rows = (lists: number[][], what: string, who: number[], openAt?: (i: number, d: number) => void): Row[] =>
    who.map((i) => ({
      name: <>{names[i]}<small>place {i + 1}</small></>,
      said: `${what} of ${said[i]}`,
      values: lists[i],
      strong: i === last && who.length > 1,
      open: openAt && can(i) ? (d: number) => openAt(i, d) : undefined,
    }))
  const all = f.ids.map((_, i) => i)
  const cardRows = (lists: number[][], what: string): Row[] =>
    all.map((i) => ({ name: <>{names[i]}<small>place {i + 1}</small></>, said: `${what} of ${said[i]}`, values: lists[i], open: () => open(`cards/${i}`, 'cards') }))

  const say = wording(defaults, model.wording, { word, size, small, heads: model.heads, window: model.window, count: model.tokens.length, last: said[last] })
  const kind = model.places ? 'places' : 'no-places'

  const bentNote = bent && (
    <p className={css.warn}>
      {say('walk.scores.bent')}{' '}
      <button type="button" className={css.link} onClick={onStraight}>{say('walk.scores.unbend')}</button>
    </p>
  )

  const parts: Part[] = [
    {
      key: 'ids',
      title: say('walk.ids.title'),
      say: say('walk.ids.say'),
      body: (
        <>
          <div className={css.tiles}>
            {f.ids.map((id, p) => (
              <button key={p} type="button" className={css.tile} style={step(p)} onClick={() => open('ids', 'ids')} aria-label={`Place ${p + 1}: ${said[p]}, ID ${id}. Show the calculation.`}>
                <b className={css.dropIn}>{names[p]}</b>
                <span>ID {id}</span>
              </button>
            ))}
          </div>
          <section className={css.block}>
            <h2>{say('walk.ids.all')}</h2>
            <ol className={css.alphabet}>
              {model.tokens.map((t, id) => (
                <li key={id} className={f.ids.includes(id) ? css.used : ''}>
                  <b>{show(t)}</b>
                  <span>{id}</span>
                </li>
              ))}
            </ol>
          </section>
        </>
      ),
    },
    {
      key: 'cards',
      title: say(`walk.cards.title.${kind}`),
      say: say(`walk.cards.say.${kind}`),
      body: (
        <>
          <div className={css.deck}>
            {f.ids.map((id, p) => (
              <div key={p} className={css.flip} style={step(p)}>
                <b>{names[p]}</b>
                <div>
                  {model.cards[id].map((v, d) => (
                    <Dial key={d} value={v} max={cardMax} label={`card of ${said[p]}, number ${d + 1}`} under={d + 1} onChange={(x) => onCard(id, d, x)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className={css.note}>{say('walk.cards.note')}</p>
          {editor('cards')}
          {editor('places')}
          {model.places ? (
            <>
              <Numbers title={say('walk.cards.word-cards')} rows={cardRows(f.ids.map((id) => model.cards[id]), 'card')} />
              <Numbers title={say('walk.cards.place-cards')} rows={cardRows(model.places.slice(0, n), 'place card')} />
              <Numbers title={say('walk.cards.input')} rows={cardRows(f.inputs, 'input')} />
            </>
          ) : (
            <Numbers title={say('walk.cards.only')} rows={cardRows(f.inputs, 'card')} />
          )}
        </>
      ),
    },
  ]

  model.blocks.forEach((block, b) => {
    const t = f.blocks[b]
    const pre = `b${b + 1}`
    const inBlock = many ? say('walk.in-block', { block: b + 1 }) : ''
    const look = many ? `Look ${b + 1}` : 'look'
    const think = many ? `Think ${b + 1}` : 'think'
    const headId = (h: number) => (model.heads > 1 ? `${pre}/head${h + 1}` : `${pre}/mix`)

    parts.push({
      key: `${pre}-look`,
      title: say('walk.look.title', { inBlock }),
      say: say(`walk.look.say.${model.everyAsks ? 'every' : 'last'}`),
      body: (
        <>
          <Wires
            leftTitle={say('walk.look.wires.left')}
            rightTitle={say('walk.look.wires.right')}
            byRow={askers.length > 1}
            left={askers.map((i) => ({ name: names[i], value: i + 1, text: `${i + 1}` }))}
            right={names.map((name, j) => ({ name, value: j + 1, text: `${j + 1}` }))}
            wires={askers.flatMap((i, a) =>
              t.looks.flatMap((head, k) =>
                head[i].map((share, j) => ({ from: a, to: j, weight: share / model.heads, said: say(`walk.look.wire${model.heads > 1 ? '.head' : ''}`, { asker: said[i], share: percent(share), letter: said[j], head: k + 1 }) }))
              )
            )}
          />
          {block.norms && (
            <Numbers title={say('walk.look.rescaled')} rows={rows(t.asked, 'rescaled list', all, (i, d) => open(`${pre}/rescale-look/${d}`, look, i))} />
          )}
          <Looks model={model} say={say} t={t} names={names} said={said} askers={askers} scoreOpen={(h, i, j) => open(`${headId(h)}/scores/${j}`, look, i)} shareOpen={(h, i, j) => open(`${headId(h)}/shares/${j}`, look, i)} />
          <Numbers title={say('walk.look.asks.title')} note={say('walk.look.asks.note')} rows={rows(t.ask, 'ask', askers, (i, d) => open(`${pre}/ask/${d}`, look, i))} />
          <Numbers title={say('walk.look.labels')} rows={all.map((i) => ({ name: <>{names[i]}<small>place {i + 1}</small></>, said: `label of ${said[i]}`, values: t.label[i], open: (d: number) => open(`${pre}/label${i}/${d}`, look) }))} />
          {editor('ask', b)}
          {editor('label', b)}
        </>
      ),
    })

    parts.push({
      key: `${pre}-mix`,
      title: say('walk.mix.title', { inBlock }),
      say: say(`walk.mix.say${model.heads > 1 ? '.heads' : ''}`),
      body: (
        <>
          <Wires
            leftTitle={say('walk.mix.wires.left')}
            rightTitle={say('walk.mix.wires.right')}
            left={names.map((name, j) => {
              const share = t.looks.reduce((a, head) => a + head[last][j], 0) / model.heads
              return { name, value: share, text: `${Math.round(share * 100)}%` }
            })}
            right={t.looked[last].map((v, d) => ({ name: `${d + 1}`, value: v }))}
            wires={names.flatMap((_, j) =>
              t.content[j].map((v, d) => {
                const share = t.looks[Math.floor(d / small)][last][j]
                return { from: j, to: d, weight: share * v, said: say('walk.mix.wire', { letter: said[j], share: percent(share), value: num(v), added: num(share * v), number: d + 1 }) }
              })
            )}
          />
          <Numbers title={say('walk.mix.contents')} rows={all.map((i) => ({ name: <>{names[i]}<small>{model.heads === 1 ? `looked at ${Math.round(t.looks[0][last][i] * 100)}%` : `place ${i + 1}`}</small></>, said: `content of ${said[i]}`, values: t.content[i], open: (d: number) => open(`${pre}/content${i}/${d}`, look) }))} />
          <Numbers
            title={say('walk.mix.table.title')}
            note={model.heads === 1 ? say('walk.mix.table.note') : undefined}
            rows={rows(t.looked, 'mix', askers, (i, d) => open(`${headId(Math.floor(d / small))}/pool/${d % small}`, look, i))}
          />
          {editor('content', b)}
        </>
      ),
    })

    if (block.add) {
      const max = maxAbs([t.input[last], t.looked[last], t.middle[last]])
      parts.push({
        key: `${pre}-add`,
        title: say('walk.add.title', { inBlock }),
        say: say('walk.add.say'),
        body: (
          <>
            <Columns title={say('walk.add.came-in')} values={t.input[last]} max={max} />
            <Columns title={say('walk.add.found')} values={t.looked[last]} max={max} mode="fly" />
            <Columns title={say('walk.add.new')} values={t.middle[last]} max={max} />
            <Numbers title={say('walk.add.table.came-in')} rows={rows(t.input, 'list that came in', askers)} />
            <Numbers title={say('walk.add.found')} rows={rows(t.looked, 'mix', askers)} />
            <Numbers title={say('walk.add.new')} rows={rows(t.middle, 'new list', askers, (i) => open(`${pre}/add-look`, look, i))} />
          </>
        ),
      })
    }

    if (block.think && t.thinker && t.hidden && t.thought) {
      const { thinker, hidden, thought } = t
      parts.push({
        key: `${pre}-think`,
        title: say('walk.think.title', { inBlock }),
        say: say('walk.think.say', { hidden: block.think[0][0].length }),
        body: (
          <>
            <Columns title={say('walk.think.goes-in')} values={thinker[last]} />
            <Columns title={say('walk.think.middle')} values={hidden[last]} mode="drop" />
            <Columns title={say('walk.think.comes-out')} values={thought[last]} mode="fly" />
            {block.norms && <Numbers title={say('walk.think.rescaled')} rows={rows(thinker, 'rescaled list', askers, (i, d) => open(`${pre}/rescale-think/${d}`, think, i))} />}
            <Numbers title={say('walk.think.middle-table')} rows={rows(hidden.map((v) => v.map((x) => Math.max(0, x))), 'middle numbers', askers, (i, d) => open(`${pre}/wide/${d}`, think, i))} />
            <Numbers title={say('walk.think.second')} rows={rows(thought, 'thought', askers, (i, d) => open(`${pre}/narrow/${d}`, think, i))} />
            {block.add && <Numbers title={say('walk.think.added')} rows={rows(t.out, 'list after the block', askers, (i) => open(`${pre}/add-think`, think, i))} />}
            {editor('think0', b)}
            {editor('think1', b)}
          </>
        ),
      })
    }
  })

  parts.push(
    {
      key: 'scores',
      title: say('walk.scores.title'),
      say: say(`walk.scores.say${model.lastNorm ? '.rescaled' : ''}`),
      body: (
        <>
          {bentNote}
          <Multiply
            key={`${model.id} ${f.ids.join()}`}
            tokens={model.tokens}
            groups={Array.from({ length: Math.ceil(f.final.length / 8) }, (_, g) => ({
              name: `final list, numbers ${g * 8 + 1} to ${Math.min(f.final.length, g * 8 + 8)}`,
              from: g * 8,
              size: Math.min(8, f.final.length - g * 8),
            }))}
            pool={f.final}
            cards={model.answers}
            scores={f.scores}
            shares={f.shares}
            guess={f.guess}
            unit={word}
            poolName="Final list number"
            onPool={onFinal}
            onCard={onAnswerCard}
          />
          <Wires
            leftTitle={say('walk.scores.wires.left')}
            rightTitle={say('walk.scores.wires.right')}
            left={f.final.map((v, d) => ({ name: `${d + 1}`, value: v, onChange: (x: number) => onFinal(d, x) }))}
            right={top.map((j) => ({ name: show(model.tokens[j]), value: f.scores[j], text: num(f.scores[j]) }))}
            wires={top.flatMap((j, at) =>
              f.final.map((v, d) => ({ from: d, to: at, weight: model.answers[j][d] * v, said: say('walk.scores.wire', { number: d + 1, value: num(v), letter: spoken(model.tokens[j]), weight: num(model.answers[j][d]), added: num(model.answers[j][d] * v) }) }))
            )}
          />
          <OnRequest label="the table of every score">
            <Numbers title={say('walk.scores.list')} rows={[{ name: names[last], said: 'final list', values: f.final, strong: true, open: () => open('final', 'Final list') }]} />
            <Scores {...scored} cards={model.answers} cardName="Answer card" openScore={(j) => open(`score/${j}`, 'scores')} openCell={(j) => open(`score/${j}`, 'scores')} />
          </OnRequest>
        </>
      ),
    },
    {
      key: 'shares',
      title: say('walk.shares.title'),
      say: say('walk.shares.say'),
      body: (
        <>
          {bentNote}
          <Ruler tokens={model.tokens} shares={f.shares} picked={picked} drop={null} onPick={onPick} />
          <Shares {...scored} openPower={(j) => open(`share/${j}`, 'shares')} openShare={(j) => open(`share/${j}`, 'shares')} openTotal={() => open('shares', 'shares')} />
        </>
      ),
    },
    {
      key: 'pick',
      title: say('walk.pick.title'),
      say: say('walk.pick.say', { guess: spoken(model.tokens[f.guess]), share: percent(f.shares[f.guess]), score: num(f.scores[f.guess]) }),
      body: <Pick {...scored} unit={word} picked={picked} onPick={onPick} onAdd={onAdd} onGuess={() => open('guess', 'guess')} onAnswer={onAnswer} onLoss={() => open('loss', 'loss')} />,
    }
  )
  return parts
}

/** Who looks at whom: a square of shares, and the scores they came from. */
function Looks({ model, say, t, names, said, askers, scoreOpen, shareOpen }: {
  model: TokenModel
  say: (key: string) => string
  t: TokenForward['blocks'][number]
  names: string[]
  said: string[]
  askers: number[]
  scoreOpen: (head: number, i: number, j: number) => void
  shareOpen: (head: number, i: number, j: number) => void
}) {
  const [head, setHead] = useState(0)
  const h = Math.min(head, model.heads - 1)
  const small = model.cards[0].length / model.heads
  const root = model.divide ? Math.sqrt(small) : 1
  const score = (i: number, j: number) => {
    let sum = 0
    for (let d = h * small; d < (h + 1) * small; d++) sum += t.ask[i][d] * t.label[j][d]
    return sum / root
  }
  const last = names.length - 1
  const [chosen, setAsker] = useState<number | null>(null)
  const asker = chosen !== null && askers.includes(chosen) ? chosen : askers.includes(last) ? last : askers[askers.length - 1]
  const table = (title: string, note: string, shares: boolean) => (
    <section className={css.block}>
      <h2>{title}</h2>
      <p className={css.note}>{note}</p>
      <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={title}>
        <table className={css.sheet}>
          <thead>
            <tr>
              <th scope="col">asks ↓</th>
              {names.map((name, j) => <th key={j} scope="col">{name}</th>)}
            </tr>
          </thead>
          <tbody key={h}>
            {askers.map((i, r) => (
              <tr key={i} className={i === asker && askers.length > 1 ? css.strong : ''} style={step(r)}>
                <th scope="row">{names[i]}<small>place {i + 1}</small></th>
                {names.map((_, j) => {
                  const share = t.looks[h][i][j]
                  if (share === undefined) return <td key={j} className={css.noLook} aria-label="may not look ahead" />
                  const value = shares ? share : score(i, j)
                  return (
                    <td key={j} style={{ background: shares ? `color-mix(in srgb, var(--pg-pos) ${Math.round(share * 55)}%, transparent)` : undefined }}>
                      <Num
                        value={value}
                        text={shares ? `${Math.round(share * 100)}%` : undefined}
                        label={`${said[i]} looks at ${said[j]}: ${shares ? percent(share) : num(value)}`}
                        open={model.mask || i === last ? () => (shares ? shareOpen : scoreOpen)(h, i, j) : undefined}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
  return (
    <>
      {model.heads > 1 && (
        <div className={`${css.tabs} ${css.headTabs}`} role="group" aria-label="Which head">
          {Array.from({ length: model.heads }, (_, k) => (
            <button key={k} type="button" aria-pressed={h === k} onClick={() => setHead(k)}>Head {k + 1}</button>
          ))}
        </div>
      )}
      <HeadView
        names={names}
        said={said}
        askers={askers}
        asker={asker}
        onAsker={setAsker}
        head={h}
        heads={model.heads}
        onHead={setHead}
        looks={t.looks[h]}
        content={t.content}
        looked={t.looked}
      />
      {table(say('walk.look.shares.title'), say(`walk.look.shares.note${model.mask ? '.mask' : ''}`), true)}
      {table(say('walk.look.scores.title'), say(`walk.look.scores.note${model.divide ? '.divide' : ''}`), false)}
    </>
  )
}
