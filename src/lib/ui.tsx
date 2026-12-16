import type React from 'react'
import { useEffect, useMemo, useRef, useState, useCallback, createContext, useContext } from 'react'
import { createPortal } from 'react-dom'
import type { Field as FieldSpec, Vals, SetVal } from '../types.ts'
import { Copy, Download, Upload, Check, SlidersHorizontal, Minus, Plus, ChevronDown } from 'lucide-react'

/* ── small utils ───────────────────────────── */
export const cx = (...a: unknown[]): string => a.filter(Boolean).join(' ')
export const fmtN = (n: number | null | undefined, d = 2): string =>
  n == null || Number.isNaN(n) || !Number.isFinite(n) ? '–' : Number(n).toLocaleString('de-DE', { maximumFractionDigits: d })
export const fmtBytes = (b: number | null | undefined): string => {
  if (b == null || isNaN(b)) return '–'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (Math.abs(b) >= 1024 && i < u.length - 1) { b /= 1024; i++ }
  return `${b.toLocaleString('de-DE', { maximumFractionDigits: i ? 2 : 0 })} ${u[i]}`
}
export const money = (n: number | null | undefined, cur = 'EUR'): string =>
  n == null || isNaN(n) ? '–' : Number(n).toLocaleString('de-DE', { style: 'currency', currency: cur || 'EUR' })
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
export const baseName = (n: string): string => n.replace(/\.[^.]+$/, '')
export const ext = (n: string): string => (n.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || ''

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

export function download(data: BlobPart | Blob, name: string, type = 'application/octet-stream') {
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

export const canvasBlob = (c: HTMLCanvasElement, type = 'image/png', q = 0.92) => new Promise<Blob | null>((r) => c.toBlob(r, type, q))
export const readText = (f: Blob): Promise<string> => f.text()
export const readBuf = (f: Blob): Promise<ArrayBuffer> => f.arrayBuffer()
export const readDataURL = (f: Blob) =>
  new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(f) })

export function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise<any>((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Bild konnte nicht geladen werden'))
    img.src = src instanceof Blob ? URL.createObjectURL(src) : src
  })
}
export function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  return c
}
export function imgToCanvas(img: CanvasImageSource & { width: number; height: number; naturalWidth?: number; naturalHeight?: number }): HTMLCanvasElement {
  const c = newCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height)
  c.getContext('2d').drawImage(img, 0, 0)
  return c
}

export async function zipAndDownload(files: { name: string; data: any }[], name = 'yomi.zip') {
  const { default: JSZip } = await import('jszip')
  const z = new JSZip()
  for (const f of files) z.file(f.name, f.data)
  download(await z.generateAsync({ type: 'blob' }), name)
}

export function useLocal<T = any>(key: string, init: T | (() => T)): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => {
    const def = (): T => (typeof init === 'function' ? (init as () => T)() : init)
    try { const s = localStorage.getItem('yomi:' + key); return s != null ? JSON.parse(s) : def() } catch { return def() }
  })
  useEffect(() => { try { localStorage.setItem('yomi:' + key, JSON.stringify(v)) } catch { /* ignore */ } }, [key, v])
  return [v, setV]
}

/* Macht ein Nicht-Button-Element per Tastatur bedienbar (Enter/Leertaste) */
export const press = (fn: (e?: any) => void, label?: string) => ({
  role: 'button', tabIndex: 0, 'aria-label': label, onClick: fn,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e) } },
})

/* ── Form builder ──────────────────────────── */
// field: { k, l, t: text|textarea|number|range|select|check|color|date|time|datetime|password|radio, v, o, min, max, step, w, ph, hint }
function initVals(spec: FieldSpec[]): Vals {
  const o: Vals = {}
  for (const f of spec) o[f.k] = typeof f.v === 'function' ? f.v() : f.v ?? (f.t === 'check' ? false : f.t === 'number' || f.t === 'range' ? 0 : '')
  return o
}
export function useForm(spec: FieldSpec[], deps: unknown[] = []): [Vals, SetVal, React.Dispatch<React.SetStateAction<Vals>>] {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const init = useMemo(() => initVals(spec), deps)
  const [vals, setVals] = useState(init)
  const set = useCallback((k: string, v: any) => setVals((s) => ({ ...s, [k]: v })), [])
  return [vals, set, setVals]
}

