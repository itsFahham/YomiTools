// RFC 4180 CSV parsing with delimiter sniffing.
export function sniff(text) {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n')
  let best = ',', score = -1
  for (const d of [',', ';', '\t', '|']) {
    const counts = sample.split('\n').filter(Boolean).map((l) => l.split(d).length)
    if (!counts.length) continue
    const same = counts.every((c) => c === counts[0])
    const s = (same ? 100 : 0) + counts[0]
    if (counts[0] > 1 && s > score) { score = s; best = d }
  }
  return best
}
export function parseRows(text, d = sniff(text)) {
  const rows = []
  let row = [], cell = '', q = false, i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false }
      else cell += c
    } else if (c === '"' && cell === '') q = true
    else if (c === d) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
    i++
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return { rows: rows.filter((r) => !(r.length === 1 && r[0] === '')), delimiter: d }
}
export function parseCSV(text, { header = true, delimiter, typed = true }: Record<string, any> = {}) {
  const { rows, delimiter: d } = parseRows(text.replace(/^﻿/, ''), delimiter || sniff(text))
  if (!header) return { cols: rows[0]?.map((_, i) => `Spalte ${i + 1}`) || [], data: rows, rows: rows.map((r) => Object.fromEntries(r.map((v, i) => [`Spalte ${i + 1}`, conv(v, typed)]))), delimiter: d }
  const cols = (rows[0] || []).map((c, i) => c.trim() || `Spalte ${i + 1}`)
  const data = rows.slice(1)
  return { cols, data, rows: data.map((r) => Object.fromEntries(cols.map((c, i) => [c, conv(r[i] ?? '', typed)]))), delimiter: d }
}
const conv = (v, typed) => {
  if (!typed) return v
  if (v === '') return null
  if (/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(v) && !/^0\d/.test(v)) return +v
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true'
  return v
}
export const cell = (v, d = ',') => { const s = v == null ? '' : String(v); return s.includes(d) || /["\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export const writeCSV = (cols, data, d = ',', eol = '\n') => [cols, ...data].map((r) => r.map((v) => cell(v, d)).join(d)).join(eol)
export const DELIMS = [[',', 'Komma'], [';', 'Semikolon'], ['\t', 'Tab'], ['|', 'Pipe']]
export const numVal = (v) => { if (typeof v === 'number') return v; if (v == null || v === '') return NaN; const s = String(v).trim(); if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) return +s.replace(/\./g, '').replace(',', '.'); return +s }
