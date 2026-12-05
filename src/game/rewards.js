// Paying the player: Dodge + XP for avoided attacks, Wins from The Run.
// Shows the floating numbers, plays the sounds and celebrates levels.
import { Vector3 } from 'three'
import { player } from '../player.js'
import { burst, popup, ring } from './fx.js'
import { sfx } from './audio.js'
import { addDodge, addWins, addXp, save } from './state.js'
import { fmt } from './format.js'

const head = new Vector3()
const levelListeners = []
export const onLevelUp = (fn) => levelListeners.push(fn)

function overHead() {
  const p = player.renderPosition
  return head.set(p.x, p.y + 2.3, p.z)
}

// how: 'miss' | 'iframe' | 'parry' | 'jump' | 'auto' | 'decoy'
// `where` (optional): show the gain there as "+N DODGES" instead of over the head.
export function payDodge(amount, xp = 1, how = 'miss', where = null) {
  addDodge(amount)
  save.stats.dodges++
  if (how === 'parry') save.stats.parries++
  const at = overHead()
  if (where) popup(where, `+${fmt(amount)} DODGES`, 'dodges', 1.3)
  else popup(at, `+${fmt(amount)}`, how === 'parry' ? 'parry' : 'gain')
  if (how === 'iframe' || how === 'jump' || how === 'parry') popup(at.clone().setY(at.y + 0.7), how === 'parry' ? 'PARRY!' : how === 'jump' ? 'HOP!' : 'PERFECT!', 'word', 0.8)
  if (how === 'parry') sfx.parry()
  else sfx.dodge()
  sfx.coin(1 + Math.min(0.5, Math.log10(Math.max(1, amount)) * 0.05))
  const gained = addXp(xp)
  if (gained > 0) {
    sfx.level()
    const p = player.renderPosition
    ring({ x: p.x, y: p.y, z: p.z }, '#ffe23a', 5, 0.7)
    burst(at, '#ffe23a', 30, { speed: 7, up: 4, life: 0.9, size: 0.6 })
    popup(at.clone().setY(at.y + 1), `LEVEL ${save.level}!`, 'big', 1.6)
    for (const fn of levelListeners) fn(save.level)
  }
}

export function payWins(amount, at = overHead()) {
  addWins(amount)
  popup(at, `+${fmt(amount)} Wins`, 'wins', 1.4)
  sfx.coin(1.3)
}
