// Pets: hatched from the Drop Pods (Wins + a zone requirement), each adds to
// the Dodge multiplier. The best PETS_EQUIPPED (or your picks) float behind
// you as little drones.
import { Vector3 } from 'three'
import { PETS, PODS } from '../config.js'
import { player } from '../player.js'
import { buildPet } from './models.js'
import { burst, ring } from './fx.js'
import { sfx } from './audio.js'
import { givePet, onChange, petDef, save, spendWins } from './state.js'
import { fmt } from './format.js'

export function rollPet(podId) {
  const list = PETS[podId]
  const total = list.reduce((s, p) => s + p.weight, 0)
  let r = Math.random() * total
  for (const p of list) {
    r -= p.weight
    if (r <= 0) return p
  }
  return list[list.length - 1]
}

// A drone for pet `id`, starting over `at`; null for an unknown id.
export function addDrone(scene, id, at) {
  const def = petDef(id)
  if (!def) return null
  const mesh = buildPet(def)
  const pos = new Vector3(at.x, at.y + 2, at.z)
  mesh.position.copy(pos)
  scene.add(mesh)
  return { mesh, pos, def }
}

export function removeDrone(scene, drone) {
  scene.remove(drone.mesh)
  drone.mesh.traverse((o) => o.geometry?.dispose()) // baked per drone; materials are shared
}

// Floats drones behind a player standing at `p`, facing `f` (rad).
export function flyDrones(drones, p, f, dt, t) {
  let i = 0
  const n = drones.size ?? drones.length
  for (const s of drones.values()) {
    // Fan out behind the player.
    const spread = n > 1 ? (i / (n - 1) - 0.5) * 2.4 : 0
    const k = 1 - Math.exp(-6 * dt)
    s.pos.x += (p.x - Math.sin(f) * 2.2 + Math.cos(f) * spread - s.pos.x) * k
    s.pos.y += (p.y + 2.1 + Math.sin(t * 2.4 + i * 1.7) * 0.18 - s.pos.y) * k
    s.pos.z += (p.z - Math.cos(f) * 2.2 - Math.sin(f) * spread - s.pos.z) * k
    s.mesh.position.copy(s.pos)
    s.mesh.rotation.y = f + Math.sin(t * 1.3 + i) * 0.3
    s.mesh.rotation.z = Math.sin(t * 2 + i) * 0.1
    i++
  }
}

export function createPets(scene, pods, hooks) {
  const shown = new Map() // uid -> { mesh, pos }
  let key = ''

  function sync() {
    const eq = save.pets.filter((p) => p.eq)
    const k = eq.map((p) => p.uid).join(',')
    if (k === key) return
    key = k
    for (const [uid, s] of shown) {
      if (!eq.some((p) => p.uid === uid)) {
        removeDrone(scene, s)
        shown.delete(uid)
      }
    }
    for (const p of eq) {
      if (shown.has(p.uid)) continue
      const drone = addDrone(scene, p.id, player.position)
      if (drone) shown.set(p.uid, drone)
    }
  }

  function refreshPodLabels() {
    for (const pod of pods) {
      const locked = save.bestZone < pod.def.zone
      pod.label.set([pod.def.name, locked ? `Reach Zone ${pod.def.zone}` : `${fmt(pod.def.price)} Wins`], {
        colors: [pod.def.color, locked ? '#ff7a9a' : '#ffe23a'],
      })
    }
  }
  let lastZone = -1
  onChange(() => {
    sync()
    if (save.bestZone !== lastZone) {
      lastZone = save.bestZone
      refreshPodLabels()
    }
  })
  sync()
  refreshPodLabels()

  function hatch(podDef, free = false) {
    if (save.bestZone < podDef.zone) {
      hooks.toast(`${podDef.name}: reach Zone ${podDef.zone} first`, 'warn')
      sfx.deny()
      return null
    }
    if (!free && !spendWins(podDef.price)) {
      hooks.toast(`Need ${fmt(podDef.price)} Wins`, 'warn')
      sfx.deny()
      return null
    }
    const def = rollPet(podDef.id)
    const pet = givePet(def.id, podDef.id)
    const pod = pods.find((p) => p.def.id === podDef.id)
    const at = pod ? pod.core.position : player.position
    burst(at, podDef.color, 50, { speed: 10, up: 4, life: 0.9, size: 0.7 })
    ring({ x: at.x, y: 0.5, z: at.z }, podDef.color, 6, 0.6)
    sfx.hatch()
    hooks.showHatch(def, podDef, pet)
    return pet
  }

  return {
    hatch,
    hatchById(podId, free) {
      const d = PODS.find((p) => p.id === podId)
      return d ? hatch(d, free) : null
    },
    update(dt, t) {
      flyDrones(shown, player.renderPosition, player.facing, dt, t)
    },
  }
}
