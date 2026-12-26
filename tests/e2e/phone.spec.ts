import { expect, Lab, test } from './lab'

const width = 375
test.use({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true })

/** What sticks out past the right edge. A table that scrolls in its own box is fine. */
const wide = () => {
  const edge = document.documentElement.clientWidth + 1
  const out = document.documentElement.scrollWidth > edge ? [`the page is ${document.documentElement.scrollWidth} wide`] : []
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height || box.right <= edge || getComputedStyle(el).visibility === 'hidden') continue
    let up = el.parentElement
    while (up && !(getComputedStyle(up).overflowX !== 'visible' && up.getBoundingClientRect().right <= edge && !up.matches('html, body, [data-pg-screen], [class*="__walkStage"], [class*="__startMain"], [class*="__beside"]'))) up = up.parentElement
    if (!up) out.push(`${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} ends at ${Math.round(box.right)}`)
  }
  return out
}

test('nothing is wider than a phone', async ({ page }) => {
  const lab = new Lab(page)
  const fits = async (where: string) => expect.poll(() => page.evaluate(wide), { message: `${where}, on a phone`, timeout: 5000 }).toEqual([])
  const everyStep = async (what: string) => {
    const steps = await lab.steps()
    for (let n = 1; n <= steps; n++) {
      await expect(lab.count).toHaveText(`${n}/${steps}`)
      await fits(`${what}, step ${n}`)
      if (n < steps) await lab.next.click()
    }
  }
  await lab.open()
  await fits('the first screen')

  await lab.architecture.click()
  await expect(lab.dialog).toBeVisible()
  await fits('the architecture panel')
  await page.keyboard.press('Escape')

  await lab.machine.click()
  await expect(lab.list).toBeVisible()
  await fits('the list of machines')
  await page.keyboard.press('Escape')

  await lab.look.click()
  await everyStep('a guess')
  await lab.back.click()

  await lab.newTraining.click()
  await expect(lab.form).toBeVisible()
  await fits('a new training')
  await lab.start.click()

  await lab.trains()
  await everyStep('training')
  await lab.back.click()

  await page.goto('/docs')
  await expect(page.locator('h1')).toBeVisible()
  await fits('the docs')
})
