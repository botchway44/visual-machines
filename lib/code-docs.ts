// The library calls a reader has met, in plain words. The Notebook lists them, and the
// code editor will use the same list for its suggestions.
export type CodeDoc = { name: string; call: string; does: string; example: string }

export const CODE_DOCS: CodeDoc[] = [
  { name: 'Machine', call: 'Machine(Kinds.AVERAGE, lookback=4, letters=COURSE_LETTERS)', does: 'Builds the machine with its cards. lookback is how many letters are in a clue. The cards start random.', example: 'machine = Machine(Kinds.AVERAGE, lookback=4, letters=COURSE_LETTERS)' },
  { name: 'read_text', call: 'read_text(name)', does: 'Reads a text file, the training text (our order book).', example: 'text = read_text("data.txt")' },
  { name: 'generate_questions', call: 'machine.generate_questions(text)', does: 'Cuts the text into practice questions: a clue, and the letter that comes next.', example: 'questions = machine.generate_questions(text)' },
  { name: 'pick_up_cards', call: 'machine.pick_up_cards(clue)', does: 'Takes one card for each letter of the clue.', example: 'cards = machine.pick_up_cards("the ")' },
  { name: 'make_pool', call: 'machine.make_pool(cards)', does: 'Averages the cards into the pool (order slip).', example: 'pool = machine.make_pool(cards)' },
  { name: 'score_all', call: 'machine.score_all(pool)', does: 'Gives every letter a score against the pool.', example: 'scores = machine.score_all(pool)' },
  { name: 'turn_into_shares', call: 'machine.turn_into_shares(scores)', does: 'Turns the scores into shares that add up to 1. The usual name is softmax.', example: 'shares = machine.turn_into_shares(scores)' },
  { name: 'how_wrong', call: 'machine.how_wrong(clue, answer)', does: 'The loss of one question. It is small when the right letter got a big share.', example: 'machine.how_wrong("the ", "c")   # 2.93' },
  { name: 'average_loss', call: 'machine.average_loss(questions)', does: 'The loss averaged over many questions.', example: 'machine.average_loss(questions)   # 3.162' },
]

// Calls from later articles. The editor suggests them; the Notebook does not list them yet.
const doc = (name: string, args: string, does: string, call = `machine.${name}(${args})`): CodeDoc => ({ name, call, does, example: call })

export const MORE_DOCS: CodeDoc[] = [
  doc('guess', 'clue', 'Guesses the next letter: the one with the biggest share.'),
  doc('shares', 'clue', 'The share of every letter, by letter.'),
  doc('show_shares', 'clue', 'Prints the likeliest next letters and their shares, the biggest first.'),
  doc('explain', 'clue', 'Prints the steps of one guess: the cards, the pool, the scores and the shares.'),
  doc('show_cards', '', 'Prints the numbers on every card.'),
  doc('answer_card', 'letter', 'The card a letter uses when it could be the answer.'),
  doc('find_blame', 'clue, answer', 'Finds the blame of every card number for one question.'),
  doc('add_up_blame', 'questions', 'Adds up the blame of many questions.'),
  doc('change_cards', 'blame', 'Moves every number one step against its blame, so the loss goes down.'),
  doc('try_change', 'questions, letter, number, change', 'Adds a little to one number, reads how far the loss moves, and puts the number back.'),
  doc('train', 'text, rounds=100', 'Learns from a text: finds the blame and changes the numbers, many times.'),
  doc('train_on', 'questions, rounds=100', 'Learns from questions that you picked yourself.'),
  doc('count_right', 'questions', 'How many questions the guess gets right.'),
  doc('percent_right', 'questions', 'Right guesses out of 100.'),
  doc('write', 'start, length=50', 'Writes on: guesses a letter, adds it, and guesses again.'),
]
