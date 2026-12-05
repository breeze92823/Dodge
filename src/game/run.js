// The Run: the game lane north of the hub gate. 20 zones end to end (tables:
// ZONE_SPECS / ZONE_SCALE / laneZones() in config), each Act 1:
//   entry (big floor number) -> green pad -> BULLET STORM corridor (wall turrets
//   fire bolts / rockets / rails / halos across it, the zone's obstacles are in
//   it) -> storm gate (its Rooftop Snipers fire down the corridor until you
//   reach it) -> Arena A (wave 1) -> gate sinks -> Arena B (wave 2) -> gate
//   sinks -> claim pad beside the lane -> the next zone.
// Clearing a zone adds its Wins to the "unclaimed" pile. Stand on the claim pad
// to bank the pile + the chips you carry (ends the run), or push on and risk it:
// knocked out = back to the hub, unclaimed Wins and carried chips lost.
// Health is the "DODGES" pool (RUN.pool*); a cleared zone heals RUN.zoneHeal.
// Obstacles (gaps, wall runs, wall hops, sweepers, spinners, crushers, lasers,
// conveyors, hover lifts, narrow bridges) hurt or drop you; getting past one
// untouched pays Dodge and builds a streak. Falling into the drop costs
// RUN.fallCost of the pool and puts you back on the last safe floor.
// Leaving the lane (walking back into the hub) or finishing resets it.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Sprite,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'
import { CHIPS, CHIP_DROP, NEON_COLORS as C, RARITY, RUN, THUG, STORM_DODGE, laneZones } from '../config.js'
import { bake } from '../bake.js'
import { RAPIER, addFixed } from '../physics.js'
import { external, player, resetPlayer, wallRun, walls } from '../player.js'
import { syncYawToPlayer } from '../camera.js'
import { put } from '../propkit.js'
import { toTexture } from '../textures.js'
import { buildLamp, mats, neonOf } from './models.js'
import { paintArrowStrip, paintChip, paintHazard, paintSign, paintStudFloor } from './paint.js'
import { textSprite } from './hub.js'
import { afterimageTrail } from './afterimage.js'
import { aimPoint, clearAttacks, defense, fireBeam, fireBolt, fireHalo, hurtPlayer } from './combat.js'
import { createThugs } from './thugs.js'
import { burst, flash, popup, puff, ring, shake } from './fx.js'
import { sfx } from './audio.js'
import { autoDodge, nearMiss } from './afterimage.js'
import { payDodge, payWins } from './rewards.js'
import { bankChips, changed, chipCount, dodgeGain, save, winsMult } from './state.js'
import { fmt } from './format.js'

export const ZONES = laneZones()
const ORDER = ['entry', 'pad', 'storm', 'arenaA', 'arenaB', 'claim']
const HOLES = new Set(['gap', 'wallrun', 'wallhop', 'lift', 'bridge'])
const RARE_COLOR = { common: C.green, rare: C.cyan, epic: C.purple, legendary: C.yellow }
// Each zone's look cycles through these (floor studs, edge neon, storm walls).
const THEMES = [
  { a: '#6a5a96', b: '#4e4078', seam: '#231839', edge: C.pink, wall: '#2b2145' },
  { a: '#4f6a9a', b: '#3a4f7e', seam: '#18203a', edge: C.cyan, wall: '#1f2a48' },
  { a: '#7a4f86', b: '#5c3a6a', seam: '#2a1630', edge: C.purple, wall: '#33203f' },
  { a: '#4a7a78', b: '#355c5c', seam: '#132726', edge: C.green, wall: '#1c3534' },
  { a: '#86604a', b: '#6a4636', seam: '#2e1a12', edge: C.orange, wall: '#3a2520' },
]
const DARK_THEME = { a: '#2e2840', b: '#221d33', seam: '#0c0a14', edge: C.red, wall: '#16121f' }
const SIGN_WORDS = [['MEGA MART', C.yellow], ['NEON NOODLES', C.pink], ['BYTE BURGER', C.cyan], ['HOLO', C.purple], ['BAR', C.yellow], ['ARCADE', C.pink], ['SKY MALL', C.cyan], ['DOWNTOWN >', C.pink], ['CAFE', C.green], ['VAULT', C.orange], ['GYM', C.yellow], ['DATA DEN', C.cyan]]

// Read by the HUD.
export const runState = {
  active: false,
  zone: 1,
  act: 1,
  stage: 'idle', // idle | pad | storm | arenaA | arenaB | claim | done | ko
  label: 'DODGES',
  pool: RUN.poolBase,
  max: RUN.poolBase,
  carried: [], // chip ids picked up this run
  unclaimed: 0, // Wins from cleared zones, not banked yet
  cleared: 0, // zones cleared this run
  streak: 0, // obstacles passed untouched in a row
}

const aim = new Vector3()
const muzzle = new Vector3()
const v = new Vector3()
const push = { dir: new Vector3() } // fake "attack" for obstacle knockback

