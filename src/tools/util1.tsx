import { useState } from 'react'
import { UnitTool } from '../lib/engines.tsx'
import { Tabs, money, fmtN } from '../lib/ui.tsx'
import { Chart } from '../lib/Chart.tsx'

const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })
const n = (v) => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : NaN }
const need = (...v) => { if (v.some((x) => !isFinite(n(x)))) throw new Error('Bitte alle Felder mit Zahlen ausfüllen.') }
const f2 = (x, d = 2) => fmtN(x, d)
const pct = (x, d = 2) => (isFinite(x) ? fmtN(x, d) + ' %' : '–')
const cur = { k: 'cur', l: 'Währung', t: 'select', v: 'EUR', o: ['EUR', 'CHF', 'USD', 'GBP'] }
const m = (x, o) => (isFinite(x) ? money(x, o.cur || 'EUR') : '–')
const today = () => new Date().toISOString().slice(0, 10)
const D = (s) => new Date(s + (s.length <= 10 ? 'T00:00:00' : ''))
const deDate = (d) => d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

/* ── Einheiten ── */
export const UNITS = {
  length: { l: 'Länge', u: [['m', 'Meter', 1], ['km', 'Kilometer', 1000], ['cm', 'Zentimeter', 0.01], ['mm', 'Millimeter', 0.001], ['um', 'Mikrometer', 1e-6], ['nm', 'Nanometer', 1e-9], ['mi', 'Meile', 1609.344], ['yd', 'Yard', 0.9144], ['ft', 'Fuß', 0.3048], ['in', 'Zoll', 0.0254], ['nmi', 'Seemeile', 1852], ['ly', 'Lichtjahr', 9.4607e15], ['au', 'Astronomische Einheit', 1.495978707e11]] },
  mass: { l: 'Gewicht', u: [['kg', 'Kilogramm', 1], ['g', 'Gramm', 0.001], ['mg', 'Milligramm', 1e-6], ['t', 'Tonne', 1000], ['lb', 'Pfund (lb)', 0.45359237], ['oz', 'Unze (oz)', 0.028349523125], ['st', 'Stone', 6.35029318], ['pfund', 'Pfund (500 g)', 0.5], ['ct', 'Karat', 0.0002], ['ust', 'US-Tonne', 907.18474]] },
  temp: { l: 'Temperatur', u: [['c', 'Grad Celsius', (v) => v, (v) => v], ['f', 'Grad Fahrenheit', (v) => ((v - 32) * 5) / 9, (v) => (v * 9) / 5 + 32], ['k', 'Kelvin', (v) => v - 273.15, (v) => v + 273.15], ['r', 'Grad Rankine', (v) => ((v - 491.67) * 5) / 9, (v) => ((v + 273.15) * 9) / 5]] },
  speed: { l: 'Geschwindigkeit', u: [['kmh', 'km/h', 1 / 3.6], ['ms', 'm/s', 1], ['mph', 'mph', 0.44704], ['kn', 'Knoten', 0.514444], ['fts', 'ft/s', 0.3048], ['mach', 'Mach (Meereshöhe)', 340.29], ['c', 'Lichtgeschwindigkeit', 299792458]] },
  area: { l: 'Fläche', u: [['m2', 'Quadratmeter', 1], ['km2', 'Quadratkilometer', 1e6], ['cm2', 'Quadratzentimeter', 1e-4], ['ha', 'Hektar', 1e4], ['a', 'Ar', 100], ['ac', 'Acre', 4046.8564224], ['ft2', 'Quadratfuß', 0.09290304], ['in2', 'Quadratzoll', 0.00064516], ['mi2', 'Quadratmeile', 2589988.110336], ['fb', 'Fußballfeld (7140 m²)', 7140]] },
  volume: { l: 'Volumen', u: [['l', 'Liter', 1], ['ml', 'Milliliter', 0.001], ['cl', 'Zentiliter', 0.01], ['m3', 'Kubikmeter', 1000], ['cm3', 'Kubikzentimeter', 0.001], ['gal', 'US-Gallone', 3.785411784], ['igal', 'Imperial-Gallone', 4.54609], ['qt', 'US-Quart', 0.946352946], ['pt', 'US-Pint', 0.473176473], ['cup', 'US-Cup', 0.2365882365], ['floz', 'US-Flüssigunze', 0.0295735295625], ['el', 'Esslöffel (15 ml)', 0.015], ['tl', 'Teelöffel (5 ml)', 0.005], ['bbl', 'Barrel (Öl)', 158.987294928]] },
  data: { l: 'Daten', u: [['B', 'Byte', 1], ['bit', 'Bit', 1 / 8], ['KB', 'Kilobyte (1000)', 1e3], ['MB', 'Megabyte', 1e6], ['GB', 'Gigabyte', 1e9], ['TB', 'Terabyte', 1e12], ['PB', 'Petabyte', 1e15], ['KiB', 'Kibibyte (1024)', 1024], ['MiB', 'Mebibyte', 1024 ** 2], ['GiB', 'Gibibyte', 1024 ** 3], ['TiB', 'Tebibyte', 1024 ** 4], ['Mbit', 'Megabit', 1e6 / 8], ['Gbit', 'Gigabit', 1e9 / 8]] },
  time: { l: 'Zeit', u: [['s', 'Sekunde', 1], ['ms', 'Millisekunde', 0.001], ['min', 'Minute', 60], ['h', 'Stunde', 3600], ['d', 'Tag', 86400], ['wk', 'Woche', 604800], ['mo', 'Monat (Ø)', 2629746], ['y', 'Jahr (365,2425 T.)', 31556952]] },
  pressure: { l: 'Druck', u: [['pa', 'Pascal', 1], ['hpa', 'Hektopascal', 100], ['kpa', 'Kilopascal', 1000], ['bar', 'Bar', 1e5], ['mbar', 'Millibar', 100], ['psi', 'psi', 6894.757293168], ['atm', 'Atmosphäre', 101325], ['mmhg', 'mmHg', 133.322387415]] },
  energy: { l: 'Energie', u: [['j', 'Joule', 1], ['kj', 'Kilojoule', 1000], ['cal', 'Kalorie', 4.184], ['kcal', 'Kilokalorie', 4184], ['wh', 'Wattstunde', 3600], ['kwh', 'Kilowattstunde', 3.6e6], ['ev', 'Elektronenvolt', 1.602176634e-19], ['btu', 'BTU', 1055.05585262]] },
  power: { l: 'Leistung', u: [['w', 'Watt', 1], ['kw', 'Kilowatt', 1000], ['ps', 'PS', 735.49875], ['hp', 'hp (mechanisch)', 745.699872], ['btuh', 'BTU/h', 0.29307107]] },
  fuel: { l: 'Verbrauch', u: [['l100', 'l/100 km', (v) => v, (v) => v], ['kml', 'km/l', (v) => 100 / v, (v) => 100 / v], ['mpg', 'mpg (US)', (v) => 235.214583 / v, (v) => 235.214583 / v], ['mpgi', 'mpg (UK)', (v) => 282.480936 / v, (v) => 282.480936 / v]] },
  angle: { l: 'Winkel', u: [['deg', 'Grad', 1], ['rad', 'Radiant', 180 / Math.PI], ['grad', 'Gon', 0.9], ['turn', 'Umdrehung', 360], ['arcmin', 'Bogenminute', 1 / 60], ['arcsec', 'Bogensekunde', 1 / 3600]] },
}
function UnitConverter() {
  const [cat, setCat] = useState('length')
  return (
    <>
      <Tabs tabs={Object.entries(UNITS).map(([k, v]) => [k, v.l])} value={cat} onChange={setCat} />
      <div style={{ height: 14 }} />
      <UnitTool key={cat} def={{ slug: 'unit-' + cat, units: UNITS[cat].u }} />
    </>
  )
}
const UDESC = { length: 'Längeneinheiten', mass: 'Gewichtseinheiten', temp: 'Temperaturen', speed: 'Geschwindigkeiten', area: 'Flächeneinheiten', volume: 'Volumeneinheiten', data: 'Datenmengen (dezimal und binär)' }
const U = (slug, name, cat, x: Record<string, any> = {}) => ({ slug, name, desc: `${UDESC[cat]} sofort umrechnen.`, kind: 'unit', units: UNITS[cat].u, ...x })

/* ── Finanzen ── */
function amort(P, rateYear, years, extra = 0) {
  const r = rateYear / 100 / 12, N = Math.round(years * 12)
  const pay = r ? (P * r) / (1 - (1 + r) ** -N) : P / N
  const rows = []; let bal = P, ti = 0, month = 0
  while (bal > 0.005 && month < N + 1) {
    month++
    const int = bal * r, princ = Math.min(bal, pay - int + extra)
    bal -= princ; ti += int
    rows.push({ month, int, princ, bal })
  }
  return { pay, rows, ti, months: rows.length }
}
const amortTable = (rows, o) => {
  const years = []
  for (let i = 0; i < rows.length; i += 12) { const y = rows.slice(i, i + 12); years.push([`Jahr ${i / 12 + 1}`, m(y.reduce((a, r) => a + r.int, 0), o), m(y.reduce((a, r) => a + r.princ, 0), o), m(y[y.length - 1].bal, o)]) }
  return { head: ['Zeitraum', 'Zinsen', 'Tilgung', 'Restschuld'], rows: years }
}

