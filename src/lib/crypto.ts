import { b64, hex, utf8 } from './textfx.ts'

/* ── MD5 (WebCrypto has none) ── */
export function md5(bytes) {
  const K = new Uint32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32)
  const len = bytes.length, nBlk = ((len + 8) >> 6) + 1
  const w = new Uint32Array(nBlk * 16)
  for (let i = 0; i < len; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8)
  w[len >> 2] |= 0x80 << ((len % 4) * 8)
  w[nBlk * 16 - 2] = (len * 8) >>> 0
  w[nBlk * 16 - 1] = Math.floor((len * 8) / 2 ** 32)
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476
  for (let o = 0; o < w.length; o += 16) {
    let A = a0, B = b0, C = c0, D = d0
    for (let i = 0; i < 64; i++) {
      let F, g
      if (i < 16) { F = (B & C) | (~B & D); g = i } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16 } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16 } else { F = C ^ (B | ~D); g = (7 * i) % 16 }
      F = (F + A + K[i] + w[o + g]) >>> 0
      A = D; D = C; C = B
      const s = S[(i >> 4) * 4 + (i % 4)]
      B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0
  }
  const out = new Uint8Array(16)
  ;[a0, b0, c0, d0].forEach((v, i) => { for (let j = 0; j < 4; j++) out[i * 4 + j] = (v >>> (j * 8)) & 255 })
  return out
}

export async function digest(alg, bytes) {
  if (alg === 'MD5') return md5(bytes)
  return new Uint8Array(await crypto.subtle.digest(alg, bytes))
}
export async function hmac(alg, key, bytes) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? utf8(key) : key, { name: 'HMAC', hash: alg }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, bytes))
}
/* CRC32 for file checks */
let CRC
export function crc32(u8): string {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0 } }
  let c = 0xffffffff
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8)
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0')
}

/* ── Base32 (RFC 4648) ── */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function b32enc(u8, pad = true) {
  let bits = 0, val = 0, out = ''
  for (const b of u8) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5 } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31]
  if (pad) while (out.length % 8) out += '='
  return out
}
export function b32dec(s) {
  const c = s.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0, val = 0
  const out = []
  for (const ch of c) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8 } }
  return new Uint8Array(out)
}

/* ── TOTP (RFC 6238) ── */
export async function totp(secret, { period = 30, digits = 6, alg = 'SHA-1', time = Date.now() } = {}) {
  const ctr = Math.floor(time / 1000 / period)
  const msg = new Uint8Array(8)
  let x = ctr
  for (let i = 7; i >= 0; i--) { msg[i] = x & 255; x = Math.floor(x / 256) }
  const h = await hmac(alg, b32dec(secret), msg)
  const o = h[h.length - 1] & 15
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(code % 10 ** digits).padStart(digits, '0')
}

/* ── UUID / IDs ── */
export function uuid4() { return crypto.randomUUID() }
export function uuid7() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  let ts = Date.now()
  for (let i = 5; i >= 0; i--) { b[i] = ts & 255; ts = Math.floor(ts / 256) }
  b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80
  const h = hex(b)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
export function randomFrom(alphabet, n) {
  const out = []
  const lim = 256 - (256 % alphabet.length)
  while (out.length < n) {
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) { if (b < lim && out.length < n) out.push(alphabet[b % alphabet.length]) }
  }
  return out.join('')
}
export const randBytes = (n) => crypto.getRandomValues(new Uint8Array(n))

/* ── PEM / SSH encoding ── */
export const pem = (label, buf) => `-----BEGIN ${label}-----\n${b64.enc(new Uint8Array(buf)).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`
export const unpem = (s) => b64.dec(s.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''))
function sshStr(u8) { const o = new Uint8Array(4 + u8.length); new DataView(o.buffer).setUint32(0, u8.length); o.set(u8, 4); return o }
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length } return o }
const mpint = (u8) => { let i = 0; while (i < u8.length - 1 && u8[i] === 0) i++; let v = u8.slice(i); if (v[0] & 0x80) v = cat(new Uint8Array([0]), v); return sshStr(v) }
const u32 = (n) => { const o = new Uint8Array(4); new DataView(o.buffer).setUint32(0, n); return o }

