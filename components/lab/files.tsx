'use client'

import { ChangeEvent, useState } from 'react'
import { engine } from '@/lib/engine'
import { useLibrary } from './library-context'
import { validateTokens } from '@/lib/tokens'
import type { Model, TokenModel } from '@/lib/types'
import css from './lab.module.css'

export type AnyModel = Model | TokenModel

/** files the reader has handed over since the page opened, newest last */
export const uploads: AnyModel[] = []

/** Read a weights file. Gives the machine, which is then listed with the uploads, or says what is wrong with it. */
export function readWeights(source: string, attention: boolean, taken: string[]): AnyModel | string {
  let json: unknown
  try {
    json = JSON.parse(source)
  } catch {
    return 'That is not JSON. Check for a missing bracket or comma.'
  }
  // attention and transformer files say what they are
  const tokens = !!json && typeof json === 'object' && 'kind' in json
  if (tokens && !attention) return 'This kind of file is not available yet.'
  const problem = tokens ? validateTokens(json) : engine.validate(json)
  if (problem) return problem
  // a changed copy of a lesson's machine is the reader's own, so it gets its own name
  const given = json as AnyModel
  const mine = taken.includes(given.id) ? { ...given, id: `${given.id}-yours` } : given
  const had = uploads.findIndex((m) => m.id === mine.id)
  if (had >= 0) uploads.splice(had, 1)
  uploads.push(mine)
  return mine
}

export function Files({ model, onLoad, open }: { model: AnyModel; onLoad: (m: AnyModel) => void; open?: boolean }) {
  const { lessons, tokens } = useLibrary()
  const attention = tokens.length > 0
  const taken = lessons.flatMap((l) => l.machines.map((m) => m.id))
  const [over, setOver] = useState(false)
  // A message belongs to the machine that was on screen (or was just loaded) when it was written.
  const [said, setSaid] = useState({ text: '', about: '' })
  const setMessage = (text: string, about = model.id) => setSaid({ text, about })
  const message = said.about === model.id ? said.text : ''

  const load = (source: string) => {
    const got = readWeights(source, attention, taken)
    if (typeof got === 'string') return setMessage(got)
    onLoad(got)
    setMessage(`Loaded “${got.name}”.`, got.id)
  }

  const read = (f?: File) => {
    if (f) f.text().then(load, () => setMessage('Could not read that file.'))
  }
  const file = (e: ChangeEvent<HTMLInputElement>) => {
    read(e.target.files?.[0])
    e.target.value = ''
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(model)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${model.id.replace(/[^\w-]+/g, '-') || 'weights'}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }


  return (
    <details className={css.files} open={open}>
      <summary>Upload or download weights</summary>
      <button type="button" className={css.btn} onClick={download}>Download these weights</button>
      <label
        className={css.drop}
        data-over={over}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files?.[0]) }}
      >
        <b>Upload a weights file</b>
        <span>Drop one of our .json files here, or press to choose one. It stays in your browser. For a downloaded model such as GPT-2, use the machine list at the top.</span>
        <input className={css.srOnly} type="file" accept=".json,application/json" onChange={file} />
      </label>
      <p className={css.note} role="status">{message}</p>
    </details>
  )
}
