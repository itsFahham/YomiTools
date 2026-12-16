import a from './dev1.tsx'
import b from './dev2.tsx'

const REGEN = new Set(['uuid-generator', 'nanoid-generator', 'random-string', 'secret-generator'])
export default [...a, ...b].map((t) => (REGEN.has(t.slug) ? { ...t, regen: 1 } : t))
