import { useEffect, useMemo, useState } from 'react'
import { RotateCw, RotateCcw, Trash2, Copy, ArrowDownUp, X, ArrowUp, ArrowDown, Save } from 'lucide-react'
import DOMPurify from 'dompurify'
import { Drop, Form, useForm, Err, useRun, RunBtn, download, fmtBytes, fmtN, baseName, KV, Table, cx, canvasBlob, loadImage, toast } from '../lib/ui.tsx'
import { Chart } from '../lib/Chart.tsx'
import { openJs, openLib, savePdf, renderPage, parseRanges, fmtRanges, PDFDocument, degrees, PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFStream, PDFNumber, paperName, mm, pdfVersion, docInfo, objects, NeedPassword } from '../lib/pdf.ts'
import { usePdfFile, PdfDrop, PdfHead, Thumb, ResultPdf, PdfTool, outName } from './pdfui.tsx'

/* ── Seiten organisieren ── */
const MODES = {
  organizer: { tip: 'Seiten ziehen zum Sortieren, anklicken zum Auswählen. Danach drehen, duplizieren oder löschen.', all: 1 },
  reorder: { tip: 'Seiten in die gewünschte Reihenfolge ziehen.', drag: 1 },
  rotate: { tip: 'Seiten anklicken und drehen – ohne Auswahl werden alle gedreht.', rotate: 1 },
  'delete-pages': { tip: 'Seiten anklicken, die entfernt werden sollen.', mark: 'del' },
  extract: { tip: 'Seiten anklicken, die in die neue PDF sollen.', mark: 'keep' },
  duplicate: { tip: 'Seiten anklicken und duplizieren – die Kopie erscheint direkt dahinter.', dup: 1 },
  reverse: { tip: 'Die Reihenfolge aller Seiten umdrehen.', rev: 1 },
}
function PageOrg({ def }: any) {
  const M = MODES[def.mode]
  const p = usePdfFile()
  const [pages, setPages] = useState([])
  const [sel, setSel] = useState(new Set())
  const [range, setRange] = useState('')
  const [drag, setDrag] = useState<any>(null)
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  useEffect(() => { if (p.n) { setPages(Array.from({ length: p.n }, (_, i) => ({ src: i, rot: 0, id: i + '-' + Math.random() }))); setSel(new Set()); setRes(null) } }, [p.key]) // eslint-disable-line
  if (!p.ready) return <PdfDrop p={p} />
  const ids = sel.size ? sel : null
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const rotate = (d) => setPages((a) => a.map((x) => (!ids || ids.has(x.id) ? { ...x, rot: (x.rot + d + 360) % 360 } : x)))
  const del = () => { setPages((a) => a.filter((x) => !sel.has(x.id))); setSel(new Set()) }
  const dup = () => setPages((a) => a.flatMap((x) => (sel.has(x.id) ? [x, { ...x, id: x.src + '-' + Math.random() }] : [x])))
  const selRange = () => { try { const idx = new Set(parseRanges(range, pages.length)); setSel(new Set(pages.filter((_, i) => idx.has(i)).map((x) => x.id))) } catch (e) { toast(e.message) } }
  const onDrop = (i) => { if (drag == null || drag === i) return; setPages((a) => { const b = [...a]; const [m] = b.splice(drag, 1); b.splice(i, 0, m); return b }); setDrag(null) }
  const mark = M.mark
  const final = mark === 'del' ? pages.filter((x) => !sel.has(x.id)) : mark === 'keep' ? pages.filter((x) => sel.has(x.id)) : pages
  const save = () => run(async () => {
    if (!final.length) throw new Error(mark === 'keep' ? 'Bitte mindestens eine Seite auswählen.' : 'Es muss mindestens eine Seite übrig bleiben.')
    const src = await openLib(p.bytes, p.password), out = await PDFDocument.create()
    const copied = await out.copyPages(src, final.map((x) => x.src))
    copied.forEach((pg, k) => { if (final[k].rot) pg.setRotation(degrees((pg.getRotation().angle + final[k].rot) % 360)); out.addPage(pg) })
    out.setTitle(src.getTitle() || baseName(p.file.name)); out.setProducer('Yomi')
    setRes({ blob: await savePdf(out), name: outName(p, { organizer: 'organisiert', reorder: 'sortiert', rotate: 'gedreht', 'delete-pages': 'bereinigt', extract: 'auszug', duplicate: 'dupliziert', reverse: 'umgekehrt' }[def.mode]) })
  })
  const canDrag = M.drag || M.all
  return (
    <>
      <PdfHead p={p} />
      <div className="box">
        <p className="note" style={{ marginTop: 0 }}>{M.tip}</p>
        <div className="row toolbar">
          {!M.rev && <>
            <input value={range} onChange={(e) => setRange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && selRange()} aria-label="Bereich, z. B. 1-3, 8 oder gerade" placeholder="Bereich, z. B. 1-3, 8 oder gerade" style={{ maxWidth: 230 }} />
            <button className="btn sm" onClick={selRange}>Auswählen</button>
            <button className="btn sm ghost" onClick={() => setSel(new Set(pages.map((x) => x.id)))}>Alle</button>
            <button className="btn sm ghost" onClick={() => setSel(new Set(pages.filter((x) => !sel.has(x.id)).map((x) => x.id)))}>Umkehren</button>
            {sel.size > 0 && <button className="btn sm ghost" onClick={() => setSel(new Set())}>Keine</button>}
            <span className="sp" />
          </>}
          {(M.rotate || M.all) && <><button className="btn sm" onClick={() => rotate(-90)}><RotateCcw size={14} /> Links</button><button className="btn sm" onClick={() => rotate(90)}><RotateCw size={14} /> Rechts</button></>}
          {(M.dup || M.all) && <button className="btn sm" disabled={!sel.size} onClick={dup}><Copy size={14} /> Duplizieren</button>}
          {M.all && <button className="btn sm" disabled={!sel.size} onClick={del}><Trash2 size={14} /> Löschen</button>}
          {(M.rev || M.all || M.drag) && <button className="btn sm" onClick={() => setPages((a) => [...a].reverse())}><ArrowDownUp size={14} /> Reihenfolge umkehren</button>}
        </div>
        <div className="pgrid">
          {pages.map((x, i) => (
            <Thumb key={x.id} js={p.js} i={x.src} rot={x.rot} label={x.src === i ? `${i + 1}` : `${i + 1} (S. ${x.src + 1})`} sel={sel.has(x.id) && mark !== 'del'} off={(mark === 'del' && sel.has(x.id)) || (mark === 'keep' && sel.size > 0 && !sel.has(x.id))}
              onClick={() => !M.rev && toggle(x.id)} draggable={!!canDrag} onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(i)} className={cx(canDrag && 'grab', drag === i && 'dragging')}>
              {mark === 'del' && sel.has(x.id) && <span className="pbadge bad"><X size={14} /></span>}
            </Thumb>
          ))}
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <RunBtn busy={busy} onClick={save}><Save size={15} /> PDF speichern</RunBtn>
          <span className="note">{final.length} von {p.n} Seiten{mark === 'keep' && sel.size ? ` (${fmtRanges(final.map((x) => x.src))})` : ''}</span>
        </div>
      </div>
      <Err e={err} />
      {res && <ResultPdf blob={res.blob} name={res.name} />}
    </>
  )
}

