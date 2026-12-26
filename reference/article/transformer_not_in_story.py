import base64, math, random, struct, zlib
from operator import mul

def dot(a, b):
    return sum(map(mul, a, b))

def add(a, b):
    return [x + y for x, y in zip(a, b)]

def add_words(x, y):                        # add two lists of words, number by number
    return [add(a, b) for a, b in zip(x, y)]

def softmax(scores):
    m = max(scores)                         # taking away the biggest changes no share
    e = [math.exp(s - m) for s in scores]
    t = sum(e)
    return [x / t for x in e]

class Table:
    """A grid of numbers that training changes. b: blame. m and s: memory for Adam."""
    def __init__(self, rows):
        self.v = rows
        self.b, self.m, self.s = [[[0.0] * len(row) for row in rows] for _ in range(3)]

def random_table(r, rows, width, size):
    return Table([[r.uniform(-size, size) for _ in range(width)] for _ in range(rows)])

# Every step gives back two things: its result, and a function "back".
# back takes the blame of the result, adds blame to the step's own numbers,
# and gives back the blame of what came in.

def times(x, grid):                         # every word times a grid
    columns = list(zip(*grid.v))
    out = [[dot(word, c) for c in columns] for word in x]
    def back(out_b):
        b_columns = list(zip(*out_b))
        for row, column in zip(grid.b, zip(*x)):
            row[:] = [u + dot(column, c) for u, c in zip(row, b_columns)]
        return [[dot(row, o) for row in grid.v] for o in out_b]
    return out, back

def look(x, grids):                         # several heads, later words hidden
    (ask, back_ask), (label, back_label), (content, back_content) = [times(x, g) for g in grids]
    D = len(x[0])
    small = D // HEADS
    out, shares = [[] for _ in x], []
    for a in range(0, D, small):            # one head at a time
        b = a + small
        columns = list(zip(*[c[a:b] for c in content]))
        shares.append([])
        for i in range(len(x)):
            s = softmax([dot(ask[i][a:b], label[j][a:b]) / math.sqrt(small) for j in range(i + 1)])
            shares[-1].append(s)
            out[i] += [dot(s, c) for c in columns]
    def back(out_b):
        ask_b, label_b, content_b = [[[0.0] * D for _ in x] for _ in range(3)]
        for h, a in enumerate(range(0, D, small)):
            b = a + small
            for i, s in enumerate(shares[h]):
                pool_b = out_b[i][a:b]
                pull = [dot(content[j][a:b], pool_b) for j in range(len(s))]
                usual = dot(s, pull)
                for j, share in enumerate(s):
                    score_b = share * (pull[j] - usual) / math.sqrt(small)
                    ask_b[i][a:b] = [u + score_b * k for u, k in zip(ask_b[i][a:b], label[j][a:b])]
                    label_b[j][a:b] = [u + score_b * q for u, q in zip(label_b[j][a:b], ask[i][a:b])]
                    content_b[j][a:b] = [u + share * p for u, p in zip(content_b[j][a:b], pool_b)]
        return add_words(add_words(back_ask(ask_b), back_label(label_b)), back_content(content_b))
    back.shares = shares
    return out, back

def adam(tables, steps, count, step=0.01):
    """Take the average blame (the sum / count). Divide each blame by its usual size, then take a step. Then clear the blame."""
    fix1, fix2 = 1 - 0.9 ** steps, 1 - 0.999 ** steps
    for t in tables:
        for row, g_row, m_row, s_row in zip(t.v, t.b, t.m, t.s):
            for d, total in enumerate(g_row):
                g = total / count                   # the average blame
                m_row[d] = 0.9 * m_row[d] + 0.1 * g
                s_row[d] = 0.999 * s_row[d] + 0.001 * g * g
                row[d] -= step * (m_row[d] / fix1) / (math.sqrt(s_row[d] / fix2) + 1e-8)
                g_row[d] = 0.0

def relu(x):                                # a negative number becomes 0
    out = [[a if a > 0 else 0.0 for a in word] for word in x]
    def back(out_b):
        return [[g if a > 0 else 0.0 for a, g in zip(word, blame)] for word, blame in zip(x, out_b)]
    return out, back

def think(x, grid1, grid2, use_relu=True):  # grid, ReLU, grid, for each word alone
    h, back1 = times(x, grid1)
    back_relu = lambda b: b
    if use_relu:
        h, back_relu = relu(h)
    out, back2 = times(h, grid2)
    return out, lambda out_b: back1(back_relu(back2(out_b)))

def normalise(x, scale, shift):
    """For each word: take away its average, divide by its spread. Then times scale, plus shift."""
    out, kept = [], []
    for word in x:
        average = sum(word) / len(word)
        spread = math.sqrt(sum((a - average) ** 2 for a in word) / len(word) + 1e-5)
        z = [(a - average) / spread for a in word]
        kept.append((z, spread))
        out.append([g * v + s for g, v, s in zip(scale.v[0], z, shift.v[0])])
    def back(out_b):
        x_b = []
        for blame, (z, spread) in zip(out_b, kept):
            scale.b[0] = [u + g * v for u, g, v in zip(scale.b[0], blame, z)]
            shift.b[0] = add(shift.b[0], blame)
            g = [b * s for b, s in zip(blame, scale.v[0])]
            average, along = sum(g) / len(g), dot(g, z) / len(g)
            x_b.append([(a - average - v * along) / spread for a, v in zip(g, z)])
        return x_b
    return out, back

from itertools import permutations

NAMES = ["sam", "ann", "tom"]
PETS = ["cat", "dog", "hen", "pig", "rat", "ant"]

def all_stories():
    """720 stories: three owners with three different pets. Each story can ask about each of its
    three owners, so it gives three questions. The answer is the pet of the owner asked."""
    out = []
    for owners in permutations(NAMES):
        for pets in permutations(PETS, 3):
            six = [w for pair in zip(owners, pets) for w in pair]
            out.append([(six + [who], pets[owners.index(who)]) for who in NAMES])
    random.Random(1).shuffle(out)
    return out

def split_by_story():
    """Keep WHOLE stories away: 540 stories to practise (1,620 questions), 180 new ones (540 questions)."""
    grouped = all_stories()
    practice, new = [[q for story in part for q in story] for part in (grouped[:540], grouped[540:])]
    r = random.Random(2)
    r.shuffle(practice)
    r.shuffle(new)
    return practice, new

WORDS = NAMES + PETS + [".", "?", "has"]    # 12 words
word_id = {w: i for i, w in enumerate(WORDS)}
practice, new = split_by_story()
WINDOW, BATCH, HEADS = 10, 32, 4

def ids(words):
    return [word_id[w] for w in words]

# Plain text: a story, then a sentence about one owner, in one of two forms:
#     sam dog ann cat tom hen . ann cat .
#     sam dog ann cat tom hen . ann has cat .
# The story itself is random, so there is nothing to learn inside it. The machine guesses only
# from the first full stop on.
def plain(question_of_story, with_has):
    words, pet = question_of_story
    sentence = [words[6], "has", pet, "."] if with_has else [words[6], pet, "."]
    text = ids(words[:6] + ["."] + sentence)
    return text[:-1], {i: text[i + 1] for i in range(6, len(text) - 1)}

# The same story, stopped before the pet:            sam dog ann cat tom hen . ann has ___
def continue_it(question_of_story):
    words, pet = question_of_story
    return ids(words[:6] + [".", words[6], "has"]), {8: word_id[pet]}

# The same story, asked in a new form:               sam dog ann cat tom hen . ann ? ___
def question(question_of_story):
    words, pet = question_of_story
    return ids(words[:6] + [".", words[6], "?"]), {8: word_id[pet]}

