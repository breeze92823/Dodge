// Everything that can hit the player: bolts and rockets (two InstancedMeshes,
// one draw call each for any number), telegraphed rail beams and expanding
// plasma halo rings. Each attack carries a `ctx` with handlers so the system
// that fired it (a training pad, The Run) decides what a dodge
// or a hit means:
//   ctx.onDodge(attack, how)  how: 'miss' | 'iframe' | 'parry' | 'jump'
//   ctx.onHit(attack)         returns false to cancel the hit (AUTO dodge, evade roll)
// A bolt counts as dodged when it dies (expired, hit the floor, flew past)
// after coming within `NEAR` metres of its target without touching it.
import {
  AdditiveBlending,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three'
import { neon } from '../propkit.js'
import { impulse, motion, player } from '../player.js'
import { burst, flash, popup, puff, ring as fxRing, shake } from './fx.js'
import { sfx } from './audio.js'

const NEAR = 5.5
const MAXB = 180

// Written by abilities.js: how the player can currently avoid harm.
export const defense = {
  iframes: 0, // s of dash invulnerability left
  sliding: false, // low hitbox
  decoy: null, // Vector3 the turrets aim at instead (Holo Decoy)
}

const bolts = []
let coreMesh = null
let glowMesh = null
const dummy = new Object3D()
const tmpColor = new Color()
const WHITE = new Color(1, 1, 1)
const Z = new Vector3(0, 0, 1)
const q = new Quaternion()
const v1 = new Vector3()
const v2 = new Vector3()
const center = new Vector3()

// The player's hit sphere centre this frame.
function playerCenter(out) {
  const p = player.position
  return out.set(p.x, p.y + (defense.sliding ? 0.4 : 0.95), p.z)
}
const playerRadius = () => (defense.sliding ? 0.42 : 0.6)

export function initCombat(scene) {
  const coreGeo = new CapsuleGeometry(0.11, 0.8, 4, 8)
  coreGeo.rotateX(Math.PI / 2)
  coreMesh = new InstancedMesh(coreGeo, neon('#ffffff', 4), MAXB)
  const glowGeo = new CapsuleGeometry(0.28, 1.2, 4, 10)
  glowGeo.rotateX(Math.PI / 2)
  glowMesh = new InstancedMesh(glowGeo, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false }), MAXB)
  for (const m of [coreMesh, glowMesh]) {
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.count = 0
    m.frustumCulled = false
    m.setColorAt(0, tmpColor.set('#fff'))
    scene.add(m)
  }
  for (let i = 0; i < MAXB; i++) bolts.push({ active: false, pos: new Vector3(), prev: new Vector3(), vel: new Vector3(), color: new Color(), life: 0, minDist: 1e9, ctx: null, kind: 'bolt', scale: 1, homing: 0, target: null, splash: 0 })
  initBeams(scene)
  initHalos(scene)
}

// opts: from (Vector3), to (Vector3 aim point) | dir, speed, color, ctx, kind ('bolt'|'rocket'), target (fn -> Vector3) for homing, life
export function fireBolt(opts) {
  const b = bolts.find((x) => !x.active)
  if (!b) return null
  b.active = true
  b.kind = opts.kind ?? 'bolt'
  b.pos.copy(opts.from)
  b.prev.copy(opts.from)
  if (opts.dir) b.vel.copy(opts.dir).normalize()
  else b.vel.subVectors(opts.to, opts.from).normalize()
  b.vel.multiplyScalar(opts.speed)
  b.color.set(opts.color ?? '#ff2b4a')
  b.life = opts.life ?? 4
  b.minDist = 1e9
  b.ctx = opts.ctx
  b.scale = b.kind === 'rocket' ? 2.2 : opts.scale ?? 1
  b.homing = b.kind === 'rocket' ? 1.3 : 0
  b.target = opts.target ?? null
  b.splash = b.kind === 'rocket' ? 2.4 : 0
  b.puffT = 0
  b.iframed = false
  b.dodged = false
  b.grazed = false
  b.lastD = 1e9
  burst(opts.from, b.color, b.kind === 'rocket' ? 10 : 5, { speed: 5, up: 0.5, life: 0.25, size: 0.45, gravity: 0, dir: v1.copy(b.vel).normalize().multiplyScalar(0.8) })
  return b
}

