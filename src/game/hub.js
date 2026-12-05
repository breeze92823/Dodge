// The game hub: a neon lego plaza (players start The Run lane from here) in a night city. Everything static is built
// from small meshes and baked to one mesh per material (bake.js); the skyline
// is a few InstancedMeshes; only things that move or change (turret heads,
// pod cores, signs, flying cars, the gate curtain) stay separate.
//
// Layout (+X east, +Z south). Spawn pad at the centre facing north; a magenta
// lane runs north to THE RUN gate in the north wall. East bay + south bay:
// the six training pads with their turrets. West: leaderboards, the Final
// Form statue, the Ripperdoc "CHIPS!" stall and the Drop Pods.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'
import { HUB, NEON_COLORS as C, PADS, PAD_HALF, PODS, RUN } from '../config.js'
import { bake } from '../bake.js'
import { RAPIER, addFixed } from '../physics.js'
import { fontReady, neon, put, solidBox, solidPole } from '../propkit.js'
import { player } from '../player.js'
import { mulberry32, toTexture } from '../textures.js'
import { buildLamp, buildMechStatue, buildPedestal, buildPod, buildTurretHead, mats, neonOf } from './models.js'
import { paintArrowStrip, paintBricks, paintCurtain, paintNightFacade, paintSign, paintSkyline, paintStudFloor } from './paint.js'

// --- Helpers -------------------------------------------------------------------------
// Box with UVs scaled to metres / tile on every face, so one brick texture fits any size.
const boxCache = new Map()
function bbox(w, h, d, tile = 2) {
  const key = `${w},${h},${d},${tile}`
  if (boxCache.has(key)) return boxCache.get(key)
  const g = new BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] // px nx py ny pz nz
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile)
    }
  }
  boxCache.set(key, g)
  return g
}
function at(parent, geo, mat, x, y, z, ry = 0) {
  const m = put(parent, geo, mat, x, y, z)
  m.rotation.y = ry
  return m
}

// A text sprite that can be repainted (pad lock labels, pod prices).
export function textSprite(lines, opts, height) {
  const sign = paintSign(lines, { bg: null, border: null, w: 512, h: 128 * Math.max(1, lines.length) * 0.75, ...opts })
  const tex = new CanvasTexture(sign.canvas)
  tex.colorSpace = SRGBColorSpace
  const mat = new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })
  const sprite = new Sprite(mat)
  const fit = () => sprite.scale.set((height * sign.canvas.width) / sign.canvas.height, height, 1)
  fit()
  fontReady.then(() => {
    sign.draw()
    tex.needsUpdate = true
  })
  return {
    sprite,
    set(next, nextOpts = {}) {
      const s = paintSign(next, { bg: null, border: null, w: sign.canvas.width, h: sign.canvas.height, ...opts, ...nextOpts })
      const ctx = sign.canvas.getContext('2d')
      ctx.clearRect(0, 0, sign.canvas.width, sign.canvas.height)
      ctx.drawImage(s.canvas, 0, 0)
      tex.needsUpdate = true
    },
  }
}

// A flat sign panel (plane) facing +Z of its parent.
function signPlane(lines, opts, width, height) {
  const s = paintSign(lines, opts)
  const tex = new CanvasTexture(s.canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  const mat = new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: DoubleSide })
  fontReady.then(() => {
    s.draw()
    tex.needsUpdate = true
  })
  const m = new Mesh(new PlaneGeometry(width, height), mat)
  return m
}

