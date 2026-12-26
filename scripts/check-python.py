"""The Python side of the playground check. It runs the article scripts' own code (seed 42).

    python3 scripts/check-python.py --write   # rebuild presets/weights.json and presets/attention.json (a few minutes)
    python3 scripts/check-python.py           # print reference values as JSON (used by playground-check.mjs)
"""
import ast, contextlib, inspect, io, json, math, os, random, sys

sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERIES = os.path.join(ROOT, "reference")
ARTICLE = os.path.join(SERIES, "article")
OUT = os.path.join(ROOT, "lib", "presets", "weights.json")
OUT_ATTENTION = os.path.join(ROOT, "lib", "presets", "attention.json")
os.chdir(SERIES)  # the article scripts read "data/data.txt" from here


def load(script, names):
    """Only the imports, the functions and the named variables of a script, without its long runs."""
    path = os.path.join(ARTICLE, script)
    tree = ast.parse(open(path).read())
    body, seen = [], set()
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.ClassDef)):
            body.append(node)
        elif isinstance(node, ast.Assign):
            targets = [getattr(n, "id", None) for t in node.targets for n in ast.walk(t)
                       if isinstance(getattr(n, "ctx", None), ast.Store)]
            # only the first time a name is set: later lines reuse names inside long runs
            if any(t in names and t not in seen for t in targets):
                body.append(node)
                seen.update(targets)
    tree.body = body
    space = {"__name__": "article"}
    exec(compile(tree, path, "exec"), space)
    return space


def run_whole(script):
    space = {"__name__": "article"}
    path = os.path.join(ARTICLE, script)
    with contextlib.redirect_stdout(io.StringIO()):
        exec(compile(open(path).read(), path, "exec"), space)
    return space


def locals_at_return(function, *args, **kwargs):
    """Call a function and also keep the local variables it had when it returned."""
    kept = {}

    def watch(frame, event, _):
        if event == "return" and frame.f_code is function.__code__:
            kept.update(frame.f_locals)

    sys.setprofile(watch)
    try:
        result = function(*args, **kwargs)
    finally:
        sys.setprofile(None)
    return result, kept


order = load("stage3_order.py", {"alphabet", "to_id", "text", "total"})
two = load("stage3_two_cards.py", {"alphabet", "to_id", "small_text"})
stage2 = load("stage2_tiny_net.py", {"alphabet", "to_id", "id_to"})
ALPHABET, TEXT = order["alphabet"], order["text"]
TO_ID = order["to_id"]
assert TEXT == two["small_text"]


def joined(size, rounds=400):
    (loss, right, _), kept = locals_at_return(order["train"], size, True, rounds=rounds, step=1.5)
    make_pool, guess = kept["make_pool"], kept["guess"]
    clue = inspect.getclosurevars(make_pool).nonlocals["clue_cards"]
    answer = inspect.getclosurevars(guess).nonlocals["answer_cards"]
    return {"clue": clue, "answer": answer, "loss": loss, "right": right}


def averaged(two_cards, rounds=400):
    (loss, right), kept = locals_at_return(two["train"], TEXT, 2, two_cards, rounds=rounds, step=1.5)
    return {"clue": kept["clue_cards"], "answer": kept["answer_cards"] if two_cards else None,
            "loss": loss, "right": right}


def machine(name, pooling, weights, step, **extra):
    return dict(id=name, pooling=pooling, clue=weights["clue"], answer=weights["answer"], step=step,
                alphabet=ALPHABET, context=4, **extra)


def worksheet(script, two_cards):
    space = run_whole(script)
    letters = space["LETTERS"]
    random.seed(42)
    # The script's own cards: run it again only as far as its starting tables.
    fresh = load(script, {"alphabet", "all_cards", "all_clue", "all_answer", "LETTERS", "cards",
                          "clue_cards", "answer_cards", "QUESTIONS", "STEP"})
    if two_cards:
        tables = (fresh["clue_cards"], fresh["answer_cards"])
    else:
        tables = (fresh["cards"],)
    rows = [[list(table[ch]) for ch in letters] for table in tables]
    rounds, current = [], tables
    for _ in range(3):
        loss = space["find_loss"](*current)
        if two_cards:
            _, clue, _, answer = space["one_round"](*current)
            current = (clue, answer)
        else:
            current = (space["one_round"](*current)[1],)
        rounds.append({"loss": loss, "tables": [[list(t[ch]) for ch in letters] for t in current]})
    return {
        "alphabet": letters, "clue": rows[0], "answer": rows[1] if two_cards else None,
        "step": space["STEP"], "rounds": rounds,
        "questions": [{"clue": c, "answer": a} for c, a in space["QUESTIONS"]],
    }


