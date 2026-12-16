import { describe, expect, it } from 'vitest'
import { CASES, slugify, stats, hex, unhex, b64, utf8, deutf8 } from '../../src/lib/textfx.ts'
import { parseCSV, writeCSV, sniff, numVal } from '../../src/lib/csv.ts'

describe('Groß-/Kleinschreibung', () => {
  it('wandelt in die üblichen Schreibweisen um', () => {
    expect(CASES.camel('Hallo schöne Welt')).toBe('halloSchöneWelt')
    expect(CASES.pascal('hallo welt')).toBe('HalloWelt')
    expect(CASES.snake('Hallo Welt')).toBe('hallo_welt')
  })
  it('arbeitet zeilenweise', () => {
    expect(CASES.snake('Eins Zwei\nDrei Vier')).toBe('eins_zwei\ndrei_vier')
  })
})

describe('slugify', () => {
  it('ersetzt Umlaute und Sonderzeichen', () => {
    expect(slugify('Größe & Übermaß!')).toBe('groesse-uebermass')
    expect(slugify('  Café  Crème ')).toBe('cafe-creme')
    expect(slugify('a b', '_')).toBe('a_b')
  })
})

describe('Textstatistik', () => {
  it('zählt Wörter und Sätze', () => {
    const s = stats('Das ist ein Satz. Und noch einer!')
    expect(s.words).toBe(7)
    expect(s.sentences).toBe(2)
  })
})

describe('Hex und Base64', () => {
  it('hin und zurück', () => {
    const u8 = new Uint8Array([0, 15, 16, 255])
    expect(hex(u8)).toBe('000f10ff')
    expect([...unhex('000f10ff')]).toEqual([0, 15, 16, 255])
    expect(deutf8(b64.dec(b64.enc(utf8('Grüße'))))).toBe('Grüße')
  })
})

describe('CSV', () => {
  it('erkennt das Trennzeichen', () => {
    expect(sniff('a;b;c\n1;2;3')).toBe(';')
    expect(sniff('a\tb\n1\t2')).toBe('\t')
  })
  it('liest Anführungszeichen und Zeilenumbrüche in Zellen', () => {
    const r = parseCSV('name,notiz\n"Müller, Anna","Zeile 1\nZeile 2"\n')
    expect(r.cols).toEqual(['name', 'notiz'])
    expect(r.rows[0]).toEqual({ name: 'Müller, Anna', notiz: 'Zeile 1\nZeile 2' })
  })
  it('schreibt, was es liest', () => {
    const text = writeCSV(['a', 'b'], [['x,y', 'he said "hi"']])
    expect(text).toBe('a,b\n"x,y","he said ""hi"""')
    expect(parseCSV(text).rows[0]).toEqual({ a: 'x,y', b: 'he said "hi"' })
  })
  it('versteht deutsche Zahlen', () => {
    expect(numVal('1.234,5')).toBe(1234.5)
    expect(numVal('3,14')).toBe(3.14)
    expect(numVal('')).toBeNaN()
  })
})
