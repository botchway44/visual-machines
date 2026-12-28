// The picture of how a machine is built, as data. It is read off the machine itself (its sizes and which
// parts it has), in the order the recipes run them, so the picture cannot drift from the sums.

import type { Model, TokenModel } from './types'
import { unitOf, unitValues } from './vocab'
import { wording } from './wording'
import defaults from './wording/diagram.json'

export type Kind = 'plain' | 'cards' | 'look' | 'think'
export type Box = { kind: Kind; title: string; note?: string }

export type Piece =
  | { type: 'box'; box: Box }
  /** boxes side by side, each fed by the same list */
  | { type: 'row'; boxes: Box[] }
  /** the list that came in goes past these pieces and is added to what they made */
  | { type: 'skip'; inside: Piece[]; add: Box }
  | { type: 'block'; title: string; times?: string; note?: string; inside: Piece[] }

export type Diagram = {
  title: string
  read: string
  /** the colours this picture uses, and what each one means */
  kinds: { kind: Kind; name: string }[]
  pieces: Piece[]
  total: string
}

const box = (kind: Kind, title: string, note?: string): Piece => ({ type: 'box', box: { kind, title, note } })
const count = (n: number) => n.toLocaleString('en-US')

export function diagram(model: Model | TokenModel): Diagram {
  return 'kind' in model ? tokenDiagram(model) : cardDiagram(model)
}

function cardDiagram(model: Model): Diagram {
  const letters = model.alphabet.length
  const size = model.clue[0].length
  const width = model.pooling === 'join' ? size * model.context : size
  const say = wording(defaults, model.wording, {
    context: model.context, count: letters, size, width, word: unitOf(model).one, ...unitValues(model),
    card: model.answer ? 'clue card' : 'card', numberWord: size === 1 ? 'number' : 'numbers',
  })
  const total = letters * size + (model.answer ? letters * width : 0)
  return {
    title: say('diagram.title'),
    read: say('diagram.read'),
    kinds: [{ kind: 'cards', name: say('diagram.kind.cards') }],
    total: say('diagram.total', { total: count(total) }),
    pieces: [
      box('plain', say('diagram.in.title'), say('diagram.in.note')),
      box('cards', say('diagram.card.title'), say('diagram.card.note')),
      box('plain', say(`diagram.${model.pooling}.title`), say(`diagram.${model.pooling}.note`, { numberWord: width === 1 ? 'number' : 'numbers' })),
      box('cards', say('diagram.score.title'), say(`diagram.score.note.${model.answer ? 'two' : 'one'}`)),
      box('plain', say('diagram.share.title'), say('diagram.share.note')),
      box('plain', say('diagram.guess.title'), say('diagram.guess.note')),
    ],
  }
}

function tokenDiagram(model: TokenModel): Diagram {
  const size = model.cards[0].length
  const small = size / model.heads
  const say = wording(defaults, model.wording, {
    word: model.unit, unit: model.unit, units: `${model.unit}s`, window: model.window, count: model.tokens.length, size, small, heads: model.heads, blocks: model.blocks.length,
  })

  const inside = (block: TokenModel['blocks'][number]): Piece[] => {
    const rescale = block.norms ? [box('plain', say('diagram.rescale.title'), say('diagram.rescale.note'))] : []
    // when the machine adds, the list goes past the part and joins what the part made
    const joined = (pieces: Piece[]): Piece[] => (block.add
      ? [{ type: 'skip', inside: pieces, add: { kind: 'plain', title: say('diagram.add.title'), note: say('diagram.add.note') } }]
      : pieces)
    const grid = say('diagram.grid', { rows: size, cols: size })
    const look: Piece[] = [
      ...rescale,
      { type: 'row', boxes: (['ask', 'label', 'content'] as const).map((what): Box => ({ kind: 'look', title: say(`diagram.${what}.title`), note: `${say(`diagram.${what}.note`)}\n${grid}` })) },
      box('look', say('diagram.look.title'), [
        say(`diagram.look.note${model.divide ? '.divide' : ''}`),
        say(`diagram.look.${!model.everyAsks ? 'last' : model.mask ? 'every.mask' : 'every.all'}`),
        model.heads > 1 ? say('diagram.look.heads') : '',
      ].filter(Boolean).join('\n')),
    ]
    const pieces = joined(look)
    if (!block.add) pieces.push(box('plain', say('diagram.replace.title'), say('diagram.replace.note')))
    if (block.think) {
      const hidden = block.think[0][0].length
      pieces.push(...joined([
        ...rescale,
        box('think', say('diagram.think.title'), say('diagram.think.note', { hidden })),
        box('think', say('diagram.bend.title')),
        box('think', say('diagram.think-back.title'), say('diagram.think-back.note', { hidden })),
      ]))
    }
    return pieces
  }

  // blocks of the same shape are drawn once, with how many there are
  const shape = (b: TokenModel['blocks'][number]) => JSON.stringify([b.add, !!b.norms, b.think?.[0][0].length ?? 0])
  const same = model.blocks.every((b) => shape(b) === shape(model.blocks[0]))
  const many = model.blocks.length > 1
  const blocks: Piece[] = same
    ? [{ type: 'block', title: say('diagram.block.title'), times: many ? say('diagram.block.times') : undefined, note: [many ? say('diagram.block.note.times') : '', say('diagram.block.note')].filter(Boolean).join(' '), inside: inside(model.blocks[0]) }]
    : model.blocks.map((b, i): Piece => ({ type: 'block', title: say('diagram.block.title.numbered', { block: i + 1 }), note: say('diagram.block.note'), inside: inside(b) }))

  const cells = (grid: number[][]) => grid.length * grid[0].length
  let total = cells(model.cards) + cells(model.answers) + (model.places ? cells(model.places) : 0) + (model.lastNorm ? 2 * size : 0)
  for (const b of model.blocks) {
    total += cells(b.ask) + cells(b.label) + cells(b.content)
    if (b.norms) total += 4 * size
    if (b.think) total += cells(b.think[0]) + cells(b.think[1])
  }

  return {
    title: say('diagram.title'),
    read: say('diagram.read'),
    kinds: (['cards', 'look', ...(model.blocks.some((b) => b.think) ? ['think' as const] : [])] as const).map((kind) => ({ kind, name: say(`diagram.kind.${kind}`) })),
    total: say('diagram.total', { total: count(total) }),
    pieces: [
      box('plain', say('diagram.in.title.tokens'), say('diagram.in.note')),
      box('cards', say('diagram.word-card.title'), say(model.places ? 'diagram.word-card.note' : 'diagram.no-places.note')),
      ...(model.places ? [box('cards', say('diagram.place-card.title'), say('diagram.place-card.note'))] : []),
      ...blocks,
      ...(model.lastNorm ? [box('plain', say('diagram.rescale.title'), say('diagram.rescale.note'))] : []),
      box('cards', say('diagram.score.title.tokens'), say('diagram.score.note.tokens')),
      box('plain', say('diagram.share.title'), say('diagram.share.note')),
      box('plain', say('diagram.guess.title'), say('diagram.guess.note')),
    ],
  }
}
