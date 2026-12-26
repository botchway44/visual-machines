// Models that are ready to try. The list is public/models.json; none of their files are kept here: the
// reader's browser fetches them from Hugging Face, at the exact version the list names.

import type { RealFiles } from './real-store'

type Remote = { url: string; size: number }
export type ReadyModel = {
  name: string
  line: string
  licence: string
  /** nobody has yet checked that it runs here */
  untested?: boolean
  /** bytes to fetch, all files together */
  size: number
  repo: string
  revision: string
  files: { weights: Remote; words: Remote; config: Remote }
}

export const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`

export const readyModels = async (): Promise<ReadyModel[]> => {
  const got = await fetch('/models.json')
  if (!got.ok) throw new Error('The list of models could not be fetched.')
  return got.json()
}

/** Show the page that offers to fetch a model. */
export const openReady = (model: ReadyModel) => window.dispatchEvent(new CustomEvent('pg-ready', { detail: model }))

/** Fetches a model's files one after another, telling `progress` how many bytes have arrived in all. */
export async function fetchModel(model: ReadyModel, progress: (bytes: number) => void, signal?: AbortSignal, get: typeof fetch = fetch): Promise<RealFiles> {
  let arrived = 0
  const file = async ({ url, size }: Remote) => {
    const name = url.slice(url.lastIndexOf('/') + 1)
    const got = await get(url, { signal, referrerPolicy: 'no-referrer' }).catch((e) => {
      throw signal?.aborted ? e : new Error(`Hugging Face could not be reached for ${name}. Check your connection.`)
    })
    if (!got.ok || !got.body) throw new Error(`Hugging Face did not give ${name} (error ${got.status}).`)
    const parts: BlobPart[] = []
    let length = 0
    const stream = got.body.getReader()
    for (;;) {
      const { done, value } = await stream.read()
      if (done) break
      parts.push(value as BlobPart)
      length += value.length
      progress((arrived += value.length))
    }
    if (length !== size) throw new Error(`${name} came as ${length} bytes and should be ${size}. Try again.`)
    return new File(parts, name)
  }
  const { weights, words, config } = model.files
  return { name: model.name, config: await file(config), words: await file(words), weights: await file(weights) }
}