export function buildHub(scene, preset) {
  const M = mats()
  const stat = new Group() // everything static; baked at the end
  const anim = [] // fn(dt, t) per animated piece
  const interactables = []

  // --- Materials --------------------------------------------------------------------
  const studs = paintStudFloor()
  const floorTex = toTexture(studs.color, { repeat: 1, srgb: true })
  const floorNormal = toTexture(studs.normal, { repeat: 1 })
  const floorMat = new MeshStandardMaterial({ map: floorTex, normalMap: floorNormal, normalScale: new Vector2(0.9, 0.9), roughness: 0.62, metalness: 0.05 })
  const darkFloorMat = floorMat.clone()
  darkFloorMat.color = new Color('#6a6280')
  const streetMat = floorMat.clone()
  streetMat.color = new Color('#5a4f70')
  const bricks = paintBricks()
  const brickMat = new MeshStandardMaterial({ map: toTexture(bricks.color, { srgb: true }), normalMap: toTexture(bricks.normal), roughness: 0.7, metalness: 0.05 })
  const orange = new MeshStandardMaterial({ color: '#ff7a2a', roughness: 0.45, metalness: 0.1, emissive: '#ff4a10', emissiveIntensity: 0.35 })
  const plate = new MeshStandardMaterial({ color: '#2c2342', roughness: 0.55, metalness: 0.3 })
  const concrete = new MeshStandardMaterial({ color: '#8e86a8', roughness: 0.8, metalness: 0 })

  // --- Ground -----------------------------------------------------------------------
  // Plaza floor (UV in metres / tile) and the darker street the city stands on.
  const tile = HUB.floorTile
  const plazaW = HUB.halfX * 2
  const plazaD = HUB.halfZ * 2
  const floorGeo = new PlaneGeometry(plazaW, plazaD)
  floorGeo.rotateX(-Math.PI / 2)
  scaleUV(floorGeo, plazaW / tile, plazaD / tile)
  const floor = new Mesh(floorGeo, floorMat)
  floor.receiveShadow = true
  scene.add(floor)
  const streetGeo = new PlaneGeometry(900, 900)
  streetGeo.rotateX(-Math.PI / 2)
  scaleUV(streetGeo, 900 / tile, 900 / tile)
  const street = new Mesh(streetGeo, streetMat)
  street.position.y = -0.03
  street.receiveShadow = true
  scene.add(street)
  addFixed(RAPIER.ColliderDesc.cuboid(450, 1, 450), { x: 0, y: -1, z: 0 }, null, { friction: 0.9 })

  // Darker recessed floors under the training bays.
  for (const [x, z, w, d] of [[41, 0, 30, 46], [0, 47, 46, 26]]) {
    const g = new PlaneGeometry(w, d)
    g.rotateX(-Math.PI / 2)
    scaleUV(g, w / tile, d / tile)
    const m = new Mesh(g, darkFloorMat)
    m.position.set(x, 0.015, z)
    m.receiveShadow = true
    scene.add(m)
  }

  // --- Plaza walls, pillars with orange caps, neon tops -------------------------------
  const H = HUB.wallHeight
  const hx = HUB.halfX
  const hz = HUB.halfZ
  const gate = HUB.gateHalf + 1.5
  function wall(ax, az, bx, bz, color) {
    const len = Math.hypot(bx - ax, bz - az)
    const cx = (ax + bx) / 2
    const cz = (az + bz) / 2
    const yaw = Math.atan2(bx - ax, bz - az)
    at(stat, bbox(1.2, H, len), brickMat, cx, H / 2, cz, yaw)
    at(stat, new BoxGeometry(1.36, 0.14, len), neonOf(color), cx, H + 0.07, cz, yaw)
    at(stat, new BoxGeometry(1.4, 0.1, len), plate, cx, 0.05, cz, yaw)
    solidBox(0.6, H / 2 + 1, len / 2, cx, H / 2, cz, yaw)
    // Pillars every ~12 m.
    const n = Math.max(1, Math.round(len / 12))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const x = ax + (bx - ax) * t
      const z = az + (bz - az) * t
      at(stat, bbox(1.9, H + 1.4, 1.9), brickMat, x, (H + 1.4) / 2, z)
      at(stat, bbox(2.1, 0.35, 2.1, 1), orange, x, H + 1.55, z)
      for (const [sx, sz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) at(stat, studGeo(), orange, x + sx, H + 1.82, z + sz)
      solidBox(0.95, (H + 1.4) / 2, 0.95, x, (H + 1.4) / 2, z)
    }
  }
  wall(-hx, -hz, -gate, -hz, C.pink)
  wall(gate, -hz, hx, -hz, C.pink)
  wall(-hx, hz, hx, hz, C.pink)
  wall(-hx, -hz, -hx, hz, C.cyan)
  wall(hx, -hz, hx, hz, C.cyan)

  // --- Spawn pad: concrete disc, cyan ring, pink "+" emblem ----------------------------
  const sp = { x: 0, z: 12 }
  at(stat, new CylinderGeometry(5.8, 6.0, 0.16, 48), concrete, sp.x, 0.08, sp.z)
  at(stat, new CylinderGeometry(5.0, 5.0, 0.18, 48), new MeshStandardMaterial({ color: '#a39cbc', roughness: 0.7 }), sp.x, 0.09, sp.z)
  const ringMesh = at(stat, new TorusGeometry(5.6, 0.12, 6, 64), neonOf(C.cyan), sp.x, 0.17, sp.z)
  ringMesh.rotation.x = Math.PI / 2
  at(stat, new BoxGeometry(0.8, 0.06, 3.2), neonOf(C.pink), sp.x - 1.2, 0.2, sp.z)
  at(stat, new BoxGeometry(3.2, 0.06, 0.8), neonOf(C.pink), sp.x - 1.2, 0.2, sp.z)
  at(stat, new BoxGeometry(2.6, 0.06, 0.7), neonOf(C.pink), sp.x + 1.6, 0.2, sp.z + 1.2)
  const arrow = at(stat, new CylinderGeometry(0, 0.8, 1.4, 3), neonOf(C.pink), sp.x + 2.9, 0.2, sp.z + 1.2)
  arrow.rotation.set(-Math.PI / 2, 0, -Math.PI / 2)
  arrow.scale.set(1, 1, 0.05)
  // Floating holo "+" over the spawn.
  const holo = new Group()
  holo.add(new Mesh(new BoxGeometry(0.35, 1.5, 0.12), neonOf(C.cyan)), new Mesh(new BoxGeometry(1.5, 0.35, 0.12), neonOf(C.cyan)))
  holo.position.set(sp.x, 7, sp.z - 3)
  scene.add(holo)
  anim.push((dt, t) => {
    holo.rotation.y = t * 0.8
    holo.position.y = 7 + Math.sin(t * 1.6) * 0.3
  })

  // --- The run lane: magenta strip with chevrons scrolling toward the gate ------------
  const laneTex = new CanvasTexture(paintArrowStrip())
  laneTex.wrapS = laneTex.wrapT = RepeatWrapping
  laneTex.colorSpace = SRGBColorSpace
  const laneLen = sp.z - 6 - RUN.startZ
  laneTex.repeat.set(1, laneLen / 3)
  const laneMat = new MeshBasicMaterial({ map: laneTex, toneMapped: false })
  laneMat.color.setScalar(preset.bloom ? 1.6 : 1)
  const laneGeo = new PlaneGeometry(2.6, laneLen)
  laneGeo.rotateX(-Math.PI / 2)
  const lane = new Mesh(laneGeo, laneMat)
  lane.position.set(0, 0.035, (sp.z - 6 + RUN.startZ) / 2)
  scene.add(lane)
  for (const s of [-1, 1]) at(stat, new BoxGeometry(0.12, 0.05, laneLen), neonOf(C.white, 1.6), s * 1.55, 0.03, lane.position.z)
  anim.push((dt) => {
    laneTex.offset.y += dt * 0.9
  })

  // --- THE RUN gate ---------------------------------------------------------------------
  const gz = -hz
  for (const s of [-1, 1]) {
    const x = s * (HUB.gateHalf + 1.2)
    at(stat, bbox(2.4, 11, 2.4), brickMat, x, 5.5, gz)
    at(stat, new BoxGeometry(0.16, 10.6, 0.16), neonOf(C.pink), x - s * 1.25, 5.3, gz + 1.25)
    at(stat, new BoxGeometry(0.16, 10.6, 0.16), neonOf(C.cyan), x + s * 1.25, 5.3, gz + 1.25)
    solidBox(1.2, 5.5, 1.2, x, 5.5, gz)
  }
  at(stat, bbox(HUB.gateHalf * 2 + 5, 3.2, 2.6), brickMat, 0, 12.2, gz)
  at(stat, new BoxGeometry(HUB.gateHalf * 2 + 5.2, 0.18, 0.2), neonOf(C.pink), 0, 10.6, gz + 1.32)
  at(stat, new BoxGeometry(HUB.gateHalf * 2 + 5.2, 0.18, 0.2), neonOf(C.pink), 0, 13.8, gz + 1.32)
  const runSign = signPlane(['THE RUN', 'ZONE 1  >'], { w: 1024, h: 384, bg: '#2a0636', border: C.pink, colors: ['#ffffff', '#ffd0f6'], sizes: [150, 86], glowColor: C.pink }, 15, 5.6)
  runSign.position.set(0, 13, gz + 1.45)
  scene.add(runSign)
  // Energy curtain (walk-through).
  const curtainTex = new CanvasTexture(paintCurtain())
  curtainTex.wrapS = curtainTex.wrapT = RepeatWrapping
  const curtain = new Mesh(
    new PlaneGeometry(HUB.gateHalf * 2, 10),
    new MeshBasicMaterial({ map: curtainTex, color: new Color(C.pink).multiplyScalar(preset.bloom ? 1.1 : 0.7), transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
  )
  curtain.position.set(0, 5, gz)
  scene.add(curtain)
  anim.push((dt) => {
    curtainTex.offset.y -= dt * 0.35
    // Seen from The Run side the additive sheet washes the whole view: hub side only.
    curtain.visible = player.position.z > gz + 0.5
  })

  // --- Training bays ----------------------------------------------------------------
  const pads = []
  for (const def of PADS) {
    const padGroup = new Group()
    const lockColor = '#5b5470'
    const glow = neon(lockColor, 3)
    // Slab + outline + corner brackets.
    at(stat, bbox(PAD_HALF * 2, 0.14, PAD_HALF * 2, 4), plate, def.x, 0.07, def.z)
    const e = PAD_HALF
    for (const [x, z, w, d] of [[0, -e, 2 * e, 0.06], [0, e, 2 * e, 0.06], [-e, 0, 0.06, 2 * e], [e, 0, 0.06, 2 * e]]) put(padGroup, new BoxGeometry(w, 0.05, d), glow, x, 0.16, z, false)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        put(padGroup, new BoxGeometry(2.2, 0.1, 0.32), glow, sx * (e - 1.1), 0.2, sz * e, false)
        put(padGroup, new BoxGeometry(0.32, 0.1, 2.2), glow, sx * e, 0.2, sz * (e - 1.1), false)
      }
    }
    const bakedPad = bake(padGroup, false)
    bakedPad.position.set(def.x, 0, def.z)
    scene.add(bakedPad)

    // Turret: static pedestal (baked) + live head.
    const [tx, tz] = def.turret
    const ped = buildPedestal(def.color)
    ped.position.set(tx, 0, tz)
    stat.add(ped)
    solidPole(2.2, 2.2, tx, tz)
    const head = buildTurretHead(def.kind, def.color)
    head.pivot.position.set(tx, def.kind === 'bolt' ? 3.9 : 3.0, tz)
    head.pivot.scale.setScalar(1.45)
    head.pivot.rotation.y = Math.atan2(def.x - tx, def.z - tz)
    scene.add(head.pivot)

    // Name + lock labels over the turret.
    const nameLabel = textSprite([def.name, `x${def.mult}`], { colors: ['#ffffff', def.color], sizes: [64, 60], w: 640, h: 190 }, 2.6)
    nameLabel.sprite.position.set(tx, 7.2, tz)
    scene.add(nameLabel.sprite)

    // The multiplier billboard behind the turret, facing the pad.
    const fx = def.x - tx
    const fz = def.z - tz
    const fl = Math.hypot(fx, fz)
    const bx = tx - (fx / fl) * 7
    const bz = tz - (fz / fl) * 7
    const yaw = Math.atan2(fx, fz)
    const req = def.rebirths === 0 ? 'FREE' : def.rebirths === 1 ? '1 REBIRTH' : `${def.rebirths} REBIRTHS`
    const board = signPlane([req, `x${def.mult}`, 'MULTIPLIER'], { w: 512, h: 400, bg: 'rgba(16,8,32,0.9)', border: def.color, colors: ['#ffffff', def.color, def.color], sizes: [60, 150, 56], glowColor: def.color }, 7, 5.5)
    board.position.set(bx, 9.2, bz)
    board.rotation.y = yaw
    scene.add(board)
    for (const s of [-1, 1]) {
      const px = bx + Math.cos(yaw) * s * 3
      const pz = bz - Math.sin(yaw) * s * 3
      at(stat, bbox(0.6, 12, 0.6), brickMat, px, 6, pz)
      solidBox(0.3, 6, 0.3, px, 6, pz)
    }
    at(stat, bbox(7.6, 0.5, 0.8), brickMat, bx, 12.2, bz, yaw)
    at(stat, new BoxGeometry(7.8, 0.12, 0.9), neonOf(def.color), bx, 12.5, bz, yaw)

    pads.push({ def, head, glow, nameLabel, center: new Vector3(def.x, 0, def.z), muzzleWorld: new Vector3() })
  }
  // Floor streaks in the bays (the reference's neon floor lines).
  for (const [x, z, len, yaw, col] of [[26, -24, 18, 0.5, C.pink], [24, 22, 14, -0.4, C.yellow], [-26, 30, 16, 0.9, C.pink], [26, 33, 12, -1.0, C.yellow]]) at(stat, new BoxGeometry(0.22, 0.04, len), neonOf(col), x, 0.04, z, yaw)

  // --- Leaderboards (west wall) ----------------------------------------------------------
  const boards = []
  const boardDefs = [['TOP LEVEL', C.green], ['TOP REBIRTHS', C.pink], ['TOP WINS', C.yellow]]
  boardDefs.forEach(([title, color], i) => {
    const z = -14 + i * 9
    const x = -hx + 3
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 640
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = 4
    const m = new Mesh(new PlaneGeometry(6.4, 8), new MeshBasicMaterial({ map: tex, toneMapped: false }))
    m.position.set(x + 0.42, 5.5, z)
    m.rotation.y = Math.PI / 2
    scene.add(m)
    at(stat, bbox(0.6, 9, 7.2), brickMat, x, 5.5, z)
    at(stat, new BoxGeometry(0.12, 8.4, 0.14), neonOf(color), x + 0.36, 5.5, z - 3.35)
    at(stat, new BoxGeometry(0.12, 8.4, 0.14), neonOf(color), x + 0.36, 5.5, z + 3.35)
    at(stat, new BoxGeometry(0.12, 0.14, 6.8), neonOf(color), x + 0.36, 9.65, z)
    solidBox(0.3, 4.5, 3.6, x, 4.5, z)
    boards.push({ canvas: c, tex, title, color })
  })
  const tp = textSprite(['TOP PLAYERS', 'WORLDS'], { colors: ['#ffd23a', '#ffffff'], sizes: [80, 64], w: 640, h: 220 }, 3.6)
  tp.sprite.position.set(-hx + 4, 12.4, -5)
  scene.add(tp.sprite)

  // --- Final Form statue ------------------------------------------------------------------
  const statue = buildMechStatue()
  statue.position.set(-44, 0, -8)
  statue.rotation.y = Math.PI / 2.3
  scene.add(statue)
  solidPole(4.6, 12, -44, -8)
  const ff = textSprite(['YOUR FINAL FORM', 'Evolve 12 • Apex Power-Up'], { colors: ['#ffd23a', '#9fefff'], sizes: [64, 40], w: 768, h: 200 }, 2.4)
  ff.sprite.position.set(-44, 14, -8)
  scene.add(ff.sprite)
  interactables.push({ id: 'evolve', pos: new Vector3(-44, 0, -8), range: 7, prompt: 'Evolve' })

  // --- Ripperdoc "CHIPS!" stall -------------------------------------------------------------
  {
    const x = -50
    const z = 28
    const g = new Group()
    at(g, bbox(9, 0.3, 7), plate, 0, 0.15, 0)
    at(g, bbox(9, 5, 0.6), brickMat, 0, 2.5, -3.2)
    for (const s of [-1, 1]) at(g, bbox(0.6, 5, 7), brickMat, s * 4.2, 2.5, 0)
    at(g, bbox(9.6, 0.5, 7.6), brickMat, 0, 5.2, 0)
    at(g, new BoxGeometry(9.8, 0.14, 0.14), neonOf(C.cyan), 0, 4.95, 3.85)
    // Counter + screens + surgical chair.
    at(g, bbox(6, 1.1, 1.2), M.trim, 0, 0.75, 1.8)
    at(g, new BoxGeometry(6.1, 0.08, 1.3), neonOf(C.cyan), 0, 1.33, 1.8)
    for (const sx of [-2.2, 0, 2.2]) {
      at(g, new BoxGeometry(1.6, 1.0, 0.1), M.dark, sx, 3.2, -2.85)
      at(g, new BoxGeometry(1.4, 0.8, 0.05), neonOf(sx === 0 ? C.pink : C.cyan, 1.4), sx, 3.2, -2.78)
    }
    at(g, new BoxGeometry(1.2, 0.5, 2.4), M.chrome, -2.2, 1.0, -1.2)
    at(g, new BoxGeometry(1.2, 1.2, 0.4), M.chrome, -2.2, 1.6, -2.3)
    at(g, new BoxGeometry(0.1, 2.6, 0.1), M.gunmetal, -0.8, 1.3, -1.6)
    at(g, new BoxGeometry(1.4, 0.1, 0.1), M.gunmetal, -1.5, 2.6, -1.6)
    at(g, new BoxGeometry(0.4, 0.3, 0.4), neonOf(C.green), -2.2, 2.45, -1.6)
    g.position.set(x, 0, z)
    g.rotation.y = Math.PI / 2
    stat.add(g)
    solidBox(3.5, 2.6, 4.8, x - 3.2, 2.6, z)
    solidBox(4.7, 2.6, 0.3, x, 2.6, z - 4.2)
    solidBox(4.7, 2.6, 0.3, x, 2.6, z + 4.2)
    solidBox(0.6, 0.6, 3, x - 1.8, 0.6, z)
    const sign = signPlane(['RIPPERDOC'], { w: 768, h: 160, bg: '#1a0620', border: C.pink, colors: [C.pink], sizes: [100], glowColor: C.pink }, 7, 1.45)
    sign.position.set(x + 3.9, 5.95, z)
    sign.rotation.y = Math.PI / 2
    scene.add(sign)
    const chips = textSprite(['CHIPS !'], { colors: ['#ffd23a'], sizes: [96], w: 512, h: 140 }, 2.4)
    chips.sprite.position.set(x + 2, 8.2, z)
    scene.add(chips.sprite)
    interactables.push({ id: 'powerups', pos: new Vector3(x + 2.5, 0, z), range: 5, prompt: 'Power-Ups' })
  }

  // --- Drop pods ------------------------------------------------------------------------------
  const podObjs = []
  {
    const cx = (PODS[0].x + PODS[PODS.length - 1].x) / 2
    const pz = PODS[0].z
    at(stat, bbox(26, 0.4, 7), plate, cx, 0.2, pz)
    at(stat, new BoxGeometry(26.2, 0.08, 0.12), neonOf(C.cyan), cx, 0.42, pz + 3.5)
    // Billboard behind.
    at(stat, bbox(24, 7, 0.6), brickMat, cx, 3.5, pz - 4.6)
    solidBox(12, 3.5, 0.3, cx, 3.5, pz - 4.6)
    const bb = signPlane(['DROP PODS', 'HATCH PETS: + DODGE'], { w: 1024, h: 300, bg: 'rgba(10,6,24,0.95)', border: C.cyan, colors: ['#22e6ff', '#ffffff'], sizes: [120, 64], glowColor: C.cyan }, 13, 3.8)
    bb.position.set(cx, 4.9, pz - 4.25)
    scene.add(bb)
    for (const def of PODS) {
      const pod = buildPod(def.color)
      pod.group.position.set(def.x, 0.4, def.z)
      scene.add(pod.group)
      pod.core.position.x = def.x
      pod.core.position.z = def.z
      pod.core.position.y += 0.4
      scene.add(pod.core)
      solidPole(1.45, 4.4, def.x, def.z)
      const lbl = textSprite([def.name, '...'], { colors: [def.color, '#ffffff'], sizes: [60, 50], w: 560, h: 180 }, 2.1)
      lbl.sprite.position.set(def.x, 5.4, def.z)
      scene.add(lbl.sprite)
      const phase = podObjs.length
      anim.push((dt, t) => {
        pod.core.rotation.y = t * 0.9 + phase
        pod.core.position.y = 2.45 + Math.sin(t * 2 + phase) * 0.12
      })
      podObjs.push({ def, label: lbl, core: pod.core })
      interactables.push({ id: 'pod', pod: def, pos: new Vector3(def.x, 0, def.z), range: 3.4, prompt: def.name })
    }
  }

  // --- Snack stand, vending machines, benches, crates ----------------------------------------
  {
    const x = -24
    const z = -54
    const g = new Group()
    at(g, bbox(8, 3, 3), brickMat, 0, 1.5, 0)
    at(g, bbox(8.6, 0.4, 4.2), M.trim, 0, 3.6, 0.4)
    at(g, new BoxGeometry(8.8, 0.12, 0.12), neonOf(C.yellow), 0, 3.4, 2.5)
    at(g, new BoxGeometry(7, 0.08, 0.6), neonOf(C.cyan, 1.4), 0, 1.6, 1.52)
    g.position.set(x, 0, z)
    stat.add(g)
    solidBox(4.3, 2, 1.8, x, 2, z)
    const s = signPlane(['SYNTH SNACKS'], { w: 768, h: 140, bg: '#120a24', border: C.yellow, colors: [C.yellow], sizes: [80], glowColor: C.yellow }, 6.4, 1.15)
    s.position.set(x, 4.5, z + 2.3)
    scene.add(s)
  }
  for (let i = 0; i < 5; i++) {
    const x = 18 + i * 2.6
    const z = -59.6
    at(stat, bbox(2.2, 3.4, 1.4), M.hull, x, 1.7, z)
    at(stat, new BoxGeometry(1.6, 1.8, 0.06), neonOf('#2a7bff', 1.5), x, 2.1, z + 0.72)
    at(stat, new BoxGeometry(1.8, 0.1, 0.06), neonOf(C.cyan), x, 3.2, z + 0.72)
    solidBox(1.1, 1.7, 0.7, x, 1.7, z)
  }
  const bench = (x, z, yaw) => {
    const g = new Group()
    at(g, bbox(3, 0.18, 0.9), M.trim, 0, 0.6, 0)
    at(g, bbox(3, 0.7, 0.14), M.trim, 0, 1.0, -0.4)
    for (const s of [-1.2, 1.2]) at(g, bbox(0.14, 0.6, 0.8), M.gunmetal, s, 0.3, 0)
    g.position.set(x, 0, z)
    g.rotation.y = yaw
    stat.add(g)
  }
  bench(-10, 22, Math.PI)
  bench(10, 22, Math.PI)
  bench(-14, -6, Math.PI / 2)
  bench(14, -6, -Math.PI / 2)
  const crate = (x, z, s, yaw = 0) => {
    at(stat, bbox(s, s, s, 1), M.trim, x, s / 2, z, yaw)
    at(stat, new BoxGeometry(s + 0.04, 0.08, s + 0.04), neonOf(C.orange, 1.6), x, s * 0.7, z, yaw)
    solidBox(s / 2, s / 2, s / 2, x, s / 2, z, yaw)
  }
  crate(56, 30, 1.6)
  crate(58, 32, 1.2, 0.4)
  crate(-58, 52, 1.8, 0.2)
  crate(-55, 55, 1.2)
  crate(58, -52, 1.6, 0.7)

  // --- Lamp posts around the plaza ---------------------------------------------------------------
  const lampSpots = [[-8, 0], [8, 0], [-8, -36], [8, -36], [-22, 14], [22, 14], [-30, -22], [24, -40], [-30, 46], [30, 50], [-56, 10], [56, -30], [56, 22]]
  lampSpots.forEach(([x, z], i) => {
    const lamp = buildLamp(i % 2 ? C.pink : C.cyan)
    lamp.position.set(x, 0, z)
    lamp.rotation.y = Math.atan2(-x, -z) - Math.PI / 2
    stat.add(lamp)
    solidPole(0.3, 6, x, z)
  })

  // --- Bake everything static ---------------------------------------------------------------------
  const baked = bake(stat, preset.shadows)
  baked.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true
  })
  scene.add(baked)

  // --- City: instanced towers in a ring, rooftop neon, skyline band, flying cars ------------------
  buildCity(scene, anim)

  return {
    pads,
    pods: podObjs,
    boards,
    interactables,
    spawn: sp,
    update(dt, t) {
      for (const fn of anim) fn(dt, t)
    },
  }
}

