# Writes the "training" block of every attention and transformer machine: what the training room on the page
# practises on, following the stages of the course's scripts. Run:
#     python3 training/practice.py [data/big.txt of the course]
# The letter machines of lessons 9 and 10 practise on the course's long story, and are tested on its end; without
# the file given, what is already in the lesson is kept.
import json, os, random, sys
import christmas as c

LESSONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "lessons")

PETS = ["cat", "dog", "hen", "pig", "rat", "ant"]

def pairs():                            # lesson 8: the 30 pairs of the course, 20 to practise and 10 kept new
    all_pairs = [(a, b) for a in PETS for b in PETS if a != b]
    random.Random(1).shuffle(all_pairs)
    return all_pairs[:20], all_pairs[20:]

def chased(a, b):
    return "the %s chased the %s . behind was the %s" % (a, b, a)

def block(rounds, step, method="adam", batch=32, seed=1, **practice):
    return dict(seed=seed, batch=batch, method=method, rounds=rounds, step=step, **practice)

def made(what, **more):
    """Practice too long to write out: lib/course-practice.ts makes it, with the course's random numbers."""
    return dict(make=dict(what=what, **more))

SAME = "This is the lesson's practice: %s. Starting from random weights begins with the same numbers as the course's Python (random start 1)."

def add(story=None):
    for name in sorted(os.listdir(LESSONS)):
        if not name.endswith(".json") or name == "index.json":
            continue
        path = os.path.join(LESSONS, name)
        with open(path) as f:
            source = f.read()
        changed = source
        for m in json.loads(source)["machines"]:
            if m.get("kind") != "transformer":
                continue
            i = m["id"]
            if i == "attention-by-hand":
                made_block = block(100, 0.5, "plain", 2, lines=["the c", "cat s"],
                    note="These are the two questions worked out by hand in the lesson: what comes after \"the \", and after \"cat \". The lesson does not train this machine; the machine it trains on pet stories is a different one. The next article, about blame, changes these same numbers once, with step size 1.5, but there the look scores are divided by √2. Without that division, steps of 1.5 soon make the numbers here too large. So the step size 0.5 and the 100 rounds are chosen for this page, and the results are not the article's. There are only two questions, so it can learn both answers almost fully.")
            elif i == "attention-who-chased":
                practised, new = pairs()
                made_block = block(300, 1.0, "plain", 20, grids=0.5, lines=[chased(a, b) for a, b in practised],
                    test=[dict(name="10 new pairs", lines=[chased(a, b) for a, b in new])],
                    note=SAME % "the same 20 pairs, step size 1.0, 300 rounds")
            elif i in ("attention-four-heads", "transformer-write"):
                text = m["training"]["text"]
                whole = open(story).read() if story else None
                if whole:
                    text, test = whole[:16000], [dict(name="new text (the last 4,000 letters), at the last place", text=whole[-4000:])]
                else:
                    test = m["training"]["test"]
                made_block = block(500, 0.01, text=text, test=test,
                    note=SAME % "the first 16,000 letters of the story file, 32 windows a round, step size 0.01, 500 rounds")
            elif i == "transformer-answer":
                made_block = block(3000, 0.003, name="a lot of plain text", **made("pet-sentences"),
                    then=[dict(name="30 questions with their answers", rounds=300, step=0.001, **made("pet-questions", count=30))],
                    test=[dict(name="new stories: continues \"ann has\"", **made("pet-new-continued")),
                          dict(name="new stories: answers \"ann ?\"", **made("pet-new-questions"))],
                    note=SAME % "first 3,000 rounds of plain sentences, then 300 rounds on only 30 questions with their answers" + " Computers round the last digits differently, and over thousands of rounds this adds up, so your results can be a little different from the lesson's.")
            elif i == "write-and-answer":
                made_block = block(6000, 0.004, seed=4, part=1000, name="sentences", **made("story-sentences", count=12000, seed=4),
                    then=[dict(name="sentences, with smaller steps", rounds=2000, step=0.0015, part=1000, seed=6, **made("story-sentences", count=12000, seed=4)),
                          dict(name="questions, with sentences mixed in", rounds=2400, step=0.002, part=400, seed=10, **made("story-questions", seed=4))],
                    test=[dict(name="answers about stories never read", **made("story-new-questions"))],
                    note="These are the stages of the script that made this machine (training/write_and_answer.py, random start 4).")
            elif i == "christmas-messages":
                made_cards = made("cards", count=9000, seed=1, groups=c.GROUPS)
                made_block = block(3600, 0.006, part=600, name="greeting cards", **made_cards,
                    then=[dict(name="greeting cards, with smaller steps", rounds=2400, step=0.002, part=600, seed=6, **made_cards)],
                    note="These are the stages of the script that made this machine (training/christmas.py). Nobody can know which message comes next on a card, so the right guesses stay below 100%.")
            else:
                continue
            changed = put(changed, i, made_block)
        if changed != source:
            with open(path, "w") as f:
                f.write(changed)

def put(source, machine, made):
    """Writes the block right after the machine's "id", and leaves every other letter of the file as it was."""
    at = source.index('"id":"%s",' % machine) + len('"id":"%s",' % machine)
    end = at
    if source.startswith('"training":', at):
        end = json.JSONDecoder().raw_decode(source, at + len('"training":'))[1] + 1
    return source[:at] + '"training":%s,' % json.dumps(made, separators=(",", ":")) + source[end:]

if __name__ == "__main__":
    add(sys.argv[1] if len(sys.argv) > 1 else None)
