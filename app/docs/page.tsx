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
  { id: 'what', title: 'What you can do', line: 'Type, look inside, change, train' },
  { id: 'training', title: 'Watch it train', line: 'One round, step by step' },
  { id: 'lessons', title: 'Lessons', line: 'The machines, and their articles' },
  { id: 'architecture', title: 'How the machines are built', line: 'A picture of each kind' },
  { id: 'ready', title: 'Models ready to try', line: 'Downloaded models, and what they show' },
  { id: 'your-own', title: 'Bring your own model', line: 'A .json file, or a downloaded model' },
  { id: 'recipes', title: 'Add a recipe', line: 'For another kind of model' },
  { id: 'limits', title: 'What does not run yet', line: 'Files and models it cannot read' },
]

/** The recipe as JSON with one step on a line, so that the order can be read down the page. */
const line = (value: unknown) => JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ')
const recipeText = `{\n${Object.entries(gpt2).map(([key, value]) =>
  `  "${key}": ${Array.isArray(value) ? `[\n${value.map((v) => `    ${line(v)}`).join(',\n')}\n  ]` : line(value)}`).join(',\n')}\n}`

const Section = ({ id, children }: { id: string; children: React.ReactNode }) => {
  const { title } = SECTIONS.find((s) => s.id === id)!
  return (
    <section id={id} className={css.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  )
}

/** A link that leaves the site. It opens in a new tab, as in the lab, and has an arrow to say so. */
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className={css.out} href={href} target="_blank" rel="noreferrer">
    {children}<span className={css.arrow} aria-hidden="true">{'\u00a0'}↗</span><span className={css.unseen}> (opens in a new tab)</span>
  </a>
)

