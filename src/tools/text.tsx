import { useMemo, useState } from 'react'
import TurndownService from 'turndown'
import { CopyBtn, DlBtn, Drop, KV, Table, useLocal, fmtN } from '../lib/ui.tsx'
import {
  esc, lines, stats, mins, diffHtml, md, sanitize, ghAnchor, fancy, FANCY_STYLES, toPlain, upsideDown,
  encryptBytes, decryptBytes, b64, utf8, deutf8, shuffle, LOREM, randInt, CASES as CASE_FNS,
} from '../lib/textfx.ts'

const T = (slug, name, desc, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'text', fn, ...x })
const uniq = (arr) => [...new Set(arr)]
const listOut = (arr, label = 'Treffer') => ({ kv: [[label, arr.length]], text: arr.join('\n') })
const SAMPLE = 'Yomi bündelt viele kleine Werkzeuge an einem Ort.\nAlles läuft direkt im Browser.\n\nSchreib hier deinen eigenen Text hinein!'

/* ── Markdown editor ── */
function MarkdownEditor({ def }: any) {
  const [s, setS] = useLocal('md-editor', '# Überschrift\n\nSchreib **Markdown** und sieh das Ergebnis sofort.\n\n- Listen\n- [Links](https://example.com)\n- `Code`\n\n| Spalte | Wert |\n|---|---|\n| A | 1 |\n\n> Zitat\n')
  const html = useMemo(() => md(s), [s])
  const full = () => `<!doctype html><meta charset="utf-8"><title>Dokument</title><style>body{font:16px/1.6 system-ui;max-width:720px;margin:40px auto;padding:0 20px}pre{background:#f4f4f4;padding:10px}</style>${html}`
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <CopyBtn text={s} label="Markdown kopieren" /><CopyBtn text={html} label="HTML kopieren" />
        <DlBtn data={s} name="dokument.md" type="text/markdown" label=".md speichern" /><DlBtn data={full} name="dokument.html" type="text/html" label=".html speichern" />
        <button className="btn sm" onClick={() => { const w = window.open(''); w.document.write(full()); w.document.close(); w.print() }}>Als PDF drucken</button>
        <span className="note">{stats(s).words} Wörter · wird automatisch in diesem Browser gespeichert</span>
      </div>
      <div className="two">
        <textarea value={s} onChange={(e) => setS(e.target.value)} style={{ minHeight: 520 }} spellCheck={false} aria-label="Markdown" />
        <div className="md" style={{ minHeight: 520 }} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </>
  )
}
function MarkdownPreview() {
  const [s, setS] = useState('')
  return (
    <>
      <Drop onFiles={async (f) => setS(await f[0].text())} accept=".md,.markdown,.txt,text/*" small={!!s} label="Markdown-Datei wählen" />
      {s && <div className="md" style={{ marginTop: 14, maxHeight: 'none' }} dangerouslySetInnerHTML={{ __html: md(s) }} />}
    </>
  )
}

/* ── Fancy text ── */
function FancyAll({ def }: any) {
  const [s, setS] = useState(def.sample || 'Yomi Werkzeuge 2026')
  const styles = def.only || FANCY_STYLES
  return (
    <>
      <input type="text" value={s} onChange={(e) => setS(e.target.value)} style={{ fontSize: 16, marginBottom: 14 }} aria-label="Text" />
      <Table rows={styles.map((st) => { const v = fancy(st, s); return [<small key="a" className="note">{st}</small>, <span key="b" style={{ fontSize: 18 }}>{v}</span>, <CopyBtn key="c" text={v} label="" />] })} />
    </>
  )
}

/* ── Redactor ── */
const RED = {
  email: [/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'E-Mails'],
  phone: [/(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s/-]?)\d{3,}[\s-]?\d{2,}/g, 'Telefonnummern'],
  card: [/\b(?:\d[ -]?){13,19}\b/g, 'Kartennummern'],
  iban: [/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g, 'IBANs'],
  ip: [/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, 'IP-Adressen'],
  url: [/https?:\/\/\S+/g, 'Links'],
}

/* ── Encrypt / decrypt ── */
async function encText(t, o) { if (!o.pass) return { error: 'Bitte ein Passwort eingeben.' }; return b64.enc(await encryptBytes(utf8(t), o.pass)) }
async function decText(t, o) { if (!o.pass) return { error: 'Bitte das Passwort eingeben.' }; return deutf8(await decryptBytes(b64.dec(t.trim()), o.pass)) }

