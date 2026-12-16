import { numVal } from './csv.ts'

export const nums = (arr) => arr.map(numVal).filter((x) => isFinite(x))
export const sum = (a) => a.reduce((s, x) => s + x, 0)
export const mean = (a) => (a.length ? sum(a) / a.length : NaN)
export function quantile(sorted, q) {
  if (!sorted.length) return NaN
  const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo)
}
export function variance(a, sample = true) {
  if (a.length < (sample ? 2 : 1)) return NaN
  const m = mean(a)
  return sum(a.map((x) => (x - m) ** 2)) / (a.length - (sample ? 1 : 0))
}
export function mode(a) {
  const c = new Map(); let best = [], max = 0
  for (const x of a) { const n = (c.get(x) || 0) + 1; c.set(x, n); if (n > max) { max = n; best = [x] } else if (n === max) best.push(x) }
  return max > 1 ? { values: best, count: max } : { values: [], count: 1 }
}
export function describe(a) {
  const s = [...a].sort((x, y) => x - y)
  const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1
  const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr
  const m = mean(s), sd = Math.sqrt(variance(s))
  const skew = s.length > 2 && sd ? (sum(s.map((x) => (x - m) ** 3)) / s.length) / Math.sqrt(variance(s, false)) ** 3 : NaN
  return { n: s.length, sum: sum(s), min: s[0], max: s[s.length - 1], range: s[s.length - 1] - s[0], mean: m, median: quantile(s, 0.5), q1, q3, iqr, sd, sdPop: Math.sqrt(variance(s, false)), var: variance(s), varPop: variance(s, false), mode: mode(s), outliers: s.filter((x) => x < lo || x > hi), fences: [lo, hi], skew, sorted: s, geo: s.every((x) => x > 0) ? Math.exp(mean(s.map(Math.log))) : NaN, harm: s.every((x) => x > 0) ? s.length / sum(s.map((x) => 1 / x)) : NaN, cv: m ? sd / Math.abs(m) : NaN }
}
export function histogram(a, bins?) {
  if (!a.length) return []
  const mn = Math.min(...a), mx = Math.max(...a)
  const k = bins || Math.min(30, Math.max(5, Math.ceil(Math.log2(a.length) + 1)))
  const w = (mx - mn) / k || 1
  const out = Array.from({ length: k }, (_, i) => ({ from: mn + i * w, to: mn + (i + 1) * w, n: 0 }))
  for (const x of a) out[Math.min(k - 1, Math.floor((x - mn) / w))].n++
  return out
}

const DATE_RE = /^(\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?|\d{1,2}\.\d{1,2}\.\d{2,4})$/
export const isEmpty = (v) => v == null || String(v).trim() === '' || /^(null|na|n\/a|nan|-|—)$/i.test(String(v).trim())
export function colType(values) {
  const v = values.filter((x) => !isEmpty(x)).map((x) => String(x).trim())
  if (!v.length) return 'leer'
  if (v.every((x) => /^(true|false|ja|nein|yes|no|0|1)$/i.test(x)) && new Set(v.map((x) => x.toLowerCase())).size <= 2 && v.some((x) => /[a-z]/i.test(x))) return 'Wahr/Falsch'
  if (v.every((x) => isFinite(numVal(x)))) return v.every((x) => /^-?\d+$/.test(x)) ? 'Ganzzahl' : 'Zahl'
  if (v.every((x) => DATE_RE.test(x))) return 'Datum'
  if (v.every((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))) return 'E-Mail'
  if (v.every((x) => /^https?:\/\//i.test(x))) return 'URL'
  return 'Text'
}
export function profile(cols, data) {
  return cols.map((c, i) => {
    const vals = data.map((r) => r[i])
    const filled = vals.filter((x) => !isEmpty(x))
    const type = colType(vals)
    const counts = new Map()
    for (const x of filled) counts.set(x, (counts.get(x) || 0) + 1)
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    const numeric = type === 'Zahl' || type === 'Ganzzahl'
    const d = numeric ? describe(nums(filled)) : null
    const lens = filled.map((x) => String(x).length)
    return { name: c, i, type, n: vals.length, missing: vals.length - filled.length, unique: counts.size, top, d, minLen: lens.length ? Math.min(...lens) : 0, maxLen: lens.length ? Math.max(...lens) : 0 }
  })
}

export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