class Block:                                # one block: look, then think
    def __init__(self, r, D, add_on, norm_on):
        self.add_on, self.norm_on = add_on, norm_on
        self.grids = [random_table(r, D, D, 0.3) for _ in range(3)]      # ask, label, content
        self.think1 = random_table(r, D, 4 * D, 0.3)
        self.think2 = random_table(r, 4 * D, D, 0.3)
        self.tables = self.grids + [self.think1, self.think2]
        if norm_on:                         # a scale and a shift for every number: 1 and 0 at the start
            self.norms = [(Table([[1.0] * D]), Table([[0.0] * D])) for _ in range(2)]
            self.tables += [t for pair in self.norms for t in pair]

    def step(self, x, work, norm):
        """One step of the block: (normalise,) work, (add to what came in)."""
        y, back_norm = x, lambda b: b
        if self.norm_on:
            y, back_norm = normalise(x, *self.norms[norm])
        y, back_work = work(y)
        if self.add_on:
            y = add_words(x, y)             # x = x + step(x)
        def back(y_b):
            x_b = back_norm(back_work(y_b))
            return add_words(y_b, x_b) if self.add_on else x_b
        return y, back, back_work

    def run(self, x):
        x, back_look, work = self.step(x, lambda y: look(y, self.grids), 0)
        x, back_think, _ = self.step(x, lambda y: think(y, self.think1, self.think2), 1)
        def back(x_b):
            return back_look(back_think(x_b))
        back.shares = work.shares
        return x, back

class Machine:
    def __init__(self, seed, blocks, add_on, norm_on, D=16):
        r = random.Random(seed)
        self.cards = random_table(r, len(WORDS), D, 0.5)
        self.places = random_table(r, WINDOW, D, 0.5)
        self.answers = random_table(r, len(WORDS), D, 0.5)
        self.blocks = [Block(r, D, add_on, norm_on) for _ in range(blocks)]
        self.tables = [self.cards, self.places, self.answers] + [t for b in self.blocks for t in b.tables]
        self.norm_on = norm_on
        if norm_on:                         # one more normalise, before the answer cards
            self.last = (Table([[1.0] * D]), Table([[0.0] * D]))
            self.tables += list(self.last)
        self.steps = 0

    def forward(self, words):
        x = [add(self.cards.v[i], p) for i, p in zip(words, self.places.v)]
        backs = []
        for block in self.blocks:
            x, back = block.run(x)
            backs.append(back)
        back_last = lambda b: b
        if self.norm_on:
            x, back_last = normalise(x, *self.last)
        def back(x_b):
            x_b = back_last(x_b)
            for b in reversed(backs):
                x_b = b(x_b)
            for k, i in enumerate(words):
                self.cards.b[i] = add(self.cards.b[i], x_b[k])
                self.places.b[k] = add(self.places.b[k], x_b[k])
        back.shares = [b.shares for b in backs]
        return x, back

    def add_blame(self, words, answers):
        """answers says which places guess, and what is right there."""
        x, back = self.forward(words)
        x_b = [[0.0] * len(x[0]) for _ in x]
        loss = 0.0
        for i, answer in answers.items():
            shares = softmax([dot(card, x[i]) for card in self.answers.v])
            loss -= math.log(shares[answer] + 1e-12)
            shares[answer] -= 1
            x_b[i] = [dot(shares, c) for c in zip(*self.answers.v)]
            for j, bl in enumerate(shares):
                self.answers.b[j] = [u + bl * p for u, p in zip(self.answers.b[j], x[i])]
        back(x_b)
        return loss

    def train(self, seed, examples, steps, step):
        r = random.Random(seed + 100)
        for t in self.tables:                        # Adam starts with an empty memory
            t.m, t.s = [[[0.0] * len(row) for row in t.v] for _ in range(2)]
        self.steps = 0
        for _ in range(steps):
            guesses = 0
            for words, answers in r.sample(examples, min(BATCH, len(examples))):
                self.add_blame(words, answers)
                guesses += len(answers)
            self.steps += 1
            adam(self.tables, self.steps, guesses, step)

    def right(self, examples):
        """Right answers out of 100, at the last place."""
        count = 0
        for words, answers in examples:
            x = self.forward(words)[0]
            scores = [dot(card, x[len(words) - 1]) for card in self.answers.v]
            count += scores.index(max(scores)) == answers[max(answers)]
        return 100 * count / len(examples)

    def what_it_says(self, words):
        x = self.forward(words)[0]
        scores = [dot(card, x[-1]) for card in self.answers.v]
        return WORDS[scores.index(max(scores))]

    def size(self):
        return sum(len(row) for t in self.tables for row in t.v)

# The short script. It does NOT do the pretraining. It starts from the saved numbers of the pretrained
# machine (random start 1, 3,000 changes of plain text), rounded to 4 digits. It only trains on 30
# examples. It takes about a minute on a computer, and a few minutes in a browser.
new_text = [continue_it(q) for q in new]
new_questions = [question(q) for q in new]
examples = [question(q) for q in practice]

def report(name, m, asked):
    print("  %-22s continues %5.1f, answers the question %5.1f, and says %r"
          % (name, m.right(new_text), m.right(new_questions), m.what_it_says(asked)), flush=True)

