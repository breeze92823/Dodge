// Procedural locomotion animator, ported from Clean Leaves for Loot (itself from
// +1 Cut Grass Adventure's PlayerAnimator + LocomotionCycle). States idle / run /
// airborne / landing are blended through pose buffers; the walk and run are ONE
// cycle at two depths, its phase advancing with distance travelled so the feet
// stay planted at any speed. Writes only to bones and the avatar root's
// rotation / position.y (the player group owns world placement).
import { ANIM, WALL } from '../config.js'
import { BONE_INDEX, PlayerRig, PoseBuffer } from './rig.js'

const TAU = Math.PI * 2
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const smoothstep = (e0, e1, v) => ease(clamp((v - e0) / (e1 - e0 || 1), 0, 1))
const kneeCurve = (phase) => {
  const raw = Math.sin(phase - Math.PI / 2.6)
  return raw > 0 ? raw * raw : 0
}

const L = ANIM.locomotion

export function makeAnimator(root) {
  if (!root) return null
  return new PlayerAnimator(root)
}

export function disposeAnimator(animator) {
  animator?.dispose()
}

class PlayerAnimator {
  constructor(root) {
    this.root = root
    this.rig = new PlayerRig(root)
    this.target = new PoseBuffer()
    this.from = new PoseBuffer()
    this.output = new PoseBuffer()
    this.scratch = new PoseBuffer()
    this.state = 'idle'
    this.stateTime = 0
    this.blendTime = 0
    this.blendDuration = 0
    this.phase = 0
    this.idleTime = 0
    this.airTime = 0
    this.bank = 0
    // Action overlay (abilities.js): a partial pose blended over locomotion.
    this.overlayDef = null
    this.overlayW = 0
    this.overlayPitch = 0
    this.overlayBob = 0
    // Wall-run lean (rad, + = top tilts to the rig's -X) and the wall-jump cartwheel.
    this.wallTilt = 0
    this.flipT = 1
    this.flipDir = 1
    this.kicks = 0
  }

  // def: { Bone: {x, y, z} } for the bones the action drives; w 0..1; pitch tilts
  // the whole body (+ = lean back), bob lowers it (slide). Pass null to clear.
  setOverlay(def, w = 1, pitch = 0, bob = 0) {
    this.overlayDef = def
    this.overlayW = def ? w : 0
    this.overlayPitch = pitch
    this.overlayBob = bob
  }

  dispose() {
    this.rig.resetToBindPose()
    this.root.rotation.set(0, 0, 0)
    this.root.position.y = 0
  }

  // input: { grounded, speed, verticalVelocity, turn (-1..1), wall (-1 / 0 / +1: the
  // side of the rig a wall is on while wall-running), kicks (wall-jump counter) }
  update(dt, input) {
    if (!(dt > 0)) return
    this.stateTime += dt
    this.resolveState(dt, input)
    this.writePose(dt, input)
    this.blend(dt)
    if (this.overlayDef && this.overlayW > 0) {
      const out = this.output.rotations
      const w = this.overlayW
      for (const bone in this.overlayDef) {
        const r = this.overlayDef[bone]
        const at = BONE_INDEX[bone] * 3
        out[at] += ((r.x ?? 0) - out[at]) * w
        out[at + 1] += ((r.y ?? 0) - out[at + 1]) * w
        out[at + 2] += ((r.z ?? 0) - out[at + 2]) * w
      }
    }
    this.rig.applyPose(this.output)
    this.applyVisual(dt, input)
  }

  resolveState(dt, input) {
    if (input.kicks !== undefined && input.kicks !== this.kicks) {
      // Kicked off a wall: cartwheel away from it.
      this.kicks = input.kicks
      this.flipT = 0
      this.flipDir = this.wallTilt >= 0 ? 1 : -1
    }
    if (input.wall) {
      this.airTime = 0
      this.setState('wallrun', 0.1)
      return
    }
    if (!input.grounded) {
      // Ignore the few frames of a step down a ledge; only a real drop is airborne.
      this.airTime += dt
      if (this.airTime > ANIM.airborneDelay) this.setState('airborne', ANIM.transitions.toAirborne)
      return
    }
    this.airTime = 0
    if (this.state === 'airborne') {
      this.setState('landing', ANIM.transitions.toLanding)
      return
    }
    if (this.state === 'landing' && this.stateTime < ANIM.landing.duration) return
    this.setState(input.speed < L.idleSpeed ? 'idle' : 'run', ANIM.transitions.toLocomotion)
  }

  setState(next, duration) {
    if (next === this.state) return
    this.from.copyFrom(this.output)
    this.state = next
    this.stateTime = 0
    this.blendTime = 0
    this.blendDuration = duration
  }

