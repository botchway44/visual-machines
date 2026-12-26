import fs from 'node:fs'
import path from 'node:path'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArchitectureDiagram } from '@/components/lab/diagram'
import { loadLibrary } from '@/lib/library'
import gpt2 from '@/lib/recipes/gpt2.json'
import { headline, lessonList } from '../intro'
import { Code } from './code'
import css from './docs.module.css'

const description = 'What Visual Machines is, the lessons in it, what it can load, and how to get a model ready for it.'

export const metadata: Metadata = {
  title: 'Docs',
  description,
  alternates: { canonical: '/docs' },
}

const SECTIONS = [
  { id: 'what', title: 'What you can do', line: 'Type, watch, change, train' },
  { id: 'lessons', title: 'Lessons', line: 'The machines, and their articles' },
  { id: 'architecture', title: 'How the machines are built', line: 'A picture of each kind' },
  { id: 'your-own', title: 'Bring your own model', line: 'Our .json file, or a downloaded model' },
  { id: 'recipes', title: 'Add a recipe', line: 'For another architecture' },
  { id: 'limits', title: 'What does not run yet', line: 'Files and models it cannot read' },
  { id: 'screen', title: 'What you will see', line: 'A downloaded model’s screen' },
]

/** The recipe as JSON with one step on a line, so that the order can be read down the page. */
const line = (value: unknown) => JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ')
const recipeText = `{\n${Object.entries(gpt2).map(([key, value]) =>
  `  "${key}": ${Array.isArray(value) ? `[\n${value.map((v) => `    ${line(v)}`).join(',\n')}\n  ]` : line(value)}`).join(',\n')}\n}`

const Section = ({ id, children }: { id: string; children: React.ReactNode }) => {
  const { title } = SECTIONS.find((s) => s.id === id)!
  return (
    <section id={id} className={`${css.section}`} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  )
}

/** One machine of each kind, drawn from its own file while the site is built. */
const EXAMPLES = [
  { id: 'final-8', kind: 'A card machine', line: 'Letters bring cards, the cards are joined, and every letter gets a score.' },
  { id: 'attention-four-heads', kind: 'Attention', line: 'The letters look at each other before the guess.' },
  { id: 'transformer-answer', kind: 'A transformer', line: 'Look, add, think, add, in blocks one after the other.' },
]

