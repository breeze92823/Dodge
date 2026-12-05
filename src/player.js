import { inputState } from './input.js'
import { getYaw, syncYawToPlayer } from './camera.js'
import { isFirstPerson } from './modes.js'
import { RAPIER, alpha, onTick, world } from './physics.js'
import { PHYSICS, PLAYER_DIMS, SPAWN, SPAWN_FACING, WALL } from './config.js'

// The local player singleton, mutated in place. A kinematic Rapier capsule
// driven by Rapier's KinematicCharacterController: it slides along walls,
// autosteps small ledges, climbs slopes up to PHYSICS.maxSlope, snaps down
// steps and shoves dynamic bodies (crates, balls) with PHYSICS.pushMass.
// Gravity, jumping (with coyote time and a jump buffer) and acceleration are
// ours; collision resolution is Rapier's. Stepped once per physics tick.
export const player = {
  position: { x: 0, y: 0, z: 0 }, // capsule base (feet), at the latest tick
  renderPosition: { x: 0, y: 0, z: 0 }, // feet, interpolated for this frame
  velocity: { x: 0, y: 0, z: 0 },
  grounded: true,
  facing: SPAWN_FACING, // yaw the character model faces, radians
  dims: { ...PLAYER_DIMS },
}

// Moves the game forces on the body (abilities.js, hits): `lock` seconds of a
// fixed horizontal velocity (dash, slide, knockback) and `stun` seconds of no input.
// `stop`: the body halts dead when the lock ends (no slide-out), for the tiny auto-dodge slip.
export const motion = { lock: 0, lx: 0, lz: 0, stun: 0, face: true, stop: false }
const STILL = { x: 0, z: 0 }

// Wall-running (The Run's blue stud walls, registered by run.js). A wall is a
// vertical face at x = `x` running from z0 down to z1 (z0 > z1), floor y0 to
// top y1; `side` = +1 when the wall's body is on the +X side of its face.
// Airborne beside one and moving along it, you stick and run (WALL in config);
// Jump kicks off it. `kicks` / `grabs` count up so the animator / fx can react.
export const walls = []
export const wallRun = { active: false, wall: null, side: 0, dir: -1, t: 0, last: null, lastT: 9, kicks: 0, grabs: 0, ends: 0 }
// Extra m/s added to the move this step (conveyor belts, hover lifts): set by the lane every frame.
export const external = { x: 0, z: 0 }

function grabWall(dt) {
  const p = player.position
  const r = PLAYER_DIMS.radius
  for (const w of walls) {
    if (p.z > w.z0 || p.z < w.z1) continue
    if (p.y < w.y0 - 1.3 || p.y > w.y1 - 1.2) continue
    const gap = (w.x - p.x) * w.side - r // capsule side to face
    if (gap < -0.2 || gap > WALL.reach) continue
    if (w === wallRun.last && wallRun.lastT < WALL.regrab) continue
    const along = Math.abs(player.velocity.z)
    if (along < 2 && Math.hypot(inputState.move.x, inputState.move.z) < 0.2) continue
    wallRun.active = true
    wallRun.wall = w
    wallRun.side = w.side
    wallRun.dir = player.velocity.z > 0.5 ? 1 : -1
    wallRun.t = 0
    wallRun.grabs++
    player.velocity.y = Math.max(player.velocity.y * 0.25, WALL.lift)
    return
  }
}
function endWall() {
  wallRun.active = false
  wallRun.last = wallRun.wall
  wallRun.lastT = 0
  wallRun.wall = null
  wallRun.ends++
}
export function impulse(vx, vz, time, face = true, stop = false) {
  motion.lock = time
  motion.stop = stop
  motion.face = face
  motion.lx = vx
  motion.lz = vz
}

const HALF = PLAYER_DIMS.height / 2 // capsule centre above the feet
const prev = { x: 0, y: 0, z: 0 }
let body = null
let collider = null
let controller = null
let sinceGrounded = 0
let jumpQueued = 0 // s left on a buffered jump

