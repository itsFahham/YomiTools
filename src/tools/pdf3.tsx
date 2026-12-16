// PDF-Editor, Studio, Annotieren, Unterschreiben, Schwärzen.
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { MousePointer2, Type, PenLine, Image as ImageIcon, Square, Circle, Minus, ArrowRight, Pencil, Highlighter, Underline, Strikethrough, Eraser, StickyNote, Check, X, Dot, RotateCw, Trash2, ArrowUp, ArrowDown, Copy, FilePlus, Undo2, Redo2, ZoomIn, ZoomOut, Search, SquareDashed } from 'lucide-react'
import { PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, BlendMode, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from '@cantoo/pdf-lib'
import { cx, baseName, Err, useRun, RunBtn, Tabs, Drop, readDataURL, loadImage, canvasBlob, toast, Dock } from '../lib/ui.tsx'
import { openLib, savePdf, PDFDocument, degrees, rgb, embedFonts, hexRgb, wrapText, isWinAnsi, renderPage } from '../lib/pdf.ts'
import { usePdfFile, PdfDrop, PdfHead, Thumb, ResultPdf } from './pdfui.tsx'
import { useSizes, rotSize, PageCanvas, findText } from './pdfview.tsx'

/* ── Werkzeuge ── */
const TOOLS = {
  select: ['Auswählen', MousePointer2], text: ['Text', Type], sign: ['Unterschrift', PenLine], image: ['Bild', ImageIcon],
  rect: ['Rechteck', Square], ellipse: ['Ellipse', Circle], line: ['Linie', Minus], arrow: ['Pfeil', ArrowRight], ink: ['Freihand', Pencil],
  hl: ['Markieren', Highlighter], under: ['Unterstreichen', Underline], strike: ['Durchstreichen', Strikethrough],
  white: ['Abdecken (weiß)', Eraser], black: ['Schwarzer Balken', SquareDashed], note: ['Notiz', StickyNote],
  check: ['Haken', Check], cross: ['Kreuz', X], dot: ['Punkt', Dot],
}
const DRAG = new Set(['rect', 'ellipse', 'line', 'arrow', 'hl', 'under', 'strike', 'white', 'black'])
const CLICK = new Set(['text', 'note', 'check', 'cross', 'dot'])
const SETS = {
  editor: ['select', 'text', 'sign', 'image', 'rect', 'ellipse', 'line', 'arrow', 'ink', 'hl', 'white', 'black', 'note', 'check', 'cross', 'dot'],
  annotate: ['select', 'hl', 'under', 'strike', 'ink', 'note', 'text', 'rect', 'ellipse', 'arrow', 'line', 'check', 'cross'],
  sign: ['select', 'sign', 'text', 'check', 'cross', 'dot'],
}
const DEF = { color: '#1d4ed8', size: 14, width: 2, font: 'sans', bold: false, fill: '', opacity: 1 }
const HL = { hl: '#facc15', under: '#dc2626', strike: '#dc2626' }
let uidN = 1
const uid = () => uidN++
const norm = (it) => ({ x: Math.min(it.x, it.x + it.w), y: Math.min(it.y, it.y + it.h), w: Math.abs(it.w), h: Math.abs(it.h) })
const LH = 1.25
const mctx = document.createElement('canvas').getContext('2d')
const FAM = { sans: 'Helvetica, Arial, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' }
function measure(it) {
  mctx.font = `${it.bold ? 'bold ' : ''}${it.size}px ${FAM[it.font] || FAM.sans}`
  const lines = String(it.text || ' ').split('\n')
  return { w: Math.max(8, ...lines.map((l) => mctx.measureText(l).width)), h: lines.length * it.size * LH }
}
const fit = (it) => (it.type === 'text' ? { ...it, ...measure(it) } : it)

/* Formen als SVG-Pfad (Koordinaten wie Anzeige, y nach unten) */
function shapePath(it) {
  const { x, y, w, h } = norm(it)
  if (it.type === 'check') return `M ${x + w * 0.1} ${y + h * 0.55} L ${x + w * 0.4} ${y + h * 0.85} L ${x + w * 0.92} ${y + h * 0.15}`
  if (it.type === 'cross') return `M ${x + w * 0.15} ${y + h * 0.15} L ${x + w * 0.85} ${y + h * 0.85} M ${x + w * 0.85} ${y + h * 0.15} L ${x + w * 0.15} ${y + h * 0.85}`
  if (it.type === 'ink') return it.pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ')
  if (it.type === 'arrow' || it.type === 'line') {
    const x1 = it.x, y1 = it.y, x2 = it.x + it.w, y2 = it.y + it.h
    let d = `M ${x1} ${y1} L ${x2} ${y2}`
    if (it.type === 'arrow') { const a = Math.atan2(y2 - y1, x2 - x1), L = 6 + it.width * 3; d += ` M ${x2 - L * Math.cos(a - 0.45)} ${y2 - L * Math.sin(a - 0.45)} L ${x2} ${y2} L ${x2 - L * Math.cos(a + 0.45)} ${y2 - L * Math.sin(a + 0.45)}` }
    return d
  }
  if (it.type === 'under') return `M ${x} ${y + h} L ${x + w} ${y + h}`
  if (it.type === 'strike') return `M ${x} ${y + h / 2} L ${x + w} ${y + h / 2}`
  return ''
}

/* Ein Element im SVG */
function ItemSvg({ it, sel, onDown }: any) {
  const n = norm(it), common = { onPointerDown: onDown, style: { cursor: 'move' }, 'data-item': it.id }
  let el
  if (it.type === 'text') el = <text {...common} x={it.x} y={it.y} fill={it.color} fontSize={it.size} fontWeight={it.bold ? 700 : 400} fontFamily={FAM[it.font]} opacity={it.opacity}>{String(it.text).split('\n').map((l, i) => <tspan key={i} x={it.x} y={it.y + it.size * (0.82 + i * LH)}>{l || ' '}</tspan>)}</text>
  else if (it.type === 'image' || it.type === 'sign') el = <image {...common} href={it.src} x={n.x} y={n.y} width={n.w} height={n.h} preserveAspectRatio="none" opacity={it.opacity} />
  else if (it.type === 'rect') el = <rect {...common} x={n.x} y={n.y} width={n.w} height={n.h} stroke={it.color} strokeWidth={it.width} fill={it.fill || 'transparent'} opacity={it.opacity} />
  else if (it.type === 'ellipse') el = <ellipse {...common} cx={n.x + n.w / 2} cy={n.y + n.h / 2} rx={n.w / 2} ry={n.h / 2} stroke={it.color} strokeWidth={it.width} fill={it.fill || 'transparent'} opacity={it.opacity} />
  else if (it.type === 'white' || it.type === 'black') el = <rect {...common} x={n.x} y={n.y} width={n.w} height={n.h} fill={it.type === 'white' ? '#fff' : '#000'} stroke={it.type === 'white' ? '#0001' : 'none'} />
  else if (it.type === 'hl') el = <rect {...common} x={n.x} y={n.y} width={n.w} height={n.h} fill={it.color} opacity={0.4} style={{ ...common.style, mixBlendMode: 'multiply' }} />
  else if (it.type === 'dot') el = <circle {...common} cx={n.x + n.w / 2} cy={n.y + n.h / 2} r={Math.min(n.w, n.h) / 2.6} fill={it.color} />
  else if (it.type === 'note') el = <g {...common}><rect x={n.x} y={n.y} width={n.w} height={n.h} fill="#fef08a" stroke="#ca8a04" strokeWidth={0.8} /><foreignObject x={n.x} y={n.y} width={n.w} height={n.h}><div className="pe-note" style={{ fontSize: it.size }}>{it.text}</div></foreignObject></g>
  else el = <g {...common}><path d={shapePath(it)} stroke="transparent" strokeWidth={Math.max(10, it.width + 8)} fill="none" /><path d={shapePath(it)} stroke={it.color} strokeWidth={it.width} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={it.type === 'under' || it.type === 'strike' ? 0.9 : it.opacity} /></g>
  if (!sel) return el
  const b = it.type === 'ink' ? bboxPts(it.pts) : it.type === 'line' || it.type === 'arrow' ? n : n
  return <>{el}<rect x={b.x - 3} y={b.y - 3} width={b.w + 6} height={b.h + 6} className="pe-sel" /></>
}
const bboxPts = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } }

