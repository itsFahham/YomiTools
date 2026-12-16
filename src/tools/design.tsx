import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Shuffle } from 'lucide-react'
import { Out, Drop, KV, Table, Form, useForm, download, canvasBlob, toast, fmtBytes, copyText } from '../lib/ui.tsx'
import { parse, toHex, harmony, scale, textOn, rgbToHsl, hslToRgb } from '../lib/color.ts'

const CSS = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'css', f, fn, ...x })
const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })
const hexA = (hex, a) => { const c = parse(hex) || { r: 0, g: 0, b: 0 }; return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${+(+a).toFixed(2)})` }
const shade = (hex, d) => { const c = parse(hex); if (!c) return hex; const { h, s, l } = rgbToHsl(c); return toHex(hslToRgb(h, s, Math.max(0, Math.min(100, l + d)))) }
const r1 = (n) => +(+n).toFixed(3)

/* ── Verlauf ── */
function Gradient() {
  const [type, setType] = useState('linear')
  const [angle, setAngle] = useState(135)
  const [shape, setShape] = useState('circle')
  const [pos, setPos] = useState('center')
  const [stops, setStops] = useState([{ c: '#f2a46e', p: 0 }, { c: '#b93d0b', p: 55 }, { c: '#3a160a', p: 100 }])
  const [space, setSpace] = useState('')
  const list = [...stops].sort((a, b) => a.p - b.p).map((s) => `${s.c} ${s.p}%`).join(', ')
  const inter = space ? ` in ${space}` : ''
  const g = type === 'linear' ? `linear-gradient(${angle}deg${inter}, ${list})` : type === 'radial' ? `radial-gradient(${shape} at ${pos}${inter}, ${list})` : `conic-gradient(from ${angle}deg at ${pos}${inter}, ${list})`
  const css = `background: ${stops[0].c};\nbackground: ${g};`
  const upd = (i, k, v) => setStops(stops.map((s, j) => (j === i ? { ...s, [k]: v } : s)))
  const random = () => { const n = 2 + Math.floor(Math.random() * 2); const h = Math.random() * 360; setStops(Array.from({ length: n }, (_, i) => ({ c: toHex(hslToRgb(h + i * (40 + Math.random() * 60), 60 + Math.random() * 30, 40 + Math.random() * 30)), p: Math.round((i / (n - 1)) * 100) }))); setAngle(Math.round(Math.random() * 360)) }
  const png = async () => {
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1080
    const x = c.getContext('2d'); const s = [...stops].sort((a, b) => a.p - b.p)
    let gr
    if (type === 'linear') { const a = ((angle - 90) * Math.PI) / 180, L = Math.abs(1920 * Math.cos(a)) + Math.abs(1080 * Math.sin(a)); gr = x.createLinearGradient(960 - Math.cos(a) * L / 2, 540 - Math.sin(a) * L / 2, 960 + Math.cos(a) * L / 2, 540 + Math.sin(a) * L / 2) }
    else if (type === 'radial') gr = x.createRadialGradient(960, 540, 0, 960, 540, Math.hypot(960, 540))
    else gr = x.createConicGradient(((angle - 90) * Math.PI) / 180, 960, 540)
    s.forEach((t) => gr.addColorStop(t.p / 100, t.c))
    x.fillStyle = gr; x.fillRect(0, 0, 1920, 1080)
    download(await canvasBlob(c), 'verlauf.png')
  }
  return (
    <div className="two">
      <div className="box" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <div className="form">
          <label className="fld">Art<select value={type} onChange={(e) => setType(e.target.value)}><option value="linear">Linear</option><option value="radial">Radial</option><option value="conic">Konisch</option></select></label>
          {type !== 'radial' && <label className="fld">Winkel {angle}°<input type="range" min="0" max="360" value={angle} onChange={(e) => setAngle(+e.target.value)} /></label>}
          {type === 'radial' && <label className="fld">Form<select value={shape} onChange={(e) => setShape(e.target.value)}><option value="circle">Kreis</option><option value="ellipse">Ellipse</option></select></label>}
          {type !== 'linear' && <label className="fld">Mittelpunkt<select value={pos} onChange={(e) => setPos(e.target.value)}>{['center', 'top', 'bottom', 'left', 'right', 'top left', 'top right', 'bottom left', 'bottom right'].map((p) => <option key={p}>{p}</option>)}</select></label>}
          <label className="fld">Farbinterpolation<select value={space} onChange={(e) => setSpace(e.target.value)}><option value="">Standard (sRGB)</option><option value="oklab">OKLab (weicher)</option><option value="oklch">OKLCH (kräftiger)</option></select></label>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {stops.map((s, i) => (
            <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
              <input type="color" value={s.c} onChange={(e) => upd(i, 'c', e.target.value)} />
              <input type="text" value={s.c} onChange={(e) => upd(i, 'c', e.target.value)} style={{ width: 100 }} />
              <input type="range" min="0" max="100" value={s.p} onChange={(e) => upd(i, 'p', +e.target.value)} style={{ flex: 1 }} />
              <span className="num note" style={{ width: 38 }}>{s.p}%</span>
              <button className="btn sm ghost" disabled={stops.length < 3} onClick={() => setStops(stops.filter((_, j) => j !== i))} aria-label="Farbe entfernen"><Trash2 size={14} /></button>
            </div>
          ))}
          <div className="row"><button className="btn sm" onClick={() => setStops([...stops, { c: '#ffffff', p: 100 }])}><Plus size={14} /> Farbe</button><button className="btn sm" onClick={random}><Shuffle size={14} /> Zufall</button><button className="btn sm" onClick={png}>Als PNG (1920×1080)</button></div>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <div style={{ height: 280, borderRadius: 14, background: g }} />
        <Out text={css} name="verlauf.css" />
      </div>
    </div>
  )
}

/* ── SVG-Betrachter ── */
function svgSafety(src) {
  const doc = new DOMParser().parseFromString(src, 'image/svg+xml')
  const perr = doc.querySelector('parsererror')
  const svg = doc.documentElement
  const all = [...doc.querySelectorAll('*')]
  const issues = []
  if (all.some((e) => e.localName === 'script')) issues.push('Enthält <script> – führt beim direkten Öffnen JavaScript aus.')
  const evt = all.flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name)).map((a) => `${e.localName}[${a.name}]`))
  if (evt.length) issues.push(`Event-Handler: ${[...new Set(evt)].slice(0, 6).join(', ')}`)
  const js = all.filter((e) => [...e.attributes].some((a) => /href$/i.test(a.name) && /^\s*javascript:/i.test(a.value)))
  if (js.length) issues.push('javascript:-Links gefunden.')
  if (all.some((e) => e.localName === 'foreignObject')) issues.push('Enthält <foreignObject> (eingebettetes HTML).')
  const ext = all.flatMap((e) => [...e.attributes].filter((a) => /href$/i.test(a.name) && /^(https?:)?\/\//i.test(a.value)).map((a) => a.value))
  if (ext.length) issues.push(`Lädt externe Ressourcen: ${ext.slice(0, 3).join(', ')}`)
  if (/<!ENTITY/i.test(src)) issues.push('Enthält XML-Entitäten (mögliche XXE-/„Billion Laughs“-Gefahr).')
  if (/@import|url\(\s*['"]?https?:/i.test(src)) issues.push('CSS lädt externe Inhalte.')
  const counts: Record<string, any> = {}
  for (const e of all) counts[e.localName] = (counts[e.localName] || 0) + 1
  return { perr: perr?.textContent, svg, issues, counts, n: all.length }
}
const SAMPLE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">\n  <!-- Beispiel -->\n  <rect x="10" y="10" width="100" height="100" rx="22" fill="#b93d0b"/>\n  <circle cx="60" cy="60" r="26" fill="#fbf9f4"/>\n</svg>'
function useSvgInput() {
  const [src, setSrc] = useState(SAMPLE_SVG)
  const [name, setName] = useState('grafik.svg')
  const input = (
    <>
      <Drop onFiles={async ([f]) => { setSrc(await f.text()); setName(f.name) }} accept=".svg,image/svg+xml" small label="SVG-Datei ablegen – oder Code unten einfügen" />
      <textarea value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} style={{ marginTop: 10, minHeight: 160 }} />
    </>
  )
  return { src, name, input }
}
function SvgViewer() {
  const { src, name, input } = useSvgInput()
  const [bg, setBg] = useState('checker')
  const [zoom, setZoom] = useState(1)
  const url = useMemo(() => URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' })), [src])
  const info = useMemo(() => { try { return svgSafety(src) } catch { return null } }, [src])
  const toPng = async (s) => {
    const img = new Image(); img.src = url; await img.decode()
    const w = (img.naturalWidth || 300) * s, h = (img.naturalHeight || 150) * s
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h)
    download(await canvasBlob(c), name.replace(/\.svg$/i, '') + `@${s}x.png`)
  }
  return (
    <div className="two">
      <div>{input}{info?.perr && <div className="err" style={{ marginTop: 10 }}>Fehler im SVG: {info.perr.slice(0, 200)}</div>}</div>
      <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
        <div className="row">
          <select value={bg} onChange={(e) => setBg(e.target.value)} style={{ width: 'auto' }}><option value="checker">Karomuster</option><option value="#ffffff">Weiß</option><option value="#111111">Schwarz</option><option value="var(--panel2)">Grau</option></select>
          <label className="row note">Zoom <input type="range" min="0.25" max="6" step="0.25" value={zoom} onChange={(e) => setZoom(+e.target.value)} /> {zoom}×</label>
        </div>
        <div className={bg === 'checker' ? 'checker' : ''} style={{ background: bg === 'checker' ? undefined : bg, borderRadius: 12, minHeight: 260, display: 'grid', placeItems: 'center', overflow: 'auto', padding: 20 }}>
          <img src={url} alt="SVG-Vorschau" style={{ transform: `scale(${zoom})`, transformOrigin: 'center', maxWidth: zoom === 1 ? '100%' : 'none' }} />
        </div>
        <div className="row"><button className="btn" onClick={() => toPng(1)}>PNG 1×</button><button className="btn" onClick={() => toPng(2)}>PNG 2×</button><button className="btn" onClick={() => toPng(4)}>PNG 4×</button><button className="btn" onClick={() => download(src, name, 'image/svg+xml')}>SVG speichern</button></div>
        {info && !info.perr && <KV items={[['Größe', fmtBytes(new Blob([src]).size)], ['viewBox', info.svg.getAttribute('viewBox') || '–'], ['Breite × Höhe', `${info.svg.getAttribute('width') || 'auto'} × ${info.svg.getAttribute('height') || 'auto'}`], ['Elemente', info.n], ['Sicherheit', info.issues.length ? `${info.issues.length} Hinweis(e)` : 'Unauffällig']]} />}
        {info?.issues.length > 0 && <div className="box">{info.issues.map((x, i) => <div key={i}>⚠︎ {x}</div>)}<div className="note" style={{ marginTop: 6 }}>Die Vorschau ist sicher: SVG wird als Bild angezeigt, Skripte laufen dabei nicht.</div></div>}
      </div>
    </div>
  )
}
function SvgInspector() {
  const { src, input } = useSvgInput()
  const info = useMemo(() => { try { return svgSafety(src) } catch (e) { return { perr: e.message } as any } }, [src])
  if (info.perr) return <>{input}<div className="err" style={{ marginTop: 10 }}>{info.perr.slice(0, 300)}</div></>
  const s = info.svg
  const vb = (s.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number)
  const colors = [...new Set([...src.matchAll(/(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?(#[0-9a-f]{3,8}|rgba?\([^)]+\)|[a-z]+)/gi)].map((m) => m[1].toLowerCase()).filter((c) => !['none', 'currentcolor', 'inherit', 'transparent'].includes(c)))]
  return (
    <>
      {input}
      <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
        <KV items={[['Sicherheit', info.issues.length ? `${info.issues.length} Problem(e)` : '✓ Unauffällig', 1], ['viewBox', s.getAttribute('viewBox') || 'fehlt'], ['Seitenverhältnis', vb.length === 4 && vb[3] ? (vb[2] / vb[3]).toFixed(3) : '–'], ['width / height', `${s.getAttribute('width') || '–'} / ${s.getAttribute('height') || '–'}`], ['Elemente', info.n], ['Dateigröße', fmtBytes(new Blob([src]).size)], ['Farben', colors.length], ['Namespace', s.namespaceURI === 'http://www.w3.org/2000/svg' ? 'korrekt' : 'fehlt']]} />
        {info.issues.length > 0 && <div className="box" style={{ display: 'grid', gap: 4 }}>{info.issues.map((x, i) => <div key={i}>⚠︎ {x}</div>)}</div>}
        {colors.length > 0 && <div className="row">{colors.map((c) => <span key={c} className="chip" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><i style={{ width: 14, height: 14, borderRadius: 4, background: c, border: '1px solid var(--line)' }} />{c}</span>)}</div>}
        <Table head={['Element', 'Anzahl']} rows={Object.entries(info.counts).sort((a: any, b: any) => b[1] - a[1]).map(([k, v]) => [<code key={k}>{`<${k}>`}</code>, v])} />
      </div>
    </>
  )
}
const OPT = [{ k: 'multipass', l: 'Mehrere Durchgänge', t: 'check', v: true }, { k: 'pretty', l: 'Lesbar formatieren', t: 'check' }, { k: 'precision', l: 'Nachkommastellen', t: 'number', v: 2, min: 0, max: 6 }, { k: 'vb', l: 'viewBox behalten', t: 'check', v: true }, { k: 'ids', l: 'IDs kürzen', t: 'check', v: true }]
function SvgOptimizer() {
  const { src, name, input } = useSvgInput()
  const [o, set] = useForm(OPT)
  const [out, setOut] = useState<any>(null)
  useEffect(() => {
    let dead = false
    import('svgo/browser').then(({ optimize }) => {
      try {
        const r = optimize(src, { multipass: o.multipass, floatPrecision: +o.precision, js2svg: { pretty: o.pretty, indent: 2 }, plugins: [{ name: 'preset-default', params: { overrides: { ...(o.ids ? {} : { cleanupIds: false }) } } }, 'removeScripts', ...(o.vb ? [] : ['removeViewBox'])] as any })
        if (!dead) setOut({ data: r.data })
      } catch (e) { if (!dead) setOut({ error: e.message }) }
    })
    return () => { dead = true }
  }, [src, o])
  const a = new Blob([src]).size, b = out?.data ? new Blob([out.data]).size : 0
  return (
    <div className="two">
      <div>{input}<div style={{ marginTop: 12 }}><Form spec={OPT} vals={o} set={set} /></div></div>
      <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        {out?.error && <div className="err">{out.error}</div>}
        {out?.data && <>
          <KV items={[['Ersparnis', a ? Math.round((1 - b / a) * 100) + ' %' : '–', 1], ['Vorher', fmtBytes(a)], ['Nachher', fmtBytes(b)]]} />
          <div className="checker" style={{ borderRadius: 12, padding: 16, display: 'grid', placeItems: 'center', minHeight: 140 }}><img alt="" style={{ maxWidth: '100%', maxHeight: 220 }} src={URL.createObjectURL(new Blob([out.data], { type: 'image/svg+xml' }))} /></div>
          <div className="row"><button className="btn p" onClick={() => download(out.data, name.replace(/\.svg$/i, '') + '.min.svg', 'image/svg+xml')}>Optimiertes SVG laden</button></div>
          <Out text={out.data} name="optimiert.svg" />
        </>}
      </div>
    </div>
  )
}

/* ── Palette ── */
function Palette() {
  const [base, setBase] = useState('#b93d0b')
  const [kind, setKind] = useState('analogous')
  const [fmt, setFmt] = useState('css')
  const c = parse(base) || parse('#b93d0b')
  const harm = harmony(c, kind)
  const scales = harm.map((h, i) => ({ name: ['primary', 'secondary', 'tertiary', 'quaternary', 'accent'][i] || 'c' + i, steps: scale(h) }))
  const exp = fmt === 'css' ? `:root {\n${scales.map((s) => s.steps.map((x) => `  --${s.name}-${x.name}: ${toHex(x.c)};`).join('\n')).join('\n\n')}\n}`
    : fmt === 'tw' ? `// tailwind.config.js → theme.extend.colors\n${JSON.stringify(Object.fromEntries(scales.map((s) => [s.name, Object.fromEntries(s.steps.map((x) => [x.name, toHex(x.c)]))])), null, 2)}`
      : fmt === 'scss' ? scales.map((s) => s.steps.map((x) => `$${s.name}-${x.name}: ${toHex(x.c)};`).join('\n')).join('\n\n')
        : JSON.stringify(harm.map(toHex), null, 2)
  const Sw = ({ col, big }: any) => <button onClick={() => { copyText(toHex(col)); toast(`${toHex(col)} kopiert`) }} title="Klicken zum Kopieren" style={{ background: toHex(col), color: textOn(col), border: 0, borderRadius: big ? 12 : 6, height: big ? 110 : 52, font: '600 12px var(--mono)', cursor: 'pointer', display: 'grid', alignContent: 'end', padding: 8, textAlign: 'left' }}>{toHex(col)}</button>
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="box form">
        <label className="fld">Grundfarbe<div className="row" style={{ flexWrap: 'nowrap' }}><input type="color" value={toHex(c).slice(0, 7)} onChange={(e) => setBase(e.target.value)} /><input type="text" value={base} onChange={(e) => setBase(e.target.value)} /></div></label>
        <label className="fld">Harmonie<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="complementary">Komplementär</option><option value="analogous">Analog</option><option value="triadic">Triade</option><option value="tetradic">Tetrade</option><option value="split">Geteilt komplementär</option><option value="mono">Monochrom</option></select></label>
        <div className="row" style={{ alignSelf: 'end' }}><button className="btn" onClick={() => setBase(toHex(hslToRgb(Math.random() * 360, 55 + Math.random() * 35, 40 + Math.random() * 20)))}><Shuffle size={15} /> Zufällig</button></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${harm.length}, 1fr)`, gap: 8 }}>{harm.map((h, i) => <Sw key={i} col={h} big />)}</div>
      {scales.map((s) => (
        <div key={s.name}>
          <div className="io-head">{s.name}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(11, 1fr)', gap: 4 }}>{s.steps.map((x) => <div key={x.name} style={{ display: 'grid', gap: 3 }}><Sw col={x.c} /><span className="note num" style={{ textAlign: 'center', fontSize: 11 }}>{x.name}</span></div>)}</div>
        </div>
      ))}
      <div className="row"><span className="note">Exportieren als</span>{[['css', 'CSS-Variablen'], ['tw', 'Tailwind'], ['scss', 'SCSS'], ['json', 'JSON']].map(([k, l]) => <button key={k} className={'chip' + (fmt === k ? ' on' : '')} onClick={() => setFmt(k)}>{l}</button>)}</div>
      <Out text={exp} name={`palette.${fmt === 'tw' ? 'js' : fmt === 'json' ? 'json' : fmt}`} />
    </div>
  )
}

/* ── Schatten in Ebenen ── */
function Shadow() {
  const [layers, setLayers] = useState([{ x: 0, y: 1, b: 2, s: 0, c: '#000000', a: 0.08, i: false }, { x: 0, y: 8, b: 24, s: -4, c: '#000000', a: 0.14, i: false }])
  const [bg, setBg] = useState('#fbf9f4'), [box, setBox] = useState('#ffffff'), [rad, setRad] = useState(16)
  const val = layers.map((l) => `${l.i ? 'inset ' : ''}${l.x}px ${l.y}px ${l.b}px ${l.s}px ${hexA(l.c, l.a)}`).join(',\n    ')
  const upd = (i, k, v) => setLayers(layers.map((l, j) => (j === i ? { ...l, [k]: v } : l)))
  const PRE = { soft: [{ x: 0, y: 1, b: 2, s: 0, c: '#000000', a: 0.08 }, { x: 0, y: 8, b: 24, s: -4, c: '#000000', a: 0.14 }], sharp: [{ x: 6, y: 6, b: 0, s: 0, c: '#000000', a: 1 }], lifted: [{ x: 0, y: 2, b: 4, s: 0, c: '#000000', a: 0.06 }, { x: 0, y: 12, b: 20, s: -6, c: '#000000', a: 0.12 }, { x: 0, y: 32, b: 64, s: -12, c: '#000000', a: 0.18 }], glow: [{ x: 0, y: 0, b: 24, s: 2, c: '#f08a4b', a: 0.6 }], inner: [{ x: 0, y: 2, b: 6, s: 0, c: '#000000', a: 0.18, i: true }] }
  return (
    <div className="two">
      <div className="box" style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
        <div className="row"><span className="note">Vorlagen</span>{Object.entries({ soft: 'Weich', lifted: 'Schwebend', sharp: 'Hart', glow: 'Leuchten', inner: 'Innen' }).map(([k, l]) => <button key={k} className="chip" onClick={() => setLayers(PRE[k].map((x) => ({ i: false, ...x })))}>{l}</button>)}</div>
        {layers.map((l, i) => (
          <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10, display: 'grid', gap: 6 }}>
            <div className="row"><b style={{ fontSize: 13, flex: 1 }}>Ebene {i + 1}</b><label className="ck"><input type="checkbox" checked={l.i} onChange={(e) => upd(i, 'i', e.target.checked)} /> innen</label><input type="color" value={l.c} onChange={(e) => upd(i, 'c', e.target.value)} /><button className="btn sm ghost" disabled={layers.length < 2} onClick={() => setLayers(layers.filter((_, j) => j !== i))} aria-label="Ebene löschen"><Trash2 size={14} /></button></div>
            {[['x', 'X', -50, 50], ['y', 'Y', -50, 80], ['b', 'Unschärfe', 0, 120], ['s', 'Ausdehnung', -40, 40], ['a', 'Deckkraft', 0, 1]].map(([k, lab, mn, mx]) => (
              <label key={k} className="row" style={{ flexWrap: 'nowrap', fontSize: 12.5 }}><span style={{ width: 82 }} className="note">{lab}</span><input type="range" min={mn} max={mx} step={k === 'a' ? 0.01 : 1} value={l[k]} onChange={(e) => upd(i, k, +e.target.value)} style={{ flex: 1 }} /><span className="num" style={{ width: 36, textAlign: 'right' }}>{l[k]}</span></label>
            ))}
          </div>
        ))}
        <button className="btn sm" onClick={() => setLayers([...layers, { x: 0, y: 4, b: 12, s: 0, c: '#000000', a: 0.1, i: false }])}><Plus size={14} /> Ebene</button>
        <div className="form"><label className="fld">Hintergrund<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label><label className="fld">Box<input type="color" value={box} onChange={(e) => setBox(e.target.value)} /></label><label className="fld">Radius {rad}px<input type="range" min="0" max="80" value={rad} onChange={(e) => setRad(+e.target.value)} /></label></div>
      </div>
      <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <div style={{ background: bg, borderRadius: 14, minHeight: 300, display: 'grid', placeItems: 'center' }}><div style={{ width: 200, height: 140, background: box, borderRadius: rad, boxShadow: val }} /></div>
        <Out text={`box-shadow:\n    ${val};`} name="schatten.css" />
      </div>
    </div>
  )
}

/* ── Schriften ── */
const FONT_LIST = [['Hanken Grotesk Variable', 'Hanken Grotesk (mitgeliefert)'], ['Bricolage Grotesque Variable', 'Bricolage Grotesque (mitgeliefert)'], ['system-ui', 'Systemschrift'], ['ui-serif', 'System-Serif'], ['ui-rounded', 'System gerundet'], ['ui-monospace', 'System-Mono'], ['Georgia', 'Georgia'], ['Times New Roman', 'Times New Roman'], ['Palatino', 'Palatino'], ['Baskerville', 'Baskerville'], ['Garamond', 'Garamond'], ['Didot', 'Didot'], ['Charter', 'Charter'], ['Helvetica Neue', 'Helvetica Neue'], ['Arial', 'Arial'], ['Verdana', 'Verdana'], ['Trebuchet MS', 'Trebuchet MS'], ['Gill Sans', 'Gill Sans'], ['Futura', 'Futura'], ['Avenir', 'Avenir'], ['Optima', 'Optima'], ['Segoe UI', 'Segoe UI'], ['Courier New', 'Courier New']]
const avail = (f) => { try { return ['system-ui', 'ui-serif', 'ui-rounded', 'ui-monospace'].includes(f) || document.fonts.check(`16px "${f}"`) } catch { return true } }
const fam = (f) => (/^(system-ui|ui-)/.test(f) ? f : `"${f}"`)
function FontPairing() {
  const [h, setH] = useState('Bricolage Grotesque Variable'), [b, setB] = useState('Hanken Grotesk Variable')
  const [hw, setHw] = useState(650), [size, setSize] = useState(17)
  const [custom, setCustom] = useState([])
  const list = [...custom.map((n) => [n, n + ' (eigene)']), ...FONT_LIST]
  const addFont = async ([f]) => {
    const n = f.name.replace(/\.[^.]+$/, '')
    const ff = new FontFace(n, await f.arrayBuffer()); await ff.load(); document.fonts.add(ff)
    setCustom([...custom, n]); toast(`${n} geladen`)
  }
  const PAIRS = [['Bricolage Grotesque Variable', 'Hanken Grotesk Variable'], ['Georgia', 'Verdana'], ['Didot', 'Helvetica Neue'], ['Futura', 'Garamond'], ['Baskerville', 'Gill Sans'], ['Hanken Grotesk Variable', 'Charter'], ['Palatino', 'Optima'], ['ui-rounded', 'system-ui']]
  const css = `h1, h2, h3 {\n  font-family: ${fam(h)}, serif;\n  font-weight: ${hw};\n}\nbody {\n  font-family: ${fam(b)}, sans-serif;\n  font-size: ${size}px;\n  line-height: 1.6;\n}`
  const Sel = ({ v, on }: any) => <select value={v} onChange={(e) => on(e.target.value)}>{list.map(([k, l]) => <option key={k} value={k}>{l}{avail(k) ? '' : ' – nicht installiert'}</option>)}</select>
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="box form">
        <label className="fld">Überschrift<Sel v={h} on={setH} /></label>
        <label className="fld">Fließtext<Sel v={b} on={setB} /></label>
        <label className="fld">Stärke Überschrift {hw}<input type="range" min="300" max="900" step="50" value={hw} onChange={(e) => setHw(+e.target.value)} /></label>
        <label className="fld">Textgröße {size}px<input type="range" min="13" max="24" value={size} onChange={(e) => setSize(+e.target.value)} /></label>
      </div>
      <div className="row"><span className="note">Bewährte Paare</span>{PAIRS.map(([x, y]) => <button key={x + y} className="chip" onClick={() => { setH(x); setB(y) }}>{x.replace(' Variable', '')} + {y.replace(' Variable', '')}</button>)}<span className="sp" /><Drop onFiles={addFont} accept=".ttf,.otf,.woff,.woff2" small label="Eigene Schrift laden" /></div>
      <div className="box" style={{ padding: '34px 40px', background: 'var(--panel)' }}>
        <div style={{ fontFamily: fam(h), fontWeight: hw, fontSize: size * 2.6, lineHeight: 1.08, letterSpacing: '-0.02em' }}>Gute Typografie fällt nicht auf</div>
        <div style={{ fontFamily: fam(h), fontWeight: hw, fontSize: size * 1.45, marginTop: 22 }}>Ein Abschnitt mit Zwischenüberschrift</div>
        <p style={{ fontFamily: fam(b), fontSize: size, lineHeight: 1.6, maxWidth: '62ch', marginTop: 10 }}>Franz jagt im komplett verwahrlosten Taxi quer durch Bayern. Gute Schriftpaare kontrastieren in der Form, harmonieren aber in Proportion und Stimmung. Eine ausdrucksstarke Überschrift trägt die Persönlichkeit, der Fließtext bleibt ruhig und gut lesbar – auch bei langen Absätzen mit Zahlen wie 1.234,56 € und „Anführungszeichen“.</p>
      </div>
      <Out text={css} name="schriften.css" />
    </div>
  )
}

// OpenType "name"-Tabelle lesen (TTF/OTF, unkomprimiert)
function fontNames(buf) {
  const dv = new DataView(buf)
  const tag = String.fromCharCode(...new Uint8Array(buf, 0, 4))
  if (tag === 'wOFF' || tag === 'wOF2') return { format: tag === 'wOFF' ? 'WOFF' : 'WOFF2' }
  const n = dv.getUint16(4), out: Record<string, any> = { format: tag === 'OTTO' ? 'OpenType (CFF)' : 'TrueType', tables: [] }
  let nameOff = -1
  for (let i = 0; i < n; i++) { const t = String.fromCharCode(...new Uint8Array(buf, 12 + i * 16, 4)); out.tables.push(t); if (t === 'name') nameOff = dv.getUint32(12 + i * 16 + 8) }
  if (nameOff < 0) return out
  const cnt = dv.getUint16(nameOff + 2), so = nameOff + dv.getUint16(nameOff + 4)
  const ID = { 0: 'Copyright', 1: 'Familie', 2: 'Stil', 3: 'Kennung', 4: 'Vollständiger Name', 5: 'Version', 6: 'PostScript-Name', 7: 'Marke', 8: 'Hersteller', 9: 'Designer', 10: 'Beschreibung', 11: 'Hersteller-URL', 12: 'Designer-URL', 13: 'Lizenz', 14: 'Lizenz-URL', 16: 'Typografische Familie', 17: 'Typografischer Stil' }
  out.names = {}
  for (let i = 0; i < cnt; i++) {
    const r = nameOff + 6 + i * 12
    const pid = dv.getUint16(r), lang = dv.getUint16(r + 4), id = dv.getUint16(r + 6), len = dv.getUint16(r + 8), off = dv.getUint16(r + 10)
    if (!ID[id] || out.names[ID[id]]) continue
    const bytes = new Uint8Array(buf, so + off, len)
    if (pid === 3 || pid === 0) { let s = ''; for (let j = 0; j + 1 < len; j += 2) s += String.fromCharCode((bytes[j] << 8) | bytes[j + 1]); if (pid === 0 || lang === 0x409 || !out.names[ID[id]]) out.names[ID[id]] = s }
    else if (pid === 1 && lang === 0) out.names[ID[id]] = String.fromCharCode(...bytes)
  }
  return out
}
function FontInspector() {
  const [f, setF] = useState<any>(null)
  const [txt, setTxt] = useState('Franz jagt im komplett verwahrlosten Taxi quer durch Bayern')
  const go = async ([file]) => {
    const buf = await file.arrayBuffer()
    const id = 'yomi-font-' + Math.random().toString(36).slice(2, 7)
    try {
      const ff = new FontFace(id, buf); await ff.load(); document.fonts.add(ff)
      setF({ id, name: file.name, size: file.size, meta: fontNames(buf) })
    } catch { toast('Diese Schriftdatei kann der Browser nicht laden.') }
  }
  const GL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÄÖÜäöüß0123456789&@€$%?!.,;:-–—"„“‚‘()[]{}/*+=#'
  return (
    <>
      <Drop onFiles={go} accept=".ttf,.otf,.woff,.woff2" label="Schriftdatei ablegen (TTF, OTF, WOFF, WOFF2)" small={!!f} />
      {f && (
        <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
          <KV items={[['Familie', f.meta.names?.['Typografische Familie'] || f.meta.names?.Familie || f.name, 1], ['Stil', f.meta.names?.Stil || '–'], ['Format', f.meta.format], ['Datei', `${f.name} · ${fmtBytes(f.size)}`], ['Version', f.meta.names?.Version || '–'], ['Designer', f.meta.names?.Designer || f.meta.names?.Hersteller || '–']]} />
          <input type="text" value={txt} onChange={(e) => setTxt(e.target.value)} />
          <div className="box" style={{ fontFamily: f.id, display: 'grid', gap: 10, overflow: 'hidden' }}>
            {[72, 48, 32, 22, 16, 12].map((s) => <div key={s} style={{ fontSize: s, lineHeight: 1.15, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}><span className="note" style={{ fontFamily: 'var(--sans)', fontSize: 11, marginRight: 10 }}>{s}</span>{txt}</div>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(54px, 1fr))', gap: 4 }}>{[...GL].map((g, i) => <div key={i} className="box" style={{ fontFamily: f.id, fontSize: 26, textAlign: 'center', padding: '8px 0' }}>{g}</div>)}</div>
          {f.meta.names && <Table head={['Feld', 'Wert']} rows={Object.entries(f.meta.names).map(([k, v]) => [k, <span key={k} style={{ wordBreak: 'break-word' }}>{v as string}</span>])} />}
          <Out text={`@font-face {\n  font-family: "${f.meta.names?.Familie || 'MeineSchrift'}";\n  src: url("${f.name}") format("${/woff2$/i.test(f.name) ? 'woff2' : /woff$/i.test(f.name) ? 'woff' : /otf$/i.test(f.name) ? 'opentype' : 'truetype'}");\n  font-display: swap;\n}`} name="font-face.css" />
        </div>
      )}
    </>
  )
}

/* ── CSS-Generatoren ── */
const blobRadius = (seed, ir) => {
  let s = seed * 9301 + 49297
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
  const v = () => Math.round(50 - ir / 2 + rnd() * ir)
  const a = v(), b = v(), c = v(), d = v()
  return `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${d}% ${100 - d}% ${100 - c}%`
}
const btnCss = (o) => {
  const bg = o.bg, fg = o.fg || textOn(parse(bg) || { r: 0, g: 0, b: 0 })
  const base = `  font: ${o.weight} ${o.size}px/1 system-ui, sans-serif;\n  padding: ${Math.round(o.size * 0.75)}px ${Math.round(o.size * 1.4)}px;\n  border-radius: ${o.radius}px;\n  cursor: pointer;\n  transition: transform .12s ease, box-shadow .12s ease, background-color .15s ease;`
  const v = {
    solid: [`  background: ${bg};\n  color: ${fg};\n  border: 0;`, `  background: ${shade(bg, -8)};`, '  transform: translateY(1px);'],
    outline: [`  background: transparent;\n  color: ${bg};\n  border: 2px solid ${bg};`, `  background: ${hexA(bg, 0.1)};`, '  transform: translateY(1px);'],
    soft: [`  background: ${hexA(bg, 0.14)};\n  color: ${shade(bg, -12)};\n  border: 0;`, `  background: ${hexA(bg, 0.22)};`, '  transform: translateY(1px);'],
    brutal: [`  background: ${bg};\n  color: ${fg};\n  border: 2px solid #111;\n  box-shadow: 4px 4px 0 #111;`, '  transform: translate(-1px, -1px);\n  box-shadow: 5px 5px 0 #111;', '  transform: translate(3px, 3px);\n  box-shadow: 1px 1px 0 #111;'],
    pill: [`  background: linear-gradient(180deg, ${shade(bg, 6)}, ${shade(bg, -6)});\n  color: ${fg};\n  border: 0;\n  border-radius: 999px;\n  box-shadow: 0 1px 2px rgba(0,0,0,.15), inset 0 1px 0 rgba(255,255,255,.25);`, '  box-shadow: 0 4px 14px ' + hexA(bg, 0.45) + ', inset 0 1px 0 rgba(255,255,255,.25);', '  transform: scale(.98);'],
  }[o.variant]
  return `.btn {\n${base}\n${v[0]}\n}\n.btn:hover {\n${v[1]}\n}\n.btn:active {\n${v[2]}\n}\n.btn:focus-visible {\n  outline: 2px solid ${bg};\n  outline-offset: 3px;\n}`
}
const neu = (o) => {
  const d = shade(o.bg, -o.int), l = shade(o.bg, o.int)
  const dist = o.dist, blur = o.blur
  const sh = o.shape === 'pressed' ? `inset ${dist}px ${dist}px ${blur}px ${d}, inset -${dist}px -${dist}px ${blur}px ${l}` : `${dist}px ${dist}px ${blur}px ${d}, -${dist}px -${dist}px ${blur}px ${l}`
  const bg = o.shape === 'concave' ? `linear-gradient(145deg, ${shade(o.bg, -4)}, ${shade(o.bg, 4)})` : o.shape === 'convex' ? `linear-gradient(145deg, ${shade(o.bg, 4)}, ${shade(o.bg, -4)})` : o.bg
  return { bg, sh }
}