def all_presets():
    final8, final8_start = joined(8), joined(8, 0)
    random.seed(42)
    stage2_cards = {"clue": stage2["make_cards"](2), "answer": None}
    presets = [
        machine("final-8", "join", final8, 1.5),
        machine("final-8-start", "join", final8_start, 1.5),
        machine("final-2", "join", joined(2), 1.5),
        machine("two-cards-2", "average", averaged(True), 1.5),
        machine("two-cards-2-start", "average", averaged(True, 0), 1.5),
        machine("one-card-2", "average", averaged(False), 1.5),
        machine("stage2-cards", "average", stage2_cards, 0.5),
    ]
    sheets = {"worksheet-one-card": worksheet("worksheet_one_card.py", False),
              "worksheet-two-cards": worksheet("worksheet_two_cards.py", True)}
    for name, sheet in sheets.items():
        presets.append(dict(id=name, pooling="average", context=4, alphabet=sheet["alphabet"],
                            clue=sheet["clue"], answer=sheet["answer"], step=sheet["step"],
                            questions=sheet["questions"]))
    return presets, sheets


def rounded(table):
    return None if table is None else [[round(x, 6) for x in row] for row in table]


def evaluate(model, clue_text):
    """Shares in plain Python, the same three moves as the article scripts."""
    ids = [model["alphabet"].index(ch) for ch in clue_text]
    cards = model["clue"]
    if model["pooling"] == "join":
        pool = [x for i in ids for x in cards[i]]
    else:
        pool = [sum(cards[i][d] for i in ids) / len(ids) for d in range(len(cards[0]))]
    answers = model["answer"] or model["clue"]
    e = [math.exp(sum(map(float.__mul__, card, pool))) for card in answers]
    return [x / sum(e) for x in e]


def measure(model):
    questions = model.get("questions") or [
        {"clue": TEXT[i:i + 4], "answer": TEXT[i + 4]} for i in range(len(TEXT) - 4)]
    loss, right = 0.0, 0
    for q in questions:
        shares = evaluate(model, q["clue"])
        y = model["alphabet"].index(q["answer"])
        loss -= math.log(shares[y])
        right += shares.index(max(shares)) == y
    return {"loss": loss / len(questions), "right": right, "total": len(questions)}


# ---------- attention and transformer machines ----------

