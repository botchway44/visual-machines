# A small transformer that writes Christmas messages, one word at a time. Plain Python, no libraries.
# It uses the same machine as write_and_answer.py; only the words and the practice text differ.
# Run:  python3 training/christmas.py SEED     (writes the practice text and the lesson file)
import json, os, random, sys
import write_and_answer as w

HERE = os.path.dirname(os.path.abspath(__file__))
LESSONS = os.path.join(HERE, "..", "public", "lessons")

# Every message the machine may practise is written here, in groups that share a shape.
GROUPS = [
    ["merry christmas", "happy christmas", "happy holidays", "a happy new year to you"],
    ["merry christmas to you and your family", "happy holidays to you and yours", "happy christmas , dear friend",
     "merry christmas , mum", "merry christmas , dad", "merry christmas , grandma", "happy holidays , dear teacher"],
    ["i wish you %s" % x for x in ["joy and peace", "love and laughter", "a warm and happy home", "a bright new year",
                                   "a peaceful christmas", "good health and much joy"]],
    ["may your %s be full of %s" % (a, b) for a in ["home", "heart", "day", "table", "year"]
                                          for b in ["joy", "love", "peace", "light", "laughter"]],
    ["have a %s %s" % (a, b) for a in ["warm", "happy", "bright", "peaceful"] for b in ["christmas", "holiday", "new year"]],
    ["thank you for your %s this year" % x for x in ["love", "kindness", "help", "friendship"]],
    ["santa says you were very good this year", "santa says the sleigh is ready", "santa and the elves send you love",
     "santa and the elves wish you joy", "ho ho ho , merry christmas", "the reindeer and i wish you a happy christmas"],
    ["we miss you and send our love", "you make our christmas bright", "it is good to have a friend like you",
     "sending you a big warm hug"],
]
SENTENCES = [m + " ." for g in GROUPS for m in g]
WORDS = sorted({word for s in SENTENCES for word in s.split()})
w.WORDS, w.word_id, w.WINDOW = WORDS, {x: i for i, x in enumerate(WORDS)}, 16

def sentence(r):                            # every group is as likely, however many messages it has
    return r.choice(r.choice(GROUPS)) + " ."

def card(r):
    """A greeting card: one or more messages, cut to what the machine can read at once."""
    words = []
    while len(words) <= w.WINDOW:
        words += sentence(r).split()
    words = words[: w.WINDOW + 1]
    return words

def writes_well(m, starts=("merry", "happy", "i", "may", "have", "thank", "santa", "we", "you", "sending")):
    """Out of 100: starts that are finished as one of the messages above."""
    good = 0
    for start in starts:
        said = w.write(m, start, 12).split(" . ")[0] + " ."
        good += said in SENTENCES
    return 100 * good / len(starts)

if __name__ == "__main__":
    seed = int(sys.argv[1])
    r = random.Random(seed)
    text = [w.guesses_of(card(r)) for _ in range(9000)]
    with open(os.path.join(LESSONS, "christmas-practice.txt"), "w") as f:
        f.write("Every message the Christmas machine practised on, written for it by hand.\n\n" + "\n".join(SENTENCES) + "\n")
    m = w.Machine(seed, 2, True, True)
    print(len(WORDS), "words,", len(SENTENCES), "messages,", m.size(), "parameters", flush=True)
    for part in range(10):
        m.train(seed + part, text, 600, 0.006 if part < 6 else 0.002)
        print("step %5d  writes %5.1f   %s" % (600 * (part + 1), writes_well(m), w.write(m, "merry", 10)), flush=True)
        made = w.export(m)
        made.update(id="christmas-messages", name="Christmas message writer (words)",
                    line="It writes short Christmas messages, one word at a time.",
                    about="Two blocks. It practised only on the messages in its practice file.",
                    start="merry christmas", practice="/lessons/christmas-practice.txt")
        with open(os.path.join(HERE, "christmas-trained.json"), "w") as f:
            json.dump({"lesson": "Christmas messages", "machines": [made]}, f, separators=(",", ":"))