export function createPlayerBody() {
  const r = PLAYER_DIMS.radius
  body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(SPAWN.x, SPAWN.y + HALF, SPAWN.z))
  collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF - r, r).setFriction(0), body)

  controller = world.createCharacterController(0.02)
  controller.setUp({ x: 0, y: 1, z: 0 })
  controller.enableAutostep(PHYSICS.stepHeight, 0.15, false)
  controller.enableSnapToGround(PHYSICS.snapToGround)
  controller.setMaxSlopeClimbAngle((PHYSICS.maxSlope * Math.PI) / 180)
  controller.setMinSlopeSlideAngle(((PHYSICS.maxSlope + 5) * Math.PI) / 180)
  controller.setApplyImpulsesToDynamicBodies(true)
  controller.setCharacterMass(PHYSICS.pushMass)

  resetPlayer()
  onTick(step)
}

export function resetPlayer(spawn = SPAWN, facing = SPAWN_FACING) {
  player.position.x = prev.x = player.renderPosition.x = spawn.x
  player.position.y = prev.y = player.renderPosition.y = spawn.y
  player.position.z = prev.z = player.renderPosition.z = spawn.z
  player.velocity.x = player.velocity.y = player.velocity.z = 0
  motion.lock = motion.stun = 0
  player.grounded = true
  player.facing = facing
  if (wallRun.active) endWall()
  external.x = external.z = 0
  body?.setTranslation({ x: spawn.x, y: spawn.y + HALF, z: spawn.z }, true)
  body?.setNextKinematicTranslation({ x: spawn.x, y: spawn.y + HALF, z: spawn.z })
}

export function respawn() {
  resetPlayer()
  syncYawToPlayer()
}

const TAU = Math.PI * 2
// Turns angle `from` toward `to` by at most maxDelta, the short way round.
function rotateTowards(from, to, maxDelta) {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  if (Math.abs(diff) <= maxDelta) return to
  return (from + Math.sign(diff) * maxDelta) % TAU
}

// Moves the (x, z) velocity toward the target as one 2D vector so it curves
// straight instead of warping axis-by-axis.
function approach2D(v, targetX, targetZ, maxDelta) {
  const dx = targetX - v.x
  const dz = targetZ - v.z
  const dist = Math.hypot(dx, dz)
  if (dist <= maxDelta || dist === 0) {
    v.x = targetX
    v.z = targetZ
  } else {
    v.x += (dx / dist) * maxDelta
    v.z += (dz / dist) * maxDelta
  }
}

