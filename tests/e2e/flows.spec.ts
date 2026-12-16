import { test, expect } from '@playwright/test'

test('JSON formatieren', async ({ page }) => {
  await page.goto('#/t/json-formatter')
  await page.getByRole('textbox').first().fill('{"a":1,"b":[true,null]}')
  await expect(page.locator('.out').first()).toContainText('"b": [')
})

test('Suche öffnet ein Werkzeug', async ({ page }) => {
  await page.goto('#/')
  await page.getByLabel('Ich suche').fill('heic')
  await page.keyboard.press('Enter')
  await expect(page.locator('.t-head h1')).toHaveText('HEIC zu JPG')
})

test('Excel zu PDF', async ({ page }) => {
  await page.goto('#/t/xlsx-to-pdf')
  await page.setInputFiles('input[type=file]', 'tests/fixtures/tabelle.xlsx')
  await expect(page.frameLocator('iframe[title="Vorschau"]').locator('h2').first()).toHaveText('Umsatz')
  await page.getByRole('button', { name: 'PDF erstellen' }).click()
  await expect(page.getByRole('button', { name: /tabelle\.pdf/ })).toBeVisible()
})

test('PDF-Wasserzeichen entfernen', async ({ page }) => {
  await page.goto('#/t/pdf-watermark-remover')
  await page.setInputFiles('input[type=file]', 'tests/fixtures/wasserzeichen.pdf')
  await page.getByRole('button', { name: 'Wasserzeichen entfernen' }).click()
  await expect(page.locator('.kv').first()).toContainText('Entfernte Inhaltsabschnitte')
  await expect(page.getByRole('button', { name: /ohne-wasserzeichen\.pdf/ })).toBeVisible()
})

test('Leiste bleibt einreihig auf dem Desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('#/t/border-radius')
  const bar = page.locator('.dock .bar')
  await expect(bar).toBeVisible()
  const h = await bar.evaluate((el) => el.getBoundingClientRect().height)
  expect(h).toBeLessThan(80)
})
