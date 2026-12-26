import math, random

# --- the stories (the same code as stories.py) ---
PETS = ["cat", "dog", "hen", "pig", "rat", "ant"]
THINGS = ["sun", "mat", "bed", "hat", "cup", "pot"]
LOOKS = ["red", "soft", "old", "new", "big", "hot"]

def pet_story(r, between):
    pet = r.choice(PETS)
    words = ["the", pet, "is", "here", "."]
    for _ in range(between):
        words += ["the", r.choice(THINGS), "was", r.choice(LOOKS), "."]
    return words + ["we", "fed", "the"], pet

# --- the words ---
WORDS = ["-"] + sorted(set(PETS + THINGS + LOOKS + ["the", "is", "here", ".", "was", "we", "fed"]))
ID = {w: i for i, w in enumerate(WORDS)}     # "-" means: no word here
V = len(WORDS)
D = 8                                        # numbers on a card
LONGEST = 23                                 # words in the longest story

def make(r, how_many, betweens):
    stories = []
    for _ in range(how_many):
        words, pet = pet_story(r, r.choice(betweens))
        stories.append(([ID[w] for w in words], ID[pet]))
    return stories

r = random.Random(1)
practice = make(r, 120, [0, 1])              # 0 or 1 sentences between the pet and the question
same = make(r, 100, [0, 1])                  # new stories, same distance
far = make(r, 100, [3])                      # new stories, 3 sentences between

def dot(a, b):
    return sum(map(float.__mul__, a, b))

def softmax(scores):
    m = max(scores)                          # taking away the biggest changes no share
    e = [math.exp(s - m) for s in scores]
    t = sum(e)
    return [x / t for x in e]

class Machine:
    def __init__(self, kind, seed, step):
        r = random.Random(seed)
        rnd = lambda: r.uniform(-0.5, 0.5)
        self.kind, self.step = kind, step
        width = LONGEST * D if kind == "joined" else D
        self.cards = [[rnd() for _ in range(D)] for _ in range(V)]
        self.answers = [[rnd() for _ in range(width)] for _ in range(V)]
        # three grids of D x D: ask, label, content
        self.grids = [[[rnd() for _ in range(D)] for _ in range(D)] for _ in range(3)]

    def times_grid(self, grid):              # every word's card x one grid
        return [[dot(card, column) for column in zip(*grid)] for card in self.cards]

    def round(self, stories, learn):
        """Guess every story. If learn is true, change every number once."""
        kind, cards, answers = self.kind, self.cards, self.answers
        if kind == "attention":
            ask, label, content = [self.times_grid(g) for g in self.grids]
        zero = lambda rows, n: [[0.0] * n for _ in range(rows)]
        card_blame, answer_blame = zero(V, D), zero(V, len(answers[0]))
        ask_blame, label_blame, content_blame = zero(V, D), zero(V, D), zero(V, D)
        right = 0
        for ids, y in stories:
            # 1. the pool
            if kind == "joined":
                ids = [0] * (LONGEST - len(ids)) + ids
                pool = [x for i in ids for x in cards[i]]
            elif kind == "average":
                pool = [sum(column) / len(ids) for column in zip(*[cards[i] for i in ids])]
            else:
                q = ask[ids[-1]]             # the last word asks
                looks = softmax([dot(q, label[i]) for i in ids])
                pool = [dot(looks, column) for column in zip(*[content[i] for i in ids])]
            # 2. guess
            shares = softmax([dot(a, pool) for a in answers])
            right += shares.index(max(shares)) == y
            if not learn:
                continue
            # 3. blame (the next article shows where these lines come from)
            shares[y] -= 1
            pool_blame = [dot(shares, column) for column in zip(*answers)]
            for j, b in enumerate(shares):
                answer_blame[j] = [x + b * p for x, p in zip(answer_blame[j], pool)]
            if kind == "joined":
                for place, i in enumerate(ids):
                    part = pool_blame[place * D:(place + 1) * D]
                    card_blame[i] = [x + p for x, p in zip(card_blame[i], part)]
            elif kind == "average":
                for i in ids:
                    card_blame[i] = [x + p / len(ids) for x, p in zip(card_blame[i], pool_blame)]
            else:
                pull = [dot(content[i], pool_blame) for i in ids]
                usual = dot(looks, pull)
                a = ids[-1]
                for share, i, p in zip(looks, ids, pull):
                    sb = share * (p - usual)
                    content_blame[i] = [x + share * b for x, b in zip(content_blame[i], pool_blame)]
                    ask_blame[a] = [x + sb * b for x, b in zip(ask_blame[a], label[i])]
                    label_blame[i] = [x + sb * b for x, b in zip(label_blame[i], q)]
        if learn:
            n, step = len(stories), self.step
            if kind == "attention":
                for grid, wb in zip(self.grids, (ask_blame, label_blame, content_blame)):
                    for i in range(V):       # the part that goes on to the cards
                        card_blame[i] = [x + dot(row, wb[i]) for x, row in zip(card_blame[i], grid)]
                    grid_blame = [[sum(cards[i][a] * wb[i][b] for i in range(V)) for b in range(D)] for a in range(D)]
                    for a in range(D):
                        grid[a] = [x - step * g / n for x, g in zip(grid[a], grid_blame[a])]
            for i in range(V):
                cards[i] = [x - step * g / n for x, g in zip(cards[i], card_blame[i])]
                answers[i] = [x - step * g / n for x, g in zip(answers[i], answer_blame[i])]
        return 100 * right / len(stories)