export function createRun(scene, hooks) {
  // hooks: { toast, callout(lines, kind, ms), chip(def, count, isNew), combo(n) }
  const M = mats()
  const stat = new Group()

  // --- Materials ---------------------------------------------------------------------
  const floorMats = new Map()
  function floorMat(theme) {
    if (floorMats.has(theme)) return floorMats.get(theme)
    const studs = paintStudFloor({ a: theme.a, b: theme.b, seam: theme.seam, size: 512, studs: 8 })
    const map = toTexture(studs.color, { srgb: true })
    const normal = toTexture(studs.normal)
    map.wrapS = map.wrapT = normal.wrapS = normal.wrapT = RepeatWrapping
    const m = new MeshStandardMaterial({ map, normalMap: normal, normalScale: new Vector2(0.7, 0.7), roughness: 0.6 })
    floorMats.set(theme, m)
    return m
  }
  const blueStuds = paintStudFloor({ a: '#2f7bff', b: '#2a6ae0', seam: '#103070', size: 256, studs: 4 })
  const blueMap = toTexture(blueStuds.color, { srgb: true })
  const blueNormal = toTexture(blueStuds.normal)
  blueMap.wrapS = blueMap.wrapT = blueNormal.wrapS = blueNormal.wrapT = RepeatWrapping
  const blueWall = new MeshStandardMaterial({ map: blueMap, normalMap: blueNormal, roughness: 0.45, emissive: '#0a2a80', emissiveIntensity: 0.5 })
  const hazTex = new CanvasTexture(paintHazard())
  hazTex.colorSpace = SRGBColorSpace
  hazTex.wrapS = hazTex.wrapT = RepeatWrapping
  const hazardMat = new MeshStandardMaterial({ map: hazTex, roughness: 0.55 })
  const redTex = new CanvasTexture(paintHazard({ base: '#ff1e4a', bar: '#5a0014' }))
  redTex.colorSpace = SRGBColorSpace
  redTex.wrapS = redTex.wrapT = RepeatWrapping
  const sweeperMat = new MeshStandardMaterial({ map: redTex, emissive: '#ff1e4a', emissiveMap: redTex, emissiveIntensity: 1.4, roughness: 0.4 })
  const darkBrick = new MeshStandardMaterial({ color: '#3a2c5e', roughness: 0.7, metalness: 0.1 })
  const rail = new MeshStandardMaterial({ color: '#2a2340', roughness: 0.5, metalness: 0.6 })
  const steel = new MeshStandardMaterial({ color: '#5a5670', roughness: 0.35, metalness: 0.85 })
  const brickMats = new Map()
  const brickOf = (c) => brickMats.get(c) ?? brickMats.set(c, new MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0.15 })).get(c)

  // A floor slab with the stud texture tiled in world metres (4 m per tile).
  function slab(x0, x1, z0, z1, y, mat) {
    const w = x1 - x0
    const d = z0 - z1
    if (d < 0.05) return
    const g = new BoxGeometry(w, 1, d)
    const uv = g.attributes.uv
    const n = g.attributes.normal
    for (let i = 0; i < uv.count; i++) if (n.getY(i) > 0.5) uv.setXY(i, (uv.getX(i) * w) / 4, (uv.getY(i) * d) / 4)
    put(stat, g, mat, (x0 + x1) / 2, y - 0.5, (z0 + z1) / 2)
    addFixed(RAPIER.ColliderDesc.cuboid(w / 2, 0.5, d / 2), { x: (x0 + x1) / 2, y: y - 0.5, z: (z0 + z1) / 2 }, null, { friction: 0.9 })
  }
  function hazardBox(parent, w, h, d, x, y, z, mat = hazardMat) {
    const g = new BoxGeometry(w, h, d)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 2.6, uv.getY(i))
    return put(parent, g, mat, x, y, z)
  }
  const wall = (hx, hy, hz, x, y, z) => addFixed(RAPIER.ColliderDesc.cuboid(hx, hy, hz), { x, y, z })
  // A blue stud wall (wall-run surface): face at x = face, body on the `side` side.
  function runWall(face, side, z0, z1, y) {
    const len = z0 - z1
    const H = 6.5
    const g = new BoxGeometry(1, H, len)
    const uv = g.attributes.uv
    const n = g.attributes.normal
    for (let i = 0; i < uv.count; i++) if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, (uv.getX(i) * len) / 2, (uv.getY(i) * H) / 2)
    const x = face + side * 0.5
    const zm = (z0 + z1) / 2
    put(stat, g, blueWall, x, y - 2 + H / 2, zm)
    // A white dashed guide line along the face at running height.
    for (let z = z0 - 0.6; z > z1 + 0.6; z -= 2.2) put(stat, new BoxGeometry(0.06, 0.18, 1.2), neonOf(C.white, 2.2), face - side * 0.02, y + 1.3, z, false)
    put(stat, new BoxGeometry(0.08, 0.1, len), neonOf(C.cyan, 2.6), face - side * 0.03, y + 4.4, zm, false)
    wall(0.5, H / 2, len / 2, x, y - 2 + H / 2, zm)
    walls.push({ x: face, side, z0, z1, y0: y, y1: y + 4.5 })
  }

  // Shared signs (textures are shared across zones; only sprites are per zone).
  const fightSign = textSprite(['FIGHT!'], { colors: ['#ffffff'], sizes: [150], w: 640, h: 200, glowColor: C.pink }, 3.6)
  const goSign = textSprite(['GO!'], { colors: ['#3dff6a'], sizes: [150], w: 640, h: 200, glowColor: C.green }, 3.6)
  const wallSignL = textSprite(['< WALL RUN'], { colors: ['#22e6ff'], sizes: [110], w: 900, h: 180, glowColor: C.cyan }, 1.6)
  const wallSignR = textSprite(['WALL RUN >'], { colors: ['#22e6ff'], sizes: [110], w: 900, h: 180, glowColor: C.cyan }, 1.6)
  const hopSign = textSprite(['WALL HOP! jump wall to wall'], { colors: ['#22e6ff'], sizes: [86], w: 1200, h: 170, glowColor: C.cyan }, 1.5)
  const gapSign = textSprite(['MIND THE GAP'], { colors: ['#ffe23a'], sizes: [100], w: 900, h: 170, glowColor: C.yellow }, 1.3)
  const slideSign = textSprite(['SLIDE UNDER! (C)'], { colors: ['#ff2bd6'], sizes: [96], w: 1000, h: 170, glowColor: C.pink }, 1.4)
  const signSprite = (src, x, y, z) => {
    const s = new Sprite(src.sprite.material)
    s.scale.copy(src.sprite.scale)
    s.position.set(x, y, z)
    scene.add(s)
    return s
  }
  const numberTex = new Map()
  function floorNumber(n, x, y, z) {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const ctx = c.getContext('2d')
    ctx.font = '700 210px Fredoka, "Arial Black", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.fillText(String(n), 128, 140)
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    numberTex.set(n, tex)
    const m = new Mesh(new PlaneGeometry(6, 6), new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.32, depthWrite: false, color: '#ffe9ff' }))
    m.rotation.x = -Math.PI / 2
    m.rotation.z = Math.PI // readable walking north
    m.position.set(x, y + 0.03, z)
    scene.add(m)
  }
  const cityTex = new Map()
  function neonSign(word, color, x, y, z, ry, vertical) {
    const lines = vertical ? word.replace(/[^A-Z]/g, '').split('') : [word]
    const key = word + vertical
    let tex = cityTex.get(key)
    const w = vertical ? 1.8 : Math.max(3, word.length * 0.75)
    const h = vertical ? lines.length * 1.3 : 1.6
    if (!tex) {
      const s = paintSign(lines, { w: 128 * Math.round(w), h: 128 * Math.round(h), bg: 'rgba(16,8,30,0.95)', border: color, colors: lines.map(() => color), sizes: lines.map(() => Math.min(110, (128 * h) / lines.length / 1.3)), glowColor: color })
      tex = new CanvasTexture(s.canvas)
      tex.colorSpace = SRGBColorSpace
      cityTex.set(key, tex)
    }
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: tex, toneMapped: false, side: DoubleSide }))
    m.position.set(x, y, z)
    m.rotation.y = ry
    scene.add(m)
    put(stat, new BoxGeometry(0.3, y + 9, 0.3), rail, x, (y - 9) / 2, z)
  }

  // --- The lane, zone by zone ------------------------------------------------------------
  const zones = ZONES.map((Z, zi) => ({ def: Z, zi, theme: Z.dark ? DARK_THEME : THEMES[zi % THEMES.length], turrets: [], gates: [], obs: [], claimPos: null, padZ: 0 }))
  const flat = []
  for (const z of zones) for (const key of ORDER) flat.push({ z, key, s: z.def.sections[key] })

  for (let i = 0; i < flat.length; i++) {
    const { z, key, s } = flat[i]
    const fm = floorMat(z.theme)
    const len = s.z0 - s.z1
    const zm = (s.z0 + s.z1) / 2
    // Floor pieces around the holes in this section.
    const holes = z.def.obs.filter((o) => o.in === key && HOLES.has(o.type)).sort((a, b) => b.z0 - a.z0)
    let at = s.z0
    for (const h of holes) {
      slab(-s.half, s.half, at, h.z0, s.y, fm)
      at = h.z1
      // Yellow warning lips on both edges of the hole.
      for (const lip of [h.z0, h.z1]) put(stat, new BoxGeometry(s.half * 2, 0.08, 0.3), neonOf(C.yellow, 2.6), 0, s.y + 0.02, lip + (lip === h.z0 ? -0.15 : 0.15), false)
      for (const lip of [h.z0, h.z1]) hazardBox(stat, s.half * 2, 1.4, 0.25, 0, s.y - 0.7, lip + (lip === h.z0 ? -0.12 : 0.12))
    }
    slab(-s.half, s.half, at, s.z1, s.y, fm)
    // Edge neon + invisible fences.
    for (const side of [-1, 1]) {
      put(stat, new BoxGeometry(0.22, 0.05, len), neonOf(z.theme.edge, 2.2), side * (s.half - 0.6), s.y + 0.03, zm, false)
      wall(0.4, 5, len / 2, side * (s.half + 0.4), s.y + 2, zm)
    }
    const next = flat[i + 1]?.s
    if (next) {
      if (Math.abs(next.y - s.y) > 0.01) {
        const lo = Math.min(s.y, next.y)
        const hi = Math.max(s.y, next.y)
        hazardBox(stat, Math.min(s.half, next.half) * 2, hi - lo + 0.02, 0.3, 0, lo + (hi - lo) / 2, s.z1 + (next.y > s.y ? 0.15 : -0.15))
      }
      if (next.half !== s.half) {
        const a = Math.min(s.half, next.half)
        const b = Math.max(s.half, next.half) + 0.8
        for (const side of [-1, 1]) wall((b - a) / 2, 5, 0.3, side * (a + b) / 2, Math.max(s.y, next.y) + 2, s.z1)
      }
    } else wall(s.half + 1, 5, 0.5, 0, s.y + 4, s.z1 - 0.5) // the end of the lane
  }

  for (const z of zones) {
    const Z = z.def
    const S = Z.sections
    const th = z.theme
    // Big zone number on the entry floor.
    floorNumber(Z.n, -2.5, S.entry.y, (S.entry.z0 + S.entry.z1) / 2)

    // Arena / pad dressing: railings, ledge blocks with neon bars, lamps.
    for (const key of ['arenaA', 'arenaB', 'pad']) {
      const s = S[key]
      const len = s.z0 - s.z1
      const zm = (s.z0 + s.z1) / 2
      for (const side of [-1, 1]) {
        const x = side * (s.half + 0.25)
        put(stat, new BoxGeometry(0.22, 0.16, len), rail, x, s.y + 1.15, zm)
        put(stat, new BoxGeometry(0.16, 0.1, len), rail, x, s.y + 0.6, zm)
        for (let zz = s.z0 - 1; zz > s.z1; zz -= 3.4) put(stat, new BoxGeometry(0.22, 1.2, 0.22), rail, x, s.y + 0.6, zz)
        for (let k = 0; k < Math.floor(len / 9); k++) {
          const zz = s.z0 - 4.5 - k * 9
          const bx = side * (s.half + 3.2)
          put(stat, new BoxGeometry(4.4, 1.8, 7.6), darkBrick, bx, s.y - 0.9, zz)
          put(stat, new BoxGeometry(0.2, 0.22, 7), neonOf(k % 2 ? C.cyan : C.yellow, 2.4), bx - side * 2.25, s.y - 0.1, zz)
          put(stat, new BoxGeometry(4.4, 0.12, 0.2), neonOf(th.edge, 2), bx, s.y + 0.02, zz - 3.85)
        }
      }
      if (key !== 'pad') for (const side of [-1, 1]) {
        const lamp = buildLamp(side < 0 ? C.yellow : C.cyan)
        lamp.position.set(side * (s.half + 1.4), s.y, s.z1 + 3)
        lamp.rotation.y = side < 0 ? 0 : Math.PI
        stat.add(lamp)
      }
    }

    // Storm corridor: tall brick walls, crossing red laser bars overhead, wall turrets.
    const st = S.storm
    const stLen = st.z0 - st.z1
    const stMid = (st.z0 + st.z1) / 2
    const brick = brickOf(th.wall)
    for (const side of [-1, 1]) {
      put(stat, new BoxGeometry(1.4, 2.6, stLen), brick, side * (st.half + 0.7), st.y + 1.3, stMid)
      put(stat, new BoxGeometry(1.5, 0.18, stLen), neonOf(th.edge, 2.4), side * (st.half + 0.7), st.y + 2.65, stMid)
      put(stat, new BoxGeometry(0.2, 0.14, stLen), rail, side * (st.half + 0.2), st.y + 3.6, stMid)
      put(stat, new BoxGeometry(0.06, 0.1, stLen), neonOf(C.orange, 2.4), side * (st.half - 0.02), st.y + 0.25, stMid)
    }
    for (let k = 0; k < Math.floor(stLen / 7); k++) {
      const bar = put(stat, new BoxGeometry(0.14, 0.14, st.half * 3.2), neonOf(C.red, 3.4), 0, st.y + 7.2 + (k % 2) * 0.6, st.z0 - 4 - k * 7, false)
      bar.rotation.y = Math.PI / 2 + (k % 2 ? 0.35 : -0.35)
    }
    // Wall-run walls block their side: no turrets behind them.
    const blocked = (side, zz) => Z.obs.some((o) => (o.type === 'wallrun' && o.side === side) || o.type === 'wallhop' ? zz < o.z0 + 3 && zz > o.z1 - 3 : false)
    const nT = Z.storm.turrets
    for (let k = 0; k < nT; k++) {
      const side = k % 2 ? 1 : -1
      const zz = st.z0 - 4 - (k * (stLen - 8)) / (nT - 1)
      if (blocked(side, zz)) continue
      const y = st.y + (k % 4 < 2 ? 1.0 : 1.7)
      const x = side * (st.half - 0.3)
      put(stat, new BoxGeometry(0.9, 0.9, 1.4), M.dark, x, y, zz)
      put(stat, new BoxGeometry(0.1, 0.5, 0.9), neonOf(C.red, 3.4), x - side * 0.47, y, zz, false)
      z.turrets.push({ x: x - side * 0.6, y, z: zz, side, t: Math.random() * 2 })
    }
    // The storm's end frame.
    {
      const zz = st.z1 + 0.5
      for (const side of [-1, 1]) put(stat, new BoxGeometry(1.2, 10, 1.2), darkBrick, side * (st.half + 0.8), st.y + 5, zz)
      put(stat, new BoxGeometry(st.half * 2 + 2.8, 1, 1.2), darkBrick, 0, st.y + 10, zz)
      put(stat, new BoxGeometry(st.half * 2 + 0.4, 0.2, 0.2), neonOf(C.yellow, 2.6), 0, st.y + 9.4, zz + 0.62)
    }

    // Gates (hazard barriers that sink when opened) with a pink frame + FIGHT!/GO! sign.
    z.gates = Z.gates.map((g) => {
      const half = g.half
      const group = new Group()
      const H = RUN.gateHeight
      hazardBox(group, half * 2, H, 1, 0, H / 2, 0)
      put(group, new BoxGeometry(half * 2 + 0.1, 0.1, 1.05), neonOf(C.white, 2.4), 0, H + 0.02, 0, false)
      group.position.set(0, g.y, g.z)
      scene.add(group)
      const collider = addFixed(RAPIER.ColliderDesc.cuboid(half, H / 2 + 1, 0.5), { x: 0, y: g.y + H / 2 + 1, z: g.z })
      if (!g.storm) {
        for (const side of [-1, 1]) {
          put(stat, new BoxGeometry(1.4, 12, 1.4), darkBrick, side * (half + 0.9), g.y + 6, g.z - 1.5)
          put(stat, new BoxGeometry(0.2, 11.6, 0.2), neonOf(C.pink, 2.6), side * (half + 0.15), g.y + 5.9, g.z - 0.75)
        }
        put(stat, new BoxGeometry(half * 2 + 3.2, 1.2, 1.4), darkBrick, 0, g.y + 12.4, g.z - 1.5)
        put(stat, new BoxGeometry(half * 2 + 0.4, 0.2, 0.2), neonOf(C.pink, 2.6), 0, g.y + 11.7, g.z - 0.75)
      }
      const sign = signSprite(fightSign, 0, g.y + (g.storm ? 6.2 : 9.2), g.z - 1)
      return { def: g, group, collider, open: 0, opening: false, sign, H }
    })

    // Claim pad (beside the lane) and the green checkpoint pad.
    const cl = S.claim
    z.claimPos = new Vector3(Z.claimX, cl.y, (cl.z0 + cl.z1) / 2)
    const cp = z.claimPos
    put(stat, new BoxGeometry(3.8, 0.2, 3.8), neonOf(C.yellow, 2.8), cp.x, cp.y + 0.1, cp.z, false)
    put(stat, new BoxGeometry(3.6, 0.1, 3.6), neonOf(C.yellow, 1.2), cp.x, cp.y + 3.25, cp.z, false)
    z.claimGlow = new Mesh(claimGlowGeo(), claimGlowMat())
    z.claimGlow.position.set(cp.x, cp.y + 1.6, cp.z)
    scene.add(z.claimGlow)
    const pad = S.pad
    z.padZ = (pad.z0 + pad.z1) / 2 - 1
    z.padGlow = new Mesh(new PlaneGeometry(10, 6), padGlowMat())
    z.padGlow.rotation.x = -Math.PI / 2
    z.padGlow.position.set(0, pad.y + 0.04, z.padZ)
    scene.add(z.padGlow)
    for (const dz of [-3, 3]) put(stat, new BoxGeometry(12, 0.06, 0.22), neonOf(C.green, 2.6), 0, pad.y + 0.05, z.padZ + dz, false)

    // City signs on poles beside this zone.
    for (let k = 0; k < 3; k++) {
      const [word, color] = SIGN_WORDS[(zi(z) * 3 + k) % SIGN_WORDS.length]
      const side = k % 2 ? 1 : -1
      const zz = st.z0 - 10 - k * (stLen / 3)
      neonSign(word, color, side * (21 + k), 11 + k * 1.5, zz, side < 0 ? Math.PI / 2 : -Math.PI / 2, word.length <= 5)
    }

    // Obstacles.
    for (const o of Z.obs) z.obs.push(buildObstacle(z, o))
  }
  function zi(z) {
    return z.zi
  }

  // The drop beyond the rails: a dark street far below with orange road lines.
  const laneEnd = zones[zones.length - 1].def.sections.claim.z1
  const streetLen = -laneEnd + 40
  const street = new Mesh(new PlaneGeometry(90, streetLen), new MeshStandardMaterial({ color: '#140e22', roughness: 0.9 }))
  street.rotation.x = -Math.PI / 2
  street.position.set(0, -9, laneEnd / 2 - 10)
  scene.add(street)
  for (const side of [-1, 1]) put(stat, new BoxGeometry(0.4, 0.05, streetLen), neonOf(C.orange, 2), side * 20, -8.95, laneEnd / 2 - 10, false)

  // --- Obstacles ----------------------------------------------------------------------------
  // Each returns { o, update(dt, t, live), cleared, hit } where `live` = the run is
  // in this zone and may hurt you.
  function buildObstacle(z, o) {
    const ob = { o, z, els: [], hitT: 0, wasHit: false, passed: false, end: o.z1, anim: null, label: 'CLEAR!' }
    const y = o.y
    const half = o.half
    if (o.type === 'gap') {
      ob.label = 'NICE JUMP!'
      signSprite(gapSign, 0, y + 5.2, o.z0)
    } else if (o.type === 'wallrun') {
      ob.label = 'WALL RUN!'
      const face = o.side * (half - 2.6)
      runWall(face, o.side, o.z0 + 3, o.z1 - 1.2, y)
      // Cyan approach stripe toward the wall + sign.
      put(stat, new BoxGeometry(0.5, 0.05, 6), neonOf(C.cyan, 2.6), face - o.side * 1.3, y + 0.03, o.z0 + 3, false)
      signSprite(o.side > 0 ? wallSignR : wallSignL, face - o.side * 1.5, y + 6.2, o.z0 + 1)
    } else if (o.type === 'wallhop') {
      ob.label = 'WALL HOP!'
      const L = o.z0 - o.z1
      runWall(-3.2, -1, o.z0 + 3, o.z0 - L * 0.62, y)
      runWall(3.2, 1, o.z0 - L * 0.38, o.z1 - 1.2, y)
      put(stat, new BoxGeometry(0.5, 0.05, 6), neonOf(C.cyan, 2.6), -1.9, y + 0.03, o.z0 + 3, false)
      signSprite(hopSign, 0, y + 6.4, o.z0 + 1)
    } else if (o.type === 'bridge') {
      ob.label = 'STEADY!'
      const w = o.w ?? 2
      slab(-w / 2, w / 2, o.z0, o.z1, y, floorMat(z.theme))
      for (const s of [-1, 1]) put(stat, new BoxGeometry(0.12, 0.08, o.z0 - o.z1), neonOf(C.cyan, 2.6), (s * w) / 2, y + 0.03, (o.z0 + o.z1) / 2, false)
    } else if (o.type === 'lift') {
      ob.label = 'SMOOTH RIDE!'
      const n = o.n ?? 2
      const L = o.z0 - o.z1
      for (let k = 0; k < n; k++) {
        const zz = o.z0 - (L * (k + 1)) / (n + 1)
        const g = new Group()
        put(g, new BoxGeometry(3.4, 0.5, 2.8), steel, 0, -0.25, 0)
        put(g, new BoxGeometry(3.5, 0.06, 2.9), neonOf(C.cyan, 2.4), 0, 0.02, 0, false)
        for (const s of [-1, 1]) put(g, new BoxGeometry(0.4, 0.3, 0.4), neonOf(C.orange, 3), s * 1.3, -0.6, 0, false)
        g.position.set(0, y, zz)
        scene.add(g)
        const col = addFixed(RAPIER.ColliderDesc.cuboid(1.7, 0.25, 1.4), { x: 0, y: y - 0.25, z: zz }, null, { friction: 1 })
        ob.els.push({ g, col, zz, ph: (k * Math.PI * 2) / n + k, amp: half - 2.6, x: 0, vx: 0 })
      }
      ob.anim = (dt, t) => {
        for (const e of ob.els) {
          const x = Math.sin(t * 0.9 + e.ph) * e.amp
          e.vx = dt > 0 ? (x - e.x) / dt : 0
          e.x = x
          e.g.position.x = x
          e.col.setTranslation({ x, y: y - 0.25, z: e.zz })
        }
      }
      ob.carry = () => {
        const p = player.position
        if (!player.grounded) return
        for (const e of ob.els) if (Math.abs(p.x - e.x) < 2 && Math.abs(p.z - e.zz) < 1.7 && Math.abs(p.y - y) < 0.4) external.x += e.vx
      }
    } else if (o.type === 'conveyor') {
      ob.label = 'AGAINST THE FLOW!'
      const L = o.len
      const tex = new CanvasTexture(paintArrowStrip('#ff8a1f', '#fff2c0'))
      tex.colorSpace = SRGBColorSpace
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.repeat.set(4, L / 3)
      const belt = new Mesh(new PlaneGeometry(half * 2 - 1.6, L), new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, toneMapped: false }))
      belt.rotation.x = -Math.PI / 2
      belt.rotation.z = Math.PI // arrows point back toward the start
      belt.position.set(0, y + 0.025, o.zc)
      scene.add(belt)
      ob.anim = (dt) => (tex.offset.y -= (dt * o.speed) / 3)
      ob.carry = () => {
        const p = player.position
        if (player.grounded && p.z < o.z0 && p.z > o.z1 && Math.abs(p.x) < half - 0.8 && Math.abs(p.y - y) < 0.4) external.z += o.speed
      }
    } else if (o.type === 'sweeper') {
      ob.label = 'OVER IT!'
      const n = o.n ?? 2
      for (let k = 0; k < n; k++) {
        const zz = o.zc + (k - (n - 1) / 2) * 4.5
        const m = hazardBox(scene, 3.4, 1.1, 1.1, 0, y + 0.55, zz, sweeperMat)
        const glow = put(scene, new BoxGeometry(3.6, 0.08, 1.3), neonOf(C.red, 3), 0, y + 0.03, zz, false)
        ob.els.push({ m, glow, zz, ph: k * 1.9, amp: half - 2.4, x: 0, vx: 0, over: 0 })
      }
      ob.end = o.zc - ((n - 1) / 2) * 4.5 - 1
      ob.start = o.zc + ((n - 1) / 2) * 4.5 + 1
      ob.anim = (dt, t) => {
        for (const e of ob.els) {
          const x = Math.sin(t * (o.speed ?? 1.4) + e.ph) * e.amp
          e.vx = dt > 0 ? (x - e.x) / dt : 0
          e.x = x
          e.m.position.x = e.glow.position.x = x
        }
      }
      ob.collide = (live) => {
        const p = player.position
        for (const e of ob.els) {
          e.over = Math.max(0, e.over - 1 / 60)
          if (Math.abs(p.z - e.zz) > 1.25 || Math.abs(p.x - e.x) > 2.3) continue
          if (p.y > y + 1.05) {
            if (e.over <= 0) evaded(ob, e, 'OVER!', { x: e.x, y: y + 1.6, z: e.zz })
          } else if (live) hitBy(ob, v.set(Math.sign(e.vx) || 1, 0, 0.3), 9)
        }
      }
    } else if (o.type === 'spinner') {
      ob.label = o.high ? 'SLID IT!' : 'HOPPED IT!'
      const r = half - 0.6
      const h = o.high ? 1.5 : 0.5
      const g = new Group()
      put(g, new CylinderGeometry(0.5, 0.6, h + 0.5, 12), steel, 0, (h + 0.5) / 2, 0)
      put(g, new BoxGeometry(r * 2, 0.36, 0.36), sweeperMat, 0, h, 0)
      put(g, new BoxGeometry(r * 2, 0.06, 0.5), neonOf(C.red, 3), 0, h + 0.2, 0, false)
      g.position.set(0, y, o.zc)
      scene.add(g)
      wall(0.55, (h + 0.5) / 2, 0.55, 0, y + (h + 0.5) / 2, o.zc)
      ob.els.push({ g, a: 0, over: 0 })
      ob.end = o.zc - r - 0.5
      ob.start = o.zc + r + 0.5
      if (o.high) signSprite(slideSign, 0, y + 5.4, o.zc + r)
      ob.anim = (dt) => {
        const e = ob.els[0]
        e.a += dt * (o.speed ?? 1.6)
        e.g.rotation.y = e.a
      }
      ob.collide = (live) => {
        const p = player.position
        const e = ob.els[0]
        e.over = Math.max(0, e.over - 1 / 60)
        const dx = p.x
        const dz = p.z - o.zc
        const along = dx * Math.cos(e.a) - dz * Math.sin(e.a)
        const across = dx * Math.sin(e.a) + dz * Math.cos(e.a)
        if (Math.abs(along) > r + 0.4 || Math.abs(across) > 0.75) return
        const feet = p.y - y
        const clear = o.high ? defense.sliding || feet > h + 0.3 || defense.iframes > 0 : feet > h + 0.25 || defense.iframes > 0
        if (clear) {
          if (e.over <= 0) evaded(ob, e, o.high ? 'SLIDE!' : 'JUMP!', { x: p.x, y: p.y + 1.8, z: p.z })
        } else if (live) {
          // Shoved along the bar's sweep.
          const s = Math.sign(along) || 1
          hitBy(ob, v.set(s * Math.sin(e.a), 0, s * Math.cos(e.a)), 10)
        }
      }
    } else if (o.type === 'crusher') {
      ob.label = 'UNCRUSHED!'
      const n = o.n ?? 3
      // A gantry across the lane carries the pistons.
      put(stat, new BoxGeometry(half * 2 + 2, 0.8, 1.2), darkBrick, 0, y + 7.6, o.zc)
      for (const s of [-1, 1]) put(stat, new BoxGeometry(0.9, 8, 0.9), darkBrick, s * (half + 0.6), y + 4, o.zc)
      for (let k = 0; k < n; k++) {
        const x = n === 1 ? 0 : -half + 2.4 + (k * (half * 2 - 4.8)) / (n - 1)
        const zz = o.zc + (k % 2 ? 1.6 : -1.6)
        const g = new Group()
        put(g, new BoxGeometry(3, 0.8, 3), sweeperMat, 0, 0.4, 0)
        put(g, new BoxGeometry(0.7, 6, 0.7), steel, 0, 3.8, 0)
        g.position.set(x, y + 4.2, zz)
        scene.add(g)
        const mark = new Mesh(new PlaneGeometry(3, 3), new MeshBasicMaterial({ color: new Color(C.red).multiplyScalar(1.8), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
        mark.rotation.x = -Math.PI / 2
        mark.position.set(x, y + 0.04, zz)
        scene.add(mark)
        ob.els.push({ g, mark, x, zz, t: (k / n) * (o.every ?? 2), phase: 'up', slammed: false })
      }
      ob.end = o.zc - 3.2
      ob.start = o.zc + 3.2
      ob.anim = (dt, t, live) => {
        const every = o.every ?? 2
        for (const e of ob.els) {
          e.t = (e.t + dt) % every
          // Cycle: up (rest) -> warn 0.65 s -> slam 0.1 s -> hold 0.35 s -> rise 0.5 s.
          const warnAt = every - 1.6
          const k = e.t - warnAt
          let hy = 4.2
          let warn = 0
          if (k < 0) e.slammed = false
          else if (k < 0.65) {
            warn = k / 0.65
            if (live && e.phase !== 'warn') sfx.hydraulic(Math.abs(player.position.z - e.zz))
            e.phase = 'warn'
            hy = 4.2 + Math.sin(k * 60) * 0.03
          } else if (k < 0.75) {
            hy = 4.2 * (1 - (k - 0.65) / 0.1)
            e.phase = 'slam'
          } else if (k < 1.1) {
            hy = 0
            if (!e.slammed) {
              e.slammed = true
              if (Math.abs(player.position.z - e.zz) < 40) {
                sfx.slam(Math.abs(player.position.z - e.zz))
                puff({ x: e.x, y: y + 0.2, z: e.zz }, '#b8a8d8', 2.4, 0.6, 1)
                burst({ x: e.x, y: y + 0.3, z: e.zz }, C.orange, 14, { speed: 7, up: 2, life: 0.4, size: 0.5 })
                if (Math.abs(player.position.z - e.zz) < 8) shake(0.25)
              }
              if (live) slamCheck(ob, e)
            }
          } else {
            hy = 4.2 * Math.min(1, (k - 1.1) / 0.5)
            e.phase = 'up'
          }
          e.g.position.y = y + hy
          e.mark.material.opacity = warn > 0 ? 0.25 + warn * 0.5 + Math.sin(k * 30) * 0.15 : e.phase === 'slam' || hy < 0.1 ? 0.6 : 0
        }
      }
      ob.collide = (live) => {
        // Standing under a piston that is down = squeezed out sideways.
        const p = player.position
        for (const e of ob.els) {
          if (e.g.position.y - y > 1.5) continue
          if (Math.abs(p.x - e.x) < 1.9 && Math.abs(p.z - e.zz) < 1.9 && live && p.y < y + 1.2) hitBy(ob, v.set(Math.sign(p.x - e.x) || 1, 0, 0), 7)
        }
      }
    } else if (o.type === 'laser') {
      ob.label = o.high ? 'LIMBO MASTER!' : 'LASER LEAPER!'
      const n = o.n ?? 3
      for (let k = 0; k < n; k++) {
        const zz = o.zc + (k - (n - 1) / 2) * 3.6
        const h = o.high ? 1.35 : 0.45
        const beam = new Mesh(new CylinderGeometry(0.06, 0.06, half * 2, 6), new MeshBasicMaterial({ color: new Color(C.red).multiplyScalar(3), transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false }))
        beam.rotation.z = Math.PI / 2
        beam.position.set(0, y + h, zz)
        scene.add(beam)
        const glow = new Mesh(new CylinderGeometry(0.22, 0.22, half * 2, 8, 1, true), new MeshBasicMaterial({ color: new Color(C.red).multiplyScalar(1.5), transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false }))
        glow.rotation.z = Math.PI / 2
        glow.position.copy(beam.position)
        scene.add(glow)
        for (const s of [-1, 1]) {
          put(stat, new BoxGeometry(0.5, h + 0.6, 0.5), M.dark, s * (half - 0.3), y + (h + 0.6) / 2, zz)
          put(stat, new BoxGeometry(0.1, 0.25, 0.3), neonOf(C.red, 3.4), s * (half - 0.56), y + h, zz, false)
        }
        ob.els.push({ beam, glow, zz, h, on: true, ph: k * 0.55, over: 0, zapT: 0 })
      }
      if (o.high) signSprite(slideSign, 0, y + 5.2, o.zc + ((n - 1) / 2) * 3.6 + 1)
      ob.end = o.zc - ((n - 1) / 2) * 3.6 - 1
      ob.start = o.zc + ((n - 1) / 2) * 3.6 + 1
      ob.anim = (dt, t) => {
        for (const e of ob.els) {
          if (o.pulse) {
            const c = (t * 0.62 + e.ph) % 1 // 1.6 s cycle: 55% on, flicker warning, off
            e.on = c < 0.55
            const warn = c > 0.42 && c < 0.55
            const vis = e.on ? (warn ? 0.5 + Math.sin(t * 50) * 0.5 : 1) : c > 0.92 ? 0.25 : 0.04
            e.beam.material.opacity = vis
            e.glow.material.opacity = vis * 0.3
          } else {
            e.beam.material.opacity = 0.85 + Math.sin(t * 30 + e.ph * 9) * 0.15
          }
        }
      }
      ob.collide = (live) => {
        const p = player.position
        for (const e of ob.els) {
          e.over = Math.max(0, e.over - 1 / 60)
          if (!e.on || Math.abs(p.z - e.zz) > 0.7 || Math.abs(p.x) > half) continue
          const feet = p.y - y
          const clear = defense.iframes > 0 || (o.high ? defense.sliding || feet > e.h + 0.2 : feet > e.h + 0.2)
          if (clear) {
            if (e.over <= 0) evaded(ob, e, o.high && defense.sliding ? 'SLIDE!' : 'JUMP!', { x: p.x, y: p.y + 1.8, z: p.z })
          } else if (live) {
            sfx.zap(0)
            burst({ x: p.x, y: y + e.h, z: e.zz }, C.red, 16, { speed: 6, up: 2, life: 0.4, size: 0.5 })
            hitBy(ob, v.set(0, 0, 1), 8)
          }
        }
      }
    }
    if (HOLES.has(o.type)) {
      ob.start = o.z0
      ob.end = o.z1
    }
    ob.start = ob.start ?? o.z0
    return ob
  }
  function claimGlowGeo() {
    return (claimGlowGeo.g ??= new BoxGeometry(3.4, 3.2, 3.4))
  }
  function claimGlowMat() {
    return (claimGlowMat.m ??= new MeshBasicMaterial({ color: new Color(C.yellow).multiplyScalar(1.4), transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
  }
  function padGlowMat() {
    return (padGlowMat.m ??= new MeshBasicMaterial({ color: new Color(C.green).multiplyScalar(1.5), transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }))
  }

  const baked = bake(stat, true)
  baked.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true
  })
  scene.add(baked)

  // One trophy stack + claim sign, moved to the claim pad that matters now.
  const trophies = new Group()
  const gold = new MeshStandardMaterial({ color: '#ffcc2a', roughness: 0.25, metalness: 0.95, emissive: '#5a3a00', emissiveIntensity: 0.6 })
  for (let i = 0; i < 3; i++) {
    const t = new Group()
    put(t, new CylinderGeometry(0.42, 0.16, 0.6, 14), gold, 0, 0.45, 0)
    put(t, new CylinderGeometry(0.08, 0.08, 0.25, 8), gold, 0, 0.05, 0)
    put(t, new BoxGeometry(0.5, 0.12, 0.34), gold, 0, -0.08, 0)
    for (const s of [-1, 1]) {
      const h = put(t, new TorusGeometry(0.17, 0.05, 6, 12, Math.PI), gold, s * 0.44, 0.5, 0)
      h.rotation.z = (s * Math.PI) / 2
    }
    const a = (i / 3) * Math.PI * 2
    t.position.set(Math.cos(a) * 1.1, i * 0.25, Math.sin(a) * 1.1)
    trophies.add(t)
  }
  scene.add(trophies)
  const claimSign = textSprite(['CLAIM +3 WINS', 'bank them safely'], { colors: ['#ffe23a', '#ffffff'], sizes: [92, 60], w: 720, h: 230 }, 3.2)
  scene.add(claimSign.sprite)
  const endSign = textSprite(['THE END?', 'more acts coming soon'], { colors: ['#ff2bd6', '#ffffff'], sizes: [96, 52], w: 720, h: 220 }, 3)
  {
    const last = zones[zones.length - 1].def.sections.claim
    endSign.sprite.position.set(-4, last.y + 4, last.z1 + 1)
    scene.add(endSign.sprite)
  }

  // --- Chips (drops) --------------------------------------------------------------------
  const chipTex = {}
  const chipFace = (rarity) => {
    if (!chipTex[rarity]) {
      const t = new CanvasTexture(paintChip(RARE_COLOR[rarity]))
      t.colorSpace = SRGBColorSpace
      chipTex[rarity] = new MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35 })
    }
    return chipTex[rarity]
  }
  const chipGeo = new BoxGeometry(0.7, 0.12, 0.7)
  const beamGeo = new CylinderGeometry(0.5, 0.7, 14, 16, 1, true)
  beamGeo.translate(0, 7, 0)
  const drops = []
  function rollChip() {
    const total = CHIPS.reduce((s, c) => s + c.weight, 0)
    let r = Math.random() * total
    for (const c of CHIPS) if ((r -= c.weight) < 0) return c
    return CHIPS[0]
  }
  function dropChip(at, floor) {
    const def = rollChip()
    const color = RARE_COLOR[def.rarity]
    const g = new Group()
    g.position.set(at.x, floor, at.z)
    const chip = new Mesh(chipGeo, chipFace(def.rarity))
    chip.position.y = 1
    g.add(chip)
    const beam = new Mesh(beamGeo, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
    g.add(beam)
    const disc = new Mesh(new PlaneGeometry(2.6, 2.6), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.4), transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }))
    disc.rotation.x = -Math.PI / 2
    disc.position.y = 0.05
    g.add(disc)
    const isNew = chipCount(def.id) + runState.carried.filter((x) => x === def.id).length === 0
    const label = textSprite(isNew ? ['NEW!', def.name, RARITY[def.rarity].name.toUpperCase()] : [def.name, RARITY[def.rarity].name.toUpperCase()], { colors: isNew ? ['#ffe23a', '#ffffff', color] : ['#ffffff', color], sizes: isNew ? [48, 64, 46] : [64, 46], w: 640, h: isNew ? 250 : 180 }, isNew ? 2.2 : 1.6)
    label.sprite.position.y = 2.6
    g.add(label.sprite)
    scene.add(g)
    sfx.beam()
    burst({ x: at.x, y: floor + 1, z: at.z }, color, 24, { speed: 5, up: 6, life: 0.8, size: 0.5 })
    ring({ x: at.x, y: floor, z: at.z }, color, 3, 0.6)
    drops.push({ g, chip, beam, disc, label, def, isNew, t: 0, magnet: false, floor })
  }
  function removeDrop(d) {
    scene.remove(d.g)
    d.beam.material.dispose()
    d.disc.material.dispose()
    d.label.sprite.material.map.dispose()
    d.label.sprite.material.dispose()
  }
  function clearDrops() {
    for (const d of drops) removeDrop(d)
    drops.length = 0
  }
  function pickUp(d) {
    runState.carried.push(d.def.id)
    const count = chipCount(d.def.id) + runState.carried.filter((x) => x === d.def.id).length
    const p = player.renderPosition
    const color = RARE_COLOR[d.def.rarity]
    burst({ x: p.x, y: p.y + 1.2, z: p.z }, color, 26, { speed: 6, up: 3, life: 0.6, size: 0.5 })
    ring({ x: p.x, y: p.y, z: p.z }, color, 3.5, 0.5)
    sfx.chip(d.def.rarity !== 'common')
    hooks.chip?.(d.def, count, d.isNew)
  }

  // --- Damage, evasion, thugs ---------------------------------------------------------------
  let cur = zones[0] // the zone you are in
  let zoneHits = 0 // hits taken in the current zone (PERFECT ZONE bonus)
  const evade = (rec) => {
    const ratio = save.dodge / Math.max(1, rec)
    if (ratio >= 1) return 1
    return Math.max(RUN.evade.min, RUN.evade.max * Math.pow(ratio, RUN.evade.pow))
  }
  function damage(rec, attack, opts = { push: 7, stun: 0.22 }) {
    runState.pool = Math.max(0, runState.pool - (RUN.hitBase + rec * RUN.hitPerRec))
    zoneHits++
    runState.streak = 0
    hurtPlayer(attack, opts)
    if (runState.pool <= 0) knockout()
  }
  // An obstacle got you: knockback along `dir`, pool damage, no evade roll (it's skill).
  function hitBy(ob, dir, pushK) {
    if (ob.hitT > 0 || defense.iframes > 0 || runState.stage === 'ko') return
    ob.hitT = 0.9
    ob.wasHit = true
    push.dir.copy(dir).normalize()
    damage(cur.def.storm.rec, push, { push: pushK, stun: 0.3 })
  }
  function slamCheck(ob, e) {
    const p = player.position
    if (Math.abs(p.x - e.x) < 1.9 && Math.abs(p.z - e.zz) < 1.9 && p.y < ob.o.y + 2.4) {
      if (defense.iframes > 0) return evaded(ob, e, 'PHASED!', { x: p.x, y: p.y + 1.8, z: p.z })
      hitBy(ob, v.set(Math.sign(p.x - e.x) || 1, 0, 0.2), 12)
      popup({ x: p.x, y: p.y + 2.6, z: p.z }, 'CRUSHED!', 'hit', 0.9)
    }
  }
  // A close call on an obstacle element (jumped over / slid under): small Dodge + word.
  function evaded(ob, e, word, at) {
    e.over = 0.7
    if (!runState.active) return
    payDodge(dodgeGain(3, 0.4), 1, 'miss')
    popup(at, word, 'word', 0.7)
    burst(at, C.cyan, 10, { speed: 4, up: 2, life: 0.35, size: 0.45 })
  }
  const thugCtx = {
    onDodge() {
      if (!runState.active) return
      payDodge(dodgeGain(3, 0.6), 1, 'miss')
    },
    onHit(attack) {
      if (!runState.active) return true
      if (Math.random() < evade(cur.def.rec)) {
        autoDodge(attack)
        return false
      }
      damage(cur.def.rec, attack)
      return true
    },
  }
  const stormCtx = {
    onDodge(attack, how) {
      if (runState.stage !== 'storm') return
      payDodge(dodgeGain(4, 0.7), 1, how)
    },
    onHit(attack) {
      if (runState.stage !== 'storm') return true
      if (Math.random() < evade(cur.def.storm.rec)) {
        // Mid-parkour (over a hole / on a wall) a dodge must not shove you off line.
        if (wallRun.active || overHole()) {
          nearMiss(attack)
          return false
        }
        // Bolts / rockets: the storm hop; rails / halos: the normal slip / hop.
        if (attack.vel && !wallRun.active) autoDodge(attack, 'DODGE!', null, { style: 'storm' })
        else autoDodge(attack)
        return false
      }
      damage(cur.def.storm.rec, attack)
      return true
    },
    grazeRange: STORM_DODGE.near,
    onGraze(attack) {
      if (runState.stage === 'storm' && !wallRun.active) nearMiss(attack)
    },
  }
  const thugs = createThugs(scene, thugCtx)
  // The hole obstacle you are over / about to jump (null if none).
  function overHole() {
    const p = player.position
    return cur.obs.find((ob) => HOLES.has(ob.o.type) && p.z < ob.o.z0 + 8 && p.z > ob.o.z1) ?? null
  }
  // Airborne over a wall-run hole: drift toward the wall so the grab is forgiving.
  function wallAssist() {
    if (wallRun.active || player.grounded) return
    const ob = overHole()
    if (!ob || (ob.o.type !== 'wallrun' && ob.o.type !== 'wallhop') || player.position.z > ob.o.z0 + 0.5) return
    const p = player.position
    let best = null
    for (const w of walls) {
      if (p.z > w.z0 || p.z < w.z1 || (w === wallRun.last && wallRun.lastT < 1)) continue
      const d = (w.x - p.x) * w.side
      if (d > 0 && d < 12 && (!best || d < best.d)) best = { w, d }
    }
    if (best) external.x += best.w.side * Math.min(10, 2 + best.d * 2.5)
  }

  let combo = 0
  let comboT = 0
  let lastKo = 0
  function onKo(t) {
    const p = t.holder.position
    const now = performance.now()
    const dbl = now - lastKo < 900
    lastKo = now
    popup({ x: p.x, y: p.y + 2.6 * t.size, z: p.z }, t.kind === 'boss' ? 'KINGPIN DOWN!' : dbl ? 'DOUBLE K.O.!' : 'K.O.!', 'ko', 1.1)
    const worth = t.kind === 'boss' ? t.K.koDodge : THUG.koDodge * (t.kind === 'brute' ? 3 : 1)
    payDodge(dodgeGain(4, worth), THUG.koXp * (t.kind === 'boss' ? 10 : t.kind === 'brute' ? 3 : 1), 'miss', { x: p.x, y: p.y + 1.8 * t.size, z: p.z })
    shake(t.kind === 'thug' || t.kind === 'sniper' ? 0.35 : 0.7)
    const drops = t.kind === 'boss' ? 4 : t.kind === 'brute' ? 2 : Math.random() < CHIP_DROP ? 1 : 0
    for (let i = 0; i < drops; i++) setTimeout(() => dropChip({ x: t.holder.position.x + (i ? (Math.random() - 0.5) * 3 : 0), z: t.holder.position.z + (i ? (Math.random() - 0.5) * 3 : 0) }, t.floor), 450 + i * 200)
    setTimeout(checkWave, 300)
  }

  // --- Flow -------------------------------------------------------------------------------
  let wave = -1 // index of the active wave in the current zone (-1 none)
  let woken = [false, false]
  let koLock = false
  let finishT = 0
  let haloT = 0
  const safe = new Vector3() // last safe floor spot (fall recovery)
  let safeT = 0
  let lastGrabs = 0
  let lastKicks = 0
  let lastEnds = 0
  let stepT = 0
  let stepAlt = 1
  let wasGrounded = true
  let airPeak = 0

  function setGate(z, i, open) {
    const g = z.gates[i]
    g.opening = open
    if (!open) {
      g.open = 0
      g.group.position.y = g.def.y
      g.collider.setTranslation({ x: 0, y: g.def.y + g.H / 2 + 1, z: g.def.z })
      g.sign.material = fightSign.sprite.material
    } else g.sign.material = goSign.sprite.material
  }

  function spawnZone(z) {
    const Z = z.def
    const fire = 1 // fire pace is in thugBurst + the zone's waves; ZONE_SCALE.thugFire below
    Z.waves.forEach((w, i) => {
      const s = Z.sections[w.arena]
      for (const g of w.list) {
        const t = thugs.spawn({ x: g.x, z: g.z, y: s.y, zone: Z.n, rec: Z.rec, fire: fire * Math.max(0.55, 1 - (Z.n - 1) * 0.025), kind: g.kind, burst: w.burst, bounds: { x0: -s.half + 1.2, x1: s.half - 1.2, z0: s.z1 + 1.5, z1: s.z0 - 1.5 } })
        t.wave = i
        t.zi = z.zi
        t.perchable = i === 0 && g.kind === 'sniper'
      }
    })
  }

  function claimWins(z) {
    return Math.max(1, Math.round(z.def.claimWins * winsMult()))
  }
  function refreshClaimSign() {
    // The pad of the zone you are in: its prospective pile, or the pile itself once cleared.
    const amount = runState.cleared > cur.zi ? runState.unclaimed : runState.unclaimed + claimWins(cur)
    claimSign.set([`CLAIM +${fmt(amount)} WINS`, 'bank them safely'])
    const cp = cur.claimPos
    claimSign.sprite.position.set(cp.x, cp.y + 6.6, cp.z)
    trophies.position.set(cp.x, cp.y + 3.8, cp.z)
  }

  function reset() {
    clearAttacks(thugCtx)
    clearAttacks(stormCtx)
    clearDrops()
    thugs.clear()
    cur = zones[0]
    spawnZone(cur)
    for (const z of zones) z.gates.forEach((_, i) => setGate(z, i, false))
    for (const z of zones) for (const ob of z.obs) {
      ob.passed = false
      ob.wasHit = false
      ob.hitT = 0
    }
    wave = -1
    woken = [false, false]
    runState.stage = 'idle'
    runState.label = 'DODGES'
    runState.carried = []
    runState.unclaimed = 0
    runState.cleared = 0
    runState.streak = 0
    runState.zone = 1
    combo = 0
    koLock = false
    finishT = 0
    refreshClaimSign()
  }

  function enterZone(z) {
    cur = z
    runState.zone = z.def.n
    runState.stage = 'pad'
    runState.label = 'DODGES'
    wave = -1
    woken = [false, false]
    zoneHits = 0
    if (z.zi > 0) spawnZone(z)
    refreshClaimSign()
    hooks.callout?.([`ZONE ${z.def.n}`, z.def.name, `Recommended: ${fmt(z.def.rec)} Dodge`], 'zone', 2600)
    sfx.zone()
    const p = player.renderPosition
    ring({ x: p.x, y: p.y, z: p.z }, z.theme.edge, 7, 0.7)
  }

  function start() {
    reset()
    runState.active = true
    runState.max = Math.round(RUN.poolBase + save.dodge * RUN.poolPerDodge)
    runState.pool = runState.max
    save.stats.runs++
    changed()
    enterZone(zones[0])
  }

  function stop() {
    runState.active = false
    runState.stage = 'idle'
    clearAttacks(thugCtx)
    clearAttacks(stormCtx)
    external.x = external.z = 0
  }

  function wakeWave(i) {
    wave = i
    woken[i] = true
    thugs.wake((t) => t.zi === cur.zi && t.wave === i)
    hooks.callout?.(['FIGHT!'], 'fight', 1100)
    sfx.fight()
    shake(0.3)
  }

  function checkWave() {
    if (wave < 0 || !runState.active) return
    const left = thugs.list.filter((t) => t.zi === cur.zi && t.wave === wave && (t.state === 'idle' || t.state === 'engage')).length
    if (left > 0) return
    const Z = cur.def
    const gi = cur.gates.findIndex((g) => g.def.wave === wave)
    setGate(cur, gi, true)
    sfx.gateOpen()
    shake(0.4)
    const g = cur.gates[gi].def
    burst({ x: 0, y: g.y + 1, z: g.z }, C.white, 40, { speed: 9, up: 3, life: 0.7, size: 0.6 })
    if (wave + 1 < Z.waves.length) {
      hooks.callout?.([`WAVE ${wave + 1}/${Z.waves.length} CLEARED - gate open`, 'More gunners ahead'], 'clear', 2400)
      runState.stage = Z.waves[wave + 1].arena
    } else zoneCleared()
    wave = -1
  }

  function zoneCleared() {
    const Z = cur.def
    runState.cleared = Z.n
    const wins = claimWins(cur)
    runState.unclaimed += wins
    runState.stage = 'claim'
    // Patch up a little for the next zone.
    const heal = Math.round(runState.max * RUN.zoneHeal)
    runState.pool = Math.min(runState.max, runState.pool + heal)
    const perfect = zoneHits === 0
    if (perfect) payDodge(dodgeGain(6, 3 + Z.n), 5, 'miss')
    const more = cur.zi + 1 < zones.length
    hooks.callout?.(
      more ? [`ZONE ${Z.n} CLEARED!`, `+${fmt(wins)} WINS unclaimed`, perfect ? 'PERFECT ZONE! Claim them or push on' : 'Claim them or push on to the next zone'] : ['ALL 20 ZONES CLEARED!', `+${fmt(wins)} WINS unclaimed`, 'Get to the CLAIM pad'],
      'zone',
      3000,
    )
    sfx.zoneClear()
    setTimeout(() => sfx.stash(), 600)
    const p = player.renderPosition
    ring({ x: p.x, y: p.y, z: p.z }, C.yellow, 9, 0.8)
    for (let i = 0; i < 4; i++) setTimeout(() => burst({ x: p.x + (Math.random() - 0.5) * 6, y: p.y + 2 + Math.random() * 2, z: p.z - 4 }, [C.yellow, C.pink, C.cyan, C.green][i], 30, { speed: 9, up: 6, life: 1, size: 0.6 }), i * 150)
    popup({ x: p.x, y: p.y + 3, z: p.z }, `+${fmt(heal)} DODGES`, 'gain', 1.2)
    refreshClaimSign()
  }

  function knockout() {
    if (koLock) return
    koLock = true
    const lost = runState.carried.length
    const lostWins = runState.unclaimed
    runState.stage = 'ko'
    sfx.ko()
    flash('rgba(255,30,60,0.55)', 600)
    const what = [lostWins ? `${fmt(lostWins)} Wins` : '', lost ? `${lost} chip${lost > 1 ? 's' : ''}` : ''].filter(Boolean).join(' + ')
    hooks.callout?.(['KNOCKED OUT!', what ? `${what} lost - claim them next time!` : 'Train more Dodge and try again'], 'ko', 900)
    runState.carried = []
    runState.unclaimed = 0
    clearAttacks(thugCtx)
    clearAttacks(stormCtx)
    const finish = () => {
      stop()
      resetPlayer()
      syncYawToPlayer()
      reset()
    }
    setTimeout(() => {
      // The death screen (Boxity's countdown) decides when you get up.
      if (hooks.death) hooks.death(finish, what ? `${what} lost` : 'Train more Dodge and try again')
      else finish()
    }, 900)
  }

  function claim() {
    runState.stage = 'done'
    clearAttacks(thugCtx)
    const wins = runState.unclaimed
    const chips = runState.carried.slice()
    const cp = cur.claimPos
    payWins(wins, { x: cp.x, y: cp.y + 3.5, z: cp.z })
    if (chips.length) bankChips(chips)
    runState.carried = []
    runState.unclaimed = 0
    if (save.bestZone < runState.cleared) save.bestZone = runState.cleared
    changed()
    sfx.claim()
    shake(0.5)
    for (let i = 0; i < 6; i++)
      setTimeout(() => {
        burst({ x: cp.x + (Math.random() - 0.5) * 3, y: cp.y + 2 + Math.random() * 2, z: cp.z + (Math.random() - 0.5) * 3 }, [C.yellow, C.pink, C.cyan, C.green][i % 4], 36, { speed: 10, up: 6, life: 1.1, size: 0.6 })
      }, i * 140)
    ring({ x: cp.x, y: cp.y, z: cp.z }, C.yellow, 8, 0.8)
    hooks.callout?.([`+${fmt(wins)} WINS`, `${chips.length ? `${chips.length} chip${chips.length > 1 ? 's' : ''} banked - ` : ''}Zones 1-${runState.cleared} cleared!`], 'claim', 2800)
    finishT = 3.6
  }

  // Fell into the drop: lose a slice of the pool, pop back on the last safe floor.
  function fell() {
    const cost = Math.round(runState.max * RUN.fallCost)
    runState.pool = Math.max(0, runState.pool - cost)
    runState.streak = 0
    zoneHits++
    for (const ob of cur.obs) if (player.position.z < ob.start + 1 && player.position.z > ob.end - 1) ob.wasHit = true
    sfx.fall()
    flash('rgba(120,40,255,0.4)', 350)
    if (runState.pool <= 0) {
      resetPlayer({ x: safe.x, y: safe.y, z: safe.z }, Math.PI)
      syncYawToPlayer()
      knockout()
      return
    }
    resetPlayer({ x: safe.x, y: safe.y + 0.2, z: safe.z }, Math.PI)
    syncYawToPlayer()
    sfx.respawnPop()
    ring({ x: safe.x, y: safe.y, z: safe.z }, C.purple, 3.5, 0.5)
    burst({ x: safe.x, y: safe.y + 1, z: safe.z }, C.purple, 20, { speed: 5, up: 3, life: 0.5, size: 0.5 })
    popup({ x: safe.x, y: safe.y + 2.6, z: safe.z }, `FELL! -${fmt(cost)}`, 'hit', 1)
  }

  // From a punch / pulse (main.js): damage thugs in reach.
  function strike(center, radius, power) {
    if (!runState.active) return false
    const dmg = Math.max(1, Math.round((RUN.punchBase + save.dodge * RUN.punchPerDodge) * power))
    return thugs.strike(center, radius, dmg, onKo, (t, d) => {
      const p = t.holder.position
      popup({ x: p.x, y: p.y + 2.1 * t.size, z: p.z }, fmt(d), 'dmg', 0.8)
      combo = comboT > 0 ? combo + 1 : 1
      comboT = RUN.comboWindow
      if (combo >= 2) hooks.combo?.(combo)
    })
  }

  // Storm turrets: one shot of the zone's fire mix from turret `tr`.
  function turretShot(tr, p) {
    const Z = cur.def
    const kind = Z.storm.fire[Math.floor(Math.random() * Z.storm.fire.length)]
    muzzle.set(tr.x, tr.y, tr.z)
    if (kind === 'halo') {
      if (haloT > 0 || !player.grounded) return turretShot2(tr, p)
      haloT = 2.8
      fireHalo({ from: v.set(0, Z.sections.storm.y, p.z - 9), speed: 8, max: 13, color: C.pink, ctx: stormCtx })
      return
    }
    if (kind === 'rail') {
      aimPoint(aim, 0.2)
      fireBeam({ from: muzzle, to: aim, warn: 0.8, color: C.cyan, ctx: stormCtx, len: 30 })
      tr.t += 1.2 // rails recharge slower
      return
    }
    if (kind === 'rocket') {
      aimPoint(aim, 0.3)
      fireBolt({ from: muzzle, to: aim, speed: 10, kind: 'rocket', target: () => aimPoint(aim), color: '#ff8a1f', ctx: stormCtx, life: 3 })
      sfx.shoot('rocket', muzzle.distanceTo(p))
      tr.t += 0.8
      return
    }
    turretShot2(tr, p)
  }
  function turretShot2(tr, p) {
    muzzle.set(tr.x, tr.y, tr.z)
    aimPoint(aim, 0.25)
    aim.y = tr.y + (Math.random() - 0.5) * 0.4
    aim.z += (Math.random() - 0.5) * 2
    fireBolt({ from: muzzle, to: aim, speed: cur.def.storm.speed, color: '#ffffff', ctx: stormCtx, life: 2.2, scale: 1.25 })
    sfx.shoot('bolt', muzzle.distanceTo(p))
  }

  // Wall-run feedback: grab, footsteps on the wall, kick, landing.
  function parkourFx(dt) {
    const p = player.renderPosition
    if (wallRun.grabs !== lastGrabs) {
      lastGrabs = wallRun.grabs
      sfx.wallGrab()
      afterimageTrail('#22e6ff', 0.6)
      const wx = wallRun.wall ? wallRun.wall.x : p.x
      burst({ x: wx, y: p.y + 0.5, z: p.z }, C.cyan, 18, { speed: 5, up: 2, life: 0.4, size: 0.5 })
      popup({ x: p.x, y: p.y + 2.4, z: p.z }, 'WALL RUN!', 'word', 0.9)
      stepT = 0
    }
    if (wallRun.active) {
      stepT -= dt
      if (stepT <= 0) {
        stepT = 0.14
        stepAlt = -stepAlt
        sfx.wallStep(stepAlt > 0 ? 1 : 1.12)
        const w = wallRun.wall
        burst({ x: w.x - w.side * 0.05, y: p.y + 0.3 + Math.random() * 0.4, z: p.z + 0.3 }, Math.random() < 0.5 ? C.cyan : C.white, 5, { speed: 3, up: 1, life: 0.3, size: 0.4, gravity: 4 })
      }
      if (runState.active && Math.random() < dt * 6) afterimageTrail('#22e6ff', 0.2)
    }
    if (wallRun.kicks !== lastKicks) {
      lastKicks = wallRun.kicks
      sfx.wallJump()
      ring({ x: p.x, y: p.y + 0.8, z: p.z }, C.cyan, 2.5, 0.35)
      burst({ x: p.x, y: p.y + 1, z: p.z }, C.white, 16, { speed: 6, up: 3, life: 0.4, size: 0.5 })
      popup({ x: p.x, y: p.y + 2.4, z: p.z }, 'WALL JUMP!', 'word', 0.8)
      if (runState.active) payDodge(dodgeGain(3, 0.6), 1, 'miss')
    }
    if (wallRun.ends !== lastEnds) lastEnds = wallRun.ends
    // Landing thump after a big air.
    if (!player.grounded) airPeak = Math.max(airPeak, -player.velocity.y)
    if (player.grounded && !wasGrounded && airPeak > 7) {
      sfx.land(airPeak > 12)
      puff({ x: p.x, y: p.y + 0.1, z: p.z }, '#b8a8d8', 1.6, 0.4, 0.5)
    }
    if (player.grounded) airPeak = 0
    wasGrounded = player.grounded
  }

  reset()

  return {
    strike,
    nearestTarget: (pos, range) => (runState.active ? thugs.nearest(pos, range) : null),
    reset,
    thugs, // dev console: __game.run.thugs.list
    drops,
    zones, // dev: __game.run.zones[6].def.sections.storm
    // Dev: jump straight to zone n (1-based) with its storm cleared.
    devZone(n) {
      const z = zones[n - 1]
      if (!z) return
      if (!runState.active) start()
      for (let i = 0; i < z.zi; i++) runState.unclaimed += claimWins(zones[i])
      runState.cleared = z.zi
      thugs.clear()
      enterZone(z)
      const s = z.def.sections.entry
      resetPlayer({ x: 0, y: s.y + 0.1, z: s.z0 - 2 }, Math.PI)
      syncYawToPlayer()
    },
    update(dt, t) {
      const p = player.position
      const inside = p.z < RUN.startZ + 1 && Math.abs(p.x) < 14
      if (inside && !runState.active && !koLock) start()
      else if (!inside && runState.active && runState.stage !== 'ko') {
        stop()
        reset()
      }
      comboT = Math.max(0, comboT - dt)
      haloT = Math.max(0, haloT - dt)
      external.x = external.z = 0

      // Gates sink.
      for (const z of zones) for (const g of z.gates) {
        if (!g.opening || g.open >= 1) continue
        g.open = Math.min(1, g.open + dt / 0.9)
        g.group.position.y = g.def.y - g.H * (g.open * g.open)
        if (Math.random() < 0.6) puff({ x: (Math.random() - 0.5) * 2 * g.def.half, y: g.def.y + 0.2, z: g.def.z + (Math.random() - 0.5) }, '#8a7aa8', 1.4, 0.6, 1)
        if (g.open >= 1) g.collider.setTranslation({ x: 0, y: -50, z: g.def.z })
      }

      // Obstacles near the player animate; the current zone's can hurt you.
      for (const z of zones) {
        const S = z.def.sections
        if (p.z > S.entry.z0 + 120 || p.z < S.claim.z1 - 120) continue
        const live = runState.active && z === cur && runState.stage !== 'ko' && runState.stage !== 'done'
        for (const ob of z.obs) {
          ob.hitT = Math.max(0, ob.hitT - dt)
          ob.anim?.(dt, t, live)
          if (!runState.active || z !== cur) continue
          ob.carry?.()
          ob.collide?.(live)
          // Passed it untouched: reward + streak.
          if (!ob.passed && p.z < ob.end - 0.5 && p.y > ob.o.y - 1) {
            ob.passed = true
            if (!ob.wasHit) {
              runState.streak++
              payDodge(dodgeGain(5, 1 + runState.streak * 0.25), 2, 'miss')
              const word = runState.streak >= 3 ? `${ob.label} x${runState.streak}` : ob.label
              popup({ x: p.x, y: p.y + 3, z: p.z }, word, 'big', 1.1)
              sfx.clearObstacle(runState.streak)
              ring({ x: p.x, y: p.y, z: p.z }, C.cyan, 4, 0.45)
            }
          }
        }
      }

      parkourFx(dt)
      if (runState.active) wallAssist()

      // Thugs.
      thugs.update(dt, runState.active && runState.stage !== 'ko')
      if (runState.active) {
        const s = runState.stage
        const Z = cur.def
        const S = Z.sections
        const st = S.storm

        // Safe spot for fall recovery: grounded on a real floor, not on a lift.
        safeT -= dt
        if (player.grounded && !wallRun.active && p.y > -0.5 && safeT <= 0 && external.x === 0) {
          const onLift = cur.obs.some((ob) => ob.o.type === 'lift' && p.z < ob.o.z0 && p.z > ob.o.z1)
          if (!onLift) {
            safe.set(p.x, p.y, p.z)
            safeT = 0.15
          }
        }
        if (p.y < -2.6 && s !== 'ko') fell()

        // Waves wake as you walk into their arena.
        if (s === 'arenaA' && !woken[0] && p.z < S.arenaA.z0 - 4) wakeWave(0)
        if (s === 'arenaB' && !woken[1] && p.z < S.arenaB.z0 - 3) wakeWave(1)
        if (s === 'pad' && Math.abs(p.z - cur.padZ) < 3 && Math.abs(p.x) < 5) {
          runState.stage = 'storm'
          runState.label = Z.storm.name
          hooks.callout?.([Z.storm.name, `RECOMMENDED DODGES: ${fmt(Z.storm.rec)}`], 'storm', 2400)
          sfx.alarm()
          ring({ x: p.x, y: p.y, z: p.z }, C.green, 6, 0.6)
          burst({ x: p.x, y: p.y + 0.5, z: p.z }, C.green, 30, { speed: 6, up: 4, life: 0.7, size: 0.5 })
          // The first wave's snipers hold the storm gate and fire down the corridor.
          thugs.wake((x) => x.zi === cur.zi && x.perchable, stormCtx)
        }
        if (s === 'storm') {
          const inStorm = p.z <= st.z0 && p.z >= st.z1 - 1
          if (inStorm) for (const tr of cur.turrets) {
            if (tr.z > p.z + 26 || tr.z < p.z - 18) continue
            tr.t -= dt
            if (tr.t > 0) continue
            const [a, b] = Z.storm.every
            tr.t = a + Math.random() * (b - a)
            turretShot(tr, p)
          }
          // At the storm gate: the storm is survived, the guards are next.
          if (p.z < st.z1 + 4) {
            runState.stage = 'arenaA'
            runState.label = 'DODGES'
            clearAttacks(stormCtx)
            setGate(cur, 0, true)
            thugs.unperch((x) => x.zi === cur.zi)
            hooks.callout?.(['STORM SURVIVED!', 'Guards ahead - clear the arenas'], 'clear', 2400)
            sfx.gateOpen()
          }
        }
        if (s === 'claim' && Math.hypot(p.x - cur.claimPos.x, p.z - cur.claimPos.z) < 2.3) claim()
        // Pushing on: into the next zone.
        const nextZone = zones[cur.zi + 1]
        if (s === 'claim' && nextZone && p.z < nextZone.def.sections.entry.z0 - 2) enterZone(nextZone)
        if (finishT > 0) {
          finishT -= dt
          if (finishT <= 0) {
            const n = runState.cleared
            stop()
            resetPlayer()
            syncYawToPlayer()
            reset()
            hooks.toast?.(n >= zones.length ? 'Every zone cleared! More acts are coming' : `Banked! Zone ${n + 1} is waiting`, 'good')
          }
        }
        if (RUN.regen > 0) runState.pool = Math.min(runState.max, runState.pool + RUN.regen * dt)
      }

      // Chip drops: bob, spin, pulse; pull toward the player when close.
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i]
        d.t += dt
        d.chip.rotation.y += dt * 2.4
        d.chip.position.y = 1 + Math.sin(d.t * 3) * 0.18
        d.beam.material.opacity = 0.35 + Math.sin(d.t * 5) * 0.12
        d.beam.scale.set(1 + Math.sin(d.t * 4) * 0.08, 1, 1 + Math.sin(d.t * 4) * 0.08)
        const gp = d.g.position
        const dist = Math.hypot(p.x - gp.x, p.z - gp.z)
        if (runState.active && dist < 5) d.magnet = true
        if (d.magnet) {
          v.set(p.x - gp.x, 0, p.z - gp.z)
          const step = Math.min(dist, (8 + d.t * 4) * dt)
          if (dist > 0.01) gp.addScaledVector(v.normalize(), step)
        }
        if (runState.active && dist < 1.3) {
          pickUp(d)
          removeDrop(d)
          drops.splice(i, 1)
        }
      }

      // Claim pad + trophies idle animation.
      trophies.rotation.y += dt * 0.9
      trophies.children.forEach((c, i) => (c.position.y = i * 0.25 + Math.sin(t * 2 + i) * 0.15))
      claimGlowMat().opacity = runState.stage === 'claim' ? 0.36 + Math.sin(t * 5) * 0.12 : 0.22 + Math.sin(t * 3) * 0.05
      padGlowMat().opacity = runState.stage === 'pad' ? 0.45 + Math.sin(t * 6) * 0.2 : 0.25
    },
  }
}
