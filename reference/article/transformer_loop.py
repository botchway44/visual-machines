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

def normalise(x, scale, shift):
    """For each word: take away its average, divide by its spread. Then times scale, plus shift."""
    out, kept = [], []
    for word in x:
        average = sum(word) / len(word)
        spread = math.sqrt(sum((a - average) ** 2 for a in word) / len(word) + 1e-5)
        z = [(a - average) / spread for a in word]
        kept.append((z, spread))
        out.append([g * v + s for g, v, s in zip(scale.v[0], z, shift.v[0])])
    def back(out_b):
        x_b = []
        for blame, (z, spread) in zip(out_b, kept):
            scale.b[0] = [u + g * v for u, g, v in zip(scale.b[0], blame, z)]
            shift.b[0] = add(shift.b[0], blame)
            g = [b * s for b, s in zip(blame, scale.v[0])]
            average, along = sum(g) / len(g), dot(g, z) / len(g)
            x_b.append([(a - average - v * along) / spread for a, v in zip(g, z)])
        return x_b
    return out, back

from itertools import permutations

NAMES = ["sam", "ann", "tom"]
PETS = ["cat", "dog", "hen", "pig", "rat", "ant"]

def all_stories():
    """720 stories: three owners with three different pets. Each story can ask about each of its
    three owners, so it gives three questions. The answer is the pet of the owner asked."""
    out = []
    for owners in permutations(NAMES):
        for pets in permutations(PETS, 3):
            six = [w for pair in zip(owners, pets) for w in pair]
            out.append([(six + [who], pets[owners.index(who)]) for who in NAMES])
    random.Random(1).shuffle(out)
    return out

def split_by_story():
    """Keep WHOLE stories away: 540 stories to practise (1,620 questions), 180 new ones (540 questions)."""
    grouped = all_stories()
    practice, new = [[q for story in part for q in story] for part in (grouped[:540], grouped[540:])]
    r = random.Random(2)
    r.shuffle(practice)
    r.shuffle(new)
    return practice, new

WORDS = NAMES + PETS                        # 9 words
word_id = {w: i for i, w in enumerate(WORDS)}
practice, new = [[([word_id[w] for w in words], word_id[answer]) for words, answer in part]
                 for part in split_by_story()]
WINDOW, BATCH, HEADS = 7, 32, 4

class Block:                                # one block: look, then think
    def __init__(self, r, D, add_on, norm_on):
        self.add_on, self.norm_on = add_on, norm_on
        self.grids = [random_table(r, D, D, 0.3) for _ in range(3)]      # ask, label, content
        self.think1 = random_table(r, D, 4 * D, 0.3)
        self.think2 = random_table(r, 4 * D, D, 0.3)
        self.tables = self.grids + [self.think1, self.think2]
        if norm_on:                         # a scale and a shift for every number: 1 and 0 at the start
            self.norms = [(Table([[1.0] * D]), Table([[0.0] * D])) for _ in range(2)]
            self.tables += [t for pair in self.norms for t in pair]

    def step(self, x, work, norm):
        """One step of the block: (normalise,) work, (add to what came in)."""
        y, back_norm = x, lambda b: b
        if self.norm_on:
            y, back_norm = normalise(x, *self.norms[norm])
        y, back_work = work(y)
        if self.add_on:
            y = add_words(x, y)             # x = x + step(x)
        def back(y_b):
            x_b = back_norm(back_work(y_b))
            return add_words(y_b, x_b) if self.add_on else x_b
        return y, back, back_work

    def run(self, x):
        x, back_look, work = self.step(x, lambda y: look(y, self.grids), 0)
        x, back_think, _ = self.step(x, lambda y: think(y, self.think1, self.think2), 1)
        def back(x_b):
            return back_look(back_think(x_b))
        back.shares = work.shares
        return x, back

class Machine:
    def __init__(self, seed, blocks, uses, D=16):
        r = random.Random(seed)
        self.cards = random_table(r, len(WORDS), D, 0.5)
        self.places = random_table(r, WINDOW, D, 0.5)
        self.answers = random_table(r, len(WORDS), D, 0.5)
        own = [Block(r, D, True, True) for _ in range(blocks)]          # the stored blocks
        self.blocks = own * uses                       # the order of use: the same block can come again
        self.tables = [self.cards, self.places, self.answers] + [t for b in own for t in b.tables]
        self.last = (Table([[1.0] * D]), Table([[0.0] * D]))    # one more normalise, before the answer cards
        self.tables += list(self.last)
        self.steps = 0

    def forward(self, words):
        x = [add(self.cards.v[i], p) for i, p in zip(words, self.places.v)]
        backs = []
        for block in self.blocks:
            x, back = block.run(x)
            backs.append(back)
        x, back_last = normalise(x, *self.last)
        def back(x_b):
            x_b = back_last(x_b)
            for b in reversed(backs):
                x_b = b(x_b)
            for k, i in enumerate(words):
                self.cards.b[i] = add(self.cards.b[i], x_b[k])
                self.places.b[k] = add(self.places.b[k], x_b[k])
        back.shares = [b.shares for b in backs]
        return x, back

    def add_blame(self, words, answer):
        """Only the last place guesses: the pet. Add the blame of this story, give back its loss."""
        x, back = self.forward(words)
        shares = softmax([dot(card, x[-1]) for card in self.answers.v])
        loss = -math.log(shares[answer] + 1e-12)
        shares[answer] -= 1
        x_b = [[0.0] * len(x[0]) for _ in x]
        x_b[-1] = [dot(shares, c) for c in zip(*self.answers.v)]
        for j, bl in enumerate(shares):
            self.answers.b[j] = [u + bl * p for u, p in zip(self.answers.b[j], x[-1])]
        back(x_b)
        return loss

    def train(self, seed, steps=1000, step=0.003):
        r = random.Random(seed + 100)
        for _ in range(steps):
            for words, answer in r.sample(practice, BATCH):
                self.add_blame(words, answer)
            self.steps += 1
            adam(self.tables, self.steps, BATCH, step)

    def right(self, stories):
        """Right answers out of 100."""
        count = 0
        for words, answer in stories:
            x = self.forward(words)[0]
            scores = [dot(card, x[-1]) for card in self.answers.v]
            count += scores.index(max(scores)) == answer
        return 100 * count / len(stories)

    def size(self):
        return sum(len(row) for t in self.tables for row in t.v)


# The button trains each machine from one random start, with 1,000 changes. That takes about 4 minutes
# on a computer, and much longer in a browser. The output appears at the end. The page's table comes from
# 5 random starts and 1,000, 2,000 and 3,000 changes: set STARTS = (1, 2, 3, 4, 5) and STEPS = 3000 to
# see the last column. That takes hours in a browser.
STARTS = (1,)
STEPS = 1000
MACHINES = (("one block, used once", 1, 1), ("one block, used two times", 1, 2), ("two different blocks", 2, 1))

if __name__ == "__main__":
    for name, blocks, uses in MACHINES:
        print("\n%s: numbers that training changes: %d" % (name, Machine(1, blocks, uses).size()))
        for seed in STARTS:
            m = Machine(seed, blocks, uses)
            m.train(seed, STEPS)
            print("  random start %d: right out of 100, new questions %.1f" % (seed, m.right(new)), flush=True)
