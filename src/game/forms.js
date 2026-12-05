// Forms: your evolve implants, shown on the avatar. Each evolve level adds a
// part (gorilla fist, mantis blades, visor, chest armour, spine, leg plates,
// shoulder boosters); Human Wear hides them; Cyborg makes them glow harder;
// Robot / Gold re-skin the whole body in chrome / gold. Parts are positioned in
// character space and parented to the bone they ride on, computed at bind pose.
import { BoxGeometry, Euler, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { neon } from '../propkit.js'
import { FORMS } from '../config.js'
import { currentForm, save } from './state.js'

let mats = null
function materials() {
  if (mats) return mats
  mats = {
    steel: new MeshStandardMaterial({ color: '#6b7186', roughness: 0.3, metalness: 0.9 }),
    dark: new MeshStandardMaterial({ color: '#1b1a26', roughness: 0.45, metalness: 0.7 }),
    chrome: new MeshStandardMaterial({ color: '#d8deea', roughness: 0.16, metalness: 1 }),
    gold: new MeshStandardMaterial({ color: '#ffc93a', roughness: 0.22, metalness: 1 }),
    cyan: neon('#22e6ff', 3),
    green: neon('#3dff6a', 3),
    pink: neon('#ff2bd6', 3),
    cyanHot: neon('#22e6ff', 5),
  }
  return mats
}
const geo = (w, h, d) => new BoxGeometry(w, h, d)

// [bone, size, offset from the bone pivot (rig units, character axes), material key, rotation]
// Character faces +Z; ArmL is on +X. Arms and legs hang 2.4 units down from their pivots.
function partsFor(level) {
  const p = []
  if (level >= 1) {
    p.push(['ArmR1', [1.2, 1.35, 1.2], [0, -1.75, -0.4], 'steel'])
    p.push(['ArmR1', [1.25, 0.28, 1.25], [0, -1.05, -0.4], 'dark'])
    p.push(['ArmR1', [0.16, 0.8, 0.08], [0, -1.75, 0.24], 'glow'])
  }
  if (level >= 2) {
    for (const s of [-1, 1]) p.push([s > 0 ? 'ArmL1' : 'ArmR1', [0.1, 0.2, 2.4], [s * 0.42, -1.9, 0.5], 'green', [0.5, 0, 0]])
  }
  if (level >= 3) p.push(['Neck1', [1.9, 0.34, 0.24], [0, 1.0, 0.98], 'glow'])
  if (level >= 4) {
    p.push(['Spine1', [1.7, 1.3, 0.24], [0, 1.6, 0.62], 'dark'])
    p.push(['Spine1', [1.0, 0.12, 0.08], [0, 1.6, 0.76], 'glow'])
  }
  if (level >= 5) for (let i = 0; i < 4; i++) p.push(['Spine1', [0.55, 0.36, 0.3], [0, 0.4 + i * 0.55, -0.66], i % 2 ? 'steel' : 'glow'])
  if (level >= 6) {
    for (const s of [-1, 1]) {
      p.push([s > 0 ? 'LegL1' : 'LegR1', [0.86, 1.0, 0.3], [0, -1.6, 0.44], 'steel'])
      p.push([s > 0 ? 'LegL1' : 'LegR1', [0.12, 0.8, 0.06], [0, -1.6, 0.62], 'glow'])
    }
  }
  if (level >= 7) {
    for (const s of [-1, 1]) {
      p.push([s > 0 ? 'ArmL1' : 'ArmR1', [1.15, 0.5, 1.15], [0, 0.15, -0.4], 'steel'])
      p.push([s > 0 ? 'ArmL1' : 'ArmR1', [1.18, 0.1, 0.36], [0, 0.45, -0.4], 'glow'])
    }
  }
  return p
}

const rootInv = new Matrix4()
const boneInRoot = new Matrix4()
const want = new Matrix4()
const pos = new Vector3()
const q = new Quaternion()
const one = new Vector3(1, 1, 1)

// Re-dresses `root` (an avatar from character.js) for the current form.
// `animator` is needed to put the rig in its bind pose while measuring. `who`
// ({ formId, evolve }) dresses another player; without it, you.
export function applyForm(root, animator, who) {
  if (!root?.nodes) return
  const m = materials()
  const form = who ? (FORMS.find((f) => f.id === who.formId) ?? FORMS[0]) : currentForm()
  const level = who ? who.evolve : save.evolve
  // Remove old implants and restore the original look.
  const old = []
  root.traverse((o) => {
    if (o.userData.implant) old.push(o)
  })
  for (const o of old) o.parent.remove(o)
  root.traverse((o) => {
    if ((o.isMesh || o.isSkinnedMesh) && o.userData.origMat) {
      o.material = o.userData.origMat
      delete o.userData.origMat
    }
  })
  if (form.id === 'human' || level < 1) return

  // Robot / Gold: everything but the implants turns to metal.
  if (form.id === 'robot' || form.id === 'gold') {
    const skin = form.id === 'gold' ? m.gold : m.chrome
    root.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.userData.origMat = o.material
        o.material = skin
      }
    })
  }
  const glow = form.id === 'augmented' ? m.cyan : m.cyanHot
  const posed = animator?.rig
  posed?.resetToBindPose()
  const savedRot = root.rotation.clone()
  const savedY = root.position.y
  root.rotation.set(0, 0, 0)
  root.position.y = 0
  root.updateMatrixWorld(true)
  rootInv.copy(root.matrixWorld).invert()
  for (const [boneName, size, off, matKey, rot] of partsFor(level)) {
    const bone = root.nodes[boneName]
    if (!bone) continue
    boneInRoot.multiplyMatrices(rootInv, bone.matrixWorld)
    pos.setFromMatrixPosition(boneInRoot).add(new Vector3(...off))
    q.setFromEuler(new Euler(...(rot ?? [0, 0, 0])))
    want.compose(pos, q, one)
    const local = boneInRoot.clone().invert().multiply(want)
    const mesh = new Mesh(geo(...size), matKey === 'glow' ? glow : m[matKey])
    mesh.userData.implant = true
    mesh.castShadow = true
    local.decompose(mesh.position, mesh.quaternion, mesh.scale)
    bone.add(mesh)
  }
  root.rotation.copy(savedRot)
  root.position.y = savedY
  root.updateMatrixWorld(true)
}
