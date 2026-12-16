// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ALL, BY_SLUG, search } from '../../src/tools/index.ts'

const ref = readFileSync('docs/reference-tools.tsv', 'utf8')
  .split('\n').filter(Boolean).map((l) => l.split('\t')[1])

describe('Werkzeugliste', () => {
  it('jeder Slug ist eindeutig', () => {
    const seen = new Set<string>()
    const dup = ALL.filter((t) => (seen.has(t.slug) ? true : (seen.add(t.slug), false))).map((t) => t.slug)
    expect(dup).toEqual([])
  })
  it('jedes Werkzeug hat Name, Beschreibung und eine Oberfläche', () => {
    const broken = ALL.filter((t) => !t.name || !t.desc || !(t.C || t.kind || t.fn)).map((t) => t.slug)
    expect(broken).toEqual([])
  })
  it('alle Werkzeuge der Referenzliste sind da', () => {
    const missing = ref.filter((s) => s !== 'receipt-generator' && !BY_SLUG[s])
    expect(missing).toEqual([])
  })
  it('Suche findet nach Name und Stichwort', () => {
    expect(search('heic')[0]?.slug).toBe('heic-to-jpg')
    expect(search('wasserzeichen').map((t) => t.slug)).toEqual(expect.arrayContaining(['pdf-watermark-remover', 'image-watermark-remover']))
    expect(search('gibtesnicht123')).toEqual([])
  })
})
