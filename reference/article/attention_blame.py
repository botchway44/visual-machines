import math, random

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}
D, STEP = 2, 1.5
ROOT = math.sqrt(D)                      # the look scores are divided by this

random.seed(42)
cards = [[random.uniform(-1, 1) for _ in range(D)] for _ in alphabet]      # clue cards
answers = [[random.uniform(-1, 1) for _ in range(D)] for _ in alphabet]    # answer cards
r = random.Random(7)
ask_grid, label_grid, content_grid = [[[r.uniform(-1, 1) for _ in range(D)] for _ in range(D)] for _ in range(3)]
QUESTIONS = [("the ", "c"), ("cat ", "s")]

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def times(card, grid):                   # card x grid
    return [dot(card, column) for column in zip(*grid)]

def back(grid, blame):                   # the blame on a result, sent back to the card
    return [dot(row, blame) for row in grid]

def softmax(scores):
    e = [math.exp(s) for s in scores]
    return [x / sum(e) for x in e]

def show(name, values):
    print("  %-26s" % name, ", ".join("%6.3f" % v for v in values))

def forward(clue, answer):
    clue_cards = [cards[to_id[ch]] for ch in clue]
    ask = times(clue_cards[-1], ask_grid)              # the last letter asks
    labels = [times(c, label_grid) for c in clue_cards]
    contents = [times(c, content_grid) for c in clue_cards]
    looks = softmax([dot(ask, k) / ROOT for k in labels])
    pool = [sum(s * v[d] for s, v in zip(looks, contents)) for d in range(D)]
    shares = softmax([dot(card, pool) for card in answers])
    return ask, labels, contents, looks, pool, shares, -math.log(shares[to_id[answer]])

def zeros(rows):
    return [[0.0] * D for _ in range(rows)]

def blame_of(clue, answer, printing=True):
    """All the blame from one question. Nothing is changed here."""
    ask, labels, contents, looks, pool, shares, loss = forward(clue, answer)
    ids = [to_id[ch] for ch in clue]
    card_blame, answer_blame = zeros(24), zeros(24)

    letter_blame = [shares[j] - (j == to_id[answer]) for j in range(24)]
    for j in range(24):                                  # Way 1: the answer cards
        answer_blame[j] = [letter_blame[j] * p for p in pool]
    pool_blame = [dot(letter_blame, column) for column in zip(*answers)]

    pull = [dot(v, pool_blame) for v in contents]        # road 1 and road 2 start here
    average_pull = dot(looks, pull)
    score_blame = [s * (p - average_pull) for s, p in zip(looks, pull)]
    content_blames = [[s * b for b in pool_blame] for s in looks]
    ask_blame = [sum(sb * k[d] for sb, k in zip(score_blame, labels)) / ROOT for d in range(D)]
    label_blames = [[sb * a / ROOT for a in ask] for sb in score_blame]

    grid_blames = [zeros(D), zeros(D), zeros(D)]          # ask, label, content
    def use(which, grid, letter_id, blame):
        for a in range(D):
            for b in range(D):                            # grid blame = card number x result blame
                grid_blames[which][a][b] += cards[letter_id][a] * blame[b]
        card_blame[letter_id] = [x + y for x, y in zip(card_blame[letter_id], back(grid, blame))]

    use(0, ask_grid, ids[-1], ask_blame)
    for i, lb, cb in zip(ids, label_blames, content_blames):
        use(1, label_grid, i, lb)
        use(2, content_grid, i, cb)

    if printing:
        print("question '%s' -> '%s'" % (clue.replace(" ", "␣"), answer))
        show("ask of the space", ask)
        for n, ch in enumerate(clue):
            print("  %s: label %6.3f, %6.3f  content %6.3f, %6.3f  look share %5.1f%%  pull %6.3f  score blame %6.3f"
                  % (ch.replace(" ", "␣"), *labels[n], *contents[n], 100 * looks[n], pull[n], score_blame[n]))
        show("pool", pool)
        print("  share of '%s' %.2f%%, loss %.3f" % (answer, 100 * shares[to_id[answer]], loss))
        show("blame on letter " + answer, [letter_blame[to_id[answer]]])
        show("pool blame", pool_blame)
        show("average pull", [average_pull])
        for n, ch in enumerate(clue):
            ch = ch.replace(" ", "␣")
            show("content blame of " + ch, content_blames[n])
            show("label blame of " + ch, label_blames[n])
        show("ask blame", ask_blame)
        for name, g in zip(("ask", "label", "content"), grid_blames):
            show(name + " grid, top row", g[0])
            show(name + " grid, bottom row", g[1])
        for ch in clue:
            show("card blame of " + ch.replace(" ", "␣"), card_blame[to_id[ch]])
        for ch in sorted(set("t" + answer)):
            show("answer card blame of " + ch, answer_blame[to_id[ch]])
        print()
    return loss, [ask_grid, label_grid, content_grid, cards, answers], grid_blames + [card_blame, answer_blame]

