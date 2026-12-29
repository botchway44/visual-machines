'use client'

// The Python for one step, as a box the reader can change and run. It is the code box of the articles: it reads
// like any other until "Edit this code" is pressed, and only then is the editor fetched.

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { Ran, runPython } from '@/lib/run-python'
import css from './python.module.css'

const CodeEditor = dynamic(() => import('./code-editor'), { ssr: false, loading: () => <p className={css.note}>Loading the editor…</p> })

/** key it by the code: other numbers on the screen make another box */
export function PythonBox({ code }: { code: string }) {
  const [text, setText] = useState(code)
  const [editing, setEditing] = useState(false)
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState('')
  const [ran, setRan] = useState<Ran | null>(null)
  const [copied, setCopied] = useState(false)
  /** ends the run that is going, if one is */
  const stop = useRef<(() => void) | null>(null)
  // a box that leaves the screen takes its run with it, so it cannot hold up the next one
  useEffect(() => () => stop.current?.(), [])
  const changed = text !== code

  const change = (next: string) => {
    setText(next)
    setRan((r) => (r?.line ? { ...r, line: undefined } : r))
  }
  const run = async () => {
    if (stop.current) return
    setRunning(true)
    setRan(null)
    setStatus('Starting…')
    const job = runPython(text.replace(/\n*$/, '\n'), setStatus)
    stop.current = job.stop
    setRan(await job.done)
    stop.current = null
    setRunning(false)
  }
  const copy = () => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {})

  return (
    // the arrow keys and the clicks in here are the reader's, not the walk-through's
    <details className={css.box} data-scroll="">
      <summary>The Python for this step</summary>
      <div className={css.bar}>
        <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done editing' : 'Edit this code'}</button>
        {(editing || changed) && <button type="button" disabled={!changed} onClick={() => change(code)}>Reset</button>}
        <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        {changed && <span className={css.note}>You changed this code. Run uses your version.</span>}
      </div>
      {editing ? (
        <>
          <CodeEditor value={text} label="The Python for this step, editable" errorLine={ran?.line ?? null} onChange={change} onRun={run} />
          <p className={css.note}>Type <code>machine.</code> to see the calls. Point at a call to read what it does. Ctrl or ⌘ + Enter runs. Esc, then Tab, leaves the editor.</p>
        </>
      ) : (
        <pre tabIndex={0}><code>{text}</code></pre>
      )}
      <div className={css.bar}>
        <button type="button" className={css.run} disabled={running} onClick={run}>{running ? 'Running…' : ran ? 'Run again' : 'Run this code'}</button>
        {running && <button type="button" onClick={() => stop.current?.()}>Stop</button>}
        <span className={css.note} role="status">{running ? status : ran ? '' : 'Runs in your browser. Your code is not sent anywhere.'}</span>
      </div>
      {ran && <pre className={`${css.out} ${ran.ok ? '' : css.failed}`} tabIndex={0} aria-label="Output" aria-live="polite">{ran.out || '(no output)'}</pre>}
    </details>
  )
}
