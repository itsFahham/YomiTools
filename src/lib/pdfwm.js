// Wasserzeichen in PDF-Inhaltsströmen finden und entfernen.
// Erkannt werden markierte Abschnitte (BDC … EMC), deren Eigenschaften /Watermark enthalten
// (so legen Acrobat und viele Werkzeuge Wasserzeichen an) oder die zu einer gewählten Ebene (/OC) gehören.

/* Operatoren BDC/BMC/EMC finden; Strings, Hex-Strings, Kommentare und Inline-Bilder überspringen */
function* ops(s) {
  let i = 0
  const n = s.length
  while (i < n) {
    const ch = s[i]
    if (ch === '(') {
      let d = 1; i++
      while (i < n && d) { if (s[i] === '\\') i++; else if (s[i] === '(') d++; else if (s[i] === ')') d--; i++ }
      continue
    }
    if (ch === '<' && s[i + 1] !== '<') { const j = s.indexOf('>', i); i = j < 0 ? n : j + 1; continue }
    if (ch === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue }
    if (/[A-Za-z']/.test(ch)) {
      let j = i
      while (j < n && /[A-Za-z0-9'*"]/.test(s[j])) j++
      const w = s.slice(i, j)
      const before = i === 0 || /[\s\]>)\/\d]/.test(s[i - 1]) || s[i - 1] === undefined
      if (before && (j === n || /[\s\[<(\/%]/.test(s[j]))) {
        if (w === 'ID') { const e = s.slice(j).search(/\sEI(\s|$)/); i = e < 0 ? n : j + e + 3; continue }
        if (w === 'BDC' || w === 'BMC' || w === 'EMC') yield { op: w, at: i, end: j }
      }
      i = j
      continue
    }
    i++
  }
}

/* Anfang des Operanden vor BDC/BMC: "/Tag <<…>> BDC" oder "/Tag /Name BDC" */
function operandStart(s, at) {
  let i = at - 1
  while (i >= 0 && /\s/.test(s[i])) i--
  if (s[i] === '>' && s[i - 1] === '>') {
    let d = 0
    for (; i > 0; i--) {
      if (s[i] === '>' && s[i - 1] === '>') { d++; i-- } else if (s[i] === '<' && s[i - 1] === '<') { d--; i--; if (!d) { i--; break } }
    }
  } else {
    while (i >= 0 && !/\s/.test(s[i])) i--
  }
  while (i >= 0 && /\s/.test(s[i])) i--
  while (i >= 0 && !/\s/.test(s[i])) i--
  return i + 1
}

/* Abschnitte entfernen. match(props) entscheidet je Abschnitt. Liefert { text, removed } */
export function stripMarked(s, match) {
  const stack = [], cut = []
  for (const o of ops(s)) {
    if (o.op === 'EMC') {
      const top = stack.pop()
      if (top?.hit && !stack.some((x) => x.hit)) cut.push([top.start, o.end])
      continue
    }
    const start = operandStart(s, o.at)
    stack.push({ start, hit: match(s.slice(start, o.at)) })
  }
  if (!cut.length) return { text: s, removed: 0 }
  let out = '', last = 0
  for (const [a, b] of cut) { out += s.slice(last, a); last = b }
  return { text: out + s.slice(last), removed: cut.length }
}

export const isWatermarkProps = (p) => /\/Watermark\b/.test(p) || /\/Subtype\s*\/Watermark/.test(p)
