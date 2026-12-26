# Contributing

Issues and pull requests are welcome.

- **Say what a reader will see.** The site is for people learning how these models work, so use short, plain words.
- **A new lesson or architecture should be data.** Add a JSON file in `public/lessons/` or `lib/recipes/`. Code should not name a particular model or lesson.
- **Keep the numbers true.** What the screen shows must be what the engine computes. `pnpm check:articles` compares it with the articles.
- **Do not commit model weights** from other people. Add an entry to `public/models.json` with the licence instead.
- Before opening a pull request, run `pnpm typecheck`, `pnpm test`, `pnpm check:articles` and `pnpm build`.

A security problem? Please use the repository's private vulnerability report, not a public issue.
