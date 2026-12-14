import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, ArrowRight, Upload, X } from 'lucide-react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import Lenis from 'lenis'
import { CATS } from '../tools/cats.js'
import { ALL, BY_SLUG } from '../tools/index.js'
import { Grid } from '../App.jsx'
import { pending, fmtBytes } from '../lib/ui.jsx'
import LiquidLogo from './LiquidLogo.jsx'

gsap.registerPlugin(useGSAP)
const Shader = lazy(() => import('./ShaderBg.jsx'))

const QUICK = ['photo-editor', 'image-compress', 'image-convert', 'pdf-merge', 'pdf-split', 'pdf-compress', 'csv-studio', 'json-formatter', 'password-generator', 'unit-converter', 'zip-create', 'word-counter']
const TOP = ['photo-editor', 'pdf-editor', 'screenshot-studio', 'image-compress', 'pdf-studio', 'pdf-merge', 'pdf-compress', 'password-generator', 'invoice-generator', 'image-convert', 'social-image-maker', 'csv-studio', 'color-tools', 'pdf-unlock', 'qr-generator', 'quote-generator', 'file-inspector', 'markdown-editor', 'gradient-generator', 'regex-tester']

function suggest(f) {
  const t = f.type, n = f.name.toLowerCase()
  const pick = (...s) => s.map((x) => BY_SLUG[x]).filter(Boolean)
  if (t.startsWith('image/svg')) return pick('svg-to-png', 'svg-optimizer', 'svg-inspector', 'svg-tools', 'image-to-base64')
  if (t.startsWith('image/')) return pick('photo-editor', 'image-compress', 'image-convert', 'image-resize', 'image-crop', 'remove-background', 'exif-viewer', 'remove-metadata', 'images-to-pdf', 'qr-scanner', 'image-to-base64', 'color-extractor')
  if (t === 'application/pdf' || n.endsWith('.pdf')) return pick('pdf-editor', 'pdf-merge', 'pdf-split', 'pdf-compress', 'pdf-to-jpg', 'pdf-to-text', 'pdf-sign', 'pdf-protect', 'pdf-unlock', 'pdf-rotate', 'pdf-watermark', 'pdf-inspector')
  if (n.endsWith('.csv') || n.endsWith('.tsv')) return pick('csv-studio', 'csv-analyzer', 'csv-cleaner', 'csv-chart', 'csv-to-json', 'csv-to-sql', 'csv-validator')
  if (n.endsWith('.json')) return pick('json-studio', 'json-formatter', 'json-viewer', 'json-to-csv', 'json-schema', 'json-to-typescript')
  if (n.endsWith('.md')) return pick('markdown-editor', 'markdown-preview', 'markdown-to-html', 'markdown-to-pdf', 'markdown-toc')
  if (n.endsWith('.docx')) return pick('docx-to-pdf')
  if (n.endsWith('.pptx')) return pick('pptx-to-pdf')
  if (n.endsWith('.zip')) return pick('zip-tool', 'zip-browser', 'file-hash')
  if (n.endsWith('.gif')) return pick('gif-frames', 'gif-to-png')
  if (t.startsWith('audio/')) return pick('audio-inspector', 'audio-trimmer', 'audio-converter', 'audio-volume', 'normalize-audio', 'audio-waveform', 'audio-spectrogram')
  if (t.startsWith('video/')) return pick('video-trim', 'video-to-gif', 'extract-audio', 'video-compress', 'video-frames', 'video-thumbnails', 'video-inspector')
  if (n.endsWith('.enc')) return pick('decrypt-file')
  if (t.startsWith('text/') || /\.(txt|log|js|ts|py|html|css|xml|yml|yaml|sql)$/.test(n)) return pick('text-analyzer', 'text-cleaner', 'find-replace', 'text-diff', 'hex-viewer', 'file-hash')
  return pick('file-inspector', 'file-type-detector', 'hex-viewer', 'file-hash', 'encrypt-file', 'zip-create')
}

