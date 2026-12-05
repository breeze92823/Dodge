import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CAMERA, graphicsPreset, RENDER } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, onKey } from './input.js'
import { installTouch } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn, wallRun } from './player.js'
import { setCameraSensitivity, syncYawToPlayer, update as updateCamera } from './camera.js'
import { onModeChanged, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter } from './avatar/character.js'
import { buildAvatar, disposeAvatar, reshapeAvatar } from './avatar/look.js'
import { captureBind } from './avatar/emotes.js'
import { createRemotePlayers } from './game/remotePlayers.js'
import { createPlatform } from './game/platform.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { buildHub } from './game/hub.js'
import { initFx, resizeFx, setFxBudget, updateFx } from './game/fx.js'
import { initAfterimages, refreshAfterimages, setAfterimageSource, updateAfterimages } from './game/afterimage.js'
import { initCombat, updateCombat } from './game/combat.js'
import { createTraining } from './game/training.js'
import { createAbilities } from './game/abilities.js'
import { createRun } from './game/run.js'
import { createPets } from './game/pets.js'
import { createHud } from './game/hud.js'
import { createBoards } from './game/boards.js'
import { initNet, onHydrate, onNotice, setLook, updatePose } from './net.js'
import { syncAudio } from './game/audio.js'
import { applyForm } from './game/forms.js'
import { currentForm, onChange, save } from './game/state.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> ground + sky + lighting,
// player body -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'master_volume' || key === 'music_volume') syncAudio()
  else if (key === 'graphics_quality' && renderer) {
    const next = graphicsPreset(value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    setFxBudget(next)
    refreshAfterimages() // pool size follows the preset
    postfx?.setSize(window.innerWidth, window.innerHeight)
    resizeFx(window.innerHeight, renderer.getPixelRatio())
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  resizeFx(window.innerHeight, renderer.getPixelRatio())
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics + ground + sky --------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()

lighting = createLighting(scene, renderer, preset)
bloxity.loadingStep('Building the city')
initFx(scene, camera, preset)
initAfterimages(scene)
resizeFx(window.innerHeight, renderer.getPixelRatio())
initCombat(scene)
const hub = buildHub(scene, preset) // the neon lego plaza, pads, gate, pods, skyline
createPlayerBody()
syncYawToPlayer()

// --- Player avatar ----------------------------------------------------------
// The Bloxity base rig (player.glb; procedural fallback if it fails), dressed
// with the signed-in player's equipped cosmetics and body proportions. It
// rebuilds on customizer edits and sign-in/out.
const playerGroup = new Group()
scene.add(playerGroup)
let avatar = null
let animator = null
let generation = 0
let avatarReady = false

function setAvatar(next) {
  platform?.stopEmote()
  disposeAnimator(animator)
  if (avatar) {
    playerGroup.remove(avatar)
    disposeAvatar(avatar)
  }
  captureBind(next)
  avatar = next
  playerGroup.add(avatar)
  animator = makeAnimator(avatar)
  applyForm(avatar, animator) // evolve implants / chrome forms
  setAfterimageSource(avatar) // auto-dodge ghosts copy this avatar
}

let platform = null // created with the game systems below
setAvatar(buildDefaultCharacter()) // visible immediately; replaced once the rig loads

// What you wear, told to the other players too.
function shareLook() {
  const look = bloxity.getLook()
  setLook({ avatar: look ? JSON.stringify(look) : '' })
  return look
}

async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    const group = await buildAvatar(shareLook()) // guests wear their look too
    if (mine !== generation) return disposeAvatar(group)
    setAvatar(group)
  } finally {
    if (mine === generation) avatarReady = true
  }
}

