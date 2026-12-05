// Effects, all pooled so nothing allocates per frame:
//  - particles: one additive Points draw call for every spark, ember and puff
//  - rings: expanding flat neon rings (shockwaves, landings, pulses)
//  - popups: floating "+22" numbers / "DODGE!" words as DOM nodes over the canvas
//  - camera shake and a full-screen colour flash
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Points,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import { paintSoftDot } from '../textures.js'

let scene = null
let camera = null
let budget = 1 // graphics preset particle factor

// --- Particles --------------------------------------------------------------------
const MAX = 1400
const pos = new Float32Array(MAX * 3)
const col = new Float32Array(MAX * 3)
const size = new Float32Array(MAX)
const alpha = new Float32Array(MAX)
const vel = new Float32Array(MAX * 3)
const life = new Float32Array(MAX) // remaining s
const maxLife = new Float32Array(MAX)
const grav = new Float32Array(MAX)
const drag = new Float32Array(MAX)
const size0 = new Float32Array(MAX)
const grow = new Float32Array(MAX)
let count = 0
let geo = null
let points = null
let material = null

const vertex = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 tint;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = alpha;
    vColor = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(size * uScale / max(-mv.z, 0.1), 256.0);
    gl_Position = projectionMatrix * mv;
  }`
const fragment = /* glsl */ `
  uniform sampler2D map;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 t = texture2D(map, gl_PointCoord);
    gl_FragColor = vec4(vColor * t.rgb * 2.2, t.a * vAlpha);
  }`

const tmpColor = new Color()

export function initFx(s, cam, preset) {
  scene = s
  camera = cam
  budget = preset.particles ?? 1
  geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('tint', new BufferAttribute(col, 3))
  geo.setAttribute('size', new BufferAttribute(size, 1))
  geo.setAttribute('alpha', new BufferAttribute(alpha, 1))
  geo.setDrawRange(0, 0)
  const tex = new CanvasTexture(paintSoftDot(64))
  material = new ShaderMaterial({
    uniforms: { map: { value: tex }, uScale: { value: 600 } },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  points = new Points(geo, material)
  points.frustumCulled = false
  points.renderOrder = 5
  scene.add(points)
  initRings()
  initPopups()
}

export const fxBudget = () => budget

export function setFxBudget(preset) {
  budget = preset.particles ?? 1
}

export function resizeFx(height, dpr) {
  if (material) material.uniforms.uScale.value = height * dpr * 0.72
}

// opts: speed, up (extra upward speed), life, size, gravity, drag, spread (0..1 of sphere), dir (Vector3 bias), grow
export function burst(at, color, n, opts = {}) {
  if (!points) return
  n = Math.max(1, Math.round(n * budget))
  const { speed = 6, up = 2, life: l = 0.6, size: s = 0.5, gravity = -12, drag: dr = 2.5, dir = null, spread = 1, grow: gr = -0.6 } = opts
  tmpColor.set(color)
  for (let k = 0; k < n; k++) {
    if (count >= MAX) return
    const i = count++
    let x = Math.random() * 2 - 1
    let y = Math.random() * 2 - 1
    let z = Math.random() * 2 - 1
    const len = Math.hypot(x, y, z) || 1
    const sp = speed * (0.35 + Math.random() * 0.65)
    x = (x / len) * spread
    y = (y / len) * spread
    z = (z / len) * spread
    if (dir) {
      x += dir.x
      y += dir.y
      z += dir.z
    }
    pos[i * 3] = at.x
    pos[i * 3 + 1] = at.y
    pos[i * 3 + 2] = at.z
    vel[i * 3] = x * sp
    vel[i * 3 + 1] = y * sp + up
    vel[i * 3 + 2] = z * sp
    col[i * 3] = tmpColor.r
    col[i * 3 + 1] = tmpColor.g
    col[i * 3 + 2] = tmpColor.b
    life[i] = maxLife[i] = l * (0.6 + Math.random() * 0.4)
    size0[i] = s * (0.7 + Math.random() * 0.6)
    grow[i] = gr
    grav[i] = gravity
    drag[i] = dr
    size[i] = size0[i]
    alpha[i] = 1
  }
}

// A soft trail puff that barely moves (rocket smoke, dash afterimage dust).
export function puff(at, color, s = 0.8, l = 0.5, up = 0.6) {
  burst(at, color, 1, { speed: 0.4, up, life: l, size: s, gravity: 0, drag: 1, grow: 1.4 })
}

function updateParticles(dt) {
  let i = 0
  while (i < count) {
    life[i] -= dt
    if (life[i] <= 0) {
      // Swap the last live particle into this slot.
      const j = --count
      if (i !== j) {
        for (let c = 0; c < 3; c++) {
          pos[i * 3 + c] = pos[j * 3 + c]
          vel[i * 3 + c] = vel[j * 3 + c]
          col[i * 3 + c] = col[j * 3 + c]
        }
        life[i] = life[j]
        maxLife[i] = maxLife[j]
        size0[i] = size0[j]
        grow[i] = grow[j]
        grav[i] = grav[j]
        drag[i] = drag[j]
      }
      continue
    }
    const k = Math.exp(-drag[i] * dt)
    vel[i * 3] *= k
    vel[i * 3 + 1] = vel[i * 3 + 1] * k + grav[i] * dt
    vel[i * 3 + 2] *= k
    pos[i * 3] += vel[i * 3] * dt
    pos[i * 3 + 1] += vel[i * 3 + 1] * dt
    pos[i * 3 + 2] += vel[i * 3 + 2] * dt
    const t = 1 - life[i] / maxLife[i] // 0 -> 1 over the life
    size[i] = Math.max(0.01, size0[i] * (1 + grow[i] * t))
    alpha[i] = t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9
    i++
  }
  geo.setDrawRange(0, count)
  for (const name of ['position', 'tint', 'size', 'alpha']) {
    const a = geo.attributes[name]
    a.clearUpdateRanges?.()
    a.addUpdateRange?.(0, count * a.itemSize)
    a.needsUpdate = true
  }
}

// --- Rings --------------------------------------------------------------------------
const RINGS = 16
const rings = []
function initRings() {
  const g = new RingGeometry(0.86, 1, 48, 1)
  g.rotateX(-Math.PI / 2)
  for (let i = 0; i < RINGS; i++) {
    const m = new Mesh(g, new MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
    m.visible = false
    m.renderOrder = 4
    scene.add(m)
    rings.push({ mesh: m, t: 0, dur: 1, r0: 0, r1: 1, boost: 1 })
  }
}
let ringNext = 0
export function ring(at, color, radius = 4, dur = 0.5, from = 0.3, boost = 2.5) {
  const r = rings[ringNext++ % RINGS]
  r.mesh.position.set(at.x, at.y + 0.06, at.z)
  r.mesh.material.color.set(color).multiplyScalar(boost)
  r.mesh.visible = true
  r.t = 0
  r.dur = dur
  r.r0 = from
  r.r1 = radius
}
function updateRings(dt) {
  for (const r of rings) {
    if (!r.mesh.visible) continue
    r.t += dt
    const k = r.t / r.dur
    if (k >= 1) {
      r.mesh.visible = false
      continue
    }
    const e = 1 - (1 - k) ** 3
    r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e)
    r.mesh.material.opacity = 1 - k
  }
}

// --- Popups -------------------------------------------------------------------------
const POPUPS = 28
const popups = []
let layer = null
function initPopups() {
  layer = document.createElement('div')
  layer.className = 'fx-popups'
  document.body.appendChild(layer)
  for (let i = 0; i < POPUPS; i++) {
    const el = document.createElement('div')
    el.className = 'fx-pop'
    layer.appendChild(el)
    popups.push({ el, t: 0, dur: 1, world: new Vector3(), drift: 0, live: false })
  }
}
let popNext = 0
const proj = new Vector3()
// kind: 'gain' (gold +N), 'dodge', 'parry', 'hit', 'wins', 'big', 'zone'
export function popup(at, text, kind = 'gain', dur = 1.1) {
  if (!layer) return
  const p = popups[popNext++ % POPUPS]
  p.el.textContent = text
  p.el.className = `fx-pop ${kind}`
  p.world.set(at.x + (Math.random() - 0.5) * 0.8, at.y, at.z + (Math.random() - 0.5) * 0.8)
  p.t = 0
  p.dur = dur
  p.drift = (Math.random() - 0.5) * 40
  p.live = true
}
function updatePopups(dt) {
  const w = window.innerWidth
  const h = window.innerHeight
  for (const p of popups) {
    if (!p.live) continue
    p.t += dt
    const k = p.t / p.dur
    if (k >= 1) {
      p.live = false
      p.el.style.opacity = '0'
      continue
    }
    proj.copy(p.world)
    proj.y += k * 1.6
    proj.project(camera)
    if (proj.z > 1) {
      p.el.style.opacity = '0'
      continue
    }
    const x = (proj.x * 0.5 + 0.5) * w + p.drift * k
    const y = (-proj.y * 0.5 + 0.5) * h
    const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 0.5)
    p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`
    p.el.style.opacity = String(k > 0.7 ? (1 - k) / 0.3 : 1)
  }
}

