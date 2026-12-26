import math, random
from operator import mul

# "the dog chased the cat . behind was the ___"   The one behind is the one who chased: dog.
# Takes about half a minute on a computer, and about a minute in a browser.
PETS = ["cat", "dog", "hen", "pig", "rat", "ant"]
pairs = [(a, b) for a in PETS for b in PETS if a != b]     # 30 pairs
random.Random(1).shuffle(pairs)
practice, new = pairs[:20], pairs[20:]

def story(a, b):
    return ["the", a, "chased", "the", b, ".", "behind", "was", "the"]

WORDS = sorted(["the", "chased", ".", "behind", "was"] + PETS)
ID = {w: i for i, w in enumerate(WORDS)}
D, PLACES = 8, 9                      # numbers on a card, and how many place cards

def dot(a, b):
    return sum(map(mul, a, b))

def softmax(scores):
    m = max(scores)                   # taking away the biggest changes no share
    e = [math.exp(s - m) for s in scores]
    return [x / sum(e) for x in e]

def zeros(rows):
    return [[0.0] * D for _ in range(rows)]

class Machine:
    def __init__(self, seed, places=True, average=False):
        r = random.Random(seed)
        table = lambda rows: [[r.uniform(-0.5, 0.5) for _ in range(D)] for _ in range(rows)]
        self.places, self.average = places, average
        self.cards, self.place_cards, self.answers = table(len(WORDS)), table(PLACES), table(len(WORDS))
        self.grids = [table(D), table(D), table(D)]            # ask, label, content

    def forward(self, words):
        ids = [ID[w] for w in words]
        x = [self.cards[i] for i in ids]
        if self.places:                                        # input = word card + place card
            x = [[a + b for a, b in zip(card, place)] for card, place in zip(x, self.place_cards)]
        if self.average:
            pool = [sum(column) / len(x) for column in zip(*x)]
            looks = ask = labels = contents = None
        else:
            ask = [dot(x[-1], column) for column in zip(*self.grids[0])]      # the last word asks
            labels, contents = [[[dot(v, c) for c in zip(*g)] for v in x] for g in self.grids[1:]]
            looks = softmax([dot(ask, k) / math.sqrt(D) for k in labels])
            pool = [dot(looks, column) for column in zip(*contents)]
        shares = softmax([dot(a, pool) for a in self.answers])
        return ids, x, ask, labels, contents, looks, pool, shares

    def train(self, rounds=300, step=1.0):
        for _ in range(rounds):
            card_b, place_b, answer_b = zeros(len(WORDS)), zeros(PLACES), zeros(len(WORDS))
            grid_b = [zeros(D), zeros(D), zeros(D)]
            for a, b in practice:
                ids, x, ask, labels, contents, looks, pool, shares = self.forward(story(a, b))
                shares[ID[a]] -= 1                             # blame on each word
                pool_b = [dot(shares, column) for column in zip(*self.answers)]
                for j, bl in enumerate(shares):                # Way 1
                    answer_b[j] = [u + bl * p for u, p in zip(answer_b[j], pool)]
                if self.average:
                    x_b = [[p / len(x) for p in pool_b] for _ in x]
                else:                                          # the two roads, as before
                    root = math.sqrt(D)
                    pull = [dot(v, pool_b) for v in contents]
                    usual = dot(looks, pull)
                    score_b = [s * (p - usual) for s, p in zip(looks, pull)]
                    ask_b = [dot(score_b, column) / root for column in zip(*labels)]
                    x_b = zeros(len(x))
                    def use(which, k, blame):                  # a grid was used on the input of place k
                        for row, value in zip(grid_b[which], x[k]):
                            row[:] = [u + value * bl for u, bl in zip(row, blame)]
                        x_b[k] = [u + dot(row, blame) for u, row in zip(x_b[k], self.grids[which])]
                    use(0, len(x) - 1, ask_b)
                    for k in range(len(x)):
                        use(1, k, [score_b[k] * q / root for q in ask])
                        use(2, k, [looks[k] * p for p in pool_b])
                for k, i in enumerate(ids):                    # word card and place card get the same blame
                    card_b[i] = [u + v for u, v in zip(card_b[i], x_b[k])]
                    if self.places:
                        place_b[k] = [u + v for u, v in zip(place_b[k], x_b[k])]
            tables = [self.cards, self.place_cards, self.answers] + self.grids
            for table, blame in zip(tables, [card_b, place_b, answer_b] + grid_b):
                for row, row_b in zip(table, blame):
                    row[:] = [u - step * g / len(practice) for u, g in zip(row, row_b)]

    def right(self, some_pairs):
        """Right answers out of 100."""
        count = 0
        for a, b in some_pairs:
            shares = self.forward(story(a, b))[-1]
            count += WORDS[shares.index(max(shares))] == a
        return 100 * count / len(some_pairs)

