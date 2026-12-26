'use client'

// One round of training an attention or transformer machine, step by step. One piece of practice is followed
// all the way forward and all the way back; the others are done the same way.

import { forwardTokens } from '@/lib/tokens'
import { Calc, fmt, TokenShow } from '@/lib/train-show'
import { num, percent, show as mark, spoken } from '@/lib/util'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/tokens.json'
import { finalGroups, Multiply, sweepMs } from './multiply'
import { ScoreFan } from './score-fan'
import { Numbers, Row, Shares } from './parts'
import { CalcView, Choose, Each, Kind, Kinds, kindsWait, places, Small, TURN } from './train-bits'
import type { Part } from './walk'
import css from './lab.module.css'

export type TokenPicks = {
  /** which piece of practice is followed */
  e: number
  setE: (e: number) => void
  /** which place in it does the guessing */
  i: number | null
  setI: (i: number) => void
  /** which number is followed to its change */
  weight: { key: string; row: number; col: number }
  setWeight: (w: { key: string; row: number; col: number }) => void
}

type Props = { show: TokenShow; picks: TokenPicks; open: (calc: Calc) => void; writes: (model: TokenShow['before']) => string }

/** the chosen piece and place, kept inside what this round has */
export function chosen(show: TokenShow, picks: { e: number; i: number | null }) {
  const e = Math.min(picks.e, show.examples.length - 1)
  const targets = show.examples[e].targets
  const asking = targets.map((y, i) => [y, i]).filter(([y]) => y >= 0).map(([, i]) => i)
  const i = picks.i !== null && asking.includes(picks.i) ? picks.i : asking[asking.length - 1]
  return { e, i, asking }
}

