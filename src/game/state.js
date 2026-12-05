// The player's progress and everything derived from it: multipliers, costs, the
// zone you are ready for. Systems mutate `save` through the helpers here so the
// HUD hears about it (`onChange`). The only stored copy is on the server (net.js
// loads it with `applyServerSave` and sends changes back): the browser keeps no
// progress, so a guest's or an offline session's progress lasts the page.
import { CHIP_MAX, CHIPS, EVOLVES, EVOLVE_SKIP, FORMS, LEVELS, MOVES, PADS, PETS, PETS_EQUIPPED, POWER_UPS, REBIRTH, RUN, ZONE_SCALE } from '../config.js'

const DEFAULTS = {
  v: 1,
  dodge: 0,
  wins: 0,
  level: 1,
  xp: 0,
  rebirths: 0,
  evolve: 0,
  owned: ['mk0'],
  equipped: 'mk0',
  ability: 'double_punch',
  form: 'auto',
  pets: [], // { uid, id, pod, eq }
  petSeq: 0,
  bestZone: 0, // deepest zone cleared (its claim pad reached)
  chips: {}, // banked chips: id -> count
  boosts: { dodge2x: 0, wins2x: 0 }, // end time (ms)
  freeCrateAt: 0, // ms when the store's free crate is ready
  freeGiftAt: 0,
  starter: false,
  cyber: false,
  auto: false,
  muted: false,
  music: true,
  stats: { dodges: 0, parries: 0, runs: 0, bosses: 0 },
}

// The keys the server stores (backend src/sanitize.ts): everything but `v`.
export const SERVER_KEYS = Object.keys(DEFAULTS).filter((k) => k !== 'v')

// DEFAULTS + `data`, with the nested maps merged so a missing key keeps its default.
function withDefaults(data) {
  return { ...structuredClone(DEFAULTS), ...data, chips: { ...data.chips }, boosts: { ...DEFAULTS.boosts, ...data.boosts }, stats: { ...DEFAULTS.stats, ...data.stats } }
}

// In memory only: nothing is written to the browser. net.js fills it from the
// server and sends it back.
export const save = structuredClone(DEFAULTS)
const listeners = new Set()
let notifyQueued = false

export function onChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Batch every change of one frame into a single notification.
export function changed() {
  if (notifyQueued) return
  notifyQueued = true
  queueMicrotask(() => {
    notifyQueued = false
    for (const fn of listeners) fn(save)
  })
}

const prefs = () => ({ auto: save.auto, muted: save.muted, music: save.music })

function replaceSave(next) {
  for (const k of Object.keys(save)) delete save[k]
  Object.assign(save, next)
  changed()
}

// Replaces the progress with the server's copy. Keys missing there keep their
// defaults (the toggles keep what they are set to now).
export function applyServerSave(doc) {
  const data = {}
  for (const k of SERVER_KEYS) if (doc?.[k] !== undefined) data[k] = doc[k]
  replaceSave(withDefaults({ ...prefs(), ...data }))
}

// A fresh player (signed out of an account): the sound / AUTO toggles stay.
export function resetSave() {
  replaceSave(withDefaults(prefs()))
}

// --- Derived values --------------------------------------------------------------
const now = () => Date.now()
export const boostActive = (id) => save.boosts[id] > now()
export const powerUp = (id = save.equipped) => POWER_UPS.find((p) => p.id === id) ?? POWER_UPS[0]
export const rebirthMult = (r = save.rebirths) => 1 + r * REBIRTH.multStep
export const rebirthCost = (r = save.rebirths) => Math.round(REBIRTH.costBase * REBIRTH.costGrowth ** r)
export const levelMult = () => 1 + (save.level - 1) * LEVELS.multStep
export const xpNeeded = (level = save.level) => Math.round(LEVELS.xpBase + level * level * LEVELS.xpQuad)
export const evolveDef = (e = save.evolve) => EVOLVES[Math.min(e, EVOLVES.length - 1)]
export const evolveSkipCost = (e = save.evolve + 1) => Math.round((EVOLVES[e]?.cost ?? 0) * EVOLVE_SKIP.mult + EVOLVE_SKIP.add)
export const energyMax = () => MOVES.energyBase + (save.level - 1) * MOVES.energyPerLevel
export const padUnlocked = (pad) => save.rebirths >= pad.rebirths

