import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CATS, CAT } from '../tools/cats.js'
import { ALL, BY_SLUG, search } from '../tools/index.js'
import { pending, fmtBytes } from '../lib/ui.jsx'
import { useStore, PostIt } from '../App.jsx'

const PER = 12
const TOP = ['photo-editor', 'pdf-editor', 'image-compress', 'pdf-merge', 'password-generator', 'csv-studio', 'invoice-generator', 'json-formatter', 'qr-generator', 'markdown-editor', 'screenshot-studio', 'color-extractor']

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

const Enso = () => (
  <svg className="sk-enso boil" viewBox="0 0 170 170" aria-hidden="true">
    <path d="M100 18 C 46 8, 12 52, 18 96 C 24 140, 76 162, 116 146 C 156 128, 164 80, 144 48 C 132 30, 112 22, 92 24" strokeWidth="3" />
    <path d="M96 24 C 60 20, 30 46, 26 80" strokeWidth="1.6" opacity=".6" />
    <text x="85" y="110" textAnchor="middle">読</text>
  </svg>
)

function Rows({ tools, favs, onPick }) {
  return (
    <ul className="toc tools">
      {tools.map((t) => (
        <li key={t.slug}>
          <Link className="row" to={`/t/${t.slug}`} onClick={onPick ? (e) => { e.preventDefault(); onPick(t) } : undefined}>
            <span className="box" aria-hidden="true" /><span className="n">{t.name}</span>
            <span className="d">{t.desc}</span>{favs.includes(t.slug) && <span className="fav" aria-label="Favorit">★</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
}

// Inhalt der zwei Buchseiten für jede Ansicht
function spread(view, ctx) {
  const { favs, file, onSearch, onUpload, onPick, query } = ctx
  if (view.kind === 'cat') {
    const c = CAT[view.cat], list = ALL.filter((t) => t.cat === view.cat), pages = Math.ceil(list.length / PER), p = Math.min(view.p, pages - 1)
    return {
      l: <>
        <div className="kick">Kapitel {CATS.indexOf(c) + 1}</div>
        <h1 className="cat-h">{c.name}</h1>
        <p className="cat-desc">{c.desc}</p>
        <span className="count">{list.length} Werkzeuge</span>
        <span className="big-k boil" aria-hidden="true">{c.k}</span>
        <div className="pager">{p > 0 ? <Link to={`/c/${c.id}?p=${p}`}>← zurück</Link> : <Link to="/">← Inhalt</Link>}</div>
        <span className="num">{p * 2 + 3}</span>
      </>,
      r: <>
        <h2 className="ph">{c.name} <small>Seite {p + 1} von {pages}</small></h2>
        <Rows tools={list.slice(p * PER, p * PER + PER)} favs={favs} />
        <div className="pager">{p < pages - 1 && <Link to={`/c/${c.id}?p=${p + 2}`}>weiter →</Link>}</div>
        <span className="num">{p * 2 + 4}</span>
      </>,
    }
  }
  if (view.kind === 'search') {
    const hits = search(query)
    return {
      l: <>
        <div className="kick">Suche</div>
        <h1 className="cat-h q">„{query}“</h1>
        <p className="cat-desc">{hits.length ? `${hits.length} Treffer im ganzen Buch. Mit Enter öffnest du den ersten.` : 'Dazu steht nichts im Buch.'}</p>
        <div className="pager"><Link to="/">← Inhalt</Link></div><span className="num">?</span>
      </>,
      r: hits.length
        ? <><h2 className="ph">Treffer <small>{Math.min(hits.length, 13)} von {hits.length}</small></h2><Rows tools={hits.slice(0, 13)} favs={favs} /><span className="num">?</span></>
        : <><p className="empty-hand">Versuch es mit einem anderen Wort, etwa „Bild“, „JSON“ oder „Rechnung“.</p><span className="num">?</span></>,
    }
  }
  if (view.kind === 'file' && file) {
    return {
      l: <>
        <div className="kick">Abgelegt</div>
        <h1 className="cat-h q">{file.name}</h1>
        <p className="cat-desc">{fmtBytes(file.size)} · {file.type || 'unbekannter Typ'}. Die Datei bleibt auf deinem Gerät und öffnet sich direkt im gewählten Werkzeug.</p>
        <div className="pager"><Link to="/">← Inhalt</Link></div><span className="num">?</span>
      </>,
      r: <><h2 className="ph">Was damit tun?</h2><Rows tools={suggest(file)} favs={favs} onPick={onPick} /><span className="num">?</span></>,
    }
  }
  return {
    l: <>
      <div className="kick">読み · Werkzeugkasten</div>
      <h1 className="hero-h">Werkzeuge,<br />die bei dir <mark>bleiben.</mark></h1>
      <p className="lede">{ALL.length} Werkzeuge für Bilder, PDFs, Daten, Code und Medien. Alles läuft in deinem Browser, nichts wird hochgeladen.</p>
      <div className="row acts">
        <button className="btn p" onClick={onSearch}>Werkzeug suchen</button>
        <button className="btn" onClick={onUpload}>Datei ablegen</button>
      </div>
      <Enso />
      <span className="num">1</span>
    </>,
    r: <>
      <h2 className="ph">Inhalt <small>zwölf Kapitel</small></h2>
      <ul className="toc">
        {CATS.map((c) => (
          <li key={c.id}><Link className="row" to={`/c/${c.id}`}><span className="k">{c.k}</span><span className="n">{c.name}</span><span className="dots" /><span className="c">{ALL.filter((t) => t.cat === c.id).length}</span></Link></li>
        ))}
      </ul>
      <span className="num">2</span>
    </>,
  }
}

const orderOf = (v) => v.kind === 'home' ? 0 : v.kind === 'cat' ? (CATS.findIndex((c) => c.id === v.cat) + 1) * 100 + v.p : 1e6
const keyOf = (v) => v.kind === 'cat' ? `cat:${v.cat}:${v.p}` : v.kind

export default function Desk({ onSearch }) {
  const { cat } = useParams()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const s = useStore()
  const [file, setFile] = useState(null)
  const [drag, setDrag] = useState(false)
  const inp = useRef()
  const q = (sp.get('q') || '').trim()

  const view = cat && CAT[cat] ? { kind: 'cat', cat, p: Math.max(0, (+sp.get('p') || 1) - 1) }
    : q ? { kind: 'search' } : file && sp.get('datei') ? { kind: 'file' } : { kind: 'home' }
  const pages = spread(view, {
    favs: s.favs, file, query: q, onSearch,
    onUpload: () => inp.current.click(),
    onPick: (t) => { pending.files = [file]; nav(`/t/${t.slug}`) },
  })

  // ── Umblättern: altes Blatt dreht sich über die neue Seite ──
  const book = useRef(), pl = useRef(), pr = useRef(), last = useRef(null)
  useLayoutEffect(() => {
    const now = { l: pl.current.innerHTML, r: pr.current.innerHTML, key: keyOf(view), order: orderOf(view) }
    const old = last.current
    last.current = now
    if (!old || old.key === now.key) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(max-width: 1100px)').matches) return
    book.current.querySelectorAll('.leaf, .cover').forEach((x) => x.remove())
    const fwd = now.order >= old.order
    const page = (side, html, extra = '') => `<section class="page ${side} ${extra}">${html}</section>`
    const leaf = document.createElement('div'), cover = document.createElement('div')
    leaf.className = 'leaf ' + (fwd ? 'fwd' : 'back')
    leaf.setAttribute('aria-hidden', 'true'); cover.setAttribute('aria-hidden', 'true')
    leaf.innerHTML = fwd ? page('r', old.r) + page('l', now.l, 'backside') : page('l', old.l) + page('r', now.r, 'backside')
    cover.className = 'cover ' + (fwd ? 'at-l' : 'at-r')
    cover.innerHTML = fwd ? page('l', old.l) : page('r', old.r)
    book.current.append(cover, leaf)
    const a = leaf.animate([{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${fwd ? -180 : 180}deg)` }], { duration: 850, easing: 'cubic-bezier(.45,.05,.25,1)' })
    const t = setTimeout(() => cover.remove(), 425)
    a.onfinish = () => leaf.remove()
    return () => { clearTimeout(t) }
  })

  const drop = (fs) => { if (fs[0]) { setFile(fs[0]); nav('/?datei=1') } }
  const fav = s.favs.map((x) => BY_SLUG[x]).filter(Boolean)
  const recent = s.recent.map((x) => BY_SLUG[x]).filter(Boolean).slice(0, 10)
  const top = TOP.map((x) => BY_SLUG[x]).filter(Boolean)

  return (
    <div className={`desk ${drag ? 'dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false) }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); drop([...e.dataTransfer.files]) }}>
      <div className="props" aria-hidden="true">
        <svg className="fude" viewBox="0 0 350 40">
          <defs>
            <linearGradient id="fude-tip" x1="0" x2="1"><stop offset="0" stopColor="#111" /><stop offset=".55" stopColor="#2a2622" /><stop offset=".8" stopColor="#d9cfb8" /><stop offset="1" stopColor="#efe7d2" /></linearGradient>
            <linearGradient id="fude-bamboo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e2c48d" /><stop offset=".45" stopColor="#c9a265" /><stop offset="1" stopColor="#9c7841" /></linearGradient>
          </defs>
          <path d="M2 20 C 18 18, 40 11, 66 10 L66 30 C 40 29, 18 22, 2 20 Z" fill="url(#fude-tip)" />
          <rect x="64" y="9" width="22" height="22" rx="2" fill="#1d1a17" /><rect x="64" y="11" width="22" height="4" fill="#3a3430" />
          <rect x="86" y="11" width="236" height="18" rx="3" fill="url(#fude-bamboo)" />
          <rect x="150" y="11" width="3" height="18" fill="#8a6a3a" opacity=".7" /><rect x="236" y="11" width="3" height="18" fill="#8a6a3a" opacity=".7" />
          <rect x="318" y="10" width="10" height="20" rx="2" fill="#1d1a17" />
          <path d="M328 20 C 342 10, 350 22, 340 28 C 334 31, 330 25, 328 20" fill="none" stroke="#c8432b" strokeWidth="2.2" />
        </svg>
      </div>

      <div className="book-wrap">
        <div className="book" ref={book}>
          <section className="page l" ref={pl}>{pages.l}</section>
          <section className="page r" ref={pr}>{pages.r}</section>
          <div className="spine" aria-hidden="true" />
          <svg className="himo" viewBox="0 0 70 736" preserveAspectRatio="none" aria-hidden="true">
            <path className="s" d="M6 0 C 10 160, 30 300, 34 420 C 38 540, 30 620, 40 700 L 41 728" />
            <path className="f" d="M6 0 C 10 160, 30 300, 34 420 C 38 540, 30 620, 40 700 L 41 728" />
            <path className="h" d="M5 4 C 9 160, 29 300, 33 420 C 37 540, 29 620, 39 700" />
            <path d="M37.5 722 L 44.5 722 L 44 736 L 41 731 L 38 736 Z" fill="#a72e1b" />
          </svg>
          <nav className="tabs" aria-label="Kapitel">
            {CATS.map((c) => (
              <Link key={c.id} to={`/c/${c.id}`} className={`tab ${view.cat === c.id ? 'on' : ''}`} style={{ '--c': c.tab }} aria-current={view.cat === c.id ? 'page' : undefined}>
                <span className="k">{c.k}</span><span className="n">{c.name}</span>
              </Link>
            ))}
            <Link to="/favoriten" className="tab extra" style={{ '--c': '#fffef9' }}><span className="k">星</span><span className="n">Merkzettel</span></Link>
            <Link to="/verlauf" className="tab extra" style={{ '--c': '#fffef9' }}><span className="k">跡</span><span className="n">Verlauf</span></Link>
          </nav>
        </div>
        {drag && <div className="drop-hint">Loslassen, dann schlage ich passende Werkzeuge auf.</div>}
      </div>
      <input ref={inp} type="file" hidden onChange={(e) => drop([...e.target.files])} />

      {fav.length > 0 && <>
        <div className="notes-h"><h2>Merkzettel</h2><span>deine Favoriten</span></div>
        <div className="notes">{fav.map((t, i) => <PostIt key={t.slug} t={t} i={i} />)}</div>
      </>}
      {recent.length > 0 && <>
        <div className="notes-h"><h2>Zuletzt aufgeschlagen</h2></div>
        <div className="tickets">{recent.map((t) => <Link key={t.slug} className="ticket" to={`/t/${t.slug}`}><span className="k">{CAT[t.cat].k}</span>{t.name}</Link>)}</div>
      </>}
      <div className="notes-h"><h2>Meistgenutzt</h2><span>an die Wand geklebt</span></div>
      <div className="notes">{top.map((t, i) => <PostIt key={t.slug} t={t} i={i} />)}</div>
    </div>
  )
}
