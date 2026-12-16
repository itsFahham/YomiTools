import text from './text.tsx'
import developer from './developer.tsx'
import data from './data.tsx'
import utilities from './utilities.tsx'
import business from './business.tsx'
import security from './security.tsx'
import design from './design.tsx'
import social from './social.tsx'
import images from './images.tsx'
import pdf from './pdf.tsx'
import files from './files.tsx'
import media from './media.tsx'

const groups = { text, developer, data, utilities, business, security, design, social, images, pdf, files, media }

export const ALL = []
for (const [cat, list] of Object.entries(groups)) for (const t of list) ALL.push({ cat, ...t })

export const BY_SLUG = Object.fromEntries(ALL.map((t) => [t.slug, t]))

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')
const IDX = ALL.map((t) => ({ t, n: norm(t.name), d: norm(t.desc), s: t.slug.replace(/-/g, ' '), k: norm(t.k || '') }))

export function search(q) {
  const words = norm(q).split(/\s+/).filter(Boolean)
  const out = []
  for (const x of IDX) {
    let score = 0
    let ok = true
    for (const w of words) {
      let s = 0
      if (x.n.startsWith(w)) s = 10
      else if (x.n.includes(w)) s = 7
      else if (x.s.includes(w) || x.k.includes(w)) s = 5
      else if (x.d.includes(w)) s = 2
      if (!s) { ok = false; break }
      score += s
    }
    if (ok) out.push([score, x.t])
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, 60).map((x) => x[1])
}
