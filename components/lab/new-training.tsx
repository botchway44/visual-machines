'use client'

// The screen where a reader makes a machine: how many letters it reads, how long its cards are, what it
// practises on and for how long. The sums and a small drawing follow every choice.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Choices, firstWords, isSlow, practiceText, ROUNDS, MOST_ROUNDS, newMachine, sizesOf, SIZES, stepOf, TEXT, textProblem, WINDOWS } from '@/lib/new-machine'
import { show } from '@/lib/util'
import { ArchitectureDiagram } from './diagram'
import { useLibrary } from './library-context'
import css from './lab.module.css'
import { Modal } from './walk'

export const NEW_TRAINING = 'pg-new-training'
export const openNewTraining = () => window.dispatchEvent(new Event(NEW_TRAINING))

export const NewTrainingButton = () => <button type="button" onClick={openNewTraining}>Start a new training</button>

/** `practice` is the place in the list of texts, or null for the reader's own */
export type Draft = { window: number; size: number; practice: number | null; own: string; rounds: number }
export const usualDraft: Draft = { window: 4, size: 8, practice: 0, own: '', rounds: 400 }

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

/** the clue cards of one guess, and the one answer card that is as long as all of them together */
function Drawing({ letters, size }: { letters: string[]; size: number }) {
  const card = (key: number) => <span key={key} className={css.makeCells}>{Array.from({ length: size }, (_, i) => <i key={i} />)}</span>
  return (
    <div className={css.makeDrawing} aria-hidden="true">
      <p>{letters.length === 1 ? 'the clue card of the letter it reads' : `the clue cards of the ${letters.length} letters it reads`}</p>
      <div className={css.makeClues}>
        {letters.map((ch, p) => <div key={p}><b>{show(ch)}</b>{card(p)}</div>)}
      </div>
      <p>one answer card, as long as {letters.length === 1 ? 'the clue card' : 'all of them side by side'}</p>
      <div className={css.makeAnswer}>{letters.map((_, p) => card(p))}</div>
    </div>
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
  const { window, size, rounds } = draft
  const problem = given ? null : textProblem(text, window)
  const choices: Choices = { window, size, rounds, text, order: given?.order, own: !given }
  const sizes = sizesOf(choices)
  const step = stepOf(choices)
  const [preview, setPreview] = useState(false)
  // the drawing has letters even before there is a text of their own
  const drawn = (text.length >= window ? text : practice[0]?.text ?? '').replace(/\n/g, ' ')
  const letters = Array.from({ length: window }, (_, p) => drawn[p] ?? ' ')

  const lesson = lessons.find((l) => l.machines.some((m) => m.id === like.id))
  const likeSize = like.clue[0].length
  const same = window === like.context && size === likeSize
  const reads = window === 1 ? 'the last letter' : `the last ${window} letters`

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
        <form className={css.part} onSubmit={(e) => { e.preventDefault(); if (!problem) onStart(choices) }}>
          <h1 ref={title} tabIndex={-1}>Start a new training</h1>
          <p className={css.say}>
            Your machine uses the {like.name} architecture{series && ` from the ${series.name} series`}{lesson?.href ? <> (article: <a className={css.link} href={lesson.href} target="_blank" rel="noreferrer">{lesson.lesson}<span className={css.srOnly}> (opens in a new tab)</span></a>)</> : ''}: a clue card and an answer card for every letter, with the clue cards joined in order. You choose its sizes, its text and its rounds. Then you watch it train from random numbers.
          </p>
          <p className={css.makeTiny}>
            {like.name} and the other lesson machines are tiny models, made to teach how large language models work. They are not real models and cannot do anything powerful. Yours will be the same.
          </p>
          <div className={css.make}>
            <div>
              <section>
                <h2>1. How many letters it reads</h2>
                <Pick label="How many letters it reads" items={WINDOWS} value={window} onChange={(n) => set({ window: n })} />
                <p className={css.note}>It reads {reads} to guess the next one. These letters are the clue, and {window} is its context window.</p>
              </section>
              <section>
                <h2>2. How many numbers on a clue card</h2>
                <Pick label="How many numbers on a clue card" items={SIZES} value={size} onChange={(n) => set({ size: n })} />
                <p className={css.note}>Every letter it knows gets one clue card (embedding) with {size} numbers on it. More numbers let it learn more, and make every round slower.</p>
              </section>
              <section>
                <h2>3. What it practises on (training data)</h2>
                <div className={css.makePick} role="group" aria-label="What it practises on">
                  {practice.map((p, i) => <button key={p.name} type="button" aria-pressed={draft.practice === i} onClick={() => set({ practice: i })}>{p.name}</button>)}
                  <button type="button" aria-pressed={!given} onClick={() => set({ practice: null })}>My own text</button>
                </div>
                {given ? <textarea className={css.makeText} data-scroll="" aria-label={given.name} value={given.text} rows={6} readOnly spellCheck={false} /> : (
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
                  {problem ?? `It has ${many(text.length)} characters, so a round has ${many(text.length)} − ${window} = ${count(sizes.questions, 'practice question')} (training examples). ${sizes.letters} of the characters are different (a space counts too): its vocabulary. So the machine gets ${sizes.letters} clue cards and ${sizes.letters} answer cards.`}
                </p>
              </section>
              <section>
                <h2>4. How many rounds</h2>
                <Pick label="Usual numbers of rounds" items={ROUNDS} value={rounds} onChange={(n) => set({ rounds: n })} />
                <Rounds value={rounds} onChange={(n) => set({ rounds: n })} />
                <p className={css.note}>
                  In one round (epoch) it answers all its practice questions, and then changes every number once, a little. You can go to any round, or jump to the end.
                  {!problem && isSlow(choices) && ' This is a large machine with many rounds, so jumping to the end takes a while. The screen says how long is left.'}
                </p>
              </section>
            </div>
            <aside>
              <h2>Your machine</h2>
              <Drawing letters={letters} size={size} />
              {!problem && (
                <div className={css.openAs}>
                  <button type="button" aria-haspopup="dialog" onClick={() => setPreview(true)}>
                    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-2px', marginRight: '0.4rem' }}>
                      <rect x="5" y="1.5" width="6" height="3.5" rx="1" /><rect x="1" y="11" width="6" height="3.5" rx="1" /><rect x="9" y="11" width="6" height="3.5" rx="1" /><path d="M8 5v3M4 11V8h8v3" />
                    </svg>
                    Preview architecture
                  </button>
                </div>
              )}
              <p className={css.makeSum}>
                <span>Numbers on an answer card (output embedding)</span>
                <b>{window} × {size} = {sizes.answer}</b>
              </p>
              {!problem && (
                <>
                  <p className={css.makeSum}><span>All clue cards</span><b>{sizes.letters} × {size} = {many(sizes.clueTotal)}</b></p>
                  <p className={css.makeSum}><span>All answer cards</span><b>{sizes.letters} × {sizes.answer} = {many(sizes.answerTotal)}</b></p>
                  <p className={`${css.makeSum} ${css.makeTotal}`}><span>Numbers it will learn (parameters)</span><b>{many(sizes.clueTotal)} + {many(sizes.answerTotal)} = {many(sizes.total)}</b></p>
                </>
              )}
              <p className={css.note}>
                {same
                  ? `These are the sizes of ${like.name}.`
                  : `${like.name} reads ${like.context} letters, with ${likeSize} numbers on a clue card. Yours works the same way, with other sizes.`}
                {step !== like.step && ` In every round it changes its numbers by smaller steps (step size, or learning rate: ${step}, not ${like.step}). With big steps the numbers can grow too large.`}
              </p>
              <button type="submit" className={`${css.primary} ${css.makeGo}`} disabled={!!problem}>Start training</button>
              <p className={css.note}>{problem ? 'It needs a text to practise on first.' : `All ${many(sizes.total)} numbers start random, so at first its guesses are random. When it has learned, press the arrow at the top to go back, and type “${show(firstWords(text).trim())}” to try it.`}</p>
            </aside>
          </div>
        </form>
        {preview && !problem && (
          <Modal title="Your machine: how it is built" side onClose={() => setPreview(false)}>
            <ArchitectureDiagram model={newMachine(choices, 0)} />
          </Modal>
        )}
      </div>
    </div>
  )
}
