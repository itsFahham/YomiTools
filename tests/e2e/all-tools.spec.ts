import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Jedes Werkzeug der Referenzliste öffnen: Titel da, keine Fehler im Browser.
const slugs = readFileSync('docs/reference-tools.tsv', 'utf8').split('\n').filter(Boolean)
  .map((l) => l.split('\t')[1]).filter((s) => s !== 'receipt-generator')

const CHUNK = 40
for (let i = 0; i < slugs.length; i += CHUNK) {
  const part = slugs.slice(i, i + CHUNK)
  test(`Werkzeuge ${i + 1}–${i + part.length} öffnen ohne Fehler`, async ({ page }) => {
    test.setTimeout(CHUNK * 4000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`))
    for (const slug of part) {
      await page.goto(`#/t/${slug}`)
      await expect(page.locator('.t-head h1'), slug).toBeVisible()
    }
    expect(errors).toEqual([])
  })
}
