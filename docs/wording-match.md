# The words of the series, and the words on the screens

The app says things the way the "LLM from scratch" articles do. The standard name goes in brackets the first
time a term appears on a screen. Words come from the articles named in the last column.

## Card machines

| Series | App before | App now | Article |
| --- | --- | --- | --- |
| blame = share it got − share it should have got | "share, × times, − came next, = blame"; "share × times asked − times it came next" | "share it got, − share it should have got, = blame" | Who is to blame?; More text, or two cards?; both worksheets |
| the right letter | what came next | the right letter | How wrong are we?; worksheets (one worksheet hides the first letter, so "next" was wrong there) |
| Way 1: blame of the letter × pool number | "Blame for the answer cards" | "Way 1: blame for the answer cards" | Who is to blame?; Keep the order |
| pool blame = every letter's blame × its card number, added over the 24 letters | "every letter's blame is passed to the pool" | the article's sentence | The clue cards count twice |
| Way 2 = pool blame ÷ 4 (average), or the pool blame at the card's own places (joined) | "Blame for the clue cards" | "Way 2: blame for the clue cards", with the article's rule | The clue cards count twice; Keep the order |
| blame = Way 1 + Way 2 (one card for both jobs) | "What the question we followed puts on it" | "Blame from the question we followed: Way 1 + Way 2" | The clue cards count twice |
| average blame = its 405 blames added ÷ 405 | "Add up every question" | "Average the blame of all questions" | Changing the numbers |
| new number = old number − step size × average blame | "New = old − 1.5 × blame" | the article's rule, and the step size is named (learning rate) | Changing the numbers; What we built |
| change the numbers (gradient descent) | "Change every number" | "Change the numbers (gradient descent)" | Changing the numbers |
| loss = −ln(share of the right letter) (cross-entropy) | "times × −ln(its share)" | the article's rule | How wrong are we? |
| score = answer card × the pool, place by place, added (logit) | "pool × answer card" | card first, then pool | What we built; worksheets |
| share = e^score ÷ total (softmax; a share is a probability) | "e to its score, divided by the total" | share = e^score ÷ total | Keep the order; worksheets |
| clue card (embedding), answer card (output embedding) | no real name on the walks | in brackets | The real names; More text, or two cards? |
| average the cards / join the cards (concatenation): the pool | "Look up the cards, join them" | "Join the cards: the pool" / "Average the cards: the pool" | A tiny neural net; Keep the order |
| the numbers on the cards (weights, parameters); random numbers at the start | "Random weights" | "Random numbers" | A tiny neural net; Changing the numbers |
| round: all questions, then one change (epoch) | "round" | round (epoch), card machines only | The real names |
| step size (learning rate) | "step size" | step size (learning rate) | Changing the numbers |

## Attention and transformer machines

| Series | App before | App now | Article |
| --- | --- | --- | --- |
| normalise (layer normalisation): average, spread, scale, shift | rescale | normalise | Add, do not replace |
| ask, label, content (query, key, value) | no real names on the walks | in brackets | Ask, label, content |
| look score = (ask · label) ÷ √D; look share (attention weight) | "score", "shares of looking" | look score, look share, with the formula | Which letter matters?; Blame through the shares |
| pool = sum of ( look share × content ) | "the mix", "what it got" | the pool | Ask, label, content |
| input = word card + place card | "card plus place card" | the article's rule | Give every place a card |
| x = x + step(x), add, do not replace (residual) | "added back" | add, do not replace (residual connection) | Add, do not replace |
| think(x) = rule(x × grid 1) × grid 2 (feed-forward; the rule is ReLU) | "a grid, everything below 0 becomes 0, a second grid" | the article's rule | Think about what you found |
| content blame = look share × pool blame | "each looker's share × the blame it has" | the article's rule | Blame through the shares |
| pull = content · pool blame; average pull | pull; usual pull | pull; average pull | Blame through the shares |
| look score blame = look share × ( pull − average pull ) | "share × (its pull − the usual pull)" | the article's rule | Blame through the shares |
| ask blame = sum of ( look score blame × label ) ÷ √D; label blame = look score blame × ask ÷ √D | "each score blame × that label" | the article's rule | Blame through the shares |
| Adam: change = step size × (average blame ÷ usual size); new = old − change | "move = step × average ÷ √squares" | the article's words | More text, or two cards? |
| one change after a group of questions (iteration; the group is a batch) | "round" | round (iteration), never epoch: a round does not always read all the practice | The real names; Every word asks |

## Where the two differ in substance

- **Repeated questions.** The walk follows one question, asked once, in the order of the text, as the articles do.
  Inside, the training joins questions with the same clue to save work. The totals are the same.
- **Adam.** The article averages all rounds equally, to keep the sums easy, and says that the real Adam counts
  the newest most. The app shows the real one, with 0.9 and 0.999.
