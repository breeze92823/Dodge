// All sound is synthesized with Web Audio (no files to download): short SFX
// voices built from oscillators + a shared noise buffer, and a looping
// synthwave track scheduled ahead of time. Audio starts on the first gesture
// (browser autoplay rules) and every call is a no-op until then.
import { save, changed } from './state.js'
import * as bloxity from '../bloxity.js'

let ctx = null
let master = null
let sfxBus = null
let musicBus = null
let noise = null
let adMuted = false

// Inside Boxity the portal's volume sliders rule (and our sound buttons are hidden).
const masterGain = () => (adMuted || (!bloxity.inPortal() && save.muted) ? 0 : bloxity.settings.master_volume / 100)
const musicGain = () => (bloxity.inPortal() || save.music ? (0.16 * bloxity.settings.music_volume) / 80 : 0)
const lastPlayed = new Map() // name -> ctx time, to thin out spam

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume()
    return
  }
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = masterGain()
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.ratio.value = 4
  master.connect(comp).connect(ctx.destination)
  sfxBus = ctx.createGain()
  sfxBus.gain.value = 0.7
  sfxBus.connect(master)
  musicBus = ctx.createGain()
  musicBus.gain.value = musicGain()
  musicBus.connect(master)
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  startMusic()
}
for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlockAudio, { capture: true, passive: true })
document.addEventListener('visibilitychange', () => {
  if (!ctx) return
  if (document.hidden) ctx.suspend()
  else ctx.resume()
})

export function setMuted(on) {
  save.muted = on
  changed()
  syncAudio()
}
export function setMusic(on) {
  save.music = on
  changed()
  syncAudio()
}
// Re-reads the mute / music choice and the portal's volumes.
export function syncAudio() {
  if (!ctx) return // unlockAudio reads them
  master.gain.setTargetAtTime(masterGain(), ctx.currentTime, 0.05)
  musicBus.gain.setTargetAtTime(musicGain(), ctx.currentTime, 0.2)
}
export function setAdMute(on) {
  adMuted = on
  syncAudio()
}

// --- Voices ----------------------------------------------------------------------
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + a)
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
}
function tone(type, f0, f1, dur, vol, t = ctx.currentTime, out = sfxBus, attack = 0.005) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur)
  env(g, t, attack, vol, dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + attack + dur + 0.05)
}
function hiss(dur, vol, filterType, f0, f1, t = ctx.currentTime, q = 1, out = sfxBus) {
  const s = ctx.createBufferSource()
  s.buffer = noise
  s.playbackRate.value = 0.7 + Math.random() * 0.6
  const f = ctx.createBiquadFilter()
  f.type = filterType
  f.Q.value = q
  f.frequency.setValueAtTime(f0, t)
  f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur)
  const g = ctx.createGain()
  env(g, t, 0.004, vol, dur)
  s.connect(f).connect(g).connect(out)
  s.start(t, Math.random() * 0.5)
  s.stop(t + dur + 0.05)
}
// One sound per `gap` seconds at most (a gatling volley should not be 20 voices).
function gate(name, gap) {
  if (!ctx || ctx.state !== 'running') return false
  const t = ctx.currentTime
  if (t - (lastPlayed.get(name) ?? -1) < gap) return false
  lastPlayed.set(name, t)
  return true
}
// 0..1 loudness for a sound `d` metres away.
const near = (d = 0) => Math.max(0, 1 - d / 45)

