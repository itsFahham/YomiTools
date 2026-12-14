import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { Copy, Download, Upload, Check } from 'lucide-react'

/* ── small utils ───────────────────────────── */
export const cx = (...a) => a.filter(Boolean).join(' ')
export const fmtN = (n, d = 2) =>
  n == null || Number.isNaN(n) || !Number.isFinite(n) ? '–' : Number(n).toLocaleString('de-DE', { maximumFractionDigits: d })
export const fmtBytes = (b) => {
  if (b == null || isNaN(b)) return '–'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (Math.abs(b) >= 1024 && i < u.length - 1) { b /= 1024; i++ }
  return `${b.toLocaleString('de-DE', { maximumFractionDigits: i ? 2 : 0 })} ${u[i]}`
}
export const money = (n, cur = 'EUR') =>
  n == null || isNaN(n) ? '–' : Number(n).toLocaleString('de-DE', { style: 'currency', currency: cur || 'EUR' })
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const baseName = (n) => n.replace(/\.[^.]+$/, '')
export const ext = (n) => (n.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || ''

let toastTimer
export function toast(msg) {
  document.querySelector('.toast')?.remove()
  const d = document.createElement('div')
  d.className = 'toast'
  d.textContent = msg
  document.body.appendChild(d)
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => d.remove(), 2200)
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Kopiert') } catch { toast('Kopieren nicht möglich') }
}

export function download(data, name, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export const canvasBlob = (c, type = 'image/png', q = 0.92) => new Promise((r) => c.toBlob(r, type, q))
export const readText = (f) => f.text()
export const readBuf = (f) => f.arrayBuffer()
export const readDataURL = (f) =>
  new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })

export function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Bild konnte nicht geladen werden'))
    img.src = src instanceof Blob ? URL.createObjectURL(src) : src
  })
}
export function newCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  return c
}
export function imgToCanvas(img) {
  const c = newCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height)
  c.getContext('2d').drawImage(img, 0, 0)
  return c
}

export async function zipAndDownload(files, name = 'yomi.zip') {
  const { default: JSZip } = await import('jszip')
  const z = new JSZip()
  for (const f of files) z.file(f.name, f.data)
  download(await z.generateAsync({ type: 'blob' }), name)
}

export function useLocal(key, init) {
  const [v, setV] = useState(() => {
    const def = () => (typeof init === 'function' ? init() : init)
    try { const s = localStorage.getItem('yomi:' + key); return s != null ? JSON.parse(s) : def() } catch { return def() }
  })
  useEffect(() => { try { localStorage.setItem('yomi:' + key, JSON.stringify(v)) } catch { /* ignore */ } }, [key, v])
  return [v, setV]
}

/* ── Form builder ──────────────────────────── */
// field: { k, l, t: text|textarea|number|range|select|check|color|date|time|datetime|password|radio, v, o, min, max, step, w, ph, hint }
function initVals(spec) {
  const o = {}
  for (const f of spec) o[f.k] = typeof f.v === 'function' ? f.v() : f.v ?? (f.t === 'check' ? false : f.t === 'number' || f.t === 'range' ? 0 : '')
  return o
}
export function useForm(spec, deps = []) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const init = useMemo(() => initVals(spec), deps)
  const [vals, setVals] = useState(init)
  const set = useCallback((k, v) => setVals((s) => ({ ...s, [k]: v })), [])
  return [vals, set, setVals]
}