export default async function Page() {
  const { series, lessons } = lessonList()
  const library = await loadLibrary(async (file) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/lessons', file), 'utf8')))
  const examples = EXAMPLES.map((e) => ({ ...e, model: [...library.cards, ...library.tokens].find((m) => m.id === e.id)! }))
  return (
    <div className={css.page}>
      <Link href="/" className={css.back} aria-label="Back to the lab" title="Back to the lab">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12.5 4.5 7 10l5.5 5.5" />
        </svg>
        Lab
      </Link>

      <header className={css.hero}>
        <h1>{headline}</h1>
        <p>An interactive visualization of tiny language models, running in your browser. Type a few letters, watch the machine guess the next one, step through every number and change the weights.</p>
        <div className={css.actions}>
          <Link href="/">Open the lab</Link>
          <a href="#your-own">Bring your own model</a>
        </div>
      </header>

      <nav className={css.toc} aria-labelledby="contents">
        <h2 id="contents">On this page</h2>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a className={css.entry} href={`#${s.id}`}><b>{s.title}</b><span>{s.line}</span></a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="what">
        <ol className={css.steps}>
          <li><b>Type a few letters.</b> The machine shows its guesses for what comes next, each with its score and its share. Tap a guess to add it.</li>
          <li><b>Follow the numbers.</b> Press <b>See how it guesses</b> and walk through the machine one part at a time.</li>
          <li><b>Change the weights.</b> Change the numbers on the cards and watch the guesses change with them.</li>
          <li><b>Train.</b> The card, attention and transformer machines can be trained in the page.</li>
          <li><b>Bring a model.</b> Upload one of our <code>.json</code> machines or a downloaded model, or fetch one from the <b>ready to try</b> list.</li>
        </ol>
      </Section>

      <Section id="lessons">
        <p>
          The small machines are the ones built step by step in{' '}
          {series ? <a href={series.href}>{series.name}</a> : 'the lessons'}. Pick one in the <b>machine</b> list at the top of the lab.
          A name in blue is a link: to its article, or for the Christmas messages, to the machine in the lab.
        </p>
        <ol className={css.lessons}>
          {lessons.map((l) => (
            <li key={l.lesson}>{l.article ? <a href={l.article}>{l.lesson}</a> : l.lesson === 'Christmas messages' ? <a href="/?model=christmas-cards">{l.lesson}</a> : <><span>{l.lesson}</span><small className={css.soon}>article soon</small></>}</li>
          ))}
        </ol>
      </Section>

      <Section id="architecture">
        <p>Each picture is drawn from the machine’s own file. In the lab, press <b>Architecture</b> under the guesses to see the picture of the machine on screen.</p>
        {examples.map((e) => (
          <details key={e.id} className={css.picture}>
            <summary><b>{e.kind}: {e.model.name}</b><span>{e.line}</span></summary>
            <ArchitectureDiagram model={e.model} />
          </details>
        ))}
      </Section>

      <Section id="your-own">
        <p>For now two kinds of model run in Visual Machines. Your files are read in your browser and are not sent anywhere.</p>
        <div className={css.cards}>
          <a className={css.card} href="#our-machines"><b>One of our machines</b><span>One <code>.json</code> file with its letters or words and all its weights.</span></a>
          <a className={css.card} href="#downloaded"><b>A downloaded model</b><span>Three files and a recipe. The recipes for GPT-2 style, GPT-Neo style and Gemma 3 text models are built in.</span></a>
        </div>
        <p>The <b>machine</b> list also has some models <b>ready to try</b>. Picking one shows its licence and size first. If you press fetch, your browser gets its files from huggingface.co, which sees your address as any website does. The original TinyStories models state no licence; they are fetched from their authors’ own pages and are not copied here. Those marked untested have not been seen to run here yet.</p>
        <div className={css.note}>
          <p>Uploading is locked until you have opened this page from the lab once: open the <b>machine</b> list, scroll to its top and press the link there.</p>
        </div>

        <h3 id="our-machines">1. One of our machines (.json)</h3>
        <p>The easiest way to get a correct file is to change one of ours:</p>
        <ol className={css.steps}>
          <li>Open the lab, open settings, then <b>Your own weights</b>.</li>
          <li>Press <b>Download these weights</b>.</li>
          <li>Change the numbers, or put in your own.</li>
          <li>In the <b>machine</b> list at the top, press <b>Upload your own weights</b>.</li>
        </ol>
        <p>A card machine looks like this:</p>
        <Code title="A card machine (.json)">{`{
  "id": "mine",
  "name": "My cards",
  "about": "One sentence.",
  // one character for each card
  "alphabet": " thecd",
  // how many letters it reads
  "context": 4,
  // or "join"
  "pooling": "average",
  // how big each training step is
  "step": 1.5,
  // one row for each letter
  "clue": [[0.1, -0.2], ...],
  // or null: one card does both jobs
  "answer": [[0.3, 0.4], ...]
}`}</Code>
        <p>(The comments are only there to explain. Leave them out of a real file.)</p>
        <p>A machine file can also change the titles and sentences shown about it. Add <code>wording</code> with only the entries you want to replace; names in braces are filled in with live values. All the entries are listed in the <code>lib/wording</code> folder of the code.</p>
        <Code title="Changing a title">{`"wording": {
  "walk.letters.title": "Reading {letters}"
}`}</Code>

        <h3 id="downloaded">2. A downloaded model (three files)</h3>
        <p>You need these three, and you choose them <b>together</b> in one go:</p>
        <ul className={css.list}>
          <li><code>model.safetensors</code> or <code>pytorch_model.bin</code>: the weights, in one file (32-bit numbers; a .safetensors file may also hold 16-bit F16 or BF16)</li>
          <li><code>tokenizer.json</code>: how text is cut into pieces</li>
          <li><code>config.json</code>: the shape of the model</li>
        </ul>
        <p>Before you download one, open its <code>config.json</code> and check:</p>
        <ul className={css.list}>
          <li><code>model_type</code> is <code>gpt2</code>, <code>gpt_neo</code> or <code>gemma3_text</code></li>
          <li><code>activation_function</code> (or <code>hidden_activation</code>) is <code>gelu_new</code>, <code>gelu_pytorch_tanh</code> or <code>gelu</code></li>
          <li>it is small: around 10 million weights (a 40 MB file) is comfortable. Bigger ones are slow, because everything is done on one core of your computer.</li>
        </ul>
        <p>If you trained your own with Hugging Face <code>transformers</code>, this writes the three files (with a fast tokenizer):</p>
        <Code title="Python">{`model.float().save_pretrained("my-model")
tokenizer.save_pretrained("my-model")`}</Code>

        <h3>Gemma 3 270M</h3>
        <p>The lab has a recipe for Google’s Gemma 3 text models, such as <code>google/gemma-3-270m</code>. <b>It has not been tried on the real files yet</b>, only on tiny made-up models, so treat its guesses with care. Google asks you to accept the <a href="https://ai.google.dev/gemma/terms">Gemma Terms of Use</a> before you can download it, and those terms apply to your use of it.</p>
        <p>It is much bigger than the others: 268 million weights, a 536 MB file and a 33 MB <code>tokenizer.json</code>. The lab turns the weights into 32-bit numbers, so expect it to need 2 GB of memory or more. Use a desktop or laptop with 8 GB or more; a phone will probably close the page. On a fast 2025 laptop chip one piece took about 0.2 seconds in a test outside the browser with random numbers of the same size; older computers will be several times slower.</p>

        <h3>What stays in your browser</h3>
        <p>A downloaded model that has loaded is kept in this browser, if there is room for it, and is still in the <b>machine</b> list after a reload. Press × beside it to remove it. A <code>.json</code> machine you upload is in the list only until you reload or close the page.</p>
      </Section>

      <Section id="recipes">
        <p>A recipe is a JSON list saying which sums to do, in which order, on which grids. To try another architecture, write one, name it <code>recipe.json</code>, and choose it together with the other three files. This is the whole GPT-2 recipe the lab uses, to start from:</p>
        <Code title="The GPT-2 recipe">{recipeText}</Code>
        <p>The sums the engine knows today are <code>card</code>, <code>place</code>, <code>join</code>, <code>average</code>, <code>rescale</code>, <code>rms</code>, <code>scale</code>, <code>grid</code>, <code>cut</code>, <code>turn</code>, <code>look</code>, <code>add</code>, <code>multiply</code>, <code>copy</code> and <code>bend</code> (GELU or ReLU). A model that needs a different sum cannot run until that sum is added.</p>
        <p>Each step’s <code>say</code> is the line shown for it on the model’s screen. A <code>wording</code> entry in the recipe can also replace the headings and notes of that screen, such as <code>{`"real.title"`}</code>.</p>
      </Section>

      <Section id="limits">
        <ul className={css.list}>
          <li>Llama, Mistral, Qwen, Gemma 1 and 2 and others: they have no recipe yet. Gemma 3 versions that stretch their turning (rope scaling) or see pictures do not run either</li>
          <li><code>.gguf</code> and <code>.pt</code> files, and <code>.bin</code> files that hold anything but a plain set of weights</li>
          <li>compressed (8-bit, 4-bit) weights</li>
          <li>weights split over several files</li>
          <li>tokenizers that are neither GPT-2 style (byte-level BPE) nor SentencePiece-style BPE with byte fallback</li>
        </ul>
      </Section>

      <Section id="screen">
        <p>A downloaded model starts with a box to type in and its next guesses. It can also write on from your text. Press <b>See how it guesses</b> to walk through it:</p>
        <ol className={css.steps}>
          <li><b>Pieces and cards.</b> The pieces it read, and the card of each one.</li>
          <li><b>Looking.</b> Where the last piece looks, in each block and head.</li>
          <li><b>Inside a block.</b> The numbers as they are mixed, added on and thought over.</li>
          <li><b>The recipe.</b> Every step, with the sizes of its grids, and the list as it leaves each block.</li>
          <li><b>The guess.</b> The scores, the shares and the pick.</li>
        </ol>
      </Section>
    </div>
  )
}
