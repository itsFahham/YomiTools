import { baseName, fmtBytes, fmtN, canvasBlob } from '../lib/ui.tsx'
import { openLib, savePdf, renderPage, parseRanges, fmtRanges, PDFDocument, degrees, rgb, PDFName, PDFRawStream, PDFArray, PDFRef, PDFNumber, PAPER, pt, mm, embedFonts, hexRgb, fillTemplate, drawUpright, objects } from '../lib/pdf.ts'
import { PdfTool } from './pdfui.tsx'
import { decodePDFRawStream, PDFDict } from '@cantoo/pdf-lib'
import { stripMarked, isWatermarkProps } from '../lib/pdfwm.ts'

const POS9 = [['tl', 'Oben links'], ['tc', 'Oben Mitte'], ['tr', 'Oben rechts'], ['bl', 'Unten links'], ['bc', 'Unten Mitte'], ['br', 'Unten rechts']]
const PAGES = { k: 'pages', l: 'Seiten', v: '', ph: 'Alle (oder z. B. 2-, 1-5)' }
const STYLE = [{ k: 'size', l: 'Schriftgröße', t: 'range', v: 10, min: 6, max: 36, unit: ' pt' }, { k: 'color', l: 'Farbe', t: 'color', v: '#333333' }, { k: 'margin', l: 'Randabstand', t: 'range', v: 10, min: 3, max: 40, unit: ' mm' }, { k: 'font', l: 'Schrift', t: 'select', v: 'sans', o: [['sans', 'Serifenlos'], ['serif', 'Serif'], ['mono', 'Monospace']] }]

/* Text-Stempel auf Seiten zeichnen (berücksichtigt gedrehte Seiten). */
async function stamp(ctx, items, { suffix }) {
  const { bytes, password, o, file } = ctx
  const doc = await openLib(bytes, password), pages = doc.getPages(), N = pages.length
  const idx = new Set(parseRanges(o.pages, N))
  const sample = pages.map((_, i) => items(i, N).map((x) => x.text).join(' ')).join(' ')
  const F = await embedFonts(doc, sample, o.font || 'sans'), font = o.bold ? F.b : F.r
  const col = hexRgb(o.color || '#333333'), M = pt(+o.margin || 10), size = +o.size || 10
  let k = 0
  pages.forEach((pg, i) => {
    if (!idx.has(i)) return
    const list = items(i, N, k++)
    drawUpright(pg, ({ width: W, height: H }) => {
      for (const it of list) {
        if (!it.text) continue
        const s = it.size || size, w = font.widthOfTextAtSize(it.text, s), pos = it.pos
        const x = pos[1] === 'l' ? M : pos[1] === 'r' ? W - M - w : (W - w) / 2
        const y = pos[0] === 't' ? H - M - s * 0.75 : pos[0] === 'b' ? M : (H - s) / 2
        if (it.box) pg.drawRectangle({ x: x - 3, y: y - 3, width: w + 6, height: s + 4, color: rgb(1, 1, 1), opacity: 0.85 })
        pg.drawText(it.text, { x, y, size: s, font, color: col, opacity: it.opacity ?? 1 })
      }
    })
  })
  return { blob: await savePdf(doc), name: `${baseName(file.name)}-${suffix}.pdf`, note: `${idx.size} von ${N} Seiten gestempelt.` }
}

