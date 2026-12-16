import { marked } from 'marked'
import DOMPurify from 'dompurify'

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const lines = (s) => s.split(/\r?\n/)

/* ── case conversion ── */
export const words = (s) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
const SMALL = new Set('a an and as at but by for in nor of on or per the to vs via und oder der die das ein eine zu von mit im am'.split(' '))
export const CASES = {
  camel: (s) => s.split('\n').map((l) => words(l).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('')).join('\n'),
  pascal: (s) => s.split('\n').map((l) => words(l).map(cap).join('')).join('\n'),
  snake: (s) => s.split('\n').map((l) => words(l).map((w) => w.toLowerCase()).join('_')).join('\n'),
  kebab: (s) => s.split('\n').map((l) => words(l).map((w) => w.toLowerCase()).join('-')).join('\n'),
  constant: (s) => s.split('\n').map((l) => words(l).map((w) => w.toUpperCase()).join('_')).join('\n'),
  dot: (s) => s.split('\n').map((l) => words(l).map((w) => w.toLowerCase()).join('.')).join('\n'),
  path: (s) => s.split('\n').map((l) => words(l).map((w) => w.toLowerCase()).join('/')).join('\n'),
  lower: (s) => s.toLowerCase(),
  upper: (s) => s.toUpperCase(),
  title: (s) => s.toLowerCase().replace(/[\p{L}\p{N}']+/gu, (w, i) => (i > 0 && SMALL.has(w) ? w : cap(w))),
  sentence: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
  alternating: (s) => [...s].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join(''),
  inverse: (s) => [...s].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''),
}
export const slugify = (s, sep = '-') =>
  s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}+|\\${sep}+$`, 'g'), '')

/* ── text stats ── */
export function stats(t) {
  const w = t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []
  const sentences = (t.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || []).filter((s) => s.trim())
  const paras = t.split(/\n\s*\n/).filter((p) => p.trim())
  const ls = t ? t.split(/\r?\n/) : []
  const syll = w.reduce((a, x) => a + Math.max(1, (x.toLowerCase().match(/[aeiouyäöü]+/g) || []).length), 0)
  const words = w.length
  return {
    chars: [...t].length, charsNoSpace: [...t.replace(/\s/g, '')].length, bytes: new TextEncoder().encode(t).length,
    words, sentences: sentences.length, paras: paras.length, lines: ls.length, blank: ls.filter((l) => !l.trim()).length,
    longest: ls.reduce((m, l) => Math.max(m, l.length), 0), unique: new Set(w.map((x) => x.toLowerCase())).size,
    read: words / 230, speak: words / 140, avgWord: words ? w.reduce((a, x) => a + x.length, 0) / words : 0,
    avgSent: sentences.length ? words / sentences.length : 0,
    flesch: words && sentences.length ? 206.835 - 1.015 * (words / sentences.length) - 84.6 * (syll / words) : 0,
    wordList: w, sentenceList: sentences, paraList: paras,
  }
}
export const mins = (m) => (m < 1 ? `${Math.max(1, Math.round(m * 60))} s` : `${Math.floor(m)} min ${Math.round((m % 1) * 60)} s`)

/* ── diff (LCS) ── */
export function diffSeq(a, b) {
  const n = a.length, m = b.length
  if (n * m > 25e6) throw new Error('Texte sind zu groß für den Vergleich.')
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out = []
  let i = 0, j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push([0, a[i]]); i++; j++ }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push([-1, a[i++]])
    else out.push([1, b[j++]])
  }
  while (i < n) out.push([-1, a[i++]])
  while (j < m) out.push([1, b[j++]])
  return out
}
export function diffHtml(a, b, mode = 'line', opts: Record<string, any> = {}) {
  const norm = (x) => (opts.ignoreCase ? x.toLowerCase() : x)
  const ws = (x) => (opts.ignoreWs ? x.replace(/\s+/g, ' ').trim() : x)
  if (mode === 'line') {
    const A = lines(a), B = lines(b)
    const d = diffSeq(A.map((x) => norm(ws(x))), B.map((x) => norm(ws(x))))
    let ia = 0, ib = 0, add = 0, del = 0
    const html = d.map(([k]) => {
      if (k === 0) { ia++; return `<span>  ${esc(B[ib++])}</span>` }
      if (k < 0) { del++; return `<span class="r">- ${esc(A[ia++])}</span>` }
      add++; return `<span class="a">+ ${esc(B[ib++])}</span>`
    }).map((x) => (x.startsWith('<span>') ? x.replace('<span>', '<span style="display:block">') : x)).join('')
    return { html, add, del }
  }
  const tok = (x) => x.match(mode === 'char' ? /[\s\S]/g : /\s+|[^\s]+/g) || []
  const A = tok(a), B = tok(b)
  const d = diffSeq(A.map(norm), B.map(norm))
  let ia = 0, ib = 0, add = 0, del = 0
  const html = d.map(([k]) => {
    if (k === 0) { ia++; return esc(B[ib++]) }
    if (k < 0) { del++; return `<del>${esc(A[ia++])}</del>` }
    add++; return `<ins>${esc(B[ib++])}</ins>`
  }).join('')
  return { html, add, del }
}

/* ── markdown ── */
export const md = (s) => DOMPurify.sanitize(marked.parse(s || '', { async: false, gfm: true, breaks: false }))
export const sanitize = (h) => DOMPurify.sanitize(h)
export const ghAnchor = (s) => s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-')

/* ── fancy unicode text ── */
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', a = 'abcdefghijklmnopqrstuvwxyz', D = '0123456789'
const range = (start, len = 26) => Array.from({ length: len }, (_, i) => String.fromCodePoint(start + i))
const mk = (U, L, N?) => ({ U, L, N })
const fix = (arr, map) => arr.map((c, i) => map[i] ?? c)
export const FANCY = {
  'Fett (Serif)': mk(range(0x1d400), range(0x1d41a), range(0x1d7ce, 10)),
  'Kursiv (Serif)': mk(range(0x1d434), fix(range(0x1d44e), { 7: 'ℎ' })),
  'Fett kursiv': mk(range(0x1d468), range(0x1d482)),
  'Fett (Sans)': mk(range(0x1d5d4), range(0x1d5ee), range(0x1d7ec, 10)),
  'Kursiv (Sans)': mk(range(0x1d608), range(0x1d622)),
  'Fett kursiv (Sans)': mk(range(0x1d63c), range(0x1d656)),
  'Sans': mk(range(0x1d5a0), range(0x1d5ba), range(0x1d7e2, 10)),
  'Schreibschrift': mk(fix(range(0x1d49c), { 1: 'ℬ', 4: 'ℰ', 5: 'ℱ', 7: 'ℋ', 8: 'ℐ', 11: 'ℒ', 12: 'ℳ', 17: 'ℛ' }), fix(range(0x1d4b6), { 4: 'ℯ', 6: 'ℊ', 14: 'ℴ' })),
  'Schreibschrift fett': mk(range(0x1d4d0), range(0x1d4ea)),
  'Fraktur': mk(fix(range(0x1d504), { 2: 'ℭ', 7: 'ℌ', 8: 'ℑ', 17: 'ℜ', 25: 'ℨ' }), range(0x1d51e)),
  'Fraktur fett': mk(range(0x1d56c), range(0x1d586)),
  'Doppelstrich': mk(fix(range(0x1d538), { 2: 'ℂ', 7: 'ℍ', 13: 'ℕ', 15: 'ℙ', 16: 'ℚ', 17: 'ℝ', 25: 'ℤ' }), range(0x1d552), range(0x1d7d8, 10)),
  'Monospace': mk(range(0x1d670), range(0x1d68a), range(0x1d7f6, 10)),
  'Kreise': mk(range(0x24b6), range(0x24d0), ['⓪', ...range(0x2460, 9)]),
  'Kreise gefüllt': mk(range(0x1f150), range(0x1f150), ['⓿', ...range(0x2776, 9)]),
  'Quadrate': mk(range(0x1f130), range(0x1f130)),
  'Quadrate gefüllt': mk(range(0x1f170), range(0x1f170)),
  'Vollbreite': mk(range(0xff21), range(0xff41), range(0xff10, 10)),
  'Kapitälchen': mk(null, [...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ']),
  'Hochgestellt': mk([...'ᴬᴮᶜᴰᴱᶠᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾQᴿˢᵀᵁⱽᵂˣʸᶻ'], [...'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖqʳˢᵗᵘᵛʷˣʸᶻ'], [...'⁰¹²³⁴⁵⁶⁷⁸⁹']),
  'Regional (Flaggenbuchstaben)': mk(range(0x1f1e6).map((c) => c + '​'), range(0x1f1e6).map((c) => c + '​')),
}
const COMB = { 'Durchgestrichen': '̶', 'Unterstrichen': '̲', 'Doppelt unterstrichen': '̳', 'Schrägstrich': '̸', 'Überstrichen': '̅', 'Punkte darunter': '̤', 'Welle': '̴' }
export function fancy(style, s) {
  if (COMB[style]) return [...s].map((c) => (c.trim() ? c + COMB[style] : c)).join('')
  if (style === 'Kopfüber') return upsideDown(s)
  if (style === 'Gespiegelt rückwärts') return [...s].reverse().join('')
  if (style === 'Leerzeichen') return [...s].join(' ')
  if (style === 'Klammern') return [...s].map((c) => (/[A-Za-z0-9]/.test(c) ? `(${c})` : c)).join('')
  const m = FANCY[style]
  return [...s].map((c) => {
    let i = A.indexOf(c); if (i >= 0) return m.U?.[i] ?? m.L?.[i] ?? c
    i = a.indexOf(c); if (i >= 0) return m.L?.[i] ?? m.U?.[i] ?? c
    i = D.indexOf(c); if (i >= 0) return m.N?.[i] ?? c
    return c
  }).join('')
}
export const FANCY_STYLES = [...Object.keys(FANCY), ...Object.keys(COMB), 'Kopfüber', 'Gespiegelt rückwärts', 'Leerzeichen', 'Klammern']
const UD = { a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z', A: '∀', B: 'ᗺ', C: 'Ɔ', D: 'ᗡ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ꓘ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ᴚ', S: 'S', T: '⊥', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z', 1: 'Ɩ', 2: 'ᄅ', 3: 'Ɛ', 4: 'ㄣ', 5: 'ϛ', 6: '9', 7: 'ㄥ', 8: '8', 9: '6', 0: '0', '.': '˙', ',': "'", "'": ',', '"': '„', '?': '¿', '!': '¡', '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '&': '⅋', _: '‾', ';': '؛' }
export const upsideDown = (s) => [...s].reverse().map((c) => UD[c] ?? c).join('')

let PLAIN
export function toPlain(s) {
  if (!PLAIN) {
    PLAIN = new Map()
    for (const m of Object.values(FANCY)) {
      m.U?.forEach((c, i) => PLAIN.set(c, A[i])); m.L?.forEach((c, i) => PLAIN.set(c, m === FANCY['Kapitälchen'] ? a[i] : a[i])); m.N?.forEach((c, i) => PLAIN.set(c, D[i]))
    }
    for (const [k, v] of Object.entries(UD)) if (!PLAIN.has(v)) PLAIN.set(v, k)
  }
  return [...s.normalize('NFC').replace(/[̀-ͯ​]/g, '')].map((c) => PLAIN.get(c) ?? c).join('').normalize('NFKC')
}

/* ── password-based encryption (AES-256-GCM, PBKDF2-SHA256) ── */
const ITER = 250000
export async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
const MAGIC = new TextEncoder().encode('YOMI1')
export async function encryptBytes(bytes, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(pass, salt), bytes))
  const out = new Uint8Array(5 + 16 + 12 + ct.length)
  out.set(MAGIC, 0); out.set(salt, 5); out.set(iv, 21); out.set(ct, 33)
  return out
}
export async function decryptBytes(buf, pass) {
  const u = new Uint8Array(buf)
  if (new TextDecoder().decode(u.slice(0, 5)) !== 'YOMI1') throw new Error('Das ist keine mit Yomi verschlüsselte Datei.')
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(21, 33) }, await deriveKey(pass, u.slice(5, 21)), u.slice(33)))
  } catch { throw new Error('Falsches Passwort oder beschädigte Daten.') }
}
export const b64 = {
  enc: (u8) => { let s = ''; const c = 0x8000; for (let i = 0; i < u8.length; i += c) s += String.fromCharCode(...u8.subarray(i, i + c)); return btoa(s) },
  dec: (s) => Uint8Array.from(atob(s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
  url: (u8) => b64.enc(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
}
export const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('')
export const unhex = (s) => { const c = s.replace(/[^0-9a-f]/gi, ''); return Uint8Array.from(c.match(/.{1,2}/g) || [], (h: string) => parseInt(h, 16)) }
export const utf8 = (s) => new TextEncoder().encode(s)
export const deutf8 = (u) => new TextDecoder().decode(u)

/* ── secure random ── */
export function randInt(max) {
  if (max <= 0) return 0
  const lim = Math.floor(0x100000000 / max) * max
  const u = new Uint32Array(1)
  do crypto.getRandomValues(u); while (u[0] >= lim)
  return u[0] % max
}
export const pick = (arr) => arr[randInt(arr.length)]
export function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }

export const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ')
