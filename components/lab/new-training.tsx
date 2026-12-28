'use client'

// The screen where a reader makes a machine, top to bottom: how it is built, what it practises on, its sizes,
// and for how long. A picture of the architecture and the sums follow every choice.

import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Choices, firstWords, isSlow, Kind, KINDS, headsOf, makeMachine, practiceText, ROUNDS, MOST_ROUNDS, sizesOf, SIZES, stepOf, TEXT, textProblem, whatFollowed, WINDOWS } from '@/lib/new-machine'
import { show } from '@/lib/util'
import { Cards, nameOf, Unit, unitOf } from '@/lib/vocab'
import { CardName, Vocabulary } from './card-name'
import { ArchitectureDiagram } from './diagram'
import { useLibrary } from './library-context'
import { useMore } from './more'
import css from './lab.module.css'

export const NEW_TRAINING = 'pg-new-training'
export const openNewTraining = () => window.dispatchEvent(new Event(NEW_TRAINING))

export const NewTrainingButton = () => <button type="button" onClick={openNewTraining}>Start a new training</button>

/** `practice` is the place in the list of texts, or null for the reader's own */
export type Draft = { kind: Kind; window: number; size: number; practice: number | null; own: string; rounds: number }
export const usualDraft: Draft = { kind: 'joined', window: 4, size: 8, practice: 0, own: '', rounds: 400 }

const NAMES: Record<Kind, string> = { counting: 'Counting', average: 'Average', joined: 'Joined', transformer: 'Transformer' }

const many = (n: number) => n.toLocaleString('en-US')
const count = (n: number, one: string) => `${many(n)} ${one}${n === 1 ? '' : 's'}`

function Pick({ label, items, value, onChange }: { label: string; items: number[]; value: number; onChange: (n: number) => void }) {
  return (
    <div className={css.makePick} role="group" aria-label={label}>
      {items.map((n) => <button key={n} type="button" aria-pressed={n === value} onClick={() => onChange(n)}>{many(n)}</button>)}
    </div>
  )
}

/** any number of rounds, a step at a time or typed; the usual numbers are the buttons above it */
function Rounds({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const set = (n: number) => { setTyped(null); onChange(Math.max(1, Math.min(MOST_ROUNDS, Math.round(n)))) }
  const take = () => {
    const n = Number((typed ?? '').replace(/[,\s]/g, ''))
    if (typed?.trim() && Number.isFinite(n)) set(n)
    else setTyped(null)
  }
  return (
    <div className={css.makeStep}>
      <button type="button" aria-label="One round fewer" disabled={value <= 1} onClick={() => set(value - 1)}>−</button>
      <input type="text" inputMode="numeric" aria-label="Number of rounds" value={typed ?? many(value)} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={take} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); take() } }} />
      <button type="button" aria-label="One round more" disabled={value >= MOST_ROUNDS} onClick={() => set(value + 1)}>+</button>
      <span>{value === 1 ? 'round' : 'rounds'}</span>
    </div>
  )
}

/** the top of a long drawing, and a button for the rest: the page never scrolls inside itself */
function Preview({ label, children }: { label: string; children: ReactNode }) {
  const [whole, setWhole] = useState(false)
  return (
    <>
      <div className={css.makePreview} data-whole={whole || undefined} role="group" aria-label={label}>{children}</div>
      <button type="button" className={css.link} aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? 'Show only the top' : 'Show the whole drawing'}</button>
    </>
  )
}

/** a stretch of the practice as it is read: letters as they are, things by their names and pictures */
function Read({ text, cards }: { text: string; cards: Cards }) {
  if (!cards.things) return <>“{Array.from(text, show).join('')}”</>
  return <>{Array.from(text, (ch, i) => <Fragment key={i}>{i > 0 && ', '}<CardName t={nameOf(cards, ch)} /></Fragment>)}</>
}