const watermark = {
  f: [{ k: 'text', l: 'Text', v: 'VERTRAULICH', w: 1 }, { k: 'size', l: 'Schriftgröße', t: 'range', v: 60, min: 12, max: 200, unit: ' pt' }, { k: 'color', l: 'Farbe', t: 'color', v: '#c0392b' }, { k: 'op', l: 'Deckkraft', t: 'range', v: 20, min: 5, max: 100, unit: ' %' }, { k: 'angle', l: 'Winkel', t: 'range', v: 45, min: -90, max: 90, unit: '°' }, { k: 'mode', l: 'Anordnung', t: 'radio', v: 'center', o: [['center', 'Einmal mittig'], ['tile', 'Gekachelt']] }, { k: 'bold', l: 'Fett', t: 'check', v: true }, { k: 'font', l: 'Schrift', t: 'select', v: 'sans', o: [['sans', 'Serifenlos'], ['serif', 'Serif'], ['mono', 'Monospace']] }, PAGES],
  button: 'Wasserzeichen hinzufügen',
  run: async ({ bytes, password, o, file }) => {
    if (!o.text.trim()) throw new Error('Bitte einen Text eingeben.')
    const doc = await openLib(bytes, password), pages = doc.getPages(), idx = new Set(parseRanges(o.pages, pages.length))
    const F = await embedFonts(doc, o.text, o.font), font = o.bold ? F.b : F.r, size = +o.size, col = hexRgb(o.color), a = (o.angle * Math.PI) / 180
    const tw = font.widthOfTextAtSize(o.text, size), th = font.heightAtSize(size, { descender: false })
    pages.forEach((pg, i) => {
      if (!idx.has(i)) return
      drawUpright(pg, ({ width: W, height: H }) => {
        const put = (cx, cy) => pg.drawText(o.text, { x: cx - (tw / 2) * Math.cos(a) + (th / 2) * Math.sin(a), y: cy - (tw / 2) * Math.sin(a) - (th / 2) * Math.cos(a), size, font, color: col, opacity: o.op / 100, rotate: degrees(+o.angle) })
        if (o.mode === 'center') put(W / 2, H / 2)
        else { const sx = tw * 0.9 + 60, sy = size * 3.2; for (let y = -H; y < 2 * H; y += sy) for (let x = -W + ((y / sy) % 2 ? sx / 2 : 0); x < 2 * W; x += sx) { const cx = x, cy = y; if (cx > -tw && cx < W + tw && cy > -tw && cy < H + tw) put(cx, cy) } }
      })
    })
    return { blob: await savePdf(doc), name: `${baseName(file.name)}-wasserzeichen.pdf` }
  },
}
const FMT_NUM = [['{n}', '1'], ['Seite {n}', 'Seite 1'], ['Seite {n} von {total}', 'Seite 1 von 9'], ['{n} / {total}', '1 / 9'], ['– {n} –', '– 1 –'], ['{roman}', 'i, ii, iii'], ['custom', 'Eigenes Format']]
const pageNumbers = {
  f: [{ k: 'fmt', l: 'Format', t: 'select', v: 'Seite {n} von {total}', o: FMT_NUM }, { k: 'custom', l: 'Eigenes Format', v: 'S. {n}/{total}', if: (o) => o.fmt === 'custom', hint: '{n} = Seite, {total} = Gesamtzahl' }, { k: 'pos', l: 'Position', t: 'select', v: 'bc', o: POS9 }, { k: 'mirror', l: 'Gespiegelt (außen) für Doppelseiten', t: 'check' }, { k: 'start', l: 'Erste Nummer', t: 'number', v: 1 }, { k: 'skip', l: 'Erste Seiten auslassen', t: 'number', v: 0, min: 0 }, ...STYLE, { k: 'box', l: 'Weißer Hintergrund', t: 'check' }],
  button: 'Seitenzahlen hinzufügen',
  run: (ctx) => {
    const o = ctx.o, fmt = o.fmt === 'custom' ? o.custom : o.fmt
    ctx.o = { ...o, pages: `${(+o.skip || 0) + 1}-` }
    return stamp(ctx, (i, N) => {
      const n = i - (+o.skip || 0) + (+o.start || 1), total = N - (+o.skip || 0) + (+o.start || 1) - 1
      let pos = o.pos; if (o.mirror && pos[1] !== 'c' && i % 2 === 1) pos = pos[0] + (pos[1] === 'l' ? 'r' : 'l')
      return [{ text: fillTemplate(fmt, { n, total }), pos, box: o.box }]
    }, { suffix: 'nummeriert' })
  },
}
const headerFooter = {
  f: [{ k: 'tl', l: 'Kopfzeile links', v: '{datei}' }, { k: 'tc', l: 'Kopfzeile Mitte', v: '' }, { k: 'tr', l: 'Kopfzeile rechts', v: '{datum}' }, { k: 'bl', l: 'Fußzeile links', v: '' }, { k: 'bc', l: 'Fußzeile Mitte', v: 'Seite {seite} von {seiten}' }, { k: 'br', l: 'Fußzeile rechts', v: '' }, PAGES, ...STYLE],
  hint: 'Platzhalter: {seite}, {seiten}, {datei}, {datum}, {zeit}, {jahr}',
  button: 'Kopf- und Fußzeilen hinzufügen',
  run: (ctx) => { const o = ctx.o, name = baseName(ctx.file.name); return stamp(ctx, (i, N) => ['tl', 'tc', 'tr', 'bl', 'bc', 'br'].map((pos) => ({ pos, text: fillTemplate(o[pos] || '', { n: i + 1, total: N, name }) })), { suffix: 'kopf-fuss' }) },
}
const addDate = {
  f: [{ k: 'd', l: 'Datum', t: 'date', v: () => new Date().toISOString().slice(0, 10) }, { k: 'df', l: 'Format', t: 'select', v: 'de', o: [['de', '14.12.2026'], ['long', '14. Dezember 2026'], ['iso', '2026-12-14'], ['us', '12/14/2026'], ['time', '14.12.2026, 15:30']] }, { k: 'prefix', l: 'Text davor', v: 'Stand: ' }, { k: 'pos', l: 'Position', t: 'select', v: 'tr', o: POS9 }, PAGES, ...STYLE],
  button: 'Datum stempeln',
  run: (ctx) => {
    const o = ctx.o, d = new Date(o.d + 'T' + new Date().toTimeString().slice(0, 8))
    const s = { de: d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }), long: d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }), iso: o.d, us: d.toLocaleDateString('en-US'), time: d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }[o.df]
    return stamp(ctx, () => [{ pos: o.pos, text: (o.prefix || '') + s }], { suffix: 'datiert' })
  },
}
const bates = {
  f: [{ k: 'prefix', l: 'Präfix', v: 'ACME-' }, { k: 'start', l: 'Startnummer', t: 'number', v: 1 }, { k: 'digits', l: 'Stellen', t: 'number', v: 6, min: 1, max: 12 }, { k: 'suffix', l: 'Suffix', v: '' }, { k: 'pos', l: 'Position', t: 'select', v: 'br', o: POS9 }, PAGES, ...STYLE.map((x) => (x.k === 'font' ? { ...x, v: 'mono' } : x)), { k: 'box', l: 'Weißer Hintergrund', t: 'check', v: true }],
  button: 'Bates-Nummern hinzufügen',
  run: async (ctx) => {
    const o = ctx.o, num = (k) => `${o.prefix}${String((+o.start || 0) + k).padStart(+o.digits || 6, '0')}${o.suffix}`
    const r = await stamp(ctx, (i, N, k) => [{ pos: o.pos, text: num(k), box: o.box }], { suffix: 'bates' })
    const used = parseRanges(o.pages, ctx.n).length
    return { ...r, name: `${num(0)}-${num(used - 1)}.pdf`, note: `Nummern ${num(0)} bis ${num(used - 1)}` }
  },
}
const flatten = {
  f: [], button: 'Formular fixieren',
  run: async ({ bytes, password, file }) => {
    const doc = await openLib(bytes, password)
    let form; try { form = doc.getForm() } catch { throw new Error('Diese PDF enthält kein Formular.') }
    const fields = form.getFields()
    if (!fields.length) throw new Error('Diese PDF enthält keine Formularfelder.')
    try { form.updateFieldAppearances() } catch { /* einige Felder ohne Schrift */ }
    form.flatten({ updateFieldAppearances: false })
    return { blob: await savePdf(doc), name: `${baseName(file.name)}-fixiert.pdf`, kv: [['Fixierte Felder', fields.length, 1], ['Feldtypen', [...new Set(fields.map((f) => f.constructor.name.replace('PDF', '')))].join(', ')]] }
  },
}

