# Visual Machines

See inside a tiny language model: type a few letters, follow every number that leads to the next guess, change the weights, train it, or bring a model of your own.

The small machines are the ones built step by step in [LLM from scratch](https://ebotwe.dev/writing), up to **Sankofa-8**.

## Run it

```bash
pnpm install
pnpm dev
```

## Check it

```bash
pnpm typecheck
pnpm test            # the engine and the recipes
pnpm check:articles  # the sums against the numbers the articles' Python printed
pnpm build           # static site in out/
```

## How it is laid out

| Folder | What is in it |
| --- | --- |
| `lib/` | The sums, with no page code: the recipe engine, the card and attention machines, the file formats, the worker |
| `lib/recipes/` | One JSON file per architecture: which sums, in which order, on which grids |
| `lib/wording/` | The titles and sentences of the walk-through, the calculation steps and the downloaded model screen |
| `components/lab/` | The screens |
| `app/` | The pages (`/` and `/docs`) |
| `public/lessons/` | The lessons: one JSON file each, and `index.json` listing them |
| `tests/` | Tests, and the articles' numbers to compare against |

## Lessons

A lesson is data, not code. `index.json` also names the first machine (`start`) and the one the attention side opens on (`startAttention`), and the tests use the machines that are there now. Its file in `public/lessons/` holds the title, a link to the article, and the machines: their weights, practice text and the words shown about them. To add one, write the file and name it in `index.json`; to remove one, take its name out. The training scripts that made the weights live with the articles, not here.

## Wording

The titles and sentences of the walk-through steps and of the calculation steps are in `lib/wording/cards.json` (card machines) and `tokens.json` (attention and transformer machines); those of the downloaded model screen are in `real.json`. Edit them there to change them everywhere. `{letters}`, `{size}` and the like are filled in with live values.

To change them for one machine only, give it `"wording"` with just the entries you want to replace:

```json
"wording": { "walk.letters.title": "The last letters are {letters}" }
```

It can go on a lesson file (for all its machines), on a machine (in a lesson or your own `.json` file), or in a `recipe.json` (for the `real.` entries). The text is shown as plain text. An entry that is missing, empty, not text, or asks for a placeholder that the default sentence has no value for, leaves the default in place. A few placeholders work in any entry: `{size}` and `{count}` (how many letters or words it knows) on both kinds, `{card}` on card machines, `{word}` on the others. Use the rest, such as `{number}`, only where the default does.

Still written in the code: the start screen and buttons, the labels inside the shared tables and pictures (scores, shares, pick, multiplying), screen reader labels, and the formulas.

## Recipes

A recipe says what to do with a model's grids. There are recipes for GPT-2 style and GPT-Neo style models. The engine (`lib/recipe.ts`) knows these sums: `card`, `place`, `join`, `average`, `rescale`, `grid`, `cut`, `look`, `add`, `copy` and `bend` (GELU or ReLU). A new architecture built from these needs only a JSON file; one that needs a different sum needs that sum added once. A recipe can also say that a grid is stored out by in (`turned`), that look scores are not divided (`divide`), and how far back each block looks (`reach`).

### What uses recipes today, and what does not yet

- Downloaded models (GPT-2 and GPT-Neo style) run entirely from their recipe.
A recipe says what to do with a model's grids. The engine (`lib/recipe.ts`) knows these sums: `card`, `place`, `join`, `average`, `rescale`, `rms` (RMSNorm), `scale`, `grid`, `cut`, `turn` (rotary positions), `look`, `add`, `multiply`, `copy` and `bend` (GELU or ReLU). `look` can share label and content heads between asking heads, and a recipe can name blocks that only look back a short way. Weights may be F32, F16 or BF16. Text is cut by byte-level BPE (`byte-bpe`) or SentencePiece-style BPE with byte fallback (`byte-fallback-bpe`). A new architecture built from these needs only a JSON file; one that needs a different sum needs that sum added once.

### What uses recipes today, and what does not yet

- Downloaded models run entirely from their recipe. Recipes for GPT-2 style and Gemma 3 text (`gemma3_text`) models come with the lab.
- The Gemma 3 recipe is tested only on tiny made-up models, against a second writing of the sums taken from the `transformers` source. It has not been run on Google's real files.
- The card machines and the attention and transformer lesson machines make their guesses from a recipe too.
- The step-by-step walk-through and training of the card machines are still written for card machines.
- The sums behind the step-by-step explanations of the lesson machines are laid out in `lib/tokens.ts`.

## Downloaded model files

Weights are read from `safetensors` or from PyTorch's `pytorch_model.bin`. A `.bin` file is a pickle, which can normally run code; `lib/torch-file.ts` does not run it, and reads only the few instructions a saved set of weights needs.

`public/models.json` lists the models that are ready to try: name, one line, licence, size, pinned Hugging Face revision and file addresses. None of their files are in this repository. The reader's browser fetches them from huggingface.co, after showing the size. To add one, add an entry; `untested` stays `true` until somebody has seen it run here.

## Releasing

A merge to `main` deploys to Cloudflare as the `visual-machines` Worker at `visualmachines.app`. Deploying from your own computer needs Node 22.19 or newer (CI uses 22). It needs two repository secrets, added under Settings → Secrets and variables → Actions: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## License

[MIT](LICENSE).
