import { useMemo, useState } from 'react'
import { Plus, Trash2, GripVertical } from 'lucide-react'
import { useLocal, download, toast, readDataURL } from '../lib/ui.tsx'

const today = () => new Date().toISOString().slice(0, 10)
const plusDays = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10)
const de = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('de-DE') : '')
const CUR = ['EUR', 'CHF', 'USD', 'GBP', 'PLN', 'SEK', 'DKK', 'NOK', 'CZK', 'JPY']
export const fmtMoney = (n, cur) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: cur || 'EUR' }).format(isFinite(n) ? n : 0)
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/\./g, (m, i, s) => (s.includes(',') ? '' : m)).replace(',', '.')); return isFinite(n) ? n : 0 }

/* Spalten je Dokumentart */
const COLS = {
  priced: [{ k: 'desc', l: 'Beschreibung', w: 5 }, { k: 'qty', l: 'Menge', w: 1.2, n: 1, a: 'r' }, { k: 'unit', l: 'Einheit', w: 1.3 }, { k: 'price', l: 'Einzelpreis', w: 1.8, n: 1, a: 'r' }],
  hours: [{ k: 'date', l: 'Datum', w: 1.6, t: 'date' }, { k: 'desc', l: 'Tätigkeit', w: 4.5 }, { k: 'qty', l: 'Stunden', w: 1.2, n: 1, a: 'r' }, { k: 'price', l: 'Satz', w: 1.5, n: 1, a: 'r' }],
  packing: [{ k: 'sku', l: 'Artikel-Nr.', w: 1.8 }, { k: 'desc', l: 'Beschreibung', w: 5 }, { k: 'qty', l: 'Menge', w: 1.2, n: 1, a: 'r' }, { k: 'unit', l: 'Einheit', w: 1.2 }],
  expense: [{ k: 'date', l: 'Datum', w: 1.6, t: 'date' }, { k: 'cat', l: 'Kategorie', w: 2 }, { k: 'desc', l: 'Beschreibung', w: 4 }, { k: 'price', l: 'Betrag (brutto)', w: 1.8, n: 1, a: 'r' }],
  proforma: [{ k: 'desc', l: 'Beschreibung', w: 4 }, { k: 'hs', l: 'Zolltarif-Nr.', w: 1.7 }, { k: 'origin', l: 'Ursprung', w: 1.3 }, { k: 'weight', l: 'Gewicht kg', w: 1.3, n: 1, a: 'r' }, { k: 'qty', l: 'Menge', w: 1, n: 1, a: 'r' }, { k: 'price', l: 'Einzelpreis', w: 1.6, n: 1, a: 'r' }],
}
const SAMPLE_ROWS = {
  priced: [{ desc: 'Konzeption und Beratung', qty: '6', unit: 'Std.', price: '95' }, { desc: 'Gestaltung Startseite', qty: '1', unit: 'pauschal', price: '1200' }],
  hours: [{ date: plusDays(-6), desc: 'Workshop und Abstimmung', qty: '3', price: '90' }, { date: plusDays(-4), desc: 'Umsetzung Kontaktformular', qty: '4,5', price: '90' }, { date: plusDays(-1), desc: 'Tests und Übergabe', qty: '2', price: '90' }],
  packing: [{ sku: 'YM-1001', desc: 'Notizbuch A5, gepunktet', qty: '3', unit: 'Stk.' }, { sku: 'YM-2040', desc: 'Füllfederhalter, rot', qty: '1', unit: 'Stk.' }],
  expense: [{ date: plusDays(-9), cat: 'Reise', desc: 'Bahnticket Berlin – Hamburg', price: '79,90' }, { date: plusDays(-9), cat: 'Verpflegung', desc: 'Mittagessen mit Kunde', price: '42,50' }, { date: plusDays(-8), cat: 'Übernachtung', desc: 'Hotel, 1 Nacht', price: '118' }],
  proforma: [{ desc: 'Keramiktasse, handgefertigt', hs: '6912 00', origin: 'DE', weight: '0,4', qty: '12', price: '14' }],
}

