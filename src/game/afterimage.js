// Auto-dodge afterimages: when the player slips an attack, a glowing "light
// copy" of the avatar is left frozen where they stood (in the exact pose of
// that frame) and fades out while they sidestep away, so the bolt flies
// through the ghost. Also used for the dash trail.
//
// Cheap by design (mobile): a small pool of avatar clones is built once per
// avatar change (not per dodge), every clone uses one shared-type unlit
// additive material (no lights, no shadows, no depth writes), hidden clones
// cost nothing, and a snapshot only copies local transforms node-to-node.
// Pool size follows the graphics preset's particle budget.
//
// The look (one small shader patch on MeshBasicMaterial, shared program):
// a hollow hologram (fresnel rim bright, core see-through) with scrolling
// scanlines, a white-hot flash when it pops, a motion smear (back-facing
// vertices stretched into streaks opposite the run, so the clone looks like
// it is still tearing away at speed) and a noisy dissolve with glowing edges
// as it fades.
import { AdditiveBlending, Color, Group, MeshBasicMaterial, Vector3 } from 'three'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { AFTERIMAGE, MOVES, STORM_DODGE } from '../config.js'
import { impulse, player } from '../player.js'
import { sfx } from './audio.js'
import { burst, fxBudget, popup, puff, ring } from './fx.js'

let scene = null
let source = null // the live avatar root
let dirty = false
let dirtyT = 0
const ghosts = [] // { root (wrapper), clone, pairs: [[src, dst]], mat, t, dur, live }
let next = 0
let streak = 0
let streakT = 0
let lastDodge = -1
let trailT = 0
let trailLeft = 0
let trailColor = '#22e6ff'
let now = 0
const tmpColor = new Color()
const side = new Vector3()
const vel = new Vector3() // smoothed avatar velocity (m/s), from renderPosition
const lastPos = new Vector3()
let hasLast = false
let trailIndex = 0
const anchor = { x: 0, z: 0, t: -1, set: false, flip: false } // the spot the dodges weave around
const PAD_DRIFT = 2.5 // m from a pad's centre before the dodge steers you back
const uClock = { value: 0 } // shared by every ghost material

const GHOST_VERT_PARS = /* glsl */ `
uniform vec3 uSmear;
varying vec3 vGN;
varying vec3 vGV;
varying vec3 vGW;
varying float vGS;
float gHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
`
const GHOST_VERT = /* glsl */ `
#ifdef USE_SKINNING
  vec3 gObjN = objectNormal;
#else
  vec3 gObjN = normal;
#endif
vec4 gWorld = modelMatrix * vec4(transformed, 1.0);
vec3 gWN = normalize(mat3(modelMatrix) * gObjN);
float gLen = length(uSmear);
vGS = 0.0;
if (gLen > 1e-4) {
  // Back-facing vertices stream out behind; a per-vertex hash makes strands.
  float face = max(0.0, dot(gWN, uSmear / gLen));
  float strand = 0.35 + 0.65 * gHash(floor(transformed * 18.0));
  vGS = face * strand;
  gWorld.xyz += uSmear * vGS;
}
vec4 mvPosition = viewMatrix * gWorld;
gl_Position = projectionMatrix * mvPosition;
vGN = normalize(mat3(viewMatrix) * gWN);
vGV = -mvPosition.xyz;
vGW = gWorld.xyz;
`
const GHOST_FRAG_PARS = /* glsl */ `
uniform float uFade;
uniform float uFlash;
uniform float uClock;
varying vec3 vGN;
varying vec3 vGV;
varying vec3 vGW;
varying float vGS;
float gH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gH(i), gH(i + vec3(1,0,0)), f.x), mix(gH(i + vec3(0,1,0)), gH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gH(i + vec3(0,0,1)), gH(i + vec3(1,0,1)), f.x), mix(gH(i + vec3(0,1,1)), gH(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`
const GHOST_FRAG = /* glsl */ `
float gRim = pow(1.0 - abs(dot(normalize(vGN), normalize(vGV))), 1.7);
// Dissolve: noise eats the clone from the moment it starts fading.
float gN = gNoise(vGW * 7.0) * 0.7 + gNoise(vGW * 19.0) * 0.3;
float gCut = smoothstep(0.3, 1.0, uFade);
if (gN < gCut) discard;
float gEdge = 1.0 - smoothstep(0.0, 0.09, gN - gCut);
gEdge *= step(0.001, gCut);
float gScan = 0.72 + 0.28 * sin(vGW.y * 55.0 - uClock * 24.0);
vec3 gCol = diffuseColor.rgb * (0.65 + 1.5 * gRim) * gScan;
gCol += vec3(1.0) * (uFlash * (0.35 + 0.65 * (1.0 - gRim)) + gEdge * 1.4);
gCol *= 1.0 - 0.55 * vGS; // streaks thin out toward their tips
outgoingLight = gCol;
diffuseColor.a *= clamp(0.5 + 0.8 * gRim + gEdge + uFlash * 0.5, 0.0, 1.0) * (1.0 - 0.5 * vGS);
`

