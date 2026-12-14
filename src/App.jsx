import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Star, Moon, Sun } from 'lucide-react'
import { CATS, CAT } from './tools/cats.js'
import { ALL, BY_SLUG, search } from './tools/index.js'
import { useLocal, cx } from './lib/ui.jsx'
import { TextTool, CalcTool, UnitTool, ImageTool, FileTool, CssTool } from './lib/engines.jsx'

const Desk = lazy(() => import('./home/Desk.jsx'))

/* ── favourites / recents (shared store) ── */
const listeners = new Set()
export function useStore() {
  const [favs, setFavs] = useLocal('favs', [])
  const [recent, setRecent] = useLocal('recent', [])
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((x) => x + 1); listeners.add(f); return () => listeners.delete(f) }, [])
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem('yomi:' + k)) ?? d } catch { return d } }
  const notify = () => listeners.forEach((f) => f())
  return {
    favs: read('favs', favs),
    recent: read('recent', recent),
    toggleFav(slug) { const cur = read('favs', []); const n = cur.includes(slug) ? cur.filter((s) => s !== slug) : [slug, ...cur]; setFavs(n); localStorage.setItem('yomi:favs', JSON.stringify(n)); notify() },
    visit(slug) { const cur = read('recent', []); const n = [slug, ...cur.filter((s) => s !== slug)].slice(0, 24); setRecent(n); localStorage.setItem('yomi:recent', JSON.stringify(n)); notify() },
    clearRecent() { setRecent([]); localStorage.setItem('yomi:recent', '[]'); notify() },
  }
}

const NOTE_COL = ['#fbe9a0', '#f9c9d4', '#c4e0f2', '#cfe8bd', '#fbd3a8']
const TILT = [-3, 2, -1.5, 3, -2.5, 1, 2.5, -2, 1.5, -3, 2, -1]
export function PostIt({ t, i = 0 }) {
  const s = useStore()
  const on = s.favs.includes(t.slug)
  return (
    <Link to={`/t/${t.slug}`} className="post" style={{ '--c': NOTE_COL[i % NOTE_COL.length], '--r': `${TILT[i % TILT.length]}deg` }}>
      {i % 3 === 0 && <span className="pin" aria-hidden="true" />}
      <b>{t.name}</b>
      <small>{t.desc}</small>
      <span className="k" aria-hidden="true">{CAT[t.cat]?.k}</span>
      <button
        className={cx('star', on && 'on')}
        aria-label={on ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); s.toggleFav(t.slug) }}
      ><Star fill={on ? 'currentColor' : 'none'} /></button>
    </Link>
  )
}
export function Grid({ tools }) {
  return <div className="notes">{tools.map((t, i) => <PostIt key={t.slug} t={t} i={i} />)}</div>
}

/* ── Command palette ── */
function Palette({ open, onClose }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const nav = useNavigate()
  const s = useStore()
  const res = useMemo(() => (q.trim() ? search(q) : s.recent.map((x) => BY_SLUG[x]).filter(Boolean).concat(ALL.filter((t) => t.top)).slice(0, 40)), [q, s.recent])
  useEffect(() => { setI(0) }, [q])
  useEffect(() => { if (open) setQ('') }, [open])
  if (!open) return null
  const go = (t) => { onClose(); nav(`/t/${t.slug}`) }
  return (
    <div className="cmdk-back" onMouseDown={onClose}>
      <div className="cmdk" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Werkzeug suchen">
        <input
          autoFocus value={q} placeholder={`${ALL.length} Werkzeuge durchsuchen …`} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, res.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)) }
            if (e.key === 'Enter' && res[i]) go(res[i])
            if (e.key === 'Escape') onClose()
          }}
        />
        <ul>
          {!q && <li style={{ cursor: 'default', fontSize: 12, color: 'var(--mute)' }}>{s.recent.length ? 'Zuletzt benutzt und beliebt' : 'Beliebt'}</li>}
          {res.map((t, k) => (
            <li key={t.slug} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => go(t)}>
              <b>{t.name}</b><small>{t.desc}</small><span className="pill">{CAT[t.cat]?.name}</span>
            </li>
          ))}
          {!res.length && <li style={{ cursor: 'default', color: 'var(--mute)' }}>Nichts gefunden. Versuch ein anderes Wort, z. B. „pdf“, „json“ oder „farbe“.</li>}
        </ul>
      </div>
    </div>
  )
}

