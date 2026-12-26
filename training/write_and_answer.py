# A small transformer that both writes sentences and answers questions. Plain Python, no libraries.
# Run:  python3 training/write_and_answer.py SEED OUT.json     (about half an hour)
import json, sys
import copy, math, random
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
ACTIONS = [["sat", "on", "the", place] for place in ("mat", "bed", "box")] + [["ran", "to", "the", place] for place in ("mat", "bed", "box")]
WORDS = NAMES + PETS + [".", "?", "has", "a", "the", "sat", "ran", "on", "to", "mat", "bed", "box"]
word_id = {w: i for i, w in enumerate(WORDS)}
WINDOW, BATCH, HEADS = 18, 32, 4

# every story: two owners with two different pets. Some stories are kept away, to test on.
stories = [list(zip(o, p)) for o in permutations(NAMES, 2) for p in permutations(PETS, 2)]
random.Random(1).shuffle(stories)
practice, new = stories[:140], stories[140:]

def has(owner, pet):
    return [owner, "has", "a", pet, "."]

def told(story):
    return has(*story[0]) + has(*story[1])

def plain(r):
    """Something to read: two facts, then more about one of the pets; or just things pets do."""
    if r.random() < 0.15:
        words = []
        for _ in range(2):
            words += ["the", r.choice(PETS)] + r.choice(ACTIONS) + ["."]
        return words
    story = r.choice(practice)
    owner, pet = r.choice(story)
    more = has(owner, pet) if r.random() < 0.8 else ["the", pet] + r.choice(ACTIONS) + ["."]
    return told(story) + more

def question(story, about):
    """sam has a dog . ann has a cat . ann ? cat ."""
    owner, pet = story[about]
    return told(story) + [owner, "?", pet, "."]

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
    def __init__(self, seed, blocks, add_on, norm_on, D=16):
        r = random.Random(seed)
        self.cards = random_table(r, len(WORDS), D, 0.5)
        self.places = random_table(r, WINDOW, D, 0.5)
        self.answers = random_table(r, len(WORDS), D, 0.5)
        self.blocks = [Block(r, D, add_on, norm_on) for _ in range(blocks)]
        self.tables = [self.cards, self.places, self.answers] + [t for b in self.blocks for t in b.tables]
        self.norm_on = norm_on
        if norm_on:                         # one more normalise, before the answer cards
            self.last = (Table([[1.0] * D]), Table([[0.0] * D]))
            self.tables += list(self.last)
        self.steps = 0

    def forward(self, words):
        x = [add(self.cards.v[i], p) for i, p in zip(words, self.places.v)]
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
            for k, i in enumerate(words):
                self.cards.b[i] = add(self.cards.b[i], x_b[k])
                self.places.b[k] = add(self.places.b[k], x_b[k])
        back.shares = [b.shares for b in backs]
        return x, back

    def add_blame(self, words, answers):
        """answers says which places guess, and what is right there."""
        x, back = self.forward(words)
        x_b = [[0.0] * len(x[0]) for _ in x]
        loss = 0.0
        for i, answer in answers.items():
            shares = softmax([dot(card, x[i]) for card in self.answers.v])
            loss -= math.log(shares[answer] + 1e-12)
            shares[answer] -= 1
            x_b[i] = [dot(shares, c) for c in zip(*self.answers.v)]
            for j, bl in enumerate(shares):
                self.answers.b[j] = [u + bl * p for u, p in zip(self.answers.b[j], x[i])]
        back(x_b)
        return loss

    def train(self, seed, examples, steps, step):
        r = random.Random(seed + 100)
        for t in self.tables:                        # Adam starts with an empty memory
            t.m, t.s = [[[0.0] * len(row) for row in t.v] for _ in range(2)]
        self.steps = 0
        for _ in range(steps):
            guesses = 0
            for words, answers in r.sample(examples, min(BATCH, len(examples))):
                self.add_blame(words, answers)
                guesses += len(answers)
            self.steps += 1
            adam(self.tables, self.steps, guesses, step)

    def right(self, examples):
        """Right answers out of 100, at the last place."""
        count = 0
        for words, answers in examples:
            x = self.forward(words)[0]
            scores = [dot(card, x[len(words) - 1]) for card in self.answers.v]
            count += scores.index(max(scores)) == answers[max(answers)]
        return 100 * count / len(examples)

    def what_it_says(self, words):
        x = self.forward(words)[0]
        scores = [dot(card, x[-1]) for card in self.answers.v]
        return WORDS[scores.index(max(scores))]

    def size(self):
        return sum(len(row) for t in self.tables for row in t.v)