def run(kind, step, stops, seeds=(1, 2, 3, 4, 5)):
    print("%s machine, step size %s" % (kind, step), flush=True)
    for seed in seeds:
        machine = Machine(kind, seed, step)
        done, line = 0, "  random start %d:" % seed
        for stop in stops:
            for _ in range(stop - done):
                machine.round(practice, True)
            done = stop
            line += "  after %d rounds: same distance %3.0f, new distance %3.0f |" % (
                stop, machine.round(same, False), machine.round(far, False))
        print(line, flush=True)

# How many numbers does each machine have?
for kind in ("joined", "average", "attention"):
    m = Machine(kind, 1, 1.0)
    numbers = sum(map(len, m.cards)) + sum(map(len, m.answers))
    if kind == "attention":
        numbers += sum(len(row) for grid in m.grids for row in grid)
    print("%s machine: %d numbers" % (kind, numbers))
print()

# One trained machine (random start 1, 100 rounds): where does it look in the far stories?
machine = Machine("attention", 1, 1.0)
for _ in range(100):
    machine.round(practice, True)
ask, label = machine.times_grid(machine.grids[0]), machine.times_grid(machine.grids[1])
pet_ids = [ID[p] for p in PETS]
more, others = 0, []
for ids, y in far:
    looks = softmax([dot(ask[ids[-1]], label[i]) for i in ids])
    share = sum(s for s, i in zip(looks, ids) if i in pet_ids)
    if share > 0.5:
        more += 1
    else:
        others.append((WORDS[y], share, machine.round([(ids, y)], False) == 100))
print("far stories where the pet got more than half of the look share: %d of %d" % (more, len(far)))
if others:
    print("the other %d stories: pets %s, pet share %.1f%% to %.1f%%, answered right: %d"
          % (len(others), ", ".join(sorted({p for p, _, _ in others})),
             100 * min(x for _, x, _ in others), 100 * max(x for _, x, _ in others),
             sum(ok for _, _, ok in others)))
print()
print("right answers out of 100 (guessing a pet by luck: about 17)")
run("joined", 0.5, [100])
run("average", 1.0, [100, 600])
run("attention", 1.0, [100, 600])
print()
print("the average again, with bigger steps")
run("average", 2.0, [100])
run("average", 3.0, [100])
