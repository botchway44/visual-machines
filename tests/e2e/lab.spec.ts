import fs from 'node:fs'
import { expect, Lab, test } from './lab'

test('the first screen guesses the letter after “the ”', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await expect(lab.text).toHaveValue('the ')
  await expect(lab.guesses).toHaveCount(5)
  expect((await lab.best()).name).toBe('c')

  // a guess that is pressed is written, and the machine guesses again
  await lab.guesses.first().click()
  await expect(lab.text).toHaveValue('the c')
  await expect(lab.guesses.first().locator('b')).toHaveText('a')
  await lab.text.press('Enter')
  await expect(lab.text).toHaveValue('the ca')
})

test('the walk through a guess goes from the first step to the last, and back to typing', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await lab.look.click()
  const steps = await lab.steps()
  expect(steps).toBeGreaterThan(3)
  for (let n = 1; n <= steps; n++) {
    await expect(lab.count).toHaveText(`${n}/${steps}`)
    await expect(lab.step.locator('h1')).not.toBeEmpty()
    if (n < steps) await lab.next.click()
  }
  await expect(lab.step).toHaveAttribute('id', 'pg-step-pick')
  await lab.back.click()
  await expect(lab.text).toHaveValue('the ')
})

test('the architecture panel opens and closes', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await lab.architecture.click()
  await expect(lab.dialog.locator('figure')).toBeVisible()
  expect(await lab.dialog.locator('figure b').count()).toBeGreaterThan(3)
  await page.keyboard.press('Escape')
  await expect(lab.dialog).toHaveCount(0)
})

test('a link to a transformer opens it, and it guesses and trains', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open('/?model=transformer-answer')
  await expect(lab.guesses).toHaveCount(5)
  await expect.poll(async () => (await lab.best()).share).toBeGreaterThan(0)
  await lab.watchItTrain.click()
  await expect(lab.step).toBeVisible()
  await expect(lab.step).not.toHaveAttribute('id', 'pg-step-wait')
  await expect(lab.count).toHaveText(/^1\/\d\d?$/)
})

test('the list of ready models opens, and one can be looked at, with nothing fetched', async ({ page, watch }) => {
  const names: string[] = JSON.parse(fs.readFileSync('public/models.json', 'utf8')).map((m: { name: string }) => m.name)
  const lab = new Lab(page)
  await lab.open()
  await lab.machine.click()
  for (const name of names) await expect(lab.list.locator('button b').getByText(name, { exact: true })).toBeVisible()

  await lab.list.locator('button b').getByText(names[0], { exact: true }).click()
  await expect(lab.screen.locator('h1')).toHaveText(names[0])
  // the button that would fetch it says how much it is
  await expect(lab.screen.locator('button', { hasText: /\d+ MB/ })).toBeEnabled()
  await page.waitForLoadState('networkidle')
  expect(watch.outside).toEqual([])

  await lab.back.click()
  await expect(lab.guesses).toHaveCount(5)
})

test('the docs load, and every link inside the site leads somewhere', async ({ page, request }) => {
  await page.goto('/docs')
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.locator('#architecture figure').first()).toBeAttached()

  const links = await page.locator('a[href^="/"], a[href^="#"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')!))])
  expect(links.length).toBeGreaterThan(5)
  for (const link of links) {
    const [path, id] = link.split('#')
    if (path) expect((await request.get(path)).status(), link).toBe(200)
    if (id && (!path || path === '/docs')) await expect(page.locator(`[id="${id}"]`), link).toHaveCount(1)
  }

  await page.locator('a[href="/"]').first().click()
  await expect(new Lab(page).guesses).toHaveCount(5)
})

test('a box of things: a name typed turns into its picture, and is deleted like a character', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open('/?model=meals&text=ab')
  const read = lab.screen.locator('[class*="__mirror"] [class*="__boxed"]')
  const pictures = lab.screen.locator('[class*="__mirror"] [class*="__boxed"] img')
  await expect(lab.text).toHaveValue('🍕 🍔')
  await expect(pictures).toHaveCount(2)
  // (filled rather than clicked, which leaves the cursor at the end on every system)
  await lab.text.fill('🍕 🍔')
  await lab.text.press('Backspace')
  await expect(read).toHaveText(['🍕'])
  // the rest of a name begun is offered, and Enter writes it
  await lab.text.pressSequentially('green t')
  await lab.text.press('Enter')
  await expect(lab.text).toHaveValue('🍕 🍵')
  // a name typed out turns into its picture, and the cursor stays where it was
  await lab.text.pressSequentially(' ice cream')
  await expect(lab.text).toHaveValue('🍕 🍵 🍨')
  await lab.text.press('ArrowLeft')
  await lab.text.press('ArrowLeft')
  await lab.text.pressSequentially('sushi')
  await expect(lab.text).toHaveValue('🍕 🍵🍣 🍨')
  // a tap adds one
  await lab.text.fill('🍕')
  await lab.screen.getByRole('group', { name: /dishes/ }).getByRole('button', { name: 'sushi' }).click()
  await expect(lab.text).toHaveValue('🍕 🍣')
  await lab.text.pressSequentially(' zebra')
  await expect(lab.screen.getByText("Nothing here is called 'zebra'")).toBeVisible()
  await lab.text.fill('')
  await expect(read).toHaveCount(0)
})

test('with nothing asked for, the page opens on the machine its lessons name', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open('/')
  await expect(lab.machine).toContainText('Christmas message writer')
  // a link to a machine that does not exist opens the same
  await lab.open('/?model=no-such-machine')
  await expect(lab.machine).toContainText('Christmas message writer')
})

test('the machine list: ours first, and it can be searched and cut down', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open()
  await lab.machine.click()
  await expect(lab.list.locator('h3').first()).toContainText('A tiny neural net')
  // nothing has to be read before a file can be given
  await expect(lab.list.getByRole('button', { name: 'Upload weights' })).toBeEnabled()
  await expect(lab.list.getByRole('button', { name: 'Upload weights' })).not.toHaveAttribute('aria-disabled', /./)
  await lab.list.getByRole('button', { name: 'Hugging Face', exact: true }).click()
  await expect(lab.list.locator('h3')).toHaveText([/Hugging Face/])
  await lab.list.getByRole('button', { name: 'All', exact: true }).click()
  const search = lab.list.getByRole('searchbox')
  await search.fill('meals')
  await expect(lab.list.locator('[data-option]')).toHaveCount(1)
  await search.press('Enter')
  await expect(lab.machine).toContainText('Meals')
})

test('the Python of a step can be opened and edited, with nothing fetched from elsewhere', async ({ page }) => {
  const lab = new Lab(page)
  await lab.open('/?model=meals&text=abcd')
  await lab.look.click()
  const box = lab.step.locator('details')
  await box.locator('summary').click()
  await expect(box.locator('pre').first()).toContainText('from machine import')
  await box.getByRole('button').first().click()
  await expect(box.locator('.cm-content')).toContainText('from machine import')
  // the arrows belong to the editor, not to the walk-through
  const step = await lab.step.getAttribute('id')
  await box.locator('.cm-content').press('ArrowRight')
  await expect(lab.step).toHaveAttribute('id', step!)
})
