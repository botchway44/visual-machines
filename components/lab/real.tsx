'use client'

// A downloaded model, run by its recipe.

import { useEffect, useState } from 'react'
import type { RealFiles } from '@/lib/real-store'
import { useModel } from './use-model'
import css from './lab.module.css'

const shown = (piece: string) => piece.replace(/ /g, '␣').replace(/\n/g, '⏎')
const count = (n: number) => n.toLocaleString('en-US')

export function RealScreen({ files, onBack }: { files: RealFiles; onBack: () => void }) {
  const { info: model, reading: seen, error, read } = useModel(files)
  const [text, setText] = useState('Once upon a time')
  const [more, setMore] = useState(0) // pieces it still has to write
  const [extra, setExtra] = useState<number[]>([]) // pieces written after the typed text
  const [block, setBlock] = useState(0)
  const [head, setHead] = useState(0)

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

  return (
    <div className={`${css.root} ${css.screen}`} data-pg-screen="">
      <header className={css.walkHead}>
        <div className={css.headLeft}>
          <button type="button" className={css.back} aria-label="Back to our machines" title="Back to our machines" onClick={onBack}>
            <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
          </button>
        </div>
        <p className={css.realName}>{files.name}</p>
        <div />
      </header>
      <div className={css.walkStage}>
        <div className={css.part}>
          <h1>A real model</h1>
          {error && <p className={css.say} role="alert">{error}</p>}
          {!model && !error && <p className={css.say} role="status">Reading the files…</p>}
          {model && (
            <>
              <p className={css.say}>
                {model.blocks} blocks, {model.heads} heads, {model.size} numbers on a card, {count(model.vocab)} word pieces: {count(model.weights)} weights. Everything runs on this computer.
              </p>
              <textarea className={css.realText} aria-label="Text for the model to continue" rows={4} value={whole} spellCheck={false} onChange={(e) => type(e.target.value)} />
              <div className={css.openAs}>
                <button type="button" disabled={!whole} onClick={() => setMore(more > 0 ? 0 : 40)}>{more > 0 ? `Stop (${more} to go)` : 'Write 40 more pieces'}</button>
              </div>

              <h2 className={css.realStep}>1. The next piece</h2>
              <p className={css.note}>Every one of the {count(model.vocab)} pieces gets a score, and the scores become shares. Tap one to add it.</p>
              <ul className={css.guesses}>
                {guesses.map((g, i) => (
                  <li key={g.id}>
                    <button type="button" className={i === 0 ? css.best : undefined} onClick={() => add(g.id)}>
                      <b>{shown(g.piece)}</b>
                      <span>{(g.share * 100).toFixed(1)}%</span>
                    </button>
                  </li>
                ))}
              </ul>

              <h2 className={css.realStep}>2. The pieces it read</h2>
              <p className={css.note}>The text is cut into pieces, and each piece has an ID: the row of its card.</p>
              <ol className={css.realPieces}>
                {seen?.ids.map((id, i) => <li key={i}><b>{pieces[i]}</b><span>{id}</span></li>)}
              </ol>

              <h2 className={css.realStep}>3. Where the last piece looks</h2>
              <p className={css.note}>Each of the {model.blocks} blocks has {model.heads} heads, and every head shares its 100% out in its own way.</p>
              <div className={css.openAs}>
                <label>Block <select value={block} onChange={(e) => setBlock(Number(e.target.value))}>{Array.from({ length: model.blocks }, (_, b) => <option key={b} value={b}>{b + 1}</option>)}</select></label>
                <label>Head <select value={head} onChange={(e) => setHead(Number(e.target.value))}>{Array.from({ length: model.heads }, (_, h) => <option key={h} value={h}>{h + 1}</option>)}</select></label>
              </div>
              <ul className={css.realLooks}>
                {look.map((share, i) => (
                  <li key={i}>
                    <b>{pieces[i]}</b>
                    <span><i style={{ width: `${(share * 100).toFixed(1)}%` }} /></span>
                    <em>{(share * 100).toFixed(1)}%</em>
                  </li>
                ))}
              </ul>

              <h2 className={css.realStep}>4. The recipe it follows</h2>
              <p className={css.note}>“{model.recipe.name}”: the sums for one piece, in order, with the size of each grid. The engine reads this list; nothing about this model is written into its code.</p>
              <ol className={css.realRecipe}>
                {model.recipe.start.filter((s) => s.say).map((s, i) => <li key={`start ${i}`}><span>{s.say}</span></li>)}
                <li className={css.realBlock}>
                  <b>{model.blocks} blocks, each doing this</b>
                  <ol>
                    {model.recipe.block.filter((s) => s.say).map((s, i) => {
                      const grid = s.with ? model.shapes[`${s.with.replace('{b}', String(block))}.weight`] : undefined
                      return <li key={i}><span>{s.say}</span>{grid && <b>{(s.flip ? [...grid].reverse() : grid).map(count).join(' × ')}</b>}{s.with && <code>{s.with.replace('{b}', String(block))}</code>}</li>
                    })}
                  </ol>
                </li>
                {model.recipe.end.filter((s) => s.say).map((s, i) => <li key={`end ${i}`}><span>{s.say}</span></li>)}
                <li><span>score every piece against the list</span></li>
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
