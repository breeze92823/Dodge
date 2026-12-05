// Street Thugs: the lane's gunners. Each one is the game's procedural rig
// re-dressed (red hoodie, white mask with a red visor, black cargo pants, a
// rifle in both hands), driven by its own animator (walk/idle + an aiming
// overlay), with a "Street Thug  49/49" plate and a red laser sight.
// AI: keep a preferred distance from the player, strafe, aim (the sight
// brightens and ticks), then fire a volley of red bolts. A K.O. launches the
// body tumbling backwards; it lies on the floor a moment, then dissolves.
// Rooftop Snipers (kind 'sniper', SNIPER in config) share the rig in a darker
// coat with a long-barrelled rifle and a scope: long range, long aim, one fast
// bolt. A `perch`ed gunner stands still (the storm gate's line) and uses its
// own `ctx` (the storm's) until `unperch`.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { BOSS_THUG, BRUTE, SNIPER, THUG } from '../config.js'
import { buildDefaultCharacter } from '../avatar/character.js'
import { makeAnimator } from '../avatar/animator.js'
import { fontReady } from '../propkit.js'
import { player } from '../player.js'
import { aimPoint, fireBolt } from './combat.js'
import { burst, puff, ring } from './fx.js'
import { sfx } from './audio.js'
import { roundRect } from './paint.js'

const deg = (d) => (d * Math.PI) / 180
// Rifle held at the shoulder, both hands on it.
const AIM = { ArmR1: { x: deg(-88), z: deg(4) }, ArmR2: { x: 0 }, ArmL1: { x: deg(-80), z: deg(-32) }, ArmL2: { x: deg(-10) }, Spine1: { y: deg(-10) } }
const LOW = { ArmR1: { x: deg(-38), z: deg(6) }, ArmR2: { x: deg(-30) }, ArmL1: { x: deg(-50), z: deg(-30) }, ArmL2: { x: deg(-40) } }
const HURT = { Spine1: { x: deg(-18) }, Neck1: { x: deg(-20) }, ArmR1: { x: deg(30), z: deg(20) }, ArmL1: { x: deg(30), z: deg(-20) } }

// --- Shared look ---------------------------------------------------------------------
let LOOK = null
function look() {
  if (LOOK) return LOOK
  LOOK = {
    hoodie: new MeshStandardMaterial({ color: '#e0263f', roughness: 0.75, metalness: 0.05 }),
    coat: new MeshStandardMaterial({ color: '#b0122e', roughness: 0.7, metalness: 0.08 }),
    armor: new MeshStandardMaterial({ color: '#3a3550', roughness: 0.4, metalness: 0.7 }),
    gold: new MeshStandardMaterial({ color: '#ffcc2a', roughness: 0.25, metalness: 0.95, emissive: '#5a3a00', emissiveIntensity: 0.5 }),
    scope: new MeshBasicMaterial({ color: new Color('#22e6ff').multiplyScalar(2) }),
    pants: new MeshStandardMaterial({ color: '#16131f', roughness: 0.85 }),
    mask: new MeshStandardMaterial({ color: '#f2f0f5', roughness: 0.45, metalness: 0.1 }),
    visor: new MeshBasicMaterial({ color: new Color('#ff2b3a').multiplyScalar(2.2) }),
    gun: new MeshStandardMaterial({ color: '#23222c', roughness: 0.35, metalness: 0.85 }),
    gunTrim: new MeshStandardMaterial({ color: '#5a5a6a', roughness: 0.3, metalness: 0.9 }),
    stripe: new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }),
    laser: new MeshBasicMaterial({ color: new Color('#ff1e3c').multiplyScalar(2), transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }),
    box: new BoxGeometry(1, 1, 1),
    laserGeo: (() => {
      const g = new CylinderGeometry(1, 1, 1, 6, 1, true)
      g.rotateX(Math.PI / 2)
      g.translate(0, 0, 0.5)
      return g
    })(),
  }
  return LOOK
}