/* ── Zusammenfügen ── */
function Merge() {
  const [items, setItems] = useState([])
  const [res, setRes] = useState<any>(null)
  const [o, set] = useForm([{ k: 'bm', l: 'Dateinamen als Lesezeichen-Titel übernehmen', t: 'check', v: false }, { k: 'blank', l: 'Leere Seite nach ungeraden Dokumenten (für Duplexdruck)', t: 'check' }])
  const { busy, err, run } = useRun()
  const add = (fs) => run(async () => {
    const out = []
    for (const f of fs) {
      const bytes = new Uint8Array(await f.arrayBuffer())
      if (/^image\//.test(f.type)) { out.push({ f, bytes, img: true, n: 1, range: '', id: Math.random() }); continue }
      try { const js = await openJs(bytes); out.push({ f, bytes, n: js.numPages, range: '', id: Math.random(), js }) }
      catch (e) { if (e instanceof NeedPassword) out.push({ f, bytes, needPw: true, range: '', id: Math.random() }); else throw new Error(`${f.name}: ${e.message}`) }
    }
    setItems((x) => [...x, ...out]); setRes(null)
  })
  const unlock = (it, pw) => run(async () => { const js = await openJs(it.bytes, pw); setItems((a) => a.map((x) => (x === it ? { ...x, js, n: js.numPages, pw, needPw: false } : x))) })
  const mv = (i, d) => setItems((x) => { const a = [...x]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a })
  const go = () => run(async () => {
    if (items.some((x) => x.needPw)) throw new Error('Bitte erst alle geschützten PDFs entsperren.')
    const out = await PDFDocument.create()
    for (const it of items) {
      if (it.img) {
        const im = /png/.test(it.f.type) ? await out.embedPng(it.bytes) : /jpe?g/.test(it.f.type) ? await out.embedJpg(it.bytes) : await (async () => { const c = document.createElement('canvas'), img = await loadImage(URL.createObjectURL(it.f)); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return out.embedPng(new Uint8Array(await (await canvasBlob(c)).arrayBuffer())) })()
        const pg = out.addPage([im.width * 0.75, im.height * 0.75]); pg.drawImage(im, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() }); continue
      }
      const src = await openLib(it.bytes, it.pw)
      const idx = parseRanges(it.range, src.getPageCount())
      const pgs = await out.copyPages(src, idx); pgs.forEach((pg) => out.addPage(pg))
      if (o.blank && idx.length % 2) { const last = pgs[pgs.length - 1]; out.addPage([last.getWidth(), last.getHeight()]) }
    }
    out.setTitle(o.bm ? items.map((x) => baseName(x.f.name)).join(' + ') : 'Zusammengeführt'); out.setProducer('Yomi')
    setRes(await savePdf(out))
  })
  const total = items.reduce((s, x) => { try { return s + (x.range ? parseRanges(x.range, x.n).length : x.n || 0) } catch { return s } }, 0)
  return (
    <>
      <Drop multiple accept="application/pdf,.pdf,image/*" onFiles={add} small={items.length > 0} label={items.length ? 'Weitere PDFs oder Bilder hinzufügen' : 'PDFs ablegen (auch Bilder möglich)'} />
      {items.length > 0 && <div className="box" style={{ marginTop: 12 }}>
        <div className="merge-list">{items.map((x, i) => <div key={x.id} className="merge-row">
          <MiniThumb it={x} />
          <div className="grow"><b>{x.f.name}</b><span className="note">{x.img ? 'Bild → 1 Seite' : x.needPw ? 'geschützt' : `${x.n} Seiten`} · {fmtBytes(x.f.size)}</span>
            {x.needPw ? <PwInline onOk={(pw) => unlock(x, pw)} /> : !x.img && <input className="sm-in" value={x.range} onChange={(e) => setItems((a) => a.map((y) => (y === x ? { ...y, range: e.target.value } : y)))} placeholder="Alle Seiten (oder z. B. 1-3, 7)" />}
          </div>
          <div className="row"><button className="btn sm ghost" disabled={!i} onClick={() => mv(i, -1)} aria-label="Nach oben"><ArrowUp size={14} /></button><button className="btn sm ghost" disabled={i === items.length - 1} onClick={() => mv(i, 1)} aria-label="Nach unten"><ArrowDown size={14} /></button><button className="btn sm ghost" onClick={() => setItems((a) => a.filter((y) => y !== x))} aria-label="Entfernen"><X size={14} /></button></div>
        </div>)}</div>
        <Form spec={[{ k: 'bm', l: 'Dateinamen als Dokumenttitel', t: 'check' }, { k: 'blank', l: 'Leere Seite nach ungeraden Dokumenten (für Duplexdruck)', t: 'check' }]} vals={o} set={set} />
        <div className="row"><RunBtn busy={busy} disabled={items.length < 1} onClick={go}>Zusammenfügen</RunBtn><span className="note">{total} Seiten insgesamt</span></div>
      </div>}
      <Err e={err} />
      {res && <ResultPdf blob={res} name="zusammengefuegt.pdf" />}
    </>
  )
}
function MiniThumb({ it }: any) {
  const url = useMemo(() => (it.img ? URL.createObjectURL(it.f) : null), [it])
  if (it.img) return <img className="mini-th" src={url} alt="" />
  if (!it.js) return <div className="mini-th" />
  return <Thumb js={it.js} i={0} width={60} label="" className="mini" />
}
function PwInline({ onOk }: any) { const [pw, setPw] = useState(''); return <div className="row" style={{ marginTop: 4 }}><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Passwort" placeholder="Passwort" className="sm-in" /><button className="btn sm" onClick={() => onOk(pw)}>Entsperren</button></div> }

/* ── Zwei PDFs verschachteln ── */
const interleave = {
  files: 2, labels: ['Vorderseiten-PDF ablegen', 'Rückseiten-PDF ablegen'], button: 'Verschachteln',
  f: [{ k: 'rev', l: 'Rückseiten liegen in umgekehrter Reihenfolge (typisch beim Wenden des Stapels)', t: 'check', v: true, w: 1 }],
  run: async ({ bytes, password, p2, o, file }) => {
    const a = await openLib(bytes, password), b = await openLib(p2.bytes, p2.password), out = await PDFDocument.create()
    const na = a.getPageCount(), nb = b.getPageCount()
    const A2 = await out.copyPages(a, [...Array(na).keys()]), B2 = await out.copyPages(b, [...Array(nb).keys()])
    if (o.rev) B2.reverse()
    for (let i = 0; i < Math.max(na, nb); i++) { if (A2[i]) out.addPage(A2[i]); if (B2[i]) out.addPage(B2[i]) }
    return { blob: await savePdf(out), name: `${baseName(file.name)}-duplex.pdf`, note: na !== nb ? `Achtung: ${na} Vorderseiten, aber ${nb} Rückseiten.` : `${na + nb} Seiten im Wechsel.` }
  },
}

/* ── Teilen / Bereiche ── */
const split = {
  f: [{ k: 'mode', l: 'Teilen', t: 'radio', v: 'ranges', o: [['ranges', 'Nach Bereichen'], ['each', 'Jede Seite einzeln'], ['n', 'Alle N Seiten'], ['half', 'In zwei Hälften']] }, { k: 'ranges', l: 'Bereiche (mit ; trennen)', v: '1-3; 4-', w: 1, if: (o) => o.mode === 'ranges', hint: 'Jeder Bereich wird eine eigene Datei, z. B. 1-2; 3-5; 6-' }, { k: 'n', l: 'Seiten pro Datei', t: 'number', v: 2, min: 1, if: (o) => o.mode === 'n' }],
  button: 'Teilen',
  run: async ({ bytes, password, o, file, setProg }) => {
    const src = await openLib(bytes, password), N = src.getPageCount(), groups = []
    if (o.mode === 'each') for (let i = 0; i < N; i++) groups.push([i])
    else if (o.mode === 'n') for (let i = 0; i < N; i += Math.max(1, +o.n)) groups.push([...Array(Math.min(+o.n, N - i)).keys()].map((k) => i + k))
    else if (o.mode === 'half') { const h = Math.ceil(N / 2); groups.push([...Array(h).keys()], [...Array(N - h).keys()].map((k) => h + k)) }
    else for (const r of String(o.ranges).split(';').map((s) => s.trim()).filter(Boolean)) groups.push(parseRanges(r, N))
    if (groups.length > 1000) throw new Error('Zu viele Teile.')
    const files = []
    for (let g = 0; g < groups.length; g++) {
      setProg(g / groups.length)
      const out = await PDFDocument.create(); (await out.copyPages(src, groups[g])).forEach((pg) => out.addPage(pg))
      files.push({ name: `${baseName(file.name)}-${String(g + 1).padStart(String(groups.length).length, '0')}${groups[g].length === 1 ? `-s${groups[g][0] + 1}` : ''}.pdf`, blob: await savePdf(out), info: `S. ${fmtRanges(groups[g])}` })
    }
    return { files, name: `${baseName(file.name)}-geteilt.zip` }
  },
}
const pickPages = (fn, suffix, f, x: Record<string, any> = {}) => ({
  f, button: 'PDF erstellen', ...x,
  run: async ({ bytes, password, o, file }) => {
    const src = await openLib(bytes, password), N = src.getPageCount(), keep = fn(o, N)
    if (!keep.length) throw new Error('Keine Seiten übrig.')
    const out = await PDFDocument.create(); (await out.copyPages(src, keep)).forEach((pg) => out.addPage(pg))
    return { blob: await savePdf(out), name: `${baseName(file.name)}-${suffix}.pdf`, note: `${keep.length} von ${N} Seiten: ${fmtRanges(keep)}` }
  },
})

/* ── Leere Seiten finden (Bonus für „Seiten nach Bereich entfernen“) ── */
async function blankPages(js, thr = 0.995) {
  const out = []
  for (let i = 0; i < js.numPages; i++) { const c = await renderPage(js, i, 0.25); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let w = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 245 && d[k + 1] > 245 && d[k + 2] > 245) w++; if (w / (d.length / 4) >= thr) out.push(i) }
  return out
}
function RemoveRanges() {
  const p = usePdfFile()
  const [r, setR] = useState('')
  const [res, setRes] = useState<any>(null)
  const [blank, setBlank] = useState<any>(null)
  const { busy, err, run } = useRun()
  let rm = [], rangeErr = null
  try { rm = p.n ? parseRanges(r, p.n, { allowEmpty: true }) : [] } catch (e) { rangeErr = e }
  if (!p.ready) return <PdfDrop p={p} />
  return (
    <>
      <PdfHead p={p} />
      <div className="box">
        <div className="form"><label className="wide">Zu entfernende Seiten<input value={r} onChange={(e) => setR(e.target.value)} placeholder="z. B. 2-4, 9" /></label></div>
        <div className="row" style={{ marginBottom: 12 }}><RunBtn busy={busy} onClick={() => run(async () => { const b = await blankPages(p.js); setBlank(b); if (b.length) setR(fmtRanges(b)) })}>Leere Seiten automatisch finden</RunBtn>{blank && <span className="note">{blank.length ? `${blank.length} leere Seite(n) gefunden: ${fmtRanges(blank)}` : 'Keine leeren Seiten gefunden.'}</span>}</div>
        <div className="pgrid small">{Array.from({ length: p.n }, (_, i) => <Thumb key={i} js={p.js} i={i} width={100} off={rm.includes(i)} onClick={() => setR(fmtRanges(rm.includes(i) ? rm.filter((x) => x !== i) : [...rm, i]))}>{rm.includes(i) && <span className="pbadge bad"><X size={12} /></span>}</Thumb>)}</div>
        <Err e={rangeErr} />
        <div className="row" style={{ marginTop: 12 }}><RunBtn busy={busy} disabled={!rm.length || !!rangeErr} onClick={() => run(async () => { const src = await openLib(p.bytes, p.password), keep = [...Array(p.n).keys()].filter((i) => !rm.includes(i)); if (!keep.length) throw new Error('Es muss mindestens eine Seite übrig bleiben.'); const out = await PDFDocument.create(); (await out.copyPages(src, keep)).forEach((pg) => out.addPage(pg)); setRes(await savePdf(out)) })}><Trash2 size={15} /> {rm.length} Seite(n) entfernen</RunBtn></div>
      </div>
      <Err e={err} />
      {res && <ResultPdf blob={res} name={outName(p, 'bereinigt')} />}
    </>
  )
}