// --- Shake + flash -------------------------------------------------------------------
let shakeAmount = 0
export function shake(amount) {
  shakeAmount = Math.min(1.2, Math.max(shakeAmount, amount))
}
let flashEl = null
export function flash(color = 'rgba(255,40,80,0.35)', ms = 220) {
  if (!flashEl) {
    flashEl = document.createElement('div')
    flashEl.className = 'fx-flash'
    document.body.appendChild(flashEl)
  }
  flashEl.style.transition = 'none'
  flashEl.style.background = `radial-gradient(ellipse at center, transparent 35%, ${color} 100%)`
  flashEl.style.opacity = '1'
  void flashEl.offsetWidth
  flashEl.style.transition = `opacity ${ms}ms ease-out`
  flashEl.style.opacity = '0'
}

// Call after the camera is placed for this frame.
export function updateFx(dt, cam) {
  updateParticles(dt)
  updateRings(dt)
  updatePopups(dt)
  if (shakeAmount > 0.001) {
    const a = shakeAmount * shakeAmount * 0.35
    cam.position.x += (Math.random() - 0.5) * a
    cam.position.y += (Math.random() - 0.5) * a
    cam.position.z += (Math.random() - 0.5) * a
    shakeAmount *= Math.exp(-7 * dt)
  }
}