def load(m, saved):
    """Put the saved numbers into the machine, in the order of its tables."""
    raw = zlib.decompress(base64.b85decode("".join(saved.split())))
    values = iter(struct.unpack("<%di" % (len(raw) // 4), raw))
    for t in m.tables:
        for row in t.v:
            row[:] = [next(values) / 10000 for _ in row]

# The saved numbers of the pretrained machine, packed to take less room. There is nothing to read here.
SAVED = """
c-k$T1(X#x7sqGam&M(ROK~smPJtG8cZw8>ySKPgtUz0=xI>Fei@Uqq3Tv$JzTf}5@0~Me-Xu5IlF1}j(jn62Y8>b|nYemJxm<@G
$61x^a@FH`y1(PpiF3J{ymGlNggMSgm&=tz*`8-Emj`ffDEpW8m(n}VnGnZW@yX@t`oZOzMBSKR$H@nLop6^c!P9XzzI3@3P@gH@
<vNnWaazQ>T<6}oTsMJTAMJAOPjI=iJ$AWb(m2j{(99j=IIlmuT(8nPPI2ICd~~@MLv*FL<J<!8u~d$eInm`x2i-_u@4a!k^25(m
U&pBc?{9&79N;*op1NE=Mz~z}C_m-rIKP5t4|RjR9A_5KZ{W8%^p?QK+0>2`3?G|gT&`V7E>}i)?)}!~nhD$}_-F>cvB3R7TTf`5
Na;AGLmejqJ}Xj|2AMiizX(45_CW_ce}KowT+-F4=Ps8QG)iZ5oYc7;=P)`NO#9`)%>hRYdin*Jw3+A+WIT#~&LQ)A=$-_}LCQLV
H!X0{;*Yv<4_&Tr(dz^B{2D!!fv=MARggaXlEZNpg8N_ew-^5YK}Sz%_Y?Yl1MSM_Vgpw=eX0(9N8dE#9!lGMPk?)muF&(@FYpF`
ozTsG==ei#A7z!m6UJ3C9eu&`TmGknP6cEd3tT(sHHLmm_#eXm3-C7pTGPQ_?1Q!Yjk4d-Suu2e0oh(4XDsr0LoX}OC*kia_^JaR
o5A}7|2?=b<z4_e@6rFo(91H$VFzed;<*X^y^Xr;8NdU+Cg|}s<xkOTR&c-hVtpLXJ(Rvb&X~IgpML|_89qzV-_p?-bd|`xY-Y##
7Mec5#=}n!<WCFl?a*}va0G#?IAf|eFd5KmWBA#HT=S?q0sV~pzl}U&sNaPS<9N?rQZ|EjV~}wcIy;Y!eg*y=^j1Kp7r3`kUYN0x
i0mVw`#rD^kUI=H&vEt97(}0r`aRb4RRTPfp+6V8HR#Kuz_mc0Jiu+GT<>XhjU({Hz;iG(Ht~LMqCN&1GvG~QI}?0tqWueW76R{w
fXPGIH2SR$y8REl-dP-{D|l)^f2oI!`E$T-NB<%8$9r%NN0vLUdB5PR5p?ST^9TLk3E5ks$FaN*;q+4&??*=3T&8R=?`kZ4@(8%$
;LZyFO`toFwvpg}0^CvfNr8-=>6;zk@&o@AR8bY4e&IQizN-!FGx!^eJc;1n1uuUfLw@);0<Pxh`wYA`q0dWz|2=Is&_CazgD}Rz
OUBA9_?d?sLxCMdKXe9u9sC@mpKDX+aDUD_y8-$C%I`RT(q<&E@sF50!1bIyFG%~5=>07;mhnFwd>x0@8|IXC$k~zmQTkyV{C^8?
tLe*Jw5tTarO?l>$hHZ6cVjMU1^&~(ECEkB>Ng<QS?b@S3m@=Cso#P9hW545(>wU9g&qq*`v7vDfwvXNmk*tIQNM}%Ab2YQud8YA
OMMmSX8>;~x=PJ`Hu4T;E*J@3y2J6M-CFb~Jb%LXP~L^^?s0IFIlLo%;|Jar$dw4s6M?A;%uV<h$^T#TI8FdG8u0%jxTB!m0C~zX
Pt9XqjD(+6v|A59d+3Lc=(ZhWq#1L0Yv?~f#wqA;B)WLY9KDe7avQpDvpP;H^jQ`e{(#pev{^)-1%hKE_Xo%_hxXp!AB)a5Q}#PN
76x`U?aK2$d;?$Kg1;uR|IXNIMVrx#U%fv;=zTf3exu)eKXADUf+v8!pQ~>kZCAs~2lUXKcP5&5<Qw=qPhD|%?E~Fx$o~~EOOVHt
`XFfM&F(nudG9JB>jZRk5Lp%g7Y-luk>e?}M}pgjzT3rjc06Sxv++Gb*JEh^gm3Xu#(NU744^-LgQmv#WAI$&L-`yy&lk*d@D&7}
#(C*0<a$V(gXsM?Wa<z7obWXhx+iHL0Uv{)wU|CWfnIvR%U|Fr4-U=OKhwS>?R{U{I9-E$eKjZY&1eXJBX}OocsYoStDun@eFW0x
LrNQ`?Vyp3ad`y&9YnA1pi`ZDamrJno5wu&(HxHqO&JqyD7y{LH0l%J1~F#tqR+|jFa&<4gL6M^Z&2R}`p?08fV<|(Io!WQ+Bn^U
Ec(XoqU}y-#85T^+(#(e1ifhbpaD4J7#nXWuTJ@5^plGBtRXtcq;Z7~A3}d1az$vag=RVQ<{<xS>Keh{Y})1o{y6VIP2k$-8wU@W
k^d*~4M3K$(C$L}4ak?Cw*JW4iF;A_c#b@)(GTpq*28B@?&-np2d=~59ZO$V(z~be3cquqc?@39@T~bv-?c#6>;X1CbUkUen6eV^
u@Iyu81E6Z8IK&7xsOFJ0kl7a9FO4b2)xxq7p>vxM{s69{_mmFma*;)&;2QH51vTyj6j!l;CCHueZiL%-ulABR&;O^xU=Bh4eh(!
CF6Pc`kDJJ@D>MWS9BDi^%*$+LFW1B;3RDWX|okxc2M>U&ogN^lXs~Jyk%x=ou=LozS2N9hI?!9Ek!;L>SNJaAbRCf;J7GX35_@4
ssQd$z<-9%1K^yfegl3nwD(fK96rjc?~wfsuoc1AADCXi&xGed=7Raa_lKu9z%-+;g5B$uwCFK2w7TluW=v!UegOXgb<#73U!%XO
O2_c+3GN%*YXS30clv0D#u&6T|NQ9IX&dl#=Kd{s{-f+N@B3-!?4X@5`hSH!CesID)R*ScH?Ix6eDb$(wwtyeks%jt18DPzdp*YB
F6hjnUTebMz^;LZ<M6bNapEAucIMuz@X-prmFB*Tvf1!*0vY;4H=EXFz;^>*ajw$fiJ<Kh#?b@d79h)Q`e+w=TMkd#;o$<jS4J5-
q2<s0w@_QVoqlKY;cv7l!CL1q<0}Vz{|SG5CY*f07K6vR=q?3qZ-8?#<=M4Pgr5l7?uI{&y{VM7rrlHSx6o-Z$wa#{l$~Xc^G9Ew
gKRE&NB?;Ma{%1C;r}Rdy$5dveOu|%qtM+5&Zpqe_jxBeyFve-hi8VCqdv+9j>nAmTiT}pTbef8&`ksQsQ_Pn_%B(ffO`ToHGk%U
Rx}8v(>@B_E(G=@G_%0-BA$!E-&@|ZWxz+kdt>nb1??WdRRpIm`gsVwm)vK8qc;6og?@SopMLOA0N&p~Baym;;J84$F|_Xn?LN@i
MtM#zTjLj`&Ck$1racV!PJn9}by`>c0qxts?&E5S%v;gZ6za-r9|7L1+%*?zyrw|TE0U4Ep9lN^>XN}V4H{Z+AJAHl@)%^hL|rw?
8>5%G(pjL*5Bfe|V+>RSPY=rL^4t=90rb&D`uRuTp70In4IcIH7+_vNJ63B{#&iyze`X9e1xGV@%>=Dh&|Sv;9C8mtKH<6>WAi{P
G{1%KAA#-bV{7e=lu14h`0EOdLGYe|x(k$VK<EC<56RSd@;(Q^+aPqinJX5a;-K@8Hb<d9m2c-H?P1`r5&R86rc~f@ao4wQ95gl{
e<9wNgL)shdIBFCWbN{R^FDZrLJO8%(cFuGrx*V}@P9n=W`&lQ=2m1G51o44uYk7$d<~#|bDp!Jj~&n)gY0|xuf66#`XxKMdKF>c
{yDVy8(vn@$HRmVyh+?eTm3tqs|UO+1^x%orXOz8z8Yg-6?MZXn*#p{T&Lji2JihGbX=c#No%c*@Y4afVD&L=`-A^J*MHEEJ)pk6
(X?y9y-Bdm2`dm<-_=~`Di`?nf@e9`3TV0{7c@UHCi;M*xAs}k(^`H#FgJkd&i|H_f2Dml_kV!D56_Y4U<x{T0<9A0sF-7O<0XBQ
z!65fdp!4|t|YkUAwyYsxDOArwdMnNYGAW+PXSCA{qPLkR8O#VPX=(zLf3<!`y+bJ3y$HmZ_EE$z_1K*I#JdgTx%G2+AkM|uY0u3
!g$|<9*V%*OmHNDYmdG=%#SB%_k!|`wB^yYl=&kQFrLV@9$m=>u@`=-``Wuy4j8TJSJ3VobUqqb&^w3pU4$mhTs^rzOt$@IE85qE
zwOMA54fKI$0Wu@QSQGYp9k%0!0*?zpO0+awbr0d+f$wazWxI4CG_iP?+WhL(5}e66#Rs0E}||geCz<nEp$2qx^$oG4l@3Yj3uFY
2AoL&w#MngyEYV<Hnhp9{WUlSQnn1*sle5dHYuS$0y-6d*BYi6bwj9Yps_=ns<aKGyfQp|Mz5n2Z4B#MUYd53c^=R8Q2n8`5^$NQ
>wvufg7cpCcHqhZqo<I|i~8;Gmzptpiu#jWr=d}ZvYGz&z8!{6I?Arg9s%5RU|MUA=Q;szJ@|fPMc3DoZS4{d?h=AUueHH*kn)^b
e`v1M8Unn{XfsasEqMEpt26vQ=jsOUEvXAYhf9%Hd#F9=DL-_-fG3$c&BYhNUj}(Afp<3YXJPDa0pENEgw`$Ur#bMP$H&HBSAAR2
^#Scgk@*NbE(PX0=!J40O8E%NXJ}r8pW^Txsr4G)*JOCE2kn28ZJl)uom`^q3N%Z@-)!k5z`nJssh^H61^|;m?<{mKCfJ^?CI7zz
u7cYZu%3FY8?V#mFXY_`%z9{cfKM-A`_e8i{G3O}*ZDt_`MC!BrT5xn!gqU(ooHJ-`0@h10!H)UWAxPu+&_Z1J?)PHUkjScfV+)O
Q=_LTln><pAdPc)s?YzQG)MBh9JoXL&%ive2OW<?zLXwj)2pvFh=;AWFYx~l=z6}h{$0uQGiZI%_nrFd@Ue#W(=|q@-xF+moU8Cy
Mz&b^*WPY4`?9})SD$JAlx-~=*LU8w*1ZfL8yGVi(UIO$*?V%q?@?e&g7XqEMHzQ{HD7<UwSF+TD=}75z(WRT_J&8TbBjTH65}Es
z5T#@pl{>?X!T39dGNmG0{TXMp*{Ty@UM_fg6DqJ*P##IgX0i7)U>@Y$mXNk@Ya-jp!OtG425^CKWfIAou-raR_M7IFpc2jPkq<X
$$9uVtGN&U&O#>&`ZK`M9@^`mxfz%;JpTgDm*6=IzQeQ~!Zk<hQRoJE*xve}*8V(CMfPgooK4w2;5yN6G5kb<Zwhj5W-Qd8elxr`
;jVdSw7ZXH=pFR5eNr*ny?~Eitebz*_(U&nq4_s;(eM-n?-BHGHJ*LI703UQ$Z$T+@YmFQA7pd$K6pXR{~xQRcwbY}SM!jy8uiz}
brC)12jBtEq12`4Td)Ft=7YN=@ZZDBP<SW`pS6>0{wV<dj@&mwcRPB00$fk<1To*w%*r=K{i}67ZAYnp;cXhcwAGx$e7%V0WO(Q%
dku6~gQp?*=hHu3pfLd2ZTYxu;l3t=<K(8yE2Y_T^?f+O^HFep0sk_1`31c-(4IfZ=2qDb3h^8U?f~w`fzf(*E%Hu4#_F`)MR|5~
Qx4h-;p2wpGvIr2&&o9vT4%r?B%2+w`k}*Ma7>il6&}`8*Np#qe_wKmkB7Wd$<(!=d;#$4|96bV2En$bNCTZXaE#`EDtPG^XZCK{
<Hx~IJbdp(ms;PS;@$L<y#(AjG=Aup@8EA0xKDF$PuUaAb?E;p<6{=E<7qdK@~hBEuQ{6gA#^<q9HpR_9{rB@HhHwpZ>c>C<$8B6
L-!W^UW4Ciz-WI{4P0ZnZqh!I@;vZePir9bms#siaPI^5Ej&2-j&m*4eh0mN>$Z`+qEFUBOLbkjHv@hv?elX@&>9TcAESqhz^#D)
QPd9vHjzFEfuA(m<DjEvvQx>94j)tCKOb%D0((z3S?X(R{mK8O$Pxr>FLZRA|DAw+g`P4ZN7K(X=c^A&^FLJc12QeqJ``T%`zcI$
B>4W}d)8m?4={a!{|7$g(^>~_(&ukl+k<<n>_qAxw;g9UdV3GP!e7kx-3EHcDc`Sg%Q)CYn>GB8f=)+Z8*tCVb0c^ijZF1{38C#t
efQw!5PX%C-5ve3MYs2~R!3(`(B&Q8xB2M#CjHP5y?l?%6S%k3*rfhFvVBim+4=u;%(h<~nd-t<Iqt2&`Brlj_;$co3urEY_Hy}6
=o7sYACv8SD8EJ><Y<;;d(Y?K`@ndT-RFD8roZgb$WlGl>_}(f^A_;yXm=0za?n`=PieH?p{@cjg^}l~{5<-us{i1<9`e+u%?I!g
g?<1!Y7PC5-e!l*3g1P5&n(+Jd?urx9N<4d`5evvly`$hJH126=2w#6WB@$YfqrLn^fh$H@O*-6IJheUcbz^g48BF+c=4LG9Al;y
&pE+cpRzstFVD3S{66sYFwpj0SCH`<Fn?>zf$JE2&HzTf!c5w8BU268e&h$E+z;O4kntDbU%=1b^kHS5D{4Ii5Ay9?qD@8GzNY>I
?Y2Ox1J6ZdYjVuD`ZObSD3kp*BRDr{ZA4#mqCO4%(3HCD^hwwYXoCATeVzr_X7cG!HxOED;JsJ4`7&$qta&j`z8%?LkfR>>K6176
x9`zG@buA|ns*}@UOIzw4`ub?c^^7^OIc7F^A~x@z6;L1S_7b;I>=Z9oS)&L0%alab)9>A>aGF59~$21?;*0t{xOPvzfWB$`C)k0
+`S$A6}6|++Dc=Qt2^~s;BB_QePd6CYGB%)@D6|H${vco^o`bj?pOH~kYDfi3EE{v_As84;cFW2%M;o)0PYI3*1By$li_bH?e^1u
E0LoJy8Z(?PvNTz?aIiHhOSQm3!APKyca)n_XGC}^qU6WW^g|vKLBN$6Kx(%1N?I2Jj1mWe6pQ<hL;}5cpm!QxmNRBPwyr?#q)eh
{us>}$X=QMp5VR;%t4;VvtIZI-nQ^O*|B|pK%lK*1GJ8DtUq5-)|R$6UNV1x^LJ=#4b>U>iXh7{-ksXWUKrgyh40Dqa}WBr9q;HJ
<m$k+$Zfy7OM5S^36XyT|6g&Ha@qHH4g1`>k_nkdGZsoYW?Raqy%@N!z{^4T>b2IOFH&(|4&7g9vjv=&<inPo3AzoDOZ)hrf$Iyd
alo}<9+4j~HL@K8?+|ePN*ljmgOQ&@wm{k4DggHh`3gx-{J#mF0?1YwUh2ZH`~uqZrqdb|xU!6et<e4f-esFAPn$}Vl?Q&i-j#5(
p=*9@#eHXhjrX+j$HLD^*+#i{(Haq+vVlJx&&#y`bhnkCy@cLz`Om%07NvFePtcXkAWK@-;IU>q%8Tr8S*xa`PCn2+;GG4|v-H6%
%C3MXt>!gvTh~28w{c$D`0)*ttqDGF`q?+Lq4rJz=HqP)+-T~5=b8qdz4T)`;9`M02%TB#&nUAet)tC+Xvlw(4tmq!djv2;JZuf7
_n`<hy<#o4LVIHIdLMaP@&33N6YUah9+K^{KWoKh$e=auc<}at=4;>!hS@%-Gkn|;9{Tf{_FUlgr=RntXOGNtXLwJ|b0{z;!Lbq?
1>tElS84PWhknO^?=E_O&-3q;Zv&_1$$FF*=X%2PYkeo7_cw6)8B-%=!-kjPvaxDEu6Y?6$Kq^nr|*N_FU@y<>Kn!X0_dozd`H@g
B4^LfHm6rXmfY~&oOk@Wm#y(Lfcp<{?_*piAX`StS4n>QWea$6qLV?i*$kd1;J*wmtu2dkuYyc@sOuSNw$>BeuYfNNcw2#^7P91~
oi6!UG;bHCO$6_v{3tbnEur}ry7hn$r5`8y+8Rv$UfD}JP`3ma&Gq{zYa;yeQ=pe^Jb#uCn&*EN$D;2-gst`DN1a4{cG|Dy`8xWL
k8L${`T@Jdy*E7p-n3dnGY-7?Uq$bv)+@~0qhf6DaDdC3vU!Q-zi7$xJ=tQx8H+Bb@;??GR@DBP{|liTLVs+7p4O)68FMet{WfHO
;b}Jh3*6)6%i`K5|A>46==Baf9O3^e+3rFtKA;5nF3Lv5zH=?l@xW`}`CRX%Vu|GYQNM!oZ_0mnuQ`fRc2(;(`7veK=Xog&^TE?|
=w4;K){!rOsubv2u^k!F-y(2o{B@?yH{2_Mw+pl$0Y4C!CtPLWrxi5*QM?DTri8~w(i3AOiA#H#Z@{~kwlTmql6^;Z4RG9-obWOe
Ia2sr`BG$<N!ebl&9z^F=LwOvSIj_NP5DpZdo*|lsehmshOWG{U!v?b_041p0LLTEXOhX^;;7Qf<_C^z(kHSNhTqftUkUt?B(p_k
l0OCh3&K-M=*04WyL^xO7VwUxmLDa?d@EWLYTd4Qq5{eG&ArWC_IAB5{&D{|<+{p3qYZb(V*Ljng}ltiwGmw(<vDkZz31g<UmuyC
GhTLqKOBC)@v!&s8~(oscRc-65t>!ygOh&@_$%7G$(D@FU9=_)GJAz=+Igtg_gH)WSF{=VlyR!P0`#;OpDKG8`ila09>s=u+Ft7b
ZRK~(NqGs%rm?;Xh2P(yd7A4yWBEV&B{gfS?uyaj{~UysPdb`@tprRS`tC8j@1st>N*8_6B$cgS`f3iOtPnhW3*GNNnf?4{?ME1U
jlC_l<E-Lx;O{&6B52<O*un56d-jk-i>;G=QuG#jn$JQ$3Hik(@1qp<?YTjlIlRmI&R>r=ztb4_-Y>f=|FtJlti~zL>7k}`tx@_>
F28E~aNDOp17|0ATnEfV_zZ{sN$M5nR2n?;Z))CGj9n7tL+B5!4<ab9k4$?NFGT$o#VJuH`+Eoas|vWgP`8f%iWj=dJP}2^C7;Z1
D!-K0_=}NEv43ZwyBheW;K;$VC-raO=}&aw1McBG%XfVcxUCv*VfIa{rT8nYxip5sw>HG$0A%Bw18vP$NwSH<>mBVM(6Mafhvn-*
ZtZ2(!c#TI@)OF|%D3lf@ly-=POX4u2HJF>@BV_1cZyp9e-Q2JX-_WOJg}`O^Y%8M^FPR;^;rYxe?o=}@H>HPDdls72YO{Atl#t=
Jd?i&nltq-1Mew27yW#g@^;|30?azuWF52jmXMDZJSVgcMt_}|tAC(;JpGfIewqOeZ}5Kvel2+96W^y8K6Fz@HdkoPKtC6>u9OWL
da<&tXdlUVehR&OiXl}DAGFl(iXD{`Vx9JG;2VX$&MIz(vIodkjORt*t^{0j&7a`#MIRf`$Dm}hr^~OaxXL5i6X`nv?jLAdTI&_s
RG>c;+t{Bv59q9W#ruog*??Dn<&ljQxz<pw{dy6e2g2tq#f!;a#hBOuK5yVP-_HGHKG?$W)HlRz=huYWv9aKT+$Xr!$PO7~{_1|Q
W`pR94sQk9H)}mK<&T!lwmEabQ`+}KuU!?VNxNI<b^^Flqs#ipx&itg;byo0fc)Rd)~UD-t--m<Q(hfDzlQIX(B45=Vu0bv9A<H|
N43SG>{&|Nvo(~>TWfIH?cli)_1mE{1-b6)8<J#e@+~|+VqVzjj{opQf5qW>I`q_^2f+EC#x`wb^OXNnzURtb=40G|>>p_NmFyT=
2PW8B<D=HK=s@-b`D89AmPhdm=y52zs7n1%=FYmvUl|&cSPRuwd<c5!!kC)qXYZ@_ZVS-OZS<B78n-Ekk?)WC9@K|>S!~=ejdj}P
qCQz`VeLn08&AI!QOqFa(*FYf&x5BYv`GlCb=D58y=l{g|6{nyqMJYAWq|hOA-0x?gVrgnDS*}9?z3!Gd=F27^RW61*k`icGIuRk
oD8`4)8-Jmo2WQKbUN;%*{8QN&H^<a>AOqlc!%tHjFp1HW)s!Cm>IlpDc|XiKOO>Z#oQ`hW(wt(J<NZ*4?b7Q{{^mV=;R~1$|yeu
b%W5;F!m=q;B6%B^2C|#>#Slj=!1rOFL_pMvwZi8e@el#*7YN~e+1_<`sgBKLUZwDF2zS}lI@MMVdx_VeX@zNT<G3KySnkVZ_*r>
O)}E=^P#I)9Qjl)!^>XeuMI89B)?w+>KD<@i}6#1cJlkRQw##nnwvIIzm5MPyvI}I-+}Ju7#ri0sq0SJWcUb15B-rV4jf0}N#Fbm
`W8~2pmi7RUV>Nq^whFZz>{L9ny^PNLi<x(zrxdc**oB~ob1ZzsF2In;Rm%ILf;kXlfmo*JIW^l{o&w0&G<bBKmOVS(m%Nr??S!o
>xa<QbozD-JoQL0oZ81#;W`Oz%>xTFn4e5B!{>pOUwpK$#Zk1A&r56gD4Toq9{k^r#{YP(vs$~MpUUWJ9rC}@o)FygkV9i%e#4#`
v)<;@-2)#*kYgr%6{CGO>hkjcU-+&SWOLII+FX}?9NEWFz60IwKvy%t7YY8Zz-5GwA<+F@b_753`6<TO7d|?|t76KgCYisYsO&Z1
J>+S&!6o3Tsn`JckqzRF`i}PL8L!{K+g0T4F8j0WZ1A|#%i<=cz*8dkUlVP=y+i9W%Kk-Xie1>O*fGt~$U2X*L-f;dVC5TWMA=K`
x;Kiig||p(E^?VKJq`Qb^RnFmqZqz+)PF`NlM>C(&|dqZP_sc*;vK8OxRyOmb`0eMbmjjW%2px6@6tUwQXI)Ea3m?#iMb-H)^Bgj
C%*~##(%bW=MK~_0sk)O$bT*$YE|w}6n_s-izCe^Q8USG=`PLl!jGKuct?ZfW6^ktG&_Y4m+Tg`DI29dCH&rnw{j_M&9ImHw_N+-
S+=iu`cm<Dis#v&Z*Zj9dKBXm&HpZ1e?coVIJ;>t$o(`j{0A!~Wdj55{TKTtDMm~C3Qy?n)p|qwSa3H_Z*!aEUJ30F`hL(4ufY8s
^%oUa1CN>IV+Ssd@}BUO$T+G2{9XB66eo!MxtVJk2AD5Z<`m7lZ9VK8Ap89o@MfXEqx>w!&VxD3pa1oMS8RwM^#dc!m(nxA;seIh
FK5y5QD7D+b`{-SgqPEf<#<d$j(Xr2$Nat>oc`$j7Q_`#_=LM`_rC#CG0Ntuc<uSnmEukd%CEwI?R)<NZ$a=S`dBQM-kGfWu7T$o
{}qp$<BQp={P~{;IY&}{hUWymv$DBDZ!0)TD1Jw=RlqI(Vs^(=^l=UFt^}q#x}FT20}so9Rczg6>OP^XJJJhfM-{8U|HJSd!+*uh
_;5uieuVn5ifx5|1%+=;GJixj*$TYPkFbw#NhWY!cdvyak@H*m-xTLheLIbZ0`ymI=J`CV<Fa!VVtn(Qh36aDSTFK_SuW;3o;~t8
PHX<hQkE?zV>-X(o!o>+<&-@2vAs!Rvc(9=_Wn1#{2+IizFms(LO#XxXsw)z=lS5w!Zk66<NV0tZWs8cz()-9R&vdyZafp^`n<f0
+%Hl;0s2+pdp&K+D$fS|`kv}Nm+wUQ^J{;C+{Yc;=gr~r<@u8P8_<Mu<;p02vn|ix$j>7`jQqdoW-k8~XE2KY4>Ts?E#6COu}RR%
tC-b5+m|SgtDmp=oaE!sco@t#V+Qkb8DRTEvtt^wyMDzOxKEkZXa0=WJA4yz(jOJTS0)qdHU9rie}9D55ay+2jOEkHkH~Jh37#G{
<}YPr?FNm_$dQ+MbE3=UjKR^iK3@k8`B633{0Q%gDai@FHpqKIW7e@a?0$-!L544~fgn#MAItqwJkn)wzSW$k7*qI<rfm=Ym!$np
`2PgVpR#qkZRS1GF$eLDP&|&}%)7zYH25z<JB{lJzztvw>N_XngJLli%hZeeXzl%;GuDyoYsRf&AGH2ZjKqp8miw~?TH3Frq5qX{
rG18ChqPzx%D3bY-|I5K9)Z5reUH-F`fwxfL{o5$p+CAK#|7rQ_7RqYQdlt)$lqADOrGx`dwa#_(mu6pm$4ReqxgY`@VF0LvPGw%
-`3Msu`SBAD@)(44>lW~_J&VAEgwMf_lkwwAUjZ!?K7+LT*u3N)A`_8d0;o7bB%jX^wNg9D(J2Qu)n1+pRNmi_E20F_>}h|U!V3%
%PG@4wO`*3F3o3Gd@S}uv5Qqw*mt3od^x};B7<zi+2BQUbYuAJgPwNEmrA>Jz#gZeH|-`Wwo!3;vSq;kM&$YvJ{9{^30Xe{ncb{7
w6cJwfZK->3e57<X4g^7)EusxDa<aQoT#*1ITXJIJ>_>zqJAOcM6s2P<@*Nr(;%BGjsf=;KF)ry`~&4Uo$)c>=63WuO?yUYE5|T5
cR%zwR6bhXov&qg1<!ZLFb-JRue2x4qctx0nkxS*rP+wKrLnm>lVZ4lslqt)kS_r`2Z5J;;SqJ6!I3K7>}EX`TNrCL^y}a|&wLrK
I8Dl$z}I=;d(sElz06+n5}ia+Hxm7J^0pX;!PGyZJilURD3k4Li}tkgHN)RzV79V;9e{omSGOIwwCH~Y^lvDyDb{QnZJ_JTA|`?N
?*MpOP*yhDa=@BVR}lH4=!24qcYSOz6Phoy-dhjs4*K`1{CPZIb?2uwK>snc8KL#Q@?(Ij<FZ&c<yz=FuXpf0Fu^G;{^SOA)uH>6
@>cMchQ8eh&Rg!-HRT%Kqdp;}`St44CK>(9moW|*2dA+7*EL=?&s>bNZ|MT9g=NbC{|oSGpP?A^QOKMQn2O+RMBi-V>gdj^dqexR
(CeZ+6+g4{$j?~DowGHM@v#{A#<V@h^L6^AWl`4mw7Ui$^TD&2x|=Mn`qKZ(X&S`4Ql6{QXNx1yo>MWjIg}p;e#QRCA6JAv>je&q
UGpj1z#Kkb`3#J$;Zf$VT}WHy9Ljf~nAu|P91z*D-_vKikyCNvrTr|fMKPFn84n}mb3kVc!JA3zamMEq;EuhwSpVD5yux*!apeKd
NZQC3tQfq{J~k&V)O-TY0NTjTc?lYgm>*YCpAOw+fyQz8*Z!cB)=mi023`IH4@VShK;L@4vDjP1k!Za#RrX{*i+xwzht^lI)a93N
89J-Lmp{^CXq1O3e{l-hq=bgQ;z$%DOy4MHueJQDid6xA7vH&s?=615KK-p+G5Hr3(oQ*3PbpWN<^<U*z&jn-JK&Q4>kYIkP~I<<
*+3Kr{4@Ic3*9`WEE6<R%ZC<hF?joVuY6=vRSp$brZ~&D7!YeQOOi|bDfzE*(*OS<gW?4;$=(cJt%vme&CU28A=^CjNG175(V^mX
-UFj?DgTS&OlA8&23%F;#ig+r!Arcu%G31?vA&d@`L^tvNoMPmjV$m5^F4DNWSo(TMWTKPyei+eFS^*`Z!vtzi%qY1UD<AwzW_|m
7>ikd=eAG0NU->jQ-Nl;FBWgPXtFb$e8e}2_AxKfEB&y}v2R8x^$+-Ze=(cvA!r_lk6~Pjb6J+oVy1UP>pQ&z+CQYQIKFa;X1hvB
Kc5CyCm-`uWP^uLx4rVQVv3c+rEk8!`S<HlryNb$`X})IglT`T7*EIS1<HA<LV0m?ku}78t{oFBzkHhV=CsH6vOS^v$jXNdVcl@z
quC&p>(dLEv5KvOKjqQH!Q%+!b!tzboB{C3C#gJWU;1_kaxIh*61>fU4Mbo0-&*|3SJ1pjU1i{>Qh!Zr5@_V%Ilugf;9mtj*)cnW
TJB*!5A&ZD2{ikJY--(+U$(NA5f-aIG`;1F)zf}C&TRD2vU4HNTjW-Le+T8q@jL|mUsRqE^@Dk?nci}ww0^v<99`Lt11#?SD)g>X
zLR%j3hi5he<$thBw37FPWjH@>nrt-)^xOMEFZsom0v6$_`Y(z6n6oy%J<(3Z<oW(pBbc_9C&L0o+??*-_(Wvl^=cp|M`46$AJk`
Y^!4KC~p;PYrkyBpj^V+w0+L=uO1f5t(g9=zS#a$z9QxO$WFRI>l<jx|ET%43D3Xko60+XQE~Ce*`9Gain<Zuw&(Lruy35s0%+oA
Ig0tgrFio|__>Qd?m}Z_l-X2UQ0@hf6|^pazrVaJ#z493!=N!19JSytgJR)j_ohu6cp5ApZh*Zzs}$SG-0^|`@&POELb(HUuj3zN
c2dQ8Ev4*N<)*nT#{Uv+x@vt&`B2#@l$!ue?f-Y7qcr+n0Hgdb<-tzXJoLf7`#QtmwU>>-7r>`YvUtHE$UT_n>+&xuXBPMt^5ejJ
!E}~~r1;79nrkT6_n-vhsj_1B;YnvY98eCMui4*fP_Nua<tA$mxuiIBz8Qtl@ef>q5w>?O#&t!$8(_}pTmi++f`2}J9Im)M<(w%0
im|460p;IiM)vbsPf8bYW+R^f|06vA@5XVpr|lr#LoeE?Z;zzY1j}53ekUlu-^=y{UI2$^eHLf$;V;VThsFxt0oiJ`Kbj^RLzKl2
{I0wt<@_s#P;pf9mBCM2CgMuqKSWhHdcS~dit*HYBA>g~J?nx085sjoTkNayf@H7PUbH3h3`XuV(mgPzXj4~fUf>iL(_VRmL1w2Z
L_a8pv6*6#v^Jx?;t8~lk=;yoGQ~Y-RV=;qp|}FZy)QgX=G&<F=Zai|(N~<}pA{!Un{qmz16{RYPE;OObKZ}4@X?X7X`$vLNiDmT
x8<w(aE(C^I#;0=JZ6&*+r#1kj_|*oV>ZPfps_N@ViQiIr+>j+IM{M1l^3fRclp9yntOrW0^Tpo$wlE&xkufCOy6I@|6yQH`dJ>R
@=_HWBKwcN@p@K#RtPj@Lv16!I&v?Lv;3oK9u{*{(!IB+t-Tm+b1UA9a>a`6)OXk0a?uo%)K~r^`b#+kf&Bl8@(#+);gX+SXK+mS
v3Sr*@ZOj*<ylWdhvj@NHgN^_aOF-Xnax(?R`K#bDCSUpW%|U|$L#m=qwCxct?TZ|UJ3ktbdiCzS$WFVa7~q;5V`K7r(k$$z<s!K
?3Bv|@8aW6^;d$e9kn<5^xo`eO=<g__o9GuFM!DzYHNJuFKlM4%Ks$2$=|;?*z`Wu9ZN2|#lcr*=hio`jC}K4CBB#+K2<vNnRo#!
|MLUot|-?A9C@{OftNC#=1*1}q~c37o;oYOGQx5?6xXaZbG;~w@BQF!e(>4!q4H42!LRn``i5(*)Gyf1wYZLc7Xg#O!(z^r^W;T8
k6;X+0oS`2iwi3bY(8kEO*R{{FZAYVe}{hLbJaTJ4m{nZ&wRk0SMh5;=9f~enPPk9Gai;gBct-(c+T&>^u4L$ZF%tZ5-f*zoAASz
;>vd>m~UVH(pTUpi|(`@pQb!kc!*d2pTGIW-{>5QDDx#Nw@vZqG2n{i`J?Q@(5a7J@@a1c9}oR)%xkT#x$q$MBfKsDMc<8`=t1LI
aly(z(i*%q@Xygjf38cEJ(aDPwqNtCJUNY%lE9A#w?B2M<*R|u-5TrAT<!LkDF#rnh=IT!MPKt1ERR-pi+K2JptZhYFM0m*<^Lw~
|G$gPnJ2q}ySwr@mA|4hPh=nRw>%!@&3&&mk>b|iNA^&i*P@tf#rpS`&nUrSx-~bXlHXr(4T@KQR$BB}(8uD4-@)gq=d8`B{|&hH
%8OO}j=tkuZTY|Kv&}=wGg-jgqj>jsnqO%@*_|&FNIR{WPlVY1BDG?ywax>kH)H57Z2~lRDi1uB`2n>LTcTKd<Vl3j>>4MsC&|Z;
Ue?n$Z4~Pa&y&zYD`0O??kE<4cTf9_w_djPegM8e&515M_eSG)G57t7LHD#+F|C!epwr#(seN8!a4gXGkA3WM=rs1SHNVaok=<{W
zvVJ2&*^K~qkY}+w=T04=^TZX+9$?aPQnw$rScTy3o7@~VrjqE8c{Ye{&xYUH+<Bhy}pSbv}cJj_**G0cU!Sscl8|xMmck}757UY
%uBMImGK@HN2-`l%{7{HmDjf|)^eZaPudY}F)rKPXZ0xG=sxx3-rD&rieWw{+aS2_D83Uu67;T6{>sbpK9m=tGXT_2pXn3%2e#<_
p^p?VFB_50hPlRn#eT}ZP!JxK(<~o>&f55eHicvDtSH%ej>T9$dT(%RJrWdUF`r@Y?fa-bt@5tEjkOr?67iP9E4%~XwOW+zLv$vV
&XJHWqcZec=nNdiGl9E&h~d_ptu?ITMEfacOST!s>}gE`AKjplL+5#DPXe6Isn8i5+D9rMY+;1uS!)jc=<chjftC-f`2Mu;EW7o6
>N0_^gK{v?&l%|Mmj58Z{0M#M!^c`{p|_gQmkmL7LB-l?tt;QUY*NjY*Yw`j*PwTj88ed<U;N3=5-H=(Lwe`VqZZwapUp0)c}GUg
Iq+PW_LCSdqoQpdi*V=G)Q`4!+1D<!Z$1yRoQHEy`9{EF0lkOHBhz|J>lOKu=mQ_+<Rj;`B#WCn=hn~3)Ru!To5oONQGDIDca}Gn
Cc(~lsKTXuv{JNH{Fuf@Id{BgU+o1v&CaehOJCkY*>Oj(z^@ZzHc#2&Wj9Er{DADd|KR%&Z10aJx>=5HvOxEk;`qSdLAhYE(K~jw
z}K`bF58^@3?H3=r1@cw_OLpq%*)Qkis2*Q)Wc$JweD=CxevU>l+#9i9CZ=!)G5(?!&>X-0w$~Mnc(ctxajI>F?sQdH&!l)pS?di
4@B$q#o(=;!rq7e@Tt7bUy?1KBv*PnQ%3XIE^zG%v9;E+PZqmTkG8q!ujQ22livVZ^37*b97m{~k0yWmZuz{qdovEVXpWN~6FzeL
n;k&k#BYFA-jsAIJLCnPtFs5H0WY#EYTj(j|CjPJD_0!+$>1HNSUJU9Fpd;wdy{d#o$(sVxF4qcGx*f`cz<f#!{=<B%k<gK0BId>
X9a~RN7~17lD(B@$2xw4;;NF&UZ!(36ay^ZhR%|xqjTiIHH+s@@n*+<9%<jyhKg~5ryL%(r~e1tH*i@_Ok3*9BwCEf5@_@T#~+HD
LD%hGTKr3S<jARcO5Zhbl|>&1xw<Ov8##0i(Ohu<0nS+9>w{+{*Z0U99BF=u2EKN#OCo)yoaYsa2mWF?8Ev(uNV2?7ou$)9XJ4V$
3$&Z!YrY-Dw@I(NcrNzV;?63(aJdddSe(1gmr{(ja@bDm%q!$*OZ{YMJ>>ov`1+qLwmwj?FVHvzF2!cg)I08LV^gt3C23#5*W&9p
A;&TB{{#=E<okPTXD(^qA-_UZbfxuGkpNo@%hnX_Z|9@EP;MvifzWMFna&<lKIaDHRjz!wP_s{NP|osai>+t@?Ap|J&Q5LWl{=yR
bQ)h<XUvVY*hl3TD6c_z5v8HI&Sh~m6&WjAs82%v@0AOLOo|Jc>0xoCqnR_5pRK?v<scOQV&@#}<sG>aZn+6%Vr&m_Ioe_`SIR!4
Gdr|j^RyVVa8HZ9o|IsDP5LHGrtkIxx6EbZPv6ZY@RU8;a=ny8sWVPq(Oxkb%H0_N{w9n8#iS^1W3Ft)iVt>wrxYWndGR@m*#)$}
Py6UF%bT6V_|hIo=Le*x%|PW8aBmT0c9r|IQ7oNu250+PA8U{H+-<jz|53J|zu1q2=qx{U(18Bw8DO?Bopqx1`e1L%Yn;LTru_4?
k&Rn+kC(`t(a+8mlfUM^&TIH!=ZtJp%oX%<D&8!_^7RY)ntw+2I}ggVhtV070m_?5WqX{d$WT>ha!^+-&|;k@z>|C==i|-RKQPvO
)jF@Uu8;XqgMf(uS9|ETR!$*(sr>k_m1hagFM1F4E-T*?{5tpWj$$ztgUT3s?_s&;%3nDNZ;hc-MY%MdmebRO@mLOedE+b(Z9crr
;{Q?YKioNPvSBL!Og?kPcx2OBGSto&y6AqdvMK&L+~UqdG?!>kOP|W#zCw7AI~O#S3-F)Y?){%~e!T2k@HOpwfqNM3YA9Yn^BMDU
D7;Mv_O++w!IXgRL)s`dQfHnuMuslX*ym$s0r~O#Qn{#~EI(R)y;1aIg5n&N59e#Pb*-@~@J{NyKgF!SQ#`Pjofq(zY~|q5`A$XY
zb;x2dfAy8+u6UL3a~Xxaq5d{&7!gR*<x*!ul&hvyHc)ioR6)|U&h+GgYvWL+`vmdmM_%bz3<VUM)8~48zy;Mob3bZx9H3`+AEGq
`{x;-EoNNnPmN`r>lo~wa}`I`(8u!m&ht%e%NUT~S^3b7w0Y(y+ojGhs=!rK{#9@*j%Q!I<##AYU%toR!p(Pd8lFGUFAZYte8sB3
D&|UO$7n62Tv+XOWnak2yQVp1IQ%HyH(0R;A1%i?KX5uXaFJqK!p%l?obj=VHU+`6RqN6(mgjYjI{7BrP_9^8&EbjAtFBn(x0c5(
KR`wKTvJ#cVk2<NXMYmhzUV>uM2eA7E<;`U9}?}m--2?TS)}}z#y&R3m-4oCm|_*GXx@X)1|K^QRd$)riFWpj&fmNZe%Z&w*AT7I
bVdU>$0pnUQohyKI)jS;I#VMJbr)!(bJ8Ah-vO?3;Fe!pXJ_1Hd`*$<3*5@tOGXy;p>pg#y3an+-n2aRujR*r&wrKwrnw*5Q^28I
YsI$e+!fh{Z_xgRV(H;SHh7)Ar5xSN@TM5sCywR0>r5HX4;I7JA;fHRvPEg_oR4vSR`w0qA<>V{SG~^qwos_W-rq~GbJ)rOFFT|1
1^Y1ZE&|8L0E_vWh-`o83^>J@(O1KDhB34b%T@+o(XzF{TMNc%sB-JjkNRvKwETFlYRUGCT*1sI%H`HRM6m}yzqWH~cf(6J_|!gA
F?01Z+1YkF`>ZeT$0Nm8AXiiQ6*Z>7GmPh{A56EcDDMcq>eMNRT6wP8FY3HOPvyc;uUL1T!KpLpyyUxwkAHan;`TfLKc`-CoC%h5
e^L4Bf#&~R>W=Zzd7-}`Pmgf(Z7RP=XVU4+juY;<S*@A%jq8QZGtkG1_sb*SQ?#u;Mr#eAGd`niKUdt#&ZyGbZVh@!sr(e+^HS~y
o=jnOE?Z7_Opknvnx{H(pQbgBulW{ruGScx;~{?(&-b-v(OFp0=KDO$zC>$xt;yt1TT59TboN+wka)|dRm`K-(AwvoLsp#|z0bqe
P2VE3&XXvhoD$#<DYt<BZsTh?kP*P1rVkY>KSt}i06S|?@zPq`1^U^VO>q`gLhNj&5}zyvM!8Yd6no=uzE;Iw>m3zu@(=WK$7d-P
R&iT}!Y%&TkN>Sx*trSn_qBoMQ#}X|M--nFY3H*wiZeS-&s63&Z5d<lhDVgG%@zOh7T9NcKWP6mW8`nzRPZvt<@yjibL|vsmKb=M
0WYsTEbkz-VwaK08{S%TJ=8p_I3wV1#@N2#BRuL%-MPGX+WRSnPBx{^j-64WJ(*&&b!O4P6gC&{OfsLDayMn$(wd+Y^*S5wK6HPA
*Y32_{v#y8)~7l*QsY+V#hvpt`=jQtfBCQTh7?<&@2qmf8@itx>8!6nTicEHv;2O==4=0!3Atn^o+q0%cne2cY;7oVm2;nYs53S^
b=F~w**<!}M>u-bc}LHaEx-GTujQcVj3k}UD4R?_a5V_CZ{b*-399p{6z2hKC7q|s`0bl$dobmBDz9+1r{$hb=lK$2U>Z0xB12J~
>A>AT)_nbEDVN<{dH2$nVt};{n@%6}r>*>QEp>)A&x)nj-tu;$t^FG+#zE^F`e7$!`G8YSp={Tc-T9RhJS^``@nl-l?D4n$*S=iy
T<<uG7u24<poit?%u=orbvpA@?|cHZrEjf0+bT9+=PlBvxqK?LOB-Y{Gdj;`Apf;jd%^P;#os927Cvv%_JhtS(m7j-_f`xOFoU>9
z;8bKYI3seS+&;g6kz9NHe+5cD4R1lM<9bou$?2VGv2;Z-dcp&LFKQ#<BnNBpj;dH)48d#t?1lAooAsq_^#kkZ2b@J7-9L}bViEi
p1kg}B+K~OTy$DFSF#mD`yOLVc^$IV<<<UFYZqkqkGGse<vk5%j=u{2M(NGRt}|6b(D$P-^R*w~`i?pI8}R+BbESF5OG6{2zK60W
NypTkldV_lE<ZbK{3<%odSfCw{N2Z51{Cwx*5A&+n3-sCr!!>#hL6RH#Z~+??f$>tpzSp1DBfISpgJ_<FOv_xf_o2>E6~mZjAwnS
GZvq@$Cq*wv|i4RoO(C4-V6C?cG0Htk%220xC%c<H?q&bLxHl48TS08wg2(4HCTz8><_)ojylKff4xhmwezt(Q9mz>O;FDFAjLDg
?2JLh$z+m0!Oza-TmkGW9~;A46Ksv$HO|iC2oEto(JKCX>nyMs`}W9|Df^c8Et)@McT!G5N#GpXD6e;*zwNR7l`jxyc@WC0(b;Yl
!1LV0a$c2#+RMY{uPxd;Q9l{JWKUL3U7~W^k#nf~489~}IP${ArQ#Zofmdf`y$H3lIkab0OpWr>yXB{SDc<!m$WREGzvi7P&3jvv
^&*!q|0`4XHE^*kaK{y6z4?{nMCIoFqg@MVMkZTM*>!l#3}1B|+hcer?n?VA_)s2484t^+eoq^3o$0T!Uyyecyr;omFc0|P;V}Pq
@P9G)PKBA%`2RE~?<TaL<>LK^erfpZ!t-iyi~{df?n!}WZ_pW^if#QP!F+Y7&y^SY@;fR2N3p5$f36Xq)#)4L=*5H`gscS_M>)Cv
sRd6p8KeA9L=R<ZFxFW(^rq|#`X~ha>WYr@85(t!)9+>Z108i{ihLK$5f#8cCC=i$b-tf+818x68hSf?EZ}|mA2|tE6a
"""

# The numbers on the page come from STARTS = (1, 2, 3, 4, 5). Start 1 uses the saved numbers, so it is quick.
# The other starts must first do the whole pretraining, and that takes many minutes for each one.
STARTS = (1,)
EXAMPLES = 100          # how many examples of question and answer the machine practises

def take_out(question_of_story, r):
    """The same story, but the owner we ask about is not in it: another owner's name stands in that place."""
    words, pet = question_of_story
    who = words[6]
    other = r.choice([n for n in NAMES if n != who])
    return ids([other if w == who else w for w in words[:6]] + [".", who, "?"])

def answer(m, words):
    """The word with the biggest share, that share, and the share of all six pets together."""
    x = m.forward(words)[0]
    shares = softmax([dot(card, x[-1]) for card in m.answers.v])
    best = shares.index(max(shares))
    return WORDS[best], 100 * shares[best], 100 * sum(shares[word_id[p]] for p in PETS)

def test(name, m, stories):
    results = [answer(m, words) for words in stories]
    n = len(results)
    print("  %-26s answers with a pet %5.1f of 100, average biggest share %5.1f%%, biggest share above 90%%: %5.1f of 100"
          % (name, 100 * sum(w in PETS for w, _, _ in results) / n, sum(s for _, s, _ in results) / n,
             100 * sum(s > 90 for _, s, _ in results) / n), flush=True)
    away = sum(w in PETS and word_id[w] not in words for (w, _, _), words in zip(results, stories))
    print("  %-26s names a pet that is not in the story at all: %5.1f of 100" % ("", 100 * away / n), flush=True)

if __name__ == "__main__":
    r = random.Random(3)
    there = [question(q)[0] for q in new]
    not_there = [take_out(q, r) for q in new]
    for seed in STARTS:
        m = Machine(seed, 2, True, True)
        if seed == 1:
            load(m, SAVED)
        else:
            m.train(seed, [plain(q, i % 2) for i, q in enumerate(practice)], 3000, 0.003)
        m.train(seed, examples[:EXAMPLES], 300, 0.001)
        print("random start %d, right answers when the owner is in the story: %.1f of 100" % (seed, m.right(new_questions)))
        test("owner in the story:", m, there)
        test("owner NOT in the story:", m, not_there)
        for words in not_there[:4]:
            word, share, _ = answer(m, words)
            print("    %s  ->  %s, %.1f%%" % (" ".join(WORDS[i] for i in words), word, share))
