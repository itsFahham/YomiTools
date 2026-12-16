// Ansehen, Präsentieren, Vergleichen, Bildschirmfoto + Umwandlungen nach PDF.
import { useEffect, useRef, useState } from 'react'
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Search, Maximize, Printer, Download, Copy, Play } from 'lucide-react'
import { cx, baseName, fmtN, Err, useRun, RunBtn, Tabs, Drop, Form, useForm, canvasBlob, download, toast, useLocal, useDebounced, Dock } from '../lib/ui.tsx'
import { renderPage, PAPER, PDFDocument, savePdf, embedFonts, hexRgb, rgb, wrapText } from '../lib/pdf.ts'
import { layoutPdf, textToBlocks, mdToBlocks, htmlToBlocks, clean } from '../lib/pdflayout.ts'
import { usePdfFile, PdfDrop, PdfHead, Thumb, ResultPdf } from './pdfui.tsx'
import { useSizes, PageCanvas, findText } from './pdfview.tsx'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

/* ── Betrachter ── */
function Viewer() {
  const p = usePdfFile()
  return p.ready ? <ViewerInner key={p.key} p={p} /> : <PdfDrop p={p} />
}
function ViewerInner({ p }: any) {
  const sizes = useSizes(p.js)
  const [zoom, setZoom] = useState(1), [fitW, setFitW] = useState(true)
  const [q, setQ] = useState(''), [hits, setHits] = useState<any>(null), [hi, setHi] = useState(0)
  const [cur, setCur] = useState(1), [thumbs, setThumbs] = useState(true)
  const wrap = useRef<any>(null), els = useRef([]), qi = useRef<any>(null)
  useEffect(() => {
    if (!sizes || !fitW) return
    const f = () => wrap.current && setZoom(Math.max(0.3, Math.min(3, (wrap.current.clientWidth - 24) / Math.max(...sizes.map((s) => s.w)))))
    f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f)
  }, [sizes, fitW, thumbs])
  useEffect(() => {
    const el = wrap.current; if (!el) return
    const f = () => { const top = el.scrollTop + 40; let k = 0; els.current.forEach((x, i) => { if (x && x.offsetTop <= top) k = i }); setCur(k + 1) }
    el.addEventListener('scroll', f, { passive: true }); return () => el.removeEventListener('scroll', f)
  }, [sizes])
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'f') { e.preventDefault(); qi.current?.focus() } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  const go = (n) => { n = Math.max(1, Math.min(p.n, n)); const el = els.current[n - 1]; if (el) wrap.current.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' }) }
  const search = async () => { const r: any = await findText(p.js, q.trim()); r.q = q; setHits(r); setHi(0); if (r.length) jump(r, 0); else toast('Nichts gefunden') }
  const jump = (r, k) => { const h = r[k]; const el = els.current[h.page]; if (el) wrap.current.scrollTo({ top: el.offsetTop + h.y * zoom - wrap.current.clientHeight / 3, behavior: 'smooth' }) }
  const step = (d) => { if (!hits?.length) return; const k = (hi + d + hits.length) % hits.length; setHi(k); jump(hits, k) }
  const z = (f) => { setFitW(false); setZoom((x) => Math.max(0.25, Math.min(5, x * f))) }
  if (!sizes) return <><PdfHead p={p} /><p className="note">Lade …</p></>
  return (
    <>
      <PdfHead p={p} />
      <div className="pe-bar box">
        <button className="pe-tool" onClick={() => setThumbs((t) => !t)} title="Seitenleiste">☰</button>
        <button className="pe-tool" onClick={() => go(cur - 1)} title="Vorherige Seite"><ChevronLeft size={17} /></button>
        <input className="sm-in" style={{ width: 54, textAlign: 'center' }} value={cur} onChange={(e) => go(+e.target.value || 1)} aria-label="Seite" /><span className="note">/ {p.n}</span>
        <button className="pe-tool" onClick={() => go(cur + 1)} title="Nächste Seite"><ChevronRight size={17} /></button>
        <span className="pe-sep" />
        <button className="pe-tool" onClick={() => z(1 / 1.2)} title="Verkleinern"><ZoomOut size={17} /></button>
        <span className="pill">{Math.round(zoom * 100)} %</span>
        <button className="pe-tool" onClick={() => z(1.2)} title="Vergrößern"><ZoomIn size={17} /></button>
        <button className={cx('btn sm', fitW && 'on')} onClick={() => setFitW(true)}>Breite</button>
        <span className="pe-sep" />
        <Search size={15} /><input ref={qi} className="sm-in" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (hits && q === hits.q ? step(e.shiftKey ? -1 : 1) : search())} aria-label="Suchen (Strg+F)" placeholder="Suchen (Strg+F)" style={{ width: 180 }} />
        {hits && <><span className="note">{hits.length ? `${hi + 1} / ${hits.length}` : '0 Treffer'}</span><button className="pe-tool" onClick={() => step(-1)}><ChevronLeft size={15} /></button><button className="pe-tool" onClick={() => step(1)}><ChevronRight size={15} /></button></>}
        <span className="sp" />
        <a className="btn sm" href={URL.createObjectURL(new Blob([p.bytes], { type: 'application/pdf' }))} download={p.file.name}><Download size={14} /></a>
      </div>
      <div className="pe-main">
        {thumbs && <aside className="pe-side box"><div className="pe-pages">{sizes.map((_, i) => <Thumb key={i} js={p.js} i={i} width={100} sel={cur === i + 1} onClick={() => go(i + 1)} />)}</div></aside>}
        <div className="pe-canvas viewer" ref={wrap}>
          {sizes.map((s, i) => (
            <div key={i} className="pe-pagewrap" ref={(el) => { els.current[i] = el }}>
              <PageCanvas js={p.js} i={i} w={s.w} h={s.h} scale={zoom} className="pe-page">
                {hits?.some((h) => h.page === i) && <svg className="pe-svg" style={{ pointerEvents: 'none' }} viewBox={`0 0 ${s.w} ${s.h}`}>{hits.map((h, k) => h.page === i && <rect key={k} x={h.x} y={h.y} width={h.w} height={h.h} className={cx('find-hl', k === hi && 'cur')} />)}</svg>}
              </PageCanvas>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

/* ── Präsentation ── */
function Presentation() {
  const p = usePdfFile()
  return p.ready ? <PresInner key={p.key} p={p} /> : <PdfDrop p={p} label="Folien-PDF ablegen" />
}
function PresInner({ p }: any) {
  const [i, setI] = useState(0), [full, setFull] = useState(false), [black, setBlack] = useState(false), [t0, setT0] = useState<any>(null), [now, setNow] = useState(Date.now())
  const stage = useRef<any>(null), cv = useRef<any>(null), cache = useRef(new Map())
  const draw = async (k) => {
    const el = stage.current; if (!el) return
    const page = await p.js.getPage(k + 1), v = page.getViewport({ scale: 1 })
    const W = el.clientWidth, H = el.clientHeight, s = Math.min(W / v.width, H / v.height) * Math.min(2, devicePixelRatio || 1)
    const key = `${k}:${Math.round(s * 100)}`
    if (!cache.current.has(key)) cache.current.set(key, renderPage(p.js, k, s))
    const c = await cache.current.get(key)
    const t = cv.current; t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0)
    t.style.width = `${c.width / Math.min(2, devicePixelRatio || 1)}px`; t.style.height = `${c.height / Math.min(2, devicePixelRatio || 1)}px`
    if (k + 1 < p.n) { const key2 = `${k + 1}:${Math.round(s * 100)}`; if (!cache.current.has(key2)) cache.current.set(key2, renderPage(p.js, k + 1, s)) }
  }
  useEffect(() => { draw(i) }, [i, full]) // eslint-disable-line
  useEffect(() => { const f = () => { setFull(!!document.fullscreenElement); cache.current.clear(); setTimeout(() => draw(i), 60) }; document.addEventListener('fullscreenchange', f); window.addEventListener('resize', f); return () => { document.removeEventListener('fullscreenchange', f); window.removeEventListener('resize', f) } }) // eslint-disable-line
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const nav = (d) => { setBlack(false); setI((x) => Math.max(0, Math.min(p.n - 1, x + d))); if (!t0) setT0(Date.now()) }
  useEffect(() => {
    const k = (e) => {
      if (/input|textarea/i.test(e.target.tagName)) return
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n'].includes(e.key)) { e.preventDefault(); nav(1) }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p'].includes(e.key)) { e.preventDefault(); nav(-1) }
      else if (e.key === 'Home') setI(0); else if (e.key === 'End') setI(p.n - 1)
      else if (e.key === 'f' || e.key === 'F5') { e.preventDefault(); toggle() }
      else if (e.key === 'b' || e.key === '.') setBlack((b) => !b)
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  const toggle = () => { if (document.fullscreenElement) document.exitFullscreen(); else stage.current.parentElement.requestFullscreen?.().catch(() => toast('Vollbild nicht möglich')) }
  const el = t0 ? Math.floor((now - t0) / 1000) : 0
  return (
    <>
      <PdfHead p={p} extra={<button className="btn p sm" onClick={toggle}><Play size={14} /> Präsentieren</button>} />
      <div className={cx('pres', full && 'full')}>
        <div className="pres-stage" ref={stage} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); nav(e.clientX - r.left < r.width / 3 ? -1 : 1) }}>
          <canvas ref={cv} style={{ visibility: black ? 'hidden' : 'visible' }} />
        </div>
        <div className="pres-bar">
          <button className="pe-tool" onClick={() => nav(-1)}><ChevronLeft size={18} /></button><span>{i + 1} / {p.n}</span><button className="pe-tool" onClick={() => nav(1)}><ChevronRight size={18} /></button>
          <span className="sp" /><span className="note">⏱ {String(Math.floor(el / 60)).padStart(2, '0')}:{String(el % 60).padStart(2, '0')}</span>
          <button className="btn sm ghost" onClick={() => setT0(Date.now())}>Timer neu</button>
          <button className="pe-tool" onClick={toggle} title="Vollbild (F)"><Maximize size={17} /></button>
        </div>
      </div>
      {!full && <><p className="note">Tasten: → / Leertaste weiter, ← zurück, F Vollbild, B schwarzer Bildschirm, Pos1/Ende erste/letzte Folie.</p>
        <div className="pgrid small" style={{ marginTop: 10 }}>{Array.from({ length: p.n }, (_, k) => <Thumb key={k} js={p.js} i={k} width={120} sel={k === i} onClick={() => setI(k)} />)}</div></>}
    </>
  )
}

/* ── Vergleichen ── */
function Compare() {
  const a = usePdfFile(), b = usePdfFile()
  if (!a.ready) return <PdfDrop p={a} label="Erste PDF (Original) ablegen" />
  return (<>
    <PdfHead p={a} />
    {b.ready ? <PdfHead p={b} /> : <PdfDrop p={b} label="Zweite PDF (geänderte Fassung) ablegen" />}
    {b.ready && <CompareInner key={a.key + ':' + b.key} a={a} b={b} />}
  </>)
}
async function diffCanvas(ca, cb, thr = 40) {
  const W = Math.max(ca.width, cb.width), H = Math.max(ca.height, cb.height)
  const g = (c) => { const x = document.createElement('canvas'); x.width = W; x.height = H; const t = x.getContext('2d'); t.fillStyle = '#fff'; t.fillRect(0, 0, W, H); t.drawImage(c, 0, 0); return t.getImageData(0, 0, W, H) }
  const A = g(ca), B = g(cb), out = new ImageData(W, H)
  let diff = 0
  for (let k = 0; k < A.data.length; k += 4) {
    const d = Math.abs(A.data[k] - B.data[k]) + Math.abs(A.data[k + 1] - B.data[k + 1]) + Math.abs(A.data[k + 2] - B.data[k + 2])
    const lum = (A.data[k] + A.data[k + 1] + A.data[k + 2]) / 3
    if (d > thr) { diff++; const add = (B.data[k] + B.data[k + 1] + B.data[k + 2]) / 3 < lum; out.data[k] = add ? 22 : 220; out.data[k + 1] = add ? 163 : 38; out.data[k + 2] = add ? 74 : 38; out.data[k + 3] = 255 }
    else { const l = 255 - (255 - lum) * 0.25; out.data[k] = out.data[k + 1] = out.data[k + 2] = l; out.data[k + 3] = 255 }
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(out, 0, 0)
  return { canvas: c, score: diff / (W * H) }
}
function CompareInner({ a, b }: any) {
  const [scores, setScores] = useState<any>(null), [prog, setProg] = useState(0)
  const [pg, setPg] = useState(0), [view, setView] = useState('side'), [blinkB, setBlinkB] = useState(false), [op, setOp] = useState(0.5)
  const [imgs, setImgs] = useState<any>(null)
  const N = Math.max(a.n, b.n)
  useEffect(() => {
    let dead = false
    ;(async () => {
      const r = []
      for (let i = 0; i < N; i++) {
        if (dead) return
        if (i >= a.n || i >= b.n) { r.push({ i, score: 1, missing: i >= a.n ? 'A' : 'B' }); continue }
        const [ca, cb] = await Promise.all([renderPage(a.js, i, 0.5), renderPage(b.js, i, 0.5)])
        const { score } = await diffCanvas(ca, cb, 60)
        r.push({ i, score }); setProg((i + 1) / N)
      }
      if (!dead) { setScores(r); const first = r.find((x) => x.score > 0.0005); if (first) setPg(first.i) }
    })()
    return () => { dead = true }
  }, [a.js, b.js]) // eslint-disable-line
  useEffect(() => {
    let dead = false; setImgs(null)
    ;(async () => {
      const ca = pg < a.n ? await renderPage(a.js, pg, 1.5) : null, cb = pg < b.n ? await renderPage(b.js, pg, 1.5) : null
      const d = ca && cb ? (await diffCanvas(ca, cb)).canvas : null
      if (!dead) setImgs({ a: ca?.toDataURL(), b: cb?.toDataURL(), d: d?.toDataURL() })
    })()
    return () => { dead = true }
  }, [pg, a.js, b.js]) // eslint-disable-line
  useEffect(() => { if (view !== 'blink') return; const t = setInterval(() => setBlinkB((x) => !x), 700); return () => clearInterval(t) }, [view])
  const label = (s) => (s.missing ? `fehlt in ${s.missing}` : s.score < 0.0005 ? 'gleich' : `${fmtN(s.score * 100, 2)} % geändert`)
  const changed = scores?.filter((s) => s.score >= 0.0005).length
  return (
    <>
      <div className="box">
        {!scores ? <div className="progress"><div style={{ width: `${prog * 100}%` }} /><span>Vergleiche Seiten … {Math.round(prog * 100)} %</span></div>
          : <><p style={{ marginBottom: 10 }}><b>{changed === 0 ? 'Keine sichtbaren Unterschiede.' : `${changed} von ${N} Seiten unterscheiden sich.`}</b>{a.n !== b.n && ` Seitenzahl: ${a.n} vs. ${b.n}.`}</p>
            <div className="cmp-scores">{scores.map((s) => <button key={s.i} className={cx('cmp-s', s.i === pg && 'on', s.score >= 0.0005 && 'chg')} onClick={() => setPg(s.i)} title={label(s)}><span>{s.i + 1}</span><i style={{ height: `${Math.min(100, Math.max(s.score >= 0.0005 ? 8 : 0, Math.sqrt(s.score) * 300))}%` }} /></button>)}</div></>}
      </div>
      <div className="row" style={{ margin: '12px 0' }}>
        <Tabs tabs={[['side', 'Nebeneinander'], ['overlay', 'Überlagert'], ['blink', 'Blinken'], ['diff', 'Unterschiede']]} value={view} onChange={setView} />
        <span className="sp" />
        <button className="pe-tool" onClick={() => setPg((x) => Math.max(0, x - 1))}><ChevronLeft size={17} /></button><span>Seite {pg + 1} / {N}</span><button className="pe-tool" onClick={() => setPg((x) => Math.min(N - 1, x + 1))}><ChevronRight size={17} /></button>
        {scores && <span className="pill">{label(scores[pg])}</span>}
      </div>
      {view === 'overlay' && <label className="label inline" style={{ marginBottom: 10 }}>A <input type="range" min={0} max={1} step={0.01} value={op} onChange={(e) => setOp(+e.target.value)} /> B</label>}
      {!imgs ? <p className="note">Rendere …</p> : (
        <div className={cx('cmp-view', 'cmp-' + view)}>
          {view === 'side' && <><figure><figcaption>A · {a.file.name}</figcaption>{imgs.a ? <img src={imgs.a} alt="A" /> : <div className="cmp-miss">Seite fehlt</div>}</figure><figure><figcaption>B · {b.file.name}</figcaption>{imgs.b ? <img src={imgs.b} alt="B" /> : <div className="cmp-miss">Seite fehlt</div>}</figure></>}
          {view === 'overlay' && <div className="cmp-stack">{imgs.a && <img src={imgs.a} alt="A" />}{imgs.b && <img src={imgs.b} alt="B" style={{ opacity: op }} />}</div>}
          {view === 'blink' && <div className="cmp-stack"><img src={(blinkB ? imgs.b : imgs.a) || imgs.a || imgs.b} alt="" /><span className="cmp-tag">{blinkB ? 'B' : 'A'}</span></div>}
          {view === 'diff' && (imgs.d ? <div><img src={imgs.d} alt="Unterschiede" /><p className="note"><span style={{ color: '#16a34a' }}>■</span> neu in B · <span style={{ color: '#dc2626' }}>■</span> entfernt aus A</p></div> : <p className="note">Seite fehlt in einer der Dateien.</p>)}
        </div>
      )}
    </>
  )
}

/* ── Bildschirmfoto eines Bereichs ── */
function Screenshot() {
  const p = usePdfFile()
  return p.ready ? <ShotInner key={p.key} p={p} /> : <PdfDrop p={p} />
}
function ShotInner({ p }: any) {
  const sizes = useSizes(p.js)
  const [pg, setPg] = useState(0), [r, setR] = useState<any>(null), [dpi, setDpi] = useState(300), [fmt, setFmt] = useState('png'), [trans, setTrans] = useState(false)
  const el = useRef<any>(null), drag = useRef<any>(null), wrap = useRef<any>(null)
  const [zoom, setZoom] = useState(1)
  useEffect(() => { if (sizes && wrap.current) setZoom(Math.min(1.6, (wrap.current.clientWidth - 10) / sizes[pg].w)) }, [sizes, pg])
  if (!sizes) return <PdfHead p={p} />
  const s = sizes[pg]
  const pos = (e) => { const b = el.current.getBoundingClientRect(); return [Math.max(0, Math.min(s.w, (e.clientX - b.left) / zoom)), Math.max(0, Math.min(s.h, (e.clientY - b.top) / zoom))] }
  const grab = async () => {
    const k = dpi / 72, c = await renderPage(p.js, pg, k, { bg: trans ? null : '#fff' })
    const a = r || { x: 0, y: 0, w: s.w, h: s.h }
    const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(a.w * k)); o.height = Math.max(1, Math.round(a.h * k))
    o.getContext('2d').drawImage(c, Math.round(a.x * k), Math.round(a.y * k), o.width, o.height, 0, 0, o.width, o.height)
    return o
  }
  const save = async () => { const c = await grab(); download(await canvasBlob(c, `image/${fmt}`, 0.92), `${baseName(p.file.name)}-s${pg + 1}.${fmt === 'jpeg' ? 'jpg' : fmt}`) }
  const copy = async () => { try { const c = await grab(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob(c) })]); toast('Bild kopiert') } catch { toast('Kopieren nicht möglich – bitte herunterladen') } }
  const px = r ? `${Math.round(r.w * dpi / 72)} × ${Math.round(r.h * dpi / 72)} px` : `ganze Seite · ${Math.round(s.w * dpi / 72)} × ${Math.round(s.h * dpi / 72)} px`
  return (
    <>
      <PdfHead p={p} />
      <Dock>
        <button className="pe-tool" onClick={() => { setPg((x) => Math.max(0, x - 1)); setR(null) }}><ChevronLeft size={17} /></button><span>Seite {pg + 1} / {p.n}</span><button className="pe-tool" onClick={() => { setPg((x) => Math.min(p.n - 1, x + 1)); setR(null) }}><ChevronRight size={17} /></button>
        <label className="label inline">Auflösung <select value={dpi} onChange={(e) => setDpi(+e.target.value)}>{[72, 150, 300, 600].map((d) => <option key={d} value={d}>{d} dpi</option>)}</select></label>
        <label className="label inline">Format <select value={fmt} onChange={(e) => setFmt(e.target.value)}><option value="png">PNG</option><option value="jpeg">JPG</option><option value="webp">WebP</option></select></label>
        {fmt !== 'jpeg' && <label className="label inline"><input type="checkbox" checked={trans} onChange={(e) => setTrans(e.target.checked)} /> Transparent</label>}
        <span className="note">{px}</span><span className="sp" />
        {r && <button className="btn sm ghost" onClick={() => setR(null)}>Auswahl aufheben</button>}
        <button className="btn" onClick={copy}><Copy size={14} /> Kopieren</button><button className="btn p" onClick={save}><Download size={14} /> Speichern</button>
      </Dock>
      <p className="note" style={{ margin: '8px 0' }}>Ziehe einen Rahmen um den gewünschten Bereich. Ohne Auswahl wird die ganze Seite gespeichert.</p>
      <div ref={wrap} className="pe-canvas solo">
        <PageCanvas js={p.js} i={pg} w={s.w} h={s.h} scale={zoom} className="pe-page" eager onRef={(x) => (el.current = x)}>
          <svg className="pe-svg t-rect" viewBox={`0 0 ${s.w} ${s.h}`}
            onPointerDown={(e) => { const [x, y] = pos(e); drag.current = [x, y]; setR({ x, y, w: 0, h: 0 }); e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={(e) => { if (!drag.current) return; const [x, y] = pos(e), [x0, y0] = drag.current; setR({ x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }) }}
            onPointerUp={() => { drag.current = null; setR((q) => (q && q.w > 3 && q.h > 3 ? q : null)) }}>
            {r && <><path d={`M0 0H${s.w}V${s.h}H0Z M${r.x} ${r.y}V${r.y + r.h}H${r.x + r.w}V${r.y}Z`} fill="rgba(0,0,0,.45)" fillRule="evenodd" /><rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#3b82f6" strokeWidth={1.5 / zoom} strokeDasharray={`${4 / zoom}`} /></>}
          </svg>
        </PageCanvas>
      </div>
    </>
  )
}

/* ── Umwandeln nach PDF ── */
const LAYOUT = [
  { k: 'paper', l: 'Papier', t: 'select', v: 'A4', o: Object.keys(PAPER).filter((x) => x !== 'Tabloid') },
  { k: 'landscape', l: 'Querformat', t: 'check' },
  { k: 'margin', l: 'Rand', t: 'range', v: 20, min: 5, max: 40, unit: ' mm' },
  { k: 'size', l: 'Schriftgröße', t: 'range', v: 11, min: 7, max: 18, step: 0.5, unit: ' pt' },
  { k: 'family', l: 'Schrift', t: 'select', v: 'sans', o: [['sans', 'Serifenlos'], ['serif', 'Serif'], ['mono', 'Monospace']] },
  { k: 'pageNumbers', l: 'Seitenzahlen', t: 'check', v: true },
]
const PRINT_CSS = `body{font:11pt/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:#111;max-width:800px;margin:0 auto;padding:24px}h1,h2,h3{line-height:1.2;margin:1.2em 0 .5em}h1{font-size:2em}h2{font-size:1.5em;border-bottom:1px solid #ddd;padding-bottom:.2em}pre{background:#f5f5f7;padding:12px;border-radius:6px;overflow:auto;white-space:pre-wrap}code{font:.92em ui-monospace,Menlo,Consolas,monospace;background:#f1f1f3;padding:.1em .3em;border-radius:3px}pre code{background:none;padding:0}blockquote{border-left:3px solid #ccc;margin:0;padding-left:14px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f3f3f5}img{max-width:100%}a{color:#1d4ed8}@page{margin:18mm}@media print{body{padding:0;max-width:none}}`
function printHtml(html, title = 'Dokument', css = PRINT_CSS) {
  const f = document.createElement('iframe')
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(f)
  const d = f.contentDocument
  d.open(); d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '')}</title><style>${css}</style></head><body>${html}</body></html>`); d.close()
  const go = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000) }
  const imgs = [...d.images]; Promise.all(imgs.map((i) => (i.complete ? 0 : new Promise<any>((r) => { i.onload = i.onerror = r })))).then(() => setTimeout(go, 150))
}
const sanitize = async (html) => {  return DOMPurify.sanitize(html, { WHOLE_DOCUMENT: false, FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'], FORBID_ATTR: ['onerror', 'onload'] }) }

/* Gemeinsamer Rahmen: Quelltext/Datei links, Optionen, Erzeugen */
function ConvTool({ def }: any) {
  const [src, setSrc] = useLocal(`conv:${def.slug}`, def.sample || '')
  const [file, setFile] = useState<any>(null) // für binäre Quellen
  const [o, set] = useForm(def.layout === false ? [] : [...LAYOUT, ...(def.extra || [])], [def.slug])
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const [html, setHtml] = useState('')
  const dsrc = useDebounced(src, 250)
  useEffect(() => { let dead = false; if (def.preview && !def.binary) def.preview(dsrc).then((h) => !dead && setHtml(h)).catch(() => {}); return () => { dead = true } }, [dsrc]) // eslint-disable-line
  useEffect(() => { let dead = false; if (def.binary && file) { setHtml(''); def.preview?.(file).then((h) => !dead && setHtml(h)).catch((e) => !dead && setHtml(`<p style="color:#b91c1c">${String(e.message || e)}</p>`)) } return () => { dead = true } }, [file]) // eslint-disable-line
  const name = (file ? baseName(file.name) : def.outName || 'dokument') + '.pdf'
  const make = () => run(async () => { setRes(null); let blob = await def.make({ src, file, o, html }); if (!(blob instanceof Blob)) blob = await savePdf(blob); setRes({ blob, name, note: def.note }) })
  return (
    <>
      {def.binary ? (file ? <div className="pdf-head"><b>{file.name}</b><span className="sp" /><button className="btn sm ghost" onClick={() => { setFile(null); setRes(null) }}>Andere Datei</button></div>
        : <Drop accept={def.accept} onFiles={(fs) => setFile(fs[0])} label={def.dropLabel} />)
        : <div className="box"><div className="io-head">{def.srcLabel || 'Text'}<span className="sp" />{def.accept && <label className="btn sm ghost">Datei öffnen<input type="file" hidden accept={def.accept} onChange={async (e) => { const f = e.target.files[0]; if (f) setSrc(await f.text()); e.target.value = '' }} /></label>}<button className="btn sm ghost" onClick={() => setSrc('')}>Leeren</button></div>
          <textarea className="mono" rows={14} value={src} onChange={(e) => setSrc(e.target.value)} aria-label={def.ph} placeholder={def.ph} spellCheck={false} /></div>}
      {(def.binary ? file : true) && <div className="box">
        <Form spec={def.layout === false ? [] : [...LAYOUT, ...(def.extra || [])]} vals={o} set={set} />
        <div className="row">
          <RunBtn busy={busy} disabled={def.binary ? !file : !src.trim()} onClick={make}>PDF erstellen</RunBtn>
          {def.print && <button className="btn" disabled={!html} onClick={() => printHtml(html, baseName(name))}><Printer size={15} /> Über Browser drucken</button>}
        </div>
        {def.print && <p className="note" style={{ marginTop: 8 }}>„PDF erstellen“ erzeugt die Datei direkt (Text auswählbar). „Über Browser drucken“ nutzt das Druckmenü – dort „Als PDF speichern“ wählen; das unterstützt jede Schrift und Sprache.</p>}
      </div>}
      <Err e={err} />
      {res && <ResultPdf {...res} />}
      {html && def.preview && <div className="box"><div className="io-head">Vorschau</div><iframe title="Vorschau" sandbox="" className="conv-prev" srcDoc={`<!doctype html><meta charset="utf-8"><style>${PRINT_CSS}</style>${html}`} /></div>}
    </>
  )
}
const LO = (o) => ({ paper: o.paper, landscape: o.landscape, margin: +o.margin, size: +o.size, family: o.family, pageNumbers: o.pageNumbers, title: o.title, header: o.header })
const htmlDom = (html) => { const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'); return d.body }

const MD_SAMPLE = `# Projektbericht\n\nDas ist **Markdown** mit *kursivem* Text, \`Code\` und einem [Link](https://example.org).\n\n## Aufgaben\n\n- [x] Entwurf fertig\n- [ ] Korrektur lesen\n  - Rechtschreibung\n  - Zahlen prüfen\n\n> Ein Zitat sieht so aus.\n\n| Monat | Umsatz |\n|---|---:|\n| Januar | 1.200 € |\n| Februar | 1.450 € |\n\n\`\`\`js\nconsole.log('Hallo Yomi')\n\`\`\`\n`
const HTML_SAMPLE = `<h1>Rechnung 2026-014</h1>\n<p>Vielen Dank für Ihren Auftrag. <strong>Zahlbar innerhalb von 14 Tagen.</strong></p>\n<table>\n  <tr><th>Position</th><th>Menge</th><th>Preis</th></tr>\n  <tr><td>Beratung</td><td>3 h</td><td>270,00 €</td></tr>\n  <tr><td>Umsetzung</td><td>8 h</td><td>720,00 €</td></tr>\n</table>\n<p><em>Mit freundlichen Grüßen</em></p>`
const TEXT_SAMPLE = 'Notizen\n\nHier steht ganz normaler Text. Lange Zeilen werden automatisch umbrochen, leere Zeilen trennen Absätze.\n\nUmlaute wie äöü ß funktionieren genauso wie Sonderzeichen: € – „Anführungszeichen“.'

const textToPdf = { slug: 'text-to-pdf', name: 'Text zu PDF', desc: 'Einfachen Text in ein sauberes, mehrseitiges PDF verwandeln', C: ConvTool, sample: TEXT_SAMPLE, accept: '.txt,.md,.csv,.log,text/*', outName: 'text', ph: 'Text hier einfügen …',
  extra: [{ k: 'mono', l: 'Zeilen exakt übernehmen (Monospace)', t: 'check' }, { k: 'title', l: 'Kopfzeile', t: 'text', ph: 'optional' }],
  make: async ({ src, o }) => layoutPdf(textToBlocks(src, { mono: o.mono }), { ...LO(o), header: o.title, title: o.title }) }
const mdToPdf = { slug: 'markdown-to-pdf', name: 'Markdown zu PDF', desc: 'Markdown als gestaltetes PDF ausgeben (jede Sprache über den Druckweg)', C: ConvTool, sample: MD_SAMPLE, accept: '.md,.markdown,.txt', outName: 'markdown', srcLabel: 'Markdown', print: true,
  preview: async (s) => { return sanitize(marked.parse(s, { gfm: true })) },
  make: async ({ src, o }) => { const toks = marked.lexer(src, { gfm: true }); const h = toks.find((t) => t.type === 'heading'); return layoutPdf(mdToBlocks(toks), { ...LO(o), title: (h as any)?.text }) } }
const htmlToPdf = { slug: 'html-to-pdf', name: 'HTML zu PDF', desc: 'Bereinigtes HTML als PDF ausgeben – direkt oder über den Browser-Druck', C: ConvTool, sample: HTML_SAMPLE, accept: '.html,.htm', outName: 'seite', srcLabel: 'HTML', print: true,
  preview: (s) => sanitize(s),
  make: async ({ src, o }) => { const clean = await sanitize(src); const dom = htmlDom(clean); return layoutPdf(await htmlToBlocks(dom), { ...LO(o), title: dom.querySelector('h1')?.textContent }) } }
const MAMMOTH = { styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Titel'] => h1:fresh", "p[style-name='Untertitel'] => h2:fresh"] }
const docxToPdf = { slug: 'docx-to-pdf', name: 'Word zu PDF', desc: 'Word-Dokumente (DOCX) in PDF mit auswählbarem Text umwandeln', C: ConvTool, binary: true, accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', dropLabel: 'DOCX-Datei ablegen', print: true,
  note: 'Vereinfachte Umwandlung: Überschriften, Absätze, Listen, Tabellen und Bilder werden übernommen; exaktes Seitenlayout, Spalten und Kopfzeilen nicht.',
  preview: async (file) => { const mammoth = (await import('mammoth')).default; const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, MAMMOTH); return sanitize(r.value) },
  make: async ({ file, o, html }) => {
    let h = html
    if (!h) { const mammoth = (await import('mammoth')).default; h = await sanitize((await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, MAMMOTH)).value) }
    const dom = htmlDom(h); const blocks = await htmlToBlocks(dom)
    if (!blocks.length) throw new Error('Im Dokument wurde kein Inhalt gefunden.')
    return layoutPdf(blocks, { ...LO(o), title: baseName(file.name) })
  } }