/* ── Unterschrift-Dialog ── */
export function SignaturePad({ onDone, onCancel }: any) {
  const [mode, setMode] = useState('draw'), [typed, setTyped] = useState(''), [font, setFont] = useState('cursive'), [color, setColor] = useState('#111827')
  const cv = useRef<any>(null), drawing = useRef(false), last = useRef<any>(null), dirty = useRef(false)
  const [saved, setSaved] = useState(() => { try { return JSON.parse(localStorage.getItem('yomi:sigs') || '[]') } catch { return [] } })
  useEffect(() => { if (mode !== 'draw') return; const c = cv.current; c.width = 560 * 2; c.height = 200 * 2; const g = c.getContext('2d'); g.scale(2, 2); g.lineCap = g.lineJoin = 'round'; dirty.current = false }, [mode])
  const pos = (e) => { const r = cv.current.getBoundingClientRect(); return [(e.clientX - r.left) * (560 / r.width), (e.clientY - r.top) * (200 / r.height)] }
  const down = (e) => { drawing.current = true; last.current = pos(e); cv.current.setPointerCapture(e.pointerId) }
  const move = (e) => {
    if (!drawing.current) return
    const g = cv.current.getContext('2d'), p = pos(e), l = last.current, d = Math.hypot(p[0] - l[0], p[1] - l[1])
    g.strokeStyle = color; g.lineWidth = Math.max(1.4, 3.2 - d * 0.08); g.beginPath(); g.moveTo(...l); g.lineTo(...p); g.stroke(); last.current = p; dirty.current = true
  }
  const trim = (c) => {
    const g = c.getContext('2d'), { width: W, height: H } = c, d = g.getImageData(0, 0, W, H).data
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    if (x1 < 0) return null
    const o = document.createElement('canvas'); o.width = x1 - x0 + 9; o.height = y1 - y0 + 9; o.getContext('2d').drawImage(c, x0 - 4, y0 - 4, o.width, o.height, 0, 0, o.width, o.height); return o
  }
  const typedCanvas = () => {
    const c = document.createElement('canvas'), fs = 96, g = c.getContext('2d'), f = `${fs}px ${font}`
    g.font = f; const w = g.measureText(typed).width; c.width = w + 40; c.height = fs * 1.6
    g.font = f; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(typed, 20, c.height / 2); return trim(c)
  }
  const done = (src, keep?) => {
    const img = new Image(); img.onload = () => { if (keep) { const s = [src, ...saved.filter((x) => x !== src)].slice(0, 4); setSaved(s); try { localStorage.setItem('yomi:sigs', JSON.stringify(s)) } catch { /* voll */ } } onDone({ src, w: img.width, h: img.height }) }; img.src = src
  }
  const ok = () => { const c = mode === 'draw' ? (dirty.current ? trim(cv.current) : null) : typed.trim() ? typedCanvas() : null; if (!c) { toast('Bitte erst unterschreiben.'); return } done(c.toDataURL('image/png'), true) }
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal box">
        <div className="io-head"><b>Unterschrift</b><span className="sp" /><Tabs tabs={[['draw', 'Zeichnen'], ['type', 'Tippen'], ['img', 'Bild']]} value={mode} onChange={setMode} /></div>
        {mode === 'draw' && <canvas ref={cv} className="sig-pad" onPointerDown={down} onPointerMove={move} onPointerUp={() => (drawing.current = false)} onPointerCancel={() => (drawing.current = false)} />}
        {mode === 'type' && <div style={{ display: 'grid', gap: 8 }}><input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Dein Name" placeholder="Dein Name" />
          <div className="row">{[['cursive', 'Handschrift'], ['"Brush Script MT", "Segoe Script", cursive', 'Pinsel'], ['"Snell Roundhand", "Apple Chancery", cursive', 'Schreibschrift'], ['Georgia, serif', 'Serif kursiv']].map(([f, l]) => <button key={l} className={cx('btn sm', font === f && 'on')} onClick={() => setFont(f)} style={{ fontFamily: f, fontStyle: 'italic' }}>{l}</button>)}</div>
          <div className="sig-type" style={{ fontFamily: font, color }}>{typed || 'Vorschau'}</div></div>}
        {mode === 'img' && <Drop accept="image/*" small label="Bild der Unterschrift (PNG mit Transparenz ideal)" onFiles={async (fs) => done(await readDataURL(fs[0]), true)} />}
        {saved.length > 0 && <div className="sig-saved"><span className="note">Gespeichert (nur in diesem Browser):</span>{saved.map((s) => <button key={s} className="btn sm" onClick={() => done(s)}><img src={s} alt="" /></button>)}<button className="btn sm ghost" onClick={() => { setSaved([]); localStorage.removeItem('yomi:sigs') }}>Löschen</button></div>}
        <div className="row" style={{ marginTop: 12 }}>
          {mode !== 'img' && <label className="label inline">Farbe <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>}
          {mode === 'draw' && <button className="btn sm ghost" onClick={() => { const c = cv.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); dirty.current = false }}>Leeren</button>}
          <span className="sp" /><button className="btn ghost" onClick={onCancel}>Abbrechen</button>{mode !== 'img' && <button className="btn p" onClick={ok}>Übernehmen</button>}
        </div>
      </div>
    </div>
  )
}

