import { ImageMaker, AvatarMaker } from './composer.tsx'

const T = (slug, name, desc, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'text', fn, ...x })
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('de', { granularity: 'grapheme' }) : null
const graphemes = (s) => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s])
const URL_RE = /https?:\/\/[^\s]+/g
const HASH_RE = /#[\p{L}\p{N}_]+/gu

/* X zählt URLs als 23 und Emoji/CJK doppelt */
function xCount(s) {
  let n = 0
  const t = s.replace(URL_RE, () => { n += 23; return '' })
  for (const g of graphemes(t)) {
    const cp = g.codePointAt(0)
    const light = cp <= 0x10ff || (cp >= 0x2000 && cp <= 0x200d) || (cp >= 0x2010 && cp <= 0x201f) || (cp >= 0x2032 && cp <= 0x2037)
    n += g.length > 2 || !light ? 2 : 1
  }
  return n
}
const mastoCount = (s) => graphemes(s.replace(URL_RE, 'x'.repeat(23))).length

const PLATFORMS: [string, number, (t: string) => number][] = [
  ['X / Twitter', 280, xCount],
  ['X Premium', 25000, xCount],
  ['Threads', 500, (s) => graphemes(s).length],
  ['Bluesky', 300, (s) => graphemes(s).length],
  ['Mastodon', 500, mastoCount],
  ['Instagram Caption', 2200, (s) => graphemes(s).length],
  ['LinkedIn Post', 3000, (s) => s.length],
  ['LinkedIn Kommentar', 1250, (s) => s.length],
  ['TikTok Caption', 4000, (s) => graphemes(s).length],
  ['YouTube Titel', 100, (s) => graphemes(s).length],
  ['YouTube Beschreibung', 5000, (s) => s.length],
  ['Facebook Post', 63206, (s) => s.length],
  ['Pinterest Beschreibung', 500, (s) => graphemes(s).length],
  ['Meta-Description (SEO)', 160, (s) => s.length],
]

