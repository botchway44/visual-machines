// The model lives here, away from the page.

import type { Answer, Ask } from './model-messages'
import { readReal } from './model-files'
import { session } from './session'

let loaded: ReturnType<typeof session> | null = null
let newest = 0
let queue: Promise<unknown> = Promise.resolve()

const say = (answer: Answer) => self.postMessage(answer)
const fail = (e: unknown) => say({ type: 'error', message: e instanceof Error ? e.message : 'Those files could not be read.' })

async function load(ask: Extract<Ask, { type: 'load' }>) {
  const { weights, words, config, recipe } = ask.files
  const [w, t, c, r] = await Promise.all([weights.arrayBuffer(), words.text(), config.text(), recipe?.text()])
  loaded = session(readReal(w, t, c, r))
  say({ type: 'ready', info: loaded.info })
}

async function read(text: string, extra: number[], turn: number) {
  // between pieces, let a newer message in; if one came, leave this text unfinished
  const pause = () => new Promise<boolean>((go) => setTimeout(() => go(turn === newest), 0))
  const reading = await loaded?.take(text, pause, extra)
  if (reading !== undefined && turn === newest) say({ type: 'reading', reading })
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  const turn = data.type === 'read' ? ++newest : newest
  queue = queue.then(() => (data.type === 'load' ? load(data) : read(data.text, data.extra, turn))).catch(fail)
}