/* ── Formularfelder lesen ── */
async function readForm(bytes, password) {
  try {
    const doc = await openLib(bytes, password), form = doc.getForm()
    return form.getFields().map((f) => {
      const name = f.getName()
      if (f instanceof PDFTextField) return { name, kind: 'text', value: f.getText() || '', multi: f.isMultiline() }
      if (f instanceof PDFCheckBox) return { name, kind: 'check', value: f.isChecked() }
      if (f instanceof PDFDropdown) return { name, kind: 'select', value: f.getSelected()[0] || '', options: f.getOptions() }
      if (f instanceof PDFOptionList) return { name, kind: 'select', value: f.getSelected()[0] || '', options: f.getOptions() }
      if (f instanceof PDFRadioGroup) return { name, kind: 'radio', value: f.getSelected() || '', options: f.getOptions() }
      return null
    }).filter(Boolean)
  } catch { return [] }
}

/* ── Export ── */
async function dataToPng(src) {
  if (/^data:image\/(png|jpe?g)/.test(src)) return { bytes: Uint8Array.from(atob(src.split(',')[1]), (c) => c.charCodeAt(0)), png: src.startsWith('data:image/png') }
  const img = await loadImage(src), c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0)
  return { bytes: new Uint8Array(await (await canvasBlob(c)).arrayBuffer()), png: true }
}
export async function exportEdited({ bytes, password, pages, items, sizes, form, flattenForm, watermark }) {
  const src = await openLib(bytes, password)
  const N = src.getPageCount()
  const restructure = !(pages.length === N && pages.every((pg, i) => pg.src === i))
  // Formular
  if (form?.length) {
    const f = src.getForm()
    for (const fd of form) {
      if (!fd.changed) continue
      try {
        const fl = f.getField(fd.name)
        if (fl instanceof PDFTextField) fl.setText(fd.value)
        else if (fl instanceof PDFCheckBox) fd.value ? fl.check() : fl.uncheck()
        else if ((fl instanceof PDFDropdown || fl instanceof PDFOptionList) && fd.value) fl.select(fd.value)
        else if (fl instanceof PDFRadioGroup && fd.value) fl.select(fd.value)
      } catch { /* Feld nicht änderbar */ }
    }
    const vals = form.map((x) => (typeof x.value === 'string' ? x.value : '')).join('')
    if (!isWinAnsi(vals)) { const F = await embedFonts(src, vals); try { f.updateFieldAppearances(F.r) } catch { /* egal */ } }
    if (flattenForm || restructure) { try { f.flatten() } catch { /* manche Felder lassen sich nicht glätten */ } }
  }
  let doc = src, out
  if (!restructure) out = src.getPages()
  else {
    doc = await PDFDocument.create()
    const used = pages.filter((p) => p.src >= 0).map((p) => p.src)
    const copied = used.length ? await doc.copyPages(src, used) : []
    let k = 0
    out = pages.map((pg) => (pg.src >= 0 ? doc.addPage(copied[k++]) : doc.addPage([pg.w, pg.h])))
    const t = src.getTitle(); if (t) doc.setTitle(t)
  }
  // Schriften je Familie
  const all = items.filter((i) => i.text).map((i) => i.text).join('') + (watermark?.text || '')
  const fams: Record<string, any> = {}
  const fontFor = async (fam, bold) => { fams[fam] ||= await embedFonts(doc, all, fam); return bold ? fams[fam].b : fams[fam].r }
  const imgs = new Map()
  for (let j = 0; j < pages.length; j++) {
    const pg = pages[j], page = out[j]
    const base = pg.src >= 0 ? page.getRotation().angle : 0
    if (pg.rot) page.setRotation(degrees((((base + pg.rot) % 360) + 360) % 360))
    const list = items.filter((it) => it.pid === pg.uid)
    const rot = (((base + pg.rot) % 360) + 360) % 360
    const crop = page.getCropBox(), dispW = rot % 180 ? crop.height : crop.width, dispH = rot % 180 ? crop.width : crop.height
    void sizes
    const ops = []
    for (const it of list) ops.push(it)
    const drawAll = async (ox, oy, W, H) => {
      const Y = (y) => oy + H - y
      for (const it of ops) {
        const n = norm(it), col = hexRgb(it.color || '#000000'), op = it.opacity ?? 1
        if (it.type === 'text') {
          const font = await fontFor(it.font || 'sans', it.bold)
          String(it.text).split('\n').forEach((l, i) => { if (l) page.drawText(l, { x: ox + it.x, y: Y(it.y + it.size * (0.82 + i * LH)), size: it.size, font, color: col, opacity: op }) })
        } else if (it.type === 'image' || it.type === 'sign') {
          if (!imgs.has(it.src)) { const { bytes: b, png } = await dataToPng(it.src); imgs.set(it.src, png ? await doc.embedPng(b) : await doc.embedJpg(b)) }
          page.drawImage(imgs.get(it.src), { x: ox + n.x, y: Y(n.y + n.h), width: n.w, height: n.h, opacity: op })
        } else if (it.type === 'rect') page.drawRectangle({ x: ox + n.x, y: Y(n.y + n.h), width: n.w, height: n.h, borderColor: it.width ? col : undefined, borderWidth: it.width, color: it.fill ? hexRgb(it.fill) : undefined, opacity: op, borderOpacity: op })
        else if (it.type === 'ellipse') page.drawEllipse({ x: ox + n.x + n.w / 2, y: Y(n.y + n.h / 2), xScale: n.w / 2, yScale: n.h / 2, borderColor: it.width ? col : undefined, borderWidth: it.width, color: it.fill ? hexRgb(it.fill) : undefined, opacity: op, borderOpacity: op })
        else if (it.type === 'white' || it.type === 'black') page.drawRectangle({ x: ox + n.x, y: Y(n.y + n.h), width: n.w, height: n.h, color: it.type === 'white' ? rgb(1, 1, 1) : rgb(0, 0, 0) })
        else if (it.type === 'hl') page.drawRectangle({ x: ox + n.x, y: Y(n.y + n.h), width: n.w, height: n.h, color: col, opacity: 0.4, blendMode: BlendMode.Multiply })
        else if (it.type === 'dot') page.drawCircle({ x: ox + n.x + n.w / 2, y: Y(n.y + n.h / 2), size: Math.min(n.w, n.h) / 2.6, color: col })
        else if (it.type === 'note') {
          page.drawRectangle({ x: ox + n.x, y: Y(n.y + n.h), width: n.w, height: n.h, color: rgb(0.996, 0.941, 0.541), borderColor: rgb(0.79, 0.54, 0.02), borderWidth: 0.8 })
          const font = await fontFor('sans', false), s = it.size
          wrapText(it.text || '', font, s, n.w - 8).forEach((l, i) => { const yy = n.y + 4 + s * (0.85 + i * LH); if (yy < n.y + n.h - 2 && l) page.drawText(l, { x: ox + n.x + 4, y: Y(yy), size: s, font, color: rgb(0.2, 0.15, 0) }) })
        } else { const d = shapePath(it); if (d) page.drawSvgPath(d, { x: ox, y: oy + H, borderColor: col, borderWidth: it.width, borderOpacity: it.type === 'under' || it.type === 'strike' ? 0.9 : op, borderLineCap: 1 }) }
      }
      if (watermark?.text) {
        const font = await fontFor('sans', true), s = watermark.size, w = font.widthOfTextAtSize(watermark.text, s)
        const a = watermark.diag ? Math.atan2(H, W) : 0
        page.drawText(watermark.text, { x: ox + W / 2 - (w / 2) * Math.cos(a) + (s / 3) * Math.sin(a), y: oy + H / 2 - (w / 2) * Math.sin(a) - (s / 3) * Math.cos(a), size: s, font, color: hexRgb(watermark.color), opacity: watermark.opacity, rotate: degrees((a * 180) / Math.PI) })
      }
    }
    if (!list.length && !watermark?.text) continue
    if (!rot) await drawAll(crop.x, crop.y, dispW, dispH)
    else { // im gedrehten Koordinatensystem zeichnen
      const { x: cx0, y: cy0, width: CW, height: CH } = crop
      page.pushOperators(pushGraphicsState())
      if (rot === 90) page.pushOperators(concatTransformationMatrix(0, 1, -1, 0, cx0 + CW, cy0))
      else if (rot === 180) page.pushOperators(concatTransformationMatrix(-1, 0, 0, -1, cx0 + CW, cy0 + CH))
      else page.pushOperators(concatTransformationMatrix(0, -1, 1, 0, cx0, cy0 + CH))
      await drawAll(0, 0, dispW, dispH)
      page.pushOperators(popGraphicsState())
    }
  }
  doc.setModificationDate(new Date()); doc.setProducer('Yomi')
  return savePdf(doc)
}

