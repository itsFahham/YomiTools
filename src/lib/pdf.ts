// PDF-Helfer: pdf.js zum Anzeigen, pdf-lib zum Bearbeiten. Alles lokal.
import * as PDFOps from '@cantoo/pdf-lib'
import { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFNumber, PDFString, PDFHexString } from '@cantoo/pdf-lib'

export { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFNumber, PDFString, PDFHexString }

let pj
export async function pdfjs() {
  if (pj) return pj
  const m = await import('pdfjs-dist')
  const w = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  m.GlobalWorkerOptions.workerSrc = w
  return (pj = m)
}

export class NeedPassword extends Error { need: boolean; wrong: boolean; constructor(wrong?: boolean) { super(wrong ? 'Falsches Passwort.' : 'Diese PDF ist passwortgeschützt.'); this.need = true; this.wrong = wrong } }

/* pdf.js-Dokument öffnen (zum Rendern und Text lesen). */
export async function openJs(bytes, password?) {
  const m = await pdfjs()
  try {
    return await m.getDocument({ data: bytes.slice(), password, isEvalSupported: false, useSystemFonts: true, standardFontDataUrl: undefined }).promise
  } catch (e) {
    if (e?.name === 'PasswordException') throw new NeedPassword(e.code === 2)
    throw new Error('PDF konnte nicht gelesen werden: ' + (e?.message || e))
  }
}
/* pdf-lib-Dokument öffnen (zum Bearbeiten). Bei Verschlüsselung wird mit Passwort entschlüsselt. */
export async function openLib(bytes, password) {
  const load = (pw) => PDFDocument.load(bytes, { password: pw, ignoreEncryption: false, updateMetadata: false, throwOnInvalidObject: false })
  try {
    return await load(password || undefined)
  } catch (e) {
    const msg = String(e?.message || e)
    if (!/encrypt|password|decrypt/i.test(msg)) throw new Error('PDF konnte nicht bearbeitet werden: ' + msg)
    if (!password) { try { return await load('') } catch { /* braucht echtes Passwort */ } }
    throw new NeedPassword(!!password)
  }
}
export const isEncrypted = (bytes) => { const s = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.length - 4096))); return /\/Encrypt\s/.test(s) || /\/Encrypt\s/.test(new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 4096)))) }

export async function savePdf(doc, opts: Record<string, any> = {}) {
  const b = await doc.save({ useObjectStreams: true, ...opts })
  return new Blob([b], { type: 'application/pdf' })
}

export async function renderPage(doc, i, scale = 1, { bg = '#fff', rotation }: Record<string, any> = {}) {
  const page = await doc.getPage(i + 1)
  const vp = page.getViewport({ scale, rotation: rotation != null ? (page.rotate + rotation) % 360 : undefined })
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height))
  const g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height) }
  await page.render({ canvasContext: g, viewport: vp, background: bg }).promise
  return c
}
export async function pageSizes(doc) { const out = []; for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); const v = p.getViewport({ scale: 1 }); out.push({ w: v.width, h: v.height, rot: p.rotate, view: p.view }) } return out }