export default function Home({ onSearch }) {
  const root = useRef()
  const nav = useNavigate()
  const [file, setFile] = useState(null)
  const [hover, setHover] = useState(false)
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const inp = useRef()
  const fav = (() => { try { return JSON.parse(localStorage.getItem('yomi:favs')) || [] } catch { return [] } })().map((s) => BY_SLUG[s]).filter(Boolean)
  const recent = (() => { try { return JSON.parse(localStorage.getItem('yomi:recent')) || [] } catch { return [] } })().map((s) => BY_SLUG[s]).filter(Boolean).slice(0, 8)

  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.dataset.theme === 'dark'))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])

  // Smooth scrolling on the start page only.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const lenis = new Lenis({ duration: 1.05, smoothWheel: true })
    let raf
    const loop = (t) => { lenis.raf(t); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); lenis.destroy() }
  }, [])

  // One authored entrance: the logo resolves out of a blur, then the words settle.
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const tl = gsap.timeline({ defaults: { ease: 'expo.out' } })
      tl.from('.h-logo', { scale: 0.86, filter: 'blur(14px)', opacity: 0, duration: 1.3 })
        .from('.h-line', { yPercent: 110, duration: 1, stagger: 0.08 }, 0.15)
        .from('.h-fade', { y: 14, opacity: 0, duration: 0.8, stagger: 0.07 }, 0.4)
        .from('.h-hl', { rotate: 8, scale: 0.6, duration: 0.9, ease: 'back.out(2.2)' }, 0.55)
        .from('.cat-tile', { y: 30, opacity: 0, duration: 0.7, stagger: 0.035 }, 0.5)
    })
  }, { scope: root })

  const onDrop = (fs) => { if (fs[0]) setFile(fs[0]) }
  const open = (t) => { pending.files = [file]; nav(`/t/${t.slug}`) }

  return (
    <div ref={root}>
      <section className="hero" onDragOver={(e) => { e.preventDefault(); setHover(true) }} onDragLeave={() => setHover(false)} onDrop={(e) => { e.preventDefault(); setHover(false); onDrop([...e.dataTransfer.files]) }}>
        <div className="hero-bg" aria-hidden="true">
          <Suspense fallback={null}><Shader dark={dark} /></Suspense>
        </div>
        <div className="hero-in">
          <div className="h-copy">
            <div className="h-kicker h-fade"><i>読</i> Yomi · Werkzeugkasten</div>
            <h1 className="h-title">
              <span className="h-mask"><span className="h-line">Werkzeuge,</span></span>
              <span className="h-mask"><span className="h-line">die bei dir</span></span>
              <span className="h-mask"><span className="h-line"><span className="h-hl">bleiben.</span></span></span>
            </h1>
            <p className="h-fade h-sub">{ALL.length} Werkzeuge für Bilder, PDFs, Daten, Code und Medien. Alles läuft in deinem Browser, nichts wird hochgeladen.</p>
            <div className="row h-fade">
              <button className="btn p lg" onClick={onSearch}><Search /> Werkzeug suchen <kbd className="kbd-inv">⌘K</kbd></button>
              <button className={`btn lg glass ${hover ? 'hover' : ''}`} onClick={() => inp.current.click()}><Upload /> Datei ablegen</button>
              <input ref={inp} type="file" hidden onChange={(e) => onDrop([...e.target.files])} />
            </div>
          </div>
          <div className="h-logo h-fade-logo">
            <svg className="h-ring" viewBox="0 0 326 326" aria-hidden="true">
              <defs><path id="ring" d="M163,163 m-148,0 a148,148 0 1,1 296,0 a148,148 0 1,1 -296,0" /></defs>
              <text><textPath href="#ring">Lokal · Privat · Kostenlos · Ohne Konto · Lokal · Privat · Kostenlos · Ohne Konto ·</textPath></text>
            </svg>
            <LiquidLogo text="読" size={190} dark />
          </div>
        </div>
      </section>

      {file && (
        <section className="box suggest">
          <div className="row">
            <b style={{ flex: 1 }}>{file.name} <span className="note">· {fmtBytes(file.size)} · {file.type || 'unbekannter Typ'}</span></b>
            <button className="btn sm ghost" onClick={() => setFile(null)} aria-label="Datei verwerfen"><X /></button>
          </div>
          <p className="note">Was möchtest du damit machen? Die Datei wird direkt im gewählten Werkzeug geöffnet.</p>
          <div className="chips">{suggest(file).map((t) => <button key={t.slug} className="chip" onClick={() => open(t)}>{t.name}</button>)}</div>
        </section>
      )}

      <div className="marquee" aria-label="Beliebte Werkzeuge">
        <div>{[0, 1].map((k) => TOP.map((s) => BY_SLUG[s]).filter(Boolean).map((t) => <Link key={k + t.slug} to={`/t/${t.slug}`} tabIndex={k ? -1 : 0} aria-hidden={k ? 'true' : undefined}>{t.name}</Link>))}</div>
      </div>

      <div className="sec-h"><span className="idx">01</span><h2>Kategorien</h2></div>
      <div className="bento">
        {CATS.map((c, i) => {
          const I = c.icon
          return (
            <Link key={c.id} to={`/c/${c.id}`} className={`cat-tile ${i < 2 || i === CATS.length - 1 ? 'wide' : ''}`} style={{ '--c': c.color }}>
              <span className="ic"><I /></span>
              <span className="cnt">{ALL.filter((t) => t.cat === c.id).length}</span>
              <b>{c.name}</b>
              <small>{c.desc}</small>
              <I className="bg" aria-hidden="true" />
            </Link>
          )
        })}
      </div>

      <div className="sec-h"><span className="idx">02</span><h2>Schnellzugriff</h2></div>
      <div className="chips">{QUICK.map((s) => BY_SLUG[s]).filter(Boolean).map((t) => <Link key={t.slug} className="chip" to={`/t/${t.slug}`} style={{ textDecoration: 'none', color: 'inherit' }}>{t.name}</Link>)}</div>

      {fav.length > 0 && (<><div className="sec-h"><span className="idx">★</span><h2>Deine Favoriten</h2></div><Grid tools={fav} /></>)}
      {recent.length > 0 && (<><div className="sec-h"><span className="idx">↺</span><h2>Zuletzt benutzt</h2></div><Grid tools={recent} /></>)}

      <div className="sec-h"><span className="idx">03</span><h2>Meistgenutzt</h2></div>
      <Grid tools={TOP.map((s) => BY_SLUG[s]).filter(Boolean)} />

      {CATS.map((c) => {
        const list = ALL.filter((t) => t.cat === c.id)
        const I = c.icon
        return (
          <section key={c.id}>
            <div className="sec-h" style={{ alignItems: 'center' }}>
              <span className="t-icon" style={{ '--c': c.color, width: 40, height: 40, borderRadius: 12, boxShadow: 'none' }}><I style={{ width: 20, height: 20 }} /></span>
              <h2>{c.name}</h2>
              <span className="note" style={{ margin: 0 }}>{c.desc}</span>
              <span className="sp" />
              <Link to={`/c/${c.id}`} className="btn sm ghost">Alle {list.length} <ArrowRight /></Link>
            </div>
            <Grid tools={list.slice(0, 8)} />
          </section>
        )
      })}
    </div>
  )
}
