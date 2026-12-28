# Visual Machines

**[visualmachines.app](https://visualmachines.app)**: see inside a language model. Type a few letters, follow every number that leads to the next guess, change the weights, train it, or bring a model of your own. Everything runs in your browser.

[![Watch the demo: a Christmas message machine writes a greeting, then shows step by step how it guesses and how a machine trains](docs/demo-poster.png)](docs/demo.mp4)

Watch the demo (a minute and a half): [docs/demo.mp4](docs/demo.mp4)

The small machines are the ones built step by step in [LLM from scratch](https://ebotwe.dev/writing/series/llm-from-scratch), up to **Sankofa-8** and a small transformer.

## What you can do

- Watch each step: cards, places, who looks at whom, heads, scores, shares and the pick.
- Drag any weight and see the guesses change. Press **Watch it train** to follow the training of any lesson machine, step by step.
- Press **Start a new training** to make a small machine of your own: choose how much it reads, the size of its cards, its text and its rounds, then watch it learn.
- Upload one of our `.json` machines, or a downloaded model (GPT-2, GPT-Neo and Gemma 3 text styles). See [Bring your own model](https://visualmachines.app/docs#your-own).
- Fetch a small ready-to-try model. Its files come straight from Hugging Face to your browser.

## Run it

Needs Node 22 and pnpm.

```bash
pnpm install
pnpm dev
```

```bash
pnpm typecheck
pnpm test            # the engine and the recipes
pnpm check:articles  # the sums against the numbers the articles' Python printed
pnpm build           # static site in out/
pnpm test:e2e        # the built site in a real browser (once: pnpm exec playwright install chromium)
```

## How it is laid out

| Folder | What is in it |
| --- | --- |
| `lib/` | The sums, with no page code: the recipe engine, the card and attention machines, the file readers, the worker |
| `lib/recipes/` | One JSON file per architecture: which sums, in which order, on which grids |
| `lib/wording/` | The titles and sentences of the walk-through |
| `components/lab/` | The screens |
| `app/` | The pages (`/` and `/docs`) |
| `public/lessons/` | The lessons: one JSON file each, and `index.json` listing them |
| `public/models.json` | The models that are ready to try |
| `training/` | The scripts that train the machine that writes and answers, and the two Christmas message machines |
| `tests/` | Tests, and the articles' numbers to compare against |

## Lessons

A lesson is data, not code. Its file in `public/lessons/` holds the title, a link to the article, and the machines: their weights, practice text and the words shown about them. To add one, write the file and name it in `index.json`, which also names the machine shown first.

## Recipes

A recipe says what to do with a model's grids. The engine (`lib/recipe.ts`) knows these sums: `card`, `place`, `join`, `average`, `rescale`, `rms`, `scale`, `grid`, `cut`, `turn` (rotary positions), `look`, `add`, `multiply`, `copy` and `bend` (GELU or ReLU). A new architecture built from these needs only a JSON file; one that needs a different sum needs that sum added once.

Downloaded models run entirely from their recipe. The card machines' walk-through and training, and the sums behind the lesson machines' explanations (`lib/tokens.ts`), are still written in code.

## Wording

The walk-through's titles and sentences are in `lib/wording/`. A lesson, a machine or a recipe can replace any of them with a `"wording"` entry:

```json
"wording": { "walk.letters.title": "The last letters are {letters}" }
```

## Downloaded model files

Weights are read from `safetensors` (F32, F16, BF16) or from PyTorch's `pytorch_model.bin`. A `.bin` file is a pickle, which can normally run code; `lib/torch-file.ts` does not run it, and reads only the few instructions a saved set of weights needs.

No model weights from others are kept in this repository. `public/models.json` pins each ready-to-try model to a Hugging Face revision and shows its licence; `untested` stays `true` until somebody has seen it run here. Every model keeps its own licence and terms; Gemma is used under [Google's Gemma Terms of Use](https://ai.google.dev/gemma/terms). The Gemma 3 recipe has so far been checked only on small made-up weights.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE).
