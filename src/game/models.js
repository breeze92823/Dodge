// Hand-built procedural models. Every builder makes many small meshes and then
// bakes them (bake.js) to one mesh per material, so a detailed turret or the
// big mech statue costs a handful of draw calls. Parts that animate (turret
// heads, gatling barrels, halo rings) stay separate groups.
import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { bake } from '../bake.js'
import { neon, put } from '../propkit.js'

// --- Shared materials + geometry (cached) ------------------------------------------
const M = {}
export function mats() {
  if (M.hull) return M
  M.hull = new MeshStandardMaterial({ color: '#4a4470', roughness: 0.38, metalness: 0.55 })
  M.trim = new MeshStandardMaterial({ color: '#6a62a0', roughness: 0.45, metalness: 0.45 })
  M.dark = new MeshStandardMaterial({ color: '#1e1a2e', roughness: 0.55, metalness: 0.4 })
  M.chrome = new MeshStandardMaterial({ color: '#c3c9dc', roughness: 0.22, metalness: 0.95 })
  M.gunmetal = new MeshStandardMaterial({ color: '#4a4f62', roughness: 0.3, metalness: 0.9 })
  M.lime = new MeshStandardMaterial({ color: '#d8ff22', roughness: 0.32, metalness: 0.35, emissive: '#3a4a00', emissiveIntensity: 0.6 })
  M.limeDark = new MeshStandardMaterial({ color: '#7a8c10', roughness: 0.4, metalness: 0.4, emissive: '#1a2200', emissiveIntensity: 0.5 })
  M.rubber = new MeshStandardMaterial({ color: '#1a1822', roughness: 0.9, metalness: 0 })
  M.glass = new MeshStandardMaterial({ color: '#6fe4ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false })
  return M
}
const neonCache = new Map()
export function neonOf(color, k) {
  const key = color + (k ?? '')
  if (!neonCache.has(key)) neonCache.set(key, neon(color, k))
  return neonCache.get(key)
}

const G = {}
const box = (w, h, d) => {
  const k = `b${w},${h},${d}`
  return G[k] || (G[k] = new BoxGeometry(w, h, d))
}
const cyl = (rt, rb, h, s = 16) => {
  const k = `c${rt},${rb},${h},${s}`
  return G[k] || (G[k] = new CylinderGeometry(rt, rb, h, s))
}
const tor = (r, t, rs = 8, ts = 32) => {
  const k = `t${r},${t},${rs},${ts}`
  return G[k] || (G[k] = new TorusGeometry(r, t, rs, ts))
}
const sph = (r, w = 20, h = 14) => {
  const k = `s${r},${w},${h}`
  return G[k] || (G[k] = new SphereGeometry(r, w, h))
}

// put + rotation shorthand.
function p(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = put(parent, geo, mat, x, y, z)
  m.rotation.set(rx, ry, rz)
  return m
}

// --- Turret pedestal (static, baked into the hub by the caller) ---------------------
export function buildPedestal(color) {
  const m = mats()
  const g = new Group()
  p(g, cyl(1.9, 2.2, 0.5, 24), m.trim, 0, 0.25, 0)
  p(g, cyl(1.5, 1.7, 1.2, 20), m.hull, 0, 1.0, 0)
  p(g, tor(1.75, 0.07, 6, 40), neonOf(color), 0, 0.52, 0, Math.PI / 2)
  p(g, tor(1.42, 0.05, 6, 32), neonOf(color), 0, 1.62, 0, Math.PI / 2)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    p(g, box(0.25, 0.9, 0.12), m.dark, Math.sin(a) * 1.55, 1.0, Math.cos(a) * 1.55, 0, a)
  }
  return g
}

// --- Turret heads ------------------------------------------------------------------
// Returns { pivot (yaw toward the target; faces +Z), head, muzzles: Object3D[], spin? , ring? , bobber? }
export function buildTurretHead(kind, color) {
  const m = mats()
  const glow = neonOf(color)
  const pivot = new Group()
  const raw = new Group()
  const muzzles = []
  const addMuzzle = (x, y, z) => {
    const o = new Object3D()
    o.position.set(x, y, z)
    pivot.add(o)
    muzzles.push(o)
  }
  let spin = null
  let ring = null
  let bobber = null

  if (kind === 'bolt') {
    // Street Drone: a hovering quad drone with a green eye and a chin gun.
    p(raw, box(1.6, 0.7, 1.6), m.hull, 0, 0, 0)
    p(raw, box(1.2, 0.4, 1.2), m.trim, 0, 0.5, 0)
    p(raw, sph(0.32), glow, 0, 0.05, 0.82)
    p(raw, box(0.9, 0.14, 0.08), glow, 0, -0.25, 0.81)
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      p(raw, box(0.7, 0.12, 0.16), m.dark, x * 0.95, 0.2, z * 0.95, 0, Math.atan2(x, z))
      p(raw, tor(0.42, 0.05, 6, 24), glow, x * 1.25, 0.26, z * 1.25, Math.PI / 2)
      p(raw, cyl(0.08, 0.08, 0.3, 8), m.gunmetal, x * 1.25, 0.15, z * 1.25)
    }
    p(raw, cyl(0.1, 0.12, 0.9, 10), m.gunmetal, 0, -0.5, 0.45, Math.PI / 2)
    addMuzzle(0, -0.5, 1.0)
    bobber = pivot
  } else if (kind === 'twin') {
    // Twin Gunner: chunky body, two barrels, yellow strip lights.
    p(raw, box(1.9, 1.3, 1.7), m.hull, 0, 0, 0)
    p(raw, box(2.1, 0.25, 1.9), m.trim, 0, 0.7, 0)
    p(raw, box(1.2, 0.5, 0.2), m.dark, 0, 0.15, 0.9)
    p(raw, box(1.0, 0.12, 0.05), glow, 0, 0.2, 1.01)
    for (const x of [-0.62, 0.62]) {
      p(raw, cyl(0.17, 0.2, 1.8, 12), m.gunmetal, x, -0.15, 1.5, Math.PI / 2)
      p(raw, cyl(0.24, 0.24, 0.35, 12), m.dark, x, -0.15, 0.95, Math.PI / 2)
      p(raw, tor(0.19, 0.035, 6, 16), glow, x, -0.15, 2.38)
      addMuzzle(x, -0.15, 2.45)
    }
    p(raw, box(0.08, 0.9, 0.08), m.gunmetal, 0.7, 1.2, -0.5)
    p(raw, sph(0.1), glow, 0.7, 1.68, -0.5)
    for (const s of [-1, 1]) p(raw, box(0.05, 0.6, 1.2), glow, s * 0.97, 0, 0)
  } else if (kind === 'rocket') {
    // Rocket Cannon: 2x2 launch tubes in a heavy pod.
    p(raw, box(2.2, 1.5, 1.6), m.hull, 0, 0, -0.3)
    p(raw, box(2.0, 1.6, 1.4), m.trim, 0, 0.1, 0.8)
    for (const x of [-0.48, 0.48]) {
      for (const y of [-0.3, 0.5]) {
        p(raw, cyl(0.32, 0.32, 1.5, 14), m.dark, x, y, 1.0, Math.PI / 2)
        p(raw, cyl(0.24, 0.24, 0.05, 14), glow, x, y, 1.76, Math.PI / 2)
        p(raw, cyl(0.34, 0.34, 0.1, 14), m.gunmetal, x, y, 1.7, Math.PI / 2)
        addMuzzle(x, y, 1.9)
      }
    }
    for (const s of [-1, 1]) {
      p(raw, box(0.12, 1.0, 1.8), m.gunmetal, s * 1.12, 0, 0.1)
      p(raw, box(0.05, 0.12, 1.5), glow, s * 1.19, 0.25, 0.1)
      p(raw, box(0.05, 0.12, 1.5), glow, s * 1.19, -0.2, 0.1)
    }
    p(raw, box(0.6, 0.3, 0.6), m.dark, 0, 0.95, -0.6)
  } else if (kind === 'gatling') {
    // Gatling: drum body with an ammo box and a spinning 6-barrel cluster.
    p(raw, cyl(0.95, 0.95, 1.8, 20), m.hull, 0, 0, -0.1, Math.PI / 2)
    p(raw, box(0.9, 0.9, 1.1), m.trim, 1.15, -0.1, -0.3)
    p(raw, box(0.95, 0.12, 0.9), glow, 1.15, 0.38, -0.3)
    p(raw, tor(0.98, 0.06, 6, 30), glow, 0, 0, 0.6)
    p(raw, cyl(0.5, 0.65, 0.6, 16), m.gunmetal, 0, 0, 0.95, Math.PI / 2)
    spin = new Group()
    const sraw = new Group()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      p(sraw, cyl(0.1, 0.1, 2.0, 8), m.gunmetal, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 1.0, Math.PI / 2)
    }
    p(sraw, cyl(0.42, 0.42, 0.12, 16), m.dark, 0, 0, 1.7, Math.PI / 2)
    p(sraw, tor(0.4, 0.04, 6, 24), glow, 0, 0, 1.95)
    spin.add(bake(sraw, true))
    spin.position.set(0, 0, 1.2)
    pivot.add(spin)
    addMuzzle(0, 0, 3.3)
  } else if (kind === 'rail') {
    // Rail Drone: twin rails wrapped in coils, a floating halo above.
    p(raw, box(1.4, 1.0, 1.6), m.hull, 0, 0, -0.6)
    for (const x of [-0.32, 0.32]) p(raw, box(0.16, 0.32, 3.4), m.chrome, x, 0, 1.0)
    for (let i = 0; i < 5; i++) p(raw, tor(0.5, 0.07, 6, 20), glow, 0, 0, 0.2 + i * 0.55)
    p(raw, box(0.2, 0.2, 3.0), glow, 0, 0, 1.0)
    p(raw, box(1.6, 0.18, 0.4), m.dark, 0, 0.55, -0.6)
    ring = new Group()
    p(ring, tor(0.9, 0.06, 6, 40), glow, 0, 0, 0, Math.PI / 2)
    ring.position.set(0, 1.4, -0.4)
    pivot.add(ring)
    addMuzzle(0, 0, 2.8)
  } else {
    // Plasma Halo: a glowing core inside an orbiting ring, on a dish.
    p(raw, cyl(1.1, 0.5, 0.5, 24), m.hull, 0, -0.6, 0)
    p(raw, cyl(1.15, 1.15, 0.08, 24), glow, 0, -0.34, 0)
    p(raw, sph(0.75, 24, 16), glow, 0, 0.5, 0)
    p(raw, new IcosahedronGeometry(0.95, 0), m.glass, 0, 0.5, 0)
    ring = new Group()
    const rr = new Group()
    p(rr, tor(1.35, 0.09, 8, 48), glow, 0, 0, 0, Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      p(rr, new OctahedronGeometry(0.18, 0), m.chrome, Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35)
    }
    ring.add(bake(rr, true))
    ring.position.y = 0.5
    pivot.add(ring)
    addMuzzle(0, -0.2, 0)
  }

  const head = bake(raw, true)
  pivot.add(head)
  return { pivot, head, muzzles, spin, ring, bobber }
}

