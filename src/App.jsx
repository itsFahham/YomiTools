import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Search, Star, Clock, Home as HomeIcon, Moon, Sun, Menu, ChevronRight, Lock } from 'lucide-react'
import { CATS, CAT } from './tools/cats.js'
import { ALL, BY_SLUG, search } from './tools/index.js'
import { useLocal, cx } from './lib/ui.jsx'
import { TextTool, CalcTool, UnitTool, ImageTool, FileTool, CssTool } from './lib/engines.jsx'

const Home = lazy(() => import('./home/Home.jsx'))

/* ── favourites / recents (shared store) ── */
const listeners = new Set()
function useStore() {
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

export function ToolCard({ t }) {
  const s = useStore()
  const on = s.favs.includes(t.slug)
  return (
    <Link to={`/t/${t.slug}`} className="tcard">
      <b>{t.name}</b>
      <small>{t.desc}</small>
      <button
        className={cx('star', on && 'on')}
        aria-label={on ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); s.toggleFav(t.slug) }}
      ><Star fill={on ? 'currentColor' : 'none'} /></button>
    </Link>
  )
}
export function Grid({ tools }) {
  return <div className="grid">{tools.map((t) => <ToolCard key={t.slug} t={t} />)}</div>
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
function CategoryPage() {
  const { cat } = useParams()
  const c = CAT[cat]
  const tools = ALL.filter((t) => t.cat === cat)
  if (!c) return <NotFound />
  return (
    <>
      <div className="crumb"><Link to="/">Start</Link><ChevronRight size={14} />{c.name}</div>
      <h1>{c.name}</h1>
      <p className="lede">{c.desc} {tools.length} Werkzeuge, alle lokal im Browser.</p>
      <Grid tools={tools} />
    </>
  )
}

const ENGINES = { text: TextTool, calc: CalcTool, unit: UnitTool, image: ImageTool, file: FileTool, css: CssTool }
function ToolPage() {
  const { slug } = useParams()
  const t = BY_SLUG[slug]
  const s = useStore()
  useEffect(() => { if (t) { s.visit(t.slug); document.title = `${t.name} · Yomi` } return () => { document.title = 'Yomi · 読み' } }, [slug]) // eslint-disable-line
  if (!t) return <NotFound />
  const E = t.C || ENGINES[t.kind]
  const on = s.favs.includes(t.slug)
  const related = ALL.filter((x) => x.cat === t.cat && x.slug !== t.slug).slice(0, 8)
  return (
    <>
      <div className="crumb noprint"><Link to="/">Start</Link><ChevronRight size={14} /><Link to={`/c/${t.cat}`}>{CAT[t.cat].name}</Link></div>
      <div className="row noprint" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>{t.name}</h1>
          <p className="lede">{t.desc}</p>
        </div>
        <button className={cx('btn sm', on && 'on')} onClick={() => s.toggleFav(t.slug)}>
          <Star fill={on ? 'currentColor' : 'none'} style={on ? { color: 'var(--acc)' } : null} /> {on ? 'Favorit' : 'Merken'}
        </button>
      </div>
      <Suspense fallback={<div className="skel" style={{ height: 200 }} />}>
        {E ? <E key={t.slug} def={t} /> : <div className="empty">Dieses Werkzeug fehlt noch.</div>}
      </Suspense>
      {t.help && <p className="note noprint" style={{ marginTop: 16 }}>{t.help}</p>}
      <div className="noprint">
        <h2>Mehr aus {CAT[t.cat].name}</h2>
        <Grid tools={related} />
      </div>
    </>
  )
}

function ListPage({ kind }) {
  const s = useStore()
  const list = (kind === 'fav' ? s.favs : s.recent).map((x) => BY_SLUG[x]).filter(Boolean)
  return (
    <>
      <div className="row"><h1 style={{ flex: 1 }}>{kind === 'fav' ? 'Favoriten' : 'Zuletzt benutzt'}</h1>
        {kind !== 'fav' && list.length > 0 && <button className="btn sm" onClick={s.clearRecent}>Verlauf leeren</button>}
      </div>
      <p className="lede">{kind === 'fav' ? 'Tippe auf den Stern bei einem Werkzeug, um es hier zu sammeln.' : 'Die Werkzeuge, die du zuletzt geöffnet hast. Gespeichert nur in diesem Browser.'}</p>
      {list.length ? <Grid tools={list} /> : <div className="empty">{kind === 'fav' ? 'Noch keine Favoriten.' : 'Noch nichts geöffnet.'} <Link to="/">Werkzeuge ansehen</Link></div>}
    </>
  )
}
function NotFound() {
  return <div className="empty">Diese Seite gibt es nicht. <Link to="/">Zur Startseite</Link></div>
}

export default function App() {
  const [pal, setPal] = useState(false)
  const [menu, setMenu] = useState(false)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light')
  const loc = useLocation()
  const s = useStore()
  const mainRef = useRef()
  useEffect(() => {
    const k = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((x) => !x) }
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); setPal(true) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  useEffect(() => { setMenu(false); window.scrollTo(0, 0) }, [loc.pathname])
  const flip = () => {
    const n = theme === 'dark' ? 'light' : 'dark'
    setTheme(n); document.documentElement.dataset.theme = n; localStorage.setItem('yomi:theme', n)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', n === 'dark' ? '#12110f' : '#f3efe6')
  }
  const count = (c) => ALL.filter((t) => t.cat === c).length
  return (
    <div className="shell">
      <aside className={cx('side', menu && 'open')}>
        <Link to="/" className="brand"><span className="mark">読</span><span><b>Yomi</b><small>{ALL.length} Werkzeuge · lokal</small></span></Link>
        <nav className="nav">
          <NavLink to="/" end><HomeIcon /> Start</NavLink>
          <NavLink to="/favoriten"><Star /> Favoriten <span>{s.favs.length || ''}</span></NavLink>
          <NavLink to="/verlauf"><Clock /> Zuletzt benutzt</NavLink>
        </nav>
        <div className="nav-h">Kategorien</div>
        <nav className="nav">
          {CATS.map((c) => { const I = c.icon; return <NavLink key={c.id} to={`/c/${c.id}`}><I /> {c.name} <span>{count(c.id)}</span></NavLink> })}
        </nav>
        <div className="foot">
          <button className="btn sm" onClick={flip} aria-label="Farbschema wechseln">{theme === 'dark' ? <Sun /> : <Moon />} {theme === 'dark' ? 'Hell' : 'Dunkel'}</button>
        </div>
      </aside>
      <div className="main" ref={mainRef}>
        <header className="topbar noprint">
          <button className="btn sm ghost menu-btn" onClick={() => setMenu((x) => !x)} aria-label="Menü" aria-expanded={menu}><Menu /></button>
          <button className="search-btn" onClick={() => setPal(true)}><Search size={16} /> Werkzeug suchen … <kbd>⌘K</kbd></button>
          <span className="sp" />
          <span className="pill" title="Alle Werkzeuge laufen in deinem Browser. Dateien werden nicht hochgeladen."><Lock size={11} style={{ verticalAlign: -1 }} /> Nichts verlässt dein Gerät</span>
        </header>
        <main className="page">
          <Suspense fallback={<div className="skel" style={{ height: 300 }} />}>
            <Routes>
              <Route path="/" element={<Home onSearch={() => setPal(true)} />} />
              <Route path="/c/:cat" element={<CategoryPage />} />
              <Route path="/t/:slug" element={<ToolPage />} />
              <Route path="/favoriten" element={<ListPage kind="fav" />} />
              <Route path="/verlauf" element={<ListPage kind="recent" />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </main>
      </div>
      <Palette open={pal} onClose={() => setPal(false)} />
    </div>
  )
}