/* PowerPoint: Folien mit Text, Formen und Bildern nachzeichnen */
const EMU = 12700
const NS = { a: 'http://schemas.openxmlformats.org/drawingml/2006/main', p: 'http://schemas.openxmlformats.org/presentationml/2006/main', r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships' }
const q1 = (el, ns, tag) => el?.getElementsByTagNameNS(NS[ns], tag)[0] || null
const qa = (el, ns, tag) => (el ? [...el.getElementsByTagNameNS(NS[ns], tag)] : [])
const kids = (el, ns, tag?) => (el ? [...el.children].filter((c) => c.namespaceURI === NS[ns] && (!tag || c.localName === tag)) : [])
async function pptxModel(file) {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const xml = async (path) => { const f = zip.file(path); return f ? new DOMParser().parseFromString(await f.async('text'), 'application/xml') : null }
  const rels = async (path) => { const dir = path.replace(/[^/]+$/, ''), name = path.split('/').pop(), d = await xml(`${dir}_rels/${name}.rels`); const m: Record<string, any> = {}; d && [...d.getElementsByTagName('Relationship')].forEach((r) => { m[r.getAttribute('Id')] = { target: resolve(dir, r.getAttribute('Target')), type: r.getAttribute('Type') } }); return m }
  const resolve = (dir, t) => { if (t.startsWith('/')) return t.slice(1); const parts = (dir + t).split('/'), out = []; for (const x of parts) { if (x === '..') out.pop(); else if (x !== '.') out.push(x) } return out.join('/') }
  const pres = await xml('ppt/presentation.xml'); if (!pres) throw new Error('Keine gültige PowerPoint-Datei (.pptx).')
  const sz = q1(pres, 'p', 'sldSz'), W = (+sz?.getAttribute('cx') || 9144000) / EMU, H = (+sz?.getAttribute('cy') || 6858000) / EMU
  const prels = await rels('ppt/presentation.xml')
  const ids = qa(pres, 'p', 'sldId').map((s) => prels[s.getAttributeNS(NS.r, 'id')]?.target).filter(Boolean)
  // Theme-Farben
  const theme: Record<string, any> = {}
  const masterCache: Record<string, any> = {}
  const getLayout = async (path) => {
    if (masterCache[path]) return masterCache[path]
    const d = await xml(path), r = await rels(path)
    return (masterCache[path] = { d, r })
  }
  const slides = []
  for (const path of ids) {
    const d = await xml(path), r = await rels(path)
    const layoutPath = Object.values(r).find((x) => /slideLayout$/.test(x.type))?.target
    const layout = layoutPath ? await getLayout(layoutPath) : null
    const masterPath = layout && Object.values(layout.r as Record<string, any>).find((x: any) => /slideMaster$/.test(x.type))?.target
    const master = masterPath ? await getLayout(masterPath) : null
    if (master && !theme.loaded) {
      const tp = Object.values(master.r as Record<string, any>).find((x: any) => /theme$/.test(x.type))?.target, td = tp && await xml(tp)
      const cs = q1(td, 'a', 'clrScheme'); kids(cs, 'a').forEach((c) => { const v = q1(c, 'a', 'srgbClr')?.getAttribute('val') || q1(c, 'a', 'sysClr')?.getAttribute('lastClr'); if (v) theme[c.localName] = v }); theme.loaded = true
    }
    slides.push({ d, r, layout, master, path })
  }
  const media = async (target) => { const f = zip.file(target); if (!f) return null; return { bytes: await f.async('uint8array'), ext: target.split('.').pop().toLowerCase() } }
  return { W, H, slides, theme, media }
}
function color(el, theme) {
  if (!el) return null
  const s = q1(el, 'a', 'srgbClr')?.getAttribute('val'); if (s) return s
  const sc = q1(el, 'a', 'schemeClr')?.getAttribute('val'); if (sc) return theme[{ tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }[sc] || sc] || null
  return null
}
const phKey = (sp) => { const ph = q1(q1(sp, 'p', 'nvPr') || sp, 'p', 'ph'); return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') } : null }
function findPh(doc, key) {
  if (!doc || !key) return null
  const sps = qa(doc, 'p', 'sp')
  return sps.find((s) => { const k = phKey(s); return k && key.idx && k.idx === key.idx }) || sps.find((s) => { const k = phKey(s); return k && (k.type === key.type || (key.type === 'ctrTitle' && k.type === 'title') || (key.type === 'subTitle' && k.type === 'body')) })
}
const xfrm = (sp) => { const x = q1(sp, 'a', 'xfrm'); const off = q1(x, 'a', 'off'), ext = q1(x, 'a', 'ext'); return off && ext ? { x: +off.getAttribute('x') / EMU, y: +off.getAttribute('y') / EMU, w: +ext.getAttribute('cx') / EMU, h: +ext.getAttribute('cy') / EMU } : null }
async function pptxToPdf({ file, o }) {
  const m = await pptxModel(file)
  if (!m.slides.length) throw new Error('Keine Folien gefunden.')
  const doc = await PDFDocument.create()
  const all = m.slides.map((s) => qa(s.d, 'a', 't').map((t) => t.textContent).join(' ')).join(' ')
  const F = await embedFonts(doc, all, 'sans')
  const imgCache = new Map()
  for (const s of m.slides) {
    const page = doc.addPage([m.W, m.H]), H = m.H
    const bgc = color(q1(q1(s.d, 'p', 'bg'), 'a', 'solidFill'), m.theme) || color(q1(q1(s.layout?.d, 'p', 'bg'), 'a', 'solidFill'), m.theme) || color(q1(q1(s.master?.d, 'p', 'bg'), 'a', 'solidFill'), m.theme)
    if (bgc) page.drawRectangle({ x: 0, y: 0, width: m.W, height: H, color: hexRgb('#' + bgc) })
    const tree = q1(s.d, 'p', 'spTree')
    const walk = async (node) => {
      for (const el of [...node.children]) {
        const tag = el.localName
        if (tag === 'grpSp') { await walk(el); continue }
        if (tag === 'pic') {
          const id = q1(el, 'a', 'blip')?.getAttributeNS(NS.r, 'embed'), rel = id && s.r[id], box = xfrm(el)
          if (!rel || !box) continue
          try {
            if (!imgCache.has(rel.target)) {
              const md = await m.media(rel.target); let img = null
              if (md && /png/.test(md.ext)) img = await doc.embedPng(md.bytes)
              else if (md && /jpe?g/.test(md.ext)) img = await doc.embedJpg(md.bytes)
              else if (md && /gif|bmp|webp/.test(md.ext)) { const bl = new Blob([md.bytes as BlobPart]); const bm = await createImageBitmap(bl); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); img = await doc.embedPng(new Uint8Array(await (await canvasBlob(c)).arrayBuffer())) }
              imgCache.set(rel.target, img)
            }
            const img = imgCache.get(rel.target); if (img) page.drawImage(img, { x: box.x, y: H - box.y - box.h, width: box.w, height: box.h })
          } catch { /* Bild übersprungen */ }
          continue
        }
        if (tag === 'graphicFrame') {
          const box = xfrm(q1(el, 'p', 'xfrm') ? el : el) || (() => { const x = q1(el, 'p', 'xfrm'); const off = q1(x, 'a', 'off'), ext = q1(x, 'a', 'ext'); return off && ext ? { x: +off.getAttribute('x') / EMU, y: +off.getAttribute('y') / EMU, w: +ext.getAttribute('cx') / EMU, h: +ext.getAttribute('cy') / EMU } : null })()
          const tbl = q1(el, 'a', 'tbl'); if (!tbl || !box) continue
          const rows = qa(tbl, 'a', 'tr'), cols = qa(tbl, 'a', 'gridCol').map((c) => +c.getAttribute('w') / EMU)
          let y = box.y
          for (const tr of rows) {
            const rh = Math.max(18, +tr.getAttribute('h') / EMU || 0); let x = box.x
            kids(tr, 'a', 'tc').forEach((tc, ci) => {
              const cw = cols[ci] || box.w / Math.max(1, cols.length)
              page.drawRectangle({ x, y: H - y - rh, width: cw, height: rh, borderColor: rgb(0.7, 0.7, 0.72), borderWidth: 0.6 })
              const t = clean(qa(tc, 'a', 't').map((n) => n.textContent).join(' '), F.r), fs = 11
              wrapText(t, F.r, fs, cw - 8).slice(0, Math.max(1, Math.floor((rh - 4) / (fs * 1.2)))).forEach((l, li) => l && page.drawText(l, { x: x + 4, y: H - y - 4 - fs * (0.9 + li * 1.2), size: fs, font: F.r, color: rgb(0.1, 0.1, 0.1) }))
              x += cw
            })
            y += rh
          }
          continue
        }
        if (tag !== 'sp' && tag !== 'cxnSp') continue
        const key = phKey(el)
        const lph = findPh(s.layout?.d, key), mph = findPh(s.master?.d, key)
        const box = xfrm(el) || xfrm(lph) || xfrm(mph)
        if (!box) continue
        const spPr = q1(el, 'p', 'spPr')
        const fillC = spPr && kids(spPr, 'a', 'solidFill')[0] ? color(kids(spPr, 'a', 'solidFill')[0], m.theme) : null
        const ln = q1(spPr, 'a', 'ln'), lnC = ln && !q1(ln, 'a', 'noFill') ? color(q1(ln, 'a', 'solidFill'), m.theme) : null
        const geom = q1(spPr, 'a', 'prstGeom')?.getAttribute('prst')
        if (fillC || lnC) {
          const opt = { color: fillC ? hexRgb('#' + fillC) : undefined, borderColor: lnC ? hexRgb('#' + lnC) : undefined, borderWidth: lnC ? (+ln.getAttribute('w') || 12700) / EMU : 0 }
          if (geom === 'ellipse') page.drawEllipse({ x: box.x + box.w / 2, y: H - box.y - box.h / 2, xScale: box.w / 2, yScale: box.h / 2, ...opt })
          else if (tag === 'cxnSp' || geom === 'line') page.drawLine({ start: { x: box.x, y: H - box.y }, end: { x: box.x + box.w, y: H - box.y - box.h }, thickness: opt.borderWidth || 1, color: opt.borderColor || rgb(0, 0, 0) })
          else page.drawRectangle({ x: box.x, y: H - box.y - box.h, width: box.w, height: box.h, ...opt })
        }
        const tx = q1(el, 'p', 'txBody'); if (!tx) continue
        const isTitle = key && /title|ctrTitle/i.test(key.type)
        const defSz = isTitle ? (key.type === 'ctrTitle' ? 44 : 32) : key?.type === 'subTitle' ? 22 : 18
        const lvlSz = (lvl) => { for (const d of [lph, mph]) { const v = q1(q1(d, 'a', `lvl${lvl + 1}pPr`), 'a', 'defRPr')?.getAttribute('sz'); if (v) return +v / 100 } const ms = q1(s.master?.d, 'p', isTitle ? 'titleStyle' : 'bodyStyle'); const v = q1(q1(ms, 'a', `lvl${lvl + 1}pPr`), 'a', 'defRPr')?.getAttribute('sz'); return v ? +v / 100 : defSz }
        const bodyPr = q1(tx, 'a', 'bodyPr'), anchor = bodyPr?.getAttribute('anchor') || q1(q1(lph, 'a', 'bodyPr'), 'a', 'bodyPr')?.getAttribute('anchor') || (isTitle ? 'ctr' : 't')
        const ins = { l: (+bodyPr?.getAttribute('lIns') || 91440) / EMU, r: (+bodyPr?.getAttribute('rIns') || 91440) / EMU, t: (+bodyPr?.getAttribute('tIns') || 45720) / EMU, b: (+bodyPr?.getAttribute('bIns') || 45720) / EMU }
        const scale = (+q1(bodyPr, 'a', 'normAutofit')?.getAttribute('fontScale') || 100000) / 100000
        const lines = []
        for (const para of kids(tx, 'a', 'p')) {
          const pPr = q1(para, 'a', 'pPr'), lvl = +(pPr?.getAttribute('lvl') || 0), algn = pPr?.getAttribute('algn') || (key?.type === 'ctrTitle' || key?.type === 'subTitle' || (!key && fillC) ? 'ctr' : 'l')
          const runs = kids(para, 'a').filter((x) => x.localName === 'r' || x.localName === 'br' || x.localName === 'fld')
          const first = runs.find((x) => x.localName !== 'br'), rPr = q1(first, 'a', 'rPr')
          const size = ((+rPr?.getAttribute('sz') || 0) / 100 || lvlSz(lvl)) * scale
          const bold = rPr?.getAttribute('b') === '1' || (isTitle && rPr?.getAttribute('b') !== '0' && false)
          const col = color(q1(rPr, 'a', 'solidFill'), m.theme) || color(q1(q1(q1(lph || mph, 'a', 'lvl1pPr'), 'a', 'defRPr'), 'a', 'solidFill'), m.theme) || m.theme.dk1 || '000000'
          let text = runs.map((x) => (x.localName === 'br' ? '\n' : q1(x, 'a', 't')?.textContent || '')).join('')
          const bullet = !isTitle && key?.type !== 'subTitle' && key && text && !q1(pPr, 'a', 'buNone') ? (q1(pPr, 'a', 'buChar')?.getAttribute('char') || (key.type === 'body' || key.type === 'obj' || !key.type ? '•' : '')) : q1(pPr, 'a', 'buChar')?.getAttribute('char') || ''
          const font = bold ? F.b : F.r
          text = clean(text, font)
          const indent = lvl * size * 1.2 + (bullet ? size * 0.9 : 0)
          const wr = text ? wrapText(text, font, size, Math.max(10, box.w - ins.l - ins.r - indent)) : ['']
          wr.forEach((l, k) => lines.push({ s: l, size, font, col, algn, indent, bullet: k === 0 ? clean(bullet, F.r) : '' }))
        }
        const total = lines.reduce((a, l) => a + l.size * 1.2, 0), avail = box.h - ins.t - ins.b
        let y = box.y + ins.t + (anchor === 'ctr' ? Math.max(0, (avail - total) / 2) : anchor === 'b' ? Math.max(0, avail - total) : 0)
        for (const l of lines) {
          y += l.size * 1.2
          if (!l.s && !l.bullet) continue
          const w = l.font.widthOfTextAtSize(l.s, l.size), x0 = box.x + ins.l + l.indent
          const x = l.algn === 'ctr' ? box.x + (box.w - w) / 2 : l.algn === 'r' ? box.x + box.w - ins.r - w : x0
          if (l.bullet) page.drawText(l.bullet, { x: x0 - l.size * 0.9, y: H - y + l.size * 0.25, size: l.size, font: F.r, color: hexRgb('#' + l.col) })
          if (l.s) page.drawText(l.s, { x, y: H - y + l.size * 0.25, size: l.size, font: l.font, color: hexRgb('#' + l.col) })
        }
      }
    }
    if (tree) await walk(tree)
    if (o.numbers) { const t = String(doc.getPageCount()); page.drawText(t, { x: m.W - 24 - F.r.widthOfTextAtSize(t, 10), y: 14, size: 10, font: F.r, color: rgb(0.5, 0.5, 0.5) }) }
  }
  doc.setTitle(baseName(file.name)); doc.setProducer('Yomi')
  return savePdf(doc)
}
const pptx = { slug: 'pptx-to-pdf', name: 'PowerPoint zu PDF', desc: 'PowerPoint-Folien (PPTX) in ein PDF umwandeln, eine Folie pro Seite', C: ConvTool, binary: true, layout: false, accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', dropLabel: 'PPTX-Datei ablegen',
  extra: [], note: 'Vereinfachte Umwandlung: Texte, einfache Formen, Tabellen und Bilder werden übernommen. Diagramme, SmartArt, Effekte und eingebettete Schriften nicht.',
  make: (x) => pptxToPdf({ ...x, o: { numbers: false } }) }

/* ── LaTeX ── */
const TEX_SAMPLE = String.raw`\documentclass{article}
\usepackage{amsmath}
\title{Kleine Notiz}
\author{Yomi}
\begin{document}
\maketitle

\section{Einleitung}
Das ist \textbf{LaTeX} im Browser. Formeln gehen inline wie $E = mc^2$ oder abgesetzt:
\[
  \int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
\]

\subsection{Liste}
\begin{itemize}
  \item Erster Punkt
  \item Zweiter Punkt mit \emph{Betonung}
\end{itemize}

\begin{enumerate}
  \item Summe: $\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$
  \item Matrix: $\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$
\end{enumerate}
\end{document}
`
const PKGS = ['echo', 'gensymb', 'graphicx', 'hyperref', 'latexsym', 'multicol', 'picture', 'stix', 'textcomp', 'textgreek', 'xcolor', 'comment', 'calc', 'pict2e']
function stripPkgs(src) {
  const dropped = []
  const text = src.replace(/\\usepackage(\[[^\]]*\])?\{([^}]*)\}/g, (m, opt, names) => {
    const keep = names.split(',').map((x) => x.trim()).filter((n) => { const ok = PKGS.includes(n); if (!ok && n) dropped.push(n); return ok })
    return keep.length ? `\\usepackage${opt || ''}{${keep.join(',')}}` : ''
  })
  return { text, dropped }
}
function LatexEditor() {
  const [src, setSrc] = useLocal('latex:src', TEX_SAMPLE)
  const ds = useDebounced(src, 500)
  const [html, setHtml] = useState(''), [err, setErr] = useState<any>(null), [busy, setBusy] = useState(false), [dropped, setDropped] = useState([])
  const frame = useRef<any>(null)
  useEffect(() => {
    let dead = false
    ;(async () => {
      setBusy(true)
      try {
        const { parse, HtmlGenerator } = await import('latex.js')
        const gen = new HtmlGenerator({ hyphenate: false })
        const base = new URL('latex/', location.href).href
        const { text, dropped } = stripPkgs(ds)
        const d = parse(text, { generator: gen }).htmlDocument(base)
        if (!dead) setDropped(dropped)
        const st = d.createElement('style'); st.textContent = '@media print{body{margin:0}.page{box-shadow:none}} body{background:#fff}'; d.head.appendChild(st)
        if (!dead) { setHtml('<!doctype html>' + d.documentElement.outerHTML); setErr(null) }
      } catch (e) {
        if (!dead) setErr(new Error((e.location ? `Zeile ${e.location.start.line}: ` : '') + String(e.message || e).slice(0, 300)))
      } finally { if (!dead) setBusy(false) }
    })()
    return () => { dead = true }
  }, [ds])
  const print = () => { const w = frame.current?.contentWindow; if (w) { w.focus(); w.print() } }
  return (
    <>
      <div className="latex">
        <div className="box"><div className="io-head">LaTeX<span className="sp" /><label className="btn sm ghost">.tex öffnen<input type="file" hidden accept=".tex,text/*" onChange={async (e) => { const f = e.target.files[0]; if (f) setSrc(await f.text()) }} /></label><button className="btn sm ghost" onClick={() => download(new Blob([src], { type: 'text/x-tex' }), 'dokument.tex')}>.tex speichern</button><button className="btn sm ghost" onClick={() => setSrc(TEX_SAMPLE)}>Beispiel</button></div>
          <textarea className="mono" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} rows={28} /></div>
        <div className="box"><div className="io-head">Vorschau {busy && <span className="note">· setze …</span>}<span className="sp" /><button className="btn p sm" disabled={!html} onClick={print}><Printer size={14} /> Als PDF drucken</button></div>
          <Err e={err} />
          {dropped.length > 0 && <p className="note">Ignorierte Pakete (Mathe läuft trotzdem über KaTeX): {dropped.join(', ')}</p>}
          <iframe ref={frame} title="LaTeX-Vorschau" className="latex-prev" srcDoc={html} sandbox="allow-same-origin allow-scripts allow-modals" /></div>
      </div>
      <p className="note">Läuft komplett im Browser mit latex.js: unterstützt die üblichen Textbefehle, Gliederung, Listen und Mathe (KaTeX). Pakete wie TikZ oder BibTeX gehen nicht. PDF entsteht über „Als PDF drucken“ → „Als PDF speichern“.</p>
    </>
  )
}

