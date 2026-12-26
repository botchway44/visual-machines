'use client'

// What a model is made of, drawn from its recipe and its small config.json: no weights are fetched.

import { useEffect, useState } from 'react'
import { RECIPES, Recipe } from '@/lib/recipe'
import type { ReadyModel } from '@/lib/ready'
import css from './lab.module.css'
import { Modal } from './walk'

type Config = Record<string, unknown>

export function Architecture({ model, onClose }: { model: ReadyModel; onClose: () => void }) {
  const [config, setConfig] = useState<Config | null>(null)
  const [wrong, setWrong] = useState('')
  useEffect(() => {
    fetch(model.files.config.url, { referrerPolicy: 'no-referrer' })
      .then((got) => (got.ok ? got.json() : Promise.reject()))
      .then(setConfig, () => setWrong('Its config.json could not be fetched from Hugging Face. Check your connection.'))
  }, [model])
  const recipe = config && RECIPES.find((r) => r.match.model_type !== undefined && Object.entries(r.match).every(([k, v]) => config[k] === v))
  return (
    <Modal title={`${model.name}: what it is made of`} side onClose={onClose}>
      {wrong && <p className={css.warn} role="alert">{wrong}</p>}
      {!config && !wrong && <p className={css.note} role="status">Reading its config.json…</p>}
      {config && !recipe && <p className={css.note}>There is no recipe for this kind of model yet.</p>}
      {config && recipe && <Shape recipe={recipe} config={config} />}
    </Modal>
  )
}

function Shape({ recipe, config }: { recipe: Recipe; config: Config }) {
  const value = (key: string) => Number(config[key]).toLocaleString('en-US')
  const rows: [string, string][] = [
    ['word pieces it knows (vocabulary)', value('vocab_size')],
    ['pieces it can read at once (context window)', value(recipe.shape.window)],
    ['numbers on a card (embedding size)', value(recipe.shape.size)],
    ['heads in each look', value(recipe.shape.heads)],
    ['blocks (layers)', value(recipe.shape.blocks)],
  ]
  // steps that follow one another in the same part are listed under its title
  const groups: { title?: string; says: string[] }[] = []
  for (const step of recipe.block) {
    if (!step.say) continue
    const title = recipe.parts?.find((p) => p.key === step.part)?.title
    const last = groups[groups.length - 1]
    if (last && last.title === title) last.says.push(step.say)
    else groups.push({ title, says: [step.say] })
  }
  const list = (says: (string | undefined)[]) => says.filter(Boolean).map((say, i) => <li key={i}><span>{say}</span></li>)
  return (
    <>
      <p className={css.note}>“{recipe.name}”. Nothing but its small config.json has been fetched.</p>
      <dl className={css.facts}>{rows.map(([name, v]) => <div key={name}><dt>{name}</dt><dd>{v}</dd></div>)}</dl>
      <ol className={css.realRecipe}>
        {list(recipe.start.map((s) => s.say))}
        <li className={css.realBlock}>
          <b>{value(recipe.shape.blocks)} blocks, each doing this</b>
          {groups.map((g, i) => (
            <div key={i}>
              {g.title && <h3>{g.title}</h3>}
              <ol>{list(g.says)}</ol>
            </div>
          ))}
        </li>
        {list(recipe.end.map((s) => s.say))}
        <li><span>score every piece against the list</span></li>
      </ol>
    </>
  )
}