// --- Final Form statue: a big lime mech (reference: "YOUR FINAL FORM") --------------
export function buildMechStatue() {
  const m = mats()
  const cyan = neonOf('#22e6ff')
  const g = new Group()
  // Plinth
  p(g, cyl(4.2, 4.6, 0.8, 32), m.trim, 0, 0.4, 0)
  p(g, tor(4.3, 0.08, 6, 64), cyan, 0, 0.82, 0, Math.PI / 2)
  p(g, cyl(3.4, 3.6, 0.5, 32), m.hull, 0, 1.05, 0)
  const y0 = 1.3
  // Legs
  for (const s of [-1, 1]) {
    p(g, box(1.3, 0.6, 2.1), m.limeDark, s * 1.1, y0 + 0.3, 0.2)
    p(g, box(1.1, 2.2, 1.2), m.lime, s * 1.1, y0 + 1.6, 0)
    p(g, box(1.3, 0.9, 1.4), m.dark, s * 1.1, y0 + 2.9, 0.05)
    p(g, box(1.0, 2.0, 1.1), m.lime, s * 1.15, y0 + 4.2, 0)
    p(g, box(0.1, 1.2, 0.1), cyan, s * 1.7, y0 + 1.6, 0.4)
  }
  // Pelvis + torso
  p(g, box(3.0, 1.0, 1.6), m.dark, 0, y0 + 5.4, 0)
  p(g, box(3.6, 2.6, 2.2), m.lime, 0, y0 + 7.1, 0)
  p(g, box(2.4, 1.6, 0.4), m.limeDark, 0, y0 + 7.3, 1.2)
  p(g, sph(0.45), cyan, 0, y0 + 7.3, 1.35)
  p(g, box(1.6, 0.12, 0.1), cyan, 0, y0 + 6.3, 1.12)
  p(g, box(2.4, 2.4, 1.2), m.dark, 0, y0 + 7.2, -1.5)
  for (const s of [-0.6, 0.6]) p(g, cyl(0.35, 0.45, 1.6, 12), m.gunmetal, s, y0 + 8.6, -1.6)
  // Shoulders + arms
  for (const s of [-1, 1]) {
    p(g, box(1.9, 1.5, 2.1), m.lime, s * 2.6, y0 + 8.2, 0)
    p(g, box(0.1, 0.9, 1.5), cyan, s * 3.56, y0 + 8.2, 0)
    p(g, box(1.1, 1.9, 1.1), m.dark, s * 2.8, y0 + 6.6, 0)
  }
  // Right arm: huge fist.
  p(g, box(1.6, 1.8, 1.6), m.lime, -2.9, y0 + 4.9, 0.3)
  for (let i = 0; i < 4; i++) p(g, box(0.32, 0.4, 0.5), m.limeDark, -2.9 - 0.6 + i * 0.4, y0 + 4.0, 0.95)
  // Left arm: cannon.
  p(g, cyl(0.7, 0.8, 2.4, 16), m.dark, 2.9, y0 + 5.0, 0.6, Math.PI / 2.4)
  p(g, cyl(0.5, 0.5, 0.1, 16), cyan, 2.9, y0 + 4.5, 1.7, Math.PI / 2.4)
  // Head
  p(g, box(1.5, 1.1, 1.4), m.lime, 0, y0 + 8.9, 0.2)
  p(g, box(1.3, 0.28, 0.1), cyan, 0, y0 + 9.0, 0.92)
  p(g, box(0.15, 0.8, 0.15), m.gunmetal, 0.55, y0 + 9.8, -0.1)
  p(g, sph(0.12), neonOf('#ff2bd6'), 0.55, y0 + 10.25, -0.1)
  return bake(g, true)
}

