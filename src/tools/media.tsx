import { useEffect, useMemo, useRef, useState } from 'react'
import { Play, Square, Pause, Circle, Download, ArrowUp, ArrowDown, X, Mic, Monitor, Camera, Scissors } from 'lucide-react'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import { Drop, Form, useForm, KV, Table, Err, useRun, RunBtn, download, fmtBytes, fmtN, baseName, cx, loadImage, canvasBlob, zipAndDownload, toast , press } from '../lib/ui.tsx'
import * as A from '../lib/audio.ts'
import { loadVideo, seek, grab, recordVideo, hasAudio } from '../lib/video.ts'

const tick = () => new Promise<any>((r) => setTimeout(r, 30))
const cssVar = (n, fb) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || fb
const BITS = { k: 'bits', l: 'WAV-Format', t: 'select', v: '16', o: [['16', '16 Bit (Standard)'], ['24', '24 Bit'], ['32', '32 Bit Float']] }

/* ── Wellenform mit Auswahl ── */
function Wave({ buf, sel, onSel, pos, h = 120, color }: any) {
  const ref = useRef<any>(null), wrap = useRef<any>(null)
  const [w, setW] = useState(800)
  const pk = useMemo(() => (buf ? A.peaks(buf, Math.max(100, Math.round(w))) : null), [buf, w])
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(wrap.current); return () => ro.disconnect() }, [])
  useEffect(() => {
    const c = ref.current; if (!c || !pk) return
    const dpr = devicePixelRatio || 1; c.width = w * dpr; c.height = h * dpr
    const g = c.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h)
    const D = A.dur(buf), acc = color || cssVar('--acc', '#b93d0b'), mute = cssVar('--line2', '#ccc')
    if (sel) { g.fillStyle = cssVar('--acc-soft', '#f6e3d6'); g.fillRect((sel[0] / D) * w, 0, ((sel[1] - sel[0]) / D) * w, h) }
    const mid = h / 2
    for (let i = 0; i < pk.mx.length; i++) {
      const x = (i / pk.mx.length) * w, t = (i / pk.mx.length) * D
      g.fillStyle = !sel || (t >= sel[0] && t <= sel[1]) ? acc : mute
      const top = mid - pk.mx[i] * mid * 0.95, bot = mid - pk.mn[i] * mid * 0.95
      g.fillRect(x, top, Math.max(1, w / pk.mx.length - 0.3), Math.max(1, bot - top))
    }
    if (pos != null) { g.fillStyle = cssVar('--ink', '#111'); g.fillRect((pos / D) * w, 0, 1.5, h) }
  }, [pk, sel, pos, w, h, buf, color])
  const drag = useRef<any>(null)
  const tAt = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * A.dur(buf) }
  const down = (e) => {
    if (!onSel || !buf) return
    const t = tAt(e), D = A.dur(buf), px = (x) => (x / D) * w, x = (t / D) * w
    let mode = 'new'
    if (sel && Math.abs(px(sel[0]) - x) < 8) mode = 'a'; else if (sel && Math.abs(px(sel[1]) - x) < 8) mode = 'b'
    drag.current = { mode, t0: t }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e) => {
    const d = drag.current; if (!d) return
    const t = tAt(e)
    if (d.mode === 'a') onSel([Math.min(t, sel[1] - 0.01), sel[1]]); else if (d.mode === 'b') onSel([sel[0], Math.max(t, sel[0] + 0.01)])
    else if (Math.abs(t - d.t0) > 0.01) onSel([Math.min(t, d.t0), Math.max(t, d.t0)])
  }
  return (
    <div ref={wrap} className="wave">
      <canvas ref={ref} style={{ width: '100%', height: h, cursor: onSel ? 'crosshair' : 'default', touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }} />
    </div>
  )
}
function usePlayer() {
  const [pos, setPos] = useState<any>(null)
  const st = useRef<any>({})
  const stop = () => { try { st.current.src?.stop() } catch { /* */ } cancelAnimationFrame(st.current.raf); st.current = {}; setPos(null) }
  const play = (buf, s = 0, e) => {
    stop(); const ac = A.audioCtx(); ac.resume()
    const src = ac.createBufferSource(); src.buffer = A.toAB(buf); src.connect(ac.destination)
    const end = e ?? A.dur(buf), t0 = ac.currentTime
    src.start(0, s, end - s); src.onended = () => { if (st.current.src === src) stop() }
    st.current = { src }
    const loop = () => { setPos(s + ac.currentTime - t0); st.current.raf = requestAnimationFrame(loop) }; loop()
  }
  useEffect(() => stop, [])
  return { play, stop, pos, playing: pos != null }
}
function useAudio() {
  const [st, setSt] = useState<any>({})
  const { busy, err, run } = useRun()
  const load = (fs) => run(async () => { setSt({}); const f = fs[0]; const { buffer, info } = await A.decodeFile(f); setSt({ file: f, buf: A.fromAB(buffer), info }) })
  return { ...st, busy, err, load, reset: () => setSt({}) }
}
function ResultAudio({ blob, name, extra }: any) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])
  useEffect(() => () => url && URL.revokeObjectURL(url), [url])
  if (!blob) return null
  return (
    <div className="box result-box">
      <div className="io-head">Ergebnis<span className="sp" /><span className="pill">{fmtBytes(blob.size)}</span></div>
      {blob.type.startsWith('video') ? <video src={url} controls style={{ width: '100%', maxHeight: '60vh', borderRadius: 8, background: '#000' }} /> : <audio src={url} controls style={{ width: '100%' }} />}
      {extra}
      <div className="row" style={{ marginTop: 10 }}><button className="btn p" onClick={() => download(blob, name)}><Download size={15} /> {name}</button></div>
    </div>
  )
}
const Progress = ({ p, label }: any) => (p == null ? null : <div className="progress"><div style={{ width: `${Math.round(Math.min(1, Math.max(0, p)) * 100)}%` }} /><span>{label || `${Math.round(Math.min(1, p) * 100)} %`}</span></div>)
const tIn = (s) => { if (typeof s === 'number') return s; const p = String(s).replace(',', '.').split(':').map(Number); return p.reduce((a, b) => a * 60 + b, 0) }

