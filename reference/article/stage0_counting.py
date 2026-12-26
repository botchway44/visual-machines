import random
from collections import Counter, defaultdict

random.seed(42)

# How to choose the next letter. Try each one and compare the text you get:
#   "most_common"  always the top letter
#   "weighted"     random, but common letters are picked more often
#   "random"       any letter that ever followed, all equally likely
STRATEGY = "most_common"

text = open("data/data.txt").read()

# For each letter, count which letters came right after it.
after = defaultdict(Counter)
for current, following in zip(text, text[1:]):
    after[current][following] += 1

# Write text: start at 't' and pick each next letter with the chosen strategy.
letter = "t"
output = letter
for _ in range(30):
    options = after[letter]
    if STRATEGY == "most_common":
        letter = options.most_common(1)[0][0]
    elif STRATEGY == "weighted":
        letter = random.choices(list(options), weights=options.values())[0]
    else:
        letter = random.choice(list(options))
    output += letter

print(output)
