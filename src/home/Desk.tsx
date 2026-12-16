import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { PageFlip } from 'page-flip'
import Himo from './Himo.tsx'
import { CATS, CAT } from '../tools/cats.ts'
import { ALL, BY_SLUG, search } from '../tools/index.ts'
import { pending, fmtBytes } from '../lib/ui.tsx'
import { useStore, PostIt } from '../App.tsx'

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

function Rows({ tools, favs, onPick, two }: any) {
  return (
    <ul className={`toc tools ${two ? 'two' : ''}`}>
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

/* ── Das Buch: jede Seite steht fest, wie in einem echten Buch ── */
const CAT_LIST = Object.fromEntries(CATS.map((c) => [c.id, ALL.filter((t) => t.cat === c.id)]))
function buildPages() {
  const out: { kind: string; cat?: string; p?: number; n?: number }[] = [{ kind: 'hero' }, { kind: 'toc' }]
  for (const c of CATS) {
    const n = Math.ceil(CAT_LIST[c.id].length / PER)
    out.push({ kind: 'intro', cat: c.id })
    for (let p = 0; p < n; p++) out.push({ kind: 'list', cat: c.id, p, n })
    if ((n + 1) % 2) out.push({ kind: 'blank', cat: c.id })
  }
  out.push({ kind: 'fav-l' }, { kind: 'fav-r' }, { kind: 'rec-l' }, { kind: 'rec-r' }, { kind: 'search-l' }, { kind: 'search-r' }, { kind: 'file-l' }, { kind: 'file-r' })
  return out
}
const PAGES = buildPages()
const AT: Record<string, any> = {}
PAGES.forEach((pg, i) => {
  if (pg.kind === 'intro') AT['intro:' + pg.cat] = i
  else if (pg.kind === 'list') AT[`list:${pg.cat}:${pg.p}`] = i
  else AT[pg.kind] = i
})

function routeToIndex(path, sp, hasFile) {
  if (path === '/favoriten') return AT['fav-l']
  if (path === '/verlauf') return AT['rec-l']
  const m = path.match(/^\/c\/([^/]+)/)
  if (m) {
    const c = m[1]
    if (!CAT[c]) return -1
    const n = Math.ceil(CAT_LIST[c].length / PER)
    const p = Math.min(Math.max(1, +sp.get('p') || 1), n)
    return AT[`list:${c}:${p - 1}`]
  }
  if ((sp.get('q') || '').trim()) return AT['search-l']
  if (sp.get('datei') && hasFile) return AT['file-l']
  return 0
}
function indexToRoute(i, q) {
  const l = PAGES[i - (i % 2)], r = PAGES[i - (i % 2) + 1]
  if (!l) return '/'
  if (l.kind === 'hero') return '/'
  if (l.kind === 'intro') return `/c/${l.cat}`
  if (l.kind === 'list') return `/c/${l.cat}?p=${(r && r.kind === 'list' ? r.p : l.p) + 1}`
  if (l.kind === 'fav-l') return '/favoriten'
  if (l.kind === 'rec-l') return '/verlauf'
  if (l.kind === 'search-l') return q ? `/?q=${encodeURIComponent(q)}` : '/'
  if (l.kind === 'file-l') return '/?datei=1'
  return '/'
}
const spreadOf = (i) => Math.floor(i / 2)

function Pager({ i, q }: any) {
  const left = i % 2 === 0
  const pg = PAGES[i]
  if (/^(fav|rec|search|file)/.test(pg.kind)) return left ? <div className="pager"><Link to="/">← Inhalt</Link></div> : null
  if (left) {
    if (i === 0) return null
    const back = indexToRoute(i - 2, q)
    return <div className="pager"><Link to={back}>{pg.kind === 'intro' && PAGES[i - 2].kind !== 'hero' ? '← voriges Kapitel' : '← zurück'}</Link></div>
  }
  const nx = PAGES[i + 1]
  if (!nx || /^(fav|rec|search|file)/.test(nx.kind)) return null
  return <div className="pager"><Link to={indexToRoute(i + 1, q)}>{nx.kind === 'intro' ? `${CAT[nx.cat].name} →` : 'weiter →'}</Link></div>
}

/* Liste für Merkzettel, Verlauf und Suche: bis 13 mit Beschreibung, darüber zweispaltig */
function Listing({ title, list, favs, empty, onMore }: any) {
  const two = list.length > 13
  const shown = list.slice(0, two ? 26 : 13)
  return <>
    <h2 className="ph">{title} <small>{!list.length ? 'leer' : list.length > shown.length ? `${shown.length} von ${list.length}` : list.length === 1 ? '1 Werkzeug' : `${list.length} Werkzeuge`}</small></h2>
    {list.length ? <Rows tools={shown} favs={favs} two={two} /> : <p className="empty-hand">{empty}</p>}
    {list.length > shown.length && onMore && <p className="more-hint">{onMore}</p>}
  </>
}

function PageBody({ i, ctx }: any) {
  const pg = PAGES[i]
  const { favs, recent, file, query, onSearch, onUpload, onPick, clearRecent } = ctx
  const num = <span className="num">{i + 1}</span>
  const favList = favs.map((x) => BY_SLUG[x]).filter(Boolean)
  const foot = <><Pager i={i} q={query} />{num}</>
  switch (pg.kind) {
    case 'hero': return <>
      <div className="kick">読み · Werkzeugkasten</div>
      <h1 className="hero-h">Werkzeuge,<br />die bei dir <mark>bleiben.</mark></h1>
      <p className="lede">{ALL.length} Werkzeuge für Bilder, PDFs, Daten, Code und Medien. Alles läuft in deinem Browser, nichts wird hochgeladen.</p>
      <div className="row acts">
        <button className="btn p" onClick={onSearch}>Werkzeug suchen</button>
        <button className="btn" onClick={onUpload}>Datei ablegen</button>
      </div>
      <Enso />{num}
    </>
    case 'toc': return <>
      <h2 className="ph">Inhalt <small>zwölf Kapitel</small></h2>
      <ul className="toc">
        {CATS.map((c) => (
          <li key={c.id}><Link className="row" to={`/c/${c.id}`}><span className="k">{c.k}</span><span className="n">{c.name}</span><span className="dots" /><span className="c">{AT['intro:' + c.id] + 1}</span></Link></li>
        ))}
        <li><Link className="row" to="/favoriten"><span className="k">星</span><span className="n">Merkzettel</span><span className="dots" /><span className="c">{AT['fav-l'] + 1}</span></Link></li>
      </ul>
      {num}
    </>
    case 'intro': {
      const c = CAT[pg.cat]
      return <>
        <div className="kick">Kapitel {CATS.indexOf(c) + 1}</div>
        <h1 className="cat-h">{c.name}</h1>
        <p className="cat-desc">{c.desc}</p>
        <span className="count">{CAT_LIST[c.id].length} Werkzeuge</span>
        <span className="big-k" aria-hidden="true">{c.k}</span>
        {foot}
      </>
    }
    case 'list': {
      const c = CAT[pg.cat]
      return <>
        <h2 className="ph">{c.name} <small>{pg.n > 1 ? `Teil ${pg.p + 1} von ${pg.n}` : `${CAT_LIST[c.id].length} Werkzeuge`}</small></h2>
        <Rows tools={CAT_LIST[c.id].slice(pg.p * PER, pg.p * PER + PER)} favs={favs} />
        {foot}
      </>
    }
    case 'blank': return <><div className="blank-k" aria-hidden="true">{CAT[pg.cat].k}</div>{foot}</>
    case 'fav-l': return <>
      <div className="kick">Anhang</div>
      <h1 className="cat-h">Merkzettel</h1>
      <p className="cat-desc">{favList.length ? 'Deine angeklebten Werkzeuge. Auf jeder Werkzeugseite kannst du mit „Merken“ weitere dazulegen.' : 'Noch leer. Öffne ein Werkzeug und tippe oben rechts auf „Merken“.'}</p>
      {favList.length > 0 && <span className="count">{favList.length} gemerkt</span>}
      <span className="big-k" aria-hidden="true">星</span>
      {foot}
    </>
    case 'fav-r': {
      return <>
        <Listing title="Gemerkt" list={favList} favs={[]} empty="Hier landet, was du dir merkst." />
        {foot}
      </>
    }
    case 'rec-l': return <>
      <div className="kick">Anhang</div>
      <h1 className="cat-h">Verlauf</h1>
      <p className="cat-desc">Die Werkzeuge, die du zuletzt aufgeschlagen hast. Gespeichert nur in diesem Browser.</p>
      {recent.some((x) => BY_SLUG[x]) && <button className="btn sm" onClick={clearRecent}>Verlauf löschen</button>}
      <span className="big-k" aria-hidden="true">跡</span>
      {foot}
    </>
    case 'rec-r': {
      const list = recent.map((x) => BY_SLUG[x]).filter(Boolean)
      return <>
        <Listing title="Zuletzt aufgeschlagen" list={list} favs={favs} empty="Noch nichts aufgeschlagen." />
        {foot}
      </>
    }
    case 'search-l': {
      const hits = query ? search(query) : []
      return <>
        <div className="kick">Suche</div>
        <h1 className="cat-h q">{query ? `„${query}“` : 'Suche'}</h1>
        <p className="cat-desc">{!query ? 'Tippe oben bei „Ich suche“ ein Wort ein.' : hits.length ? `${hits.length} Treffer im ganzen Buch. Mit Enter öffnest du den ersten.` : 'Dazu steht nichts im Buch.'}</p>
        {foot}
      </>
    }
    case 'search-r': {
      const hits = query ? search(query) : []
      return <>
        {hits.length
          ? <Listing title="Treffer" list={hits} favs={favs} onMore="Für den Rest genauer suchen, etwa mit zwei Wörtern." />
          : <p className="empty-hand">Versuch es mit einem anderen Wort, etwa „Bild“, „JSON“ oder „Rechnung“.</p>}
        {foot}
      </>
    }
    case 'file-l': return <>
      <div className="kick">Abgelegt</div>
      <h1 className="cat-h q">{file ? file.name : 'Keine Datei'}</h1>
      <p className="cat-desc">{file ? `${fmtBytes(file.size)}, ${file.type || 'unbekannter Typ'}. Die Datei bleibt auf deinem Gerät und öffnet sich direkt im gewählten Werkzeug.` : 'Zieh eine Datei auf den Tisch oder tippe auf „Datei ablegen“.'}</p>
      {foot}
    </>
    case 'file-r': return <>
      {file ? <><h2 className="ph">Was damit tun?</h2><Rows tools={suggest(file)} favs={favs} onPick={onPick} /></> : null}
      {foot}
    </>
    default: return num
  }
}

const WIDE = '(min-width: 1240px)'
const PW = 540, PH = 660
function useMatch(q) {
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const mq = matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [q])
  return m
}
const stack = (n, side) => {
  const sx = side === 'l' ? -1 : 1, out = []
  for (let k = 1; k <= n; k++) out.push(`${sx * k}px ${k}px 0 var(${k % 2 ? '--edge-a' : '--edge-b'})`)
  out.push(`${sx * (n - 2)}px ${n + 3}px ${n + 4}px rgb(0 0 0 / 0.3)`)
  return out.join(', ')
}

export default function Desk({ onSearch }: any) {
  const loc = useLocation()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const s = useStore()
  const [file, setFile] = useState<any>(null)
  const [drag, setDrag] = useState(false)
  const inp = useRef<any>(null)
  const wide = useMatch(WIDE)
  const reduced = useMatch('(prefers-reduced-motion: reduce)')
  const q = (sp.get('q') || '').trim()

  const target = routeToIndex(loc.pathname, sp, !!file)
  const [cur, setCur] = useState(target < 0 ? 0 : target)
  useEffect(() => { if (target < 0) nav('/', { replace: true }) }, [target, nav])
  const catNow = PAGES[target]?.cat || (loc.pathname.match(/^\/c\/([^/]+)/) || [])[1]

  const ctx = {
    favs: s.favs, recent: s.recent, file, query: q, onSearch,
    onUpload: () => inp.current.click(),
    onPick: (t) => { pending.files = [file]; nav(`/t/${t.slug}`) },
    clearRecent: s.clearRecent,
  }

  // ── Blätterbuch (breite Bildschirme) ──
  const els = useMemo(() => PAGES.map((_, i) => { const el = document.createElement('section'); el.className = `page ${i % 2 ? 'r' : 'l'}`; return el }), [])
  const host = useRef<any>(null), pf = useRef<any>(null), want = useRef(target), lastT = useRef(target), qRef = useRef(q)
  if (lastT.current !== target) { lastT.current = target; want.current = target }
  qRef.current = q
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    if (!wide) return
    const holder = document.createElement('div')
    holder.className = 'pf-holder'
    host.current.appendChild(holder)
    const start = want.current >= 0 ? want.current : 0
    const book = new PageFlip(holder, {
      width: PW, height: PH, size: 'fixed', showCover: false, usePortrait: false, autoSize: false,
      drawShadow: true, maxShadowOpacity: 0.55, flippingTime: 950, startPage: start,
      mobileScrollSupport: false, showPageCorners: true, disableFlipByClick: true, clickEventForward: true, swipeDistance: 60,
    })
    book.loadFromHTML(els)
    book.on('flip', (e) => {
      const i = e.data
      setCur(i)
      if (want.current >= 0 && spreadOf(want.current) === spreadOf(i)) return
      want.current = i
      nav(indexToRoute(i, qRef.current))
    })
    book.on('changeState', (e) => {
      if (e.data !== 'read') return
      setTimeout(() => {
        const t = want.current
        if (pf.current !== book || book.getState() !== 'read') return
        if (t >= 0 && spreadOf(t) !== spreadOf(book.getCurrentPageIndex())) book.flip(t)
      }, 30)
    })
    pf.current = book
    setCur(start)
    setReady(true)
    return () => { pf.current = null; setReady(false); try { book.destroy() } catch { holder.remove() } }
  }, [wide, els, nav])

  useEffect(() => {
    const book = pf.current
    if (!book || target < 0) { if (!wide && target >= 0) setCur(target); return }
    if (spreadOf(book.getCurrentPageIndex()) === spreadOf(target)) return
    if (book.getState() !== 'read') return
    if (reduced) { book.turnToPage(target); setCur(target) } else book.flip(target)
  }, [target, wide, reduced, ready])

  const drop = (fs) => { if (fs[0]) { setFile(fs[0]); nav('/?datei=1') } }
  const top = TOP.map((x) => BY_SLUG[x]).filter(Boolean)
  const sl = Math.round(Math.min(10, Math.max(1, (spreadOf(cur) / spreadOf(PAGES.length - 1)) * 10)))
  const shown = target >= 0 ? target - (target % 2) : 0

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
        <div className={`book ${wide ? 'flip' : 'flat'}`}>
          {wide ? <>
            <div className="stack l" style={{ boxShadow: stack(sl, 'l') }} aria-hidden="true" />
            <div className="stack r" style={{ boxShadow: stack(11 - sl, 'r') }} aria-hidden="true" />
            <div className="pf-host" ref={host} />
            {els.map((el, i) => createPortal(<PageBody i={i} ctx={ctx} />, el, 'p' + i))}
            <Himo width={PW * 2} height={PH} />
          </> : <>
            <section className="page l"><PageBody i={shown} ctx={ctx} /></section>
            <section className="page r"><PageBody i={shown + 1} ctx={ctx} /></section>
          </>}
          <nav className="tabs" aria-label="Kapitel">
            {CATS.map((c) => (
              <Link key={c.id} to={`/c/${c.id}`} className={`tab ${catNow === c.id ? 'on' : ''}`} style={{ '--c': c.tab }} aria-current={catNow === c.id ? 'page' : undefined}>
                <span className="k">{c.k}</span><span className="n">{c.name}</span>
              </Link>
            ))}
            <Link to="/favoriten" className={`tab extra ${loc.pathname === '/favoriten' ? 'on' : ''}`} style={{ '--c': '#fffef9' }}><span className="k">星</span><span className="n">Merkzettel</span></Link>
            <Link to="/verlauf" className={`tab extra ${loc.pathname === '/verlauf' ? 'on' : ''}`} style={{ '--c': '#fffef9' }}><span className="k">跡</span><span className="n">Verlauf</span></Link>
          </nav>
        </div>
        {drag && <div className="drop-hint">Loslassen, dann schlage ich passende Werkzeuge auf.</div>}
      </div>
      <input ref={inp} type="file" hidden onChange={(e) => { drop([...e.target.files]); e.target.value = '' }} />

      <div className="notes-h"><h2>Meistgenutzt</h2></div>
      <div className="notes">{top.map((t, i) => <PostIt key={t.slug} t={t} i={i} />)}</div>
    </div>
  )
}
