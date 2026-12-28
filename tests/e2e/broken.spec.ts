import type { Page } from '@playwright/test'
import { files } from '../tiny-gpt2'
import { expect, Lab, test } from './lab'

/** a GPT-2 made up here, as the three files a reader would choose */
async function upload(page: Page) {
  const [weights, words, config] = files()
  await page.locator('input[type="file"][multiple]').setInputFiles([
    { name: 'model.safetensors', mimeType: 'application/octet-stream', buffer: Buffer.from(weights as ArrayBuffer) },
    { name: 'tokenizer.json', mimeType: 'application/json', buffer: Buffer.from(words as string) },
    { name: 'config.json', mimeType: 'application/json', buffer: Buffer.from(config as string) },
  ])
}

test.describe('when the files of the site are gone, because it was updated while the page was open', () => {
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
  test('and still says so when another round is asked for', async ({ page }) => {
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
    const lab = new Lab(page)
    await lab.open()
    // once while everything is there, so that its screen has been fetched
    await upload(page)
    await lab.text.fill('a')
    await expect(lab.guesses).toHaveCount(5)
    await lab.back.click()
    await update(page)
    await upload(page)
    await expect(lab.screen.getByRole('alert')).toContainText(failure)
  })

  test('a transformer whose screen is not there yet says so, and Reload brings the lab back', async ({ page }) => {
    const lab = new Lab(page)
    await lab.open()
    await update(page)
    await lab.machine.click()
    // the last lesson is a card machine; the one before it ends with a transformer
    await lab.list.locator('section').nth(-2).locator('[data-option]').last().click()
    await expect(lab.screen.getByRole('alert')).toContainText(failure)
    await page.unrouteAll()
    await lab.screen.getByRole('button').click()
    await expect(lab.guesses).toHaveCount(5)
  })

  test('a ready model whose screen is not there yet says so, with a way back', async ({ page }) => {
    const lab = new Lab(page)
    await lab.open()
    await update(page)
    await lab.machine.click()
    await lab.ready.first().click()
    await expect(lab.screen.getByRole('alert')).toContainText(failure)
    await lab.back.click()
    await expect(lab.text).toHaveValue('the ')
  })

  test('an uploaded model whose screen is not there yet says so', async ({ page }) => {
    const lab = new Lab(page)
    await lab.open()
    await update(page)
    await upload(page)
    await expect(lab.screen.getByRole('alert')).toContainText(failure)
  })
})
