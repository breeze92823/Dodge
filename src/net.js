// Colyseus link to Dodge-backend (room "world"): loads a signed-in player's
// progress from the server, sends it back (debounced) on every change, and
// hands the server's leaderboards to boards.js. Never throws and never blocks
// play. The server holds the only save: nothing is stored in the browser, so a
// guest's, or a server-less session's, progress lasts the page.
import { Client, CloseCode } from '@colyseus/sdk'
import { DEV_MODE, NET } from './config.js'
import { applyServerSave, onChange, resetSave, save, SERVER_KEYS } from './game/state.js'
import * as bloxity from './bloxity.js'

export const net = {
  room: null,
  connected: false,
  hydrated: false, // the server answered the load: saving is allowed
  signedIn: false, // the server holds this player's save (not a guest)
  // { boards: { rebirths|wins|level: [{ name, value }] }, ranks: { stat: n | null } }, null until the server sends it.
  leaderboard: null,
}

const boardListeners = new Set()
export function onLeaderboard(fn) {
  boardListeners.add(fn)
  return () => boardListeners.delete(fn)
}
const hydrateListeners = new Set()
// fn() after the whole save was replaced: loaded from the server, or reset on
// leaving an account (re-dress forms etc.).
export function onHydrate(fn) {
  hydrateListeners.add(fn)
  return () => hydrateListeners.delete(fn)
}

// --- Notices -------------------------------------------------------------------
// fn(text, kind) tells the player whether their progress is being saved. One said
// before anyone listens is held for the first listener.
let noticeListener = null
let heldNotice = null
let lastNotice = ''
export function onNotice(fn) {
  noticeListener = fn
  if (heldNotice) fn(...heldNotice)
  heldNotice = null
}
function notice(text, kind = 'warn') {
  if (text === lastNotice) return
  lastNotice = text
  if (noticeListener) noticeListener(text, kind)
  else heldNotice = [text, kind]
}

// --- Identity ----------------------------------------------------------------
// The backend takes an account only from the Boxity token, which it verifies.
// The ids here just tell identity changes apart (and seat the matchmaker).
const GUEST = `guest-${Math.random().toString(36).slice(2, 10)}`

function identity() {
  const u = bloxity.authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  let pfp = ''
  try {
    pfp = bloxity.getPfp()
  } catch {
    // No picture.
  }
  let username = 'Guest'
  try {
    username = String(bloxity.displayName())
  } catch {
    // Keep 'Guest'.
  }
  return { userId: id ? String(id) : GUEST, username, pfp, token: bloxity.getToken() }
}
const joinOptions = ({ token, username, pfp }) => ({ token, username, pfp, pose, look })

// --- Presence ------------------------------------------------------------------
// What the others see of you (game/remotePlayers.js on their side).
let pose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, air: false }
let look = { avatar: '', form: '', evolve: 0, pets: [] }
let poseClock = 0
let poseSent = ''
// p: { x, y, z, yaw, speed, air }. Sent at most every NET.poseEvery s, and only when it changed.
export function updatePose(dt, p) {
  poseClock -= dt
  if (poseClock > 0) return
  poseClock = NET.poseEvery
  const round = (v) => Math.round(v * 100) / 100
  pose = { x: round(p.x), y: round(p.y), z: round(p.z), yaw: round(p.yaw), speed: round(p.speed), air: p.air }
  const text = JSON.stringify(pose)
  if (!net.connected || text === poseSent) return
  poseSent = text
  send('pose', pose)
}
export function setLook(patch) {
  const next = { ...look, ...patch }
  if (JSON.stringify(next) === JSON.stringify(look)) return
  look = next
  if (net.connected) send('look', look)
}
export function sendEmote(id) {
  if (net.connected) send('emote', { id })
}

// Asks the server to confirm a rewarded ad with Boxity. False when it can't.
let adAnswer = null
export function requestAdReward(rewardToken) {
  if (!net.connected || !rewardToken) return Promise.resolve(false)
  return new Promise((resolve) => {
    adAnswer?.(false)
    const timer = setTimeout(() => adAnswer?.(false), 12000)
    adAnswer = (ok) => {
      clearTimeout(timer)
      adAnswer = null
      resolve(ok)
    }
    send('adReward', { rewardToken })
  })
}

