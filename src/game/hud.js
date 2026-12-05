// The HUD and every window, as DOM over the canvas (hud.css). Layout follows
// the reference: menu tiles on the left, stats bottom-left, level bar + Dodge
// packs bottom-centre, zone banner top-centre, offers top-right,
// moves on the right. It stays out of Boxity's reserved toolbar/chat rects
// (bloxity.onReservedAreas) and rearranges itself on small / portrait screens.
// Every price is in Wins (project rule: nothing is sold for premium currency).
import './hud.css'
import { ABILITIES, EVOLVES, FORMS, PADS, PETS_EQUIPPED, POWER_UPS, RARITY, RUN, STORE, AD_REWARD } from '../config.js'
import * as bloxity from '../bloxity.js'
import { createSocial, socialEnabled } from './social.js'
import { abilityState } from './abilities.js'
import { runState } from './run.js'
import { sfx, setMusic, setMuted } from './audio.js'
import { fmt, fmtLong } from './format.js'
import { figure, icon } from './icons.js'
import {
  addBoost,
  addDodge,
  addWins,
  bestPadMult,
  boostActive,
  changed,
  dodgeGain,
  dodgeMult,
  equipBestPets,
  evolveDef,
  evolveSkipCost,
  givePet,
  onChange,
  packAmount,
  packPrice,
  petDef,
  powerUp,
  readyZone,
  rebirthCost,
  rebirthMult,
  save,
  spendWins,
  togglePet,
  xpNeeded,
  zoneRec,
} from './state.js'

const $ = (sel, root = document) => root.querySelector(sel)

function el(html) {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}