def average_loss():
    return sum(forward(c, a)[6] for c, a in QUESTIONS) / len(QUESTIONS)

# 1, 2, 3: guess, loss and blame for each question. Nothing changes.
results = [blame_of(c, a) for c, a in QUESTIONS]
tables = results[0][1]
# 4 and 5: the average loss and the average blame.
print("average loss: %.4f" % ((results[0][0] + results[1][0]) / 2))
average = [[[(x + y) / 2 for x, y in zip(row1, row2)] for row1, row2 in zip(g1, g2)]
           for g1, g2 in zip(results[0][2], results[1][2])]
for name, g in zip(("ask", "label", "content"), average):
    show("average, %s grid top" % name, g[0])
    show("average, %s grid bottom" % name, g[1])

# Check: add a small number to one weight, and measure how much the average loss moves.
tiny, worst, count = 0.00001, 0.0, 0
for table, blame in zip(tables, average):
    for row, blame_row in zip(table, blame):
        for d in range(D):
            old = row[d]
            row[d] = old + tiny
            up = average_loss()
            row[d] = old - tiny
            down = average_loss()
            row[d] = old
            worst = max(worst, abs((up - down) / (2 * tiny) - blame_row[d]))
            count += 1
print("\nchecked %d numbers. biggest difference between calculated and measured blame: %.8f" % (count, worst))

def check_one(name, grid, row, col, blame):
    before = average_loss()
    grid[row][col] += 0.001
    after = average_loss()
    grid[row][col] -= 0.001
    print("add 0.001 to %s: loss %.6f -> %.6f, change %.6f; blame x 0.001 = %.6f"
          % (name, before, after, after - before, blame[row][col] * 0.001))

check_one("content grid (top left)", content_grid, 0, 0, average[2])
check_one("ask grid (top left)", ask_grid, 0, 0, average[0])

# 6: change every number once.
for table, blame in zip(tables, average):
    for row, blame_row in zip(table, blame):
        row[:] = [x - STEP * b for x, b in zip(row, blame_row)]
print("\nafter one update:")
for name, g in zip(("ask", "label", "content"), tables):
    show("%s grid, top row" % name, g[0])
    show("%s grid, bottom row" % name, g[1])
for c, a in QUESTIONS:
    _, _, _, looks, pool, shares, loss = forward(c, a)
    print("  '%s': look shares %s, share of '%s' %.2f%%, loss %.3f"
          % (c.replace(" ", "␣"), " ".join("%.1f%%" % (100 * s) for s in looks), a, 100 * shares[to_id[a]], loss))
print("average loss: %.4f" % average_loss())

# The catch: move the first three letters around, and keep the last one.
print()
for c in ("the ", "eht ", "het "):
    print("pool for '%s': %.6f, %.6f" % (c.replace(" ", "␣"), *forward(c, "c")[4]))