export function Field({ f, value, set }) {
  const t = f.t || 'text'
  const opts = (f.o || []).map((o) => (Array.isArray(o) ? o : [o, o]))
  const common = { id: 'f-' + f.k, value: value ?? '', placeholder: f.ph }
  let input
  if (t === 'check')
    return (
      <label className={cx('ck', f.w && 'wide')}>
        <input type="checkbox" checked={!!value} onChange={(e) => set(f.k, e.target.checked)} /> {f.l}
      </label>
    )
  if (t === 'textarea') input = <textarea {...common} rows={f.rows || 4} style={{ minHeight: f.rows ? f.rows * 22 : 90 }} onChange={(e) => set(f.k, e.target.value)} />
  else if (t === 'select')
    input = (
      <select {...common} onChange={(e) => set(f.k, e.target.value)}>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    )
  else if (t === 'number')
    input = <input type="number" {...common} min={f.min} max={f.max} step={f.step ?? 'any'} onChange={(e) => set(f.k, e.target.value === '' ? '' : +e.target.value)} />
  else if (t === 'range')
    input = <input type="range" {...common} min={f.min ?? 0} max={f.max ?? 100} step={f.step ?? 1} onChange={(e) => set(f.k, +e.target.value)} />
  else if (t === 'color') input = <input type="color" {...common} onChange={(e) => set(f.k, e.target.value)} />
  else if (t === 'radio')
    input = (
      <div className="chips">
        {opts.map(([v, l]) => (
          <button type="button" key={v} className={cx('chip', value === v && 'on')} onClick={() => set(f.k, v)}>{l}</button>
        ))}
      </div>
    )
  else input = <input type={t === 'datetime' ? 'datetime-local' : t} {...common} onChange={(e) => set(f.k, e.target.value)} />
  return (
    <label className={cx(f.w && 'wide')} htmlFor={'f-' + f.k}>
      <span className="lbl">{f.l}{t === 'range' && <span className="rv">{value}{f.unit || ''}</span>}</span>
      {input}
      {f.hint && <span className="note">{f.hint}</span>}
    </label>
  )
}
export function Form({ spec, vals, set }) {
  if (!spec?.length) return null
  return (
    <div className="form">
      {spec.filter((f) => !f.if || f.if(vals)).map((f) => <Field key={f.k} f={f} value={vals[f.k]} set={set} />)}
    </div>
  )
}

/* ── Buttons ───────────────────────────────── */
export function CopyBtn({ text, label = 'Kopieren', className }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      className={cx('btn sm', className)}
      disabled={!text}
      onClick={() => { copyText(typeof text === 'function' ? text() : text); setOk(true); setTimeout(() => setOk(false), 1200) }}
    >
      {ok ? <Check /> : <Copy />} {label}
    </button>
  )
}
export function DlBtn({ data, name, type, label = 'Herunterladen', className = 'btn sm', disabled }) {
  return (
    <button className={className} disabled={disabled || !data} onClick={() => download(typeof data === 'function' ? data() : data, name, type)}>
      <Download /> {label}
    </button>
  )
}

