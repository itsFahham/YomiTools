import { useEffect, useMemo, useRef, useState } from 'react'
import { Lock, Download, ExternalLink } from 'lucide-react'
import { Drop, Form, useForm, Err, useRun, RunBtn, download, fmtBytes, baseName, KV, Table, Out, zipAndDownload, cx , press } from '../lib/ui.tsx'
import { openJs, renderPage, NeedPassword } from '../lib/pdf.ts'

/* PDF laden inkl. Passwortabfrage */
export function usePdfFile() {
  const [st, setSt] = useState<any>({})
  const [err, setErr] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const open = async (file, bytes, password?) => {
    setBusy(true); setErr(null)
    try { const js = await openJs(bytes, password); setSt({ file, bytes, js, n: js.numPages, password, needPw: false, key: Math.random() }) }
    catch (e) { if (e instanceof NeedPassword) setSt({ file, bytes, needPw: true, wrong: e.wrong }); else setErr(e) }
    finally { setBusy(false) }
  }
  const load = async (fs) => { const f = fs[0]; if (!/pdf/i.test(f.type) && !/\.pdf$/i.test(f.name)) { setErr(new Error('Das ist keine PDF-Datei.')); return } open(f, new Uint8Array(await f.arrayBuffer())) }
  const unlock = (pw) => open(st.file, st.bytes, pw)
  const reset = () => { st.js?.destroy?.(); setSt({}) }
  return { ...st, err, busy, load, unlock, reset, ready: !!st.js }
}
export function PasswordBox({ p }: any) {
  const [pw, setPw] = useState('')
  return (
    <form className="box pw-box" onSubmit={(e) => { e.preventDefault(); p.unlock(pw) }}>
      <div className="row" style={{ marginBottom: 10 }}><Lock size={18} /><b>{p.file.name}</b> ist passwortgeschützt.</div>
      <div className="row"><input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Passwort" placeholder="Passwort" style={{ maxWidth: 280 }} /><button className="btn p" type="submit">Öffnen</button><button type="button" className="btn ghost" onClick={p.reset}>Andere Datei</button></div>
      {p.wrong && <p className="note bad" style={{ marginTop: 8 }}>Falsches Passwort – bitte erneut versuchen.</p>}
    </form>
  )
}
export function PdfDrop({ p, label }: any) {
  if (p.needPw) return <PasswordBox p={p} />
  return <><Drop accept="application/pdf,.pdf" onFiles={p.load} label={label || 'PDF ablegen'} />{p.busy && <p className="note">Öffne PDF …</p>}<Err e={p.err} /></>
}
export function PdfHead({ p, extra }: any) {
  return (
    <div className="pdf-head">
      <b>{p.file.name}</b><span className="pill">{p.n} {p.n === 1 ? 'Seite' : 'Seiten'} · {fmtBytes(p.file.size)}{p.password ? ' · entsperrt' : ''}</span>
      <span className="sp" />{extra}<button className="btn sm ghost" onClick={p.reset}>Andere Datei</button>
    </div>
  )
}

/* Vorschaubilder (lazy) */
const thumbCache = new WeakMap()
export function useThumb(js, i, width = 160) {
  const [url, setUrl] = useState<any>(null)
  const ref = useRef<any>(null)
  useEffect(() => {
    if (!js) return
    let m = thumbCache.get(js); if (!m) { m = new Map(); thumbCache.set(js, m) }
    const k = `${i}:${width}`
    if (m.has(k)) { m.get(k).then(setUrl); return }
    let dead = false
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      if (!m.has(k)) m.set(k, js.getPage(i + 1).then((pg) => { const v = pg.getViewport({ scale: 1 }); return renderPage(js, i, (width * (devicePixelRatio > 1 ? 2 : 1)) / v.width) }).then((c) => c.toDataURL('image/jpeg', 0.8)))
      m.get(k).then((u) => !dead && setUrl(u))
    }, { rootMargin: '300px' })
    if (ref.current) io.observe(ref.current)
    return () => { dead = true; io.disconnect() }
  }, [js, i, width])
  return [ref, url]
}
export function Thumb({ js, i, rot = 0, label, sel, off, onClick, children, width = 150, draggable, onDragStart, onDragOver, onDrop, className }: any) {
  const [ref, url] = useThumb(js, i, width)
  return (
    <figure ref={ref} className={cx('pthumb', sel && 'sel', off && 'off', className)} {...(onClick ? { ...press(onClick, label ? `Seite ${label}` : undefined), 'aria-pressed': !!sel } : {})} draggable={draggable} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop}>
      <div className="pthumb-img">{url ? <img src={url} alt={`Seite ${i + 1}`} style={{ transform: `rotate(${rot}deg)` }} /> : <div className="pthumb-ph" />}</div>
      <figcaption>{label ?? i + 1}</figcaption>
      {children}
    </figure>
  )
}

