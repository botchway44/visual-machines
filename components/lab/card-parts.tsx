'use client'

// The walk through a card machine: letters, cards, pool, scores, shares, pick.

import { Fragment } from 'react'
import { AllCards } from './all-cards'
import { Numbers, OnRequest, Pick, Row, Scores, Shares, step } from './parts'
import { Multiply } from './multiply'
import { Dial, Ruler, Wire, Wires } from './stage'
import type { Forward, Model } from '@/lib/types'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/cards.json'
import { answerCards, Clue, maxAbs, num, percent, show, spoken } from '@/lib/util'
import type { Part } from './walk'
import css from './lab.module.css'

type Props = {
  model: Model
  clue: Clue
  forward: Forward
  answer: number
  /** open one step of the calculation */
  open: (id: string, phase: string) => void
  onAdd: () => void
  onAnswer: (j: number) => void
  /** the letter the reader forced, or drew */
  picked: number
  onPick: (j: number) => void
  /** change one number on a clue card */
  onCard: (row: number, col: number, v: number) => void
  /** change one number on an answer card */
  onAnswerCard: (row: number, col: number, v: number) => void
  /** change one pool number, only to see what happens */
  onPool: (d: number, v: number) => void
  bent: boolean
  onStraight: () => void
  /** put the machine's own weights back, when something was changed */
  onReset?: () => void
  /** change any letter's card */
}

const key = (ch: string) => (ch === ' ' ? 'space' : ch === '\n' ? 'newline' : ch)

