import math, random

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}

random.seed(42)
clue_cards = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]
answer_cards = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]

# Three new grids, 2 x 2, with random numbers: ask, label, content.
r = random.Random(7)
grids = {name: [[r.uniform(-1, 1) for _ in range(2)] for _ in range(2)] for name in ("ask", "label", "content")}

def times(card, grid):
    """card x grid: one 'multiply the pairs and add' for each column of the grid."""
    return [card[0] * grid[0][col] + card[1] * grid[1][col] for col in range(2)]

def softmax(scores):
    e = [math.exp(s) for s in scores]
    return [x / sum(e) for x in e]

def show(letter):
    return "space" if letter == " " else letter

for name, g in grids.items():
    print("%-8s grid: top row %6.3f, %6.3f   bottom row %6.3f, %6.3f" % (name, *g[0], *g[1]))

losses = []
for clue, answer in (("the ", "c"), ("cat ", "s")):
    cards = [clue_cards[to_id[ch]] for ch in clue]
    ask = times(cards[-1], grids["ask"])
    labels = [times(card, grids["label"]) for card in cards]
    contents = [times(card, grids["content"]) for card in cards]
    scores = [ask[0] * k[0] + ask[1] * k[1] for k in labels]
    shares = softmax(scores)
    pool = [sum(s * v[d] for s, v in zip(shares, contents)) for d in range(2)]
    guess = softmax([card[0] * pool[0] + card[1] * pool[1] for card in answer_cards])
    loss = -math.log(guess[to_id[answer]])
    losses.append(loss)

    print()
    print("clue '%s', right answer '%s'" % (clue.replace(" ", "␣"), answer))
    print("  ask of the space: %.3f, %.3f" % tuple(ask))
    for ch, k, v, s, share in zip(clue, labels, contents, scores, shares):
        print("  %-5s label %6.3f, %6.3f   content %6.3f, %6.3f   look score %6.3f   share %.1f%%"
              % (show(ch), k[0], k[1], v[0], v[1], s, 100 * share))
    top = max(range(24), key=lambda j: guess[j])
    print("  pool %.3f, %.3f   share of '%s' %.2f%%   loss %.3f   top guess '%s' %.2f%%"
          % (pool[0], pool[1], answer, 100 * guess[to_id[answer]], loss, show(alphabet[top]), 100 * guess[top]))

print()
print("average loss: %.3f" % (sum(losses) / 2))