/* "1-3, 5, 8-" → [0,1,2,4,7,…] */
export function parseRanges(str, total, { allowEmpty = false }: Record<string, any> = {}) {
  const s = String(str || '').trim().toLowerCase()
  if (!s) { if (allowEmpty) return []; return [...Array(total).keys()] }
  const out = []
  for (let part of s.split(/[,;\s]+/).filter(Boolean)) {
    if (part === 'gerade' || part === 'even') { for (let i = 2; i <= total; i += 2) out.push(i - 1); continue }
    if (part === 'ungerade' || part === 'odd') { for (let i = 1; i <= total; i += 2) out.push(i - 1); continue }
    part = part.replace(/ende|letzte|last|end/g, String(total))
    const m = part.match(/^(\d*)\s*[-–]\s*(\d*)$/)
    if (m) { const a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : total; if (a < 1 || b > total || a > b) throw new Error(`Bereich „${part}“ liegt außerhalb von 1–${total}.`); for (let i = a; i <= b; i++) out.push(i - 1); continue }
    if (/^\d+$/.test(part)) { const n = +part; if (n < 1 || n > total) throw new Error(`Seite ${n} gibt es nicht (1–${total}).`); out.push(n - 1); continue }
    throw new Error(`„${part}“ nicht verstanden. Beispiele: 1-3, 5, 8-  oder  gerade / ungerade`)
  }
  return out
}
export const fmtRanges = (idx) => { const a = [...new Set<number>(idx)].sort((x, y) => x - y).map((x) => x + 1), out = []; for (let i = 0; i < a.length; i++) { let j = i; while (a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j } return out.join(', ') }

/* Papierformate in pt */
export const PAPER = { A3: [841.89, 1190.55], A4: [595.28, 841.89], A5: [419.53, 595.28], A6: [297.64, 419.53], B5: [498.9, 708.66], Letter: [612, 792], Legal: [612, 1008], Tabloid: [792, 1224], Executive: [522, 756] }
export const mm = (pt) => (pt * 25.4) / 72
export const pt = (mmv) => (mmv * 72) / 25.4
export function paperName(w, h) {
  const [a, b] = [Math.min(w, h), Math.max(w, h)]
  for (const [n, [x, y]] of Object.entries(PAPER)) if (Math.abs(a - x) < 3 && Math.abs(b - y) < 3) return n
  return null
}

/* Schriften: Standardschriften für WinAnsi, sonst DejaVu (Unicode). */
const WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'
export const isWinAnsi = (s) => { for (const ch of s) { const c = ch.codePointAt(0); if (c === 10 || c === 13 || c === 9) continue; if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255)) continue; if (WINANSI_EXTRA.includes(ch)) continue; return false } return true }
const fontCache: Record<string, any> = {}
async function fetchFont(name) { return (fontCache[name] ||= fetch(`./fonts/${name}`).then((r) => { if (!r.ok) throw new Error('Schrift konnte nicht geladen werden.'); return r.arrayBuffer() })) }
export async function embedFonts(doc, text = '', family = 'sans') {
  if (isWinAnsi(text)) {
    const F = family === 'serif' ? [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic] : family === 'mono' ? [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique] : [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique]
    const [r, b, i, bi] = await Promise.all(F.map((f) => doc.embedFont(f)))
    return { r, b, i, bi, mono: await doc.embedFont(StandardFonts.Courier), unicode: false }
  }
  const { default: fontkit } = await import('@cantoo/fontkit')
  doc.registerFontkit(fontkit)
  const files = family === 'serif' ? ['DejaVuSerif.ttf', 'DejaVuSerif-Bold.ttf'] : ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf']
  const [r, b, m] = await Promise.all([...files, 'DejaVuSansMono.ttf'].map(async (f) => doc.embedFont(await fetchFont(f), { subset: true })))
  return { r, b, i: r, bi: b, mono: family === 'mono' ? m : m, unicode: true, ...(family === 'mono' ? { r: m, b: m, i: m, bi: m } : {}) }
}
export async function embedCustomFont(doc, bytes) { const { default: fontkit } = await import('@cantoo/fontkit'); doc.registerFontkit(fontkit); return doc.embedFont(bytes, { subset: true }) }

