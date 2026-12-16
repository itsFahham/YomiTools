import { useEffect, useMemo, useState } from 'react'
import { Download, ArrowLeftRight, Trash2, RefreshCw } from 'lucide-react'
import {
  Form, useForm, Out, KV, Table, Err, Drop, FileList, CopyBtn, DlBtn, useDebounced, CanvasView,
  loadImage, imgToCanvas, canvasBlob, download, zipAndDownload, baseName, fmtBytes, useRun,
} from './ui.tsx'

/* Render whatever a tool function returns. */
export function Result({ r, name }: any) {
  if (r == null || r === '') return <div className="out" />
  if (typeof r === 'string' || typeof r === 'number') return <Out text={String(r)} name={name} />
  if (Array.isArray(r)) return <KV items={r} />
  if (r.error) return <div className="err">{r.error}</div>
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {r.kv && <KV items={r.kv} />}
      {r.html != null && <div className={r.cls ?? 'md'} dangerouslySetInnerHTML={{ __html: r.html }} />}
      {r.node}
      {r.table && <Table head={r.table.head} rows={r.table.rows} />}
      {r.text != null && <Out text={r.text} name={r.name || name} />}
    </div>
  )
}

function safe(fn, ...a) {
  try { return fn(...a) } catch (e) { return { error: e.message || String(e) } }
}

/* ── Text engine ─────────────────────────────
   def: { fn(text|{a,b}, opts), opts, ph, sample, two:[labelA,labelB], swap, outName, button } */
export function TextTool({ def }: any) {
  const [o, set] = useForm(def.opts || [], [def.slug])
  const [a, setA] = useState(def.sample ?? '')
  const [b, setB] = useState(def.sampleB ?? '')
  const [res, setRes] = useState<any>(null)
  const da = useDebounced(a, 150), db = useDebounced(b, 150)
  const live = !def.button
  useEffect(() => {
    if (!live) return
    let dead = false
    Promise.resolve(safe(def.fn, def.two ? { a: da, b: db } : da, o)).then((r) => !dead && setRes(r)).catch((e) => !dead && setRes({ error: e.message }))
    return () => { dead = true }
  }, [da, db, o, def, live])
  const go = async () => { try { setRes(await def.fn(def.two ? { a, b } : a, o)) } catch (e) { setRes({ error: e.message }) } }
  const loadFile = async (fs) => setA(await fs[0].text())
  return (
    <>
      <Form spec={def.opts} vals={o} set={set} extra={!live ? <button className="b-go" onClick={go}>{def.button}</button> : null} />
      {def.two ? (
        <div className="two" style={{ marginBottom: 14 }}>
          <div>
            <div className="io-head">{def.two[0]}<span className="sp" /><button className="btn sm ghost" onClick={() => { setA(b); setB(a) }}><ArrowLeftRight /> Tauschen</button></div>
            <textarea value={a} onChange={(e) => setA(e.target.value)} aria-label={def.ph} placeholder={def.ph} spellCheck={false} />
          </div>
          <div>
            <div className="io-head">{def.two[1]}</div>
            <textarea value={b} onChange={(e) => setB(e.target.value)} aria-label={def.ph2 || def.ph} placeholder={def.ph2 || def.ph} spellCheck={false} />
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: 14 }}>
          <div className="io-head">
            {def.inLabel || 'Eingabe'}<span className="sp" />
            {a && <span className="pill">{a.length.toLocaleString('de-DE')} Zeichen</span>}
            <label className="btn sm ghost" style={{ cursor: 'pointer' }}>Datei öffnen<input type="file" hidden onChange={(e) => e.target.files[0] && loadFile([e.target.files[0]])} /></label>
            <button className="btn sm ghost" onClick={() => setA('')} aria-label="Leeren"><Trash2 /></button>
          </div>
          <textarea value={a} onChange={(e) => setA(e.target.value)} aria-label={def.ph || 'Text hier einfügen …'} placeholder={def.ph || 'Text hier einfügen …'} spellCheck={false} style={def.tall ? { minHeight: 280 } : null} />
        </div>
      )}
      <Result r={res} name={def.outName} />
    </>
  )
}

/* ── Calculator engine ───────────────────────
   def: { f:[spec], fn(vals) } */