export function cardParts(props: Props): Part[] {
  const { model, clue, forward, answer, open, onAdd, onAnswer, picked, onPick, onCard, onPool, bent, onStraight, onReset, onAnswerCard } = props
  const ids = forward.ids
  const tokens = Array.from(model.alphabet)
  const size = model.clue[0].length
  const join = model.pooling === 'join'
  const filler = join ? Math.max(0, ids.length - clue.typed) : 0
  const card = model.answer ? 'clue card' : 'card'
  const answersOf = answerCards(model)
  const scored = { tokens, scores: forward.scores, shares: forward.shares, guess: forward.guess, answer }
  const cardMax = maxAbs(model.clue)
  const top = tokens.map((_, j) => j).sort((a, b) => forward.shares[b] - forward.shares[a]).slice(0, 5)

  const cardRows: Row[] = ids.map((id, p) => ({
    name: <>{show(tokens[id])}<small>{p < filler ? 'filler' : `place ${p + 1}`}</small></>,
    said: `${card} of ${spoken(tokens[id])}`,
    values: model.clue[id],
    faded: p < filler,
    open: () => open(`cards/${p}`, 'cards'),
  }))

  const many = tokens.length
  const answerSize = answersOf[0].length
  const say = wording(defaults, model.wording, {
    card,
    size,
    numberWord: size === 1 ? 'number' : 'numbers',
    count: many,
    cardTotal: many * size,
    answerSize,
    answerTotal: many * answerSize,
    allTotal: many * size + many * answerSize,
    context: model.context,
    letters: ids.map((id) => show(tokens[id])).join(''),
    read: ids.length,
    poolSize: forward.pool.length,
  })
  const how = join ? 'join' : 'average'
  // what comes next, with the count of numbers in bold
  const total = join ? ids.length * size : size
  const next = say(`walk.cards.next.${how}`, { total: '\0' }).split('\0')

  const bentNote = bent && (
    <p className={css.warn}>
      {say('walk.pool.bent')}{' '}
      <button type="button" className={css.link} onClick={onStraight}>{say('walk.pool.unbend')}</button>
    </p>
  )

  // card numbers on the left, the pool on the right
  const flowLeft = ids.flatMap((id, p) =>
    model.clue[id].map((v, d) => ({ name: `${show(tokens[id])} ${d + 1}`, value: v, onChange: (x: number) => onCard(id, d, x), moves: `pg-n-${p}-${d}` }))
  )
  const pool = forward.pool.map((v, d) => ({ name: `${d + 1}`, value: v, onChange: (x: number) => onPool(d, x) }))
  const flow: Wire[] = ids.flatMap((id, p) =>
    model.clue[id].map((v, d) => ({
      from: p * size + d,
      to: join ? p * size + d : d,
      weight: join ? v : v / ids.length,
      said: join
        ? say('walk.pool.wire.join', { number: d + 1, letter: spoken(tokens[id]), value: num(v), place: p * size + d + 1 })
        : say('walk.pool.wire.average', { value: num(v), letter: spoken(tokens[id]), added: num(v / ids.length), number: d + 1 }),
    }))
  )
  // the pool and the card being tried on the left, the biggest letters and the tried one on the right
  const fan = (chosen: number) => {
    const sixth = top.includes(chosen) ? tokens.map((_, j) => j).sort((a, b) => forward.shares[b] - forward.shares[a])[5] : chosen
    const shownScores = sixth === undefined ? top : [...top, sixth]
    const wires: Wire[] = shownScores.flatMap((j, at) =>
      forward.pool.map((v, d) => ({
        from: d,
        to: at,
        weight: answersOf[j][d] * v,
        said: say('walk.scores.wire', { number: d + 1, value: num(v), letter: spoken(tokens[j]), weight: num(answersOf[j][d]), added: num(answersOf[j][d] * v) }),
      }))
    )
    return (
      <Wires
        leftTitle="pool"
        besideTitle={<><b className={css.fanLetter}>{show(tokens[chosen])}</b> card</>}
        rightTitle="scores"
        left={pool}
        beside={answersOf[chosen].map((v, d) => ({ name: '×', value: v, onChange: (x: number) => onAnswerCard(chosen, d, x) }))}
        focus={shownScores.indexOf(chosen)}
        right={shownScores.map((j) => ({ name: show(tokens[j]), value: forward.scores[j], text: num(forward.scores[j]) }))}
        wires={wires}
      />
    )
  }

  return [
    {
      key: 'all-clue',
      title: say('walk.all-clue.title'),
      say: say('walk.all-clue.say'),
      body: <AllCards tokens={tokens} cards={model.clue} name={card} groups={size} onChange={onCard} />,
    },
    ...(model.answer ? [{
      key: 'all-answer',
      title: say('walk.all-answer.title'),
      say: say('walk.all-answer.say'),
      body: <AllCards tokens={tokens} cards={answersOf} name="answer card" groups={join ? size : answerSize} onChange={onAnswerCard} />,
    }] : []),
    {
      key: 'letters',
      title: say('walk.letters.title'),
      say: say('walk.letters.say'),
      body: (
        <>
          <div className={`${css.tiles} ${css.tilesSmall}`}>
            {ids.map((id, p) => (
              <button key={p} type="button" className={`${css.tile} ${p < filler ? css.faded : ''}`} style={step(p)} onClick={() => open(`ids/${p}`, 'ids')} aria-label={`Letter ${p + 1}: ${spoken(tokens[id])}, ID ${id}. Show the calculation.`}>
                <b className={css.dropIn}>{show(tokens[id])}</b>
                <span>ID {id}</span>
                {p < filler && <small>filler</small>}
              </button>
            ))}
          </div>
          <p className={css.note}>{say('walk.letters.note')}</p>
          <AllCards tokens={tokens} cards={model.clue} name={card} groups={size} onChange={onCard} picked={ids} />
        </>
      ),
    },
    {
      key: 'cards',
      title: say('walk.cards.title'),
      say: say('walk.cards.say'),
      body: (
        <>
          <div className={css.deck}>
            {ids.map((id, p) => (
              <div key={p} className={`${css.flip} ${p < filler ? css.faded : ''}`} style={step(p)}>
                <b><span style={{ viewTransitionName: `pg-letter-${p}` }}>{show(tokens[id])}</span></b>
                <div>
                  {model.clue[id].map((v, d) => (
                    <span key={d} className={css.moves} style={{ viewTransitionName: `pg-n-${p}-${d}` }}>
                      <Dial value={v} max={cardMax} label={`${card} of ${spoken(tokens[id])}, number ${d + 1}`} under={d + 1} onChange={(x) => onCard(id, d, x)} />
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className={css.note}>{say('walk.cards.note')}</p>
          <div className={css.centred}>
            <Numbers title={say('walk.cards.table.title')} note={say('walk.cards.table.note')} rows={cardRows} />
            <p className={css.upNext}>
              {next.map((piece, i) => <Fragment key={i}>{i > 0 && <b>{total} {join || size > 1 ? 'numbers' : 'number'}</b>}{piece}</Fragment>)}
            </p>
          </div>
        </>
      ),
    },
    {
      key: 'pool',
      title: say(`walk.pool.title.${how}`),
      say: say(`walk.pool.say.${how}`),
      body: (
        <>
          {bentNote}
          <Wires leftTitle={say('walk.pool.wires.left')} rightTitle={say('walk.pool.wires.right')} left={flowLeft} right={pool} wires={flow} />
          {join ? (
            <>
              <div className={css.joined}>
                {ids.map((id, p) => (
                  <Numbers
                    key={p}
                    max={maxAbs([forward.pool])}
                    from={p * size + 1}
                    rows={[{
                      name: <>{show(tokens[id])}<small>letter {p + 1}</small></>,
                      said: 'pool',
                      values: forward.pool.slice(p * size, (p + 1) * size),
                      faded: p < filler,
                      open: (d) => open(`pool/${p * size + d}`, 'pool'),
                    }]}
                  />
                ))}
              </div>
              <p className={css.note}>{say('walk.pool.note')}</p>
            </>
          ) : (
            <Numbers
              rows={[
                ...cardRows.map((r) => ({ ...r, open: undefined })),
                { name: <>pool<small>average</small></>, said: 'pool', values: forward.pool, strong: true, open: (d: number) => open(`pool/${d}`, 'pool') },
              ]}
            />
          )}
        </>
      ),
    },
    {
      key: 'scores',
      title: say('walk.scores.title'),
      say: say('walk.scores.say'),
      body: (
        <>
          {bentNote}
          <Multiply
            key={`${model.id} ${ids.join()}`}
            tokens={tokens}
            groups={join
              ? ids.map((id, p) => ({ name: `letter ${p + 1} is ${show(tokens[id])}: numbers ${p * size + 1} to ${(p + 1) * size}`, from: p * size, size, letter: show(tokens[id]) }))
              : [{ name: 'pool (the average)', from: 0, size }]}
            pool={forward.pool}
            cards={answersOf}
            scores={forward.scores}
            shares={forward.shares}
            guess={forward.guess}
            unit="letter"
            poolName="Pool number"
            onPool={join && !bent ? (d, v) => onCard(ids[Math.floor(d / size)], d % size, v) : onPool}
            onCard={(j, d, v) => onAnswerCard(j, d, v)}
            diagram={fan}
          />
          {onReset && (
            <div className={css.actions}>
              <button type="button" className={css.btn} onClick={onReset}>Put all weights back</button>
            </div>
          )}
          <OnRequest label="the table of every score">
            <Numbers title="The pool" rows={[{ name: 'pool', said: 'pool', values: forward.pool, strong: true, open: (d) => open(`pool/${d}`, 'pool') }]} />
            <Scores
              {...scored}
              cards={answersOf}
              cardName={model.answer ? 'Answer card' : 'Card'}
              openScore={(j) => open(`score/${key(tokens[j])}`, 'scores')}
              openCell={(j, d) => open(`score/${key(tokens[j])}/${d}`, 'scores')}
            />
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
          <Ruler tokens={tokens} shares={forward.shares} picked={picked} drop={null} onPick={onPick} />
          <Shares
            {...scored}
            openPower={(j) => open(`exp/${key(tokens[j])}`, 'shares')}
            openShare={(j) => open(`share/${key(tokens[j])}`, 'shares')}
            openTotal={() => open('shares/total', 'shares')}
          />
        </>
      ),
    },
    {
      key: 'pick',
      title: say('walk.pick.title'),
      say: say('walk.pick.say', { guess: spoken(tokens[forward.guess]), share: percent(forward.shares[forward.guess]), score: num(forward.scores[forward.guess]) }),
      body: (
        <Pick {...scored} unit="letter" picked={picked} onPick={onPick} onAdd={onAdd} onGuess={() => open('guess', 'guess')} onAnswer={onAnswer} onLoss={() => open('loss', 'loss')} />
      ),
    },
  ]
}