/** the cards of one guess: joined end to end with one long answer card, or averaged into one list */
function Drawing({ letters, size, joined, cards, unit }: { letters: string[]; size: number; joined: boolean; cards: Cards; unit: Unit }) {
  const card = (key: number) => <span key={key} className={css.makeCells}>{Array.from({ length: size }, (_, i) => <i key={i} />)}</span>
  const one = joined ? 'clue card' : 'card'
  return (
    <div className={css.makeDrawing} aria-hidden="true">
      <p>{letters.length === 1 ? `the ${one} of the ${unit.one} it reads` : `the ${one}s of the ${letters.length} ${unit.many} it reads`}</p>
      <div className={css.makeClues}>
        {letters.map((ch, p) => <div key={p}><b>{cards.things ? <CardName t={nameOf(cards, ch)} /> : show(ch)}</b>{card(p)}</div>)}
      </div>
      {joined ? (
        <>
          <p>one answer card, as long as {letters.length === 1 ? 'the clue card' : 'all of them side by side'}</p>
          <div className={css.makeAnswer}>{letters.map((_, p) => card(p))}</div>
        </>
      ) : (
        <>
          <p>added up and divided by {letters.length}: one list of {size} numbers</p>
          <div className={css.makeAnswer}>{card(0)}</div>
        </>
      )}
    </div>
  )
}