/* Dokumentarten */
export const DOCS = {
  'invoice-generator': { title: 'Rechnung', prefix: 'RE', cols: 'priced', tax: 1, meta: [['date', 'Rechnungsdatum', 'date', today], ['service', 'Leistungsdatum', 'text', () => 'wie Rechnungsdatum'], ['due', 'Zahlbar bis', 'date', () => plusDays(14)]], intro: 'Vielen Dank für Ihren Auftrag. Ich berechne Ihnen folgende Leistungen:', notes: 'Bitte überweisen Sie den Betrag unter Angabe der Rechnungsnummer bis zum Fälligkeitsdatum.', discount: 1, bank: 1 },
  'quote-generator': { title: 'Angebot', prefix: 'AN', cols: 'priced', tax: 1, meta: [['date', 'Datum', 'date', today], ['valid', 'Gültig bis', 'date', () => plusDays(30)]], intro: 'Gerne unterbreite ich Ihnen folgendes Angebot:', notes: 'Ich freue mich auf Ihre Rückmeldung. Das Angebot ist bis zum angegebenen Datum gültig.', discount: 1, sign: 'Auftrag erteilt – Datum, Unterschrift' },
  'bill-generator': { title: 'Rechnung', prefix: 'R', cols: 'priced', tax: 1, simple: 1, meta: [['date', 'Datum', 'date', today]], notes: 'Betrag dankend erhalten / zahlbar sofort.' },
  'expense-report': { title: 'Spesenabrechnung', prefix: 'SP', cols: 'expense', meta: [['date', 'Datum', 'date', today], ['period', 'Zeitraum', 'text', () => new Date().toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })], ['project', 'Projekt / Kostenstelle', 'text', () => '']], toLabel: 'Eingereicht bei', fromLabel: 'Mitarbeiter:in', advance: 1, notes: 'Belege liegen bei.', sign: 'Genehmigt – Datum, Unterschrift' },
  'packing-slip': { title: 'Lieferschein', prefix: 'LS', cols: 'packing', meta: [['date', 'Lieferdatum', 'date', today], ['order', 'Bestellnummer', 'text', () => 'B-2026-118'], ['parcels', 'Packstücke', 'text', () => '1']], notes: 'Bitte prüfen Sie die Lieferung auf Vollständigkeit.', sign: 'Ware erhalten – Datum, Unterschrift', ship: 1 },
  'invoice-hours': { title: 'Rechnung', prefix: 'RE', cols: 'hours', tax: 1, meta: [['date', 'Rechnungsdatum', 'date', today], ['service', 'Leistungszeitraum', 'text', () => new Date().toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })], ['due', 'Zahlbar bis', 'date', () => plusDays(14)]], intro: 'Für meine Tätigkeit berechne ich Ihnen folgende Stunden:', notes: 'Bitte überweisen Sie den Betrag unter Angabe der Rechnungsnummer.', bank: 1 },
  'purchase-order': { title: 'Bestellung', prefix: 'PO', cols: 'priced', tax: 1, meta: [['date', 'Bestelldatum', 'date', today], ['delivery', 'Liefertermin', 'date', () => plusDays(10)], ['terms', 'Zahlungsbedingungen', 'text', () => '30 Tage netto']], toLabel: 'Lieferant', intro: 'Hiermit bestellen wir verbindlich:', notes: 'Bitte bestätigen Sie diese Bestellung und geben Sie die Bestellnummer auf allen Dokumenten an.', ship: 1, sign: 'Unterschrift Besteller' },
  'proforma-invoice': { title: 'Proforma-Rechnung', prefix: 'PF', cols: 'proforma', tax: 1, meta: [['date', 'Datum', 'date', today], ['incoterm', 'Lieferbedingung', 'text', () => 'DAP'], ['reason', 'Grund der Ausfuhr', 'text', () => 'Verkauf']], notes: 'Proforma-Rechnung – keine Zahlungsaufforderung. Die Angaben dienen der Zollabfertigung.', ship: 1, weight: 1 },
  'credit-note': { title: 'Gutschrift', prefix: 'GS', cols: 'priced', tax: 1, meta: [['date', 'Datum', 'date', today], ['ref', 'Zu Rechnung', 'text', () => 'RE-2026-014']], intro: 'Wir schreiben Ihnen folgende Positionen gut:', notes: 'Der Betrag wird Ihnen innerhalb von 7 Tagen auf Ihr Konto erstattet bzw. mit offenen Forderungen verrechnet.', credit: 1, bank: 1 },
}

