import math, random
from collections import Counter
from operator import mul

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}

def dot(a, b):
    return sum(map(mul, a, b))

def add(a, b):
    return [x + y for x, y in zip(a, b)]

def softmax(scores):
    m = max(scores)                        # taking away the biggest changes no share
    e = [math.exp(s - m) for s in scores]
    t = sum(e)
    return [x / t for x in e]

big = open("data/big.txt").read()                      # 20,018 letters
numbers = [to_id[ch] for ch in big]
practice, new = numbers[:16000], numbers[-4000:]
WINDOW, D, BATCH = 8, 16, 32      # letters read at once, numbers on a card, windows for one change

class Machine:
    def __init__(self, seed, mask):
        r = random.Random(seed)
        table = lambda rows, width, size: [[r.uniform(-size, size) for _ in range(width)] for _ in range(rows)]
        self.mask = mask                                 # True: later letters are hidden
        self.cards = table(24, D, 0.5)                   # word card: here, one for each letter
        self.place_cards = table(WINDOW, D, 0.5)
        self.answers = table(24, D, 0.5)
        self.ask, self.label, self.content = [table(D, D, 0.3) for _ in range(3)]      # the three grids
        self.tables = [self.cards, self.place_cards, self.answers, self.ask, self.label, self.content]
        self.usual = [[[0.0] * len(row) for row in t] for t in self.tables]            # for Adam
        self.size = [[[0.0] * len(row) for row in t] for t in self.tables]             # for Adam
        self.steps = 0

    def forward(self, window):
        x = [add(self.cards[i], p) for i, p in zip(window, self.place_cards)]
        ask, label, content = [[[dot(v, column) for column in zip(*grid)] for v in x]
                               for grid in (self.ask, self.label, self.content)]
        looks, pools = [], []
        columns = list(zip(*content))
        for i in range(WINDOW):            # every letter asks
            seen = i + 1 if self.mask else WINDOW
            shares = softmax([dot(ask[i], label[j]) / math.sqrt(D) for j in range(seen)])
            looks.append(shares)
            pools.append([dot(shares, column) for column in columns])
        return x, ask, label, content, looks, pools

    def blame(self, batch):
        """The average blame of every number, and the average loss, for a group of windows."""
        blames = [[[0.0] * len(row) for row in t] for t in self.tables]
        card_b, place_b, answer_b = blames[:3]
        loss = 0.0
        for window, answers in batch:
            x, ask, label, content, looks, pools = self.forward(window)
            pool_bs = []
            for i in range(WINDOW):                          # every place makes a guess
                shares = softmax([dot(a, pools[i]) for a in self.answers])
                loss -= math.log(shares[answers[i]] + 1e-12)
                shares[answers[i]] -= 1                      # blame on each letter
                pool_bs.append([dot(shares, column) for column in zip(*self.answers)])
                for j, bl in enumerate(shares):              # Way 1
                    answer_b[j] = [u + bl * p for u, p in zip(answer_b[j], pools[i])]
            ask_b = [[0.0] * D for _ in window]
            label_b = [[0.0] * D for _ in window]
            content_b = [[0.0] * D for _ in window]
            for i in range(WINDOW):                          # the two roads, for every letter that asked
                shares = looks[i]
                pull = [dot(content[j], pool_bs[i]) for j in range(len(shares))]
                usual = dot(shares, pull)
                for j, share in enumerate(shares):
                    score_b = share * (pull[j] - usual) / math.sqrt(D)
                    ask_b[i] = [u + score_b * k for u, k in zip(ask_b[i], label[j])]
                    label_b[j] = [u + score_b * q for u, q in zip(label_b[j], ask[i])]
                    content_b[j] = [u + share * p for u, p in zip(content_b[j], pool_bs[i])]
            # each grid: its own blame, and the blame that goes on to the inputs
            x_b = [[0.0] * D for _ in window]
            x_columns = list(zip(*x))
            for g, grid, result_b in ((3, self.ask, ask_b), (4, self.label, label_b), (5, self.content, content_b)):
                for row, column in zip(blames[g], x_columns):
                    row[:] = [u + dot(column, c) for u, c in zip(row, zip(*result_b))]
                for k in range(WINDOW):
                    x_b[k] = [u + dot(row, result_b[k]) for u, row in zip(x_b[k], grid)]
            for k, i in enumerate(window):                   # word card and place card
                card_b[i] = add(card_b[i], x_b[k])
                place_b[k] = add(place_b[k], x_b[k])
        count = len(batch) * WINDOW
        blames = [[[g / count for g in row] for row in t] for t in blames]
        return blames, loss / count

    def change(self, blames, step=0.01):
        """Adam: divide each blame by its usual size, then take a step."""
        self.steps += 1
        fix1, fix2 = 1 - 0.9 ** self.steps, 1 - 0.999 ** self.steps
        for table, blame, usual, size in zip(self.tables, blames, self.usual, self.size):
            for row, g_row, m_row, v_row in zip(table, blame, usual, size):
                for d, g in enumerate(g_row):
                    m_row[d] = 0.9 * m_row[d] + 0.1 * g
                    v_row[d] = 0.999 * v_row[d] + 0.001 * g * g
                    row[d] -= step * (m_row[d] / fix1) / (math.sqrt(v_row[d] / fix2) + 1e-8)

    def train(self, seed, steps):
        r = random.Random(seed + 100)
        losses = []
        for _ in range(steps):
            batch = []
            for _ in range(BATCH):         # 32 windows, from random places in the practice text
                s = r.randrange(len(practice) - WINDOW)
                batch.append((practice[s:s + WINDOW], practice[s + 1:s + WINDOW + 1]))
            blames, loss = self.blame(batch)
            self.change(blames)
            losses.append(loss)
        return sum(losses[-100:]) / 100    # practice loss, average of the last 100 steps

    def right_at_last_place(self):
        """Right answers out of 100 on new text, at the last place only: nothing is hidden or seen ahead."""
        memory, count = {}, 0
        for s in range(len(new) - WINDOW):
            window = tuple(new[s:s + WINDOW])
            if window not in memory:
                pool = self.forward(window)[5][-1]
                scores = [dot(a, pool) for a in self.answers]
                memory[window] = scores.index(max(scores))
            count += memory[window] == new[s + WINDOW]
        return 100 * count / (len(new) - WINDOW)

