// What the game owes the Boxity portal while it runs: the death screen, screen
// report and ad breaks, rewarded ads, and your own emotes.
import { AD_REWARD } from '../config.js'
import * as bloxity from '../bloxity.js'
import { net, requestAdReward, sendEmote } from '../net.js'
import { createEmoter } from '../avatar/emotes.js'
import { setAdMute } from './audio.js'
import { addBoost } from './state.js'

export function createPlatform({ player, toast }) {
  const emoter = createEmoter()
  let adBreak = false
  let dead = null // { handle, finish, layer, onKey }
  let reported = false
  let watching = false

  function setBreak(on) {
    adBreak = on
    setAdMute(on)
    bloxity.gameplay(!on)
  }
  bloxity.onAdBreak(
    () => setBreak(true),
    () => setBreak(false),
  )
  bloxity.onEmote((id) => {
    emoter.play(id)
    sendEmote(id)
  })

  function closeDeath() {
    const d = dead
    if (!d) return
    dead = null
    window.removeEventListener('keydown', d.onKey)
    d.layer.remove()
    d.finish()
  }

  // Knocked out: Boxity runs its ads and countdown, our button waits for it.
  function death(finish, lines) {
    document.exitPointerLock?.()
    const layer = document.createElement('div')
    layer.className = 'death-layer'
    layer.innerHTML = '<div class="death-card"><h2 class="ol">KNOCKED OUT!</h2><p class="ol"></p><button type="button">RESPAWN</button></div>'
    layer.querySelector('p').textContent = lines
    const button = layer.querySelector('button')
    document.body.appendChild(layer)
    const handle = bloxity.showDeathScreen() // null outside Boxity: no countdown
    const press = () => {
      if (handle && !handle.respawn()) return
      closeDeath()
    }
    const onKey = (e) => {
      if (e.code === 'Enter' && !e.repeat) press()
    }
    dead = { finish, layer, handle, onKey }
    button.addEventListener('click', press)
    window.addEventListener('keydown', onKey)
    handle?.onCountdown?.((n) => {
      button.textContent = n > 0 ? `RESPAWN (${n})` : 'RESPAWN'
      button.disabled = n > 0
    })
  }

  // A rewarded ad for a short boost. With a game server, only its verdict counts.
  async function watchAd() {
    if (watching) return
    watching = true
    try {
      const r = await bloxity.showRewarded('boost')
      if (r?.status !== 'completed') return toast('No reward this time. Try again later.', 'warn')
      if (net.connected && !(await requestAdReward(r.rewardToken))) return toast("Couldn't confirm the ad. No reward.", 'warn')
      addBoost(AD_REWARD.boost, AD_REWARD.minutes)
      toast(`${AD_REWARD.name} for ${AD_REWARD.minutes} minutes!`, 'good')
    } finally {
      watching = false
    }
  }

  return {
    death,
    watchAd,
    get paused() {
      return adBreak
    },
    // The portal's Reset Character while knocked out: respawn at once.
    reset() {
      if (!dead) return false
      bloxity.hideDeathScreen()
      closeDeath()
      return true
    },
    // Per frame, after the animator.
    update(dt, avatar) {
      if (emoter.id && (Math.hypot(player.velocity.x, player.velocity.z) > 0.6 || !player.grounded)) {
        emoter.stop() // moving ends an emote
        sendEmote('')
      }
      emoter.update(avatar, dt)
      // Hub, The Run and the windows over them (the world runs on behind) are all play: never
      // report a lobby, menu or panel screen, or Boxity may put banners and midroll ads over it.
      if (!reported) {
        reported = true
        bloxity.adScreen('gameplay')
      }
    },
    stopEmote: () => emoter.stop(), // the avatar is being replaced
  }
}
