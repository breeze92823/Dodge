// Short number formatting for the HUD: 80200 -> 80.2K, 3100000 -> 3.1M.
const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc']

export function fmt(n) {
  if (!Number.isFinite(n)) return '0'
  const neg = n < 0
  n = Math.abs(n)
  if (n < 1000) return (neg ? '-' : '') + Math.floor(n)
  let i = 0
  while (n >= 1000 && i < SUFFIX.length - 1) {
    n /= 1000
    i++
  }
  const s = n >= 100 ? Math.floor(n).toString() : n >= 10 ? (Math.floor(n * 10) / 10).toString() : (Math.floor(n * 100) / 100).toString()
  return (neg ? '-' : '') + s + SUFFIX[i]
}

export function fmtTime(s) {
  s = Math.max(0, Math.ceil(s))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

export function fmtLong(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d}D ${h}H`
  if (h > 0) return `${h}H ${m}M`
  return `${m}M ${s % 60}S`
}
