// One loaded model and what it has read so far. No page and no worker in here, so it can be tested.

import type { ModelInfo, Reading } from './model-messages'
import type { Real } from './model-files'
import { checkScores, reader, topGuesses } from './recipe'

export function session(model: Real) {
  const machine = reader(model)
  let read: number[] = []
  let last: ReturnType<typeof machine.read> | null = null

  const info: ModelInfo = {
    recipe: model.recipe,
    blocks: model.blocks,
    heads: model.heads,
    size: model.size,
    vocab: model.vocab,
    weights: model.weights,
    shapes: Object.fromEntries(Array.from(model.tensors, ([name, t]) => [name, t.shape])),
  }

  /** Reads `text`, going back only as far as it differs from the last one. `pause` is awaited between pieces. */
  async function take(text: string, pause: () => Promise<boolean> | boolean = () => true, extra: number[] = []): Promise<Reading | null | undefined> {
    // `extra` are pieces the model wrote itself: half a letter cannot be written down as text and cut again
    const all = model.encode(text).concat(extra)
    const ids = all.slice(-model.window)
    if (!ids.length) return null
    let same = 0
    while (same < read.length && same < ids.length && read[same] === ids[same]) same++
    // the newest piece is read again when nothing changed, to get its scores back
    if (same === ids.length && (same < read.length || !last)) same--
    if (same < ids.length) {
      machine.rewind(same)
      last = null
      read = ids.slice(0, same)
      while (read.length < ids.length) {
        if (!(await pause())) return undefined // newer text has arrived
        last = machine.read(ids[read.length])
        checkScores(last.scores)
        read.push(ids[read.length])
      }
    }
    return {
      text,
      extra,
      written: model.decode(extra).replace(/\uFFFD+$/, ''),
      ids,
      pieces: ids.map((id) => model.decode([id]) || (model.name?.(id) ?? '')),
      guesses: topGuesses(last!.scores, 8).map((g) => ({ ...g, piece: model.decode([g.id]) })),
      looks: last!.looks,
      full: all.length >= model.window,
    }
  }

  return { info, take }
}