/* ── PDF zu Bildern ── */
export const toImages = (mime, ext) => ({
  f: [{ k: 'pages', l: 'Seiten', v: '', ph: 'Alle (oder z. B. 1-3, 5)' }, { k: 'dpi', l: 'Auflösung', t: 'select', v: '150', o: [['72', '72 dpi (Bildschirm)'], ['150', '150 dpi (Standard)'], ['200', '200 dpi'], ['300', '300 dpi (Druck)'], ['600', '600 dpi']] }, ...(ext !== 'png' ? [{ k: 'q', l: 'Qualität', t: 'range', v: 85, min: 30, max: 100, unit: ' %' }] : []), ...(ext === 'png' ? [{ k: 'tr', l: 'Transparenter Hintergrund', t: 'check' }] : [])],
  button: 'Seiten umwandeln',
  hint: () => (ext === 'webp' && !document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp') ? 'Dieser Browser kann kein WebP erzeugen – die Bilder werden als PNG gespeichert.' : null),
  run: async ({ js, o, file, setProg }) => {
    const idx = parseRanges(o.pages, js.numPages), files = []
    if (idx.length > 300) throw new Error('Bitte höchstens 300 Seiten auf einmal.')
    for (let k = 0; k < idx.length; k++) {
      setProg(k / idx.length)
      const c = await renderPage(js, idx[k], +o.dpi / 72, { bg: o.tr ? null : '#fff' })
      if (c.width * c.height > 16e7) throw new Error('Seite zu groß für diese Auflösung – bitte niedrigere dpi wählen.')
      const blob = await canvasBlob(c, mime, (o.q ?? 92) / 100)
      files.push({ name: `${baseName(file.name)}-s${String(idx[k] + 1).padStart(String(js.numPages).length, '0')}.${blob.type === mime ? ext : 'png'}`, blob, info: `${c.width}×${c.height}` })
    }
    return { files, name: `${baseName(file.name)}-${ext}.zip` }
  },
})

/* ── Text ── */
async function pageText(js, i) {
  const pg = await js.getPage(i + 1), tc = await pg.getTextContent()
  const lines = []; let cur = null
  for (const it of tc.items) {
    if (!('str' in it)) continue
    const y = Math.round(it.transform[5]), x = it.transform[4], size = Math.hypot(it.transform[2], it.transform[3])
    if (!cur || Math.abs(cur.y - y) > Math.max(2, size * 0.4)) { cur = { y, parts: [], size, x }; lines.push(cur) }
    const last = cur.parts[cur.parts.length - 1]
    if (last && x - last.end > size * 0.15 && !last.s.endsWith(' ') && !it.str.startsWith(' ')) cur.parts.push({ s: ' ', end: x })
    cur.parts.push({ s: it.str, end: x + it.width }); cur.size = Math.max(cur.size, size)
    if (it.hasEOL) cur = null
  }
  return lines.map((l) => ({ text: l.parts.map((p) => p.s).join('').replace(/\s+$/, ''), y: l.y, size: l.size, x: l.x })).filter((l) => l.text.trim() || true)
}
export async function allText(js, sep = true, onProg) {
  const out = []
  for (let i = 0; i < js.numPages; i++) { onProg?.(i / js.numPages); const ls = await pageText(js, i); out.push({ page: i + 1, lines: ls, text: ls.map((l) => l.text).join('\n') }) }
  return { pages: out, text: out.map((p) => (sep ? `──── Seite ${p.page} ────\n` : '') + p.text).join('\n\n') }
}
const toText = {
  f: [{ k: 'sep', l: 'Seitentrenner einfügen', t: 'check', v: true }, { k: 'join', l: 'Zeilenumbrüche innerhalb von Absätzen entfernen', t: 'check' }], auto: 1,
  run: async ({ js, o, file, setProg }) => {
    const r = await allText(js, o.sep, setProg)
    let text = r.text
    if (o.join) text = text.replace(/([^\n])\n(?=[^\n─])/g, (m, a) => (a === '-' ? '' : a + ' '))
    const words = (text.match(/[\p{L}\p{N}]+/gu) || []).length
    if (!words) return { kv: [['Kein Text gefunden', 'Die PDF enthält vermutlich nur gescannte Bilder (ohne Texterkennung).', 1]] }
    return { kv: [['Wörter', words.toLocaleString('de-DE')], ['Zeichen', text.length.toLocaleString('de-DE')]], text, textName: baseName(file.name) + '.txt' }
  },
}
const wordCounter = {
  f: [{ k: 'wpm', l: 'Lesetempo (Wörter/Minute)', t: 'number', v: 230 }], auto: 1,
  run: async ({ js, o, setProg }) => {
    const r = await allText(js, false, setProg)
    const rows = r.pages.map((p) => { const w = (p.text.match(/[\p{L}\p{N}]+/gu) || []).length; return [p.page, w, p.text.replace(/\s/g, '').length, p.text.length] })
    const W = rows.reduce((s, x) => s + x[1], 0), C = rows.reduce((s, x) => s + x[3], 0), CN = rows.reduce((s, x) => s + x[2], 0)
    const sent = (r.text.match(/[.!?]+(\s|$)/g) || []).length
    return { kv: [['Wörter', W.toLocaleString('de-DE'), 1], ['Zeichen', C.toLocaleString('de-DE')], ['Ohne Leerzeichen', CN.toLocaleString('de-DE')], ['Sätze (ca.)', sent.toLocaleString('de-DE')], ['Lesezeit', `${Math.max(1, Math.round(W / (+o.wpm || 230)))} Min.`], ['Sprechzeit', `${Math.max(1, Math.round(W / 130))} Min.`], ['Ø Wörter pro Seite', fmtN(W / js.numPages, 0)]], node: js.numPages > 1 && js.numPages <= 200 ? <Chart kind="bar" points={rows.map((x) => ({ label: String(x[0]), value: x[1] }))} xLabel="Seite" yLabel="Wörter" title="woerter-pro-seite" /> : null, table: { head: ['Seite', 'Wörter', 'Zeichen (ohne Leerz.)', 'Zeichen'], rows: rows.map((x) => x.map((v) => v.toLocaleString('de-DE'))) } }
  },
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const toHtml = {
  f: [{ k: 'pb', l: 'Seitenumbrüche als <hr> markieren', t: 'check', v: true }], auto: 1,
  run: async ({ js, o, file, setProg }) => {
    const r = await allText(js, false, setProg)
    const sizes = r.pages.flatMap((p) => p.lines.map((l) => Math.round(l.size))).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)] || 11
    const parts = []
    r.pages.forEach((p, pi) => {
      let para = [], prevY = null
      const flush = () => { if (para.length) { parts.push(`<p>${esc(para.join(' ').replace(/- (?=\p{Ll})/gu, ''))}</p>`); para = [] } }
      for (const l of p.lines) {
        const t = l.text.trim(); if (!t) { flush(); prevY = null; continue }
        const gap = prevY != null ? prevY - l.y : 0; prevY = l.y
        const ratio = l.size / body
        if (ratio > 1.15 && t.length < 160) { flush(); parts.push(`<h${ratio > 1.8 ? 1 : ratio > 1.4 ? 2 : 3}>${esc(t)}</h${ratio > 1.8 ? 1 : ratio > 1.4 ? 2 : 3}>`); continue }
        if (/^([•●▪◦\-–*]|\d+[.)])\s+/.test(t)) { flush(); parts.push(`<li>${esc(t.replace(/^([•●▪◦\-–*]|\d+[.)])\s+/, ''))}</li>`); continue }
        if (gap > l.size * 1.8) flush()
        para.push(t)
      }
      flush(); if (o.pb && pi < r.pages.length - 1) parts.push('<hr>')
    })
    const bodyHtml = parts.join('\n').replace(/(<li>[\s\S]*?<\/li>\n?)+/g, (m) => `<ul>\n${m}</ul>\n`)
    const html = `<!DOCTYPE html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n<title>${esc(baseName(file.name))}</title>\n<style>body{max-width:760px;margin:40px auto;padding:0 20px;font:17px/1.6 system-ui,sans-serif;color:#222}h1,h2,h3{line-height:1.25}hr{border:0;border-top:1px dashed #ccc;margin:2em 0}</style>\n</head>\n<body>\n${bodyHtml}\n</body>\n</html>\n`
    return { node: <div className="box md" style={{ maxHeight: 420, overflow: 'auto' }} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(bodyHtml) }} />, text: html, textName: baseName(file.name) + '.html' }
  },
}