/* ── Audio-Bearbeitung (generisch) ── */
const OPS = {
  trim: { f: [{ k: 'mode', l: 'Auswahl', t: 'radio', v: 'keep', o: [['keep', 'behalten'], ['cut', 'herausschneiden']] }, { k: 'fi', l: 'Einblenden (s)', t: 'number', v: 0, step: 0.1 }, { k: 'fo', l: 'Ausblenden (s)', t: 'number', v: 0, step: 0.1 }, BITS], sel: 1,
    fn: (b, o, s) => { let r = o.mode === 'keep' ? A.slice(b, s[0], s[1]) : A.concat([A.slice(b, 0, s[0]), A.slice(b, s[1], A.dur(b))].filter((x) => x.ch[0].length), 0, 0.005); if (+o.fi || +o.fo) r = A.fade(r, +o.fi || 0, +o.fo || 0, 'cos'); return r } },
  volume: { f: [{ k: 'g', l: 'Lautstärke', t: 'range', v: 6, min: -30, max: 30, step: 0.5, unit: ' dB' }, { k: 'fi', l: 'Einblenden (s)', t: 'number', v: 0, step: 0.1 }, { k: 'fo', l: 'Ausblenden (s)', t: 'number', v: 0, step: 0.1 }, { k: 'limit', l: 'Übersteuerung verhindern (Limiter)', t: 'check', v: true }, BITS],
    fn: (b, o) => { let r = A.gain(b, 10 ** (o.g / 20)); if (o.limit) { const p = A.peak(r); if (p > 0.999) r = A.gain(r, 0.999 / p) } if (+o.fi || +o.fo) r = A.fade(r, +o.fi || 0, +o.fo || 0, 'cos'); return r },
    info: (b, o) => { const p = A.peak(b) * 10 ** (o.g / 20); return p > 1 ? (o.limit ? `Spitze wäre ${A.fmtDb(A.db(p))} – der Limiter senkt auf 0 dB.` : `Achtung: Spitze ${A.fmtDb(A.db(p))} – es wird übersteuern.`) : `Neue Spitze: ${A.fmtDb(A.db(p))}` } },
  fade: { f: [{ k: 'fi', l: 'Einblenden', t: 'range', v: 2, min: 0, max: 20, step: 0.1, unit: ' s' }, { k: 'fo', l: 'Ausblenden', t: 'range', v: 3, min: 0, max: 20, step: 0.1, unit: ' s' }, { k: 'curve', l: 'Kurve', t: 'select', v: 'cos', o: [['lin', 'Linear'], ['cos', 'S-Kurve (weich)'], ['exp', 'Exponentiell'], ['log', 'Logarithmisch']] }, BITS],
    fn: (b, o) => A.fade(b, o.fi, o.fo, o.curve) },
  speed: { f: [{ k: 's', l: 'Geschwindigkeit', t: 'range', v: 1.25, min: 0.25, max: 4, step: 0.05, unit: ' ×' }, BITS], fn: (b, o) => A.speed(b, o.s), info: (b, o) => `Neue Länge: ${A.fmtTime(A.dur(b) / o.s)} · Tonhöhe ändert sich um ${fmtN(12 * Math.log2(o.s), 1)} Halbtöne` },
  tempo: { f: [{ k: 's', l: 'Tempo', t: 'range', v: 1.2, min: 0.5, max: 2, step: 0.05, unit: ' ×' }, BITS], fn: (b, o) => A.timeStretch(b, o.s), info: (b, o) => `Neue Länge: ${A.fmtTime(A.dur(b) / o.s)} · Tonhöhe bleibt gleich` },
  pitch: { f: [{ k: 's', l: 'Halbtöne', t: 'range', v: 3, min: -12, max: 12, step: 1 }, { k: 'c', l: 'Feinstimmung (Cent)', t: 'range', v: 0, min: -100, max: 100, step: 5 }, BITS], fn: (b, o) => A.pitchShift(b, +o.s + o.c / 100), info: (b, o) => `Faktor ${fmtN(2 ** ((+o.s + o.c / 100) / 12), 4)} · Länge bleibt ${A.fmtTime(A.dur(b))}` },
  reverse: { f: [BITS], fn: (b) => A.reverse(b) },
  normalize: { f: [{ k: 't', l: 'Ziel-Spitzenpegel', t: 'range', v: -1, min: -12, max: 0, step: 0.1, unit: ' dBFS' }, BITS], fn: (b, o) => { const p = A.peak(b); if (!p) throw new Error('Die Datei ist stumm.'); return A.gain(b, 10 ** (o.t / 20) / p) }, info: (b, o) => `Aktuelle Spitze: ${A.fmtDb(A.db(A.peak(b)))} → Verstärkung ${A.fmtDb(o.t - A.db(A.peak(b)))}` },
  silence: { f: [{ k: 'thr', l: 'Schwelle', t: 'range', v: -45, min: -80, max: -10, unit: ' dB' }, { k: 'min', l: 'Pausen ab', t: 'range', v: 0.6, min: 0.1, max: 5, step: 0.1, unit: ' s' }, { k: 'keep', l: 'Rest-Pause behalten', t: 'range', v: 0.15, min: 0, max: 1, step: 0.05, unit: ' s' }, { k: 'edges', l: 'Nur Anfang und Ende kürzen', t: 'check' }, BITS],
    fn: (b, o) => { const r = A.removeSilence(b, { thr: o.thr, min: o.min, keep: o.keep, edgesOnly: o.edges }); return { out: r.out, kv: [['Entfernt', A.fmtTime(r.removed)], ['Neue Länge', A.fmtTime(A.dur(r.out))], ['Stellen', r.cuts]] } },
    mark: (b, o) => A.silenceMap(b, o.thr, o.min) },
  channels: { f: [{ k: 'm', l: 'Aktion', t: 'select', v: 'mono', o: [['mono', 'Zu Mono mischen'], ['stereo', 'Mono → Stereo (doppeln)'], ['swap', 'Links und rechts tauschen'], ['left', 'Nur linken Kanal'], ['right', 'Nur rechten Kanal'], ['invert', 'Rechten Kanal invertieren (Phase)']] }, BITS], fn: (b, o) => A.channels(b, o.m) },
  convert: { f: [{ k: 'sr', l: 'Abtastrate', t: 'select', v: 'keep', o: [['keep', 'Original'], ['8000', '8 kHz (Telefon)'], ['16000', '16 kHz (Sprache)'], ['22050', '22,05 kHz'], ['44100', '44,1 kHz (CD)'], ['48000', '48 kHz (Video)'], ['96000', '96 kHz']] }, { k: 'ch', l: 'Kanäle', t: 'select', v: 'keep', o: [['keep', 'Original'], ['mono', 'Mono'], ['stereo', 'Stereo']] }, BITS],
    fn: async (b, o) => { let r = o.ch === 'keep' ? b : A.channels(b, o.ch); if (o.sr !== 'keep') r = await A.resampleTo(r, +o.sr); return r } },
}
function AudioEdit({ def }: any) {
  const op = OPS[def.op]
  const a = useAudio()
  const [o, set] = useForm(op.f, [def.slug])
  const [sel, setSel] = useState<any>(null)
  const [res, setRes] = useState<any>(null)
  const pl = usePlayer()
  const { busy, err, run } = useRun()
  useEffect(() => { if (a.buf) { setSel(op.sel ? [0, A.dur(a.buf)] : null); setRes(null) } }, [a.buf]) // eslint-disable-line
  const marks = useMemo(() => (a.buf && op.mark ? op.mark(a.buf, o) : null), [a.buf, o, op])
  const go = () => run(async () => {
    pl.stop(); await tick()
    let r = await op.fn(a.buf, o, sel), kv = null
    if (r.out) { kv = r.kv; r = r.out }
    if (!r.ch[0].length) throw new Error('Das Ergebnis wäre leer.')
    setRes({ blob: A.encodeWav(r, +o.bits), buf: r, kv })
  })
  if (!a.buf) return <>{def.video ? <Drop accept="video/*,audio/*" onFiles={a.load} label="Video- oder Audiodatei ablegen" /> : <Drop accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.opus,.aac" onFiles={a.load} label="Audiodatei ablegen (MP3, WAV, M4A, OGG, FLAC …)" />}{a.busy && <p className="note">Dekodiere …</p>}<Err e={a.err} /></>
  const D = A.dur(a.buf)
  return (
    <>
      <div className="box">
        <div className="io-head"><b style={{ color: 'var(--ink)' }}>{a.file.name}</b><span className="sp" /><span className="pill">{A.fmtTime(D)} · {fmtN(a.buf.sr / 1000, 1)} kHz · {a.buf.ch.length === 1 ? 'Mono' : 'Stereo'}</span><button className="btn sm ghost" onClick={a.reset}>Andere Datei</button></div>
        <div style={{ position: 'relative' }}>
          <Wave buf={a.buf} sel={sel} onSel={op.sel ? setSel : null} pos={pl.pos} />
          {marks && <div className="wave-marks">{marks.map(([s, e], i) => <i key={i} style={{ left: `${(s / D) * 100}%`, width: `${((e - s) / D) * 100}%` }} />)}</div>}
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          {pl.playing ? <button className="btn" onClick={pl.stop}><Square size={15} /> Stopp</button> : <button className="btn" onClick={() => pl.play(a.buf, sel ? sel[0] : 0, sel ? sel[1] : undefined)}><Play size={15} /> {sel && op.sel ? 'Auswahl anhören' : 'Original anhören'}</button>}
          {op.sel && sel && <>
            <label className="inline">Start <input value={A.fmtTime(sel[0])} onChange={(e) => { const t = tIn(e.target.value); if (isFinite(t)) setSel([Math.min(t, sel[1]), sel[1]]) }} /></label>
            <label className="inline">Ende <input value={A.fmtTime(sel[1])} onChange={(e) => { const t = tIn(e.target.value); if (isFinite(t)) setSel([sel[0], Math.min(D, Math.max(t, sel[0]))]) }} /></label>
            <span className="note">Länge {A.fmtTime(sel[1] - sel[0])} · Auf der Wellenform ziehen, um zu wählen</span>
          </>}
          {marks && <span className="note">{marks.length} stille Stellen markiert</span>}
        </div>
      </div>
      <div className="box">
        <Form spec={op.f} vals={o} set={set} />
        {op.info && <p className="note" style={{ marginTop: -4 }}>{op.info(a.buf, o)}</p>}
        <RunBtn busy={busy} onClick={go}><Scissors size={15} /> Anwenden</RunBtn>
      </div>
      <Err e={err} />
      {res && <ResultAudio blob={res.blob} name={`${baseName(a.file.name)}-${def.op}.wav`} extra={<>{res.kv && <div style={{ marginTop: 10 }}><KV items={res.kv} /></div>}<div style={{ marginTop: 10 }}><Wave buf={res.buf} h={70} /></div></>} />}
    </>
  )
}

/* ── Audio-Info, Wellenform-Bild, Spektrogramm ── */
function AudioInspector() {
  const a = useAudio()
  const meta = useMemo(() => {
    if (!a.buf) return null
    return a.file.arrayBuffer().then((ab) => A.id3Tags(new Uint8Array(ab)))
  }, [a.buf, a.file])
  const [tags, setTags] = useState<any>(null)
  useEffect(() => { setTags(null); meta?.then(setTags) }, [meta])
  const cover = useMemo(() => (tags?.cover ? URL.createObjectURL(tags.cover) : null), [tags])
  if (!a.buf) return <><Drop accept="audio/*,video/*" onFiles={a.load} label="Audiodatei ablegen" /><Err e={a.err} /></>
  const b = a.buf, D = A.dur(b), p = A.peak(b), r = A.rms(b), i = a.info
  const ch = b.ch.map((d, k) => { let m = 0, s = 0, dc = 0; for (let j = 0; j < d.length; j++) { const v = Math.abs(d[j]); if (v > m) m = v; s += d[j] * d[j]; dc += d[j] } return [k === 0 ? (b.ch.length > 1 ? 'Links' : 'Mono') : 'Rechts', A.fmtDb(A.db(m)), A.fmtDb(A.db(Math.sqrt(s / d.length))), fmtN((dc / d.length) * 100, 3) + ' %'] })
  let clip = 0; for (const d of b.ch) for (let j = 0; j < d.length; j++) if (Math.abs(d[j]) >= 0.999) clip++
  return (
    <>
      <div className="box">
        <div className="io-head"><b style={{ color: 'var(--ink)' }}>{a.file.name}</b><span className="sp" /><button className="btn sm ghost" onClick={a.reset}>Andere Datei</button></div>
        <Wave buf={b} />
      </div>
      <div className="split">
        <KV items={[['Dauer', A.fmtTime(D), 1], ['Format', [i.format, i.codec].filter(Boolean).join(' · ') || a.file.type || '–'], ['Abtastrate', fmtN((i.sampleRate || b.sr) / 1000, 3).replace(/,?0+$/, '') + ' kHz'], ['Kanäle', (i.channels || b.ch.length) === 1 ? 'Mono' : (i.channels || b.ch.length) === 2 ? 'Stereo' : i.channels], ['Bittiefe', i.bits ? i.bits + ' Bit' : '–'], ['Bitrate', i.bitrate ? i.bitrate + ' kbit/s' : `≈ ${Math.round((a.file.size * 8) / D / 1000)} kbit/s`], ['Dateigröße', fmtBytes(a.file.size)], ['Spitze', A.fmtDb(A.db(p))], ['RMS (Lautheit grob)', A.fmtDb(A.db(r))], ['Dynamik (Crest)', A.fmtDb(A.db(p) - A.db(r))], ['Übersteuerte Samples', clip ? clip.toLocaleString('de-DE') : 'keine']]} />
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {cover && <img src={cover} alt="Cover" style={{ maxWidth: 220, borderRadius: 8 }} />}
          {tags?.tags && Object.keys(tags.tags).length > 0 && <Table head={['Tag', 'Wert']} rows={Object.entries(tags.tags)} />}
          <Table head={['Kanal', 'Spitze', 'RMS', 'DC-Versatz']} rows={ch} />
        </div>
      </div>
    </>
  )
}
function WaveImage() {
  const a = useAudio()
  const spec = [{ k: 'w', l: 'Breite', t: 'number', v: 1600 }, { k: 'h', l: 'Höhe', t: 'number', v: 300 }, { k: 'style', l: 'Stil', t: 'select', v: 'bars', o: [['bars', 'Balken'], ['mirror', 'Gespiegelt (gefüllt)'], ['line', 'Linie'], ['top', 'Nur oben (Balken)']] }, { k: 'n', l: 'Balken', t: 'range', v: 120, min: 20, max: 600, if: (o) => o.style === 'bars' || o.style === 'top' }, { k: 'gap', l: 'Abstand', t: 'range', v: 2, min: 0, max: 10, if: (o) => o.style === 'bars' || o.style === 'top' }, { k: 'round', l: 'Runde Enden', t: 'check', v: true, if: (o) => o.style === 'bars' || o.style === 'top' }, { k: 'fg', l: 'Farbe', t: 'color', v: '#b93d0b' }, { k: 'fg2', l: 'Verlauf bis', t: 'color', v: '#f0a35e' }, { k: 'grad', l: 'Farbverlauf', t: 'check' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#ffffff' }, { k: 'tr', l: 'Transparent', t: 'check' }, { k: 'norm', l: 'Normalisieren', t: 'check', v: true }]
  const [o, set] = useForm(spec)
  const canvas = useMemo(() => {
    if (!a.buf) return null
    const W = Math.min(8000, Math.max(100, +o.w)), H = Math.min(4000, Math.max(20, +o.h)), c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d'); if (!o.tr) { g.fillStyle = o.bg; g.fillRect(0, 0, W, H) }
    let fill = o.fg; if (o.grad) { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, o.fg); gr.addColorStop(1, o.fg2); fill = gr }
    g.fillStyle = fill; g.strokeStyle = fill
    const bars = o.style === 'bars' || o.style === 'top', n = bars ? +o.n : W, pk = A.peaks(a.buf, n)
    const amp = (i) => Math.max(pk.mx[i], -pk.mn[i]), mx = o.norm ? Math.max(...Array.from({ length: n }, (_, i) => amp(i))) || 1 : 1
    if (bars) {
      const bw = Math.max(1, (W - (n - 1) * o.gap) / n)
      for (let i = 0; i < n; i++) { const v = Math.max(0.02, amp(i) / mx), bh = o.style === 'top' ? v * H : v * H * 0.96, x = i * (bw + +o.gap), y = o.style === 'top' ? H - bh : (H - bh) / 2; g.beginPath(); g.roundRect(x, y, bw, bh, o.round ? bw / 2 : 0); g.fill() }
    } else if (o.style === 'mirror') { g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(i, H / 2 - (pk.mx[i] / mx) * H * 0.48); for (let i = n - 1; i >= 0; i--) g.lineTo(i, H / 2 - (pk.mn[i] / mx) * H * 0.48); g.fill() }
    else { g.lineWidth = 2; g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(i, H / 2 - ((pk.mx[i] + pk.mn[i]) / 2 / mx + (i % 2 ? pk.mx[i] : pk.mn[i]) / mx) * H * 0.3); g.stroke() }
    return c
  }, [a.buf, o])
  const url = useMemo(() => canvas?.toDataURL(), [canvas])
  if (!a.buf) return <><Drop accept="audio/*,video/*" onFiles={a.load} label="Audiodatei ablegen" /><Err e={a.err} /></>
  return (
    <>
      <div className="box"><Form spec={spec} vals={o} set={set} /></div>
      <div className="qr-prev"><img src={url} alt="Wellenform" style={{ maxWidth: '100%', imageRendering: 'auto' }} /></div>
      <div className="row" style={{ marginTop: 10 }}><button className="btn p" onClick={async () => download(await canvasBlob(canvas), baseName(a.file.name) + '-wellenform.png')}>PNG herunterladen</button><button className="btn ghost" onClick={a.reset}>Andere Datei</button></div>
    </>
  )
}
const CMAP = { magma: [[0, 0, 4], [80, 18, 123], [182, 54, 121], [251, 136, 97], [252, 253, 191]], viridis: [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]], grau: [[0, 0, 0], [255, 255, 255]] }
const cmap = (name, t) => { const c = CMAP[name], x = Math.max(0, Math.min(1, t)) * (c.length - 1), i = Math.min(c.length - 2, Math.floor(x)), f = x - i; return c[i].map((v, k) => Math.round(v + (c[i + 1][k] - v) * f)) }
function Spectrogram() {
  const a = useAudio()
  const spec = [{ k: 'n', l: 'FFT-Größe', t: 'select', v: '2048', o: ['512', '1024', '2048', '4096', '8192'] }, { k: 'scale', l: 'Frequenzachse', t: 'radio', v: 'log', o: [['log', 'Logarithmisch'], ['lin', 'Linear']] }, { k: 'max', l: 'Bis Frequenz', t: 'select', v: '16000', o: [['2000', '2 kHz'], ['5000', '5 kHz'], ['8000', '8 kHz'], ['16000', '16 kHz'], ['22050', '22 kHz']] }, { k: 'map', l: 'Farben', t: 'select', v: 'magma', o: [['magma', 'Magma'], ['viridis', 'Viridis'], ['grau', 'Graustufen']] }, { k: 'range', l: 'Dynamik', t: 'range', v: 90, min: 40, max: 130, unit: ' dB' }]
  const [o, set] = useForm(spec)
  const [hover, setHover] = useState<any>(null)
  const res = useMemo(() => {
    if (!a.buf) return null
    const N = +o.n, b = a.buf, d = b.ch.length > 1 ? b.ch[0].map((v, i) => (v + b.ch[1][i]) / 2) : b.ch[0], W = 1200, H = 420
    const hop = Math.max(N / 4, Math.floor(d.length / W)), cols = Math.max(1, Math.floor((d.length - N) / hop))
    const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)), avg = new Float64Array(N / 2)
    const fMax = Math.min(+o.max, b.sr / 2), fMin = 30
    const c = document.createElement('canvas'); c.width = Math.min(W, cols); c.height = H; const g = c.getContext('2d'), img = g.createImageData(c.width, H)
    const yBin = new Float32Array(H).map((_, y) => { const t = 1 - y / (H - 1); const f = o.scale === 'log' ? fMin * (fMax / fMin) ** t : t * fMax; return (f / (b.sr / 2)) * (N / 2) })
    const re = new Float64Array(N), im = new Float64Array(N)
    for (let x = 0; x < c.width; x++) {
      const s = Math.floor((x / c.width) * cols) * hop
      for (let i = 0; i < N; i++) { re[i] = (d[s + i] || 0) * win[i]; im[i] = 0 }
      A.fft(re, im)
      const mag = new Float32Array(N / 2); for (let i = 0; i < N / 2; i++) { const m = Math.hypot(re[i], im[i]) / (N / 4); mag[i] = m; avg[i] += m }
      for (let y = 0; y < H; y++) { const k = yBin[y], k0 = Math.floor(k); const m = mag[k0] + ((mag[k0 + 1] || 0) - mag[k0]) * (k - k0); const dbv = 20 * Math.log10(m + 1e-12); const [r, gg, bb] = cmap(o.map, (dbv + o.range) / o.range); const p = (y * c.width + x) * 4; img.data[p] = r; img.data[p + 1] = gg; img.data[p + 2] = bb; img.data[p + 3] = 255 }
    }
    g.putImageData(img, 0, 0)
    const binHz = b.sr / N, top = []
    const lo = Math.ceil(40 / binHz)
    for (let i = Math.max(1, lo); i < N / 2 - 1; i++) if (avg[i] > avg[i - 1] && avg[i] >= avg[i + 1]) top.push(i)
    top.sort((x, y) => avg[y] - avg[x])
    const peaksHz = top.slice(0, 6).map((i) => { const p = 0.5 * (avg[i - 1] - avg[i + 1]) / (avg[i - 1] - 2 * avg[i] + avg[i + 1]); return (i + (isFinite(p) ? p : 0)) * binHz })
    return { url: c.toDataURL(), canvas: c, peaksHz, yToF: (y) => { const t = 1 - y; return o.scale === 'log' ? fMin * (fMax / fMin) ** t : t * fMax } }
  }, [a.buf, o])
  if (!a.buf) return <><Drop accept="audio/*,video/*" onFiles={a.load} label="Audiodatei ablegen" /><Err e={a.err} /></>
  return (
    <>
      <div className="box"><Form spec={spec} vals={o} set={set} /></div>
      <div className="spectro" onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover({ x: e.clientX - r.left, y: e.clientY - r.top, f: res.yToF((e.clientY - r.top) / r.height), t: ((e.clientX - r.left) / r.width) * A.dur(a.buf) }) }} onMouseLeave={() => setHover(null)}>
        <img src={res.url} alt="Spektrogramm" />
        {hover && <div className="chart-tip" style={{ left: hover.x + 12, top: hover.y + 12 }}>{fmtN(hover.f, 0)} Hz · {A.noteOf(hover.f)}<br />{A.fmtTime(hover.t)}</div>}
      </div>
      <div className="split" style={{ marginTop: 12 }}>
        <KV items={[['Dominante Frequenz', res.peaksHz[0] ? `${fmtN(res.peaksHz[0], 1)} Hz` : '–', 1], ['Ton', res.peaksHz[0] ? A.noteOf(res.peaksHz[0]) : '–']]} />
        <Table head={['Weitere Spitzen', 'Ton']} rows={res.peaksHz.slice(1).map((f) => [`${fmtN(f, 1)} Hz`, A.noteOf(f)])} />
      </div>
      <div className="row" style={{ marginTop: 10 }}><button className="btn" onClick={async () => download(await canvasBlob(res.canvas), baseName(a.file.name) + '-spektrogramm.png')}>PNG herunterladen</button><button className="btn ghost" onClick={a.reset}>Andere Datei</button></div>
    </>
  )
}
function Joiner() {
  const [items, setItems] = useState([])
  const spec = [{ k: 'gap', l: 'Pause dazwischen', t: 'range', v: 0, min: 0, max: 5, step: 0.1, unit: ' s' }, { k: 'x', l: 'Überblenden', t: 'range', v: 0, min: 0, max: 5, step: 0.1, unit: ' s', if: (o) => !o.gap }, BITS]
  const [o, set] = useForm(spec)
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const add = (fs) => run(async () => { const sr = items[0]?.buf.sr; const out = []; for (const f of fs) { const { buffer } = await A.decodeFile(f, sr || 48000); out.push({ file: f, buf: A.fromAB(buffer), id: Math.random() }) } setItems((x) => [...x, ...out]) })
  const mv = (i, d) => setItems((x) => { const a = [...x]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a })
  const go = () => run(async () => { await tick(); const r = A.concat(items.map((x) => x.buf), +o.gap, o.gap ? 0 : +o.x); setRes(A.encodeWav(r, +o.bits)) })
  return (
    <>
      <Drop multiple accept="audio/*,video/*" onFiles={add} small={items.length > 0} label={items.length ? 'Weitere Dateien hinzufügen' : 'Audiodateien ablegen (mehrere)'} />
      {items.length > 0 && <div className="box" style={{ marginTop: 12 }}>
        <div className="flist-rows">{items.map((x, i) => <div key={x.id} className="frow"><b>{i + 1}.</b><span className="grow">{x.file.name}</span><span className="note">{A.fmtTime(A.dur(x.buf))}</span><button className="btn sm ghost" disabled={!i} onClick={() => mv(i, -1)} aria-label="Nach oben"><ArrowUp size={14} /></button><button className="btn sm ghost" disabled={i === items.length - 1} onClick={() => mv(i, 1)} aria-label="Nach unten"><ArrowDown size={14} /></button><button className="btn sm ghost" onClick={() => setItems((a) => a.filter((y) => y !== x))} aria-label="Entfernen"><X size={14} /></button></div>)}</div>
        <p className="note">Gesamt ca. {A.fmtTime(items.reduce((s, x) => s + A.dur(x.buf), 0) + (items.length - 1) * (+o.gap || -(+o.x || 0)))}</p>
        <Form spec={spec} vals={o} set={set} />
        <RunBtn busy={busy} disabled={items.length < 2} onClick={go}>Zusammenfügen</RunBtn>
      </div>}
      <Err e={err} />
      <ResultAudio blob={res} name="zusammengefuegt.wav" />
    </>
  )
}