function ghostMaterial() {
  const mat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false })
  const u = { uSmear: { value: new Vector3() }, uFade: { value: 0 }, uFlash: { value: 0 }, uClock }
  mat.userData.u = u
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + GHOST_VERT_PARS)
      .replace('#include <project_vertex>', GHOST_VERT)
      .replace('#include <worldpos_vertex>', '')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GHOST_FRAG_PARS)
      .replace('#include <opaque_fragment>', GHOST_FRAG + '\n#include <opaque_fragment>')
  }
  mat.customProgramCacheKey = () => 'afterimage-ghost-v2'
  return mat
}

export function initAfterimages(s) {
  scene = s
}

// Call whenever the avatar is replaced or re-dressed (forms, accessories).
// The pool is rebuilt a moment later, once things settle, never mid-dodge.
export function setAfterimageSource(avatar) {
  source = avatar
  dirty = true
  dirtyT = 0.4
}

function poolSize() {
  const b = fxBudget()
  return b >= 1 ? AFTERIMAGE.pool.high : b >= 0.6 ? AFTERIMAGE.pool.medium : AFTERIMAGE.pool.low
}

function disposeGhosts() {
  for (const g of ghosts) {
    scene.remove(g.root)
    g.mat.dispose()
  }
  ghosts.length = 0
}

// Clones the avatar without its userData. three deep-copies userData through
// JSON, and the avatar's holds live objects (the character kit's outfit,
// forms.js's original materials) that throw or cost a lot to serialize.
// Ghosts never read it.
function cloneBare(root) {
  const held = []
  root.traverse((o) => {
    held.push([o, o.userData])
    o.userData = {}
  })
  try {
    return cloneSkeleton(root)
  } finally {
    for (const [o, data] of held) o.userData = data
  }
}

function build() {
  dirty = false
  disposeGhosts()
  if (!source || !scene) return
  const n = poolSize()
  for (let i = 0; i < n; i++) {
    const clone = cloneBare(source)
    const mat = ghostMaterial()
    clone.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.material = mat // geometry stays shared with the avatar
        o.castShadow = o.receiveShadow = false
        o.frustumCulled = false
        o.renderOrder = 3
      } else if (o.isSprite || o.isPoints || o.isLine) o.visible = false
    })
    // Matching nodes in traversal order (the clone keeps the structure).
    const src = []
    const dst = []
    source.traverse((o) => src.push(o))
    clone.traverse((o) => dst.push(o))
    const pairs = []
    for (let k = 0; k < Math.min(src.length, dst.length); k++) pairs.push([src[k], dst[k]])
    const root = new Group()
    root.add(clone)
    root.visible = false
    root.matrixAutoUpdate = false // set once per snapshot
    scene.add(root)
    ghosts.push({ root, clone, pairs, mat, t: 0, dur: 1, live: false, color: new Color(), rise: 0 })
  }
  // Warm the shader once (invisible) so the first dodge does not hitch.
  if (ghosts[0]) {
    ghosts[0].root.visible = true
    ghosts[0].mat.opacity = 0
    ghosts[0].t = 0
    ghosts[0].dur = 0.05
    ghosts[0].live = true
    ghosts[0].warm = true
  }
}

