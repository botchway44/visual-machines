# Sankofa Lab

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
| `components/lab/` | The screens |
| `app/` | The pages (`/` and `/docs`) |
| `public/lessons/` | The lessons: one JSON file each, and `index.json` listing them |
| `tests/` | Tests, and the articles' numbers to compare against |

## Lessons

A lesson is data, not code. Its file in `public/lessons/` holds the title, a link to the article, and the machines: their weights, practice text and the words shown about them. To add one, write the file and name it in `index.json`; to remove one, take its name out. The training scripts that made the weights live with the articles, not here.

## Recipes

A recipe says what to do with a model's grids. The engine (`lib/recipe.ts`) knows these sums: `card`, `place`, `join`, `average`, `rescale`, `grid`, `cut`, `look`, `add` and `bend` (GELU). A new architecture built from these needs only a JSON file; one that needs a different sum needs that sum added once.

### What uses recipes today, and what does not yet

- Downloaded models (GPT-2 style) run entirely from their recipe.
- The card machines, Sankofa-8 included, make their guesses from a recipe.
- The step-by-step walk-through and training of the card machines are still written for card machines.
- The attention and transformer lesson machines still use their own code (`lib/tokens.ts`).

## Releasing

A merge to `main` deploys to Cloudflare as the `sankofa-lab` Worker at `lab.ebotwe.dev`. It needs two repository secrets, added under Settings → Secrets and variables → Actions: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