/** A box that opens. */
const Fold = ({ title, line, children }: { title: string; line: string; children: React.ReactNode }) => (
  <details className={css.fold}>
    <summary>
      <span><b>{title}</b><small>{line}</small></span>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9l6 6 6-6" />
      </svg>
    </summary>
    <div>{children}</div>
  </details>
)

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
        <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2 2 8l6 6" />
        </svg>
        Lab
      </Link>

      <header className={css.hero}>
        <h1>{headline}</h1>
        <p>Tiny language models that run in your browser, with every number in sight. This page says what you can do in the lab, and how to bring a model of your own.</p>
        <div className={css.actions}>
          <Link href="/">Open the lab</Link>
          <a href="#your-own">Bring your own model</a>
        </div>
      </header>

      <nav className={css.toc} aria-labelledby="contents">
        <h2 id="contents">On this page</h2>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}><a href={`#${s.id}`}><b>{s.title}</b><span>{s.line}</span></a></li>
          ))}
        </ul>
      </nav>

      <Section id="what">
        <p>
          Sankofa-8 and the other lesson machines are <b>tiny models, made to teach how large language models work</b>. They are not real models and cannot do anything powerful.
        </p>
        <ol className={css.steps}>
          <li><b>Type a few letters.</b> The machine shows its guesses for what comes next, each with its score and its share. Tap a guess to add it.</li>
          <li><b>Look inside.</b> Press <b>See how it guesses</b> and walk through the machine one part at a time.</li>
          <li><b>Change the weights.</b> The weights are the numbers the machine learned. Change one and watch the guesses change with it.</li>
          <li><b>Train it.</b> Press <b>Watch it train</b> and see where those numbers come from.</li>
          <li><b>Try another model.</b> Fetch one from the <b>ready to try</b> list, or upload your own.</li>
        </ol>
      </Section>

      <Section id="training">
        <p>The card, attention and transformer machines of the lessons can all be trained in the page. Press <b>Watch it train</b> under the guesses. Each round goes through the same steps:</p>
        <ol className={css.steps}>
          <li><b>Guess.</b> The machine reads a piece of its practice and guesses what comes next.</li>
          <li><b>How wrong?</b> The loss is one number for how wrong the guess was. Lower is better.</li>
          <li><b>Blame.</b> The sums run backwards, to find how much each weight added to the loss.</li>
          <li><b>Change.</b> Every weight moves a little, and the machine guesses again.</li>
        </ol>
        <p>Open the settings there to choose how it goes:</p>
        <ul className={css.list}>
          <li><b>Where it starts:</b> from random weights, when it knows nothing yet, or from the weights the machine has now.</li>
          <li><b>How much it shows:</b> every sum, one sum a step, or only whole rounds.</li>
          <li><b>Which round:</b> go to any round, or jump to the end.</li>
        </ul>
        <p>
          To make a machine of your own, press <b>Start a new training</b>. You choose how many letters it reads, how many numbers go on a clue
          card, the text it practises on and the number of rounds. The page works out the size of the answer cards. Then you watch it learn from random numbers. When you go back, the machine is as trained as you left it.
        </p>
        <p>A machine you upload can be trained too, if its file has text to practise on.</p>
      </Section>

      <Section id="lessons">
        <p>
          The small machines are the ones built step by step in {series ? <Out href={series.href}>{series.name}</Out> : 'the lessons'}. Press
          a name to open its machine in the lab. All of them are also in the <b>machine</b> list at the top of the lab.
        </p>
        <ol className={css.lessons}>
          {lessons.map((l, i) => (
            <li key={l.lesson}>
              <a href={`/?model=${library.lessons[i].machines[0].id}`}>{l.lesson}</a>
              {/* the Christmas messages are not part of the series, so no article is coming */}
              {l.article ? <Out href={l.article}>article<span className={css.unseen}>: {l.lesson}</span></Out> : l.lesson !== 'Christmas messages' && <small>article soon</small>}
            </li>
          ))}
        </ol>
      </Section>

      <Section id="architecture">
        <p>Open a box to see the parts of a machine, from what it reads to its guess. In the lab, <b>Architecture</b> under the guesses shows the same picture for the machine on screen.</p>
        {examples.map((e) => (
          <Fold key={e.id} title={`${e.kind}: ${e.model.name}`} line={e.line}>
            <ArchitectureDiagram model={e.model} />
          </Fold>
        ))}
      </Section>

      <Section id="ready">
        <p>Some models made by other people are in the <b>machine</b> list, under <b>Ready to try</b>. Pick one to see its size and licence. The model is not fetched until you press the button. Press <b>ⓘ</b> beside a name to see what the model is made of.</p>
        <ul className={css.list}>
          <li>The files come from huggingface.co, which sees your address as any website does.</li>
          <li>Those marked untested have not been seen to run here yet.</li>
          <li>The original TinyStories models state no licence. They are fetched from their authors’ own pages and are not copied here.</li>
        </ul>

        <h3 id="screen">What a downloaded model shows</h3>
        <p>It starts with a box to type in and its next guesses, and it can write on from your text. Press <b>See how it guesses</b> to walk through it:</p>
        <ol className={css.steps}>
          <li><b>Pieces and cards.</b> The pieces it read, and the card of each one.</li>
          <li><b>Looking.</b> Where the last piece looks, in each block and head.</li>
          <li><b>Inside a block.</b> The numbers as they are mixed, added on and thought over.</li>
          <li><b>The recipe.</b> Every step, with the sizes of its grids, and the list as it leaves each block.</li>
          <li><b>The guess.</b> The scores, the shares and the pick.</li>
        </ol>
      </Section>

      <Section id="your-own">
        <p>Two kinds of model can be uploaded. Your files are read in your browser and are not sent anywhere.</p>
        <div className={css.cards}>
          <a className={css.card} href="#our-machines"><b>One of our machines</b><span>One <code>.json</code> file with its letters or words and all its weights.</span></a>
          <a className={css.card} href="#downloaded"><b>A downloaded model</b><span>Three files. GPT-2, GPT-Neo and Gemma 3 text models are known already; others need a recipe.</span></a>
        </div>
        <p className={css.note}>Is uploading still locked? It opens once you have come here from the lab: open the <b>machine</b> list, scroll to its top and press the link there.</p>

        <h3 id="our-machines">One of our machines</h3>
        <p>The easiest way to get a correct file is to change one of ours:</p>
        <ol className={css.steps}>
          <li>In the lab, open the settings, then <b>Your own weights</b>.</li>
          <li>Press <b>Download these weights</b>.</li>
          <li>Change the numbers, or put in your own.</li>
          <li>In the <b>machine</b> list at the top, press <b>Upload your own weights</b>.</li>
        </ol>
        <p>This is what is in a card machine’s file. The lines with <code>{'//'}</code> are only there to explain: leave them out of a real file.</p>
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
  // one row for each letter
  "clue": [[0.1, -0.2], ...],
  // or null: one card does both jobs
  "answer": [[0.3, 0.4], ...],
  // how big each training step is
  "step": 1.5,
  // what it practises on (not needed)
  "text": "he etched the deed"
}`}</Code>
        <p>The shape of an attention or transformer file is in the lab’s settings, under <b>Your own weights</b>.</p>
        <p>A machine file can also change the titles and sentences shown about it. Add <code>wording</code> with only the entries you want to replace. Names in braces are filled in with live values. All the entries are in the <code>lib/wording</code> folder of the code.</p>
        <Code title="Changing a title">{`"wording": {
  "walk.letters.title":
    "Reading {letters}"
}`}</Code>

        <h3 id="downloaded">A downloaded model</h3>
        <p>You need three files, and you choose them <b>together</b>:</p>
        <ul className={css.list}>
          <li><code>model.safetensors</code> or <code>pytorch_model.bin</code>: the weights, in one file. They are 32-bit numbers; a .safetensors file may also hold 16-bit ones (F16 or BF16).</li>
          <li><code>tokenizer.json</code>: how text is cut into pieces.</li>
          <li><code>config.json</code>: the shape of the model.</li>
        </ul>
        <p>Before you download the weights, open <code>config.json</code> and check:</p>
        <ul className={css.list}>
          <li><code>model_type</code> is <code>gpt2</code>, <code>gpt_neo</code> or <code>gemma3_text</code>.</li>
          <li><code>activation_function</code> (or <code>hidden_activation</code>) is <code>gelu_new</code>, <code>gelu_pytorch_tanh</code> or <code>gelu</code>.</li>
        </ul>
        <p>Choose a small one. Around 10 million weights (a 40 MB file) is comfortable. Bigger ones are slow, because everything is done on one core of your computer.</p>
        <p>If you trained your own with Hugging Face <code>transformers</code>, this writes the three files (with a fast tokenizer):</p>
        <Code title="Python">{`model.float().save_pretrained("my-model")