// Freeze a ghost in the avatar's current pose and place. `smear` (world m):
// how far its back side streaks out (null = opposite the current velocity).
function snapshot(color, dur, intensity = 1, smear = null) {
  if (!source || !ghosts.length || !source.parent || !source.parent.visible) return null
  const g = ghosts[next++ % ghosts.length]
  for (const [s, d] of g.pairs) {
    d.position.copy(s.position)
    d.quaternion.copy(s.quaternion)
    d.scale.copy(s.scale)
    d.visible = s.visible
  }
  source.parent.updateMatrixWorld()
  g.root.matrix.copy(source.parent.matrixWorld)
  g.root.matrixWorldNeedsUpdate = true
  g.root.visible = true
  g.color.set(color).multiplyScalar(intensity)
  g.mat.color.copy(g.color)
  g.mat.opacity = AFTERIMAGE.opacity
  const u = g.mat.userData.u
  if (smear) u.uSmear.value.copy(smear)
  else {
    u.uSmear.value.copy(vel).multiplyScalar(-AFTERIMAGE.smearTime)
    const len = u.uSmear.value.length()
    if (len > AFTERIMAGE.smearMax) u.uSmear.value.multiplyScalar(AFTERIMAGE.smearMax / len)
  }
  g.smear0 = g.smear0 || new Vector3()
  g.smear0.copy(u.uSmear.value)
  u.uFade.value = 0
  u.uFlash.value = 1
  g.t = 0
  g.dur = dur
  g.live = true
  g.warm = false
  g.follow = 0 // share of the player's run the ghost keeps (storm: stays in view)
  return g
}

// The dash trail: a few ghosts dropped along the dash.
export function afterimageTrail(color = '#22e6ff', time = 0.17) {
  if (trailLeft <= 0) trailIndex = 0
  trailColor = color
  trailLeft = Math.max(trailLeft, time)
  trailT = 0
}

// The automatic dodge: sidestep the attack, leave a light copy behind.
// `attack` has vel (bolt) / dir (beam) / r (halo ring). `home` ({x, z}, optional):
// sidestep toward it, so a training pad's auto dodges never walk you off the pad.
//
// Standing still, the slips alternate left / right around the spot you stood
// on (the anchor): anchor -> one side -> back -> other side -> back..., so a
// long streak never moves you more than one sidestep. Moving with the stick,
// the slip leans the way you are already going (never fights the stick).
//
// opts.style 'storm' (the Bullet Storm, chase cam looking down the corridor):
// a sideways slip is invisible from behind while running, so the dodge is a
// hop the bolt passes under, and the frozen copy stays in the bolt's path and
// keeps pace with the run (`STORM_DODGE.follow`) so it is always on screen.
export function autoDodge(attack, label = 'DODGE!', home = null, opts = null) {
  if (opts?.style === 'storm') return stormDodge(attack, label)
  const p = player.renderPosition
  streak = now - lastDodge < AFTERIMAGE.streakWindow ? streak + 1 : 1
  lastDodge = now
  streakT = AFTERIMAGE.streakWindow
  const hue = AFTERIMAGE.colors[(streak - 1) % AFTERIMAGE.colors.length]
  // Several bolts in the same instant: one move, one ghost.
  const fresh = now - (autoDodge.lastMove ?? -1) > AFTERIMAGE.minGap
  if (fresh) {
    autoDodge.lastMove = now
    const g = snapshot(hue, AFTERIMAGE.life, 1.6)
    if (attack?.r !== undefined) {
      player.velocity.y = Math.max(player.velocity.y, 8) // hop the ring
    } else {
      const v = attack?.vel ?? attack?.dir
      if (v) side.set(-v.z, 0, v.x)
      else side.set(Math.cos(player.facing), 0, -Math.sin(player.facing))
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
      side.normalize()
      const pp = player.position
      const along = side.x * player.velocity.x + side.z * player.velocity.z
      const moving = player.velocity.x * player.velocity.x + player.velocity.z * player.velocity.z > 1
      const hx = home ? home.x - pp.x : 0
      const hz = home ? home.z - pp.z : 0
      // A new anchor after a pause, after walking away, or the first time.
      const ax = pp.x - anchor.x
      const az = pp.z - anchor.z
      if (!anchor.set || moving || now - anchor.t > AFTERIMAGE.anchorReset || ax * ax + az * az > AFTERIMAGE.anchorRadius ** 2) {
        anchor.x = pp.x
        anchor.z = pp.z
        anchor.set = true
        anchor.flip = Math.random() < 0.5
      }
      anchor.t = now
      const off = side.x * (pp.x - anchor.x) + side.z * (pp.z - anchor.z) // where we are across the line of fire
      if (home && hx * hx + hz * hz > PAD_DRIFT * PAD_DRIFT) {
        if (side.x * hx + side.z * hz < 0) side.multiplyScalar(-1) // back toward the pad centre
      } else if (moving) {
        if (along < 0) side.multiplyScalar(-1)
      } else if (Math.abs(off) > 0.1) {
        if (off > 0) side.multiplyScalar(-1) // off to one side: slip back to the anchor
      } else {
        anchor.flip = !anchor.flip // on the anchor: alternate left / right
        if (anchor.flip) side.multiplyScalar(-1)
      }
      const s = MOVES.autoSidestep
      impulse(side.x * s, side.z * s, MOVES.autoSidestepTime, false, true)
      // The frozen copy streaks toward where you went: a zip, not a fade.
      if (g) {
        g.mat.userData.u.uSmear.value.copy(side).multiplyScalar(AFTERIMAGE.dodgeSmear)
        g.smear0.copy(g.mat.userData.u.uSmear.value)
      }
      trailIndex = 0
      afterimageTrail(hue, MOVES.autoSidestepTime + 0.03)
    }
    const at = { x: p.x, y: p.y + 1, z: p.z }
    burst(at, hue, 14, { speed: 5, up: 1.2, life: 0.45, size: 0.45, gravity: -2 })
    burst(at, '#ffffff', 6, { speed: 2.5, up: 0.6, life: 0.3, size: 0.7, gravity: 0 })
    ring({ x: p.x, y: p.y, z: p.z }, hue, 2.2, 0.35, 0.4, 2)
    sfx.afterimage(streak)
  }
  const word = streak >= 3 ? `${label} x${streak}` : label
  popup({ x: p.x, y: p.y + 2.8, z: p.z }, word, 'word', 0.6)
}

