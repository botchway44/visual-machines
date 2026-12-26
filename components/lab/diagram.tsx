// The picture of a machine's architecture, top to bottom. What is in it comes from lib/diagram.ts, which reads
// the machine. No hooks, so the docs page can draw it while the site is built.

import { diagram, Box, Piece } from '@/lib/diagram'
import type { Model, TokenModel } from '@/lib/types'
import css from './diagram.module.css'

const Arrow = () => <span className={css.arrow} aria-hidden="true" />

function Part({ box }: { box: Box }) {
  return (
    <div className={`${css.box} ${css[box.kind]}`}>
      <b>{box.title}</b>
      {box.note?.split('\n').map((line) => <span key={line}>{line}</span>)}
    </div>
  )
}

function Stack({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((piece, i) => (
        <div key={i} className={css.step}>
          {i > 0 && <Arrow />}
          <One piece={piece} />
        </div>
      ))}
    </>
  )
}

function One({ piece }: { piece: Piece }) {
  switch (piece.type) {
    case 'box':
      return <Part box={piece.box} />
    case 'row':
      return <div className={css.row}>{piece.boxes.map((box) => <Part key={box.title} box={box} />)}</div>
    case 'skip':
      return (
        <div className={css.skip}>
          <span className={css.stem} aria-hidden="true" />
          <Stack pieces={piece.inside} />
          <Arrow />
          <div className={css.add}>
            <b><i aria-hidden="true">+</i> {piece.add.title}</b>
            {piece.add.note && <span>{piece.add.note}</span>}
          </div>
        </div>
      )
    case 'block':
      return (
        <div className={css.block}>
          <p className={css.blockHead}><b>{piece.title}</b>{piece.times && <em>{piece.times}</em>}</p>
          {piece.note && <p className={css.blockNote}>{piece.note}</p>}
          <Stack pieces={piece.inside} />
        </div>
      )
  }
}

export function ArchitectureDiagram({ model }: { model: Model | TokenModel }) {
  const picture = diagram(model)
  return (
    <figure className={css.diagram} aria-label={`${model.name}: ${picture.title}`}>
      <p className={css.read}>{picture.read}</p>
      <ul className={css.kinds}>
        {picture.kinds.map(({ kind, name }) => <li key={kind}><i className={css[kind]} aria-hidden="true" />{name}</li>)}
      </ul>
      <Stack pieces={picture.pieces} />
      <figcaption>{picture.total}</figcaption>
    </figure>
  )
}