/* ── Analyse ── */
function walkRes(doc, dict, seen = new Set(), depth = 0) {
  const out = { fonts: [], images: [], forms: [] }
  if (!dict || depth > 6) return out
  const L = (x) => (x instanceof PDFRef ? doc.context.lookup(x) : x)
  const fd = L(dict.get(PDFName.of('Font'))), xd = L(dict.get(PDFName.of('XObject')))
  if (fd instanceof PDFDict) for (const [, v] of fd.entries()) out.fonts.push(v)
  if (xd instanceof PDFDict) for (const [, v] of xd.entries()) {
    const key = v.toString(); if (seen.has(key)) continue; seen.add(key)
    const s = L(v), st = s?.dict?.get(PDFName.of('Subtype'))?.toString()
    if (st === '/Image') out.images.push(v)
    else if (st === '/Form') { const sub = walkRes(doc, L(s.dict.get(PDFName.of('Resources'))), seen, depth + 1); out.fonts.push(...sub.fonts); out.images.push(...sub.images); out.forms.push(v) }
  }
  return out
}
function pageResources(doc, page) { let n = page.node; while (n) { const r = n.get(PDFName.of('Resources')); if (r) return n.context.lookup(r); const par = n.get(PDFName.of('Parent')); n = par ? n.context.lookup(par) : null } return null }
const nm = (x) => (x ? x.toString().replace(/^\//, '').replace(/#20/g, ' ') : '')
function csName(doc, cs) {
  const L = (x) => (x instanceof PDFRef ? doc.context.lookup(x) : x)
  cs = L(cs); if (!cs) return '–'
  if (cs instanceof PDFName) return { DeviceRGB: 'RGB', DeviceCMYK: 'CMYK', DeviceGray: 'Graustufen' }[nm(cs)] || nm(cs)
  if (cs instanceof PDFArray) {
    const t = nm(cs.get(0))
    if (t === 'ICCBased') { const n = L(cs.get(1))?.dict?.get(PDFName.of('N'))?.asNumber?.(); return `ICC (${n === 4 ? 'CMYK' : n === 1 ? 'Grau' : 'RGB'})` }
    if (t === 'Indexed') return `Indiziert (${csName(doc, cs.get(1))})`
    if (t === 'Separation') return `Sonderfarbe (${nm(cs.get(1))})`
    if (t === 'DeviceN') return 'DeviceN'
    if (t === 'CalRGB' || t === 'Lab' || t === 'CalGray') return t
    return t
  }
  return '–'
}
export function scanDoc(doc) {
  const L = (x) => (x instanceof PDFRef ? doc.context.lookup(x) : x)
  const fonts = new Map(), images = new Map(), annots = []
  doc.getPages().forEach((pg, pi) => {
    const r = walkRes(doc, pageResources(doc, pg))
    for (const f of r.fonts) {
      const k = f.toString(), d = L(f); if (!(d instanceof PDFDict)) continue
      if (!fonts.has(k)) {
        const sub = nm(d.get(PDFName.of('Subtype'))), base = nm(d.get(PDFName.of('BaseFont')))
        let desc = L(d.get(PDFName.of('FontDescriptor')))
        if (sub === 'Type0') { const df = L(L(d.get(PDFName.of('DescendantFonts')))?.get?.(0)); desc = L(df?.get(PDFName.of('FontDescriptor'))) }
        const emb = sub === 'Type3' || !!(desc && (desc.get(PDFName.of('FontFile')) || desc.get(PDFName.of('FontFile2')) || desc.get(PDFName.of('FontFile3'))))
        const enc = d.get(PDFName.of('Encoding')), encS = enc instanceof PDFName ? nm(enc) : enc ? 'eigene' : '–'
        fonts.set(k, { name: base.replace(/^[A-Z]{6}\+/, '') || '(ohne Namen)', subset: /^[A-Z]{6}\+/.test(base), type: sub, emb, enc: encS, pages: new Set() })
      }
      fonts.get(k).pages.add(pi + 1)
    }
    for (const im of r.images) {
      const k = im.toString(), s = L(im); if (!s?.dict) continue
      if (!images.has(k)) { const g = (n) => s.dict.get(PDFName.of(n)); const f = g('Filter'); images.set(k, { w: g('Width')?.asNumber?.(), h: g('Height')?.asNumber?.(), cs: g('ImageMask')?.toString() === 'true' ? 'Maske' : csName(doc, g('ColorSpace')), bpc: g('BitsPerComponent')?.asNumber?.() ?? '–', filter: f instanceof PDFArray ? f.asArray().map(nm).join(', ') : nm(f) || 'keiner', size: s.contents?.length ?? 0, smask: !!g('SMask'), pages: new Set() }) }
      images.get(k).pages.add(pi + 1)
    }
    const an = L(pg.node.get(PDFName.of('Annots')))
    if (an instanceof PDFArray) for (const a of an.asArray()) { const d = L(a); if (d instanceof PDFDict) annots.push({ page: pi + 1, type: nm(d.get(PDFName.of('Subtype'))) }) }
  })
  return { fonts: [...fonts.values()], images: [...images.values()], annots }
}
const ANN = { Link: 'Link', Widget: 'Formularfeld', Text: 'Notiz', Highlight: 'Markierung', Underline: 'Unterstreichung', StrikeOut: 'Durchstreichung', Ink: 'Freihand', FreeText: 'Textfeld', Square: 'Rechteck', Circle: 'Kreis', Line: 'Linie', Stamp: 'Stempel', FileAttachment: 'Dateianhang', Popup: 'Popup', Redact: 'Schwärzung', Polygon: 'Polygon', PolyLine: 'Linienzug', Caret: 'Einfügemarke', Squiggly: 'Wellenlinie', Sound: 'Ton', Movie: 'Film', Screen: 'Medien', '3D': '3D' }
const pgSet = (s) => fmtRanges([...s].map((x) => x - 1))
const fmtDate = (d) => (d instanceof Date && !isNaN(d) ? d.toLocaleString('de-DE') : '–')

async function libOrInfo(ctx) { return openLib(ctx.bytes, ctx.password) }
const inspectors = {
  version: async (ctx) => {
    const doc = await libOrInfo(ctx), s = new TextDecoder('latin1').decode(ctx.bytes.subarray(0, 2048)), cat = doc.catalog
    const meta = await ctx.js.getMetadata()
    const tail = new TextDecoder('latin1').decode(ctx.bytes.subarray(Math.max(0, ctx.bytes.length - 2048)))
    const enc = /\/Encrypt\s/.test(tail) || /\/Encrypt\s/.test(s) || !!ctx.password
    const xmp = meta.metadata?.getAll?.() || {}
    const pdfa = Object.entries(xmp).find(([k]) => /pdfaid:part/i.test(k))
    const catVer = nm(cat.get(PDFName.of('Version')))
    return { kv: [['PDF-Version', `PDF ${pdfVersion(ctx.bytes)}${catVer ? ` (Katalog: ${catVer})` : ''}`, 1], ['Verschlüsselt', enc ? (ctx.password ? 'ja (Passwort zum Öffnen)' : 'ja (nur Rechte-Einschränkung)') : 'nein'], ['Getaggt (barrierefrei)', cat.get(PDFName.of('MarkInfo')) || cat.get(PDFName.of('StructTreeRoot')) ? 'ja' : 'nein'], ['Schnelle Webansicht (linearisiert)', /\/Linearized/.test(s) ? 'ja' : 'nein'], ['PDF/A', pdfa ? `PDF/A-${pdfa[1]}${Object.entries(xmp).find(([k]) => /pdfaid:conformance/i.test(k))?.[1] || ''}` : 'nein'], ['Formular', cat.get(PDFName.of('AcroForm')) ? 'ja (AcroForm)' : 'nein'], ['XFA-Formular', meta.info?.IsXFAPresent ? 'ja' : 'nein'], ['JavaScript', /\/JavaScript|\/JS\s/.test(new TextDecoder('latin1').decode(ctx.bytes)) ? 'enthalten' : 'nein'], ['Seiten', ctx.n], ['Erstellt mit', meta.info?.Producer || '–']] }
  },
  structure: async (ctx) => {
    const doc = await libOrInfo(ctx), sc = scanDoc(doc), att = (await ctx.js.getAttachments()) || {}
    const outline = await ctx.js.getOutline()
    const ann: Record<string, any> = {}; sc.annots.forEach((a) => { ann[a.type] = (ann[a.type] || 0) + 1 })
    let fields = 0; try { fields = doc.getForm().getFields().length } catch { /* */ }
    const cs: Record<string, any> = {}; sc.images.forEach((i) => { cs[i.cs] = (cs[i.cs] || 0) + 1 })
    return {
      kv: [['PDF-Version', pdfVersion(ctx.bytes), 1], ['Seiten', ctx.n], ['Schriften', sc.fonts.length], ['Bilder', sc.images.length], ['Anhänge', Object.keys(att).length], ['Lesezeichen', outline?.length ? `${outline.length} (oberste Ebene)` : 'keine'], ['Formularfelder', fields], ['Anmerkungen', sc.annots.length], ['Objekte', doc.context.largestObjectNumber]],
      tables: [
        { title: 'Farbräume der Bilder', head: ['Farbraum', 'Bilder'], rows: Object.entries(cs) },
        { title: 'Anmerkungen nach Typ', head: ['Typ', 'Anzahl'], rows: Object.entries(ann).map(([k, v]) => [ANN[k] || k, v]) },
        { title: 'Schriften', head: ['Schrift', 'Typ', 'Eingebettet'], rows: sc.fonts.slice(0, 50).map((f) => [f.name, f.type, f.emb ? 'ja' : 'nein']) },
      ].filter((t) => t.rows.length),
    }
  },
  fonts: async (ctx) => {
    const sc = scanDoc(await libOrInfo(ctx))
    if (!sc.fonts.length) return { kv: [['Schriften', 'Keine – die PDF enthält keinen Text (oder nur Bilder).', 1]] }
    const notEmb = sc.fonts.filter((f) => !f.emb)
    return { kv: [['Schriften', sc.fonts.length, 1], ['Eingebettet', sc.fonts.length - notEmb.length], ['Nicht eingebettet', notEmb.length ? `${notEmb.length} – werden beim Betrachter ersetzt` : 'keine'], ['Teilmengen (Subset)', sc.fonts.filter((f) => f.subset).length]], table: { head: ['Schrift', 'Typ', 'Eingebettet', 'Teilmenge', 'Kodierung', 'Seiten'], rows: sc.fonts.map((f) => [f.name, f.type, f.emb ? '✓' : <span key="n" className="bad">✗ nein</span>, f.subset ? 'ja' : 'nein', f.enc, pgSet(f.pages)]) } }
  },
  colors: async (ctx) => {
    const sc = scanDoc(await libOrInfo(ctx)), cs: Record<string, any> = {}; sc.images.forEach((i) => { cs[i.cs] = (cs[i.cs] || 0) + 1 })
    const ann: Record<string, any> = {}; sc.annots.forEach((a) => { ann[a.type] = ann[a.type] || new Set(); ann[a.type].add(a.page) })
    return { kv: [['Bilder', sc.images.length, 1], ...Object.entries(cs).map(([k, v]) => [k, `${v} Bild${v === 1 ? '' : 'er'}`]), ['CMYK-Inhalte', Object.keys(cs).some((k) => /CMYK/.test(k)) ? 'ja – druckfertig?' : 'keine']], tables: [{ title: 'Bilder', head: ['Größe', 'Farbraum', 'Bit', 'Kompression', 'Transparenz', 'Bytes', 'Seiten'], rows: sc.images.map((i) => [`${i.w}×${i.h}`, i.cs, i.bpc, i.filter, i.smask ? 'ja' : '–', fmtBytes(i.size), pgSet(i.pages)]) }, { title: 'Anmerkungen', head: ['Typ', 'Anzahl', 'Seiten'], rows: Object.entries(ann).map(([k, v]) => [ANN[k] || k, sc.annots.filter((a) => a.type === k).length, pgSet(v)]) }].filter((t) => t.rows.length) }
  },
  dims: async (ctx) => {
    const doc = await libOrInfo(ctx), rows = [], counts: Record<string, any> = {}
    doc.getPages().forEach((pg, i) => {
      const { width: w, height: h } = pg.getSize(), r = pg.getRotation().angle % 360, vw = r % 180 ? h : w, vh = r % 180 ? w : h
      const pn = paperName(w, h) || 'eigenes Format', orient = vw > vh ? 'Quer' : vw < vh ? 'Hoch' : 'Quadrat'
      const k = `${pn} · ${orient}`; counts[k] = (counts[k] || 0) + 1
      const box = (b) => { try { const x = pg[`get${b}`](); return `${fmtN(mm(x.width), 1)}×${fmtN(mm(x.height), 1)}` } catch { return '–' } }
      rows.push([i + 1, `${fmtN(mm(vw), 1)} × ${fmtN(mm(vh), 1)} mm`, `${fmtN(vw, 1)} × ${fmtN(vh, 1)} pt`, `${fmtN(vw / 72, 2)} × ${fmtN(vh / 72, 2)} in`, pn, orient, r ? `${r}°` : '–', box('CropBox'), box('TrimBox'), box('BleedBox')])
    })
    return { kv: Object.entries(counts).map(([k, v], i) => [k, `${v} Seite${v === 1 ? '' : 'n'}`, i === 0 ? 1 : 0]), table: { head: ['Seite', 'Größe', 'Punkte', 'Zoll', 'Format', 'Ausrichtung', 'Drehung', 'CropBox (mm)', 'TrimBox', 'BleedBox'], rows } }
  },
  size: async (ctx) => {
    const doc = await libOrInfo(ctx), cat: Record<string, any> = {}, big = [], add = (k, n) => { cat[k] = (cat[k] || 0) + n }
    const contentRefs = new Set(); doc.getPages().forEach((pg) => { const c = pg.node.get(PDFName.of('Contents')); if (c instanceof PDFRef) contentRefs.add(c.toString()); else if (c instanceof PDFArray) c.asArray().forEach((x) => contentRefs.add(x.toString())) })
    const fontFiles = new Set()
    for (const [, o] of objects(doc)) if (o instanceof PDFDict && o.get(PDFName.of('Type'))?.toString() === '/FontDescriptor') ['FontFile', 'FontFile2', 'FontFile3'].forEach((k) => { const v = o.get(PDFName.of(k)); if (v) fontFiles.add(v.toString()) })
    for (const [ref, o] of objects(doc)) {
      let n = 0; try { n = o.sizeInBytes() } catch { /* */ }
      let k = 'Struktur & Sonstiges'
      if (o instanceof PDFRawStream || o instanceof PDFStream) {
        const st = o.dict.get(PDFName.of('Subtype'))?.toString(), ty = o.dict.get(PDFName.of('Type'))?.toString()
        if (st === '/Image') k = 'Bilder'; else if (fontFiles.has(ref.toString())) k = 'Schriften'; else if (contentRefs.has(ref.toString())) k = 'Seiteninhalte (Text, Vektoren)'; else if (st === '/Form') k = 'Formular-XObjects'; else if (ty === '/Metadata') k = 'Metadaten (XMP)'; else if (ty === '/EmbeddedFile') k = 'Anhänge'; else if (ty === '/ObjStm' || ty === '/XRef') k = 'Struktur & Sonstiges'; else k = 'Sonstige Datenströme'
        big.push([ref.toString().replace(' R', ''), k, n, o.dict.get(PDFName.of('Width')) ? `${o.dict.get(PDFName.of('Width'))}×${o.dict.get(PDFName.of('Height'))}` : ''])
      }
      add(k, n)
    }
    const total = Object.values(cat).reduce((a, b) => a + b, 0), pts = Object.entries(cat).sort((a, b) => b[1] - a[1])
    big.sort((a, b) => b[2] - a[2])
    const tip = pts[0]?.[0] === 'Bilder' ? 'Bilder machen den Großteil aus – „PDF komprimieren“ bringt hier am meisten.' : pts[0]?.[0] === 'Schriften' ? 'Schriften sind der größte Anteil – oft vollständig eingebettete Schriften.' : null
    return { kv: [['Dateigröße', fmtBytes(ctx.file.size), 1], ...pts.map(([k, v]) => [k, `${fmtBytes(v)} · ${fmtN((v / total) * 100, 1)} %`]), ...(tip ? [['Tipp', tip]] : [])], node: <Chart kind="pie" points={pts.map(([k, v]) => ({ label: k, value: v }))} title="pdf-groesse" />, table: { head: ['Objekt', 'Art', 'Größe', 'Pixel'], rows: big.slice(0, 20).map((x) => [x[0], x[1], fmtBytes(x[2]), x[3]]) } }
  },
}
const attachments = {
  auto: 1,
  run: async ({ js, file }) => {
    const att: Record<string, any> = (await js.getAttachments()) || {}
    const ann = []; for (let i = 1; i <= js.numPages; i++) { const a = await (await js.getPage(i)).getAnnotations(); a.filter((x) => x.subtype === 'FileAttachment' && x.file).forEach((x) => ann.push({ ...x.file, page: i })) }
    const list = [...Object.values(att).map((a) => ({ ...a })), ...ann]
    if (!list.length) return { kv: [['Anhänge', 'Diese PDF enthält keine eingebetteten Dateien.', 1]] }
    const files = list.map((a) => ({ name: a.filename || 'anhang', blob: new Blob([a.content]), info: [a.description, a.page && `S. ${a.page}`].filter(Boolean).join(' · ') }))
    return { kv: [['Anhänge', files.length, 1], ['Gesamt', fmtBytes(files.reduce((s, f) => s + f.blob.size, 0))]], files, name: `${baseName(file.name)}-anhaenge.zip` }
  },
}

/* ── Metadaten ansehen und bearbeiten ── */
function MetaEditor() {
  const p = usePdfFile()
  const [doc, setDoc] = useState<any>(null)
  const [vals, setVals] = useState<any>({})
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  useEffect(() => { if (!p.ready) return; run(async () => { const d = await openLib(p.bytes, p.password); setDoc(d); const i = docInfo(d); setVals({ title: i.Titel || '', author: i.Autor || '', subject: i.Thema || '', keywords: i.Stichwörter || '', creator: i.Ersteller || '', producer: i.Produzent || '', lang: (d.catalog.get(PDFName.of('Lang')) as any)?.decodeText?.() || '' }); setRes(null) }) }, [p.key]) // eslint-disable-line
  const [xmp, setXmp] = useState<any>(null)
  useEffect(() => { if (p.js) p.js.getMetadata().then((m) => setXmp(m.metadata?.getAll?.() || null)) }, [p.js])
  if (!p.ready) return <PdfDrop p={p} />
  const info: Record<string, any> = doc ? docInfo(doc) : {}
  const F = [['title', 'Titel'], ['author', 'Autor'], ['subject', 'Thema'], ['keywords', 'Stichwörter (kommagetrennt)'], ['creator', 'Erstellt mit (Anwendung)'], ['producer', 'PDF-Produzent'], ['lang', 'Sprache (z. B. de-DE)']]
  return (
    <>
      <PdfHead p={p} />
      <div className="split">
        <div className="box">
          <div className="form">{F.map(([k, l]) => <label key={k} className={k === 'title' || k === 'subject' ? 'wide' : ''}>{l}<input value={vals[k] ?? ''} onChange={(e) => setVals((s) => ({ ...s, [k]: e.target.value }))} /></label>)}</div>
          <RunBtn busy={busy} onClick={() => run(async () => { const d = await openLib(p.bytes, p.password); d.setTitle(vals.title, { showInWindowTitleBar: !!vals.title }); d.setAuthor(vals.author); d.setSubject(vals.subject); d.setKeywords(vals.keywords.split(',').map((s) => s.trim()).filter(Boolean)); d.setCreator(vals.creator); d.setProducer(vals.producer); if (vals.lang) d.setLanguage(vals.lang); d.setModificationDate(new Date()); setRes(await savePdf(d)) })}><Save size={15} /> Speichern</RunBtn>
        </div>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <KV items={[['Erstellt', fmtDate(info.Erstellt)], ['Geändert', fmtDate(info.Geändert)], ['PDF-Version', pdfVersion(p.bytes)], ['Seiten', p.n]]} />
          {xmp && Object.keys(xmp).length > 0 && <Table head={['XMP-Eigenschaft', 'Wert']} rows={Object.entries(xmp).slice(0, 40).map(([k, v]) => [k, String(v).slice(0, 200)])} />}
        </div>
      </div>
      <Err e={err} />
      {res && <ResultPdf blob={res} name={outName(p, 'metadaten')} />}
    </>
  )
}
const removeMeta = {
  f: [{ k: 'xmp', l: 'XMP-Metadaten entfernen', t: 'check', v: true }, { k: 'dates', l: 'Erstell- und Änderungsdatum entfernen', t: 'check', v: true }, { k: 'pieces', l: 'Anwendungsdaten (PieceInfo) entfernen', t: 'check', v: true }],
  button: 'Metadaten entfernen',
  run: async ({ bytes, password, o, file }) => {
    const d = await openLib(bytes, password), before = docInfo(d), removed = Object.entries(before).filter(([, v]) => v && String(v).trim()).map(([k, v]) => [k, v instanceof Date ? v.toLocaleString('de-DE') : String(v)])
    const tr: any = d.context.trailerInfo; if (tr.Info) { d.context.delete(tr.Info); tr.Info = undefined }
    const info = d.context.obj({}); tr.Info = d.context.register(info)
    if (o.xmp && d.catalog.get(PDFName.of('Metadata'))) { removed.push(['XMP', 'entfernt']); d.catalog.delete(PDFName.of('Metadata')) }
    if (o.pieces) { d.catalog.delete(PDFName.of('PieceInfo')); d.getPages().forEach((pg) => { pg.node.delete(PDFName.of('PieceInfo')); pg.node.delete(PDFName.of('Metadata')) }) }
    if (!o.dates) { if (before.Erstellt) d.setCreationDate(before.Erstellt); if (before.Geändert) d.setModificationDate(before.Geändert) }
    const blob = await savePdf(d, { updateFieldAppearances: false })
    return { blob, name: `${baseName(file.name)}-ohne-metadaten.pdf`, table: removed.length ? { head: ['Entfernt', 'Wert'], rows: removed } : null, note: removed.length ? null : 'Es waren keine Metadaten vorhanden.' }
  },
}

/* ── Seitenzähler (mehrere Dateien) ── */
function PageCounter() {
  const [rows, setRows] = useState([])
  const { busy, err, run } = useRun()
  const add = (fs) => run(async () => {
    const out = []
    for (const f of fs) {
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') continue
      const bytes = new Uint8Array(await f.arrayBuffer())
      try {
        const js = await openJs(bytes); const fmt: Record<string, any> = {}
        for (let i = 1; i <= js.numPages; i++) { const v = (await js.getPage(i)).getViewport({ scale: 1 }); const k = `${paperName(v.width, v.height) || `${Math.round(mm(v.width))}×${Math.round(mm(v.height))} mm`} ${v.width > v.height ? 'quer' : 'hoch'}`; fmt[k] = (fmt[k] || 0) + 1 }
        out.push({ name: f.name, n: js.numPages, fmt, size: f.size }); js.destroy()
      } catch (e) { out.push({ name: f.name, n: null, err: e instanceof NeedPassword ? 'passwortgeschützt' : 'nicht lesbar', size: f.size }) }
    }
    setRows((r) => [...r, ...out])
  })
  const total = rows.reduce((s, r) => s + (r.n || 0), 0), fmt: Record<string, any> = {}
  rows.forEach((r) => Object.entries(r.fmt || {}).forEach(([k, v]) => { fmt[k] = (fmt[k] || 0) + v }))
  return (
    <>
      <Drop multiple dir={false} accept="application/pdf,.pdf" onFiles={add} small={rows.length > 0} label={rows.length ? 'Weitere PDFs hinzufügen' : 'Eine oder mehrere PDFs ablegen'} />
      {busy && <p className="note">Zähle …</p>}
      <Err e={err} />
      {rows.length > 0 && <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
        <KV items={[['Seiten gesamt', total.toLocaleString('de-DE'), 1], ['Dateien', rows.length], ...Object.entries(fmt).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, `${v} Seiten`])]} />
        <Table head={['Datei', 'Seiten', 'Formate', 'Größe']} rows={rows.map((r) => [r.name, r.n ?? <span key="e" className="bad">{r.err}</span>, Object.entries(r.fmt || {}).map(([k, v]) => `${v}× ${k}`).join(', '), fmtBytes(r.size)])} />
        <div className="row"><button className="btn ghost" onClick={() => setRows([])}>Liste leeren</button></div>
      </div>}
    </>
  )
}