// --- Saving ------------------------------------------------------------------
let lastSaved = ''
let saveTimer = 0
let firstDirty = 0
let sentId = '' // the identity the server attributes saves to
let owner = '' // the account whose progress is in memory ('' = nobody's: guest / not loaded)

const snapshot = () => JSON.stringify(Object.fromEntries(SERVER_KEYS.map((k) => [k, save[k]])))

// Key-order independent text of a value, to compare the server's copy with ours.
const canon = (v) => JSON.stringify(v, (_, o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))) : o))
const sameSave = (doc, snap) => {
  const mine = JSON.parse(snap)
  return SERVER_KEYS.every((k) => canon(doc?.[k]) === canon(mine[k]))
}

// Switches the identity saves are attributed to. An account's progress never
// follows to anyone else; what a guest earned stays for the account they sign into.
function adopt(userId) {
  sentId = userId
  if (!owner || owner === userId) return
  owner = ''
  lastSaved = ''
  resetSave()
  emitHydrate()
}

function send(type, payload) {
  try {
    net.room?.send(type, payload)
  } catch (err) {
    console.warn('[net] send failed', type, err)
  }
}

export function saveNow() {
  clearTimeout(saveTimer)
  saveTimer = 0
  firstDirty = 0
  if (!net.connected || !net.hydrated || !net.signedIn) return
  const snap = snapshot()
  if (snap === lastSaved) return
  lastSaved = snap
  send('saveProgress', JSON.parse(snap))
}

// Debounced: NET.saveDebounce s after the last change, at most NET.saveMaxWait s after the first.
function scheduleSave() {
  if (!net.connected || !net.hydrated || !net.signedIn) return
  const now = performance.now()
  if (!firstDirty) firstDirty = now
  clearTimeout(saveTimer)
  const wait = Math.min(NET.saveDebounce * 1000, Math.max(0, firstDirty + NET.saveMaxWait * 1000 - now))
  saveTimer = setTimeout(saveNow, wait)
}

function emitHydrate() {
  for (const fn of hydrateListeners) {
    try {
      fn()
    } catch (err) {
      console.warn('[net] hydrate listener failed', err)
    }
  }
}

// --- Connection --------------------------------------------------------------
let replacedId = '' // this account was opened elsewhere: stay disconnected for it
let rejoining = false // we are leaving on purpose, to load again

function attach(room) {
  net.room = room
  net.connected = true
  net.hydrated = false
  room.onMessage('progress', (doc) => {
    // Back after a dropped connection with changes the server never got, and its
    // copy is still the one we last sent (nobody else played): ours is newer.
    const ours = owner === sentId && lastSaved && snapshot() !== lastSaved && sameSave(doc, lastSaved)
    net.hydrated = true
    net.signedIn = true // only a verified account has a saved copy
    owner = sentId
    lastNotice = ''
    if (ours) return saveNow()
    applyServerSave(doc)
    lastSaved = snapshot() // what the server holds: don't echo it straight back
    emitHydrate()
  })
  room.onMessage('noProgress', (msg) => {
    net.hydrated = true
    net.signedIn = !!msg?.signedIn
    if (!net.signedIn) return notice(bloxity.authState.user ? "Couldn't verify your sign-in: progress is not saved." : 'Playing as guest: progress is not saved. Sign in to keep it.')
    // A new account: its first save is what is in memory (keeps what a guest earned).
    owner = sentId
    lastNotice = ''
    lastSaved = ''
    saveNow()
  })
  room.onMessage('serverError', () => {
    // The save exists but could not be read: never overwrite it. Join again later.
    net.hydrated = false
    net.signedIn = false
    notice("Couldn't load your save. Retrying...")
    rejoining = true
    room.leave()
  })
  room.onMessage('leaderboard', (msg) => {
    net.leaderboard = { boards: msg?.boards ?? {}, ranks: msg?.ranks ?? {} }
    for (const fn of boardListeners) fn(net.leaderboard)
  })
  // Old-game messages the server still sends (spin wheel, daily reward): not used by Dodge yet.
  for (const type of ['spins', 'daily', 'spinResult', 'dailyResult']) room.onMessage(type, () => {})
  room.onMessage('adRewardResult', (msg) => adAnswer?.(!!msg?.ok))
  room.onLeave((code) => {
    if (net.room !== room) return
    saveTimer && clearTimeout(saveTimer)
    net.room = null
    net.connected = false
    net.hydrated = false
    bloxity.updateRoom('')
    if (rejoining) {
      rejoining = false
      return retry(10000)
    }
    // The server closes a session on purpose only when the same account joins again
    // (another tab or device). Rejoining would just kick that one: stop here.
    const account = !!bloxity.authState.user || net.signedIn
    net.signedIn = false
    if (code === CloseCode.CONSENTED && account) {
      replacedId = sentId
      return notice('Your account was opened somewhere else. This window is no longer saving.')
    }
    if (account) notice('Connection lost: progress is not saving. Reconnecting...')
    retry(3000)
  })
}