export function ResultPdf({ blob, name, note, files }: any) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])
  useEffect(() => () => url && URL.revokeObjectURL(url), [url])
  if (files) return (
    <div className="box result-box">
      <div className="io-head">{files.length} Dateien<span className="sp" /><button className="btn p sm" onClick={() => zipAndDownload(files.map((f) => ({ name: f.name, data: f.blob })), name || 'yomi-pdf.zip')}><Download size={14} /> Alle als ZIP</button></div>
      <div className="flist-rows">{files.map((f, i) => <div key={i} className="frow"><span className="grow">{f.name}</span>{f.info && <span className="note">{f.info}</span>}<span className="note">{fmtBytes(f.blob.size)}</span><button className="btn sm" onClick={() => download(f.blob, f.name)}><Download size={14} /></button></div>)}</div>
      {note && <p className="note">{note}</p>}
    </div>
  )
  if (!blob) return null
  return (
    <div className="box result-box">
      <div className="io-head">Ergebnis<span className="sp" /><span className="pill">{fmtBytes(blob.size)}</span></div>
      {note && <p className="note" style={{ marginBottom: 10 }}>{note}</p>}
      <div className="row"><button className="btn p" onClick={() => download(blob, name)}><Download size={15} /> {name}</button><a className="btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Ansehen</a></div>
    </div>
  )
}

/* Generischer PDF-Werkzeug-Rahmen.
   def: { f: spec | (p)=>spec, run(ctx) → {blob,name,note} | {files,name} | {kv,table,text,html,node}, auto (ohne Knopf), button, files: 2 (zwei PDFs), multi (mehrere) } */
export function PdfTool({ def }: any) {
  const p = usePdfFile(), p2 = usePdfFile()
  const spec = useMemo(() => (typeof def.f === 'function' ? def.f(p) : def.f || []), [def, p.n]) // eslint-disable-line
  const [o, set] = useForm(spec, [def.slug, p.key])
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const [prog, setProg] = useState<any>(null)
  const ready = p.ready && (def.files !== 2 || p2.ready)
  const ctx = { ...p, o, p2, setProg }
  const go = () => run(async () => { setRes(null); try { setRes(await def.run(ctx)) } finally { setProg(null) } })
  useEffect(() => { setRes(null) }, [p.key, p2.key])
  useEffect(() => { if (def.auto && ready) go() }, [ready, p.key, p2.key, def.auto ? o : null]) // eslint-disable-line
  if (!p.ready) return <>{def.intro}<PdfDrop p={p} label={def.files === 2 ? def.labels?.[0] : def.dropLabel} /></>
  return (
    <>
      <PdfHead p={p} />
      {def.files === 2 && (p2.ready ? <PdfHead p={p2} /> : <div style={{ marginBottom: 12 }}><PdfDrop p={p2} label={def.labels?.[1] || 'Zweite PDF ablegen'} /></div>)}
      {(spec.length > 0 || !def.auto) && <div className="box">
        <Form spec={spec} vals={o} set={set} />
        {def.hint && <p className="note" style={{ marginTop: -4, marginBottom: 10 }}>{typeof def.hint === 'function' ? def.hint(ctx) : def.hint}</p>}
        {!def.auto && <RunBtn busy={busy} disabled={!ready} onClick={go}>{def.button || 'PDF erstellen'}</RunBtn>}
        {prog != null && <div className="progress"><div style={{ width: `${Math.round(prog * 100)}%` }} /><span>{Math.round(prog * 100)} %</span></div>}
      </div>}
      {def.auto && busy && <p className="note">Analysiere …</p>}
      <Err e={err} />
      {res && <PdfResult r={res} />}
    </>
  )
}
export function PdfResult({ r }: any) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {r.kv && <KV items={r.kv} />}
      {r.node}
      {r.table && <Table head={r.table.head} rows={r.table.rows} />}
      {r.tables?.map((t, i) => <div key={i}>{t.title && <h3 className="sub-h">{t.title}</h3>}<Table head={t.head} rows={t.rows} /></div>)}
      {r.text != null && <Out text={r.text} name={r.textName || 'text.txt'} />}
      {(r.blob || r.files) && <ResultPdf blob={r.blob} name={r.name} note={r.note} files={r.files} />}
    </div>
  )
}
export const outName = (p, suffix, ext = 'pdf') => `${baseName(p.file.name)}-${suffix}.${ext}`
