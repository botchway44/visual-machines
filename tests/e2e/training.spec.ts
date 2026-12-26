import type { Page } from '@playwright/test'
import { files } from '../tiny-gpt2'
import { expect, Lab, test } from './lab'

test('a new training: sizes, a given text, to the end, and it stays trained', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await lab.newTraining.click()
  await lab.choose(1, 3)
  await lab.choose(2, 4)
  await lab.choose(4, 100)
  // the texts, then the reader's own; the third one counts from one to ten and back
  await lab.part(3).getByRole('button').nth(2).click()
  await expect(lab.part(3).locator('textarea')).toHaveValue(/^one two three/)
  await expect(lab.form.locator('aside')).toContainText('3 × 4 = 12')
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
  await lab.list.locator('section').last().locator('[data-option]').first().click()
  await expect(lab.machine.locator('b')).not.toHaveText(name)
  await lab.machine.click()
  await lab.list.locator('[data-mine] [data-option]').first().click()
  await expect(lab.machine.locator('b')).toHaveText(name)
  await lab.text.fill('thre')
  expect(await lab.best()).toEqual(trained)
})

test('a new training on the reader’s own text', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  // the list of machines leads there too
  await lab.machine.click()
  await lab.list.locator('[data-option]').first().click()
  await lab.choose(4, 200)
  await lab.part(3).getByRole('button').last().click()
  const own = lab.part(3).locator('textarea')
  await own.fill('Too short')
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

test.describe('when a worker file is gone, because the site was updated while the page was open', () => {
  test.use({ breaks: true })

  /** every script asked for from now on is missing */
  const update = (page: Page) => page.route('**/_next/static/chunks/**', (route) => route.fulfill({ status: 404, contentType: 'text/html', body: '' }))
  const failure = /could not|did not/i

  test('training says that it could not start', async ({ page }) => {
    const lab = new Lab(page)
    await lab.open()
    await update(page)
    await lab.watchItTrain.click()
    await expect(lab.screen).toContainText(failure)
    // and there is a way out
    await lab.back.click()
    await expect(lab.guesses.first().locator('b')).toHaveText('c')
  })

  // Known bug: asking for another round clears the message, and the screen waits for ever. Make it a plain
  // test once that is fixed.
  test.fixme('and still says so when another round is asked for', async ({ page }) => {
    const lab = new Lab(page)
    await lab.open()
    await update(page)
    await lab.watchItTrain.click()
    await expect(lab.screen).toContainText(failure)
    await lab.toEnd.click()
    await expect(lab.toEnd).toHaveCount(0)
    await expect(lab.screen).toContainText(failure)
  })

  test('a downloaded model says that it could not start', async ({ page }) => {
    const [weights, words, config] = files()
    const upload = () => page.locator('input[type="file"][multiple]').setInputFiles([
      { name: 'model.safetensors', mimeType: 'application/octet-stream', buffer: Buffer.from(weights as ArrayBuffer) },
      { name: 'tokenizer.json', mimeType: 'application/json', buffer: Buffer.from(words as string) },
      { name: 'config.json', mimeType: 'application/json', buffer: Buffer.from(config as string) },
    ])
    const lab = new Lab(page)
    await lab.open()
    // once while everything is there, so that its screen has been fetched
    await upload()
    await lab.text.fill('a')
    await expect(lab.guesses).toHaveCount(5)
    await lab.back.click()
    await update(page)
    await upload()
    await expect(lab.screen.getByRole('alert')).toContainText(failure)
  })
})