def guesses_of(words):
    """Every place guesses the word that comes next."""
    ids = [word_id[w] for w in words]
    return ids[:-1], {i: ids[i + 1] for i in range(len(ids) - 1)}

def answers_right(m, stories_):
    asked = [(question(s, i)[:-2], s[i][1]) for s in stories_ for i in (0, 1)]
    return 100 * sum(m.what_it_says([word_id[w] for w in words]) == pet for words, pet in asked) / len(asked)

def copies(m, stories_):
    """Out of 100: the pet said again after "<owner> has a", for stories never read in training."""
    asked = [(told(s) + [s[i][0], "has", "a"], s[i][1]) for s in stories_ for i in (0, 1)]
    return 100 * sum(m.what_it_says([word_id[w] for w in words]) == pet for words, pet in asked) / len(asked)

def write(m, words, count):
    words = words.split()
    for _ in range(count):
        words.append(m.what_it_says([word_id[w] for w in words[-WINDOW:]]))
    return " ".join(words)

def writes_well(m):
    """Out of 100: sentences after "the <pet>" that are written correctly."""
    good = 0
    for pet in PETS:
        said = write(m, "the " + pet, 5).split()
        good += said[2:6] in ACTIONS and said[6] == "."
    return 100 * good / len(PETS)

def export(m):
    t = lambda table: [[round(v, 5) for v in row] for row in table.v]
    norm = lambda pair: {"scale": t(pair[0])[0], "shift": t(pair[1])[0]}
    return {"kind": "transformer", "version": 1, "id": "write-and-answer", "name": "Transformer that writes and answers (words)",
            "line": "It writes short sentences, and answers who has which pet.",
            "about": "Two blocks. It first read many short sentences, then questions with their answers, mixed with more sentences.",
            "unit": "word", "tokens": WORDS, "window": WINDOW, "heads": HEADS, "mask": True, "everyAsks": True, "divide": True,
            "start": "sam has a dog . ann has a cat . ann ?",
            "cards": t(m.cards), "places": t(m.places), "answers": t(m.answers),
            "blocks": [{"ask": t(b.grids[0]), "label": t(b.grids[1]), "content": t(b.grids[2]), "add": True,
                        "norms": [norm(p) for p in b.norms], "think": [t(b.think1), t(b.think2)]} for b in m.blocks],
            "lastNorm": norm(m.last)}

if __name__ == "__main__":
    seed, out = int(sys.argv[1]), sys.argv[2]
    r = random.Random(seed)
    m = Machine(seed, 2, True, True)
    text = [guesses_of(plain(r)) for _ in range(12000)]
    asked = [guesses_of(question(s, i)) for s in practice for i in (0, 1)]
    def report(stage):
        print("%-22s answers %5.1f old, %5.1f new; writes %5.1f; repeats %5.1f" % (stage, answers_right(m, practice[:40]), answers_right(m, new), writes_well(m), copies(m, new)), flush=True)
        with open(out, "w") as f:
            json.dump(export(m), f, separators=(",", ":"))
    for part in range(8):                              # 1. read sentences
        m.train(seed + part, text, 1000, 0.004 if part < 6 else 0.0015)
        report("read %d" % (1000 * (part + 1)))
    mixed = asked * 8 + text[:len(asked) * 8]          # 2. questions, with sentences mixed in
    for part in range(6):
        m.train(seed + 10 + part, mixed, 400, 0.002)
        report("asked %d" % (400 * (part + 1)))
    print(write(m, "the cat", 12))
    print(write(m, "sam has a dog . ann has a cat . ann ?", 2))