let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = !!s.user
  if (now !== signedIn) {
    signedIn = now
    loadAvatar() // also runs once at start to swap in the real rig
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(async () => {
  if (!(await reshapeAvatar(avatar, shareLook()))) loadAvatar()
})
bloxity.onRespawnRequest(() => {
  if (!platform?.reset()) respawn()
})

// --- Game systems ---------------------------------------------------------------
// The HUD is created last but other systems toast through it; this indirection
// lets them be built first.
let hud = null
const toast = (msg, kind) => hud?.toast(msg, kind)
const training = createTraining(hub.pads, { toast })
const run = createRun(scene, {
  toast,
  callout: (lines, kind, ms) => hud?.callout(lines, kind, ms),
  chip: (def, count, isNew) => hud?.chipCard(def, count, isNew),
  combo: (n) => hud?.combo(n),
  death: (finish, lines) => platform.death(finish, lines),
})
const pets = createPets(scene, hub.pods, { toast, showHatch: (def, pod, pet) => hud?.showHatch(def, pod, pet) })
const boards = createBoards(hub.boards)

// E / tap: use whatever is in range (the Ripperdoc, the statue, a pod).
let near = null
function interact() {
  if (!near) return false
  if (near.id === 'powerups') hud.open('powerups')
  else if (near.id === 'evolve') hud.open('evolve')
  else if (near.id === 'pod') pets.hatch(near.pod)
  return true
}
const abilities = createAbilities({
  scene,
  getAnimator: () => animator,
  strike: (center, radius, power) => run.strike(center, radius, power),
  nearestTarget: (pos, range) => run.nearestTarget(pos, range),
  interact,
  toast,
})
const refreshForm = () => {
  if (!avatar) return
  applyForm(avatar, animator)
  setAfterimageSource(avatar)
}
platform = createPlatform({ player, toast })
const remotes = createRemotePlayers(scene, playerGroup)
hud = createHud({ abilities, pets, interact, respawn: () => respawn(), hooks: { onEvolve: refreshForm, onForm: refreshForm, watchAd: platform.watchAd } })
// The others see your implants, form and equipped pets.
const shareForm = () => setLook({ form: currentForm().id, evolve: save.evolve, pets: save.pets.filter((p) => p.eq).map((p) => p.id) })
onChange(shareForm)
shareForm()
// Server saves: a signed-in player's progress is loaded from the backend (the only save).
onHydrate(() => {
  refreshForm()
  syncAudio()
})
onNotice(toast)
initNet()
onKey('KeyF', () => abilities.use('punch'))
onKey('KeyC', () => abilities.use('slide'))
onKey('ShiftLeft', () => abilities.use('dash'))
onKey('ShiftRight', () => abilities.use('dash'))
onKey('KeyE', () => abilities.pressE())
onKey('KeyQ', () => abilities.toggleAuto())

function updateInteract() {
  const p = player.position
  let best = null
  let bestD = Infinity
  for (const it of hub.interactables) {
    const d = Math.hypot(p.x - it.pos.x, p.z - it.pos.z)
    if (d < it.range && d < bestD) {
      best = it
      bestD = d
    }
  }
  near = best
  if (!best) hud.setPrompt(null)
  else if (best.id === 'pod') {
    const locked = save.bestZone < best.pod.zone
    hud.setPrompt(locked ? `${best.pod.name}: reach Zone ${best.pod.zone}` : `Hatch ${best.pod.name} (${best.pod.price.toLocaleString()} Wins)`)
  } else hud.setPrompt(`Open ${best.prompt}`)
}

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player' // first person: you are the camera
})
onKey('KeyV', toggleMode)
onKey('KeyN', () => lighting.toggleDayNight())
onKey('KeyR', respawn)
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn })

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let wallShift = 0
let shownLoading = true
let readySince = 0

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1) // clamp huge frames (tab switch, breakpoint)
  const elapsed = clock.elapsedTime

  if (platform.paused) return postfx.render() // an ad is over the game

  stepPhysics(dt) // runs the player controller + world at the fixed rate, interpolates bodies
  interpolatePlayer()

  const p = player.renderPosition
  // Wall-running: the feet go onto the wall face (the capsule stays a radius off it).
  const wallSide = wallRun.active ? wallRun.side : 0
  wallShift += (wallSide * 0.42 - wallShift) * Math.min(1, dt * 14)
  playerGroup.position.set(p.x + wallShift, p.y, p.z)
  playerGroup.rotation.y = player.facing
  animator?.update(dt, {
    grounded: player.grounded,
    speed: Math.hypot(player.velocity.x, player.velocity.z),
    verticalVelocity: player.velocity.y,
    turn: 0,
    // Which side of the rig the wall is on: the rig's +X points along (cos f, 0, -sin f).
    wall: wallSide ? Math.sign(wallSide * Math.cos(player.facing)) || 1 : 0,
    kicks: wallRun.kicks,
  })

  platform.update(dt, avatar)
  updatePose(dt, { x: p.x, y: p.y, z: p.z, yaw: player.facing, speed: Math.hypot(player.velocity.x, player.velocity.z), air: !player.grounded })
  remotes.update(dt, p)

  abilities.update(dt)
  training.update(dt, elapsed)
  run.update(dt, elapsed)
  updateCombat(dt)
  updateAfterimages(dt)
  pets.update(dt, elapsed)
  hub.update(dt, elapsed)
  boards.update(dt)
  updateInteract()
  hud.update(dt)

  updateCamera(camera, dt)
  updateFx(dt, camera)
  lighting.update(dt, playerGroup.position)
  postfx.render()

  // Loading ends once the scene has drawn and the avatar has had its chance (max ~5 s).
  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
    }
  }
})

window.addEventListener('beforeunload', bloxity.teardown)

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { remotes, platform, player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, save, hud, training, run, abilities, hub }
}
