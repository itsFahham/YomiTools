import { useEffect, useMemo, useRef, useState } from 'react'
import { Drop, Form, useForm, download, canvasBlob, loadImage, toast } from '../lib/ui.tsx'

/* Größen-Vorlagen. safe: [x, y, w, h] als Anteil; avatar: [cx, cy, r] als Anteil der Höhe/Breite */
export const SIZES = {
  og: { l: 'Open Graph (1200×630)', w: 1200, h: 630 },
  'ig-post': { l: 'Instagram Post (1080×1080)', w: 1080, h: 1080 },
  'ig-portrait': { l: 'Instagram Hochformat (1080×1350)', w: 1080, h: 1350 },
  'ig-story': { l: 'Instagram Story / Reel (1080×1920)', w: 1080, h: 1920, safe: [0, 250 / 1920, 1, 1420 / 1920] },
  'x-post': { l: 'X Post (1600×900)', w: 1600, h: 900 },
  'x-header': { l: 'X Header (1500×500)', w: 1500, h: 500, avatar: [0.13, 1.0, 0.27] },
  'li-post': { l: 'LinkedIn Post (1200×627)', w: 1200, h: 627 },
  'li-banner': { l: 'LinkedIn Banner (1584×396)', w: 1584, h: 396, avatar: [0.15, 0.95, 0.42] },
  'yt-thumb': { l: 'YouTube Thumbnail (1280×720)', w: 1280, h: 720, badge: true },
  'yt-banner': { l: 'YouTube Banner (2560×1440)', w: 2560, h: 1440, safe: [(2560 - 1546) / 2 / 2560, (1440 - 423) / 2 / 1440, 1546 / 2560, 423 / 1440] },
  'fb-cover': { l: 'Facebook Titelbild (820×312)', w: 820, h: 312 },
  pinterest: { l: 'Pinterest Pin (1000×1500)', w: 1000, h: 1500 },
  tiktok: { l: 'TikTok (1080×1920)', w: 1080, h: 1920, safe: [60 / 1080, 160 / 1920, 840 / 1080, 1340 / 1920] },
  custom: { l: 'Eigene Größe' },
}
const FONTS = [['sans', 'Hanken Grotesk (Sans)'], ['serif', 'Serif'], ['system', 'Systemschrift'], ['mono', 'Monospace']]
const FAM = { sans: '"Hanken Grotesk Variable", system-ui, sans-serif', serif: 'Charter, Georgia, "Times New Roman", serif', system: 'system-ui, -apple-system, "Segoe UI", sans-serif', mono: 'ui-monospace, Menlo, Consolas, monospace' }

export function wrap(ctx, text, maxW) {
  const out = []
  for (const para of String(text).split('\n')) {
    let line = ''
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + w : w
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w } else line = t
    }
    out.push(line)
  }
  return out
}

export function drawCover(ctx, img, x, y, w, h, { fit = 'cover', zoom = 1, ox = 0, oy = 0 }: Record<string, any> = {}) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height
  const s = (fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih)) * zoom
  const dw = iw * s, dh = ih * s
  ctx.drawImage(img, x + (w - dw) / 2 + (ox / 100) * Math.abs(dw - w) / 2, y + (h - dh) / 2 + (oy / 100) * Math.abs(dh - h) / 2, dw, dh)
}