export function hexRgb(h) { const n = parseInt(h.slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }

/* Text in Zeilen umbrechen (für pdf-lib). */
export function wrapText(text, font, size, maxW) {
  const lines = []
  for (const para of String(text).split('\n')) {
    if (!para) { lines.push(''); continue }
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      const t = line + word
      if (font.widthOfTextAtSize(t.trimEnd(), size) <= maxW || !line.trim()) {
        if (font.widthOfTextAtSize(t.trimEnd(), size) > maxW && !line.trim()) {
          // überlanges Wort hart umbrechen
          let chunk = ''
          for (const ch of word) { if (font.widthOfTextAtSize(chunk + ch, size) > maxW && chunk) { lines.push(chunk); chunk = '' } chunk += ch }
          line = chunk
        } else line = t
      } else { lines.push(line.trimEnd()); line = word.trimStart() }
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/* Platzhalter für Kopf-/Fußzeilen, Seitenzahlen usw. */
export function fillTemplate(t, { n, total, name = '', date = new Date() }) {
  return String(t)
    .replace(/\{(seite|n|page)\}/gi, String(n)).replace(/\{(seiten|gesamt|total|pages)\}/gi, String(total))
    .replace(/\{(datei|file|name)\}/gi, name).replace(/\{(datum|date)\}/gi, date.toLocaleDateString('de-DE'))
    .replace(/\{(zeit|time)\}/gi, date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })).replace(/\{(jahr|year)\}/gi, String(date.getFullYear()))
    .replace(/\{roman\}/gi, toRomanLower(n))
}
function toRomanLower(x) { return [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s: string, [v, r]: any) => { while (x >= v) { s += r; x -= v } return s }, '') }

/* Position für Stempel: pos = 'tl','tc','tr','ml','mc','mr','bl','bc','br' */
export function placeText(page, text, font, size, pos, margin) {
  const { width: W, height: H } = page.getSize(), w = font.widthOfTextAtSize(text, size)
  const x = pos[1] === 'l' ? margin : pos[1] === 'r' ? W - margin - w : (W - w) / 2
  const y = pos[0] === 't' ? H - margin - size * 0.8 : pos[0] === 'b' ? margin : (H - size) / 2
  return { x, y }
}
/* Gedrehte Seiten: Zeichnen so, dass es in Leserichtung erscheint. */
export function drawUpright(page, draw) {
  const rot = ((page.getRotation().angle % 360) + 360) % 360
  if (!rot) return draw(page.getSize())
  const { width: W, height: H } = page.getSize()
  const vw = rot % 180 ? H : W, vh = rot % 180 ? W : H
  // Koordinatensystem drehen: Inhalt im "sichtbaren" Raum zeichnen
  const { pushGraphicsState, popGraphicsState, concatTransformationMatrix } = PDFOps
  page.pushOperators(pushGraphicsState())
  if (rot === 90) page.pushOperators(concatTransformationMatrix(0, 1, -1, 0, W, 0))
  else if (rot === 180) page.pushOperators(concatTransformationMatrix(-1, 0, 0, -1, W, H))
  else if (rot === 270) page.pushOperators(concatTransformationMatrix(0, -1, 1, 0, 0, H))
  draw({ width: vw, height: vh })
  page.pushOperators(popGraphicsState())
}

/* Metadaten-Info als Objekt */
export function docInfo(doc) {
  const g = (f) => { try { return f() } catch { return undefined } }
  return { Titel: g(() => doc.getTitle()), Autor: g(() => doc.getAuthor()), Thema: g(() => doc.getSubject()), Stichwörter: g(() => doc.getKeywords()), Ersteller: g(() => doc.getCreator()), Produzent: g(() => doc.getProducer()), Erstellt: g(() => doc.getCreationDate()), Geändert: g(() => doc.getModificationDate()) }
}
export const pdfVersion = (bytes) => (new TextDecoder('latin1').decode(bytes.subarray(0, 20)).match(/%PDF-(\d\.\d)/) || [])[1] || '?'

/* Alle Objekte durchlaufen */
export function* objects(doc) { for (const [ref, obj] of doc.context.enumerateIndirectObjects()) yield [ref, obj] }
export const nameOf = (o) => (o instanceof PDFName ? o.decodeText?.() ?? o.asString().slice(1) : o?.toString?.())
export function lookup(doc, o) { return o instanceof PDFRef ? doc.context.lookup(o) : o }
export function streamSize(o) { try { return o.contents?.length ?? o.getContentsSize?.() ?? 0 } catch { return 0 } }