// --- Drop pod ------------------------------------------------------------------------
// Returns { group (static, baked), core (bobbing glow), color }.
export function buildPod(color) {
  const m = mats()
  const glow = neonOf(color)
  const g = new Group()
  p(g, cyl(1.25, 1.45, 0.5, 24), m.trim, 0, 0.25, 0)
  p(g, tor(1.3, 0.06, 6, 40), glow, 0, 0.52, 0, Math.PI / 2)
  p(g, cyl(1.0, 1.15, 0.4, 24), m.hull, 0, 0.7, 0)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5
    p(g, box(0.18, 2.6, 0.3), m.gunmetal, Math.sin(a) * 1.0, 2.0, Math.cos(a) * 1.0, 0, a, 0)
  }
  p(g, cyl(0.6, 1.0, 0.5, 24), m.hull, 0, 3.45, 0)
  p(g, cyl(0.22, 0.22, 0.4, 12), glow, 0, 3.85, 0)
  const baked = bake(g, true)
  const core = new Group()
  const shell = new Group()
  p(shell, new CapsuleGeometry(0.72, 0.9, 6, 20), m.glass, 0, 0, 0)
  p(shell, sph(0.42), glow, 0, 0, 0)
  p(shell, tor(0.78, 0.04, 6, 32), glow, 0, 0, 0, Math.PI / 2)
  core.add(bake(shell, false))
  core.position.y = 2.05
  return { group: baked, core }
}

