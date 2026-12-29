import { expect, Lab, test } from './lab'

test('a new training: sizes, a given text, to the end, and it stays trained', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await lab.newTraining.click()
  await lab.choose('letters', 3)
  await lab.choose('numbers', 4)
  await lab.choose('rounds', 100)
  // the fourth text counts from one to ten and back
  await lab.texts.nth(3).click()
  await expect(lab.part(2).locator('textarea')).toHaveValue(/^one two three/)
  // the drawing of the architecture follows the sizes
  await expect(lab.part(1)).toContainText('3 × 4 = 12')
  await lab.start.click()

  // it opens on its training, which starts by itself
  await lab.trains()
  await expect(lab.round).toContainText('100')

  // after one round it knows next to nothing
  await lab.back.click()
  await lab.text.fill('thre')
  const early = await lab.best()
  expect(early.share).toBeLessThan(50)

  await lab.watchItTrain.click()
  await lab.trains()
  await lab.jumpToTheEnd(100)
  await lab.back.click()
  await lab.text.fill('thre')
  await expect(lab.guesses.first().locator('b')).toHaveText('e')
  const trained = await lab.best()
  expect(trained.share).toBeGreaterThan(90)

  // typing on does not change it
  await lab.text.fill('seve')
  await expect(lab.guesses.first().locator('b')).toHaveText('n')

  // nor does looking at its first round again
  await lab.watchItTrain.click()
  await lab.trains()
  await lab.back.click()
  await lab.text.fill('thre')
  expect(await lab.best()).toEqual(trained)

  // nor going to another machine, and coming back to it from the list
  const name = await lab.machine.locator('b').innerText()
  await lab.machine.click()
  await lab.list.locator('section').first().locator('[data-option]').first().click()
  await expect(lab.machine.locator('b')).not.toHaveText(name)
  await lab.machine.click()
  await lab.list.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(lab.machine.locator('b')).toHaveText(name)
  await lab.text.fill('thre')
  expect(await lab.best()).toEqual(trained)
})

test('a new training on the reader’s own text', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  // the list of machines leads there too
  await lab.machine.click()
  await lab.list.getByRole('button', { name: /Start a new training/ }).click()
  await lab.choose('rounds', 200)
  await lab.texts.last().click()
  const own = lab.part(2).locator('textarea')
  await own.fill('Kofi')
  await expect(lab.start).toBeDisabled()
  await own.fill('Kofi has a red kite. Ama has a blue kite. Kofi has a red kite. Ama has a blue kite.')
  await lab.start.click()

  await lab.trains()
  await lab.jumpToTheEnd(200)
  await lab.back.click()
  // it starts with the first word of the text
  await expect(lab.text).toHaveValue('kofi ')
  await expect(lab.guesses.first().locator('b')).toHaveText('h')
  await lab.text.fill('a blue k')
  await expect(lab.guesses.first().locator('b')).toHaveText('i')
  expect((await lab.best()).share).toBeGreaterThan(80)
})

test('a new training of each architecture', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await lab.newTraining.click()
  // counting has no numbers to train, only a table of what it counted
  await lab.kinds.nth(0).click()
  await expect(lab.start).toHaveCount(0)
  await expect(lab.part(4).locator('tbody tr').first()).toBeVisible()

  // the third given text is of things with names, drawn with pictures
  await lab.texts.nth(2).click()
  await expect(lab.part(2).locator('img').first()).toBeVisible()
  await lab.kinds.nth(3).click()
  await lab.choose('rounds', 10)
  await lab.start.click()
  // a transformer's training begins with a piece of the text
  const training = () => expect(lab.step).toHaveAttribute('id', 'pg-step-piece')
  await training()
  // a reload in the middle brings the machine back, to its training
  await page.reload()
  await training()
  // left after one round, it comes back as one round left it, and further rounds are kept too
  await lab.back.click()
  await expect(lab.guesses).toHaveCount(5)
  const early = await lab.guesses.allTextContents()
  await lab.watchItTrain.click()
  await training()
  await lab.jumpToTheEnd(10)
  await lab.back.click()
  await expect(lab.guesses).toHaveCount(5)
  await expect.poll(() => lab.guesses.allTextContents()).not.toEqual(early)
})

test('Sankofa-8 training, step by step into the next round', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open('/?model=final-8')
  await lab.watchItTrain.click()
  await lab.trains()
  const steps = await lab.steps()
  const seen = new Set<string>()
  for (let n = 1; n <= steps; n++) {
    await expect(lab.count).toHaveText(`${n}/${steps}`)
    await expect(lab.step.locator('h1')).not.toBeEmpty()
    // every step shows numbers of its own
    await expect(lab.step).toContainText(/\d/)
    seen.add((await lab.step.getAttribute('id'))!)
    await lab.next.click()
  }
  expect(seen.size).toBe(steps)
  await lab.trains()
  await expect(lab.round).toContainText(/\b2\b/)
})

test('Play goes on to the next step by itself', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open('/?model=final-8')
  await lab.watchItTrain.click()
  await lab.trains()
  await lab.foot.locator('select').selectOption('4')
  await lab.play.click()
  await expect(lab.count).toHaveText(/^2\//)
})

test('any number of rounds can be chosen', async ({ page }) => {
  await new Lab(page).open()
  await page.getByRole('button', { name: 'Start a new training' }).click()
  const rounds = page.getByLabel('Number of rounds')
  await page.getByRole('button', { name: '1', exact: true }).last().click()
  await expect(rounds).toHaveValue('1')
  await expect(page.getByLabel('One round fewer')).toBeDisabled()
  await page.getByLabel('One round more').click()
  await expect(rounds).toHaveValue('2')
  await rounds.fill('37')
  await rounds.press('Enter')
  await expect(rounds).toHaveValue('37')
})
