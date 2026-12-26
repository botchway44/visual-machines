# Saves what the course's own scripts get, so that the training room can be checked against them: the same random
# numbers, the same practice, and the same weights after some rounds of each lesson.  Run:
#     python3 training/course_check.py <the course's article folder> <its data/big.txt>
import hashlib, io, json, os, random, sys, builtins
import write_and_answer as w
import christmas as c

HERE = os.path.dirname(os.path.abspath(__file__))
ARTICLES, BIG = sys.argv[1], sys.argv[2]

def course(name):
    """The definitions of a course script, without the runs at its end."""
    with open(os.path.join(ARTICLES, name)) as f:
        source = f.read().split("\n# Part 1")[0]
    real = builtins.open
    builtins.open = lambda path, *a, **k: real(BIG if path == "data/big.txt" else path, *a, **k)
    names = {"__name__": name}
    try:
        exec(compile(source, name, "exec"), names)
    finally:
        builtins.open = real
    return names

def digest(lines):
    return hashlib.sha256("\n".join(lines).encode()).hexdigest()

def first_rows(tables):
    """The first row of every table is enough to tell two machines apart."""
    return [[float("%.11g" % v) for v in t[0]] for t in tables]

def values(tables):
    return first_rows([t.v for t in tables])

def block_order(m):
    """The tables in the order the page's test lists them."""
    out = [m.cards, m.places, m.answers]
    for b in m.blocks:
        out += b.grids + [b.think1, b.think2] + [t for pair in b.norms for t in pair]
    return out + list(m.last)

out = {}
r = random.Random(7)
out["random"] = {"random": [r.random() for _ in range(700)], "below": [r.randrange(n) for n in (1, 2, 15992, 1620) * 5],
                 "shuffle": r.sample(range(30), 30), "sample": r.sample(range(1620), 32)}

places = course("attention_places.py")
m = places["Machine"](1)
m.train(rounds=20)
out["attention-who-chased"] = first_rows([m.cards, m.place_cards, m.answers] + m.grids)

heads = course("attention_heads.py")
m = heads["Machine"](1, 4)
m.train(1, 20)
out["attention-four-heads"] = first_rows(m.tables)        # cards, places, answers, ask, label, content

write = course("transformer_write.py")
m = write["Machine"](1, 2, True, True)
m.train(1, 10)
out["transformer-write"] = values(block_order(m))

answer = course("transformer_answer.py")
text = [answer["plain"](q, i % 2) for i, q in enumerate(answer["practice"])]
m = answer["Machine"](1, 2, True, True)
m.train(1, text, 20, 0.003)
m.train(1, [answer["question"](q) for q in answer["practice"]][:30], 10, 0.001)
out["transformer-answer"] = values(block_order(m))
words = lambda ids, targets: " ".join(answer["WORDS"][i] for i in ids) + " " + answer["WORDS"][targets[max(targets)]]
out["pet-practice"] = {"sentences": digest(words(*e) for e in text),
                       "questions": digest(words(*answer["question"](q)) for q in answer["practice"]),
                       "new": digest(words(*answer["question"](q)) for q in answer["new"])}

r = random.Random(4)
sentences = [w.plain(r) for _ in range(12000)]
asked = [w.question(s, i) for s in w.practice for i in (0, 1)]
mixed = asked * 8 + sentences[:len(asked) * 8]
out["story-practice"] = {"sentences": digest(map(" ".join, sentences)), "questions": digest(map(" ".join, mixed))}
w.WORDS, w.word_id, w.WINDOW = c.WORDS, {x: i for i, x in enumerate(c.WORDS)}, 16
r = random.Random(1)
out["card-practice"] = digest(" ".join(c.card(r)) for _ in range(9000))

with open(os.path.join(HERE, "..", "tests", "fixtures", "course.json"), "w") as f:
    json.dump(out, f, separators=(",", ":"))
