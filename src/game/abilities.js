// The player's moves: Punch (F), Slide (C), Dash (Shift), the evolve skill on
// E (Double Punch by default; E interacts instead when something is in range)
// and the AUTO toggle. Moves cost energy and have cooldowns; they drive the
// body through player.motion, the avatar through the animator overlay, and
// the combat defense state (i-frames, low hitbox, decoy).
import { Color, MeshBasicMaterial, AdditiveBlending, Vector3 } from 'three'
import { ABILITIES, MOVES } from '../config.js'
import { inputState } from '../input.js'
import { getYaw } from '../camera.js'
import { impulse, motion, player } from '../player.js'
import { buildDefaultCharacter } from '../avatar/character.js'
import { defense, parryAt } from './combat.js'
import { burst, puff, ring, shake } from './fx.js'
import { sfx } from './audio.js'
import { afterimageTrail } from './afterimage.js'
import { changed, energyMax, live, save } from './state.js'

const deg = (d) => (d * Math.PI) / 180
const POSE = {
  punchR: { ArmR1: { x: deg(-95), z: deg(-8) }, ArmR2: { x: deg(-4) }, ArmL1: { x: deg(-30), z: deg(20) }, ArmL2: { x: deg(70) }, Spine1: { y: deg(-22) } },
  punchL: { ArmL1: { x: deg(-95), z: deg(8) }, ArmL2: { x: deg(-4) }, ArmR1: { x: deg(-30), z: deg(-20) }, ArmR2: { x: deg(70) }, Spine1: { y: deg(22) } },
  windup: { ArmR1: { x: deg(40), z: deg(-30) }, ArmR2: { x: deg(100) }, Spine1: { y: deg(35) } },
  slide: { LegL1: { x: deg(-80) }, LegL2: { x: deg(10) }, LegR1: { x: deg(-50) }, LegR2: { x: deg(70) }, ArmL1: { x: deg(30), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-30) }, Spine1: { x: deg(-10) } },
  dash: { ArmL1: { x: deg(60), z: deg(14) }, ArmR1: { x: deg(60), z: deg(-14) }, ArmL2: { x: deg(10) }, ArmR2: { x: deg(10) }, LegL1: { x: deg(-30) }, LegR1: { x: deg(35) }, LegL2: { x: deg(60) }, LegR2: { x: deg(20) } },
  pulse: { ArmL1: { x: deg(-20), z: deg(80) }, ArmR1: { x: deg(-20), z: deg(-80) }, Spine1: { x: deg(-8) } },
  flex: { ArmL1: { x: deg(-10), z: deg(85) }, ArmL2: { x: deg(-100) }, ArmR1: { x: deg(-10), z: deg(-85) }, ArmR2: { x: deg(-100) } },
}

export const abilityState = {
  energy: MOVES.energyBase,
  max: MOVES.energyBase,
  cd: { punch: 0, slide: 0, dash: 0, skill: 0 },
  cdMax: { punch: MOVES.punch.cooldown, slide: MOVES.slide.cooldown, dash: MOVES.dash.cooldown, skill: 1 },
}

const fwd = new Vector3()
const at = new Vector3()

