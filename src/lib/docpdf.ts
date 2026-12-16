// Geschäftsdokument (Rechnung, Angebot …) als echtes PDF mit pdf-lib.
// model: { title, accent, logo (dataURL), from:[lines], to:[lines], toLabel, ship:[lines], shipLabel,
//          meta:[[l,v]], intro, cols:[{l, w, a}], rows:[[...]], totals:[[l, v, bold]], notes, footer:[lines] }
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib'

const hex2rgb = (h) => { const n = parseInt((h || '#b93d0b').slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }
// WinAnsi kann nicht alles – Sonderzeichen ersetzen
const SAFE = { '−': '-', '‑': '-', ' ': ' ', ' ': ' ', ' ': ' ', '→': '->', '✓': 'x', '…': '...', '–': '-', '—': '-' }
const clean = (s) => String(s ?? '').replace(/[−‑   →✓…–—]/g, (c) => SAFE[c]).replace(/[^\x20-\x7e\xa0-\xff€„“”‚‘’•–—\n]/g, '?')

export async function buildPdf(m) {
  const doc = await PDFDocument.create()
  doc.setTitle(`${m.title} ${m.number || ''}`.trim()); doc.setCreator('Yomi'); doc.setProducer('Yomi')
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold)
  const W = 595.28, H = 841.89, M = 50
  const acc = hex2rgb(m.accent), ink = rgb(0.12, 0.11, 0.1), mute = rgb(0.45, 0.43, 0.4), line = rgb(0.86, 0.84, 0.8)
  let page = doc.addPage([W, H]), y = H - M
  const text = (s, x, yy, { f = F, size = 9.5, color = ink, align = 'left', w }: Record<string, any> = {}) => {
    s = clean(s)
    const tw = f.widthOfTextAtSize(s, size)
    const xx = align === 'right' ? x + (w ?? 0) - tw : align === 'center' ? x + ((w ?? 0) - tw) / 2 : x
    page.drawText(s, { x: xx, y: yy, size, font: f, color })
  }
  const wrap = (s, f, size, maxW) => {
    const out = []
    for (const para of clean(s).split('\n')) {
      let cur = ''
      for (const word of para.split(/\s+/)) {
        const t = cur ? cur + ' ' + word : word
        if (f.widthOfTextAtSize(t, size) > maxW && cur) { out.push(cur); cur = word } else cur = t
      }
      out.push(cur)
    }
    return out
  }
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; return page }
  const ensure = (h) => { if (y - h < M + 40) { newPage(); if (m.cols) header() } }

  // Kopf: Logo / Absender rechts, Titel links
  let logoH = 0
  if (m.logo) {
    try {
      const bytes = Uint8Array.from(atob(m.logo.split(',')[1]), (c) => c.charCodeAt(0))
      const img = /image\/png/.test(m.logo) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
      const s = Math.min(150 / img.width, 54 / img.height)
      page.drawImage(img, { x: W - M - img.width * s, y: y - img.height * s, width: img.width * s, height: img.height * s })
      logoH = img.height * s + 10
    } catch { /* Logo ignorieren */ }
  }
  text(m.title, M, y - 22, { f: B, size: 24, color: acc })
  if (m.number) text(m.number, M, y - 40, { size: 10.5, color: mute })
  let fy = y - logoH
  for (const [i, l] of (m.from || []).entries()) { text(l, W - M - 200, fy - 10 - i * 12, { f: i ? F : B, size: i ? 8.5 : 9.5, color: i ? mute : ink, align: 'right', w: 200 }) }
  y = Math.min(y - 60, fy - 14 - (m.from?.length || 0) * 12) - 16

  // Empfänger + Meta
  const blockTop = y
  if (m.to?.length) {
    text(m.toLabel || 'An', M, y, { size: 7.5, color: mute })
    m.to.forEach((l, i) => text(l, M, y - 14 - i * 12.5, { f: i ? F : B, size: i ? 9.5 : 10.5 }))
  }
  if (m.ship?.length) {
    text(m.shipLabel || 'Lieferadresse', M + 180, y, { size: 7.5, color: mute })
    m.ship.forEach((l, i) => text(l, M + 180, y - 14 - i * 12.5, { f: i ? F : B, size: i ? 9.5 : 10.5 }))
  }
  ;(m.meta || []).forEach(([l, v], i) => {
    text(l, W - M - 200, y - i * 14, { size: 8.5, color: mute })
    text(v, W - M - 200, y - i * 14, { f: B, size: 9, align: 'right', w: 200 })
  })
  y = blockTop - Math.max(14 + Math.max(m.to?.length || 0, m.ship?.length || 0) * 12.5, (m.meta?.length || 0) * 14) - 24

  if (m.intro) { for (const l of wrap(m.intro, F, 9.5, W - 2 * M)) { ensure(14); text(l, M, y); y -= 13 } y -= 8 }

  // Tabelle
  const tw = W - 2 * M
  const totalW = m.cols.reduce((a, c) => a + (c.w || 1), 0)
  const xs = []; let acc2 = M
  for (const c of m.cols) { xs.push(acc2); acc2 += ((c.w || 1) / totalW) * tw }
  const cw = (i) => ((m.cols[i].w || 1) / totalW) * tw
  function header() {
    page.drawRectangle({ x: M, y: y - 6, width: tw, height: 20, color: rgb(0.96, 0.94, 0.9) })
    m.cols.forEach((c, i) => text(c.l, xs[i] + 6, y, { f: B, size: 8, color: mute, align: c.a === 'r' ? 'right' : 'left', w: cw(i) - 12 }))
    y -= 22
  }
  header()
  for (const r of m.rows) {
    const cells = r.map((v, i) => wrap(v, F, 9.5, cw(i) - 12))
    const h = Math.max(...cells.map((c) => c.length)) * 12.5 + 8
    ensure(h)
    cells.forEach((ls, i) => ls.forEach((l, j) => text(l, xs[i] + 6, y - j * 12.5, { align: m.cols[i].a === 'r' ? 'right' : 'left', w: cw(i) - 12 })))
    y -= h
    page.drawLine({ start: { x: M, y: y + 10 }, end: { x: W - M, y: y + 10 }, thickness: 0.5, color: line })
  }
  y -= 6

  // Summen
  for (const [l, v, bold] of m.totals || []) {
    ensure(18)
    if (bold) { page.drawRectangle({ x: W - M - 230, y: y - 7, width: 230, height: 22, color: acc }); text(l, W - M - 222, y, { f: B, size: 10.5, color: rgb(1, 1, 1) }); text(v, W - M - 230, y, { f: B, size: 10.5, color: rgb(1, 1, 1), align: 'right', w: 222 }); y -= 26 }
    else { text(l, W - M - 222, y, { size: 9.5, color: mute }); text(v, W - M - 230, y, { size: 9.5, align: 'right', w: 222 }); y -= 16 }
  }
  y -= 14
  if (m.notes) { ensure(30); for (const l of wrap(m.notes, F, 9, W - 2 * M)) { ensure(13); text(l, M, y, { size: 9 }); y -= 12.5 } }
  if (m.sign) { ensure(70); y -= 40; page.drawLine({ start: { x: M, y }, end: { x: M + 190, y }, thickness: 0.6, color: mute }); text(m.sign, M, y - 12, { size: 8, color: mute }) }

  // Fußzeile auf jeder Seite
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    page = p
    const f = m.footer || []
    const colW = (W - 2 * M) / Math.max(1, f.length)
    p.drawLine({ start: { x: M, y: 62 }, end: { x: W - M, y: 62 }, thickness: 0.5, color: line })
    f.forEach((block, j) => clean(block).split('\n').slice(0, 4).forEach((l, k) => text(l, M + j * colW, 50 - k * 9.5, { size: 7, color: mute })))
    if (pages.length > 1) text(`Seite ${i + 1} von ${pages.length}`, W - M - 100, 22, { size: 7, color: mute, align: 'right', w: 100 })
  })
  return doc.save()
}