function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
}

let studGeoCache = null
function studGeo() {
  return studGeoCache || (studGeoCache = new CylinderGeometry(0.28, 0.28, 0.22, 12))
}

function buildCity(scene, anim) {
  const rand = mulberry32(4242)
  const facades = [0, 1, 2].map((i) => paintNightFacade({ seed: 10 + i, wall: ['#2a1d42', '#241a3c', '#30224a'][i] }))
  const classes = [
    { w: 18, h: 40, d: 18 },
    { w: 24, h: 60, d: 20 },
    { w: 14, h: 28, d: 14 },
    { w: 20, h: 85, d: 20 },
  ]
  const spots = []
  const [r0, r1] = HUB.cityRadius
  for (let i = 0; i < 260 && spots.length < 90; i++) {
    const a = rand() * Math.PI * 2
    const r = r0 + rand() * (r1 - r0)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (Math.abs(x) < 46 && z < -40) continue // keep The Run's lane clear
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 24)) continue
    spots.push({ x, z, c: Math.floor(rand() * classes.length), yaw: Math.round(rand() * 4) * (Math.PI / 2) })
  }
  // Buildings lining The Run's corridor on both sides.
  // (The Run is ~4 km long: 20 zones.)
  for (let z = -80; z > -4100; z -= 30) {
    for (const s of [-1, 1]) spots.push({ x: s * (34 + rand() * 6), z: z - rand() * 8, c: Math.floor(rand() * classes.length), yaw: 0 })
  }
  const dummy = new Object3D()
  const roofNeon = []
  classes.forEach((cls, ci) => {
    const geo = bbox(cls.w, cls.h, cls.d, 1)
    // Facade texture spans 12 m x 16 m per tile.
    const uv = geo.attributes.uv.clone()
    geo.setAttribute('uv', uv)
    const f = facades[ci % facades.length]
    const map = toTexture(f.color, { srgb: true })
    const em = toTexture(f.lit, { srgb: true })
    map.repeat.set(1 / 12, 1 / 16)
    em.repeat.copy(map.repeat)
    const mat = new MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.8, metalness: 0.1 })
    const list = spots.filter((s) => s.c === ci)
    const im = new InstancedMesh(geo, mat, list.length)
    list.forEach((s, i) => {
      const hMul = 0.7 + ((i * 37) % 10) / 16
      dummy.position.set(s.x, (cls.h * hMul) / 2, s.z)
      dummy.rotation.set(0, s.yaw, 0)
      dummy.scale.set(1, hMul, 1)
      dummy.updateMatrix()
      im.setMatrixAt(i, dummy.matrix)
      roofNeon.push({ x: s.x, y: cls.h * hMul, z: s.z, w: cls.w, d: cls.d, yaw: s.yaw })
    })
    scene.add(im)
  })
  // Rooftop neon trims (one instanced mesh, white base tinted per instance).
  const neonGeo = new BoxGeometry(1, 0.5, 1)
  const trim = new InstancedMesh(neonGeo, neon('#ffffff', 2.4), roofNeon.length * 2)
  const palette = ['#ff2bd6', '#22e6ff', '#ff8a1f', '#ffe23a', '#a35bff']
  let k = 0
  const tint = new Color()
  roofNeon.forEach((r, i) => {
    // A bright band round the roofline and a second one a few floors down.
    for (const drop of [1.2, 9]) {
      dummy.position.set(r.x, r.y - drop, r.z)
      dummy.rotation.set(0, r.yaw, 0)
      dummy.scale.set(r.w * 1.03, drop > 2 ? 0.3 : 0.5, r.d * 1.03)
      dummy.updateMatrix()
      const s = drop > 2 ? 1 : -1
      trim.setMatrixAt(k, dummy.matrix)
      trim.setColorAt(k, tint.set(palette[(i + (s > 0 ? 2 : 0)) % palette.length]))
      k++
    }
  })
  scene.add(trim)

  // Skyline band far away (fog-free silhouette with lit specks).
  const skyTex = new CanvasTexture(paintSkyline())
  skyTex.colorSpace = SRGBColorSpace
  skyTex.wrapS = RepeatWrapping
  skyTex.repeat.x = 3
  const band = new Mesh(new CylinderGeometry(420, 420, 120, 64, 1, true), new MeshBasicMaterial({ map: skyTex, transparent: true, side: DoubleSide, fog: false, depthWrite: false }))
  band.position.y = 40
  band.renderOrder = -1
  scene.add(band)

  // Flying cars: bodies + glowing tail lights on circular lanes.
  const CARS = 26
  const carBody = new InstancedMesh(new BoxGeometry(2.2, 0.8, 4.4), new MeshStandardMaterial({ color: '#30284a', roughness: 0.35, metalness: 0.8 }), CARS)
  const carLight = new InstancedMesh(new BoxGeometry(2.3, 0.25, 0.2), neon('#ffffff', 3), CARS * 2)
  const cars = []
  for (let i = 0; i < CARS; i++) {
    const lane = i % 3
    cars.push({ r: 110 + lane * 30 + rand() * 10, y: 26 + lane * 9 + rand() * 4, a: rand() * Math.PI * 2, s: (0.06 + rand() * 0.05) * (i % 2 ? 1 : -1) })
    carLight.setColorAt(i * 2, tint.set(i % 2 ? '#ff2b4a' : '#22e6ff'))
    carLight.setColorAt(i * 2 + 1, tint.set('#fff2c0'))
  }
  scene.add(carBody, carLight)
  const fwd = new Vector3()
  const q = new Quaternion()
  const up = new Vector3(0, 1, 0)
  const m4 = new Matrix4()
  anim.push((dt) => {
    for (let i = 0; i < CARS; i++) {
      const c = cars[i]
      c.a += c.s * dt
      const x = Math.cos(c.a) * c.r
      const z = Math.sin(c.a) * c.r
      // Heading along the tangent.
      fwd.set(-Math.sin(c.a) * Math.sign(c.s), 0, Math.cos(c.a) * Math.sign(c.s))
      q.setFromAxisAngle(up, Math.atan2(fwd.x, fwd.z))
      dummy.position.set(x, c.y, z)
      dummy.quaternion.copy(q)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      carBody.setMatrixAt(i, dummy.matrix)
      m4.makeTranslation(0, 0, -2.25)
      dummy.matrix.multiply(m4)
      carLight.setMatrixAt(i * 2, dummy.matrix)
      m4.makeTranslation(0, 0, 4.5)
      dummy.matrix.multiply(m4)
      carLight.setMatrixAt(i * 2 + 1, dummy.matrix)
    }
    carBody.instanceMatrix.needsUpdate = true
    carLight.instanceMatrix.needsUpdate = true
  })
}
