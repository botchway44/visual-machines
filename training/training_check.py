# Saves what the course's Python gets for a few steps of training, so that the page's training can be checked
# against it number by number.  Run:  python3 training/training_check.py
import gzip, json, os, random
import write_and_answer as w
import practice

HERE = os.path.dirname(os.path.abspath(__file__))

def fill(table, rows):
    table.v = [list(row) for row in rows]

def load(made):
    """A machine of the course, holding the weights of a lesson's machine."""
    w.WORDS, w.word_id = made["tokens"], {t: i for i, t in enumerate(made["tokens"])}
    w.WINDOW, w.HEADS = made["window"], made["heads"]
    m = w.Machine(1, len(made["blocks"]), True, True, D=len(made["cards"][0]))
    fill(m.cards, made["cards"]), fill(m.places, made["places"]), fill(m.answers, made["answers"])
    for block, b in zip(m.blocks, made["blocks"]):
        for table, key in zip(block.grids, ("ask", "label", "content")):
            fill(table, b[key])
        fill(block.think1, b["think"][0]), fill(block.think2, b["think"][1])
        for pair, n in zip(block.norms, b["norms"]):
            fill(pair[0], [n["scale"]]), fill(pair[1], [n["shift"]])
    fill(m.last[0], [made["lastNorm"]["scale"]]), fill(m.last[1], [made["lastNorm"]["shift"]])
    return m

def rounded(tables):
    return [[[float("%.11g" % v) for v in row] for row in t] for t in tables]

def check(file, machine, examples, step):
    with open(os.path.join(practice.LESSONS, file)) as f:
        made = next(x for x in json.load(f)["machines"] if x["id"] == machine)
    m = load(made)
    pieces = [([w.word_id[t] for t in words], answers) for words, answers in examples(made)]
    out = {"file": file, "id": machine, "step": step, "examples": []}
    for ids, targets in pieces:
        out["examples"].append({"ids": ids, "targets": [targets.get(i, -1) for i in range(len(ids))]})
    for steps in range(1, 4):
        loss = sum(m.add_blame(ids, targets) for ids, targets in pieces)
        count = sum(len(targets) for _, targets in pieces)
        if steps == 1:
            out["loss"] = loss / count
            out["blame"] = rounded([[[g / count for g in row] for row in t.b] for t in m.tables])
        w.adam(m.tables, steps, count, step)
    out["after"] = rounded([t.v for t in m.tables])
    return out

def next_of(words):
    return words[:-1], {i: words[i + 1] for i in range(len(words) - 1)}

def answered(words):
    ids = {t: i for i, t in enumerate(w.WORDS)}
    return words[:-1], {i: ids[words[i + 1]] for i in range(len(words) - 1)}

def letters(made):
    text = made["training"]["text"]
    return [answered(list(text[at:at + 9])) for at in (0, 700, 4000)]

def words(made):
    r = random.Random(4)
    lines = [" ".join(w.plain(r)) for _ in range(600)] + [" ".join(w.question(s, i)) for s in w.practice for i in (0, 1)]
    return [answered(line.split()) for line in (lines[0], lines[-1], lines[-2])]

if __name__ == "__main__":
    made = [check("10-write-one-word-at-a-time.json", "transformer-write", letters, 0.01),
            check("12-write-and-answer.json", "write-and-answer", words, 0.004)]
    with open(os.path.join(HERE, "..", "tests", "fixtures", "training.json.gz"), "wb") as f:
        f.write(gzip.compress(json.dumps(made, separators=(",", ":")).encode(), mtime=0))
