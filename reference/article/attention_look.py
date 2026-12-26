import math, random

alphabet = " thecasonlidgrm.bfpuvwy\n"
to_id = {ch: i for i, ch in enumerate(alphabet)}

# The look scores use the clue cards. The pool is then scored with the answer cards.
# The two tables from "More text, or two cards?", before any training.
random.seed(42)
clue_cards = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]
answer_cards = [[random.uniform(-1, 1) for _ in range(2)] for _ in alphabet]

def dot(a, b):                      # multiply the pairs and add them
    return sum(x * y for x, y in zip(a, b))

def softmax(scores):                # e^score / total
    e = [math.exp(s) for s in scores]
    return [x / sum(e) for x in e]

def name(ch):
    return "space" if ch == " " else ch

def question(clue, answer):
    cards = [clue_cards[to_id[ch]] for ch in clue]
    asker = cards[-1]               # the last letter, the space, does the looking

    look_scores = [dot(asker, card) for card in cards]
    look_shares = softmax(look_scores)
    print("clue '%s', right answer '%s'" % (clue.replace(" ", "␣"), answer))
    for ch, card, s, share in zip(clue, cards, look_scores, look_shares):
        print("  %-5s card %6.3f, %6.3f   look score %6.3f   e^score %.3f   look share %.1f%%"
              % (name(ch), card[0], card[1], s, math.exp(s), 100 * share))
    print("  total of e^score: %.3f" % sum(math.exp(s) for s in look_scores))

    for label, shares in (("equal", [0.25] * 4), ("chosen", look_shares)):
        pool = [sum(w * card[d] for w, card in zip(shares, cards)) for d in range(2)]
        guess = softmax([dot(card, pool) for card in answer_cards])
        right = guess[to_id[answer]]
        top = max(range(24), key=lambda j: guess[j])
        score = dot(answer_cards[to_id[answer]], pool)
        print("  %-6s shares: score of '%s' %.3f, e^score %.3f, total of e^score over 24 letters %.3f"
              % (label, answer, score, math.exp(score), sum(math.exp(dot(c, pool)) for c in answer_cards)))
        print("  %-6s shares: pool %.3f, %.3f   share of '%s' %.2f%%   loss %.3f   top guess '%s' %.2f%%"
              % (label, pool[0], pool[1], answer, 100 * right, -math.log(right),
                 name(alphabet[top]), 100 * guess[top]))
        yield -math.log(right)

losses = [list(question("the ", "c")), list(question("cat ", "s"))]
print("average loss, equal shares:  %.3f" % ((losses[0][0] + losses[1][0]) / 2))
print("average loss, chosen shares: %.3f" % ((losses[0][1] + losses[1][1]) / 2))