const boltAt = new Vector3()
function streakStats() {
  streak = now - lastDodge < AFTERIMAGE.streakWindow ? streak + 1 : 1
  lastDodge = now
  streakT = AFTERIMAGE.streakWindow
  return AFTERIMAGE.colors[(streak - 1) % AFTERIMAGE.colors.length]
}
// The bolt's flash where it tears through the copy.
function boltSparks(attack, hue) {
  if (!attack?.pos) return
  boltAt.copy(attack.pos)
  burst(boltAt, '#ffffff', 8, { speed: 6, up: 0.5, life: 0.3, size: 0.55, gravity: 0, dir: side.copy(attack.vel ?? side.set(0, 0, 0)).normalize() })
  burst(boltAt, hue, 10, { speed: 4, up: 1, life: 0.4, size: 0.45, gravity: -1 })
}

let stormFlip = false
function stormDodge(attack, label) {
  const S = STORM_DODGE
  const p = player.renderPosition
  const hue = streakStats()
  if (now - (autoDodge.lastMove ?? -1) > AFTERIMAGE.minGap) {
    autoDodge.lastMove = now
    const g = snapshot(hue, S.life, 1.9)
    if (g) {
      g.follow = S.follow
      // Streak straight up toward where you hopped.
      g.mat.userData.u.uSmear.value.set(0, S.smearUp, 0)
      g.smear0.copy(g.mat.userData.u.uSmear.value)
    }
    player.velocity.y = Math.max(player.velocity.y, player.grounded ? S.hop : S.airHop)
    // Plus a slip across the screen (the chase cam's right axis), weaving
    // left / right and never toward the corridor wall, so the copy and you
    // separate on screen even while running straight ahead.
    side.set(-Math.cos(player.facing), 0, Math.sin(player.facing))
    const pp = player.position
    // Weave: alternate sides; once off-centre, the next slip heads back in.
    const wantPlus = Math.abs(pp.x) > S.slipLimit * 0.35 ? pp.x < 0 : !stormFlip
    if (side.x > 0 !== wantPlus) side.multiplyScalar(-1)
    stormFlip = side.x > 0
    impulse(player.velocity.x + side.x * S.slip, player.velocity.z + side.z * S.slip, S.slipTime, false)
    trailIndex = 0
    afterimageTrail(hue, S.trail)
    burst({ x: p.x, y: p.y + 1, z: p.z }, hue, 18, { speed: 6, up: 1.5, life: 0.5, size: 0.5, gravity: -2 })
    burst({ x: p.x, y: p.y + 1, z: p.z }, '#ffffff', 8, { speed: 3, up: 0.8, life: 0.3, size: 0.75, gravity: 0 })
    ring({ x: p.x, y: p.y, z: p.z }, hue, 2.8, 0.4, 0.4, 2.4)
    sfx.afterimage(streak)
  }
  boltSparks(attack, hue)
  popup({ x: p.x, y: p.y + 2.8, z: p.z }, streak >= 3 ? `${label} x${streak}` : label, 'word', 0.7)
}

