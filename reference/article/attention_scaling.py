import math, random

r = random.Random(1)
TRIES = 10000

def softmax(scores):
    m = max(scores)
    e = [math.exp(s - m) for s in scores]
    return [x / sum(e) for x in e]

print("4 words, random asks and labels with D numbers, average of %d tries" % TRIES)
for D in (2, 64, 512):
    biggest = {"not divided": 0.0, "divided": 0.0}
    passes = {"not divided": 0.0, "divided": 0.0}     # share x (1 - share)
    for _ in range(TRIES if D < 512 else 2000):
        ask = [r.gauss(0, 1) for _ in range(D)]
        scores = [sum(a * r.gauss(0, 1) for a in ask) for _ in range(4)]
        for name, divide in (("not divided", 1.0), ("divided", math.sqrt(D))):
            shares = softmax([s / divide for s in scores])
            biggest[name] += max(shares)
            passes[name] += sum(s * (1 - s) for s in shares) / 4
    n = TRIES if D < 512 else 2000
    for name in biggest:
        print("D = %3d, %-11s: biggest share %2.0f%%, share x (1 - share) %.3f"
              % (D, name, 100 * biggest[name] / n, passes[name] / n))

# One example that you can work by hand: the same four scores, divided or not.
for scores in ([12.0, 4.0, 0.0, -4.0], [1.5, 0.5, 0.0, -0.5]):
    print("scores", scores, "-> shares", ", ".join("%.1f%%" % (100 * s) for s in softmax(scores)))