/* ── Wasserzeichen entfernen ── */
const WM_WORDS = 'watermark, wasserzeichen, draft, entwurf, vertraulich, confidential'
const unwatermark = {
  f: [
    { k: 'art', l: 'Wasserzeichen-Inhalte (Acrobat & Co.)', t: 'check', v: true },
    { k: 'annot', l: 'Wasserzeichen-Anmerkungen', t: 'check', v: true },
    { k: 'stamp', l: 'Auch Stempel-Anmerkungen', t: 'check' },
    { k: 'layers', l: 'Ebenen mit diesen Namen', t: 'text', v: WM_WORDS, w: 1 },
  ],
  button: 'Wasserzeichen entfernen',
  hint: 'Entfernt nur Wasserzeichen, die als eigenes Objekt gespeichert sind. Ein ins Seitenbild eingebranntes Wasserzeichen (z. B. in einem Scan) bleibt.',
  run: async ({ bytes, password, file, o }) => {
    const doc = await openLib(bytes, password), ctx = doc.context
    const L = (x) => (x instanceof PDFRef ? ctx.lookup(x) : x)
    const words = o.layers.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean)
    const ocgs = new Set(), layerNames = []
    const ocp = L(doc.catalog.get(PDFName.of('OCProperties')))
    const list = ocp instanceof PDFDict ? L(ocp.get(PDFName.of('OCGs'))) : null
    if (list instanceof PDFArray && words.length) for (const r of list.asArray()) {
      const g = L(r), nm = g instanceof PDFDict ? (g.get(PDFName.of('Name')) as any)?.decodeText?.() || '' : ''
      if (words.some((w) => nm.toLowerCase().includes(w))) { ocgs.add(r.toString()); layerNames.push(nm) }
    }
    const inSet = (v) => { if (v instanceof PDFRef && ocgs.has(v.toString())) return true; const d = L(v); const g = d instanceof PDFDict ? L(d.get(PDFName.of('OCGs'))) : null; return g instanceof PDFArray ? g.asArray().some((x) => x instanceof PDFRef && ocgs.has(x.toString())) : !!(g instanceof PDFRef && ocgs.has(g.toString())) }
    let annots = 0, blocks = 0, xobj = 0
    for (const page of doc.getPages()) {
      const node = page.node
      if (o.annot) {
        const an = L(node.get(PDFName.of('Annots')))
        if (an instanceof PDFArray) {
          const keep = an.asArray().filter((a) => { const t = L(a)?.get?.(PDFName.of('Subtype'))?.toString(); const drop = t === '/Watermark' || (o.stamp && t === '/Stamp'); if (drop) annots++; return !drop })
          if (keep.length !== an.size()) node.set(PDFName.of('Annots'), ctx.obj(keep))
        }
      }
      const props = new Set()
      const res = L(node.get(PDFName.of('Resources')))
      const pr = res instanceof PDFDict ? L(res.get(PDFName.of('Properties'))) : null
      if (pr instanceof PDFDict) for (const [k, v] of pr.entries()) if (inSet(v)) props.add(k.asString())
      if (!o.art && !props.size) continue
      const cs = L(node.get(PDFName.of('Contents')))
      const parts = cs instanceof PDFArray ? cs.asArray().map(L) : cs ? [cs] : []
      if (!parts.length || parts.some((x) => !(x instanceof PDFRawStream))) continue
      const src = parts.map((x) => new TextDecoder('latin1').decode(decodePDFRawStream(x).decode())).join('\n')
      const { text, removed } = stripMarked(src, (p) => (o.art && isWatermarkProps(p)) || [...props].some((n) => new RegExp(`/OC\\s*\\${n}\\b`).test(p)))
      if (!removed) continue
      blocks += removed
      const out = Uint8Array.from(text as string, (c: string) => c.charCodeAt(0) & 255)
      node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(out)))
    }
    if (ocgs.size) for (const [ref, obj] of objects(doc)) {
      if (obj instanceof PDFRawStream && inSet(obj.dict.get(PDFName.of('OC')))) {
        const bbox = obj.dict.get(PDFName.of('BBox'))
        ctx.assign(ref, ctx.flateStream(new Uint8Array(0), { Type: 'XObject', Subtype: 'Form', ...(bbox ? { BBox: bbox } : { BBox: [0, 0, 0, 0] }) }))
        xobj++
      }
    }
    if (!annots && !blocks && !xobj) throw new Error('Keine entfernbaren Wasserzeichen gefunden. Ist es ins Seitenbild eingebrannt, lässt es sich so nicht entfernen.')
    return {
      blob: await savePdf(doc), name: `${baseName(file.name)}-ohne-wasserzeichen.pdf`,
      kv: [['Entfernte Inhaltsabschnitte', blocks, 1], ['Entfernte Anmerkungen', annots], ['Geleerte Ebenen-Objekte', xobj], ['Erkannte Ebenen', layerNames.join(', ') || '–']],
    }
  },
}