// A bolt that only grazed past (you were moving and it missed on its own):
// no move, but still a copy at the spot it crossed and a CLOSE! call, so the
// storm reads as dodging whether you stand, walk or run.
export function nearMiss(attack) {
  const S = STORM_DODGE
  if (now - (autoDodge.lastMove ?? -1) < AFTERIMAGE.minGap) return
  autoDodge.lastMove = now
  const hue = streakStats()
  const g = snapshot(hue, S.nearLife, 1.4)
  if (g) g.follow = S.follow
  boltSparks(attack, hue)
  const p = player.renderPosition
  ring({ x: p.x, y: p.y, z: p.z }, hue, 1.8, 0.3, 0.3, 1.8)
  sfx.afterimage(streak)
  popup({ x: p.x, y: p.y + 2.8, z: p.z }, streak >= 3 ? `CLOSE! x${streak}` : 'CLOSE!', 'word', 0.6)
}

export function updateAfterimages(dt) {
  now += dt
  if (dirty) {
    dirtyT -= dt
    if (dirtyT <= 0 && !ghosts.some((g) => g.live && !g.warm)) build()
  }
  uClock.value = now
  // Smoothed velocity for the smear (renderPosition is what is drawn).
  const rp = player.renderPosition
  if (hasLast && dt > 0) {
    const a = Math.min(1, dt * 25)
    vel.x += ((rp.x - lastPos.x) / dt - vel.x) * a
    vel.y += ((rp.y - lastPos.y) / dt - vel.y) * a
    vel.z += ((rp.z - lastPos.z) / dt - vel.z) * a
    if (vel.lengthSq() > 2500) vel.set(0, 0, 0) // teleport / respawn
  }
  lastPos.set(rp.x, rp.y, rp.z)
  hasLast = true
  if (streakT > 0) streakT -= dt
  else streak = 0
  // Dash / sidestep trail: a ghost every `trailGap` s.
  if (trailLeft > 0) {
    trailLeft -= dt
    trailT -= dt
    if (trailT <= 0) {
      trailT = AFTERIMAGE.trailGap
      // Each ghost along the trail shifts hue a little: a spectrum smear.
      tmpColor.set(trailColor).offsetHSL(trailIndex++ * AFTERIMAGE.trailHueStep, 0, 0)
      snapshot(tmpColor, AFTERIMAGE.trailLife, 1.1)
      const p = player.renderPosition
      puff({ x: p.x, y: p.y + 0.9, z: p.z }, trailColor, 1, 0.3, 0)
    }
  }
  for (const g of ghosts) {
    if (!g.live) continue
    g.t += dt
    const k = g.t / g.dur
    if (k >= 1) {
      g.live = false
      g.root.visible = false
      continue
    }
    if (g.warm) continue
    if (g.follow > 0) {
      // Keep pace with the run (horizontal only) so the copy stays in frame.
      g.root.matrix.elements[12] += vel.x * g.follow * dt
      g.root.matrix.elements[14] += vel.z * g.follow * dt
      g.root.matrixWorldNeedsUpdate = true
    }
    // White-hot pop, then fade and dissolve; the smear stretches a touch
    // further in the first instant, then relaxes.
    const fade = 1 - k
    const u = g.mat.userData.u
    g.mat.opacity = AFTERIMAGE.opacity * (0.35 + 0.65 * fade)
    u.uFade.value = k
    u.uFlash.value = Math.max(0, 1 - k * 5) ** 2
    u.uSmear.value.copy(g.smear0).multiplyScalar(1 + 0.4 * Math.sin(Math.min(1, k * 3) * Math.PI) - 0.5 * k)
    tmpColor.copy(g.color).multiplyScalar(0.6 + 0.6 * fade)
    g.mat.color.copy(tmpColor)
  }
}

// Rebuild the pool for the current avatar (e.g. the graphics preset changed).
export function refreshAfterimages() {
  if (source) setAfterimageSource(source)
}