function kill(b, reason) {
  b.active = false
  const ctx = b.ctx
  if (b.splash > 0 && reason !== 'parry') {
    // Rocket: explode; the blast decides hit or dodge.
    burst(b.pos, '#ff8a1f', 26, { speed: 9, up: 3, life: 0.6, size: 0.9 })
    burst(b.pos, '#ffe9a0', 12, { speed: 5, up: 2, life: 0.4, size: 0.6 })
    fxRing(b.pos, '#ff8a1f', b.splash * 1.3, 0.4)
    sfx.explode(b.pos.distanceTo(player.position))
    playerCenter(center)
    const d = center.distanceTo(b.pos)
    if (d < b.splash + 0.3 && !(defense.decoy && ctx?.decoyable)) {
      if (defense.iframes > 0) ctx?.onDodge?.(b, 'iframe')
      else if (ctx?.onHit?.(b) === false) ctx?.onDodge?.(b, 'auto')
    } else if (b.minDist < NEAR + b.splash && !b.iframed && !b.dodged) ctx?.onDodge?.(b, 'miss')
    return
  }
  if (reason === 'ground' || reason === 'expire' || reason === 'past') {
    if (reason === 'ground') burst(b.pos, b.color, 6, { speed: 4, up: 2, life: 0.35, size: 0.35 })
    if (b.minDist < NEAR && !b.iframed && !b.dodged) ctx?.onDodge?.(b, 'miss')
  }
}

const decoyCenter = new Vector3()
function updateBolts(dt) {
  playerCenter(center)
  if (defense.decoy) decoyCenter.copy(defense.decoy).setY(defense.decoy.y + 0.95)
  const pr = playerRadius()
  let n = 0
  for (const b of bolts) {
    if (!b.active) continue
    b.life -= dt
    if (b.homing > 0 && b.target) {
      // Rockets bend toward the target a little.
      v1.subVectors(b.target(), b.pos).normalize()
      const speed = b.vel.length()
      v2.copy(b.vel).normalize().lerp(v1, Math.min(1, b.homing * dt)).normalize()
      b.vel.copy(v2).multiplyScalar(speed)
      b.puffT -= dt
      if (b.puffT <= 0) {
        b.puffT = 0.04
        puff(b.pos, '#5a4a6a', 0.9, 0.7, 0.4)
        puff(b.pos, '#ff8a1f', 0.5, 0.15, 0)
      }
    }
    b.prev.copy(b.pos)
    b.pos.addScaledVector(b.vel, dt)
    // Closest approach of this step's segment to the player's hit sphere.
    const useDecoy = defense.decoy && b.ctx?.decoyable
    const d = segmentPointDistance(b.prev, b.pos, useDecoy ? decoyCenter : center)
    if (d < b.minDist) b.minDist = d
    // Graze: the bolt just went past its closest point near you without a hit.
    if (b.ctx?.onGraze && !b.grazed && !b.dodged && !useDecoy && d > b.lastD && b.lastD < b.ctx.grazeRange) {
      b.grazed = true
      b.ctx.onGraze(b)
    }
    b.lastD = d
    if (useDecoy && d < 0.7) {
      // The hologram soaks it up: counts as a dodge.
      b.active = false
      burst(b.pos, '#22e6ff', 8, { speed: 5, up: 1, life: 0.3, size: 0.4 })
      b.ctx?.onDodge?.(b, 'decoy')
      continue
    }
    if (!useDecoy && !b.dodged && d < pr + 0.12 * b.scale) {
      if (defense.iframes > 0) {
        // Passed straight through a dash: a stylish dodge, the bolt flies on.
        if (!b.iframed) {
          b.iframed = true
          b.ctx?.onDodge?.(b, 'iframe')
        }
      } else if (b.splash > 0) {
        kill(b, 'contact')
        continue
      } else if (b.ctx?.onHit?.(b) === false) {
        // Auto-dodged: the bolt flies on through the afterimage left behind.
        b.dodged = true
        b.ctx?.onDodge?.(b, 'auto')
      } else {
        b.active = false
        continue
      }
    }
    if (b.pos.y < 0.05) {
      kill(b, 'ground')
      continue
    }
    if (b.life <= 0) {
      kill(b, 'expire')
      continue
    }
    // Write the instance.
    q.setFromUnitVectors(Z, v1.copy(b.vel).normalize())
    dummy.position.copy(b.pos)
    dummy.quaternion.copy(q)
    const stretch = Math.min(2.2, 0.6 + b.vel.length() / 20)
    dummy.scale.set(b.scale, b.scale, b.scale * stretch)
    dummy.updateMatrix()
    coreMesh.setMatrixAt(n, dummy.matrix)
    glowMesh.setMatrixAt(n, dummy.matrix)
    tmpColor.copy(b.color).lerp(WHITE, 0.35)
    coreMesh.setColorAt(n, tmpColor)
    glowMesh.setColorAt(n, b.color)
    n++
  }
  coreMesh.count = glowMesh.count = n
  coreMesh.instanceMatrix.needsUpdate = glowMesh.instanceMatrix.needsUpdate = true
  if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true
  if (glowMesh.instanceColor) glowMesh.instanceColor.needsUpdate = true
}