function compute(d, s) {
  const cols = COLS[d.cols]
  const lines = s.rows.map((r) => ({ ...r, total: cols.some((c) => c.k === 'qty') && cols.some((c) => c.k === 'price') ? num(r.qty) * num(r.price) : num(r.price) }))
  const sub = lines.reduce((a, r) => a + r.total, 0)
  const disc = d.discount && s.discount ? (s.discType === 'pct' ? sub * num(s.discount) / 100 : num(s.discount)) : 0
  const net = sub - disc
  const rate = d.tax && !s.small ? num(s.tax) : 0
  const gross = s.grossPrices
  const tax = rate ? (gross ? net - net / (1 + rate / 100) : net * rate / 100) : 0
  const total = gross ? net : net + tax
  const weight = d.weight ? s.rows.reduce((a, r) => a + num(r.weight) * num(r.qty), 0) : 0
  return { lines, sub, disc, net: gross ? net - tax : net, tax, rate, total, weight }
}

export function toModel(d, s) {
  const c = compute(d, s), cur = s.currency
  const cols = COLS[d.cols]
  const showTotal = d.cols !== 'packing' && d.cols !== 'expense'
  const mcols = [{ l: 'Pos.', w: 0.7 }, ...cols.map((x) => ({ l: x.l, w: x.w, a: x.a })), ...(showTotal ? [{ l: 'Gesamt', w: 1.8, a: 'r' }] : [])]
  const rows = c.lines.map((r, i) => [String(i + 1), ...cols.map((x) => (x.t === 'date' ? de(r[x.k]) : x.k === 'price' ? fmtMoney(num(r[x.k]), cur) : x.n ? (r[x.k] || '') : r[x.k] || '')), ...(showTotal ? [fmtMoney(r.total * (d.credit ? -1 : 1), cur)] : [])])
  const sign = d.credit ? -1 : 1
  const totals = []
  if (d.cols === 'packing') totals.push(['Positionen gesamt', String(c.lines.length)], ['Stück gesamt', String(c.lines.reduce((a, r) => a + num(r.qty), 0).toLocaleString('de-DE'))])
  else if (d.cols === 'expense') {
    totals.push(['Summe Auslagen', fmtMoney(c.sub, cur)])
    if (num(s.advance)) totals.push(['Erhaltener Vorschuss', fmtMoney(-num(s.advance), cur)])
    totals.push([c.sub - num(s.advance) >= 0 ? 'Zu erstatten' : 'Zurückzuzahlen', fmtMoney(Math.abs(c.sub - num(s.advance)), cur), 1])
  } else {
    if (c.disc || c.rate) totals.push(['Zwischensumme', fmtMoney(sign * (c.disc ? c.sub : c.sub - (s.grossPrices ? c.tax : 0)), cur)])
    if (c.disc) totals.push([s.discType === 'pct' ? `Rabatt ${num(s.discount).toLocaleString('de-DE')} %` : 'Rabatt', fmtMoney(-sign * c.disc, cur)])
    if (c.rate) { if (c.disc) totals.push(['Netto', fmtMoney(sign * c.net, cur)]); totals.push([`USt. ${c.rate.toLocaleString('de-DE')} %`, fmtMoney(sign * c.tax, cur)]) }
    if (d.weight && c.weight) totals.push(['Gesamtgewicht', `${c.weight.toLocaleString('de-DE')} kg`])
    totals.push([d.credit ? 'Gutschriftsbetrag' : d.title === 'Angebot' ? 'Angebotssumme' : d.title === 'Bestellung' ? 'Bestellwert' : 'Gesamtbetrag', fmtMoney(sign * c.total, cur), 1])
  }
  const notes = [s.small && d.tax ? 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.' : '', s.reverse && d.tax ? 'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge).' : '', s.notes].filter(Boolean).join('\n\n')
  const footer = [s.footer1, s.footer2, s.footer3].filter((x) => x && x.trim())
  return {
    title: s.title || d.title, number: s.number, accent: s.accent, logo: s.logo,
    from: s.from.split('\n').filter(Boolean), to: s.to.split('\n').filter(Boolean), toLabel: d.toLabel || (d.title === 'Lieferschein' ? 'Empfänger' : 'An'),
    ship: d.ship && s.useShip ? s.ship.split('\n').filter(Boolean) : null,
    meta: [['Nummer', s.number], ...d.meta.map(([k, l, t]) => [l, t === 'date' ? de(s.meta[k]) : s.meta[k]]).filter(([, v]) => v), ...(s.customerNo ? [['Kundennummer', s.customerNo]] : [])],
    intro: s.intro, cols: mcols, rows, totals, notes, sign: d.sign, footer, sum: c,
  }
}