# Part 1: by hand. The clue "the " with the cards and grids of "Ask, label, content" (no place cards).
random.seed(42)
cards2 = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]
answers2 = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]
r = random.Random(7)
grids = [[[r.uniform(-1, 1) for _ in range(2)] for _ in range(2)] for _ in range(3)]
x = [cards2[to_id[ch]] for ch in "the "]
ask, label, content = [[[dot(v, column) for column in zip(*g)] for v in x] for g in grids]
names = ["t", "h", "e", "space"]
for n, q in zip(names, ask):
    print("ask of %-5s %.3f, %.3f" % (n, q[0], q[1]))
for mask in (False, True):
    print("\nlater letters hidden" if mask else "\nevery letter may look at every letter")
    print("  asks      looks at t      h      e  space    guess of the next letter")
    for i, (n, answer) in enumerate(zip(names, "he c")):
        seen = i + 1 if mask else 4
        shares = softmax([dot(ask[i], label[j]) / math.sqrt(2) for j in range(seen)])
        pool = [dot(shares, column) for column in zip(*content)]
        out = softmax([dot(a, pool) for a in answers2])
        loss = -math.log(out[to_id[answer]])
        print("  %-9s %s    right: '%s' share %.2f%%, loss %.3f" %
              (n, "".join("%6.1f%%" % (100 * s) for s in shares) + "      -" * (4 - seen),
               answer.replace(" ", "space"), 100 * out[to_id[answer]], loss))

# Part 2: train on the big file, with and without hiding the later letters.
# This takes about 1 minute on a computer (it trains three machines when STARTS has one start), and several minutes in a browser.
# The page shows 5 random starts: set STARTS = (1, 2, 3, 4, 5) to see them all (5 times longer).
STARTS = (1,)
STEPS = 500

m = Machine(1, mask=True)
print("\nnumbers that training changes:", sum(len(row) for t in m.tables for row in t))
print("questions learned from: %d steps x %d windows x %d places = %d" % (STEPS, BATCH, WINDOW, STEPS * BATCH * WINDOW))
for mask in (True, False):
    for seed in STARTS:
        m = Machine(seed, mask)
        loss = m.train(seed, STEPS)
        print("%s, random start %d: practice loss %.3f, right at the last place on new text %.1f"
              % ("later letters hidden " if mask else "later letters visible", seed, loss, m.right_at_last_place()), flush=True)

# Part 3: without hiding, how much does each place look at the very next letter (its answer)?
m = Machine(1, mask=False)
m.train(1, STEPS)
total = [0.0] * (WINDOW - 1)
for s in range(0, 800, WINDOW):                  # 100 windows of new text
    looks = m.forward(new[s:s + WINDOW])[4]
    total = [t + looks[i][i + 1] for i, t in enumerate(total)]
print("\nlater letters visible: share that places 1 to 7 give to the next letter:",
      " ".join("%.0f%%" % t for t in total))