/** all a counting machine knows */
function Counts({ text, window, cards }: { text: string; window: number; cards: Cards }) {
  const rows = useMemo(() => whatFollowed(text, window), [text, window])
  const [n, more] = useMore(rows.length, 8, 20, 'clues')
  return (
    <>
      <table className={css.makeCounts}>
        <thead><tr><th scope="col">it read</th><th scope="col">what came next, and how often</th></tr></thead>
        <tbody>
          {rows.slice(0, n).map((row) => (
            <tr key={row.clue}>
              <th scope="row"><Read text={row.clue} cards={cards} /></th>
              <td>{row.next.map(([ch, times], i) => <Fragment key={ch}>{i > 0 && ' · '}<b><Read text={ch} cards={cards} /></b> {times}</Fragment>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more}
    </>
  )
}

export function NewTraining({ draft, onDraft, onStart, onBack }: { draft: Draft; onDraft: (d: Draft) => void; onStart: (choices: Choices) => void; onBack: () => void }) {
  const { practice, start: like, lessons, series } = useLibrary()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const set = (part: Partial<Draft>) => onDraft({ ...draft, ...part })

  const own = useMemo(() => practiceText(draft.own), [draft.own])
  const given = draft.practice === null ? undefined : practice[draft.practice]
  const text = given?.text ?? own.text
  const { kind, window, size, rounds } = draft
  const { things } = given ?? {}
  const unit = unitOf(given ?? {})
  // what the letters of a given text stand for
  const cards: Cards = { alphabet: given?.order ?? '', things }
  const problem = given ? null : textProblem(text, window)
  const choices: Choices = { kind, window, size, rounds, text, order: given?.order, own: !given, things, unit: given?.unit, start: given?.start }
  const sizes = sizesOf(choices)
  const step = stepOf(choices)
  const counting = kind === 'counting'
  // the drawings have something to show even before there is a text of the reader's own
  const enough = text.length > window && !problem
  const drawn = (enough ? text : practice[0]?.text ?? '').replace(/\n/g, ' ')
  const letters = Array.from({ length: window }, (_, p) => drawn[p] ?? ' ')
  // the picture is of this very machine, or of one reading the first given text until there is a text
  const preview = useMemo(
    () => (counting ? null : makeMachine(enough ? choices : { ...choices, text: practice[0]?.text ?? '', order: practice[0]?.order, things: undefined }, 0)),
    [kind, window, size, rounds, text, given, enough],
  )

  const lesson = lessons.find((l) => l.machines.some((m) => m.id === like.id))
  const reads = window === 1 ? `the last ${unit.one}` : `the last ${window} ${unit.many}`

  return (
    <div className={`${css.root} ${css.screen}`} data-pg-screen="">
      <header className={css.trainHead}>
        <button type="button" className={css.back} aria-label="Back" title="Back" onClick={onBack}>
          <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
        </button>
        <p>New training</p>
        <span className={css.makeEnd} />
      </header>
      <div className={css.walkStage}>
        <Vocabulary of={{ things, unit }}>
          <form className={css.part} onSubmit={(e) => { e.preventDefault(); if (!problem && !counting) onStart(choices) }}>
            <h1 ref={title} tabIndex={-1}>Start a new training</h1>
            <p className={css.say}>Choose how your machine is built, what it practises on, its sizes and its rounds. Then watch it learn from random numbers.</p>
            <p className={css.makeTiny}>The lesson machines are tiny models, made to teach how large language models work. They are not real models and cannot do anything powerful. Yours will be the same.</p>
            <div className={css.make}>
              <section>
                <h2>1. Architecture</h2>
                <div className={css.makePick} role="group" aria-label="Architecture">
                  {KINDS.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => set({ kind: k })}>{NAMES[k]}</button>)}
                </div>
                <p className={css.note}>
                  {kind === 'counting' && `It keeps no numbers. It counts what followed ${reads} in its text, and guesses what came most often. So there is nothing to train.`}
                  {kind === 'average' && `One card for every ${unit.one}. It averages the cards of ${reads}, so their order is lost.`}
                  {kind === 'joined' && <>A clue card and an answer card for every {unit.one}. It joins the clue cards end to end, so their order is kept.{series && lesson?.href && <> It is built as {like.name} is, from the {series.name} series (article: <a className={css.link} href={lesson.href} target="_blank" rel="noreferrer">{lesson.lesson}<span className={css.srOnly}> (opens in a new tab)</span></a>).</>}</>}
                  {kind === 'transformer' && `Every ${unit.one} it reads looks at the ones before it (attention), in ${headsOf(size)} small looks side by side, then thinks. This is how large language models are built.${given?.things ? ` Each ${unit.one} is one word to it, so its screens say “word”.` : ''}`}
                </p>
                {preview && <Preview label={`Preview of the ${NAMES[kind]} architecture`}><ArchitectureDiagram model={preview} /></Preview>}
              </section>
              <section>
                <h2>2. What it practises on (training data)</h2>
                <div className={css.makePick} role="group" aria-label="What it practises on">
                  {practice.map((p, i) => <button key={p.name} type="button" aria-pressed={draft.practice === i} onClick={() => set({ practice: i })}>{p.name}</button>)}
                  <button type="button" aria-pressed={!given} onClick={() => set({ practice: null })}>My own text</button>
                </div>
                {given && things && <div className={css.makeText} data-scroll="" tabIndex={0} role="group" aria-label={given.name}><Read text={text} cards={cards} /></div>}
                {given && !things && <textarea className={css.makeText} data-scroll="" aria-label={given.name} value={given.text} rows={6} readOnly spellCheck={false} />}
                {!given && (
                  <>
                    <textarea
                      className={css.makeText}
                      aria-label="My own text"
                      aria-describedby="pg-own-note"
                      placeholder="Type or paste some text. Short sentences that repeat their words are the easiest to learn."
                      value={draft.own}
                      rows={6}
                      spellCheck={false}
                      onChange={(e) => set({ own: e.target.value.slice(0, 20000) })}
                    />
                    <div id="pg-own-note">
                      <p className={css.note}>Up to {many(TEXT.most)} characters. Capitals are read as small letters. The text stays in your browser.</p>
                      {own.left.map((line) => <p key={line} className={css.note}>{line}</p>)}
                    </div>
                  </>
                )}
                <p className={problem && draft.own ? css.warn : css.note} role="status">
                  {problem ?? <>It has {many(text.length)} {things ? unit.many : 'characters'}, so it has {kind === 'transformer' ? <>{count(sizes.questions, 'piece')} to practise on, with {many(window)} {window === 1 ? 'guess' : 'guesses'} in each</> : <>{count(sizes.questions, 'practice question')} (training examples)</>}. {things ? <>It knows {many(sizes.letters)} {unit.many}: its vocabulary.</> : <>{many(sizes.letters)} of them are different (a space counts too): its vocabulary.</>}</>}
                </p>
                {enough && <p className={css.note}>{kind === 'transformer' ? 'The last guess of the first piece' : 'The first question'}: <Read text={text.slice(0, window)} cards={cards} /> → <b><Read text={text[window]} cards={cards} /></b></p>}
              </section>
              <section>
                <h2>3. Sizes</h2>
                <p className={css.makeAsk}>How many {unit.many} it reads</p>
                <Pick label={`How many ${unit.many} it reads`} items={WINDOWS} value={window} onChange={(n) => set({ window: n })} />
                <p className={css.note}>It reads {reads} to guess the next one. This is the clue, and {window} is its context window.</p>
                {!counting && (
                  <>
                    <p className={css.makeAsk}>How many numbers on a card</p>
                    <Pick label="How many numbers on a card" items={SIZES} value={size} onChange={(n) => set({ size: n })} />
                    <p className={css.note}>Every {unit.one} it knows gets a card (embedding) with {size} numbers on it. More numbers let it learn more, and make every round slower.</p>
                    {(kind === 'joined' || kind === 'average') && <Drawing letters={letters} size={size} joined={kind === 'joined'} cards={enough ? cards : { alphabet: '' }} unit={unit} />}
                    {!problem && (
                      <>
                        <p className={css.makeSum}><span>{kind === 'joined' ? 'All clue cards' : 'All cards'}</span><b>{sizes.letters} × {size} = {many(sizes.clueTotal)}</b></p>
                        {sizes.answerTotal > 0 && <p className={css.makeSum}><span>All answer cards</span><b>{sizes.letters} × {sizes.answer} = {many(sizes.answerTotal)}</b></p>}
                        {sizes.placeTotal > 0 && <p className={css.makeSum}><span>Place cards</span><b>{window} × {size} = {many(sizes.placeTotal)}</b></p>}
                        {sizes.blockTotal > 0 && <p className={css.makeSum}><span>The blocks that look and think</span><b>{many(sizes.blockTotal)}</b></p>}
                        <p className={`${css.makeSum} ${css.makeTotal}`}><span>Numbers it will learn (parameters)</span><b>{many(sizes.total)}</b></p>
                      </>
                    )}
                  </>
                )}
              </section>
              {counting ? (
                <section>
                  <h2>4. What it counted</h2>
                  {enough ? <Counts text={text} window={window} cards={cards} /> : <p className={css.note}>It needs a text to count first.</p>}
                </section>
              ) : (
                <section>
                  <h2>4. How many rounds</h2>
                  <Pick label="Usual numbers of rounds" items={ROUNDS} value={rounds} onChange={(n) => set({ rounds: n })} />
                  <Rounds value={rounds} onChange={(n) => set({ rounds: n })} />
                  <p className={css.note}>
                    {kind === 'transformer'
                      ? 'In one round it answers a few dozen pieces of its text, and then changes every number once, a little.'
                      : 'In one round (epoch) it answers all its practice questions, and then changes every number once, a little.'}
                    {' '}Step size (learning rate): {step}. You can go to any round, or jump to the end.
                    {!problem && isSlow(choices) && ' This is a large machine with many rounds, so jumping to the end takes a while. The screen says how long is left.'}
                  </p>
                  <button type="submit" className={`${css.primary} ${css.makeGo}`} disabled={!!problem}>Start training</button>
                  <p className={css.note}>
                    {problem
                      ? 'It needs a text to practise on first.'
                      : `All ${many(sizes.total)} numbers start random, so at first its guesses are random. When it has learned, press the arrow at the top to go back, and ${things ? `try a few ${unit.many}` : `type “${show(firstWords(text).trim())}” to try it`}.`}
                  </p>
                </section>
              )}
            </div>
          </form>
        </Vocabulary>
      </div>
    </div>
  )
}