export function petDef(id) {
  for (const list of Object.values(PETS)) {
    const p = list.find((x) => x.id === id)
    if (p) return p
  }
  return null
}
export const petMult = () => 1 + save.pets.filter((p) => p.eq).reduce((sum, p) => sum + (petDef(p.id)?.bonus ?? 0), 0)

// Banked chips: each adds its bonus to the Dodge multiplier.
export const chipCount = (id) => save.chips[id] ?? 0
export const chipMult = () => 1 + Math.min(CHIP_MAX, CHIPS.reduce((sum, c) => sum + chipCount(c.id) * c.bonus, 0))
export function bankChips(list) {
  for (const id of list) save.chips[id] = chipCount(id) + 1
  changed()
}

// Live multiplier from abilities (Overclock); set by abilities.js.
export const live = { overclock: 1 }

// The "x1.84 Multiplier" over the XP bar: everything that scales Dodge gains.
export function dodgeMult() {
  return rebirthMult() * evolveDef().dodge * levelMult() * petMult() * chipMult() * (boostActive('dodge2x') ? 2 : 1) * live.overclock
}
// Wins rate without boosts (evolve x rebirths): also what Dodge packs are priced by.
export const winsRate = () => evolveDef().wins * (1 + save.rebirths * 0.1)
export const winsMult = () => winsRate() * (boostActive('wins2x') ? 2 : 1)

// Dodge paid for avoiding one attack of `worth` on a pad of `padMult`.
export const dodgeGain = (padMult, worth = 1) => Math.max(1, Math.round((1 + powerUp().bonus) * padMult * worth * dodgeMult()))

// Dodge packs (STORE.packs): `k` avoided attacks on your best pad, priced by your Wins rate.
export const packAmount = (p) => Math.max(p.min, dodgeGain(bestPadMult(), p.k))
export const packPrice = (p) => Math.round(p.price * winsRate())

// The Dodge a zone asks for: the harder of its guards' and its Bullet Storm's rec.
export const zoneRec = (zone) => Math.max(ZONE_SCALE.rec(zone), ZONE_SCALE.stormRec(zone))
export const zoneWins = (zone) => Math.max(1, Math.round(ZONE_SCALE.wins(zone) * winsMult()))
// The deepest zone your Dodge is recommended for (0 = none yet).
export function readyZone() {
  let z = 0
  while (z < RUN.zones && save.dodge >= zoneRec(z + 1)) z++
  return z
}

export function bestPadMult() {
  let m = PADS[0].mult
  for (const p of PADS) if (padUnlocked(p)) m = Math.max(m, p.mult)
  return m
}

export function currentForm() {
  if (save.form !== 'auto') {
    const f = FORMS.find((x) => x.id === save.form)
    if (f && save.evolve >= f.evolve) return f
  }
  let best = FORMS[0]
  for (const f of FORMS) if (save.evolve >= f.evolve) best = f
  return best
}

// --- Mutations -------------------------------------------------------------------
// Returns the levels gained (the HUD celebrates them).
export function addXp(n) {
  save.xp += n
  let gained = 0
  while (save.xp >= xpNeeded()) {
    save.xp -= xpNeeded()
    save.level++
    gained++
  }
  changed()
  return gained
}

export function addDodge(n) {
  save.dodge += n
  changed()
}

export function addWins(n) {
  save.wins += n
  changed()
}

export function spendWins(n) {
  if (save.wins < n) return false
  save.wins -= n
  changed()
  return true
}

export function addBoost(id, minutes) {
  save.boosts[id] = Math.max(save.boosts[id], now()) + minutes * 60000
  changed()
}

export function givePet(id, pod) {
  const pet = { uid: ++save.petSeq, id, pod, eq: false }
  save.pets.push(pet)
  equipBestPets()
  return pet
}

export function equipBestPets() {
  const sorted = [...save.pets].sort((a, b) => (petDef(b.id)?.bonus ?? 0) - (petDef(a.id)?.bonus ?? 0))
  for (const p of save.pets) p.eq = false
  for (const p of sorted.slice(0, PETS_EQUIPPED)) p.eq = true
  changed()
}

export function togglePet(uid) {
  const p = save.pets.find((x) => x.uid === uid)
  if (!p) return
  if (!p.eq && save.pets.filter((x) => x.eq).length >= PETS_EQUIPPED) return false
  p.eq = !p.eq
  changed()
  return true
}
