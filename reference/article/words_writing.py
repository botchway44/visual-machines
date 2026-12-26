import math, random
from collections import Counter

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}
text = open("data/data.txt").read()
total = len(text) - 4                       # 405 questions: 4 letters in, the next letter is the answer

def train(size, two_cards, order, rounds, step, seed=42):
    """Train one machine. size: numbers on a clue card. order=True: join the clue cards, False: average them."""
    groups = {}                             # questions with the same clue are worked out once (only to save time)
    for i in range(total):
        ids = [to_id[ch] for ch in text[i:i + 4]]
        ids = tuple(ids) if order else tuple(sorted(ids))
        groups.setdefault(ids, Counter())[to_id[text[i + 4]]] += 1
    width = 4 * size if order else size     # how many numbers the pool has
    random.seed(seed)
    clue_cards = [[random.uniform(-1, 1) for _ in range(size)] for _ in alphabet]
    answer_cards = [[random.uniform(-1, 1) for _ in range(width)] for _ in alphabet] if two_cards else clue_cards

    def make_pool(ids):
        if order:
            return [x for i in ids for x in clue_cards[i]]
        return [sum(clue_cards[i][d] for i in ids) / 4 for d in range(size)]

    def scores_of(pool):
        return [sum(map(float.__mul__, card, pool)) for card in answer_cards]

    for r in range(rounds):
        clue_blame = [[0.0] * size for _ in alphabet]
        answer_blame = [[0.0] * width for _ in alphabet] if two_cards else clue_blame
        for ids, answers in groups.items():
            n = sum(answers.values())
            pool = make_pool(ids)
            e = [math.exp(s) for s in scores_of(pool)]
            all_e = sum(e)
            blame = [x / all_e * n - answers[j] for j, x in enumerate(e)]
            pool_blame = [sum(map(float.__mul__, blame, column)) for column in zip(*answer_cards)]
            for j, b in enumerate(blame):   # Way 1: the answer cards
                answer_blame[j] = [x + b * y for x, y in zip(answer_blame[j], pool)]
            for position, i in enumerate(ids):   # Way 2: the clue cards
                if order:
                    mine = pool_blame[position * size:(position + 1) * size]
                else:
                    mine = [b / 4 for b in pool_blame]
                clue_blame[i] = [x + y for x, y in zip(clue_blame[i], mine)]
        for i in range(24):
            clue_cards[i] = [x - step * g / total for x, g in zip(clue_cards[i], clue_blame[i])]
            if two_cards:
                answer_cards[i] = [x - step * g / total for x, g in zip(answer_cards[i], answer_blame[i])]
        if not two_cards:
            answer_cards = clue_cards
    return clue_cards, answer_cards, make_pool, scores_of

def shares_of(scores, temperature=1):
    e = [math.exp(s / temperature) for s in scores]
    return [x / sum(e) for x in e]

def name(i):
    return {" ": "space", "\n": "new line"}.get(alphabet[i], alphabet[i])

machine = train(8, True, True, rounds=400, step=1.5)
_, _, make_pool, scores_of = machine

def scores_after(clue):
    return scores_of(make_pool([to_id[ch] for ch in clue]))

# Temperature: divide every score by it, then make the shares.
scores = scores_after("the ")
top = sorted(range(24), key=lambda j: -scores[j])[:4]
print("after 'the␣'")
print("  scores:", ", ".join("%s %.3f" % (name(j), scores[j]) for j in top))
for t in (0.5, 1, 2):
    shares = shares_of(scores, t)
    print("  temperature %-3s:" % t, ", ".join("%s %.1f%%" % (name(j), 100 * shares[j]) for j in top))

# Writing: guess, pick, add the letter to the clue, guess again.
def write(temperature=None, length=120):
    random.seed(7)                     # freezes the random picks
    out = "the "
    for _ in range(length):
        scores = scores_after(out[-4:])
        if temperature is None:        # always the biggest share
            out += alphabet[scores.index(max(scores))]
        else:
            out += random.choices(alphabet, weights=shares_of(scores, temperature))[0]
    return out.replace("\n", " ")

print()
print("always the biggest share:", write())
for t in (0.5, 1, 2):
    print("temperature %s:" % t, write(t))
