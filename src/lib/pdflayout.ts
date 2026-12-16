// Einfacher Fließtext-Satz für pdf-lib: Überschriften, Absätze, Listen, Code, Zitate, Tabellen, Bilder.
import { PDFDocument, rgb, embedFonts, PAPER, pt, isWinAnsi } from './pdf.ts'

/* Block-Modell:
   { t: 'h1'|'h2'|'h3'|'h4'|'p'|'li'|'quote'|'pre'|'hr'|'img'|'table'|'break', runs: [{ s, b, i, code, u, link }], lvl, bullet, rows: [[runs…]…], head: bool, img: {bytes, type, w, h} } */
const C = { ink: rgb(0.11, 0.11, 0.12), mute: rgb(0.42, 0.42, 0.45), line: rgb(0.82, 0.82, 0.84), code: rgb(0.95, 0.95, 0.96), acc: rgb(0.1, 0.33, 0.75), quote: rgb(0.75, 0.75, 0.78) }

export async function layoutPdf(blocks, o: Record<string, any> = {}) {
  const size = PAPER[o.paper || 'A4'] || PAPER.A4
  const [PW, PH] = o.landscape ? [size[1], size[0]] : size
  const M = pt(o.margin ?? 20), base = o.size || 11, lh = o.lh || 1.45
  const allText = blocks.map((b) => [...(b.runs || []), ...(b.rows || []).flat(2)].map((r) => r.s || '').join('')).join('')
  const doc = await PDFDocument.create()
  const F = await embedFonts(doc, allText + (o.header || '') + (o.footer || ''), o.family || 'sans')
  if (o.title) doc.setTitle(o.title)
  doc.setProducer('Yomi'); doc.setCreator('Yomi')
  const fontOf = (r) => (r.code ? F.mono : r.b && r.i ? F.bi : r.b ? F.b : r.i ? F.i : F.r)
  const W = PW - 2 * M
  let page, y
  const newPage = () => { page = doc.addPage([PW, PH]); y = PH - M }
  newPage()
  const ensure = (h) => { if (y - h < M + (o.pageNumbers ? 14 : 0)) newPage() }

  // Zeilen aus Runs bauen
  function lines(runs, fs, maxW, mono?) {
    const toks = []
    for (const r of runs) {
      const f = mono ? F.mono : fontOf(r), parts = String(r.s ?? '').replace(/\t/g, '    ').split(/(\n| +)/)
      for (const p of parts) if (p !== '') toks.push({ s: p, f, r })
    }
    const out = []; let cur = [], w = 0
    const push = () => { while (cur.length && /^ +$/.test(cur[cur.length - 1].s)) { w -= cur[cur.length - 1].w; cur.pop() } out.push({ toks: cur, w }); cur = []; w = 0 }
    for (const t of toks) {
      if (t.s === '\n') { push(); continue }
      const sz = t.r.code && !mono ? fs * 0.92 : fs
      let tw = safeW(t.f, t.s, sz)
      if (/^ +$/.test(t.s) && !cur.length && !mono) continue
      if (w + tw > maxW && cur.length && !/^ +$/.test(t.s)) push()
      if (tw > maxW) { // hartes Umbrechen sehr langer Wörter
        let chunk = ''
        for (const ch of t.s) { const cw = safeW(t.f, chunk + ch, sz); if (cw > maxW - w && chunk) { cur.push({ ...t, s: chunk, w: safeW(t.f, chunk, sz), sz }); w += safeW(t.f, chunk, sz); push(); chunk = '' } chunk += ch }
        t.s = chunk; tw = safeW(t.f, chunk, sz)
      }
      cur.push({ ...t, w: tw, sz }); w += tw
    }
    if (cur.length || !out.length) push()
    return out
  }
  function drawLines(ls, x, fs, align = 'left', maxW = W, color = C.ink) {
    const h = fs * lh
    for (const l of ls) {
      ensure(h)
      let cx = align === 'center' ? x + (maxW - l.w) / 2 : align === 'right' ? x + maxW - l.w : x
      for (const t of l.toks) {
        const s = clean(t.s, t.f)
        if (t.r.code && !/^ +$/.test(t.s)) page.drawRectangle({ x: cx - 1, y: y - h + (h - fs) / 2 - 1.5, width: t.w + 2, height: fs + 3, color: C.code })
        if (s.trim()) page.drawText(s, { x: cx, y: y - fs * 0.95 - (h - fs) / 2, size: t.sz, font: t.f, color: t.r.link ? C.acc : t.r.color || color })
        if (t.r.u || t.r.link) page.drawLine({ start: { x: cx, y: y - fs - (h - fs) / 2 + 0.5 }, end: { x: cx + t.w, y: y - fs - (h - fs) / 2 + 0.5 }, thickness: 0.5, color: t.r.link ? C.acc : color })
        if (t.r.strike) page.drawLine({ start: { x: cx, y: y - fs * 0.62 - (h - fs) / 2 }, end: { x: cx + t.w, y: y - fs * 0.62 - (h - fs) / 2 }, thickness: 0.6, color })
        cx += t.w
      }
      y -= h
    }
  }
  const HS = { h1: 2, h2: 1.6, h3: 1.3, h4: 1.12, h5: 1, h6: 0.95 }
  for (const b of blocks) {
    if (b.t === 'break') { newPage(); continue }
    if (b.t in HS) {
      const fs = base * HS[b.t]; y -= fs * (b.t === 'h1' ? 0.7 : 0.6)
      const ls = lines(b.runs.map((r) => ({ ...r, b: true })), fs, W)
      ensure(fs * lh * (ls.length + 1.5))
      drawLines(ls, M, fs, b.align)
      if (b.t === 'h1' && o.rule !== false) { page.drawLine({ start: { x: M, y: y + 2 }, end: { x: M + W, y: y + 2 }, thickness: 0.6, color: C.line }) }
      y -= fs * 0.25; continue
    }
    if (b.t === 'hr') { ensure(base * 1.2); y -= base * 0.6; page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.7, color: C.line }); y -= base * 0.6; continue }
    if (b.t === 'p') { const ls = lines(b.runs, base, W); drawLines(ls, M, base, b.align); y -= base * (o.paraGap ?? 0.6); continue }
    if (b.t === 'li') {
      const ind = 14 + (b.lvl || 0) * 16, ls = lines(b.runs, base, W - ind)
      ensure(base * lh)
      const bul = b.bullet ?? '•'
      const bf = isWinAnsi(bul) || F.unicode ? F.r : F.r
      page.drawText(clean(bul, bf), { x: M + ind - (bf.widthOfTextAtSize(clean(bul, bf), base) + 5), y: y - base * 0.95 - (base * lh - base) / 2, size: base, font: bf, color: C.ink })
      drawLines(ls, M + ind, base, 'left', W - ind); y -= base * 0.2; continue
    }
    if (b.t === 'quote') { const ls = lines(b.runs, base, W - 16), y0 = y; drawLines(ls, M + 14, base, 'left', W - 16, C.mute); page.drawRectangle({ x: M + 2, y, width: 2.5, height: Math.min(y0 - y, PH), color: C.quote }); y -= base * 0.6; continue }
    if (b.t === 'pre') {
      const fs = base * 0.86, ls = lines([{ s: b.text, code: false }], fs, W - 16, true), h = fs * 1.35
      y -= 4
      for (const l of ls) { ensure(h + 4); page.drawRectangle({ x: M, y: y - h, width: W, height: h, color: C.code }); let cx = M + 8; for (const t of l.toks) { const s = clean(t.s, F.mono); if (s.trim()) page.drawText(s, { x: cx, y: y - fs - (h - fs) / 2 + 1, size: fs, font: F.mono, color: C.ink }); cx += t.w } y -= h }
      y -= base * 0.7; continue
    }
    if (b.t === 'img' && b.img) {
      try {
        const im = /png/.test(b.img.type) ? await doc.embedPng(b.img.bytes) : await doc.embedJpg(b.img.bytes)
        let w = Math.min(W, (b.img.w || im.width) * 0.75), h = (w * im.height) / im.width
        const maxH = PH - 2 * M - 20; if (h > maxH) { h = maxH; w = (h * im.width) / im.height }
        ensure(h + 6); page.drawImage(im, { x: M + (W - w) / 2, y: y - h, width: w, height: h }); y -= h + base * 0.8
      } catch { /* Bild überspringen */ }
      continue
    }
    if (b.t === 'table' && b.rows?.length) {
      const cols = Math.max(...b.rows.map((r) => r.length)), fs = base * 0.9, cw = W / cols, pad = 4
      for (let ri = 0; ri < b.rows.length; ri++) {
        const row = b.rows[ri], cells = Array.from({ length: cols }, (_, ci) => lines((row[ci] || []).map((r) => ({ ...r, b: r.b || (b.head && ri === 0) })), fs, cw - 2 * pad))
        const rh = Math.max(...cells.map((c) => c.length)) * fs * 1.3 + 2 * pad
        ensure(rh)
        if (b.head && ri === 0) page.drawRectangle({ x: M, y: y - rh, width: W, height: rh, color: C.code })
        cells.forEach((c, ci) => { let yy = y - pad; for (const l of c) { let cx = M + ci * cw + pad; for (const t of l.toks) { const s = clean(t.s, t.f); if (s.trim()) page.drawText(s, { x: cx, y: yy - fs * 0.95, size: fs, font: t.f, color: C.ink }); cx += t.w } yy -= fs * 1.3 } })
        page.drawLine({ start: { x: M, y: y - rh }, end: { x: M + W, y: y - rh }, thickness: 0.5, color: C.line })
        if (ri === 0) page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.5, color: C.line })
        y -= rh
      }
      y -= base * 0.8; continue
    }
  }
  // Kopf-, Fußzeilen und Seitenzahlen
  const pages = doc.getPages(), N = pages.length
  pages.forEach((pg, i) => {
    const fs = 8.5
    if (o.header) { const s = clean(o.header.replace('{n}', i + 1).replace('{total}', N), F.r); pg.drawText(s, { x: M, y: PH - M / 2 - fs / 2, size: fs, font: F.r, color: C.mute }) }
    if (o.pageNumbers) { const s = `${i + 1} / ${N}`, w = F.r.widthOfTextAtSize(s, fs); pg.drawText(s, { x: (PW - w) / 2, y: M / 2 - fs / 2, size: fs, font: F.r, color: C.mute }) }
  })
  return doc
}
function safeW(f, s, size) { try { return f.widthOfTextAtSize(s, size) } catch { return f.widthOfTextAtSize(clean(s, f), size) } }
/* Zeichen ersetzen, die die Schrift nicht kann */
const REPL = { '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '≠': '!=', '✓': 'v', '✔': 'v', '✗': 'x', ' ': ' ', ' ': ' ', ' ': ' ', '​': '' }
export function clean(s, f) {
  try { f.encodeText(s); return s } catch { /* weiter */ }
  let out = ''
  for (const ch of s) { const r = REPL[ch] ?? ch; try { f.encodeText(r); out += r } catch { out += '?' } }
  return out
}

/* ── Quellen → Blöcke ── */
export function textToBlocks(text, { mono }: Record<string, any> = {}) {
  if (mono) return [{ t: 'pre', text }]
  return text.replace(/\r/g, '').split(/\n{2,}/).map((p) => ({ t: 'p', runs: [{ s: p }] }))
}
export function inlineFromMarked(tokens = [], st: Record<string, any> = {}) {
  const out = []
  for (const t of tokens) {
    if (t.type === 'text' || t.type === 'escape') { if (t.tokens?.length) out.push(...inlineFromMarked(t.tokens, st)); else out.push({ ...st, s: decode(t.text) }) }
    else if (t.type === 'strong') out.push(...inlineFromMarked(t.tokens, { ...st, b: true }))
    else if (t.type === 'em') out.push(...inlineFromMarked(t.tokens, { ...st, i: true }))
    else if (t.type === 'del') out.push(...inlineFromMarked(t.tokens, { ...st, strike: true }))
    else if (t.type === 'codespan') out.push({ ...st, s: decode(t.text), code: true })
    else if (t.type === 'link') out.push(...inlineFromMarked(t.tokens, { ...st, link: t.href }))
    else if (t.type === 'br') out.push({ s: '\n' })
    else if (t.type === 'image') out.push({ ...st, s: `[Bild: ${t.text || t.href}]`, i: true })
    else if (t.type === 'html') out.push({ ...st, s: t.text.replace(/<[^>]+>/g, '') })
    else if (t.raw) out.push({ ...st, s: decode(t.raw) })
  }
  return out
}
const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
export function mdToBlocks(tokens, lvl = 0) {
  const out = []
  for (const t of tokens) {
    if (t.type === 'heading') out.push({ t: 'h' + Math.min(6, t.depth), runs: inlineFromMarked(t.tokens) })
    else if (t.type === 'paragraph') out.push({ t: 'p', runs: inlineFromMarked(t.tokens) })
    else if (t.type === 'text') out.push({ t: 'p', runs: inlineFromMarked(t.tokens || [t]) })
    else if (t.type === 'code') out.push({ t: 'pre', text: t.text })
    else if (t.type === 'blockquote') mdToBlocks(t.tokens).forEach((b) => out.push(b.t === 'p' ? { ...b, t: 'quote' } : b))
    else if (t.type === 'hr') out.push({ t: 'hr' })
    else if (t.type === 'list') t.items.forEach((it, i) => {
      const inner = it.tokens.filter((x) => x.type !== 'list'), sub = it.tokens.filter((x) => x.type === 'list')
      const runs = inner.flatMap((x) => (x.tokens ? inlineFromMarked(x.tokens) : [{ s: x.text || '' }]))
      out.push({ t: 'li', lvl, bullet: it.task ? (it.checked ? '[x]' : '[ ]') : t.ordered ? `${(+t.start || 1) + i}.` : lvl % 2 ? '–' : '•', runs })
      sub.forEach((s) => out.push(...mdToBlocks([s], lvl + 1)))
    })
    else if (t.type === 'table') out.push({ t: 'table', head: true, rows: [t.header.map((c) => inlineFromMarked(c.tokens)), ...t.rows.map((r) => r.map((c) => inlineFromMarked(c.tokens)))] })
    else if (t.type === 'space') continue
    else if (t.type === 'html') { const s = t.text.replace(/<[^>]+>/g, '').trim(); if (s) out.push({ t: 'p', runs: [{ s }] }) }
  }
  return out
}
/* HTML-DOM → Blöcke (für Word/HTML) */
export async function htmlToBlocks(root) {
  const out = []
  const inl = (node, st: Record<string, any> = {}) => {
    const r = []
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const s = n.textContent.replace(/\s+/g, ' '); if (s) r.push({ ...st, s }) }
      else if (n.nodeType === 1) {
        const tg = n.tagName.toLowerCase()
        if (tg === 'br') r.push({ s: '\n' })
        else if (tg === 'img') continue
        else r.push(...inl(n, { ...st, b: st.b || tg === 'strong' || tg === 'b' || /^h\d$/.test(tg), i: st.i || tg === 'em' || tg === 'i', u: st.u || tg === 'u', strike: st.strike || tg === 's' || tg === 'del', code: st.code || tg === 'code', link: tg === 'a' ? n.getAttribute('href') : st.link }))
      }
    }
    return r
  }
  const trim = (runs) => { if (runs.length) { runs[0] = { ...runs[0], s: runs[0].s.replace(/^\s+/, '') }; const l = runs.length - 1; runs[l] = { ...runs[l], s: runs[l].s.replace(/\s+$/, '') } } return runs.filter((x) => x.s !== '') }
  const imgBlock = async (el) => {
    const src = el.getAttribute('src') || ''
    const m = src.match(/^data:(image\/(png|jpe?g|gif|webp|bmp));base64,(.*)$/)
    if (!m) return null
    let bytes = Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0)), type = m[1]
    if (!/png|jpe?g/.test(type)) { // in PNG umwandeln
      const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0)
      bytes = new Uint8Array(await (await new Promise<any>((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); type = 'image/png'
    }
    return { t: 'img', img: { bytes, type, w: +el.getAttribute('width') || el.naturalWidth || 0 } }
  }
  async function walk(node, lvl = 0, ordered = false) {
    for (const el of node.children) {
      const tg = el.tagName.toLowerCase()
      if (/^h[1-6]$/.test(tg)) out.push({ t: tg, runs: trim(inl(el)) })
      else if (tg === 'p' || tg === 'div' && !el.querySelector('p,div,table,ul,ol,h1,h2,h3')) { const imgs = el.querySelectorAll('img'); for (const im of imgs) { const b = await imgBlock(im); if (b) out.push(b) } const runs = trim(inl(el)); if (runs.length) out.push({ t: 'p', runs, align: el.style?.textAlign }) }
      else if (tg === 'ul' || tg === 'ol') { let i = +(el.getAttribute('start') || 1); for (const li of el.children) { const sub = [...li.children].filter((c) => /^(ul|ol)$/i.test(c.tagName)); const clone = li.cloneNode(true); clone.querySelectorAll('ul,ol').forEach((x) => x.remove()); out.push({ t: 'li', lvl, bullet: tg === 'ol' ? `${i++}.` : lvl % 2 ? '–' : '•', runs: trim(inl(clone)) }); for (const s of sub) await walk({ children: [s] }, lvl + 1) } }
      else if (tg === 'blockquote') out.push({ t: 'quote', runs: trim(inl(el)) })
      else if (tg === 'pre') out.push({ t: 'pre', text: el.textContent })
      else if (tg === 'hr') out.push({ t: 'hr' })
      else if (tg === 'img') { const b = await imgBlock(el); if (b) out.push(b) }
      else if (tg === 'table') { const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => trim(inl(td)))); if (rows.length) out.push({ t: 'table', head: !!el.querySelector('th'), rows }) }
      else if (['section', 'article', 'main', 'div', 'body', 'header', 'footer', 'figure', 'center'].includes(tg)) await walk(el, lvl)
      else { const runs = trim(inl(el)); if (runs.length) out.push({ t: 'p', runs }) }
      void ordered
    }
  }
  await walk(root)
  return out
}
