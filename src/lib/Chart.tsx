import { useRef, useState } from 'react'
import { SERIES, SERIES_DARK } from './stats.ts'
import { download, canvasBlob } from './ui.tsx'

const fmt = (n) => (Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio.' : Math.abs(n) >= 1e4 ? (n / 1e3).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Tsd.' : n.toLocaleString('de-DE', { maximumFractionDigits: 2 }))
function ticks(min, max, n = 5) {
  if (min === max) { min -= 1; max += 1 }
  const step0 = (max - min) / n, mag = 10 ** Math.floor(Math.log10(step0)), r = step0 / mag
  const step = (r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1) * mag
  const out = []
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(+v.toFixed(10))
  return out
}
const clip = (s, n = 14) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s))

/* kind: bar | line | hist | scatter | pie
   points: bar/line/pie → [{label, value}], scatter → [{x, y, label}], hist → [{from, to, n}] */
export function Chart({ kind, points, xLabel, yLabel, title }: any) {
  const ref = useRef<any>(null)
  const [tip, setTip] = useState<any>(null)
  const W = 760, H = 380, M = { l: 64, r: 18, t: 16, b: kind === 'pie' ? 16 : 64 }
  const iw = W - M.l - M.r, ih = H - M.t - M.b
  const dark = document.documentElement.dataset.theme === 'dark'
  const pal = dark ? SERIES_DARK : SERIES
  const acc = 'var(--acc)'
  const show = (e, text) => { const b = ref.current.getBoundingClientRect(); setTip({ x: e.clientX - b.left, y: e.clientY - b.top, text }) }
  const hide = () => setTip(null)
  let body = null, legend = null
  if (!points?.length) body = <text x={W / 2} y={H / 2} textAnchor="middle" fill="var(--mute)" fontSize="14">Keine darstellbaren Daten</text>
  else if (kind === 'pie') {
    let pts = [...points].filter((p) => p.value > 0).sort((a, b) => b.value - a.value)
    if (pts.length > 8) { const rest = pts.slice(7).reduce((a, p) => a + p.value, 0); pts = [...pts.slice(0, 7), { label: 'Andere', value: rest, other: true }] }
    const total = pts.reduce((a, p) => a + p.value, 0)
    const cx = 200, cy = H / 2, R = 160, r = 92
    let a0 = -Math.PI / 2
    body = pts.map((p, i) => {
      const a1 = a0 + (p.value / total) * Math.PI * 2
      const large = a1 - a0 > Math.PI ? 1 : 0
      const P = (ang, rad) => [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]
      const [x0, y0] = P(a0, R), [x1, y1] = P(a1, R), [x2, y2] = P(a1, r), [x3, y3] = P(a0, r)
      const d = pts.length === 1 ? `M${cx - R},${cy}a${R},${R} 0 1,0 ${2 * R},0a${R},${R} 0 1,0 ${-2 * R},0M${cx - r},${cy}a${r},${r} 0 1,1 ${2 * r},0a${r},${r} 0 1,1 ${-2 * r},0` : `M${x0},${y0}A${R},${R} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${r},${r} 0 ${large} 0 ${x3},${y3}Z`
      a0 = a1
      const txt = `${p.label}: ${fmt(p.value)} (${((p.value / total) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %)`
      return <path key={i} d={d} fill={p.other ? 'var(--line2)' : pal[i]} stroke="var(--panel)" strokeWidth="2" className="mark" onMouseMove={(e) => show(e, txt)} onMouseLeave={hide} />
    })
    legend = (
      <g transform={`translate(${410}, ${cy - pts.length * 13})`}>
        {pts.map((p, i) => (
          <g key={i} transform={`translate(0, ${i * 26})`}>
            <rect width="12" height="12" rx="3" y="-10" fill={p.other ? 'var(--line2)' : pal[i]} />
            <text x="20" fontSize="13" fill="var(--ink)">{clip(p.label, 26)}</text>
            <text x="330" textAnchor="end" fontSize="13" fill="var(--mute)">{((p.value / total) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %</text>
          </g>
        ))}
      </g>
    )
  } else {
    const isScatter = kind === 'scatter'
    const ys = kind === 'hist' ? points.map((p) => p.n) : isScatter ? points.map((p) => p.y) : points.map((p) => p.value)
    const ymin = kind === 'bar' || kind === 'hist' ? Math.min(0, ...ys) : Math.min(...ys), ymax = Math.max(kind === 'bar' || kind === 'hist' ? 0 : -Infinity, ...ys)
    const yt = ticks(ymin, ymax)
    const y0 = yt[0], y1 = yt[yt.length - 1]
    const Y = (v) => M.t + ih - ((v - y0) / (y1 - y0 || 1)) * ih
    const grid = yt.map((t) => <g key={t}><line x1={M.l} x2={W - M.r} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeWidth={t === 0 ? 1.2 : 1} /><text x={M.l - 8} y={Y(t) + 4} textAnchor="end" fontSize="11.5" fill="var(--mute)">{fmt(t)}</text></g>)
    let marks, xaxis
    if (kind === 'bar' || kind === 'hist') {
      const n = points.length, slot = iw / n, gap = kind === 'hist' ? 2 : Math.max(2, slot * 0.22), bw = Math.max(1, slot - gap)
      marks = points.map((p, i) => {
        const v = kind === 'hist' ? p.n : p.value, x = M.l + i * slot + gap / 2, top = Y(Math.max(0, v)), base = Y(Math.min(0, v)), h = Math.max(0, base - top), rr = Math.min(4, bw / 2, h)
        const d = v >= 0 ? `M${x},${base}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + bw - rr}Q${x + bw},${top} ${x + bw},${top + rr}V${base}Z` : `M${x},${top}V${base - rr}Q${x},${base} ${x + rr},${base}H${x + bw - rr}Q${x + bw},${base} ${x + bw},${base - rr}V${top}Z`
        const txt = kind === 'hist' ? `${fmt(p.from)} – ${fmt(p.to)}: ${p.n}` : `${p.label}: ${fmt(v)}`
        return <g key={i}><rect x={M.l + i * slot} y={M.t} width={slot} height={ih} fill="transparent" onMouseMove={(e) => show(e, txt)} onMouseLeave={hide} /><path d={d} fill={acc} className="mark" pointerEvents="none" /></g>
      })
      const every = Math.ceil(n / 14)
      xaxis = kind === 'hist'
        ? ticks(points[0].from, points[n - 1].to, 6).filter((t) => t >= points[0].from && t <= points[n - 1].to).map((t) => { const x = M.l + ((t - points[0].from) / (points[n - 1].to - points[0].from || 1)) * iw; return <text key={t} x={x} y={H - M.b + 18} textAnchor="middle" fontSize="11.5" fill="var(--mute)">{fmt(t)}</text> })
        : points.map((p, i) => (i % every ? null : <text key={i} transform={`translate(${M.l + i * slot + slot / 2}, ${H - M.b + 14}) rotate(${n > 8 ? -35 : 0})`} textAnchor={n > 8 ? 'end' : 'middle'} fontSize="11.5" fill="var(--mute)">{clip(p.label)}</text>))
    } else if (kind === 'line') {
      const n = points.length, X = (i) => M.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw)
      const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(i)},${Y(p.value)}`).join('')
      const every = Math.ceil(n / 10)
      marks = (
        <>
          <path d={`${d}L${X(n - 1)},${Y(Math.max(y0, 0))}L${X(0)},${Y(Math.max(y0, 0))}Z`} fill={acc} opacity="0.08" />
          <path d={d} fill="none" stroke={acc} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {n <= 60 && points.map((p, i) => <circle key={i} cx={X(i)} cy={Y(p.value)} r="4" fill={acc} stroke="var(--panel)" strokeWidth="2" pointerEvents="none" />)}
          <rect x={M.l} y={M.t} width={iw} height={ih} fill="transparent" onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - b.left) / b.width) * (n - 1)); const p = points[Math.max(0, Math.min(n - 1, i))]; show(e, `${p.label}: ${fmt(p.value)}`) }} onMouseLeave={hide} />
        </>
      )
      xaxis = points.map((p, i) => (i % every ? null : <text key={i} x={X(i)} y={H - M.b + 18} textAnchor="middle" fontSize="11.5" fill="var(--mute)">{clip(p.label, 12)}</text>))
    } else {
      const xs = points.map((p) => p.x), xt = ticks(Math.min(...xs), Math.max(...xs))
      const X = (v) => M.l + ((v - xt[0]) / (xt[xt.length - 1] - xt[0] || 1)) * iw
      marks = points.slice(0, 5000).map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r="4.5" fill={acc} fillOpacity="0.7" stroke="var(--panel)" strokeWidth="1.5" className="mark" onMouseMove={(e) => show(e, `${p.label ? p.label + ': ' : ''}${fmt(p.x)} / ${fmt(p.y)}`)} onMouseLeave={hide} />)
      xaxis = xt.map((t) => <text key={t} x={X(t)} y={H - M.b + 18} textAnchor="middle" fontSize="11.5" fill="var(--mute)">{fmt(t)}</text>)
    }
    body = <>{grid}{marks}{xaxis}{xLabel && <text x={M.l + iw / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--mute)">{xLabel}</text>}{yLabel && <text transform={`translate(14, ${M.t + ih / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" fill="var(--mute)">{yLabel}</text>}</>
  }
  const exportSvg = () => {
    const svg = ref.current.querySelector('svg').cloneNode(true)
    const cs = getComputedStyle(document.documentElement)
    let s = new XMLSerializer().serializeToString(svg)
    for (const v of ['--acc', '--mute', '--line', '--line2', '--ink', '--panel']) s = s.replaceAll(`var(${v})`, cs.getPropertyValue(v).trim())
    return s.replace('<svg', `<svg style="background:${cs.getPropertyValue('--panel').trim()};font-family:system-ui,sans-serif"`)
  }
  const png = async () => {
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(exportSvg()); await img.decode()
    const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; c.getContext('2d').drawImage(img, 0, 0, W * 2, H * 2)
    download(await canvasBlob(c), (title || 'diagramm') + '.png')
  }
  return (
    <div>
      <div ref={ref} className="chart" style={{ position: 'relative', maxWidth: 900 }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title || 'Diagramm'} style={{ display: 'block', fontFamily: 'var(--sans)' }}>{body}{legend}</svg>
        {tip && <div className="chart-tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      </div>
      <div className="row" style={{ marginTop: 8 }}><button className="btn sm" onClick={png}>Als PNG</button><button className="btn sm" onClick={() => download(exportSvg(), (title || 'diagramm') + '.svg', 'image/svg+xml')}>Als SVG</button></div>
    </div>
  )
}