function spec(def) {
  const resize = def.mode === 'resize'
  return [
    !def.lock && { k: 'size', l: 'Format', t: 'select', v: def.preset || 'og', o: Object.entries(SIZES).map(([k, s]) => [k, s.l]), w: true },
    { k: 'cw', l: 'Breite', t: 'number', v: 1200, unit: 'px', if: (v) => v.size === 'custom' },
    { k: 'ch', l: 'Höhe', t: 'number', v: 630, unit: 'px', if: (v) => v.size === 'custom' },
    !resize && { k: 'bg', l: 'Hintergrund', t: 'select', v: 'grad', o: [['solid', 'Farbe'], ['grad', 'Verlauf'], ['photo', 'Foto']] },
    resize && { k: 'fill', l: 'Rand füllen mit', t: 'select', v: 'blur', o: [['blur', 'Unscharfem Foto'], ['color', 'Farbe'], ['crop', 'Nichts (zuschneiden)']] },
    { k: 'c1', l: 'Farbe 1', t: 'color', v: '#b93d0b' },
    { k: 'c2', l: 'Farbe 2', t: 'color', v: '#f2a46e', if: (v) => v.bg === 'grad' },
    { k: 'angle', l: 'Verlaufswinkel', t: 'range', v: 135, min: 0, max: 360, unit: '°', if: (v) => v.bg === 'grad' },
    { k: 'zoom', l: 'Foto-Zoom', t: 'range', v: 100, min: 100, max: 300, unit: '%', if: (v) => v.bg === 'photo' || resize },
    { k: 'ox', l: 'Foto horizontal', t: 'range', v: 0, min: -100, max: 100, if: (v) => v.bg === 'photo' || resize },
    { k: 'oy', l: 'Foto vertikal', t: 'range', v: 0, min: -100, max: 100, if: (v) => v.bg === 'photo' || resize },
    !resize && { k: 'dim', l: 'Abdunkeln', t: 'range', v: 35, min: 0, max: 90, unit: '%', if: (v) => v.bg === 'photo' },
    !resize && { k: 'kicker', l: 'Überzeile', v: def.kicker ?? 'yomi.local', w: true },
    !resize && { k: 'title', l: 'Titel', t: 'textarea', rows: 2, v: def.title ?? 'Werkzeuge, die bei dir bleiben', w: true },
    !resize && { k: 'sub', l: 'Untertitel', t: 'textarea', rows: 2, v: def.sub ?? 'Alles läuft lokal im Browser.', w: true },
    !resize && { k: 'font', l: 'Schrift', t: 'select', v: def.font || 'sans', o: FONTS },
    !resize && { k: 'weight', l: 'Stärke', t: 'select', v: def.weight || '750', o: [['500', 'Normal'], ['650', 'Halbfett'], ['750', 'Fett'], ['900', 'Schwarz']] },
    !resize && { k: 'tsize', l: 'Titelgröße', t: 'range', v: def.tsize || 100, min: 50, max: 160, unit: '%' },
    !resize && { k: 'color', l: 'Textfarbe', t: 'color', v: '#fffaf3' },
    !resize && { k: 'align', l: 'Ausrichtung', t: 'select', v: def.align || 'left', o: [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']] },
    !resize && { k: 'valign', l: 'Vertikal', t: 'select', v: def.valign || 'bottom', o: [['top', 'Oben'], ['center', 'Mitte'], ['bottom', 'Unten']] },
    !resize && { k: 'outline', l: 'Text mit Kontur (Thumbnail-Look)', t: 'check', v: !!def.outline },
    { k: 'guides', l: 'Sicherheitsbereiche zeigen (nur Vorschau)', t: 'check', v: true },
    { k: 'fmt', l: 'Format', t: 'select', v: 'png', o: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']] },
  ].filter(Boolean)
}

function render(c, v, img?, size?, guides?) {
  const W = c.width, H = c.height, ctx = c.getContext('2d')
  const resize = v.fill !== undefined
  ctx.clearRect(0, 0, W, H)
  const photoOpts = { zoom: v.zoom / 100, ox: v.ox, oy: v.oy }
  if (resize) {
    if (!img) { ctx.fillStyle = v.c1; ctx.fillRect(0, 0, W, H) }
    else if (v.fill === 'crop') drawCover(ctx, img, 0, 0, W, H, photoOpts)
    else {
      if (v.fill === 'blur') { ctx.save(); ctx.filter = `blur(${Math.round(Math.max(W, H) / 40)}px) brightness(0.8)`; drawCover(ctx, img, -40, -40, W + 80, H + 80); ctx.restore() }
      else { ctx.fillStyle = v.c1; ctx.fillRect(0, 0, W, H) }
      drawCover(ctx, img, 0, 0, W, H, { ...photoOpts, fit: 'contain' })
    }
  } else {
    if (v.bg === 'photo' && img) {
      drawCover(ctx, img, 0, 0, W, H, photoOpts)
      const g = ctx.createLinearGradient(0, 0, 0, H)
      const a = v.dim / 100
      g.addColorStop(0, `rgba(0,0,0,${a * 0.6})`); g.addColorStop(1, `rgba(0,0,0,${Math.min(1, a * 1.3)})`)
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    } else if (v.bg === 'grad') {
      const r = ((v.angle - 90) * Math.PI) / 180, L = Math.abs(W * Math.cos(r)) + Math.abs(H * Math.sin(r))
      const g = ctx.createLinearGradient(W / 2 - (Math.cos(r) * L) / 2, H / 2 - (Math.sin(r) * L) / 2, W / 2 + (Math.cos(r) * L) / 2, H / 2 + (Math.sin(r) * L) / 2)
      g.addColorStop(0, v.c1); g.addColorStop(1, v.c2)
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    } else { ctx.fillStyle = v.c1; ctx.fillRect(0, 0, W, H) }

    // Text
    const sf = size.safe ? { x: size.safe[0] * W, y: size.safe[1] * H, w: size.safe[2] * W, h: size.safe[3] * H } : { x: 0, y: 0, w: W, h: H }
    const pad = Math.min(sf.w, sf.h) * 0.08
    const box = { x: sf.x + pad, y: sf.y + pad, w: sf.w - pad * 2, h: sf.h - pad * 2 }
    if (size.avatar) { box.x += size.avatar[0] * W + size.avatar[2] * H * 0.6; box.w -= size.avatar[0] * W + size.avatar[2] * H * 0.6 }
    const fam = FAM[v.font]
    const base = Math.min(box.w / 9, box.h / 3.6) * (v.tsize / 100)
    let ts = base, lines
    ctx.font = `${v.weight} ${ts}px ${fam}`
    for (let i = 0; i < 30; i++) {
      ctx.font = `${v.weight} ${ts}px ${fam}`
      lines = v.title ? wrap(ctx, v.title, box.w) : []
      if (lines.length * ts * 1.1 <= box.h * 0.7 && lines.every((l) => ctx.measureText(l).width <= box.w)) break
      ts *= 0.92
    }
    const ks = Math.max(12, ts * 0.32), ss = Math.max(12, ts * 0.42)
    ctx.font = `400 ${ss}px ${FAM[v.font === 'serif' ? 'sans' : v.font]}`
    const subLines = v.sub ? wrap(ctx, v.sub, box.w) : []
    const blocks = []
    if (v.kicker) blocks.push({ t: [v.kicker.toUpperCase()], f: `650 ${ks}px ${FAM.sans}`, s: ks, lh: 1.2, gap: ks * 0.9, op: 0.82, ls: ks * 0.12 })
    if (lines.length) blocks.push({ t: lines, f: `${v.weight} ${ts}px ${fam}`, s: ts, lh: 1.08, gap: ss * 0.8, op: 1, ls: -ts * 0.02, title: true })
    if (subLines.length) blocks.push({ t: subLines, f: `400 ${ss}px ${FAM[v.font === 'serif' ? 'sans' : v.font]}`, s: ss, lh: 1.35, gap: 0, op: 0.88, ls: 0 })
    const total = blocks.reduce((a, b, i) => a + b.t.length * b.s * b.lh + (i < blocks.length - 1 ? b.gap : 0), 0)
    let y = v.valign === 'top' ? box.y : v.valign === 'center' ? box.y + (box.h - total) / 2 : box.y + box.h - total
    const x = v.align === 'left' ? box.x : v.align === 'right' ? box.x + box.w : box.x + box.w / 2
    ctx.textAlign = v.align; ctx.textBaseline = 'top'
    for (const b of blocks) {
      ctx.font = b.f
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${b.ls}px`
      for (const l of b.t) {
        ctx.globalAlpha = b.op
        if (b.title && v.outline) { ctx.lineJoin = 'round'; ctx.lineWidth = b.s * 0.14; ctx.strokeStyle = '#000'; ctx.strokeText(l, x, y + (b.s * (b.lh - 1)) / 2) }
        else if (v.bg === 'photo') { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = b.s * 0.25 }
        ctx.fillStyle = v.color
        ctx.fillText(l, x, y + (b.s * (b.lh - 1)) / 2)
        ctx.shadowBlur = 0
        y += b.s * b.lh
      }
      y += b.gap
    }
    ctx.globalAlpha = 1
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
  }

  if (guides) {
    ctx.save()
    ctx.setLineDash([W / 120, W / 160]); ctx.lineWidth = Math.max(2, W / 600); ctx.strokeStyle = 'rgba(255,255,255,.85)'
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4
    if (size.safe) ctx.strokeRect(size.safe[0] * W, size.safe[1] * H, size.safe[2] * W, size.safe[3] * H)
    if (size.avatar) { ctx.beginPath(); ctx.arc(size.avatar[0] * W + size.avatar[2] * H / 2, size.avatar[1] * H, size.avatar[2] * H / 2 * 1.3, 0, Math.PI * 2); ctx.stroke() }
    if (size.badge) ctx.strokeRect(W * 0.86, H * 0.86, W * 0.12, H * 0.1)
    ctx.restore()
  }
}

export function ImageMaker({ def = {} }: any) {
  const [v, set] = useForm(spec(def))
  const [img, setImg] = useState<any>(null)
  const [name, setName] = useState('')
  const ref = useRef<any>(null)
  const sizeKey = def.lock ? def.preset : v.size
  const size = useMemo(() => (sizeKey === 'custom' ? { w: Math.max(16, Math.min(8000, +v.cw || 1200)), h: Math.max(16, Math.min(8000, +v.ch || 630)) } : SIZES[sizeKey] || SIZES.og), [sizeKey, v.cw, v.ch])
  const resize = def.mode === 'resize'
  const [fontsReady, setFR] = useState(0)
  useEffect(() => {
    Promise.all(['750 40px "Hanken Grotesk Variable"', '400 40px "Hanken Grotesk Variable"', '800 40px "Bricolage Grotesque Variable"'].map((f) => document.fonts.load(f))).then(() => setFR(1), () => setFR(1))
  }, [])
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = size.w; c.height = size.h
    render(c, resize ? { ...v, fill: v.fill } : { ...v, fill: undefined }, img, size, v.guides)
  }, [v, img, size, fontsReady, resize])

  const onFiles = async ([f]) => {
    const url = URL.createObjectURL(f)
    try { setImg(await loadImage(url)); setName(f.name.replace(/\.[^.]+$/, '')); if (!resize) set('bg', 'photo') } catch { toast('Bild konnte nicht gelesen werden') }
  }
  const save = async () => {
    const c = document.createElement('canvas'); c.width = size.w; c.height = size.h
    render(c, resize ? v : { ...v, fill: undefined }, img, size, false)
    const blob = await canvasBlob(c, 'image/' + v.fmt, 0.92)
    download(blob, `${name || def.slug || 'bild'}-${size.w}x${size.h}.${v.fmt === 'jpeg' ? 'jpg' : v.fmt}`)
  }
  return (
    <div className="two">
      <div>
        <Drop onFiles={onFiles} accept="image/*" small label={img ? 'Anderes Foto wählen' : resize ? 'Foto ablegen oder einfügen' : 'Optional: Foto als Hintergrund'} />
        <div style={{ marginTop: 12 }}><Form spec={spec(def)} vals={v} set={set} /></div>
      </div>
      <div style={{ position: 'sticky', top: 16, alignSelf: 'start' }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <button className="btn p" onClick={save} disabled={resize && !img}>Bild herunterladen</button>
          <span className="note">{size.w} × {size.h} px</span>
        </div>
        <div className="stage checker" style={{ borderRadius: 10, overflow: 'hidden', display: 'block', background: 'var(--panel2)' }}>
          <canvas ref={ref} style={{ maxWidth: '100%', maxHeight: '68vh', width: 'auto', height: 'auto', display: 'block', margin: '0 auto' }} />
        </div>
        {(size.safe || size.avatar) && <p className="note" style={{ marginTop: 8 }}>Gestrichelt: Bereich, der auf allen Geräten sichtbar bleibt{size.avatar ? ' bzw. vom Profilbild verdeckt wird' : ''}.</p>}
      </div>
    </div>
  )
}

/* Profilbild: quadratisch oder rund */
export function AvatarMaker() {
  const S = [
    { k: 'px', l: 'Größe', t: 'select', v: '800', o: [['400', '400 px'], ['800', '800 px'], ['1024', '1024 px'], ['2048', '2048 px']] },
    { k: 'shape', l: 'Form', t: 'select', v: 'circle', o: [['circle', 'Rund (transparent)'], ['square', 'Quadratisch'], ['rounded', 'Abgerundet']] },
    { k: 'zoom', l: 'Zoom', t: 'range', v: 100, min: 100, max: 400, unit: '%' },
    { k: 'ox', l: 'Horizontal', t: 'range', v: 0, min: -100, max: 100 },
    { k: 'oy', l: 'Vertikal', t: 'range', v: 0, min: -100, max: 100 },
    { k: 'ring', l: 'Ring', t: 'range', v: 0, min: 0, max: 12, unit: '%' },
    { k: 'rc', l: 'Ringfarbe', t: 'color', v: '#b93d0b', if: (v) => v.ring > 0 },
    { k: 'bgc', l: 'Hintergrund', t: 'color', v: '#f3efe6' },
  ]
  const [v, set] = useForm(S)
  const [img, setImg] = useState<any>(null)
  const ref = useRef<any>(null)
  const draw = (c) => {
    const N = +v.px; c.width = N; c.height = N
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, N, N)
    ctx.save()
    const ring = (v.ring / 100) * N
    const path = new Path2D()
    if (v.shape === 'circle') path.arc(N / 2, N / 2, N / 2, 0, Math.PI * 2)
    else if (v.shape === 'rounded') path.roundRect(0, 0, N, N, N * 0.18)
    else path.rect(0, 0, N, N)
    ctx.clip(path)
    if (ring) { ctx.fillStyle = v.rc; ctx.fillRect(0, 0, N, N) }
    const inner = new Path2D()
    if (v.shape === 'circle') inner.arc(N / 2, N / 2, N / 2 - ring, 0, Math.PI * 2)
    else if (v.shape === 'rounded') inner.roundRect(ring, ring, N - 2 * ring, N - 2 * ring, Math.max(0, N * 0.18 - ring))
    else inner.rect(ring, ring, N - 2 * ring, N - 2 * ring)
    ctx.clip(inner)
    ctx.fillStyle = v.bgc; ctx.fillRect(0, 0, N, N)
    if (img) drawCover(ctx, img, ring, ring, N - 2 * ring, N - 2 * ring, { zoom: v.zoom / 100, ox: v.ox, oy: v.oy })
    ctx.restore()
  }
  useEffect(() => { if (ref.current) draw(ref.current) })
  return (
    <div className="two">
      <div>
        <Drop onFiles={async ([f]) => setImg(await loadImage(URL.createObjectURL(f)))} accept="image/*" small label={img ? 'Anderes Foto wählen' : 'Foto ablegen oder einfügen'} />
        <div style={{ marginTop: 12 }}><Form spec={S} vals={v} set={set} /></div>
      </div>
      <div>
        <div className="row" style={{ marginBottom: 10 }}>
          <button className="btn p" disabled={!img} onClick={async () => { const c = document.createElement('canvas'); draw(c); download(await canvasBlob(c), `profilbild-${v.px}.png`) }}>PNG herunterladen</button>
        </div>
        <div className="stage checker" style={{ borderRadius: 10, display: 'block', maxWidth: 420 }}><canvas ref={ref} style={{ width: '100%', height: 'auto', display: 'block' }} /></div>
      </div>
    </div>
  )
}