/* ── Editor ── */
function Editor({ def }: any) {
  const p = usePdfFile()
  return p.ready ? <EditorInner key={p.key} p={p} def={def} /> : <>{def.intro}<PdfDrop p={p} /></>
}
function EditorInner({ p, def }: any) {
  const mode = def.mode || 'editor'
  const tools = SETS[mode] || SETS.editor
  const sizes = useSizes(p.js)
  const [pages, setPages] = useState<any>(null)
  const [hist, setHist] = useState({ past: [], items: [], future: [] })
  const items = hist.items
  const [tool, setTool] = useState(mode === 'sign' ? 'sign' : mode === 'annotate' ? 'hl' : 'select')
  const [sel, setSel] = useState<any>(null)
  const [style, setStyle] = useState(() => ({ ...DEF, color: mode === 'annotate' ? '#dc2626' : DEF.color }))
  const [zoom, setZoom] = useState(1)
  const [sig, setSig] = useState<any>(null) // {src,w,h}
  const [sigOpen, setSigOpen] = useState(false)
  const [pending, setPending] = useState<any>(null) // Platz für Unterschrift/Bild
  const [form, setForm] = useState<any>(null)
  const [flatten, setFlatten] = useState(false)
  const [side, setSide] = useState(mode === 'studio' ? 'pages' : 'pages')
  const [wm, setWm] = useState({ text: '', size: 60, opacity: 0.18, color: '#94a3b8', diag: true })
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const wrap = useRef<any>(null), drag = useRef<any>(null), pageEls = useRef<any>({}), imgInput = useRef<any>(null)

  useEffect(() => { if (sizes && !pages) setPages(sizes.map((s, i) => ({ uid: uid(), src: i, rot: 0, w: s.w, h: s.h }))) }, [sizes, pages])
  useEffect(() => { if (mode === 'editor' || mode === 'studio') readForm(p.bytes, p.password).then(setForm) }, [p.bytes, p.password, mode])
  useEffect(() => { const el = wrap.current; if (el && sizes) setZoom(Math.min(1.6, Math.max(0.4, (el.clientWidth - 40) / Math.max(...sizes.map((s) => s.w))))) }, [sizes])

  const commit = useCallback((fn) => setHist((h) => ({ past: [...h.past.slice(-60), h.items], items: fn(h.items), future: [] })), [])
  const live = useCallback((fn) => setHist((h) => ({ ...h, items: fn(h.items) })), [])
  const undo = () => setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), items: h.past.at(-1), future: [h.items, ...h.future] } : h))
  const redo = () => setHist((h) => (h.future.length ? { past: [...h.past, h.items], items: h.future[0], future: h.future.slice(1) } : h))
  const selItem = items.find((i) => i.id === sel)
  const upd = (patch) => { if (!selItem) { setStyle((s) => ({ ...s, ...patch })); return } commit((a) => a.map((i) => (i.id === sel ? fit({ ...i, ...patch }) : i))) ; setStyle((s) => ({ ...s, ...patch })) }
  const del = () => { if (sel) { commit((a) => a.filter((i) => i.id !== sel)); setSel(null) } }

  useEffect(() => {
    const k = (e) => {
      if (/input|textarea|select/i.test(e.target.tagName)) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); del() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (e.key === 'Escape') { setSel(null); setTool('select') }
      else if (sel && e.key.startsWith('Arrow')) { e.preventDefault(); const d = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0; commit((a) => a.map((i) => (i.id === sel ? move(i, dx, dy) : i))) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }) // eslint-disable-line

  const move = (i, dx, dy) => (i.type === 'ink' ? { ...i, pts: i.pts.map(([x, y]) => [x + dx, y + dy]) } : { ...i, x: i.x + dx, y: i.y + dy })
  const ptOf = (e, pg) => { const r = pageEls.current[pg.uid].getBoundingClientRect(); return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom] }

  const place = (pg, x, y, t = tool) => {
    const base = { id: uid(), pid: pg.uid, type: t, ...style, opacity: style.opacity }
    let it
    if (t === 'text') it = fit({ ...base, x, y: y - style.size * 0.6, text: 'Text', size: style.size })
    else if (t === 'note') it = { ...base, x, y, w: 150, h: 70, text: 'Notiz', size: 10 }
    else if (t === 'check' || t === 'cross' || t === 'dot') it = { ...base, x: x - 9, y: y - 9, w: 18, h: 18, width: Math.max(2, style.width) }
    else if ((t === 'sign' || t === 'image') && pending) { const w = Math.min(t === 'sign' ? 180 : 260, pending.w), h = (w * pending.h) / pending.w; it = { ...base, x: x - w / 2, y: y - h / 2, w, h, src: pending.src, ratio: pending.w / pending.h } }
    if (!it) return
    commit((a) => [...a, it]); setSel(it.id)
    if (t !== 'sign') setTool('select')
    if (t === 'text' || t === 'note') setTimeout(() => document.querySelector<HTMLTextAreaElement>('.pe-textarea')?.select(), 30)
  }

  const onPageDown = (e, pg) => {
    if (e.button !== 0) return
    const [x, y] = ptOf(e, pg)
    const hit = e.target.closest('[data-item]')
    if (hit && (tool === 'select' || !DRAG.has(tool) && tool !== 'ink')) {
      const id = +hit.getAttribute('data-item'); setSel(id)
      const it = items.find((i) => i.id === id)
      drag.current = { kind: 'move', id, x0: x, y0: y, orig: it, pg, moved: false }
      e.currentTarget.setPointerCapture(e.pointerId); return
    }
    if (e.target.classList.contains('pe-handle')) {
      drag.current = { kind: 'resize', id: sel, x0: x, y0: y, orig: selItem, pg }
      e.currentTarget.setPointerCapture(e.pointerId); return
    }
    if (tool === 'select') { setSel(null); return }
    if (CLICK.has(tool) || tool === 'sign' || tool === 'image') {
      if ((tool === 'sign' || tool === 'image') && !pending) { tool === 'sign' ? setSigOpen(true) : imgInput.current.click(); return }
      place(pg, x, y); return
    }
    const id = uid()
    const it = tool === 'ink' ? { id, pid: pg.uid, type: 'ink', ...style, pts: [[x, y]] } : { id, pid: pg.uid, type: tool, ...style, color: HL[tool] && style.color === DEF.color ? HL[tool] : style.color, x, y, w: 0, h: 0, width: tool === 'under' || tool === 'strike' ? Math.max(1.5, style.width) : style.width }
    commit((a) => [...a, it]); setSel(id)
    drag.current = { kind: 'new', id, x0: x, y0: y, pg }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPageMove = (e) => {
    const d = drag.current; if (!d) return
    const [x, y] = ptOf(e, d.pg)
    if (d.kind === 'move') { d.moved = true; live((a) => a.map((i) => (i.id === d.id ? move(d.orig, x - d.x0, y - d.y0) : i))) }
    else if (d.kind === 'resize') live((a) => a.map((i) => {
      if (i.id !== d.id) return i
      const o = d.orig, dx = x - d.x0, dy = y - d.y0
      if (o.type === 'text') { const k = Math.max(0.2, (o.w + dx) / o.w); return fit({ ...o, size: Math.max(4, Math.round(o.size * k * 2) / 2) }) }
      if (o.type === 'ink') { const b = bboxPts(o.pts), kx = Math.max(0.05, (b.w + dx) / (b.w || 1)), ky = e.shiftKey ? kx : Math.max(0.05, (b.h + dy) / (b.h || 1)); return { ...o, pts: o.pts.map(([px, py]) => [b.x + (px - b.x) * kx, b.y + (py - b.y) * ky]) } }
      const n = norm(o)
      let w = Math.max(4, n.w + dx), h = Math.max(4, n.h + dy)
      if (o.ratio || o.type === 'check' || o.type === 'cross' || o.type === 'dot') { const r = o.ratio || 1; h = w / r }
      return { ...o, x: n.x, y: n.y, w, h }
    }))
    else if (d.kind === 'new') live((a) => a.map((i) => {
      if (i.id !== d.id) return i
      if (i.type === 'ink') return { ...i, pts: [...i.pts, [x, y]] }
      let w = x - d.x0, h = y - d.y0
      if (e.shiftKey && (i.type === 'line' || i.type === 'arrow')) { if (Math.abs(w) > Math.abs(h)) h = 0; else w = 0 }
      if (i.type === 'under' || i.type === 'strike' || i.type === 'hl') { if (Math.abs(h) < 4) h = h < 0 ? -12 : 12 }
      return { ...i, w, h }
    }))
  }
  const onPageUp = () => {
    const d = drag.current; drag.current = null; if (!d) return
    if (d.kind === 'new') {
      setHist((h) => {
        const it = h.items.find((i) => i.id === d.id)
        const tiny = it && (it.type === 'ink' ? it.pts.length < 2 : Math.abs(it.w) < 3 && Math.abs(it.h) < 3 && it.type !== 'line')
        if (!tiny) return h
        return { ...h, items: h.items.filter((i) => i.id !== d.id), past: h.past.slice(0, -1) }
      })
      if (tool !== 'ink' && tool !== 'hl' && tool !== 'under' && tool !== 'strike' && tool !== 'black' && tool !== 'white') setTool('select')
    } else if (d.kind === 'move' && !d.moved) { /* nur ausgewählt */ }
    else setHist((h) => ({ ...h, past: [...h.past.slice(-60), h.items.map((i) => (i.id === d.id ? d.orig : i))] }))
  }

  /* Seiten bearbeiten */
  const pgOp = (j, op) => setPages((ps) => {
    const a = [...ps]
    if (op === 'up' && j > 0) [a[j - 1], a[j]] = [a[j], a[j - 1]]
    else if (op === 'down' && j < a.length - 1) [a[j + 1], a[j]] = [a[j], a[j + 1]]
    else if (op === 'rot') a[j] = { ...a[j], rot: (a[j].rot + 90) % 360 }
    else if (op === 'dup') a.splice(j + 1, 0, { ...a[j], uid: uid() })
    else if (op === 'del') { if (a.length === 1) { toast('Die letzte Seite kann nicht gelöscht werden.'); return ps } a.splice(j, 1) }
    else if (op === 'blank') { const s = rotSize(a[j], a[j].rot); a.splice(j + 1, 0, { uid: uid(), src: -1, rot: 0, w: s.w, h: s.h }) }
    return a
  })
  const scrollTo = (pg) => pageEls.current[pg.uid]?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const exportPdf = () => run(async () => {
    setRes(null)
    const blob = await exportEdited({ bytes: p.bytes, password: p.password, pages, items, sizes, form: form?.filter((f) => f.changed), flattenForm: flatten, watermark: mode === 'studio' && wm.text ? wm : null })
    setRes({ blob, name: `${baseName(p.file.name)}-${mode === 'sign' ? 'unterschrieben' : mode === 'annotate' ? 'kommentiert' : 'bearbeitet'}.pdf`, note: `${pages.length} Seiten · ${items.length} Elemente${form?.some((f) => f.changed) ? ' · Formular ausgefüllt' : ''}${p.password ? ' · Hinweis: Das Ergebnis ist nicht mehr passwortgeschützt.' : ''}` })
  })

  const onImage = async (fs) => { const f = fs[0]; if (!f) return; const src = await readDataURL(f), img = await loadImage(src); setPending({ src, w: img.naturalWidth, h: img.naturalHeight }); setTool('image'); toast('Klicke auf die Seite, um das Bild zu platzieren.') }
  const pickTool = (t) => { setSel(null); if (t === 'sign') { if (sig) { setPending(sig); setTool('sign') } else setSigOpen(true) } else if (t === 'image') imgInput.current.click(); else { setPending(null); setTool(t) } }
  const isText = selItem && (selItem.type === 'text' || selItem.type === 'note')
  const cur = selItem || style
  const showStroke = selItem ? !['text', 'image', 'sign', 'white', 'black', 'note', 'hl', 'dot'].includes(selItem.type) : !['text', 'sign', 'image', 'white', 'black', 'note', 'select'].includes(tool)

  if (!pages) return <><PdfHead p={p} /><p className="note">Lade Seiten …</p></>
  return (
    <>
      <PdfHead p={p} extra={<RunBtn busy={busy} onClick={exportPdf}>PDF speichern</RunBtn>} />
      <div className="pe-bar box">
        {tools.map((t) => { const [l, I] = TOOLS[t]; return <button key={t} title={l} aria-label={l} className={cx('pe-tool', tool === t && 'on')} onClick={() => pickTool(t)}><I size={17} /></button> })}
        <span className="pe-sep" />
        <button className="pe-tool" title="Rückgängig (Strg+Z)" onClick={undo} disabled={!hist.past.length}><Undo2 size={17} /></button>
        <button className="pe-tool" title="Wiederholen (Strg+Y)" onClick={redo} disabled={!hist.future.length}><Redo2 size={17} /></button>
        <span className="pe-sep" />
        <button className="pe-tool" title="Verkleinern" onClick={() => setZoom((z) => Math.max(0.3, z / 1.2))}><ZoomOut size={17} /></button>
        <span className="pill">{Math.round(zoom * 100)} %</span>
        <button className="pe-tool" title="Vergrößern" onClick={() => setZoom((z) => Math.min(4, z * 1.2))}><ZoomIn size={17} /></button>
        <span className="sp" />
        <span className="note">{TOOLS[tool][0]}{tool === 'select' ? ' – Element anklicken zum Bearbeiten' : DRAG.has(tool) || tool === 'ink' ? ' – auf der Seite ziehen' : ' – auf die Seite klicken'}</span>
      </div>
      <div className="pe-props box">
        <label className="label inline">Farbe <input type="color" value={cur.color || '#000000'} onChange={(e) => upd({ color: e.target.value })} /></label>
        {(showStroke || selItem?.type === 'rect' || selItem?.type === 'ellipse') && <label className="label inline">Linie <input type="range" min={0.5} max={12} step={0.5} value={cur.width ?? 2} onChange={(e) => upd({ width: +e.target.value })} /> {cur.width ?? 2}</label>}
        {(['rect', 'ellipse'].includes(selItem?.type) || (!selItem && ['rect', 'ellipse'].includes(tool))) && <label className="label inline">Füllung <input type="checkbox" checked={!!cur.fill} onChange={(e) => upd({ fill: e.target.checked ? '#dbeafe' : '' })} />{cur.fill && <input type="color" value={cur.fill} onChange={(e) => upd({ fill: e.target.value })} />}</label>}
        {(isText || (!selItem && tool === 'text')) && <>
          <label className="label inline">Größe <input type="number" className="sm-in" min={4} max={200} value={cur.size} onChange={(e) => upd({ size: +e.target.value || 12 })} /></label>
          {selItem?.type !== 'note' && <><select className="sm-in" value={cur.font} onChange={(e) => upd({ font: e.target.value })}><option value="sans">Serifenlos</option><option value="serif">Serif</option><option value="mono">Monospace</option></select>
          <button className={cx('btn sm', cur.bold && 'on')} onClick={() => upd({ bold: !cur.bold })}><b>F</b></button></>}
        </>}
        {selItem && !['white', 'black', 'hl'].includes(selItem.type) && <label className="label inline">Deckkraft <input type="range" min={0.1} max={1} step={0.05} value={cur.opacity ?? 1} onChange={(e) => upd({ opacity: +e.target.value })} /></label>}
        {selItem && <button className="btn sm ghost" onClick={() => { const c = { ...move(selItem, 12, 12), id: uid() }; commit((a) => [...a, c]); setSel(c.id) }}><Copy size={14} /> Duplizieren</button>}
        {selItem && <button className="btn sm ghost" onClick={del}><Trash2 size={14} /> Löschen</button>}
        {isText && <textarea className="pe-textarea" rows={2} value={selItem.text} onChange={(e) => live((a) => a.map((i) => (i.id === sel ? fit({ ...i, text: e.target.value }) : i)))} onBlur={() => setHist((h) => ({ ...h, past: [...h.past, h.items] }))} placeholder="Text eingeben" />}
        {sig && mode !== 'annotate' && <button className="btn sm ghost" onClick={() => setSigOpen(true)}>Neue Unterschrift</button>}
      </div>
      <div className="pe-main">
        <aside className="pe-side box">
          {(form?.length > 0 || mode === 'studio') && <Tabs tabs={[['pages', 'Seiten'], ...(form?.length ? [['form', `Formular (${form.length})`]] : []), ...(mode === 'studio' ? [['wm', 'Wasserzeichen']] : [])]} value={side} onChange={setSide} />}
          {side === 'pages' && <div className="pe-pages">
            {pages.map((pg, j) => (
              <div key={pg.uid} className="pe-pg">
                {pg.src >= 0 ? <Thumb js={p.js} i={pg.src} rot={pg.rot} width={110} label={`${j + 1}`} onClick={() => scrollTo(pg)} /> : <figure className="pthumb" onClick={() => scrollTo(pg)}><div className="pthumb-img"><div className="pthumb-ph" style={{ background: '#fff', aspectRatio: `${pg.w}/${pg.h}` }} /></div><figcaption>{j + 1} · leer</figcaption></figure>}
                <div className="pe-pgops">
                  <button title="Nach oben" onClick={() => pgOp(j, 'up')}><ArrowUp size={13} /></button><button title="Nach unten" onClick={() => pgOp(j, 'down')}><ArrowDown size={13} /></button>
                  <button title="Drehen" onClick={() => pgOp(j, 'rot')}><RotateCw size={13} /></button><button title="Duplizieren" onClick={() => pgOp(j, 'dup')}><Copy size={13} /></button>
                  <button title="Leere Seite danach" onClick={() => pgOp(j, 'blank')}><FilePlus size={13} /></button><button title="Löschen" onClick={() => pgOp(j, 'del')}><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>}
          {side === 'form' && form && <div className="pe-form">
            {form.map((f, k) => {
              const set = (v) => setForm((a) => a.map((x, i) => (i === k ? { ...x, value: v, changed: true } : x)))
              return <label key={f.name} className="label">{f.name}
                {f.kind === 'text' ? (f.multi ? <textarea rows={3} value={f.value} onChange={(e) => set(e.target.value)} /> : <input value={f.value} onChange={(e) => set(e.target.value)} />)
                  : f.kind === 'check' ? <input type="checkbox" checked={!!f.value} onChange={(e) => set(e.target.checked)} />
                  : <select value={f.value} onChange={(e) => set(e.target.value)}><option value="">–</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>}
              </label>
            })}
            <label className="label inline"><input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} /> Formular glätten (nicht mehr änderbar)</label>
          </div>}
          {side === 'wm' && <div className="pe-form">
            <label className="label">Text<input value={wm.text} onChange={(e) => setWm({ ...wm, text: e.target.value })} placeholder="z. B. ENTWURF" /></label>
            <label className="label">Größe {wm.size} pt<input type="range" min={12} max={160} value={wm.size} onChange={(e) => setWm({ ...wm, size: +e.target.value })} /></label>
            <label className="label">Deckkraft {Math.round(wm.opacity * 100)} %<input type="range" min={0.05} max={1} step={0.05} value={wm.opacity} onChange={(e) => setWm({ ...wm, opacity: +e.target.value })} /></label>
            <label className="label inline">Farbe <input type="color" value={wm.color} onChange={(e) => setWm({ ...wm, color: e.target.value })} /></label>
            <label className="label inline"><input type="checkbox" checked={wm.diag} onChange={(e) => setWm({ ...wm, diag: e.target.checked })} /> Diagonal</label>
          </div>}
        </aside>
        <div className="pe-canvas" ref={wrap}>
          {pages.map((pg, j) => {
            const s = rotSize(pg, pg.rot), list = items.filter((i) => i.pid === pg.uid)
            return (
              <div key={pg.uid} className="pe-pagewrap">
                <div className="pe-plabel">Seite {j + 1}</div>
                <PageCanvas js={pg.src >= 0 ? p.js : null} i={Math.max(0, pg.src)} w={s.w} h={s.h} scale={zoom} rot={pg.rot} className="pe-page" onRef={(el) => (pageEls.current[pg.uid] = el)}>
                  <svg className={cx('pe-svg', 't-' + tool)} viewBox={`0 0 ${s.w} ${s.h}`} onPointerDown={(e) => onPageDown(e, pg)} onPointerMove={onPageMove} onPointerUp={onPageUp} onPointerCancel={onPageUp}
                    onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); setZoom((z) => Math.min(4, Math.max(0.3, z * (e.deltaY < 0 ? 1.1 : 0.9)))) } }}>
                    {list.map((it) => <ItemSvg key={it.id} it={it} sel={it.id === sel} />)}
                    {selItem && selItem.pid === pg.uid && (() => { const b = selItem.type === 'ink' ? bboxPts(selItem.pts) : norm(selItem); return <rect className="pe-handle" x={b.x + b.w - 4 / zoom + 3} y={b.y + b.h - 4 / zoom + 3} width={9 / zoom} height={9 / zoom} /> })()}
                  </svg>
                </PageCanvas>
              </div>
            )
          })}
        </div>
      </div>
      <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { onImage([...e.target.files]); e.target.value = '' }} />
      {sigOpen && <SignaturePad onCancel={() => setSigOpen(false)} onDone={(s) => { setSig(s); setPending(s); setTool('sign'); setSigOpen(false); toast('Klicke auf die Stelle, an der unterschrieben werden soll.') }} />}
      <Err e={err} />
      {res && <ResultPdf {...res} />}
    </>
  )
}

