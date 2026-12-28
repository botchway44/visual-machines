'use client'

// The editable code box. It is loaded only when a reader presses "Edit this code",
// so pages that are only read do not carry the editor.
import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { EditorView, Decoration, type DecorationSet, hoverTooltip, keymap } from '@codemirror/view'
import { EditorState, Prec, StateEffect, StateField } from '@codemirror/state'
import { indentUnit, syntaxHighlighting } from '@codemirror/language'
import { indentWithTab } from '@codemirror/commands'
import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { python, pythonLanguage } from '@codemirror/lang-python'
import { classHighlighter } from '@lezer/highlight'
import { CODE_DOCS, MORE_DOCS, type CodeDoc } from '@/lib/code-docs'

const ALL_DOCS = [...CODE_DOCS, ...MORE_DOCS]

function card(d: CodeDoc) {
  const box = document.createElement('div')
  box.className = 'cm-doc'
  for (const [tag, text] of [['code', d.call], ['p', d.does], ['code', d.example]]) {
    const el = document.createElement(tag)
    el.textContent = text
    box.appendChild(el)
  }
  return box
}

const OWN_CALLS = new Set(['Machine', 'read_text']) // written without "machine." in front
const snippets: Record<string, string> = {
  Machine: 'Machine(Kinds.${AVERAGE}, lookback=${4}, letters=COURSE_LETTERS)',
  read_text: 'read_text("${data.txt}")',
  generate_questions: 'generate_questions(${text})',
  pick_up_cards: 'pick_up_cards("${the }")',
  make_pool: 'make_pool(${cards})',
  score_all: 'score_all(${pool})',
  turn_into_shares: 'turn_into_shares(${scores})',
  how_wrong: 'how_wrong("${the }", "${c}")',
  average_loss: 'average_loss(${questions})',
}
const completion = (d: CodeDoc): Completion =>
  snippetCompletion(snippets[d.name] ?? d.call.replace(/^machine\./, '').replace(/\(.*\)/, '(${})'), {
    label: d.name,
    type: d.name === 'Machine' ? 'class' : OWN_CALLS.has(d.name) ? 'function' : 'method',
    detail: 'our library',
    info: () => card(d),
    boost: 10,
  })

const METHODS = ALL_DOCS.filter((d) => !OWN_CALLS.has(d.name)).map(completion)
const TOP: Completion[] = [
  ...CODE_DOCS.filter((d) => OWN_CALLS.has(d.name)).map(completion),
  { label: 'Kinds', type: 'class', detail: 'our library', info: 'Which kind of machine to build.', boost: 9 },
  { label: 'COURSE_LETTERS', type: 'constant', detail: 'our library', info: 'The 24 characters our machine knows.', boost: 8 },
  snippetCompletion('from machine import *', { label: 'from machine import *', type: 'keyword' }),
]
const KINDS: Completion[] = [
  { label: 'COUNTING', type: 'constant', info: 'Counts which letter follows which.' },
  { label: 'AVERAGE', type: 'constant', info: 'Cards, averaged into one pool (order slip).' },
  { label: 'JOINED', type: 'constant', info: 'Cards put side by side, so the order counts.' },
]

function library(context: CompletionContext): CompletionResult | null {
  const dotted = context.matchBefore(/\b\w+\.\w*/)
  if (dotted) {
    const [owner] = dotted.text.split('.')
    const options = owner === 'machine' ? METHODS : owner === 'Kinds' ? KINDS : null
    return options && { from: dotted.from + owner.length + 1, options, validFor: /^\w*$/ }
  }
  const word = context.matchBefore(/\w+/)
  if (!word && !context.explicit) return null
  return { from: word ? word.from : context.pos, options: TOP, validFor: /^\w*$/ }
}

// Point at a library word to read what it does.
const help = hoverTooltip((view, pos) => {
  const line = view.state.doc.lineAt(pos)
  const words = /\w+/g
  for (let m = words.exec(line.text); m; m = words.exec(line.text)) {
    const word = m[0]
    const from = line.from + m.index
    const to = from + word.length
    const d = ALL_DOCS.find((c) => c.name === word)
    if (d && pos >= from && pos <= to) return { pos: from, end: to, above: true, create: () => ({ dom: card(d) }) }
  }
  return null
})

// The line Python stopped at is marked until the reader types again.
const setErrorLine = StateEffect.define<number | null>()
const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const e of tr.effects) {
      if (!e.is(setErrorLine)) continue
      if (e.value === null || e.value < 1 || e.value > tr.state.doc.lines) return Decoration.none
      return Decoration.set([Decoration.line({ class: 'cm-error-line' }).range(tr.state.doc.line(e.value).from)])
    }
    return tr.docChanged ? Decoration.none : marks
  },
  provide: (f) => EditorView.decorations.from(f),
})

export default function CodeEditor({
  value,
  label,
  errorLine,
  onChange,
  onRun,
}: {
  value: string
  label: string
  errorLine: number | null
  onChange: (code: string) => void
  onRun: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef({ onChange, onRun })
  latest.current = { onChange, onRun }

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => (latest.current.onRun(), true) }])),
          basicSetup,
          keymap.of([indentWithTab]),
          indentUnit.of('    '),
          python(),
          pythonLanguage.data.of({ autocomplete: library }),
          syntaxHighlighting(classHighlighter),
          help,
          errorLineField,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
          EditorView.updateListener.of((u) => u.docChanged && latest.current.onChange(u.state.doc.toString())),
        ],
      }),
    })
    view.current = v
    v.focus()
    return () => v.destroy()
    // The editor keeps its own text; `value` only changes it from outside (Reset), below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: setErrorLine.of(errorLine) })
  }, [errorLine])

  return <div ref={host} className="cm-host" />
}
