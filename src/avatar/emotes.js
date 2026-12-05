// Boxity emotes (docs.bloxity.io "Emotes"): the portal's wheel picks one, the
// catalogue's clip plays on the standard rig. Clip values are degrees, deltas
// over the bind pose, XYZ order, smoothstep between keys.
import { Euler, MathUtils, Quaternion } from 'three'
import { boxityEnv } from '../boxityEnv.js'

let catalogue = null
function emotes() {
  return (catalogue ??= fetch(`${boxityEnv().apiUrl}/v1/avatar/emotes`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((body) => new Map((body.emotes ?? []).map((e) => [e.id, e])))
    .catch((err) => {
      console.warn('[emotes] catalogue unavailable', err)
      catalogue = null
      return new Map()
    }))
}

// Call once on a freshly loaded rig, before anything poses it.
export function captureBind(root) {
  if (!root || root.userData.bind) return
  const bind = {}
  for (const [name, node] of Object.entries(root.nodes ?? {})) bind[name] = node.quaternion.clone()
  root.userData.bind = bind
}

function sample(keys, t) {
  if (t <= keys[0][0]) return keys[0].slice(1)
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t <= b[0]) {
      let s = (t - a[0]) / (b[0] - a[0] || 1)
      s = s * s * (3 - 2 * s)
      return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * s)
    }
  }
  return keys[keys.length - 1].slice(1)
}

const q = new Quaternion()
const euler = new Euler()

// One character's playing emote. `update` runs after the animator, per frame.
export function createEmoter() {
  let id = ''
  let clip = null
  let time = 0
  let posed = null // the rig we rotated
  function restore() {
    if (posed && clip) for (const bone in clip.tracks) if (posed.userData.bind?.[bone]) posed.nodes[bone]?.quaternion.copy(posed.userData.bind[bone])
    posed = null
  }
  function stop() {
    restore()
    id = ''
    clip = null
  }
  return {
    get id() {
      return id
    },
    stop,
    play(next) {
      stop()
      if (!next) return
      id = next
      emotes().then((map) => {
        if (id !== next) return
        clip = map.get(next)?.clip ?? null
        time = 0
        if (!clip?.tracks) id = '' // unknown id: ignore quietly
      })
    },
    update(root, dt) {
      if (!clip?.tracks || !root?.userData.bind) return
      if (posed !== root) restore()
      posed = root
      time += dt
      if (!clip.loop && time > clip.len) return stop()
      const at = clip.loop && clip.len > 0 ? time % clip.len : time
      for (const bone in clip.tracks) {
        const node = root.nodes[bone]
        const bind = root.userData.bind[bone]
        const keys = clip.tracks[bone]
        if (!node || !bind || !keys?.length) continue
        const v = sample(keys, at)
        node.quaternion.copy(bind).multiply(q.setFromEuler(euler.set(v[0] * MathUtils.DEG2RAD, v[1] * MathUtils.DEG2RAD, v[2] * MathUtils.DEG2RAD, 'XYZ')))
      }
    },
  }
}
