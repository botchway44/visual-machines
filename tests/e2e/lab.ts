// What the browser tests share: where things are on the page, and a watch on every page for errors and for
// requests that leave the site. The wording of the lab changes often, so things are found by their id, their
// place or their style's name, never by their words. When the page is built differently, change it here.

import { expect, Page, test as base } from '@playwright/test'

type Watch = {
  /** set to true in a test that breaks something on purpose */
  breaks: boolean
  watch: { errors: string[]; outside: string[] }
}

export const test = base.extend<Watch>({
  breaks: [false, { option: true }],
  watch: [async ({ context, baseURL, breaks }, use) => {
    const errors: string[] = []
    const outside: string[] = []
    context.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    context.on('weberror', (e) => errors.push(e.error().message))
    // nothing may leave the site: no model is ever fetched by a test
    await context.route((url) => url.protocol.startsWith('http') && url.origin !== baseURL, (route) => {
      outside.push(route.request().url())
      return route.abort()
    })
    await use({ errors, outside })
    expect(outside, 'requests to other sites').toEqual([])
    if (!breaks) expect(errors, 'errors in the console').toEqual([])
  }, { auto: true }],
})

/** the lab, as a reader finds it. A screen that is covered by another stays in the page, hidden. */
export class Lab {
  constructor(readonly page: Page) {}

  get screen() { return this.page.locator('[data-pg-screen]:visible') }
  /** the arrow at the top left of every screen but the first */
  get back() { return this.screen.locator('header button').first() }

  // the first screen
  get text() { return this.screen.locator('#pg-text') }
  get guesses() { return this.screen.locator('[data-pg-guess]') }
  private get under() { return this.screen.locator('[class*="__openAs"] > button') }
  get architecture() { return this.under.first() }
  get watchItTrain() { return this.under.nth(1) }
  get newTraining() { return this.under.last() }
  /** the way into the walk through the guess */
  get look() { return this.screen.locator('button[class*="__down"]') }

  // the list of machines
  get machine() { return this.screen.locator('button[aria-controls="pg-machines"], header button[aria-expanded]') }
  get list() { return this.page.locator('#pg-machines') }

  /** the models to fetch from Hugging Face, each with a second button that says what it is made of */
  get ready() { return this.list.locator('li:has(button + button) > [data-option]') }

  // the screen of a new training
  get form() { return this.screen.locator('form') }
  /** the numbered parts, top to bottom: architecture, practice text, sizes, rounds (or what was counted) */
  part = (n: 1 | 2 | 3 | 4) => this.form.locator('section').nth(n - 1)
  /** the buttons that pick how it is built: counting, average, joined, transformer */
  get kinds() { return this.part(1).getByRole('group').first().getByRole('button') }
  /** the buttons that pick the practice text: the given ones, then the reader's own */
  get texts() { return this.part(2).getByRole('group').first().getByRole('button') }
  get start() { return this.form.locator('button[type="submit"]') }

  // a walk-through, of a guess or of a training
  get step() { return this.screen.locator('section[id^="pg-step-"]') }
  get foot() { return this.screen.locator('nav') }
  get count() { return this.foot.locator('[class*="__pillCount"]') }
  get play() { return this.foot.locator('button').nth(1) }
  get next() { return this.foot.locator('[class*="__pillNext"]') }
  get round() { return this.screen.locator('[class*="__roundLine"] > button').first() }
  get toEnd() { return this.screen.locator('[class*="__toEnd"]') }

  get dialog() { return this.page.locator('dialog[open]') }

  /** unless a test asks for another, on the card machine most of them are written for */
  async open(path = '/?model=final-8') {
    await this.page.goto(path)
    await expect(this.guesses.first()).toBeVisible()
  }

  /** how many steps the walk-through has */
  async steps() {
    await expect(this.count).toHaveText(/^\d+\/\d+$/)
    return Number((await this.count.innerText()).split('/')[1])
  }

  async choose(what: 'letters' | 'numbers' | 'rounds', n: number) {
    const [part, group] = ({ letters: [3, 0], numbers: [3, 1], rounds: [4, 0] } as const)[what]
    const button = this.part(part).getByRole('group').nth(group).getByRole('button', { name: String(n), exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }

  /** the first guess: its letter and its share of 100 */
  async best() {
    const [name, share] = await Promise.all([this.guesses.first().locator('b').innerText(), this.guesses.first().locator('span').innerText()])
    return { name, share: parseFloat(share) }
  }

  /** the training is on its first step, which is only there once the worker has sent a round */
  async trains() {
    await expect(this.step).toHaveAttribute('id', 'pg-step-question')
    await expect(this.count).toHaveText(/^1\/\d\d?$/)
  }

  async jumpToTheEnd(rounds: number) {
    await this.toEnd.click()
    // the title only names the last round once its numbers have come
    await expect(this.step.locator('h1')).toContainText(String(rounds))
    await expect(this.toEnd).toHaveCount(0)
  }
}

export { expect }