function piece(parent, mat, w, h, d, x, y, z) {
  const m = new Mesh(look().box, mat)
  m.scale.set(w, h, d)
  m.position.set(x, y, z)
  m.castShadow = true
  parent.add(m)
  return m
}

// Rig units (the character root is scaled to metres afterwards).
function dressThug(root, hoodie, sniper, heavy) {
  const L = look()
  const n = root.nodes
  // Swap the default materials: torso + arms hoodie, legs pants, head mask; hide the hair.
  const legs = new Set([n.LegL1, n.LegR1])
  root.traverse((o) => {
    if (!o.isMesh) return
    const parent = o.parent
    if (parent === n.Neck1) {
      if (o.geometry.type === 'CylinderGeometry') o.material = L.mask
      else o.visible = false
    } else if (legs.has(parent)) o.material = L.pants
    else o.material = hoodie
  })
  // Hood, visor band, chest stripe, belt, boots.
  piece(n.Neck1, hoodie, 1.9, 0.5, 1.9, 0, 1.75, -0.1)
  piece(n.Neck1, hoodie, 1.95, 1.4, 0.5, 0, 0.95, -0.82)
  piece(n.Neck1, L.visor, 1.62, 0.32, 0.2, 0, 1.0, 0.74)
  piece(n.Spine1, L.stripe, 1.38, 0.2, 0.7, 0, 1.6, 0.02)
  piece(n.Spine1, L.pants, 1.42, 0.3, 0.74, 0, 0.12, 0)
  for (const leg of [n.LegL1, n.LegR1]) piece(leg, L.pants, 0.74, 0.5, 0.9, 0, -2.2, 0.12)
  // Rifle in the right hand, barrel along the arm's -Y (forward when aiming).
  const gun = new Group()
  gun.position.set(0, -2.3, 0.05)
  n.ArmR1.add(gun)
  piece(gun, L.gun, 0.5, 2.4, 0.7, 0, -0.6, 0.15)
  piece(gun, L.gunTrim, 0.32, 1.4, 0.32, 0, -2.4, 0.15)
  piece(gun, L.gun, 0.42, 0.7, 0.9, 0, 0.6, 0.2)
  piece(gun, L.gun, 0.36, 0.3, 0.9, 0, -0.2, -0.5)
  piece(gun, L.visor, 0.12, 0.6, 0.12, 0.26, -0.6, 0.1)
  let tip = -3.2
  if (heavy) {
    // Shoulder plates, a chest rig and a drum-fed gatling.
    const plate = heavy === 'boss' ? L.gold : L.armor
    for (const s of [-1, 1]) piece(n.Spine1, plate, 0.9, 0.5, 1.1, s * 1.05, 1.95, 0)
    piece(n.Spine1, plate, 1.5, 1.1, 0.3, 0, 1.2, 0.42)
    piece(gun, L.gunTrim, 0.7, 0.7, 0.7, 0, -1.6, -0.45)
    for (const s of [-1, 1]) piece(gun, L.gunTrim, 0.16, 1.8, 0.16, s * 0.14, -2.6, 0.15)
    if (heavy === 'boss') piece(n.Neck1, L.gold, 1.2, 0.5, 1.2, 0, 2.2, 0) // crown block
    tip = -3.5
  }
  if (sniper) {
    // Long barrel, scope with a glowing lens, a beanie instead of the hood peak.
    piece(gun, L.gunTrim, 0.22, 2.4, 0.22, 0, -4.2, 0.15)
    piece(gun, L.gun, 0.34, 0.5, 0.34, 0, -5.3, 0.15)
    piece(gun, L.gun, 0.34, 1.3, 0.34, 0, -0.9, 0.65)
    piece(gun, L.scope, 0.26, 0.08, 0.26, 0, -1.58, 0.65)
    piece(n.Neck1, L.pants, 1.98, 0.42, 1.98, 0, 1.95, -0.05)
    tip = -5.6
  }
  const muzzle = new Object3D()
  muzzle.position.set(0, tip, 0.15)
  gun.add(muzzle)
  return muzzle
}

