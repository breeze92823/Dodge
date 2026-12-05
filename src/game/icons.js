// Inline SVG icons for the HUD (no image files). Colours are baked in; a few
// take a tint. All draw on a 64x64 box with a dark outline like the reference art.
const O = 'stroke="#140a24" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"'

export const icon = {
  people: `<svg viewBox="0 0 64 64"><g fill="#fff"><circle cx="23" cy="22" r="10"/><path d="M6 52c0-12 8-19 17-19s17 7 17 19z"/><circle cx="45" cy="24" r="8" opacity=".75"/><path d="M40 35c10-3 19 4 19 15H44c0-6-1-11-4-15z" opacity=".75"/></g></svg>`,
  crate: `<svg viewBox="0 0 64 64"><path ${O} fill="#3a4a3e" d="M8 22 32 12l24 10v26L32 58 8 48z"/><path ${O} fill="#4f6656" d="M8 22l24 10 24-10"/><path ${O} fill="none" d="M32 32v26"/><path fill="#3dff6a" d="M14 30l4 1.6v12L14 42zM46 31.6l4-1.6v12l-4 1.6z"/><rect ${O} x="22" y="6" width="20" height="8" rx="3" fill="#2a332d"/><path fill="#7dffa4" d="M20 26l12 5 12-5" stroke="#7dffa4" stroke-width="1.5" fill-opacity="0"/></svg>`,
  spine: (c = '#22e6ff') => `<svg viewBox="0 0 64 64"><path ${O} fill="#1c2236" d="M32 4c4 6 4 10 0 14 4 4 4 8 0 12 4 4 4 8 0 12 4 4 4 8 0 18-4-10-4-14 0-18-4-4-4-8 0-12-4-4-4-8 0-12-4-4-4-8 0-14z"/><g fill="${c}"><circle cx="32" cy="11" r="2.4"/><circle cx="32" cy="24" r="2.4"/><circle cx="32" cy="36" r="2.4"/><circle cx="32" cy="48" r="2.4"/></g><path ${O} fill="#2b3350" d="M20 14l9 3-9 5zM44 14l-9 3 9 5zM18 30l11 2-11 6zM46 30l-11 2 11 6zM20 46l9 1-8 6zM44 46l-9 1 8 6z"/></svg>`,
  evolve: `<svg viewBox="0 0 64 64"><path ${O} fill="#5a0d1c" d="M32 3l7 15 14-6-6 15 13 5-13 6 5 17-14-8-6 15-6-15-14 8 5-17-13-6 13-5-6-15 14 6z"/><path fill="#ff3b5c" d="M32 14l4 10 9-3-4 9 7 3-8 3 3 9-9-4-2 9-2-9-9 4 3-9-8-3 7-3-4-9 9 3z"/><circle cx="32" cy="32" r="5" fill="#ffd0d8"/></svg>`,
  rebirth: `<svg viewBox="0 0 64 64"><circle ${O} cx="32" cy="32" r="26" fill="#5a3a10"/><path fill="none" stroke="#ffcf3a" stroke-width="6" stroke-linecap="round" d="M14 30a18 18 0 0 1 30-12M50 34a18 18 0 0 1-30 12"/><path ${O} fill="#ffcf3a" d="M44 8l2 14-14-2zM20 56l-2-14 14 2z"/><path ${O} fill="#fff27a" d="M32 21l3.4 7 7.6 1-5.5 5.3 1.3 7.6L32 38.3l-6.8 3.6 1.3-7.6-5.5-5.3 7.6-1z"/></svg>`,
  pet: `<svg viewBox="0 0 64 64"><ellipse ${O} cx="32" cy="36" rx="18" ry="15" fill="#2a1f4a"/><path ${O} fill="#2a1f4a" d="M17 26l-3-14 12 8zM47 26l3-14-12 8z"/><rect x="21" y="31" width="9" height="5" rx="2" fill="#22e6ff"/><rect x="34" y="31" width="9" height="5" rx="2" fill="#22e6ff"/><path ${O} fill="none" d="M14 52c6 4 30 4 36 0"/><ellipse cx="32" cy="58" rx="16" ry="3" fill="#ff2bd6" opacity=".7"/></svg>`,
  gift: `<svg viewBox="0 0 64 64"><rect ${O} x="10" y="26" width="44" height="30" rx="4" fill="#ff2bd6"/><rect ${O} x="6" y="18" width="52" height="12" rx="3" fill="#ff5ae0"/><path ${O} fill="#ffe23a" d="M28 18h8v38h-8z"/><path ${O} fill="#ffe23a" d="M32 18c-6-10-18-8-14 0zM32 18c6-10 18-8 14 0z"/></svg>`,
  dodge: `<svg viewBox="0 0 64 64"><path ${O} fill="#3dd8e8" d="M30 8l12 4 2 12 8 6-4 4-9-6-3 10 8 8-2 14h-6l1-11-9-7-5 10-10 2-1-5 8-3 5-15-5 2-5 7-5-3 7-10 13-6z"/><circle ${O} cx="40" cy="8" r="5" fill="#9ff4ff"/><path stroke="#22e6ff" stroke-width="3" stroke-linecap="round" d="M4 22h10M2 30h8M6 38h6"/></svg>`,
  energy: `<svg viewBox="0 0 64 64"><circle ${O} cx="32" cy="32" r="26" fill="#2a2440"/><path ${O} fill="#ffe23a" d="M36 6 16 36h14l-4 22 22-32H34z"/></svg>`,
  trophy: `<svg viewBox="0 0 64 64"><path ${O} fill="#ffcf3a" d="M18 6h28v14c0 10-6 18-14 18s-14-8-14-18z"/><path ${O} fill="none" d="M18 12H8c0 10 4 14 10 14M46 12h10c0 10-4 14-10 14"/><path ${O} fill="#d99a1a" d="M28 38h8l2 8H26z"/><rect ${O} x="18" y="46" width="28" height="10" rx="2" fill="#8a5a12"/><path fill="#fff2a8" d="M24 10h4v14c-2-2-4-6-4-14z"/></svg>`,
  plus: `<svg viewBox="0 0 64 64"><rect ${O} x="6" y="6" width="52" height="52" rx="10" fill="#3dff6a"/><path fill="#fff" stroke="#140a24" stroke-width="2.5" d="M27 15h10v12h12v10H37v12H27V37H15V27h12z"/></svg>`,
  punch: `<svg viewBox="0 0 64 64"><path ${O} fill="#ffb27a" d="M10 26c0-6 4-10 10-10h22c6 0 12 4 12 12v8c0 8-6 14-14 14H24c-8 0-14-6-14-14z"/><path ${O} fill="none" d="M24 16v14M33 16v14M42 17v13M16 34h18"/><path stroke="#fff" stroke-width="3" stroke-linecap="round" d="M2 20l6 4M2 40l6-2"/></svg>`,
  slide: `<svg viewBox="0 0 64 64"><path ${O} fill="#ff9a3a" d="M8 44l30-4 10-12 8 4-8 16-36 6z"/><circle ${O} cx="50" cy="20" r="6" fill="#ffd2a0"/><path stroke="#ffe23a" stroke-width="3" stroke-linecap="round" d="M4 54h22M10 60h30"/></svg>`,
  dash: `<svg viewBox="0 0 64 64"><path ${O} fill="#22e6ff" d="M14 10l30 22-30 22 8-22z"/><path ${O} fill="#9ff4ff" d="M34 10l26 22-26 22 7-22z"/></svg>`,
  sound: `<svg viewBox="0 0 64 64"><path ${O} fill="#fff" d="M8 24h12l16-14v44L20 40H8z"/><path stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" d="M44 22c4 6 4 14 0 20M52 14c8 10 8 26 0 36"/></svg>`,
  mute: `<svg viewBox="0 0 64 64"><path ${O} fill="#fff" d="M8 24h12l16-14v44L20 40H8z"/><path stroke="#ff3b5c" stroke-width="6" stroke-linecap="round" d="M44 22l16 20M60 22 44 42"/></svg>`,
  music: `<svg viewBox="0 0 64 64"><path ${O} fill="#fff" d="M24 12l30-6v36a8 8 0 1 1-6-8V18l-18 4v26a8 8 0 1 1-6-8z"/></svg>`,
  respawn: `<svg viewBox="0 0 64 64"><path fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" d="M14 32a18 18 0 1 0 6-13.4"/><path fill="#fff" d="M8 8l4 18 16-6z"/></svg>`,
  lock: `<svg viewBox="0 0 64 64"><rect ${O} x="12" y="28" width="40" height="30" rx="5" fill="#8a84a0"/><path ${O} fill="none" d="M20 28v-8a12 12 0 0 1 24 0v8"/></svg>`,
  shield: `<svg viewBox="0 0 64 64"><path ${O} fill="#22e6ff" d="M32 4l24 8v18c0 14-10 24-24 30C18 54 8 44 8 30V12z"/></svg>`,
}

