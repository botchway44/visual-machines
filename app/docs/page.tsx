import type { Metadata } from 'next'
import Link from 'next/link'
import gpt2 from '@/lib/recipes/gpt2.json'

const description = 'What Visual Machines can load, and how to get a model ready for it.'

export const metadata: Metadata = {
  title: 'Bring your own model',
  description,
  alternates: { canonical: '/docs' },
}

const Code = ({ children }: { children: string }) => (
  <pre className="my-4 overflow-x-auto rounded-lg border border-line p-4 text-sm"><code>{children}</code></pre>
)

const H2 = ({ children }: { children: string }) => <h2 className="mt-10 mb-2 text-xl font-medium">{children}</h2>

export default function Page() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <p><Link href="/" className="underline">← Visual Machines</Link></p>
      <h1 className="mt-6 mb-3 text-3xl font-medium">Bring your own model</h1>
      <p>For now two kinds of model run in Visual Machines: our own small machines, saved as one <code>.json</code> file, and downloaded models that have a recipe (GPT-2 style and GPT-Neo style ones have one built in). Your files are read in your browser and are not sent anywhere.</p>
      <p className="mt-4">The <b>machine</b> list also has some models <b>ready to try</b>. Picking one shows its licence and size first. If you press fetch, your browser gets its files from huggingface.co, which sees your address as any website does. The original TinyStories models state no licence; they are fetched from their authors’ own pages and are not copied here. Those marked untested have not been seen to run here yet.</p>

      <H2>1. One of our machines (.json)</H2>
      <p>The easiest way to get a correct file is to change one of ours:</p>
      <ol className="my-3 list-decimal pl-6">
        <li>Open the lab, open settings, then <b>Your own weights</b>.</li>
        <li>Press <b>Download these weights</b>.</li>
        <li>Change the numbers, or put in your own.</li>
        <li>In the <b>machine</b> list at the top, press <b>Upload your own weights</b>.</li>
      </ol>
      <p>A card machine looks like this:</p>
      <Code>{`{
  "id": "mine", "name": "My cards", "about": "One sentence.",
  "alphabet": " thecd",          // one character for each card
  "context": 4,                  // how many letters it reads
  "pooling": "average",          // or "join"
  "step": 1.5,                   // how big each training step is
  "clue": [[0.1, -0.2], ...],    // one row for each letter
  "answer": [[0.3, 0.4], ...]    // or null: one card does both jobs
}`}</Code>
      <p>(The comments are only there to explain. Leave them out of a real file.)</p>

      <p>A machine file can also change the titles and sentences shown about it. Add <code>wording</code> with only the entries you want to replace; names in braces are filled in with live values. All the entries are listed in the <code>lib/wording</code> folder of the code.</p>
      <Code>{`"wording": { "walk.letters.title": "The last letters are {letters}" }`}</Code>

      <H2>2. A downloaded model (three files)</H2>
      <p>You need these three, and you choose them <b>together</b> in one go:</p>
      <ul className="my-3 list-disc pl-6">
        <li><code>model.safetensors</code> or <code>pytorch_model.bin</code>: the weights, as 32-bit numbers, in one file</li>
        <li><code>tokenizer.json</code>: how text is cut into pieces</li>
        <li><code>config.json</code>: the shape of the model</li>
      </ul>
      <p>Before you download one, open its <code>config.json</code> and check:</p>
      <ul className="my-3 list-disc pl-6">
        <li><code>model_type</code> is <code>gpt2</code> or <code>gpt_neo</code></li>
        <li><code>activation_function</code> is <code>gelu_new</code>, <code>gelu_pytorch_tanh</code> or <code>gelu</code></li>
        <li>it is small: around 10 million weights (a 40 MB file) is comfortable. Bigger ones are slow, because everything is done on one core of your computer.</li>
      </ul>
      <p>If you trained your own with Hugging Face <code>transformers</code>, this writes the three files (with a fast tokenizer):</p>
      <Code>{`model.float().save_pretrained("my-model", safe_serialization=True)
tokenizer.save_pretrained("my-model")`}</Code>

      <H2>Another architecture: add a recipe</H2>
      <p>A recipe is a JSON list saying which sums to do, in which order, on which grids. To try another architecture, write one, name it <code>recipe.json</code>, and choose it together with the other three files. This is the whole GPT-2 recipe the lab uses, to start from:</p>
      <Code>{JSON.stringify(gpt2, null, 2)}</Code>
      <p>The sums the engine knows today are <code>card</code>, <code>place</code>, <code>join</code>, <code>average</code>, <code>rescale</code>, <code>grid</code>, <code>cut</code>, <code>look</code>, <code>add</code>, <code>copy</code> and <code>bend</code> (GELU or ReLU). A model that needs a different sum cannot run until that sum is added.</p>

      <p>Each step&apos;s <code>say</code> is the line shown for it on the model&apos;s screen. A <code>wording</code> entry in the recipe can also replace the headings and notes of that screen, such as <code>{`"real.title"`}</code>.</p>

      <H2>What does not run yet</H2>
      <ul className="my-3 list-disc pl-6">
        <li>Llama, Mistral, Qwen, Gemma and others: they need sums the engine does not know yet, such as turning positions</li>
        <li><code>.gguf</code> and <code>.pt</code> files, and <code>.bin</code> files that hold anything but a plain set of weights</li>
        <li>half-size (16-bit) or compressed weights</li>
        <li>weights split over several files</li>
        <li>tokenizers that are not GPT-2 style (byte-level BPE)</li>
      </ul>

      <H2>What you will see</H2>
      <p>A downloaded model has its own screen: the next guesses, the pieces it read, where the last piece looks in every block and head, and the recipe with the sizes of its grids. It can also write on from your text. The step by step walk-through is for our own machines.</p>
      <p className="mt-4">Once you have added a model, it stays in the list on this browser. Press × beside it to remove it.</p>
    </div>
  )
}
