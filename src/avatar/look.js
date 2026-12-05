// Builds an avatar wearing a Boxity "look" ({ e: equipped ids, p: proportions }),
// the same way for you and for the other players: a custom character if one is
// worn, else the platform character kit on the base rig, else the manual CDN
// recipe (loader.js). Never throws for a look: the worst case is the default character.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PLAYER_DIMS, RIG_HEIGHT } from '../config.js'
import * as bloxity from '../bloxity.js'
import { loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories } from './loader.js'
import { isEquipped } from './cdn.js'
import { captureBind } from './emotes.js'

const characters = new Map() // glbUrl -> promise of the loaded file

async function loadCharacter(url) {
  let file = characters.get(url)
  if (!file) {
    file = new GLTFLoader().loadAsync(url)
    characters.set(url, file)
    file.catch(() => characters.delete(url))
  }
  const root = cloneSkeleton((await file).scene)
  root.name = 'character'
  root.nodes = {}
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.frustumCulled = false
    }
    if (o.name) root.nodes[o.name] = o
  })
  root.animations = []
  root.scale.setScalar(PLAYER_DIMS.height / RIG_HEIGHT) // player.glb units
  return root
}

async function build(look) {
  const e = look?.e
  if (!e) return loadBaseCharacter()
  if (isEquipped(e.characterId)) {
    try {
      const character = await bloxity.getCharacterFor(e)
      if (character?.glbUrl) return await loadCharacter(character.glbUrl)
    } catch (err) {
      console.warn('[look] custom character failed; drawing the regular avatar', err)
    }
  }
  const root = await loadBaseCharacter()
  captureBind(root)
  const outfit = await bloxity.dressRig(THREE, GLTFLoader, root, bloxity.outfitKey(look))
  if (outfit) root.userData.outfit = outfit
  else {
    await attachEquippedAccessories(root, e, { skinTextureUrl: bloxity.skinTextureUrlFor(e) })
    applyProportions(root, look.p)
  }
  return root
}

export async function buildAvatar(look) {
  const root = await build(look)
  captureBind(root) // emotes are deltas over the bind pose
  return root
}

// Body sliders moved. False = this avatar cannot follow in place; rebuild it.
export async function reshapeAvatar(root, look) {
  const outfit = root?.userData.outfit
  if (outfit) return !!(await outfit.update(bloxity.outfitKey(look)).catch(() => false))
  applyProportions(root, look?.p)
  return true
}

export function disposeAvatar(root) {
  try {
    root?.userData.outfit?.dispose()
  } catch {
    // Already gone.
  }
}