const T = (slug, name, desc, def, x: Record<string, any> = {}) => ({ slug, name, desc, C: PdfTool, ...def, ...x })
const O = (slug, name, desc, mode, x: Record<string, any> = {}) => ({ slug, name, desc, C: PageOrg, mode, ...x })
export default [
  T('pdf-split', 'PDF teilen', 'Nach Bereichen, jede Seite einzeln oder alle N Seiten.', split, { top: 1, k: 'aufteilen trennen' }),
  { slug: 'pdf-merge', name: 'PDFs zusammenfügen', desc: 'Mehrere PDFs (und Bilder) in beliebiger Reihenfolge kombinieren.', C: Merge, top: 1, k: 'verbinden kombinieren merge' },
  O('pdf-extract', 'Seiten extrahieren', 'Seiten auswählen und als neue PDF speichern.', 'extract', { k: 'herauslösen auszug' }),
  O('pdf-delete-pages', 'Seiten löschen', 'Unerwünschte Seiten entfernen.', 'delete-pages', { k: 'seiten entfernen' }),
  O('pdf-reorder', 'Seiten neu anordnen', 'Seiten per Ziehen in eine neue Reihenfolge bringen.', 'reorder', { k: 'sortieren reihenfolge' }),
  O('pdf-rotate', 'Seiten drehen', 'Einzelne oder alle Seiten drehen.', 'rotate', { k: 'drehen rotieren' }),
  O('pdf-duplicate', 'Seiten duplizieren', 'Seiten innerhalb des Dokuments kopieren.', 'duplicate', { k: 'kopieren doppeln' }),
  O('pdf-reverse', 'Reihenfolge umkehren', 'Die Seitenreihenfolge umdrehen.', 'reverse', { k: 'umkehren rückwärts' }),
  O('pdf-organizer', 'Seiten-Organizer', 'Übersicht aller Seiten: sortieren, drehen, duplizieren, löschen.', 'organizer', { k: 'organisieren seiten' }),
  T('pdf-to-text', 'PDF zu Text', 'Den Text aller Seiten extrahieren.', toText, { k: 'text extrahieren txt' }),
  { slug: 'pdf-inspector', name: 'PDF-Metadaten', desc: 'Titel, Autor und Dokumentinfos ansehen und bearbeiten.', C: MetaEditor, k: 'metadaten titel autor' },
  T('pdf-remove-metadata', 'Metadaten entfernen', 'Autor, Software und XMP-Metadaten entfernen.', removeMeta, { k: 'anonymisieren datenschutz' }),
  T('pdf-size-analyzer', 'PDF-Größenanalyse', 'Was eine PDF groß macht: Bilder, Schriften, Seiten.', { auto: 1, run: inspectors.size }, { k: 'größe analysieren' }),
  { slug: 'pdf-delete-blank', name: 'Seiten nach Bereich entfernen', desc: 'Seitenbereiche wie 2-4, 9 entfernen – leere Seiten automatisch finden.', C: RemoveRanges, k: 'leere seiten bereich' },
  T('pdf-structure', 'PDF-Struktur', 'Version, Seiten, Schriften, Anhänge, Farbräume und Anmerkungen.', { auto: 1, run: inspectors.structure }, { k: 'struktur analyse' }),
  { slug: 'pdf-page-counter', name: 'Seitenzähler', desc: 'Wie viele Seiten – plus Papierformate und Ausrichtung, auch für viele Dateien.', C: PageCounter, k: 'seiten zählen anzahl' },
  T('pdf-page-dimensions', 'Seitengröße & Ausrichtung', 'Genaue Größe, Papierformat, Drehung und Boxen jeder Seite.', { auto: 1, run: inspectors.dims }, { k: 'format a4 größe' }),
  T('pdf-version', 'PDF-Version prüfen', 'Version, Verschlüsselung, Tagging, PDF/A und schnelle Webansicht.', { auto: 1, run: inspectors.version }, { k: 'version pdfa' }),
  T('pdf-fonts', 'PDF-Schriften', 'Welche Schriften verwendet, eingebettet oder ersetzt werden.', { auto: 1, run: inspectors.fonts }, { k: 'schriften fonts eingebettet' }),
  T('pdf-attachments', 'PDF-Anhänge extrahieren', 'Eingebettete Dateien auflisten und speichern.', attachments, { k: 'anhänge dateien' }),
  T('pdf-color-space', 'PDF-Farbräume', 'Farbräume der Bilder (RGB, CMYK, Grau) und Anmerkungstypen.', { auto: 1, run: inspectors.colors }, { k: 'cmyk rgb druck' }),
  T('pdf-word-counter', 'PDF-Wörter zählen', 'Wörter, Zeichen, Lesezeit und Zählung pro Seite.', wordCounter, { k: 'wörter zählen' }),
  T('pdf-to-html', 'PDF zu HTML', 'Den Text in einfaches, semantisches HTML umwandeln.', toHtml, { k: 'html konvertieren' }),
  T('pdf-to-webp', 'PDF zu WebP', 'Seiten als WebP-Bilder speichern.', toImages('image/webp', 'webp'), { k: 'webp bilder' }),
  T('pdf-to-jpg', 'PDF zu JPG', 'Seiten als JPEG-Bilder speichern.', toImages('image/jpeg', 'jpg'), { top: 1, k: 'jpg bilder konvertieren' }),
  T('pdf-to-png', 'PDF zu PNG', 'Seiten als verlustfreie PNG-Bilder speichern.', toImages('image/png', 'png'), { k: 'png bilder' }),
  T('pdf-extract-odd-even', 'Gerade/ungerade Seiten', 'Gerade oder ungerade Seiten herauslösen (z. B. für Duplex-Scans).', pickPages((o, N) => [...Array(N).keys()].filter((i) => (o.which === 'odd' ? i % 2 === 0 : i % 2 === 1)).sort((a, b) => (o.rev ? b - a : a - b)), 'auswahl', [{ k: 'which', l: 'Seiten', t: 'radio', v: 'odd', o: [['odd', 'Ungerade (1, 3, 5 …)'], ['even', 'Gerade (2, 4, 6 …)']] }, { k: 'rev', l: 'In umgekehrter Reihenfolge', t: 'check' }]), { k: 'gerade ungerade duplex' }),
  T('pdf-interleave', 'Vorder- & Rückseiten mischen', 'Zwei PDFs verschachteln: Vorderseite 1, Rückseite 1, Vorderseite 2 …', interleave, { k: 'duplex scan verschachteln' }),
]

