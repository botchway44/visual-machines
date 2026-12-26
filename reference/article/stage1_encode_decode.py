# A character's position in this string is its ID.
alphabet = " thecasonlidgrm.bfpuvwy\n"

# Look up an ID from a character, and a character from an ID.
to_id = {ch: i for i, ch in enumerate(alphabet)}
id_to = {i: ch for ch, i in to_id.items()}

def encode(text):
    return [to_id[ch] for ch in text.lower()]

def decode(ids):
    return "".join(id_to[i] for i in ids)

ids = encode("the cat sat on the mat.")
print(ids[:20])       # text -> numbers
print(decode(ids))    # numbers -> text
print(to_id)          # the full map

data = open("data/data.txt").read()
print(encode(data))   # the whole file as numbers
