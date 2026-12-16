// Bild-Werkzeuge mit eigener Oberfläche.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Copy, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCw, FlipHorizontal, Camera, ArrowUp, ArrowDown, X, Undo2, Maximize } from 'lucide-react'
import { cx, newCanvas, loadImage, imgToCanvas, canvasBlob, download, zipAndDownload, baseName, fmtBytes, fmtN, Drop, Form, useForm, Err, useRun, RunBtn, CanvasView, CopyBtn, Table, Tabs, Out, toast, useDebounced, readDataURL, KV, Dock , press } from '../lib/ui.tsx'
import { CVD, simulate, simulateImage, parse as parseColor, toHex, rgbToHsl, contrast as contrastRatio } from '../lib/color.ts'
import * as fx from '../lib/imgfx.ts'
import { PdfTool, outName } from './pdfui.tsx'
import { toImages } from './pdf1.tsx'
import { ExifViewer, ExifRemover } from './security.tsx'
import { GifMaker } from './media.tsx'
import { PDFDocument, savePdf, PAPER, pt, renderPage, pdfjs } from '../lib/pdf.ts'

const FMTS = [['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP']]
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' }
async function loadFiles(fs) { return Promise.all(fs.map(async (f) => { const img = await loadImage(f); return { file: f, img, c: imgToCanvas(img) } })) }
async function saveCanvas(c, name, type = 'image/png', q = 0.92) { const b = await canvasBlob(c, type, q); download(b, `${name}.${EXT[b.type] || 'png'}`); return b }

/* ── Generischer Bild-Generator / -Komponist ──
   def: { f, input: 'none'|'one'|'many', render(imgs, o) → canvas | {canvas, node, text}, save?(res, o, imgs), formats, out } */
function Gen({ def }: any) {
  const [imgs, setImgs] = useState([])
  const spec = useMemo(() => [...(typeof def.f === 'function' ? def.f() : def.f || []), ...(def.formats !== false ? [{ k: '_fmt', l: 'Format', t: 'select', v: def.fmt || 'image/png', o: FMTS }] : [])], [def])
  const [o, set] = useForm(spec, [def.slug])
  const dO = useDebounced(o, 120)
  const [res, setRes] = useState<any>(null), [err, setErr] = useState<any>(null)
  const { busy, err: e2, run } = useRun()
  const need = def.input || 'none'
  useEffect(() => {
    if (need !== 'none' && !imgs.length) { setRes(null); return }
    let dead = false
    Promise.resolve().then(() => def.render(imgs, dO)).then((r) => { if (!dead) { setRes(r?.canvas || r?.node || r?.text != null ? r : { canvas: r }); setErr(null) } }).catch((e) => !dead && setErr(e))
    return () => { dead = true }
  }, [imgs, dO]) // eslint-disable-line
  const add = async (fs) => { try { const l = await loadFiles(fs); setImgs((a) => (need === 'many' ? [...a, ...l] : l.slice(0, 1))) } catch (e) { setErr(e) } }
  const move = (i, d) => setImgs((a) => { const b = [...a], j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b })
  const save = () => run(async () => { if (def.save) return def.save(res, o, imgs); await saveCanvas(res.canvas, def.out ? def.out(o, imgs) : (imgs[0] ? baseName(imgs[0].file.name) + '-' + def.slug : def.slug), o._fmt, 0.92) })
  return (
    <>
      {need !== 'none' && <Drop onFiles={add} accept={def.accept || 'image/*'} multiple={need === 'many'} small={imgs.length > 0} label={need === 'many' ? 'Bilder wählen oder hierher ziehen' : 'Bild wählen oder hierher ziehen'} />}
      {need === 'many' && imgs.length > 0 && <div className="img-list">{imgs.map((x, i) => <div key={i} className="img-li"><img src={x.c.toDataURL('image/jpeg', 0.5)} alt="" /><span className="grow">{x.file.name}</span><span className="note">{x.c.width}×{x.c.height}</span><button className="btn sm ghost" onClick={() => move(i, -1)}><ArrowUp size={14} /></button><button className="btn sm ghost" onClick={() => move(i, 1)}><ArrowDown size={14} /></button><button className="btn sm ghost" onClick={() => setImgs((a) => a.filter((_, k) => k !== i))}><X size={14} /></button></div>)}</div>}
      {(need === 'none' || imgs.length > 0) && <>
        <div className="box" style={{ marginTop: need === 'none' ? 0 : 12 }}><Form spec={spec} vals={o} set={set} />
          <div className="row"><RunBtn busy={busy} disabled={!res} onClick={save}><Download size={15} /> {def.button || 'Herunterladen'}</RunBtn>
            {res?.canvas && def.formats !== false && <span className="note">{res.canvas.width} × {res.canvas.height} px</span>}
            {res?.canvas && <button className="btn" onClick={async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob(res.canvas) })]); toast('Bild kopiert') } catch { toast('Kopieren nicht möglich') } }}><Copy size={14} /> Kopieren</button>}
            {need !== 'none' && <button className="btn ghost" onClick={() => setImgs([])}>Zurücksetzen</button>}
          </div></div>
        <Err e={err || e2} />
        {res?.node}
        {res?.canvas && !def.noPreview && <CanvasView canvas={res.canvas} className={def.dark ? 'dark-stage' : ''} />}
        {res?.text != null && <Out text={res.text} name={res.textName} />}
      </>}
    </>
  )
}
const G = (slug, name, desc, def, x: Record<string, any> = {}) => ({ slug, name, desc, C: Gen, ...def, ...x })

/* ── Zusammensetzen ── */
function joinImgs(list, { dir = 'v', gap = 0, bg = '#ffffff', align = 'c', fit = 'none', transparent }) {
  let cs = list.map((x) => x.c)
  if (fit === 'match') { const t = dir === 'v' ? Math.min(...cs.map((c) => c.width)) : Math.min(...cs.map((c) => c.height)); cs = cs.map((c) => (dir === 'v' ? fx.resize(c, t, (c.height * t) / c.width) : fx.resize(c, (c.width * t) / c.height, t))) }
  const W = dir === 'v' ? Math.max(...cs.map((c) => c.width)) : cs.reduce((a, c) => a + c.width, 0) + gap * (cs.length - 1)
  const H = dir === 'v' ? cs.reduce((a, c) => a + c.height, 0) + gap * (cs.length - 1) : Math.max(...cs.map((c) => c.height))
  const out = newCanvas(W, H), g = out.getContext('2d'); if (!transparent) { g.fillStyle = bg; g.fillRect(0, 0, W, H) }
  let p = 0
  for (const c of cs) { if (dir === 'v') { g.drawImage(c, align === 's' ? 0 : align === 'e' ? W - c.width : (W - c.width) / 2, p); p += c.height + gap } else { g.drawImage(c, p, align === 's' ? 0 : align === 'e' ? H - c.height : (H - c.height) / 2); p += c.width + gap } }
  return out
}
const JOIN = (dir?) => [...(dir ? [] : [{ k: 'dir', l: 'Richtung', t: 'radio', v: 'h', o: [['h', 'Nebeneinander'], ['v', 'Untereinander']] }]), { k: 'fit', l: 'Größen angleichen', t: 'radio', v: 'match', o: [['match', 'Ja'], ['none', 'Nein']] }, { k: 'gap', l: 'Abstand', t: 'range', v: 0, min: 0, max: 80, unit: ' px' }, { k: 'align', l: 'Ausrichtung', t: 'radio', v: 'c', o: [['s', 'Anfang'], ['c', 'Mitte'], ['e', 'Ende']] }, { k: 'transparent', l: 'Transparenter Hintergrund', t: 'check' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#ffffff', if: (o) => !o.transparent }]

/* Kontaktbogen */
function contactSheet(list, o) {
  const cols = +o.cols, cell = +o.cell, cap = o.cap ? Math.max(14, cell * 0.09) : 0, gap = +o.gap, rows = Math.ceil(list.length / cols)
  const head = o.title ? cell * 0.22 : 0
  const W = cols * cell + (cols + 1) * gap, H = head + rows * (cell + cap + 6) + (rows + 1) * gap
  const out = newCanvas(W, H), g = out.getContext('2d'); g.fillStyle = o.bg; g.fillRect(0, 0, W, H)
  const ink = fx.colorDist(fx.hexToRgb(o.bg), [255, 255, 255]) < 80 ? '#222' : '#eee'
  if (o.title) { g.fillStyle = ink; g.font = `600 ${head * 0.5}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.fillText(o.title, gap, head / 2 + gap / 2) }
  list.forEach((x, i) => {
    const cx0 = gap + (i % cols) * (cell + gap), cy0 = head + gap + Math.floor(i / cols) * (cell + cap + 6 + gap)
    fx.placeIn(g, x.c, cx0, cy0, cell, cell, o.fill ? 'cover' : 'contain')
    if (cap) { g.fillStyle = ink; g.font = `${cap * 0.72}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top'; let n = o.num ? `${i + 1}. ${x.file.name}` : x.file.name; while (g.measureText(n).width > cell && n.length > 4) n = n.slice(0, -4) + '…'; g.fillText(n, cx0 + cell / 2, cy0 + cell + 4); g.textAlign = 'left' }
  })
  return out
}

/* ── Mockups ── */
const MOCK_BG = { k: 'bgk', l: 'Hintergrund', t: 'select', v: 'grad', o: [['grad', 'Verlauf'], ['color', 'Farbe'], ['none', 'Transparent']] }
const MOCK_BGS = [MOCK_BG, { k: 'c1', l: 'Farbe 1', t: 'color', v: '#c7d2fe', if: (o) => o.bgk !== 'none' }, { k: 'c2', l: 'Farbe 2', t: 'color', v: '#fbcfe8', if: (o) => o.bgk === 'grad' }, { k: 'pad', l: 'Rand', t: 'range', v: 8, min: 0, max: 25, unit: ' %' }]
function bgFill(g, W, H, o) { if (o.bgk === 'none') return; if (o.bgk === 'grad') { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, o.c1); gr.addColorStop(1, o.c2); g.fillStyle = gr } else g.fillStyle = o.c1; g.fillRect(0, 0, W, H) }
function shadowed(g, f, s) { g.save(); g.shadowColor = 'rgba(15,23,42,.35)'; g.shadowBlur = s; g.shadowOffsetY = s * 0.35; f(); g.restore() }
function windowMock(shot, o, kind) {
  const W0 = shot.width, H0 = shot.height, u = Math.max(1, W0 / 1000)
  const bar = kind === 'browser' ? 76 * u : kind === 'windows' ? 40 * u : 44 * u, r = kind === 'windows' ? 8 * u : 14 * u
  const pad = (Math.max(W0, H0) * o.pad) / 100, W = W0 + pad * 2, H = H0 + bar + pad * 2
  const out = newCanvas(W, H), g = out.getContext('2d'); bgFill(g, W, H, o)
  const dark = o.theme === 'dark', frame = dark ? '#2b2b30' : '#f3f4f6', line = dark ? '#3f3f46' : '#e5e7eb', txt = dark ? '#d4d4d8' : '#4b5563'
  shadowed(g, () => { fx.roundRect(g, pad, pad, W0, H0 + bar, r); g.fillStyle = frame; g.fill() }, o.sh ? 50 * u : 0)
  g.save(); fx.roundRect(g, pad, pad, W0, H0 + bar, r); g.clip()
  g.fillStyle = frame; g.fillRect(pad, pad, W0, bar); g.fillStyle = line; g.fillRect(pad, pad + bar - u, W0, u)
  g.drawImage(shot, pad, pad + bar)
  g.restore()
  const cy = pad + (kind === 'browser' ? 22 * u : bar / 2)
  if (kind !== 'windows') ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(pad + 22 * u + i * 20 * u, cy, 6.5 * u, 0, Math.PI * 2); g.fill() })
  else { g.strokeStyle = txt; g.lineWidth = 1.2 * u; const x = pad + W0 - 18 * u; g.beginPath(); g.moveTo(x - 6 * u, cy - 6 * u); g.lineTo(x + 6 * u, cy + 6 * u); g.moveTo(x + 6 * u, cy - 6 * u); g.lineTo(x - 6 * u, cy + 6 * u); g.stroke(); g.strokeRect(x - 52 * u, cy - 5 * u, 10 * u, 10 * u); g.beginPath(); g.moveTo(x - 98 * u, cy); g.lineTo(x - 86 * u, cy); g.stroke() }
  g.fillStyle = txt; g.font = `${13 * u}px system-ui, sans-serif`; g.textBaseline = 'middle'
  if (kind === 'browser') {
    const y = pad + 50 * u, bx = pad + 90 * u, bw = W0 - 180 * u
    fx.roundRect(g, bx, y - 14 * u, bw, 28 * u, 14 * u); g.fillStyle = dark ? '#18181b' : '#ffffff'; g.fill()
    g.fillStyle = txt; g.textAlign = 'center'; g.fillText((o.lock ? '🔒 ' : '') + o.url, bx + bw / 2, y); g.textAlign = 'left'
    g.strokeStyle = txt; g.lineWidth = 1.6 * u; ([[pad + 22 * u, '‹'], [pad + 46 * u, '›']] as [number, string][]).forEach(([x, s]) => { g.font = `${22 * u}px system-ui`; g.fillText(s, x, y) })
  } else if (o.title) { g.textAlign = kind === 'windows' ? 'left' : 'center'; g.font = `${(kind === 'windows' ? 12 : 13) * u}px system-ui, sans-serif`; g.fillText(o.title, kind === 'windows' ? pad + 14 * u : pad + W0 / 2, cy); g.textAlign = 'left' }
  return out
}
function phoneMock(shot, o) {
  const sw = 1000, sh = (sw * 19.5) / 9, scr = fx.cropRatio(shot, sw / sh, 't'), bez = 34, R = 130
  const pw = sw + bez * 2, ph = sh + bez * 2, pad = (ph * o.pad) / 100, W = pw + pad * 2, H = ph + pad * 2
  const out = newCanvas(W, H), g = out.getContext('2d'); bgFill(g, W, H, o)
  shadowed(g, () => { fx.roundRect(g, pad, pad, pw, ph, R + bez); g.fillStyle = o.frame; g.fill() }, o.sh ? 80 : 0)
  g.strokeStyle = 'rgba(255,255,255,.15)'; g.lineWidth = 4; fx.roundRect(g, pad + 3, pad + 3, pw - 6, ph - 6, R + bez - 3); g.stroke()
  g.save(); fx.roundRect(g, pad + bez, pad + bez, sw, sh, R); g.clip(); g.drawImage(scr, pad + bez, pad + bez, sw, sh); g.restore()
  if (o.island) { fx.roundRect(g, pad + bez + sw / 2 - 150, pad + bez + 34, 300, 88, 44); g.fillStyle = '#000'; g.fill() }
  return out
}
function laptopMock(shot, o) {
  const sw = 1600, sh = 1000, scr = fx.cropRatio(shot, sw / sh, 't'), bez = 40, top = 50
  const lw = sw + bez * 2, lh = sh + bez + top, base = 50, bw = lw * 1.18, pad = (bw * o.pad) / 100
  const W = bw + pad * 2, H = lh + base + pad * 2, x0 = pad + (bw - lw) / 2, y0 = pad
  const out = newCanvas(W, H), g = out.getContext('2d'); bgFill(g, W, H, o)
  shadowed(g, () => { fx.roundRect(g, x0, y0, lw, lh, 36); g.fillStyle = '#1c1c1e'; g.fill() }, o.sh ? 70 : 0)
  g.drawImage(scr, x0 + bez, y0 + top, sw, sh)
  g.fillStyle = '#3a3a3c'; g.beginPath(); g.arc(x0 + lw / 2, y0 + top / 2, 7, 0, Math.PI * 2); g.fill()
  const gr = g.createLinearGradient(0, y0 + lh, 0, y0 + lh + base); gr.addColorStop(0, o.frame); gr.addColorStop(1, '#8e8e93')
  g.fillStyle = gr; g.beginPath(); g.moveTo(pad, y0 + lh); g.lineTo(pad + bw, y0 + lh); g.lineTo(pad + bw - 30, y0 + lh + base); g.lineTo(pad + 30, y0 + lh + base); g.closePath(); g.fill()
  g.fillStyle = 'rgba(0,0,0,.25)'; fx.roundRect(g, pad + bw / 2 - 140, y0 + lh, 280, 16, 8); g.fill()
  return out
}