def measure(name, step=1.0, **shape):
    print("%s, step %s" % (name, step))
    results = []
    for seed in (1, 2, 3, 4, 5):
        m = Machine(seed, **shape)
        m.train(step=step)
        results.append((m.right(practice), m.right(new)))
        print("  random start %d: practised pairs %3.0f, new pairs %3.0f" % ((seed,) + results[-1]), flush=True)
    for k, label in enumerate(("practised", "new")):
        print("  %s: lowest %.0f, highest %.0f" % (label, min(r[k] for r in results), max(r[k] for r in results)))

# Part 1: one example by hand. Cards with 2 numbers, so that you can add them.
word = {"dog": (2, 1), "chased": (0, 1), "cat": (1, 3)}
place = [(1, 0), (0, 1), (1, 1)]
for words in (["dog", "chased", "cat"], ["cat", "chased", "dog"]):
    inputs = [(word[w][0] + p[0], word[w][1] + p[1]) for w, p in zip(words, place)]
    average = [sum(column) / 3 for column in zip(*inputs)]
    # one simple look: score = the first number of the input
    looks = softmax([v[0] for v in inputs])
    pool = [sum(s * v[d] for s, v in zip(looks, inputs)) for d in range(2)]
    print("%-15s inputs %s" % (" ".join(words), inputs))
    print("    average    %.3f, %.3f" % tuple(average))
    print("    shares     %s" % ", ".join("%.3f" % s for s in looks))
    print("    looked-at pool %.3f, %.3f" % tuple(pool))
print()

# Part 2: what is the most that a machine without order can get?
both = {frozenset(p) for p in practice}
print("practised pairs: %d stories, but only %d different sets of words" % (len(practice), len(both)))
print("new pairs whose two pets were practised the other way round: %d of %d"
      % (sum((b, a) in practice for a, b in new), len(new)))
m, p = Machine(1, places=False), None
print("same pool for 'dog chased cat' and 'cat chased dog', without places: %s" %
      all(abs(u - v) < 1e-12 for u, v in zip(m.forward(story("dog", "cat"))[6], m.forward(story("cat", "dog"))[6])))
m = Machine(1, average=True)
print("same pool in the average machine, with places: %s" %
      all(abs(u - v) < 1e-12 for u, v in zip(m.forward(story("dog", "cat"))[6], m.forward(story("cat", "dog"))[6])))
print()

# Part 3: train.
measure("attention without places", places=False)
measure("attention with places")
measure("average with places", average=True)
measure("attention with places", step=2.0)

# Part 4: where does one trained machine look?
m = Machine(1)
m.train()
a, b = new[0]
words = story(a, b)
looks, shares = m.forward(words)[5], m.forward(words)[-1]
print()
print("new pair: " + " ".join(words) + " ___")
for place_number, (w, s) in enumerate(zip(words, looks), 1):
    print("  place %d %-7s look share %5.1f%%" % (place_number, w, 100 * s))
print("  guess: %s, share %.1f%%" % (WORDS[shares.index(max(shares))], 100 * max(shares)))