tokenizer.save_pretrained("my-model")`}</Code>

        <h3>Gemma 3 270M</h3>
        <p>There is a recipe for Google’s Gemma 3 text models, such as <code>google/gemma-3-270m</code>. <b>It has not been tried on the real files yet</b>, only on tiny made-up models, so treat its guesses with care.</p>
        <ul className={css.list}>
          <li><b>Terms.</b> Google asks you to accept the <Out href="https://ai.google.dev/gemma/terms">Gemma Terms of Use</Out> before you can download it, and they apply to your use of it.</li>
          <li><b>Size.</b> 268 million weights: a 536 MB file, and a 33 MB <code>tokenizer.json</code>.</li>
          <li><b>Memory.</b> The weights are turned into 32-bit numbers, so expect it to need 2 GB or more. Use a computer with 8 GB or more; a phone will probably close the page.</li>
          <li><b>Speed.</b> On a fast 2025 laptop chip one piece took about 0.2 seconds, in a test outside the browser with random numbers of the same size. Older computers will be several times slower.</li>
        </ul>

        <h3 id="kept">What stays in your browser</h3>
        <ul className={css.list}>
          <li><b>A downloaded model</b> is kept once it has loaded, if there is room, and is still in the <b>machine</b> list after a reload. Press × beside it to remove it.</li>
          <li><b>A <code>.json</code> machine</b> is in the list only until you reload or close the page.</li>
        </ul>
      </Section>

      <Section id="recipes">
        <p>A recipe is a JSON file that says which sums to do, in which order, on which grids of numbers. To try another kind of model, write a recipe, name it <code>recipe.json</code>, and choose it together with the other three files.</p>
        <Fold title="The GPT-2 recipe" line="The whole recipe the lab uses, to start from.">
          <Code title="The GPT-2 recipe" bare>{recipeText}</Code>
        </Fold>
        <p>The sums it can use today are <code>card</code>, <code>place</code>, <code>join</code>, <code>average</code>, <code>rescale</code>, <code>rms</code>, <code>scale</code>, <code>grid</code>, <code>cut</code>, <code>turn</code>, <code>look</code>, <code>add</code>, <code>multiply</code>, <code>copy</code> and <code>bend</code> (GELU or ReLU). A model that needs a different sum cannot run until that sum is added.</p>
        <p>Each step’s <code>say</code> is the line shown for it on the model’s screen. A <code>wording</code> entry can also replace the headings and notes of that screen, such as <code>{`"real.title"`}</code>.</p>
      </Section>

      <Section id="limits">
        <ul className={css.list}>
          <li>Llama, Mistral, Qwen, Gemma 1 and 2, and others: they have no recipe yet.</li>
          <li>Gemma 3 models that stretch their turning (rope scaling) or see pictures.</li>
          <li><code>.gguf</code> and <code>.pt</code> files, and <code>.bin</code> files that hold anything but a plain set of weights.</li>
          <li>Compressed (8-bit or 4-bit) weights, and weights split over several files.</li>
          <li>Tokenizers that are neither GPT-2 style (byte-level BPE) nor SentencePiece-style BPE with byte fallback.</li>
        </ul>
      </Section>
    </div>
  )
}