// --- Name + HP plate --------------------------------------------------------------------
function makePlate(name) {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 120
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false }))
  sprite.scale.set(2.4, 0.9, 1)
  sprite.renderOrder = 5
  const draw = (hp, max) => {
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.font = `700 ${name.length > 12 ? 38 : 44}px Fredoka, "Arial Black", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 8
    ctx.strokeStyle = '#140a24'
    ctx.strokeText(name, 160, 30)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(name, 160, 30)
    // Bar.
    ctx.fillStyle = '#140a24'
    roundRect(ctx, 34, 62, 252, 46, 12)
    ctx.fill()
    ctx.fillStyle = '#5a0f1c'
    roundRect(ctx, 40, 68, 240, 34, 9)
    ctx.fill()
    const k = Math.max(0, hp / max)
    if (k > 0) {
      const g = ctx.createLinearGradient(0, 68, 0, 102)
      g.addColorStop(0, '#ff5a6e')
      g.addColorStop(1, '#e0102e')
      ctx.fillStyle = g
      roundRect(ctx, 40, 68, Math.max(18, 240 * k), 34, 9)
      ctx.fill()
    }
    ctx.font = '700 30px Fredoka, "Arial Black", sans-serif'
    ctx.lineWidth = 6
    const t = `${Math.ceil(hp)} / ${max}`
    ctx.strokeText(t, 160, 86)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(t, 160, 86)
    tex.needsUpdate = true
  }
  return { sprite, draw }
}

// --- Thug ---------------------------------------------------------------------------------
const tmp = new Vector3()
const aim = new Vector3()
const muzzlePos = new Vector3()
const sep = new Vector3()

export function createThugs(scene, ctx) {
  const list = []

  function spawn({ x, z, y, zone = 1, rec = 10, fire = 1, burst: volley = 1, bounds, kind = 'thug' }) {
    const sniper = kind === 'sniper'
    const heavy = kind === 'brute' || kind === 'boss' ? kind : null
    const K = { ...THUG, ...(sniper ? SNIPER : kind === 'brute' ? BRUTE : kind === 'boss' ? BOSS_THUG : {}) }
    const hoodie = (sniper ? look().coat : heavy === 'boss' ? look().gold : heavy ? look().armor : look().hoodie).clone() // own copy: flashes white when hit
    const root = buildDefaultCharacter()
    const muzzle = dressThug(root, hoodie, sniper, heavy)
    const size = K.scale ?? 1
    const holder = new Group()
    holder.add(root)
    holder.scale.setScalar(size)
    holder.position.set(x, y, z)
    holder.rotation.y = Math.PI * 0 // faces +Z (toward the gate / the player)
    scene.add(holder)
    const plate = makePlate(K.name)
    const maxHp = Math.round(THUG.hp * (1 + rec * THUG.hpPerRec) * THUG.hpGrowth ** (zone - 1) * (K.hpMult ?? 1))
    plate.draw(maxHp, maxHp)
    fontReady.then(() => plate.draw(t.hp, t.maxHp))
    if (heavy) plate.sprite.scale.multiplyScalar(1.25)
    plate.sprite.position.set(x, y + 2.75 * size, z)
    scene.add(plate.sprite)
    const laser = new Mesh(look().laserGeo, look().laser.clone())
    laser.visible = false
    laser.frustumCulled = false
    scene.add(laser)
    const t = {
      holder,
      root,
      hoodie,
      muzzle,
      plate,
      laser,
      animator: makeAnimator(root),
      home: new Vector3(x, y, z),
      floor: y,
      bounds, // { x0, x1, z0, z1 }
      hp: maxHp,
      maxHp,
      zone,
      K,
      size,
      fireMult: fire, // x the fire interval (zones get faster)
      kind,
      volley: K.volley ?? volley,
      perch: false, // stands still and fires with `ctx` (its zone's storm)
      ctx: null, // own attack ctx while perched
      state: 'idle', // idle | engage | ko | gone
      fireT: 1 + Math.random() * 1.2,
      aimT: 0,
      strafe: Math.random() < 0.5 ? -1 : 1,
      strafeT: 1 + Math.random() * 2,
      flash: 0,
      hurt: 0,
      speed: 0,
      vel: new Vector3(),
      spin: new Vector3(),
      koT: 0,
      wait: 0,
    }
    list.push(t)
    return t
  }

  function remove(t) {
    scene.remove(t.holder, t.plate.sprite, t.laser)
    t.plate.sprite.material.map.dispose()
    t.plate.sprite.material.dispose()
    t.laser.material.dispose()
    t.hoodie.dispose()
    t.state = 'gone'
  }

  function clear() {
    for (const t of list) if (t.state !== 'gone') remove(t)
    list.length = 0
  }

  function fire(t) {
    t.muzzle.getWorldPosition(muzzlePos)
    for (let i = 0; i < t.volley; i++) {
      setTimeout(() => {
        if (t.state !== 'engage') return
        t.muzzle.getWorldPosition(muzzlePos)
        aimPoint(aim, 0.12)
        aim.x += (Math.random() - 0.5) * 0.5
        const far = muzzlePos.distanceTo(aim)
        const rocket = t.kind === 'boss' && i === 0
        fireBolt({ from: muzzlePos, to: aim, speed: rocket ? 12 : t.K.boltSpeed, kind: rocket ? 'rocket' : 'bolt', target: rocket ? () => aimPoint(aim) : null, color: rocket ? '#ff8a1f' : '#ff2b3a', ctx: t.ctx || ctx, life: Math.max(2.6, far / t.K.boltSpeed + 0.8), scale: t.kind === 'sniper' ? 1.4 : 1.1 })
        sfx.shoot('bolt', muzzlePos.distanceTo(player.position))
        burst(muzzlePos, '#ffb070', 6, { speed: 4, up: 0.5, life: 0.18, size: 0.5, gravity: 0 })
        t.hurt = Math.max(t.hurt, 0.06) // a little recoil
      }, i * (t.volley > 3 ? 90 : 170))
    }
  }

  // Damage from a punch. Returns true if the thug was in reach.
  function strike(center, radius, dmg, onKo, onHitThug) {
    let any = false
    for (const t of list) {
      if (t.state !== 'engage' && t.state !== 'idle') continue
      const p = t.holder.position
      const horiz = Math.hypot(center.x - p.x, center.z - p.z)
      if (horiz > radius + 0.75 * t.size || Math.abs(center.y - (p.y + t.size)) > radius + 1.2 * t.size) continue
      any = true
      t.hp = Math.max(0, t.hp - dmg)
      t.flash = 0.12
      t.hurt = 0.22
      t.state = 'engage'
      t.perch = false
      t.ctx = null
      // Knock back a little (heavies barely budge).
      tmp.set(p.x - player.position.x, 0, p.z - player.position.z).normalize()
      t.vel.addScaledVector(tmp, 5 / (t.size * t.size))
      sfx.thugHit()
      burst({ x: p.x, y: p.y + 1.3, z: p.z }, '#ffe23a', 12, { speed: 7, up: 2, life: 0.35, size: 0.5 })
      burst({ x: p.x, y: p.y + 1.3, z: p.z }, '#ffffff', 5, { speed: 3, up: 1, life: 0.2, size: 0.8 })
      onHitThug?.(t, dmg)
      if (t.hp <= 0) knockOut(t, tmp, onKo)
      else t.plate.draw(t.hp, t.maxHp)
    }
    return any
  }

  function knockOut(t, dir, onKo) {
    t.state = 'ko'
    t.koT = 0
    t.laser.visible = false
    t.plate.draw(0, t.maxHp)
    t.vel.set((dir.x * 11) / t.size, 7.5, (dir.z * 11) / t.size)
    t.spin.set(-6 - Math.random() * 4, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4)
    t.animator?.setOverlay(HURT, 1)
    const p = t.holder.position
    sfx.knock()
    ring({ x: p.x, y: p.y + 0.05, z: p.z }, '#ffe23a', 4.5, 0.45)
    burst({ x: p.x, y: p.y + 1.2, z: p.z }, '#ffe23a', 30, { speed: 11, up: 4, life: 0.6, size: 0.7 })
    burst({ x: p.x, y: p.y + 1.2, z: p.z }, '#ff2b3a', 16, { speed: 8, up: 3, life: 0.5, size: 0.5 })
    onKo?.(t)
  }

  return {
    list,
    spawn,
    clear,
    strike,
    // The closest standing thug within `range` m (horizontal) of `pos`, or null.
    nearest(pos, range) {
      let best = null
      let bestD = range
      for (const t of list) {
        if (t.state !== 'engage' && t.state !== 'idle') continue
        const p = t.holder.position
        const d = Math.hypot(p.x - pos.x, p.z - pos.z)
        if (d < bestD && Math.abs(p.y - pos.y) < 2) {
          bestD = d
          best = p
        }
      }
      return best
    },
    alive: () => list.filter((t) => t.state === 'idle' || t.state === 'engage').length,
    wake(filter, perchCtx = null) {
      for (const t of list) if (t.state === 'idle' && filter(t)) {
        t.state = 'engage'
        t.fireT = 0.8 + Math.random() * 1.4
        if (perchCtx) {
          t.perch = true
          t.ctx = perchCtx
        }
      }
    },
    // Perched gunners step down and fight normally.
    unperch(filter) {
      for (const t of list) if (t.perch && filter(t)) {
        t.perch = false
        t.ctx = null
      }
    },
    update(dt, active) {
      const pp = player.position
      for (const t of list) {
        if (t.state === 'gone') continue
        const h = t.holder
        const p = h.position
        t.flash = Math.max(0, t.flash - dt)
        t.hoodie.emissive.set(t.flash > 0 ? '#ffffff' : '#000000')
        t.hoodie.emissiveIntensity = t.flash > 0 ? 1.5 : 0

        if (t.state === 'ko') {
          // Tumble backwards, bounce once, lie flat, then dissolve.
          t.koT += dt
          t.vel.y -= 26 * dt
          p.addScaledVector(t.vel, dt)
          if (p.y <= t.floor) {
            p.y = t.floor
            if (t.vel.y < -4) {
              t.vel.y *= -0.3
              t.vel.x *= 0.5
              t.vel.z *= 0.5
              puff({ x: p.x, y: p.y + 0.2, z: p.z }, '#8a7aa8', 1.6, 0.5, 0.6)
            } else {
              t.vel.set(t.vel.x * Math.exp(-6 * dt), 0, t.vel.z * Math.exp(-6 * dt))
            }
          }
          if (p.y > t.floor + 0.05) {
            h.rotation.x += t.spin.x * dt
            h.rotation.z += t.spin.z * dt
          } else {
            // Settle on the back.
            h.rotation.x += (-Math.PI / 2 - h.rotation.x) * Math.min(1, dt * 10)
            h.rotation.z += (0 - h.rotation.z) * Math.min(1, dt * 10)
            h.position.y = t.floor + 0.35 * t.size
          }
          t.plate.sprite.position.set(p.x, p.y + 2.2 * t.size, p.z)
          t.plate.sprite.material.opacity = Math.max(0, 1 - t.koT * 2)
          if (t.koT > 2.2) {
            burst({ x: p.x, y: p.y + 0.4, z: p.z }, '#ff2b3a', 18, { speed: 3, up: 2.5, life: 0.7, size: 0.6, gravity: 2 })
            burst({ x: p.x, y: p.y + 0.4, z: p.z }, '#ffffff', 10, { speed: 2, up: 2, life: 0.6, size: 0.4, gravity: 2 })
            remove(t)
          }
          t.animator?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
          continue
        }

        const dx = pp.x - p.x
        const dz = pp.z - p.z
        const dist = Math.hypot(dx, dz)
        let want = 0
        if (t.state === 'engage' && active) {
          // Keep the preferred range, strafe sideways, separate from the others.
          const K = t.K
          const [rMin, rMax] = K.range
          let mx = 0
          let mz = 0
          if (dist > rMax) {
            mx = dx / dist
            mz = dz / dist
          } else if (dist < rMin) {
            mx = -dx / dist
            mz = -dz / dist
          }
          t.strafeT -= dt
          if (t.strafeT <= 0) {
            t.strafeT = 1.2 + Math.random() * 2
            t.strafe = Math.random() < 0.5 ? -1 : 1
          }
          const aiming = t.aimT > 0
          if (!aiming) {
            mx += (-dz / (dist || 1)) * t.strafe * 0.6
            mz += (dx / (dist || 1)) * t.strafe * 0.6
          }
          if (t.perch) mx = mz = 0
          sep.set(0, 0, 0)
          for (const o of list) {
            if (o === t || o.state === 'gone' || o.state === 'ko') continue
            const ox = p.x - o.holder.position.x
            const oz = p.z - o.holder.position.z
            const d = Math.hypot(ox, oz)
            if (d < 2.6 && d > 0.001) sep.x += (ox / d) * (2.6 - d), sep.z += (oz / d) * (2.6 - d)
          }
          mx += sep.x
          mz += sep.z
          const len = Math.hypot(mx, mz)
          if (len > 0.05 && !t.perch) {
            const sp = K.speed * (aiming ? 0.25 : 1)
            t.vel.x += ((mx / len) * sp - t.vel.x) * Math.min(1, dt * 5)
            t.vel.z += ((mz / len) * sp - t.vel.z) * Math.min(1, dt * 5)
          } else {
            t.vel.x *= Math.exp(-8 * dt)
            t.vel.z *= Math.exp(-8 * dt)
          }
          want = 1
          // Aim, then shoot.
          t.fireT -= dt
          if (t.fireT <= 0 && t.aimT <= 0 && dist < K.reach && t.hurt <= 0) {
            t.aimT = K.aim
            sfx.aim(dist)
          }
          if (t.aimT > 0) {
            t.aimT -= dt
            if (t.aimT <= 0) {
              const [a, b] = K.fireEvery
              t.fireT = (a + Math.random() * (b - a)) * t.fireMult
              fire(t)
            }
          }
        } else {
          t.vel.x *= Math.exp(-8 * dt)
          t.vel.z *= Math.exp(-8 * dt)
          t.aimT = 0
        }
        p.x += t.vel.x * dt
        p.z += t.vel.z * dt
        const b = t.bounds
        p.x = Math.min(b.x1, Math.max(b.x0, p.x))
        p.z = Math.min(b.z1, Math.max(b.z0, p.z))
        // Face the player while engaged, else the gate.
        const yaw = want ? Math.atan2(dx, dz) : 0
        h.rotation.y += Math.atan2(Math.sin(yaw - h.rotation.y), Math.cos(yaw - h.rotation.y)) * Math.min(1, dt * 8)
        t.hurt = Math.max(0, t.hurt - dt)
        t.speed = Math.hypot(t.vel.x, t.vel.z)
        t.animator?.setOverlay(t.hurt > 0.08 ? HURT : t.state === 'engage' ? (t.aimT > 0 || t.fireT < 0.4 ? AIM : LOW) : LOW, t.hurt > 0.08 ? 0.8 : 1)
        t.animator?.update(dt, { grounded: true, speed: t.speed, verticalVelocity: 0, turn: 0 })
        t.plate.sprite.position.set(p.x, p.y + 2.75 * t.size, p.z)

        // Laser sight: dim while engaged, bright + thick while aiming.
        if (t.state === 'engage' && active && dist < t.K.reach + 4) {
          t.muzzle.getWorldPosition(muzzlePos)
          aimPoint(aim)
          tmp.subVectors(aim, muzzlePos)
          const len = tmp.length()
          t.laser.visible = true
          t.laser.position.copy(muzzlePos)
          t.laser.lookAt(aim)
          const hot = t.aimT > 0
          const w = hot ? 0.035 + (1 - t.aimT / t.K.aim) * 0.03 : 0.018
          t.laser.scale.set(w, w, len)
          t.laser.material.opacity = hot ? 0.75 + Math.sin(t.aimT * 60) * 0.2 : 0.3
        } else t.laser.visible = false
      }
    },
  }
}
