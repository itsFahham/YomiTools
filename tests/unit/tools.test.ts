// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { stripMarked, isWatermarkProps } from '../../src/lib/pdfwm.ts'
import { inpaint } from '../../src/lib/imgfx.ts'
import { cellRef, serialDate, fmtDate, isDateFormat, parseSheet, readXlsx, sheetsToHtml } from '../../src/lib/xlsx.ts'
import { isBar, shortL, est } from '../../src/lib/ui.tsx'

describe('PDF-Wasserzeichen', () => {
  const wm = '/Artifact <</Subtype /Watermark /Type /Pagination>> BDC q BT (ENTWURF) Tj ET Q EMC'
  it('entfernt Acrobat-Wasserzeichen und lässt den Rest stehen', () => {
    const src = `BT (Inhalt) Tj ET\n${wm}\nBT (Ende) Tj ET`
    const r = stripMarked(src, isWatermarkProps)
    expect(r.removed).toBe(1)
    expect(r.text).not.toContain('ENTWURF')
    expect(r.text).toContain('(Inhalt) Tj')
    expect(r.text).toContain('(Ende) Tj')
  })
  it('lässt andere markierte Abschnitte stehen', () => {
    const src = '/Span <</ActualText (x)>> BDC (Text) Tj EMC'
    expect(stripMarked(src, isWatermarkProps)).toEqual({ text: src, removed: 0 })
  })
  it('wertet EMC in Strings nicht als Operator', () => {
    const src = '/Artifact <</Subtype /Watermark>> BDC (EMC drin) Tj EMC (danach) Tj'
    const r = stripMarked(src, isWatermarkProps)
    expect(r.text.trim()).toBe('(danach) Tj')
  })
  it('entfernt Ebenen nach Name', () => {
    const src = '/OC /MC0 BDC (Wasser) Tj EMC /OC /MC1 BDC (Bleibt) Tj EMC'
    const r = stripMarked(src, (p) => /\/OC\s*\/MC0\b/.test(p))
    expect(r.text).not.toContain('Wasser')
    expect(r.text).toContain('Bleibt')
  })
  it('verschachtelte Abschnitte zählen einmal', () => {
    const src = '/Artifact <</Subtype /Watermark>> BDC /Span BMC (a) Tj EMC EMC'
    expect(stripMarked(src, isWatermarkProps)).toEqual({ text: '', removed: 1 })
  })
})

describe('Auffüllen (Inpainting)', () => {
  it('füllt ein Loch in einer gleichmäßigen Fläche mit der Umgebungsfarbe', () => {
    const w = 9, h = 9, px = new Uint8ClampedArray(w * h * 4), mask = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) px.set([200, 100, 50, 255], i * 4)
    for (let y = 3; y < 6; y++) for (let x = 3; x < 6; x++) { const i = y * w + x; mask[i] = 1; px.set([0, 0, 0, 255], i * 4) }
    inpaint(px, w, h, mask)
    const c = (4 * w + 4) * 4
    expect([...px.slice(c, c + 4)]).toEqual([200, 100, 50, 255])
  })
  it('übernimmt einen Verlauf ungefähr', () => {
    const w = 11, h = 3, px = new Uint8ClampedArray(w * h * 4), mask = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([x * 20, 0, 0, 255], (y * w + x) * 4)
    mask[1 * w + 5] = 1; px[(1 * w + 5) * 4] = 255
    inpaint(px, w, h, mask)
    expect(Math.abs(px[(1 * w + 5) * 4] - 100)).toBeLessThan(10)
  })
})

describe('XLSX lesen', () => {
  it('Zellbezüge', () => {
    expect(cellRef('A1')).toEqual({ c: 0, r: 0 })
    expect(cellRef('AA10')).toEqual({ c: 26, r: 9 })
    expect(cellRef('x')).toBeNull()
  })
  it('Excel-Datum', () => {
    expect(fmtDate(serialDate(46053))).toBe('31.01.2026')
    expect(isDateFormat('dd.mm.yyyy')).toBe(true)
    expect(isDateFormat('#,##0.00')).toBe(false)
    expect(isDateFormat('0.00 "m"')).toBe(false)
  })
  it('Blatt mit geteilten Texten, Zahlen und Lücken', () => {
    const xml = `<worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Inline</t></is></c></row>
      <row r="2"><c r="A2"><v>1.5</v></c><c r="B2" t="b"><v>1</v></c></row>
    </sheetData></worksheet>`
    expect(parseSheet(xml, ['Kopf'])).toEqual([['Kopf', '', 'Inline'], ['1,5', 'WAHR', '']])
  })
  it('liest eine echte Datei mit zwei Blättern', async () => {
    const buf = readFileSync('tests/fixtures/tabelle.xlsx')
    const sheets = await readXlsx(buf)
    expect(sheets.map((s) => s.name)).toEqual(['Umsatz', 'Notizen'])
    expect(sheets[0].rows[1]).toEqual(['Januar', '31.01.2026', '1200,5'])
    expect(sheetsToHtml(sheets)).toContain('<th>Monat</th>')
  })
})

describe('Schwebende Leiste', () => {
  it('kurze Bedienelemente gehören in die Leiste, Textfelder nicht', () => {
    expect(isBar({ k: 'a', t: 'check' })).toBeTruthy()
    expect(isBar({ k: 'a', t: 'range', min: 0, max: 10 })).toBeTruthy()
    expect(isBar({ k: 'a', t: 'text' })).toBeFalsy()
    expect(isBar({ k: 'a', t: 'text', bar: 1 })).toBeTruthy()
    expect(isBar({ k: 'a', t: 'number', min: 0, max: 5 })).toBeTruthy()
    expect(isBar({ k: 'a', t: 'number' })).toBeFalsy()
    expect(isBar({ k: 'a', t: 'select', w: true })).toBeFalsy()
  })
  it('Kurzbeschriftung aus der Klammer', () => {
    expect(shortL('Großbuchstaben (A–Z)')).toBe('A–Z')
    expect(shortL('Länge')).toBe('Länge')
  })
  it('breite Optionsgruppen werden geschätzt und gedeckelt', () => {
    const many = { k: 'r', l: 'Modus', t: 'radio', o: Array.from({ length: 12 }, (_, i) => `Option ${i}`) }
    expect(est(many)).toBeLessThan(500)
    expect(est({ k: 'c', l: 'An', t: 'check' })).toBeLessThan(est({ k: 'c', l: 'Ein ziemlich langer Schalter', t: 'check' }))
  })
})
