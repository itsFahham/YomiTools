import { DocMaker } from './docmaker.tsx'
import { money, fmtN } from '../lib/ui.tsx'

const C = (slug, name, desc, f, fn, x: Record<string, any> = {}) => ({ slug, name, desc, kind: 'calc', f, fn, ...x })
const D = (slug, name, desc, x: Record<string, any> = {}) => ({ slug, name, desc, C: DocMaker, k: 'pdf vorlage', ...x })
const pct = (n, d = 2) => (isFinite(n) ? fmtN(n, d) + ' %' : '–')
const cur = { k: 'cur', l: 'Währung', t: 'select', v: 'EUR', o: ['EUR', 'CHF', 'USD', 'GBP'] }
const m = (n, o) => (isFinite(n) ? money(n, o.cur) : '–')
const need = (...v) => { if (v.some((x) => x === '' || x == null || !isFinite(+x))) throw new Error('Bitte alle Felder ausfüllen.') }

export default [
  D('invoice-generator', 'Rechnungs-Generator', 'Professionelle Rechnungen mit Positionen, Steuer und Rabatt – als PDF.', { top: 1, k: 'rechnung invoice pdf ust' }),
  D('quote-generator', 'Angebot / Kostenvoranschlag', 'Preisangebote mit Gültigkeitsdatum.', { top: 1, k: 'angebot kostenvoranschlag quote' }),
  D('bill-generator', 'Einfache Rechnung', 'Schnelle Rechnung für einen Kunden.', { k: 'quittung beleg' }),
  D('expense-report', 'Spesenabrechnung', 'Ausgaben zur Erstattung auflisten.', { k: 'auslagen reisekosten' }),
  D('packing-slip', 'Lieferschein', 'Inhalt einer Sendung – ohne Preise.', { k: 'versand lieferung' }),
  C('profit-margin', 'Gewinnmarge', 'Marge, Aufschlag und Gewinn aus Einkauf und Verkaufspreis.', [
    { k: 'mode', l: 'Berechnen', t: 'radio', v: 'margin', o: [['margin', 'Marge aus Preisen'], ['price', 'Preis aus Wunschmarge']] },
    { k: 'cost', l: 'Kosten / Einkauf', t: 'number', v: 40, step: 0.01 },
    { k: 'price', l: 'Verkaufspreis (netto)', t: 'number', v: 65, step: 0.01, if: (o) => o.mode === 'margin' },
    { k: 'target', l: 'Gewünschte Marge', t: 'number', v: 35, unit: '%', if: (o) => o.mode === 'price' },
    cur,
  ], (o) => {
    const cost = +o.cost
    const price = o.mode === 'price' ? cost / (1 - +o.target / 100) : +o.price
    if (o.mode === 'price' && +o.target >= 100) throw new Error('Die Marge muss unter 100 % liegen.')
    const profit = price - cost
    return [[o.mode === 'price' ? 'Verkaufspreis' : 'Marge', o.mode === 'price' ? m(price, o) : pct((profit / price) * 100), 1], ['Gewinn', m(profit, o)], ['Marge', pct((profit / price) * 100)], ['Aufschlag', pct((profit / cost) * 100)], ['Brutto (19 % USt.)', m(price * 1.19, o)]]
  }),
  C('markup-calculator', 'Aufschlag-Rechner', 'Verkaufspreis aus Kosten und Aufschlag.', [
    { k: 'cost', l: 'Kosten / Einkauf', t: 'number', v: 40, step: 0.01 }, { k: 'mu', l: 'Aufschlag', t: 'number', v: 50, unit: '%' },
    { k: 'vat', l: 'Umsatzsteuer', t: 'number', v: 19, unit: '%' }, cur,
  ], (o) => { const p = +o.cost * (1 + +o.mu / 100); return [['Verkaufspreis netto', m(p, o), 1], ['Verkaufspreis brutto', m(p * (1 + +o.vat / 100), o)], ['Gewinn', m(p - o.cost, o)], ['Marge', pct(((p - o.cost) / p) * 100)], ['Faktor', fmtN(1 + +o.mu / 100, 3) + ' ×']] }),
  C('break-even-calculator', 'Break-even-Rechner', 'Wie viele Einheiten und wie viel Umsatz die Kosten decken.', [
    { k: 'fixed', l: 'Fixkosten (pro Monat)', t: 'number', v: 8000 }, { k: 'price', l: 'Preis pro Einheit', t: 'number', v: 49, step: 0.01 },
    { k: 'var', l: 'Variable Kosten pro Einheit', t: 'number', v: 18, step: 0.01 }, { k: 'goal', l: 'Zielgewinn (optional)', t: 'number', v: 0 }, cur,
  ], (o) => {
    const cm = o.price - o.var
    if (cm <= 0) throw new Error('Der Preis muss über den variablen Kosten liegen.')
    const u = Math.ceil(+o.fixed / cm), ug = Math.ceil((+o.fixed + +(o.goal || 0)) / cm)
    return [['Break-even (Einheiten)', u.toLocaleString('de-DE'), 1], ['Break-even-Umsatz', m(u * o.price, o)], ['Deckungsbeitrag / Einheit', m(cm, o)], ['DB-Quote', pct((cm / o.price) * 100)], ...(+o.goal ? [['Für Zielgewinn nötig', `${ug.toLocaleString('de-DE')} Einheiten · ${m(ug * o.price, o)}`]] : [])]
  }),
  C('revenue-calculator', 'Umsatz-Rechner', 'Umsatz heute und mit monatlichem Wachstum hochgerechnet.', [
    { k: 'units', l: 'Verkäufe pro Monat', t: 'number', v: 120 }, { k: 'price', l: 'Durchschnittspreis', t: 'number', v: 39, step: 0.01 },
    { k: 'g', l: 'Wachstum pro Monat', t: 'number', v: 5, unit: '%', step: 0.1 }, { k: 'months', l: 'Monate', t: 'number', v: 12, min: 1, max: 120 }, cur,
  ], (o) => {
    const base = o.units * o.price, n = Math.max(1, Math.min(120, +o.months || 12))
    const rows = []; let total = 0
    for (let i = 0; i < n; i++) { const r = base * (1 + o.g / 100) ** i; total += r; rows.push([`Monat ${i + 1}`, m(r, o), m(total, o)]) }
    return { kv: [['Umsatz pro Monat (heute)', m(base, o), 1], ['Jahresumsatz ohne Wachstum', m(base * 12, o)], [`Summe über ${n} Monate`, m(total, o)], [`Monat ${n}`, m(base * (1 + o.g / 100) ** (n - 1), o)]], table: { head: ['Monat', 'Umsatz', 'Kumuliert'], rows } }
  }),
  C('commission-calculator', 'Provisions-Rechner', 'Verkaufsprovision und Gesamtverdienst.', [
    { k: 'sales', l: 'Umsatz', t: 'number', v: 48000 }, { k: 'rate', l: 'Provisionssatz', t: 'number', v: 5, unit: '%', step: 0.1 },
    { k: 'thr', l: 'Provision erst ab Umsatz', t: 'number', v: 0 }, { k: 'rate2', l: 'Satz über Schwelle 2', t: 'number', v: 0, unit: '%', hint: '0 = keine zweite Stufe' },
    { k: 'thr2', l: 'Schwelle 2 ab Umsatz', t: 'number', v: 0, if: (o) => +o.rate2 > 0 }, { k: 'base', l: 'Fixgehalt', t: 'number', v: 2500 }, cur,
  ], (o) => {
    const s = +o.sales, t1 = +o.thr || 0, t2 = +o.rate2 > 0 ? +o.thr2 || 0 : Infinity
    const c1 = Math.max(0, Math.min(s, t2) - t1) * o.rate / 100
    const c2 = +o.rate2 > 0 ? Math.max(0, s - Math.max(t2, t1)) * o.rate2 / 100 : 0
    return [['Provision', m(c1 + c2, o), 1], ['Gesamtverdienst', m(+o.base + c1 + c2, o)], ['Effektiver Satz', pct(s ? ((c1 + c2) / s) * 100 : 0)], ...(c2 ? [['davon Stufe 2', m(c2, o)]] : [])]
  }),
  C('roas-calculator', 'ROAS-Rechner', 'Werbeerfolg: Umsatz pro ausgegebenem Euro.', [
    { k: 'rev', l: 'Umsatz aus Anzeigen', t: 'number', v: 12500 }, { k: 'spend', l: 'Werbeausgaben', t: 'number', v: 3000 },
    { k: 'margin', l: 'Bruttomarge (optional)', t: 'number', v: 40, unit: '%' }, cur,
  ], (o) => {
    need(o.rev, o.spend)
    const r = o.rev / o.spend, be = o.margin ? 100 / o.margin : NaN
    return [['ROAS', fmtN(r, 2) + ' : 1', 1], ['ROAS in %', pct(r * 100, 0)], ['Gewinn nach Werbung', o.margin ? m(o.rev * o.margin / 100 - o.spend, o) : '–'], ['Break-even-ROAS', isFinite(be) ? fmtN(be, 2) + ' : 1' : '–'], ['Bewertung', !isFinite(be) ? '–' : r >= be ? 'Profitabel' : 'Verlust']]
  }),
  C('conversion-rate', 'Conversion-Rate', 'Abschlüsse als Anteil der Besucher.', [
    { k: 'v', l: 'Besucher', t: 'number', v: 18400 }, { k: 'c', l: 'Conversions', t: 'number', v: 412 }, { k: 'target', l: 'Ziel-Rate (optional)', t: 'number', v: 3, unit: '%', step: 0.1 },
    { k: 'val', l: 'Wert pro Conversion (optional)', t: 'number', v: 0 }, cur,
  ], (o) => { need(o.v, o.c); const r = (o.c / o.v) * 100; return [['Conversion-Rate', pct(r), 1], ['Besucher pro Conversion', fmtN(o.v / o.c, 1)], ...(+o.target ? [['Conversions bei Ziel-Rate', Math.round(o.v * o.target / 100).toLocaleString('de-DE')], ['Fehlend zum Ziel', Math.max(0, Math.round(o.v * o.target / 100 - o.c)).toLocaleString('de-DE')]] : []), ...(+o.val ? [['Umsatz', m(o.c * o.val, o)], ['Wert pro Besucher', m((o.c * o.val) / o.v, o)]] : [])] }),
  C('ctr-calculator', 'CTR-Rechner', 'Klickrate aus Impressionen und Klicks.', [{ k: 'i', l: 'Impressionen', t: 'number', v: 250000 }, { k: 'c', l: 'Klicks', t: 'number', v: 3100 }], (o) => { need(o.i, o.c); return [['CTR', pct((o.c / o.i) * 100), 1], ['Impressionen pro Klick', fmtN(o.i / o.c, 1)]] }),
  C('cpm-calculator', 'CPM-Rechner', 'Kosten pro tausend Impressionen.', [
    { k: 'mode', l: 'Gesucht', t: 'radio', v: 'cpm', o: [['cpm', 'CPM'], ['cost', 'Kosten'], ['imp', 'Impressionen']] },
    { k: 'cost', l: 'Kosten', t: 'number', v: 500, if: (o) => o.mode !== 'cost' }, { k: 'imp', l: 'Impressionen', t: 'number', v: 120000, if: (o) => o.mode !== 'imp' }, { k: 'cpm', l: 'CPM', t: 'number', v: 4.5, step: 0.01, if: (o) => o.mode !== 'cpm' }, cur,
  ], (o) => o.mode === 'cpm' ? [['CPM', m((o.cost / o.imp) * 1000, o), 1], ['Kosten pro Impression', m(o.cost / o.imp, o)]] : o.mode === 'cost' ? [['Kosten', m((o.imp / 1000) * o.cpm, o), 1]] : [['Impressionen', Math.round((o.cost / o.cpm) * 1000).toLocaleString('de-DE'), 1]]),
  C('cpc-calculator', 'CPC-Rechner', 'Kosten pro Klick.', [
    { k: 'mode', l: 'Gesucht', t: 'radio', v: 'cpc', o: [['cpc', 'CPC'], ['cost', 'Kosten'], ['clicks', 'Klicks']] },
    { k: 'cost', l: 'Kosten', t: 'number', v: 800, if: (o) => o.mode !== 'cost' }, { k: 'clicks', l: 'Klicks', t: 'number', v: 1450, if: (o) => o.mode !== 'clicks' }, { k: 'cpc', l: 'CPC', t: 'number', v: 0.6, step: 0.01, if: (o) => o.mode !== 'cpc' },
    { k: 'cr', l: 'Conversion-Rate (optional)', t: 'number', v: 0, unit: '%', step: 0.1 }, cur,
  ], (o) => {
    const clicks = o.mode === 'clicks' ? o.cost / o.cpc : +o.clicks, cost = o.mode === 'cost' ? o.clicks * o.cpc : +o.cost
    const main = o.mode === 'cpc' ? ['CPC', m(cost / clicks, o), 1] : o.mode === 'cost' ? ['Kosten', m(cost, o), 1] : ['Klicks', Math.floor(clicks).toLocaleString('de-DE'), 1]
    return [main, ...(+o.cr ? [['Conversions', fmtN(clicks * o.cr / 100, 1)], ['Kosten pro Conversion', m(cost / (clicks * o.cr / 100), o)]] : [])]
  }),
  D('invoice-hours', 'Stunden in Rechnung', 'Stunden × Satz in eine fertige Rechnung verwandeln.', { k: 'stundenzettel timesheet freelancer' }),
  D('purchase-order', 'Bestellung', 'Bestellungen an Lieferanten.', { k: 'purchase order einkauf' }),
  D('proforma-invoice', 'Proforma-Rechnung', 'Vorläufige Rechnung für Angebote und Zoll.', { k: 'zoll export' }),
  D('credit-note', 'Gutschrift', 'Gutschriften für Erstattungen und Rechnungskorrekturen.', { k: 'storno korrektur erstattung' }),
]
