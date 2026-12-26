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

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}

numbers = [to_id[ch] for ch in open("data/big.txt").read()]      # 20,018 letters
practice, new = numbers[:16000], numbers[-4000:]

WINDOW, D, BATCH, HEADS = 8, 16, 32, 4     # as in "Look more than once"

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
    def __init__(self, seed, blocks, add_on, norm_on):
        r = random.Random(seed)
        self.cards = random_table(r, 24, D, 0.5)
        self.places = random_table(r, WINDOW, D, 0.5)
        self.answers = random_table(r, 24, D, 0.5)
        self.blocks = [Block(r, D, add_on, norm_on) for _ in range(blocks)]
        self.tables = [self.cards, self.places, self.answers] + [t for b in self.blocks for t in b.tables]
        self.norm_on = norm_on
        if norm_on:                         # one more normalise, before the answer cards
            self.last = (Table([[1.0] * D]), Table([[0.0] * D]))
            self.tables += list(self.last)
        self.steps = 0

    def forward(self, window):
        x = [add(self.cards.v[i], p) for i, p in zip(window, self.places.v)]
        backs = []
        for block in self.blocks:
            x, back = block.run(x)
            backs.append(back)
        back_last = lambda b: b
        if self.norm_on:
            x, back_last = normalise(x, *self.last)
        def back(x_b):
            x_b = back_last(x_b)
            for b in reversed(backs):
                x_b = b(x_b)
            for k, i in enumerate(window):
                self.cards.b[i] = add(self.cards.b[i], x_b[k])
                self.places.b[k] = add(self.places.b[k], x_b[k])
        back.shares = [b.shares for b in backs]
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

# This script trains the machine of "Add, do not replace" (2 blocks, random start 1), then writes with it.
# It takes about 1 minute on a computer, and much longer in a browser.

def step_with_cache(m, letter, place, cache):
    """Read ONE new letter. The labels and contents of the old letters are in the cache."""
    x = [add(m.cards.v[letter], m.places.v[place])]
    for block, (labels, contents) in zip(m.blocks, cache):
        y = normalise(x, *block.norms[0])[0]
        (ask,), (label,), (content,) = [times(y, g)[0] for g in block.grids]    # only for the new letter
        labels.append(label)                                                    # keep them
        contents.append(content)
        out, small = [], D // HEADS
        for a in range(0, D, small):
            b = a + small
            s = softmax([dot(ask[a:b], k[a:b]) / math.sqrt(small) for k in labels])
            out += [dot(s, c) for c in zip(*[v[a:b] for v in contents])]
        x = add_words(x, [out])
        y = normalise(x, *block.norms[1])[0]
        x = add_words(x, think(y, block.think1, block.think2)[0])
    return normalise(x, *m.last)[0][0]

def scores_of(m, word):
    return [dot(card, word) for card in m.answers.v]

def pick(scores, temperature, r):
    if temperature is None:                              # always the biggest score
        return scores.index(max(scores))
    return r.choices(range(24), weights=softmax([s / temperature for s in scores]))[0]

def write(m, start, length, temperature=None):
    """Guess, pick, add, again. The machine reads only the last 8 letters (its window)."""
    r = random.Random(7)                                 # freezes the random picks
    text = [to_id[ch] for ch in start]
    for _ in range(length):
        word = m.forward(text[-WINDOW:])[0][-1]
        text.append(pick(scores_of(m, word), temperature, r))
    return "".join(alphabet[i] for i in text).replace("\n", " ")

# Count the multiplications: a second "dot" that also counts. All our grids, looks and scores use dot.
multiplications = 0
plain_dot = dot
def counting_dot(a, b):
    global multiplications
    multiplications += len(a)
    return plain_dot(a, b)

if __name__ == "__main__":
    m = Machine(1, 2, True, True)
    print("practice loss: %.3f" % m.train(1, 500))

    # 1. The same 8 letters, two ways. Start with "t" and write 7 letters: together they fill the window.
    dot = counting_dot
    plain, cached, plain_counts, cache_counts = [to_id["t"]], [to_id["t"]], [], []
    cache, biggest_difference = [([], []) for _ in m.blocks], 0.0
    for place in range(WINDOW - 1):
        multiplications = 0
        a = scores_of(m, m.forward(plain)[0][-1])        # read everything again
        plain_counts.append(multiplications)
        multiplications = 0
        b = scores_of(m, step_with_cache(m, cached[-1], place, cache))
        cache_counts.append(multiplications)
        biggest_difference = max([biggest_difference] + [abs(u - v) for u, v in zip(a, b)])
        plain.append(a.index(max(a)))
        cached.append(b.index(max(b)))
    dot = plain_dot

    show = lambda text: "".join(alphabet[i] for i in text)
    print("\nwithout cache: %r\nwith cache:    %r" % (show(plain), show(cached)))
    print("biggest difference between the two lists of scores:", biggest_difference)
    print("letters read | multiplications without cache | with cache")
    for n, (p, c) in enumerate(zip(plain_counts, cache_counts), 1):
        print("     %d       |  %6d  |  %6d" % (n, p, c))
    print("     all     |  %6d  |  %6d" % (sum(plain_counts), sum(cache_counts)))
    numbers_kept = sum(len(v) for labels, contents in cache for v in labels + contents)
    print("numbers kept in the cache after %d letters: %d" % (len(cache[0][0]), numbers_kept))

    # 2. Past the window: the machine reads the last 8 letters, and starts its places again.
    print("\nalways the biggest score:", write(m, "the ", 60))
    for t in (0.5, 1, 2):
        print("temperature %-3s:          " % t, write(m, "the ", 60, t))
