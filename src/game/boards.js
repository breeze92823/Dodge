// The three hub leaderboards (TOP LEVEL / TOP REBIRTHS / TOP WINS), drawn from
// the server's `leaderboard` message (net.js: top saved players + your rank).
// Before it arrives (offline, or still connecting) a board shows just you.
import { fontReady } from '../propkit.js'
import { roundRect } from './paint.js'
import { fmt } from './format.js'
import { save } from './state.js'
import { net, onLeaderboard } from '../net.js'
import * as bloxity from '../bloxity.js'

// Board title -> backend LEADERBOARD_STATS key.
const STAT = { 'TOP LEVEL': 'level', 'TOP REBIRTHS': 'rebirths', 'TOP WINS': 'wins' }

function playerName() {
  try {
    return bloxity.displayName?.() || 'You'
  } catch {
    return 'You'
  }
}

export function createBoards(boards) {
  let lastKey = ''
  function paint() {
    const me = playerName()
    const mine = { 'TOP LEVEL': save.level, 'TOP REBIRTHS': save.rebirths, 'TOP WINS': save.wins }
    const lb = net.leaderboard
    const key = JSON.stringify(mine) + me + (lb ? serverKey : '') + net.connected + net.signedIn
    if (key === lastKey) return
    lastKey = key
    for (const b of boards) {
      const stat = STAT[b.title]
      // Server rows (your own row highlighted at your rank), else just you.
      const myRank = lb ? lb.ranks?.[stat] ?? null : null
      const rows = lb ? (lb.boards?.[stat] ?? []).slice(0, 10).map((r, i) => ({ name: String(r?.name ?? 'Player'), v: Number(r?.value) || 0, me: i + 1 === myRank })) : [{ name: me, v: mine[b.title], me: true }]
      // Footer: your place when it is off the list (or why there is none).
      const foot = !lb ? (net.connected ? 'Loading ranks...' : 'Offline') : myRank === null ? `You: ${net.signedIn ? 'unranked' : 'sign in to rank'}  ${fmt(mine[b.title])}` : myRank > 10 ? `You: #${myRank}  ${fmt(mine[b.title])}` : ''
      const shown = rows.slice(0, foot ? 9 : 10) // the footer takes the 10th row's place
      const ctx = b.canvas.getContext('2d')
      const W = b.canvas.width
      const H = b.canvas.height
      ctx.clearRect(0, 0, W, H)
      ctx.fillStyle = '#0c0820'
      ctx.fillRect(0, 0, W, H)
      // Scanlines.
      ctx.fillStyle = 'rgba(255,255,255,0.03)'
      for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2)
      ctx.strokeStyle = b.color
      ctx.lineWidth = 10
      ctx.shadowColor = b.color
      ctx.shadowBlur = 20
      roundRect(ctx, 8, 8, W - 16, H - 16, 18)
      ctx.stroke()
      ctx.shadowBlur = 0
      ctx.font = '700 56px Fredoka, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = b.color
      ctx.fillText(b.title, W / 2, 74)
      ctx.font = '600 34px Fredoka, sans-serif'
      shown.forEach((r, i) => {
        const y = 136 + i * 48
        if (r.me) {
          ctx.fillStyle = 'rgba(255,226,58,0.22)'
          ctx.fillRect(22, y - 34, W - 44, 44)
        }
        ctx.textAlign = 'left'
        ctx.fillStyle = i < 3 ? ['#ffd23a', '#d8e0ee', '#e8945a'][i] : '#9f98c0'
        ctx.fillText(`#${i + 1}`, 34, y)
        ctx.fillStyle = r.me ? '#ffe23a' : '#ffffff'
        ctx.fillText(r.name.slice(0, 13), 104, y)
        ctx.textAlign = 'right'
        ctx.fillStyle = b.color
        ctx.fillText(fmt(r.v), W - 34, y)
      })
      if (foot) {
        ctx.textAlign = 'center'
        ctx.fillStyle = '#ffe23a'
        ctx.fillText(foot, W / 2, H - 30)
      }
      b.tex.needsUpdate = true
    }
  }
  let serverKey = ''
  onLeaderboard((lb) => {
    serverKey = JSON.stringify(lb)
    paint()
  })
  fontReady.then(() => {
    lastKey = ''
    paint()
  })
  paint()
  let t = 0
  return {
    update(dt) {
      t -= dt
      if (t > 0) return
      t = 2
      paint()
    },
  }
}