export async function genKeyPair(type, bits = 3072, comment = 'yomi') {
  let alg, usages = ['sign', 'verify']
  if (type === 'ed25519') alg = { name: 'Ed25519' }
  else if (type === 'rsa' || type === 'rsa-oaep') alg = { name: type === 'rsa' ? 'RSASSA-PKCS1-v1_5' : 'RSA-OAEP', modulusLength: +bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
  else alg = { name: 'ECDSA', namedCurve: type }
  if (type === 'rsa-oaep') usages = ['encrypt', 'decrypt']
  const kp = (await crypto.subtle.generateKey(alg, true, usages as KeyUsage[])) as CryptoKeyPair
  const spki = await crypto.subtle.exportKey('spki', kp.publicKey)
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', kp.privateKey)
  const jwkPub = await crypto.subtle.exportKey('jwk', kp.publicKey)
  const jwkPriv = await crypto.subtle.exportKey('jwk', kp.privateKey)
  const out: Record<string, any> = { publicPem: pem('PUBLIC KEY', spki), privatePem: pem('PRIVATE KEY', pkcs8), jwkPub, jwkPriv, kp }
  // OpenSSH public key + OpenSSH private key (unencrypted)
  const d = (s) => b64.dec(s)
  let pubBlob, privPart, name
  if (type === 'ed25519') {
    name = 'ssh-ed25519'
    const pub = d(jwkPub.x), seed = d(jwkPriv.d)
    pubBlob = cat(sshStr(utf8(name)), sshStr(pub))
    privPart = cat(sshStr(utf8(name)), sshStr(pub), sshStr(cat(seed, pub)))
  } else if (type === 'rsa') {
    name = 'ssh-rsa'
    pubBlob = cat(sshStr(utf8(name)), mpint(d(jwkPub.e)), mpint(d(jwkPub.n)))
    privPart = cat(sshStr(utf8(name)), mpint(d(jwkPriv.n)), mpint(d(jwkPriv.e)), mpint(d(jwkPriv.d)), mpint(d(jwkPriv.qi)), mpint(d(jwkPriv.p)), mpint(d(jwkPriv.q)))
  } else if (type.startsWith('P-')) {
    const c = { 'P-256': 'nistp256', 'P-384': 'nistp384', 'P-521': 'nistp521' }[type]
    name = 'ecdsa-sha2-' + c
    const Q = cat(new Uint8Array([4]), d(jwkPub.x), d(jwkPub.y))
    pubBlob = cat(sshStr(utf8(name)), sshStr(utf8(c)), sshStr(Q))
    privPart = cat(sshStr(utf8(name)), sshStr(utf8(c)), sshStr(Q), mpint(d(jwkPriv.d)))
  }
  if (pubBlob) {
    out.sshPub = `${name} ${b64.enc(pubBlob)} ${comment}`
    const check = randBytes(4)
    let priv = cat(check, check, privPart, sshStr(utf8(comment)))
    const padN = (8 - (priv.length % 8)) % 8
    priv = cat(priv, Uint8Array.from({ length: padN }, (_, i) => i + 1))
    const body = cat(utf8('openssh-key-v1\0'), sshStr(utf8('none')), sshStr(utf8('none')), sshStr(new Uint8Array(0)), u32(1), sshStr(pubBlob), sshStr(priv))
    out.sshPriv = `-----BEGIN OPENSSH PRIVATE KEY-----\n${b64.enc(body).match(/.{1,70}/g).join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`
    const fp = new Uint8Array(await crypto.subtle.digest('SHA-256', pubBlob))
    out.fingerprint = 'SHA256:' + b64.enc(fp).replace(/=+$/, '')
  }
  return out
}

/* ── JWT ── */
export const b64url = {
  enc: (u8) => b64.url(u8),
  dec: (s) => b64.dec(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)),
}
export function jwtParts(t) {
  const p = t.trim().split('.')
  if (p.length < 2) throw new Error('Kein gültiges JWT: Es braucht drei durch Punkte getrennte Teile.')
  const j = (s) => JSON.parse(new TextDecoder().decode(b64url.dec(s)))
  return { header: j(p[0]), payload: j(p[1]), sig: p[2] || '', signed: p[0] + '.' + p[1] }
}
const JWT_ALG = {
  HS256: { name: 'HMAC', hash: 'SHA-256' }, HS384: { name: 'HMAC', hash: 'SHA-384' }, HS512: { name: 'HMAC', hash: 'SHA-512' },
  RS256: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, RS384: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' }, RS512: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
  PS256: { name: 'RSA-PSS', hash: 'SHA-256', saltLength: 32 }, PS384: { name: 'RSA-PSS', hash: 'SHA-384', saltLength: 48 },
  ES256: { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, ES384: { name: 'ECDSA', namedCurve: 'P-384', hash: 'SHA-384' },
  EdDSA: { name: 'Ed25519' },
}
export const JWT_ALGS = Object.keys(JWT_ALG)
async function jwtKey(alg, key, use) {
  const a = JWT_ALG[alg]
  if (!a) throw new Error('Algorithmus wird nicht unterstützt: ' + alg)
  if (a.name === 'HMAC') return crypto.subtle.importKey('raw', utf8(key), a, false, [use])
  const fmt = use === 'sign' ? 'pkcs8' : 'spki'
  if (!/BEGIN/.test(key)) throw new Error(`Bitte einen ${use === 'sign' ? 'privaten (PKCS#8)' : 'öffentlichen (SPKI)'} Schlüssel im PEM-Format einfügen.`)
  return crypto.subtle.importKey(fmt, unpem(key), a, false, [use])
}
export async function jwtSign(header, payload, key) {
  const alg = header.alg
  const h = b64url.enc(utf8(JSON.stringify(header))), p = b64url.enc(utf8(JSON.stringify(payload)))
  const k = await jwtKey(alg, key, 'sign')
  const sig = new Uint8Array(await crypto.subtle.sign(JWT_ALG[alg], k, utf8(h + '.' + p)))
  return `${h}.${p}.${b64url.enc(sig)}`
}
export async function jwtVerify(token, key) {
  const { header, signed, sig } = jwtParts(token)
  const k = await jwtKey(header.alg, key, 'verify')
  return crypto.subtle.verify(JWT_ALG[header.alg], k, b64url.dec(sig), utf8(signed))
}