/* ── Generatoren ── */
function renderTone(sr, secs, build) { const off = new OfflineAudioContext(2, Math.ceil(sr * secs), sr); build(off, off.destination); return off.startRendering().then(A.fromAB) }
function Sweep() {
  const spec = [{ k: 'f0', l: 'Start (Hz)', t: 'number', v: 20 }, { k: 'f1', l: 'Ende (Hz)', t: 'number', v: 20000 }, { k: 'd', l: 'Dauer', t: 'range', v: 10, min: 1, max: 60, unit: ' s' }, { k: 'curve', l: 'Verlauf', t: 'radio', v: 'log', o: [['log', 'Logarithmisch'], ['lin', 'Linear']] }, { k: 'w', l: 'Wellenform', t: 'select', v: 'sine', o: [['sine', 'Sinus'], ['square', 'Rechteck'], ['triangle', 'Dreieck'], ['sawtooth', 'Sägezahn']] }, { k: 'vol', l: 'Lautstärke', t: 'range', v: 30, min: 1, max: 100, unit: ' %' }]
  const [o, set] = useForm(spec)
  const [live, setLive] = useState<any>(null)
  const [now, setNow] = useState(0)
  const { busy, run } = useRun()
  const build = (c, dest, t0 = 0) => { const osc = c.createOscillator(), g = c.createGain(); osc.type = o.w; const f0 = Math.max(1, +o.f0), f1 = Math.max(1, +o.f1); osc.frequency.setValueAtTime(f0, t0); if (o.curve === 'log') osc.frequency.exponentialRampToValueAtTime(f1, t0 + +o.d); else osc.frequency.linearRampToValueAtTime(f1, t0 + +o.d); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime((o.vol / 100) ** 2, t0 + 0.02); g.gain.setValueAtTime((o.vol / 100) ** 2, t0 + +o.d - 0.03); g.gain.linearRampToValueAtTime(0, t0 + +o.d); osc.connect(g).connect(dest); osc.start(t0); osc.stop(t0 + +o.d); return osc }
  const stop = () => { try { live?.osc.stop() } catch { /* */ } cancelAnimationFrame(live?.raf); setLive(null) }
  const play = () => { const c = A.audioCtx(); c.resume(); const t0 = c.currentTime + 0.05, osc = build(c, c.destination, t0); const st: Record<string, any> = { osc }; osc.onended = () => setLive(null); const loop = () => { setNow(c.currentTime - t0); st.raf = requestAnimationFrame(loop) }; loop(); setLive(st) }
  useEffect(() => () => { try { live?.osc.stop() } catch { /* */ } }, [live])
  const fAt = (t) => { t = Math.max(0, Math.min(1, t / o.d)); return o.curve === 'log' ? o.f0 * (o.f1 / o.f0) ** t : +o.f0 + (o.f1 - o.f0) * t }
  return (
    <div className="box timer-box">
      <div className="timer-big">{fmtN(live ? fAt(now) : +o.f0, 0)} <small style={{ fontSize: '0.4em' }}>Hz</small></div>
      <Form spec={spec} vals={o} set={set} />
      <div className="row" style={{ justifyContent: 'center' }}>
        {live ? <button className="btn p lg" onClick={stop}><Square size={16} /> Stopp</button> : <button className="btn p lg" onClick={play}><Play size={16} /> Abspielen</button>}
        <RunBtn busy={busy} onClick={() => run(async () => { const b = await renderTone(48000, +o.d, (c, d) => build(c, d)); download(A.encodeWav(b, 16), `sweep-${o.f0}-${o.f1}hz.wav`) })}>Als WAV speichern</RunBtn>
      </div>
      <p className="note">Leise anfangen – hohe Frequenzen können unangenehm sein.</p>
    </div>
  )
}
function Binaural() {
  const PRE = [['delta', 'Delta 2 Hz – Tiefschlaf', 2], ['theta', 'Theta 6 Hz – Meditation', 6], ['alpha', 'Alpha 10 Hz – Entspannung', 10], ['beta', 'Beta 18 Hz – Konzentration', 18], ['gamma', 'Gamma 40 Hz', 40]]
  const spec = [{ k: 'c', l: 'Trägerfrequenz', t: 'range', v: 200, min: 60, max: 600, unit: ' Hz' }, { k: 'b', l: 'Schwebung', t: 'range', v: 10, min: 0.5, max: 45, step: 0.5, unit: ' Hz' }, { k: 'vol', l: 'Lautstärke', t: 'range', v: 30, min: 1, max: 100, unit: ' %' }, { k: 'noise', l: 'Rosa Rauschen dazu', t: 'range', v: 0, min: 0, max: 100, unit: ' %' }, { k: 'min', l: 'Länge für WAV-Export', t: 'select', v: '5', o: [['1', '1 Minute'], ['5', '5 Minuten'], ['10', '10 Minuten']] }]
  const [o, set] = useForm(spec)
  const n = useRef<any>(null)
  const [on, setOn] = useState(false)
  const { busy, run } = useRun()
  const build = (c, dest) => {
    const L = c.createOscillator(), R = c.createOscillator(), m = c.createChannelMerger(2), g = c.createGain()
    L.frequency.value = o.c - o.b / 2; R.frequency.value = +o.c + o.b / 2; L.connect(m, 0, 0); R.connect(m, 0, 1); m.connect(g).connect(dest); g.gain.value = (o.vol / 100) ** 2 * 0.6
    let ns = null
    if (+o.noise) { ns = c.createBufferSource(); const len = c.sampleRate * 3, buf = c.createBuffer(2, len, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.05 } } ns.buffer = buf; ns.loop = true; const ng = c.createGain(); ng.gain.value = (o.noise / 100) ** 2; ns.connect(ng).connect(dest); ns.start() }
    L.start(); R.start()
    return { L, R, g, ns }
  }
  useEffect(() => { const x = n.current; if (!x) return; const t = A.audioCtx().currentTime; x.L.frequency.setTargetAtTime(o.c - o.b / 2, t, 0.05); x.R.frequency.setTargetAtTime(+o.c + o.b / 2, t, 0.05); x.g.gain.setTargetAtTime((o.vol / 100) ** 2 * 0.6, t, 0.05) }, [o])
  const stop = () => { const x = n.current; if (!x) return; const t = A.audioCtx().currentTime; x.g.gain.setTargetAtTime(0, t, 0.1); setTimeout(() => { try { x.L.stop(); x.R.stop(); x.ns?.stop() } catch { /* */ } }, 400); n.current = null; setOn(false) }
  useEffect(() => () => { try { n.current?.L.stop(); n.current?.R.stop(); n.current?.ns?.stop() } catch { /* */ } }, [])
  return (
    <div className="box timer-box">
      <div className="chips" style={{ justifyContent: 'center' }}>{PRE.map(([k, l, v]) => <button key={k} className={cx('chip', +o.b === v && 'on')} onClick={() => set('b', v)}>{l}</button>)}</div>
      <div className="note" style={{ fontSize: 15 }}>Links {fmtN(o.c - o.b / 2, 2)} Hz · Rechts {fmtN(+o.c + o.b / 2, 2)} Hz</div>
      <Form spec={spec} vals={o} set={set} />
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn p lg" onClick={() => { if (on) stop(); else { const c = A.audioCtx(); c.resume(); n.current = build(c, c.destination); setOn(true) } }}>{on ? <><Square size={16} /> Stopp</> : <><Play size={16} /> Abspielen</>}</button>
        <RunBtn busy={busy} onClick={() => run(async () => { const b = await renderTone(44100, o.min * 60, (c, d) => build(c, d)); const f = A.fade(b, 2, 2, 'cos'); download(A.encodeWav(f, 16), `binaural-${o.b}hz.wav`) })}>Als WAV speichern</RunBtn>
      </div>
      <p className="note">Nur mit Kopfhörern wirksam. Nicht beim Autofahren hören. Bei Epilepsie vorher ärztlich abklären.</p>
    </div>
  )
}
const DTMF = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], A: [697, 1633], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], B: [770, 1633], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], C: [852, 1633], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477], D: [941, 1633] }
function Dtmf() {
  const [num, setNum] = useState('0301234567')
  const [tone, setTone] = useState(120), [gap, setGap] = useState(80)
  const held = useRef<any>(null)
  const { busy, run } = useRun()
  const startKey = (k) => { const c = A.audioCtx(); c.resume(); const g = c.createGain(); g.gain.value = 0.2; g.connect(c.destination); const os = DTMF[k].map((f) => { const o = c.createOscillator(); o.frequency.value = f; o.connect(g); o.start(); return o }); held.current = { os, g } }
  const endKey = () => { const h = held.current; if (!h) return; const t = A.audioCtx().currentTime; h.g.gain.setTargetAtTime(0, t, 0.01); h.os.forEach((o) => o.stop(t + 0.05)); held.current = null }
  const digits = num.toUpperCase().split('').filter((d) => DTMF[d])
  const build = (c, dest, t0 = 0) => { digits.forEach((d, i) => { const s = t0 + (i * (tone + gap)) / 1000, g = c.createGain(); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.2, s + 0.004); g.gain.setValueAtTime(0.2, s + tone / 1000 - 0.004); g.gain.linearRampToValueAtTime(0, s + tone / 1000); g.connect(dest); DTMF[d].forEach((f) => { const o = c.createOscillator(); o.frequency.value = f; o.connect(g); o.start(s); o.stop(s + tone / 1000) }) }) }
  const total = (digits.length * (tone + gap)) / 1000
  return (
    <div className="split">
      <div className="box">
        <div className="dtmf">{Object.keys(DTMF).sort((a, b) => '123A456B789C*0#D'.indexOf(a) - '123A456B789C*0#D'.indexOf(b)).map((k) => <button key={k} className={cx('key', /[A-D]/.test(k) && 'mut')} onPointerDown={() => { startKey(k); setNum((n) => n + k) }} onPointerUp={endKey} onPointerLeave={endKey}>{k}</button>)}</div>
        <p className="note">Tasten gedrückt halten für einen Dauerton.</p>
      </div>
      <div className="box">
        <div className="form">
          <label className="wide">Nummer<input value={num} onChange={(e) => setNum(e.target.value)} /></label>
          <label><span className="lbl">Tondauer<span className="rv">{tone} ms</span></span><input type="range" min="40" max="500" value={tone} onChange={(e) => setTone(+e.target.value)} /></label>
          <label><span className="lbl">Pause<span className="rv">{gap} ms</span></span><input type="range" min="20" max="500" value={gap} onChange={(e) => setGap(+e.target.value)} /></label>
        </div>
        <div className="row">
          <button className="btn p" disabled={!digits.length} onClick={() => { const c = A.audioCtx(); c.resume(); build(c, c.destination, c.currentTime + 0.05) }}><Play size={15} /> Abspielen</button>
          <RunBtn busy={busy} disabled={!digits.length} onClick={() => run(async () => { const b = await renderTone(44100, total + 0.2, (c, d) => build(c, d, 0.1)); download(A.encodeWav(b, 16), `dtmf-${digits.join('').replace(/[*#]/g, '_')}.wav`) })}>Als WAV</RunBtn>
          <button className="btn ghost" onClick={() => setNum('')}>Leeren</button>
        </div>
        <Table head={['Taste', 'Tiefe Frequenz', 'Hohe Frequenz']} rows={[...new Set(digits)].slice(0, 16).map((d) => [d, DTMF[d][0] + ' Hz', DTMF[d][1] + ' Hz'])} />
      </div>
    </div>
  )
}

