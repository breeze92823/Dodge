// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'dodge' // slug registered on bloxity.io
export const GAME_TITLE = 'Dodge'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The ground (world.js): one convex slab of land in a sea. The shoreline sweeps from
// the front edge (-Z) back toward +Z on both wings.
export const BEACH = {
  front: -46, // z of the shoreline at the front edge
  back: 90, // z of the back edge
  halfWidth: 75, // x extent of the wings
  wingZ: 24, // z of the shoreline at the far left/right ends
  gateEdge: 21.5, // half-width of the straight shoreline at the front edge
  depth: 4, // slab thickness above the sea floor
  tile: 18, // m per sand texture tile
  fenceHeight: 3, // invisible wall around the sand so nobody walks into the sea
}
export const WATER = { level: -0.6, size: 1400, color: '#12a9e6', shallow: '#7ff0ff' }
export const SPAWN = { x: 0, y: 0.05, z: 12 }
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 10, // m/s
  sprintSpeed: 14, // m/s (Shift is Dash now; kept for the camera's speed framing)
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 70, far: 420 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  // Neon dusk over the lego city (the reference's pink-orange haze under a violet sky).
  day: {
    zenith: '#1b0d44',
    horizon: '#ff7a8a',
    sunColor: '#ffb48a',
    sunIntensity: 1.9,
    sunElevation: 24,
    sunAzimuth: 150,
    hemiSky: '#a77cff',
    hemiGround: '#3a1450',
    hemiIntensity: 1.05,
    envIntensity: 0.55,
    lampIntensity: 0,
    stars: 0.25,
    exposure: 1.0,
  },
  night: {
    zenith: '#05031a',
    horizon: '#3a1a6a',
    sunColor: '#a98cff', // the moon
    sunIntensity: 0.6,
    sunElevation: 38,
    sunAzimuth: -60,
    hemiSky: '#5a3cae',
    hemiGround: '#140a22',
    hemiIntensity: 0.7,
    envIntensity: 0.35,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.2,
  },
}
export const LIGHT = {
  shadowRange: 40, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.75, radius: 0.4, threshold: 1.25 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.2, plainMax: 1.15 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.1,
  far: 1200,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
  master_volume: { def: '80', type: 'number', min: 0, max: 100 },
  music_volume: { def: '80', type: 'number', min: 0, max: 100 },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// =============================================================================
// Dodge: the game (src/game/). Train on turret pads to grow Dodge, run The Run
// for Wins, spend Wins on power-ups / evolves / pods. Per the project rules
// nothing is ever sold for premium currency: every price below is in Wins.
// =============================================================================
// Server saves (net.js): sent this many s after the last change, at most saveMaxWait s after the first.
export const NET = { saveDebounce: 2, saveMaxWait: 10, poseEvery: 0.1 }
// Boxity platform (bloxity.js). Boards are shown on the game page; the backend reports the scores
// (ids match its BOXITY_BOARDS and the saved keys). `PARTY_MAX` = players one room holds.
export const BOXITY_BOARDS = [
  { id: 'wins', label: 'Wins', format: 'compact' },
  { id: 'rebirths', label: 'Rebirths' },
  { id: 'level', label: 'Level' },
]
export const PARTY_MAX = 50
// The game's own sign-in / friends / invite / avatar-editor window (game/social.js). Boxity's
// publishing rules forbid these inside its portal (it draws them itself), so by default they show
// only when the game runs outside it. 'always' shows them in the portal too (fails Boxity's audit);
// 'never' hides them.
export const SOCIAL_BUTTONS = 'standalone'
export const AD_REWARD = { boost: 'dodge2x', minutes: 5, name: '2x Dodge' } // watch-an-ad boost
// Other players (game/remotePlayers.js): distances in m; looks load within dressDist; phones draw fewer.
export const REMOTE = { max: 40, maxMobile: 14, drawDist: 220, dressDist: 80, animateDist: 90, follow: 12, snap: 10, tagY: 2.35, tagHeight: 0.42, bubbleY: 2.7, petDist: 60, petDistMobile: 25 }
export const NEON_COLORS = { pink: '#ff2bd6', cyan: '#22e6ff', yellow: '#ffe23a', green: '#3dff6a', orange: '#ff8a1f', purple: '#a35bff', red: '#ff3b5c', white: '#ffffff' }

// --- Hub layout (hub.js). +X east, +Z south; spawn faces north (-Z) toward The Run.
export const HUB = {
  halfX: 66, // plaza walls
  halfZ: 62,
  wallHeight: 3.2,
  gateHalf: 8, // the opening in the north wall that leads into The Run
  floorTile: 8, // m per floor texture tile (2x2 checker squares, 16x16 studs)
  cityRadius: [92, 190], // ring the skyline buildings stand in
  interactRange: 3.6,
}

// Training pads: stand on one and its turret attacks you; every attack you avoid
// pays Dodge = (1 + power-up) x pad mult x your multipliers.
// kind: bolt (aimed shot), twin (two shots), rocket (slow homing, splash),
// gatling (burst spread), rail (telegraphed beam), halo (ground ring: jump it).
export const PADS = [
  { id: 'street', name: 'Street Drone', mult: 3, rebirths: 0, color: '#3dff6a', kind: 'bolt', x: 34, z: 15, turret: [50, 15], interval: 1.15, speed: 15 },
  { id: 'twin', name: 'Twin Gunner', mult: 6, rebirths: 1, color: '#ffe23a', kind: 'twin', x: 34, z: 0, turret: [50, 0], interval: 1.05, speed: 17 },
  { id: 'rocket', name: 'Rocket Cannon', mult: 12, rebirths: 3, color: '#ff8a1f', kind: 'rocket', x: 34, z: -15, turret: [50, -15], interval: 1.7, speed: 11 },
  { id: 'gatling', name: 'Gatling', mult: 24, rebirths: 5, color: '#ff3b5c', kind: 'gatling', x: -15, z: 40, turret: [-15, 55], interval: 1.9, speed: 21 },
  { id: 'rail', name: 'Rail Drone', mult: 48, rebirths: 7, color: '#22e6ff', kind: 'rail', x: 0, z: 40, turret: [0, 55], interval: 2.1, speed: 0 },
  { id: 'halo', name: 'Plasma Halo', mult: 96, rebirths: 9, color: '#ff2bd6', kind: 'halo', x: 15, z: 40, turret: [15, 55], interval: 2.3, speed: 9 },
]
export const PAD_HALF = 4 // pads are 8 x 8 m
// Auto-train: knocked off a pad without steering, you walk back (m/s; up to `range` m past the edge).
export const TRAIN_RETURN = { speed: 7, range: 8 }
// Dodge paid per avoided attack, relative to a single bolt.
export const ATTACK_WORTH = { bolt: 1, twin: 1, rocket: 2.2, gatling: 0.7, rail: 3, halo: 3.2, run: 0.5 }
export const PARRY_BONUS = 2 // a bolt punched out of the air pays double

// Power-ups (the Ripperdoc's chips): +N base Dodge per avoided attack.
export const POWER_UPS = [
  { id: 'mk0', name: 'Mk-0', bonus: 1, price: 0, color: '#3dff6a' },
  { id: 'viper', name: 'Viper', bonus: 2, price: 180, color: '#9dff3a' },
  { id: 'volt', name: 'Volt', bonus: 3, price: 390, color: '#ffd23a' },
  { id: 'ember', name: 'Ember', bonus: 5, price: 780, color: '#ff8a1f' },
  { id: 'neon', name: 'Neon', bonus: 8, price: 1700, color: '#ff2bd6' },
  { id: 'cobalt', name: 'Cobalt', bonus: 12, price: 3300, color: '#3a7bff' },
  { id: 'glacier', name: 'Glacier', bonus: 18, price: 6000, color: '#7fe8ff' },
  { id: 'wraith', name: 'Wraith', bonus: 27, price: 11500, color: '#22e6ff' },
  { id: 'sovereign', name: 'Sovereign', bonus: 40, price: 22500, color: '#ffc21a' },
  { id: 'apex', name: 'Apex', bonus: 60, price: 45000, color: '#ff3b5c' },
]

// Evolve: nothing resets. Needs a level and spends Wins. `skip` pays extra Wins
// instead of the level requirement (the reference's premium skip, in Wins).
export const EVOLVES = [
  { name: 'No implants', dodge: 1, wins: 1, level: 0, cost: 0 },
  { name: 'Gorilla Arms', dodge: 2, wins: 1.5, level: 6, cost: 6, ability: 'shock_pulse' },
  { name: 'Mantis Blades', dodge: 3, wins: 2, level: 10, cost: 40, ability: 'mantis_dash' },
  { name: 'Optic Visor', dodge: 4, wins: 2.5, level: 15, cost: 150, ability: 'holo_decoy' },
  { name: 'Subdermal Armor', dodge: 5, wins: 3, level: 20, cost: 400, ability: 'overclock' },
  { name: 'Cyber Spine', dodge: 6.5, wins: 3.5, level: 26, cost: 1000, ability: 'piston_punch' },
  { name: 'Kiroshi Legs', dodge: 8, wins: 4, level: 32, cost: 2500, ability: 'triple_strike' },
  { name: 'Reflex Booster', dodge: 10, wins: 4.5, level: 38, cost: 6000 },
  { name: 'Chrome Core', dodge: 12.5, wins: 5, level: 45, cost: 15000 },
  { name: 'Neural Link', dodge: 15, wins: 5.5, level: 52, cost: 35000 },
  { name: 'Plasma Heart', dodge: 18, wins: 6, level: 60, cost: 80000 },
  { name: 'Titan Frame', dodge: 22, wins: 7, level: 68, cost: 180000 },
  { name: 'Apex Chassis', dodge: 27, wins: 8, level: 76, cost: 400000 },
]
export const EVOLVE_SKIP = { mult: 3, add: 60 } // skip price = cost x mult + add

// Skill-button abilities (E). Unlocked by evolve; Double Punch is the default.
export const ABILITIES = [
  { id: 'double_punch', name: 'Double Punch', evolve: 0, cooldown: 2.5, energy: 15 },
  { id: 'shock_pulse', name: 'Shock Pulse', evolve: 1, cooldown: 6, energy: 30 },
  { id: 'mantis_dash', name: 'Mantis Dash', evolve: 2, cooldown: 5, energy: 25 },
  { id: 'holo_decoy', name: 'Holo Decoy', evolve: 3, cooldown: 10, energy: 35 },
  { id: 'overclock', name: 'Overclock', evolve: 4, cooldown: 14, energy: 40 },
  { id: 'piston_punch', name: 'Piston Punch', evolve: 5, cooldown: 5, energy: 30 },
  { id: 'triple_strike', name: 'Triple Strike', evolve: 6, cooldown: 4, energy: 30 },
]
// Built-in moves: Punch (F), Slide (C), Dash (Shift).
export const MOVES = {
  punch: { cooldown: 0.42, energy: 4, reach: 1.7, radius: 1.5 },
  slide: { cooldown: 0.9, energy: 14, speed: 17, time: 0.55 },
  dash: { cooldown: 1.1, energy: 18, speed: 30, time: 0.17, iframes: 0.26 },
  energyRegen: 22, // per s
  energyBase: 100,
  energyPerLevel: 6,
  overclockTime: 6,
  decoyTime: 4.5,
  // Training pads auto-dodge every shot for you (pads are for training; they differ by multiplier).
  // AUTO (Q / button) is auto-punch: turns to and punches a thug in reach.
  autoPunchRange: 3.2, // m from the player a target must be for AUTO to swing at it
  // The automatic sidestep is a tiny super-speed slip, just off the line of fire:
  // autoSidestep m/s for autoSidestepTime s (= ~0.45 m).
  autoSidestep: 6.5,
  autoSidestepTime: 0.07,
}

// Auto-dodge afterimages (afterimage.js): the glowing copy left where you stood.
export const AFTERIMAGE = {
  pool: { low: 3, medium: 5, high: 8 }, // ghost clones by particle budget (Low / Medium + mobile / High+)
  life: 0.55, // s the dodge ghost takes to fade
  opacity: 0.8,
  trailGap: 0.045, // s between dash-trail ghosts
  trailLife: 0.34,
  trailHueStep: 0.035, // hue shift per ghost along a trail
  smearTime: 0.06, // s of motion each trail ghost's back side streaks over
  smearMax: 1.4, // m cap on that streak
  dodgeSmear: 0.5, // m the dodge ghost streaks toward where you sidestepped
  minGap: 0.12, // s: bolts arriving together share one sidestep + ghost
  anchorReset: 2.5, // s without a dodge before the left/right weave picks a new centre spot
  anchorRadius: 1.2, // m: further than this from the weave's spot (walked away) = new spot
  streakWindow: 1.4, // s between dodges to keep the "DODGE! xN" streak
  colors: ['#3dff9a', '#22e6ff', '#b46bff', '#ff2bd6', '#ffe23a'], // ghost tint, cycling up the streak
}

// Bullet Storm dodges (afterimage.js stormDodge / nearMiss): seen from the chase
// cam looking down the corridor, so the dodge is a hop the bolt passes under
// and the copy keeps `follow` of your run speed to stay on screen.
export const STORM_DODGE = {
  hop: 7.5, // m/s up from the ground
  airHop: 4.5, // m/s re-boost when already airborne
  life: 0.85, // s the dodge copy lasts
  nearLife: 0.5, // s for a graze (CLOSE!) copy
  follow: 0.6, // share of your run speed the copy keeps (lags behind a little, stays on screen)
  slip: 9, // m/s sideways (across the screen) during the dodge ...
  slipTime: 0.1, // ... for this long (~0.9 m)
  slipLimit: 3.2, // m from the corridor centre: slips never go further out
  smearUp: 0.9, // m the copy streaks upward toward the hop
  trail: 0.16, // s of trail copies during the hop
  near: 1.7, // m: a bolt passing this close without hitting is a graze
}

// Forms: how your implants show on the avatar. `auto` picks the best unlocked.
export const FORMS = [
  { id: 'human', name: 'Human Wear', evolve: 0 },
  { id: 'augmented', name: 'Augmented', evolve: 3 },
  { id: 'cyborg', name: 'Cyborg', evolve: 5 },
  { id: 'robot', name: 'Robot', evolve: 8 },
  { id: 'gold', name: 'Gold', evolve: 12 },
]

// Rebirth: costs (and resets) Dodge, raises the Dodge multiplier forever and unlocks pads.
export const REBIRTH = { costBase: 10000, costGrowth: 5, multStep: 0.75 }

// Levels come from XP: (1 + log2 pad mult) x the attack's worth per avoided attack,
// so XP follows the pad's payout (a Gatling burst no longer out-levels the Halo).
export const LEVELS = { xpBase: 10, xpQuad: 2.5, multStep: 0.012 }

// The Run: the game lane north of the hub gate. 10 zones, each a chain of
// acts; built so far: Zone 1 (Car Vaults) and Zone 2 (Mind the Gap), Act 1.
// Positions are lane coordinates: z runs north (toward -Z) from the gate at
// `startZ`, `y` is the floor height of each section (the lane steps up a
// little at every gate). The zones sit end to end along one lane.
// Every zone opens with the Bullet Storm, then the guard arenas:
//  - green pad: checkpoint + starts the Bullet Storm act.
//  - storm: a corridor of wall turrets firing across; bolts that would hit are
//    evaded by your Dodge vs the act's recommended Dodge (`rec`): at or above
//    rec every shot is dodged, below it a chance that falls off (RUN.evade).
//    Thug shots use the same rule against the zone's rec. `gaps` are holes in
//    the corridor floor (jump them; falling in costs RUN.fallCost of the pool
//    and puts you back on the near lip).
//  - arenas (after the storm): Street Thugs (+ Rooftop Snipers) attack in
//    waves; clearing one sinks its hazard gate. A `storm` gate closes the
//    storm's end until you reach it (its snipers fire down the corridor).
//  - claim pad (beside the lane at each zone's end): clearing a zone adds its
//    Wins to your "unclaimed" pile. Stand on a claim pad to bank the pile and
//    the chips you carry (ends the run), or push on into the next zone and
//    risk them: knocked out = all unclaimed Wins and carried chips lost.
// The "DODGES" bar is the lane health pool: max = poolBase + Dodge x poolPerDodge,
// every hit costs hitBase + rec x hitPerRec.
export const RUN = {
  evade: { pow: 1.6, max: 0.85, min: 0.03 }, // Dodge below rec: chance = max * (Dodge/rec)^pow
  startZ: -64, // the gate line; the lane runs toward -Z
  zones: 20,
  recBase: 95, // a zone's recommended Dodge (its hardest act) ...
  recGrowth: 4.2, // ... x this per zone
  winsBase: 3,
  winsExp: 1.55,
  poolBase: 100,
  poolPerDodge: 0.1,
  hitBase: 16,
  hitPerRec: 0.02,
  fallCost: 0.12, // share of the max pool a fall into a gap costs
  zoneHeal: 0.35, // share of the max pool a cleared zone gives back
  regen: 0, // pool per s while in the lane (none: the pool refills at the hub)
  punchBase: 8, // punch damage = (punchBase + Dodge x punchPerDodge) x move power
  punchPerDodge: 0.011,
  comboWindow: 1.6, // s between hits to keep the "N HITS" combo
  gateHeight: 1.6,
}

// The 20 zones (Act 1 of each), generated from ZONE_SPECS into lane
// coordinates by `laneZones()`: every zone = entry (big floor number) -> green
// pad -> Bullet Storm corridor -> storm gate -> Arena A -> gate -> Arena B ->
// gate -> claim pad (beside the lane, which goes on into the next zone).
// Difficulty grows exponentially: guards' rec x3.2 per zone (Zone 6 = 13.4K,
// Zone 7 = 43K, Zone 20 = 158B), the storm's rec x2.3 per zone, thug HP with the rec, more
// and nastier gunners, faster turrets, and each zone adds its own obstacles.
//
// Obstacles (`obs`, placed in the storm corridor at `f` = 0..1 along it, or in
// an arena with `in: 'arenaA'`):
//  gap      { len }            a hole across the floor: jump it
//  wallrun  { len, side }      a long hole with a blue stud wall on one side:
//                              jump at the wall and run along it (WALL)
//  wallhop  { len }            a hole between two offset walls: run one, wall-jump to the other
//  sweeper  { n, speed }       red blocks sliding across the lane: jump them
//  spinner  { speed, high }    a bar sweeping round at ankle height (jump) / head height (slide)
//  crusher  { n, every }       pistons that slam down after a red warning ring
//  laser    { n, high, pulse } beams across the lane: low = jump, high = slide, pulse = time it
//  conveyor { len, speed }     a belt that pushes you back toward the start
//  lift     { len, n }         a hole crossed on hover platforms that slide side to side
//  bridge   { len, w }         a narrow walkway over the drop
// Storm `fire`: turret attacks mixed in the corridor: bolt | rocket | rail | halo.
// Waves: t = Street Thugs, s = Rooftop Snipers (the first wave's snipers hold the
// storm gate and fire down the corridor), b = Enforcers, k = the Kingpin.
export const ZONE_SPECS = [
  { name: 'Car Vaults', storm: 64, fire: ['bolt'], obs: [], waves: [{ t: 3 }, { t: 3 }] },
  { name: 'Mind the Gap', storm: 72, fire: ['bolt'], obs: [{ type: 'gap', f: 0.25, len: 3.5 }, { type: 'gap', f: 0.55, len: 4 }, { type: 'gap', f: 0.8, len: 4 }], waves: [{ s: 3, t: 3 }, { t: 4, s: 2 }] },
  { name: 'Laser Alley', storm: 72, fire: ['bolt', 'bolt', 'rocket'], obs: [{ type: 'laser', f: 0.3, n: 3 }, { type: 'gap', f: 0.55, len: 4 }, { type: 'laser', f: 0.8, n: 3, pulse: true }], waves: [{ t: 4, s: 1 }, { t: 4, s: 2 }] },
  { name: 'Rotor Yard', storm: 76, fire: ['bolt', 'rocket'], obs: [{ type: 'spinner', f: 0.28, speed: 1.6 }, { type: 'gap', f: 0.5, len: 4.5 }, { type: 'spinner', f: 0.75, speed: 2 }], waves: [{ s: 2, t: 3 }, { t: 4, s: 2 }], arena: [{ type: 'spinner', in: 'arenaB', speed: 1.2 }] },
  { name: 'Crusher Row', storm: 78, fire: ['bolt', 'rail'], obs: [{ type: 'crusher', f: 0.3, n: 3, every: 2.2 }, { type: 'gap', f: 0.52, len: 4.5 }, { type: 'crusher', f: 0.75, n: 4, every: 1.8 }], waves: [{ s: 3, t: 2 }, { t: 3, b: 1, s: 2 }] },
  { name: 'Sweepers', storm: 80, fire: ['bolt', 'rocket', 'rail'], obs: [{ type: 'sweeper', f: 0.25, n: 2, speed: 1.4 }, { type: 'gap', f: 0.48, len: 5 }, { type: 'sweeper', f: 0.72, n: 3, speed: 1.8 }], waves: [{ s: 2, t: 3 }, { t: 4, s: 2 }], arena: [{ type: 'sweeper', in: 'arenaA', n: 1, speed: 1 }, { type: 'sweeper', in: 'arenaB', n: 2, speed: 1.2 }] },
  { name: 'Shopfront Run', storm: 84, fire: ['bolt', 'rail'], obs: [{ type: 'wallrun', f: 0.3, len: 16, side: 1 }, { type: 'sweeper', f: 0.55, n: 2, speed: 1.6 }, { type: 'wallrun', f: 0.8, len: 18, side: -1 }], waves: [{ s: 3, t: 3 }, { t: 5, b: 1 }] },
  { name: 'Downtown Climb', storm: 86, fire: ['bolt', 'rocket', 'rail'], obs: [{ type: 'wallrun', f: 0.25, len: 18, side: -1 }, { type: 'laser', f: 0.5, n: 3, high: true }, { type: 'wallrun', f: 0.78, len: 20, side: 1 }], waves: [{ s: 3, t: 3 }, { t: 4, b: 1, s: 2 }] },
  { name: 'Conveyor Mall', storm: 86, fire: ['bolt', 'halo'], obs: [{ type: 'conveyor', f: 0.3, len: 18, speed: 5 }, { type: 'sweeper', f: 0.32, n: 2, speed: 1.4 }, { type: 'gap', f: 0.6, len: 5 }, { type: 'conveyor', f: 0.82, len: 14, speed: 6 }], waves: [{ s: 2, t: 4 }, { t: 4, b: 2 }], arena: [{ type: 'conveyor', in: 'arenaA', len: 12, speed: 3 }] },
  { name: 'Rail Yard', storm: 88, fire: ['rail', 'rail', 'bolt'], obs: [{ type: 'lift', f: 0.3, len: 14, n: 2 }, { type: 'crusher', f: 0.58, n: 4, every: 1.6 }, { type: 'gap', f: 0.8, len: 5.5 }], waves: [{ s: 3, t: 3 }, { t: 4, b: 2, s: 1 }] },
  { name: 'Laser Grid', storm: 88, fire: ['bolt', 'rocket', 'halo'], obs: [{ type: 'laser', f: 0.22, n: 4, pulse: true }, { type: 'laser', f: 0.45, n: 3, high: true }, { type: 'wallrun', f: 0.75, len: 20, side: 1 }], waves: [{ s: 3, t: 4 }, { t: 5, b: 1, s: 2 }], arena: [{ type: 'laser', in: 'arenaB', n: 2, pulse: true }] },
  { name: 'Sky Bridge', storm: 90, fire: ['bolt', 'rail'], obs: [{ type: 'bridge', f: 0.3, len: 20, w: 2.2 }, { type: 'sweeper', f: 0.3, n: 1, speed: 1.1 }, { type: 'bridge', f: 0.72, len: 22, w: 1.8 }], waves: [{ s: 4, t: 3 }, { t: 5, b: 2 }] },
  { name: 'Hover Lifts', storm: 92, fire: ['bolt', 'rocket', 'rail'], obs: [{ type: 'lift', f: 0.28, len: 16, n: 3 }, { type: 'spinner', f: 0.52, speed: 2.2 }, { type: 'lift', f: 0.78, len: 18, n: 3 }], waves: [{ s: 3, t: 4 }, { t: 5, b: 2, s: 1 }] },
  { name: 'Wall Hopper', storm: 94, fire: ['bolt', 'rail'], obs: [{ type: 'wallhop', f: 0.3, len: 22 }, { type: 'laser', f: 0.55, n: 3, pulse: true }, { type: 'wallhop', f: 0.8, len: 24 }], waves: [{ s: 3, t: 4 }, { t: 5, b: 2, s: 2 }] },
  { name: 'Overclock Street', storm: 96, fire: ['bolt', 'rocket', 'rail', 'halo'], obs: [{ type: 'sweeper', f: 0.2, n: 3, speed: 2.4 }, { type: 'spinner', f: 0.42, speed: 2.8 }, { type: 'crusher', f: 0.62, n: 4, every: 1.4 }, { type: 'wallrun', f: 0.84, len: 18, side: -1 }], waves: [{ s: 4, t: 4 }, { t: 6, b: 2 }] },
  { name: 'Halo District', storm: 96, fire: ['halo', 'halo', 'bolt', 'rail'], obs: [{ type: 'conveyor', f: 0.25, len: 16, speed: 6 }, { type: 'wallrun', f: 0.5, len: 20, side: 1 }, { type: 'laser', f: 0.78, n: 4, high: true }], waves: [{ s: 4, t: 4 }, { t: 5, b: 3 }], arena: [{ type: 'spinner', in: 'arenaA', speed: 1.6, high: true }] },
  { name: 'Brute Force', storm: 98, fire: ['rocket', 'rocket', 'bolt'], obs: [{ type: 'crusher', f: 0.25, n: 5, every: 1.3 }, { type: 'lift', f: 0.5, len: 18, n: 3 }, { type: 'sweeper', f: 0.78, n: 3, speed: 2.2 }], waves: [{ s: 3, b: 2, t: 2 }, { b: 4, s: 2 }] },
  { name: 'Neon Gauntlet', storm: 100, fire: ['bolt', 'rocket', 'rail', 'halo'], obs: [{ type: 'wallhop', f: 0.22, len: 24 }, { type: 'spinner', f: 0.45, speed: 3, high: true }, { type: 'bridge', f: 0.66, len: 18, w: 1.6 }, { type: 'laser', f: 0.88, n: 4, pulse: true }], waves: [{ s: 4, t: 5 }, { t: 6, b: 3 }] },
  { name: 'Blackout', storm: 102, fire: ['rail', 'rail', 'rocket', 'halo'], obs: [{ type: 'laser', f: 0.2, n: 5, pulse: true }, { type: 'wallrun', f: 0.45, len: 22, side: 1 }, { type: 'crusher', f: 0.68, n: 5, every: 1.2 }, { type: 'gap', f: 0.88, len: 6 }], waves: [{ s: 5, t: 4 }, { t: 6, b: 3, s: 2 }], dark: true },
  { name: 'The Spire', storm: 110, fire: ['bolt', 'rocket', 'rail', 'halo'], obs: [{ type: 'sweeper', f: 0.15, n: 3, speed: 2.6 }, { type: 'wallhop', f: 0.35, len: 24 }, { type: 'lift', f: 0.58, len: 18, n: 3 }, { type: 'spinner', f: 0.78, speed: 3.2 }, { type: 'wallrun', f: 0.92, len: 14, side: -1 }], waves: [{ s: 5, b: 2, t: 3 }, { k: 1, b: 2, s: 2 }] },
]

// Zone scaling (exponential).
export const ZONE_SCALE = {
  rec: (z) => Math.round(40 * 3.2 ** (z - 1)), // guards
  stormRec: (z) => Math.round(95 * 2.3 ** (z - 1)),
  wins: (z) => Math.round(3 * z * 1.12 ** (z - 1)), // added to "unclaimed" per cleared zone
  turretEvery: (z) => [Math.max(0.45, 1.0 - z * 0.03), Math.max(0.9, 1.8 - z * 0.045)], // s between a turret's shots
  turretSpeed: (z) => 13 + z * 0.7,
  thugFire: (z) => Math.max(0.55, 1 - (z - 1) * 0.025), // x THUG.fireEvery
  thugBurst: (z) => (z < 3 ? 1 + (z > 1) : z < 9 ? 2 : 3),
}

// Lane layout: section lengths (storm length per spec, stretched to fit its obstacles).
const SEC = { entry: 10, pad: 12, arenaA: 34, arenaB: 36, claim: 16 }
// Metres of lane an obstacle takes up (half = the section's half width).
function footprint(o, half) {
  if (o.type === 'sweeper') return ((o.n ?? 2) - 1) * 4.5 + 2.4
  if (o.type === 'spinner') return 2 * (half - 0.6) + 1.2
  if (o.type === 'crusher') return 6.6
  if (o.type === 'laser') return ((o.n ?? 3) - 1) * 3.6 + 1.4
  if (o.type === 'wallrun' || o.type === 'wallhop') return o.len + 4 // the wall starts 3 m before the hole
  return o.len ?? 2
}

// Builds the zone list (lane coordinates) from ZONE_SPECS.
export function laneZones() {
  let z = -64 // RUN.startZ
  return ZONE_SPECS.map((spec, i) => {
    const n = i + 1
    const sec = {}
    const add = (key, len, half, y) => {
      sec[key] = { z0: z, z1: z - len, half, y }
      z -= len
    }
    // Storm obstacles go in order of `f`, one after another with run-up between
    // them; ones at (nearly) the same `f` share a spot (a sweeper on a bridge).
    const groups = []
    for (const o of [...spec.obs].sort((a, b) => a.f - b.f)) {
      const g = groups[groups.length - 1]
      if (g && Math.abs(g.f - o.f) < 0.04) g.list.push(o)
      else groups.push({ f: o.f, list: [o] })
    }
    for (const g of groups) g.fp = Math.max(...g.list.map((o) => footprint(o, 7)))
    const used = groups.reduce((sum, g) => sum + g.fp, 0)
    const stormLen = Math.max(spec.storm, Math.ceil(16 + used + 9 * Math.max(0, groups.length - 1)))
    add('entry', SEC.entry, 7, 0)
    add('pad', SEC.pad, 8, 0)
    add('storm', stormLen, 7, 0)
    add('arenaA', SEC.arenaA, 12, 0.4)
    add('arenaB', SEC.arenaB, 12, 0.8)
    add('claim', SEC.claim, 9, 1.2)
    const S = sec
    // Waves: place gunners in rows across each arena, deeper = further in.
    const waves = spec.waves.map((w, wi) => {
      const ar = wi === 0 ? S.arenaA : S.arenaB
      const list = []
      const row = (kind, count, depth) => {
        for (let k = 0; k < count; k++) {
          const x = count === 1 ? 0 : -ar.half * 0.62 + (k * ar.half * 1.24) / (count - 1)
          list.push({ kind, x, z: ar.z0 - depth - (k % 2) * 2 })
        }
      }
      if (w.s) row('sniper', w.s, wi === 0 ? 6 : 30)
      if (w.t) row('thug', w.t, wi === 0 ? 20 : 18)
      if (w.b) row('brute', w.b, wi === 0 ? 26 : 24)
      if (w.k) row('boss', w.k, 27)
      return { arena: wi === 0 ? 'arenaA' : 'arenaB', list, burst: ZONE_SCALE.thugBurst(n) }
    })
    const st = S.storm
    // Storm: 8 m run-up, then the groups spread evenly (>= 9 m apart), 6 m clear at the end.
    const spacing = groups.length > 1 ? (stormLen - 14 - used) / (groups.length - 1) : 0
    let cursor = st.z0 - 8
    const placed = []
    for (const g of groups) {
      const zc = cursor - g.fp / 2
      for (const o of g.list) placed.push({ ...o, in: 'storm', zc })
      cursor -= g.fp + spacing
    }
    const obs = [...placed, ...(spec.arena ?? []).map((o) => ({ ...o, zc: (S[o.in].z0 + S[o.in].z1) / 2 }))].map((o) => {
      const s = S[o.in]
      const len = o.len ?? 0
      return { ...o, z0: o.zc + len / 2, z1: o.zc - len / 2, y: s.y, half: s.half }
    })
    return {
      n,
      name: spec.name,
      rec: ZONE_SCALE.rec(n),
      dark: !!spec.dark,
      sections: S,
      gates: [
        { z: st.z1 - 1, y: S.arenaA.y, half: st.half, storm: true },
        { z: S.arenaA.z1 - 1, y: S.arenaB.y, half: 12, wave: 0 },
        { z: S.arenaB.z1 - 1, y: S.claim.y, half: 12, wave: 1 },
      ],
      waves,
      obs,
      storm: { name: 'BULLET STORM', rec: ZONE_SCALE.stormRec(n), turrets: Math.round(spec.storm / 3), every: ZONE_SCALE.turretEvery(n), speed: ZONE_SCALE.turretSpeed(n), fire: spec.fire },
      claimWins: ZONE_SCALE.wins(n),
      claimX: 5.2,
    }
  })
}

// Wall-running (blue stud walls beside holes in the lane): airborne next to one
// and moving along it you stick to it, run along at `speed`, sinking slowly;
// Jump kicks you off it (up + away), which is how wall hops chain.
export const WALL = {
  reach: 0.75, // m between the capsule's side and the wall face to stick
  speed: 13, // m/s along the wall
  lift: 2.2, // m/s up when you stick
  gravity: 0.1, // share of normal gravity while on the wall
  maxTime: 2.4, // s on one wall before you slip off
  kickUp: 8.5, // wall jump: m/s up ...
  kickOut: 7.5, // ... and away from the wall
  regrab: 0.25, // s before the same wall can be grabbed again
  tilt: 0.95, // rad the body leans off the wall (animator)
}

// Lane gunners. HP = hp x (1 + rec x hpPerRec) x hpGrowth^(zone-1) of their
// zone (~52 in Zone 1, ~1.3K in Zone 6, ~14K in Zone 8), so punches that grow
// with your Dodge still take a few more hits each zone.
export const THUG = {
  name: 'Street Thug',
  hp: 49,
  hpPerRec: 0.0013,
  hpGrowth: 1.07,
  speed: 3.4,
  range: [6, 10], // preferred distance to the player
  fireEvery: [1.7, 2.4], // s between volleys
  aim: 0.55, // s of bright laser sight before a shot
  boltSpeed: 15,
  reach: 26, // m: fires only within this distance
  koDodge: 6, // Dodge paid for a K.O. (dodgeGain worth, at x4 pad mult)
  koXp: 4,
}
// Rooftop Sniper: holds long range, aims longer, fires one fast bolt. During its
// zone's Bullet Storm it stands behind the storm gate and snipes down the corridor.
export const SNIPER = {
  name: 'Rooftop Sniper',
  speed: 2.4,
  range: [12, 18],
  fireEvery: [2.4, 3.2],
  aim: 1.0,
  boltSpeed: 24,
  reach: 46,
  volley: 1,
}
// Enforcer: a heavy, slow brute with a gatling volley and 3x HP.
export const BRUTE = {
  name: 'Enforcer',
  hpMult: 3,
  scale: 1.35,
  speed: 2.2,
  range: [5, 9],
  fireEvery: [2.2, 2.8],
  aim: 0.8,
  boltSpeed: 16,
  reach: 28,
  volley: 6,
}
// The Kingpin (Zone 20's final guard): huge, golden, rockets + gatling.
export const BOSS_THUG = {
  name: 'The Kingpin',
  hpMult: 14,
  scale: 1.9,
  speed: 2.6,
  range: [7, 12],
  fireEvery: [1.6, 2.2],
  aim: 0.7,
  boltSpeed: 18,
  reach: 34,
  volley: 8,
  koDodge: 60,
}

// Chips: dropped by knocked-out thugs, carried until banked at a claim pad.
// Each banked chip adds `bonus` to the Dodge multiplier forever.
export const CHIPS = [
  { id: 'servo', name: 'Rusty Servo', rarity: 'common', weight: 40, bonus: 0.005 },
  { id: 'coil', name: 'Copper Coil', rarity: 'common', weight: 34, bonus: 0.005 },
  { id: 'byte', name: 'Glitch Byte', rarity: 'common', weight: 26, bonus: 0.005 },
  { id: 'capacitor', name: 'Neon Capacitor', rarity: 'rare', weight: 14, bonus: 0.02 },
]
export const CHIP_DROP = 0.6 // chance a K.O. drops a chip
export const CHIP_MAX = 4 // cap on the chips' total bonus (+400%), so endless runs can't stack it forever

// Drop pods: hatch pets that multiply Dodge. Up to `PETS_EQUIPPED` follow you.
export const PETS_EQUIPPED = 3
export const PODS = [
  { id: 'street', name: 'Street Pod', price: 380, zone: 0, color: '#22e6ff', x: -50, z: -42 },
  { id: 'neon', name: 'Neon Pod', price: 3000, zone: 3, color: '#ff2bd6', x: -44, z: -42 },
  { id: 'chrome', name: 'Chrome Pod', price: 24000, zone: 6, color: '#ffe23a', x: -38, z: -42 },
  { id: 'orbital', name: 'Orbital Pod', price: 180000, zone: 10, color: '#a35bff', x: -32, z: -42 },
]
export const RARITY = {
  common: { name: 'Common', color: '#b8c2d6' },
  rare: { name: 'Rare', color: '#3aa2ff' },
  epic: { name: 'Epic', color: '#b14dff' },
  legendary: { name: 'Legendary', color: '#ffc21a' },
  mythic: { name: 'Mythic', color: '#ff2b6a' },
}
// bonus: +x to the Dodge multiplier (0.1 = +10%). shape: drone body style.
export const PETS = {
  street: [
    { id: 'scout', name: 'Scout Drone', rarity: 'common', bonus: 0.1, weight: 55, body: '#7c8aa8', glow: '#22e6ff', shape: 'orb' },
    { id: 'buzz', name: 'Buzz Bot', rarity: 'common', bonus: 0.15, weight: 30, body: '#3d4a66', glow: '#3dff6a', shape: 'cube' },
    { id: 'patch', name: 'Patch Cat', rarity: 'rare', bonus: 0.3, weight: 13, body: '#2b2f45', glow: '#ff8a1f', shape: 'cat' },
    { id: 'glitch', name: 'Glitch', rarity: 'epic', bonus: 0.6, weight: 2, body: '#1a1030', glow: '#ff2bd6', shape: 'disk' },
  ],
  neon: [
    { id: 'neonfox', name: 'Neon Fox', rarity: 'rare', bonus: 0.5, weight: 50, body: '#2a1640', glow: '#ff2bd6', shape: 'cat' },
    { id: 'pixel', name: 'Pixel Bat', rarity: 'rare', bonus: 0.6, weight: 30, body: '#20123a', glow: '#a35bff', shape: 'disk' },
    { id: 'synth', name: 'Synth Orb', rarity: 'epic', bonus: 1.1, weight: 17, body: '#160c2c', glow: '#22e6ff', shape: 'orb' },
    { id: 'vapor', name: 'Vapor Koi', rarity: 'legendary', bonus: 2.2, weight: 3, body: '#3a0f3e', glow: '#ff7ae6', shape: 'cube' },
  ],
  chrome: [
    { id: 'chromepup', name: 'Chrome Pup', rarity: 'epic', bonus: 1.6, weight: 55, body: '#c9ced8', glow: '#ffe23a', shape: 'cat' },
    { id: 'goldbug', name: 'Gold Bug', rarity: 'epic', bonus: 2, weight: 30, body: '#d8a92a', glow: '#fff2a8', shape: 'orb' },
    { id: 'mercury', name: 'Mercury', rarity: 'legendary', bonus: 3.6, weight: 13, body: '#e8eef5', glow: '#7fe8ff', shape: 'disk' },
    { id: 'titan', name: 'Titan Core', rarity: 'mythic', bonus: 7, weight: 2, body: '#ffcf3a', glow: '#ff3b5c', shape: 'cube' },
  ],
  orbital: [
    { id: 'comet', name: 'Comet', rarity: 'legendary', bonus: 5, weight: 60, body: '#2a2f6a', glow: '#7fe8ff', shape: 'orb' },
    { id: 'nebula', name: 'Nebula Cat', rarity: 'legendary', bonus: 6.5, weight: 30, body: '#3a1a6a', glow: '#ff7ae6', shape: 'cat' },
    { id: 'quasar', name: 'Quasar', rarity: 'mythic', bonus: 12, weight: 9, body: '#0c0c1a', glow: '#ffffff', shape: 'disk' },
    { id: 'singularity', name: 'Singularity', rarity: 'mythic', bonus: 20, weight: 1, body: '#000000', glow: '#a35bff', shape: 'orb' },
  ],
  cyber: [{ id: 'kitsune', name: 'Cyber Kitsune', rarity: 'legendary', bonus: 1.5, weight: 1, body: '#1d0f3a', glow: '#22e6ff', shape: 'cat' }],
}

// Store + offers (all Wins). Dodge pack = `k` avoided attacks on your best pad (dodgeGain, min
// amounts early on); its price x your Wins rate (evolve x rebirth, boosts aside), so packs stay a
// sink sized to your income instead of multiplying your Dodge.
export const STORE = {
  freeCrateEvery: 15 * 60, // s
  freeGiftEvery: 10 * 60,
  boosts: [
    { id: 'dodge2x', name: '2x Dodge', minutes: 10, price: 250 },
    { id: 'wins2x', name: '2x Wins', minutes: 10, price: 250 },
  ],
  packs: [
    { id: 'pack1', k: 60, min: 400, price: 75, color: 'orange' },
    { id: 'pack2', k: 300, min: 2500, price: 360, color: 'purple' },
    { id: 'pack3', k: 1500, min: 15000, price: 1500, color: 'red' },
  ],
  starter: { price: 450, was: 750, powerUp: 'volt', hatches: 3, boostMinutes: 15 },
  cyber: { price: 1800, pet: 'kitsune', boostMinutes: 30 },
}