/* ── Sicherheit ── */
const PERMS = [{ k: 'print', l: 'Drucken erlauben', t: 'check', v: true }, { k: 'copy', l: 'Kopieren von Text erlauben', t: 'check', v: false }, { k: 'modify', l: 'Ändern erlauben', t: 'check', v: false }, { k: 'annot', l: 'Kommentieren erlauben', t: 'check', v: true }, { k: 'fill', l: 'Formulare ausfüllen erlauben', t: 'check', v: true }, { k: 'assemble', l: 'Seiten neu anordnen erlauben', t: 'check', v: false }]
const perms = (o): any => ({ printing: o.print ? 'highResolution' : false, copying: !!o.copy, modifying: !!o.modify, annotating: !!o.annot, fillingForms: !!o.fill, documentAssembly: !!o.assemble, contentAccessibility: true })
const randPw = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[b % 57]).join('')
const protect = {
  f: [{ k: 'pw', l: 'Passwort zum Öffnen', t: 'password', v: '' }, { k: 'pw2', l: 'Passwort wiederholen', t: 'password', v: '' }, { k: 'owner', l: 'Besitzer-Passwort (optional)', t: 'password', v: '', hint: 'Erlaubt später alle Rechte. Leer = zufällig.' }, ...PERMS],
  button: 'PDF verschlüsseln',
  run: async ({ bytes, password, o, file }) => {
    if (!o.pw) throw new Error('Bitte ein Passwort eingeben.')
    if (o.pw !== o.pw2) throw new Error('Die Passwörter stimmen nicht überein.')
    const doc = await openLib(bytes, password), owner = o.owner || randPw()
    doc.encrypt({ userPassword: o.pw, ownerPassword: owner, permissions: perms(o) })
    return { blob: await savePdf(doc, { useObjectStreams: false }), name: `${baseName(file.name)}-geschuetzt.pdf`, kv: [['Verschlüsselung', 'AES-256', 1], ['Besitzer-Passwort', o.owner ? '(wie eingegeben)' : owner]], note: o.owner ? null : 'Das zufällige Besitzer-Passwort oben gut aufbewahren, falls du später die Rechte ändern willst.' }
  },
}
const unlock = {
  f: [], button: 'Schutz entfernen',
  hint: (c) => (c.password ? 'Passwort korrekt – die neue Datei ist ohne Passwort und ohne Einschränkungen.' : 'Falls die PDF nur Rechte-Einschränkungen hat (Drucken/Kopieren gesperrt), werden diese entfernt.'),
  run: async ({ bytes, password, file }) => {
    const doc = await openLib(bytes, password ?? '')
    const enc = /\/Encrypt\s/.test(new TextDecoder('latin1').decode(bytes))
    return { blob: await savePdf(doc), name: `${baseName(file.name)}-entsperrt.pdf`, note: enc ? 'Verschlüsselung entfernt.' : 'Die PDF war gar nicht verschlüsselt – die Datei wurde unverändert neu gespeichert.' }
  },
}
const changePw = {
  f: [{ k: 'pw', l: 'Neues Passwort zum Öffnen', t: 'password', v: '', hint: 'Leer = ohne Passwort öffnen (nur Rechte-Einschränkung)' }, { k: 'owner', l: 'Neues Besitzer-Passwort', t: 'password', v: '' }, ...PERMS],
  button: 'Passwort ändern',
  hint: (c) => (c.password ? null : 'Tipp: Ist die PDF mit Passwort geschützt, wirst du beim Öffnen danach gefragt.'),
  run: async ({ bytes, password, o, file }) => {
    const doc = await openLib(bytes, password ?? ''), owner = o.owner || randPw()
    if (!o.pw && !o.owner) throw new Error('Bitte mindestens ein neues Passwort angeben.')
    doc.encrypt({ userPassword: o.pw || '', ownerPassword: owner, permissions: perms(o) })
    return { blob: await savePdf(doc, { useObjectStreams: false }), name: `${baseName(file.name)}-neues-passwort.pdf`, kv: o.owner ? null : [['Besitzer-Passwort', owner, 1]] }
  },
}
const restrict = {
  f: [{ k: 'owner', l: 'Besitzer-Passwort', t: 'password', v: '', hint: 'Leer = zufällig erzeugen' }, ...PERMS],
  button: 'Rechte einschränken',
  hint: 'Die PDF lässt sich weiter ohne Passwort öffnen; gesperrt werden nur die abgewählten Aktionen. Hinweis: Manche Programme ignorieren solche Sperren.',
  run: async ({ bytes, password, o, file }) => {
    const doc = await openLib(bytes, password ?? ''), owner = o.owner || randPw()
    doc.encrypt({ userPassword: '', ownerPassword: owner, permissions: perms(o) })
    return { blob: await savePdf(doc, { useObjectStreams: false }), name: `${baseName(file.name)}-eingeschraenkt.pdf`, kv: [['Besitzer-Passwort', o.owner ? '(wie eingegeben)' : owner, 1], ['Gesperrt', PERMS.filter((p) => !o[p.k]).map((p) => p.l.replace(' erlauben', '')).join(', ') || 'nichts']] }
  },
}

