/* ── IPv4 / IPv6 ── */
export function ip4(s) {
  const p = s.trim().split('.')
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || +x > 255)) throw new Error(`„${s}“ ist keine gültige IPv4-Adresse.`)
  return p.reduce((a, x) => a * 256 + +x, 0)
}
export const ip4s = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
export function cidr(s) {
  const [a, b] = s.trim().split('/')
  const bits = b === undefined ? 32 : +b
  if (!(bits >= 0 && bits <= 32)) throw new Error('Präfix muss zwischen 0 und 32 liegen.')
  const ip = ip4(a)
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  const net = (ip & mask) >>> 0, bc = (net | (~mask >>> 0)) >>> 0
  return { ip, bits, mask, net, bc, size: 2 ** (32 - bits) }
}
export function ipClass(ip) {
  const f = ip >>> 24
  if (f === 10 || (f === 172 && ((ip >>> 16) & 255) >= 16 && ((ip >>> 16) & 255) < 32) || (f === 192 && ((ip >>> 16) & 255) === 168)) return 'Privat (RFC 1918)'
  if (f === 127) return 'Loopback'
  if (f === 169 && ((ip >>> 16) & 255) === 254) return 'Link-local'
  if (f === 100 && ((ip >>> 16) & 255) >= 64 && ((ip >>> 16) & 255) < 128) return 'Carrier-grade NAT'
  if (f >= 224 && f < 240) return 'Multicast'
  if (f >= 240) return 'Reserviert'
  return 'Öffentlich'
}
export function rangeToCidrs(a, b) {
  let s = ip4(a), e = ip4(b)
  if (s > e) [s, e] = [e, s]
  const out = []
  while (s <= e) {
    let max = 32
    while (max > 0) { const m = 2 ** (32 - (max - 1)); if (s % m !== 0 || s + m - 1 > e) break; max-- }
    out.push(`${ip4s(s)}/${max}`)
    s += 2 ** (32 - max)
  }
  return out
}
export function ip6parse(s) {
  let str = s.trim().split('/')[0].replace(/^\[|\]$/g, '')
  let tail = []
  const v4 = str.match(/(\d+\.\d+\.\d+\.\d+)$/)
  if (v4) { const n = ip4(v4[1]); tail = [(n >>> 16).toString(16), (n & 0xffff).toString(16)]; str = str.slice(0, -v4[1].length).replace(/:$/, ':0').replace(/:0$/, '') + (str.endsWith('::' + v4[1]) ? ':' : '') }
  const halves = str.split('::')
  if (halves.length > 2) throw new Error('Ungültige IPv6-Adresse: mehr als ein „::“.')
  const L = halves[0] ? halves[0].split(':') : []
  const Rr = halves[1] !== undefined ? (halves[1] ? halves[1].split(':') : []) : null
  let parts
  if (Rr) { const fill = 8 - L.length - Rr.length - tail.length; if (fill < 0) throw new Error('Ungültige IPv6-Adresse.'); parts = [...L, ...Array(fill).fill('0'), ...Rr, ...tail] }
  else parts = [...L, ...tail]
  if (parts.length !== 8 || parts.some((p) => !/^[0-9a-f]{1,4}$/i.test(p))) throw new Error('Ungültige IPv6-Adresse.')
  return parts.map((p) => parseInt(p, 16))
}
export const ip6full = (w) => w.map((x) => x.toString(16).padStart(4, '0')).join(':')
export function ip6short(w) {
  let best = [-1, 0], cur = [-1, 0]
  w.forEach((x, i) => { if (x === 0) { if (cur[0] < 0) cur = [i, 1]; else cur[1]++; if (cur[1] > best[1]) best = [...cur] } else cur = [-1, 0] })
  const h = w.map((x) => x.toString(16))
  if (best[1] < 2) return h.join(':')
  return (h.slice(0, best[0]).join(':') + '::' + h.slice(best[0] + best[1]).join(':')).replace(/^:{3}/, '::')
}

