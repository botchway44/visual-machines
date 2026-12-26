'use client'

// A model from the ready list, before it is here: what it is, how big, and the button that fetches it.

import { useEffect, useRef, useState } from 'react'
import { fetchModel, megabytes, ReadyModel } from '@/lib/ready'
import { openReal } from '@/lib/real-store'
import css from './lab.module.css'

export function ReadyScreen({ model, onBack }: { model: ReadyModel; onBack: () => void }) {
  const [arrived, setArrived] = useState<number | null>(null) // null: not fetching
  const [error, setError] = useState('')
  const going = useRef<AbortController | null>(null)
  useEffect(() => () => going.current?.abort(), [])

  const start = () => {
    const stop = new AbortController()
    going.current = stop
    setError('')
    setArrived(0)
    fetchModel(model, setArrived, stop.signal).then(openReal, (e) => {
      if (stop.signal.aborted) return
      setArrived(null)
      setError(e instanceof Error ? e.message : 'The model could not be fetched.')
    })
  }
  const cancel = () => { going.current?.abort(); setArrived(null) }

  return (
    <div className={`${css.root} ${css.screen}`} data-pg-screen="">
      <header className={css.walkHead}>
        <div className={css.headLeft}>
          <button type="button" className={css.back} aria-label="Back to our machines" title="Back to our machines" onClick={onBack}>
            <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
          </button>
        </div>
        <p className={css.realName}>{model.name}</p>
        <div />
      </header>
      <div className={css.walkStage}>
        <div className={css.part}>
          <h1>{model.name}</h1>
          <p className={css.say}>{model.line}</p>
          <p className={css.note}>
            Licence: {model.licence}. {megabytes(model.size)} to fetch.{model.untested ? ' Not yet tested here: it may not run.' : ''}
          </p>
          <p className={css.note}>
            Fetching it makes your browser contact huggingface.co, which sees your address as any website does. The files come from{' '}
            <a href={`https://huggingface.co/${model.repo}/tree/${model.revision}`} target="_blank" rel="noreferrer">{model.repo}</a>; the text you type stays on your computer.
          </p>
          <div className={css.openAs} style={{ justifyContent: 'center' }}>
            {arrived === null
              ? <button type="button" onClick={start}>Fetch {megabytes(model.size)} from huggingface.co</button>
              : <button type="button" onClick={cancel}>Cancel</button>}
          </div>
          {arrived !== null && (
            <p className={css.note} role="status">
              <progress max={model.size} value={arrived} aria-label="Fetched" /> {megabytes(arrived)} of {megabytes(model.size)}
            </p>
          )}
          {error && <p className={css.say} role="alert">{error}</p>}
        </div>
      </div>
    </div>
  )
}