/* ── Layout ── */
function drawRot(sheet, emb, rot, x, y, w, h) {
  rot = ((rot % 360) + 360) % 360
  if (rot === 90) sheet.drawPage(emb, { x, y: y + h, width: h, height: w, rotate: degrees(-90) })
  else if (rot === 180) sheet.drawPage(emb, { x: x + w, y: y + h, width: w, height: h, rotate: degrees(180) })
  else if (rot === 270) sheet.drawPage(emb, { x: x + w, y, width: h, height: w, rotate: degrees(90) })
  else sheet.drawPage(emb, { x, y, width: w, height: h })
}
const effSize = (pg) => { const { width, height } = pg.getSize(), r = pg.getRotation().angle % 180; return r ? [height, width] : [width, height] }
async function embedAll(out, src) { const pages = src.getPages(); const emb = await out.embedPages(pages); return pages.map((pg, i) => ({ emb: emb[i], rot: pg.getRotation().angle, size: effSize(pg) })) }
const SHEETS = [['A4', 'A4'], ['A3', 'A3'], ['Letter', 'Letter'], ['Legal', 'Legal'], ['A5', 'A5']]
const nUp = {
  f: [{ k: 'n', l: 'Seiten pro Blatt', t: 'select', v: '4', o: ['2', '4', '6', '8', '9', '16'] }, { k: 'sheet', l: 'Blattgröße', t: 'select', v: 'A4', o: SHEETS }, { k: 'orient', l: 'Ausrichtung', t: 'radio', v: 'auto', o: [['auto', 'Automatisch'], ['p', 'Hoch'], ['l', 'Quer']] }, { k: 'order', l: 'Reihenfolge', t: 'radio', v: 'z', o: [['z', 'Zeilenweise →'], ['n', 'Spaltenweise ↓']] }, { k: 'margin', l: 'Rand', t: 'range', v: 8, min: 0, max: 25, unit: ' mm' }, { k: 'gap', l: 'Abstand', t: 'range', v: 4, min: 0, max: 20, unit: ' mm' }, { k: 'border', l: 'Rahmen um Seiten', t: 'check', v: true }],
  button: 'N-up erstellen',
  run: async ({ bytes, password, o, file }) => {
    const src = await openLib(bytes, password), out = await PDFDocument.create(), P = await embedAll(out, src), n = +o.n
    const grid = { 2: [2, 1], 4: [2, 2], 6: [3, 2], 8: [4, 2], 9: [3, 3], 16: [4, 4] }[n] // [lang, kurz]
    const srcLand = P[0].size[0] > P[0].size[1]
    let [a, b] = PAPER[o.sheet]
    // Automatisch: Blatt so drehen, dass die Zellen die Form der Seiten am besten treffen
    let land = o.orient === 'l' ? true : o.orient === 'p' ? false : (n === 2 || n === 8 ? !srcLand : srcLand)
    if (n === 6 && o.orient === 'auto') land = srcLand
    const [SW, SH] = land ? [b, a] : [a, b]
    const [cols, rows] = SW >= SH ? [grid[0], grid[1]] : [grid[1], grid[0]]
    const M = pt(+o.margin), G = pt(+o.gap), cw = (SW - 2 * M - (cols - 1) * G) / cols, ch = (SH - 2 * M - (rows - 1) * G) / rows
    for (let s = 0; s < P.length; s += n) {
      const sheet = out.addPage([SW, SH])
      for (let k = 0; k < n && s + k < P.length; k++) {
        const c = o.order === 'z' ? k % cols : Math.floor(k / rows), r = o.order === 'z' ? Math.floor(k / cols) : k % rows
        const { emb, rot, size: [w, h] } = P[s + k], sc = Math.min(cw / w, ch / h), dw = w * sc, dh = h * sc
        const x = M + c * (cw + G) + (cw - dw) / 2, y = SH - M - r * (ch + G) - ch + (ch - dh) / 2
        drawRot(sheet, emb, rot, x, y, dw, dh)
        if (o.border) sheet.drawRectangle({ x, y, width: dw, height: dh, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.5 })
      }
    }
    return { blob: await savePdf(out), name: `${baseName(file.name)}-${n}-up.pdf`, note: `${P.length} Seiten auf ${out.getPageCount()} Blätter (${cols}×${rows}, ${o.sheet} ${land ? 'quer' : 'hoch'}).` }
  },
}
const booklet = {
  f: [{ k: 'sheet', l: 'Blattgröße', t: 'select', v: 'auto', o: [['auto', 'Doppelte Seitengröße'], ...SHEETS] }, { k: 'creep', l: 'Bundzuwachs-Ausgleich', t: 'range', v: 0, min: 0, max: 3, step: 0.1, unit: ' mm', hint: 'Bei dicken Heften verschieben sich innere Seiten nach außen.' }, { k: 'flip', l: 'Rückseiten um 180° drehen (Wenden an kurzer Kante)', t: 'check' }],
  button: 'Broschüre erstellen',
  hint: 'Ausdrucken: beidseitig, Wenden an der kurzen Kante. Dann in der Mitte falten und heften.',
  run: async ({ bytes, password, o, file }) => {
    const src = await openLib(bytes, password), out = await PDFDocument.create(), P = await embedAll(out, src)
    const N = Math.ceil(P.length / 4) * 4, [pw, ph] = P[0].size
    let SW, SH; if (o.sheet === 'auto') { SW = pw * 2; SH = ph } else { const [a, b] = PAPER[o.sheet]; SW = b; SH = a }
    const cell = SW / 2, sheets = N / 4
    const put = (sheet, i, side, k) => {
      if (i >= P.length) return
      const { emb, rot, size: [w, h] } = P[i], sc = Math.min(cell / w, SH / h), dw = w * sc, dh = h * sc
      const shift = sheets > 1 ? (pt(+o.creep) * k) / (sheets - 1) : 0 // innere Bögen Richtung Bund
      const x = side === 'l' ? cell - dw + shift : cell - shift
      drawRot(sheet, emb, rot, Math.max(0, Math.min(SW - dw, x)), (SH - dh) / 2, dw, dh)
    }
    for (let k = 0; k < sheets; k++) {
      const f = out.addPage([SW, SH]); put(f, N - 1 - 2 * k, 'l', k); put(f, 2 * k, 'r', k)
      const b = out.addPage([SW, SH]); put(b, 2 * k + 1, 'l', k); put(b, N - 2 - 2 * k, 'r', k)
      if (o.flip) b.setRotation(degrees(180))
    }
    return { blob: await savePdf(out), name: `${baseName(file.name)}-broschuere.pdf`, note: `${P.length} Seiten${N > P.length ? ` (+${N - P.length} leere)` : ''} → ${sheets} Bögen (${sheets * 2} Druckseiten).` }
  },
}
async function contentBox(js, i) {
  const c = await renderPage(js, i, 0.5), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k] < 240 || d[k + 1] < 240 || d[k + 2] < 240) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } }
  if (x1 < 0) return null
  return { l: x0 / c.width, r: 1 - (x1 + 1) / c.width, t: y0 / c.height, b: 1 - (y1 + 1) / c.height }
}
const crop = {
  f: [{ k: 'mode', l: 'Modus', t: 'radio', v: 'auto', o: [['auto', 'Weißraum automatisch erkennen'], ['manual', 'Ränder manuell']] }, { k: 'pad', l: 'Abstand zum Inhalt', t: 'range', v: 5, min: 0, max: 30, unit: ' mm', if: (o) => o.mode === 'auto' }, { k: 'same', l: 'Gleicher Zuschnitt für alle Seiten', t: 'check', v: true, if: (o) => o.mode === 'auto' }, { k: 't', l: 'Oben (mm)', t: 'number', v: 15, if: (o) => o.mode === 'manual' }, { k: 'r', l: 'Rechts (mm)', t: 'number', v: 15, if: (o) => o.mode === 'manual' }, { k: 'b', l: 'Unten (mm)', t: 'number', v: 15, if: (o) => o.mode === 'manual' }, { k: 'l', l: 'Links (mm)', t: 'number', v: 15, if: (o) => o.mode === 'manual' }, PAGES],
  button: 'Zuschneiden',
  run: async ({ bytes, password, js, o, file, setProg }) => {
    const doc = await openLib(bytes, password), pages = doc.getPages(), idx = parseRanges(o.pages, pages.length)
    let boxes = []
    if (o.mode === 'auto') {
      for (let k = 0; k < idx.length; k++) { setProg(k / idx.length); boxes.push(await contentBox(js, idx[k])) }
      if (o.same) { const v = boxes.filter(Boolean); const u = v.length ? { l: Math.min(...v.map((b) => b.l)), r: Math.min(...v.map((b) => b.r)), t: Math.min(...v.map((b) => b.t)), b: Math.min(...v.map((b) => b.b)) } : null; boxes = boxes.map(() => u) }
    }
    let changed = 0
    idx.forEach((i, k) => {
      const pg = pages[i], cb = pg.getCropBox(), rot = pg.getRotation().angle % 360
      let l, r, t, b
      if (o.mode === 'manual') { [t, r, b, l] = [o.t, o.r, o.b, o.l].map((x) => pt(+x || 0)) }
      else { const bx = boxes[k]; if (!bx) return; const pad = pt(+o.pad), vw = rot % 180 ? cb.height : cb.width, vh = rot % 180 ? cb.width : cb.height;[l, r, t, b] = [bx.l * vw - pad, bx.r * vw - pad, bx.t * vh - pad, bx.b * vh - pad].map((x) => Math.max(0, x)) }
      // sichtbare Ränder auf ungedrehte Seitenkoordinaten abbilden
      const map = { 0: [l, b, r, t], 90: [b, r, t, l], 180: [r, t, l, b], 270: [t, l, b, r] }[rot] || [l, b, r, t]
      const [L, B, R, Tp] = map
      const w = cb.width - L - R, h = cb.height - B - Tp
      if (w < 10 || h < 10) return
      pg.setCropBox(cb.x + L, cb.y + B, w, h); pg.setMediaBox(cb.x + L, cb.y + B, w, h); changed++
    })
    if (!changed) throw new Error('Nichts zuzuschneiden – Ränder zu groß oder Seiten leer.')
    return { blob: await savePdf(doc), name: `${baseName(file.name)}-zugeschnitten.pdf`, note: `${changed} Seiten zugeschnitten.` }
  },
}
const resize = {
  f: [{ k: 'to', l: 'Zielformat', t: 'select', v: 'A4', o: [...Object.keys(PAPER).map((k) => [k, k]), ['custom', 'Eigene Größe']] }, { k: 'cw', l: 'Breite (mm)', t: 'number', v: 210, if: (o) => o.to === 'custom' }, { k: 'ch', l: 'Höhe (mm)', t: 'number', v: 297, if: (o) => o.to === 'custom' }, { k: 'orient', l: 'Ausrichtung', t: 'radio', v: 'auto', o: [['auto', 'Wie Original'], ['p', 'Hoch'], ['l', 'Quer']] }, { k: 'fit', l: 'Inhalt', t: 'radio', v: 'fit', o: [['fit', 'Einpassen (proportional)'], ['stretch', 'Strecken']] }, PAGES],
  button: 'Seitengröße ändern',
  run: async ({ bytes, password, o, file }) => {
    const doc = await openLib(bytes, password), pages = doc.getPages(), idx = parseRanges(o.pages, pages.length)
    const [A, B] = o.to === 'custom' ? [pt(+o.cw), pt(+o.ch)] : PAPER[o.to]
    for (const i of idx) {
      const pg = pages[i], rot = pg.getRotation().angle % 180, mb = pg.getMediaBox()
      const [vw, vh] = rot ? [mb.height, mb.width] : [mb.width, mb.height]
      const land = o.orient === 'l' || (o.orient === 'auto' && vw > vh)
      let [TW, TH] = land ? [Math.max(A, B), Math.min(A, B)] : [Math.min(A, B), Math.max(A, B)]
      if (rot) [TW, TH] = [TH, TW]
      const sx = TW / mb.width, sy = TH / mb.height, s = Math.min(sx, sy)
      pg.translateContent(-mb.x, -mb.y)
      if (o.fit === 'stretch') { pg.scaleContent(sx, sy); pg.scaleAnnotations(sx, sy) }
      else { pg.scaleContent(s, s); pg.scaleAnnotations(s, s); pg.translateContent((TW - mb.width * s) / 2, (TH - mb.height * s) / 2) }
      pg.setMediaBox(0, 0, TW, TH); pg.setCropBox(0, 0, TW, TH); try { pg.node.delete(PDFName.of('TrimBox')); pg.node.delete(PDFName.of('BleedBox')); pg.node.delete(PDFName.of('ArtBox')) } catch { /* */ }
    }
    return { blob: await savePdf(doc), name: `${baseName(file.name)}-${o.to === 'custom' ? 'groesse' : o.to.toLowerCase()}.pdf`, note: `${idx.length} Seiten auf ${o.to === 'custom' ? `${o.cw}×${o.ch} mm` : o.to} gebracht.` }
  },
}
const margins = {
  f: [{ k: 'all', l: 'Gleich auf allen Seiten', t: 'check', v: true }, { k: 'm', l: 'Rand', t: 'range', v: 15, min: 1, max: 60, unit: ' mm', if: (o) => o.all }, { k: 't', l: 'Oben (mm)', t: 'number', v: 10, if: (o) => !o.all }, { k: 'r', l: 'Rechts (mm)', t: 'number', v: 10, if: (o) => !o.all }, { k: 'b', l: 'Unten (mm)', t: 'number', v: 10, if: (o) => !o.all }, { k: 'l', l: 'Links (mm)', t: 'number', v: 25, if: (o) => !o.all }, { k: 'mirror', l: 'Bundsteg spiegeln (gerade Seiten: links ↔ rechts)', t: 'check', if: (o) => !o.all }, PAGES],
  button: 'Ränder hinzufügen',
  run: async ({ bytes, password, o, file }) => {
    const doc = await openLib(bytes, password), pages = doc.getPages(), idx = parseRanges(o.pages, pages.length)
    for (const i of idx) {
      const pg = pages[i]; let [t, r, b, l] = o.all ? [o.m, o.m, o.m, o.m].map((x) => pt(+x)) : [o.t, o.r, o.b, o.l].map((x) => pt(+x || 0))
      if (!o.all && o.mirror && i % 2 === 1) [l, r] = [r, l]
      const rot = pg.getRotation().angle % 360, map = { 0: [l, b, r, t], 90: [b, r, t, l], 180: [r, t, l, b], 270: [t, l, b, r] }[rot] || [l, b, r, t]
      const mb = pg.getMediaBox(), [L, B, R, T] = map
      pg.setMediaBox(mb.x - L, mb.y - B, mb.width + L + R, mb.height + B + T); pg.setCropBox(mb.x - L, mb.y - B, mb.width + L + R, mb.height + B + T)
    }
    return { blob: await savePdf(doc), name: `${baseName(file.name)}-raender.pdf` }
  },
}