/* ── Schwärzen ── */
const PRESETS = [['E-Mail', '[\\w.+-]+@[\\w-]+\\.[\\w.-]+'], ['Telefon', '(?:\\+\\d{1,3}[ /-]?)?(?:\\(?0\\d{1,5}\\)?[ /-]?)\\d[\\d /-]{4,}\\d'], ['IBAN', '[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,4})?'], ['Datum', '\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}'], ['Betrag', '\\d{1,3}(?:\\.\\d{3})*,\\d{2} ?€?']]
function Redact() {
  const p = usePdfFile()
  return p.ready ? <RedactInner key={p.key} p={p} /> : <><p className="note" style={{ marginBottom: 10 }}>Geschwärzte Seiten werden in Bilder umgewandelt – der Text darunter ist danach wirklich weg, nicht nur verdeckt.</p><PdfDrop p={p} /></>
}
function RedactInner({ p }: any) {
  const sizes = useSizes(p.js)
  const [boxes, setBoxes] = useState([]) // {id, page, x,y,w,h}
  const [q, setQ] = useState(''), [regex, setRegex] = useState(false), [found, setFound] = useState<any>(null)
  const [dpi, setDpi] = useState(200), [color, setColor] = useState('#000000'), [pad2, setPad2] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const [ferr, setFerr] = useState<any>(null)
  const els = useRef<any>({}), drag = useRef<any>(null), wrap = useRef<any>(null)
  useEffect(() => { if (sizes && wrap.current) setZoom(Math.min(1.5, (wrap.current.clientWidth - 20) / Math.max(...sizes.map((s) => s.w)))) }, [sizes])
  const search = async (query = q, rx = regex) => { setFerr(null); try { setFound(await findText(p.js, query, { regex: rx })) } catch (e) { setFerr(e); setFound(null) } }
  const addFound = () => { if (!found?.length) return; setBoxes((b) => [...b, ...found.map((f) => { const pad = f.h * 0.25 * (pad2 / 100 + 1); return { id: uid(), page: f.page, x: f.x - pad, y: f.y - 1, w: f.w + 2 * pad, h: f.h + 2 } })]); toast(`${found.length} Stellen markiert`); setFound(null); setQ('') }
  const pt = (e, i) => { const r = els.current[i].getBoundingClientRect(); return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom] }
  const down = (e, i) => {
    const hit = e.target.closest('[data-box]')
    if (hit) { const id = +hit.getAttribute('data-box'); setBoxes((b) => b.filter((x) => x.id !== id)); return }
    const [x, y] = pt(e, i), id = uid(); drag.current = { id, x, y, i }
    setBoxes((b) => [...b, { id, page: i, x, y, w: 0, h: 0 }]); e.currentTarget.setPointerCapture(e.pointerId)
  }
  const mv = (e) => { const d = drag.current; if (!d) return; const [x, y] = pt(e, d.i); setBoxes((b) => b.map((r) => (r.id === d.id ? { ...r, w: x - d.x, h: y - d.y } : r))) }
  const up = () => { const d = drag.current; drag.current = null; if (d) setBoxes((b) => b.map((r) => (r.id === d.id ? { ...r, ...norm(r) } : r)).filter((r) => r.w > 2 && r.h > 2)) }
  const apply = () => run(async () => {
    setRes(null)
    const src = await openLib(p.bytes, p.password), out = await PDFDocument.create()
    const byPage = new Map(); boxes.forEach((b) => byPage.set(b.page, [...(byPage.get(b.page) || []), b]))
    const keep = [...Array(p.n).keys()].filter((i) => !byPage.has(i))
    const copied = keep.length ? await out.copyPages(src, keep) : []
    const cmap = new Map(keep.map((i, k) => [i, copied[k]]))
    for (let i = 0; i < p.n; i++) {
      if (cmap.has(i)) { out.addPage(cmap.get(i)); continue }
      const s = sizes[i], k = dpi / 72, c = await renderPage(p.js, i, k), g = c.getContext('2d')
      g.fillStyle = color
      for (const b of byPage.get(i)) g.fillRect(Math.floor(b.x * k), Math.floor(b.y * k), Math.ceil(b.w * k), Math.ceil(b.h * k))
      const jpg = await canvasBlob(c, 'image/jpeg', 0.9)
      const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()))
      out.addPage([s.w, s.h]).drawImage(img, { x: 0, y: 0, width: s.w, height: s.h })
    }
    out.setProducer('Yomi'); out.setCreator('Yomi')
    setRes({ blob: await savePdf(out), name: `${baseName(p.file.name)}-geschwaerzt.pdf`, note: `${boxes.length} Bereiche auf ${byPage.size} Seiten geschwärzt. Diese Seiten sind jetzt Bilder (${dpi} dpi), Metadaten wurden entfernt.` })
  })
  if (!sizes) return <><PdfHead p={p} /><p className="note">Lade Seiten …</p></>
  return (
    <>
      <PdfHead p={p} />
      <div className="box">
        <div className="row">
          <Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} aria-label="Text suchen, z. B. Name oder Kontonummer" placeholder="Text suchen, z. B. Name oder Kontonummer" style={{ flex: 1, minWidth: 200 }} />
          <label className="label inline"><input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} /> Regex</label>
          <button className="btn" onClick={() => search()}>Suchen</button>
          {found && <button className="btn p" disabled={!found.length} onClick={addFound}>{found.length} Treffer schwärzen</button>}
        </div>
        <div className="row" style={{ marginTop: 8 }}><span className="note">Muster:</span>{PRESETS.map(([l, r]) => <button key={l} className="btn sm ghost" onClick={() => { setQ(r); setRegex(true); search(r, true) }}>{l}</button>)}</div>
        <Err e={ferr} />
        <Dock>
          <label className="label inline">Farbe <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
          <label className="label inline">Sicherheitsrand <select value={pad2} onChange={(e) => setPad2(+e.target.value)}><option value={0}>normal</option><option value={100}>breit</option><option value={300}>sehr breit</option></select></label>
          <label className="label inline">Auflösung <select value={dpi} onChange={(e) => setDpi(+e.target.value)}><option value={150}>150 dpi</option><option value={200}>200 dpi</option><option value={300}>300 dpi</option></select></label>
          <span className="note">{boxes.length} Bereiche · Ziehen zum Markieren, Klick auf Balken entfernt ihn</span><span className="sp" />
          {boxes.length > 0 && <button className="btn ghost sm" onClick={() => setBoxes([])}>Alle entfernen</button>}
          <RunBtn busy={busy} disabled={!boxes.length} onClick={apply}>Endgültig schwärzen</RunBtn>
        </Dock>
      </div>
      <Err e={err} />
      {res && <ResultPdf {...res} />}
      <div className="pe-canvas solo" ref={wrap}>
        {sizes.map((s, i) => (
          <div key={i} className="pe-pagewrap"><div className="pe-plabel">Seite {i + 1}</div>
            <PageCanvas js={p.js} i={i} w={s.w} h={s.h} scale={zoom} className="pe-page" onRef={(el) => (els.current[i] = el)}>
              <svg className="pe-svg t-rect" viewBox={`0 0 ${s.w} ${s.h}`} onPointerDown={(e) => down(e, i)} onPointerMove={mv} onPointerUp={up}>
                {found?.filter((f) => f.page === i).map((f, k) => <rect key={k} x={f.x} y={f.y} width={f.w} height={f.h} className="find-hl" />)}
                {boxes.filter((b) => b.page === i).map((b) => { const n = norm(b); return <rect key={b.id} data-box={b.id} x={n.x} y={n.y} width={n.w} height={n.h} fill={color} opacity={0.85} style={{ cursor: 'pointer' }} /> })}
              </svg>
            </PageCanvas>
          </div>
        ))}
      </div>
    </>
  )
}