const xlsxToPdf = { slug: 'xlsx-to-pdf', name: 'Excel zu PDF', desc: 'Tabellenblätter (XLSX) als PDF ausgeben – ein Abschnitt je Blatt', C: ConvTool, binary: true, accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', dropLabel: 'XLSX-Datei ablegen', print: true, k: 'tabelle spreadsheet excel calc',
  extra: [{ k: 'headers', l: 'Erste Zeile als Kopf', t: 'check', v: true }],
  note: 'Übernommen werden Werte und Datumsangaben; Formeln erscheinen mit ihrem letzten gespeicherten Ergebnis, Farben und Zellformate nicht.',
  preview: async (file) => { const { readXlsx, sheetsToHtml } = await import('../lib/xlsx.ts'); const sh = await readXlsx(await file.arrayBuffer()); if (!sh.some((x) => x.rows.length)) throw new Error('Die Tabelle ist leer.'); return sheetsToHtml(sh) },
  make: async ({ file, o }) => {
    const { readXlsx, sheetsToHtml } = await import('../lib/xlsx.ts')
    const sh = await readXlsx(await file.arrayBuffer())
    const blocks = await htmlToBlocks(htmlDom(sheetsToHtml(sh, { headers: o.headers })))
    if (!blocks.length) throw new Error('Die Tabelle ist leer.')
    return layoutPdf(blocks, { ...LO(o), title: baseName(file.name) })
  } }

export default [
  { slug: 'pdf-viewer', name: 'PDF-Betrachter', desc: 'PDFs schnell und privat lesen – mit Zoom und Suche', C: Viewer, top: true, k: 'ansehen lesen öffnen reader' },
  { slug: 'pdf-presentation', name: 'PDF-Präsentationsmodus', desc: 'Vollbild-Folien mit Tastatursteuerung und Timer', C: Presentation, k: 'vortrag folien beamer' },
  { slug: 'pdf-compare', name: 'PDFs vergleichen', desc: 'Nebeneinander, überlagert, blinkend oder als Unterschiedsbild – mit Änderungswert je Seite', C: Compare, k: 'diff unterschied version' },
  { slug: 'pdf-screenshot', name: 'PDF-Bildschirmfoto', desc: 'Einen Bereich einer Seite als scharfes PNG speichern', C: Screenshot, k: 'ausschnitt bild png' },
  textToPdf, mdToPdf, htmlToPdf, docxToPdf, xlsxToPdf, pptx,
  { slug: 'latex-editor', name: 'LaTeX-Editor', desc: 'LaTeX schreiben, live ansehen und als PDF drucken', C: LatexEditor, k: 'tex formel mathe' },
]
