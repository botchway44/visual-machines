"""Train one of the series' attention or transformer machines and save it as a file the playground can open.

    python3 playground_export.py write            # letters, 2 blocks: writes playground-write.json
    python3 playground_export.py answer           # words, answers a question about a story
    python3 playground_export.py who-chased       # words, attention with place cards
    python3 playground_export.py four-heads       # letters, attention with 4 heads

It needs only Python 3. Run it from anywhere: it looks for the training scripts next to itself, in the
folders below, or in the folder given with --scripts. The letter machines read data/big.txt, found the
same way. Each run takes about a minute.

The file format (all tables are lists of rows of numbers, D numbers on a card, V tokens):
  {"kind": "transformer", "version": 1, "id", "name", "about", "start": "text to begin with",
   "unit": "letter" | "word", "tokens": [V strings], "window": W, "heads": H,
   "mask": no token looks at a later one, "everyAsks": every token learned to ask,
   "divide": look scores are divided by the square root of D / H,
   "cards": V x D, "places": W x D or null, "answers": V x D,
   "blocks": [{"ask": D x D, "label": D x D, "content": D x D, "add": bool,
               "norms": [{"scale": [D], "shift": [D]}, {...}] or null,
               "think": [D x K, K x D] or null}, ...],
   "lastNorm": {"scale": [D], "shift": [D]} or null}
"""
import ast, json, os, random, sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))


def find(name, extra=None):
    """A script or a data file: in --scripts, next to this file, one folder down, or in this repository."""
    roots = [extra, os.getcwd(), HERE, os.path.join(HERE, ".."), os.path.join(HERE, "..", "reference")]
    for root in filter(None, roots):
        for folder in [root, os.path.join(root, "article")] + sorted(
                os.path.join(root, d) for d in os.listdir(root) if os.path.isdir(os.path.join(root, d))):
            path = os.path.join(folder, name)
            if os.path.exists(path):
                return os.path.abspath(path)
    sys.exit("Could not find %s. Give the folder that has it with --scripts FOLDER." % name)


def load(script, names=None, extra=None):
    """The imports, functions, classes and first settings of a training script, without its long runs.
    names=None keeps every top-level assignment (for scripts that hide their runs behind __main__)."""
    path = find(script, extra)
    tree = ast.parse(open(path).read())
    body, seen = [], set()
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.ClassDef)):
            body.append(node)
        elif isinstance(node, ast.Assign):
            targets = [n.id for t in node.targets for n in ast.walk(t)
                       if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)]
            if names is None or any(t in names and t not in seen for t in targets):
                body.append(node)
                seen.update(targets)
    tree.body = body
    space = {"__name__": "article"}
    before = os.getcwd()
    data = find(os.path.join("data", "big.txt"), extra)  # the scripts read "data/big.txt" from here
    os.chdir(os.path.dirname(os.path.dirname(data)))
    try:
        exec(compile(tree, path, "exec"), space)
    finally:
        os.chdir(before)
    return space


def table(t):
    rows = getattr(t, "v", t)  # the transformer scripts keep numbers in Table.v
    return [[round(x, 6) for x in row] for row in rows]


def norm(pair):
    scale, shift = pair
    return {"scale": table(scale)[0], "shift": table(shift)[0]}


def from_blocks(m, heads):
    """A Machine with .blocks, as in the transformer scripts."""
    return dict(
        cards=table(m.cards), places=table(m.places), answers=table(m.answers), heads=heads, divide=True,
        blocks=[dict(ask=table(b.grids[0]), label=table(b.grids[1]), content=table(b.grids[2]), add=b.add_on,
                     norms=[norm(p) for p in b.norms] if b.norm_on else None,
                     think=[table(b.think1), table(b.think2)]) for b in m.blocks],
        lastNorm=norm(m.last) if m.norm_on else None)


def from_attention(cards, places, answers, grids, heads):
    """One look, nothing added and no think step: the Stage 5 machines."""
    ask, label, content = [table(g) for g in grids]
    return dict(cards=table(cards), places=None if places is None else table(places), answers=table(answers),
                heads=heads, divide=True, blocks=[dict(ask=ask, label=label, content=content, add=False, norms=None, think=None)],
                lastNorm=None)


# ---------- one recipe for each machine: (description, the trained machine) ----------

def who_chased(extra=None):
    s = load("attention_places.py", {"PETS", "pairs", "practice", "new", "WORDS", "ID", "D", "PLACES"}, extra)
    random.Random(1).shuffle(s["pairs"])  # the script's own shuffle line
    s["practice"], s["new"] = s["pairs"][:20], s["pairs"][20:]
    m = s["Machine"](1)
    m.train()
    info = dict(id="attention-who-chased", name="Who chased whom (words)", unit="word", tokens=s["WORDS"],
                window=s["PLACES"], mask=False, everyAsks=False, start="the hen chased the ant . behind was the",
                about="A word machine for one kind of story. It has a card for every place, and it practised for 300 rounds on 20 pairs of animals.")
    return dict(info, **from_attention(m.cards, m.place_cards, m.answers, m.grids, 1)), s, m


def four_heads(extra=None):
    s = load("attention_heads.py", {"alphabet", "to_id", "big", "numbers", "practice", "new", "WINDOW", "D", "BATCH"}, extra)
    m = s["Machine"](1, 4)
    m.train(1, 500)
    info = dict(id="attention-four-heads", name="Four heads (letters)", unit="letter", tokens=list(s["alphabet"]),
                window=s["WINDOW"], mask=True, everyAsks=True, start="the cat ",
                about="Every letter looks back at the letters before it, four times at once. It practised 500 times on a long story file.")
    return dict(info, **from_attention(m.cards, m.place_cards, m.answers, (m.ask, m.label, m.content), 4)), s, m


def write(extra=None):
    s = load("transformer_write.py", None, extra)
    m = s["Machine"](1, 2, True, True)
    m.train(1, 500)
    info = dict(id="transformer-write", name="Transformer that writes (letters)", unit="letter",
                tokens=list(s["alphabet"]), window=s["WINDOW"], mask=True, everyAsks=True, start="the ",
                about="Two blocks: each one looks, then thinks. It practised 500 times on a long story file.")
    return dict(info, **from_blocks(m, s["HEADS"])), s, m


def answer(extra=None):
    s = load("transformer_answer_short.py", None, extra)
    m = s["Machine"](1, 2, True, True)
    s["load"](m, s["SAVED"])  # the pretrained numbers that come with the script
    m.train(1, s["examples"][:30], 300, 0.001)
    info = dict(id="transformer-answer", name="Transformer that answers (words)", unit="word", tokens=s["WORDS"],
                window=s["WINDOW"], mask=True, everyAsks=True, start="sam dog ann cat tom hen . ann ?",
                about="Two blocks. It first read many sentences, then 30 examples of a question and its answer.")
    return dict(info, **from_blocks(m, s["HEADS"])), s, m


RECIPES = {"write": write, "answer": answer, "who-chased": who_chased, "four-heads": four_heads}


def build(name, extra=None):
    model, space, machine = RECIPES[name](extra)
    return dict({"kind": "transformer", "version": 1}, **model), space, machine


if __name__ == "__main__":
    args = sys.argv[1:]
    extra = args[args.index("--scripts") + 1] if "--scripts" in args else None
    if not args or args[0] not in RECIPES:
        sys.exit(__doc__)
    print("training, please wait...")
    model = build(args[0], extra)[0]
    out = "playground-%s.json" % args[0]
    with open(out, "w") as f:
        json.dump(model, f, separators=(",", ":"))
    print("wrote %s: upload it in the playground under 'Upload or download weights'" % out)