function initial(d) {
  return {
    number: `${d.prefix}-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`,
    title: '', to: 'Muster GmbH\nz. Hd. Frau Beispiel\nHauptstraße 12\n10115 Berlin',
    ship: 'Muster GmbH – Lager\nIndustrieweg 4\n20457 Hamburg', useShip: false,
    meta: Object.fromEntries(d.meta.map(([k, , , v]) => [k, v()])),
    customerNo: '', intro: d.intro || '', notes: d.notes || '',
    rows: SAMPLE_ROWS[d.cols].map((r) => ({ ...r })),
    currency: 'EUR', tax: '19', small: false, reverse: false, grossPrices: false, discount: '', discType: 'pct', advance: '',
  }
}
const SENDER = { from: 'Alex Beispiel\nDesign & Entwicklung\nBeispielweg 3\n80331 München\nalex@example.com', footer1: 'Alex Beispiel\nBeispielweg 3, 80331 München', footer2: 'Bank: Beispielbank\nIBAN: DE00 0000 0000 0000 0000 00\nBIC: XXXXDEXXXXX', footer3: 'Steuernummer: 000/000/00000\nUSt-IdNr.: DE000000000', accent: '#b93d0b', logo: null }

/* HTML-Vorschau aus demselben Modell wie das PDF */
function Paper({ m }: any) {
  const tot = m.cols.reduce((a, c) => a + (c.w || 1), 0)
  return (
    <div className="paper">
      <div className="paper-head">
        <div><div className="paper-title" style={{ color: m.accent }}>{m.title}</div><div className="paper-mute">{m.number}</div></div>
        <div style={{ textAlign: 'right' }}>
          {m.logo && <img src={m.logo} alt="" style={{ maxWidth: 150, maxHeight: 54, display: 'block', marginLeft: 'auto', marginBottom: 6 }} />}
          {m.from.map((l, i) => <div key={i} className={i ? 'paper-mute' : ''} style={{ fontWeight: i ? 400 : 650, fontSize: i ? '0.9em' : '1em' }}>{l}</div>)}
        </div>
      </div>
      <div className="paper-addr">
        <div>{m.to.length > 0 && <><div className="paper-label">{m.toLabel}</div>{m.to.map((l, i) => <div key={i} style={{ fontWeight: i ? 400 : 650 }}>{l}</div>)}</>}</div>
        {m.ship && <div><div className="paper-label">Lieferadresse</div>{m.ship.map((l, i) => <div key={i} style={{ fontWeight: i ? 400 : 650 }}>{l}</div>)}</div>}
        <div className="paper-meta">{m.meta.map(([l, v]) => <div key={l}><span>{l}</span><b>{v}</b></div>)}</div>
      </div>
      {m.intro && <p>{m.intro}</p>}
      <table className="paper-table">
        <colgroup>{m.cols.map((c, i) => <col key={i} style={{ width: (c.w / tot) * 100 + '%' }} />)}</colgroup>
        <thead><tr>{m.cols.map((c, i) => <th key={i} style={{ textAlign: c.a === 'r' ? 'right' : 'left' }}>{c.l}</th>)}</tr></thead>
        <tbody>{m.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} style={{ textAlign: m.cols[j].a === 'r' ? 'right' : 'left' }}>{v}</td>)}</tr>)}</tbody>
      </table>
      <div className="paper-totals">{m.totals.map(([l, v, b]) => <div key={l} className={b ? 'grand' : ''} style={b ? { background: m.accent } : null}><span>{l}</span><b>{v}</b></div>)}</div>
      {m.notes && <p style={{ whiteSpace: 'pre-wrap', marginTop: 18 }}>{m.notes}</p>}
      {m.sign && <div className="paper-sign">{m.sign}</div>}
      {m.footer.length > 0 && <div className="paper-foot" style={{ gridTemplateColumns: `repeat(${m.footer.length}, 1fr)` }}>{m.footer.map((f, i) => <div key={i}>{f}</div>)}</div>}
    </div>
  )
}

