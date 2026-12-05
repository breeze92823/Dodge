// Canvas painters for the neon lego city: studded checker floor, brick sides,
// night facades with lit windows, signs and screens. Painted once at load.
import { heightToNormal, mulberry32 } from '../textures.js'

function canvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
const hex = (h) => {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Lego plate floor: 2x2 checker squares per tile, `studs` x `studs` studs per square.
// Returns colour + normal canvases (tileable).
export function paintStudFloor({ a = '#6d5194', b = '#5c4384', seam = '#2e1f4a', size = 512, studs = 8 } = {}) {
  const rand = mulberry32(77)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  const height = new Float32Array(size * size)
  const A = hex(a)
  const B = hex(b)
  const S = hex(seam)
  const half = size / 2
  const cell = half / studs
  const r = cell * 0.31
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sq = (x < half) !== (y < half)
      const base = sq ? A : B
      const cx = (x % cell) - cell / 2
      const cy = (y % cell) - cell / 2
      const d = Math.hypot(cx, cy)
      // Square seams (where plates meet).
      const ex = Math.min(x % half, half - (x % half))
      const ey = Math.min(y % half, half - (y % half))
      const seamK = Math.min(1, Math.min(ex, ey) / 1.6)
      let h = 0
      let shade = 1
      if (d < r) {
        h = 1
        // Stud top lit from the upper left.
        shade = 1.1 + (-cx - cy) / (r * 9)
      } else if (d < r + 1.6) {
        h = 1 - (d - r) / 1.6
        shade = 0.9 + (-cx - cy) / (r * 4)
      } else {
        // Contact shadow below-right of each stud.
        const sd = Math.hypot(cx - r * 0.35, cy - r * 0.35)
        shade = sd < r * 1.35 ? 0.86 : 1
      }
      const i = y * size + x
      height[i] = h * 0.8 + seamK * 0.2
      const n = 0.97 + rand() * 0.06
      for (let ch = 0; ch < 3; ch++) {
        const v = base[ch] * shade * n
        img.data[i * 4 + ch] = Math.min(255, v * seamK + S[ch] * (1 - seamK))
      }
      img.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return { color: c, normal: heightToNormal(height, size, 2.2) }
}

// Brick side: staggered rows with dark joints (walls, pillars, booths).
export function paintBricks({ base = '#3d2d5c', joint = '#1d1430', size = 256, rows = 4, cols = 2 } = {}) {
  const rand = mulberry32(31)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const height = new Float32Array(size * size)
  const B = hex(base)
  const J = hex(joint)
  const img = ctx.createImageData(size, size)
  const rh = size / rows
  const bw = size / cols
  const shades = Array.from({ length: rows * cols * 2 }, () => 0.9 + rand() * 0.2)
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / rh)
    const off = row % 2 ? bw / 2 : 0
    const dy = Math.min(y % rh, rh - (y % rh))
    for (let x = 0; x < size; x++) {
      const xx = (x + off) % size
      const col = Math.floor(xx / bw)
      const dx = Math.min(xx % bw, bw - (xx % bw))
      const e = Math.min(1, Math.min(dx, dy) / 2)
      const top = dy < 3 && y % rh < rh / 2 ? 1.12 : 1
      const s = shades[row * cols + col] * top
      const i = y * size + x
      height[i] = e
      for (let ch = 0; ch < 3; ch++) img.data[i * 4 + ch] = B[ch] * s * e + J[ch] * (1 - e)
      img.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return { color: c, normal: heightToNormal(height, size, 1.5) }
}

// Night facade: dark brick wall with a grid of windows; ~40% lit warm orange,
// some teal or pink. Returns colour + emissive canvases.
export function paintNightFacade({ wall = '#2a1d42', cols = 6, rows = 8, size = 512, seed = 9 } = {}) {
  const rand = mulberry32(seed)
  const color = canvas(size)
  const lit = canvas(size)
  const c = color.getContext('2d')
  const l = lit.getContext('2d')
  c.fillStyle = wall
  c.fillRect(0, 0, size, size)
  // Faint brick courses.
  c.fillStyle = 'rgba(0,0,0,0.18)'
  for (let y = 0; y < size; y += 8) c.fillRect(0, y, size, 1)
  l.fillStyle = '#000'
  l.fillRect(0, 0, size, size)
  const cw = size / cols
  const ch = size / rows
  const warm = ['#ff7a2a', '#ff9a3a', '#ff5a3a', '#ffb050']
  const cool = ['#22e6ff', '#ff2bd6', '#a35bff']
  for (let r = 0; r < rows; r++) {
    c.fillStyle = 'rgba(0,0,0,0.35)'
    c.fillRect(0, (r + 1) * ch - 4, size, 4)
    for (let k = 0; k < cols; k++) {
      const x = k * cw + cw * 0.22
      const y = r * ch + ch * 0.22
      const w = cw * 0.56
      const h = ch * 0.5
      c.fillStyle = '#120a20'
      c.fillRect(x - 2, y - 2, w + 4, h + 4)
      c.fillStyle = '#1c1430'
      c.fillRect(x, y, w, h)
      const roll = rand()
      if (roll < 0.42) {
        const hue = roll < 0.06 ? cool[Math.floor(rand() * cool.length)] : warm[Math.floor(rand() * warm.length)]
        c.fillStyle = hue
        c.fillRect(x, y, w, h)
        const k2 = 0.55 + rand() * 0.45
        l.globalAlpha = k2
        l.fillStyle = hue
        l.fillRect(x, y, w, h)
        l.globalAlpha = 1
      }
    }
  }
  return { color, lit }
}

// A flat sign: rounded panel, optional border colour, lines of outlined text.
export function paintSign(lines, { w = 512, h = 256, bg = 'rgba(14,8,30,0.92)', border = '#ff2bd6', colors = [], sizes = [], font = 'Fredoka, "Arial Black", sans-serif', glowColor = null } = {}) {
  const c = canvas(w, h)
  const draw = () => {
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, w, h)
    if (bg) {
      ctx.fillStyle = bg
      roundRect(ctx, 6, 6, w - 12, h - 12, 22)
      ctx.fill()
    }
    if (border) {
      ctx.lineWidth = 8
      ctx.strokeStyle = border
      ctx.shadowColor = border
      ctx.shadowBlur = 18
      roundRect(ctx, 8, 8, w - 16, h - 16, 20)
      ctx.stroke()
      ctx.shadowBlur = 0
    }
    const total = lines.reduce((s, _, i) => s + (sizes[i] ?? 64) * 1.15, 0)
    let y = h / 2 - total / 2
    lines.forEach((line, i) => {
      const px = sizes[i] ?? 64
      y += px * 0.575
      ctx.font = `700 ${px}px ${font}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = Math.max(4, px * 0.14)
      ctx.strokeStyle = '#0b0618'
      ctx.strokeText(line, w / 2, y)
      if (glowColor) {
        ctx.shadowColor = colors[i] ?? glowColor
        ctx.shadowBlur = 14
      }
      ctx.fillStyle = colors[i] ?? '#ffffff'
      ctx.fillText(line, w / 2, y)
      ctx.shadowBlur = 0
      y += px * 0.575
    })
  }
  draw()
  return { canvas: c, draw }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Run-lane strip: magenta with bright chevrons pointing toward -V (scroll offset.y).
export function paintArrowStrip(base = '#ff2bd6', arrow = '#ffffff', w = 128, h = 256) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, w, 0)
  g.addColorStop(0, '#5a0a50')
  g.addColorStop(0.12, base)
  g.addColorStop(0.88, base)
  g.addColorStop(1, '#5a0a50')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = arrow
  ctx.lineWidth = 14
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const y0 of [h * 0.3, h * 0.8]) {
    ctx.beginPath()
    ctx.moveTo(w * 0.24, y0)
    ctx.lineTo(w * 0.5, y0 - h * 0.12)
    ctx.lineTo(w * 0.76, y0)
    ctx.stroke()
  }
  return c
}

// Scrolling energy curtain for gates (alpha bands, tinted by the material).
export function paintCurtain(w = 64, h = 256) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const rand = mulberry32(3)
  for (let y = 0; y < h; y++) {
    const a = 0.15 + 0.5 * Math.max(0, Math.sin((y / h) * Math.PI * 6)) ** 4 + rand() * 0.08
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`
    ctx.fillRect(0, y, w, 1)
  }
  return c
}

// Distant skyline band (alpha silhouette with lit window specks), wraps around a cylinder.
export function paintSkyline(w = 2048, h = 256, seed = 12) {
  const rand = mulberry32(seed)
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  let x = 0
  while (x < w) {
    const bw = 20 + rand() * 60
    const bh = h * (0.25 + rand() * 0.7)
    ctx.fillStyle = `rgb(${30 + rand() * 18}, ${14 + rand() * 10}, ${52 + rand() * 20})`
    ctx.fillRect(x, h - bh, bw, bh)
    for (let wy = h - bh + 6; wy < h - 4; wy += 7) {
      for (let wx = x + 3; wx < x + bw - 3; wx += 6) {
        if (rand() < 0.18) {
          ctx.fillStyle = rand() < 0.8 ? '#ff8a3a' : rand() < 0.5 ? '#22e6ff' : '#ff2bd6'
          ctx.fillRect(wx, wy, 2, 3)
        }
      }
    }
    if (rand() < 0.15) {
      ctx.fillStyle = '#ff2b6a'
      ctx.fillRect(x + bw / 2 - 1, h - bh - 10, 2, 10)
    }
    x += bw + rand() * 4
  }
  return c
}

// Hazard stripes: diagonal black bars on a pale lego-plate face, tileable along X.
export function paintHazard({ base = '#d9d4e6', bar = '#14111c', w = 256, h = 128 } = {}) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  // Faint stud bumps.
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  for (let x = 16; x < w; x += 32) for (let y = 16; y < h; y += 32) {
    ctx.beginPath()
    ctx.arc(x, y, 9, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = bar
  const step = w / 4
  for (let i = -2; i < 6; i++) {
    const x = i * step
    ctx.beginPath()
    ctx.moveTo(x, h)
    ctx.lineTo(x + step * 0.45, h)
    ctx.lineTo(x + step * 0.45 + h * 0.55, 0)
    ctx.lineTo(x + h * 0.55, 0)
    ctx.closePath()
    ctx.fill()
  }
  return c
}

// A microchip face (dark die, gold pins, a glowing core) for chip drops.
export function paintChip(core = '#3dff6a', size = 128) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const s = size
  ctx.fillStyle = '#c9a43a'
  for (let i = 0; i < 5; i++) {
    const o = s * 0.22 + i * s * 0.14
    ctx.fillRect(o - 4, 0, 8, s)
    ctx.fillRect(0, o - 4, s, 8)
  }
  ctx.fillStyle = '#17141f'
  roundRect(ctx, s * 0.14, s * 0.14, s * 0.72, s * 0.72, 10)
  ctx.fill()
  ctx.strokeStyle = '#3a3448'
  ctx.lineWidth = 3
  roundRect(ctx, s * 0.2, s * 0.2, s * 0.6, s * 0.6, 8)
  ctx.stroke()
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s * 0.22)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.4, core)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  return c
}