export const sfx = {
  shoot(kind = 'bolt', d = 0) {
    const v = near(d)
    if (v <= 0.02 || !gate('shoot' + kind, kind === 'gatling' ? 0.05 : 0.04)) return
    if (kind === 'rocket') {
      hiss(0.5, 0.25 * v, 'bandpass', 900, 200, undefined, 2)
      tone('sawtooth', 160, 60, 0.4, 0.12 * v)
    } else if (kind === 'rail') {
      tone('sawtooth', 2400, 120, 0.35, 0.16 * v)
      hiss(0.25, 0.2 * v, 'highpass', 4000, 800)
    } else if (kind === 'halo') {
      tone('sine', 120, 40, 0.6, 0.35 * v)
      hiss(0.5, 0.15 * v, 'lowpass', 1200, 200)
    } else {
      tone('square', 1400, 260, 0.11, 0.08 * v)
      tone('sine', 900, 120, 0.12, 0.1 * v)
    }
  },
  charge(d = 0) {
    const v = near(d)
    if (v > 0.02 && gate('charge', 0.2)) tone('sawtooth', 200, 1600, 0.6, 0.06 * v, undefined, undefined, 0.3)
  },
  whoosh() {
    if (gate('whoosh', 0.05)) hiss(0.22, 0.22, 'bandpass', 600, 2600, undefined, 1.5)
  },
  dodge() {
    if (!gate('dodge', 0.06)) return
    const t = ctx.currentTime
    hiss(0.18, 0.15, 'bandpass', 2200, 700, t, 2)
    tone('triangle', 880, 1320, 0.09, 0.06, t)
  },
  coin(pitch = 1) {
    if (!gate('coin', 0.05)) return
    const t = ctx.currentTime
    tone('square', 988 * pitch, 988 * pitch, 0.06, 0.05, t)
    tone('square', 1319 * pitch, 1319 * pitch, 0.18, 0.05, t + 0.06)
  },
  hit() {
    if (!gate('hit', 0.08)) return
    const t = ctx.currentTime
    tone('sawtooth', 300, 50, 0.25, 0.25, t)
    hiss(0.25, 0.35, 'lowpass', 3000, 200, t)
  },
  explode(d = 0) {
    const v = near(d)
    if (v <= 0.02 || !gate('explode', 0.06)) return
    const t = ctx.currentTime
    hiss(0.7, 0.5 * v, 'lowpass', 2400, 60, t)
    tone('sine', 110, 30, 0.6, 0.4 * v, t)
  },
  punch() {
    if (!gate('punch', 0.05)) return
    const t = ctx.currentTime
    hiss(0.12, 0.3, 'bandpass', 1800, 300, t, 1)
    tone('sine', 180, 60, 0.14, 0.3, t)
  },
  impact() {
    if (!gate('impact', 0.05)) return
    const t = ctx.currentTime
    tone('square', 220, 55, 0.18, 0.18, t)
    hiss(0.2, 0.35, 'lowpass', 5000, 300, t)
  },
  parry() {
    if (!gate('parry', 0.05)) return
    const t = ctx.currentTime
    tone('triangle', 1760, 2640, 0.12, 0.12, t)
    tone('sine', 3520, 3520, 0.2, 0.05, t + 0.03)
  },
  dash() {
    if (!gate('dash', 0.1)) return
    hiss(0.3, 0.35, 'bandpass', 400, 3200, undefined, 1.2)
    tone('sine', 300, 900, 0.18, 0.08)
  },
  // Auto-dodge afterimage: an airy swish + a shimmering chime that climbs with the streak.
  afterimage(streak = 1) {
    if (!gate('afterimage', 0.08)) return
    const t = ctx.currentTime
    const up = Math.pow(1.06, Math.min(12, streak - 1))
    hiss(0.2, 0.2, 'bandpass', 3200, 700, t, 2.5)
    tone('sine', 660 * up, 1320 * up, 0.12, 0.07, t)
    tone('triangle', 1980 * up, 2640 * up, 0.18, 0.035, t + 0.04)
  },
  slide() {
    if (!gate('slide', 0.1)) return
    hiss(0.5, 0.25, 'lowpass', 1800, 300, undefined, 0.8)
  },
  pulse() {
    if (!gate('pulse', 0.1)) return
    const t = ctx.currentTime
    tone('sine', 80, 600, 0.35, 0.35, t)
    tone('sawtooth', 1200, 100, 0.4, 0.1, t)
    hiss(0.5, 0.25, 'highpass', 2000, 9000, t)
  },
  click() {
    if (gate('click', 0.03)) tone('triangle', 900, 600, 0.05, 0.08)
  },
  deny() {
    if (!gate('deny', 0.12)) return
    const t = ctx.currentTime
    tone('square', 220, 180, 0.1, 0.08, t)
    tone('square', 160, 120, 0.14, 0.08, t + 0.1)
  },
  buy() {
    if (!gate('buy', 0.1)) return
    const t = ctx.currentTime
    ;[784, 988, 1319, 1568].forEach((f, i) => tone('square', f, f, 0.12, 0.05, t + i * 0.06))
  },
  level() {
    if (!gate('level', 0.3)) return
    const t = ctx.currentTime
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => {
      tone('square', f, f, 0.16, 0.05, t + i * 0.07)
      tone('triangle', f * 2, f * 2, 0.2, 0.03, t + i * 0.07)
    })
  },
  big() {
    if (!gate('big', 0.5)) return
    const t = ctx.currentTime
    tone('sawtooth', 60, 60, 1.2, 0.2, t, sfxBus, 0.1)
    ;[392, 523, 659, 784, 1047].forEach((f, i) => tone('square', f, f * 1.01, 0.5, 0.05, t + i * 0.09))
    hiss(1.4, 0.2, 'highpass', 800, 8000, t)
  },
  hatch() {
    if (!gate('hatch', 0.3)) return
    const t = ctx.currentTime
    tone('sawtooth', 200, 2000, 0.9, 0.08, t, sfxBus, 0.5)
    hiss(0.6, 0.3, 'bandpass', 300, 5000, t + 0.6, 1)
    ;[1047, 1319, 1568, 2093].forEach((f, i) => tone('triangle', f, f, 0.3, 0.07, t + 0.9 + i * 0.05))
  },
  alarm() {
    if (!gate('alarm', 1)) return
    const t = ctx.currentTime
    for (let i = 0; i < 4; i++) tone('sawtooth', 440, 880, 0.35, 0.09, t + i * 0.4)
  },
  zone() {
    if (!gate('zone', 0.3)) return
    const t = ctx.currentTime
    ;[659, 880, 1175].forEach((f, i) => tone('square', f, f, 0.14, 0.06, t + i * 0.08))
  },
  ko() {
    if (!gate('ko', 0.5)) return
    const t = ctx.currentTime
    tone('sawtooth', 440, 55, 0.9, 0.2, t)
  },
  // --- The lane ---
  knock() {
    // A thug K.O.: heavy crunch + a bright two-note bell.
    if (!gate('knock', 0.08)) return
    const t = ctx.currentTime
    tone('square', 160, 40, 0.3, 0.22, t)
    hiss(0.35, 0.4, 'lowpass', 6000, 200, t)
    tone('triangle', 1320, 1320, 0.25, 0.08, t + 0.05)
    tone('triangle', 1760, 1760, 0.35, 0.07, t + 0.13)
  },
  thugHit() {
    if (!gate('thugHit', 0.04)) return
    const t = ctx.currentTime
    tone('square', 300, 90, 0.1, 0.14, t)
    hiss(0.1, 0.25, 'bandpass', 2500, 600, t, 2)
  },
  aim(d = 0) {
    const v = near(d)
    if (v > 0.05 && gate('aim', 0.15)) tone('sine', 1800, 2600, 0.12, 0.035 * v)
  },
  gateOpen() {
    if (!gate('gateOpen', 0.5)) return
    const t = ctx.currentTime
    tone('sawtooth', 70, 40, 1.1, 0.16, t, sfxBus, 0.05)
    hiss(1.0, 0.18, 'lowpass', 900, 120, t)
    ;[523, 784, 1047].forEach((f, i) => tone('square', f, f, 0.18, 0.05, t + 0.25 + i * 0.09))
  },
  fight() {
    if (!gate('fight', 0.8)) return
    const t = ctx.currentTime
    for (const f of [220, 277, 330]) tone('sawtooth', f, f * 0.98, 0.45, 0.07, t)
    tone('sine', 110, 55, 0.5, 0.3, t)
    hiss(0.3, 0.2, 'highpass', 3000, 9000, t)
  },
  chip(rare = false) {
    if (!gate('chip', 0.06)) return
    const t = ctx.currentTime
    const notes = rare ? [880, 1109, 1319, 1760, 2217] : [988, 1319, 1976]
    notes.forEach((f, i) => tone('triangle', f, f, 0.16, 0.06, t + i * 0.055))
  },
  beam() {
    if (!gate('beam', 0.2)) return
    tone('sine', 400, 1600, 0.5, 0.05, ctx.currentTime, sfxBus, 0.2)
  },
  // --- Lane obstacles + parkour ---
  wallGrab() {
    // Shoes biting into the wall: a scuff + a rising synth swell.
    if (!gate('wallGrab', 0.2)) return
    const t = ctx.currentTime
    hiss(0.16, 0.3, 'bandpass', 1800, 500, t, 3)
    tone('sawtooth', 220, 660, 0.35, 0.06, t, sfxBus, 0.05)
    tone('triangle', 880, 1320, 0.2, 0.05, t + 0.05)
  },
  wallStep(pitch = 1) {
    // One footfall on the wall: a dry tick with a body.
    if (!gate('wallStep', 0.09)) return
    const t = ctx.currentTime
    tone('square', 420 * pitch, 160 * pitch, 0.05, 0.07, t)
    hiss(0.05, 0.12, 'highpass', 3000, 1500, t)
  },
  wallJump() {
    if (!gate('wallJump', 0.15)) return
    const t = ctx.currentTime
    hiss(0.3, 0.3, 'bandpass', 500, 3200, t, 1.4)
    tone('square', 523, 1047, 0.12, 0.06, t)
    tone('triangle', 784, 1568, 0.2, 0.06, t + 0.07)
  },
  land(heavy = false) {
    if (!gate('land', 0.12)) return
    const t = ctx.currentTime
    tone('sine', heavy ? 140 : 200, 50, 0.16, heavy ? 0.3 : 0.18, t)
    hiss(0.12, 0.18, 'lowpass', 1200, 200, t)
  },
  fall() {
    if (!gate('fall', 0.6)) return
    const t = ctx.currentTime
    tone('sine', 900, 80, 0.8, 0.14, t)
    tone('triangle', 600, 60, 0.8, 0.06, t + 0.05)
  },
  respawnPop() {
    if (!gate('respawnPop', 0.3)) return
    const t = ctx.currentTime
    tone('sine', 300, 900, 0.18, 0.1, t)
    hiss(0.2, 0.12, 'highpass', 2000, 8000, t)
  },
  slam(d = 0) {
    const v = near(d)
    if (v <= 0.03 || !gate('slam', 0.08)) return
    const t = ctx.currentTime
    tone('square', 90, 30, 0.35, 0.3 * v, t)
    hiss(0.4, 0.4 * v, 'lowpass', 2400, 120, t)
  },
  hydraulic(d = 0) {
    const v = near(d)
    if (v > 0.05 && gate('hydraulic', 0.2)) hiss(0.5, 0.08 * v, 'bandpass', 300, 1400, ctx.currentTime, 4)
  },
  zap(d = 0) {
    const v = near(d)
    if (v <= 0.05 || !gate('zap', 0.12)) return
    const t = ctx.currentTime
    tone('sawtooth', 1800, 2400, 0.08, 0.05 * v, t)
    hiss(0.08, 0.1 * v, 'highpass', 5000, 3000, t)
  },
  sweep(d = 0) {
    const v = near(d)
    if (v > 0.05 && gate('sweep', 0.35)) hiss(0.45, 0.14 * v, 'bandpass', 300, 900, ctx.currentTime, 2)
  },
  clearObstacle(streak = 1) {
    // Cleared an obstacle untouched: a bright arpeggio that climbs with the streak.
    if (!gate('clearObstacle', 0.15)) return
    const t = ctx.currentTime
    const k = Math.pow(2, Math.min(streak - 1, 8) / 12)
    ;[784, 988, 1175].forEach((f, i) => tone('square', f * k, f * k, 0.1, 0.05, t + i * 0.05))
  },
  zoneClear() {
    if (!gate('zoneClear', 1)) return
    const t = ctx.currentTime
    ;[392, 523, 659, 784, 1047].forEach((f, i) => {
      tone('square', f, f, 0.2, 0.06, t + i * 0.08)
      tone('sawtooth', f / 2, f / 2, 0.24, 0.04, t + i * 0.08)
    })
    tone('sine', 110, 55, 0.7, 0.3, t)
    hiss(0.9, 0.15, 'highpass', 2000, 9000, t + 0.3)
  },
  stash() {
    // Wins added to the unclaimed pile: a coin cascade.
    if (!gate('stash', 0.5)) return
    const t = ctx.currentTime
    for (let i = 0; i < 6; i++) tone('square', 1319 + i * 120, 1319 + i * 120, 0.06, 0.04, t + i * 0.05)
  },
  claim() {
    if (!gate('claim', 1)) return
    const t = ctx.currentTime
    ;[523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => {
      tone('square', f, f, 0.18, 0.06, t + i * 0.09)
      tone('triangle', f / 2, f / 2, 0.2, 0.05, t + i * 0.09)
    })
    hiss(1.2, 0.15, 'highpass', 1000, 9000, t + 0.4)
  },
}