/* ── Komprimieren ── */
async function inflate(u8) { const ds = new DecompressionStream('deflate'); return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer()) }
const compress = {
  f: [{ k: 'level', l: 'Stufe', t: 'radio', v: 'mid', o: [['low', 'Leicht'], ['mid', 'Empfohlen'], ['high', 'Stark'], ['raster', 'Maximal (Seiten als Bilder)']] }, { k: 'gray', l: 'In Graustufen umwandeln (nur „Maximal“)', t: 'check', if: (o) => o.level === 'raster' }, { k: 'meta', l: 'Metadaten entfernen', t: 'check', v: true }, { k: 'gc', l: 'Unbenutzte Objekte entfernen (Lesezeichen gehen verloren)', t: 'check', v: false, if: (o) => o.level !== 'raster' }],
  button: 'Komprimieren',
  hint: (c) => (c.o?.level === 'raster' ? 'Text ist danach nicht mehr markierbar oder durchsuchbar.' : 'Bilder werden neu komprimiert und verkleinert – Text und Vektoren bleiben scharf.'),
  run: async ({ bytes, password, js, o, file, setProg }) => {
    const before = file.size
    if (o.level === 'raster') {
      const out = await PDFDocument.create()
      for (let i = 0; i < js.numPages; i++) {
        setProg(i / js.numPages)
        const page = await js.getPage(i + 1), v = page.getViewport({ scale: 1 }), c = await renderPage(js, i, 110 / 72)
        if (o.gray) { const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height); for (let k = 0; k < d.data.length; k += 4) { const y = 0.299 * d.data[k] + 0.587 * d.data[k + 1] + 0.114 * d.data[k + 2]; d.data[k] = d.data[k + 1] = d.data[k + 2] = y } g.putImageData(d, 0, 0) }
        const jpg = await out.embedJpg(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.6)).arrayBuffer()))
        out.addPage([v.width, v.height]).drawImage(jpg, { x: 0, y: 0, width: v.width, height: v.height })
      }
      const blob = await savePdf(out)
      return result(blob, before, file, [['Methode', 'Seiten als JPEG (110 dpi)']])
    }
    const Q = { low: [0.85, 2600], mid: [0.72, 1800], high: [0.55, 1200] }[o.level]
    let doc = await openLib(bytes, password), done = 0, saved = 0, seen = 0
    const list = [...objects(doc)].filter(([, s]) => s instanceof PDFRawStream && s.dict.get(PDFName.of('Subtype'))?.toString() === '/Image')
    for (const [ref, s] of list) {
      setProg(seen++ / Math.max(1, list.length))
      const g = (n) => s.dict.get(PDFName.of(n)), L = (x) => (x instanceof PDFRef ? doc.context.lookup(x) : x)
      if (g('ImageMask')?.toString() === 'true' || g('Mask')) continue
      const filt = g('Filter'), fname = filt instanceof PDFArray ? (filt.size() === 1 ? filt.get(0).toString() : 'multi') : filt?.toString()
      const W = g('Width')?.asNumber?.(), H = g('Height')?.asNumber?.(), bpc = g('BitsPerComponent')?.asNumber?.()
      if (!W || !H || W * H < 2500) continue
      let cs = L(g('ColorSpace')), comps = 0
      if (cs?.toString() === '/DeviceRGB') comps = 3; else if (cs?.toString() === '/DeviceGray') comps = 1
      else if (cs instanceof PDFArray && cs.get(0).toString() === '/ICCBased') { const n = L(cs.get(1))?.dict?.get(PDFName.of('N'))?.asNumber?.(); if (n === 3 || n === 1) comps = n }
      if (!comps) continue // CMYK, Indiziert usw. unverändert lassen
      if (g('Decode')) continue
      let bmp
      try {
        if (fname === '/DCTDecode') bmp = await createImageBitmap(new Blob([s.contents], { type: 'image/jpeg' }))
        else if (fname === '/FlateDecode' && bpc === 8 && !g('DecodeParms')) {
          const raw = await inflate(s.contents); if (raw.length < W * H * comps) continue
          const id = new ImageData(W, H); for (let p = 0, q = 0; p < W * H; p++, q += comps) { const k = p * 4; if (comps === 3) { id.data[k] = raw[q]; id.data[k + 1] = raw[q + 1]; id.data[k + 2] = raw[q + 2] } else id.data[k] = id.data[k + 1] = id.data[k + 2] = raw[q]; id.data[k + 3] = 255 }
          bmp = await createImageBitmap(id)
        } else continue
      } catch { continue }
      const sc = Math.min(1, Q[1] / Math.max(W, H)), w = Math.max(1, Math.round(W * sc)), h = Math.max(1, Math.round(H * sc))
      const c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d'); cx.drawImage(bmp, 0, 0, w, h)
      const jpg = new Uint8Array(await (await canvasBlob(c, 'image/jpeg', Q[0])).arrayBuffer())
      if (jpg.length > s.contents.length * 0.9) continue
      const dict = { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: comps === 1 ? 'DeviceGray' : 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' }
      const ns = doc.context.stream(jpg, dict)
      const sm = g('SMask'); if (sm) ns.dict.set(PDFName.of('SMask'), sm)
      const intent = g('Intent'); if (intent) ns.dict.set(PDFName.of('Intent'), intent)
      saved += s.contents.length - jpg.length; done++
      doc.context.assign(ref, ns)
    }
    if (o.meta) { doc.catalog.delete(PDFName.of('Metadata')); doc.catalog.delete(PDFName.of('PieceInfo')); doc.getPages().forEach((pg) => { pg.node.delete(PDFName.of('PieceInfo')); pg.node.delete(PDFName.of('Thumb')) }); doc.setProducer('Yomi'); doc.setCreator('') }
    if (o.gc) { const out = await PDFDocument.create(); (await out.copyPages(doc, doc.getPageIndices())).forEach((pg) => out.addPage(pg)); const t = doc.getTitle(); if (t) out.setTitle(t); doc = out }
    const blob = await savePdf(doc)
    return result(blob, before, file, [['Bilder neu komprimiert', `${done} von ${list.length}`], ['Bei Bildern gespart', fmtBytes(Math.max(0, saved))]])
  },
}
function result(blob, before, file, extra) {
  const pct = (1 - blob.size / before) * 100
  if (blob.size >= before) return { kv: [['Ergebnis', 'Keine Verkleinerung möglich – die PDF ist bereits gut komprimiert.', 1], ...extra], blob, name: `${baseName(file.name)}-komprimiert.pdf`, note: 'Tipp: Stufe „Stark“ oder „Maximal“ versuchen.' }
  return { kv: [['Neue Größe', `${fmtBytes(blob.size)} (−${fmtN(pct, 0)} %)`, 1], ['Vorher', fmtBytes(before)], ...extra], blob, name: `${baseName(file.name)}-komprimiert.pdf` }
}