/* ── Schwebende Leiste ─────────────────────
   Einstellungen (Schalter, Regler, Auswahl, Anzahl) wandern in eine Leiste,
   die unten am Blatt schwebt. Freie Eingaben bleiben im Blatt. */
export const DockCtx = createContext(null)
const BAR_T = new Set(['check', 'range', 'select', 'radio', 'color'])
export const isStepper = (f) => f.t === 'number' && f.min != null && f.max != null && f.max - f.min <= 1000 && (f.step == null || Number.isInteger(+f.step))
export const isBar = (f) => f.bar || (!f.w && (BAR_T.has(f.t) || isStepper(f)))
export const shortL = (l) => { const m = String(l ?? '').match(/^(.*?)\s*\(([^)]{1,5})\)\s*$/); return m ? m[2] : String(l ?? '') }
const optsOf = (f) => (f.o || []).map((o) => (Array.isArray(o) ? o : [o, o]))
export function est(f) {
  const L = String(f.l ?? '').length
  if (f.t === 'check') return shortL(f.l).length * 8 + 36
  if (f.t === 'range') return L * 7.5 + 210
  if (f.t === 'select') return L * 7 + Math.min(200, Math.max(...optsOf(f).map(([, l]) => String(l).length), 4) * 7.5 + 50)
  if (f.t === 'radio') { const w = L * 7 + optsOf(f).reduce((a, [, l]) => a + String(l).length * 7.5 + 26, 20); return w > 420 ? L * 7 + 220 : w }
  if (f.t === 'color') return L * 7.5 + 64
  if (isStepper(f)) return L * 7.5 + 132
  return L * 7.5 + 300
}