function segmentPointDistance(a, b, p) {
  v1.subVectors(b, a)
  const len2 = v1.lengthSq()
  let t = len2 > 0 ? v2.subVectors(p, a).dot(v1) / len2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  return v2.copy(a).addScaledVector(v1, t).distanceTo(p)
}

// Destroys bolts inside a sphere (punches, shock pulse). Returns how many.
export function parryAt(at, radius, how = 'parry') {
  let n = 0
  for (const b of bolts) {
    if (!b.active || b.pos.distanceTo(at) > radius) continue
    b.active = false
    n++
    burst(b.pos, b.color, 10, { speed: 7, up: 1, life: 0.35, size: 0.45 })
    burst(b.pos, '#ffffff', 4, { speed: 3, up: 0, life: 0.2, size: 0.6 })
    b.ctx?.onDodge?.(b, how)
  }
  return n
}

// Removes every attack fired by `ctx` (or all) without paying anything.
export function clearAttacks(ctx = null) {
  for (const b of bolts) if (b.active && (!ctx || b.ctx === ctx)) b.active = false
  for (const bm of beams) if (bm.active && (!ctx || bm.ctx === ctx)) endBeam(bm)
  for (const h of halos) if (h.active && (!ctx || h.ctx === ctx)) endHalo(h)
}

// --- Rail beams: a flickering aim line, then a short thick beam ----------------------
const beams = []
function initBeams(scene) {
  const geo = new CylinderGeometry(1, 1, 1, 10, 1, true)
  geo.rotateX(Math.PI / 2)
  geo.translate(0, 0, 0.5)
  for (let i = 0; i < 6; i++) {
    const mat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
    const mesh = new Mesh(geo, mat)
    mesh.visible = false
    mesh.frustumCulled = false
    scene.add(mesh)
    beams.push({ mesh, active: false, t: 0, warn: 0.7, from: new Vector3(), dir: new Vector3(), len: 30, color: new Color(), ctx: null, fired: false })
  }
}
// opts: from, to (aim point, locked at telegraph start), warn (s), color, ctx, len
export function fireBeam(opts) {
  const bm = beams.find((x) => !x.active)
  if (!bm) return null
  bm.active = true
  bm.t = 0
  bm.fired = false
  bm.warn = opts.warn ?? 0.7
  bm.from.copy(opts.from)
  bm.dir.subVectors(opts.to, opts.from).normalize()
  bm.len = opts.len ?? 40
  bm.color.set(opts.color ?? '#22e6ff')
  bm.ctx = opts.ctx
  bm.mesh.position.copy(bm.from)
  bm.mesh.quaternion.setFromUnitVectors(Z, bm.dir)
  bm.mesh.visible = true
  sfx.charge(opts.from.distanceTo(player.position))
  return bm
}
function endBeam(bm) {
  bm.active = false
  bm.mesh.visible = false
}
function updateBeams(dt) {
  for (const bm of beams) {
    if (!bm.active) continue
    bm.t += dt
    if (bm.t < bm.warn) {
      const flicker = 0.5 + 0.5 * Math.sin(bm.t * 60)
      bm.mesh.scale.set(0.04 + bm.t * 0.03, 0.04 + bm.t * 0.03, bm.len)
      bm.mesh.material.color.copy(bm.color).multiplyScalar(0.6 + flicker)
      bm.mesh.material.opacity = 0.35 + 0.3 * flicker
      continue
    }
    if (!bm.fired) {
      bm.fired = true
      sfx.shoot('rail', bm.from.distanceTo(player.position))
      shake(0.25)
      burst(bm.from, bm.color, 14, { speed: 8, up: 0, life: 0.3, size: 0.6, gravity: 0 })
      // Hit test against the player's sphere along the beam.
      playerCenter(center)
      v1.copy(bm.from).addScaledVector(bm.dir, bm.len)
      const d = segmentPointDistance(bm.from, v1, center)
      if (d < playerRadius() + 0.55) {
        if (defense.iframes > 0) bm.ctx?.onDodge?.(bm, 'iframe')
        else if (bm.ctx?.onHit?.(bm) === false) bm.ctx?.onDodge?.(bm, 'auto')
      } else if (d < NEAR + 2) bm.ctx?.onDodge?.(bm, 'miss')
      // Sparks where the beam meets the floor/target.
      v2.copy(bm.from).addScaledVector(bm.dir, Math.max(0, v1.subVectors(center, bm.from).dot(bm.dir)))
      burst(v2, bm.color, 16, { speed: 7, up: 2, life: 0.45, size: 0.5 })
    }
    const k = (bm.t - bm.warn) / 0.22
    if (k >= 1) {
      endBeam(bm)
      continue
    }
    const w = 0.55 * (1 - k * k)
    bm.mesh.scale.set(w, w, bm.len)
    bm.mesh.material.color.copy(bm.color).multiplyScalar(3)
    bm.mesh.material.opacity = 1 - k
  }
}

