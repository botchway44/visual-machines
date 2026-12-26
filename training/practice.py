# Writes the "training" block of every attention and transformer machine: what the training room on the page
# practises on. Run from anywhere:  python3 training/practice.py [data/big.txt of the course]
# The letter machines of lessons 9 and 10 practise on the start of the course's long story; without the file
# given, the text already in the lesson is kept.
import json, os, random, sys
from itertools import permutations
import write_and_answer as w
import christmas as c

LESSONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "lessons")

def who_chased():                       # lesson 8: the same 20 pairs as in the course
    pets = ["cat", "dog", "hen", "pig", "rat", "ant"]
    pairs = [(a, b) for a in pets for b in pets if a != b]
    random.Random(1).shuffle(pairs)
    return ["the %s chased the %s . behind was the %s" % (a, b, a) for a, b in pairs[:20]]

def answering():                        # lesson 11: plain sentences, and 150 questions with their answers
    out = []
    for owners in permutations(w.NAMES):
        for pets in permutations(w.PETS, 3):
            six = " ".join(x for pair in zip(owners, pets) for x in pair)
            out.append([(six, who, pet) for who, pet in zip(owners, pets)])
    random.Random(1).shuffle(out)
    questions = [q for story in out[:540] for q in story]
    random.Random(2).shuffle(questions)
    # "|" marks where guessing starts: the story itself is random, so there is nothing to learn in it
    plain = ["%s . | %s %s%s ." % (six, who, "has " if i % 2 else "", pet) for i, (six, who, pet) in enumerate(questions[:600])]
    # the course's few examples after much plain text do not carry over in one mix, so there are more here
    asked = ["%s . %s ? | %s" % q for q in questions[:150]]
    return plain + asked * 2

def writing_and_answering():            # lesson 12: sentences, and both questions about every practised story
    r = random.Random(4)
    asked = [" ".join(w.question(s, i)) for s in w.practice for i in (0, 1)]
    return [" ".join(w.plain(r)) for _ in range(600)] + asked

def christmas():                        # lesson 13: greeting cards made of the practised messages
    r = random.Random(1)
    cards = []
    for _ in range(600):
        words = []
        while len(words) <= 16:
            words += r.choice(r.choice(c.GROUPS)).split() + ["."]
        cards.append(" ".join(words[:17]))
    return cards

def block(rounds, step, method="adam", batch=32, **practice):
    return dict(rounds=rounds, seed=1, step=step, batch=batch, method=method, **practice)

def add(story=None):
    # christmas.py changes the words of write_and_answer, so put them back for lessons 11 and 12
    w.WORDS = w.NAMES + w.PETS + [".", "?", "has", "a", "the", "sat", "ran", "on", "to", "mat", "bed", "box"]
    w.word_id, w.WINDOW = {x: i for i, x in enumerate(w.WORDS)}, 18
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
                made = block(100, 1.5, "plain", 2, lines=["the c", "cat s"],
                             note="These are the two questions worked out by hand in the lesson: what comes after \"the \", and after \"cat \". The lesson does not train this machine. There are only two questions, so it can learn both answers almost fully.")
            elif i == "attention-who-chased":
                made = block(300, 1.0, "plain", 20, lines=who_chased())
            elif i in ("attention-four-heads", "transformer-write"):
                text = open(story).read()[:16000] if story else m["training"]["text"]
                made = block(500, 0.01, text=text)
            elif i == "transformer-answer":
                made = block(2000, 0.005, lines=answering(),
                             note="This practice is not the same as in the lesson. There, the machine first read only sentences, and then 30 questions with their answers. Here sentences and questions are mixed from the first round, so it gets more questions: 150, each one two times. Nobody can know which owner a sentence will name, so the right guesses stay below 100%.")
            elif i == "write-and-answer":
                made = block(4000, 0.004, lines=writing_and_answering(),
                             note="The machine as it was read many more sentences, and practised for longer. Here sentences and questions are mixed from the first round. Most sentences can go on in several ways, so the right guesses stay below 100%.")
            elif i == "christmas-messages":
                made = block(1500, 0.006, lines=christmas(),
                             note="The machine as it was read many more greeting cards, and practised for longer. Nobody can know which message comes next on a card, so the right guesses stay below 100%.")
            else:
                continue
            changed = put(changed, i, made)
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
