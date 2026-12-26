import math, random
from operator import mul

def dot(a, b):
    return sum(map(mul, a, b))

def add(a, b):
    return [x + y for x, y in zip(a, b)]

def add_words(x, y):                        # add two lists of words, number by number
    return [add(a, b) for a, b in zip(x, y)]

def softmax(scores):
    m = max(scores)                         # taking away the biggest changes no share
    e = [math.exp(s - m) for s in scores]
    t = sum(e)
    return [x / t for x in e]

class Table:
    """A grid of numbers that training changes. b: blame. m and s: memory for Adam."""
    def __init__(self, rows):
        self.v = rows
        self.b, self.m, self.s = [[[0.0] * len(row) for row in rows] for _ in range(3)]

def random_table(r, rows, width, size):
    return Table([[r.uniform(-size, size) for _ in range(width)] for _ in range(rows)])

# Every step gives back two things: its result, and a function "back".
# back takes the blame of the result, adds blame to the step's own numbers,
# and gives back the blame of what came in.

def times(x, grid):                         # every word times a grid
    columns = list(zip(*grid.v))
    out = [[dot(word, c) for c in columns] for word in x]
    def back(out_b):
        b_columns = list(zip(*out_b))
        for row, column in zip(grid.b, zip(*x)):
            row[:] = [u + dot(column, c) for u, c in zip(row, b_columns)]
        return [[dot(row, o) for row in grid.v] for o in out_b]
    return out, back

def look(x, grids):                         # several heads, later words hidden
    (ask, back_ask), (label, back_label), (content, back_content) = [times(x, g) for g in grids]
    D = len(x[0])
    small = D // HEADS
    out, shares = [[] for _ in x], []
    for a in range(0, D, small):            # one head at a time
        b = a + small
        columns = list(zip(*[c[a:b] for c in content]))
        shares.append([])
        for i in range(len(x)):
            s = softmax([dot(ask[i][a:b], label[j][a:b]) / math.sqrt(small) for j in range(i + 1)])
            shares[-1].append(s)
            out[i] += [dot(s, c) for c in columns]
    def back(out_b):
        ask_b, label_b, content_b = [[[0.0] * D for _ in x] for _ in range(3)]
        for h, a in enumerate(range(0, D, small)):
            b = a + small
            for i, s in enumerate(shares[h]):
                pool_b = out_b[i][a:b]
                pull = [dot(content[j][a:b], pool_b) for j in range(len(s))]
                usual = dot(s, pull)
                for j, share in enumerate(s):
                    score_b = share * (pull[j] - usual) / math.sqrt(small)
                    ask_b[i][a:b] = [u + score_b * k for u, k in zip(ask_b[i][a:b], label[j][a:b])]
                    label_b[j][a:b] = [u + score_b * q for u, q in zip(label_b[j][a:b], ask[i][a:b])]
                    content_b[j][a:b] = [u + share * p for u, p in zip(content_b[j][a:b], pool_b)]
        return add_words(add_words(back_ask(ask_b), back_label(label_b)), back_content(content_b))
    back.shares = shares
    return out, back

def adam(tables, steps, count, step=0.01):
    """Take the average blame (the sum / count). Divide each blame by its usual size, then take a step. Then clear the blame."""
    fix1, fix2 = 1 - 0.9 ** steps, 1 - 0.999 ** steps
    for t in tables:
        for row, g_row, m_row, s_row in zip(t.v, t.b, t.m, t.s):
            for d, total in enumerate(g_row):
                g = total / count                   # the average blame
                m_row[d] = 0.9 * m_row[d] + 0.1 * g
                s_row[d] = 0.999 * s_row[d] + 0.001 * g * g
                row[d] -= step * (m_row[d] / fix1) / (math.sqrt(s_row[d] / fix2) + 1e-8)
                g_row[d] = 0.0

def relu(x):                                # a negative number becomes 0
    out = [[a if a > 0 else 0.0 for a in word] for word in x]
    def back(out_b):
        return [[g if a > 0 else 0.0 for a, g in zip(word, blame)] for word, blame in zip(x, out_b)]
    return out, back

def think(x, grid1, grid2, use_relu=True):  # grid, ReLU, grid, for each word alone
    h, back1 = times(x, grid1)
    back_relu = lambda b: b
    if use_relu:
        h, back_relu = relu(h)
    out, back2 = times(h, grid2)
    return out, lambda out_b: back1(back_relu(back2(out_b)))

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}

numbers = [to_id[ch] for ch in open("data/big.txt").read()]      # 20,018 letters
practice, new = numbers[:16000], numbers[-4000:]

WINDOW, D, BATCH, HEADS = 8, 16, 32, 4     # as in "Look more than once"