// Weekly event end: next Monday 00:00 local (the "CYBER WEEK 2D 17H LEFT" timer).
function weekEnd() {
  const d = new Date()
  const days = (8 - d.getDay()) % 7 || 7
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

export function createHud(api) {
  const social = { enabled: socialEnabled }
  // api: { abilities, pets, hooks: { onEvolve(), onForm() } }
  const root = el(`
  <div class="hud">
    <div class="hud-left">
      <button class="tile gift" data-act="gift">${icon.gift}<span class="ol">FREE</span><i class="dot hidden">!</i></button>
      <button class="tile store" data-open="store">${icon.crate}<span class="ol big">STORE</span><i class="badge">FREE!</i></button>
      <div class="tile-row">
        <button class="tile sq pu" data-open="powerups">${icon.spine('#22e6ff')}<span class="ol">Power-Ups</span></button>
        <button class="tile sq evo" data-open="evolve">${icon.evolve}<span class="ol">Evolve</span><i class="dot hidden">!</i></button>
      </div>
      <div class="tile-row">
        <button class="tile sq reb" data-open="rebirth">${icon.rebirth}<span class="ol">Rebirth</span><i class="dot hidden">!</i></button>
        <button class="tile sq pets" data-open="pets">${icon.pet}<span class="ol">Pets</span></button>
      </div>
    </div>

    <div class="hud-stats">
      <div class="stat unclaimed ol hidden" data-v="unclaimed">+0 unclaimed</div>
      <div class="stat dodge">${icon.dodge}<b class="ol" data-v="dodge">0</b></div>
      <div class="stat energy">${icon.energy}<div class="ebar"><i data-v="ebar"></i><b class="ol" data-v="energy">100</b></div></div>
      <div class="stat wins">${icon.trophy}<b class="ol" data-v="wins">0</b><button class="plus" data-open="store">${icon.plus}</button></div>
    </div>

    <div class="hud-bottom">
      <div class="mult ol" data-v="mult">x1 Multiplier</div>
      <div class="lanezone ol" data-v="lanezone">Zone 1/${RUN.zones} · Act 1</div>
      <div class="lanebar"><i data-v="lanefill"></i><span class="ol l" data-v="lanelabel">DODGES</span><span class="ol r" data-v="lanepool">0/0</span></div>
      <div class="xpbar"><i data-v="xpfill"></i><span class="ol l" data-v="level">Level 1</span><span class="ol r" data-v="xp">0/10 XP</span></div>
      <div class="packs">
        ${STORE.packs.map((p) => `<button class="pack ${p.color}" data-act="pack" data-id="${p.id}">${icon.dodge}<span><b class="ol" data-pack="${p.id}">+0 DODGE</b><small class="ol">${icon.trophy}<i data-packprice="${p.id}">${fmt(p.price)}</i> Wins</small></span></button>`).join('')}
      </div>
    </div>

    <div class="hud-banner"><span class="ol" data-v="banner">Ready!</span></div>
    <div class="hud-chips hidden">
      <div class="chips-pill"><i class="chip-ico"></i><span class="ol" data-v="chips">CHIPS 0</span></div>
      <div class="chip-cards"></div>
    </div>
    <div class="hud-callout hidden"></div>
    <div class="hud-combo hidden"><span class="ol" data-v="combo">2 HITS</span></div>

    <div class="hud-topright">
      <div class="top-row">
        <button class="mini" data-act="mute" title="Sound">${icon.sound}</button>
        <button class="mini" data-act="music" title="Music">${icon.music}</button>
        <button class="mini" data-act="respawn" title="Respawn">${icon.respawn}</button>
        ${social.enabled() ? `<button class="mini" data-open="social" title="Friends and account">${icon.people}</button>` : ''}
      </div>
      <button class="offer cyber" data-act="offer" data-id="cyber">
        <div class="art">${icon.pet}</div>
        <div class="txt"><small class="ol">CYBER WEEK</small><b class="ol y" data-v="cyberleft">2D 17H LEFT</b><span class="price ol">${icon.trophy}${fmt(STORE.cyber.price)} Wins</span></div>
      </button>
      <button class="offer starter" data-act="offer" data-id="starter">
        <div class="art">${icon.crate}</div>
        <div class="txt"><small class="ol">STARTER PACK</small><b class="ol y">40% OFF!</b><span class="price ol">${icon.trophy}${fmt(STORE.starter.price)} Wins</span></div>
      </button>
    </div>

    <div class="hud-moves">
      <button class="auto" data-act="auto"><span class="ol" data-v="auto">AUTO<br>OFF</span></button>
      <div class="moves-grid">
        <button class="move skill" data-move="skill"><i class="key">E</i><span class="ol" data-v="skillname">DOUBLE PUNCH</span><i class="cd"></i></button>
        <button class="move slide" data-move="slide"><i class="key">C</i>${icon.slide}<span class="ol">SLIDE</span><i class="cd"></i></button>
        <button class="move punch" data-move="punch"><i class="key">F</i><span class="ol">PUNCH</span><i class="cd"></i></button>
        <button class="move dash" data-move="dash"><i class="key">Shift</i>${icon.dash}<span class="ol">DASH</span><i class="cd"></i></button>
      </div>
    </div>

    <div class="hud-prompt hidden" data-act="interact"><i class="key">E</i><span class="ol" data-v="prompt"></span></div>
    <div class="hud-toasts"></div>
    <div class="win-layer hidden"><div class="win-scrim" data-act="close"></div><div class="win"></div></div>
    <div class="hatch-layer hidden"></div>
  </div>`)
  document.body.appendChild(root)
  // Inside Boxity the portal's menu owns sound: no buttons of our own.
  root.classList.toggle('in-portal', bloxity.inPortal())

  const v = {}
  root.querySelectorAll('[data-v]').forEach((n) => (v[n.dataset.v] = n))
  const packEls = {}
  root.querySelectorAll('[data-pack]').forEach((n) => (packEls[n.dataset.pack] = n))
  const packPriceEls = {}
  root.querySelectorAll('[data-packprice]').forEach((n) => (packPriceEls[n.dataset.packprice] = n))
  const winLayer = $('.win-layer', root)
  const win = $('.win', root)
  const toasts = $('.hud-toasts', root)
  const prompt = $('.hud-prompt', root)
  const hatchLayer = $('.hatch-layer', root)
  const moveBtns = {}
  root.querySelectorAll('[data-move]').forEach((b) => (moveBtns[b.dataset.move] = { b, cd: $('.cd', b), last: -1 }))

  // --- Layout: reserved areas + compact / portrait modes ----------------------------
  let reserved = []
  function layout() {
    const w = window.innerWidth
    const h = window.innerHeight
    const compact = h <= 540 || w <= 760
    const portrait = h > w
    root.classList.toggle('compact', compact)
    root.classList.toggle('portrait', portrait)
    const band = (x0, x1) => reserved.reduce((m, r) => (r.left < x1 && r.left + r.width > x0 ? Math.max(m, r.top + r.height) : m), 0)
    root.style.setProperty('--res-left', `${band(0, 140)}px`)
    // Landscape phones: the chat column would push the centre stack down over the
    // player, so it moves right of the chat instead and only clears the toolbar.
    const toolbar = reserved.find((r) => r.id === 'toolbar')
    const T = toolbar ? toolbar.top + toolbar.height : 0
    const chatRight = reserved.filter((r) => r !== toolbar).reduce((m, r) => Math.max(m, r.left + r.width), 0)
    root.style.setProperty('--res-toolbar', `${T}px`)
    if (compact && !portrait) {
      root.style.setProperty('--res-center', `${T}px`)
      root.style.setProperty('--cx', `${Math.max(w / 2, chatRight + 185)}px`)
    } else {
      root.style.setProperty('--res-center', `${band(w * 0.32, w * 0.68)}px`)
      root.style.setProperty('--cx', '50%')
    }
    root.style.setProperty('--res-right', `${band(w - 230, w)}px`)
  }
  bloxity.onReservedAreas((areas) => {
    reserved = areas
    layout()
  })
  window.addEventListener('resize', layout)
  layout()

  // --- Toasts + prompt ---------------------------------------------------------------
  function toast(msg, kind = '') {
    const t = el(`<div class="toast ol ${kind}"></div>`)
    t.textContent = msg
    toasts.appendChild(t)
    while (toasts.children.length > 4) toasts.firstChild.remove()
    setTimeout(() => t.classList.add('out'), 2400)
    setTimeout(() => t.remove(), 2900)
  }
  let promptText = null
  function setPrompt(text) {
    if (text === promptText) return
    promptText = text
    prompt.classList.toggle('hidden', !text)
    if (text) v.prompt.textContent = text
  }

  // --- Stats --------------------------------------------------------------------------
  function refresh() {
    v.dodge.textContent = fmt(save.dodge)
    v.wins.textContent = fmt(save.wins)
    v.mult.textContent = `x${dodgeMult().toFixed(2)} Multiplier`
    v.level.textContent = `Level ${save.level}`
    const need = xpNeeded()
    v.xp.textContent = `${fmt(save.xp)}/${fmt(need)} XP`
    v.xpfill.style.width = `${Math.min(100, (save.xp / need) * 100)}%`
    for (const p of STORE.packs) {
      packEls[p.id].textContent = `+${fmt(packAmount(p))} DODGE`
      packPriceEls[p.id].textContent = fmt(packPrice(p))
    }
    v.auto.innerHTML = save.auto ? 'AUTO<br>ON' : 'AUTO<br>OFF'
    root.querySelector('.auto').classList.toggle('on', save.auto)
    const sk = ABILITIES.find((a) => a.id === save.ability) ?? ABILITIES[0]
    v.skillname.textContent = sk.name.toUpperCase()
    const rz = readyZone()
    v.banner.textContent = rz > 0 ? `Ready! Run to Zone ${rz}` : `Train on a pad! Zone 1 needs ${fmt(zoneRec(1))} Dodge`
    // Notification dots.
    $('.reb .dot', root).classList.toggle('hidden', save.dodge < rebirthCost())
    const next = EVOLVES[save.evolve + 1]
    $('.evo .dot', root).classList.toggle('hidden', !next || save.level < next.level || save.wins < next.cost)
    $('.gift .dot', root).classList.toggle('hidden', Date.now() < save.freeGiftAt)
    $('.store .badge', root).classList.toggle('hidden', Date.now() < save.freeCrateAt)
    $('[data-act="mute"]', root).innerHTML = save.muted ? icon.mute : icon.sound
    $('[data-act="music"]', root).classList.toggle('off', !save.music)
    $('.offer.starter', root).classList.toggle('hidden', save.starter)
    $('.offer.cyber', root).classList.toggle('hidden', save.cyber)
    if (current) queueRender()
  }
  onChange(refresh)

  // --- Windows -------------------------------------------------------------------------
  let current = null
  let renderQueued = false
  function queueRender() {
    if (renderQueued) return
    renderQueued = true
    requestAnimationFrame(() => {
      renderQueued = false
      if (current) render()
    })
  }
  function open(name) {
    current = name
    if (name === 'social') people.load()
    winLayer.classList.remove('hidden')
    document.exitPointerLock?.()
    sfx.click()
    render(true)
  }
  function close() {
    if (!current) return
    current = null
    winLayer.classList.add('hidden')
    sfx.click()
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape' && (current || !hatchLayer.classList.contains('hidden'))) {
        e.stopImmediatePropagation()
        close()
        hatchLayer.classList.add('hidden')
      }
    },
    { capture: true },
  )

  const header = (title, cls, art) => `
    <div class="win-head ${cls}">
      <div class="win-art">${art}</div>
      <h2 class="ol">${title}</h2>
      <div class="win-wins">${icon.trophy}<b class="ol">${fmt(save.wins)} Wins</b></div>
      <button class="win-x ol" data-act="close">X</button>
    </div>`
  const bar = (label, now, need, cls = '') => `
    <div class="pbar ${cls}"><i style="width:${Math.min(100, (now / Math.max(1, need)) * 100)}%"></i><span class="ol">${label} ${fmt(now)}/${fmt(need)}</span>${now >= need ? '<em class="ol">READY!</em>' : ''}</div>`

  // Friends / account window (game/social.js).
  const people = createSocial({ toast: (m, k) => toast(m, k), changed: () => current === 'social' && queueRender() })
  const views = {
    social: () => `${header('Friends', 'blue', icon.people)}${people.view()}`,
    powerups() {
      return `${header('Power-Ups', 'pink', icon.crate)}
      <div class="win-body hscroll">
        ${POWER_UPS.map((p) => {
          const owned = save.owned.includes(p.id)
          const eq = save.equipped === p.id
          const can = save.wins >= p.price
          const btn = eq ? `<button class="btn grey" disabled>EQUIPPED</button>` : owned ? `<button class="btn blue" data-act="equipPU" data-id="${p.id}">EQUIP</button>` : `<button class="btn pink ${can ? '' : 'dim'}" data-act="buyPU" data-id="${p.id}">${fmt(p.price)} Wins</button>`
          return `<div class="card pu ${eq ? 'eq' : ''}">
            <h3 class="ol">${p.name}</h3>
            <div class="art burst" style="--c:${p.color}">${icon.spine(p.color)}</div>
            <div class="tag ol">+${p.bonus} Dodge</div>${btn}</div>`
        }).join('')}
      </div>
      <p class="win-note ol">Power-ups add base Dodge to every attack you avoid. Current: <b>${powerUp().name} (+${powerUp().bonus})</b></p>`
    },
    evolve() {
      const cur = evolveDef()
      const nextDef = EVOLVES[save.evolve + 1]
      const top = !nextDef
      const card = (lvl, d, cls) => `<div class="evo-card ${cls}"><small class="ol">Evolve ${lvl}</small><div class="fig">${figure(lvl)}</div><b class="ol">${d.name}</b><span class="ol y">x${d.dodge} Dodge • x${d.wins} Wins</span></div>`
      const ability = nextDef?.ability ? ABILITIES.find((a) => a.id === nextDef.ability)?.name : null
      const ready = nextDef && save.level >= nextDef.level && save.wins >= nextDef.cost
      return `${header('Evolve', 'blue', icon.evolve)}
      <div class="win-body">
        <div class="evo-row">${card(save.evolve, cur, 'now')}${top ? '' : `<div class="arrow">➤</div>${card(save.evolve + 1, nextDef, 'next')}`}</div>
        ${top ? '<p class="center ol y">MAX EVOLVE! You reached your final form.</p>' : `
        <p class="center ol cyan">NOTHING RESETS.${ability ? ` New ability: ${ability}!` : ' Bigger multipliers!'}</p>
        <div class="req">
          ${bar('Level', save.level, nextDef.level)}
          ${bar('Wins', save.wins, nextDef.cost, 'white')}
          <button class="btn skip ${save.wins >= evolveSkipCost() ? '' : 'dim'}" data-act="skipEvo">SKIP ${icon.trophy}${fmt(evolveSkipCost())}</button>
        </div>`}
        <div class="btn-row">
          <button class="btn purple" data-open="forms">FORMS</button>
          <button class="btn ${ready ? 'green' : 'grey'}" data-act="evolve" ${top ? 'disabled' : ''}>Evolve</button>
          <button class="btn blue" data-open="abilities">ABILITIES</button>
        </div>
      </div>`
    },
    forms() {
      const btn = (f) => {
        const ok = save.evolve >= f.evolve
        const on = save.form === f.id
        return `<button class="btn form ${on ? 'green' : ok ? 'purple' : 'grey'}" data-act="form" data-id="${f.id}" ${ok ? '' : 'disabled'}>${f.name}${f.evolve ? `<br><small>Evolve ${f.evolve}</small>` : ''}</button>`
      }
      return `${header('Forms', 'purple', icon.evolve)}
      <div class="win-body forms-grid">
        <div class="f0">${btn(FORMS[0])}</div>
        <div class="f1">${btn(FORMS[4])}</div><div class="f2">${btn(FORMS[1])}</div>
        <div class="fa"><button class="btn ${save.form === 'auto' ? 'lime' : 'grey'}" data-act="form" data-id="auto">AUTO<br>${save.form === 'auto' ? 'ON' : 'OFF'}</button></div>
        <div class="f3">${btn(FORMS[3])}</div><div class="f4">${btn(FORMS[2])}</div>
      </div>
      <p class="win-note ol">Forms show your implants. AUTO wears the best one you have.</p>`
    },
    abilities() {
      return `${header('Evolve', 'blue', icon.evolve)}
      <div class="win-body">
        <p class="center ol">Pick one: it goes on your SKILL button</p>
        <div class="ab-grid">
          ${ABILITIES.map((a) => {
            const ok = save.evolve >= a.evolve
            const on = save.ability === a.id
            return `<button class="btn ab ${on ? 'lime' : ok ? 'purple' : 'grey'}" data-act="ability" data-id="${a.id}" ${ok ? '' : 'disabled'}>${a.name}<br><small>${on ? 'EQUIPPED' : ok ? `${a.cooldown}s • ${a.energy} energy` : `Evolve ${a.evolve}`}</small></button>`
          }).join('')}
        </div>
        <div class="btn-row"><button class="btn grey" data-open="evolve">BACK</button></div>
      </div>`
    },
    rebirth() {
      const cost = rebirthCost()
      const next = save.rebirths + 1
      const unlock = PADS.find((p) => p.rebirths === next)
      const nextUnlock = PADS.find((p) => p.rebirths > save.rebirths)
      return `${header('Rebirth', 'purple', icon.rebirth)}
      <div class="win-body">
        <div class="reb-row">
          <div class="reb-card"><small class="ol">Rebirth ${save.rebirths}</small><div class="green-box ol">x${rebirthMult().toFixed(2)} Dodge</div></div>
          <div class="arrow">➤</div>
          <div class="reb-card"><small class="ol">Rebirth ${next}</small><div class="green-box ol">x${rebirthMult(next).toFixed(2)} Dodge</div>
            ${unlock ? `<em class="ol y">${unlock.name} unlocks!</em>` : nextUnlock ? `<em class="ol y">${nextUnlock.name} at Rebirth ${nextUnlock.rebirths}</em>` : ''}</div>
        </div>
        <div class="req box">
          <h4 class="ol">Requirements:</h4>
          <p class="ol">RESETS your Dodge to 0. Costs ${fmt(cost)} Dodge: train faster forever.</p>
          ${bar('', save.dodge, cost, 'gold')}
        </div>
        <div class="btn-row"><button class="btn big ${save.dodge >= cost ? 'green' : 'grey'}" data-act="rebirth">Rebirth</button></div>
      </div>`
    },
    store() {
      const now = Date.now()
      const crateReady = now >= save.freeCrateAt
      return `${header('Store', 'green', icon.crate)}
      <div class="win-body store">
        <div class="store-row">
          <div class="scard free">
            <div class="art burst" style="--c:#3dff6a">${icon.crate}</div>
            <b class="ol">Free Crate</b><small class="ol">Dodge + Wins, every ${STORE.freeCrateEvery / 60} min</small>
            <button class="btn ${crateReady ? 'green' : 'grey'}" data-act="crate">${crateReady ? 'CLAIM!' : fmtLong(save.freeCrateAt - now)}</button>
          </div>
          ${bloxity.adsAvailable() ? `
          <div class="scard free">
            <div class="art burst" style="--c:#ffe23a">${icon.dodge}</div>
            <b class="ol">Watch an Ad</b><small class="ol">${AD_REWARD.name} for ${AD_REWARD.minutes} minutes, free</small>
            <button class="btn green" data-act="adboost">WATCH</button>
          </div>` : ''}
          ${STORE.boosts.map((b) => `
          <div class="scard">
            <div class="art burst" style="--c:${b.id === 'dodge2x' ? '#22e6ff' : '#ffcf3a'}">${b.id === 'dodge2x' ? icon.dodge : icon.trophy}</div>
            <b class="ol">${b.name}</b><small class="ol">${boostActive(b.id) ? `Active: ${fmtLong(save.boosts[b.id] - now)}` : `${b.minutes} minutes`}</small>
            <button class="btn pink ${save.wins >= b.price ? '' : 'dim'}" data-act="boost" data-id="${b.id}">${fmt(b.price)} Wins</button>
          </div>`).join('')}
        </div>
        <h4 class="ol">Dodge Packs</h4>
        <div class="store-row">
          ${STORE.packs.map((p) => `
          <div class="scard"><div class="art burst" style="--c:${p.color === 'orange' ? '#ff8a1f' : p.color === 'purple' ? '#a35bff' : '#ff3b5c'}">${icon.dodge}</div>
            <b class="ol">+${fmt(packAmount(p))} Dodge</b><small class="ol">Scales with your best pad</small>
            <button class="btn pink ${save.wins >= packPrice(p) ? '' : 'dim'}" data-act="pack" data-id="${p.id}">${fmt(packPrice(p))} Wins</button></div>`).join('')}
        </div>
        <h4 class="ol">Bundles</h4>
        <div class="store-row">
          <div class="scard bundle ${save.starter ? 'owned' : ''}"><div class="art burst" style="--c:#ffcf3a">${icon.crate}</div>
            <b class="ol">Starter Pack <i class="y">40% OFF</i></b><small class="ol">Volt power-up, ${STORE.starter.hatches} Street Pod hatches, 2x Dodge ${STORE.starter.boostMinutes} min</small>
            <button class="btn ${save.starter ? 'grey' : 'pink'} ${save.wins >= STORE.starter.price ? '' : 'dim'}" data-act="starter" ${save.starter ? 'disabled' : ''}>${save.starter ? 'OWNED' : `<s>${fmt(STORE.starter.was)}</s> ${fmt(STORE.starter.price)} Wins`}</button></div>
          <div class="scard bundle ${save.cyber ? 'owned' : ''}"><div class="art burst" style="--c:#ff2bd6">${icon.pet}</div>
            <b class="ol">Cyber Week</b><small class="ol">Cyber Kitsune pet (+150% Dodge), 2x Wins ${STORE.cyber.boostMinutes} min. ${fmtLong(weekEnd() - now)} left</small>
            <button class="btn ${save.cyber ? 'grey' : 'pink'} ${save.wins >= STORE.cyber.price ? '' : 'dim'}" data-act="cyber" ${save.cyber ? 'disabled' : ''}>${save.cyber ? 'OWNED' : `${fmt(STORE.cyber.price)} Wins`}</button></div>
        </div>
      </div>`
    },
    pets() {
      const list = [...save.pets].sort((a, b) => (petDef(b.id)?.bonus ?? 0) - (petDef(a.id)?.bonus ?? 0))
      const eqCount = save.pets.filter((p) => p.eq).length
      return `${header('Pets', 'cyan', icon.pet)}
      <div class="win-body">
        <p class="center ol">Equipped ${eqCount}/${PETS_EQUIPPED} • Pet bonus x${(1 + save.pets.filter((p) => p.eq).reduce((s, p) => s + (petDef(p.id)?.bonus ?? 0), 0)).toFixed(2)}</p>
        ${list.length === 0 ? '<p class="center ol cyan">No pets yet. Hatch some at the Drop Pods in the west plaza!</p>' : `<div class="pet-grid">${list.map((p) => {
          const d = petDef(p.id)
          const r = RARITY[d.rarity]
          return `<button class="pet-card ${p.eq ? 'eq' : ''}" style="--r:${r.color};--g:${d.glow}" data-act="pet" data-id="${p.uid}"><div class="orb"></div><b class="ol">${d.name}</b><small class="ol" style="color:${r.color}">${r.name}</small><span class="ol y">+${Math.round(d.bonus * 100)}%</span>${p.eq ? '<i class="check">✔</i>' : ''}</button>`
        }).join('')}</div>`}
        <div class="btn-row"><button class="btn green" data-act="equipBest">Equip Best</button></div>
      </div>`
    },
  }

  function render(fresh = false) {
    const scroller = $('.hscroll', win)
    const sl = scroller?.scrollLeft ?? 0
    const body = $('.win-body', win)
    const st = body?.scrollTop ?? 0
    win.className = `win ${current}`
    win.innerHTML = views[current]()
    if (!fresh) {
      const s2 = $('.hscroll', win)
      if (s2) s2.scrollLeft = sl
      const b2 = $('.win-body', win)
      if (b2) b2.scrollTop = st
    }
  }

  // --- Actions ---------------------------------------------------------------------------
  const deny = (msg) => {
    sfx.deny()
    toast(msg, 'warn')
  }
  const actions = {
    close,
    signin: () => people.signIn(),
    signout: () => people.signOut(),
    avatar() {
      close()
      people.customize()
    },
    copylink: () => people.copyLink(),
    invite: (id) => people.invite(id),
    addfriend: (id) => people.addFriend(id),
    reloadfriends: () => people.load(),
    adboost: () => api.hooks.watchAd?.(),
    gift() {
      if (Date.now() < save.freeGiftAt) return deny(`Next free gift in ${fmtLong(save.freeGiftAt - Date.now())}`)
      save.freeGiftAt = Date.now() + STORE.freeGiftEvery * 1000
      const wins = 5 + save.level * 2
      const dodge = dodgeGain(bestPadMult(), 15)
      addWins(wins)
      addDodge(dodge)
      sfx.buy()
      toast(`Free gift: +${fmt(dodge)} Dodge, +${fmt(wins)} Wins!`, 'good')
    },
    crate() {
      if (Date.now() < save.freeCrateAt) return deny('Not ready yet')
      save.freeCrateAt = Date.now() + STORE.freeCrateEvery * 1000
      const dodge = dodgeGain(bestPadMult(), 30)
      const wins = 10 + save.level * 3
      addDodge(dodge)
      addWins(wins)
      sfx.hatch()
      toast(`Free Crate: +${fmt(dodge)} Dodge, +${fmt(wins)} Wins!`, 'good')
    },
    buyPU(id) {
      const p = POWER_UPS.find((x) => x.id === id)
      if (!spendWins(p.price)) return deny(`Need ${fmt(p.price)} Wins (win them in The Run)`)
      save.owned.push(id)
      save.equipped = id
      changed()
      sfx.buy()
      toast(`${p.name} installed! +${p.bonus} Dodge`, 'good')
    },
    equipPU(id) {
      save.equipped = id
      changed()
      sfx.click()
    },
    evolve() {
      const next = EVOLVES[save.evolve + 1]
      if (!next) return
      if (save.level < next.level) return deny(`Reach Level ${next.level} first (or SKIP)`)
      if (!spendWins(next.cost)) return deny(`Need ${fmt(next.cost)} Wins`)
      doEvolve(next)
    },
    skipEvo() {
      const next = EVOLVES[save.evolve + 1]
      if (!next) return
      if (!spendWins(evolveSkipCost())) return deny(`Skip costs ${fmt(evolveSkipCost())} Wins`)
      doEvolve(next)
    },
    form(id) {
      save.form = id
      changed()
      sfx.click()
      api.hooks.onForm()
    },
    ability(id) {
      save.ability = id
      changed()
      sfx.click()
    },
    rebirth() {
      const cost = rebirthCost()
      if (save.dodge < cost) return deny(`Need ${fmt(cost)} Dodge`)
      save.dodge = 0
      save.rebirths++
      changed()
      sfx.big()
      const unlock = PADS.find((p) => p.rebirths === save.rebirths)
      toast(`REBIRTH ${save.rebirths}! x${rebirthMult().toFixed(2)} Dodge forever`, 'good')
      if (unlock) setTimeout(() => toast(`${unlock.name} pad unlocked: x${unlock.mult}!`, 'good'), 700)
      api.hooks.onRebirth?.()
    },
    boost(id) {
      const b = STORE.boosts.find((x) => x.id === id)
      if (!spendWins(b.price)) return deny(`Need ${fmt(b.price)} Wins`)
      addBoost(id, b.minutes)
      sfx.buy()
      toast(`${b.name} for ${b.minutes} minutes!`, 'good')
    },
    pack(id) {
      const p = STORE.packs.find((x) => x.id === id)
      const amount = packAmount(p)
      const price = packPrice(p)
      if (!spendWins(price)) return deny(`Need ${fmt(price)} Wins`)
      addDodge(amount)
      sfx.buy()
      toast(`+${fmt(amount)} Dodge!`, 'good')
    },
    offer(id) {
      open('store')
      requestAnimationFrame(() => $('.win-body', win)?.scrollTo({ top: 9999, behavior: 'smooth' }))
      void id
    },
    starter() {
      if (save.starter) return
      if (!spendWins(STORE.starter.price)) return deny(`Need ${fmt(STORE.starter.price)} Wins`)
      save.starter = true
      if (!save.owned.includes(STORE.starter.powerUp)) save.owned.push(STORE.starter.powerUp)
      const pu = POWER_UPS.find((p) => p.id === STORE.starter.powerUp)
      if (powerUp().bonus < pu.bonus) save.equipped = pu.id
      addBoost('dodge2x', STORE.starter.boostMinutes)
      for (let i = 0; i < STORE.starter.hatches; i++) setTimeout(() => api.pets.hatchById('street', true), 300 + i * 1600)
      changed()
      sfx.buy()
      close()
    },
    cyber() {
      if (save.cyber) return
      if (!spendWins(STORE.cyber.price)) return deny(`Need ${fmt(STORE.cyber.price)} Wins`)
      save.cyber = true
      const pet = givePet(STORE.cyber.pet, 'cyber')
      addBoost('wins2x', STORE.cyber.boostMinutes)
      sfx.buy()
      close()
      showHatch(petDef(pet.id), { name: 'Cyber Week', color: '#ff2bd6' })
    },
    pet(uid) {
      if (togglePet(Number(uid)) === false) deny(`Only ${PETS_EQUIPPED} pets can follow you`)
      else sfx.click()
    },
    equipBest() {
      equipBestPets()
      sfx.click()
    },
    mute() {
      setMuted(!save.muted)
    },
    music() {
      setMusic(!save.music)
      sfx.click()
    },
    auto() {
      api.abilities.toggleAuto()
    },
    interact() {
      api.interact?.()
    },
    respawn() {
      api.respawn?.()
      sfx.click()
    },
  }

  function doEvolve(next) {
    save.evolve++
    changed()
    sfx.big()
    toast(`EVOLVED: ${next.name}! x${next.dodge} Dodge`, 'good')
    if (next.ability) {
      const a = ABILITIES.find((x) => x.id === next.ability)
      setTimeout(() => toast(`New ability: ${a.name}! Equip it in ABILITIES`, 'good'), 600)
    }
    api.hooks.onEvolve()
  }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act], [data-open]')
    if (t?.classList.contains('win-scrim') && e.target !== t) return
    if (!t || t.disabled) return
    if (t.dataset.open) {
      if (current === t.dataset.open && !t.closest('.win')) close()
      else open(t.dataset.open)
      return
    }
    actions[t.dataset.act]?.(t.dataset.id)
  })
  // Moves fire on pointerdown (no click delay on touch).
  for (const [name, m] of Object.entries(moveBtns)) {
    m.b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      api.abilities.use(name)
    })
  }
  // Keep taps on the HUD from reaching the look/move zones or grabbing the pointer.
  for (const ev of ['pointerdown', 'pointermove']) root.addEventListener(ev, (e) => {
    if (e.target.closest('button, .win, .hatch-layer, .hud-prompt')) e.stopPropagation()
  })

  // --- Hatch reveal -------------------------------------------------------------------------
  function showHatch(def, pod) {
    const r = RARITY[def.rarity]
    hatchLayer.innerHTML = `<div class="hatch-card" style="--r:${r.color};--g:${def.glow}">
      <small class="ol">${pod.name}</small>
      <div class="orb big"></div>
      <b class="ol">${def.name}</b>
      <span class="ol" style="color:${r.color}">${r.name}</span>
      <span class="ol y">+${Math.round(def.bonus * 100)}% Dodge</span>
      <button class="btn green" data-hatch-ok>NICE!</button></div>`
    hatchLayer.classList.remove('hidden')
    document.exitPointerLock?.()
    $('[data-hatch-ok]', hatchLayer).addEventListener('click', () => hatchLayer.classList.add('hidden'))
  }

  // --- Lane: callouts, chip cards, combo --------------------------------------------------
  const callEl = $('.hud-callout', root)
  const chipCards = $('.chip-cards', root)
  const comboEl = $('.hud-combo', root)
  let callTimer = 0
  function callout(lines, kind = '', ms = 2000) {
    callEl.className = `hud-callout ${kind}`
    callEl.innerHTML = lines.map((l, i) => `<div class="ol ${i ? 'sub' : 'title'}"></div>`).join('')
    lines.forEach((l, i) => (callEl.children[i].textContent = l))
    void callEl.offsetWidth
    callEl.classList.add('show')
    clearTimeout(callTimer)
    callTimer = setTimeout(() => callEl.classList.remove('show'), ms)
  }
  function chipCard(def, count, isNew) {
    const color = RARITY[def.rarity].color
    const card = el(`<div class="chip-card ${def.rarity}" style="--c:${color}">${isNew ? '<i class="new ol">NEW!</i>' : ''}<i class="chip-ico"></i><div><b class="ol">+1 CHIP</b><span class="ol"></span></div></div>`)
    $('span', card).textContent = count > 1 ? `${def.name} x${count}` : def.name
    chipCards.prepend(card)
    while (chipCards.children.length > 3) chipCards.lastChild.remove()
    setTimeout(() => card.classList.add('out'), 2600)
    setTimeout(() => card.remove(), 3100)
  }
  let comboTimer = 0
  function combo(n) {
    v.combo.textContent = `${n} HITS`
    comboEl.classList.remove('hidden', 'pop')
    void comboEl.offsetWidth
    comboEl.classList.add('pop')
    clearTimeout(comboTimer)
    comboTimer = setTimeout(() => comboEl.classList.add('hidden'), 1500)
  }

  // --- Per-frame ------------------------------------------------------------------------------
  let slow = 0
  const touch = () => document.body.classList.contains('touch-ui')
  refresh()
  return {
    toast,
    setPrompt,
    open,
    close,
    showHatch,
    isOpen: () => !!current,
    callout,
    chipCard,
    combo,
    update(dt) {
      // Energy + cooldown sweeps.
      v.ebar.style.width = `${(abilityState.energy / abilityState.max) * 100}%`
      v.energy.textContent = fmt(abilityState.energy)
      for (const [name, m] of Object.entries(moveBtns)) {
        const left = abilityState.cd[name]
        const p = left > 0 ? left / abilityState.cdMax[name] : 0
        const q = Math.round(p * 60) / 60
        if (q !== m.last) {
          m.last = q
          m.cd.style.setProperty('--p', String(q))
          m.b.classList.toggle('cooling', q > 0)
        }
      }
      root.classList.toggle('keys', !touch())
      // Slower things at ~5 Hz.
      slow -= dt
      if (slow > 0) return
      slow = 0.2
      const inRun = runState.active
      root.classList.toggle('in-lane', inRun)
      $('.hud-chips', root).classList.toggle('hidden', !inRun)
      if (inRun) {
        v.lanezone.textContent = `Zone ${runState.zone}/${RUN.zones} · Act ${runState.act}`
        v.lanelabel.textContent = runState.label
        v.lanepool.textContent = `${fmt(runState.pool)}/${fmt(runState.max)}`
        v.lanefill.style.width = `${(runState.pool / runState.max) * 100}%`
        $('.lanebar', root).classList.toggle('storm', runState.label !== 'DODGES')
        $('.lanebar', root).classList.toggle('low', runState.pool / runState.max < 0.3)
        v.chips.textContent = `CHIPS ${runState.carried.length}`
      }
      const unc = inRun ? runState.unclaimed : 0
      v.unclaimed.classList.toggle('hidden', unc <= 0)
      if (unc > 0 && v.unclaimed.dataset.n !== String(unc)) {
        v.unclaimed.dataset.n = String(unc)
        v.unclaimed.textContent = `+${fmt(unc)} unclaimed`
        v.unclaimed.classList.remove('pop')
        void v.unclaimed.offsetWidth // restart the pop animation
        v.unclaimed.classList.add('pop')
      }
      v.cyberleft.textContent = `${fmtLong(weekEnd() - Date.now())} LEFT`
      $('.gift .dot', root).classList.toggle('hidden', Date.now() < save.freeGiftAt)
      $('.store .badge', root).classList.toggle('hidden', Date.now() < save.freeCrateAt)
      if (current === 'store') queueRender()
    },
  }
}