export function createAbilities(hooks) {
  // hooks: { scene, getAnimator(), strike(center, radius, power) -> bool, interact() -> bool, toast(msg, kind) }
  let action = null // { pose, t, dur, pitch, bob, events: [{t, fn, done}] }
  let overclockT = 0
  let decoy = null

  const skillDef = () => ABILITIES.find((a) => a.id === save.ability) ?? ABILITIES[0]

  function forward(out) {
    return out.set(Math.sin(player.facing), 0, Math.cos(player.facing))
  }
  // The direction the stick/keys point (camera relative), or forward.
  function wishDir(out) {
    const mv = inputState.move
    if (Math.hypot(mv.x, mv.z) < 0.1) return forward(out)
    const yaw = getYaw()
    out.set(-Math.sin(yaw) * mv.z + Math.cos(yaw) * mv.x, 0, -Math.cos(yaw) * mv.z - Math.sin(yaw) * mv.x)
    return out.normalize()
  }

  function spend(cost, cdKey, cd) {
    if (abilityState.cd[cdKey] > 0) return false
    if (abilityState.energy < cost) {
      hooks.toast('Not enough energy!', 'warn')
      sfx.deny()
      return false
    }
    abilityState.energy -= cost
    abilityState.cd[cdKey] = cd
    abilityState.cdMax[cdKey] = cd
    return true
  }

  function play(pose, dur, events = [], pitch = 0, bob = 0) {
    action = { pose, t: 0, dur, pitch, bob, events: events.map((e) => ({ ...e, done: false })) }
  }

  // One punch landing `reach` ahead: parries bolts, hurts thugs.
  function strike(power = 1, radius = MOVES.punch.radius, reach = MOVES.punch.reach) {
    forward(fwd)
    const p = player.position
    at.set(p.x + fwd.x * reach, p.y + 1.0, p.z + fwd.z * reach)
    const parried = parryAt(at, radius + 0.4)
    const hit = hooks.strike(at, radius, power)
    sfx.punch()
    if (parried || hit) {
      sfx.impact()
      shake(0.2 + power * 0.06)
    }
    burst(at, power > 2 ? '#ffe23a' : '#ffffff', 6 + power * 4, { speed: 5 + power, up: 1, life: 0.25, size: 0.45, dir: fwd })
  }

  const punchSeq = (sides, gap, power) => {
    const events = sides.map((side, i) => ({ t: 0.06 + i * gap, fn: () => {
      action.pose = side === 'R' ? POSE.punchR : POSE.punchL
      strike(power)
    } }))
    play(sides[0] === 'R' ? POSE.punchR : POSE.punchL, 0.06 + sides.length * gap + 0.12, events)
  }

  const moves = {
    punch() {
      if (!spend(MOVES.punch.energy, 'punch', MOVES.punch.cooldown)) return
      punchSeq([Math.random() < 0.5 ? 'R' : 'L'], 0.2, 1)
    },
    slide() {
      if (!player.grounded || !spend(MOVES.slide.energy, 'slide', MOVES.slide.cooldown)) return
      wishDir(fwd)
      impulse(fwd.x * MOVES.slide.speed, fwd.z * MOVES.slide.speed, MOVES.slide.time)
      defense.sliding = true
      sfx.slide()
      play(POSE.slide, MOVES.slide.time + 0.1, [{ t: MOVES.slide.time, fn: () => (defense.sliding = false) }], 0.95, -0.55)
    },
    dash(speed = MOVES.dash.speed, time = MOVES.dash.time, iframes = MOVES.dash.iframes, color = '#22e6ff') {
      wishDir(fwd)
      impulse(fwd.x * speed, fwd.z * speed, time)
      defense.iframes = iframes
      sfx.dash()
      const p = player.position
      burst({ x: p.x, y: p.y + 1, z: p.z }, color, 14, { speed: 3, up: 0.5, life: 0.4, size: 0.7, gravity: 0, dir: fwd.clone().multiplyScalar(-1) })
      play(POSE.dash, time + 0.12, [], -0.35, 0)
      action.trail = color
      afterimageTrail(color, time)
    },
    skill() {
      const def = skillDef()
      if (!spend(def.energy, 'skill', def.cooldown)) return
      skills[def.id]?.()
    },
  }

  const skills = {
    double_punch: () => punchSeq(['R', 'L'], 0.2, 1.5),
    triple_strike: () => punchSeq(['R', 'L', 'R'], 0.17, 2),
    piston_punch: () => {
      play(POSE.windup, 0.6, [
        { t: 0.22, fn: () => {
          action.pose = POSE.punchR
          forward(fwd)
          impulse(fwd.x * 16, fwd.z * 16, 0.12)
          strike(5, 2.8, 2.4)
          ring({ x: at.x, y: player.position.y, z: at.z }, '#ffe23a', 6, 0.45)
          shake(0.7)
        } },
      ])
    },
    shock_pulse: () => {
      const p = player.position
      at.set(p.x, p.y + 1, p.z)
      const n = parryAt(at, 7.5)
      hooks.strike(at, 9, 2.5)
      ring({ x: p.x, y: p.y, z: p.z }, '#22e6ff', 9, 0.5)
      ring({ x: p.x, y: p.y + 1, z: p.z }, '#ffffff', 7, 0.35)
      burst(at, '#22e6ff', 40, { speed: 12, up: 1, life: 0.5, size: 0.5, gravity: 0 })
      sfx.pulse()
      shake(0.45)
      play(POSE.pulse, 0.45)
      if (n > 0) hooks.toast(`Shock Pulse fried ${n} shot${n > 1 ? 's' : ''}!`)
    },
    mantis_dash: () => {
      moves.dash(36, 0.28, 0.45, '#3dff6a')
      setTimeout(() => {
        const p = player.position
        at.set(p.x, p.y + 1, p.z)
        hooks.strike(at, 4, 3)
        parryAt(at, 3.5)
        burst(at, '#3dff6a', 24, { speed: 9, up: 2, life: 0.4, size: 0.5 })
      }, 260)
    },
    holo_decoy: () => {
      forward(fwd)
      const p = player.position
      const side = new Vector3(fwd.z, 0, -fwd.x).multiplyScalar(Math.random() < 0.5 ? 3 : -3)
      showDecoy(p.x + side.x, p.y, p.z + side.z)
      sfx.pulse()
    },
    overclock: () => {
      overclockT = MOVES.overclockTime
      live.overclock = 2
      changed()
      sfx.big()
      const p = player.position
      ring({ x: p.x, y: p.y, z: p.z }, '#ffe23a', 6, 0.6)
      play(POSE.flex, 0.7)
      hooks.toast('OVERCLOCK: 2x Dodge!', 'good')
    },
  }

  function showDecoy(x, y, z) {
    if (!decoy) {
      const body = buildDefaultCharacter()
      const mat = new MeshBasicMaterial({ color: new Color('#22e6ff').multiplyScalar(1.6), transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false })
      body.traverse((o) => {
        if (o.isMesh) {
          o.material = mat
          o.castShadow = false
        }
      })
      decoy = { body, mat, t: 0, pos: new Vector3() }
      hooks.scene.add(body)
    }
    decoy.t = MOVES.decoyTime
    decoy.pos.set(x, y, z)
    decoy.body.position.copy(decoy.pos)
    decoy.body.rotation.y = player.facing
    decoy.body.visible = true
    defense.decoy = decoy.pos
    burst({ x, y: y + 1, z }, '#22e6ff', 24, { speed: 5, up: 2, life: 0.5, size: 0.5 })
  }

  function use(name) {
    if (motion.stun > 0) return
    moves[name]?.()
  }

  function toggleAuto() {
    save.auto = !save.auto
    changed()
    sfx.click()
    hooks.toast(save.auto ? 'AUTO punch ON' : 'AUTO punch OFF')
  }

  return {
    use,
    toggleAuto,
    pressE() {
      if (!hooks.interact()) use('skill')
    },
    update(dt) {
      abilityState.max = energyMax()
      abilityState.energy = Math.min(abilityState.max, abilityState.energy + MOVES.energyRegen * dt)
      for (const k in abilityState.cd) abilityState.cd[k] = Math.max(0, abilityState.cd[k] - dt)
      abilityState.cdMax.skill = skillDef().cooldown

      if (overclockT > 0) {
        overclockT -= dt
        const p = player.renderPosition
        if (Math.random() < 0.5) burst({ x: p.x, y: p.y + 0.6 + Math.random() * 1.4, z: p.z }, '#ffe23a', 1, { speed: 1, up: 1.5, life: 0.5, size: 0.35, gravity: 0 })
        if (overclockT <= 0) {
          live.overclock = 1
          changed()
        }
      }
      if (decoy?.body.visible) {
        decoy.t -= dt
        decoy.mat.opacity = 0.35 + Math.sin(decoy.t * 30) * 0.12
        decoy.body.rotation.y += dt * 0.5
        if (decoy.t <= 0) {
          decoy.body.visible = false
          defense.decoy = null
          burst({ x: decoy.pos.x, y: decoy.pos.y + 1, z: decoy.pos.z }, '#22e6ff', 16, { speed: 4, up: 1, life: 0.4, size: 0.4 })
        }
      }

      // AUTO: punch whatever enemy is in reach, turning to face it first.
      if (save.auto && !action && motion.stun <= 0 && abilityState.cd.punch <= 0 && abilityState.energy >= MOVES.punch.energy) {
        const target = hooks.nearestTarget?.(player.position, MOVES.autoPunchRange)
        if (target) {
          player.facing = Math.atan2(target.x - player.position.x, target.z - player.position.z)
          moves.punch()
        }
      }

      const animator = hooks.getAnimator()
      if (action) {
        action.t += dt
        for (const e of action.events) {
          if (!e.done && action.t >= e.t) {
            e.done = true
            e.fn()
          }
        }
        if (action.trail) {
          const p = player.renderPosition
          puff({ x: p.x, y: p.y + 0.9, z: p.z }, action.trail, 1.1, 0.25, 0)
        }
        if (defense.sliding && Math.random() < 0.6) {
          const p = player.renderPosition
          puff({ x: p.x, y: p.y + 0.1, z: p.z }, '#b9a8ff', 0.7, 0.4, 0.8)
        }
        // Ease in fast, ease out over the last 30%.
        const k = action.t / action.dur
        const w = k < 0.15 ? k / 0.15 : k > 0.7 ? Math.max(0, (1 - k) / 0.3) : 1
        animator?.setOverlay(action.pose, w, action.pitch, action.bob)
        if (k >= 1) {
          action = null
          defense.sliding = false
          animator?.setOverlay(null)
        }
      } else animator?.setOverlay(null)
    },
  }
}