const td = () => { const t = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' }); return t }

export default [
  { slug: 'markdown-editor', name: 'Markdown-Editor', desc: 'Markdown schreiben mit sicherer Live-Vorschau.', C: MarkdownEditor, top: 1 },
  T('text-cleaner', 'Text bereinigen', 'Leerzeichen kürzen, Duplikate entfernen, sortieren und aufräumen.', (t, o) => {
    let L = lines(t)
    if (o.trim) L = L.map((l) => l.trim())
    if (o.spaces) L = L.map((l) => l.replace(/[ \t]+/g, ' '))
    if (o.empty) L = L.filter((l) => l.trim())
    if (o.dedupe) L = uniq(L)
    if (o.sort) L = L.sort((a, b) => a.localeCompare(b, 'de', { numeric: true }))
    if (o.quotes) L = L.map((l) => l.replace(/[„“”]/g, '"').replace(/[‚‘’]/g, "'"))
    if (o.html) L = L.map((l) => l.replace(/<[^>]+>/g, ''))
    return L.join('\n')
  }, { opts: [{ k: 'trim', l: 'Zeilen trimmen', t: 'check', v: true }, { k: 'spaces', l: 'Mehrfache Leerzeichen', t: 'check', v: true }, { k: 'empty', l: 'Leere Zeilen löschen', t: 'check', v: true }, { k: 'dedupe', l: 'Doppelte Zeilen löschen', t: 'check' }, { k: 'sort', l: 'Sortieren', t: 'check' }, { k: 'quotes', l: 'Gerade Anführungszeichen', t: 'check' }, { k: 'html', l: 'HTML-Tags entfernen', t: 'check' }], sample: '  Apfel  \n\nBirne\nApfel\n   Kirsche   mit   Leerzeichen' }),
  T('word-counter', 'Wörter zählen', 'Wörter zählen, während du tippst oder einfügst.', (t) => { const s = stats(t); return [['Wörter', fmtN(s.words), 1], ['Zeichen', fmtN(s.chars)], ['Ohne Leerzeichen', fmtN(s.charsNoSpace)], ['Sätze', s.sentences], ['Absätze', s.paras], ['Lesezeit', mins(s.read)]] }, { sample: SAMPLE, tall: 1 }),
  T('case-converter', 'Groß-/Kleinschreibung', 'GROSS, klein, Titel, Satz und Code-Schreibweisen.', (t, o) => CASE_FNS[o.c](t), { opts: [{ k: 'c', l: 'Schreibweise', t: 'radio', v: 'upper', o: [['upper', 'GROSS'], ['lower', 'klein'], ['title', 'Titel'], ['sentence', 'Satz'], ['camel', 'camelCase'], ['pascal', 'PascalCase'], ['snake', 'snake_case'], ['kebab', 'kebab-case'], ['constant', 'CONSTANT'], ['alternating', 'aLtErNiErEnD'], ['inverse', 'iNVERTIERT']] }], sample: 'Hallo Welt, das ist ein Test' }),
  { slug: 'markdown-preview', name: 'Markdown-Vorschau', desc: 'Eine Markdown-Datei in voller Breite anzeigen.', C: MarkdownPreview },
  T('text-analyzer', 'Textanalyse', 'Wörter, Sätze, Absätze, Lesezeit und häufigste Wörter.', (t) => {
    const s = stats(t)
    const freq: Record<string, any> = {}
    s.wordList.forEach((w) => { const k = w.toLowerCase(); if (k.length > 2) freq[k] = (freq[k] || 0) + 1 })
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 25)
    return { kv: [['Wörter', fmtN(s.words)], ['Einzigartige Wörter', fmtN(s.unique)], ['Zeichen', fmtN(s.chars)], ['Sätze', s.sentences], ['Absätze', s.paras], ['Zeilen', s.lines], ['Ø Wortlänge', fmtN(s.avgWord, 1)], ['Ø Wörter pro Satz', fmtN(s.avgSent, 1)], ['Lesezeit', mins(s.read)], ['Sprechzeit', mins(s.speak)], ['Lesbarkeit (Flesch)', fmtN(s.flesch, 0)]], table: { head: ['Wort', 'Anzahl', 'Anteil'], rows: top.map(([w, n]) => [w, n, fmtN((n / s.words) * 100, 1) + ' %']) } }
  }, { sample: SAMPLE, tall: 1 }),
  T('character-counter', 'Zeichen zählen', 'Zeichen mit und ohne Leerzeichen, Bytes und Limits.', (t) => { const s = stats(t); return [['Zeichen', fmtN(s.chars), 1], ['Ohne Leerzeichen', fmtN(s.charsNoSpace)], ['Bytes (UTF-8)', fmtN(s.bytes)], ['Buchstaben', (t.match(/\p{L}/gu) || []).length], ['Ziffern', (t.match(/\p{N}/gu) || []).length], ['Leerzeichen', (t.match(/ /g) || []).length], ['Satzzeichen', (t.match(/\p{P}/gu) || []).length], ['Zeilen', s.lines], ['SMS-Teile (160)', Math.ceil(s.chars / 160) || 0], ['X/Twitter (280)', `${s.chars}/280`]] }, { sample: SAMPLE }),
  T('reading-time', 'Lesezeit', 'Lese- und Sprechdauer schätzen.', (t, o) => { const s = stats(t); return [['Lesezeit', mins(s.words / o.wpm), 1], ['Sprechzeit', mins(s.words / o.spm)], ['Wörter', fmtN(s.words)]] }, { opts: [{ k: 'wpm', l: 'Lesetempo (Wörter/min)', t: 'number', v: 230 }, { k: 'spm', l: 'Sprechtempo (Wörter/min)', t: 'number', v: 140 }], sample: SAMPLE, tall: 1 }),
  T('remove-duplicate-lines', 'Doppelte Zeilen entfernen', 'Behält das erste Vorkommen jeder Zeile.', (t, o) => { const seen = new Set(); const out = lines(t).filter((l) => { const k = (o.trim ? l.trim() : l); const kk = o.ci ? k.toLowerCase() : k; if (seen.has(kk)) return false; seen.add(kk); return true }); return { kv: [['Entfernt', lines(t).length - out.length]], text: out.join('\n') } }, { opts: [{ k: 'ci', l: 'Groß/klein ignorieren', t: 'check' }, { k: 'trim', l: 'Leerzeichen ignorieren', t: 'check', v: true }], sample: 'eins\nzwei\neins\ndrei\nzwei' }),
  T('sort-lines', 'Zeilen sortieren', 'Alphabetisch, natürlich oder nach Länge.', (t, o) => { let L = lines(t); const c = new Intl.Collator('de', { numeric: o.m === 'natural', sensitivity: o.ci ? 'base' : 'variant' }); L.sort(o.m === 'length' ? (a, b) => a.length - b.length : o.m === 'num' ? (a, b) => parseFloat(a) - parseFloat(b) : c.compare); if (o.rev) L.reverse(); return L.join('\n') }, { opts: [{ k: 'm', l: 'Sortierung', t: 'select', v: 'alpha', o: [['alpha', 'Alphabetisch'], ['natural', 'Natürlich (2 vor 10)'], ['length', 'Nach Länge'], ['num', 'Numerisch']] }, { k: 'rev', l: 'Absteigend', t: 'check' }, { k: 'ci', l: 'Groß/klein ignorieren', t: 'check', v: true }], sample: 'Datei 10\nDatei 2\nbanane\nApfel\nDatei 1' }),
  T('reverse-lines', 'Zeilen umkehren', 'Die Reihenfolge der Zeilen umdrehen.', (t) => lines(t).reverse().join('\n'), { sample: 'eins\nzwei\ndrei' }),
  T('remove-empty-lines', 'Leere Zeilen entfernen', 'Alle leeren Zeilen löschen.', (t, o) => (o.collapse ? t.replace(/\n\s*\n\s*\n+/g, '\n\n') : lines(t).filter((l) => l.trim()).join('\n')), { opts: [{ k: 'collapse', l: 'Nur mehrfache Leerzeilen auf eine reduzieren', t: 'check' }], sample: 'a\n\n\nb\n\nc' }),
  T('extract-urls', 'URLs extrahieren', 'Alle Links aus einem Text ziehen.', (t, o) => { let r = t.match(/\b(?:https?:\/\/|www\.)[^\s<>"'()]+[^\s<>"'().,;:!?]/gi) || []; if (o.u) r = uniq(r); return listOut(r) }, { opts: [{ k: 'u', l: 'Nur einmalige', t: 'check', v: true }], sample: 'Besuch https://example.com/seite?x=1 und www.test.de, dann https://example.com/seite?x=1.' }),
  T('extract-emails', 'E-Mails extrahieren', 'Jede E-Mail-Adresse finden.', (t, o) => { let r = t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []; if (o.l) r = r.map((x) => x.toLowerCase()); if (o.u) r = uniq(r); if (o.s) r.sort(); return listOut(r) }, { opts: [{ k: 'u', l: 'Nur einmalige', t: 'check', v: true }, { k: 'l', l: 'Kleinschreiben', t: 'check', v: true }, { k: 's', l: 'Sortieren', t: 'check' }], sample: 'Kontakt: anna@example.com, Bob@Example.com; info@firma.example' }),
  T('extract-hashtags', 'Hashtags extrahieren', '#Hashtags aus Beiträgen sammeln.', (t, o) => { let r = t.match(/#[\p{L}\p{N}_]+/gu) || []; if (o.u) r = uniq(r.map((x) => x.toLowerCase())); return listOut(r) }, { opts: [{ k: 'u', l: 'Nur einmalige', t: 'check', v: true }], sample: 'Toller Tag! #Sommer #urlaub #Sommer #München2026' }),
  T('extract-mentions', 'Erwähnungen extrahieren', '@Erwähnungen aus Beiträgen sammeln.', (t, o) => { let r = t.match(/(?<![\w.])@[\w.]{1,30}\w/g) || []; if (o.u) r = uniq(r); return listOut(r) }, { opts: [{ k: 'u', l: 'Nur einmalige', t: 'check', v: true }], sample: 'Danke @anna und @bob.dev! Mail: a@b.de' }),
  { slug: 'lorem-ipsum', name: 'Lorem Ipsum', desc: 'Platzhalter-Absätze, -Sätze oder -Wörter.', kind: 'calc', f: [{ k: 'n', l: 'Anzahl', t: 'number', v: 3, min: 1 }, { k: 'u', l: 'Einheit', t: 'select', v: 'p', o: [['p', 'Absätze'], ['s', 'Sätze'], ['w', 'Wörter']] }, { k: 'start', l: 'Mit „Lorem ipsum“ beginnen', t: 'check', v: true }, { k: 'html', l: 'Als HTML <p>', t: 'check' }], fn: (o) => {
    const w = (n) => Array.from({ length: n }, () => LOREM[randInt(LOREM.length)])
    const sent = () => { const s = w(8 + randInt(10)).join(' '); return s[0].toUpperCase() + s.slice(1) + '.' }
    const para = () => Array.from({ length: 4 + randInt(4) }, sent).join(' ')
    const n = Math.min(500, Math.max(1, o.n || 1))
    let out = o.u === 'w' ? [w(n).join(' ')] : o.u === 's' ? [Array.from({ length: n }, sent).join(' ')] : Array.from({ length: n }, para)
    if (o.start) out[0] = 'Lorem ipsum dolor sit amet, ' + out[0].charAt(0).toLowerCase() + out[0].slice(1)
    return { text: o.html ? out.map((p) => `<p>${p}</p>`).join('\n') : out.join('\n\n') }
  } },
  T('text-diff', 'Text vergleichen', 'Zwei Versionen eines Textes vergleichen.', ({ a, b }, o) => { const d = diffHtml(a, b, o.m, o); return { kv: [['Hinzugefügt', d.add], ['Entfernt', d.del]], html: d.html, cls: 'out diff' } }, { two: ['Original', 'Geändert'], opts: [{ k: 'm', l: 'Vergleich', t: 'radio', v: 'line', o: [['line', 'Zeilen'], ['word', 'Wörter'], ['char', 'Zeichen']] }, { k: 'ignoreCase', l: 'Groß/klein ignorieren', t: 'check' }, { k: 'ignoreWs', l: 'Leerraum ignorieren', t: 'check' }], sample: 'Der schnelle braune Fuchs\nspringt über den Hund.', sampleB: 'Der flinke braune Fuchs\nspringt über den faulen Hund.' }),
  T('find-replace', 'Suchen & Ersetzen', 'Text ersetzen, einfach oder mit regulären Ausdrücken.', (t, o) => {
    if (!o.f) return t
    const re = o.re ? new RegExp(o.f, 'g' + (o.ci ? 'i' : '') + 'mu') : new RegExp(o.f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g' + (o.ci ? 'i' : ''))
    const n = (t.match(re) || []).length
    return { kv: [['Ersetzungen', n]], text: t.replace(re, o.re ? o.r.replace(/\\n/g, '\n').replace(/\\t/g, '\t') : () => o.r) }
  }, { opts: [{ k: 'f', l: 'Suchen', v: 'Apfel' }, { k: 'r', l: 'Ersetzen durch', v: 'Birne' }, { k: 're', l: 'Regulärer Ausdruck', t: 'check' }, { k: 'ci', l: 'Groß/klein ignorieren', t: 'check' }], sample: 'Ein Apfel am Tag. Apfelkuchen schmeckt.' }),
  T('line-numbers', 'Zeilennummern', 'Zeilennummern hinzufügen oder entfernen.', (t, o) => o.m === 'rm' ? lines(t).map((l) => l.replace(/^\s*\d+[.:)\]|-]?\s?/, '')).join('\n') : lines(t).map((l, i) => { const n = String(i + +o.start); return (o.pad ? n.padStart(String(lines(t).length + +o.start - 1).length, '0') : n) + o.sep + l }).join('\n'), { opts: [{ k: 'm', l: 'Aktion', t: 'radio', v: 'add', o: [['add', 'Hinzufügen'], ['rm', 'Entfernen']] }, { k: 'start', l: 'Start bei', t: 'number', v: 1 }, { k: 'sep', l: 'Trenner', v: '. ' }, { k: 'pad', l: 'Mit Nullen auffüllen', t: 'check' }], sample: 'erste Zeile\nzweite Zeile\ndritte Zeile' }),
  T('markdown-to-html', 'Markdown zu HTML', 'Markdown in sauberes, bereinigtes HTML umwandeln.', (t, o) => (o.p ? { html: md(t), text: md(t) } : md(t)), { opts: [{ k: 'p', l: 'Vorschau zeigen', t: 'check', v: true }], sample: '# Titel\n\n**Fett** und _kursiv_\n\n- eins\n- zwei', outName: 'dokument.html' }),
  T('html-to-markdown', 'HTML zu Markdown', 'HTML (vorher bereinigt) in Markdown umwandeln.', (t) => td().turndown(sanitize(t)), { sample: '<h1>Titel</h1><p>Ein <strong>fetter</strong> Satz mit <a href="https://example.com">Link</a>.</p><ul><li>eins</li><li>zwei</li></ul>', outName: 'dokument.md' }),
  T('markdown-toc', 'Markdown-Inhaltsverzeichnis', 'Inhaltsverzeichnis mit GitHub-Ankern erzeugen.', (t, o) => {
    let inCode = false
    const hs = lines(t).filter((l) => { if (/^```/.test(l)) inCode = !inCode; return !inCode && /^#{1,6}\s/.test(l) })
    const count: Record<string, any> = {}
    return hs.map((h) => { const lvl = h.match(/^#+/)[0].length; if (lvl > o.max || lvl < o.min) return null; const txt = h.replace(/^#+\s*/, '').replace(/\s*#*$/, ''); let a = ghAnchor(txt); if (count[a] != null) a += '-' + ++count[a]; else count[a] = 0; return `${'  '.repeat(lvl - o.min)}- [${txt}](#${a})` }).filter(Boolean).join('\n')
  }, { opts: [{ k: 'min', l: 'Ab Ebene', t: 'number', v: 1, min: 1, max: 6 }, { k: 'max', l: 'Bis Ebene', t: 'number', v: 3, min: 1, max: 6 }], sample: '# Projekt\n## Installation\n## Nutzung\n### Optionen\n## Lizenz' }),
  T('markdown-link-extractor', 'Markdown-Links extrahieren', 'Alle Links, Bilder und Referenzen einer Markdown-Datei.', (t) => {
    const rows = []
    for (const m of t.matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)) rows.push([m[1] ? 'Bild' : 'Link', m[2], m[3]])
    for (const m of t.matchAll(/^\s*\[([^\]]+)\]:\s*(\S+)/gm)) rows.push(['Referenz', m[1], m[2]])
    for (const m of t.matchAll(/<(https?:\/\/[^>]+)>/g)) rows.push(['Autolink', '', m[1]])
    return { kv: [['Gefunden', rows.length]], table: { head: ['Typ', 'Text', 'Ziel'], rows }, text: rows.map((r) => r[2]).join('\n') }
  }, { sample: 'Siehe [Doku](https://example.com/docs "Titel") und ![Logo](logo.png).\n\n[ref]: https://example.com/ref' }),
  T('markdown-formatter', 'Markdown formatieren', 'Einheitliche Überschriften, Aufzählungen und Abstände.', (t, o) => {
    let s = t.replace(/\r\n/g, '\n')
    s = s.replace(/^(.+)\n=+\s*$/gm, '# $1').replace(/^(.+)\n-+\s*$/gm, '## $1')
    s = s.replace(/^(#{1,6})([^#\s])/gm, '$1 $2').replace(/^(\s*)[*+]\s+/gm, `$1${o.b} `)
    s = s.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')
    s = s.replace(/([^\n])\n(#{1,6} )/g, '$1\n\n$2').replace(/^(#{1,6} .*)\n([^\n#])/gm, '$1\n\n$2')
    return s.trim() + '\n'
  }, { opts: [{ k: 'b', l: 'Aufzählungszeichen', t: 'select', v: '-', o: ['-', '*', '+'] }], sample: 'Titel\n=====\n*  eins\n+ zwei\n##Abschnitt\nText   \n\n\n\nmehr' }),
  T('duplicate-word-finder', 'Wortwiederholungen finden', 'Häufige Wörter und versehentliche Doppelungen wie „die die“.', (t) => {
    const doubles = [...t.matchAll(/\b(\p{L}+)\s+\1\b/giu)].map((m) => m[0])
    const freq: Record<string, any> = {}
    ;(t.toLowerCase().match(/\p{L}{4,}/gu) || []).forEach((w) => (freq[w] = (freq[w] || 0) + 1))
    const top = Object.entries(freq).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 40)
    const html = esc(t).replace(/\b(\p{L}+)(\s+)\1\b/giu, '<mark>$1$2$1</mark>')
    return { kv: [['Doppelungen', doubles.length], ['Wiederholte Wörter', top.length]], html, cls: 'out', table: { head: ['Wort', 'Anzahl'], rows: top } }
  }, { sample: 'Das ist ist ein Test. Der Test zeigt, dass der Test die die Wiederholungen findet.' }),
  T('repeated-phrase-finder', 'Wiederholte Phrasen', 'Wortgruppen, die mehrfach vorkommen.', (t, o) => {
    const w = (t.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [])
    const f: Record<string, any> = {}
    for (let n = o.max; n >= o.min; n--) for (let i = 0; i + n <= w.length; i++) { const p = w.slice(i, i + n).join(' '); f[p] = (f[p] || 0) + 1 }
    const rows = Object.entries(f).filter(([, c]) => c > 1).sort((a, b) => b[1] * b[0].length - a[1] * a[0].length).slice(0, 80)
    return { kv: [['Phrasen', rows.length]], table: { head: ['Phrase', 'Anzahl'], rows } }
  }, { opts: [{ k: 'min', l: 'Min. Wörter', t: 'number', v: 2, min: 2 }, { k: 'max', l: 'Max. Wörter', t: 'number', v: 5, min: 2, max: 10 }], sample: 'Am Ende des Tages zählt das Ergebnis. Am Ende des Tages sind alle müde. Das Ergebnis zählt.' }),
  T('shuffle-lines', 'Zeilen mischen', 'Die Reihenfolge der Zeilen zufällig ändern.', (t) => shuffle(lines(t)).join('\n'), { button: 'Mischen', sample: 'eins\nzwei\ndrei\nvier\nfünf' }),
  T('trim-whitespace', 'Leerraum kürzen', 'Leerzeichen am Anfang und Ende jeder Zeile entfernen.', (t, o) => lines(t).map((l) => (o.m === 'both' ? l.trim() : o.m === 'start' ? l.trimStart() : l.trimEnd())).join('\n'), { opts: [{ k: 'm', l: 'Wo', t: 'radio', v: 'both', o: [['both', 'Beide Seiten'], ['start', 'Anfang'], ['end', 'Ende']] }], sample: '   eins   \n\tzwei  \n  drei' }),
  T('remove-extra-spaces', 'Doppelte Leerzeichen entfernen', 'Mehrere Leerzeichen zu einem zusammenfassen.', (t, o) => (o.nl ? t.replace(/\s+/g, ' ').trim() : t.replace(/[ \t ]+/g, ' ').replace(/ +\n/g, '\n')), { opts: [{ k: 'nl', l: 'Auch Zeilenumbrüche entfernen', t: 'check' }], sample: 'Zu    viele     Leerzeichen   hier.' }),
  T('strip-html-tags', 'HTML-Tags entfernen', 'Reinen Text aus HTML-Markup gewinnen.', (t, o) => { const d = new DOMParser().parseFromString(sanitize(t.replace(/<(br|\/p|\/div|\/li|\/h\d)>/gi, (m) => m + '\n')), 'text/html'); let s = d.body.textContent || ''; if (o.c) s = s.replace(/\n{3,}/g, '\n\n').trim(); return s }, { opts: [{ k: 'c', l: 'Leerzeilen zusammenfassen', t: 'check', v: true }], sample: '<h1>Titel</h1><p>Ein <b>fetter</b> Text &amp; mehr.</p><script>alert(1)</script>' }),
  T('smart-quotes', 'Typografische zu geraden Anführungszeichen', 'Geschwungene Anführungszeichen und Apostrophe ersetzen.', (t, o) => o.m === 'straight' ? t.replace(/[„“”«»″]/g, '"').replace(/[‚‘’‹›′]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...') : o.m === 'de' ? t.replace(/"([^"]*)"/g, '„$1“').replace(/'/g, '’') : t.replace(/"([^"]*)"/g, '“$1”').replace(/'/g, '’'), { opts: [{ k: 'm', l: 'Richtung', t: 'radio', v: 'straight', o: [['straight', 'Gerade " \''], ['de', 'Deutsch „…“'], ['en', 'Englisch “…”']] }], sample: '„Hallo“, sagte sie – ‚ganz‘ ruhig…' }),
  T('extract-numbers', 'Zahlen extrahieren', 'Jede Zahl aus einem Text ziehen.', (t, o) => { const r = (t.match(o.de ? /-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:,\d+)?/g : /-?\d+(?:[.,]\d+)?/g) || []); const nums = r.map((x) => parseFloat(o.de ? x.replace(/\./g, '').replace(',', '.') : x.replace(',', '.'))); return { kv: [['Anzahl', nums.length], ['Summe', fmtN(nums.reduce((a, b) => a + b, 0))], ['Durchschnitt', fmtN(nums.reduce((a, b) => a + b, 0) / (nums.length || 1))]], text: r.join('\n') } }, { opts: [{ k: 'de', l: 'Deutsches Format (1.234,56)', t: 'check', v: true }], sample: 'Am 3. Mai kostete es 1.299,99 € statt 1.499 €, also -200 €.' }),
  T('extract-phone-numbers', 'Telefonnummern extrahieren', 'Telefonnummern in einem Text finden.', (t) => listOut(uniq((t.match(/(?:\+|00)?\d[\d\s()/.-]{6,}\d/g) || []).map((x) => x.trim()).filter((x) => x.replace(/\D/g, '').length >= 7))), { sample: 'Ruf an: +49 30 1234567 oder (089) 123-456-78, Fax 0049 40 98765.' }),
  T('sentence-counter', 'Sätze zählen', 'Sätze, durchschnittliche Länge und Lesbarkeit.', (t) => { const s = stats(t); return { kv: [['Sätze', s.sentences, 1], ['Wörter', s.words], ['Ø Wörter pro Satz', fmtN(s.avgSent, 1)], ['Längster Satz', Math.max(0, ...s.sentenceList.map((x) => (x.match(/\S+/g) || []).length)) + ' Wörter'], ['Lesbarkeit (Flesch)', fmtN(s.flesch, 0)]], table: { head: ['#', 'Satz', 'Wörter'], rows: s.sentenceList.map((x, i) => [i + 1, x.trim(), (x.match(/\S+/g) || []).length]) } } }, { sample: SAMPLE }),
  T('paragraph-counter', 'Absätze zählen', 'Anzahl der Absätze und Wörter pro Absatz.', (t) => { const s = stats(t); return { kv: [['Absätze', s.paras, 1], ['Ø Wörter pro Absatz', fmtN(s.words / (s.paras || 1), 1)]], table: { head: ['#', 'Wörter', 'Anfang'], rows: s.paraList.map((p, i) => [i + 1, (p.match(/\S+/g) || []).length, p.trim().slice(0, 80)]) } } }, { sample: SAMPLE }),
  T('line-counter', 'Zeilen zählen', 'Zeilen, Leerzeilen und die längste Zeile.', (t) => { const L = lines(t); const lg = L.reduce((m, l, i) => (l.length > m[0] ? [l.length, i] : m), [0, 0]); return [['Zeilen', t ? L.length : 0, 1], ['Nicht leer', L.filter((l) => l.trim()).length], ['Leer', L.filter((l) => !l.trim()).length], ['Längste Zeile', `${lg[0]} Zeichen (Zeile ${lg[1] + 1})`], ['Ø Länge', fmtN(L.reduce((a, l) => a + l.length, 0) / (L.length || 1), 1)]] }, { sample: SAMPLE }),
  T('markdown-diff', 'Markdown vergleichen', 'Zwei Markdown-Dokumente zeilenweise vergleichen.', ({ a, b }) => { const d = diffHtml(a, b, 'line'); return { kv: [['Hinzugefügt', d.add], ['Entfernt', d.del]], html: d.html, cls: 'out diff' } }, { two: ['Alt', 'Neu'], sample: '# Titel\n\n- eins\n- zwei', sampleB: '# Neuer Titel\n\n- eins\n- zwei\n- drei' }),
  { slug: 'fancy-text-generator', name: 'Schicke Schriften', desc: '30 Unicode-Stile: fett, Schreibschrift, Kreise, kopfüber, überall einfügbar.', C: FancyAll },
  { slug: 'bold-text-generator', name: 'Fetter Text', desc: '𝐅𝐞𝐭𝐭𝐞𝐫 Unicode-Text für Beiträge und Profile.', C: FancyAll, only: ['Fett (Serif)', 'Fett (Sans)', 'Fett kursiv', 'Fett kursiv (Sans)', 'Schreibschrift fett', 'Fraktur fett'] },
  { slug: 'italic-text-generator', name: 'Kursiver Text', desc: '𝘒𝘶𝘳𝘴𝘪𝘷𝘦𝘳 Unicode-Text, der überall funktioniert.', C: FancyAll, only: ['Kursiv (Serif)', 'Kursiv (Sans)', 'Fett kursiv', 'Fett kursiv (Sans)'] },
  { slug: 'cursive-text-generator', name: 'Schreibschrift', desc: '𝒮𝒸𝒽𝓇𝑒𝒾𝒷𝓈𝒸𝒽𝓇𝒾𝒻𝓉 als Unicode-Buchstaben.', C: FancyAll, only: ['Schreibschrift', 'Schreibschrift fett', 'Fraktur', 'Fraktur fett'] },
  { slug: 'strikethrough-text', name: 'Durchgestrichener Text', desc: 'D̶u̶r̶c̶h̶g̶e̶s̶t̶r̶i̶c̶h̶e̶n̶ mit kombinierenden Zeichen.', C: FancyAll, only: ['Durchgestrichen', 'Unterstrichen', 'Doppelt unterstrichen', 'Schrägstrich', 'Überstrichen', 'Welle', 'Punkte darunter'] },
  T('upside-down-text', 'Text auf den Kopf stellen', 'Text umdrehen (ʇxǝʇ).', (t) => upsideDown(t), { sample: 'Hallo Welt!' }),
  { slug: 'small-caps-text', name: 'Kapitälchen', desc: 'ᴋᴀᴘɪᴛäʟᴄʜᴇɴ als Unicode-Text.', C: FancyAll, only: ['Kapitälchen', 'Hochgestellt'] },
  { slug: 'bubble-text', name: 'Blasen-Text', desc: 'Ⓑⓛⓐⓢⓔⓝ und Quadrat-Buchstaben.', C: FancyAll, only: ['Kreise', 'Kreise gefüllt', 'Quadrate', 'Quadrate gefüllt', 'Vollbreite', 'Klammern'] },
  T('fancy-to-plain-text', 'Schicke Schrift zu normalem Text', 'Unicode-Stile wieder in normale Buchstaben verwandeln.', (t) => toPlain(t), { sample: '𝐅𝐞𝐭𝐭 𝒮𝒸𝒽𝓇𝒾𝒻𝓉 Ⓚⓡⓔⓘⓢ ｖｏｌｌ' }),
  T('text-redactor', 'Text schwärzen', 'E-Mails, Telefonnummern, Kartennummern und Namen unkenntlich machen.', (t, o) => {
    let s = t, n = 0
    const blk = (m) => { n++; return o.style === 'block' ? '█'.repeat(m.length) : o.style === 'x' ? m.replace(/[\p{L}\p{N}]/gu, 'X') : '[GESCHWÄRZT]' }
    for (const [k, [re]] of Object.entries(RED)) if (o[k]) s = s.replace(re, blk)
    for (const w of (o.words || '').split(',').map((x) => x.trim()).filter(Boolean)) s = s.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), blk)
    return { kv: [['Geschwärzt', n]], text: s }
  }, { opts: [...Object.entries(RED).map(([k, [, l]]) => ({ k, l, t: 'check', v: k !== 'url' })), { k: 'words', l: 'Weitere Wörter oder Namen (mit Komma)', v: 'Max Mustermann', w: 1 }, { k: 'style', l: 'Darstellung', t: 'radio', v: 'block', o: [['block', '█████'], ['x', 'XXXX'], ['label', '[GESCHWÄRZT]']] }], sample: 'Max Mustermann (max@example.com, +49 170 1234567) zahlte mit 4111 1111 1111 1111. IBAN DE89 3704 0044 0532 0130 00.' }),
  T('encrypt-text', 'Text verschlüsseln', 'Eine Nachricht in passwortgeschützten Base64-Text verwandeln (AES-256-GCM).', encText, { opts: [{ k: 'pass', l: 'Passwort', t: 'password' }], button: 'Verschlüsseln', sample: 'Geheime Nachricht', help: 'Ohne das Passwort lässt sich der Text nicht wiederherstellen. Entschlüsseln geht mit „Text entschlüsseln“.' }),
  T('decrypt-text', 'Text entschlüsseln', 'Eine mit „Text verschlüsseln“ geschützte Nachricht lesen.', decText, { opts: [{ k: 'pass', l: 'Passwort', t: 'password' }], button: 'Entschlüsseln', ph: 'Verschlüsselten Text einfügen …' }),
]

