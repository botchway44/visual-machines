# How is a list of pieces made? Find the pair of neighbours that comes most often, make it one piece,
# and do it again. This method is called byte pair encoding. It takes less than a second.
from collections import Counter

text = open("data/data.txt").read()
pieces = list(text)                                  # at the start: every letter is one piece
print("start: %d pieces in the file" % len(pieces))

def show(piece):
    return piece.replace(" ", "_").replace("\n", "|")

for step in range(1, 11):
    pairs = Counter(zip(pieces, pieces[1:]))         # count every pair of neighbours
    (a, b), times = pairs.most_common(1)[0]
    joined, i = [], 0
    while i < len(pieces):
        if i + 1 < len(pieces) and (pieces[i], pieces[i + 1]) == (a, b):
            joined.append(a + b)                     # the pair becomes one new piece
            i += 2
        else:
            joined.append(pieces[i])
            i += 1
    pieces = joined
    print("join %2d: '%s' (%d times), now %d pieces in the file" % (step, show(a + b), times, len(pieces)))