// --- Plasma halos: a ground-level band expanding from a centre; jump over it ----------
const halos = []
function initHalos(scene) {
  const geo = new CylinderGeometry(1, 1, 0.7, 72, 1, true)
  geo.translate(0, 0.35, 0)
  for (let i = 0; i < 8; i++) {
    const mat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
    const mesh = new Mesh(geo, mat)
    mesh.visible = false
    mesh.frustumCulled = false
    scene.add(mesh)
    halos.push({ mesh, active: false, origin: new Vector3(), r: 0, speed: 9, max: 22, color: new Color(), ctx: null, passed: false, height: 0.7 })
  }
}
// opts: from (centre on the floor), speed, max (radius), color, ctx, height
export function fireHalo(opts) {
  const h = halos.find((x) => !x.active)
  if (!h) return null
  h.active = true
  h.origin.copy(opts.from)
  h.origin.y = opts.from.y ?? 0
  h.r = 0.5
  h.speed = opts.speed ?? 9
  h.max = opts.max ?? 22
  h.color.set(opts.color ?? '#ff2bd6')
  h.ctx = opts.ctx
  h.passed = false
  h.height = opts.height ?? 0.7
  h.mesh.position.copy(h.origin)
  h.mesh.scale.set(h.r, h.height / 0.7, h.r)
  h.mesh.material.color.copy(h.color).multiplyScalar(2.2)
  h.mesh.visible = true
  sfx.shoot('halo', opts.from.distanceTo(player.position))
  return h
}
function endHalo(h) {
  h.active = false
  h.mesh.visible = false
}
function updateHalos(dt) {
  const p = player.position
  for (const h of halos) {
    if (!h.active) continue
    const before = h.r
    h.r += h.speed * dt
    h.mesh.scale.set(h.r, h.height / 0.7, h.r)
    h.mesh.material.opacity = 0.9 * (1 - Math.max(0, (h.r - h.max * 0.75) / (h.max * 0.25)))
    const d = Math.hypot(p.x - h.origin.x, p.z - h.origin.z)
    if (!h.passed && before <= d && h.r >= d) {
      h.passed = true
      const feet = p.y - h.origin.y
      if (feet > h.height - 0.05) h.ctx?.onDodge?.(h, 'jump')
      else if (defense.iframes > 0) h.ctx?.onDodge?.(h, 'iframe')
      else if (h.ctx?.onHit?.(h) === false) h.ctx?.onDodge?.(h, 'auto')
    }
    if (h.r >= h.max) endHalo(h)
  }
}

export function updateCombat(dt) {
  if (defense.iframes > 0) defense.iframes = Math.max(0, defense.iframes - dt)
  updateBolts(dt)
  updateBeams(dt)
  updateHalos(dt)
}

// Where turrets should aim: the decoy if one is out and the attack may be fooled, else the player.
export function aimPoint(out, lead = 0) {
  if (defense.decoy) return out.copy(defense.decoy).setY(defense.decoy.y + 0.95)
  const p = player.position
  out.set(p.x + player.velocity.x * lead, p.y + 0.95, p.z + player.velocity.z * lead)
  return out
}

// The shared "you got hit" reaction: knockback away from the attack, a short
// stun, red flash, shake, sparks and a HIT! popup.
const kb = new Vector3()
export function hurtPlayer(attack, { push = 10, stun = 0.35, text = 'HIT!' } = {}, onFx = null) {
  const v = attack.vel ?? attack.dir ?? kb.set(player.position.x - attack.origin.x, 0, player.position.z - attack.origin.z)
  kb.set(v.x, 0, v.z).normalize()
  impulse(kb.x * push, kb.z * push, 0.22, false)
  player.velocity.y = Math.max(player.velocity.y, 4)
  motion.stun = stun
  sfx.hit()
  shake(0.55)
  flash()
  const p = player.renderPosition
  burst({ x: p.x, y: p.y + 1, z: p.z }, '#ff3b5c', 18, { speed: 6, up: 3, life: 0.5, size: 0.5 })
  popup({ x: p.x, y: p.y + 2.4, z: p.z }, text, 'hit', 0.8)
  onFx?.()
}
