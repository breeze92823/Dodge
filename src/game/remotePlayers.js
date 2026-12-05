// The other players in your server room, drawn from the backend's roster with
// their own Boxity look, Dodge implants, pets, name, emotes and chat bubbles. There
// are no teams: everyone is shown, in the lobby and in The Run. Cosmetic only
// (no collision, no combat).
import * as THREE from 'three'
import { COARSE_POINTER, REMOTE } from '../config.js'
import { buildDefaultCharacter } from '../avatar/character.js'
import { disposeAnimator, makeAnimator } from '../avatar/animator.js'
import { buildAvatar, disposeAvatar } from '../avatar/look.js'
import { captureBind, createEmoter } from '../avatar/emotes.js'
import { label } from '../propkit.js'
import { applyForm } from './forms.js'
import { addDrone, flyDrones, removeDrone } from './pets.js'
import { net } from '../net.js'
import * as bloxity from '../bloxity.js'

const { Group, Vector3 } = THREE

function parseLook(json) {
  try {
    return json ? JSON.parse(json) : null
  } catch {
    return null
  }
}

export function createRemotePlayers(scene, localRoot) {
  const players = new Map() // sessionId -> record
  const near = []
  const where = new Vector3()
  let roomSeen = null
  let settled = 0 // s since joining: tells players already there from newcomers
  let loading = 0
  let time = 0

  function wear(r, avatar) {
    const emote = r.emoter.id
    if (r.avatar) {
      r.emoter.stop()
      disposeAnimator(r.animator)
      r.body.remove(r.avatar)
      disposeAvatar(r.avatar)
    }
    r.avatar = avatar
    captureBind(avatar)
    r.body.add(avatar)
    r.animator = makeAnimator(avatar)
    r.formKey = ''
    r.emoter.play(emote) // keeps going on the new body
  }

  function add(sid, s) {
    const root = new Group()
    const body = new Group()
    root.add(body)
    const r = { sid, root, body, avatar: null, animator: null, emoter: createEmoter(), lookJson: '', formKey: '', petKey: '', drones: [], tag: null, name: '', emoteSeq: s.emoteSeq, userId: '', gone: false }
    wear(r, buildDefaultCharacter())
    root.position.set(s.x, s.y, s.z)
    body.rotation.y = s.yaw
    scene.add(root)
    players.set(sid, r)
    if (s.emote) r.emoter.play(s.emote)
    return r
  }

  function dropTag(r) {
    if (!r.tag) return
    r.root.remove(r.tag)
    r.tag.material.map.dispose()
    r.tag.material.dispose()
    r.tag = null
  }

  // Their equipped pets, only near enough to see (`ids` '' = none).
  function setPets(r, ids) {
    if (r.petKey === ids) return
    r.petKey = ids
    for (const d of r.drones) removeDrone(scene, d)
    r.drones = ids ? ids.split(',').map((id) => addDrone(scene, id, r.root.position)).filter(Boolean) : []
  }

  function remove(r) {
    r.gone = true
    setPets(r, '')
    scene.remove(r.root)
    disposeAnimator(r.animator)
    disposeAvatar(r.avatar)
    dropTag(r)
    players.delete(r.sid)
  }

  function setName(r, name) {
    if (r.name === name) return
    if (!r.name && name) bloxity.reportPlayer(name, settled > 2)
    r.name = name
    dropTag(r)
    if (!name) return
    r.tag = label(name.slice(0, 20), REMOTE.tagHeight)
    r.tag.position.y = REMOTE.tagY
    r.root.add(r.tag)
  }

  // Looks load only for players close enough to tell apart, a couple at a time.
  async function dress(r, json) {
    r.lookJson = json
    loading++
    try {
      const avatar = await buildAvatar(parseLook(json))
      if (r.gone || r.lookJson !== json) disposeAvatar(avatar)
      else wear(r, avatar)
    } catch (err) {
      console.warn('[remote] look failed', err)
    } finally {
      loading--
    }
  }

  // Glides toward the last pose received; returns the vertical speed seen.
  function step(r, s, dt) {
    const p = r.root.position
    const lastY = p.y
    where.set(s.x, s.y, s.z)
    const k = 1 - Math.exp(-REMOTE.follow * dt)
    if (p.distanceTo(where) > REMOTE.snap) p.copy(where)
    else p.lerp(where, k)
    r.body.rotation.y += Math.atan2(Math.sin(s.yaw - r.body.rotation.y), Math.cos(s.yaw - r.body.rotation.y)) * k
    return dt > 0 ? (p.y - lastY) / dt : 0
  }

  bloxity.onChat((message) => {
    let target = message.isLocalPlayer ? localRoot : null
    if (!target) {
      for (const r of players.values()) {
        // Guests have no verified id in the roster: fall back to their name.
        if (r.userId ? r.userId === message.userId : r.name === message.username) {
          target = r.root
          break
        }
      }
    }
    if (target) bloxity.attachBubble(THREE, target, message, REMOTE.bubbleY)
  })

  return {
    players, // dev console: __game.remotes.players
    update(dt, viewer) {
      const room = net.room
      if (roomSeen !== room) {
        for (const r of [...players.values()]) remove(r)
        roomSeen = room
        settled = 0
      }
      const roster = room?.state?.players
      if (!roster) return
      settled += dt
      time += dt
      near.length = 0
      roster.forEach((s, sid) => {
        if (sid === room.sessionId) return
        const r = players.get(sid) ?? add(sid, s)
        r.state = s
        r.dist = Math.hypot(s.x - viewer.x, s.y - viewer.y, s.z - viewer.z)
        near.push(r)
      })
      if (players.size > near.length) for (const r of [...players.values()]) if (!roster.get(r.sid)) remove(r)
      near.sort((a, b) => a.dist - b.dist)
      const cap = COARSE_POINTER ? REMOTE.maxMobile : REMOTE.max
      near.forEach((r, i) => {
        const s = r.state
        r.userId = s.userId ?? ''
        setName(r, s.username ?? '')
        if (r.emoteSeq !== s.emoteSeq) {
          r.emoteSeq = s.emoteSeq
          r.emoter.play(s.emote)
        }
        r.root.visible = i < cap && r.dist < REMOTE.drawDist
        if (!r.root.visible) {
          setPets(r, '')
          return void r.root.position.set(s.x, s.y, s.z)
        }
        if (s.avatar !== r.lookJson && r.dist < REMOTE.dressDist && loading < 2) dress(r, s.avatar)
        const formKey = `${s.form}|${s.evolve}`
        if (formKey !== r.formKey) {
          r.formKey = formKey
          applyForm(r.avatar, r.animator, { formId: s.form, evolve: s.evolve })
        }
        // The name stays clear of a tall or big-headed look.
        if (r.tag) r.tag.position.y = REMOTE.tagY * (r.avatar.scale.y / r.avatar.scale.x) + Math.max(0, (r.avatar.nodes?.Neck1?.scale.y ?? 1) - 1) * 0.5
        const vy = step(r, s, dt)
        setPets(r, r.dist < (COARSE_POINTER ? REMOTE.petDistMobile : REMOTE.petDist) ? (s.pets ?? '') : '')
        flyDrones(r.drones, r.root.position, r.body.rotation.y, dt, time)
        if (r.dist > REMOTE.animateDist) return
        r.animator?.update(dt, { grounded: !s.air, speed: s.speed, verticalVelocity: vy, turn: 0 })
        r.emoter.update(r.avatar, dt)
      })
    },
  }
}