/* ── cron ── */
const CR: [string, number, number][] = [['Minute', 0, 59], ['Stunde', 0, 23], ['Tag', 1, 31], ['Monat', 1, 12], ['Wochentag', 0, 6]]
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const DE_DOW = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'], DE_MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const MACRO = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' }
export function cronParse(expr) {
  const e = MACRO[expr.trim()] || expr.trim()
  const f = e.split(/\s+/)
  if (f.length !== 5) throw new Error('Ein Cron-Ausdruck hat 5 Felder: Minute Stunde Tag Monat Wochentag.')
  return f.map((s, i) => {
    const [, lo, hi] = CR[i]
    const set = new Set()
    for (const part of s.toLowerCase().split(',')) {
      const m = part.match(/^(\*|[\w]+(?:-[\w]+)?)(?:\/(\d+))?$/)
      if (!m) throw new Error(`Ungültiges Feld „${s}“ (${CR[i][0]}).`)
      const name = (x) => { const k = i === 3 ? MON.indexOf(x) : i === 4 ? DOW.indexOf(x) : -1; return k >= 0 ? k + (i === 3 ? 1 : 0) : +x }
      let a: number = +lo, b: number = +hi
      if (m[1] !== '*') { const r = m[1].split('-'); a = name(r[0]); b = r[1] !== undefined ? name(r[1]) : m[2] ? hi : a }
      if (i === 4 && b === 7) b = 6, set.add(0)
      if (isNaN(a) || isNaN(b) || a < lo || b > hi) throw new Error(`Wert außerhalb des Bereichs in „${s}“ (${CR[i][0]} ${lo}–${hi}).`)
      for (let v = a; v <= b; v += +(m[2] || 1)) set.add(v === 7 && i === 4 ? 0 : v)
    }
    return { all: s === '*', set }
  })
}
export function cronNext(expr, n = 10, from = new Date()) {
  const [mi, h, d, mo, dw] = cronParse(expr)
  const out = []
  const t = new Date(from); t.setSeconds(0, 0); t.setMinutes(t.getMinutes() + 1)
  let guard = 0
  while (out.length < n && guard++ < 600000) {
    if (!mo.set.has(t.getMonth() + 1)) { t.setMonth(t.getMonth() + 1, 1); t.setHours(0, 0); continue }
    const dayOk = d.all && dw.all ? true : d.all ? dw.set.has(t.getDay()) : dw.all ? d.set.has(t.getDate()) : d.set.has(t.getDate()) || dw.set.has(t.getDay())
    if (!dayOk) { t.setDate(t.getDate() + 1); t.setHours(0, 0); continue }
    if (!h.set.has(t.getHours())) { t.setHours(t.getHours() + 1, 0); continue }
    if (!mi.set.has(t.getMinutes())) { t.setMinutes(t.getMinutes() + 1); continue }
    out.push(new Date(t)); t.setMinutes(t.getMinutes() + 1)
  }
  return out
}
export function cronExplain(expr) {
  const e = MACRO[expr.trim()] || expr.trim()
  const [mi, h, d, mo, dw] = e.split(/\s+/)
  const list = (s, names?) => s.split(',').map((p) => p.replace(/\w+/g, (x) => (names && !isNaN(+x) ? names[+x % names.length] : x))).join(', ')
  const parts = []
  if (mi === '*' && h === '*') parts.push('jede Minute')
  else if (/^\*\/\d+$/.test(mi) && h === '*') parts.push(`alle ${mi.slice(2)} Minuten`)
  else if (/^\d+$/.test(mi) && /^\d+$/.test(h)) parts.push(`um ${h.padStart(2, '0')}:${mi.padStart(2, '0')} Uhr`)
  else if (/^\d+$/.test(mi) && h === '*') parts.push(`zur Minute ${mi} jeder Stunde`)
  else if (/^\d+$/.test(mi) && /^\*\/\d+$/.test(h)) parts.push(`zur Minute ${mi}, alle ${h.slice(2)} Stunden`)
  else parts.push(`Minute ${list(mi)}, Stunde ${list(h)}`)
  if (d !== '*') parts.push(`am ${list(d)}. des Monats`)
  if (mo !== '*') parts.push(`im ${list(mo, [null, ...DE_MON])}`)
  if (dw !== '*') parts.push(`am ${list(dw.replace(/7/g, '0'), DE_DOW).replace(/(\w+)-(\w+)/, '$1 bis $2')}`)
  return parts.join(', ').replace(/^./, (c) => c.toUpperCase())
}

