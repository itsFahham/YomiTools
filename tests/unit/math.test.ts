import { describe, expect, it } from 'vitest'
import { describe as describeNums, quantile, mean, histogram } from '../../src/lib/stats.ts'
import { parse, toHex, contrast, rgbToHsl, hslToRgb } from '../../src/lib/color.ts'
import { hex } from '../../src/lib/textfx.ts'
import { md5, crc32, b32enc, b32dec, totp } from '../../src/lib/crypto.ts'

const enc = (s: string) => new TextEncoder().encode(s)

describe('Statistik', () => {
  it('Mittelwert und Quantile', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5)
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3)
    const d = describeNums([4, 1, 3, 2])
    expect(d.min).toBe(1)
    expect(d.max).toBe(4)
  })
  it('Histogramm verteilt alle Werte', () => {
    const h = histogram([1, 2, 2, 3, 3, 3, 10])
    expect(h.reduce((a, b) => a + b.n, 0)).toBe(7)
    expect(h[0].from).toBe(1)
  })
})

describe('Farben', () => {
  it('liest Hex-Schreibweisen', () => {
    expect(toHex(parse('#f00'))).toBe('#ff0000')
    expect(toHex(parse('0080ff'))).toBe('#0080ff')
    expect(parse('#12345')).toBeNull()
  })
  it('Kontrast nach WCAG', () => {
    expect(contrast(parse('#000'), parse('#fff'))).toBeCloseTo(21, 5)
    expect(contrast(parse('#777'), parse('#777'))).toBeCloseTo(1, 5)
  })
  it('HSL hin und zurück', () => {
    const c = { r: 51, g: 102, b: 153 }
    const { h, s, l } = rgbToHsl(c)
    const back = hslToRgb(h, s, l)
    expect(Math.round(back.r)).toBe(51)
    expect(Math.round(back.b)).toBe(153)
  })
})

describe('Prüfsummen', () => {
  it('MD5 und CRC32 bekannter Werte', () => {
    expect(hex(md5(enc('')))).toBe('d41d8cd98f00b204e9800998ecf8427e')
    expect(hex(md5(enc('abc')))).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(crc32(enc('123456789'))).toBe('cbf43926')
  })
  it('Base32 hin und zurück', () => {
    expect(b32enc(enc('foobar'))).toBe('MZXW6YTBOI======')
    expect(new TextDecoder().decode(b32dec('MZXW6YTBOI'))).toBe('foobar')
  })
  it('TOTP nach RFC 6238 (SHA-1, 59 s)', async () => {
    const secret = b32enc(enc('12345678901234567890'), false)
    expect(await totp(secret, { time: 59 * 1000, digits: 8 })).toBe('94287082')
  })
})