function Items({ d, rows, setRows, cur }: any) {
  const cols = COLS[d.cols]
  const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const [drag, setDrag] = useState<any>(null)
  return (
    <div className="items">
      <div className="items-row items-head" style={{ gridTemplateColumns: `18px ${cols.map((c) => c.w + 'fr').join(' ')} 30px` }}><span />{cols.map((c) => <span key={c.k} style={{ textAlign: c.a === 'r' ? 'right' : 'left' }}>{c.l}{c.k === 'price' ? ` (${cur})` : ''}</span>)}<span /></div>
      {rows.map((r, i) => (
        <div key={i} className="items-row" style={{ gridTemplateColumns: `18px ${cols.map((c) => c.w + 'fr').join(' ')} 30px` }}
          draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag == null || drag === i) return; const a = [...rows]; const [x] = a.splice(drag, 1); a.splice(i, 0, x); setRows(a); setDrag(null) }}>
          <span className="grip" title="Ziehen zum Sortieren"><GripVertical size={14} /></span>
          {cols.map((c) => <input key={c.k} type={c.t === 'date' ? 'date' : 'text'} inputMode={c.n ? 'decimal' : undefined} value={r[c.k] ?? ''} onChange={(e) => upd(i, c.k, e.target.value)} style={{ textAlign: c.a === 'r' ? 'right' : 'left' }} aria-label={c.l} />)}
          <button className="btn sm ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Position löschen"><Trash2 size={14} /></button>
        </div>
      ))}
      <button className="btn sm" onClick={() => setRows([...rows, Object.fromEntries(cols.map((c) => [c.k, c.k === 'qty' ? '1' : c.t === 'date' ? today() : c.k === 'unit' ? 'Stk.' : '']))])}><Plus size={14} /> Position hinzufügen</button>
    </div>
  )
}

const In = ({ l, v, on, t = 'text', area, rows = 4, ph, w }: any) => (
  <label className={'fld' + (w ? ' wide' : '')}>{l}{area ? <textarea value={v} onChange={(e) => on(e.target.value)} rows={rows} style={{ minHeight: rows * 21, fontFamily: 'var(--sans)', fontSize: 13.5 }} placeholder={ph} /> : <input type={t} value={v} onChange={(e) => on(e.target.value)} placeholder={ph} />}</label>
)