// Little figure for the Evolve cards: body with implants by level.
export function figure(level, color = '#22e6ff') {
  const arm = level >= 1 ? `<rect x="10" y="30" width="12" height="18" rx="3" fill="#7a8098" stroke="#140a24" stroke-width="2"/>` : ''
  const blade = level >= 2 ? `<path d="M50 44l10 14-3 1-10-12z" fill="#3dff6a"/>` : ''
  const visor = level >= 3 ? `<rect x="24" y="12" width="16" height="4" rx="2" fill="${color}"/>` : ''
  const plate = level >= 4 ? `<rect x="24" y="26" width="16" height="12" rx="2" fill="#1b1a26" stroke="${color}" stroke-width="1.5"/>` : ''
  const body = level >= 8 ? '#d8deea' : '#2b2440'
  return `<svg viewBox="0 0 64 80"><circle cx="32" cy="14" r="9" fill="${level >= 8 ? '#d8deea' : '#f2c79a'}" stroke="#140a24" stroke-width="2.5"/><path d="M20 10c2-8 22-8 24 0-6-3-18-3-24 0z" fill="#7a3a1c"/>${visor}<rect x="21" y="24" width="22" height="26" rx="4" fill="${body}" stroke="#140a24" stroke-width="2.5"/>${plate}<rect x="12" y="25" width="8" height="22" rx="3" fill="${body}" stroke="#140a24" stroke-width="2.5"/><rect x="44" y="25" width="8" height="22" rx="3" fill="${body}" stroke="#140a24" stroke-width="2.5"/>${arm}${blade}<rect x="22" y="50" width="9" height="24" rx="3" fill="#1a1626" stroke="#140a24" stroke-width="2.5"/><rect x="33" y="50" width="9" height="24" rx="3" fill="#1a1626" stroke="#140a24" stroke-width="2.5"/></svg>`
}
