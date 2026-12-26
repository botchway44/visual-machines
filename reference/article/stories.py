import random

# The pet stories. Every word uses only the 24 letters we already have.
PETS = ["cat", "dog", "hen", "pig", "rat", "ant"]
THINGS = ["sun", "mat", "bed", "hat", "cup", "pot"]
LOOKS = ["red", "soft", "old", "new", "big", "hot"]

def pet_story(r, between):
    """One story, as a list of words, and the right next word (the pet)."""
    pet = r.choice(PETS)
    words = ["the", pet, "is", "here", "."]
    for _ in range(between):                 # other sentences, with no pet in them
        words += ["the", r.choice(THINGS), "was", r.choice(LOOKS), "."]
    return words + ["we", "fed", "the"], pet

if __name__ == "__main__":
    r = random.Random(1)
    for between in (0, 1, 3):
        words, pet = pet_story(r, between)
        print("%d sentences between: %s  ->  %s" % (between, " ".join(words), pet))