const L_RADIO = (f) => String(f.l ?? '').length * 7 + optsOf(f).reduce((a, [, l]) => a + String(l).length * 7.5 + 26, 20) > 420
function BarField({ f, value, set, row }: any) {
  const t = f.t
  const opts = optsOf(f)
  if (t === 'check') {
    if (row) return <button type="button" className="b-row" aria-pressed={!!value} onClick={() => set(f.k, !value)}><span>{f.l}</span><span className={cx('sw', value && 'on')} aria-hidden="true" /></button>
    return <button type="button" className={cx('b-chip', value && 'on')} aria-pressed={!!value} title={f.l} onClick={() => set(f.k, !value)}>{shortL(f.l)}</button>
  }
  let ctl
  if (t === 'range') {
    const min = f.min ?? 0, max = f.max ?? 100
    const pct = ((+value - min) / (max - min || 1)) * 100
    ctl = <><input type="range" className="b-range" aria-label={f.l} min={min} max={max} step={f.step ?? 1} value={value ?? 0} style={{ '--p': `${Math.max(0, Math.min(100, pct))}%` }} onChange={(e) => set(f.k, +e.target.value)} /><span className="b-val">{value}{f.unit || ''}</span></>
  } else if (t === 'select' || (t === 'radio' && L_RADIO(f))) {
    ctl = <span className="b-sel"><select aria-label={f.l} value={value ?? ''} onChange={(e) => set(f.k, e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><ChevronDown aria-hidden="true" /></span>
  } else if (t === 'radio') {
    ctl = <span className="b-seg" role="radiogroup" aria-label={f.l}>{opts.map(([v, l]) => <button type="button" role="radio" aria-checked={value === v} key={v} className={value === v ? 'on' : ''} onClick={() => set(f.k, v)}>{l}</button>)}</span>
  } else if (t === 'color') {
    ctl = <span className="b-color"><input type="color" aria-label={f.l} value={value ?? '#000000'} onChange={(e) => set(f.k, e.target.value)} /></span>
  } else if (!isStepper(f)) {
    ctl = <input className="b-in" type={f.t === 'number' ? 'number' : 'text'} aria-label={f.l} value={value ?? ''} placeholder={f.ph} onChange={(e) => set(f.k, f.t === 'number' ? (e.target.value === '' ? '' : +e.target.value) : e.target.value)} />
  } else {
    const n = +value || 0, st = +(f.step ?? 1) || 1
    const clamp = (v) => Math.max(f.min, Math.min(f.max, v))
    ctl = <span className="b-step"><button type="button" aria-label={`${f.l} weniger`} onClick={() => set(f.k, clamp(n - st))}><Minus /></button><input type="number" aria-label={f.l} min={f.min} max={f.max} step={st} value={value ?? ''} onChange={(e) => set(f.k, e.target.value === '' ? '' : +e.target.value)} /><button type="button" aria-label={`${f.l} mehr`} onClick={() => set(f.k, clamp(n + st))}><Plus /></button></span>
  }
  return <div className={row ? 'b-row' : 'b-item'}><span className="b-lbl">{f.l}</span>{ctl}</div>
}

function useAvail() {
  const dock = useContext(DockCtx)
  const [w, setW] = useState(() => dock?.clientWidth || 1000)
  useEffect(() => {
    if (!dock) return
    const ro = new ResizeObserver(() => setW(dock.clientWidth))
    ro.observe(dock); setW(dock.clientWidth)
    return () => ro.disconnect()
  }, [dock])
  return w
}

function Bar({ fields, vals, set, extra }: any) {
  const [open, setOpen] = useState(false)
  const ref = useRef<any>(null)
  const avail = useAvail()
  useEffect(() => {
    if (!open) return
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  const front = [], more = []
  const total = fields.reduce((a, f) => a + est(f), 0)
  const room = avail < 700 ? 1000 : Math.min(1040, avail) - 30
  const budget = room - (extra ? 130 : 0) - (total > room - (extra ? 130 : 0) ? 110 : 0)
  let used = 0
  for (const f of fields) {
    const w = est(f)
    if ((f.t === 'check' && String(f.l).length > 30) || w > 420 || used + w > budget) more.push(f)
    else { front.push(f); used += w }
  }
  if (!front.length && !more.length && !extra) return null
  return (
    <div className="bar" ref={ref}>
      {front.map((f, i) => {
        const sep = i > 0 && (f.t !== 'check' || front[i - 1].t !== 'check')
        return <span key={f.k} className="b-cell">{sep && <span className="b-div" aria-hidden="true" />}<BarField f={f} value={vals[f.k]} set={set} /></span>
      })}
      {more.length > 0 && <span className="b-cell">{front.length > 0 && <span className="b-div" aria-hidden="true" />}<button type="button" className={cx('b-more', open && 'on')} aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal /> Mehr</button></span>}
      {extra && <span className="b-cell b-extra">{(front.length > 0 || more.length > 0) && <span className="b-div" aria-hidden="true" />}{extra}</span>}
      {open && <div className="b-pop" role="dialog" aria-label="Mehr Optionen"><b>Mehr Optionen</b>{more.map((f) => <BarField key={f.k} f={f} value={vals[f.k]} set={set} row />)}</div>}
    </div>
  )
}

/* Leiste ohne Formular, etwa nur mit Knöpfen */
export function Dock({ children }: any) {
  const dock = useContext(DockCtx)
  const bar = <div className="bar">{children}</div>
  return dock ? createPortal(bar, dock) : bar
}

export function Field({ f, value, set }: any) {
  const t = f.t || 'text'
  const opts = optsOf(f)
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
export function Form({ spec, vals, set, extra, inline }: any) {
  const dock = useContext(DockCtx)
  const vis = (spec || []).filter((f) => !f.if || f.if(vals))
  if (!vis.length && !extra) return null
  const useBar = !inline
  const barF = useBar ? vis.filter(isBar) : []
  const rest = useBar ? vis.filter((f) => !isBar(f)) : vis
  const bar = barF.length || extra ? <Bar fields={barF} vals={vals} set={set} extra={extra} /> : null
  return (
    <>
      {rest.length > 0 && <div className="form">{rest.map((f) => <Field key={f.k} f={f} value={vals[f.k]} set={set} />)}</div>}
      {bar && (dock ? createPortal(bar, dock) : bar)}
    </>
  )
}

/* ── Buttons ───────────────────────────────── */
export function CopyBtn({ text, label = 'Kopieren', className }: any) {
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
export function DlBtn({ data, name, type, label = 'Herunterladen', className = 'btn sm', disabled }: any) {
  return (
    <button className={className} disabled={disabled || !data} onClick={() => download(typeof data === 'function' ? data() : data, name, type)}>
      <Download /> {label}
    </button>
  )
}

/* ── Output helpers ───────────────────────── */
export function KV({ items }: any) {
  return (
    <div className="kv">
      {items.filter(Boolean).map(([k, v, hero], i) => (
        <div key={i} className={hero ? 'kv-hero' : ''}><small>{k}</small><b>{v}</b></div>
      ))}
    </div>
  )
}
export function Table({ head, rows, max = 2000 }: any) {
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
export function Out({ text, name = 'ergebnis.txt', mono = true }: any) {
  return (
    <div>
      <div className="io-head">Ergebnis<span className="sp" /><CopyBtn text={text} /><DlBtn data={text} name={name} type="text/plain" label="Speichern" /></div>
      <div className="out" style={mono ? null : { fontFamily: 'var(--sans)' }}>{text}</div>
    </div>
  )
}
export function Err({ e }: any) { return e ? <div className="err">{String(e.message || e)}</div> : null }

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
      const f = await new Promise<any>((res, rej) => entry.file(res, rej))
      try { Object.defineProperty(f, '_path', { value: prefix + f.name }) } catch { /* schreibgeschützt */ }
      out.push(f)
    } else if (entry.isDirectory) {
      const reader = entry.createReader()
      let batch
      do {
        batch = await new Promise<any>((res, rej) => reader.readEntries(res, rej))
        for (const e of batch) await walk(e, prefix + entry.name + '/')
      } while (batch.length)
    }
  }
  for (const e of items) await walk(e, '')
  return out
}
export const relPath = (f) => f._path || f.webkitRelativePath || f.name

export function Drop({ onFiles, accept, multiple = false, label, small, dir }: any) {
  const ref = useRef<any>(null)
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
export function FileList({ files }: any) {
  if (!files?.length) return null
  return <div className="flist">{files.map((f, i) => <span key={i}>{f.name} · {fmtBytes(f.size)}</span>)}</div>
}

/* ── async runner ─────────────────────────── */
export function useRun() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<any>(null)
  const run = useCallback(async <T,>(fn: () => Promise<T> | T): Promise<T | undefined> => {
    setBusy(true); setErr(null)
    try { return await fn() } catch (e) { console.error(e); setErr(e) } finally { setBusy(false) }
  }, [])
  return { busy, err, run, setErr }
}
export function RunBtn({ busy, onClick, children, disabled }: any) {
  return (
    <button className="btn p" onClick={onClick} disabled={busy || disabled}>
      {busy && <span className="spin" />} {children}
    </button>
  )
}

export function Tabs({ tabs, value, onChange }: any) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const [v, l] = Array.isArray(t) ? t : [t, t]
        return <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      })}
    </div>
  )
}

export function Section({ title, children, right }: any) {
  return (
    <div className="box">
      {(title || right) && <div className="io-head" style={{ marginBottom: 10 }}><b style={{ color: 'var(--ink)', fontSize: 14 }}>{title}</b><span className="sp" />{right}</div>}
      {children}
    </div>
  )
}

export function useDebounced<T>(v: T, ms = 200): T {
  const [d, setD] = useState<T>(v)
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}

export function CanvasView({ canvas, className, style }: any) {
  const ref = useRef<any>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    host.innerHTML = ''
    if (canvas) { canvas.style.maxWidth = '100%'; canvas.style.height = 'auto'; host.appendChild(canvas) }
  }, [canvas])
  return <div ref={ref} className={cx('stage checker', className)} style={{ borderRadius: 8, overflow: 'hidden', ...style }} />
}