export function CalcTool({ def }: any) {
  const [o, set] = useForm(def.f || [], [def.slug])
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!def.live) return
    const t = setInterval(() => setTick((x) => x + 1), def.live)
    return () => clearInterval(t)
  }, [def.live])
  const r = useMemo(() => safe(def.fn, o, tick), [o, def, tick])
  useEffect(() => {
    if (!def.regen) return
    const k = (e) => {
      if (e.key !== 'r' && e.key !== 'R') return
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return
      setTick((x) => x + 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [def.regen])
  return (
    <>
      <Form spec={def.f} vals={o} set={set} extra={def.regen ? <button className="b-go" onClick={() => setTick((x) => x + 1)} title="Neu erzeugen (Taste R)"><RefreshCw /> Neu <kbd>R</kbd></button> : null} />
      <div className="t-result"><Result r={r} name={def.outName} /></div>
    </>
  )
}

/* ── Unit converter ──────────────────────────
   def: { units: [[id,label,factorToBase] | [id,label,toBase(fn),fromBase(fn)]] } */
export function UnitTool({ def }: any) {
  const [val, setVal] = useState<number | string>(1)
  const [from, setFrom] = useState(def.units[def.from ?? 0][0])
  const u = Object.fromEntries(def.units.map((x) => [x[0], x]))
  const toBase = (v, x) => (typeof x[2] === 'function' ? x[2](v) : v * x[2])
  const fromBase = (v, x) => (typeof x[2] === 'function' ? x[3](v) : v / x[2])
  const base = toBase(+val, u[from])
  return (
    <>
      <div className="box">
        <div className="form" style={{ marginBottom: 0 }}>
          <label>Wert<input type="number" value={val} onChange={(e) => setVal(e.target.value)} /></label>
          <label>Einheit
            <select value={from} onChange={(e) => setFrom(e.target.value)}>{def.units.map((x) => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select>
          </label>
        </div>
      </div>
      <Table
        head={['Einheit', 'Wert', '']}
        rows={def.units.map((x) => {
          const v = fromBase(base, x)
          const s = Number.isFinite(v) ? (Math.abs(v) >= 1e-6 && Math.abs(v) < 1e15 ? +v.toPrecision(10) : v.toExponential(6)).toLocaleString('de-DE', { maximumFractionDigits: 10 }) : '–'
          return [x[1], <b key="b" className="num">{s}</b>, <CopyBtn key="c" text={String(v)} label="" />]
        })}
      />
    </>
  )
}

/* ── Image engine ───────────────────────────
   def: { fn(canvas, opts, img, file) => canvas|Promise, opts, fmt:'keep'|'image/png'|..., choose:true(format select), multi, suffix } */
const FMT = [['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP'], ['image/avif', 'AVIF']]
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' }
export function ImageTool({ def }: any) {
  const spec = useMemo(() => {
    const s = [...(def.opts || [])]
    if (def.choose) s.push({ k: '_fmt', l: 'Format', t: 'select', o: FMT, v: def.fmt && def.fmt !== 'keep' ? def.fmt : 'image/png' })
    if (def.choose || ['image/jpeg', 'image/webp', 'image/avif'].includes(def.fmt) || def.quality)
      s.push({ k: '_q', l: 'Qualität', t: 'range', min: 10, max: 100, v: def.q ?? 90, unit: ' %', if: (v) => (v._fmt || def.fmt) !== 'image/png' })
    return s
  }, [def])
  const [o, set] = useForm(spec, [def.slug])
  const [files, setFiles] = useState([])
  const [srcs, setSrcs] = useState([])
  const [out, setOut] = useState<any>(null)
  const [info, setInfo] = useState<any>(null)
  const { busy, err, run, setErr } = useRun()
  const dO = useDebounced(o, 120)
  const fmtOf = (f) => o._fmt || (def.fmt && def.fmt !== 'keep' ? def.fmt : ['image/jpeg', 'image/webp', 'image/png'].includes(f.type) ? f.type : 'image/png')

  const add = async (fs) => {
    setErr(null)
    const list = def.multi ? fs : fs.slice(0, 1)
    try {
      const imgs = await Promise.all(list.map((f) => (def.decode ? def.decode(f) : loadImage(f))))
      setFiles(list); setSrcs(imgs)
    } catch (e) { setErr(e) }
  }
  useEffect(() => {
    if (!srcs[0]) return
    let dead = false
    ;(async () => {
      try {
        const c = await def.fn(imgToCanvas(srcs[0]), dO, srcs[0], files[0])
        if (dead) return
        setOut(c)
        if (c && files[0]) {
          const blob = await canvasBlob(c, fmtOf(files[0]), (dO._q ?? 90) / 100)
          if (!dead) setInfo({ w: c.width, h: c.height, size: blob?.size, orig: files[0].size })
        }
      } catch (e) { if (!dead) setErr(e) }
    })()
    return () => { dead = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcs, dO])

  const save = () => run(async () => {
    const outs = []
    for (let i = 0; i < srcs.length; i++) {
      const c = i === 0 && out ? out : await def.fn(imgToCanvas(srcs[i]), o, srcs[i], files[i])
      const t = fmtOf(files[i])
      const blob = await canvasBlob(c, t, (o._q ?? 90) / 100)
      outs.push({ name: `${baseName(files[i].name)}${def.suffix ?? ''}.${EXT[blob.type] || EXT[t] || 'png'}`, data: blob })
    }
    if (outs.length === 1) download(outs[0].data, outs[0].name)
    else await zipAndDownload(outs, 'yomi-bilder.zip')
  })

  return (
    <>
      {!srcs.length ? (
        <Drop onFiles={add} accept={def.accept || 'image/*'} multiple={def.multi} label={def.multi ? 'Bilder wählen oder hierher ziehen' : 'Bild wählen oder hierher ziehen'} />
      ) : (
        <>
          <Form spec={spec} vals={o} set={set} extra={<button className="b-go" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : <Download />} {srcs.length > 1 ? 'ZIP' : 'Speichern'}</button>} />
          {def.extra && def.extra(o, set, srcs[0])}
          <div className="row" style={{ marginBottom: 10 }}>
            <button className="btn" onClick={() => { setSrcs([]); setFiles([]); setOut(null); setInfo(null) }}>Anderes Bild</button>
            {info && <span className="note">{info.w} × {info.h} px{info.size ? ` · ${fmtBytes(info.size)} (vorher ${fmtBytes(info.orig)})` : ''}</span>}
          </div>
          <Err e={err} />
          {def.compare ? (
            <div className="two"><CanvasView canvas={imgToCanvas(srcs[0])} /><CanvasView canvas={out} /></div>
          ) : <CanvasView canvas={out} />}
          {files.length > 1 && <FileList files={files} />}
        </>
      )}
      {!srcs.length && <Err e={err} />}
    </>
  )
}

/* ── Generic file engine ───────────────────
   def: { accept, multi, opts, run(files, opts) => result (Result-compatible) | {download:[{name,data}]} , button } */
export function FileTool({ def }: any) {
  const [o, set] = useForm(def.opts || [], [def.slug])
  const [files, setFiles] = useState([])
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const go = (fs = files) => run(async () => {
    const r = await def.run(fs, o)
    if (r?.download) {
      const d = r.download
      if (d.length === 1) download(d[0].data, d[0].name)
      else if (d.length) await zipAndDownload(d, r.zipName || 'yomi.zip')
    }
    setRes(r)
  })
  useEffect(() => { if (def.auto && files.length) go(files) }, [files, o]) // eslint-disable-line
  return (
    <>
      <Drop onFiles={(fs) => { setFiles(def.multi ? [...files, ...fs] : fs); setRes(null) }} accept={def.accept} multiple={def.multi} small={!!files.length} dir={def.dir} />
      <FileList files={files} />
      <div style={{ height: 12 }} />
      <Form spec={def.opts} vals={o} set={set} extra={!def.auto ? <button className="b-go" disabled={busy || !files.length} onClick={() => go()}>{busy && <span className="spin" />} {def.button || 'Los'}</button> : null} />
      {!def.auto && files.length > 0 && (
        <div className="row" style={{ marginBottom: 14 }}>
          <button className="btn" onClick={() => { setFiles([]); setRes(null) }}>Zurücksetzen</button>
        </div>
      )}
      {busy && def.auto && <div className="skel" style={{ height: 80 }} />}
      <Err e={err} />
      {res && !res.download && <Result r={res} name={def.outName} />}
      {res?.download && <div className="note ok">Fertig. {res.download.length} Datei(en) heruntergeladen.{res.msg ? ' ' + res.msg : ''}</div>}
      {res?.download && res.preview && <Result r={res.preview} />}
    </>
  )
}

/* ── CSS generator engine ──────────────────
   def: { f, fn(vals) => { css, style?, html?, preview?(vals) } } */
export function CssTool({ def }: any) {
  const [o, set] = useForm(def.f || [], [def.slug])
  const r = useMemo(() => safe(def.fn, o), [o, def])
  return (
    <>
      <Form spec={def.f} vals={o} set={set} />
      <div className="two">
        <div className="box checker" style={{ minHeight: 260, display: 'grid', placeItems: 'center', padding: 30, margin: 0, ...(r.stage || {}) }}>
          {r.preview || <div style={{ width: 200, height: 140, ...(r.style || {}) }}>{r.label}</div>}
        </div>
        {r.error ? <div className="err">{r.error}</div> : <Out text={r.css} name={def.outName || 'style.css'} />}
      </div>
    </>
  )
}

export { DlBtn, CopyBtn }
