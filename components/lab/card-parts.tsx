'use client'

// The walk through a card machine: letters, cards, pool, scores, shares, pick.

import type { ReactNode } from 'react'
import { AllCards } from './all-cards'
import { Numbers, OnRequest, Pick, Row, Scores, Shares, step } from './parts'
import { Multiply } from './multiply'
import { Dial, Ruler, Wire, Wires } from './stage'
import type { Forward, Model } from '@/lib/types'
import { answerCards, Clue, maxAbs, num, percent, show, spoken } from '@/lib/util'
import type { Part } from './walk'
import css from './playground.module.css'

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

  const bentNote = bent && (
    <p className={css.warn}>
      You changed the pool by hand. The scores and shares follow it.{' '}
      <button type="button" className={css.link} onClick={onStraight}>Put the real pool back</button>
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
        ? `Number ${d + 1} of ${spoken(tokens[id])} is ${num(v)}. It goes to pool place ${p * size + d + 1}.`
        : `${num(v)} on ${spoken(tokens[id])}, divided by ${ids.length}, adds ${num(v / ids.length)} to pool number ${d + 1}.`,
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
        said: `Pool ${d + 1} (${num(v)}) × ${spoken(tokens[j])} (${num(answersOf[j][d])}) adds ${num(answersOf[j][d] * v)} to the score.`,
      }))
    )
    const max = maxAbs(answersOf)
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

  const many = tokens.length
  const answerSize = answersOf[0].length
  const reading = ids.map((id) => show(tokens[id])).join('')

  return [
    {
      key: 'all-clue',
      title: `${many} letters × ${size} ${size === 1 ? 'number' : 'numbers'}: the ${card}s`,
      say: `This is what the machine learned, first half. Every letter it knows has a ${card} with ${size} ${size === 1 ? 'number' : 'numbers'} on it: ${many} × ${size} = ${many * size} numbers.`,
      body: <AllCards tokens={tokens} cards={model.clue} name={card} groups={size} onChange={onCard} />,
    },
    ...(model.answer ? [{
      key: 'all-answer',
      title: `${many} letters × ${answerSize} numbers: the answer cards`,
      say: `The second half. Every letter also has an answer card with ${answerSize} numbers: ${many} × ${answerSize} = ${many * answerSize}. With the ${card}s, that makes ${many * size + many * answerSize} numbers.`,
      body: <AllCards tokens={tokens} cards={answersOf} name="answer card" groups={join ? size : answerSize} onChange={onAnswerCard} />,
    }] : []),
    {
      key: 'letters',
      title: `Now we take the letters ${reading}`,
      say: `The machine reads the last ${model.context} letters. Each letter has a fixed number, its ID: its place in the list of letters, starting at 0.`,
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
          <p className={css.note}>Each letter picks its own row of the {card}s. The lit rows are the ones the machine takes.</p>
          <AllCards tokens={tokens} cards={model.clue} name={card} groups={size} onChange={onCard} picked={ids} />
        </>
      ),
    },
    {
      key: 'cards',
      title: 'Each letter brings its card',
      say: `Every letter has a ${card} with ${size} ${size === 1 ? 'number' : 'numbers'} on it. The machine takes the card of each letter it reads. These numbers are the weights.`,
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
          <p className={css.note}>Drag a number left or right, or press it and type. Then press Next and see what changed.</p>
          <div className={css.centred}>
            <Numbers title={`The ${card}s`} note="One row for each letter. The columns are the places on a card. Press a number to see where it comes from." rows={cardRows} />
            <p className={css.upNext}>
              {join
                ? <>Next, these {ids.length} rows are joined end to end, first letter first: {ids.length} × {size} = <b>{ids.length * size} numbers</b> in one list, the pool.</>
                : <>Next, these {ids.length} rows are averaged, column by column, into one list of <b>{size} {size === 1 ? 'number' : 'numbers'}</b>, the pool.</>}
            </p>
          </div>
        </>
      ),
    },
    {
      key: 'pool',
      title: join ? 'The cards are joined into the pool' : 'The cards are averaged into the pool',
      say: join
        ? 'The cards are put side by side, first letter first. This one long list is the pool, and it keeps the order of the letters.'
        : `For each column, add the numbers and divide by ${ids.length}. The result is the pool. The order of the letters is lost.`,
      body: (
        <>
          {bentNote}
          <Wires leftTitle={`${card} numbers`} rightTitle="pool" left={flowLeft} right={pool} wires={flow} />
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
              <p className={css.note}>The pool has {ids.length} × {size} = {forward.pool.length} numbers. The small numbers above are their places in the pool.</p>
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
      title: 'Every letter gets a score',
      say: '',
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
      title: 'Scores become shares',
      say: 'Raise e (about 2.718) to each score, so every number is above 0. Then divide each one by the total. All the shares together make 100%.',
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
      title: 'The pick',
      say: `The letter with the biggest share is the guess: ${spoken(tokens[forward.guess])}, with ${percent(forward.shares[forward.guess])}. Its score was ${num(forward.scores[forward.guess])}.`,
      body: (
        <Pick {...scored} unit="letter" picked={picked} onPick={onPick} onAdd={onAdd} onGuess={() => open('guess', 'guess')} onAnswer={onAnswer} onLoss={() => open('loss', 'loss')} />
      ),
    },
  ]
}