// --- Lamp post with a neon head ---------------------------------------------------------
export function buildLamp(color) {
  const m = mats()
  const g = new Group()
  p(g, cyl(0.28, 0.36, 0.35, 10), m.dark, 0, 0.17, 0)
  p(g, cyl(0.1, 0.13, 5.4, 10), m.gunmetal, 0, 2.9, 0)
  p(g, box(1.8, 0.14, 0.18), m.gunmetal, 0.8, 5.55, 0)
  p(g, box(0.9, 0.22, 0.5), m.dark, 1.5, 5.45, 0)
  p(g, box(0.8, 0.06, 0.42), neonOf(color), 1.5, 5.32, 0)
  p(g, box(0.05, 3.0, 0.05), neonOf(color, 2.4), 0, 2.4, 0.13)
  return g
}

// --- Pets: small drones in four shapes ------------------------------------------------
export function buildPet(def) {
  const body = new MeshStandardMaterial({ color: def.body, roughness: 0.35, metalness: 0.7 })
  const glow = neonOf(def.glow)
  const g = new Group()
  const s = 0.5
  if (def.shape === 'orb') {
    p(g, sph(s * 0.55), body, 0, 0, 0)
    p(g, tor(s * 0.62, 0.03, 6, 28), glow, 0, 0, 0, Math.PI / 2)
    p(g, sph(s * 0.16), glow, 0, 0.05, s * 0.48)
  } else if (def.shape === 'cube') {
    p(g, box(s * 0.9, s * 0.8, s * 0.9), body, 0, 0, 0)
    p(g, box(s * 0.7, s * 0.14, 0.04), glow, 0, 0.06, s * 0.46)
    p(g, box(s * 1.1, 0.04, 0.08), glow, 0, -s * 0.42, 0)
    p(g, cyl(0.02, 0.02, 0.3, 6), body, 0, s * 0.55, 0)
    p(g, sph(0.05), glow, 0, s * 0.72, 0)
  } else if (def.shape === 'cat') {
    p(g, box(s * 0.85, s * 0.7, s * 0.75), body, 0, 0, 0)
    for (const x of [-1, 1]) {
      p(g, new ConeGeometry(s * 0.16, s * 0.35, 4), body, x * s * 0.26, s * 0.5, 0, 0, Math.PI / 4)
      p(g, box(s * 0.16, s * 0.1, 0.04), glow, x * s * 0.2, s * 0.06, s * 0.39)
    }
    p(g, box(s * 0.08, s * 0.08, s * 0.5), glow, 0, -s * 0.05, -s * 0.55, 0.6)
  } else {
    p(g, cyl(s * 0.75, s * 0.75, s * 0.2, 24), body, 0, 0, 0)
    p(g, sph(s * 0.32, 16, 10), glow, 0, s * 0.12, 0)
    p(g, tor(s * 0.76, 0.03, 6, 32), glow, 0, -0.02, 0, Math.PI / 2)
  }
  return bake(g, false)
}
