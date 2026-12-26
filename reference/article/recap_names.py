import math, random

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}

# Two cards for every letter, 2 numbers on a card, at the random start.
random.seed(42)
clue_cards = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]
answer_cards = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]

ids = [to_id[ch] for ch in "the "]
c = to_id["c"]
STEP = 1.5

pool = [sum(clue_cards[i][d] for i in ids) / 4 for d in range(2)]
scores = [card[0] * pool[0] + card[1] * pool[1] for card in answer_cards]
e = [math.exp(s) for s in scores]
shares = [x / sum(e) for x in e]
loss = -math.log(shares[c])
blame_c = [(shares[c] - 1) * pool[d] for d in range(2)]
new_c = [answer_cards[c][d] - STEP * blame_c[d] for d in range(2)]

def two(numbers):
    return "%.3f, %.3f" % tuple(numbers)

print("embedding of t            :", two(clue_cards[to_id["t"]]))
print("output weights of c       :", two(answer_cards[c]))
print("average of the embeddings :", two(pool))
print("logit of c                : %.3f" % scores[c])
print("softmax: e^logit of c     : %.3f" % e[c])
print("         total of all 24  : %.3f" % sum(e))
print("         probability of c : %.3f / %.3f = %.4f" % (e[c], sum(e), shares[c]))
print("cross-entropy loss        : -ln(%.4f) = %.3f" % (shares[c], loss))
print("gradient of c, number 1   : %.4f x %.3f = %.3f" % (shares[c] - 1, pool[0], blame_c[0]))
print("gradient descent, number 1: %.3f - %s x (%.3f) = %.3f" % (answer_cards[c][0], STEP, blame_c[0], new_c[0]))

# Counting the parameters of our biggest machine: two cards, order, 8 numbers on a clue card.
print()
print("embeddings     : 24 x 8  =", 24 * 8)
print("output weights : 24 x 32 =", 24 * 32)
print("parameters     :", 24 * 8 + 24 * 32)
print("GPT-3 has 175 billion parameters: %.0f million times more" % (175e9 / (24 * 8 + 24 * 32) / 1e6))

# One epoch = every question read once. 405 questions.
print()
for batch in (405, 5):
    print("change the numbers after every %3d questions: %2d steps in one epoch" % (batch, math.ceil(405 / batch)))
