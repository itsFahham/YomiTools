// Gemeinsame Bausteine für Seitenansichten: Größen, lazy gerenderte Seiten, Textsuche.
import { useEffect, useRef, useState } from 'react'
import { renderPage, pdfjs } from '../lib/pdf.ts'

/* Seitengrößen (in pt, wie angezeigt inkl. /Rotate) */
export function useSizes(js) {
  const [s, setS] = useState<any>(null)
  useEffect(() => {
    if (!js) return
    let dead = false
    ;(async () => { const out = []; for (let i = 1; i <= js.numPages; i++) { const p = await js.getPage(i); const v = p.getViewport({ scale: 1 }); out.push({ w: v.width, h: v.height, rot: p.rotate }) } if (!dead) setS(out) })()
    return () => { dead = true }
  }, [js])
  return s
}
export const rotSize = (s, rot = 0) => (rot % 180 ? { w: s.h, h: s.w } : { w: s.w, h: s.h })

/* Seite, die erst gerendert wird, wenn sie sichtbar ist. */
export function PageCanvas({ js, i, w, h, scale, rot = 0, children, className, style, onRef, eager }: any) {
  const box = useRef<any>(null), cv = useRef<any>(null)
  const [vis, setVis] = useState(!!eager)
  useEffect(() => {
    if (eager) return
    const io = new IntersectionObserver(([e]) => setVis(e.isIntersecting), { rootMargin: '600px' })
    io.observe(box.current)
    return () => io.disconnect()
  }, [eager])
  useEffect(() => {
    if (!vis || !js) return
    let dead = false
    const q = Math.min(2, window.devicePixelRatio || 1)
    renderPage(js, i, scale * q, { rotation: rot }).then((c) => {
      if (dead || !cv.current) return
      const t = cv.current; t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0)
    }).catch(() => {})
    return () => { dead = true }
  }, [vis, js, i, scale, rot])
  return (
    <div ref={(el) => { box.current = el; onRef?.(el) }} className={'pcanvas ' + (className || '')} style={{ width: w * scale, height: h * scale, ...style }}>
      <canvas ref={cv} style={{ width: '100%', height: '100%' }} />
      {children}
    </div>
  )
}

/* Textpositionen einer Seite (Anzeige-Koordinaten bei scale 1). */
const textCache = new WeakMap()
export async function pageText(js, i) {
  let m = textCache.get(js); if (!m) { m = new Map(); textCache.set(js, m) }
  if (!m.has(i)) m.set(i, (async () => {
    const lib = await pdfjs()
    const page = await js.getPage(i + 1), vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    return tc.items.filter((it) => it.str).map((it) => {
      const fam = tc.styles?.[it.fontName]?.fontFamily || 'sans-serif'
      const t = lib.Util.transform(vp.transform, it.transform)
      const fh = Math.hypot(t[2], t[3]) || 10
      const w = it.width * (vp.scale || 1)
      const vertical = Math.abs(t[1]) > Math.abs(t[0])
      return { s: it.str, x: t[4], y: t[5] - fh * 0.85, w: vertical ? fh : w, h: vertical ? w : fh * 1.1, vertical, fam }
    })
  })())
  return m.get(i)
}
/* Anteil der Breite bis Zeichen k – über Canvas-Messung statt Zeichenzahl */
const mc = document.createElement('canvas').getContext('2d')
function frac(it, k) {
  if (k <= 0) return 0
  if (k >= it.s.length) return 1
  mc.font = `100px ${it.fam}`
  const all = mc.measureText(it.s).width
  return all > 0 ? mc.measureText(it.s.slice(0, k)).width / all : k / it.s.length
}
/* Treffer suchen → Rechtecke [{page, x, y, w, h, s}] */
export async function findText(js, query, { regex, cs }: Record<string, any> = {}) {
  if (!query) return []
  let re
  try { re = new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs ? 'g' : 'gi') } catch { throw new Error('Ungültiger regulärer Ausdruck.') }
  const out = []
  for (let i = 0; i < js.numPages; i++) {
    const items = await pageText(js, i)
    for (const it of items) {
      re.lastIndex = 0
      let m
      while ((m = re.exec(it.s))) {
        if (!m[0]) { re.lastIndex++; continue }
        const a = frac(it, m.index), b = frac(it, m.index + m[0].length)
        if (it.vertical) out.push({ page: i, x: it.x, y: it.y + it.h * a, w: it.w, h: it.h * (b - a), s: m[0] })
        else out.push({ page: i, x: it.x + it.w * a, y: it.y, w: it.w * (b - a), h: it.h, s: m[0] })
      }
    }
  }
  return out
}
