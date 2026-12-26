# Puts the two trained Christmas machines into one lesson file.  Run:  python3 training/christmas_lesson.py
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
read = lambda name: json.load(open(os.path.join(HERE, name)))
lesson = {"lesson": "Christmas messages", "machines": [read("christmas-cards-4.json"), read("christmas-cards-8.json")] + read("christmas-trained.json")["machines"]}
with open(os.path.join(HERE, "..", "public", "lessons", "13-christmas.json"), "w") as f:
    json.dump(lesson, f, separators=(",", ":"))
import practice                                   # the training room's block, lost in the rewrite above
practice.add()