const T = (slug, name, desc, def, x: Record<string, any> = {}) => ({ slug, name, desc, C: PdfTool, ...def, ...x })
export default [
  T('pdf-compress', 'PDF komprimieren', 'PDFs lokal verkleinern – Bilder neu komprimieren oder Seiten rastern.', compress, { top: 1, k: 'verkleinern kleiner mb' }),
  T('pdf-unlock', 'PDF entsperren', 'Passwort oder Druck-/Kopiersperren einer PDF entfernen.', unlock, { k: 'passwort entfernen entschlüsseln' }),
  T('pdf-watermark', 'Wasserzeichen', 'Text diagonal über die Seiten stempeln.', watermark, { k: 'wasserzeichen vertraulich' }),
  T('pdf-page-numbers', 'Seitenzahlen', 'Seiten nummerieren – Format und Position frei wählbar.', pageNumbers, { top: 1, k: 'seitenzahl nummerieren paginierung' }),
  T('pdf-header-footer', 'Kopf- & Fußzeilen', 'Dateiname, Datum und Seitenzahlen oben und unten einfügen.', headerFooter, { k: 'kopfzeile fußzeile' }),
  T('pdf-add-date', 'Datum stempeln', 'Das heutige (oder ein beliebiges) Datum auf jede Seite.', addDate, { k: 'datum stempel' }),
  T('pdf-bates', 'Bates-Nummerierung', 'Fortlaufende juristische Nummern wie ACME-000001.', bates, { k: 'bates nummerierung juristisch' }),
  T('pdf-watermark-remover', 'PDF-Wasserzeichen entfernen', 'Von Programmen hinzugefügte Wasserzeichen, Stempel und Ebenen entfernen.', unwatermark, { k: 'wasserzeichen draft entwurf stempel ebene' }),
  T('pdf-flatten', 'Formular fixieren', 'Ausgefüllte Formularfelder in festen Seiteninhalt umwandeln.', flatten, { k: 'flatten formular' }),
  T('pdf-protect', 'PDF schützen', 'Eine PDF mit Passwort verschlüsseln (AES-256).', protect, { top: 1, k: 'passwort verschlüsseln' }),
  T('pdf-change-password', 'PDF-Passwort ändern', 'Passwort oder Rechte einer geschützten PDF ersetzen.', changePw, { k: 'passwort ändern' }),
  T('pdf-restrict', 'Rechte einschränken', 'Kopieren, Bearbeiten oder Drucken sperren – ohne Passwort zum Öffnen.', restrict, { k: 'kopierschutz druckschutz' }),
  T('pdf-n-up', 'Mehrere Seiten pro Blatt', '2, 4, 6, 9 oder 16 Seiten auf ein Blatt – spart Papier.', nUp, { k: 'n-up mehrseitig drucken' }),
  T('pdf-booklet', 'Broschüre erstellen', 'Seiten für den Druck als gefaltetes Heft anordnen.', booklet, { k: 'heft broschüre falten' }),
  T('pdf-crop', 'PDF zuschneiden', 'Seitenränder entfernen – mit automatischer Weißraum-Erkennung.', crop, { k: 'ränder abschneiden crop' }),
  T('pdf-resize', 'Seitengröße ändern', 'Seiten auf A4, Letter, A3, A5 oder Legal skalieren.', resize, { k: 'a4 skalieren format' }),
  T('pdf-margins', 'Ränder hinzufügen', 'Weißraum um die Seiten für Bindung oder Notizen.', margins, { k: 'rand bundsteg' }),
]
void PDFNumber; void mm; void fmtRanges
