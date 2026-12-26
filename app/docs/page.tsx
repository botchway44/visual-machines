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
      <p>For now two kinds of model run in Visual Machines: our own small machines, saved as one <code>.json</code> file, and downloaded models that have a recipe (GPT-2 style and Gemma 3 text ones have one built in). Your files are read in your browser and are not sent anywhere.</p>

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

      <H2>2. A downloaded model (three files)</H2>
      <p>You need these three, and you choose them <b>together</b> in one go:</p>
      <ul className="my-3 list-disc pl-6">
        <li><code>model.safetensors</code>: the weights, as 32-bit or 16-bit (F16, BF16) numbers, in one file</li>
        <li><code>tokenizer.json</code>: how text is cut into pieces</li>
        <li><code>config.json</code>: the shape of the model</li>
      </ul>
      <p>Before you download one, open its <code>config.json</code> and check:</p>
      <ul className="my-3 list-disc pl-6">
        <li><code>model_type</code> is <code>gpt2</code> or <code>gemma3_text</code></li>
        <li><code>activation_function</code> (or <code>hidden_activation</code>) is <code>gelu_new</code>, <code>gelu_pytorch_tanh</code> or <code>gelu</code></li>
        <li>it is small: around 10 million weights (a 40 MB file) is comfortable. Bigger ones are slow, because everything is done on one core of your computer.</li>
      </ul>
      <H2>Gemma 3 270M</H2>
      <p>The lab has a recipe for Google&rsquo;s Gemma 3 text models, such as <code>google/gemma-3-270m</code>. <b>It has not been tried on the real files yet</b>, only on tiny made-up models, so treat its guesses with care. Google asks you to accept the <a className="underline" href="https://ai.google.dev/gemma/terms">Gemma Terms of Use</a> before you can download it, and those terms apply to your use of it.</p>
      <p>It is much bigger than the others: 268 million weights, a 536 MB file and a 33 MB <code>tokenizer.json</code>. The lab turns the weights into 32-bit numbers, so expect it to need 2 GB of memory or more. Use a desktop or laptop with 8 GB or more; a phone will probably close the page. On a fast 2025 laptop chip one piece took about 0.2 seconds in a test outside the browser with random numbers of the same size; older computers will be several times slower.</p>

      <p>If you trained your own with Hugging Face <code>transformers</code>, this writes the three files (with a fast tokenizer):</p>
      <Code>{`model.float().save_pretrained("my-model", safe_serialization=True)
tokenizer.save_pretrained("my-model")`}</Code>

      <H2>Another architecture: add a recipe</H2>
      <p>A recipe is a JSON list saying which sums to do, in which order, on which grids. To try another architecture, write one, name it <code>recipe.json</code>, and choose it together with the other three files. This is the whole GPT-2 recipe the lab uses, to start from:</p>
      <Code>{JSON.stringify(gpt2, null, 2)}</Code>
      <p>The sums the engine knows today are <code>card</code>, <code>place</code>, <code>join</code>, <code>average</code>, <code>rescale</code>, <code>rms</code>, <code>scale</code>, <code>grid</code>, <code>cut</code>, <code>turn</code>, <code>look</code>, <code>add</code>, <code>multiply</code>, <code>copy</code> and <code>bend</code> (GELU or ReLU). A model that needs a different sum cannot run until that sum is added.</p>

      <H2>What does not run yet</H2>
      <ul className="my-3 list-disc pl-6">
        <li>Llama, Mistral, Qwen, Gemma 1 and 2 and others: they have no recipe yet. Gemma 3 versions that stretch their turning (rope scaling) or see pictures do not run either</li>
        <li><code>.gguf</code>, <code>.bin</code> and <code>.pt</code> files</li>
        <li>compressed (8-bit, 4-bit) weights</li>
        <li>weights split over several files</li>
        <li>tokenizers that are neither GPT-2 style (byte-level BPE) nor SentencePiece-style BPE with byte fallback</li>
      </ul>

      <H2>What you will see</H2>
      <p>A downloaded model has its own screen: the next guesses, the pieces it read, where the last piece looks in every block and head, and the recipe with the sizes of its grids. It can also write on from your text. The step by step walk-through is for our own machines.</p>
      <p className="mt-4">Once you have added a model, it stays in the list on this browser. Press × beside it to remove it.</p>
    </div>
  )
}