class Machine:
    def __init__(self, seed, kind, D=16):
        r = random.Random(seed)
        self.kind = kind                    # "none", "think", or "no relu"
        self.cards = random_table(r, 24, D, 0.5)              # word card: here, one for each letter
        self.places = random_table(r, WINDOW, D, 0.5)
        self.answers = random_table(r, 24, D, 0.5)
        self.grids = [random_table(r, D, D, 0.3) for _ in range(3)]          # ask, label, content
        self.tables = [self.cards, self.places, self.answers] + self.grids
        if kind != "none":
            self.think1 = random_table(r, D, 4 * D, 0.3)     # 16 numbers in, 64 out
            self.think2 = random_table(r, 4 * D, D, 0.3)     # 64 numbers in, 16 out
            self.tables += [self.think1, self.think2]
        self.steps = 0

    def forward(self, window):
        x = [add(self.cards.v[i], p) for i, p in zip(window, self.places.v)]
        x, back_look = look(x, self.grids)
        back_think = lambda b: b
        if self.kind != "none":
            x, back_think = think(x, self.think1, self.think2, self.kind == "think")
        def back(x_b):
            x_b = back_look(back_think(x_b))
            for k, i in enumerate(window):                    # word card and place card
                self.cards.b[i] = add(self.cards.b[i], x_b[k])
                self.places.b[k] = add(self.places.b[k], x_b[k])
        return x, back

    def add_blame(self, window, answers):
        """Every place guesses. Add the blame of this window. Give back the sum of the 8 losses."""
        x, back = self.forward(window)
        columns = list(zip(*self.answers.v))
        x_b, loss = [], 0.0
        for word, answer in zip(x, answers):
            shares = softmax([dot(card, word) for card in self.answers.v])
            loss -= math.log(shares[answer] + 1e-12)
            shares[answer] -= 1                               # blame on each score
            x_b.append([dot(shares, c) for c in columns])
            for j, bl in enumerate(shares):
                self.answers.b[j] = [u + bl * p for u, p in zip(self.answers.b[j], word)]
        back(x_b)
        return loss

    def train(self, seed, steps):
        r = random.Random(seed + 100)
        losses = []
        for _ in range(steps):
            loss = 0.0
            for _ in range(BATCH):          # 32 windows, from random places in the practice text
                s = r.randrange(len(practice) - WINDOW)
                loss += self.add_blame(practice[s:s + WINDOW], practice[s + 1:s + WINDOW + 1])
            self.steps += 1
            adam(self.tables, self.steps, BATCH * WINDOW)
            losses.append(loss / (BATCH * WINDOW))
        return sum(losses[-100:]) / 100     # practice loss, average of the last 100 steps

    def right_at_last_place(self):
        """Right answers out of 100 on new text, at the last place of each window."""
        memory, count = {}, 0
        for s in range(len(new) - WINDOW):
            window = tuple(new[s:s + WINDOW])
            if window not in memory:
                word = self.forward(window)[0][-1]
                scores = [dot(card, word) for card in self.answers.v]
                memory[window] = scores.index(max(scores))
            count += memory[window] == new[s + WINDOW]
        return 100 * count / (len(new) - WINDOW)

    def size(self):
        return sum(len(row) for t in self.tables for row in t.v)

# Part 1: by hand. One word with 2 numbers, and two small grids.
grid1 = Table([[1, 1], [-1, 1]])        # its columns are (1, -1) and (1, 1)
grid2 = Table([[2, 1], [1, 1]])         # its columns are (2, 1) and (1, 1)
one = Table([[3, 2], [-1, 0]])          # one grid that does the work of both
for word in ([1, 2], [2, 1]):
    print("word", word)
    print("  grid 1:", times([word], grid1)[0][0])
    print("  two grids, no ReLU:", think([word], grid1, grid2, False)[0][0], " one grid:", times([word], one)[0][0])
    print("  grid, ReLU, grid:  ", think([word], grid1, grid2, True)[0][0])

# Check: is the blame right? Nudge one number, and measure how much the loss moves.
m = Machine(1, "think")
window, answers = practice[:8], practice[1:9]
m.add_blame(window, answers)
print("\nblame check (calculated, measured):")
checks = ((m.think1, 3, 5), (m.think2, 7, 2), (m.grids[0], 1, 1))
calculated = [table.b[i][j] for table, i, j in checks]     # read them before we measure
for (table, i, j), blame in zip(checks, calculated):
    old = table.v[i][j]
    table.v[i][j] = old + 0.00001
    up = m.add_blame(window, answers)
    table.v[i][j] = old - 0.00001
    down = m.add_blame(window, answers)
    table.v[i][j] = old
    print("  %.6f  %.6f" % (blame, (up - down) / 0.00002))

# Part 2: machines on the big file.
# This takes about 1 minute on a computer, and much longer in a browser. The output appears at the end.
# The page's table comes from 5 random starts and all four machines: set STARTS = (1, 2, 3, 4, 5)
# and RUN = MACHINES. That takes hours in a browser.
STARTS = (1,)
STEPS = 500
MACHINES = (("no think step", "none", 16), ("with the think step", "think", 16),
            ("think step without ReLU", "no relu", 16), ("wider cards, no think step", "none", 28))
RUN = MACHINES[:2]

if __name__ == "__main__":
    for name, kind, size in RUN:
        print("\n%s: numbers that training changes: %d" % (name, Machine(1, kind, size).size()))
        for seed in STARTS:
            m = Machine(seed, kind, size)
            loss = m.train(seed, STEPS)
            print("  random start %d: practice loss %.3f, right at the last place on new text %.1f"
                  % (seed, loss, m.right_at_last_place()), flush=True)