const E = (slug, name, desc, mode, x: Record<string, any> = {}) => ({ slug, name, desc, C: Editor, mode, ...x })
export default [
  E('pdf-editor', 'PDF-Editor', 'Text, Bilder, Unterschriften und Formen einfügen, Formulare ausfüllen, Seiten ordnen und abdecken', 'editor', { top: true, k: 'bearbeiten text einfügen formular ausfüllen' }),
  E('pdf-studio', 'PDF-Studio', 'Seiten ordnen, kommentieren, unterschreiben und mit Wasserzeichen versehen – alles in einem Arbeitsbereich', 'studio', { top: true, k: 'alles in einem werkstatt' }),
  E('pdf-annotate', 'PDF kommentieren', 'Markieren, unterstreichen, zeichnen und Notizen hinzufügen', 'annotate', { k: 'annotieren highlight markieren notiz' }),
  E('pdf-sign', 'PDF unterschreiben', 'Unterschrift zeichnen oder tippen und platzieren', 'sign', { top: true, k: 'signieren unterschrift signatur' }),
  { slug: 'pdf-redact', name: 'PDF schwärzen (sicher)', desc: 'Text wirklich entfernen: suchen oder markieren, dann endgültig schwärzen', C: Redact, k: 'zensieren anonymisieren dsgvo' },
]