  writePose(dt, input) {
    const t = this.target
    switch (this.state) {
      case 'idle': {
        // Ease the stride back to a neutral standing phase.
        const goal = this.phase > Math.PI ? TAU : 0
        this.phase += (goal - this.phase) * (1 - Math.exp(-8 * dt))
        if (this.phase >= TAU - 1e-4) this.phase = 0
        this.idleTime += dt
        const breath = Math.sin(this.idleTime * ANIM.idle.breathFrequency * TAU)
        t.applyDefinition(ANIM.idle.basePose)
        t.add('Spine1', breath * ANIM.idle.breathAmount)
        t.add('Neck1', -breath * ANIM.idle.breathAmount * 0.6)
        t.bobY = breath * ANIM.idle.breathBob
        break
      }
      case 'run': {
        const frequency = clamp(input.speed / L.strideDistance, L.minFrequency, L.maxFrequency)
        this.phase = (this.phase + frequency * TAU * dt) % TAU
        this.writeLocomotion(t, input.speed)
        break
      }
      case 'wallrun': {
        // A sprint cycle, a touch faster than the ground run, arms pumping wide;
        // the body leans off the wall in applyVisual.
        const speed = Math.max(input.speed, L.sprintSpeed)
        const frequency = clamp(speed / L.strideDistance, L.minFrequency, L.maxFrequency) * 1.1
        this.phase = (this.phase + frequency * TAU * dt) % TAU
        this.writeLocomotion(t, speed)
        const side = input.wall
        // The arm by the wall reaches out to it, the outer one swings wide for balance.
        const near = side > 0 ? 'ArmR1' : 'ArmL1'
        const far = side > 0 ? 'ArmL1' : 'ArmR1'
        t.add(near, -0.35, 0, side * 0.9)
        t.add(far, 0, 0, -side * 0.55)
        t.add('Neck1', 0.1, 0, side * 0.35) // head stays level-ish, looking ahead
        t.bobY *= 0.5
        break
      }
      case 'airborne': {
        const rising = clamp(input.verticalVelocity / ANIM.airborne.velocityReference, -1, 1)
        t.applyDefinition(ANIM.airborne.fall)
        this.scratch.applyDefinition(ANIM.airborne.rise)
        t.lerpBetween(t, this.scratch, clamp(0.5 + rising * 0.5, 0, 1))
        t.bobY = 0
        break
      }
      case 'landing': {
        const depth = 1 - ease(clamp(this.stateTime / ANIM.landing.duration, 0, 1))
        t.applyDefinition(ANIM.landing.pose, depth)
        t.bobY = ANIM.landing.bobY * depth
        break
      }
    }
  }

  // One cycle at two depths (walk -> run), derived from actual speed.
  writeLocomotion(out, speed) {
    const run = smoothstep(L.walkSpeed, L.runSpeed, speed)
    const sprint = smoothstep(L.runSpeed, L.sprintSpeed, speed) * 0.4
    const depth = (d) => lerp(lerp(d.walk, d.run, run), d.sprint, sprint)
    const phase = this.phase
    const swing = Math.sin(phase)
    const opposite = -swing
    const hip = depth(L.hipSwing)
    const knee = depth(L.kneeBend)
    const arm = depth(L.armSwing)
    const elbow = depth(L.elbowBend)
    const twist = depth(L.torsoTwist)
    const lean = depth(L.torsoLean)
    const headTwist = depth(L.headCounterTwist)
    const roll = depth(L.torsoRoll)
    const bob = depth(L.bob)

    out.reset()
    // Thighs half a cycle apart; the stride is pushed back more than forward at speed.
    const back = 1 + sprint * 0.35
    out.set('LegL1', hip * (swing > 0 ? swing : swing * back))
    out.set('LegR1', hip * (opposite > 0 ? opposite : opposite * back))
    out.set('LegL2', knee * kneeCurve(phase))
    out.set('LegR2', knee * kneeCurve(phase + Math.PI))
    // Arms counter-swing against the leg on the same side.
    out.set('ArmL1', arm * opposite - sprint * 0.25, 0, sprint * 0.12)
    out.set('ArmR1', arm * swing - sprint * 0.25, 0, -sprint * 0.12)
    out.set('ArmL2', elbow + elbow * 0.35 * Math.max(0, opposite))
    out.set('ArmR2', elbow + elbow * 0.35 * Math.max(0, swing))
    // Torso leans in, twists with the stride and rolls on the footfall.
    out.set('Spine1', lean, twist * opposite, roll * Math.sin(phase * 2))
    out.set('Spine2', lean * 0.4, twist * 0.5 * opposite, 0)
    out.set('Neck1', -lean * 0.7, headTwist * swing, 0)
    out.bobY = -bob * Math.cos(phase * 2)
  }

  blend(dt) {
    if (this.blendDuration > 0) {
      this.blendTime += dt
      const t = clamp(this.blendTime / this.blendDuration, 0, 1)
      this.output.lerpBetween(this.from, this.target, ease(t))
      if (t >= 1) this.blendDuration = 0
    } else {
      this.output.copyFrom(this.target)
    }
  }

  applyVisual(dt, input) {
    const wantBank = this.state === 'run' ? -input.turn * L.bankAngle * 0.6 : 0
    this.bank += (wantBank - this.bank) * (1 - Math.exp(-L.bankRate * dt))
    const tilt = (input.wall || 0) * WALL.tilt
    this.wallTilt += (tilt - this.wallTilt) * (1 - Math.exp(-(tilt ? 14 : 8) * dt))
    let flip = 0
    if (this.flipT < 1) {
      this.flipT = Math.min(1, this.flipT + dt / 0.5)
      flip = this.flipDir * TAU * ease(this.flipT)
    }
    this.root.rotation.set(-this.overlayPitch * this.overlayW, 0, this.bank + this.wallTilt + flip)
    this.root.position.y = this.output.bobY + this.overlayBob * this.overlayW
    // The cartwheel turns round the hips, not the feet.
    const h = 0.95
    this.root.position.x = flip ? h * Math.sin(flip) : 0
    this.root.position.y += flip ? h * (1 - Math.cos(flip)) : 0
  }
}