/* ── Pages ── */
const ENGINES = { text: TextTool, calc: CalcTool, unit: UnitTool, image: ImageTool, file: FileTool, css: CssTool }
function ToolPage() {
  const { slug } = useParams()
  const t = BY_SLUG[slug]
  const s = useStore()
  useEffect(() => { if (t) { s.visit(t.slug); document.title = `${t.name} · Yomi` } return () => { document.title = 'Yomi · 読み' } }, [slug]) // eslint-disable-line
  if (!t) return <NotFound />
  const E = t.C || ENGINES[t.kind]
  const c = CAT[t.cat]
  const on = s.favs.includes(t.slug)
  const related = ALL.filter((x) => x.cat === t.cat && x.slug !== t.slug).slice(0, 8)
  return (
    <div className="sheet-wrap">
      <nav className="crumbs noprint" aria-label="Pfad"><Link to="/">Inhalt</Link><span aria-hidden="true">›</span><Link to={`/c/${t.cat}`}>Kapitel {c.name}</Link></nav>
      <article className="sheet" style={{ '--c': c.tab }}>
        <Link to={`/c/${t.cat}`} className="sheet-tab noprint" aria-label={`Kapitel ${c.name}`}><span className="k">{c.k}</span>{c.name}</Link>
        <header className="t-head noprint">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1>{t.name}</h1>
            <p className="lede">{t.desc}</p>
          </div>
          <button className={cx('btn sm', on && 'on')} onClick={() => s.toggleFav(t.slug)}>
            <Star fill={on ? 'currentColor' : 'none'} /> {on ? 'Auf dem Merkzettel' : 'Merken'}
          </button>
        </header>
        <Suspense fallback={<div className="skel" style={{ height: 200 }} />}>
          {E ? <E key={t.slug} def={t} /> : <div className="empty">Dieses Werkzeug fehlt noch.</div>}
        </Suspense>
        {t.help && <p className="note noprint" style={{ marginTop: 16 }}>{t.help}</p>}
      </article>
      <div className="noprint">
        <div className="notes-h"><h2>Mehr aus {c.name}</h2><Link className="hand-link" to={`/c/${t.cat}`}>alle {ALL.filter((x) => x.cat === t.cat).length} ansehen →</Link></div>
        <Grid tools={related} />
      </div>
    </div>
  )
}

function ListPage({ kind }) {
  const s = useStore()
  const list = (kind === 'fav' ? s.favs : s.recent).map((x) => BY_SLUG[x]).filter(Boolean)
  return (
    <div className="sheet-wrap">
      <nav className="crumbs" aria-label="Pfad"><Link to="/">Inhalt</Link></nav>
      <article className="sheet" style={{ '--c': '#fffef9' }}>
        <span className="sheet-tab"><span className="k">{kind === 'fav' ? '星' : '跡'}</span>{kind === 'fav' ? 'Merkzettel' : 'Verlauf'}</span>
        <header className="t-head">
          <div style={{ flex: 1 }}>
            <h1>{kind === 'fav' ? 'Merkzettel' : 'Zuletzt aufgeschlagen'}</h1>
            <p className="lede">{kind === 'fav' ? 'Tippe bei einem Werkzeug auf den Stern, um es hier anzukleben.' : 'Die Werkzeuge, die du zuletzt geöffnet hast. Gespeichert nur in diesem Browser.'}</p>
          </div>
          {kind !== 'fav' && list.length > 0 && <button className="btn sm" onClick={s.clearRecent}>Ausradieren</button>}
        </header>
        {list.length ? <Grid tools={list} /> : <div className="empty">{kind === 'fav' ? 'Noch nichts angeklebt.' : 'Noch nichts aufgeschlagen.'} <Link to="/">Zum Inhalt</Link></div>}
      </article>
    </div>
  )
}
function NotFound() {
  return <div className="sheet-wrap"><article className="sheet"><div className="empty">Diese Seite fehlt im Buch. <Link to="/">Zum Inhalt</Link></div></article></div>
}

