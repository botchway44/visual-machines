'use client'

// The walk through an attention or transformer machine, one part at a time.

import { ReactNode, useState } from 'react'
import { Num, Numbers, OnRequest, Pick, Row, Scores, Shares, step } from './parts'
import { Multiply } from './multiply'
import { Columns, Dial, Ruler, Wires } from './stage'
import type { TokenForward } from '@/lib/tokens'
import type { TokenModel } from '@/lib/types'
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

  const bentNote = bent && (
    <p className={css.warn}>
      You changed the list by hand. The scores and shares follow it.{' '}
      <button type="button" className={css.link} onClick={onStraight}>Put the real list back</button>
    </p>
  )

  const parts: Part[] = [
    {
      key: 'ids',
      title: `The ${word}s it reads`,
      say: `The machine reads at most ${model.window} ${word}s. Each ${word} it knows has a fixed number, its ID.`,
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
            <h2>Every {word} it knows</h2>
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
      title: model.places ? 'A word card plus a place card' : `Each ${word} brings its card`,
      say: model.places
        ? `Every ${word} has a card of ${size} numbers, and every place has one too. Add them column by column, so the machine knows where each ${word} is.`
        : `Every ${word} has a card of ${size} numbers. This machine has no place cards, so it cannot know the order.`,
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
          <p className={css.note}>Drag a number left or right, or press it and type. Everything after this follows.</p>
          {editor('cards')}
          {editor('places')}
          {model.places ? (
            <>
              <Numbers title={`The ${word} cards`} rows={cardRows(f.ids.map((id) => model.cards[id]), 'card')} />
              <Numbers title="+ the place cards" rows={cardRows(model.places.slice(0, n), 'place card')} />
              <Numbers title="= what goes in" rows={cardRows(f.inputs, 'input')} />
            </>
          ) : (
            <Numbers title="The cards" rows={cardRows(f.inputs, 'card')} />
          )}
        </>
      ),
    },
  ]

  model.blocks.forEach((block, b) => {
    const t = f.blocks[b]
    const pre = `b${b + 1}`
    const inBlock = many ? ` (block ${b + 1})` : ''
    const look = many ? `Look ${b + 1}` : 'look'
    const think = many ? `Think ${b + 1}` : 'think'
    const headId = (h: number) => (model.heads > 1 ? `${pre}/head${h + 1}` : `${pre}/mix`)

    parts.push({
      key: `${pre}-look`,
      title: `Who looks at whom${inBlock}`,
      say: `${model.everyAsks ? `Every ${word} asks a question` : `The last ${word} asks a question`}, and every ${word} shows a label. The better they match, the more the asker looks there.`,
      body: (
        <>
          <Wires
            leftTitle="asks"
            rightTitle="looks at"
            byRow={askers.length > 1}
            left={askers.map((i) => ({ name: names[i], value: i + 1, text: `${i + 1}` }))}
            right={names.map((name, j) => ({ name, value: j + 1, text: `${j + 1}` }))}
            wires={askers.flatMap((i, a) =>
              t.looks.flatMap((head, k) =>
                head[i].map((share, j) => ({ from: a, to: j, weight: share / model.heads, said: `${said[i]} gives ${percent(share)} of its looking to ${said[j]}${model.heads > 1 ? ` (head ${k + 1})` : ''}.` }))
              )
            )}
          />
          {block.norms && (
            <Numbers title="First, the lists are rescaled" rows={rows(t.asked, 'rescaled list', all, (i, d) => open(`${pre}/rescale-look/${d}`, look, i))} />
          )}
          <Looks model={model} t={t} names={names} said={said} askers={askers} scoreOpen={(h, i, j) => open(`${headId(h)}/scores/${j}`, look, i)} shareOpen={(h, i, j) => open(`${headId(h)}/shares/${j}`, look, i)} />
          <Numbers title="The asks: what am I looking for?" note="Each list goes through the ask grid." rows={rows(t.ask, 'ask', askers, (i, d) => open(`${pre}/ask/${d}`, look, i))} />
          <Numbers title="The labels: this is what I am" rows={all.map((i) => ({ name: <>{names[i]}<small>place {i + 1}</small></>, said: `label of ${said[i]}`, values: t.label[i], open: (d: number) => open(`${pre}/label${i}/${d}`, look) }))} />
          {editor('ask', b)}
          {editor('label', b)}
        </>
      ),
    })

    parts.push({
      key: `${pre}-mix`,
      title: `Mix what was found${inBlock}`,
      say: `Every ${word} also has a content. The asker takes each content by its share of looking, and adds them up.${model.heads > 1 ? ` There are ${model.heads} heads: each one mixes its own ${small} columns.` : ''}`,
      body: (
        <>
          <Wires
            leftTitle={`share of ${said[last]}`}
            rightTitle="the mix"
            left={names.map((name, j) => {
              const share = t.looks.reduce((a, head) => a + head[last][j], 0) / model.heads
              return { name, value: share, text: `${Math.round(share * 100)}%` }
            })}
            right={t.looked[last].map((v, d) => ({ name: `${d + 1}`, value: v }))}
            wires={names.flatMap((_, j) =>
              t.content[j].map((v, d) => {
                const share = t.looks[Math.floor(d / small)][last][j]
                return { from: j, to: d, weight: share * v, said: `${said[j]}: ${percent(share)} of ${num(v)} adds ${num(share * v)} to number ${d + 1} of the mix.` }
              })
            )}
          />
          <Numbers title="The contents: what you get if you look there" rows={all.map((i) => ({ name: <>{names[i]}<small>{model.heads === 1 ? `looked at ${Math.round(t.looks[0][last][i] * 100)}%` : `place ${i + 1}`}</small></>, said: `content of ${said[i]}`, values: t.content[i], open: (d: number) => open(`${pre}/content${i}/${d}`, look) }))} />
          <Numbers
            title="The mix: what each asker found"
            note={model.heads === 1 ? `The small percents above are the shares of ${said[last]}, the last one.` : undefined}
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
        title: `Add, do not replace${inBlock}`,
        say: 'What was found is added to the list that came in, column by column. So nothing gets lost.',
        body: (
          <>
            <Columns title={`came in (${said[last]})`} values={t.input[last]} max={max} />
            <Columns title="+ what was found" values={t.looked[last]} max={max} mode="fly" />
            <Columns title="= the new list" values={t.middle[last]} max={max} />
            <Numbers title="The list that came in" rows={rows(t.input, 'list that came in', askers)} />
            <Numbers title="+ what was found" rows={rows(t.looked, 'mix', askers)} />
            <Numbers title="= the new list" rows={rows(t.middle, 'new list', askers, (i) => open(`${pre}/add-look`, look, i))} />
          </>
        ),
      })
    }

    if (block.think && t.thinker && t.hidden && t.thought) {
      const { thinker, hidden, thought } = t
      parts.push({
        key: `${pre}-think`,
        title: `Think about it${inBlock}`,
        say: `Each ${word} now works alone. A first grid makes ${block.think[0][0].length} numbers, the negative ones become 0, and a second grid makes ${size} again.`,
        body: (
          <>
            <Columns title={`goes in (${said[last]})`} values={thinker[last]} />
            <Columns title="middle numbers: the ones below zero drop to 0" values={hidden[last]} mode="drop" />
            <Columns title="comes out" values={thought[last]} mode="fly" />
            {block.norms && <Numbers title="The list, rescaled" rows={rows(thinker, 'rescaled list', askers, (i, d) => open(`${pre}/rescale-think/${d}`, think, i))} />}
            <Numbers title="The middle numbers, negative ones made 0" rows={rows(hidden.map((v) => v.map((x) => Math.max(0, x))), 'middle numbers', askers, (i, d) => open(`${pre}/wide/${d}`, think, i))} />
            <Numbers title="After the second grid" rows={rows(thought, 'thought', askers, (i, d) => open(`${pre}/narrow/${d}`, think, i))} />
            {block.add && <Numbers title="Added to what came in: the list after this block" rows={rows(t.out, 'list after the block', askers, (i) => open(`${pre}/add-think`, think, i))} />}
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
      title: `Every ${word} gets a score`,
      say: model.lastNorm ? 'The last list is rescaled once more first.' : '',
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
            leftTitle="final list (drag it)"
            rightTitle="scores"
            left={f.final.map((v, d) => ({ name: `${d + 1}`, value: v, onChange: (x: number) => onFinal(d, x) }))}
            right={top.map((j) => ({ name: show(model.tokens[j]), value: f.scores[j], text: num(f.scores[j]) }))}
            wires={top.flatMap((j, at) =>
              f.final.map((v, d) => ({ from: d, to: at, weight: model.answers[j][d] * v, said: `Number ${d + 1} (${num(v)}) × ${spoken(model.tokens[j])} (${num(model.answers[j][d])}) adds ${num(model.answers[j][d] * v)} to the score.` }))
            )}
          />
          <OnRequest label="the table of every score">
            <Numbers title="The list that makes the guess" rows={[{ name: names[last], said: 'final list', values: f.final, strong: true, open: () => open('final', 'Final list') }]} />
            <Scores {...scored} cards={model.answers} cardName="Answer card" openScore={(j) => open(`score/${j}`, 'scores')} openCell={(j) => open(`score/${j}`, 'scores')} />
          </OnRequest>
        </>
      ),
    },
    {
      key: 'shares',
      title: 'Scores become shares',
      say: 'Raise e (about 2.718) to each score, so every number is above 0. Then divide each one by the total. All the shares together make 100%.',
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
      title: 'The pick',
      say: `The ${word} with the biggest share is the guess: ${spoken(model.tokens[f.guess])}, with ${percent(f.shares[f.guess])}. Its score was ${num(f.scores[f.guess])}.`,
      body: <Pick {...scored} unit={word} picked={picked} onPick={onPick} onAdd={onAdd} onGuess={() => open('guess', 'guess')} onAnswer={onAnswer} onLoss={() => open('loss', 'loss')} />,
    }
  )
  return parts
}

/** Who looks at whom: a square of shares, and the scores they came from. */
function Looks({ model, t, names, said, askers, scoreOpen, shareOpen }: {
  model: TokenModel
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
      {table('Shares of looking', `Each row is one asker. Its row adds up to 100%.${model.mask ? ' Nobody may look at a later place.' : ''}`, true)}
      {table('Look scores, before they become shares', `The ask times each label, column by column, added up${model.divide ? `, then divided by the square root of ${small}` : ''}.`, false)}
    </>
  )
}