function Bars({ rows }: any) {
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {rows.map(([name, max, n]) => {
        const pct = Math.min(100, (n / max) * 100), over = n > max
        return (
          <div key={name}>
            <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}>
              <span>{name}</span>
              <span className="num" style={{ color: over ? 'var(--bad, #c0392b)' : 'var(--mute)', fontWeight: over ? 650 : 400 }}>{n.toLocaleString('de-DE')} / {max.toLocaleString('de-DE')}{over ? ` · ${(n - max).toLocaleString('de-DE')} zu viel` : ` · ${(max - n).toLocaleString('de-DE')} übrig`}</span>
            </div>
            <div style={{ height: 6, borderRadius: 4, background: 'var(--panel2)', overflow: 'hidden', marginTop: 4 }}>
              <div style={{ width: pct + '%', height: '100%', background: over ? '#c0392b' : pct > 90 ? '#d9822b' : 'var(--acc)', transition: 'width .2s' }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

const BLANK = { braille: '⠀', hangul: 'ㅤ', zwsp: '​', dot: '.' }
function keepBreaks(t, o) {
  const ch = BLANK[o.blank || 'braille']
  return t.replace(/\r/g, '').split('\n').map((l) => (o.trim === false ? l : l.replace(/[ \t]+$/, ''))).map((l) => (l.trim() === '' ? ch : l)).join('\n').replace(new RegExp(`^(${ch}\n)+|(\n${ch})+$`, 'g'), '')
}

function toHashtag(phrase, style) {
  const parts = phrase.normalize('NFC').replace(/^#/, '').split(/[^\p{L}\p{N}_]+/u).filter(Boolean)
  if (!parts.length) return ''
  if (style === 'lower') return '#' + parts.join('').toLowerCase()
  if (style === 'keep') return '#' + parts.join('')
  return '#' + parts.map((p) => p[0].toUpperCase() + p.slice(1)).join('')
}

const LIM = { x: 280, threads: 500, bsky: 300, masto: 500 }
function splitThread(text, o) {
  const limit = +o.limit || LIM[o.platform]
  const count = o.platform === 'x' ? xCount : (s) => graphemes(s).length
  const reserve = o.num === 'none' ? 0 : 8
  const max = limit - reserve
  const paras = text.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const chunks = []
  let cur = ''
  const push = () => { if (cur.trim()) chunks.push(cur.trim()); cur = '' }
  const add = (piece, sep) => {
    const t = cur ? cur + sep + piece : piece
    if (count(t) <= max) { cur = t; return true }
    return false
  }
  for (const p of paras) {
    if (add(p, '\n\n')) continue
    push()
    const sentences = p.match(/[^.!?…]+[.!?…]+["“”»«)]*\s*|[^.!?…]+$/g) || [p]
    for (const s0 of sentences) {
      const s = s0.trim()
      if (add(s, ' ')) continue
      push()
      if (count(s) <= max) { cur = s; continue }
      for (const w of s.split(/\s+/)) {
        if (add(w, ' ')) continue
        push()
        if (count(w) <= max) cur = w
        else { let g = graphemes(w); while (g.length) { chunks.push(g.slice(0, max).join('')); g = g.slice(max) } }
      }
    }
    if (o.para) push()
  }
  push()
  const n = chunks.length
  return chunks.map((c, i) => (o.num === 'none' ? c : o.num === 'pre' ? `${i + 1}/${n} ${c}` : o.num === 'emoji' ? `${c} 🧵${i + 1}/${n}` : `${c} ${i + 1}/${n}`))
}

const SAMPLE_POST = 'Neues Projekt: Yomi 🎉\nEine Sammlung kleiner Werkzeuge, die komplett im Browser laufen.\n\nKein Upload, kein Konto, keine Wartezeit.\n\nhttps://example.com/yomi #webdev #privacy #tools'

const img = (slug, name, desc, preset, x: Record<string, any> = {}) => ({ slug, name, desc, C: ImageMaker, preset, lock: true, k: 'bild vorlage größe', ...x })

export default [
  { slug: 'social-image-maker', name: 'Social-Media-Bild', desc: 'Post-Bilder für jede Plattform – Foto, Hintergrund, Überschrift.', C: ImageMaker, preset: 'ig-post', top: 1, k: 'instagram x linkedin youtube post bild grafik' },
  T('social-character-counter', 'Zeichenzähler für Social Media', 'Live-Limits für X, Instagram, LinkedIn, TikTok, YouTube und mehr.', (t) => {
    const tags = t.match(HASH_RE) || [], mentions = t.match(/@[\w.]+/g) || [], urls = t.match(URL_RE) || []
    return {
      kv: [['Zeichen (Grapheme)', graphemes(t).length, 1], ['Wörter', (t.match(/\S+/g) || []).length], ['Hashtags', tags.length], ['Erwähnungen', mentions.length], ['Links', urls.length], ['Zeilen', t ? t.split('\n').length : 0]],
      node: <Bars rows={PLATFORMS.map(([n, m, f]) => [n, m, f(t)])} />,
    }
  }, { sample: SAMPLE_POST, top: 1, tall: 1, k: 'twitter limit länge' }),
  T('caption-formatter', 'Caption formatieren', 'Instagram-sichere Zeilenumbrüche und aufgeräumte Hashtags.', (t, o) => {
    let body = t.replace(/\r/g, '')
    let tags = body.match(HASH_RE) || []
    if (o.move) body = body.replace(HASH_RE, '').replace(/[ \t]+$/gm, '').replace(/[ \t]{2,}/g, ' ')
    const uniq = []
    const seen = new Set()
    for (const h of tags) { const k = h.toLowerCase(); if (!seen.has(k)) { seen.add(k); uniq.push(h) } }
    tags = o.max ? uniq.slice(0, 30) : uniq
    let out = keepBreaks(body.trim(), o)
    if (o.move && tags.length) out += (o.gap ? '\n' + BLANK[o.blank] + '\n' + BLANK[o.blank] + '\n' : '\n\n') + tags.join(' ')
    if (!o.move && o.dedupe) { const s2 = new Set(); out = out.replace(HASH_RE, (h) => { const k = h.toLowerCase(); if (s2.has(k)) return ''; s2.add(k); return h }).replace(/ {2,}/g, ' ') }
    return { kv: [['Zeichen', graphemes(out).length], ['Hashtags', tags.length + (uniq.length > 30 && o.max ? ` (von ${uniq.length})` : '')], ['Limit Instagram', graphemes(out).length > 2200 ? 'überschritten' : 'ok']], text: out }
  }, {
    opts: [
      { k: 'blank', l: 'Leerzeile ersetzen durch', t: 'select', v: 'braille', o: [['braille', 'Unsichtbares Zeichen (⠀)'], ['hangul', 'Hangul-Füller'], ['zwsp', 'Zero-Width-Space'], ['dot', 'Punkt (.)']] },
      { k: 'move', l: 'Hashtags ans Ende', t: 'check', v: true },
      { k: 'gap', l: 'Hashtags mit Abstand absetzen', t: 'check', v: true, if: (v) => v.move },
      { k: 'dedupe', l: 'Doppelte Hashtags entfernen', t: 'check', v: true, if: (v) => !v.move },
      { k: 'max', l: 'Maximal 30 Hashtags', t: 'check', v: true },
    ],
    sample: 'Sonntag am See 🌅 #sunset #See\n\nManchmal reicht ein Spaziergang.   \n\n\nWer kommt nächstes Mal mit? #sunset #natur #wochenende',
    top: 1, k: 'instagram absatz',
  }),
  img('social-image-resizer', 'Bild für Social Media anpassen', 'Foto auf jede Plattformgröße bringen – mit Sicherheitsbereichen.', 'ig-post', { lock: false, mode: 'resize', k: 'zuschneiden größe ändern' }),
  img('instagram-post-image', 'Instagram-Post (1080×1080)', 'Quadratische Beiträge.', 'ig-post'),
  img('instagram-story-image', 'Instagram-Story (1080×1920)', 'Stories und Reel-Cover mit Sicherheitsbereich.', 'ig-story', { valign: 'center', align: 'center' }),
  img('x-post-image', 'X-/Twitter-Bild (1600×900)', 'Bilder im Feed, die nicht abgeschnitten werden.', 'x-post'),
  img('x-header-image', 'X-/Twitter-Header (1500×500)', 'Profil-Header mit Hilfslinie für das Profilbild.', 'x-header', { valign: 'center', align: 'right' }),
  img('linkedin-post-image', 'LinkedIn-Post (1200×627)', 'Feed-Bilder und Artikel-Cover.', 'li-post'),
  img('linkedin-banner-image', 'LinkedIn-Banner (1584×396)', 'Hintergrundbanner fürs Profil.', 'li-banner', { valign: 'center', align: 'right', kicker: '', sub: '' }),
  img('youtube-thumbnail-image', 'YouTube-Thumbnail (1280×720)', 'Kräftige Thumbnails mit großer, lesbarer Schrift.', 'yt-thumb', { outline: true, valign: 'center', weight: '900', tsize: 135, kicker: '', sub: '', title: 'SO GEHT’S IN 5 MINUTEN' }),
  img('youtube-banner-image', 'YouTube-Banner (2560×1440)', 'Kanalbild mit Sicherheitsbereich für TV, Desktop und Handy.', 'yt-banner', { valign: 'center', align: 'center' }),
  { slug: 'profile-picture-maker', name: 'Profilbild erstellen', desc: 'Quadratische oder runde Avatare aus jedem Foto.', C: AvatarMaker, k: 'avatar rund' },
  T('line-break-formatter', 'Zeilenumbrüche erhalten', 'Leerzeilen bleiben in Instagram- und LinkedIn-Posts erhalten.', (t, o) => keepBreaks(t, o), {
    opts: [{ k: 'blank', l: 'Leerzeile ersetzen durch', t: 'select', v: 'braille', o: [['braille', 'Unsichtbares Zeichen (⠀)'], ['hangul', 'Hangul-Füller'], ['zwsp', 'Zero-Width-Space'], ['dot', 'Punkt (.)']] }, { k: 'trim', l: 'Leerzeichen am Zeilenende entfernen', t: 'check', v: true }],
    sample: 'Erster Absatz.\n\nZweiter Absatz nach einer Leerzeile.\n\n\nDritter Absatz.',
  }),
  T('hashtag-formatter', 'Hashtags formatieren', 'Wörter in saubere, eindeutige #CamelCase-Hashtags verwandeln.', (t, o) => {
    const src = o.split === 'line' ? t.split('\n') : t.split(o.split === 'comma' ? /[,;\n]+/ : /[\s,;]+/)
    const seen = new Set(), out = []
    for (const p of src) { const h = toHashtag(p.trim(), o.style); if (h.length > 1 && !seen.has(h.toLowerCase())) { seen.add(h.toLowerCase()); out.push(h) } }
    return { kv: [['Hashtags', out.length], ['Zeichen', out.join(o.join === 'nl' ? '\n' : ' ').length]], text: out.join(o.join === 'nl' ? '\n' : ' ') }
  }, {
    opts: [
      { k: 'split', l: 'Ein Hashtag pro', t: 'select', v: 'comma', o: [['comma', 'Komma / Zeile'], ['line', 'Zeile'], ['space', 'Wort']] },
      { k: 'style', l: 'Schreibweise', t: 'select', v: 'camel', o: [['camel', '#CamelCase'], ['lower', '#kleinschreibung'], ['keep', 'Wie eingegeben']] },
      { k: 'join', l: 'Trennen mit', t: 'select', v: 'space', o: [['space', 'Leerzeichen'], ['nl', 'Zeilenumbruch']] },
    ],
    sample: 'web design, privacy first\nopen source, Web Design, kleine Werkzeuge',
  }),
  T('thread-splitter', 'Thread aufteilen', 'Langen Text in nummerierte Posts für X, Threads, Bluesky oder Mastodon teilen.', (t, o) => {
    const parts = splitThread(t, o)
    const count = o.platform === 'x' ? xCount : (s) => graphemes(s).length
    return { kv: [['Posts', parts.length, 1], ['Limit', +o.limit || LIM[o.platform]]], table: { head: ['#', 'Post', 'Zeichen'], rows: parts.map((p, i) => [i + 1, <span key={i} style={{ whiteSpace: 'pre-wrap' }}>{p}</span>, count(p)]) }, text: parts.join('\n\n———\n\n') }
  }, {
    opts: [
      { k: 'platform', l: 'Plattform', t: 'select', v: 'x', o: [['x', 'X / Twitter'], ['threads', 'Threads'], ['bsky', 'Bluesky'], ['masto', 'Mastodon']] },
      { k: 'limit', l: 'Zeichen pro Post', t: 'number', v: '', ph: 'automatisch', hint: 'X 280 · Threads 500 · Bluesky 300 · Mastodon 500' },
      { k: 'num', l: 'Nummerierung', t: 'select', v: 'post', o: [['post', 'Am Ende (1/5)'], ['pre', 'Am Anfang (1/5)'], ['emoji', '🧵 1/5'], ['none', 'Keine']] },
      { k: 'para', l: 'Absätze immer als neuen Post', t: 'check' },
    ],
    sample: 'Ich habe die letzten Wochen an einer Sammlung kleiner Browser-Werkzeuge gearbeitet. Die Idee ist einfach: Alles läuft lokal, nichts wird hochgeladen, und man braucht kein Konto.\n\nWarum? Weil ich es leid war, für jede Kleinigkeit eine Datei an einen fremden Server zu schicken. Bilder verkleinern, PDFs zusammenfügen, JSON formatieren – das kann der Browser heute alles selbst.\n\nDas Ergebnis heißt Yomi. Es gibt über 500 Werkzeuge, sortiert nach Kategorien, mit Suche und Favoriten. Feedback ist willkommen!',
    tall: 1,
  }),
]