export function DocMaker({ def }: any) {
  const d = DOCS[def.slug]
  const [sender, setSender] = useLocal('doc:sender', SENDER)
  const [s0, setS] = useLocal('doc:' + def.slug, () => initial(d))
  const s = { ...s0, ...sender }
  const set = (k, v) => (k in SENDER ? setSender({ ...sender, [k]: v }) : setS({ ...s0, [k]: v }))
  const m = useMemo(() => toModel(d, s), [d, s0, sender]) // eslint-disable-line
  const [busy, setBusy] = useState(false)
  const pdf = async () => {
    setBusy(true)
    try {
      const { buildPdf } = await import('../lib/docpdf.ts')
      download(await buildPdf(m), `${(m.title + '-' + (m.number || '')).replace(/[^\wäöüÄÖÜß-]+/g, '-')}.pdf`, 'application/pdf')
    } catch (e) { toast('PDF-Fehler: ' + e.message) } finally { setBusy(false) }
  }
  return (
    <div className="doc-wrap">
      <div className="doc-form">
        <div className="row">
          <button className="btn p" onClick={pdf} disabled={busy}>{busy ? 'Erstelle PDF …' : 'PDF herunterladen'}</button>
          <button className="btn" onClick={() => window.print()}>Drucken</button>
          <button className="btn ghost" onClick={() => { if (confirm('Dokument auf Beispielwerte zurücksetzen? Absenderdaten bleiben erhalten.')) setS(initial(d)) }}>Neu</button>
        </div>
        <details open><summary>Absender {d.fromLabel ? `(${d.fromLabel})` : ''}</summary>
          <div className="form">
            <In l="Name und Adresse" v={s.from} on={(v) => set('from', v)} area rows={5} w />
            <label className="fld">Logo (PNG/JPG)<input type="file" accept="image/png,image/jpeg" onChange={async (e) => e.target.files[0] && set('logo', await readDataURL(e.target.files[0]))} /></label>
            <label className="fld">Akzentfarbe<input type="color" value={s.accent} onChange={(e) => set('accent', e.target.value)} /></label>
            {s.logo && <button className="btn sm ghost" onClick={() => set('logo', null)}>Logo entfernen</button>}
          </div>
          <p className="note">Absender und Fußzeile werden für alle Dokumente in diesem Browser gespeichert.</p>
        </details>
        <details open><summary>{m.toLabel} und Daten</summary>
          <div className="form">
            <In l={m.toLabel} v={s.to} on={(v) => set('to', v)} area rows={4} />
            {d.ship && <div className="fld"><label className="ck"><input type="checkbox" checked={s.useShip} onChange={(e) => set('useShip', e.target.checked)} /> Abweichende Lieferadresse</label>{s.useShip && <textarea value={s.ship} onChange={(e) => set('ship', e.target.value)} rows={4} style={{ minHeight: 84, fontFamily: 'var(--sans)', fontSize: 13.5 }} />}</div>}
            <In l="Titel" v={s.title} on={(v) => set('title', v)} ph={d.title} />
            <In l="Nummer" v={s.number} on={(v) => set('number', v)} />
            {d.meta.map(([k, l, t]) => <In key={k} l={l} t={t} v={s.meta[k] ?? ''} on={(v) => set('meta', { ...s.meta, [k]: v })} />)}
            {!d.simple && <In l="Kundennummer" v={s.customerNo} on={(v) => set('customerNo', v)} ph="optional" />}
          </div>
        </details>
        <details open><summary>Positionen</summary>
          {!d.simple && <In l="Einleitung" v={s.intro} on={(v) => set('intro', v)} area rows={2} w />}
          <Items d={d} rows={s.rows} setRows={(r) => set('rows', r)} cur={s.currency} />
          <div className="form" style={{ marginTop: 12 }}>
            {d.cols !== 'packing' && <label className="fld">Währung<select value={s.currency} onChange={(e) => set('currency', e.target.value)}>{CUR.map((c) => <option key={c}>{c}</option>)}</select></label>}
            {d.tax && <label className="fld">Umsatzsteuer<select value={s.small ? 'small' : s.reverse ? 'rc' : s.tax} onChange={(e) => { const v = e.target.value; setS({ ...s0, small: v === 'small', reverse: v === 'rc', tax: v === 'small' || v === 'rc' ? '0' : v }) }}>
              <option value="19">19 %</option><option value="7">7 %</option><option value="20">20 % (AT)</option><option value="8.1">8,1 % (CH)</option><option value="0">0 %</option><option value="small">Kleinunternehmer (§ 19 UStG)</option><option value="rc">Reverse Charge</option>
            </select></label>}
            {d.tax && !s.small && !s.reverse && <label className="ck"><input type="checkbox" checked={s.grossPrices} onChange={(e) => set('grossPrices', e.target.checked)} /> Preise sind Bruttopreise</label>}
            {d.discount && <><In l="Rabatt" v={s.discount} on={(v) => set('discount', v)} ph="0" /><label className="fld">Rabatt in<select value={s.discType} onChange={(e) => set('discType', e.target.value)}><option value="pct">Prozent</option><option value="abs">{s.currency}</option></select></label></>}
            {d.advance && <In l={`Erhaltener Vorschuss (${s.currency})`} v={s.advance} on={(v) => set('advance', v)} ph="0" />}
          </div>
        </details>
        <details><summary>Hinweise und Fußzeile</summary>
          <div className="form">
            <In l="Hinweistext" v={s.notes} on={(v) => set('notes', v)} area rows={3} w />
            <In l="Fußzeile links" v={s.footer1} on={(v) => set('footer1', v)} area rows={3} />
            <In l="Fußzeile Mitte" v={s.footer2} on={(v) => set('footer2', v)} area rows={3} />
            <In l="Fußzeile rechts" v={s.footer3} on={(v) => set('footer3', v)} area rows={3} />
          </div>
        </details>
      </div>
      <div className="doc-preview"><Paper m={m} /></div>
    </div>
  )
}