def token_machines():
    """Each machine as export_weights.py saves it, plus what the script's own Python code answers."""
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    import export_weights as export

    def softmax(scores):
        top = max(scores)
        e = [math.exp(x - top) for x in scores]
        return [x / sum(e) for x in e]

    def dot(a, b):
        return sum(x * y for x, y in zip(a, b))

    machines, refs = {}, {}

    def put(rows, target):  # use the stored (rounded) numbers, so both sides compute with the same ones
        for row, new in zip(getattr(target, "v", target), rows):
            row[:] = new

    for name in export.RECIPES:
        model, space, m = export.build(name)
        machines[model["id"]] = model
        refs[model["id"]] = {}
        put(model["cards"], m.cards)
        put(model["answers"], m.answers)
        first = model["blocks"][0]
        if name == "who-chased":
            put(model["places"], m.place_cards)
            for grid, key in zip(m.grids, ("ask", "label", "content")):
                put(first[key], grid)
            texts = [space["story"](a, b) for a, b in (space["new"][0], ("dog", "cat"), ("cat", "dog"))]
            for words in texts:
                got = m.forward(words)
                refs[model["id"]][" ".join(words)] = {"looks": [[got[5]]], "final": got[6], "shares": got[7]}
            continue
        if name == "four-heads":
            put(model["places"], m.place_cards)
            for grid, key in zip((m.ask, m.label, m.content), ("ask", "label", "content")):
                put(first[key], grid)
            texts = ["".join(space["alphabet"][i] for i in space["new"][:8]), "the cat "]
            for text in texts:
                got = m.forward([space["to_id"][ch] for ch in text])
                final = got[5][-1]
                refs[model["id"]][text] = {"looks": [[head[-1] for head in got[4]]], "final": final,
                                           "shares": softmax([dot(a, final) for a in m.answers])}
            continue
        put(model["places"], m.places)
        for block, stored in zip(m.blocks, model["blocks"]):
            for grid, key in zip(block.grids, ("ask", "label", "content")):
                put(stored[key], grid)
            put(stored["think"][0], block.think1)
            put(stored["think"][1], block.think2)
            for pair, saved in zip(block.norms, stored["norms"]):
                put([saved["scale"]], pair[0])
                put([saved["shift"]], pair[1])
        put([model["lastNorm"]["scale"]], m.last[0])
        put([model["lastNorm"]["shift"]], m.last[1])
        if name == "answer":
            texts = [" ".join(space["WORDS"][i] for i in space["question"](q)[0]) for q in space["new"][:3]]
            ids = lambda text: [space["word_id"][w] for w in text.split()]
        else:
            texts = ["the ", "the cat ", "cat sat "]
            ids = lambda text: [space["to_id"][ch] for ch in text]
        for text in texts:
            x, back = m.forward(ids(text))
            refs[model["id"]][text] = {"looks": [[head[-1] for head in block] for block in back.shares],
                                       "final": x[-1], "shares": softmax([dot(a, x[-1]) for a in m.answers.v])}
    by_hand = run_whole("attention_ask_label_content.py")
    grid = by_hand["grids"]
    look = export.from_attention(by_hand["clue_cards"], None, by_hand["answer_cards"],
                                 (grid["ask"], grid["label"], grid["content"]), 1)
    look["divide"] = False  # this first article does not divide the look scores yet
    model = dict(kind="transformer", version=1, id="attention-by-hand", name="By hand: ask, label, content", unit="letter",
                 tokens=list(by_hand["alphabet"]), window=4, mask=False, everyAsks=False, start="the ",
                 about="The small example with 2 numbers. Nothing is trained: the three grids are random, so its guesses are not good.",
                 **look)
    machines[model["id"]], refs[model["id"]] = model, {}
    for clue in ("the ", "cat "):  # the same lines as the script, on its own unrounded numbers
        cards = [by_hand["clue_cards"][by_hand["to_id"][ch]] for ch in clue]
        ask = by_hand["times"](cards[-1], grid["ask"])
        labels = [by_hand["times"](c, grid["label"]) for c in cards]
        contents = [by_hand["times"](c, grid["content"]) for c in cards]
        looks = by_hand["softmax"]([dot(ask, k) for k in labels])
        final = [sum(s * v[d] for s, v in zip(looks, contents)) for d in range(2)]
        refs[model["id"]][clue] = {"looks": [[looks]], "final": final,
                                   "shares": by_hand["softmax"]([dot(c, final) for c in by_hand["answer_cards"]])}
    return machines, refs


presets, sheets = all_presets()
attention, attention_refs = token_machines()

if "--write" in sys.argv:
    models = []
    for p in presets:
        kept = {"clue": rounded(p["clue"]), "answer": rounded(p["answer"])}
        models.append((p["id"], kept))
    with open(OUT, "w") as f:
        f.write('{\n"text": %s,\n"weights": {\n' % json.dumps(TEXT))
        f.write(",\n".join('%s: %s' % (json.dumps(n), json.dumps(w, separators=(",", ":"))) for n, w in models))
        f.write("\n}\n}\n")
    print("wrote", OUT)
    with open(OUT_ATTENTION, "w") as f:
        f.write("{\n%s\n}\n" % ",\n".join(
            "%s: %s" % (json.dumps(k), json.dumps(m, separators=(",", ":"))) for k, m in attention.items()))
    print("wrote", OUT_ATTENTION)
else:
    reference = {}
    for p in presets:
        stored = dict(p, clue=rounded(p["clue"]), answer=rounded(p["answer"]))
        clues = ["the ", "he d"] if p["id"].startswith("worksheet") else ["the ", " the", "cat ", "dog ", "mat.", "   t"]
        reference[p["id"]] = {
            "clue": p["clue"], "answer": p["answer"],
            "shares": {c: evaluate(stored, c) for c in clues},
            "fullShares": {c: evaluate(p, c) for c in clues},
            "measure": measure(stored),
        }
    training = {
        "final-8-start": [joined(8, k) for k in (0, 1, 2, 5)],
        "final-2": [joined(2, k) for k in (0, 1, 2, 5)],
        "one-card-2": [averaged(False, k) for k in (0, 1, 2, 5)],
        "two-cards-2": [averaged(True, k) for k in (0, 1, 2, 5)],
    }
    scripts_say = {"final-8": joined(8), "final-2": joined(2),
                   "two-cards-2": averaged(True), "one-card-2": averaged(False)}
    print(json.dumps({
        "text": TEXT, "presets": reference, "training": training,
        "scripts": {k: {"loss": v["loss"], "right": v["right"]} for k, v in scripts_say.items()},
        "worksheets": {k: v["rounds"] for k, v in sheets.items()},
        "attention": {"machines": attention, "refs": attention_refs},
    }))