/* ── Mathe ── */
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a }
const gcdB = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a }
function factorize(x) {
  let v = BigInt(x); const f = []
  for (let p = 2n; p * p <= v; p += p === 2n ? 1n : 2n) { while (v % p === 0n) { f.push(p); v /= p } if (p > 10000000n) break }
  if (v > 1n) f.push(v)
  return f
}
function isPrime(x) {
  const v = BigInt(x); if (v < 2n) return false
  if (v < 4n) return true
  if (v % 2n === 0n) return false
  // Miller-Rabin, deterministisch bis 3,3·10^24
  let d = v - 1n, s = 0
  while (d % 2n === 0n) { d /= 2n; s++ }
  const pow = (b, e, mod) => { let r = 1n; b %= mod; while (e) { if (e & 1n) r = (r * b) % mod; b = (b * b) % mod; e >>= 1n } return r }
  for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n]) {
    if (a % v === 0n) continue
    let x2 = pow(a, d, v)
    if (x2 === 1n || x2 === v - 1n) continue
    let comp = true
    for (let i = 1; i < s; i++) { x2 = (x2 * x2) % v; if (x2 === v - 1n) { comp = false; break } }
    if (comp) return false
  }
  return true
}
const fmtFactors = (f) => { const c = new Map(); f.forEach((p) => c.set(p, (c.get(p) || 0) + 1)); return [...c].map(([p, k]) => (k > 1 ? `${p}${String(k).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('')}` : `${p}`)).join(' × ') }
function parseFrac(s) {
  s = String(s).trim().replace(',', '.')
  let m2 = s.match(/^(-?\d+)\s+(\d+)\/(\d+)$/)
  if (m2) { const w = +m2[1], a = +m2[2], b = +m2[3]; return [w * b + (w < 0 ? -a : a), b] }
  m2 = s.match(/^(-?\d+)\/(-?\d+)$/)
  if (m2) return [+m2[1], +m2[2]]
  if (/^-?\d+(\.\d+)?$/.test(s)) { const dec = (s.split('.')[1] || '').length; return [Math.round(+s * 10 ** dec), 10 ** dec] }
  throw new Error(`„${s}“ ist kein Bruch (z. B. 3/4, 1 1/2 oder 0,75).`)
}
const red = ([a, b]) => { if (!b) throw new Error('Division durch null.'); const g = gcd(a, b) || 1; const s = b < 0 ? -1 : 1; return [(s * a) / g, (s * b) / g] }
const fracStr = ([a, b]: number[]) => (b === 1 ? `${a}` : `${a}/${b}`)
const mixed = ([a, b]: number[]) => (Math.abs(a) > b && b !== 1 ? `${Math.trunc(a / b)} ${Math.abs(a % b)}/${b}` : fracStr([a, b]))
function factBig(k) { let r = 1n; for (let i = 2n; i <= BigInt(k); i++) r *= i; return r }

/* Zahl in Worten (Deutsch / Englisch) */
const DE1 = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn']
const DE10 = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig']
function de999(x, unit = false) {
  const h = Math.floor(x / 100), r = x % 100
  let s = h ? (h === 1 ? 'einhundert' : DE1[h] + 'hundert') : ''
  if (r) s += r < 20 ? (r === 1 ? (unit ? 'ein' : 'eins') : DE1[r]) : (r % 10 ? (r % 10 === 1 ? 'ein' : DE1[r % 10]) + 'und' : '') + DE10[Math.floor(r / 10)]
  return s
}
export function deWords(num) {
  if (num === 0n) return 'null'
  if (num < 0n) return 'minus ' + deWords(-num)
  const big = [['', ''], ['tausend', 'tausend'], ['Million', 'Millionen'], ['Milliarde', 'Milliarden'], ['Billion', 'Billionen'], ['Billiarde', 'Billiarden'], ['Trillion', 'Trillionen']]
  const parts = []; let i = 0
  while (num > 0n) {
    const g = Number(num % 1000n); num /= 1000n
    if (g) {
      if (i === 0) parts.unshift(de999(g))
      else if (i === 1) parts.unshift((g === 1 ? 'ein' : de999(g, true)) + 'tausend')
      else parts.unshift(`${g === 1 ? 'eine' : de999(g, true)} ${g === 1 ? big[i][0] : big[i][1]} `)
    }
    i++
    if (i >= big.length && num > 0n) throw new Error('Zahl zu groß.')
  }
  return parts.join('').trim()
}
const EN1 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const EN10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const en999 = (x) => { const h = Math.floor(x / 100), r = x % 100; const p = []; if (h) p.push(EN1[h] + ' hundred'); if (r) p.push(r < 20 ? EN1[r] : EN10[Math.floor(r / 10)] + (r % 10 ? '-' + EN1[r % 10] : '')); return p.join(' and ') }
export function enWords(num) {
  if (num === 0n) return 'zero'
  if (num < 0n) return 'minus ' + enWords(-num)
  const big = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion']
  const parts = []; let i = 0
  while (num > 0n) { const g = Number(num % 1000n); num /= 1000n; if (g) parts.unshift(en999(g) + (big[i] ? ' ' + big[i] : '')); i++; if (i >= big.length && num > 0n) throw new Error('Number too large.') }
  return parts.join(' ')
}
const toRoman = (x) => { if (x < 1 || x > 3999) throw new Error('Römische Zahlen gibt es nur von 1 bis 3999.'); return [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((s: string, [v, r]: any) => { while (x >= v) { s += r; x -= v } return s }, '') }
const fromRoman = (s) => { const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; s = s.toUpperCase().trim(); if (!/^[IVXLCDM]+$/.test(s)) throw new Error('Nur die Zeichen I, V, X, L, C, D und M sind erlaubt.'); let t = 0; for (let i = 0; i < s.length; i++) t += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]]; if (toRoman(t) !== s) throw new Error(`Keine gültige Schreibweise – korrekt wäre ${toRoman(t)}.`); return t }

/* Datum */
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return [t.getUTCFullYear(), Math.ceil(((+t - +y0) / 864e5 + 1) / 7)] }
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m2 = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m2 + 114) / 31), da = ((h + l - 7 * m2 + 114) % 31) + 1; return new Date(y, mo - 1, da) }
const STATES = [['', 'Nur bundesweite Feiertage'], ['BW', 'Baden-Württemberg'], ['BY', 'Bayern'], ['BE', 'Berlin'], ['BB', 'Brandenburg'], ['HB', 'Bremen'], ['HH', 'Hamburg'], ['HE', 'Hessen'], ['MV', 'Mecklenburg-Vorpommern'], ['NI', 'Niedersachsen'], ['NW', 'Nordrhein-Westfalen'], ['RP', 'Rheinland-Pfalz'], ['SL', 'Saarland'], ['SN', 'Sachsen'], ['ST', 'Sachsen-Anhalt'], ['SH', 'Schleswig-Holstein'], ['TH', 'Thüringen'], ['AT', 'Österreich'], ['CH', 'Schweiz (bundesweit)'], ['none', 'Keine Feiertage']]
export function holidays(y, st) {
  if (st === 'none') return []
  const E = easter(y), add = (d, k) => { const x = new Date(d); x.setDate(x.getDate() + k); return x }, F = (m3, d) => new Date(y, m3 - 1, d)
  if (st === 'AT') return [[F(1, 1), 'Neujahr'], [F(1, 6), 'Heilige Drei Könige'], [add(E, 1), 'Ostermontag'], [F(5, 1), 'Staatsfeiertag'], [add(E, 39), 'Christi Himmelfahrt'], [add(E, 50), 'Pfingstmontag'], [add(E, 60), 'Fronleichnam'], [F(8, 15), 'Mariä Himmelfahrt'], [F(10, 26), 'Nationalfeiertag'], [F(11, 1), 'Allerheiligen'], [F(12, 8), 'Mariä Empfängnis'], [F(12, 25), 'Christtag'], [F(12, 26), 'Stefanitag']]
  if (st === 'CH') return [[F(1, 1), 'Neujahr'], [add(E, -2), 'Karfreitag'], [add(E, 1), 'Ostermontag'], [add(E, 39), 'Auffahrt'], [add(E, 50), 'Pfingstmontag'], [F(8, 1), 'Bundesfeier'], [F(12, 25), 'Weihnachten'], [F(12, 26), 'Stephanstag']]
  const h = [[F(1, 1), 'Neujahr'], [add(E, -2), 'Karfreitag'], [add(E, 1), 'Ostermontag'], [F(5, 1), 'Tag der Arbeit'], [add(E, 39), 'Christi Himmelfahrt'], [add(E, 50), 'Pfingstmontag'], [F(10, 3), 'Tag der Deutschen Einheit'], [F(12, 25), '1. Weihnachtstag'], [F(12, 26), '2. Weihnachtstag']]
  if (['BW', 'BY', 'ST'].includes(st)) h.push([F(1, 6), 'Heilige Drei Könige'])
  if (['BE', 'MV'].includes(st)) h.push([F(3, 8), 'Frauentag'])
  if (['BW', 'BY', 'HE', 'NW', 'RP', 'SL'].includes(st)) h.push([add(E, 60), 'Fronleichnam'])
  if (st === 'SL') h.push([F(8, 15), 'Mariä Himmelfahrt'])
  if (st === 'TH') h.push([F(9, 20), 'Weltkindertag'])
  if (['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'].includes(st)) h.push([F(10, 31), 'Reformationstag'])
  if (['BW', 'BY', 'NW', 'RP', 'SL'].includes(st)) h.push([F(11, 1), 'Allerheiligen'])
  if (st === 'SN') { const d = F(11, 23); while (d.getDay() !== 3) d.setDate(d.getDate() - 1); h.push([d, 'Buß- und Bettag']) }
  if (st === 'BB') h.push([E, 'Ostersonntag'], [add(E, 49), 'Pfingstsonntag'])
  return h
}
const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
function workdays(a, b, st, sat) {
  let s = new Date(Math.min(a, b)), e = new Date(Math.max(a, b))
  const hol = new Map()
  for (let y = s.getFullYear(); y <= e.getFullYear(); y++) holidays(y, st).forEach(([d, nm]) => hol.set(key(d), nm))
  let w = 0, we = 0, hd = []
  for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    const wd = d.getDay()
    if (wd === 0 || (wd === 6 && !sat)) { we++; continue }
    if (hol.has(key(d))) { hd.push([new Date(d), hol.get(key(d))]); continue }
    w++
  }
  return { w, we, hd }
}
const parseDur = (s) => {
  s = s.trim(); if (!s) return 0
  let m3 = s.match(/^(-)?(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/)
  if (m3) return (m3[1] ? -1 : 1) * (+m3[2] * 3600 + +m3[3] * 60 + +(m3[4] || 0))
  m3 = s.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i)
  if (m3 && /\d/.test(s)) return (+(m3[1] || 0)) * 86400 + (+(m3[2] || 0)) * 3600 + (+(m3[3] || 0)) * 60 + +(m3[4] || 0)
  let t = 0, ok = false
  s.replace(/(-?\d+(?:[.,]\d+)?)\s*(d|t|tage?|h|std|stunden?|m|min|minuten?|s|sek|sekunden?)\b/gi, (_, v, u) => { ok = true; v = +v.replace(',', '.'); u = u.toLowerCase(); t += v * (/^(d|t)/.test(u) ? 86400 : /^(h|std|stu)/.test(u) ? 3600 : /^m/.test(u) ? 60 : 1) })
  if (ok) return t
  if (/^-?\d+(\.\d+)?$/.test(s)) return +s * 60
  throw new Error(`„${s}“ nicht verstanden. Beispiele: 1:30, 1h 30m, 90 (Minuten), PT1H30M`)
}
const hms = (t) => { const neg = t < 0; t = Math.abs(Math.round(t)); const h = Math.floor(t / 3600), mi = Math.floor((t % 3600) / 60), s = t % 60; return `${neg ? '-' : ''}${h}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}` }
const iso = (t) => { t = Math.round(Math.abs(t)); const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), mi = Math.floor((t % 3600) / 60), s = t % 60; return `P${d ? d + 'D' : ''}T${h ? h + 'H' : ''}${mi ? mi + 'M' : ''}${s || (!h && !mi) ? s + 'S' : ''}`.replace(/T$/, '') }
const words = (t) => { t = Math.round(Math.abs(t)); const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), mi = Math.floor((t % 3600) / 60), s = t % 60; return [d && `${d} ${d === 1 ? 'Tag' : 'Tage'}`, h && `${h} Std.`, mi && `${mi} Min.`, s && `${s} Sek.`].filter(Boolean).join(' ') || '0 Sek.' }
function diffYMD(a, b) {
  let y = b.getFullYear() - a.getFullYear(), mo = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate()
  if (d < 0) { mo--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate() }
  if (mo < 0) { y--; mo += 12 }
  return [y, mo, d]
}