export default [
  { slug: 'gradient-generator', name: 'Verlaufs-Generator', desc: 'Lineare, radiale und konische CSS-Verläufe.', C: Gradient, top: 1, k: 'gradient farbverlauf css' },
  { slug: 'svg-tools', name: 'SVG-Betrachter', desc: 'SVGs sicher ansehen, prüfen und als PNG exportieren.', C: SvgViewer, top: 1, k: 'svg vorschau png' },
  { slug: 'palette-generator', name: 'Paletten-Generator', desc: 'Harmonien, Abstufungen und komplette Farbskalen.', C: Palette, top: 1, k: 'farben palette tailwind' },
  { slug: 'css-shadow', name: 'Schatten-Generator', desc: 'Mehrschichtige CSS-Box-Schatten mit Live-Vorschau.', C: Shadow, k: 'box-shadow schatten' },
  CSS('border-radius', 'Eckenradius', 'Border-Radius für jede Ecke einzeln.', [
    { k: 'link', l: 'Alle Ecken gleich', t: 'check', v: false },
    { k: 'tl', l: 'Oben links', t: 'range', v: 32, min: 0, max: 150, unit: 'px' }, { k: 'tr', l: 'Oben rechts', t: 'range', v: 8, min: 0, max: 150, unit: 'px', if: (o) => !o.link },
    { k: 'br', l: 'Unten rechts', t: 'range', v: 32, min: 0, max: 150, unit: 'px', if: (o) => !o.link }, { k: 'bl', l: 'Unten links', t: 'range', v: 8, min: 0, max: 150, unit: 'px', if: (o) => !o.link },
    { k: 'unit', l: 'Einheit', t: 'select', v: 'px', o: [['px', 'px'], ['%', '%'], ['rem', 'rem']] },
  ], (o) => {
    const u = (v) => (o.unit === 'rem' ? r1(v / 16) + 'rem' : o.unit === '%' ? Math.round(v / 3) + '%' : v + 'px')
    const v = o.link ? u(o.tl) : [o.tl, o.tr, o.br, o.bl].every((x) => x === o.tl) ? u(o.tl) : [o.tl, o.tr, o.br, o.bl].map(u).join(' ')
    return { css: `border-radius: ${v};`, style: { borderRadius: v, background: 'var(--acc)', width: 220, height: 160 } }
  }),
  C('type-scale', 'Typografische Skala', 'Modulare Schriftgrößen als CSS.', [
    { k: 'base', l: 'Grundgröße', t: 'number', v: 16, unit: 'px' },
    { k: 'ratio', l: 'Verhältnis', t: 'select', v: '1.25', o: [['1.067', 'Kleine Sekunde (1,067)'], ['1.125', 'Große Sekunde (1,125)'], ['1.2', 'Kleine Terz (1,2)'], ['1.25', 'Große Terz (1,25)'], ['1.333', 'Quarte (1,333)'], ['1.414', 'Übermäßige Quarte (1,414)'], ['1.5', 'Quinte (1,5)'], ['1.618', 'Goldener Schnitt (1,618)']] },
    { k: 'up', l: 'Stufen nach oben', t: 'number', v: 6, min: 1, max: 10 }, { k: 'down', l: 'Stufen nach unten', t: 'number', v: 2, min: 0, max: 5 },
    { k: 'unit', l: 'Einheit', t: 'select', v: 'rem', o: ['rem', 'px'] },
  ], (o) => {
    const names = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl', '10xl']
    const steps = []
    for (let i = -Math.min(5, +o.down); i <= Math.min(10, +o.up); i++) steps.push([i, +o.base * (+o.ratio) ** i])
    const nm = (i) => (i === 0 ? 'base' : i < 0 ? (i === -1 ? 'sm' : i === -2 ? 'xs' : `${-i - 1}xs`) : names[i + 2] || `${i}`)
    const v = (px) => (o.unit === 'rem' ? r1(px / 16) + 'rem' : r1(px) + 'px')
    return { node: <div className="box" style={{ display: 'grid', gap: 10, overflow: 'hidden' }}>{[...steps].reverse().map(([i, px]) => <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'baseline' }}><span className="note num" style={{ width: 110, flexShrink: 0 }}>{nm(i)} · {r1(px)}px</span><span style={{ fontSize: px, lineHeight: 1.1, whiteSpace: 'nowrap', fontWeight: i > 1 ? 650 : 400 }}>Typografie</span></div>)}</div>, text: `:root {\n${steps.map(([i, px]) => `  --text-${nm(i)}: ${v(px)};`).join('\n')}\n}`, name: 'skala.css' }
  }),
  { slug: 'font-pairing', name: 'Schriftpaare', desc: 'Überschrift- und Textschriften kombinieren und vergleichen.', C: FontPairing, k: 'font kombination typografie' },
  { slug: 'font-inspector', name: 'Schrift-Vorschau', desc: 'Lokale Schriftdateien und Schriftmuster ansehen.', C: FontInspector, k: 'font ttf otf woff glyphen' },
  { slug: 'svg-optimizer', name: 'SVG optimieren', desc: 'SVG verkleinern und Editor-Metadaten entfernen.', C: SvgOptimizer, k: 'svgo minify komprimieren' },
  { slug: 'svg-inspector', name: 'SVG-Inspektor', desc: 'viewBox, Maße, Elemente und Sicherheitsbericht.', C: SvgInspector, k: 'svg analyse sicherheit' },
  C('spacing-calculator', 'Abstands-Rechner', 'px ⇄ rem und Abstands-Skalen als CSS-Tokens.', [
    { k: 'base', l: 'Basiseinheit', t: 'number', v: 4, unit: 'px' }, { k: 'root', l: 'Root-Schriftgröße', t: 'number', v: 16, unit: 'px' },
    { k: 'kind', l: 'Skala', t: 'select', v: 'tw', o: [['tw', 'Linear (wie Tailwind)'], ['fib', 'Fibonacci'], ['double', 'Verdoppelnd'], ['t-shirt', 'T-Shirt-Größen']] },
    { k: 'px', l: 'Umrechnen: px', t: 'number', v: 24 },
  ], (o) => {
    const b = +o.base || 4, root = +o.root || 16
    const steps: any[] = o.kind === 'fib' ? [1, 2, 3, 5, 8, 13, 21, 34, 55].map((x, i) => [i + 1, x * b]) : o.kind === 'double' ? [1, 2, 4, 8, 16, 32, 64].map((x, i) => [i + 1, x * b]) : o.kind === 't-shirt' ? [['3xs', 1], ['2xs', 2], ['xs', 3], ['sm', 4], ['md', 6], ['lg', 8], ['xl', 12], ['2xl', 16], ['3xl', 24]].map(([n, x]) => [n, +x * b]) : [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24].map((x) => [String(x).replace('.', '_'), x * b])
    return { kv: [[`${o.px}px`, `${r1(o.px / root)}rem`, 1], [`${o.px}px in Einheiten`, `${r1(o.px / b)} × ${b}px`]], table: { head: ['Token', 'px', 'rem'], rows: steps.map(([n, px]) => [`--space-${n}`, px, r1(px / root)]) }, text: `:root {\n${steps.map(([n, px]) => `  --space-${n}: ${r1(px / root)}rem; /* ${px}px */`).join('\n')}\n}`, name: 'abstaende.css' }
  }),
  CSS('text-shadow-generator', 'Textschatten-Generator', 'Weiche, 3D- und Neo-Brutalismus-Textschatten.', [
    { k: 'style', l: 'Stil', t: 'select', v: 'soft', o: [['soft', 'Weich'], ['hard', 'Hart'], ['3d', '3D-Extrusion'], ['neon', 'Neon'], ['outline', 'Kontur'], ['retro', 'Retro (doppelt)'], ['brutal', 'Neo-Brutal']] },
    { k: 'color', l: 'Schattenfarbe', t: 'color', v: '#b93d0b' }, { k: 'text', l: 'Textfarbe', t: 'color', v: '#1f1c19' },
    { k: 'd', l: 'Abstand / Tiefe', t: 'range', v: 4, min: 1, max: 20, unit: 'px' }, { k: 'blur', l: 'Unschärfe', t: 'range', v: 8, min: 0, max: 40, unit: 'px' },
    { k: 'bg', l: 'Hintergrund', t: 'color', v: '#fbf9f4' }, { k: 'demo', l: 'Beispieltext', v: 'Yomi' },
  ], (o) => {
    const d = +o.d, c = o.color
    const sh = { soft: `0 ${d / 2}px ${o.blur}px ${hexA(c, 0.45)}`, hard: `${d}px ${d}px 0 ${c}`, '3d': Array.from({ length: d }, (_, i) => `${i + 1}px ${i + 1}px 0 ${shade(c, -i * 2)}`).join(', '), neon: `0 0 ${o.blur / 4}px #fff, 0 0 ${o.blur / 2}px ${c}, 0 0 ${o.blur}px ${c}, 0 0 ${o.blur * 2}px ${c}`, outline: `-1px -1px 0 ${c}, 1px -1px 0 ${c}, -1px 1px 0 ${c}, 1px 1px 0 ${c}`, retro: `${d}px ${d}px 0 ${c}, ${d * 2}px ${d * 2}px 0 ${shade(c, 25)}`, brutal: `${d}px ${d}px 0 #111` }[o.style]
    return { css: `color: ${o.text};\ntext-shadow: ${sh};`, stage: { background: o.bg }, preview: <div style={{ font: '800 72px/1 var(--sans)', color: o.text, textShadow: sh, letterSpacing: '-0.02em' }}>{o.demo || 'Yomi'}</div> }
  }),
  CSS('glassmorphism-generator', 'Glassmorphism', 'Milchglas-Karten mit Hintergrund-Unschärfe.', [
    { k: 'blur', l: 'Unschärfe', t: 'range', v: 14, min: 0, max: 40, unit: 'px' }, { k: 'tint', l: 'Tönung', t: 'color', v: '#ffffff' },
    { k: 'a', l: 'Transparenz', t: 'range', v: 0.18, min: 0, max: 0.8, step: 0.01 }, { k: 'sat', l: 'Sättigung', t: 'range', v: 160, min: 100, max: 220, unit: '%' },
    { k: 'border', l: 'Rand-Deckkraft', t: 'range', v: 0.35, min: 0, max: 1, step: 0.01 }, { k: 'r', l: 'Radius', t: 'range', v: 20, min: 0, max: 48, unit: 'px' },
  ], (o) => {
    const css = `background: ${hexA(o.tint, o.a)};\nbackdrop-filter: blur(${o.blur}px) saturate(${o.sat}%);\n-webkit-backdrop-filter: blur(${o.blur}px) saturate(${o.sat}%);\nborder: 1px solid ${hexA(o.tint, o.border)};\nborder-radius: ${o.r}px;\nbox-shadow: 0 8px 32px rgba(0, 0, 0, 0.18);`
    return { css, stage: { background: 'radial-gradient(circle at 25% 30%, #f2a46e 0 18%, transparent 19%), radial-gradient(circle at 75% 70%, #b93d0b 0 22%, transparent 23%), linear-gradient(135deg, #3a160a, #7a2306)' }, preview: <div style={{ width: 260, height: 160, padding: 20, color: '#fff', font: '600 16px var(--sans)', background: hexA(o.tint, o.a), backdropFilter: `blur(${o.blur}px) saturate(${o.sat}%)`, WebkitBackdropFilter: `blur(${o.blur}px) saturate(${o.sat}%)`, border: `1px solid ${hexA(o.tint, o.border)}`, borderRadius: o.r, boxShadow: '0 8px 32px rgba(0,0,0,.18)' }}>Milchglas-Karte<div style={{ font: '400 13px var(--sans)', opacity: 0.85, marginTop: 6 }}>Der Hintergrund scheint verschwommen durch.</div></div> }
  }),
  CSS('neumorphism-generator', 'Neumorphism', 'Soft-UI-Flächen: flach, konkav, konvex, gedrückt.', [
    { k: 'bg', l: 'Farbe', t: 'color', v: '#e6e1d8' }, { k: 'shape', l: 'Form', t: 'select', v: 'flat', o: [['flat', 'Flach'], ['concave', 'Konkav'], ['convex', 'Konvex'], ['pressed', 'Gedrückt']] },
    { k: 'dist', l: 'Abstand', t: 'range', v: 12, min: 2, max: 40, unit: 'px' }, { k: 'blur', l: 'Unschärfe', t: 'range', v: 24, min: 0, max: 80, unit: 'px' },
    { k: 'int', l: 'Intensität', t: 'range', v: 9, min: 2, max: 25 }, { k: 'r', l: 'Radius', t: 'range', v: 28, min: 0, max: 100, unit: 'px' },
  ], (o) => { const { bg, sh } = neu(o); return { css: `border-radius: ${o.r}px;\nbackground: ${bg};\nbox-shadow: ${sh};`, stage: { background: o.bg }, style: { width: 190, height: 190, borderRadius: o.r, background: bg, boxShadow: sh } } }),
  CSS('neo-brutalism-generator', 'Neo-Brutalismus', 'Dicke Ränder, harte Schatten und spürbare Zustände.', [
    { k: 'bg', l: 'Fläche', t: 'color', v: '#ffd84d' }, { k: 'border', l: 'Randbreite', t: 'range', v: 3, min: 1, max: 8, unit: 'px' },
    { k: 'off', l: 'Schattenversatz', t: 'range', v: 6, min: 0, max: 16, unit: 'px' }, { k: 'r', l: 'Radius', t: 'range', v: 8, min: 0, max: 30, unit: 'px' },
    { k: 'ink', l: 'Linienfarbe', t: 'color', v: '#111111' },
  ], (o) => {
    const css = `.card {\n  background: ${o.bg};\n  border: ${o.border}px solid ${o.ink};\n  border-radius: ${o.r}px;\n  box-shadow: ${o.off}px ${o.off}px 0 ${o.ink};\n  transition: transform .1s, box-shadow .1s;\n}\n.card:hover {\n  transform: translate(-2px, -2px);\n  box-shadow: ${+o.off + 2}px ${+o.off + 2}px 0 ${o.ink};\n}\n.card:active {\n  transform: translate(${o.off}px, ${o.off}px);\n  box-shadow: 0 0 0 ${o.ink};\n}`
    return { css, stage: { background: '#f4efe4' }, preview: <><style>{`.nb-demo{${css.split('\n').slice(1, 7).join('')}} .nb-demo:hover{transform:translate(-2px,-2px);box-shadow:${+o.off + 2}px ${+o.off + 2}px 0 ${o.ink}} .nb-demo:active{transform:translate(${o.off}px,${o.off}px);box-shadow:0 0 0 ${o.ink}}`}</style><button className="nb-demo" style={{ padding: '22px 30px', font: '800 20px var(--sans)', color: o.ink, cursor: 'pointer' }}>Klick mich</button></> }
  }),
  CSS('css-button-generator', 'Button-Generator', 'Solide, Outline-, Soft- und Neo-Brutal-Buttons mit Hover-Zuständen.', [
    { k: 'variant', l: 'Stil', t: 'select', v: 'solid', o: [['solid', 'Solide'], ['outline', 'Outline'], ['soft', 'Soft'], ['pill', 'Pille mit Glanz'], ['brutal', 'Neo-Brutal']] },
    { k: 'bg', l: 'Farbe', t: 'color', v: '#b93d0b' }, { k: 'fg', l: 'Textfarbe', t: 'color', v: '#ffffff' },
    { k: 'size', l: 'Schriftgröße', t: 'range', v: 16, min: 12, max: 28, unit: 'px' }, { k: 'radius', l: 'Radius', t: 'range', v: 10, min: 0, max: 40, unit: 'px' },
    { k: 'weight', l: 'Stärke', t: 'select', v: '600', o: ['400', '500', '600', '700', '800'] }, { k: 'label', l: 'Beschriftung', v: 'Jetzt starten' },
  ], (o) => { const css = btnCss(o); return { css, preview: <><style>{css.replace(/\.btn/g, '.btn-demo')}</style><button className="btn-demo">{o.label}</button></> } }),
  CSS('css-blob-generator', 'Blob-Generator', 'Organische Formen nur mit border-radius.', [
    { k: 'seed', l: 'Variante', t: 'range', v: 7, min: 1, max: 200 }, { k: 'ir', l: 'Unregelmäßigkeit', t: 'range', v: 50, min: 0, max: 80 },
    { k: 'c1', l: 'Farbe 1', t: 'color', v: '#f2a46e' }, { k: 'c2', l: 'Farbe 2', t: 'color', v: '#b93d0b' }, { k: 'anim', l: 'Animiert (morphen)', t: 'check' },
  ], (o) => {
    const r = blobRadius(+o.seed, +o.ir), r2 = blobRadius(+o.seed + 13, +o.ir)
    const css = `.blob {\n  width: 260px;\n  aspect-ratio: 1;\n  background: linear-gradient(135deg, ${o.c1}, ${o.c2});\n  border-radius: ${r};${o.anim ? '\n  animation: blob 8s ease-in-out infinite alternate;' : ''}\n}${o.anim ? `\n@keyframes blob {\n  to { border-radius: ${r2}; }\n}` : ''}`
    return { css, preview: <><style>{`@keyframes yomi-blob{to{border-radius:${r2}}}`}</style><div style={{ width: 240, aspectRatio: 1, background: `linear-gradient(135deg, ${o.c1}, ${o.c2})`, borderRadius: r, transition: 'border-radius .4s', animation: o.anim ? 'yomi-blob 8s ease-in-out infinite alternate' : 'none' }} /></> }
  }),
  CSS('css-noise-generator', 'Rausch-Textur', 'Körnige Textur als winziges Inline-SVG.', [
    { k: 'freq', l: 'Körnung', t: 'range', v: 0.8, min: 0.2, max: 2, step: 0.05 }, { k: 'oct', l: 'Detailstufen', t: 'range', v: 3, min: 1, max: 6 },
    { k: 'op', l: 'Deckkraft', t: 'range', v: 0.35, min: 0.02, max: 1, step: 0.01 }, { k: 'bg', l: 'Grundfarbe', t: 'color', v: '#b93d0b' }, { k: 'mono', l: 'Graustufen', t: 'check', v: true },
  ], (o) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${o.freq}' numOctaves='${o.oct}' stitchTiles='stitch'/>${o.mono ? "<feColorMatrix type='saturate' values='0'/>" : ''}</filter><rect width='100%' height='100%' filter='url(#n)' opacity='${o.op}'/></svg>`
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`
    return { css: `background-color: ${o.bg};\nbackground-image: ${url};`, style: { width: 280, height: 190, borderRadius: 14, backgroundColor: o.bg, backgroundImage: url } }
  }),
  C('responsive-font-calculator', 'Responsive Schriftgröße', 'Schriftgröße, die mit dem Viewport wächst – als clamp().', [
    { k: 'min', l: 'Minimale Größe', t: 'number', v: 18, unit: 'px' }, { k: 'max', l: 'Maximale Größe', t: 'number', v: 40, unit: 'px' },
    { k: 'vmin', l: 'Ab Viewport-Breite', t: 'number', v: 375, unit: 'px' }, { k: 'vmax', l: 'Bis Viewport-Breite', t: 'number', v: 1280, unit: 'px' }, { k: 'root', l: 'Root-Größe', t: 'number', v: 16, unit: 'px' },
  ], (o) => {
    const slope = (o.max - o.min) / (o.vmax - o.vmin), inter = o.min - slope * o.vmin
    if (!isFinite(slope)) throw new Error('Die Viewport-Breiten müssen sich unterscheiden.')
    const v = `clamp(${r1(o.min / o.root)}rem, ${r1(inter / o.root)}rem + ${r1(slope * 100)}vw, ${r1(o.max / o.root)}rem)`
    const at = (w) => Math.min(o.max, Math.max(o.min, inter + slope * w))
    return { kv: [['clamp()', v, 1], ['Bei 375px', r1(at(375)) + 'px'], ['Bei 768px', r1(at(768)) + 'px'], ['Bei 1280px', r1(at(1280)) + 'px'], ['Bei 1920px', r1(at(1920)) + 'px']], text: `font-size: ${v};`, node: <div className="box" style={{ fontSize: v, fontWeight: 650, lineHeight: 1.15 }}>So groß wirkt es in diesem Fenster.</div> }
  }),
  C('aspect-ratio', 'Seitenverhältnis', 'Verhältnis berechnen und Maße proportional skalieren.', [
    { k: 'w', l: 'Breite', t: 'number', v: 1920 }, { k: 'h', l: 'Höhe', t: 'number', v: 1080 },
    { k: 'nw', l: 'Neue Breite', t: 'number', v: 1280, hint: 'Leer lassen, um aus der Höhe zu rechnen' }, { k: 'nh', l: 'Neue Höhe', t: 'number', v: '' },
  ], (o) => {
    const g = (a, b) => (b ? g(b, a % b) : a)
    const w = Math.round(+o.w), h = Math.round(+o.h); if (!w || !h) throw new Error('Breite und Höhe angeben.')
    const d = g(w, h)
    const nw = +o.nw ? +o.nw : +o.nh ? (+o.nh * w) / h : NaN, nh = +o.nw ? (+o.nw * h) / w : +o.nh || NaN
    const known = { '16:9': 'HD-Video', '4:3': 'klassisch', '1:1': 'Quadrat', '3:2': 'Kleinbild-Foto', '21:9': 'Ultrawide', '9:16': 'Hochformat (Story)', '4:5': 'Instagram hoch', '1.91:1': 'Link-Vorschau' }
    const ratio = `${w / d}:${h / d}`
    return [['Verhältnis', ratio + (known[ratio] ? ` (${known[ratio]})` : ''), 1], ['Dezimal', r1(w / h)], ['Neue Größe', isFinite(nw) ? `${Math.round(nw)} × ${Math.round(nh)}` : '–'], ['CSS', `aspect-ratio: ${w / d} / ${h / d};`], ['Padding-Hack', `padding-top: ${r1((h / w) * 100)}%;`]]
  }),
  C('dpi-calculator', 'DPI & Druckgröße', 'Pixel, Zentimeter und DPI für den Druck.', [
    { k: 'mode', l: 'Gesucht', t: 'radio', v: 'size', o: [['size', 'Druckgröße'], ['px', 'Nötige Pixel'], ['dpi', 'Effektive DPI']] },
    { k: 'w', l: 'Breite (px)', t: 'number', v: 4000, if: (o) => o.mode !== 'px' }, { k: 'h', l: 'Höhe (px)', t: 'number', v: 3000, if: (o) => o.mode !== 'px' },
    { k: 'cw', l: 'Breite (cm)', t: 'number', v: 30, step: 0.1, if: (o) => o.mode !== 'size' }, { k: 'ch', l: 'Höhe (cm)', t: 'number', v: 20, step: 0.1, if: (o) => o.mode !== 'size' },
    { k: 'dpi', l: 'DPI', t: 'number', v: 300, if: (o) => o.mode !== 'dpi' },
  ], (o) => {
    const IN = 2.54
    if (o.mode === 'size') return [['Druckgröße', `${r1((o.w / o.dpi) * IN).toLocaleString('de-DE')} × ${r1((o.h / o.dpi) * IN).toLocaleString('de-DE')} cm`, 1], ['In Zoll', `${r1(o.w / o.dpi)} × ${r1(o.h / o.dpi)} in`], ['Megapixel', r1((o.w * o.h) / 1e6)], ['Bei 150 DPI', `${r1((o.w / 150) * IN)} × ${r1((o.h / 150) * IN)} cm`]]
    if (o.mode === 'px') return [['Nötige Pixel', `${Math.ceil((o.cw / IN) * o.dpi)} × ${Math.ceil((o.ch / IN) * o.dpi)} px`, 1], ['Megapixel', r1(((o.cw / IN) * o.dpi * (o.ch / IN) * o.dpi) / 1e6)]]
    const d = Math.min(o.w / (o.cw / IN), o.h / (o.ch / IN))
    return [['Effektive DPI', Math.round(d), 1], ['Bewertung', d >= 300 ? 'Sehr gut (Fotodruck)' : d >= 200 ? 'Gut' : d >= 150 ? 'Ausreichend (Poster)' : 'Zu gering – sichtbar pixelig']]
  }),
]