/* ── simple formatters ── */
export function formatXml(xml, indent = '  ') {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const er = doc.querySelector('parsererror')
  if (er) throw new Error('XML ist nicht wohlgeformt:\n' + er.textContent.split('\n').slice(0, 3).join('\n'))
  const out = []
  const walk = (n, lvl) => {
    const pad = indent.repeat(lvl)
    if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (t) out.push(pad + t.replace(/&/g, '&amp;').replace(/</g, '&lt;')); return }
    if (n.nodeType === 4) { out.push(`${pad}<![CDATA[${n.nodeValue}]]>`); return }
    if (n.nodeType === 8) { out.push(`${pad}<!--${n.nodeValue}-->`); return }
    if (n.nodeType === 7) { out.push(`${pad}<?${n.target} ${n.data}?>`); return }
    if (n.nodeType !== 1) return
    const attrs = [...n.attributes].map((a) => ` ${a.name}="${a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')
    const kids = [...n.childNodes].filter((c) => !(c.nodeType === 3 && !c.nodeValue.trim()))
    if (!kids.length) out.push(`${pad}<${n.nodeName}${attrs}/>`)
    else if (kids.length === 1 && kids[0].nodeType === 3) out.push(`${pad}<${n.nodeName}${attrs}>${kids[0].nodeValue.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${n.nodeName}>`)
    else { out.push(`${pad}<${n.nodeName}${attrs}>`); kids.forEach((c) => walk(c, lvl + 1)); out.push(`${pad}</${n.nodeName}>`) }
  }
  const decl = xml.match(/^\s*<\?xml[^>]*\?>/)
  if (decl) out.push(decl[0].trim())
  doc.childNodes.forEach((c) => walk(c, 0))
  return out.join('\n')
}
const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '))
const INLINE = new Set('a abbr b bdi bdo cite code data dfn em i kbd mark q s samp small span strong sub sup time u var label'.split(' '))
export function formatHtml(html, indent = '  ') {
  const tokens = html.replace(/\r/g, '').match(/<!--[\s\S]*?-->|<(script|style|pre|textarea)[\s\S]*?<\/\1>|<!doctype[^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+/gi) || []
  let lvl = 0
  const out = []
  for (let t of tokens) {
    if (/^</.test(t)) {
      const close = /^<\//.test(t), name = (t.match(/^<\/?([a-zA-Z0-9-]+)/) || [])[1]?.toLowerCase()
      if (close) lvl = Math.max(0, lvl - 1)
      out.push(indent.repeat(lvl) + t.trim())
      if (!close && name && !VOID.has(name) && !/\/>$/.test(t) && !/^<(script|style|pre|textarea)/i.test(t) && !/^<!/.test(t)) lvl++
    } else {
      t = t.replace(/\s+/g, ' ').trim()
      if (t) out.push(indent.repeat(lvl) + t)
    }
  }
  // join short inline elements back onto one line
  return out.join('\n').replace(/<(\w+)([^>]*)>\n\s*([^<\n]{0,80})\n\s*<\/\1>/g, (m, n, a, txt) => (INLINE.has(n) || txt.length < 60 ? `<${n}${a}>${txt}</${n}>` : m))
}
export const minifyHtml = (h, keepComments) => {
  let s = h.replace(/\r/g, '')
  if (!keepComments) s = s.replace(/<!--(?!\[if)[\s\S]*?-->/g, '')
  const keep = []
  s = s.replace(/<(pre|textarea|script|style)[\s\S]*?<\/\1>/gi, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000` })
  s = s.replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim()
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i])
}
export function formatCss(css, indent = '  ') {
  const keep = []
  const s = css.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\//g, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000` })
  const out = []
  let lvl = 0, buf = ''
  const pad = () => indent.repeat(lvl)
  for (const ch of s) {
    if (ch === '{') {
      const sel = buf.replace(/\s+/g, ' ').trim().replace(/\s*,\s*/g, ', ').replace(/\s*([>~+])\s*/g, ' $1 ')
      if (out.length && lvl === 0 && out[out.length - 1] !== '') out.push('')
      out.push(pad() + sel + ' {'); lvl++; buf = ''
    } else if (ch === ';' || ch === '}') {
      const d = buf.replace(/\s+/g, ' ').trim()
      if (d) { const i = d.indexOf(':'); out.push(pad() + (i > 0 && !d.startsWith('@') ? d.slice(0, i).trim() + ': ' + d.slice(i + 1).trim() : d) + ';') }
      buf = ''
      if (ch === '}') { lvl = Math.max(0, lvl - 1); out.push(pad() + '}') }
    } else buf += ch
  }
  if (buf.trim()) out.push(buf.trim())
  return out.join('\n').replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]) + '\n'
}
export function minifyCss(css) {
  const keep = []
  let s = css.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000` })
  s = s.replace(/\/\*(?!!)[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>~+])\s*/g, '$1').replace(/;}/g, '}').replace(/(^|[^\d])0(px|em|rem|%|vh|vw)/g, '$10').trim()
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i])
}

/* ── user agent ── */
export function parseUA(ua) {
  const t = (re) => (ua.match(re) || [])[1]
  let browser = 'Unbekannt', bv = ''
  for (const [n, re] of [['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/], ['Opera', /OPR\/([\d.]+)/], ['Samsung Internet', /SamsungBrowser\/([\d.]+)/], ['Vivaldi', /Vivaldi\/([\d.]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/], ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/], ['Safari', /Version\/([\d.]+).*Safari/], ['Internet Explorer', /(?:MSIE |rv:)([\d.]+)\) like Gecko/]])
    if ((re as RegExp).test(ua)) { browser = n as string; bv = t(re); break }
  const engine = /Gecko\/\d/.test(ua) && /Firefox/.test(ua) ? 'Gecko' : /AppleWebKit/.test(ua) ? (/Chrome|CriOS|Edg/.test(ua) ? 'Blink' : 'WebKit') : /Trident/.test(ua) ? 'Trident' : 'Unbekannt'
  let os = 'Unbekannt'
  if (/Windows NT 10/.test(ua)) os = 'Windows 10/11'
  else if (/Windows NT ([\d.]+)/.test(ua)) os = 'Windows NT ' + t(/Windows NT ([\d.]+)/)
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS ' + (t(/OS ([\d_]+)/) || '').replace(/_/g, '.')
  else if (/Mac OS X/.test(ua)) os = 'macOS ' + (t(/Mac OS X ([\d_.]+)/) || '').replace(/_/g, '.')
  else if (/Android/.test(ua)) os = 'Android ' + (t(/Android ([\d.]+)/) || '')
  else if (/CrOS/.test(ua)) os = 'ChromeOS'
  else if (/Linux/.test(ua)) os = 'Linux'
  const device = /iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|iPhone|Android.*Mobile/.test(ua) ? 'Smartphone' : /bot|crawl|spider|slurp/i.test(ua) ? 'Bot' : 'Desktop'
  return { browser, bv, engine, os, device, bot: /bot|crawl|spider|slurp/i.test(ua) }
}

/* ── semver ── */
export function semver(s) {
  const m = s.trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/)
  if (!m) throw new Error(`„${s}“ ist keine gültige SemVer-Version (z. B. 1.4.2 oder 2.0.0-beta.1).`)
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [], build: m[5] || '' }
}
export function semverCmp(a, b) {
  const A = typeof a === 'string' ? semver(a) : a, B = typeof b === 'string' ? semver(b) : b
  for (const k of ['major', 'minor', 'patch']) if (A[k] !== B[k]) return A[k] > B[k] ? 1 : -1
  if (!A.pre.length || !B.pre.length) return A.pre.length ? -1 : B.pre.length ? 1 : 0
  for (let i = 0; i < Math.max(A.pre.length, B.pre.length); i++) {
    const x = A.pre[i], y = B.pre[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y)
    if (nx && ny) return +x > +y ? 1 : -1
    if (nx) return -1
    if (ny) return 1
    return x > y ? 1 : -1
  }
  return 0
}
export const semverStr = (v) => `${v.major}.${v.minor}.${v.patch}${v.pre.length ? '-' + v.pre.join('.') : ''}${v.build ? '+' + v.build : ''}`
export function semverBump(s, kind, preid = 'beta') {
  const v = semver(s)
  if (kind === 'major') return `${v.pre.length && !v.minor && !v.patch ? v.major : v.major + 1}.0.0`
  if (kind === 'minor') return `${v.major}.${v.pre.length && !v.patch ? v.minor : v.minor + 1}.0`
  if (kind === 'patch') return `${v.major}.${v.minor}.${v.pre.length ? v.patch : v.patch + 1}`
  if (kind === 'prerelease') {
    if (v.pre.length && v.pre[0] === preid) { const n = +v.pre[v.pre.length - 1]; return `${v.major}.${v.minor}.${v.patch}-${preid}.${isNaN(n) ? 0 : n + 1}` }
    return `${v.major}.${v.minor}.${v.patch + 1}-${preid}.0`
  }
  return s
}
function cmpOk(v, op, t) { const c = semverCmp(v, t); return { '>': c > 0, '>=': c >= 0, '<': c < 0, '<=': c <= 0, '=': c === 0, '': c === 0 }[op] }
function expand(r) {
  r = r.trim()
  let m
  if ((m = r.match(/^([\d.x*]+)\s+-\s+([\d.x*]+)$/))) return [['>=', fill(m[1])], ['<=', fill(m[2])]]
  if (r === '*' || r === '' || r === 'x') return []
  if ((m = r.match(/^\^(.+)$/))) { const v = semver(fill(m[1])); const up = v.major ? `${v.major + 1}.0.0` : v.minor ? `0.${v.minor + 1}.0` : `0.0.${v.patch + 1}`; return [['>=', semverStr(v)], ['<', up + '-0']] }
  if ((m = r.match(/^~(.+)$/))) { const v = semver(fill(m[1])); return [['>=', semverStr(v)], ['<', `${v.major}.${v.minor + 1}.0-0`]] }
  if (/[x*]/.test(r) || /^\d+(\.\d+)?$/.test(r)) { const p = r.split('.'); const maj = +p[0]; if (p[1] === undefined || /[x*]/.test(p[1])) return [['>=', `${maj}.0.0`], ['<', `${maj + 1}.0.0-0`]]; return [['>=', `${maj}.${+p[1]}.0`], ['<', `${maj}.${+p[1] + 1}.0-0`]] }
  return r.split(/\s+/).map((c) => { const mm = c.match(/^(>=|<=|>|<|=)?(.+)$/); return [mm[1] || '', fill(mm[2])] })
}
const fill = (s) => { const p = s.replace(/^v/, '').split(/[-+]/)[0].split('.'); while (p.length < 3) p.push('0'); return p.map((x) => (/[x*]/.test(x) ? '0' : x)).join('.') + (s.includes('-') ? '-' + s.split('-').slice(1).join('-') : '') }
export function satisfies(v, range) {
  const ver = semver(v)
  return range.split('||').some((r) => expand(r).every(([op, t]) => cmpOk(ver, op, semver(t))))
}