export default [
  { slug: 'unit-converter', name: 'Einheiten-Umrechner', desc: 'Länge, Gewicht, Temperatur, Daten, Geschwindigkeit und mehr.', C: UnitConverter, top: 1, k: 'umrechnen konvertieren einheit' },
  C('compound-interest', 'Zinseszins-Rechner', 'Vermögenswachstum mit Sparrate, Jahr für Jahr.', [
    { k: 'p', l: 'Startkapital', t: 'number', v: 10000 }, { k: 'c', l: 'Monatliche Sparrate', t: 'number', v: 200 },
    { k: 'r', l: 'Zinssatz pro Jahr', t: 'number', v: 6, step: 0.1, unit: '%' }, { k: 'y', l: 'Laufzeit', t: 'number', v: 20, unit: 'Jahre', max: 100 },
    { k: 'f', l: 'Zinsgutschrift', t: 'select', v: '12', o: [['1', 'jährlich'], ['4', 'vierteljährlich'], ['12', 'monatlich'], ['365', 'täglich']] },
    { k: 'tax', l: 'Steuer auf Erträge (optional)', t: 'number', v: 0, unit: '%' }, cur,
  ], (o) => {
    need(o.p, o.r, o.y)
    const months = Math.min(1200, Math.round(o.y * 12)), fr = +o.f
    const mr = (1 + o.r / 100 / fr) ** (fr / 12) - 1
    let bal = +o.p, paid = +o.p; const rows = [], pts = []
    for (let i = 1; i <= months; i++) { bal = bal * (1 + mr) + +o.c; paid += +o.c; if (i % 12 === 0 || i === months) { const gain = bal - paid; rows.push([`Jahr ${Math.ceil(i / 12)}`, m(paid, o), m(gain, o), m(bal, o)]); pts.push({ label: String(Math.ceil(i / 12)), value: bal }) } }
    const gain = bal - paid, net = bal - gain * (+o.tax || 0) / 100
    return { kv: [['Endkapital', m(bal, o), 1], ['Eingezahlt', m(paid, o)], ['Zinserträge', m(gain, o)], ...(+o.tax ? [['Nach Steuern', m(net, o)]] : []), ['Effektiver Jahreszins', pct(((1 + o.r / 100 / fr) ** fr - 1) * 100)]], node: <Chart kind="line" points={pts} title="zinseszins" />, table: { head: ['Zeitraum', 'Eingezahlt', 'Zinsen gesamt', 'Kontostand'], rows } }
  }, { top: 1, k: 'sparen anlage zinsen' }),
  U('length-converter', 'Längen umrechnen', 'length', { k: 'meter zoll fuß meile' }),
  U('weight-converter', 'Gewicht umrechnen', 'mass', { k: 'kilo pfund unze' }),
  U('temperature-converter', 'Temperatur umrechnen', 'temp', { k: 'celsius fahrenheit kelvin' }),
  U('speed-converter', 'Geschwindigkeit umrechnen', 'speed', { k: 'kmh mph knoten' }),
  U('area-converter', 'Fläche umrechnen', 'area', { k: 'quadratmeter hektar' }),
  U('volume-converter', 'Volumen umrechnen', 'volume', { k: 'liter gallone' }),
  U('bytes-converter', 'Datenmengen umrechnen', 'data', { from: 4, k: 'byte mb gb kib' }),
  C('percentage-calculator', 'Prozentrechner', 'Prozent von, wie viel Prozent, Veränderung und Unterschied.', [
    { k: 'mode', l: 'Frage', t: 'select', v: 'of', o: [['of', 'Wie viel sind X % von Y?'], ['what', 'X ist wie viel % von Y?'], ['change', 'Veränderung von X auf Y in %'], ['base', 'X sind Y % – was ist 100 %?'], ['add', 'Y plus/minus X %'], ['diff', 'Prozentualer Unterschied X / Y']] },
    { k: 'x', l: 'X', t: 'number', v: 15 }, { k: 'y', l: 'Y', t: 'number', v: 240 },
  ], (o) => {
    need(o.x, o.y); const x = +o.x, y = +o.y
    switch (o.mode) {
      case 'of': return [[`${f2(x)} % von ${f2(y)}`, f2((x / 100) * y, 4), 1]]
      case 'what': return [[`${f2(x)} von ${f2(y)}`, pct((x / y) * 100, 4), 1]]
      case 'change': return [['Veränderung', pct(((y - x) / Math.abs(x)) * 100, 4), 1], ['Absolut', f2(y - x, 4)], ['Faktor', f2(y / x, 4) + ' ×']]
      case 'base': return [['100 %', f2(x / (y / 100), 4), 1]]
      case 'add': return [[`${f2(y)} + ${f2(x)} %`, f2(y * (1 + x / 100), 4), 1], [`${f2(y)} − ${f2(x)} %`, f2(y * (1 - x / 100), 4)]]
      default: return [['Unterschied', pct((Math.abs(x - y) / ((x + y) / 2)) * 100, 4), 1]]
    }
  }, { top: 1, k: 'prozent rechnen' }),
  C('percentage-change', 'Prozentuale Veränderung', 'Zu- oder Abnahme zwischen zwei Werten.', [{ k: 'a', l: 'Alter Wert', t: 'number', v: 80 }, { k: 'b', l: 'Neuer Wert', t: 'number', v: 92 }], (o) => { need(o.a, o.b); const c = ((o.b - o.a) / Math.abs(o.a)) * 100; return [[c >= 0 ? 'Zunahme' : 'Abnahme', pct(Math.abs(c), 4), 1], ['Differenz', f2(o.b - o.a, 4)], ['Faktor', f2(o.b / o.a, 4) + ' ×'], ['Zurück auf alten Wert', pct(((o.a - o.b) / o.b) * 100, 4)]] }),
  C('ratio-calculator', 'Verhältnis-Rechner', 'Verhältnisse kürzen und a : b = c : x lösen.', [{ k: 'a', l: 'a', t: 'number', v: 16 }, { k: 'b', l: 'b', t: 'number', v: 9 }, { k: 'c', l: 'c (optional)', t: 'number', v: 1920 }], (o) => {
    need(o.a, o.b); const dec = Math.max(...[o.a, o.b].map((v) => (String(v).split('.')[1] || '').length)), A = Math.round(o.a * 10 ** dec), B = Math.round(o.b * 10 ** dec), g = gcd(A, B)
    return [['Gekürzt', `${A / g} : ${B / g}`, 1], ['Dezimal', f2(o.a / o.b, 6)], ['Als 1 : n', `1 : ${f2(o.b / o.a, 4)}`], ...(isFinite(n(o.c)) && o.c !== '' ? [[`${o.a} : ${o.b} = ${o.c} : x`, `x = ${f2((o.b * o.c) / o.a, 6)}`]] : [])]
  }),
  C('cagr-calculator', 'CAGR-Rechner', 'Durchschnittliche jährliche Wachstumsrate zwischen zwei Werten.', [{ k: 'a', l: 'Anfangswert', t: 'number', v: 10000 }, { k: 'b', l: 'Endwert', t: 'number', v: 18500 }, { k: 'y', l: 'Jahre', t: 'number', v: 5, step: 0.1 }], (o) => { need(o.a, o.b, o.y); if (o.a <= 0 || o.b < 0) throw new Error('Werte müssen positiv sein.'); const g = ((o.b / o.a) ** (1 / o.y) - 1) * 100; return [['CAGR', pct(g, 3), 1], ['Gesamtwachstum', pct((o.b / o.a - 1) * 100)], ['Verdopplung alle', g > 0 ? f2(Math.log(2) / Math.log(1 + g / 100), 1) + ' Jahre' : '–']] }),
  C('loan-calculator', 'Kreditrechner', 'Monatsrate, Gesamtzinsen und Tilgungsplan.', [
    { k: 'p', l: 'Kreditbetrag', t: 'number', v: 25000 }, { k: 'r', l: 'Sollzins p. a.', t: 'number', v: 6.5, step: 0.01, unit: '%' },
    { k: 'y', l: 'Laufzeit', t: 'number', v: 5, unit: 'Jahre', step: 0.5 }, { k: 'x', l: 'Sondertilgung pro Monat', t: 'number', v: 0 }, cur,
  ], (o) => { need(o.p, o.r, o.y); const a = amort(+o.p, +o.r, +o.y, +o.x || 0); return { kv: [['Monatsrate', m(a.pay, o), 1], ['Gesamtzinsen', m(a.ti, o)], ['Gesamtbetrag', m(+o.p + a.ti, o)], ['Laufzeit', `${a.months} Monate`]], table: amortTable(a.rows, o) } }, { top: 1, k: 'darlehen rate kredit' }),
  C('emi-calculator', 'Ratenrechner (Annuität)', 'Gleichbleibende Monatsrate für jedes Darlehen.', [{ k: 'p', l: 'Betrag', t: 'number', v: 15000 }, { k: 'r', l: 'Zinssatz p. a.', t: 'number', v: 7.9, step: 0.01, unit: '%' }, { k: 'mo', l: 'Laufzeit', t: 'number', v: 48, unit: 'Monate' }, cur], (o) => { need(o.p, o.r, o.mo); const a = amort(+o.p, +o.r, o.mo / 12); return [['Monatsrate', m(a.pay, o), 1], ['Zinsen gesamt', m(a.ti, o)], ['Rückzahlung gesamt', m(+o.p + a.ti, o)], ['Zinsanteil erste Rate', m(a.rows[0]?.int, o)]] }, { k: 'emi rate annuität' }),
  C('discount-calculator', 'Rabatt-Rechner', 'Endpreis, Ersparnis und kombinierte Rabatte.', [{ k: 'p', l: 'Originalpreis', t: 'number', v: 129.99, step: 0.01 }, { k: 'd1', l: 'Rabatt', t: 'number', v: 30, unit: '%' }, { k: 'd2', l: 'Zusätzlicher Rabatt (optional)', t: 'number', v: 10, unit: '%' }, { k: 'coupon', l: 'Gutschein (Betrag)', t: 'number', v: 0 }, cur], (o) => {
    need(o.p); const after1 = o.p * (1 - (+o.d1 || 0) / 100), after2 = after1 * (1 - (+o.d2 || 0) / 100), fin = Math.max(0, after2 - (+o.coupon || 0))
    return [['Endpreis', m(fin, o), 1], ['Ersparnis', m(o.p - fin, o)], ['Gesamtrabatt', pct(((o.p - fin) / o.p) * 100)], ...(+o.d2 ? [['Nach erstem Rabatt', m(after1, o)], ['Hinweis', `${o.d1} % + ${o.d2} % sind nicht ${+o.d1 + +o.d2} %`]] : [])]
  }),
  C('tip-calculator', 'Trinkgeld-Rechner', 'Trinkgeld berechnen und die Rechnung aufteilen.', [{ k: 'b', l: 'Rechnungsbetrag', t: 'number', v: 86.4, step: 0.01 }, { k: 't', l: 'Trinkgeld', t: 'range', v: 10, min: 0, max: 30, unit: '%' }, { k: 'p', l: 'Personen', t: 'number', v: 3, min: 1 }, { k: 'round', l: 'Gesamtsumme aufrunden', t: 'check' }, cur], (o) => {
    need(o.b); let tot = o.b * (1 + o.t / 100); if (o.round) tot = Math.ceil(tot); const tip = tot - o.b
    return [['Pro Person', m(tot / Math.max(1, o.p), o), 1], ['Trinkgeld', m(tip, o)], ['Gesamt', m(tot, o)], ['Trinkgeld pro Person', m(tip / Math.max(1, o.p), o)]]
  }),
  C('time-calculator', 'Zeitrechner', 'Stunden, Minuten und Sekunden addieren und subtrahieren.', [{ k: 'a', l: 'Zeit A', v: '2:45:30' }, { k: 'op', l: 'Rechnung', t: 'select', v: '+', o: [['+', 'plus'], ['-', 'minus'], ['*', 'mal (Zahl)'], ['/', 'geteilt durch (Zahl)']] }, { k: 'b', l: 'Zeit B oder Zahl', v: '1:20:45' }], (o) => {
    const a = parseDur(o.a), b = o.op === '*' || o.op === '/' ? n(o.b) : parseDur(o.b)
    const r = o.op === '+' ? a + b : o.op === '-' ? a - b : o.op === '*' ? a * b : a / b
    return [['Ergebnis', hms(r), 1], ['In Worten', words(r)], ['Dezimalstunden', f2(r / 3600, 4)], ['Minuten', f2(r / 60, 2)], ['Sekunden', f2(r, 0)]]
  }, { k: 'stunden addieren' }),
  C('date-difference', 'Tage zwischen Daten', 'Tage, Wochen und Werktage zwischen zwei Daten.', [{ k: 'a', l: 'Von', t: 'date', v: today }, { k: 'b', l: 'Bis', t: 'date', v: `${new Date().getFullYear()}-12-31` }, { k: 'incl', l: 'Enddatum mitzählen', t: 'check' }], (o) => {
    const a = D(o.a), b = D(o.b); const days = Math.round((+b - +a) / 864e5) + (o.incl ? Math.sign(+b - +a || 1) : 0)
    const [y, mo, d] = diffYMD(a < b ? a : b, a < b ? b : a), w = workdays(a, o.incl ? b : new Date(+b - 864e5), '', false)
    return [['Tage', days.toLocaleString('de-DE'), 1], ['Wochen', `${Math.floor(Math.abs(days) / 7)} Wochen, ${Math.abs(days) % 7} Tage`], ['Jahre/Monate/Tage', `${y} J., ${mo} M., ${d} T.`], ['Werktage (Mo–Fr)', w.w], ['Stunden', (Math.abs(days) * 24).toLocaleString('de-DE')], ['Monate (ca.)', f2(Math.abs(days) / 30.4369, 1)]]
  }, { top: 1, k: 'datum differenz tage zählen' }),
  C('simple-interest', 'Einfache Zinsen', 'Zinsen auf ein Kapital ohne Zinseszins.', [{ k: 'p', l: 'Kapital', t: 'number', v: 5000 }, { k: 'r', l: 'Zinssatz p. a.', t: 'number', v: 3.5, step: 0.01, unit: '%' }, { k: 'd', l: 'Laufzeit', t: 'number', v: 180 }, { k: 'u', l: 'Einheit', t: 'select', v: 'd', o: [['d', 'Tage (act/360)'], ['d365', 'Tage (act/365)'], ['m', 'Monate'], ['y', 'Jahre']] }, cur], (o) => { need(o.p, o.r, o.d); const t = o.u === 'd' ? o.d / 360 : o.u === 'd365' ? o.d / 365 : o.u === 'm' ? o.d / 12 : +o.d; const z = o.p * o.r / 100 * t; return [['Zinsen', m(z, o), 1], ['Endbetrag', m(+o.p + z, o)], ['Zinsen pro Tag', m(z / (t * 365), o)]] }),
  C('sip-calculator', 'Sparplan-Rechner', 'Endwert eines monatlichen Sparplans (z. B. ETF).', [{ k: 'c', l: 'Monatliche Rate', t: 'number', v: 300 }, { k: 'r', l: 'Erwartete Rendite p. a.', t: 'number', v: 7, step: 0.1, unit: '%' }, { k: 'y', l: 'Jahre', t: 'number', v: 25 }, { k: 'inc', l: 'Rate jährlich erhöhen um', t: 'number', v: 0, unit: '%' }, { k: 'fee', l: 'Laufende Kosten (TER)', t: 'number', v: 0.2, step: 0.01, unit: '%' }, cur], (o) => {
    need(o.c, o.r, o.y); const mr = (1 + (o.r - (+o.fee || 0)) / 100) ** (1 / 12) - 1; let bal = 0, paid = 0, rate = +o.c; const pts = []
    for (let i = 1; i <= Math.min(1200, o.y * 12); i++) { bal = (bal + rate) * (1 + mr); paid += rate; if (i % 12 === 0) { pts.push({ label: String(i / 12), value: bal }); rate *= 1 + (+o.inc || 0) / 100 } }
    return { kv: [['Endwert', m(bal, o), 1], ['Eingezahlt', m(paid, o)], ['Ertrag', m(bal - paid, o)], ['Vervielfachung', f2(bal / paid, 2) + ' ×']], node: <Chart kind="line" points={pts} title="sparplan" /> }
  }, { k: 'etf sparplan sip' }),
  C('inflation-calculator', 'Inflationsrechner', 'Künftige Preise und Kaufkraft über die Zeit.', [{ k: 'a', l: 'Betrag heute', t: 'number', v: 1000 }, { k: 'r', l: 'Inflation p. a.', t: 'number', v: 2.5, step: 0.1, unit: '%' }, { k: 'y', l: 'Jahre', t: 'number', v: 10 }, cur], (o) => { need(o.a, o.r, o.y); const f = (1 + o.r / 100) ** o.y; return [['Kostet dann', m(o.a * f, o), 1], ['Kaufkraft heutiger Betrag', m(o.a / f, o)], ['Wertverlust', pct((1 - 1 / f) * 100)], ['Preisanstieg gesamt', pct((f - 1) * 100)]] }),
  C('savings-goal', 'Sparziel-Rechner', 'Wie lange es bis zum Sparziel dauert – oder welche Rate nötig ist.', [{ k: 'goal', l: 'Sparziel', t: 'number', v: 20000 }, { k: 'start', l: 'Schon gespart', t: 'number', v: 2000 }, { k: 'c', l: 'Monatliche Sparrate', t: 'number', v: 400 }, { k: 'r', l: 'Zinssatz p. a.', t: 'number', v: 3, step: 0.1, unit: '%' }, { k: 'mo', l: 'Oder: Ziel in Monaten', t: 'number', v: 36 }, cur], (o) => {
    need(o.goal, o.c); const r = (+o.r || 0) / 100 / 12; let bal = +o.start || 0, mo = 0
    while (bal < o.goal && mo < 1200) { bal = bal * (1 + r) + +o.c; mo++ }
    const N = +o.mo, need2 = N ? (r ? (o.goal - (o.start || 0) * (1 + r) ** N) * r / ((1 + r) ** N - 1) : (o.goal - (o.start || 0)) / N) : NaN
    const dt = new Date(); dt.setMonth(dt.getMonth() + mo)
    return [['Dauer', mo >= 1200 ? 'über 100 Jahre' : `${Math.floor(mo / 12)} Jahre, ${mo % 12} Monate`, 1], ['Erreicht ca.', dt.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })], ...(N ? [[`Nötige Rate für ${N} Monate`, m(Math.max(0, need2), o)]] : [])]
  }),
  C('rule-of-72', '72er-Regel', 'In wie vielen Jahren sich eine Geldanlage verdoppelt.', [{ k: 'r', l: 'Zinssatz / Rendite p. a.', t: 'number', v: 6, step: 0.1, unit: '%' }], (o) => { need(o.r); return [['Faustregel (72 / r)', f2(72 / o.r, 1) + ' Jahre', 1], ['Exakt', f2(Math.log(2) / Math.log(1 + o.r / 100), 2) + ' Jahre'], ['Verdreifachung (114 / r)', f2(114 / o.r, 1) + ' Jahre'], ['Halbierung bei Inflation r', f2(72 / o.r, 1) + ' Jahre']] }),
  C('unit-price', 'Grundpreis-Vergleich', 'Welche Packung ist pro Gramm, Milliliter oder Stück günstiger?', [
    { k: 'p1', l: 'Preis A', t: 'number', v: 2.49, step: 0.01 }, { k: 'q1', l: 'Menge A', t: 'number', v: 500 },
    { k: 'p2', l: 'Preis B', t: 'number', v: 3.99, step: 0.01 }, { k: 'q2', l: 'Menge B', t: 'number', v: 1000 },
    { k: 'p3', l: 'Preis C (optional)', t: 'number', v: '', step: 0.01 }, { k: 'q3', l: 'Menge C', t: 'number', v: '' },
    { k: 'u', l: 'Einheit', t: 'select', v: 'g', o: [['g', 'Gramm → Preis/kg'], ['ml', 'Milliliter → Preis/l'], ['st', 'Stück']] }, cur,
  ], (o) => {
    const f = o.u === 'st' ? 1 : 1000, lab = o.u === 'g' ? 'kg' : o.u === 'ml' ? 'l' : 'Stück'
    const items = [['A', o.p1, o.q1], ['B', o.p2, o.q2], ['C', o.p3, o.q3]].filter(([, p, q]) => isFinite(n(p)) && n(q) > 0).map(([k, p, q]) => [k, (p / q) * f])
    if (items.length < 2) throw new Error('Mindestens zwei Angebote eingeben.')
    const best = items.reduce((a, b) => (b[1] < a[1] ? b : a))
    return [[`Günstiger: ${best[0]}`, `${m(best[1], o)} / ${lab}`, 1], ...items.map(([k, v]) => [`${k}`, `${m(v, o)} / ${lab}${k !== best[0] ? ` (+${pct(((v - best[1]) / best[1]) * 100, 1)})` : ''}`])]
  }, { k: 'grundpreis vergleich günstiger' }),
  C('vat-calculator', 'Mehrwertsteuer-Rechner', 'Umsatzsteuer aufschlagen oder herausrechnen.', [{ k: 'a', l: 'Betrag', t: 'number', v: 100, step: 0.01 }, { k: 'dir', l: 'Betrag ist', t: 'radio', v: 'net', o: [['net', 'Netto'], ['gross', 'Brutto']] }, { k: 'r', l: 'Steuersatz', t: 'select', v: '19', o: [['19', '19 % (DE)'], ['7', '7 % (DE ermäßigt)'], ['20', '20 % (AT)'], ['10', '10 % (AT ermäßigt)'], ['8.1', '8,1 % (CH)'], ['2.6', '2,6 % (CH reduziert)'], ['custom', 'Eigener Satz']] }, { k: 'cr', l: 'Eigener Satz', t: 'number', v: 21, unit: '%', if: (o) => o.r === 'custom' }, cur], (o) => {
    need(o.a); const r = (o.r === 'custom' ? +o.cr : +o.r) / 100, net = o.dir === 'net' ? +o.a : o.a / (1 + r), gross = net * (1 + r)
    return [[o.dir === 'net' ? 'Brutto' : 'Netto', m(o.dir === 'net' ? gross : net, o), 1], ['Steuerbetrag', m(gross - net, o)], ['Netto', m(net, o)], ['Brutto', m(gross, o)]]
  }, { k: 'mwst ust brutto netto' }),
  { slug: 'average-calculator', name: 'Durchschnitt', desc: 'Mittelwert, Summe und Anzahl einer Zahlenliste.', kind: 'text', fn: (t) => { const a = t.split(/[\s;]+|,(?=\s|$)/).map((x) => n(x)).filter(isFinite); if (!a.length) return ''; const s = a.reduce((x, y) => x + y, 0), so = [...a].sort((x, y) => x - y), md = so.length % 2 ? so[(so.length - 1) / 2] : (so[so.length / 2 - 1] + so[so.length / 2]) / 2; return [['Durchschnitt', f2(s / a.length, 6), 1], ['Summe', f2(s, 6)], ['Anzahl', a.length], ['Median', f2(md, 6)], ['Minimum', f2(so[0], 6)], ['Maximum', f2(so[so.length - 1], 6)]] }, sample: '4\n8\n15\n16\n23\n42', ph: 'Zahlen, je Zeile oder durch Leerzeichen getrennt', k: 'mittelwert schnitt' },
  { slug: 'weighted-average', name: 'Gewichteter Durchschnitt', desc: 'Durchschnitt, bei dem jeder Wert ein Gewicht hat.', kind: 'text', fn: (t) => { const rows = t.split('\n').map((l) => l.split(/[\s;:|]+|,(?=\s)/).map(n)).filter((r) => r.length >= 2 && isFinite(r[0]) && isFinite(r[1])); if (!rows.length) return ''; const w = rows.reduce((a, r) => a + r[1], 0), s = rows.reduce((a, r) => a + r[0] * r[1], 0); return [['Gewichteter Durchschnitt', f2(s / w, 6), 1], ['Summe der Gewichte', f2(w, 4)], ['Ungewichtet', f2(rows.reduce((a, r) => a + r[0], 0) / rows.length, 6)], ['Werte', rows.length]] }, sample: '1,7 3\n2,3 2\n1,0 4\n3,0 1', inLabel: 'Pro Zeile: Wert und Gewicht (z. B. Note ECTS)', k: 'noten ects schnitt' },
  { slug: 'prime-checker', name: 'Primzahl-Prüfer', desc: 'Ist es eine Primzahl? Primfaktoren und nächste Primzahl.', kind: 'calc', f: [{ k: 'x', l: 'Zahl', v: '1000003' }], fn: (o) => {
    const s = String(o.x).replace(/[\s.]/g, ''); if (!/^\d+$/.test(s)) throw new Error('Bitte eine positive ganze Zahl eingeben.'); const v = BigInt(s)
    const p = isPrime(v); let nx = v + 1n; while (!isPrime(nx)) nx++; let pv = v - 1n; while (pv > 1n && !isPrime(pv)) pv--
    return [['Ergebnis', p ? 'Primzahl ✓' : v < 2n ? 'Keine Primzahl' : 'Keine Primzahl', 1], ['Primfaktoren', v < 2n ? '–' : p ? s : v < 10n ** 18n ? fmtFactors(factorize(v)) : 'zu groß zum Zerlegen'], ['Nächste Primzahl', String(nx)], ['Vorherige Primzahl', pv > 1n ? String(pv) : '–']]
  }, k: 'primzahl faktorisierung' },
  { slug: 'gcd-lcm', name: 'ggT & kgV', desc: 'Größter gemeinsamer Teiler und kleinstes gemeinsames Vielfaches.', kind: 'calc', f: [{ k: 'v', l: 'Zahlen (kommagetrennt)', v: '84, 126, 210', w: 1 }], fn: (o) => { const a = String(o.v).split(/[,;\s]+/).filter(Boolean).map((x) => BigInt(x.replace(/\D/g, '') || '0')).filter((x) => x > 0n); if (a.length < 2) throw new Error('Mindestens zwei positive Zahlen.'); const g = a.reduce(gcdB), l = a.reduce((x, y) => (x * y) / gcdB(x, y)); return [['ggT', String(g), 1], ['kgV', String(l)], ['Teilerfremd', g === 1n ? 'ja' : 'nein']] }, k: 'ggt kgv teiler' },
  { slug: 'factorial-calculator', name: 'Fakultät', desc: 'Exaktes n! auch für große Zahlen.', kind: 'calc', f: [{ k: 'x', l: 'n', t: 'number', v: 25, min: 0, max: 5000 }], fn: (o) => { const k = Math.floor(+o.x); if (k < 0 || k > 5000) throw new Error('n muss zwischen 0 und 5000 liegen.'); const r = factBig(k).toString(); return { kv: [[`${k}!`, r.length > 30 ? `${r[0]},${r.slice(1, 8)} × 10^${r.length - 1}` : BigInt(r).toLocaleString('de-DE'), 1], ['Stellen', r.length], ['Endnullen', (r.match(/0+$/) || [''])[0].length]], text: r } }, k: 'fakultät n!' },
  { slug: 'exponent-calculator', name: 'Potenzen & Wurzeln', desc: 'Potenzen und n-te Wurzeln berechnen.', kind: 'calc', f: [{ k: 'b', l: 'Basis', t: 'number', v: 2 }, { k: 'e', l: 'Exponent / Wurzelgrad', t: 'number', v: 10 }], fn: (o) => { need(o.b, o.e); const b = +o.b, e = +o.e; const exact = Number.isInteger(b) && Number.isInteger(e) && e >= 0 && e <= 2000 ? (BigInt(b) ** BigInt(e)).toString() : null; const root = b < 0 && e % 2 === 1 ? -((-b) ** (1 / e)) : b ** (1 / e); return { kv: [[`${b}^${e}`, exact && exact.length < 40 ? BigInt(exact).toLocaleString('de-DE') : (b ** e).toPrecision(12), 1], [`${e}-te Wurzel aus ${b}`, isFinite(root) ? f2(root, 10) : 'nicht reell'], [`${b}²`, f2(b * b, 6)], [`√${b}`, b >= 0 ? f2(Math.sqrt(b), 10) : 'nicht reell'], [`∛${b}`, f2(Math.cbrt(b), 10)]], text: exact && exact.length >= 40 ? exact : null } }, k: 'hoch potenz wurzel' },
  { slug: 'logarithm-calculator', name: 'Logarithmus', desc: 'log zu jeder Basis, ln und log₂.', kind: 'calc', f: [{ k: 'x', l: 'Zahl', t: 'number', v: 1000 }, { k: 'b', l: 'Basis', t: 'number', v: 10 }], fn: (o) => { need(o.x, o.b); if (o.x <= 0) throw new Error('Logarithmus nur für positive Zahlen.'); return [[`log_${o.b}(${o.x})`, f2(Math.log(o.x) / Math.log(o.b), 10), 1], ['ln (Basis e)', f2(Math.log(o.x), 10)], ['log₁₀', f2(Math.log10(o.x), 10)], ['log₂', f2(Math.log2(o.x), 10)]] } },
  { slug: 'modulo-calculator', name: 'Modulo-Rechner', desc: 'Modulo vs. Rest und der ganzzahlige Quotient.', kind: 'calc', f: [{ k: 'a', l: 'Dividend a', t: 'number', v: -17 }, { k: 'b', l: 'Divisor b', t: 'number', v: 5 }], fn: (o) => { need(o.a, o.b); if (+o.b === 0) throw new Error('Division durch null.'); const a = +o.a, b = +o.b, rem = a % b, mod = ((a % b) + b) % b; return [['a mod b (mathematisch)', f2(mod, 10), 1], ['Rest (JavaScript/C %)', f2(rem, 10)], ['Ganzzahliger Quotient (abgerundet)', Math.floor(a / b)], ['Quotient (abgeschnitten)', Math.trunc(a / b)], ['Probe', `${Math.floor(a / b)} × ${b} + ${f2(mod, 6)} = ${a}`]] } },
  { slug: 'quadratic-solver', name: 'Quadratische Gleichung', desc: 'Reelle und komplexe Lösungen von ax² + bx + c = 0.', kind: 'calc', f: [{ k: 'a', l: 'a', t: 'number', v: 1 }, { k: 'b', l: 'b', t: 'number', v: -3 }, { k: 'c', l: 'c', t: 'number', v: -10 }], fn: (o) => {
    need(o.a, o.b, o.c); const a = +o.a, b = +o.b, c = +o.c
    if (!a) { if (!b) throw new Error('Keine Gleichung (a und b sind 0).'); return [['Lineare Lösung', `x = ${f2(-c / b, 8)}`, 1]] }
    const d = b * b - 4 * a * c, vx = -b / (2 * a)
    const sol = d > 0 ? [`x₁ = ${f2((-b + Math.sqrt(d)) / (2 * a), 8)}`, `x₂ = ${f2((-b - Math.sqrt(d)) / (2 * a), 8)}`] : d === 0 ? [`x = ${f2(vx, 8)} (doppelt)`] : [`x₁ = ${f2(vx, 6)} + ${f2(Math.sqrt(-d) / (2 * Math.abs(a)), 6)}i`, `x₂ = ${f2(vx, 6)} − ${f2(Math.sqrt(-d) / (2 * Math.abs(a)), 6)}i`]
    return [['Lösungen', sol.join('  ·  '), 1], ['Diskriminante', f2(d, 6)], ['Scheitelpunkt', `(${f2(vx, 4)} | ${f2(a * vx * vx + b * vx + c, 4)})`], ['Art', d > 0 ? 'zwei reelle Lösungen' : d === 0 ? 'eine reelle Lösung' : 'zwei komplexe Lösungen']]
  }, k: 'pq formel mitternachtsformel' },
  { slug: 'fraction-calculator', name: 'Bruchrechner', desc: 'Brüche addieren, subtrahieren, multiplizieren und dividieren.', kind: 'calc', f: [{ k: 'a', l: 'Bruch A', v: '3/4' }, { k: 'op', l: 'Rechnung', t: 'select', v: '+', o: [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷']] }, { k: 'b', l: 'Bruch B', v: '1 2/3' }], fn: (o) => {
    const [a1, a2] = parseFrac(o.a), [b1, b2] = parseFrac(o.b)
    const r = red(o.op === '+' ? [a1 * b2 + b1 * a2, a2 * b2] : o.op === '-' ? [a1 * b2 - b1 * a2, a2 * b2] : o.op === '*' ? [a1 * b1, a2 * b2] : [a1 * b2, a2 * b1])
    return [['Ergebnis', fracStr(r), 1], ['Gemischte Zahl', mixed(r)], ['Dezimal', f2(r[0] / r[1], 8)], ['Prozent', pct((r[0] / r[1]) * 100, 4)]]
  }, k: 'bruch kürzen' },
  C('split-bill', 'Rechnung teilen', 'Rechnung und Trinkgeld auf mehrere Personen aufteilen.', [{ k: 'b', l: 'Betrag', t: 'number', v: 142.6, step: 0.01 }, { k: 't', l: 'Trinkgeld', t: 'number', v: 10, unit: '%' }, { k: 'p', l: 'Personen', t: 'number', v: 4, min: 1 }, { k: 'r', l: 'Pro Person aufrunden auf', t: 'select', v: '0.5', o: [['0.01', '1 Cent'], ['0.5', '50 Cent'], ['1', '1 Euro'], ['5', '5 Euro']] }, cur], (o) => { need(o.b, o.p); const tot = o.b * (1 + (+o.t || 0) / 100), per = tot / o.p, r = +o.r, per2 = Math.ceil(per / r - 1e-9) * r; return [['Pro Person', m(per2, o), 1], ['Genau', m(per, o)], ['Gesamt mit Trinkgeld', m(tot, o)], ['Eingesammelt', m(per2 * o.p, o)], ['Extra-Trinkgeld durch Runden', m(per2 * o.p - tot, o)]] }),
  C('proportion-calculator', 'Dreisatz', 'a : b = c : x lösen – direkt oder umgekehrt proportional.', [{ k: 'kind', l: 'Art', t: 'radio', v: 'direct', o: [['direct', 'proportional'], ['inverse', 'umgekehrt proportional']] }, { k: 'a', l: 'a (Menge 1)', t: 'number', v: 3 }, { k: 'b', l: 'b (Wert 1)', t: 'number', v: 4.5 }, { k: 'c', l: 'c (Menge 2)', t: 'number', v: 7 }], (o) => { need(o.a, o.b, o.c); const x = o.kind === 'direct' ? (o.b * o.c) / o.a : (o.a * o.b) / o.c; return [['x', f2(x, 8), 1], ['Rechnung', o.kind === 'direct' ? `${o.b} × ${o.c} ÷ ${o.a}` : `${o.a} × ${o.b} ÷ ${o.c}`], ['Pro Einheit', f2(o.b / o.a, 8)]] }, { k: 'dreisatz verhältnis' }),
  C('mortgage-calculator', 'Baufinanzierung', 'Monatsrate, Zinsen und Tilgungsplan für Immobilienkredite.', [
    { k: 'price', l: 'Kaufpreis', t: 'number', v: 450000 }, { k: 'eq', l: 'Eigenkapital', t: 'number', v: 90000 },
    { k: 'side', l: 'Kaufnebenkosten', t: 'number', v: 10, unit: '%', step: 0.1, hint: 'Grunderwerbsteuer, Notar, Makler' },
    { k: 'r', l: 'Sollzins p. a.', t: 'number', v: 3.6, step: 0.01, unit: '%' }, { k: 'mode', l: 'Rate über', t: 'radio', v: 'tilg', o: [['tilg', 'Anfangstilgung'], ['years', 'Laufzeit']] },
    { k: 'tilg', l: 'Anfängliche Tilgung', t: 'number', v: 2, step: 0.1, unit: '%', if: (o) => o.mode === 'tilg' }, { k: 'y', l: 'Laufzeit', t: 'number', v: 30, unit: 'Jahre', if: (o) => o.mode === 'years' },
    { k: 'fix', l: 'Zinsbindung', t: 'number', v: 10, unit: 'Jahre' }, cur,
  ], (o) => {
    need(o.price, o.eq, o.r)
    const P = o.price * (1 + o.side / 100) - o.eq
    if (P <= 0) throw new Error('Das Eigenkapital deckt den Kauf vollständig.')
    let pay, rows
    if (o.mode === 'tilg') { pay = (P * (+o.r + +o.tilg)) / 100 / 12; rows = []; let bal = P, mo = 0; while (bal > 0.01 && mo < 1200) { mo++; const int = (bal * o.r) / 1200, pr = Math.min(bal, pay - int); if (pr <= 0) throw new Error('Die Rate deckt nicht einmal die Zinsen.'); bal -= pr; rows.push({ int, princ: pr, bal }) } }
    else { const a = amort(P, +o.r, +o.y); pay = a.pay; rows = a.rows }
    const fixRows = rows.slice(0, o.fix * 12), ti = rows.reduce((a, r) => a + r.int, 0)
    return { kv: [['Monatsrate', m(pay, o), 1], ['Darlehensbetrag', m(P, o)], ['Restschuld nach Zinsbindung', m(fixRows[fixRows.length - 1]?.bal ?? 0, o)], ['Volle Laufzeit', `${Math.floor(rows.length / 12)} J., ${rows.length % 12} M.`], ['Zinsen gesamt', m(ti, o)], ['Beleihung', pct((P / o.price) * 100, 1)]], table: amortTable(rows, o) }
  }, { k: 'hypothek immobilie haus kredit' }),
  C('resolution-calculator', 'Auflösungs-Rechner', 'Megapixel, Seitenverhältnis und Pixeldichte.', [{ k: 'w', l: 'Breite (px)', t: 'number', v: 2560 }, { k: 'h', l: 'Höhe (px)', t: 'number', v: 1440 }, { k: 'd', l: 'Bildschirmdiagonale', t: 'number', v: 27, unit: 'Zoll', step: 0.1 }], (o) => { need(o.w, o.h); const g = gcd(o.w, o.h), ppi = o.d ? Math.hypot(o.w, o.h) / o.d : NaN, names = { '1280x720': 'HD 720p', '1920x1080': 'Full HD', '2560x1440': 'QHD / 1440p', '3840x2160': '4K UHD', '7680x4320': '8K', '3440x1440': 'UWQHD', '1366x768': 'HD (Laptop)' }; return [['Megapixel', f2((o.w * o.h) / 1e6, 2) + ' MP', 1], ['Seitenverhältnis', `${o.w / g}:${o.h / g}`], ['Name', names[`${o.w}x${o.h}`] || '–'], ['Pixel gesamt', (o.w * o.h).toLocaleString('de-DE')], ['Pixeldichte', isFinite(ppi) ? f2(ppi, 1) + ' ppi' : '–'], ['Pixelabstand', isFinite(ppi) ? f2(25.4 / ppi, 4) + ' mm' : '–'], ['Retina-Abstand ab', isFinite(ppi) ? f2(3438 / ppi * 2.54, 0) + ' cm' : '–']] }),
  C('week-number', 'Kalenderwoche', 'ISO-Kalenderwoche, Tag im Jahr und Wochen-Zeitraum.', [{ k: 'd', l: 'Datum', t: 'date', v: today }], (o) => {
    const d = D(o.d), [wy, w] = isoWeek(d), day = d.getDay() || 7, mon = new Date(d); mon.setDate(d.getDate() - day + 1); const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
    const doy = Math.round((+d - +new Date(d.getFullYear(), 0, 1)) / 864e5) + 1, leap = new Date(d.getFullYear(), 1, 29).getDate() === 29, [, wLast] = isoWeek(new Date(d.getFullYear(), 11, 28))
    return [['Kalenderwoche', `KW ${w} / ${wy}`, 1], ['Woche', `${mon.toLocaleDateString('de-DE')} – ${sun.toLocaleDateString('de-DE')}`], ['Wochentag', d.toLocaleDateString('de-DE', { weekday: 'long' })], ['Tag im Jahr', `${doy} von ${leap ? 366 : 365}`], ['ISO-Wochendatum', `${wy}-W${String(w).padStart(2, '0')}-${day}`], ['Wochen im Jahr', wLast], ['Quartal', `Q${Math.floor(d.getMonth() / 3) + 1}`]]
  }, { k: 'kw kalenderwoche' }),
  C('iso-8601-formatter', 'Datumsformate', 'Ein Datum in ISO 8601, RFC 2822, Unix und mehr.', [{ k: 'd', l: 'Datum und Uhrzeit', t: 'datetime', v: () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }], (o) => { const d = new Date(o.d); if (isNaN(d)) throw new Error('Ungültiges Datum.'); const off = -d.getTimezoneOffset(), z = `${off >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`; const local = new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19); return { table: { head: ['Format', 'Wert'], rows: [['ISO 8601 (UTC)', d.toISOString()], ['ISO 8601 (lokal)', local + z], ['Nur Datum', local.slice(0, 10)], ['RFC 2822', d.toUTCString().replace('GMT', '+0000')], ['RFC 3339', local + z], ['Unix (Sekunden)', Math.floor(+d / 1000)], ['Unix (ms)', +d], ['Deutsch', d.toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'short' })], ['Kurz', d.toLocaleString('de-DE')], ['US', d.toLocaleString('en-US')], ['ISO-Woche', `${isoWeek(d)[0]}-W${String(isoWeek(d)[1]).padStart(2, '0')}`], ['Excel-Seriennummer', f2(+d / 864e5 + 25569 - d.getTimezoneOffset() / 1440, 5)]] } } }),
  C('relative-time', 'Relative Zeit', '„vor 3 Tagen“ oder „in 2 Stunden“ für jedes Datum.', [{ k: 'd', l: 'Datum und Uhrzeit', t: 'datetime', v: () => new Date(Date.now() - 3 * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }, { k: 'lang', l: 'Sprache', t: 'select', v: 'de', o: [['de', 'Deutsch'], ['en', 'Englisch'], ['fr', 'Französisch'], ['es', 'Spanisch']] }], (o, t) => {
    const d = new Date(o.d), s = (+d - Date.now()) / 1000, rtf = new Intl.RelativeTimeFormat(o.lang, { numeric: 'auto' }), rtfx = new Intl.RelativeTimeFormat(o.lang, { numeric: 'always', style: 'long' })
    const U2: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]], [u, sec] = U2.find(([, x]) => Math.abs(s) >= x) || (['second', 1] as [Intl.RelativeTimeFormatUnit, number])
    void t
    return [['Relativ', rtf.format(Math.round(s / sec), u), 1], ['Genau', rtfx.format(Math.round(s / 86400), 'day')], ['Abstand', words(s)]]
  }, { live: 1000 }),
  C('duration-calculator', 'Dauer-Rechner', 'Zeitspannen wie 1h 30m + 2:20:00 addieren und in ISO 8601 umwandeln.', [{ k: 'v', l: 'Zeitspannen (eine pro Zeile, – davor zum Abziehen)', t: 'textarea', v: '1h 30m\n2:20:00\n45 min\n-0:15', w: 1, rows: 5 }], (o) => { const parts = o.v.split('\n').filter((l) => l.trim()).map(parseDur); const t = parts.reduce((a, b) => a + b, 0); return [['Summe', hms(t), 1], ['In Worten', words(t)], ['ISO 8601', iso(t)], ['Dezimalstunden', f2(t / 3600, 4)], ['Minuten', f2(t / 60, 2)], ['Einträge', parts.length]] }),
  C('working-days', 'Arbeitstage-Rechner', 'Werktage zwischen zwei Daten – ohne Wochenenden und Feiertage.', [{ k: 'a', l: 'Von', t: 'date', v: today }, { k: 'b', l: 'Bis (einschließlich)', t: 'date', v: () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10) } }, { k: 'st', l: 'Feiertage', t: 'select', v: 'BE', o: STATES }, { k: 'sat', l: 'Samstag ist Arbeitstag', t: 'check' }, { k: 'h', l: 'Stunden pro Tag', t: 'number', v: 8 }], (o) => {
    const r = workdays(D(o.a), D(o.b), o.st, o.sat)
    return { kv: [['Arbeitstage', r.w, 1], ['Arbeitsstunden', f2(r.w * (+o.h || 0), 1)], ['Wochenendtage', r.we], ['Feiertage (an Werktagen)', r.hd.length]], table: r.hd.length ? { head: ['Feiertag', 'Datum'], rows: r.hd.map(([d, nm]) => [nm, deDate(d)]) } : null }
  }, { k: 'werktage feiertage' }),
  C('add-days', 'Tage addieren', 'Das Datum N Tage vor oder nach einem anderen.', [{ k: 'd', l: 'Ausgangsdatum', t: 'date', v: today }, { k: 'n', l: 'Anzahl', t: 'number', v: 90 }, { k: 'u', l: 'Einheit', t: 'select', v: 'd', o: [['d', 'Tage'], ['wd', 'Werktage (Mo–Fr)'], ['w', 'Wochen'], ['m', 'Monate'], ['y', 'Jahre']] }, { k: 'dir', l: 'Richtung', t: 'radio', v: '1', o: [['1', 'danach'], ['-1', 'davor']] }], (o) => {
    const d = D(o.d), k = Math.round(+o.n || 0) * +o.dir
    if (o.u === 'd') d.setDate(d.getDate() + k); else if (o.u === 'w') d.setDate(d.getDate() + 7 * k); else if (o.u === 'm') d.setMonth(d.getMonth() + k); else if (o.u === 'y') d.setFullYear(d.getFullYear() + k)
    else { let left = Math.abs(k); const s = Math.sign(k); while (left > 0) { d.setDate(d.getDate() + s); if (d.getDay() % 6) left-- } }
    return [['Ergebnis', deDate(d), 1], ['ISO', d.toISOString().slice(0, 10)], ['Kalenderwoche', `KW ${isoWeek(d)[1]}`], ['Tage von heute', Math.round((+d - +D(today())) / 864e5)]]
  }, { k: 'datum plus frist' }),
  { slug: 'roman-numerals', name: 'Römische Zahlen', desc: 'Zahlen in römische Ziffern und zurück (1–3999).', kind: 'text', fn: (t) => t.split('\n').map((l) => { l = l.trim(); if (!l) return ''; try { return /^\d+$/.test(l) ? `${l} = ${toRoman(+l)}` : `${l.toUpperCase()} = ${fromRoman(l)}` } catch (e) { return `${l}: ${e.message}` } }).join('\n'), sample: '2026\nMCMLXXXIV\n49\nXLII', k: 'römisch' },
  C('number-to-words', 'Zahl in Worten', 'Jede Zahl ausgeschrieben – auf Deutsch oder Englisch.', [{ k: 'x', l: 'Zahl', v: '1234567' }, { k: 'lang', l: 'Sprache', t: 'select', v: 'de', o: [['de', 'Deutsch'], ['en', 'Englisch']] }], (o) => {
    const s = String(o.x).replace(/[\s.']/g, '').replace(',', '.'); if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error('Bitte eine Zahl eingeben.')
    const [i, dec] = s.split('.'), W = o.lang === 'de' ? deWords : enWords
    const main = W(BigInt(i)), d = dec ? (o.lang === 'de' ? ' Komma ' : ' point ') + dec.split('').map((c) => W(BigInt(c))).join(' ') : ''
    const ord = o.lang === 'de' && !dec && BigInt(i) > 0n ? (Number(BigInt(i) % 100n) < 20 && BigInt(i) < 20n ? { 1: 'erste', 3: 'dritte', 7: 'siebte', 8: 'achte' }[Number(i)] || main + 'te' : main + 'ste') : null
    return { kv: [['In Worten', main + d, 1], ...(ord ? [['Ordnungszahl', ord.replace(/eins(te)$/, 'ers$1')]] : [])], text: main + d }
  }),
  C('amount-in-words', 'Betrag in Worten', 'Geldbeträge ausgeschrieben – für Schecks, Quittungen und Rechnungen.', [{ k: 'x', l: 'Betrag', v: '1.234,56' }, { k: 'cur', l: 'Währung', t: 'select', v: 'EUR', o: [['EUR', 'Euro'], ['CHF', 'Franken'], ['USD', 'US-Dollar']] }, { k: 'style', l: 'Stil', t: 'select', v: 'long', o: [['long', 'Euro und Cent in Worten'], ['cheque', 'Scheck (Cent als Bruch)']] }], (o) => {
    const s = String(o.x).trim().replace(/[\s']/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error('Bitte einen Betrag wie 1.234,56 eingeben.')
    const [e, c = '0'] = s.split('.'), cents = +c.padEnd(2, '0'), E = BigInt(e)
    const name = { EUR: ['Euro', 'Euro', 'Cent'], CHF: ['Franken', 'Franken', 'Rappen'], USD: ['US-Dollar', 'US-Dollar', 'Cent'] }[o.cur]
    let w = deWords(E); if (E === 1n) w = 'ein'
    const t = o.style === 'cheque' ? `${w[0].toUpperCase() + w.slice(1)} ${name[1]} ${String(cents).padStart(2, '0')}/100` : `${w[0].toUpperCase() + w.slice(1)} ${E === 1n ? name[0] : name[1]}${cents ? ` und ${cents === 1 ? 'ein' : deWords(BigInt(cents))} ${name[2]}` : ''}`
    return { kv: [['In Worten', t, 1], ['Zahl', money(+s, o.cur)]], text: t }
  }, { k: 'scheck quittung worten' }),
  C('bmi-calculator', 'BMI-Rechner', 'Body-Mass-Index und gesunder Gewichtsbereich für deine Größe.', [{ k: 'h', l: 'Größe', t: 'number', v: 178, unit: 'cm' }, { k: 'w', l: 'Gewicht', t: 'number', v: 76, unit: 'kg', step: 0.1 }, { k: 'age', l: 'Alter (optional)', t: 'number', v: '' }], (o) => {
    need(o.h, o.w); const hm = o.h / 100, b = o.w / hm ** 2
    const cat = b < 16 ? 'Starkes Untergewicht' : b < 18.5 ? 'Untergewicht' : b < 25 ? 'Normalgewicht' : b < 30 ? 'Übergewicht' : b < 35 ? 'Adipositas Grad I' : b < 40 ? 'Adipositas Grad II' : 'Adipositas Grad III'
    return [['BMI', f2(b, 1), 1], ['Einordnung (WHO)', cat], ['Normalgewicht für deine Größe', `${f2(18.5 * hm * hm, 1)} – ${f2(24.9 * hm * hm, 1)} kg`], ['Hinweis', +o.age >= 65 ? 'Ab 65 gilt oft 24–29 als günstig.' : 'Der BMI berücksichtigt keine Muskelmasse.']]
  }, { k: 'body mass index gewicht' }),
  C('calorie-calculator', 'Kalorienbedarf (TDEE)', 'Tägliche Kalorien zum Halten, Ab- oder Zunehmen.', [{ k: 'sex', l: 'Geschlecht', t: 'radio', v: 'f', o: [['f', 'weiblich'], ['m', 'männlich']] }, { k: 'age', l: 'Alter', t: 'number', v: 32 }, { k: 'h', l: 'Größe', t: 'number', v: 170, unit: 'cm' }, { k: 'w', l: 'Gewicht', t: 'number', v: 65, unit: 'kg', step: 0.1 }, { k: 'act', l: 'Aktivität', t: 'select', v: '1.55', o: [['1.2', 'Kaum Bewegung (Büro)'], ['1.375', 'Leicht aktiv (1–3× Sport/Woche)'], ['1.55', 'Mäßig aktiv (3–5×)'], ['1.725', 'Sehr aktiv (6–7×)'], ['1.9', 'Extrem aktiv (körperliche Arbeit + Sport)']] }], (o) => {
    need(o.age, o.h, o.w); const bmr = 10 * o.w + 6.25 * o.h - 5 * o.age + (o.sex === 'm' ? 5 : -161), t = bmr * o.act
    return [['Erhaltungsbedarf', `${Math.round(t)} kcal/Tag`, 1], ['Grundumsatz (Mifflin-St Jeor)', `${Math.round(bmr)} kcal`], ['Abnehmen (−0,5 kg/Woche)', `${Math.round(t - 500)} kcal`], ['Langsam abnehmen (−0,25 kg)', `${Math.round(t - 250)} kcal`], ['Zunehmen (+0,25 kg)', `${Math.round(t + 250)} kcal`], ['Eiweiß (1,6 g/kg)', `${Math.round(o.w * 1.6)} g`]]
  }, { k: 'kalorien tdee grundumsatz' }),
  C('age-calculator', 'Altersrechner', 'Genaues Alter in Jahren, Monaten und Tagen – und der nächste Geburtstag.', [{ k: 'b', l: 'Geburtsdatum', t: 'date', v: '1990-06-15' }, { k: 'at', l: 'Stichtag', t: 'date', v: today }], (o) => {
    const b = D(o.b), at = D(o.at); if (b > at) throw new Error('Das Geburtsdatum liegt nach dem Stichtag.')
    const [y, mo, d] = diffYMD(b, at), days = Math.round((+at - +b) / 864e5)
    const next = new Date(at.getFullYear(), b.getMonth(), b.getDate()); if (next < at) next.setFullYear(at.getFullYear() + 1)
    const until = Math.round((+next - +at) / 864e5)
    return [['Alter', `${y} Jahre, ${mo} Monate, ${d} Tage`, 1], ['Nächster Geburtstag', until ? `in ${until} Tagen (${next.toLocaleDateString('de-DE', { weekday: 'long' })})` : 'Heute! 🎂'], ['Tage gelebt', days.toLocaleString('de-DE')], ['Wochen', Math.floor(days / 7).toLocaleString('de-DE')], ['Stunden (ca.)', (days * 24).toLocaleString('de-DE')], ['Geboren an einem', b.toLocaleDateString('de-DE', { weekday: 'long' })]]
  }, { k: 'alter geburtstag' }),
  C('fuel-cost-calculator', 'Spritkosten-Rechner', 'Fahrtkosten aus Strecke, Verbrauch und Preis.', [{ k: 'km', l: 'Strecke', t: 'number', v: 420, unit: 'km' }, { k: 'l', l: 'Verbrauch', t: 'number', v: 6.5, step: 0.1, unit: 'l/100 km' }, { k: 'p', l: 'Preis pro Liter', t: 'number', v: 1.79, step: 0.01 }, { k: 'rt', l: 'Hin und zurück', t: 'check' }, { k: 'pp', l: 'Personen', t: 'number', v: 1, min: 1 }, cur], (o) => { need(o.km, o.l, o.p); const km = o.km * (o.rt ? 2 : 1), liters = (km * o.l) / 100, c = liters * o.p; return [['Kosten', m(c, o), 1], ['Pro Person', m(c / Math.max(1, o.pp), o)], ['Liter', f2(liters, 1)], ['Pro km', m(c / km, o)], ['CO₂ (Benzin, ca.)', f2(liters * 2.37, 0) + ' kg']] }, { k: 'benzin diesel tanken fahrt' }),
  C('electricity-cost-calculator', 'Stromkosten-Rechner', 'Was ein Gerät pro Tag, Monat und Jahr kostet.', [{ k: 'w', l: 'Leistung', t: 'number', v: 120, unit: 'W' }, { k: 'h', l: 'Nutzung pro Tag', t: 'number', v: 5, step: 0.25, unit: 'h' }, { k: 'sb', l: 'Standby', t: 'number', v: 1, step: 0.1, unit: 'W' }, { k: 'p', l: 'Strompreis', t: 'number', v: 0.35, step: 0.01, unit: '€/kWh' }, cur], (o) => { need(o.w, o.h, o.p); const kwhD = (o.w * o.h + (+o.sb || 0) * (24 - o.h)) / 1000; return [['Pro Jahr', m(kwhD * 365 * o.p, o), 1], ['Pro Monat', m((kwhD * 365 * o.p) / 12, o)], ['Pro Tag', m(kwhD * o.p, o)], ['Verbrauch pro Jahr', f2(kwhD * 365, 1) + ' kWh'], ['Davon Standby', m(((+o.sb || 0) * (24 - o.h) / 1000) * 365 * o.p, o)]] }, { k: 'strom verbrauch kwh' }),
  C('pace-calculator', 'Lauf-Pace-Rechner', 'Pace, Geschwindigkeit und Zielzeit-Prognosen.', [{ k: 'd', l: 'Distanz', t: 'select', v: '10', o: [['5', '5 km'], ['10', '10 km'], ['21.0975', 'Halbmarathon'], ['42.195', 'Marathon'], ['custom', 'Eigene']] }, { k: 'cd', l: 'Eigene Distanz (km)', t: 'number', v: 8, step: 0.1, if: (o) => o.d === 'custom' }, { k: 't', l: 'Zeit (h:mm:ss)', v: '0:52:30' }], (o) => {
    const km = o.d === 'custom' ? +o.cd : +o.d, s = parseDur(o.t); if (!km || !s) throw new Error('Distanz und Zeit angeben.')
    const pace = s / km, pr = (dk) => hms(s * (dk / km) ** 1.06)
    return { kv: [['Pace', `${Math.floor(pace / 60)}:${String(Math.round(pace % 60)).padStart(2, '0')} min/km`, 1], ['Geschwindigkeit', f2(km / (s / 3600), 2) + ' km/h'], ['Pace pro Meile', `${Math.floor((pace * 1.609344) / 60)}:${String(Math.round((pace * 1.609344) % 60)).padStart(2, '0')} min/mi`]], table: { head: ['Prognose (Riegel)', 'Zeit'], rows: [['5 km', pr(5)], ['10 km', pr(10)], ['Halbmarathon', pr(21.0975)], ['Marathon', pr(42.195)]] } }
  }, { k: 'laufen pace marathon' }),
  C('salary-calculator', 'Stundenlohn ⇄ Jahresgehalt', 'Zwischen Stunden-, Wochen-, Monats- und Jahreslohn umrechnen.', [{ k: 'a', l: 'Betrag', t: 'number', v: 4200 }, { k: 'per', l: 'pro', t: 'select', v: 'month', o: [['hour', 'Stunde'], ['day', 'Tag'], ['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr']] }, { k: 'h', l: 'Stunden pro Woche', t: 'number', v: 40, step: 0.5 }, { k: 'd', l: 'Arbeitstage pro Woche', t: 'number', v: 5 }, { k: 'mo', l: 'Gehälter pro Jahr', t: 'select', v: '12', o: ['12', '13', '13.5', '14'] }, cur], (o) => {
    need(o.a, o.h); const yearH = o.h * 52, f = { hour: yearH, day: o.d * 52, week: 52, month: +o.mo, year: 1 }[o.per], year = o.a * f
    return [['Jahr', m(year, o), 1], ['Monat', m(year / o.mo, o)], ['Woche', m(year / 52, o)], ['Tag', m(year / (o.d * 52), o)], ['Stunde', m(year / yearH, o)]]
  }, { k: 'gehalt lohn brutto stundenlohn' }),
  C('roi-calculator', 'ROI-Rechner', 'Rendite einer Investition – auch annualisiert.', [{ k: 'i', l: 'Investition', t: 'number', v: 12000 }, { k: 'r', l: 'Endwert / Rückfluss', t: 'number', v: 15600 }, { k: 'y', l: 'Dauer', t: 'number', v: 3, step: 0.1, unit: 'Jahre' }, cur], (o) => { need(o.i, o.r); const roi = (o.r - o.i) / o.i; return [['ROI', pct(roi * 100), 1], ['Gewinn', m(o.r - o.i, o)], ['Annualisiert', +o.y ? pct(((o.r / o.i) ** (1 / o.y) - 1) * 100) : '–'], ['Faktor', f2(o.r / o.i, 3) + ' ×']] }),
  C('freelance-rate-calculator', 'Freelancer-Stundensatz', 'Stunden- und Tagessatz aus Einkommensziel, Kosten und Steuern.', [
    { k: 'net', l: 'Gewünschtes Netto pro Monat', t: 'number', v: 3500 }, { k: 'tax', l: 'Steuern & Abgaben (geschätzt)', t: 'number', v: 35, unit: '%' },
    { k: 'ins', l: 'Kranken- & Rentenversicherung / Monat', t: 'number', v: 900 }, { k: 'cost', l: 'Betriebskosten / Monat', t: 'number', v: 450, hint: 'Software, Hardware, Büro, Buchhaltung' },
    { k: 'vac', l: 'Urlaubs- & Feiertage', t: 'number', v: 35 }, { k: 'sick', l: 'Krankheitstage', t: 'number', v: 10 },
    { k: 'h', l: 'Arbeitsstunden pro Tag', t: 'number', v: 8 }, { k: 'bill', l: 'Davon abrechenbar', t: 'number', v: 70, unit: '%' }, cur,
  ], (o) => {
    const yearNeed = ((+o.net + +o.ins) * 12) / (1 - o.tax / 100) + o.cost * 12
    const days = 260 - o.vac - o.sick, hours = days * o.h * (o.bill / 100)
    if (hours <= 0) throw new Error('Keine abrechenbaren Stunden übrig.')
    const rate = yearNeed / hours
    return [['Mindest-Stundensatz', m(rate, o), 1], ['Tagessatz', m(rate * o.h, o) + ` (${o.h} h)`], ['Nötiger Jahresumsatz', m(yearNeed, o)], ['Abrechenbare Stunden/Jahr', Math.round(hours)], ['Arbeitstage/Jahr', days]]
  }, { k: 'selbstständig stundensatz tagessatz' }),
]
export { isoWeek, holidays as feiertage, hms, parseDur, toRoman }
