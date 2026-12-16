import { useEffect, useRef } from 'react'

// Lesebändchen als Faden: oben im Falz befestigt, frei zu ziehen.
// Kleine Verlet-Simulation, gezeichnet direkt in die SVG-Pfade.
const N = 30
const SEG = 24
const KEY = 'yomi:himo'

function rest(w, h) {
  const x0 = w / 2 + 4
  return Array.from({ length: N }, (_, i) => {
    const y = -6 + i * SEG * 0.985
    const x = x0 + Math.sin((y / h) * Math.PI * 1.1) * 14 + (y > h ? (y - h) * 0.1 : 0)
    return { x, y, px: x, py: y }
  })
}

function smooth(pts) {
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

export default function Himo({ width, height }: any) {
  const pts = useRef<any>(null)
  const refs = { s: useRef<any>(null), f: useRef<any>(null), h: useRef<any>(null), hit: useRef<any>(null), tail: useRef<any>(null) }
  const drag = useRef<any>(null)
  const raf = useRef(0)

  const draw = () => {
    const p = pts.current
    const d = smooth(p)
    refs.s.current.setAttribute('d', d)
    refs.f.current.setAttribute('d', d)
    refs.h.current.setAttribute('d', smooth(p.map((q) => ({ x: q.x - 1, y: q.y }))))
    refs.hit.current.setAttribute('d', d)
    const a = p[N - 1], b = p[N - 2]
    const ang = Math.atan2(a.y - b.y, a.x - b.x) * 180 / Math.PI - 90
    refs.tail.current.setAttribute('transform', `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${ang.toFixed(1)})`)
  }

  const step = () => {
    const p = pts.current
    let moving = 0
    for (let i = 1; i < N; i++) {
      const q = p[i]
      const vx = (q.x - q.px) * 0.82, vy = (q.y - q.py) * 0.82
      q.px = q.x; q.py = q.y
      q.x += vx; q.y += vy
      moving += Math.abs(vx) + Math.abs(vy)
    }
    const dr = drag.current
    for (let k = 0; k < 14; k++) {
      p[0].x = width / 2 + 4; p[0].y = -6
      if (dr) { p[dr.i].x = dr.x; p[dr.i].y = dr.y }
      for (let i = 0; i < N - 1; i++) {
        const a = p[i], b = p[i + 1]
        const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.001
        const diff = (dist - SEG) / dist
        const wa = i === 0 || (dr && dr.i === i) ? 0 : 0.5
        const wb = dr && dr.i === i + 1 ? 0 : 1 - wa
        const sum = wa + wb || 1
        a.x += dx * diff * (wa / sum); a.y += dy * diff * (wa / sum)
        b.x -= dx * diff * (wb / sum); b.y -= dy * diff * (wb / sum)
      }
    }
    draw()
    if (dr || moving > 0.05) raf.current = requestAnimationFrame(step)
    else {
      raf.current = 0
      try { localStorage.setItem(KEY, JSON.stringify({ w: width, p: p.map((q) => [Math.round(q.x), Math.round(q.y)]) })) } catch { /* voll */ }
    }
  }
  const kick = () => { if (!raf.current) raf.current = requestAnimationFrame(step) }

  useEffect(() => {
    let saved = null
    try { saved = JSON.parse(localStorage.getItem(KEY)) } catch { /* leer */ }
    pts.current = saved && saved.w === width && saved.p?.length === N
      ? saved.p.map(([x, y]) => ({ x, y, px: x, py: y }))
      : rest(width, height)
    draw()
    return () => cancelAnimationFrame(raf.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height])

  const local = (e) => {
    const r = refs.hit.current.ownerSVGElement.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const down = (e) => {
    e.preventDefault(); e.stopPropagation()
    const m = local(e)
    let best = 1, bd = Infinity
    pts.current.forEach((q, i) => { const d = Math.hypot(q.x - m.x, q.y - m.y); if (i && d < bd) { bd = d; best = i } })
    drag.current = { i: best, ...m }
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.ownerSVGElement.classList.add('grab')
    kick()
  }
  const move = (e) => { if (drag.current) Object.assign(drag.current, local(e)) }
  const up = (e) => {
    if (!drag.current) return
    drag.current = null
    e.currentTarget.ownerSVGElement.classList.remove('grab')
    kick()
  }
  const reset = () => {
    const r = rest(width, height)
    pts.current.forEach((q, i) => { q.x = r[i].x; q.y = r[i].y })
    kick()
  }

  return (
    <svg className="himo" width={width} height={height + 140} aria-hidden="true">
      <g className="himo-g">
        <path ref={refs.s} className="s" />
        <path ref={refs.f} className="f" />
        <path ref={refs.h} className="h" />
        <path ref={refs.tail} className="tail" d="M-3.6 -6 L3.6 -6 L3.4 9 L0 4.5 L-3.4 9 Z" />
      </g>
      <path ref={refs.hit} className="hit" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={reset}>
        <title>Lesebändchen: ziehen zum Bewegen, Doppelklick legt es zurück</title>
      </path>
    </svg>
  )
}