/* ── Video ── */
function useVideo() {
  const [st, setSt] = useState<any>({})
  const { err, run } = useRun()
  const load = (fs) => run(async () => { const f = fs[0]; const v = await loadVideo(f); setSt({ file: f, url: v.src, w: v.videoWidth, h: v.videoHeight, d: v.duration, el: v }) })
  return { ...st, err, load, reset: () => setSt({}) }
}
function VideoDrop({ v, children }: any) {
  if (!v.file) return <><Drop accept="video/*" onFiles={v.load} label="Video ablegen (MP4, WebM, MOV …)" /><Err e={v.err} /></>
  return children
}
function VideoHead({ v, vref, overlay }: any) {
  return (
    <div className="box">
      <div className="io-head"><b style={{ color: 'var(--ink)' }}>{v.file.name}</b><span className="sp" /><span className="pill">{v.w}×{v.h} · {A.fmtTime(v.d, false)} · {fmtBytes(v.file.size)}</span><button className="btn sm ghost" onClick={v.reset}>Anderes Video</button></div>
      <div className="vid-wrap"><video ref={vref} src={v.url} controls playsInline style={{ width: '100%', maxHeight: '52vh', background: '#000', borderRadius: 8, display: 'block' }} />{overlay}</div>
    </div>
  )
}
const FMT_OPTS = () => { const o = [['auto', 'Automatisch']]; if (A.pickMime('video', 'webm').includes('webm')) o.push(['webm', 'WebM']); if (A.pickMime('video', 'mp4').includes('mp4')) o.push(['mp4', 'MP4']); return o }
const even = (x) => Math.max(2, Math.round(x / 2) * 2)
const VOPS = {
  trim: { f: () => [], fn: (v, o, r) => ({ w: v.w, h: v.h, start: r[0], end: r[1] }), range: 1 },
  crop: { f: () => [{ k: 'ar', l: 'Format', t: 'select', v: '9:16', o: [['1:1', '1:1 Quadrat'], ['9:16', '9:16 Story/Reel'], ['4:5', '4:5 Hochformat'], ['16:9', '16:9 Quer'], ['4:3', '4:3'], ['21:9', '21:9 Kino']] }, { k: 'x', l: 'Position horizontal', t: 'range', v: 50, min: 0, max: 100, unit: ' %' }, { k: 'y', l: 'Position vertikal', t: 'range', v: 50, min: 0, max: 100, unit: ' %' }, { k: 'max', l: 'Max. Kantenlänge', t: 'select', v: '1920', o: [['0', 'Original'], ['1920', '1920 px'], ['1280', '1280 px'], ['1080', '1080 px'], ['720', '720 px']] }],
    box: (v, o) => { const [a, b] = o.ar.split(':').map(Number), r = a / b; let cw = v.w, ch = v.w / r; if (ch > v.h) { ch = v.h; cw = v.h * r } return { x: (v.w - cw) * (o.x / 100), y: (v.h - ch) * (o.y / 100), cw, ch } },
    fn: (v, o) => { const b = VOPS.crop.box(v, o); const s = +o.max ? Math.min(1, +o.max / Math.max(b.cw, b.ch)) : 1; return { w: even(b.cw * s), h: even(b.ch * s), draw: (g, el, w, h) => g.drawImage(el, b.x, b.y, b.cw, b.ch, 0, 0, w, h) } } },
  compress: { f: () => [{ k: 'q', l: 'Qualität', t: 'select', v: 'mid', o: [['high', 'Hoch (wenig kleiner)'], ['mid', 'Mittel (empfohlen)'], ['low', 'Klein (sichtbar schlechter)'], ['tiny', 'Sehr klein']] }, { k: 'res', l: 'Max. Höhe', t: 'select', v: '720', o: [['0', 'Original'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']] }, { k: 'fps', l: 'Bildrate', t: 'select', v: '30', o: [['60', '60'], ['30', '30'], ['24', '24'], ['15', '15']] }, { k: 'ab', l: 'Audio', t: 'select', v: '96', o: [['0', 'Entfernen'], ['64', '64 kbit/s'], ['96', '96 kbit/s'], ['128', '128 kbit/s']] }],
    fn: (v, o) => { const s = +o.res ? Math.min(1, +o.res / Math.min(v.w, v.h)) : 1, w = even(v.w * s), h = even(v.h * s), px = w * h * +o.fps; const bpp = { high: 0.1, mid: 0.06, low: 0.035, tiny: 0.02 }[o.q]; return { w, h, fps: +o.fps, vbr: Math.round(px * bpp), audio: +o.ab > 0, abr: +o.ab * 1000 } } },
  resize: { f: () => [{ k: 'h', l: 'Zielgröße (kürzere Seite)', t: 'select', v: '720', o: [['2160', '2160 (4K)'], ['1440', '1440'], ['1080', '1080'], ['720', '720'], ['480', '480'], ['360', '360'], ['240', '240'], ['custom', 'Eigene Breite']] }, { k: 'cw', l: 'Breite (px)', t: 'number', v: 640, if: (o) => o.h === 'custom' }, { k: 'br', l: 'Bitrate', t: 'select', v: '0', o: [['0', 'Automatisch'], ['1', '1 Mbit/s'], ['2.5', '2,5 Mbit/s'], ['5', '5 Mbit/s'], ['8', '8 Mbit/s']] }],
    fn: (v, o) => { const s = o.h === 'custom' ? +o.cw / v.w : +o.h / Math.min(v.w, v.h); return { w: even(v.w * s), h: even(v.h * s), vbr: +o.br ? o.br * 1e6 : undefined } } },
  mute: { f: () => [], fn: (v) => ({ w: v.w, h: v.h, audio: false }) },
  rotate: { f: () => [{ k: 'r', l: 'Drehen', t: 'radio', v: '90', o: [['0', '0°'], ['90', '90° rechts'], ['180', '180°'], ['270', '90° links']] }, { k: 'fh', l: 'Horizontal spiegeln', t: 'check' }, { k: 'fv', l: 'Vertikal spiegeln', t: 'check' }],
    fn: (v, o) => { const r = +o.r, sw = r % 180 ? v.h : v.w, sh = r % 180 ? v.w : v.h; return { w: even(sw), h: even(sh), draw: (g, el, w, h) => { g.save(); g.translate(w / 2, h / 2); g.rotate((r * Math.PI) / 180); g.scale(o.fh ? -1 : 1, o.fv ? -1 : 1); g.drawImage(el, -v.w / 2, -v.h / 2, v.w, v.h); g.restore() } } } },
  speed: { f: () => [{ k: 's', l: 'Geschwindigkeit', t: 'range', v: 2, min: 0.25, max: 4, step: 0.25, unit: ' ×' }, { k: 'mute', l: 'Ton entfernen', t: 'check' }], fn: (v, o) => ({ w: v.w, h: v.h, rate: +o.s, audio: !o.mute }) },
  convert: { f: () => [{ k: 'br', l: 'Videobitrate', t: 'select', v: '0', o: [['0', 'Automatisch'], ['1', '1 Mbit/s'], ['2.5', '2,5 Mbit/s'], ['5', '5 Mbit/s'], ['10', '10 Mbit/s']] }], fn: (v, o) => ({ w: even(v.w), h: even(v.h), vbr: +o.br ? o.br * 1e6 : undefined }) },
}
function VideoProc({ def }: any) {
  const op = VOPS[def.vop]
  const v = useVideo()
  const spec = useMemo(() => [...op.f(), { k: 'fmt', l: 'Ausgabeformat', t: 'select', v: def.vop === 'convert' ? (FMT_OPTS().find((x) => x[0] === 'mp4') ? 'mp4' : 'webm') : 'auto', o: FMT_OPTS() }], [op, def.vop])
  const [o, set] = useForm(spec, [def.slug])
  const [range, setRange] = useState([0, 0])
  const [prog, setProg] = useState<any>(null)
  const [res, setRes] = useState<any>(null)
  const vref = useRef<any>(null), abort = useRef<any>(null)
  const { busy, err, run } = useRun()
  useEffect(() => { if (v.d) { setRange([0, v.d]); setRes(null) } }, [v.d])
  const go = () => run(async () => {
    setRes(null); setProg(0); abort.current = new AbortController(); vref.current?.pause()
    const cfg = op.fn(v, o, range)
    const mime = A.pickMime('video', o.fmt)
    if (!mime) throw new Error('Dieser Browser kann keine Videos aufnehmen (MediaRecorder fehlt).')
    try {
      const blob = await recordVideo(v.file, { draw: (g, el, w, h) => g.drawImage(el, 0, 0, w, h), start: range[0], end: range[1] || v.d, ...cfg, mime, onProgress: setProg, signal: abort.current.signal })
      setRes({ blob, name: `${baseName(v.file.name)}-${def.vop}.${A.mimeExt(mime)}` })
    } finally { setProg(null) }
  })
  const cropBox = def.vop === 'crop' && v.w ? op.box(v, o) : null
  const len = ((range[1] || v.d) - range[0]) / (op.fn(v, o, range).rate || 1)
  return (
    <VideoDrop v={v}>
      <VideoHead v={v} vref={vref} overlay={cropBox && (() => { const x1 = (cropBox.x / v.w) * 100, y1 = (cropBox.y / v.h) * 100, x2 = x1 + (cropBox.cw / v.w) * 100, y2 = y1 + (cropBox.ch / v.h) * 100; return <>{[[0, 0, 100, y1], [0, y2, 100, 100 - y2], [0, y1, x1, y2 - y1], [x2, y1, 100 - x2, y2 - y1]].map(([l, t, w, h], k) => <div key={k} className="crop-dim" style={{ left: `${l}%`, top: `${t}%`, width: `${w}%`, height: `${h}%` }} />)}<div className="crop-ov" style={{ left: `${x1}%`, top: `${y1}%`, width: `${x2 - x1}%`, height: `${y2 - y1}%` }} /></> })()} />
      <div className="box">
        {(op.range || def.vop === 'speed' || def.vop === 'compress' || def.vop === 'convert') && <div className="form">
          <label>Start<div className="row"><input value={A.fmtTime(range[0])} onChange={(e) => { const t = tIn(e.target.value); if (isFinite(t)) setRange([Math.max(0, Math.min(t, range[1])), range[1]]) }} /><button className="btn sm" onClick={() => setRange([vref.current.currentTime, Math.max(range[1], vref.current.currentTime)])}>Aktuelle Stelle</button></div></label>
          <label>Ende<div className="row"><input value={A.fmtTime(range[1])} onChange={(e) => { const t = tIn(e.target.value); if (isFinite(t)) setRange([range[0], Math.min(v.d, Math.max(t, range[0]))]) }} /><button className="btn sm" onClick={() => setRange([Math.min(range[0], vref.current.currentTime), vref.current.currentTime])}>Aktuelle Stelle</button></div></label>
        </div>}
        <Form spec={spec} vals={o} set={set} />
        <div className="row">
          <RunBtn busy={busy} onClick={go}>Video erstellen</RunBtn>
          {busy && <button className="btn ghost" onClick={() => abort.current?.abort()}>Abbrechen</button>}
          <span className="note">Dauert ca. {A.fmtTime(len, false)} (Echtzeit-Kodierung). Tab dabei geöffnet lassen.</span>
        </div>
        <Progress p={prog} />
      </div>
      <Err e={err} />
      {res && <ResultAudio blob={res.blob} name={res.name} extra={<p className="note" style={{ marginTop: 8 }}>{fmtBytes(v.file.size)} → {fmtBytes(res.blob.size)} ({res.blob.size < v.file.size ? '−' : '+'}{Math.abs(Math.round((1 - res.blob.size / v.file.size) * 100))} %)</p>} />}
    </VideoDrop>
  )
}
async function sniffVideo(file) {
  const head = new Uint8Array(await file.slice(0, 2 ** 20).arrayBuffer()), tail = new Uint8Array(await file.slice(Math.max(0, file.size - 2 ** 20)).arrayBuffer())
  const s = new TextDecoder('latin1').decode(head) + new TextDecoder('latin1').decode(tail)
  const find = (m) => Object.entries(m).filter(([k]) => s.includes(k)).map(([, v]) => v)
  const vc = find({ avc1: 'H.264 (AVC)', hvc1: 'H.265 (HEVC)', hev1: 'H.265 (HEVC)', av01: 'AV1', vp09: 'VP9', V_VP9: 'VP9', V_VP8: 'VP8', V_AV1: 'AV1', 'V_MPEG4/ISO/AVC': 'H.264 (AVC)', mp4v: 'MPEG-4 Part 2', apcn: 'ProRes', apch: 'ProRes HQ' })
  const ac = find({ mp4a: 'AAC', A_OPUS: 'Opus', Opus: 'Opus', A_VORBIS: 'Vorbis', A_AAC: 'AAC', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', fLaC: 'FLAC', lpcm: 'PCM' })
  const box = s.slice(4, 8) === 'ftyp' ? `MP4/MOV (${s.slice(8, 12).trim()})` : head[0] === 0x1a && head[1] === 0x45 ? (s.includes('webm') ? 'WebM' : 'Matroska (MKV)') : s.slice(0, 4) === 'RIFF' ? 'AVI' : '–'
  return { box, vc: [...new Set(vc)].join(', ') || '–', ac: [...new Set(ac)].join(', ') || '–' }
}
function VideoInspector() {
  const v = useVideo()
  const [info, setInfo] = useState<any>(null)
  const [frames, setFrames] = useState([])
  useEffect(() => {
    if (!v.file) return
    let dead = false; setInfo(null); setFrames([])
    ;(async () => {
      const sn = await sniffVideo(v.file)
      const el = await loadVideo(v.file)
      let fps = null
      if (el.requestVideoFrameCallback) {
        const ts = []; await new Promise<any>((res) => { const cb = (_, m) => { ts.push(m.mediaTime); if (ts.length < 12) el.requestVideoFrameCallback(cb); else res(undefined) }; el.requestVideoFrameCallback(cb); el.play().catch(res); setTimeout(res, 2000) }); el.pause()
        const d = ts.slice(1).map((t, i) => t - ts[i]).filter((x) => x > 0).sort((a, b) => a - b); if (d.length) fps = 1 / d[Math.floor(d.length / 2)]
      }
      const fr = []; for (let i = 0; i < 4; i++) { const c = await grab(el, (v.d * (i + 0.5)) / 4, 320, Math.round((320 * v.h) / v.w)); fr.push(c.toDataURL('image/jpeg', 0.8)) }
      const au = hasAudio(el)
      if (!dead) { setInfo({ ...sn, fps, au }); setFrames(fr) }
    })().catch((e) => !dead && setInfo({ error: e.message }))
    return () => { dead = true }
  }, [v.file]) // eslint-disable-line
  const g = (a, b) => { while (b) [a, b] = [b, a % b]; return a }
  if (!v.file) return <VideoDrop v={v} />
  return (
    <VideoDrop v={v}>
      <VideoHead v={v} />
      <div className="split">
        <KV items={[['Dauer', A.fmtTime(v.d), 1], ['Auflösung', `${v.w} × ${v.h}`], ['Seitenverhältnis', v.w ? `${v.w / g(v.w, v.h)}:${v.h / g(v.w, v.h)}` : '–'], ['Container', info?.box || '…'], ['Video-Codec', info?.vc || '…'], ['Audio-Codec', info?.ac || '…'], ['Bildrate (gemessen)', info?.fps ? `≈ ${fmtN(info.fps, 2)} fps` : info ? '–' : '…'], ['Gesamt-Bitrate', `≈ ${fmtN((v.file.size * 8) / v.d / 1e6, 2)} Mbit/s`], ['Dateigröße', fmtBytes(v.file.size)], ['MIME-Typ', v.file.type || '–'], ['Geändert', new Date(v.file.lastModified).toLocaleString('de-DE')]]} />
        <div className="thumbs4">{frames.map((f, i) => <figure key={i}><img src={f} alt="" /><figcaption>{A.fmtTime((v.d * (i + 0.5)) / 4, false)}</figcaption></figure>)}</div>
      </div>
    </VideoDrop>
  )
}
function VideoFrames() {
  const v = useVideo()
  const spec = [{ k: 'mode', l: 'Modus', t: 'radio', v: 'count', o: [['count', 'Anzahl Bilder'], ['every', 'Alle X Sekunden'], ['all', 'Jedes Bild (Bildrate)']] }, { k: 'n', l: 'Anzahl', t: 'number', v: 12, min: 1, max: 500, if: (o) => o.mode === 'count' }, { k: 'sec', l: 'Intervall (s)', t: 'number', v: 1, step: 0.1, if: (o) => o.mode === 'every' }, { k: 'fps', l: 'Bilder pro Sekunde', t: 'number', v: 10, if: (o) => o.mode === 'all' }, { k: 'fmt', l: 'Format', t: 'select', v: 'image/jpeg', o: [['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']] }, { k: 'scale', l: 'Größe', t: 'select', v: '1', o: [['1', 'Original'], ['0.5', '50 %'], ['0.25', '25 %']] }]
  const [o, set] = useForm(spec)
  const [out, setOut] = useState([])
  const [prog, setProg] = useState<any>(null)
  const vref = useRef<any>(null)
  const { busy, err, run } = useRun()
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[o.fmt]
  const one = async () => { const el = vref.current; el.pause(); const c = document.createElement('canvas'); c.width = el.videoWidth; c.height = el.videoHeight; c.getContext('2d').drawImage(el, 0, 0); download(await canvasBlob(c, o.fmt, 0.92), `${baseName(v.file.name)}-${A.fmtTime(el.currentTime).replace(/[:,]/g, '-')}.${ext}`) }
  const many = () => run(async () => {
    const times = o.mode === 'count' ? Array.from({ length: Math.min(500, +o.n) }, (_, i) => (v.d * (i + 0.5)) / o.n) : Array.from({ length: Math.min(1000, Math.floor(v.d / (o.mode === 'every' ? +o.sec : 1 / o.fps)) + 1) }, (_, i) => i * (o.mode === 'every' ? +o.sec : 1 / o.fps)).filter((t) => t < v.d)
    if (times.length > 1000) throw new Error('Zu viele Bilder – bitte Intervall vergrößern.')
    const el = await loadVideo(v.file), res = []
    for (let i = 0; i < times.length; i++) { setProg(i / times.length); const c = await grab(el, times[i], even(v.w * o.scale), even(v.h * o.scale)); res.push({ t: times[i], blob: await canvasBlob(c, o.fmt, 0.9), url: i < 60 ? c.toDataURL('image/jpeg', 0.6) : null }) }
    setProg(null); setOut(res)
  })
  return (
    <VideoDrop v={v}>
      <VideoHead v={v} vref={vref} />
      <div className="box">
        <div className="row" style={{ marginBottom: 12 }}><button className="btn p" onClick={one}>Aktuelles Bild speichern</button><span className="note">Video an die gewünschte Stelle spulen und pausieren.</span></div>
        <Form spec={spec} vals={o} set={set} />
        <RunBtn busy={busy} onClick={many}>Bilder extrahieren</RunBtn>
        <Progress p={prog} />
      </div>
      <Err e={err} />
      {out.length > 0 && <div className="box">
        <div className="io-head">{out.length} Bilder<span className="sp" /><button className="btn p sm" onClick={() => zipAndDownload(out.map((x, i) => ({ name: `${String(i + 1).padStart(4, '0')}_${x.t.toFixed(2)}s.${ext}`, data: x.blob })), `${baseName(v.file.name)}-frames.zip`)}>Alle als ZIP</button></div>
        <div className="thumbs4 many">{out.filter((x) => x.url).map((x, i) => <figure key={i} {...press(() => download(x.blob, `frame-${x.t.toFixed(2)}s.${ext}`), `Standbild bei ${A.fmtTime(x.t)} speichern`)}><img src={x.url} alt="" /><figcaption>{A.fmtTime(x.t)}</figcaption></figure>)}</div>
      </div>}
    </VideoDrop>
  )
}
function VideoThumbs() {
  const v = useVideo()
  const spec = [{ k: 'cols', l: 'Spalten', t: 'range', v: 4, min: 1, max: 10 }, { k: 'rows', l: 'Zeilen', t: 'range', v: 4, min: 1, max: 12 }, { k: 'w', l: 'Gesamtbreite', t: 'select', v: '1920', o: ['1280', '1920', '2560', '3840'] }, { k: 'gap', l: 'Abstand', t: 'range', v: 8, min: 0, max: 40, unit: ' px' }, { k: 'bg', l: 'Hintergrund', t: 'color', v: '#111111' }, { k: 'ts', l: 'Zeitstempel', t: 'check', v: true }, { k: 'head', l: 'Kopfzeile mit Infos', t: 'check', v: true }, { k: 'fmt', l: 'Format', t: 'select', v: 'image/jpeg', o: [['image/jpeg', 'JPG'], ['image/png', 'PNG']] }]
  const [o, set] = useForm(spec)
  const [res, setRes] = useState<any>(null)
  const [prog, setProg] = useState<any>(null)
  const { busy, err, run } = useRun()
  const go = () => run(async () => {
    const C = +o.cols, R = +o.rows, W = +o.w, G = +o.gap, tw = (W - G * (C + 1)) / C, th = (tw * v.h) / v.w, head = o.head ? 70 : 0
    const c = document.createElement('canvas'); c.width = W; c.height = Math.round(head + G + R * (th + G)); const g = c.getContext('2d'); g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height)
    const light = parseInt(o.bg.slice(1, 3), 16) > 140, ink = light ? '#111' : '#eee'
    if (o.head) { g.fillStyle = ink; g.font = '600 22px Hanken Grotesk Variable, sans-serif'; g.fillText(v.file.name, G + 4, 32); g.font = '16px Hanken Grotesk Variable, sans-serif'; g.globalAlpha = 0.7; g.fillText(`${v.w}×${v.h} · ${A.fmtTime(v.d, false)} · ${fmtBytes(v.file.size)}`, G + 4, 56); g.globalAlpha = 1 }
    const el = await loadVideo(v.file), n = C * R
    for (let i = 0; i < n; i++) {
      setProg(i / n); const t = (v.d * (i + 0.5)) / n; await seek(el, t)
      const x = G + (i % C) * (tw + G), y = head + G + Math.floor(i / C) * (th + G)
      g.drawImage(el, x, y, tw, th)
      if (o.ts) { const s = A.fmtTime(t, false); g.font = `600 ${Math.max(11, Math.round(tw / 14))}px Hanken Grotesk Variable, sans-serif`; const m = g.measureText(s).width; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + tw - m - 14, y + th - 26, m + 10, 20); g.fillStyle = '#fff'; g.fillText(s, x + tw - m - 9, y + th - 11) }
    }
    setProg(null); setRes({ c, url: c.toDataURL('image/jpeg', 0.85) })
  })
  return (
    <VideoDrop v={v}>
      <VideoHead v={v} />
      <div className="box"><Form spec={spec} vals={o} set={set} /><RunBtn busy={busy} onClick={go}>Vorschaubilder erstellen</RunBtn><Progress p={prog} /></div>
      <Err e={err} />
      {res && <><img src={res.url} alt="Vorschau-Raster" style={{ width: '100%', borderRadius: 8 }} /><div className="row" style={{ marginTop: 10 }}><button className="btn p" onClick={async () => download(await canvasBlob(res.c, o.fmt, 0.9), `${baseName(v.file.name)}-vorschau.${o.fmt === 'image/png' ? 'png' : 'jpg'}`)}>Herunterladen</button></div></>}
    </VideoDrop>
  )
}
function encodeGif(frames, w, h, delay, loop = 0, onProgress?) {
  const gif = GIFEncoder()
  frames.forEach((f, i) => { const data = f.getContext('2d').getImageData(0, 0, w, h).data; const pal = quantize(data, 256, { format: 'rgb444' }); gif.writeFrame(applyPalette(data, pal, 'rgb444'), w, h, { palette: pal, delay: Array.isArray(delay) ? delay[i] : delay, repeat: loop }); onProgress?.(i / frames.length) })
  gif.finish(); return new Blob([gif.bytes()], { type: 'image/gif' })
}
function VideoToGif() {
  const v = useVideo()
  const spec = [{ k: 'fps', l: 'Bilder pro Sekunde', t: 'range', v: 10, min: 2, max: 25 }, { k: 'w', l: 'Breite', t: 'range', v: 480, min: 120, max: 960, step: 20, unit: ' px' }, { k: 'speed', l: 'Tempo', t: 'select', v: '1', o: [['0.5', '0,5 ×'], ['1', 'Normal'], ['1.5', '1,5 ×'], ['2', '2 ×']] }, { k: 'loop', l: 'Endlosschleife', t: 'check', v: true }, { k: 'boom', l: 'Boomerang (vor und zurück)', t: 'check' }]
  const [o, set] = useForm(spec)
  const [range, setRange] = useState([0, 0])
  const [res, setRes] = useState<any>(null)
  const [prog, setProg] = useState<any>(null)
  const vref = useRef<any>(null)
  const { busy, err, run } = useRun()
  useEffect(() => { if (v.d) setRange([0, Math.min(v.d, 5)]) }, [v.d])
  const n = Math.ceil((range[1] - range[0]) * o.fps)
  const go = () => run(async () => {
    if (n > 600) throw new Error('Zu viele Bilder – Ausschnitt kürzen oder Bildrate senken.')
    const w = Math.round(+o.w), h = Math.round((w * v.h) / v.w), el = await loadVideo(v.file), frames = []
    for (let i = 0; i < n; i++) { setProg((i / n) * 0.6); frames.push(await grab(el, range[0] + i / o.fps, w, h)) }
    const seq = o.boom ? [...frames, ...frames.slice(1, -1).reverse()] : frames
    await tick()
    const blob = encodeGif(seq, w, h, Math.round(1000 / o.fps / o.speed), o.loop ? 0 : -1, (p) => setProg(0.6 + p * 0.4))
    setProg(null); setRes({ blob, url: URL.createObjectURL(blob) })
  })
  return (
    <VideoDrop v={v}>
      <VideoHead v={v} vref={vref} />
      <div className="box">
        <div className="form">
          <label>Start<div className="row"><input value={A.fmtTime(range[0])} onChange={(e) => { const t = tIn(e.target.value); if (isFinite(t)) setRange([t, Math.max(t, range[1])]) }} /><button className="btn sm" onClick={() => { const t = vref.current.currentTime; setRange([t, Math.min(v.d, Math.max(range[1], t + 1))]) }}>Aktuelle Stelle</button></div></label>
          <label>Ende<div className="row"><input value={A.fmtTime(range[1])} onChange={(e) => { const t = tIn(e.target.value); if (isFinite(t)) setRange([range[0], Math.min(v.d, t)]) }} /><button className="btn sm" onClick={() => setRange([range[0], vref.current.currentTime])}>Aktuelle Stelle</button></div></label>
        </div>
        <Form spec={spec} vals={o} set={set} />
        <div className="row"><RunBtn busy={busy} onClick={go}>GIF erstellen</RunBtn><span className="note">{n} Bilder{n > 150 ? ' – große Datei zu erwarten' : ''}</span></div>
        <Progress p={prog} />
      </div>
      <Err e={err} />
      {res && <div className="box result-box"><div className="io-head">GIF<span className="sp" /><span className="pill">{fmtBytes(res.blob.size)}</span></div><img src={res.url} alt="GIF" style={{ maxWidth: '100%', borderRadius: 6 }} /><div className="row" style={{ marginTop: 10 }}><button className="btn p" onClick={() => download(res.blob, baseName(v.file.name) + '.gif')}>GIF herunterladen</button></div></div>}
    </VideoDrop>
  )
}
export function GifMaker() {
  const [imgs, setImgs] = useState([])
  const spec = [{ k: 'delay', l: 'Anzeigedauer pro Bild', t: 'range', v: 500, min: 20, max: 3000, step: 10, unit: ' ms' }, { k: 'w', l: 'Breite', t: 'range', v: 480, min: 100, max: 1200, step: 10, unit: ' px' }, { k: 'fit', l: 'Einpassen', t: 'select', v: 'cover', o: [['cover', 'Füllen (zuschneiden)'], ['contain', 'Einpassen (Rand)']] }, { k: 'ar', l: 'Format', t: 'select', v: 'first', o: [['first', 'Wie erstes Bild'], ['1', '1:1'], ['1.7778', '16:9'], ['0.8', '4:5']] }, { k: 'bg', l: 'Randfarbe', t: 'color', v: '#ffffff', if: (o) => o.fit === 'contain' }, { k: 'loop', l: 'Endlosschleife', t: 'check', v: true }]
  const [o, set] = useForm(spec)
  const [res, setRes] = useState<any>(null)
  const { busy, err, run } = useRun()
  const add = (fs) => run(async () => { const out = []; for (const f of fs) { const url = URL.createObjectURL(f); out.push({ f, url, img: await loadImage(url), id: Math.random() }) } setImgs((x) => [...x, ...out]) })
  const mv = (i, d) => setImgs((x) => { const a = [...x]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a })
  const go = () => run(async () => {
    const f0 = imgs[0].img, ar = o.ar === 'first' ? f0.width / f0.height : +o.ar, w = Math.round(+o.w), h = Math.round(w / ar)
    const frames = imgs.map(({ img }) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = o.bg; g.fillRect(0, 0, w, h); const s = (o.fit === 'cover' ? Math.max : Math.min)(w / img.width, h / img.height); g.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s); return c })
    await tick(); const blob = encodeGif(frames, w, h, +o.delay, o.loop ? 0 : -1); setRes({ blob, url: URL.createObjectURL(blob) })
  })
  return (
    <>
      <Drop multiple accept="image/*" onFiles={add} small={imgs.length > 0} label={imgs.length ? 'Weitere Bilder hinzufügen' : 'Bilder ablegen (mehrere)'} />
      {imgs.length > 0 && <div className="box" style={{ marginTop: 12 }}>
        <div className="thumbs4 many">{imgs.map((x, i) => <figure key={x.id}><img src={x.url} alt="" /><figcaption><button className="btn sm ghost" disabled={!i} onClick={() => mv(i, -1)} aria-label="Nach vorne">‹</button>{i + 1}<button className="btn sm ghost" disabled={i === imgs.length - 1} onClick={() => mv(i, 1)} aria-label="Nach hinten">›</button><button className="btn sm ghost" onClick={() => setImgs((a) => a.filter((y) => y !== x))} aria-label="Entfernen"><X size={12} /></button></figcaption></figure>)}</div>
        <Form spec={spec} vals={o} set={set} />
        <RunBtn busy={busy} disabled={imgs.length < 2} onClick={go}>GIF erstellen</RunBtn>
      </div>}
      <Err e={err} />
      {res && <div className="box result-box"><div className="io-head">GIF<span className="sp" /><span className="pill">{fmtBytes(res.blob.size)}</span></div><img src={res.url} alt="GIF" style={{ maxWidth: '100%', borderRadius: 6 }} /><div className="row" style={{ marginTop: 10 }}><button className="btn p" onClick={() => download(res.blob, 'animation.gif')}>GIF herunterladen</button></div></div>}
    </>
  )
}

/* ── Aufnahme ── */
function useRecorder() {
  const [st, setSt] = useState('idle')
  const [t, setT] = useState(0)
  const [blob, setBlob] = useState<any>(null)
  const r = useRef<any>({})
  useEffect(() => { if (st !== 'rec') return; const i = setInterval(() => setT((x) => x + 0.25), 250); return () => clearInterval(i) }, [st])
  const start = (stream, kind, fmt = 'auto', extraStop?) => {
    const mime = A.pickMime(kind, fmt); const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); const chunks = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    rec.onstop = async () => { stream.getTracks().forEach((x) => x.stop()); extraStop?.(); const ms = r.current.acc + (r.current.paused ? 0 : performance.now() - r.current.t0); setBlob(await A.fixDuration(new Blob(chunks, { type: (rec.mimeType || mime).split(';')[0] }), ms)); setSt('done') }
    stream.getTracks().forEach((tr) => { tr.onended = () => rec.state !== 'inactive' && rec.stop() })
    rec.start(1000); r.current = { rec, stream, t0: performance.now(), acc: 0, paused: false }; setBlob(null); setT(0); setSt('rec')
  }
  const stop = () => { const rec = r.current.rec; if (rec && rec.state !== 'inactive') rec.stop() }
  const pause = () => { const rec = r.current.rec; const c = r.current; if (rec?.state === 'recording') { rec.pause(); c.acc += performance.now() - c.t0; c.paused = true; setSt('paused') } else if (rec?.state === 'paused') { rec.resume(); c.t0 = performance.now(); c.paused = false; setSt('rec') } }
  useEffect(() => () => { try { r.current.rec?.state !== 'inactive' && r.current.rec?.stop(); r.current.stream?.getTracks().forEach((x) => x.stop()) } catch { /* */ } }, [])
  return { st, t, blob, start, stop, pause, reset: () => { setBlob(null); setSt('idle') } }
}
const RecTime = ({ t, st }: any) => <div className={cx('rec-time', st === 'rec' && 'live')}><Circle size={12} fill="currentColor" /> {A.fmtTime(t, false)}{st === 'paused' && ' · pausiert'}</div>
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
function ScreenRec() {
  const [o, set] = useForm([{ k: 'sys', l: 'Systemton / Tab-Ton aufnehmen', t: 'check', v: true }, { k: 'mic', l: 'Mikrofon dazumischen', t: 'check' }, { k: 'fps', l: 'Bildrate', t: 'select', v: '30', o: ['15', '30', '60'] }, { k: 'fmt', l: 'Format', t: 'select', v: 'auto', o: FMT_OPTS() }])
  const R = useRecorder(), pv = useRef<any>(null)
  const [err, setErr] = useState<any>(null)
  const ok = !!navigator.mediaDevices?.getDisplayMedia
  const start = async () => {
    setErr(null)
    try {
      const disp = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: +o.fps }, audio: o.sys })
      let mic = null, stopExtra
      if (o.mic) mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } }).catch(() => { toast('Mikrofon nicht verfügbar – nehme ohne auf.'); return null })
      const tracks = [...disp.getVideoTracks()]
      const auds = [disp, mic].filter((s) => s?.getAudioTracks().length)
      if (auds.length > 1) { const ac = A.audioCtx(); await ac.resume(); const dst = ac.createMediaStreamDestination(); const srcs = auds.map((s) => { const n = ac.createMediaStreamSource(s); n.connect(dst); return n }); tracks.push(...dst.stream.getAudioTracks()); stopExtra = () => { srcs.forEach((n) => n.disconnect()); mic?.getTracks().forEach((x) => x.stop()) } }
      else if (auds.length) tracks.push(...auds[0].getAudioTracks())
      const stream = new MediaStream(tracks)
      disp.getVideoTracks()[0].onended = () => R.stop()
      pv.current.srcObject = disp; pv.current.play()
      R.start(stream, 'video', o.fmt, () => { disp.getTracks().forEach((x) => x.stop()); stopExtra?.(); if (pv.current) pv.current.srcObject = null })
    } catch (e) { if (e.name !== 'NotAllowedError') setErr(e) }
  }
  if (!ok) return <Err e="Bildschirmaufnahme wird von diesem Browser nicht unterstützt (auf Smartphones meist nicht verfügbar)." />
  return (
    <>
      <div className="box">
        {R.st === 'idle' || R.st === 'done' ? <><Form spec={[{ k: 'sys', l: 'Systemton / Tab-Ton aufnehmen', t: 'check' }, { k: 'mic', l: 'Mikrofon dazumischen', t: 'check' }, { k: 'fps', l: 'Bildrate', t: 'select', o: ['15', '30', '60'] }, { k: 'fmt', l: 'Format', t: 'select', o: FMT_OPTS() }]} vals={o} set={set} /><button className="btn p lg" onClick={start}><Monitor size={16} /> Aufnahme starten</button><p className="note">Der Browser fragt, welcher Bildschirm, welches Fenster oder welcher Tab geteilt wird. Systemton gibt es je nach Browser nur bei Tabs oder ganzen Bildschirmen.</p></>
          : <div className="row"><RecTime t={R.t} st={R.st} /><button className="btn" onClick={R.pause}>{R.st === 'paused' ? <><Play size={15} /> Weiter</> : <><Pause size={15} /> Pause</>}</button><button className="btn p" onClick={R.stop}><Square size={15} /> Stoppen</button></div>}
        <video ref={pv} muted playsInline style={{ width: '100%', maxHeight: '40vh', marginTop: 10, borderRadius: 8, background: '#000', display: R.st === 'rec' || R.st === 'paused' ? 'block' : 'none' }} />
      </div>
      <Err e={err} />
      {R.blob && <ResultAudio blob={R.blob} name={`bildschirm-${stamp()}.${A.mimeExt(R.blob.type)}`} />}
    </>
  )
}
function WebcamRec() {
  const [devs, setDevs] = useState({ v: [], a: [] })
  const [o, set] = useForm([{ k: 'cam', v: '' }, { k: 'mic', v: '' }, { k: 'res', v: '1280' }, { k: 'mirror', v: true }, { k: 'audio', v: true }, { k: 'fmt', v: 'auto' }])
  const [live, setLive] = useState<any>(null)
  const [err, setErr] = useState<any>(null)
  const R = useRecorder(), pv = useRef<any>(null)
  const open = async () => {
    setErr(null)
    try {
      live?.getTracks().forEach((x) => x.stop())
      const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: o.cam || undefined, width: { ideal: +o.res }, height: { ideal: Math.round((+o.res * 9) / 16) } }, audio: o.audio ? { deviceId: o.mic || undefined } : false })
      setLive(s); pv.current.srcObject = s; pv.current.play()
      const all = await navigator.mediaDevices.enumerateDevices()
      setDevs({ v: all.filter((d) => d.kind === 'videoinput'), a: all.filter((d) => d.kind === 'audioinput') })
    } catch (e) { setErr(e.name === 'NotAllowedError' ? 'Kamerazugriff verweigert.' : e.name === 'NotFoundError' ? 'Keine Kamera gefunden.' : e) }
  }
  useEffect(() => () => live?.getTracks().forEach((x) => x.stop()), [live])
  useEffect(() => { if (live && R.st === 'idle') open() }, [o.cam, o.mic, o.res, o.audio]) // eslint-disable-line
  const spec = [{ k: 'cam', l: 'Kamera', t: 'select', o: [['', 'Standard'], ...devs.v.map((d, i) => [d.deviceId, d.label || `Kamera ${i + 1}`])] }, { k: 'mic', l: 'Mikrofon', t: 'select', o: [['', 'Standard'], ...devs.a.map((d, i) => [d.deviceId, d.label || `Mikrofon ${i + 1}`])], if: (v) => v.audio }, { k: 'res', l: 'Auflösung', t: 'select', o: [['640', '480p'], ['1280', '720p'], ['1920', '1080p'], ['3840', '4K']] }, { k: 'fmt', l: 'Format', t: 'select', o: FMT_OPTS() }, { k: 'audio', l: 'Ton aufnehmen', t: 'check' }, { k: 'mirror', l: 'Vorschau spiegeln', t: 'check' }]
  return (
    <>
      <div className="box">
        <video ref={pv} muted playsInline style={{ width: '100%', maxHeight: '55vh', borderRadius: 8, background: '#000', transform: o.mirror ? 'scaleX(-1)' : 'none', display: live ? 'block' : 'none', marginBottom: 12 }} />
        {!live ? <button className="btn p lg" onClick={open}><Camera size={16} /> Kamera einschalten</button> : <>
          {R.st === 'rec' || R.st === 'paused' ? <div className="row"><RecTime t={R.t} st={R.st} /><button className="btn" onClick={R.pause}>{R.st === 'paused' ? 'Weiter' : 'Pause'}</button><button className="btn p" onClick={() => { R.stop(); setLive(null) }}><Square size={15} /> Stoppen</button></div>
            : <><Form spec={spec} vals={o} set={set} /><div className="row"><button className="btn p lg" onClick={() => R.start(live, 'video', o.fmt)}><Circle size={14} fill="currentColor" /> Aufnehmen</button><button className="btn ghost" onClick={() => { live.getTracks().forEach((x) => x.stop()); setLive(null) }}>Kamera aus</button></div></>}
        </>}
      </div>
      <Err e={err} />
      {R.blob && <ResultAudio blob={R.blob} name={`webcam-${stamp()}.${A.mimeExt(R.blob.type)}`} />}
    </>
  )
}
function VoiceRec() {
  const [o, set] = useForm([{ k: 'ec', l: 'Echounterdrückung', t: 'check', v: true }, { k: 'ns', l: 'Rauschunterdrückung', t: 'check', v: true }, { k: 'agc', l: 'Automatische Pegelanpassung', t: 'check', v: false }, { k: 'fmt', l: 'Aufnahmeformat', t: 'select', v: 'auto', o: [['auto', 'Automatisch'], ...(A.pickMime('audio', 'webm').includes('webm') ? [['webm', 'WebM (Opus)']] : []), ...(A.pickMime('audio', 'mp4').includes('mp4') ? [['mp4', 'M4A (AAC)']] : [])] }])
  const R = useRecorder()
  const [lvl, setLvl] = useState(0)
  const [err, setErr] = useState<any>(null)
  const [wav, setWav] = useState<any>(null)
  const meter = useRef<any>({})
  const start = async () => {
    setErr(null); setWav(null)
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: o.ec, noiseSuppression: o.ns, autoGainControl: o.agc } })
      const ac = A.audioCtx(); await ac.resume(); const src = ac.createMediaStreamSource(s), an = ac.createAnalyser(); an.fftSize = 1024; src.connect(an)
      const d = new Float32Array(an.fftSize); const loop = () => { an.getFloatTimeDomainData(d); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); setLvl(m); meter.current.raf = requestAnimationFrame(loop) }; loop()
      R.start(s, 'audio', o.fmt, () => { cancelAnimationFrame(meter.current.raf); src.disconnect(); setLvl(0) })
    } catch (e) { setErr(e.name === 'NotAllowedError' ? 'Mikrofonzugriff verweigert.' : e.name === 'NotFoundError' ? 'Kein Mikrofon gefunden.' : e) }
  }
  const { busy, run } = useRun()
  return (
    <>
      <div className="box timer-box">
        <div className="timer-big">{A.fmtTime(R.t, false)}</div>
        <div className="meter"><div style={{ width: `${Math.min(100, Math.max(0, (A.db(lvl) + 60) / 60) * 100)}%`, background: lvl > 0.95 ? 'var(--warn)' : undefined }} /></div>
        {R.st === 'rec' || R.st === 'paused' ? <div className="row" style={{ justifyContent: 'center' }}><button className="btn lg" onClick={R.pause}>{R.st === 'paused' ? <><Play size={16} /> Weiter</> : <><Pause size={16} /> Pause</>}</button><button className="btn p lg" onClick={R.stop}><Square size={16} /> Stoppen</button></div>
          : <><Form spec={[{ k: 'ec', l: 'Echounterdrückung', t: 'check' }, { k: 'ns', l: 'Rauschunterdrückung', t: 'check' }, { k: 'agc', l: 'Automatische Pegelanpassung', t: 'check' }, { k: 'fmt', l: 'Aufnahmeformat', t: 'select', o: [['auto', 'Automatisch'], ...(A.pickMime('audio', 'webm').includes('webm') ? [['webm', 'WebM (Opus)']] : []), ...(A.pickMime('audio', 'mp4').includes('mp4') ? [['mp4', 'M4A (AAC)']] : [])] }]} vals={o} set={set} /><button className="btn p lg" onClick={start}><Mic size={16} /> Aufnahme starten</button></>}
      </div>
      <Err e={err} />
      {R.blob && <ResultAudio blob={R.blob} name={`aufnahme-${stamp()}.${A.mimeExt(R.blob.type)}`} extra={<div className="row" style={{ marginTop: 10 }}><RunBtn busy={busy} onClick={() => run(async () => { const { buffer } = await A.decodeFile(new File([R.blob], 'a'), 48000); setWav(A.encodeWav(A.fromAB(buffer), 16)) })}>In WAV umwandeln</RunBtn>{wav && <button className="btn" onClick={() => download(wav, `aufnahme-${stamp()}.wav`)}><Download size={15} /> WAV ({fmtBytes(wav.size)})</button>}</div>} />}
    </>
  )
}