function step(dt) {
  prev.x = player.position.x
  prev.y = player.position.y
  prev.z = player.position.z

  // Camera-relative ground basis.
  const yaw = getYaw()
  const fwdX = -Math.sin(yaw)
  const fwdZ = -Math.cos(yaw)
  const rightX = Math.cos(yaw)
  const rightZ = -Math.sin(yaw)
  const mv = motion.stun > 0 ? STILL : inputState.move
  if (motion.stun > 0) motion.stun -= dt
  const len = Math.hypot(mv.x, mv.z)
  const scale = len > 1 ? 1 / len : 1
  const wishX = (fwdX * mv.z + rightX * mv.x) * scale
  const wishZ = (fwdZ * mv.z + rightZ * mv.x) * scale
  const speed = inputState.sprint ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed

  const rate = !player.grounded ? PHYSICS.airAccel : len > 0.01 ? PHYSICS.accel : PHYSICS.decel
  approach2D(player.velocity, wishX * speed, wishZ * speed, rate * dt)
  if (motion.lock > 0) {
    motion.lock -= dt
    player.velocity.x = motion.lx
    player.velocity.z = motion.lz
    if (motion.lock <= 0 && motion.stop) {
      // Ends this step: carry only the time left in it, then stand still.
      const k = Math.max(0, 1 + motion.lock / dt)
      player.velocity.x *= k
      player.velocity.z *= k
      motion.stop = false
    }
  } else if (motion.stop) motion.stop = false

  // Jump: buffered a little before landing, and allowed a little after leaving a ledge.
  if (inputState.jump) {
    jumpQueued = PHYSICS.jumpBuffer
    inputState.jump = false
  }
  sinceGrounded = player.grounded ? 0 : sinceGrounded + dt
  let jumped = false
  if (jumpQueued > 0 && sinceGrounded <= PHYSICS.coyoteTime) {
    player.velocity.y = PHYSICS.jumpSpeed
    jumpQueued = 0
    sinceGrounded = PHYSICS.coyoteTime + 1
    jumped = true
  }
  // Wall-run: stick, run along, kick off with Jump.
  wallRun.lastT += dt
  if (wallRun.active) {
    const w = wallRun.wall
    const p = player.position
    wallRun.t += dt
    const gap = (w.x - p.x) * w.side - PLAYER_DIMS.radius
    if (player.grounded || p.z > w.z0 + 0.5 || p.z < w.z1 || wallRun.t > WALL.maxTime || gap > WALL.reach + 0.4 || motion.stun > 0) endWall()
    else if (jumpQueued > 0) {
      jumpQueued = 0
      player.velocity.y = WALL.kickUp
      impulse(-w.side * WALL.kickOut, wallRun.dir * WALL.speed, 0.3, false)
      jumped = true
      wallRun.kicks++
      endWall()
    }
  } else if (!player.grounded && sinceGrounded > 0.05 && motion.stun <= 0 && walls.length) grabWall(dt)
  jumpQueued = Math.max(0, jumpQueued - dt)

  if (wallRun.active) {
    player.velocity.x = wallRun.side * 3 // pressed against the face
    player.velocity.z = wallRun.dir * WALL.speed
    player.velocity.y += PHYSICS.gravity * WALL.gravity * dt
  } else player.velocity.y += PHYSICS.gravity * dt
  if (player.grounded && !jumped && player.velocity.y < -2) player.velocity.y = -2 // stay pressed to slopes

  const desired = { x: (player.velocity.x + external.x) * dt, y: player.velocity.y * dt, z: (player.velocity.z + external.z) * dt }
  controller.computeColliderMovement(collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
  const moved = controller.computedMovement()
  player.grounded = !jumped && controller.computedGrounded()

  // Blocked vertically: a ceiling stops the rise, the floor stops the fall.
  if (player.velocity.y > 0 && moved.y < desired.y * 0.5) player.velocity.y = 0
  if (player.grounded && player.velocity.y < 0) player.velocity.y = Math.max(player.velocity.y, -2)
  // Horizontal velocity is left alone: the controller already slides along walls,
  // and scaling it by moved/desired would also bleed speed on every ramp and step.

  const t = body.translation()
  const next = { x: t.x + moved.x, y: t.y + moved.y, z: t.z + moved.z }
  body.setNextKinematicTranslation(next)
  player.position.x = next.x
  player.position.y = next.y - HALF
  player.position.z = next.z

  if (player.position.y < PHYSICS.killY) {
    respawn()
    return
  }

  // The body turns toward its heading; in first person it always faces the view.
  if (isFirstPerson()) player.facing = yaw + Math.PI
  else if (wallRun.active) player.facing = rotateTowards(player.facing, wallRun.dir > 0 ? 0 : Math.PI, PHYSICS.turnSpeed * 2 * dt)
  else if (motion.lock > 0 && motion.face) player.facing = rotateTowards(player.facing, Math.atan2(motion.lx, motion.lz), PHYSICS.turnSpeed * 2 * dt)
  else if (Math.hypot(wishX, wishZ) > 0.05) {
    player.facing = rotateTowards(player.facing, Math.atan2(wishX, wishZ), PHYSICS.turnSpeed * dt)
  }
}

// Called once per frame after the physics ticks: interpolated feet position.
export function interpolate() {
  const p = player.position
  const r = player.renderPosition
  r.x = prev.x + (p.x - prev.x) * alpha
  r.y = prev.y + (p.y - prev.y) * alpha
  r.z = prev.z + (p.z - prev.z) * alpha
}