function Header({ onPalette, inputRef }) {
  const loc = useLocation()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const home = loc.pathname === '/'
  const q = home ? sp.get('q') || '' : ''
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light')
  const flip = () => {
    const n = theme === 'dark' ? 'light' : 'dark'
    setTheme(n); document.documentElement.dataset.theme = n; localStorage.setItem('yomi:theme', n)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', n === 'dark' ? '#1b1a18' : '#e8e2d4')
  }
  const set = (v) => nav(v ? `/?q=${encodeURIComponent(v)}` : '/', { replace: home && !!q })
  return (
    <header className="head noprint">
      <Link to="/" className="logo" aria-label="Yomi, zum Inhalt">
        <span className="ring">読<svg className="boil" viewBox="0 0 58 58" aria-hidden="true"><path d="M33 4 C 12 2, 2 20, 5 33 C 9 50, 30 56, 44 48 C 56 40, 56 20, 44 10 C 38 5, 30 5, 26 7" /></svg></span>
        <b>Yomi</b>
      </Link>
      <div className="find">
        <label htmlFor="find">Ich suche</label>
        <input id="find" ref={inputRef} type="search" value={q} autoComplete="off" placeholder="… etwa „PDF zusammenfügen“"
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && q.trim()) { const h = search(q)[0]; if (h) nav(`/t/${h.slug}`) }
            if (e.key === 'Escape') { set(''); e.currentTarget.blur() }
          }} />
        <button className="kbd-btn" onClick={onPalette} title="Schnellsuche (⌘K)">⌘K</button>
        <svg className="under boil" viewBox="0 0 500 8" preserveAspectRatio="none" aria-hidden="true"><path d="M1 4 Q 125 1 250 5 T 499 3" /></svg>
      </div>
      <div className="seal" title="Alle Werkzeuge laufen in deinem Browser. Dateien werden nicht hochgeladen."><span>{ALL.length} Werkzeuge, alles bleibt auf deinem Gerät</span><i>私用<br />読</i></div>
      <button className="theme-btn" onClick={flip} aria-label={theme === 'dark' ? 'Helles Papier' : 'Dunkles Papier'} title={theme === 'dark' ? 'Helles Papier' : 'Dunkles Papier'}>{theme === 'dark' ? <Sun /> : <Moon />}</button>
    </header>
  )
}

export default function App() {
  const [pal, setPal] = useState(false)
  const loc = useLocation()
  const findRef = useRef()
  useEffect(() => {
    const k = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((x) => !x) }
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) { e.preventDefault(); findRef.current?.focus() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  useEffect(() => { if (loc.pathname.startsWith('/t/')) window.scrollTo(0, 0) }, [loc.pathname])
  // Zitternde Bleistiftlinien (ca. 7 Bilder pro Sekunde)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let b = 0
    const id = setInterval(() => { if (!document.hidden) document.documentElement.dataset.boil = b = (b + 1) % 3 }, 140)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="shell">
      <svg className="defs" aria-hidden="true" focusable="false">
        <filter id="boil0"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="1" /><feDisplacementMap in="SourceGraphic" scale="3" /></filter>
        <filter id="boil1"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="7" /><feDisplacementMap in="SourceGraphic" scale="3" /></filter>
        <filter id="boil2"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="13" /><feDisplacementMap in="SourceGraphic" scale="3" /></filter>
      </svg>
      <Header onPalette={() => setPal(true)} inputRef={findRef} />
      <main className="page">
        <Suspense fallback={<div className="skel" style={{ height: 300 }} />}>
          <Routes>
            <Route path="/" element={<Desk onSearch={() => findRef.current?.focus()} />} />
            <Route path="/c/:cat" element={<Desk onSearch={() => findRef.current?.focus()} />} />
            <Route path="/t/:slug" element={<ToolPage />} />
            <Route path="/favoriten" element={<ListPage kind="fav" />} />
            <Route path="/verlauf" element={<ListPage kind="recent" />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="foot noprint"><span><b>読</b> Yomi, privat und lokal</span><span>Nichts verlässt dein Gerät. Kein Konto, kein Tracking.</span></footer>
      <Palette open={pal} onClose={() => setPal(false)} />
    </div>
  )
}