const AE = (slug, name, desc, op, x: Record<string, any> = {}) => ({ slug, name, desc, C: AudioEdit, op, ...x })
const VP = (slug, name, desc, vop, x: Record<string, any> = {}) => ({ slug, name, desc, C: VideoProc, vop, ...x })
export default [
  { slug: 'audio-inspector', name: 'Audio-Info', desc: 'Format, Dauer, Abtastrate, Pegel, Tags und Wellenform.', C: AudioInspector, top: 1, k: 'mp3 info metadaten id3' },
  AE('audio-trimmer', 'Audio schneiden', 'Einen Abschnitt ausschneiden und als WAV speichern.', 'trim', { top: 1, k: 'audio kürzen trimmen schneiden' }),
  { slug: 'video-frames', name: 'Video-Standbilder', desc: 'Einzelbilder an jeder Stelle oder im Intervall speichern.', C: VideoFrames, top: 1, k: 'frame screenshot standbild' },
  VP('video-trim', 'Video kürzen', 'Einen Ausschnitt aus einem Video speichern (Echtzeit-Neukodierung).', 'trim', { k: 'video schneiden kürzen' }),
  { slug: 'audio-waveform', name: 'Wellenform-Bild', desc: 'Ein Wellenform-Bild aus jeder Audiodatei erzeugen.', C: WaveImage, k: 'waveform bild' },
  { slug: 'video-inspector', name: 'Video-Info', desc: 'Dauer, Auflösung, Codecs, Bildrate und Vorschaubilder.', C: VideoInspector, k: 'video metadaten codec' },
  { slug: 'video-thumbnails', name: 'Video-Vorschauraster', desc: 'Ein Raster gleichmäßig verteilter Vorschaubilder.', C: VideoThumbs, k: 'kontaktabzug thumbnails' },
  { slug: 'video-to-gif', name: 'Video zu GIF', desc: 'Einen kurzen Clip in ein animiertes GIF verwandeln.', C: VideoToGif, top: 1, k: 'gif animation' },
  { slug: 'audio-spectrogram', name: 'Spektrogramm', desc: 'Frequenzen über die Zeit sehen und die dominante Tonhöhe finden.', C: Spectrogram, k: 'frequenz fft analyse' },
  AE('extract-audio', 'Ton aus Video extrahieren', 'Die Tonspur eines Videos als WAV speichern – optional gekürzt.', 'trim', { video: 1, k: 'tonspur audio aus video' }),
  AE('audio-volume', 'Lautstärke ändern', 'Audio lauter oder leiser machen, mit Ein- und Ausblenden.', 'volume', { k: 'lauter leiser gain' }),
  AE('audio-fade', 'Ein- und Ausblenden', 'Weiche Übergänge am Anfang und Ende.', 'fade', { k: 'fade in out' }),
  VP('video-crop', 'Video zuschneiden', 'Auf 1:1, 9:16, 4:5 oder 16:9 zuschneiden.', 'crop', { k: 'crop hochformat reel' }),
  VP('video-compress', 'Video komprimieren', 'Kleinere Videos durch geringere Auflösung und Bitrate.', 'compress', { top: 1, k: 'verkleinern mb' }),
  VP('video-resize', 'Video skalieren', 'Ein Video auf jede Größe verkleinern.', 'resize', { k: 'auflösung 720p' }),
  VP('mute-video', 'Ton aus Video entfernen', 'Eine stumme Kopie des Videos.', 'mute', { k: 'stumm mute' }),
  { slug: 'gif-maker-media', name: 'Bilder zu GIF', desc: 'Aus mehreren Bildern ein animiertes GIF machen.', C: GifMaker, k: 'gif diashow animation' },
  { slug: 'screen-recorder', name: 'Bildschirmaufnahme', desc: 'Bildschirm, Fenster oder Tab aufnehmen – mit Mikrofon und Systemton.', C: ScreenRec, top: 1, k: 'screen recording aufnehmen' },
  { slug: 'webcam-recorder', name: 'Webcam-Aufnahme', desc: 'Video mit Kamera und Mikrofon aufnehmen.', C: WebcamRec, k: 'kamera video aufnehmen' },
  { slug: 'voice-recorder', name: 'Sprachaufnahme', desc: 'Mit dem Mikrofon aufnehmen – als WebM, M4A oder WAV.', C: VoiceRec, top: 1, k: 'diktiergerät mikrofon' },
  AE('audio-speed', 'Audio-Geschwindigkeit', 'Schneller oder langsamer – die Tonhöhe ändert sich mit (wie ein Band).', 'speed', { k: 'schneller langsamer' }),
  AE('audio-tempo', 'Tempo ändern (Tonhöhe bleibt)', 'Schneller oder langsamer ohne Mickymaus-Effekt.', 'tempo', { k: 'time stretch tempo' }),
  AE('audio-pitch', 'Tonhöhe ändern', 'Um Halbtöne höher oder tiefer – die Länge bleibt.', 'pitch', { k: 'pitch transponieren' }),
  AE('reverse-audio', 'Audio rückwärts', 'Eine Aufnahme rückwärts abspielen.', 'reverse', { k: 'rückwärts reverse' }),
  AE('normalize-audio', 'Audio normalisieren', 'Pegel anheben, bis die lauteste Stelle das Ziel erreicht.', 'normalize', { k: 'normalisieren pegel' }),
  AE('remove-silence', 'Stille entfernen', 'Lange Pausen herausschneiden und Anfang/Ende kürzen.', 'silence', { k: 'pausen stille' }),
  AE('stereo-to-mono', 'Stereo ↔ Mono', 'Zu Mono mischen, verdoppeln, Kanäle tauschen oder extrahieren.', 'channels', { k: 'kanal stereo mono' }),
  AE('audio-converter', 'Audio zu WAV', 'MP3, M4A, Ogg, FLAC oder Videoton in WAV umwandeln (16/24/32 Bit, jede Abtastrate).', 'convert', { k: 'wav konvertieren mp3' }),
  { slug: 'audio-joiner', name: 'Audio zusammenfügen', desc: 'Mehrere Audiodateien verbinden – mit Pausen oder Überblendung.', C: Joiner, k: 'verbinden zusammenfügen' },
  { slug: 'frequency-sweep', name: 'Frequenz-Sweep', desc: 'Ein Ton, der von tief nach hoch gleitet – für Lautsprecher- und Hörtests.', C: Sweep, k: 'sweep hörtest lautsprecher' },
  { slug: 'binaural-beats', name: 'Binaurale Beats', desc: 'Leicht unterschiedliche Töne auf jedem Ohr (Kopfhörer).', C: Binaural, k: 'binaural meditation' },
  { slug: 'dtmf-generator', name: 'DTMF-Töne', desc: 'Telefon-Tastentöne für jede Nummer.', C: Dtmf, k: 'wählton telefon' },
  VP('video-rotate', 'Video drehen / spiegeln', 'Ein seitliches Video aufrichten oder spiegeln.', 'rotate', { k: 'drehen rotieren' }),
  VP('video-speed', 'Video-Geschwindigkeit', 'Videos schneller oder langsamer machen (Tonhöhe bleibt).', 'speed', { k: 'zeitraffer zeitlupe' }),
  VP('video-converter', 'Video umwandeln (WebM / MP4)', 'Ein Video neu kodieren – in jedes Format, das dieser Browser aufnehmen kann.', 'convert', { k: 'mp4 webm konvertieren' }),
]