/* ── Icons ── */
function icoFile(pngs) { // [{size, bytes}]
  const n = pngs.length, head = 6 + 16 * n, total = head + pngs.reduce((a, p) => a + p.bytes.length, 0), buf = new Uint8Array(total), dv = new DataView(buf.buffer)
  dv.setUint16(2, 1, true); dv.setUint16(4, n, true)
  let off = head
  pngs.forEach((p, i) => { const e = 6 + i * 16; buf[e] = p.size >= 256 ? 0 : p.size; buf[e + 1] = p.size >= 256 ? 0 : p.size; dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true); dv.setUint32(e + 8, p.bytes.length, true); dv.setUint32(e + 12, off, true); buf.set(p.bytes, off); off += p.bytes.length })
  return new Blob([buf], { type: 'image/x-icon' })
}
const pngBytes = async (c) => new Uint8Array(await (await canvasBlob(c)).arrayBuffer())
function iconCanvas(src, size, { pad = 0, bg, radius = 0, shape = 'square' }: Record<string, any> = {}) {
  const c = newCanvas(size, size), g = c.getContext('2d'), p = (size * pad) / 100
  if (bg) { g.fillStyle = bg; if (shape === 'circle') { g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.fill() } else { fx.roundRect(g, 0, 0, size, size, (size * radius) / 100); g.fill() } }
  g.imageSmoothingQuality = 'high'; fx.placeIn(g, size <= 64 && src.width > size * 4 ? fx.resize(src, size * 4 * (src.width / Math.max(src.width, src.height)), size * 4 * (src.height / Math.max(src.width, src.height))) : src, p, p, size - 2 * p, size - 2 * p, 'contain')
  return c
}
function letterIcon(o, size = 512) {
  const c = newCanvas(size, size), g = c.getContext('2d')
  const fill = () => { if (o.shape === 'circle') { g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2) } else fx.roundRect(g, 0, 0, size, size, (size * (o.shape === 'rounded' ? 22 : 0)) / 100) }
  if (o.bg2 && o.grad) { const gr = g.createLinearGradient(0, 0, size, size); gr.addColorStop(0, o.bg); gr.addColorStop(1, o.bg2); g.fillStyle = gr } else g.fillStyle = o.bg
  fill(); g.fill()
  const t = o.text || 'Y', emoji = /\p{Extended_Pictographic}/u.test(t)
  g.fillStyle = o.fg; g.textAlign = 'center'; g.textBaseline = 'middle'
  const fs = (size * o.size) / 100 / Math.max(1, emoji ? 1 : Math.max(1, [...t].length * 0.62))
  g.font = `${emoji ? '' : o.weight + ' '}${fs}px ${emoji ? '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' : o.font}`
  g.fillText(t, size / 2, size / 2 + fs * 0.06)
  return c
}
const MANIFEST = (name) => JSON.stringify({ name, short_name: name, icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }, { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }, { src: '/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }], theme_color: '#ffffff', background_color: '#ffffff', display: 'standalone' }, null, 2)
async function faviconSet(src, o) {
  const files = []
  const ico = await Promise.all([16, 32, 48].map(async (s) => ({ size: s, bytes: await pngBytes(iconCanvas(src, s, { pad: o.pad, bg: o.bgOn ? o.bg : null, radius: o.r })) })))
  files.push({ name: 'favicon.ico', data: icoFile(ico) })
  for (const [n, s, opt] of [['favicon-16x16.png', 16], ['favicon-32x32.png', 32], ['apple-touch-icon.png', 180, { bg: o.bgOn ? o.bg : '#ffffff', radius: 0 }], ['android-chrome-192x192.png', 192], ['android-chrome-512x512.png', 512], ['maskable-512x512.png', 512, { pad: 12 + o.pad, bg: o.bg || '#ffffff', radius: 0 }]]) files.push({ name: n, data: await canvasBlob(iconCanvas(src, s, { pad: o.pad, bg: o.bgOn ? o.bg : null, radius: o.r, ...(opt as object) })) })
  files.push({ name: 'site.webmanifest', data: MANIFEST(o.name || 'App') })
  const html = `<link rel="icon" href="/favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">`
  files.push({ name: 'einbinden.html', data: html })
  return { files, html }
}
function IconPreview({ src, o }: any) {
  const sizes = [16, 32, 48, 64, 128, 180]
  const urls = useMemo(() => sizes.map((s) => iconCanvas(src, s, { pad: o.pad, bg: o.bgOn ? o.bg : null, radius: o.r }).toDataURL()), [src, o.pad, o.bg, o.bgOn, o.r]) // eslint-disable-line
  return <div className="icon-prev">{sizes.map((s, i) => <figure key={s}><img src={urls[i]} width={Math.min(s, 96)} height={Math.min(s, 96)} style={{ imageRendering: s <= 32 ? 'pixelated' : 'auto' }} alt="" /><figcaption>{s}px</figcaption></figure>)}
    <figure className="tab-prev"><div><img src={urls[1]} width={16} height={16} alt="" /> {o.name || 'Meine Seite'}</div><figcaption>Browser-Tab</figcaption></figure></div>
}
const ICO_OPTS = [{ k: 'pad', l: 'Innenabstand', t: 'range', v: 0, min: 0, max: 30, unit: ' %' }, { k: 'bgOn', l: 'Hintergrund', t: 'check' }, { k: 'bg', l: 'Hintergrundfarbe', t: 'color', v: '#ffffff', if: (o) => o.bgOn }, { k: 'r', l: 'Eckenradius', t: 'range', v: 18, min: 0, max: 50, unit: ' %', if: (o) => o.bgOn }]
const APP_SIZES = { ios: [['AppIcon-20@2x.png', 40], ['AppIcon-20@3x.png', 60], ['AppIcon-29@2x.png', 58], ['AppIcon-29@3x.png', 87], ['AppIcon-40@2x.png', 80], ['AppIcon-40@3x.png', 120], ['AppIcon-60@2x.png', 120], ['AppIcon-60@3x.png', 180], ['AppIcon-76.png', 76], ['AppIcon-76@2x.png', 152], ['AppIcon-83.5@2x.png', 167], ['AppIcon-1024.png', 1024]], android: [['mipmap-mdpi/ic_launcher.png', 48], ['mipmap-hdpi/ic_launcher.png', 72], ['mipmap-xhdpi/ic_launcher.png', 96], ['mipmap-xxhdpi/ic_launcher.png', 144], ['mipmap-xxxhdpi/ic_launcher.png', 192], ['playstore-icon.png', 512]] }

/* ── Muster & Hintergründe ── */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
function meshGradient(W, H, cols, seed, blurK = 1) {
  const c = newCanvas(W, H), g = c.getContext('2d'), r = rng(seed)
  g.fillStyle = cols[0]; g.fillRect(0, 0, W, H)
  const R = Math.max(W, H)
  cols.forEach((col, i) => { for (let k = 0; k < 2; k++) { const x = r() * W, y = r() * H, rad = R * (0.35 + r() * 0.45), [a, b, cc] = fx.hexToRgb(col), gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${a},${b},${cc},${i ? 0.9 : 1})`); gr.addColorStop(1, `rgba(${a},${b},${cc},0)`); g.fillStyle = gr; g.fillRect(0, 0, W, H) } })
  if (blurK) fx.blur(c, (R / 30) * blurK)
  return c
}
function noiseTex(W, H, o) {
  const c = newCanvas(W, H), d = new ImageData(W, H), a = d.data, r = rng(o.seed), [br, bg, bb] = fx.hexToRgb(o.base), amt = o.amt
  const scale = Math.max(1, +o.scale)
  const gw = Math.ceil(W / scale) + 1, grid = new Float32Array(gw * (Math.ceil(H / scale) + 1)).map(() => r() - 0.5)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = x / scale, gy = y / scale, x0 = gx | 0, y0 = gy | 0, fx0 = gx - x0, fy0 = gy - y0
    const v = scale > 1 ? (grid[y0 * gw + x0] * (1 - fx0) + grid[y0 * gw + x0 + 1] * fx0) * (1 - fy0) + (grid[(y0 + 1) * gw + x0] * (1 - fx0) + grid[(y0 + 1) * gw + x0 + 1] * fx0) * fy0 : r() - 0.5
    const n = v * amt * 2, i = (y * W + x) * 4
    if (o.mono) { a[i] = br + n; a[i + 1] = bg + n; a[i + 2] = bb + n } else { a[i] = br + (r() - 0.5) * amt * 2; a[i + 1] = bg + (r() - 0.5) * amt * 2; a[i + 2] = bb + (r() - 0.5) * amt * 2 }
    a[i + 3] = o.alpha ? Math.min(255, Math.abs(n) * 4) : 255
  }
  c.getContext('2d').putImageData(d, 0, 0); return c
}
const PATTERNS = ['Punkte', 'Raster', 'Streifen', 'Diagonal', 'Karo', 'Wellen', 'Dreiecke', 'Kreuze', 'Hexagon', 'Zickzack', 'Ringe', 'Konfetti']
function drawPattern(W, H, o) {
  const c = newCanvas(W, H), g = c.getContext('2d'), s = +o.size, fg = o.fg, lw = +o.lw, r = rng(o.seed || 7)
  g.fillStyle = o.bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = lw
  const p = o.pattern
  if (p === 'Punkte') for (let y = s / 2; y < H + s; y += s) for (let x = ((y / s) % 2 ? s : s / 2); x < W + s; x += s) { g.beginPath(); g.arc(x, y, lw * 1.5, 0, Math.PI * 2); g.fill() }
  else if (p === 'Raster') { for (let x = 0; x < W; x += s) g.fillRect(x, 0, lw, H); for (let y = 0; y < H; y += s) g.fillRect(0, y, W, lw) }
  else if (p === 'Streifen') for (let x = 0; x < W; x += s) g.fillRect(x, 0, s / 2, H)
  else if (p === 'Diagonal') { g.beginPath(); for (let x = -H; x < W; x += s) { g.moveTo(x, H); g.lineTo(x + H, 0) } g.stroke() }
  else if (p === 'Karo') for (let y = 0; y < H; y += s) for (let x = ((y / s) % 2 ? s : 0); x < W; x += s * 2) g.fillRect(x, y, s, s)
  else if (p === 'Wellen') { g.beginPath(); for (let y = 0; y < H + s; y += s / 1.5) { g.moveTo(0, y); for (let x = 0; x <= W; x += 4) g.lineTo(x, y + Math.sin((x / s) * Math.PI * 2) * s * 0.2) } g.stroke() }
  else if (p === 'Dreiecke') for (let y = 0; y < H; y += s) for (let x = ((y / s) % 2 ? -s / 2 : 0); x < W + s; x += s) { g.beginPath(); g.moveTo(x, y + s); g.lineTo(x + s / 2, y); g.lineTo(x + s, y + s); g.closePath(); g.globalAlpha = 0.35 + r() * 0.65; g.fill(); g.globalAlpha = 1 }
  else if (p === 'Kreuze') { g.beginPath(); for (let y = s / 2; y < H + s; y += s) for (let x = s / 2; x < W + s; x += s) { g.moveTo(x - s * 0.15, y); g.lineTo(x + s * 0.15, y); g.moveTo(x, y - s * 0.15); g.lineTo(x, y + s * 0.15) } g.stroke() }
  else if (p === 'Hexagon') { const h = s * Math.sqrt(3) / 2; g.beginPath(); for (let y = 0, row = 0; y < H + s; y += h, row++) for (let x = row % 2 ? s * 0.75 : 0; x < W + s; x += s * 1.5) { for (let k = 0; k <= 6; k++) { const a = (Math.PI / 3) * k, px = x + (s / 2) * Math.cos(a), py = y + (s / 2) * Math.sin(a); k ? g.lineTo(px, py) : g.moveTo(px, py) } } g.stroke() }
  else if (p === 'Zickzack') { g.beginPath(); for (let y = 0; y < H + s; y += s / 2) { g.moveTo(0, y); for (let x = 0; x <= W + s; x += s / 2) g.lineTo(x, y + ((x / (s / 2)) % 2 ? s / 4 : 0)) } g.stroke() }
  else if (p === 'Ringe') for (let y = 0; y < H + s; y += s) for (let x = 0; x < W + s; x += s) { g.beginPath(); g.arc(x, y, s * 0.35, 0, Math.PI * 2); g.stroke() }
  else if (p === 'Konfetti') for (let k = 0; k < (W * H) / (s * s) * 1.5; k++) { g.save(); g.translate(r() * W, r() * H); g.rotate(r() * Math.PI); g.globalAlpha = 0.5 + r() * 0.5; g.fillRect(-lw * 2, -lw / 2 - 1, lw * 4, lw + 2); g.restore() }
  return c
}
const CSS_PAT = {
  Punkte: (o) => `background-color: ${o.bg};\nbackground-image: radial-gradient(${o.fg} ${o.lw}px, transparent ${+o.lw + 0.5}px);\nbackground-size: ${o.size}px ${o.size}px;`,
  Raster: (o) => `background-color: ${o.bg};\nbackground-image: linear-gradient(${o.fg} ${o.lw}px, transparent ${o.lw}px), linear-gradient(90deg, ${o.fg} ${o.lw}px, transparent ${o.lw}px);\nbackground-size: ${o.size}px ${o.size}px;`,
  Streifen: (o) => `background: repeating-linear-gradient(90deg, ${o.fg} 0 ${o.size / 2}px, ${o.bg} ${o.size / 2}px ${o.size}px);`,
  Diagonal: (o) => `background: repeating-linear-gradient(45deg, ${o.fg} 0 ${o.lw}px, ${o.bg} ${o.lw}px ${o.size / 2}px);`,
  Karo: (o) => `background-color: ${o.bg};\nbackground-image: conic-gradient(${o.fg} 25%, transparent 0 50%, ${o.fg} 0 75%, transparent 0);\nbackground-size: ${o.size * 2}px ${o.size * 2}px;`,
  Zickzack: (o) => `background-color: ${o.bg};\nbackground-image: linear-gradient(135deg, ${o.fg} 25%, transparent 25%), linear-gradient(225deg, ${o.fg} 25%, transparent 25%), linear-gradient(45deg, ${o.fg} 25%, transparent 25%), linear-gradient(315deg, ${o.fg} 25%, ${o.bg} 25%);\nbackground-position: ${o.size / 2}px 0, ${o.size / 2}px 0, 0 0, 0 0;\nbackground-size: ${o.size}px ${o.size}px;`,
  Kreuze: (o) => `background-color: ${o.bg};\nbackground-image: radial-gradient(circle, transparent 20%, ${o.bg} 20%, ${o.bg} 80%, transparent 80%, transparent), radial-gradient(circle, transparent 20%, ${o.bg} 20%, ${o.bg} 80%, transparent 80%, transparent), linear-gradient(${o.fg} ${o.lw}px, transparent ${o.lw}px), linear-gradient(90deg, ${o.fg} ${o.lw}px, ${o.bg} ${o.lw}px);\nbackground-size: ${o.size}px ${o.size}px;`,
  Ringe: (o) => `background-color: ${o.bg};\nbackground-image: radial-gradient(circle, transparent ${o.size * 0.3}px, ${o.fg} ${o.size * 0.3}px, ${o.fg} ${o.size * 0.3 + +o.lw}px, transparent ${o.size * 0.3 + +o.lw}px);\nbackground-size: ${o.size}px ${o.size}px;`,
  Wellen: (o) => `background-color: ${o.bg};\nbackground-image: radial-gradient(circle at 100% 50%, transparent 20%, ${o.fg} 21%, ${o.fg} 34%, transparent 35%), radial-gradient(circle at 0% 50%, transparent 20%, ${o.fg} 21%, ${o.fg} 34%, transparent 35%);\nbackground-size: ${o.size}px ${o.size * 1.6}px;`,
}
const SIZES = [['1920x1080', 'Full HD 1920×1080'], ['2560x1440', 'QHD 2560×1440'], ['3840x2160', '4K 3840×2160'], ['1170x2532', 'iPhone 1170×2532'], ['1080x1920', 'Story 1080×1920'], ['1200x630', 'Social 1200×630'], ['1500x500', 'Header 1500×500'], ['1080x1080', 'Quadrat 1080×1080']]
const dims = (o) => o.size.split('x').map(Number)

/* ── ASCII ── */
const RAMPS = { Standard: ' .:-=+*#%@', Detailreich: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$", Blöcke: ' ░▒▓█', Punkte: ' ⠁⠃⠇⠏⠟⠿⡿⣿' }
function ascii(c, o) {
  const cols = +o.cols, cw = c.width / cols, ch = cw * 2, rows = Math.max(1, Math.round(c.height / ch)), s = newCanvas(cols, rows), g = s.getContext('2d')
  g.drawImage(c, 0, 0, cols, rows); const d = g.getImageData(0, 0, cols, rows).data, ramp = RAMPS[o.ramp], lines = [], html = []
  for (let y = 0; y < rows; y++) { let l = '', h = ''; for (let x = 0; x < cols; x++) { const i = (y * cols + x) * 4, a = d[i + 3] / 255; let v = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255; v = 1 - (1 - v) * a; if (!o.inv) v = 1 - v; const chx = ramp[Math.min(ramp.length - 1, Math.floor(v * ramp.length))]; l += chx; h += `<span style="color:rgb(${d[i]},${d[i + 1]},${d[i + 2]})">${chx === '<' ? '&lt;' : chx === '>' ? '&gt;' : chx === '&' ? '&amp;' : chx}</span>` } lines.push(l.replace(/\s+$/, '')); html.push(h) }
  return { text: lines.join('\n'), html: `<pre style="font:10px/1 monospace;background:#000;padding:12px">${html.join('\n')}</pre>` }
}

/* ── Einzelne Oberflächen ── */
function useImage() {
  const [st, setSt] = useState<any>(null), [err, setErr] = useState<any>(null)
  const load = async (fs) => { try { const f = fs[0], img = await loadImage(f); setSt({ file: f, img, c: imgToCanvas(img), key: Math.random() }) } catch (e) { setErr(e) } }
  return { ...st, err, load, reset: () => setSt(null), ready: !!st }
}
function ImgHead({ p, extra }: any) { return <div className="pdf-head"><b>{p.file.name}</b><span className="pill">{p.c.width} × {p.c.height} px · {fmtBytes(p.file.size)}</span><span className="sp" />{extra}<button className="btn sm ghost" onClick={p.reset}>Anderes Bild</button></div> }
const ImgDrop = ({ p, label }: any) => <><Drop accept="image/*" onFiles={p.load} label={label || 'Bild wählen oder hierher ziehen'} /><Err e={p.err} /></>

/* Bereich auswählen auf Vorschaubild */
function useStage(c, maxH = 620) {
  const ref = useRef<any>(null), [k, setK] = useState(1)
  useEffect(() => { const f = () => { const w = ref.current?.parentElement?.clientWidth || 800; setK(Math.min(1, (w - 2) / c.width, maxH / c.height)) }; f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [c, maxH])
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [Math.max(0, Math.min(c.width, (e.clientX - r.left) / k)), Math.max(0, Math.min(c.height, (e.clientY - r.top) / k))] }
  return { ref, k, pos }
}
function CanvasImg({ c, k, children, onPointerDown, onPointerMove, onPointerUp, refEl, style }: any) {
  const url = useMemo(() => c.toDataURL('image/png'), [c])
  return <div ref={refEl} className="crop-stage" style={{ width: c.width * k, height: c.height * k, ...style }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}><img src={url} alt="" draggable={false} />{children}</div>
}

/* Zuschneiden */
function Crop() {
  const p = useImage()
  return p.ready ? <CropInner key={p.key} p={p} /> : <ImgDrop p={p} />
}
function CropInner({ p }: any) {
  const c = p.c, [ratio, setRatio] = useState('0'), [r, setR] = useState({ x: c.width * 0.1, y: c.height * 0.1, w: c.width * 0.8, h: c.height * 0.8 })
  const [fmt, setFmt] = useState(p.file.type === 'image/png' ? 'image/png' : 'image/jpeg')
  const st = useStage(c), drag = useRef<any>(null)
  const R = +ratio
  const applyRatio = (v) => { setRatio(v); const q = +v; if (q) { let w = c.width * 0.8, h = w / q; if (h > c.height * 0.8) { h = c.height * 0.8; w = h * q } setR({ x: (c.width - w) / 2, y: (c.height - h) / 2, w, h }) } }
  const down = (e) => { const [x, y] = st.pos(e), h = e.target.dataset.h; drag.current = { h: h || (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h ? 'move' : 'new'), x0: x, y0: y, r0: r }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e) => {
    const d = drag.current; if (!d) return
    const [x, y] = st.pos(e), dx = x - d.x0, dy = y - d.y0, o = d.r0
    let n
    if (d.h === 'move') n = { ...o, x: Math.max(0, Math.min(c.width - o.w, o.x + dx)), y: Math.max(0, Math.min(c.height - o.h, o.y + dy)) }
    else if (d.h === 'new') { n = { x: Math.min(d.x0, x), y: Math.min(d.y0, y), w: Math.abs(dx), h: Math.abs(dy) }; if (R) { n.h = n.w / R; if (y < d.y0) n.y = d.y0 - n.h } }
    else { let { x: X, y: Y, w: W, h: H } = o; if (d.h.includes('e')) W = o.w + dx; if (d.h.includes('s')) H = o.h + dy; if (d.h.includes('w')) { X = o.x + dx; W = o.w - dx } if (d.h.includes('n')) { Y = o.y + dy; H = o.h - dy } if (R) { if (d.h === 'n' || d.h === 's') W = H * R; else H = W / R; if (d.h.includes('n')) Y = o.y + o.h - H } n = { x: X, y: Y, w: W, h: H } }
    n.w = Math.max(8, n.w); n.h = Math.max(8, n.h); n.x = Math.max(0, n.x); n.y = Math.max(0, n.y); n.w = Math.min(n.w, c.width - n.x); n.h = Math.min(n.h, c.height - n.y)
    setR(n)
  }
  const k = st.k
  return (
    <>
      <ImgHead p={p} />
      <Dock>
        <label className="label inline">Format <select value={ratio} onChange={(e) => applyRatio(e.target.value)}>{[['0', 'Frei'], ['1', '1:1'], ['1.3333', '4:3'], ['0.75', '3:4'], ['1.5', '3:2'], ['0.6667', '2:3'], ['1.7778', '16:9'], ['0.5625', '9:16'], ['0.8', '4:5'], ['2', '2:1'], [String(c.width / c.height), 'Original']].map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select></label>
        <label className="label inline">B <input className="sm-in" type="number" style={{ width: 80 }} value={Math.round(r.w)} onChange={(e) => setR({ ...r, w: Math.min(c.width - r.x, +e.target.value || 1), h: R ? (+e.target.value || 1) / R : r.h })} /></label>
        <label className="label inline">H <input className="sm-in" type="number" style={{ width: 80 }} value={Math.round(r.h)} onChange={(e) => setR({ ...r, h: Math.min(c.height - r.y, +e.target.value || 1) })} /></label>
        <select className="sm-in" value={fmt} onChange={(e) => setFmt(e.target.value)}>{FMTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <span className="sp" />
        <button className="btn ghost" onClick={() => setR({ x: 0, y: 0, w: c.width, h: c.height })}>Alles</button>
        <button className="btn p" onClick={() => saveCanvas(fx.crop(c, r.x, r.y, r.w, r.h), baseName(p.file.name) + '-zugeschnitten', fmt)}><Download size={15} /> Zuschneiden & speichern</button>
      </Dock>
      <CanvasImg c={c} k={k} refEl={st.ref} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)}>
        <div className="crop-box" style={{ left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k }}>
          <i className="third" />{['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((h) => <b key={h} data-h={h} className={'hd hd-' + h} />)}
        </div>
      </CanvasImg>
    </>
  )
}

/* Schwärzen / Verpixeln von Bereichen */
function Regions({ def }: any) {
  const p = useImage()
  return p.ready ? <RegionsInner key={p.key} p={p} def={def} /> : <ImgDrop p={p} label="Bild wählen – danach Bereiche markieren" />
}
function RegionsInner({ p, def }: any) {
  const [boxes, setBoxes] = useState([]), [mode, setMode] = useState(def.mode || 'pixel'), [str, setStr] = useState(14), [col, setCol] = useState('#000000')
  const st = useStage(p.c), drag = useRef<any>(null)
  const out = useMemo(() => { const c = fx.clone(p.c), g = c.getContext('2d'); for (const b of boxes) { const n = { x: Math.min(b.x, b.x + b.w), y: Math.min(b.y, b.y + b.h), w: Math.abs(b.w), h: Math.abs(b.h) }; if (n.w < 2 || n.h < 2) continue; const sz = Math.max(4, (Math.min(p.c.width, p.c.height) * str) / 400); if (mode === 'pixel') fx.pixelate(c, sz, n); else if (mode === 'blur') { const t = fx.crop(c, n.x - sz * 2, n.y - sz * 2, n.w + sz * 4, n.h + sz * 4); fx.blur(t, sz); g.save(); g.beginPath(); g.rect(n.x, n.y, n.w, n.h); g.clip(); g.drawImage(t, n.x - sz * 2, n.y - sz * 2); g.restore(); fx.pixelate(c, 2, n) } else { g.fillStyle = col; g.fillRect(n.x, n.y, n.w, n.h) } } return c }, [boxes, mode, str, col, p.c])
  const k = st.k
  return (
    <>
      <ImgHead p={p} />
      <Dock>
        <Tabs tabs={[['pixel', 'Verpixeln'], ['blur', 'Weichzeichnen'], ['box', 'Balken']]} value={mode} onChange={setMode} />
        {mode !== 'box' ? <label className="label inline">Stärke <input type="range" min={2} max={60} value={str} onChange={(e) => setStr(+e.target.value)} /></label> : <label className="label inline">Farbe <input type="color" value={col} onChange={(e) => setCol(e.target.value)} /></label>}
        <span className="note">{boxes.length} Bereiche · ziehen zum Markieren</span><span className="sp" />
        <button className="btn ghost" disabled={!boxes.length} onClick={() => setBoxes((b) => b.slice(0, -1))}><Undo2 size={15} /> Rückgängig</button>
        <button className="btn p" disabled={!boxes.length} onClick={() => saveCanvas(out, baseName(p.file.name) + '-anonym', p.file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92)}><Download size={15} /> Speichern</button>
      </Dock>
      {mode === 'blur' && <p className="note" style={{ marginBottom: 8 }}>Tipp: Für Text sind Balken am sichersten – starke Unschärfe kann teils zurückgerechnet werden.</p>}
      <CanvasImg c={out} k={k} refEl={st.ref} style={{ cursor: 'crosshair' }}
        onPointerDown={(e) => { const [x, y] = st.pos(e); drag.current = boxes.length; setBoxes((b) => [...b, { x, y, w: 0, h: 0 }]); e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => { if (drag.current == null) return; const [x, y] = st.pos(e); setBoxes((b) => b.map((r, i) => (i === drag.current ? { ...r, w: x - r.x, h: y - r.y } : r))) }}
        onPointerUp={() => { drag.current = null; setBoxes((b) => b.filter((r) => Math.abs(r.w) > 3 && Math.abs(r.h) > 3)) }} />
      <p className="note">Das gespeicherte Bild enthält keine Metadaten (EXIF/GPS) mehr.</p>
    </>
  )
}

/* Wasserzeichen entfernen: Fläche übermalen, aus der Umgebung auffüllen */
function WatermarkRemover() {
  const p = useImage()
  return p.ready ? <WmInner key={p.key} p={p} /> : <ImgDrop p={p} label="Bild wählen – danach die Markierung übermalen" />
}
function WmInner({ p }: any) {
  const [img, setImg] = useState(p.c), [size, setSize] = useState(24), [hist, setHist] = useState([])
  const mask = useRef<any>(null), paint = useRef<any>(null), drag = useRef(false)
  const st = useStage(img)
  useEffect(() => { const m = newCanvas(img.width, img.height); mask.current = m; const v = paint.current; if (v) { v.width = img.width; v.height = img.height } }, [img])
  const dot = (e) => {
    const [x, y] = st.pos(e), r = size / st.k / 2
    for (const c of [mask.current, paint.current]) { const g = c.getContext('2d'); g.fillStyle = c === paint.current ? 'rgba(220,38,38,.45)' : '#fff'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill() }
  }
  const clear = () => { mask.current.getContext('2d').clearRect(0, 0, img.width, img.height); paint.current.getContext('2d').clearRect(0, 0, img.width, img.height) }
  const apply = () => {
    const m = fx.getData(mask.current).data, sel = new Uint8Array(img.width * img.height)
    let any = 0
    for (let i = 0; i < sel.length; i++) if (m[i * 4 + 3] > 0) { sel[i] = 1; any = 1 }
    if (!any) return
    const out = fx.clone(img), d = fx.getData(out)
    fx.inpaint(d.data, img.width, img.height, sel)
    fx.ctx(out).putImageData(d, 0, 0)
    setHist((h) => [...h, img]); setImg(out)
  }
  return (
    <>
      <ImgHead p={p} />
      <Dock>
        <label className="label inline">Pinsel <input type="range" min={6} max={120} value={size} onChange={(e) => setSize(+e.target.value)} /></label>
        <button className="btn ghost" onClick={clear}>Markierung löschen</button>
        <button className="btn ghost" disabled={!hist.length} onClick={() => { setImg(hist[hist.length - 1]); setHist((h) => h.slice(0, -1)) }}><Undo2 size={15} /> Rückgängig</button>
        <span className="sp" />
        <button className="btn" onClick={apply}>Auffüllen</button>
        <button className="btn p" disabled={!hist.length} onClick={() => saveCanvas(img, baseName(p.file.name) + '-bereinigt', p.file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92)}><Download size={15} /> Speichern</button>
      </Dock>
      <CanvasImg c={img} k={st.k} refEl={st.ref} style={{ cursor: 'crosshair', touchAction: 'none' }}
        onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); dot(e) }}
        onPointerMove={(e) => { if (drag.current) dot(e) }}
        onPointerUp={() => { drag.current = false }}>
        <canvas ref={paint} className="wm-paint" aria-hidden="true" />
      </CanvasImg>
      <p className="note">Markierung übermalen, dann „Auffüllen“. Funktioniert am besten bei kleinen Marken auf ruhigem Hintergrund. Nur für eigene Bilder verwenden.</p>
    </>
  )
}

/* Komprimieren mit Live-Vorschau */
function Compress() {
  const p = useImage()
  return p.ready ? <CompressInner key={p.key} p={p} /> : <ImgDrop p={p} />
}
function CompressInner({ p }: any) {
  const [fmt, setFmt] = useState('image/webp'), [q, setQ] = useState(75), [max, setMax] = useState(0), [res, setRes] = useState<any>(null), [split, setSplit] = useState(50)
  const dq = useDebounced(q, 150)
  useEffect(() => { let dead = false; (async () => { let c = p.c; if (max && Math.max(c.width, c.height) > max) { const s = max / Math.max(c.width, c.height); c = fx.resize(c, c.width * s, c.height * s) } if (fmt === 'image/jpeg') { const o = newCanvas(c.width, c.height), g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); c = o } const b = await canvasBlob(c, fmt, dq / 100); if (!dead) setRes({ blob: b, url: URL.createObjectURL(b), w: c.width, h: c.height }) })(); return () => { dead = true } }, [fmt, dq, max, p.c])
  const saved = res ? 1 - res.blob.size / p.file.size : 0
  const orig = useMemo(() => URL.createObjectURL(p.file), [p.file])
  return (
    <>
      <ImgHead p={p} />
      <div className="box">
        <Dock>
          <label className="label inline">Format <select value={fmt} onChange={(e) => setFmt(e.target.value)}>{[...FMTS, ['image/avif', 'AVIF']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {fmt !== 'image/png' && <label className="label inline">Qualität {q} % <input type="range" min={5} max={100} value={q} onChange={(e) => setQ(+e.target.value)} /></label>}
          <label className="label inline">Max. Kante <select value={max} onChange={(e) => setMax(+e.target.value)}><option value={0}>Original</option>{[3840, 2560, 1920, 1280, 800].map((v) => <option key={v} value={v}>{v} px</option>)}</select></label>
          {res && <button className="btn p" onClick={() => download(res.blob, `${baseName(p.file.name)}-komprimiert.${EXT[res.blob.type] || 'img'}`)}><Download size={15} /> Speichern</button>}
        </Dock>
        {res && <div className="cmp-stats"><div><span>Vorher</span><b>{fmtBytes(p.file.size)}</b></div><div className="arr">→</div><div><span>Nachher</span><b>{fmtBytes(res.blob.size)}</b></div><div className={saved > 0 ? 'good' : 'bad'}><span>Ersparnis</span><b>{saved > 0 ? '−' : '+'}{fmtN(Math.abs(saved) * 100, 1)} %</b></div></div>}
        {res && res.blob.type !== fmt && <p className="note bad">Dieser Browser kann {fmt.split('/')[1].toUpperCase()} nicht erzeugen – es wurde PNG verwendet.</p>}
      </div>
      {res && <div className="ba" style={{ aspectRatio: `${res.w}/${res.h}` }}>
        <img src={res.url} alt="Nachher" /><div className="ba-top" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}><img src={orig} alt="Vorher" /></div>
        <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Vergleich" /><i style={{ left: split + '%' }} /><span className="ba-l">Original</span><span className="ba-r">Komprimiert</span>
      </div>}
    </>
  )
}

/* Bilder vergleichen */
function Compare() {
  const a = useImage(), b = useImage()
  const [mode, setMode] = useState('slider'), [split, setSplit] = useState(50), [op, setOp] = useState(50)
  const diff = useMemo(() => { if (!a.ready || !b.ready) return null; const W = a.c.width, H = a.c.height, bb = fx.resize(b.c, W, H), A = fx.getData(a.c).data, B = fx.getData(bb).data, o = newCanvas(W, H), d = new ImageData(W, H); let n = 0; for (let i = 0; i < A.length; i += 4) { const dd = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); const l = (A[i] + A[i + 1] + A[i + 2]) / 3; if (dd > 30) { n++; d.data[i] = 255; d.data[i + 1] = 40; d.data[i + 2] = 80 } else { d.data[i] = d.data[i + 1] = d.data[i + 2] = 255 - (255 - l) * 0.3 } d.data[i + 3] = 255 } o.getContext('2d').putImageData(d, 0, 0); return { c: o, pct: n / (W * H), url: o.toDataURL() } }, [a.c, b.c]) // eslint-disable-line
  if (!a.ready || !b.ready) return <div className="two"><div>{a.ready ? <ImgHead p={a} /> : <ImgDrop p={a} label="Bild A (vorher)" />}</div><div>{b.ready ? <ImgHead p={b} /> : <ImgDrop p={b} label="Bild B (nachher)" />}</div></div>
  const ua = a.c.toDataURL(), ub = b.c.toDataURL()
  return (
    <>
      <ImgHead p={a} /><ImgHead p={b} />
      <div className="row" style={{ marginBottom: 10 }}><Tabs tabs={[['slider', 'Schieberegler'], ['side', 'Nebeneinander'], ['fade', 'Überblenden'], ['diff', 'Unterschiede']]} value={mode} onChange={setMode} /><span className="sp" />{diff && <span className="pill">{fmtN(diff.pct * 100, 2)} % der Pixel unterschiedlich</span>}{(a.c.width !== b.c.width || a.c.height !== b.c.height) && <span className="note">Größen unterscheiden sich – B wird auf A skaliert.</span>}</div>
      {mode === 'slider' && <div className="ba" style={{ aspectRatio: `${a.c.width}/${a.c.height}` }}><img src={ub} alt="B" /><div className="ba-top" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}><img src={ua} alt="A" /></div><input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Vergleich" /><i style={{ left: split + '%' }} /><span className="ba-l">A</span><span className="ba-r">B</span></div>}
      {mode === 'side' && <div className="two"><img src={ua} alt="A" style={{ width: '100%' }} /><img src={ub} alt="B" style={{ width: '100%' }} /></div>}
      {mode === 'fade' && <><input type="range" min={0} max={100} value={op} onChange={(e) => setOp(+e.target.value)} style={{ width: 300 }} /><div className="ba" style={{ aspectRatio: `${a.c.width}/${a.c.height}` }}><img src={ua} alt="A" /><div className="ba-top" style={{ opacity: op / 100 }}><img src={ub} alt="B" /></div></div></>}
      {mode === 'diff' && diff && <><img src={diff.url} alt="Unterschiede" style={{ width: '100%', border: '1px solid var(--line)' }} /><button className="btn" onClick={() => saveCanvas(diff.c, 'unterschiede')}><Download size={14} /> Unterschiedsbild speichern</button></>}
    </>
  )
}

/* Betrachter */
function Viewer() {
  const [list, setList] = useState([]), [i, setI] = useState(0), [z, setZ] = useState(0), [rot, setRot] = useState(0), [fl, setFl] = useState(false), [off, setOff] = useState([0, 0])
  const urls = useMemo(() => list.map((f) => URL.createObjectURL(f)), [list]), drag = useRef<any>(null), box = useRef<any>(null)
  const go = (d) => { setI((x) => (x + d + list.length) % list.length); setZ(0); setRot(0); setFl(false); setOff([0, 0]) }
  useEffect(() => { const k = (e) => { if (!list.length || /input|textarea/i.test(e.target.tagName)) return; if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1) } else if (e.key === 'ArrowLeft') go(-1); else if (e.key === '+' || e.key === '=') setZ((v) => v + 1); else if (e.key === '-') setZ((v) => v - 1); else if (e.key === '0') { setZ(0); setOff([0, 0]) } else if (e.key === 'r') setRot((r) => r + 90); else if (e.key === 'h') setFl((f) => !f); else if (e.key === 'f') box.current?.requestFullscreen?.() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) })
  if (!list.length) return <Drop accept="image/*" multiple onFiles={(fs) => { setList(fs); setI(0) }} label="Bilder oder einen ganzen Stapel ablegen" />
  const s = Math.pow(1.25, z)
  return (
    <>
      <div className="pe-bar box">
        <button className="pe-tool" onClick={() => go(-1)}><ChevronLeft size={17} /></button><span>{i + 1} / {list.length}</span><button className="pe-tool" onClick={() => go(1)}><ChevronRight size={17} /></button>
        <span className="pe-sep" /><button className="pe-tool" onClick={() => setZ(z - 1)}><ZoomOut size={17} /></button><span className="pill">{Math.round(s * 100)} %</span><button className="pe-tool" onClick={() => setZ(z + 1)}><ZoomIn size={17} /></button>
        <button className="pe-tool" onClick={() => setRot(rot + 90)} title="Drehen (R)"><RotateCw size={17} /></button><button className="pe-tool" onClick={() => setFl(!fl)} title="Spiegeln (H)"><FlipHorizontal size={17} /></button><button className="pe-tool" onClick={() => box.current?.requestFullscreen?.()} title="Vollbild (F)"><Maximize size={17} /></button>
        <span className="sp" /><span className="note">{list[i].name} · {fmtBytes(list[i].size)}</span><button className="btn sm ghost" onClick={() => setList([])}>Schließen</button>
      </div>
      <div ref={box} className="iv-stage" onWheel={(e) => { e.preventDefault(); setZ((v) => v + (e.deltaY < 0 ? 0.5 : -0.5)) }}
        onPointerDown={(e) => { drag.current = [e.clientX - off[0], e.clientY - off[1]]; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={(e) => drag.current && setOff([e.clientX - drag.current[0], e.clientY - drag.current[1]])} onPointerUp={() => (drag.current = null)}>
        <img src={urls[i]} alt={list[i].name} draggable={false} style={{ transform: `translate(${off[0]}px, ${off[1]}px) scale(${s * (fl ? -1 : 1)}, ${s}) rotate(${rot * (fl ? -1 : 1)}deg)` }} />
      </div>
      <div className="iv-strip">{urls.map((u, k) => <button type="button" key={k} className={k === i ? 'on' : ''} aria-label={`Bild ${k + 1}`} aria-current={k === i || undefined} onClick={() => { setI(k); setZ(0); setOff([0, 0]) }}><img src={u} alt="" /></button>)}</div>
      <p className="note">Tasten: ← → blättern, + / − zoomen, 0 zurücksetzen, R drehen, H spiegeln, F Vollbild. Mausrad zoomt, Ziehen verschiebt.</p>
    </>
  )
}

/* Farben extrahieren */
function Colors({ def }: any) {
  const p = useImage(), [n, setN] = useState(def.palette ? 5 : 8), [fmt, setFmt] = useState('css')
  const cols = useMemo(() => (p.ready ? fx.dominantColors(p.c, n) : []), [p.c, n]) // eslint-disable-line
  if (!p.ready) return <ImgDrop p={p} />
  const hex = cols.map((x) => fx.rgbHex(x.rgb))
  const names = hex.map((_, i) => (def.palette ? ['primary', 'secondary', 'accent', 'muted', 'highlight', 'extra-1', 'extra-2', 'extra-3', 'extra-4', 'extra-5', 'extra-6', 'extra-7'][i] : `farbe-${i + 1}`))
  const code = fmt === 'css' ? `:root {\n${hex.map((h, i) => `  --${names[i]}: ${h};`).join('\n')}\n}` : fmt === 'scss' ? hex.map((h, i) => `$${names[i]}: ${h};`).join('\n') : fmt === 'tw' ? `colors: {\n${hex.map((h, i) => `  '${names[i]}': '${h}',`).join('\n')}\n}` : JSON.stringify(Object.fromEntries(hex.map((h, i) => [names[i], h])), null, 2)
  const sw = () => { const c = newCanvas(200 * hex.length, 260), g = c.getContext('2d'); hex.forEach((h, i) => { g.fillStyle = h; g.fillRect(i * 200, 0, 200, 200); g.fillStyle = '#fff'; g.fillRect(i * 200, 200, 200, 60); g.fillStyle = '#111'; g.font = '600 22px ui-monospace, monospace'; g.fillText(h.toUpperCase(), i * 200 + 20, 238) }); return c }
  return (
    <>
      <ImgHead p={p} />
      <div className="two">
        <img src={p.c.toDataURL('image/jpeg', 0.8)} alt="" style={{ width: '100%', borderRadius: 10 }} />
        <div>
          <label className="label inline" style={{ marginBottom: 10 }}>Anzahl <input type="range" min={2} max={12} value={n} onChange={(e) => setN(+e.target.value)} /> {n}</label>
          <div className="swatches">{cols.map((x, i) => { const h = hex[i], c = { r: x.rgb[0], g: x.rgb[1], b: x.rgb[2] }, hsl = rgbToHsl(c); return <button key={i} className="swatch" onClick={() => navigator.clipboard?.writeText(h).then(() => toast(h + ' kopiert'))}><i style={{ background: h }} /><b>{h.toUpperCase()}</b><span>rgb({x.rgb.join(', ')})</span><span>hsl({Math.round(hsl.h)}, {Math.round(hsl.s)}%, {Math.round(hsl.l)}%)</span><span>{fmtN(x.share * 100, 1)} %</span></button> })}</div>
          <div className="palette-bar">{cols.map((x, i) => <i key={i} style={{ background: hex[i], flex: x.share }} />)}</div>
          <div className="row" style={{ margin: '12px 0 6px' }}><Tabs tabs={[['css', 'CSS'], ['scss', 'SCSS'], ['tw', 'Tailwind'], ['json', 'JSON']]} value={fmt} onChange={setFmt} /><span className="sp" /><CopyBtn text={code} /><button className="btn sm" onClick={() => saveCanvas(sw(), 'palette')}><Download size={14} /> Palette als PNG</button></div>
          <pre className="code">{code}</pre>
        </div>
      </div>
    </>
  )
}

/* Abmessungen */
function Dimensions() {
  const [rows, setRows] = useState([])
  const add = async (fs) => setRows(await Promise.all(fs.map(async (f) => { const img = await loadImage(f), w = img.naturalWidth, h = img.naturalHeight, g = (a, b) => (b ? g(b, a % b) : a), d = g(w, h); return [f.name, `${w} × ${h}`, `${w / d}:${h / d}${w / d > 50 ? ` (≈ ${fmtN(w / h, 3)}:1)` : ''}`, fmtN((w * h) / 1e6, 2) + ' MP', w > h ? 'Quer' : w < h ? 'Hoch' : 'Quadrat', fmtBytes(f.size), `${fmtN(w / 300 * 2.54, 1)} × ${fmtN(h / 300 * 2.54, 1)} cm`] })))
  return <><Drop accept="image/*" multiple onFiles={add} small={rows.length > 0} />{rows.length > 0 && <><div style={{ height: 12 }} /><Table head={['Datei', 'Pixel', 'Seitenverhältnis', 'Megapixel', 'Ausrichtung', 'Größe', 'Druck bei 300 dpi']} rows={rows} /></>}</>
}

/* Base64 */
function Base64() {
  const [r, setR] = useState<any>(null), [mode, setMode] = useState('uri')
  const add = async (fs) => { const f = fs[0], uri = await readDataURL(f), img = await loadImage(f); setR({ f, uri, w: img.naturalWidth, h: img.naturalHeight }) }
  const out = !r ? '' : mode === 'uri' ? r.uri : mode === 'raw' ? r.uri.split(',')[1] : mode === 'img' ? `<img src="${r.uri}" width="${r.w}" height="${r.h}" alt="">` : mode === 'css' ? `background-image: url("${r.uri}");` : `![${r.f.name}](${r.uri})`
  return <><Drop accept="image/*" onFiles={add} small={!!r} />{r && <><div className="row" style={{ margin: '12px 0' }}><Tabs tabs={[['uri', 'Data-URI'], ['raw', 'Nur Base64'], ['img', 'HTML <img>'], ['css', 'CSS'], ['md', 'Markdown']]} value={mode} onChange={setMode} /><span className="sp" /><span className="note">{fmtBytes(r.f.size)} → {fmtBytes(out.length)} Text (+{fmtN((out.length / r.f.size - 1) * 100, 0)} %)</span></div>{r.f.size > 100000 && <p className="note bad">Tipp: Base64 lohnt sich vor allem für kleine Bilder (Icons unter ~10 KB).</p>}<Out text={out} name={baseName(r.f.name) + '.txt'} /><img src={r.uri} alt="" style={{ maxWidth: 200, marginTop: 10, borderRadius: 8 }} /></>}</>
}

/* Bilderteiler */
async function splitSave(res, o, imgs) {
  const c = imgs[0].c, cols = +o.cols, rows = +o.rows, w = c.width / cols, h = c.height / rows, files = []
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) files.push({ name: `${baseName(imgs[0].file.name)}-${y + 1}-${x + 1}.${EXT[o._fmt]}`, data: await canvasBlob(fx.crop(c, x * w, y * h, w, h), o._fmt, 0.92) })
  if (o.ig) files.reverse().forEach((f, i) => (f.name = `${String(i + 1).padStart(2, '0')}-${f.name}`))
  await zipAndDownload(files, baseName(imgs[0].file.name) + '-kacheln.zip')
}

/* Sprite-Sheet */
function spriteSheet(imgs, o) {
  const pad = +o.pad, cs = imgs.map((x) => (o.size ? fx.resize(x.c, ...fitBox(x.c, +o.size)) : x.c))
  const cols = o.cols ? +o.cols : Math.ceil(Math.sqrt(cs.length)), cw = Math.max(...cs.map((c) => c.width)), ch = Math.max(...cs.map((c) => c.height))
  const rows = Math.ceil(cs.length / cols), out = newCanvas(cols * (cw + pad) + pad, rows * (ch + pad) + pad), g = out.getContext('2d'), map: Record<string, any> = {}
  cs.forEach((c, i) => { const x = pad + (i % cols) * (cw + pad), y = pad + Math.floor(i / cols) * (ch + pad); g.drawImage(c, x, y); map[baseName(imgs[i].file.name).replace(/[^\w-]+/g, '-').toLowerCase()] = { x, y, w: c.width, h: c.height } })
  const css = `.sprite { background-image: url('sprite.png'); background-repeat: no-repeat; display: inline-block; }\n` + Object.entries(map).map(([k, v]) => `.sprite-${k} { width: ${v.w}px; height: ${v.h}px; background-position: -${v.x}px -${v.y}px; }`).join('\n')
  const json = JSON.stringify({ frames: Object.fromEntries(Object.entries(map).map(([k, v]) => [k, { frame: v }])), meta: { image: 'sprite.png', size: { w: out.width, h: out.height } } }, null, 2)
  return { canvas: out, css, json, node: <><pre className="code" style={{ maxHeight: 200 }}>{css}</pre></> }
}
const fitBox = (c, s): [number, number] => { const k = s / Math.max(c.width, c.height); return [c.width * k, c.height * k] }

/* Stapel-Verarbeitung */
function Batch() {
  const [files, setFiles] = useState([])
  const spec = [{ k: 'resize', l: 'Größe ändern', t: 'check', v: true }, { k: 'long', l: 'Lange Seite max. (px)', t: 'number', v: 1920, if: (o) => o.resize }, { k: 'fmt', l: 'Format', t: 'select', v: 'image/webp', o: [['keep', 'Beibehalten'], ...FMTS, ['image/avif', 'AVIF']] }, { k: 'q', l: 'Qualität', t: 'range', v: 82, min: 10, max: 100, unit: ' %' }, { k: 'prefix', l: 'Präfix', v: '', ph: 'optional' }, { k: 'suffix', l: 'Suffix', v: '-web' }, { k: 'num', l: 'Durchnummerieren', t: 'check' }]
  const [o, set] = useForm(spec)
  const [res, setRes] = useState<any>(null), [prog, setProg] = useState(0)
  const { busy, err, run } = useRun()
  const go = () => run(async () => {
    const out = [], rows = []; let before = 0, after = 0
    for (let i = 0; i < files.length; i++) {
      setProg(i / files.length); const f = files[i], img = await loadImage(f); let c = imgToCanvas(img)
      if (o.resize && Math.max(c.width, c.height) > +o.long) { const k = +o.long / Math.max(c.width, c.height); c = fx.resize(c, c.width * k, c.height * k) }
      const t = o.fmt === 'keep' ? (['image/jpeg', 'image/webp', 'image/png'].includes(f.type) ? f.type : 'image/png') : o.fmt
      if (t === 'image/jpeg') { const b = newCanvas(c.width, c.height), g = b.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, b.width, b.height); g.drawImage(c, 0, 0); c = b }
      const blob = await canvasBlob(c, t, o.q / 100), name = `${o.prefix}${o.num ? String(i + 1).padStart(3, '0') : baseName(f.name)}${o.suffix}.${EXT[blob.type] || 'png'}`
      out.push({ name, data: blob }); rows.push([f.name, name, `${c.width}×${c.height}`, fmtBytes(f.size), fmtBytes(blob.size)]); before += f.size; after += blob.size
    }
    setProg(1); await zipAndDownload(out, 'yomi-bilder.zip'); setRes({ rows, before, after })
  })
  return (
    <>
      <Drop accept="image/*" multiple dir onFiles={(fs) => { setFiles((a) => [...a, ...fs.filter((f) => f.type.startsWith('image/'))]); setRes(null) }} small={files.length > 0} label="Bilder oder einen Ordner ablegen" />
      {files.length > 0 && <div className="box" style={{ marginTop: 12 }}><p style={{ marginBottom: 10 }}><b>{files.length} Bilder</b> · {fmtBytes(files.reduce((a, f) => a + f.size, 0))}</p><Form spec={spec} vals={o} set={set} /><div className="row"><RunBtn busy={busy} onClick={go}>Verarbeiten & ZIP laden</RunBtn><button className="btn ghost" onClick={() => setFiles([])}>Leeren</button></div>{busy && <div className="progress"><div style={{ width: prog * 100 + '%' }} /><span>{Math.round(prog * 100)} %</span></div>}</div>}
      <Err e={err} />
      {res && <><KV items={[['Vorher', fmtBytes(res.before)], ['Nachher', fmtBytes(res.after)], ['Ersparnis', fmtN((1 - res.after / res.before) * 100, 1) + ' %', 1]]} /><div style={{ height: 10 }} /><Table head={['Original', 'Neu', 'Pixel', 'Vorher', 'Nachher']} rows={res.rows} /></>}
    </>
  )
}

/* Bilder zu PDF */
function ImagesToPdf() {
  return <Gen def={{ slug: 'images-to-pdf', input: 'many', formats: false, noPreview: true, button: 'PDF erstellen',
    f: [{ k: 'paper', l: 'Seitengröße', t: 'select', v: 'A4', o: [['fit', 'Wie das Bild'], 'A4', 'A5', 'A3', 'Letter'] }, { k: 'orient', l: 'Ausrichtung', t: 'radio', v: 'auto', o: [['auto', 'Automatisch'], ['p', 'Hoch'], ['l', 'Quer']], if: (o) => o.paper !== 'fit' }, { k: 'margin', l: 'Rand', t: 'range', v: 10, min: 0, max: 40, unit: ' mm', if: (o) => o.paper !== 'fit' }, { k: 'q', l: 'JPEG-Qualität', t: 'range', v: 85, min: 30, max: 100, unit: ' %' }],
    render: (imgs) => ({ node: <p className="note">{imgs.length} Bilder → je Bild eine Seite. Reihenfolge mit den Pfeilen ändern.</p> }),
    save: async (r, o, imgs) => {
      const doc = await PDFDocument.create()
      for (const x of imgs) {
        const c = x.c, hasA = x.file.type === 'image/png' && fx.getData(c).data.some((v, i) => i % 4 === 3 && v < 255)
        const bytes = new Uint8Array(await (await canvasBlob(c, hasA ? 'image/png' : 'image/jpeg', o.q / 100)).arrayBuffer())
        const im = hasA ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
        if (o.paper === 'fit') { const pg = doc.addPage([c.width * 0.75, c.height * 0.75]); pg.drawImage(im, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() }); continue }
        let [W, H] = PAPER[o.paper]; const land = o.orient === 'l' || (o.orient === 'auto' && c.width > c.height); if (land) [W, H] = [H, W]
        const M = pt(o.margin), k = Math.min((W - 2 * M) / c.width, (H - 2 * M) / c.height), w = c.width * k, h = c.height * k
        doc.addPage([W, H]).drawImage(im, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h })
      }
      download(await savePdf(doc), 'bilder.pdf')
    } }} />
}

/* Eingebettete PDF-Bilder */
const pdfImages = {
  f: [{ k: 'min', l: 'Mindestgröße', t: 'select', v: '32', o: [['1', 'Alle'], ['32', 'ab 32 px'], ['100', 'ab 100 px']] }, { k: 'fmt', l: 'Speichern als', t: 'radio', v: 'image/png', o: [['image/png', 'PNG'], ['image/jpeg', 'JPG']] }],
  button: 'Bilder extrahieren',
  run: async ({ js, o, file, setProg }) => {
    const lib = await pdfjs(), files = [], seen = new Set()
    for (let i = 1; i <= js.numPages; i++) {
      setProg((i - 1) / js.numPages)
      const page = await js.getPage(i), ops = await page.getOperatorList()
      for (let k = 0; k < ops.fnArray.length; k++) {
        if (ops.fnArray[k] !== lib.OPS.paintImageXObject && ops.fnArray[k] !== lib.OPS.paintInlineImageXObject) continue
        const arg = ops.argsArray[k][0]
        const obj = typeof arg === 'string' ? await new Promise<any>((res) => { const get = (s) => { try { s.get(arg, res) } catch { res(null) } }; (arg.startsWith('g_') ? get(page.commonObjs) : get(page.objs)) }) : arg
        if (!obj || seen.has(arg)) continue
        if (typeof arg === 'string') seen.add(arg)
        const w = obj.width, h = obj.height; if (!w || !h || w < +o.min || h < +o.min) continue
        const c = newCanvas(w, h), g = c.getContext('2d')
        if (obj.bitmap) g.drawImage(obj.bitmap, 0, 0)
        else if (obj.data) { const d = new ImageData(w, h), src = obj.data, n = w * h; if (src.length === n * 4) d.data.set(src); else if (src.length === n * 3) for (let p = 0; p < n; p++) { d.data[p * 4] = src[p * 3]; d.data[p * 4 + 1] = src[p * 3 + 1]; d.data[p * 4 + 2] = src[p * 3 + 2]; d.data[p * 4 + 3] = 255 } else if (src.length === n) for (let p = 0; p < n; p++) { d.data[p * 4] = d.data[p * 4 + 1] = d.data[p * 4 + 2] = src[p]; d.data[p * 4 + 3] = 255 } else continue; g.putImageData(d, 0, 0) }
        else continue
        files.push({ name: `${baseName(file.name)}-s${i}-bild${files.length + 1}.${o.fmt === 'image/png' ? 'png' : 'jpg'}`, blob: await canvasBlob(c, o.fmt, 0.92), info: `${w}×${h}` })
      }
    }
    if (!files.length) throw new Error('Keine eingebetteten Bilder gefunden (Vektorgrafiken lassen sich nicht extrahieren).')
    return { files, name: `${baseName(file.name)}-bilder.zip` }
  },
}
const pdfToImgs = { ...toImages('image/png', 'png'), f: [{ k: 'ifmt', l: 'Format', t: 'radio', v: 'png', o: [['png', 'PNG'], ['jpg', 'JPEG'], ['webp', 'WebP']] }, ...toImages('image/png', 'png').f.filter((f) => f.k !== 'tr'), { k: 'q', l: 'Qualität', t: 'range', v: 85, min: 30, max: 100, unit: ' %', if: (o) => o.ifmt !== 'png' }], run: (ctx) => toImages({ png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[ctx.o.ifmt], ctx.o.ifmt).run(ctx) }
void outName

/* GIF-Einzelbilder */
function GifFrames() {
  const [r, setR] = useState<any>(null), { busy, err, run } = useRun()
  const add = (fs) => run(async () => {
    const { parseGIF, decompressFrames } = await import('gifuct-js'), f = fs[0], gif = parseGIF(await f.arrayBuffer()), frames = decompressFrames(gif, true)
    if (!frames.length) throw new Error('Keine Einzelbilder gefunden.')
    const W = gif.lsd.width, H = gif.lsd.height, full = newCanvas(W, H), g = full.getContext('2d'), out = []
    let prev = null
    for (const fr of frames) {
      if (prev?.disposalType === 2) g.clearRect(prev.dims.left, prev.dims.top, prev.dims.width, prev.dims.height)
      const save = fr.disposalType === 3 ? g.getImageData(0, 0, W, H) : null
      const p = newCanvas(fr.dims.width, fr.dims.height); p.getContext('2d').putImageData(new ImageData(fr.patch as any, fr.dims.width, fr.dims.height), 0, 0); g.drawImage(p, fr.dims.left, fr.dims.top)
      out.push({ c: fx.clone(full), delay: fr.delay || 100 }); if (save) g.putImageData(save, 0, 0); prev = fr
    }
    setR({ f, out, W, H })
  })
  return <><Drop accept="image/gif,.gif" onFiles={add} small={!!r} label="Animiertes GIF ablegen" />{busy && <p className="note">Zerlege …</p>}<Err e={err} />
    {r && <><div className="row" style={{ margin: '12px 0' }}><b>{r.out.length} Einzelbilder</b><span className="note">{r.W}×{r.H} px · Gesamtdauer {fmtN(r.out.reduce((a, x) => a + x.delay, 0) / 1000, 2)} s</span><span className="sp" /><button className="btn p" onClick={async () => zipAndDownload(await Promise.all(r.out.map(async (x, i) => ({ name: `${baseName(r.f.name)}-${String(i + 1).padStart(3, '0')}.png`, data: await canvasBlob(x.c) }))), baseName(r.f.name) + '-frames.zip')}><Download size={15} /> Alle als ZIP</button></div>
      <div className="pgrid small">{r.out.map((x, i) => <figure key={i} className="pthumb" {...press(() => saveCanvas(x.c, `${baseName(r.f.name)}-${i + 1}`), `Bild ${i + 1} speichern`)}><div className="pthumb-img checker"><img src={x.c.toDataURL()} alt="" /></div><figcaption>{i + 1} · {x.delay} ms</figcaption></figure>)}</div></>}</>
}

/* Webcam-Foto */
function Webcam() {
  const v = useRef<any>(null), [on, setOn] = useState(false), [cd, setCd] = useState(0), [delay, setDelay] = useState(3), [mirror, setMirror] = useState(true), [shots, setShots] = useState([]), [err, setErr] = useState<any>(null), [flash, setFlash] = useState(false), [filter, setFilter] = useState('none')
  const start = async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } }); v.current.srcObject = s; await v.current.play(); setOn(true); setErr(null) } catch (e) { setErr(new Error('Kamera nicht verfügbar: ' + e.message)) } }
  useEffect(() => () => v.current?.srcObject?.getTracks().forEach((t) => t.stop()), [])
  const snap = () => { const el = v.current, c = newCanvas(el.videoWidth, el.videoHeight), g = c.getContext('2d'); g.filter = filter; if (mirror) { g.translate(c.width, 0); g.scale(-1, 1) } g.drawImage(el, 0, 0); setShots((s) => [c, ...s]); setFlash(true); setTimeout(() => setFlash(false), 180) }
  const shoot = () => { if (!delay) return snap(); let n = delay; setCd(n); const t = setInterval(() => { n--; setCd(n); if (!n) { clearInterval(t); snap() } }, 1000) }
  const FIL = [['none', 'Normal'], ['grayscale(1)', 'S/W'], ['sepia(.8)', 'Sepia'], ['saturate(1.6) contrast(1.1)', 'Lebhaft'], ['contrast(1.3) brightness(.95)', 'Kontrast']]
  return <>
    <div className="cam"><video ref={v} playsInline muted style={{ transform: mirror ? 'scaleX(-1)' : 'none', filter }} />{!on && <button className="btn p lg cam-start" onClick={start}><Camera size={18} /> Kamera starten</button>}{cd > 0 && <div className="cam-cd">{cd}</div>}{flash && <div className="cam-flash" />}</div>
    <Err e={err} />
    {on && <Dock><button className="btn p" onClick={shoot} disabled={cd > 0}><Camera size={15} /> Foto aufnehmen</button><label className="label inline">Countdown <select value={delay} onChange={(e) => setDelay(+e.target.value)}>{[0, 3, 5, 10].map((x) => <option key={x} value={x}>{x ? x + ' s' : 'aus'}</option>)}</select></label><label className="label inline"><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> Spiegeln</label><select className="sm-in" value={filter} onChange={(e) => setFilter(e.target.value)}>{FIL.map(([f, l]) => <option key={f} value={f}>{l}</option>)}</select></Dock>}
    {shots.length > 0 && <div className="pgrid small" style={{ marginTop: 12 }}>{shots.map((c, i) => <figure key={i} className="pthumb"><div className="pthumb-img"><img src={c.toDataURL('image/jpeg', 0.7)} alt="" /></div><figcaption><button className="btn sm" onClick={() => saveCanvas(c, `webcam-${shots.length - i}`, 'image/jpeg', 0.92)}><Download size={13} /></button> <button className="btn sm ghost" onClick={() => setShots((s) => s.filter((_, k) => k !== i))}><X size={13} /></button></figcaption></figure>)}</div>}
    <p className="note">Fotos bleiben im Browser – nichts wird hochgeladen.</p>
  </>
}

/* Farbenblindheit: Bild + Palette */
function CvdSim() {
  const [tab, setTab] = useState('img'), [pal, setPal] = useState('#e63946, #2a9d8f, #f4a261, #264653, #8ab17d'), p = useImage()
  const cols = pal.split(/[\s,;]+/).map((s) => { try { return parseColor(s) } catch { return null } }).filter(Boolean)
  const sims = useMemo(() => (p.ready ? Object.entries(CVD).map(([k, m]) => { const t = p.c.width > 900 ? fx.resize(p.c, 900, (900 * p.c.height) / p.c.width) : fx.clone(p.c), d = fx.getData(t); simulateImage(d.data, m); fx.ctx(t).putImageData(d, 0, 0); return [k, t.toDataURL('image/jpeg', 0.85)] }) : []), [p.c]) // eslint-disable-line
  return <><Tabs tabs={[['img', 'Bild'], ['pal', 'Farbpalette']]} value={tab} onChange={setTab} />
    {tab === 'img' && (p.ready ? <><ImgHead p={p} /><div className="cvd-grid"><figure><img src={p.c.toDataURL('image/jpeg', 0.85)} alt="" /><figcaption>Normalsichtig</figcaption></figure>{sims.map(([k, u]) => <figure key={k}><img src={u} alt={k} /><figcaption>{k}</figcaption></figure>)}</div></> : <ImgDrop p={p} />)}
    {tab === 'pal' && <><input value={pal} onChange={(e) => setPal(e.target.value)} aria-label="#ff0000, #00ff00, …" placeholder="#ff0000, #00ff00, …" style={{ width: '100%', marginBottom: 12 }} />
      <Table head={['Sicht', ...cols.map((_, i) => `Farbe ${i + 1}`), 'Kleinster Abstand']} rows={[['Normal', cvdId], ...Object.entries(CVD).map(([k, m]) => [k, (c) => simulate(c, m)])].map(([k, f]) => { const s = cols.map((f === cvdId ? (c) => c : f) as (c: any) => any); let min = Infinity; for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) min = Math.min(min, fx.colorDist([s[i].r, s[i].g, s[i].b], [s[j].r, s[j].g, s[j].b])); return [k, ...s.map((c, i) => <span key={i} className="sw-chip" style={{ background: toHex(c) }} title={toHex(c)} />), <span key="m" className={min < 12 ? 'bad' : 'good'}>{Number.isFinite(min) ? fmtN(min, 1) + (min < 12 ? ' – schwer unterscheidbar' : '') : '–'}</span>] })} /></>}
  </>
}
const cvdId = (c) => c
void contrastRatio

/* ── Foto-Editor ── */
const ADJ = [['exposure', 'Belichtung', -100, 100], ['brightness', 'Helligkeit', -100, 100], ['contrast', 'Kontrast', -100, 100], ['highlights', 'Lichter', -100, 100], ['shadows', 'Schatten', -100, 100], ['saturation', 'Sättigung', -100, 100], ['temperature', 'Temperatur', -100, 100], ['tint', 'Tönung', -100, 100], ['hue', 'Farbton', -180, 180]]
function PhotoEditor() {
  const p = useImage()
  return p.ready ? <PhotoInner key={p.key} p={p} /> : <ImgDrop p={p} label="Foto wählen oder hierher ziehen" />
}
function PhotoInner({ p }: any) {
  const [tab, setTab] = useState('adjust')
  const [st, setSt] = useState({ adj: {}, look: 'Original', lookAmt: 100, rot: 0, fh: false, fv: false, straight: 0, crop: null, ratio: '0', sharp: 0, vig: 0, grain: 0, blur: 0, layers: [] })
  const [hist, setHist] = useState([])
  const [cropMode, setCropMode] = useState(false), [cr, setCr] = useState<any>(null), [selL, setSelL] = useState<any>(null)
  const set = (patch) => { setHist((h) => [...h.slice(-30), st]); setSt((s) => ({ ...s, ...patch })) }
  const undo = () => setHist((h) => { if (!h.length) return h; setSt(h.at(-1)); return h.slice(0, -1) })
  const ds = useDebounced(st, 80)
  // Arbeitsgröße für Vorschau
  const base = useMemo(() => (Math.max(p.c.width, p.c.height) > 1400 ? fx.resize(p.c, ...fitBox(p.c, 1400)) : p.c), [p.c])
  const render = (src, s, full?) => {
    let c = fx.clone(src)
    if (s.rot) c = fx.rotateCanvas(c, s.rot); if (s.fh || s.fv) c = fx.flip(c, s.fh, s.fv); if (s.straight) c = fx.straighten(c, s.straight)
    if (s.crop) { const k = c.width / s.crop.W; c = fx.crop(c, s.crop.x * k, s.crop.y * k, s.crop.w * k, s.crop.h * k) }
    if (Object.values(s.adj).some(Boolean)) fx.adjust(c, s.adj)
    if (s.look !== 'Original') { const o = fx.LOOKS[s.look](fx.clone(c)), g = c.getContext('2d'); g.globalAlpha = s.lookAmt / 100; g.drawImage(o, 0, 0); g.globalAlpha = 1 }
    const u = c.width / 1000
    if (s.blur) fx.blur(c, s.blur * u); if (s.sharp) fx.sharpen(c, s.sharp / 50, 1 * Math.max(1, u)); if (s.vig) fx.vignette(c, { strength: s.vig / 100 }); if (s.grain) fx.grain(c, s.grain)
    const g = c.getContext('2d')
    for (const L of s.layers) { const x = L.x * c.width, y = L.y * c.height, sz = L.size * c.width / 100; g.save(); g.globalAlpha = L.op ?? 1; if (L.type === 'text') { g.font = `${L.bold ? 'bold ' : ''}${sz}px ${L.font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (L.stroke) { g.lineWidth = sz / 8; g.strokeStyle = '#000'; g.lineJoin = 'round'; g.strokeText(L.text, x, y) } if (L.shadow) { g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = sz / 5 } g.fillStyle = L.color; g.fillText(L.text, x, y) } else if (L.type === 'img') { const w = sz * 4, h = w * L.img.height / L.img.width; g.drawImage(L.img, x - w / 2, y - h / 2, w, h) } else if (L.type === 'rect') { g.strokeStyle = L.color; g.lineWidth = sz / 10; g.strokeRect(x - sz * 2, y - sz, sz * 4, sz * 2) } else if (L.type === 'emoji') { g.font = `${sz * 2}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L.text, x, y) } g.restore() }
    void full
    return c
  }
  const prev = useMemo(() => render(base, ds), [ds, base]) // eslint-disable-line
  const geo = useMemo(() => { let c = base; if (ds.rot) c = fx.rotateCanvas(c, ds.rot); if (ds.fh || ds.fv) c = fx.flip(c, ds.fh, ds.fv); if (ds.straight) c = fx.straighten(c, ds.straight); return c }, [base, ds.rot, ds.fh, ds.fv, ds.straight])
  const stg = useStage(cropMode ? geo : prev, 560), drag = useRef<any>(null)
  const [fmt, setFmt] = useState('image/jpeg'), [q, setQ] = useState(92)
  const exportFull = async () => { const c = render(p.c, st, true); await saveCanvas(c, baseName(p.file.name) + '-bearbeitet', fmt, q / 100) }
  const addLayer = (L) => { const l = { id: Math.random(), x: 0.5, y: 0.5, size: 6, op: 1, ...L }; set({ layers: [...st.layers, l] }); setSelL(l.id) }
  const updL = (patch) => setSt((s) => ({ ...s, layers: s.layers.map((l) => (l.id === selL ? { ...l, ...patch } : l)) }))
  const L = st.layers.find((l) => l.id === selL)
  const k = stg.k
  return (
    <>
      <ImgHead p={p} extra={<><button className="btn sm ghost" disabled={!hist.length} onClick={undo}><Undo2 size={14} /> Rückgängig</button><button className="btn sm ghost" onClick={() => set({ adj: {}, look: 'Original', rot: 0, fh: false, fv: false, straight: 0, crop: null, sharp: 0, vig: 0, grain: 0, blur: 0, layers: [] })}>Alles zurücksetzen</button></>} />
      <div className="phe">
        <div className="phe-stage">
          {!cropMode ? <CanvasImg c={prev} k={k} refEl={stg.ref}
            onPointerDown={(e) => { if (tab !== 'layers' || !st.layers.length) return; const [x, y] = stg.pos(e); const hit = [...st.layers].reverse().find((l) => Math.hypot(l.x * prev.width - x, l.y * prev.height - y) < (l.size * prev.width) / 100 * 2.2); if (hit) { setSelL(hit.id); drag.current = hit.id; setHist((h) => [...h, st]); e.currentTarget.setPointerCapture(e.pointerId) } }}
            onPointerMove={(e) => { if (!drag.current) return; const [x, y] = stg.pos(e); setSt((s) => ({ ...s, layers: s.layers.map((l) => (l.id === drag.current ? { ...l, x: x / prev.width, y: y / prev.height } : l)) })) }}
            onPointerUp={() => (drag.current = null)} />
            : <CanvasImg c={geo} k={k} refEl={stg.ref} style={{ cursor: 'crosshair' }}
              onPointerDown={(e) => { const [x, y] = stg.pos(e); drag.current = [x, y]; setCr({ x, y, w: 0, h: 0 }); e.currentTarget.setPointerCapture(e.pointerId) }}
              onPointerMove={(e) => { if (!drag.current) return; const [x, y] = stg.pos(e), [x0, y0] = drag.current, R = +st.ratio; let w = Math.abs(x - x0), h = Math.abs(y - y0); if (R) h = w / R; setCr({ x: x < x0 ? x0 - w : x0, y: y < y0 ? y0 - h : y0, w, h }) }}
              onPointerUp={() => (drag.current = null)}>
              {cr && <div className="crop-box" style={{ left: cr.x * k, top: cr.y * k, width: cr.w * k, height: cr.h * k }}><i className="third" /></div>}
            </CanvasImg>}
        </div>
        <aside className="phe-side box">
          <Tabs tabs={[['adjust', 'Anpassen'], ['looks', 'Filter'], ['geo', 'Zuschnitt'], ['fx', 'Effekte'], ['layers', 'Ebenen']]} value={tab} onChange={(t) => { setTab(t); if (t !== 'geo') setCropMode(false) }} />
          {tab === 'adjust' && ADJ.map(([key, l, mn, mx]) => <label key={key} className="slider"><span>{l}<b>{st.adj[key] || 0}</b></span><input type="range" min={mn} max={mx} value={st.adj[key] || 0} onPointerDown={() => setHist((h) => [...h, st])} onChange={(e) => setSt((s) => ({ ...s, adj: { ...s.adj, [key]: +e.target.value } }))} onDoubleClick={() => set({ adj: { ...st.adj, [key]: 0 } })} /></label>)}
          {tab === 'looks' && <><div className="looks">{Object.keys(fx.LOOKS).map((n) => <LookThumb key={n} name={n} src={base} on={st.look === n} onClick={() => set({ look: n })} />)}</div><label className="slider"><span>Stärke<b>{st.lookAmt} %</b></span><input type="range" min={0} max={100} value={st.lookAmt} onChange={(e) => setSt((s) => ({ ...s, lookAmt: +e.target.value }))} /></label></>}
          {tab === 'geo' && <div style={{ display: 'grid', gap: 10 }}>
            <div className="row"><button className="btn sm" onClick={() => set({ rot: (st.rot + 270) % 360, crop: null })}>↺ 90°</button><button className="btn sm" onClick={() => set({ rot: (st.rot + 90) % 360, crop: null })}>↻ 90°</button><button className="btn sm" onClick={() => set({ fh: !st.fh, crop: null })}>⇋ Spiegeln</button><button className="btn sm" onClick={() => set({ fv: !st.fv, crop: null })}>⇵ Kippen</button></div>
            <label className="slider"><span>Begradigen<b>{st.straight}°</b></span><input type="range" min={-15} max={15} step={0.1} value={st.straight} onChange={(e) => setSt((s) => ({ ...s, straight: +e.target.value, crop: null }))} /></label>
            <label className="label inline">Seitenverhältnis <select value={st.ratio} onChange={(e) => setSt((s) => ({ ...s, ratio: e.target.value }))}>{[['0', 'Frei'], ['1', '1:1'], ['1.3333', '4:3'], ['1.5', '3:2'], ['1.7778', '16:9'], ['0.8', '4:5'], ['0.5625', '9:16']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            {!cropMode ? <button className="btn" onClick={() => { setCropMode(true); setCr(null); if (st.crop) setSt((s) => ({ ...s, crop: null })) }}>Zuschnitt aufziehen</button> : <div className="row"><button className="btn p" disabled={!cr || cr.w < 5} onClick={() => { set({ crop: { ...cr, W: geo.width } }); setCropMode(false) }}>Übernehmen</button><button className="btn ghost" onClick={() => setCropMode(false)}>Abbrechen</button></div>}
            {st.crop && <button className="btn sm ghost" onClick={() => set({ crop: null })}>Zuschnitt entfernen</button>}
          </div>}
          {tab === 'fx' && [['sharp', 'Schärfen', 0, 100], ['blur', 'Weichzeichnen', 0, 30], ['vig', 'Vignette', 0, 100], ['grain', 'Körnung', 0, 60]].map(([key, l, mn, mx]) => <label key={key} className="slider"><span>{l}<b>{st[key]}</b></span><input type="range" min={mn} max={mx} value={st[key]} onPointerDown={() => setHist((h) => [...h, st])} onChange={(e) => setSt((s) => ({ ...s, [key]: +e.target.value }))} /></label>)}
          {tab === 'layers' && <div style={{ display: 'grid', gap: 10 }}>
            <div className="row"><button className="btn sm" onClick={() => addLayer({ type: 'text', text: 'Text', color: '#ffffff', font: 'system-ui, sans-serif', bold: true, shadow: true })}>+ Text</button><button className="btn sm" onClick={() => addLayer({ type: 'emoji', text: '⭐' })}>+ Emoji</button><button className="btn sm" onClick={() => addLayer({ type: 'rect', color: '#ef4444', size: 5 })}>+ Rahmen</button><label className="btn sm">+ Bild<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; if (f) addLayer({ type: 'img', img: await loadImage(f), size: 5 }) }} /></label></div>
            {st.layers.length > 0 && <div className="chips">{st.layers.map((l, i) => <button key={l.id} className={cx('chip', l.id === selL && 'on')} onClick={() => setSelL(l.id)}>{i + 1}. {l.type === 'text' || l.type === 'emoji' ? l.text.slice(0, 12) : l.type === 'img' ? 'Bild' : 'Rahmen'}</button>)}</div>}
            {L && <>
              {(L.type === 'text' || L.type === 'emoji') && <input value={L.text} onChange={(e) => updL({ text: e.target.value })} />}
              <label className="slider"><span>Größe<b>{L.size}</b></span><input type="range" min={1} max={30} step={0.5} value={L.size} onChange={(e) => updL({ size: +e.target.value })} /></label>
              <label className="slider"><span>Deckkraft<b>{Math.round(L.op * 100)} %</b></span><input type="range" min={0.05} max={1} step={0.05} value={L.op} onChange={(e) => updL({ op: +e.target.value })} /></label>
              {(L.type === 'text' || L.type === 'rect') && <label className="label inline">Farbe <input type="color" value={L.color} onChange={(e) => updL({ color: e.target.value })} /></label>}
              {L.type === 'text' && <div className="row"><select className="sm-in" value={L.font} onChange={(e) => updL({ font: e.target.value })}>{[['system-ui, sans-serif', 'Serifenlos'], ['Georgia, serif', 'Serif'], ['Impact, sans-serif', 'Impact'], ['"Courier New", monospace', 'Mono'], ['cursive', 'Handschrift']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><label className="label inline"><input type="checkbox" checked={L.bold} onChange={(e) => updL({ bold: e.target.checked })} /> Fett</label><label className="label inline"><input type="checkbox" checked={!!L.stroke} onChange={(e) => updL({ stroke: e.target.checked })} /> Kontur</label><label className="label inline"><input type="checkbox" checked={!!L.shadow} onChange={(e) => updL({ shadow: e.target.checked })} /> Schatten</label></div>}
              <button className="btn sm ghost" onClick={() => { set({ layers: st.layers.filter((l) => l.id !== selL) }); setSelL(null) }}><X size={13} /> Ebene löschen</button>
            </>}
            <p className="note">Ebenen auf dem Bild ziehen, um sie zu verschieben.</p>
          </div>}
          <div className="phe-out"><select className="sm-in" value={fmt} onChange={(e) => setFmt(e.target.value)}>{FMTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{fmt !== 'image/png' && <input type="range" min={40} max={100} value={q} onChange={(e) => setQ(+e.target.value)} title={`Qualität ${q} %`} />}<button className="btn p" onClick={exportFull}><Download size={15} /> Exportieren</button></div>
        </aside>
      </div>
    </>
  )
}
function LookThumb({ name, src, on, onClick }: any) { const u = useMemo(() => { const t = fx.resize(src, ...fitBox(src, 120)); return fx.LOOKS[name](t).toDataURL('image/jpeg', 0.7) }, [name, src]); return <button className={cx('look', on && 'on')} onClick={onClick}><img src={u} alt="" /><span>{name}</span></button> }

/* ── Screenshot-Studio ── */
const GRADS = { Abend: ['#f97316', '#db2777'], Ozean: ['#06b6d4', '#3b82f6'], Wald: ['#10b981', '#065f46'], Lavendel: ['#c4b5fd', '#f0abfc'], Nacht: ['#0f172a', '#334155'], Pfirsich: ['#fed7aa', '#fecdd3'], Minze: ['#a7f3d0', '#bae6fd'], Graphit: ['#27272a', '#52525b'] }
function studio(imgs, o) {
  const shot = imgs[0].c, u = Math.max(1, shot.width / 1200)
  let inner = o.frame === 'mac' ? windowMock(shot, { pad: 0, bgk: 'none', theme: o.theme, title: o.title, sh: false }, 'mac') : o.frame === 'browser' ? windowMock(shot, { pad: 0, bgk: 'none', theme: o.theme, url: o.title || 'yomi.app', lock: true, sh: false }, 'browser') : shot
  if (o.frame === 'none' && o.r) inner = fx.roundCorners(inner, (o.r * u))
  const pad = (Math.max(inner.width, inner.height) * o.pad) / 100
  let W = inner.width + pad * 2, H = inner.height + pad * 2
  const ar = +o.ar; if (ar) { if (W / H > ar) H = W / ar; else W = H * ar }
  const out = newCanvas(W, H), g = out.getContext('2d')
  if (o.bg === 'grad') { const [a, b] = GRADS[o.grad], gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, W, H) } else if (o.bg === 'mesh') g.drawImage(meshGradient(Math.round(W / 4), Math.round(H / 4), GRADS[o.grad].concat(['#ffffff']), 5), 0, 0, W, H); else if (o.bg === 'color') { g.fillStyle = o.color; g.fillRect(0, 0, W, H) }
  const x = (W - inner.width) / 2, y = (H - inner.height) / 2
  g.save(); g.translate(W / 2, H / 2); g.rotate((o.tilt * Math.PI) / 180); g.translate(-W / 2, -H / 2)
  if (o.sh) { g.shadowColor = `rgba(0,0,0,${o.sh / 100})`; g.shadowBlur = 60 * u; g.shadowOffsetY = 24 * u }
  g.drawImage(inner, x, y); g.restore()
  if (o.cap) { g.fillStyle = o.bg === 'grad' && ['Nacht', 'Graphit', 'Wald'].includes(o.grad) ? '#fff' : '#111'; g.font = `600 ${pad * 0.32}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.cap, W / 2, Math.max(pad * 0.45, y / 2)) }
  return out
}

/* ── Platzhalter ── */
function placeholder(o) {
  const W = +o.w, H = +o.h, c = newCanvas(W, H), g = c.getContext('2d')
  g.fillStyle = o.bg; g.fillRect(0, 0, W, H)
  if (o.cross) { g.strokeStyle = o.fg; g.globalAlpha = 0.25; g.lineWidth = Math.max(1, Math.min(W, H) / 300); g.beginPath(); g.moveTo(0, 0); g.lineTo(W, H); g.moveTo(W, 0); g.lineTo(0, H); g.stroke(); g.globalAlpha = 1 }
  const t = o.text || `${W} × ${H}`, fs = Math.max(8, Math.min(W / Math.max(4, t.length * 0.6), H / 4))
  g.fillStyle = o.fg; g.font = `600 ${fs}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, W / 2, H / 2)
  return c
}
const placeholderSvg = (o) => { const W = +o.w, H = +o.h, t = (o.text || `${W} × ${H}`).replace(/[<&]/g, ''), fs = Math.max(8, Math.min(W / Math.max(4, t.length * 0.6), H / 4)); return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${o.bg}"/>${o.cross ? `<path d="M0 0L${W} ${H}M${W} 0L0 ${H}" stroke="${o.fg}" stroke-opacity=".25"/>` : ''}<text x="50%" y="50%" fill="${o.fg}" font-family="system-ui,sans-serif" font-weight="600" font-size="${fs.toFixed(0)}" text-anchor="middle" dominant-baseline="middle">${t}</text></svg>` }

/* ── Liste ── */
const winOpts = (kind) => [...(kind === 'browser' ? [{ k: 'url', l: 'Adresse', v: 'yomi.app/werkzeuge' }, { k: 'lock', l: 'Schloss-Symbol', t: 'check', v: true }] : [{ k: 'title', l: 'Fenstertitel', v: kind === 'windows' ? 'Yomi – Werkzeuge' : '' }]), { k: 'theme', l: 'Design', t: 'radio', v: 'light', o: [['light', 'Hell'], ['dark', 'Dunkel']] }, { k: 'sh', l: 'Schatten', t: 'check', v: true }, ...MOCK_BGS]
export default [
  { slug: 'image-watermark-remover', name: 'Bild-Wasserzeichen entfernen', desc: 'Eine Markierung übermalen und aus den umliegenden Pixeln auffüllen – nur für eigene Bilder', C: WatermarkRemover, k: 'wasserzeichen logo entfernen retusche stempel' },
  { slug: 'photo-editor', name: 'Foto-Editor', desc: 'Zuschneiden, anpassen, filtern, beschriften und Ebenen auf Fotos', C: PhotoEditor, top: 1, k: 'bild bearbeiten lightroom' },
  G('screenshot-studio', 'Screenshot-Studio', 'Screenshots mit Hintergrund, Schatten und Rahmen in Szene setzen', { input: 'one', render: studio, f: [{ k: 'frame', l: 'Rahmen', t: 'radio', v: 'mac', o: [['none', 'Keiner'], ['mac', 'macOS'], ['browser', 'Browser']] }, { k: 'title', l: 'Titel / Adresse', v: '', if: (o) => o.frame !== 'none' }, { k: 'theme', l: 'Fensterdesign', t: 'radio', v: 'light', o: [['light', 'Hell'], ['dark', 'Dunkel']], if: (o) => o.frame !== 'none' }, { k: 'r', l: 'Eckenradius', t: 'range', v: 12, min: 0, max: 40, if: (o) => o.frame === 'none' }, { k: 'bg', l: 'Hintergrund', t: 'radio', v: 'grad', o: [['grad', 'Verlauf'], ['mesh', 'Mesh'], ['color', 'Farbe'], ['none', 'Transparent']] }, { k: 'grad', l: 'Verlauf', t: 'select', v: 'Lavendel', o: Object.keys(GRADS), if: (o) => o.bg === 'grad' || o.bg === 'mesh' }, { k: 'color', l: 'Farbe', t: 'color', v: '#e2e8f0', if: (o) => o.bg === 'color' }, { k: 'pad', l: 'Abstand', t: 'range', v: 10, min: 0, max: 30, unit: ' %' }, { k: 'sh', l: 'Schatten', t: 'range', v: 35, min: 0, max: 80, unit: ' %' }, { k: 'tilt', l: 'Neigung', t: 'range', v: 0, min: -8, max: 8, step: 0.5, unit: '°' }, { k: 'ar', l: 'Format', t: 'select', v: '0', o: [['0', 'Automatisch'], ['1.7778', '16:9'], ['1', '1:1'], ['1.91', 'Social 1.91:1'], ['0.8', '4:5']] }, { k: 'cap', l: 'Überschrift', v: '', ph: 'optional' }] }, { top: 1, k: 'screenshot schön präsentieren' }),
  { slug: 'image-compress', name: 'Bild komprimieren', desc: 'Bilder verkleinern – mit Live-Vorschau der Qualität', C: Compress, top: 1, k: 'kleiner komprimieren kb' },
  { slug: 'images-to-pdf', name: 'Bilder zu PDF', desc: 'Mehrere Bilder zu einem PDF zusammenfassen', C: ImagesToPdf, top: 1, k: 'jpg pdf scan' },
  { slug: 'pdf-to-images', name: 'PDF zu Bildern', desc: 'Seiten als PNG oder JPEG in beliebiger Auflösung speichern', C: PdfTool, ...pdfToImgs, k: 'pdf png jpg' },
  { slug: 'remove-metadata', name: 'Metadaten entfernen', desc: 'EXIF- und GPS-Daten ohne Neukodierung entfernen', C: ExifRemover, top: 1, k: 'exif gps datenschutz' },
  { slug: 'image-crop', name: 'Bild zuschneiden', desc: 'Auf jedes Seitenverhältnis zuschneiden und exportieren', C: Crop, top: 1, k: 'crop ausschnitt' },
  { slug: 'image-metadata', name: 'Bild-Metadaten', desc: 'EXIF, Kamera, GPS und Abmessungen ansehen', C: ExifViewer, k: 'exif kamera gps' },
  { slug: 'image-redact', name: 'Unkenntlich machen', desc: 'Gesichter, Namen und Nummern vor dem Teilen verbergen', C: Regions, mode: 'box', k: 'schwärzen anonym datenschutz' },
  { slug: 'image-pixelate', name: 'Bereiche verpixeln', desc: 'Ausgewählte Bereiche eines Bildes verpixeln', C: Regions, mode: 'pixel', k: 'pixel zensur gesicht' },
  G('image-split', 'Bild aufteilen', 'Ein Bild in ein Raster aus Kacheln schneiden', { input: 'one', formats: true, button: 'Kacheln als ZIP', save: splitSave, f: [{ k: 'cols', l: 'Spalten', t: 'range', v: 3, min: 1, max: 12 }, { k: 'rows', l: 'Zeilen', t: 'range', v: 3, min: 1, max: 12 }, { k: 'ig', l: 'Für Instagram-Raster nummerieren (letzte zuerst posten)', t: 'check' }], render: (imgs, o) => { const c = fx.clone(imgs[0].c), g = c.getContext('2d'), u = Math.max(2, c.width / 400); g.strokeStyle = '#fff'; g.lineWidth = u; g.setLineDash([u * 4, u * 3]); for (let i = 1; i < o.cols; i++) { const x = (c.width * i) / o.cols; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke() } for (let j = 1; j < o.rows; j++) { const y = (c.height * j) / o.rows; g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke() } return { canvas: c, node: <p className="note">Kachelgröße: {Math.round(c.width / o.cols)} × {Math.round(c.height / o.rows)} px</p> } } }, { k: 'raster kacheln grid instagram' }),
  G('image-combine', 'Bilder kombinieren', 'Bilder nebeneinander oder untereinander zusammenfügen', { input: 'many', f: JOIN(), render: (imgs, o) => joinImgs(imgs, o) }, { k: 'zusammenfügen collage' }),
  G('contact-sheet', 'Kontaktbogen', 'Viele Bilder in einem beschrifteten Raster anordnen', { input: 'many', fmt: 'image/jpeg', f: [{ k: 'title', l: 'Titel', v: '', ph: 'optional' }, { k: 'cols', l: 'Spalten', t: 'range', v: 4, min: 1, max: 10 }, { k: 'cell', l: 'Zellgröße', t: 'range', v: 300, min: 100, max: 800, step: 10, unit: ' px' }, { k: 'gap', l: 'Abstand', t: 'range', v: 16, min: 0, max: 60, unit: ' px' }, { k: 'fill', l: 'Zellen füllen (zuschneiden)', t: 'check' }, { k: 'cap', l: 'Dateinamen anzeigen', t: 'check', v: true }, { k: 'num', l: 'Nummerieren', t: 'check' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#ffffff' }], render: contactSheet }, { k: 'übersicht raster vorschau' }),
  { slug: 'color-extractor', name: 'Farben extrahieren', desc: 'Die dominanten Farben eines Bildes ermitteln', C: Colors, k: 'farbpipette dominant' },
  { slug: 'image-palette', name: 'Palette aus Bild', desc: 'Aus einem Foto eine CSS-fertige Palette machen', C: Colors, palette: true, k: 'farbpalette css variablen' },
  { slug: 'image-dimensions', name: 'Bildabmessungen', desc: 'Breite, Höhe, Seitenverhältnis und Megapixel', C: Dimensions, k: 'größe auflösung pixel' },
  { slug: 'image-compare', name: 'Bilder vergleichen', desc: 'Zwei Bilder mit Schieberegler oder Differenzbild vergleichen', C: Compare, k: 'vorher nachher diff' },
  { slug: 'image-viewer', name: 'Bildbetrachter', desc: 'Zoomen, verschieben und mit der Tastatur durch Bilder blättern', C: Viewer, k: 'ansehen galerie' },
  G('screenshot-stitch-vertical', 'Screenshots untereinander', 'Screenshots zu einem langen Bild verbinden', { input: 'many', f: JOIN('v'), render: (imgs, o) => joinImgs(imgs, { ...o, dir: 'v' }) }, { k: 'zusammenfügen lang scroll' }),
  G('screenshot-stitch-horizontal', 'Bilder nebeneinander', 'Bilder von links nach rechts verbinden', { input: 'many', f: JOIN('h'), render: (imgs, o) => joinImgs(imgs, { ...o, dir: 'h' }) }, { k: 'zusammenfügen seite' }),
  G('browser-mockup', 'Browser-Mockup', 'Screenshot in ein Browserfenster setzen', { input: 'one', f: winOpts('browser'), render: (imgs, o) => windowMock(imgs[0].c, o, 'browser') }, { k: 'mockup chrome safari' }),
  G('macos-window-frame', 'macOS-Fensterrahmen', 'Screenshot in einem macOS-Fenster mit Ampel-Knöpfen', { input: 'one', f: winOpts('mac'), render: (imgs, o) => windowMock(imgs[0].c, o, 'mac') }, { k: 'mac fenster mockup' }),
  G('windows-window-frame', 'Windows-Fensterrahmen', 'Screenshot mit Windows-Titelleiste', { input: 'one', f: winOpts('windows'), render: (imgs, o) => windowMock(imgs[0].c, o, 'windows') }, { k: 'windows fenster mockup' }),
  G('phone-mockup', 'Smartphone-Mockup', 'Screenshot in einem modernen Smartphone-Rahmen', { input: 'one', f: [{ k: 'frame', l: 'Gehäuse', t: 'color', v: '#1c1c1e' }, { k: 'island', l: 'Kameraaussparung', t: 'check', v: true }, { k: 'sh', l: 'Schatten', t: 'check', v: true }, ...MOCK_BGS], render: (imgs, o) => phoneMock(imgs[0].c, o) }, { k: 'handy iphone mockup' }),
  G('laptop-mockup', 'Laptop-Mockup', 'Screenshot auf einem Laptop-Bildschirm', { input: 'one', f: [{ k: 'frame', l: 'Gehäusefarbe', t: 'color', v: '#d1d1d6' }, { k: 'sh', l: 'Schatten', t: 'check', v: true }, ...MOCK_BGS], render: (imgs, o) => laptopMock(imgs[0].c, o) }, { k: 'macbook mockup' }),
  { slug: 'gif-maker', name: 'GIF-Maker', desc: 'Animierte GIFs aus einer Bildfolge erstellen', C: GifMaker, k: 'animation gif' },
  G('favicon-generator', 'Favicon-Generator', 'favicon.ico, PNG-Favicons, Apple-Touch- und PWA-Icons aus einem Logo', { input: 'one', formats: false, noPreview: true, button: 'Favicon-Paket (ZIP)', accept: 'image/*,.svg', f: [{ k: 'name', l: 'Name der Seite', v: 'Meine Seite' }, ...ICO_OPTS], render: (imgs, o) => ({ node: <><IconPreview src={imgs[0].c} o={o} /><pre className="code">{`<link rel="icon" href="/favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">`}</pre></> }), save: async (r, o, imgs) => { const { files } = await faviconSet(imgs[0].c, o); await zipAndDownload(files, 'favicons.zip') } }, { top: 1, k: 'icon ico webseite' }),
  G('text-favicon', 'Buchstaben- & Emoji-Favicon', 'Ein Favicon aus einem Buchstaben, Initialen oder einem Emoji', { formats: false, button: 'Favicon-Paket (ZIP)', f: [{ k: 'text', l: 'Text oder Emoji', v: 'Y' }, { k: 'shape', l: 'Form', t: 'radio', v: 'rounded', o: [['square', 'Quadrat'], ['rounded', 'Abgerundet'], ['circle', 'Kreis']] }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#b93d0b' }, { k: 'grad', l: 'Verlauf', t: 'check' }, { k: 'bg2', l: 'Verlauf bis', t: 'color', v: '#f59e0b', if: (o) => o.grad }, { k: 'fg', l: 'Textfarbe', t: 'color', v: '#ffffff' }, { k: 'size', l: 'Größe', t: 'range', v: 62, min: 20, max: 95, unit: ' %' }, { k: 'font', l: 'Schrift', t: 'select', v: 'system-ui, sans-serif', o: [['system-ui, sans-serif', 'Serifenlos'], ['Georgia, serif', 'Serif'], ['"Courier New", monospace', 'Mono']] }, { k: 'weight', l: 'Stärke', t: 'select', v: '700', o: [['400', 'Normal'], ['700', 'Fett'], ['900', 'Extra fett']] }], render: (imgs, o) => { const c = letterIcon(o); return { canvas: c, node: <IconPreview src={c} o={{ pad: 0, name: 'Meine Seite' }} /> } }, save: async (r, o) => { const { files } = await faviconSet(r.canvas, { pad: 0, name: 'App' }); await zipAndDownload(files, 'favicons.zip') } }, { k: 'initialen emoji icon' }),
  G('image-to-ico', 'Bild zu ICO', 'PNG, JPG oder SVG in eine .ico-Datei mit mehreren Größen umwandeln', { input: 'one', formats: false, noPreview: true, button: 'ICO speichern', accept: 'image/*,.svg', f: [{ k: 's16', l: '16 px', t: 'check', v: true }, { k: 's24', l: '24 px', t: 'check' }, { k: 's32', l: '32 px', t: 'check', v: true }, { k: 's48', l: '48 px', t: 'check', v: true }, { k: 's64', l: '64 px', t: 'check' }, { k: 's128', l: '128 px', t: 'check' }, { k: 's256', l: '256 px', t: 'check', v: true }, ...ICO_OPTS], render: (imgs, o) => ({ node: <IconPreview src={imgs[0].c} o={o} /> }), save: async (r, o, imgs) => { const sizes = [16, 24, 32, 48, 64, 128, 256].filter((s) => o['s' + s]); if (!sizes.length) throw new Error('Bitte mindestens eine Größe wählen.'); download(icoFile(await Promise.all(sizes.map(async (s) => ({ size: s, bytes: await pngBytes(iconCanvas(imgs[0].c, s, { pad: o.pad, bg: o.bgOn ? o.bg : null, radius: o.r })) })))), baseName(imgs[0].file.name) + '.ico') } }, { k: 'icon ico windows' }),
  G('app-icon-generator', 'App-Icon-Generator', 'Alle iOS- und Android-Icongrößen aus einem Bild', { input: 'one', formats: false, noPreview: true, button: 'Icons als ZIP', f: [{ k: 'ios', l: 'iOS', t: 'check', v: true }, { k: 'android', l: 'Android', t: 'check', v: true }, { k: 'pad', l: 'Innenabstand', t: 'range', v: 8, min: 0, max: 30, unit: ' %' }, { k: 'bg', l: 'Hintergrund (iOS braucht einen)', t: 'color', v: '#ffffff' }], render: (imgs, o) => ({ node: <><IconPreview src={iconCanvas(imgs[0].c, 512, { pad: o.pad, bg: o.bg })} o={{ pad: 0 }} /><p className="note">{(o.ios ? APP_SIZES.ios.length : 0) + (o.android ? APP_SIZES.android.length : 0)} Dateien · iOS-Icons ohne Transparenz, Android rund und eckig.</p></> }), save: async (r, o, imgs) => { const files = []; if (o.ios) for (const [n, s] of APP_SIZES.ios) files.push({ name: 'ios/' + n, data: await canvasBlob(iconCanvas(imgs[0].c, s, { pad: o.pad, bg: o.bg })) }); if (o.android) for (const [n, s] of APP_SIZES.android) { files.push({ name: 'android/' + n, data: await canvasBlob(iconCanvas(imgs[0].c, s, { pad: o.pad, bg: o.bg, radius: 18 })) }); if (String(n).startsWith('mipmap')) files.push({ name: 'android/' + String(n).replace('ic_launcher', 'ic_launcher_round'), data: await canvasBlob(iconCanvas(imgs[0].c, s, { pad: o.pad + 6, bg: o.bg, shape: 'circle' })) }) } if (!files.length) throw new Error('Bitte iOS oder Android wählen.'); await zipAndDownload(files, 'app-icons.zip') } }, { k: 'ios android launcher icon' }),
  G('image-to-ascii', 'Bild zu ASCII-Art', 'Textkunst aus einem Bild – einfach, Unicode-Blöcke oder farbiges HTML', { input: 'one', formats: false, noPreview: true, button: 'Als Textdatei', f: [{ k: 'cols', l: 'Breite (Zeichen)', t: 'range', v: 100, min: 20, max: 240 }, { k: 'ramp', l: 'Zeichensatz', t: 'select', v: 'Standard', o: Object.keys(RAMPS) }, { k: 'inv', l: 'Für dunklen Hintergrund', t: 'check' }, { k: 'color', l: 'Farbige HTML-Vorschau', t: 'check' }], render: (imgs, o) => { const r = ascii(imgs[0].c, o); return { text: r.text, textName: 'ascii.txt', node: o.color ? <><iframe title="ASCII" sandbox="" className="conv-prev" style={{ height: 420 }} srcDoc={r.html} /><button className="btn sm" onClick={() => download(new Blob([`<!doctype html><meta charset="utf-8">${r.html}`], { type: 'text/html' }), 'ascii.html')}>HTML speichern</button></> : null } }, save: (r) => download(new Blob([r.text], { type: 'text/plain' }), 'ascii.txt') }, { k: 'ascii text kunst' }),
  G('sprite-sheet-generator', 'Sprite-Sheet-Generator', 'Icons oder Einzelbilder in ein PNG mit CSS und JSON packen', { input: 'many', formats: false, button: 'Sprite, CSS & JSON (ZIP)', f: [{ k: 'cols', l: 'Spalten (0 = automatisch)', t: 'number', v: 0 }, { k: 'pad', l: 'Abstand', t: 'range', v: 2, min: 0, max: 20, unit: ' px' }, { k: 'size', l: 'Einheitliche Größe', t: 'select', v: '', o: [['', 'Original'], ['16', '16 px'], ['24', '24 px'], ['32', '32 px'], ['48', '48 px'], ['64', '64 px'], ['128', '128 px']] }], render: spriteSheet, save: async (r) => zipAndDownload([{ name: 'sprite.png', data: await canvasBlob(r.canvas) }, { name: 'sprite.css', data: r.css }, { name: 'sprite.json', data: r.json }], 'sprite.zip') }, { k: 'sprite css spiel' }),
  G('placeholder-image', 'Platzhalterbild', 'Dummy-Bilder in jeder Größe als PNG, JPG, WebP oder SVG', { f: [{ k: 'w', l: 'Breite', t: 'number', v: 1200 }, { k: 'h', l: 'Höhe', t: 'number', v: 630 }, { k: 'text', l: 'Text', v: '', ph: 'Standard: Breite × Höhe' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#e2e8f0' }, { k: 'fg', l: 'Textfarbe', t: 'color', v: '#64748b' }, { k: 'cross', l: 'Diagonalen', t: 'check' }], render: (imgs, o) => { if (+o.w > 8000 || +o.h > 8000) throw new Error('Maximal 8000 px je Seite.'); return { canvas: placeholder(o), node: <div className="row"><button className="btn sm" onClick={() => download(new Blob([placeholderSvg(o)], { type: 'image/svg+xml' }), `platzhalter-${o.w}x${o.h}.svg`)}>Als SVG</button><CopyBtn text={'data:image/svg+xml,' + encodeURIComponent(placeholderSvg(o))} label="SVG-Data-URI kopieren" /></div> } }, out: (o) => `platzhalter-${o.w}x${o.h}` }, { k: 'dummy mock blindbild' }),
  { slug: 'image-to-base64', name: 'Bild zu Base64', desc: 'Ein Bild als Base64-Data-URI für HTML oder CSS kodieren', C: Base64, k: 'data uri base64 einbetten' },
  { slug: 'batch-images', name: 'Stapel-Bildverarbeitung', desc: 'Viele Bilder skalieren, umwandeln und komprimieren – als ZIP', C: Batch, k: 'stapel ordner zip' },
  { slug: 'pdf-images', name: 'Bilder aus PDF extrahieren', desc: 'Die in einer PDF eingebetteten Bilder speichern', C: PdfTool, ...pdfImages, k: 'pdf bilder fotos herausziehen' },
  { slug: 'color-blindness-simulator', name: 'Farbenblindheit-Simulator', desc: 'Bilder und Paletten so sehen wie Menschen mit Farbsehschwäche', C: CvdSim, k: 'barrierefreiheit protanopie deuteranopie' },
  G('background-generator', 'Hintergrund-Generator', 'Hintergrundbilder: Mesh, Verläufe, Rauschen und Muster in jeder Größe', { fmt: 'image/jpeg', f: [{ k: 'size', l: 'Größe', t: 'select', v: '1920x1080', o: SIZES }, { k: 'kind', l: 'Art', t: 'radio', v: 'mesh', o: [['mesh', 'Mesh'], ['linear', 'Verlauf'], ['radial', 'Radial'], ['pattern', 'Muster']] }, { k: 'c1', l: 'Farbe 1', t: 'color', v: '#4f46e5' }, { k: 'c2', l: 'Farbe 2', t: 'color', v: '#ec4899' }, { k: 'c3', l: 'Farbe 3', t: 'color', v: '#f59e0b' }, { k: 'angle', l: 'Winkel', t: 'range', v: 135, min: 0, max: 360, unit: '°', if: (o) => o.kind === 'linear' }, { k: 'pattern', l: 'Muster', t: 'select', v: 'Punkte', o: PATTERNS, if: (o) => o.kind === 'pattern' }, { k: 'noise', l: 'Körnung', t: 'range', v: 8, min: 0, max: 40 }, { k: 'seed', l: 'Variante', t: 'range', v: 3, min: 1, max: 50 }], render: (imgs, o) => { const [W, H] = dims(o), pv = Math.min(1, 1200 / W), w = Math.round(W * pv), h = Math.round(H * pv); const mk = (w, h) => { let c; if (o.kind === 'mesh') c = fx.resize(meshGradient(Math.max(4, w >> 2), Math.max(4, h >> 2), [o.c1, o.c2, o.c3], o.seed), w, h); else if (o.kind === 'pattern') c = drawPattern(w, h, { pattern: o.pattern, bg: o.c1, fg: o.c2, size: Math.max(12, w / 40), lw: Math.max(1, w / 600), seed: o.seed }); else { c = newCanvas(w, h); const g = c.getContext('2d'), a = (o.angle * Math.PI) / 180, R = Math.hypot(w, h) / 2; const gr = o.kind === 'linear' ? g.createLinearGradient(w / 2 - Math.cos(a) * R, h / 2 - Math.sin(a) * R, w / 2 + Math.cos(a) * R, h / 2 + Math.sin(a) * R) : g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, R); gr.addColorStop(0, o.c1); gr.addColorStop(0.5, o.c2); gr.addColorStop(1, o.c3); g.fillStyle = gr; g.fillRect(0, 0, w, h) } if (o.noise) fx.grain(c, o.noise, true, o.seed); return c }; const prev = mk(w, h); prev._full = () => mk(W, H); return prev }, save: async (r, o) => saveCanvas(r.canvas._full(), `hintergrund-${o.size}`, o._fmt, 0.92) }, { k: 'wallpaper hintergrundbild' }),
  G('mesh-gradient-generator', 'Mesh-Verlauf-Generator', 'Weiche, ineinanderfließende Mehrfarb-Verläufe', { fmt: 'image/jpeg', f: [{ k: 'size', l: 'Größe', t: 'select', v: '1920x1080', o: SIZES }, { k: 'c1', l: 'Farbe 1', t: 'color', v: '#fde68a' }, { k: 'c2', l: 'Farbe 2', t: 'color', v: '#f472b6' }, { k: 'c3', l: 'Farbe 3', t: 'color', v: '#818cf8' }, { k: 'c4', l: 'Farbe 4', t: 'color', v: '#34d399' }, { k: 'soft', l: 'Weichheit', t: 'range', v: 1, min: 0, max: 3, step: 0.1 }, { k: 'noise', l: 'Körnung', t: 'range', v: 6, min: 0, max: 40 }, { k: 'seed', l: 'Variante', t: 'range', v: 11, min: 1, max: 60 }], render: (imgs, o) => { const [W, H] = dims(o); const mk = (w, h) => { const c = fx.resize(meshGradient(Math.max(4, w >> 2), Math.max(4, h >> 2), [o.c1, o.c2, o.c3, o.c4], o.seed, o.soft), w, h); if (o.noise) fx.grain(c, o.noise, true, o.seed); return c }; const pv = Math.min(1, 1200 / W), c = mk(Math.round(W * pv), Math.round(H * pv)); c._full = () => mk(W, H); return c }, save: async (r, o) => saveCanvas(r.canvas._full(), `mesh-${o.size}`, o._fmt, 0.92) }, { k: 'mesh gradient verlauf' }),
  G('pattern-generator', 'Muster-Generator', 'Punkte, Raster, Streifen, Wellen, Karos und geometrische Muster', { f: [{ k: 'pattern', l: 'Muster', t: 'select', v: 'Hexagon', o: PATTERNS }, { k: 'w', l: 'Breite', t: 'number', v: 1200 }, { k: 'h', l: 'Höhe', t: 'number', v: 800 }, { k: 'size', l: 'Rastergröße', t: 'range', v: 40, min: 6, max: 200, unit: ' px' }, { k: 'lw', l: 'Linienstärke', t: 'range', v: 2, min: 0.5, max: 20, step: 0.5 }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#0f172a' }, { k: 'fg', l: 'Vordergrund', t: 'color', v: '#38bdf8' }, { k: 'seed', l: 'Variante', t: 'range', v: 7, min: 1, max: 50 }], render: (imgs, o) => drawPattern(Math.min(6000, +o.w), Math.min(6000, +o.h), o), out: (o) => `muster-${o.pattern.toLowerCase()}` }, { k: 'muster pattern textur' }),
  G('noise-texture-generator', 'Rauschtextur-Generator', 'Körnige Texturen als PNG', { f: [{ k: 'w', l: 'Breite', t: 'number', v: 800 }, { k: 'h', l: 'Höhe', t: 'number', v: 800 }, { k: 'base', l: 'Grundfarbe', t: 'color', v: '#808080' }, { k: 'amt', l: 'Stärke', t: 'range', v: 40, min: 2, max: 128 }, { k: 'scale', l: 'Körnung', t: 'select', v: '1', o: [['1', 'Fein'], ['2', 'Mittel'], ['4', 'Grob'], ['12', 'Wolkig']] }, { k: 'mono', l: 'Einfarbig', t: 'check', v: true }, { k: 'alpha', l: 'Transparent (als Overlay)', t: 'check' }, { k: 'seed', l: 'Variante', t: 'range', v: 1, min: 1, max: 99 }], render: (imgs, o) => noiseTex(Math.min(4000, +o.w), Math.min(4000, +o.h), o), out: () => 'rauschen' }, { k: 'noise grain textur' }),
  G('css-pattern-generator', 'CSS-Muster-Generator', 'Muster als reinen CSS-Hintergrund kopieren', { formats: false, noPreview: true, button: 'CSS kopieren', f: [{ k: 'pattern', l: 'Muster', t: 'select', v: 'Punkte', o: Object.keys(CSS_PAT) }, { k: 'size', l: 'Größe', t: 'range', v: 24, min: 6, max: 120, unit: ' px' }, { k: 'lw', l: 'Stärke', t: 'range', v: 2, min: 1, max: 12, unit: ' px' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#ffffff' }, { k: 'fg', l: 'Farbe', t: 'color', v: '#cbd5e1' }], render: (imgs, o) => { const css = CSS_PAT[o.pattern](o); const style = Object.fromEntries(css.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim().replace(/-([a-z])/g, (m, c) => c.toUpperCase()), d.slice(i + 1).trim()] })); return { css, node: <><div className="css-pat" style={style} /><pre className="code">{css}</pre></> } }, save: (r) => navigator.clipboard.writeText(r.css).then(() => toast('CSS kopiert')) }, { k: 'css background muster' }),
  { slug: 'gif-frames', name: 'GIF-Einzelbilder', desc: 'Ein animiertes GIF in einzelne Bilder zerlegen', C: GifFrames, k: 'gif frames zerlegen' },
  { slug: 'webcam-photo', name: 'Webcam-Foto', desc: 'Fotos mit der Kamera aufnehmen, mit Countdown', C: Webcam, k: 'kamera selfie foto' },
]
void renderPage; void Undo2