export function TokenWeightChoice({ show, picks }: { show: TokenShow; picks: TokenPicks }) {
  const { key, row, col } = picks.weight
  const table = show.tables.find((t) => t.key === key) ?? show.tables[0]
  const rows = table.rows(show.before)
  return (
    <div className={css.weightChoice}>
      <div className={css.choose}>
        <span>table</span>
        <select className={css.speed} aria-label="Which table of weights" value={table.key} onChange={(ev) => picks.setWeight({ key: ev.target.value, row: 0, col: 0 })}>
          {show.tables.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </div>
      <Choose label="row" items={rows.map((_, r) => mark(table.rowName(r).replace(/^'(.*)'$/, '$1')))} value={Math.min(row, rows.length - 1)} onChange={(r) => picks.setWeight({ key: table.key, row: r, col })} />
      <Choose label="number" items={places(rows[0].length)} value={Math.min(col, rows[0].length - 1)} onChange={(d) => picks.setWeight({ key: table.key, row, col: d })} />
    </div>
  )
}

export function weightOf(show: TokenShow, w: TokenPicks['weight']) {
  const table = show.tables.find((t) => t.key === w.key) ?? show.tables[0]
  const rows = table.rows(show.before)
  return { table, key: table.key, row: Math.min(w.row, rows.length - 1), col: Math.min(w.col, rows[0].length - 1) }
}

/** the shares at one place, before and after */
export function TokenBeforeAfter({ show, e, i }: { show: TokenShow; e: number; i: number }) {
  const ids = show.examples[e].ids
  const y = show.examples[e].targets[i]
  const before = show.sharesAt(e, i)
  const after = show.sharesOf(show.after.answers.map((card) => forwardTokens(show.after, ids).last[i].reduce((s, v, d) => s + v * card[d], 0)))
  const shown = [y]
  for (const j of before.map((_, j) => j).sort((a, b) => before[b] - before[a])) if (shown.length < 5 && !shown.includes(j)) shown.push(j)
  return (
    <>
      <Small
        label="Shares before and after this round"
        head={[show.before.unit, 'before', 'after']}
        rows={shown.map((j) => ({ name: mark(show.before.tokens[j]), strong: j === y, cells: [percent(before[j]), percent(after[j])] }))}
      />
      <p className={css.lossLine}>
        Loss at this place: <b>{num(show.lossValue(e, i), 4)}</b> before, <b>{num(-Math.log(after[y]), 4)}</b> after.{-Math.log(after[y]) > show.lossValue(e, i) && ' One change moves the numbers for every guess at once, so a single guess can get worse.'}
      </p>
    </>
  )
}

export function tokenTrainParts({ show, picks, open, writes }: Props): Part[] {
  const model = show.before
  const { e, i, asking } = chosen(show, picks)
  const piece = show.examples[e]
  const ids = piece.ids
  const f = show.forward(e)
  const D = model.cards[0].length
  const names = ids.map((id) => mark(model.tokens[id]))
  const tokenNames = model.tokens.map(mark)
  const all = ids.map((_, p) => p)
  const y = piece.targets[i]
  const unit = model.unit
  const blame = show.pieces[e]
  const many = model.blocks.length > 1
  const { small } = show

  const rows = (lists: number[][], what: string, who: number[], calc?: (p: number, d: number) => Calc): Row[] =>
    who.map((p) => ({
      name: <>{names[p]}<small>place {p + 1}</small></>,
      said: `${what} of ${spoken(model.tokens[ids[p]])}`,
      values: lists[p],
      strong: p === i && who.length > 1,
      open: calc && ((d: number) => open(calc(p, d))),
    }))
  const one = (lists: number[][], what: string, calc?: (p: number, d: number) => Calc) => rows(lists, what, [i], calc)

  /** the three sums of a rescale */
  const rescaleKinds = (kind: 'look' | 'think' | 'last', b: number): Kind[] => [
    { name: 'average', n: 1, calc: () => show.averageOf(e, kind, b, i) },
    { name: 'spread', n: 1, calc: () => show.spreadOf(e, kind, b, i) },
    { name: 'rescaled', n: D, calc: (d) => show.rescaled(e, kind, b, i, d) },
  ]
  /** and the way back through it */
  const backKinds = (kind: 'look' | 'think' | 'last', b: number): Kind[] => [
    { name: 'average 1', n: 1, calc: () => show.backAverage(e, kind, b, i, 1) },
    { name: 'average 2', n: 1, calc: () => show.backAverage(e, kind, b, i, 2) },
    { name: 'back through the rescale', n: D, calc: (d) => show.rescaleBlame(e, kind, b, i, d) },
  ]

  const parts: Part[] = [
    {
      key: 'piece',
      title: 'One piece of practice',
      say: `A round reads ${show.examples.length} ${show.examples.length === 1 ? 'piece' : 'pieces'} and makes ${show.total} guesses. ${show.examples.length === 1 ? 'We follow one guess.' : 'We follow one piece; every other is done the same way.'}`,
      body: (
        <>
          <div className={css.choose}>
            <span>piece</span>
            <select className={css.speed} aria-label="Which piece of practice" value={e} onChange={(ev) => picks.setE(Number(ev.target.value))}>
              {show.examples.map((x, k) => <option key={k} value={k}>{k + 1}. {x.ids.map((id) => mark(model.tokens[id])).join(unit === 'word' ? ' ' : '').slice(0, 48)}</option>)}
            </select>
          </div>
          <div className={`${css.tiles} ${css.tilesSmall}`}>
            {names.map((name, p) => (
              <button key={p} type="button" className={`${css.tile} ${p === i ? css.tileRight : ''}`} style={{ ['--i' as string]: p }} disabled={!asking.includes(p)} aria-pressed={p === i} onClick={() => picks.setI(p)}>
                <b>{name}</b>
                <span>place {p + 1}</span>
              </button>
            ))}
          </div>
          <p className={css.note}>
            We follow the guess made at place {i + 1}. What really came next: “<b>{mark(model.tokens[y])}</b>”.{asking.length > 1 && ' Tap another place to follow its guess.'}
          </p>
        </>
      ),
    },
    {
      key: 'cards',
      title: model.places ? 'Card plus place card' : 'Look up the cards',
      wait: Math.min(3, D) * TURN,
      say: model.places ? `Each ${unit} brings its card, and the card of its place is added to it, number by number.` : `Each ${unit} brings its card.`,
      body: (
        <>
          <Each items={places(D)} tour={3}>{(d) => <CalcView calc={show.input(e, i, d)} />}</Each>
          <Numbers rows={rows(f.inputs, 'list', all, (p, d) => show.input(e, p, d))} />
        </>
      ),
    },
  ]

  model.blocks.forEach((block, b) => {
    const t = f.blocks[b]
    const of = many ? `, block ${b + 1}` : ''
    const askKinds: Kind[] = [
      ...(block.norms ? rescaleKinds('look', b) : []),
      ...(['ask', 'label', 'content'] as const).map((what) => ({ name: what, n: D, calc: (d: number) => show.made(e, what, b, i, d) })),
    ]
    parts.push({
      key: `b${b}-asks`,
      wait: kindsWait(askKinds),
      title: `Ask, label, content${of}`,
      say: `${block.norms ? 'First every list is rescaled, so that its numbers stay a normal size. Then it' : 'Every list'} is multiplied by three grids. That gives what it asks for, the label it wears, and what it hands over.`,
      body: (
        <>
          <Kinds kinds={askKinds} />
          {block.norms && (
            <Numbers title="The lists, rescaled" rows={rows(t.asked, 'rescaled list', all, (p, d) => show.rescaled(e, 'look', b, p, d))} />
          )}
          <Numbers title="Ask" rows={rows(t.ask, 'ask', all, (p, d) => show.made(e, 'ask', b, p, d))} />
          <Numbers title="Label" rows={rows(t.label, 'label', all, (p, d) => show.made(e, 'label', b, p, d))} />
          <Numbers title="Content" rows={rows(t.content, 'content', all, (p, d) => show.made(e, 'content', b, p, d))} />
        </>
      ),
    })
    const looked = show.seen(e, i)
    const lookKinds = (h: number): Kind[] => [
      { name: 'score', n: looked.length, of: 'looked at', items: looked.map((j) => names[j]), calc: (j) => show.lookScore(e, b, h, i, looked[j]) },
      { name: 'total', n: 1, calc: () => show.lookTotal(e, b, h, i) },
      { name: 'share', n: looked.length, of: 'looked at', items: looked.map((j) => names[j]), calc: (j) => show.lookShare(e, b, h, i, looked[j]) },
    ]
    parts.push({
      key: `b${b}-look`,
      wait: kindsWait(lookKinds(0)),
      title: `Who it looks at${of}`,
      say: `The ask of “${names[i]}” is multiplied with every label it may see. The scores become shares.`,
      body: (
        <Each key={`${e} ${i}`} label="head" items={places(model.heads)}>
          {(h) => (
            <>
              <Kinds kinds={lookKinds(h)} />
              <Small
                label="Look scores and shares"
                head={['looks at', 'score', 'share']}
                rows={looked.map((j) => ({
                  name: <>{names[j]}<small>place {j + 1}</small></>,
                  cells: [
                    <button key="s" type="button" className={css.num} onClick={() => open(show.lookScore(e, b, h, i, j))}>{fmt(show.lookScore(e, b, h, i, j).result)}</button>,
                    <button key="p" type="button" className={css.num} onClick={() => open(show.lookShare(e, b, h, i, j))}>{percent(t.looks[h][i][j])}</button>,
                  ],
                }))}
              />
            </>
          )}
        </Each>
      ),
    })
    const mixKinds: Kind[] = [
      { name: 'what it got', n: D, calc: (d) => show.mix(e, b, i, d) },
      ...(block.add ? [{ name: 'added to what came in', n: D, calc: (d: number) => show.middle(e, b, i, d) }] : []),
    ]
    parts.push({
      key: `b${b}-mix`,
      wait: kindsWait(mixKinds),
      title: `Take the content${of}`,
      say: `Each content is multiplied by its share and they are added.${block.add ? ' Then the list that came in is added back.' : ''}`,
      body: (
        <>
          <Kinds kinds={mixKinds} />
          <Numbers rows={[
            ...looked.map((j) => ({ name: <>{names[j]}<small>{model.heads === 1 ? `share ${Math.round(t.looks[0][i][j] * 100)}%` : `place ${j + 1}`}</small></>, said: 'content', values: t.content[j] })),
            ...one(t.looked, 'mix', (p, d) => show.mix(e, b, p, d)).map((r) => ({ ...r, name: <>got<small>added up</small></>, strong: true })),
          ]} />
        </>
      ),
    })
    if (block.think && t.thinker && t.hidden && t.thought) {
      const H = block.think[0][0].length
      const thinkKinds: Kind[] = [
        ...(block.norms ? rescaleKinds('think', b) : []),
        { name: 'middle numbers', n: H, calc: (k) => show.hidden(e, b, i, k) },
        { name: 'thought', n: D, calc: (d) => show.thought(e, b, i, d) },
        ...(block.add ? [{ name: 'added back', n: D, calc: (d: number) => show.out(e, b, i, d) }] : []),
      ]
      parts.push({
        key: `b${b}-think`,
        wait: kindsWait(thinkKinds),
        title: `Think${of}`,
        say: `The list is ${block.norms ? 'rescaled, then ' : ''}made ${H} numbers long by a grid, everything below 0 becomes 0, and a second grid makes it ${D} long again.`,
        body: (
          <>
            <Kinds kinds={thinkKinds} />
            {block.norms && (
              <Numbers title="The list, rescaled" rows={one(t.thinker, 'rescaled list', (p, d) => show.rescaled(e, 'think', b, p, d))} />
            )}
            <Numbers title="Middle numbers" rows={one(t.hidden, 'middle numbers', (p, d) => show.hidden(e, b, p, d))} />
            <Numbers title="Below 0 becomes 0" rows={one(t.hidden.map((v) => v.map((x) => Math.max(0, x))), 'middle numbers')} />
            <Numbers title="The thought" rows={one(t.thought, 'thought', (p, d) => show.thought(e, b, p, d))} />
          </>
        ),
      })
    }
  })

  const scores = show.scoresAt(e, i)
  const shares = show.sharesAt(e, i)
  const guess = shares.indexOf(Math.max(...shares))
  const last = f.last[i]
  const say = wording(defaults, model.wording, { word: unit })
  if (model.lastNorm)
    parts.push({
      key: 'rescale',
      title: 'Rescale one last time',
      say: 'Take away the average of the list, divide by its spread, then times a learned scale, plus a learned shift.',
      wait: kindsWait(rescaleKinds('last', 0)),
      body: (
        <>
          <Kinds kinds={rescaleKinds('last', 0)} />
          <Numbers title="The final list" rows={one(f.last, 'final list', (p, d) => show.rescaled(e, 'last', 0, p, d))} />
        </>
      ),
    })
  const finalKinds: Kind[] = [
    { name: `answer card of ${tokenNames[y]}`, n: D, calc: (d) => show.answerPart(e, i, y, d) },
    { name: 'final list', n: D, calc: (d) => show.finalBlame(e, i, d) },
    ...(model.lastNorm ? backKinds('last', 0) : []),
  ]
  parts.push(
    {
      key: 'scores',
      title: 'Multiply and add: the scores',
      say: `The final list of “${names[i]}” stays the same, and each ${unit} brings its own answer card. Multiply number by number, then add: that is the ${unit}’s score. The biggest score is the guess.`,
      wait: sweepMs(D, model.tokens.length, 600),
      paced: true,
      brief: 9000,
      body: (
          <Multiply
            key={`${e} ${i}`}
            tokens={model.tokens}
            groups={finalGroups(D)}
            pool={last}
            cards={model.answers}
            scores={scores}
            shares={shares}
            guess={guess}
            unit={unit}
            poolName="Final list number"
            first={y}
            pace={600}
            diagram={(j, seen) => <ScoreFan tokens={model.tokens} values={last} cards={model.answers} scores={scores} shares={shares} say={say} leftTitle="final list" rightTitle={say('walk.scores.wires.right')} chosen={j} answerCard seen={seen} />}
          />
      ),
    },
    {
      key: 'shares',
      title: 'Scores become shares',
      say: 'Take e to every score and divide by the total.',
      wait: 3 * TURN,
      body: (
        <>
          <Each key={`${e} ${i}`} label={unit} items={tokenNames} start={y} tour={3}>{(j) => <CalcView calc={show.share(e, i, j)} />}</Each>
          <Shares tokens={model.tokens} scores={scores} shares={shares} guess={guess} answer={y} openPower={(j) => open(show.share(e, i, j))} openShare={(j) => open(show.share(e, i, j))} openTotal={() => open(show.shareTotal(e, i))} />
        </>
      ),
    },
    {
      key: 'loss',
      title: 'How wrong is it?',
      say: `The smaller the share of the ${unit} that really came next, the bigger the loss.`,
      body: (
        <>
          <CalcView calc={show.pieceLoss(e, i)} />
          <p className={css.lossLine}>Over all {show.total} guesses of this round, the average loss is <b>{num(show.loss, 4)}</b>.</p>
        </>
      ),
    },
    {
      key: 'blame-letters',
      title: 'Blame for every score',
      wait: 3 * TURN,
      say: `Now back again. The blame of a score is its share, less 1 for the ${unit} that really came next.`,
      body: (
        <>
          <Each key={`${e} ${i}`} label={unit} items={tokenNames} start={y} tour={3}>{(j) => <CalcView calc={show.letterBlame(e, i, j)} />}</Each>
          <Small label="Blame of every score" head={[unit, 'share', '− should be', '= blame']} rows={model.tokens.map((t, j) => ({ name: mark(t), strong: j === y, cells: [fmt(shares[j]), j === y ? 1 : 0, fmt(blame.letters[i]![j])] }))} />
        </>
      ),
    },
    {
      key: 'blame-final',
      title: 'Blame for the answer cards and the final list',
      wait: kindsWait(finalKinds),
      say: 'A score was card times list. So each side gets the blame times the other side.',
      body: (
        <>
          <Kinds key={`k${e} ${i}`} kinds={finalKinds} />
          <Numbers title="Blame of the final list" rows={one(blame.final, 'blame of the final list', (p, d) => show.finalBlame(e, p, d))} />
          <Each key={`${e} ${i}`} label={`answer card of`} items={tokenNames} start={y}>
            {(j) => (
              <Numbers rows={[
                { name: <>{tokenNames[j]}<small>blame</small></>, said: 'blame on the answer card', values: last.map((v) => blame.letters[i]![j] * v), open: (d) => open(show.answerPart(e, i, j, d)) },
              ]} />
            )}
          </Each>
          {model.lastNorm && (
            <Numbers title="Passed back through the last rescale" rows={one(blame.top, 'blame', (p, d) => show.topBlame(e, p, d))} />
          )}
          {asking.length > 1 && <p className={css.note}>The other places that guess in this piece ({asking.length - 1} of them) send their blame back the same way, and it all comes together in the next steps.</p>}
        </>
      ),
    },
  )

  for (let b = model.blocks.length - 1; b >= 0; b--) {
    const block = model.blocks[b]
    const t = f.blocks[b]
    const back = blame.blocks[b]
    const of = many ? `, block ${b + 1}` : ''
    if (block.think && back.kept && back.thinker) {
      const H = block.think[0][0].length
      const kinds: Kind[] = [
        { name: 'middle numbers', n: H, calc: (k) => show.keptBlame(e, b, i, k) },
        { name: 'into think', n: D, calc: (d) => show.thinkerBlame(e, b, i, d) },
        ...(block.norms ? backKinds('think', b) : []),
        { name: 'after looking', n: D, calc: (d) => show.middleBlame(e, b, i, d) },
      ]
      parts.push({
        key: `b${b}-think-back`,
        wait: kindsWait(kinds),
        title: `Blame back through think${of}`,
        say: 'The blame goes back through the second grid, stops at the numbers that became 0, then goes back through the first grid.',
        body: (
          <>
            <Kinds kinds={kinds} />
            <Numbers title="Blame of the block’s result" rows={one(back.out, 'blame of the result')} />
            <Numbers title="Blame of the middle numbers" rows={one(back.kept, 'middle blame', (p, d) => show.keptBlame(e, b, p, d))} />
            <Numbers title="Blame of what went into think" rows={one(back.thinker, 'blame', (p, d) => show.thinkerBlame(e, b, p, d))} />
            <Numbers title="Blame of the list after looking" rows={one(back.middle, 'blame', (p, d) => show.middleBlame(e, b, p, d))} />
          </>
        ),
      })
    }
    const looked = show.seen(e, i)
    const mixBack = (h: number): Kind[] => [
      { name: 'content', n: small, items: places(small).map((k) => h * small + k), calc: (d) => show.contentBlame(e, b, i, h * small + d) },
      { name: 'pull', n: looked.length, of: 'looked at', items: looked.map((j) => names[j]), calc: (j) => show.pullCalc(e, b, h, i, looked[j]) },
      { name: 'usual pull', n: 1, calc: () => show.usualPull(e, b, h, i) },
      { name: 'look score', n: looked.length, of: 'looked at', items: looked.map((j) => names[j]), calc: (j) => show.scoreBlame(e, b, h, i, looked[j]) },
    ]
    parts.push({
      key: `b${b}-mix-back`,
      wait: kindsWait(mixBack(0)),
      title: `Blame back to the content and the shares${of}`,
      say: 'What a place got was share times content. So the blame goes two ways: to the contents, and to the look scores that set the shares.',
      body: (
        <>
          <Each key={`${e} ${i}`} label="head" items={places(model.heads)}>
            {(h) => (
              <>
                <Kinds kinds={mixBack(h)} />
                <Small
                  label="Blame of the look scores"
                  head={[`${names[i]} looked at`, 'share', 'blame of the score']}
                  rows={looked.map((j) => ({ name: names[j], cells: [percent(t.looks[h][i][j]), <button key="b" type="button" className={css.num} onClick={() => open(show.scoreBlame(e, b, h, i, j))}>{fmt(back.score[h][i][j])}</button>] }))}
                />
              </>
            )}
          </Each>
          <Numbers title="Blame of each content, from every place that looked at it" rows={rows(back.content, 'content blame', all, (p, d) => show.contentBlame(e, b, p, d))} />
          {model.heads > 1 && <p className={css.note}>Each head has {small} numbers of the list, and its own shares.</p>}
        </>
      ),
    })
    const asksBack: Kind[] = [
      { name: 'ask', n: D, calc: (d) => show.askBlame(e, b, i, d) },
      { name: 'label', n: D, calc: (d) => show.labelBlame(e, b, i, d) },
      { name: 'looked-at list', n: D, calc: (d) => show.askedBlame(e, b, i, d) },
      ...(block.norms ? backKinds('look', b) : []),
      { name: 'into the block', n: D, calc: (d) => show.inBlame(e, b, i, d) },
    ]
    parts.push({
      key: `b${b}-asks-back`,
      wait: kindsWait(asksBack),
      title: `Blame back to ask, label and content grids${of}`,
      say: 'The look scores were ask times label. Their blame goes to both, and from all three lists back to the list they were made from.',
      body: (
        <>
          <Kinds kinds={asksBack} />
          <Numbers title="Blame of each ask" rows={rows(back.ask, 'ask blame', all, (p, d) => show.askBlame(e, b, p, d))} />
          <Numbers title="Blame of each label" rows={rows(back.label, 'label blame', all, (p, d) => show.labelBlame(e, b, p, d))} />
          <Numbers title="Blame of the list that was looked at" rows={rows(back.asked, 'blame', all, (p, d) => show.askedBlame(e, b, p, d))} />
          <Numbers title="Blame of what came into the block" rows={rows(back.in, 'blame', all, (p, d) => show.inBlame(e, b, p, d))} />
        </>
      ),
    })
  }

  const w = weightOf(show, picks.weight)
  parts.push(
    {
      key: 'blame-cards',
      title: 'Blame arrives at the cards',
      wait: 2 * TURN,
      say: `What is left of the blame lands on the ${unit} cards${model.places ? ' and, the same, on the place cards' : ''}.`,
      body: (
        <>
          <Each key={`${e} ${i}`} label="card of" items={names} start={i}>
            {(p) => <Each items={places(D)} tour={2}>{(d) => <CalcView calc={show.cardBlame(e, ids[p], d)} />}</Each>}
          </Each>
          <Numbers rows={rows(blame.cards, 'blame on the card', all, (p, d) => show.cardBlame(e, ids[p], d))} />
        </>
      ),
    },
    {
      key: 'average',
      title: 'Add up every piece',
      wait: 2 * TURN,
      say: 'Every piece puts its blame on the weights it used. For each weight, add the pieces and divide by the number of guesses. Choose any weight.',
      body: (
        <>
          <TokenWeightChoice show={show} picks={picks} />
          <CalcView calc={show.piecePart(e, w.key, w.row, w.col)} />
          <CalcView calc={show.averaged(e, w.key, w.row, w.col)} />
        </>
      ),
    },
    {
      key: 'change',
      title: 'Change every number',
      say: show.round.method === 'plain'
        ? `New = old − ${show.round.step} × blame. Every weight moves this way.`
        : 'This machine uses Adam: it remembers the recent blames of every weight, and moves it by a small step of about the same size, however big the blame is.',
      wait: show.round.method === 'plain' ? undefined : 9000,
      brief: show.round.method === 'plain' ? undefined : 7000,
      body: (
        <>
          <TokenWeightChoice show={show} picks={picks} />
          {show.change(w.key, w.row, w.col).map((calc, k) => <CalcView key={k} calc={calc} />)}
          <Numbers
            title={`${w.table.name}: the whole row`}
            rows={[
              { name: 'old', said: 'old', values: w.table.rows(show.before)[w.row] },
              { name: 'blame', said: 'blame', values: w.table.rows(show.blame)[w.row], open: (d) => open(show.averaged(e, w.key, w.row, d)) },
              { name: 'new', said: 'new', values: w.table.rows(show.after)[w.row], strong: true },
            ]}
          />
        </>
      ),
    },
    {
      key: 'again',
      title: 'The guess again',
      say: 'The same piece, the same place, with the new weights.',
      body: (
        <>
          <p className={css.note}>{names.slice(0, i + 1).join(unit === 'word' ? ' ' : '')} then “{mark(model.tokens[y])}”</p>
          <TokenBeforeAfter show={show} e={e} i={i} />
          <p className={css.note}>What it writes now:</p>
          <p className={css.trainSaid}>{writes(show.after)}</p>
        </>
      ),
    },
  )
  return parts
}
