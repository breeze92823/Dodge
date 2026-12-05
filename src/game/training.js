// Training pads: stand on an unlocked pad and its turret attacks you. Every
// attack you avoid (move, jump, slide, dash, punch it, or let AUTO jink for
// you) pays Dodge. Getting hit knocks you back and stuns you briefly.
import { Vector3 } from 'three'
import { ATTACK_WORTH, PAD_HALF, PARRY_BONUS, TRAIN_RETURN } from '../config.js'
import { impulse, motion, player } from '../player.js'
import { inputState } from '../input.js'
import { retint } from '../propkit.js'
import { aimPoint, fireBeam, fireBolt, fireHalo, hurtPlayer } from './combat.js'
import { ring } from './fx.js'
import { autoDodge } from './afterimage.js'
import { sfx } from './audio.js'
import { payDodge } from './rewards.js'
import { dodgeGain, padUnlocked, save } from './state.js'

const aim = new Vector3()
const muzzle = new Vector3()
const dir = new Vector3()
const LOCK_GREY = '#5b5470'

export function createTraining(pads, hooks) {
  let onPad = null // the pad entry the player stands on (unlocked or not)
  let lastRebirths = -1
  let lockToastFor = null
  let home = null // the pad being auto-trained on: knocked off it, you drift back

  const states = pads.map((pad) => {
    const def = pad.def
    const st = { pad, t: 1.2, burst: 0, burstT: 0, spin: 0, yaw: pad.head.pivot.rotation.y, baseYaw: pad.head.pivot.rotation.y, muzzleIdx: 0 }
    st.ctx = {
      decoyable: true,
      onDodge(attack, how) {
        if (onPad !== pad) return // walked off: no pay
        const worth = ATTACK_WORTH[def.kind] * (how === 'parry' ? PARRY_BONUS : 1)
        payDodge(dodgeGain(def.mult, worth), Math.max(1, Math.round((1 + Math.round(Math.log2(def.mult))) * worth)), how)
      },
      onHit(attack) {
        // Pads always auto-train: every shot is dodged on its own.
        if (onPad === pad) {
          autoDodge(attack, 'AUTO', { x: def.x, z: def.z })
          return false
        }
        hurtPlayer(attack)
        return true
      },
    }
    return st
  })

  function refreshLocks() {
    for (const st of states) {
      const { def, glow, nameLabel } = st.pad
      if (padUnlocked(def)) {
        retint(glow, def.color)
        nameLabel.set([def.name, `x${def.mult}`], { colors: ['#ffffff', def.color] })
      } else {
        retint(glow, LOCK_GREY)
        nameLabel.set([`LOCKED: ${def.name}`, `Rebirth ${def.rebirths} to unlock`], { colors: ['#ffffff', '#c9c2dd'], sizes: [52, 44] })
      }
    }
  }

  function fire(st) {
    const { def, head } = st.pad
    const mz = head.muzzles
    const dist = head.pivot.position.distanceTo(player.position)
    switch (def.kind) {
      case 'bolt':
      case 'twin':
        for (let i = 0; i < mz.length; i++) {
          mz[i].getWorldPosition(muzzle)
          aimPoint(aim, def.kind === 'twin' ? 0.12 : 0)
          fireBolt({ from: muzzle, to: aim, speed: def.speed, color: def.color, ctx: st.ctx, life: 3 })
        }
        sfx.shoot('bolt', dist)
        break
      case 'rocket': {
        mz[st.muzzleIdx++ % mz.length].getWorldPosition(muzzle)
        aimPoint(aim)
        dir.subVectors(aim, muzzle).normalize()
        dir.y += 0.35
        fireBolt({ from: muzzle, dir, speed: def.speed, color: def.color, ctx: st.ctx, kind: 'rocket', target: () => aimPoint(aim).setY(aim.y - 0.6), life: 4.5 })
        sfx.shoot('rocket', dist)
        break
      }
      case 'gatling':
        st.burst = 6
        st.burstT = 0
        break
      case 'rail':
        mz[0].getWorldPosition(muzzle)
        aimPoint(aim)
        fireBeam({ from: muzzle, to: aim, warn: 0.75, color: def.color, ctx: st.ctx, len: 34 })
        break
      case 'halo':
        muzzle.copy(head.pivot.position).setY(0)
        fireHalo({ from: muzzle, speed: def.speed, max: 24, color: def.color, ctx: st.ctx, height: 0.75 })
        ring(muzzle, def.color, 3, 0.4)
        break
    }
  }

  return {
    get onPad() {
      return onPad && padUnlocked(onPad.def) ? onPad : null
    },
    update(dt, t) {
      if (save.rebirths !== lastRebirths) {
        lastRebirths = save.rebirths
        refreshLocks()
      }
      // Which pad is the player on?
      const p = player.position
      let now = null
      for (const pad of pads) {
        if (Math.abs(p.x - pad.def.x) < PAD_HALF && Math.abs(p.z - pad.def.z) < PAD_HALF && p.y < 2) now = pad
      }
      if (now !== onPad) {
        onPad = now
        if (now && !padUnlocked(now.def)) {
          if (lockToastFor !== now) hooks.toast(`Rebirth ${now.def.rebirths} to unlock ${now.def.name}`, 'warn')
          lockToastFor = now
          sfx.deny()
        } else if (now) {
          lockToastFor = null
          ring({ x: now.def.x, y: 0.2, z: now.def.z }, now.def.color, PAD_HALF * 1.4, 0.6)
          sfx.zone()
          const st = states.find((s) => s.pad === now)
          st.t = 0.9
        }
      }

      // Auto-train: a sidestep or a hit that knocks you off the pad walks you back
      // onto it, unless you steer yourself (then you have left on purpose).
      if (onPad && padUnlocked(onPad.def)) home = onPad
      const steering = Math.abs(inputState.move.x) + Math.abs(inputState.move.z) > 0.1
      if (steering) home = null
      else if (home && !onPad && motion.lock <= 0 && motion.stun <= 0) {
        const dx = home.def.x - p.x
        const dz = home.def.z - p.z
        const d = Math.hypot(dx, dz)
        if (d > PAD_HALF + TRAIN_RETURN.range) home = null
        else impulse((dx / d) * TRAIN_RETURN.speed, (dz / d) * TRAIN_RETURN.speed, 0.05, true)
      }

      for (const st of states) {
        const { def, head } = st.pad
        const active = onPad === st.pad && padUnlocked(def)
        // Aim: track the target while active, idle sweep otherwise.
        let want = st.baseYaw + Math.sin(t * 0.5 + def.x) * 0.35
        if (active) {
          aimPoint(aim)
          want = Math.atan2(aim.x - head.pivot.position.x, aim.z - head.pivot.position.z)
        }
        const diff = Math.atan2(Math.sin(want - st.yaw), Math.cos(want - st.yaw))
        st.yaw += diff * Math.min(1, dt * (active ? 9 : 2))
        head.pivot.rotation.y = st.yaw
        if (head.bobber) head.pivot.position.y = 3.9 + Math.sin(t * 2.2 + def.z) * 0.2
        if (head.ring) head.ring.rotation.y += dt * (active ? 3 : 0.8)
        if (head.spin) {
          st.spin = Math.max(active && st.burst > 0 ? 30 : 0, st.spin - dt * 20)
          head.spin.rotation.z += st.spin * dt
        }
        if (!active) {
          st.burst = 0
          continue
        }
        // Gatling volley in progress.
        if (st.burst > 0) {
          st.spin = 30
          st.burstT -= dt
          if (st.burstT <= 0) {
            st.burstT = 0.09
            st.burst--
            head.muzzles[0].getWorldPosition(muzzle)
            aimPoint(aim, 0.05)
            aim.x += (Math.random() - 0.5) * 1.6
            aim.y += (Math.random() - 0.5) * 0.8
            aim.z += (Math.random() - 0.5) * 1.6
            fireBolt({ from: muzzle, to: aim, speed: def.speed, color: def.color, ctx: st.ctx, life: 3, scale: 0.8 })
            sfx.shoot('gatling', head.pivot.position.distanceTo(player.position))
          }
        }
        st.t -= dt
        if (st.t <= 0) {
          st.t = def.interval * (0.9 + Math.random() * 0.2)
          fire(st)
        }
      }
    },
  }
}