// A fixed server (skips the matchmaker): VITE_SERVER_URL, or in dev builds `?server=ws://localhost:2567`.
function fixedServer() {
  try {
    return import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV && new URLSearchParams(location.search).get('server')) || ''
  } catch {
    return ''
  }
}
const SERVER_URL = fixedServer()
const canConnect = () => !!SERVER_URL || (!DEV_MODE && bloxity.canResolveServer())

// Joins the launch room (?roomId= from Open Rooms or a friend invite) when it is still there,
// else this game's `world` room on the endpoint the matchmaker picks.
async function join(id) {
  const opts = joinOptions(id)
  if (SERVER_URL) return new Client(SERVER_URL).joinOrCreate('world', opts)
  const launch = bloxity.launchRoomId()
  if (launch) {
    try {
      const at = await bloxity.locateRoom(launch)
      if (at) {
        const room = await new Client(at.endpoint).joinById(at.roomId, opts)
        return Object.assign(room, { relayRoomId: at.relayRoomId })
      }
    } catch (err) {
      console.info('[net] launch room unavailable, joining any', err?.message ?? err)
    }
  }
  const { endpoint, relayRoomId } = await bloxity.resolveServerEndpoint(id.userId)
  const room = await new Client(endpoint).joinOrCreate('world', opts)
  return Object.assign(room, { relayRoomId })
}

let connecting = false
let retryTimer = 0
let backoff = 5000
function retry(ms) {
  clearTimeout(retryTimer)
  retryTimer = setTimeout(connect, ms)
}

async function connect() {
  if (connecting || net.connected || !canConnect()) return
  connecting = true
  try {
    const id = identity()
    adopt(id.userId)
    const room = await join(id)
    attach(room)
    poseSent = ''
    bloxity.reportParty(room.roomId)
    backoff = 5000
    if (room.relayRoomId) bloxity.updateRoom(`${room.relayRoomId}~${room.roomId}`)
  } catch (err) {
    console.warn('[net] could not reach the server; playing offline', err?.message ?? err)
    notice("Can't reach the server: progress is not saving. Retrying...")
    retry(backoff)
    backoff = Math.min(backoff * 2, 60000)
  } finally {
    connecting = false
  }
}

export function initNet() {
  try {
    if (!canConnect()) return notice('No save server: progress is not saved.')
    onChange(scheduleSave)
    // Flush the pending save when the tab hides or closes.
    document.addEventListener('visibilitychange', () => document.hidden && saveNow())
    // Closing the page leaves the room at once, so the others don't see a frozen copy of you.
    window.addEventListener('pagehide', () => {
      saveNow()
      if (!net.room) return
      rejoining = true // our own leave (a page restored from the back cache joins again)
      net.room.leave()
    })
    // The first ready call connects; later ones are sign-in / sign-out.
    bloxity.subscribeAuth((s) => {
      if (!s.ready) return
      const id = identity()
      if (replacedId) {
        if (id.userId === replacedId) return
        replacedId = ''
      }
      if (!net.connected) return void connect()
      const who = { token: id.token, username: id.username, pfp: id.pfp }
      if (id.userId === sentId) return send('identify', who)
      saveNow() // under the old id, before switching
      net.hydrated = false
      net.signedIn = false
      adopt(id.userId)
      send('identify', who)
    })
  } catch (err) {
    console.warn('[net] init failed', err)
    notice('Saving is unavailable: progress is not saved.')
  }
}