/* ── Output helpers ───────────────────────── */
export function KV({ items }) {
  return (
    <div className="kv">
      {items.filter(Boolean).map(([k, v, hero], i) => (
        <div key={i} className={hero ? 'kv-hero' : ''}><small>{k}</small><b>{v}</b></div>
      ))}
    </div>
  )
}
export function Table({ head, rows, max = 2000 }) {
  return (
    <div className="scroll">
      <table className="t">
        {head && <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>}
        <tbody>
          {rows.slice(0, max).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}
export function Out({ text, name = 'ergebnis.txt', mono = true }) {
  return (
    <div>
      <div className="io-head">Ergebnis<span className="sp" /><CopyBtn text={text} /><DlBtn data={text} name={name} type="text/plain" label="Speichern" /></div>
      <div className="out" style={mono ? null : { fontFamily: 'var(--sans)' }}>{text}</div>
    </div>
  )
}
export function Err({ e }) { return e ? <div className="err">{String(e.message || e)}</div> : null }

/* ── File drop ────────────────────────────── */
// A file dropped on the start page waits here until the next Drop mounts.
export const pending = { files: null }
function accepts(accept, f) {
  if (!accept) return true
  return accept.split(',').map((a) => a.trim().toLowerCase()).some((a) => a.endsWith('/*') ? f.type.startsWith(a.slice(0, -1)) : a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : f.type === a)
}
// Ordner beim Ziehen rekursiv einlesen; Pfad landet in f._path
async function filesFromDrop(dt) {
  const items = [...(dt.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean)
  if (!items.some((e) => e.isDirectory)) return [...dt.files]
  const out = []
  const walk = async (entry, prefix) => {
    if (entry.isFile) {
      const f = await new Promise((res, rej) => entry.file(res, rej))
      try { Object.defineProperty(f, '_path', { value: prefix + f.name }) } catch { /* schreibgeschützt */ }
      out.push(f)
    } else if (entry.isDirectory) {
      const reader = entry.createReader()
      let batch
      do {
        batch = await new Promise((res, rej) => reader.readEntries(res, rej))
        for (const e of batch) await walk(e, prefix + entry.name + '/')
      } while (batch.length)
    }
  }
  for (const e of items) await walk(e, '')
  return out
}
export const relPath = (f) => f._path || f.webkitRelativePath || f.name

export function Drop({ onFiles, accept, multiple = false, label, small, dir }) {
  const ref = useRef()
  const [hover, setHover] = useState(false)
  const pick = (list) => { const a = [...list]; if (a.length) onFiles(multiple ? a : [a[0]]) }
  useEffect(() => {
    if (pending.files) { const fs = pending.files.filter((f) => accepts(accept, f)); pending.files = null; if (fs.length) onFiles(multiple ? fs : [fs[0]]) }
  }, []) // eslint-disable-line
  useEffect(() => {
    const onPaste = (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) pick(fs) }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })
  return (
    <div
      className={cx('drop', hover && 'hover', small && 'small')}
      role="button"
      tabIndex={0}
      onClick={() => ref.current.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && ref.current.click()}
      onDragOver={(e) => { e.preventDefault(); setHover(true) }}
      onDragLeave={() => setHover(false)}
      onDrop={async (e) => { e.preventDefault(); setHover(false); pick(await filesFromDrop(e.dataTransfer)) }}
    >
      <Upload />
      <b>{label || (multiple ? 'Dateien wählen oder hierher ziehen' : 'Datei wählen oder hierher ziehen')}</b>
      {!small && <span>Auch Einfügen mit Strg/⌘ + V. Nichts verlässt dein Gerät.</span>}
      <input
        ref={ref} type="file" hidden accept={accept} multiple={multiple}
        {...(dir ? { webkitdirectory: '', directory: '' } : {})}
        onChange={(e) => { pick(e.target.files); e.target.value = '' }}
      />
    </div>
  )
}
export function FileList({ files }) {
  if (!files?.length) return null
  return <div className="flist">{files.map((f, i) => <span key={i}>{f.name} · {fmtBytes(f.size)}</span>)}</div>
}

/* ── async runner ─────────────────────────── */
export function useRun() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const run = useCallback(async (fn) => {
    setBusy(true); setErr(null)
    try { return await fn() } catch (e) { console.error(e); setErr(e) } finally { setBusy(false) }
  }, [])
  return { busy, err, run, setErr }
}
export function RunBtn({ busy, onClick, children, disabled }) {
  return (
    <button className="btn p" onClick={onClick} disabled={busy || disabled}>
      {busy && <span className="spin" />} {children}
    </button>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const [v, l] = Array.isArray(t) ? t : [t, t]
        return <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      })}
    </div>
  )
}

export function Section({ title, children, right }) {
  return (
    <div className="box">
      {(title || right) && <div className="io-head" style={{ marginBottom: 10 }}><b style={{ color: 'var(--ink)', fontSize: 14 }}>{title}</b><span className="sp" />{right}</div>}
      {children}
    </div>
  )
}

export function useDebounced(v, ms = 200) {
  const [d, setD] = useState(v)
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}

export function CanvasView({ canvas, className, style }) {
  const ref = useRef()
  useEffect(() => {
    const host = ref.current
    if (!host) return
    host.innerHTML = ''
    if (canvas) { canvas.style.maxWidth = '100%'; canvas.style.height = 'auto'; host.appendChild(canvas) }
  }, [canvas])
  return <div ref={ref} className={cx('stage checker', className)} style={{ borderRadius: 8, overflow: 'hidden', ...style }} />
}