// --- Music: 100 BPM synthwave, Am - F - C - G, bass arp + pad + drums ---------------
const BPM = 100
const STEP = 60 / BPM / 4 // 16th notes
const CHORDS = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 52, 55], // C
  [55, 59, 62], // G
]
const midi = (n) => 440 * 2 ** ((n - 69) / 12)
let step = 0
let nextTime = 0
let musicTimer = 0

function musicVoice(type, freq, t, dur, vol, cutoff) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  const f = ctx.createBiquadFilter()
  o.type = type
  o.frequency.value = freq
  f.type = 'lowpass'
  f.frequency.value = cutoff
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(f).connect(g).connect(musicBus)
  o.start(t)
  o.stop(t + dur + 0.05)
}

function scheduleStep(s, t) {
  const bar = Math.floor(s / 16) % 4
  const chord = CHORDS[bar]
  const i = s % 16
  // Bass: driving 8ths on the root, octave pops on the off-beats.
  if (i % 2 === 0) musicVoice('sawtooth', midi(chord[0] - 24 + (i % 4 === 2 ? 12 : 0)), t, STEP * 1.8, 0.5, 700)
  // Arp across the chord.
  const arp = chord[[0, 1, 2, 1][i % 4]] + 12 + (i >= 8 ? 12 : 0)
  musicVoice('square', midi(arp), t, STEP * 0.9, 0.12, 2400)
  // Pad on each bar.
  if (i === 0) for (const n of chord) musicVoice('triangle', midi(n), t, STEP * 15, 0.12, 1600)
  // Drums: kick on beats, snare on 2 and 4, hats on 8ths.
  if (i % 4 === 0) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.setValueAtTime(140, t)
    o.frequency.exponentialRampToValueAtTime(40, t + 0.15)
    g.gain.setValueAtTime(0.9, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
    o.connect(g).connect(musicBus)
    o.start(t)
    o.stop(t + 0.25)
  }
  if (i === 4 || i === 12) hiss(0.16, 0.3, 'bandpass', 1800, 1200, t, 0.8, musicBus)
  if (i % 2 === 0) hiss(0.04, 0.08, 'highpass', 8000, 8000, t, 1, musicBus)
}

function startMusic() {
  nextTime = ctx.currentTime + 0.1
  clearInterval(musicTimer)
  musicTimer = setInterval(() => {
    if (!ctx || ctx.state !== 'running') return
    if (!save.music || save.muted) {
      nextTime = ctx.currentTime + 0.1 // muted: schedule nothing (saves the voices' CPU)
      return
    }
    while (nextTime < ctx.currentTime + 0.2) {
      scheduleStep(step++, nextTime)
      nextTime += STEP
    }
  }, 50)
}
