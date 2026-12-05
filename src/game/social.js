// The "Friends" window: sign in / out, the Boxity avatar editor, an invite link,
// your friends and the players in your room. Everything goes through the Boxity
// SDK (sign-in happens in Boxity's own window). Boxity draws these itself inside
// its portal, so SOCIAL_BUTTONS (config) keeps them to pages outside it.
import { SOCIAL_BUTTONS } from '../config.js'
import * as bloxity from '../bloxity.js'
import { net } from '../net.js'

export function socialEnabled() {
  if (!bloxity.hasSdk() || SOCIAL_BUTTONS === 'never') return false
  return SOCIAL_BUTTONS === 'always' || !bloxity.inPortal()
}

// Names come from other people: never into HTML unescaped.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const name = (u) => esc(u.displayName || u.username || 'Player')

export function createSocial({ toast, changed }) {
  let friends = null // null = not loaded
  let link = ''
  const sent = new Set() // ids already invited / asked this session

  async function load() {
    friends = null
    changed()
    friends = bloxity.authState.user ? await bloxity.getFriends() : []
    changed()
  }
  bloxity.subscribeAuth(() => {
    sent.clear()
    load()
  })

  // Signed-in players in your server room (the backend verified their ids).
  function here() {
    const out = []
    net.room?.state?.players?.forEach((p, sid) => {
      if (sid !== net.room.sessionId && p.userId) out.push({ _id: p.userId, username: p.username })
    })
    return out
  }

  const button = (act, id, label, cls = 'blue') => `<button class="btn ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`

  function view() {
    const user = bloxity.authState.user
    const known = new Set((friends ?? []).map((f) => f._id))
    const room = user ? here().filter((p) => !known.has(p._id)) : []
    return `<div class="win-body social-body">
      <div class="social-me"><b class="ol">${esc(bloxity.displayName())}</b>
        ${user ? button('signout', '', 'Sign out', 'grey') : button('signin', '', 'Sign in', 'green')}
        ${bloxity.canCustomize() ? button('avatar', '', 'Avatar', 'purple') : ''}
      </div>
      <div class="social-row"><b class="ol">Invite to your room</b>${button('copylink', '', 'Copy link', 'green')}</div>
      ${link ? `<input class="social-link" readonly value="${esc(link)}">` : ''}
      <h4 class="ol">Friends</h4>
      ${!user ? '<small class="ol">Sign in to see your friends.</small>' : friends === null ? '<small class="ol">Loading...</small>' : friends.length === 0 ? `<small class="ol">No friends to show yet.</small>${button('reloadfriends', '', 'Refresh', 'grey')}` : friends.map((f) => `<div class="social-row"><b class="ol">${name(f)}</b><small class="ol">${esc(f.presence?.status ?? 'offline')}</small>${sent.has(f._id) ? '<small class="ol">Invited</small>' : button('invite', f._id, 'Invite')}</div>`).join('')}
      ${room.length ? `<h4 class="ol">In your room</h4>${room.map((p) => `<div class="social-row"><b class="ol">${name(p)}</b>${sent.has(p._id) ? '<small class="ol">Requested</small>' : button('addfriend', p._id, 'Add friend')}</div>`).join('')}` : ''}
    </div>`
  }

  return {
    view,
    load,
    signIn: () => bloxity.signIn(),
    signOut: () => bloxity.signOut(),
    customize: () => bloxity.toggleCustomizer(),
    async copyLink() {
      link = bloxity.inviteLink()
      if (!link) return toast('No invite link here.', 'warn')
      changed() // shown too, for browsers that refuse the clipboard
      try {
        await navigator.clipboard.writeText(link)
        toast('Invite link copied!', 'good')
      } catch {
        toast('Copy the link from the box.', 'warn')
      }
    },
    async invite(id) {
      if (!(await bloxity.inviteFriend(id))) return toast("Couldn't send the invite.", 'warn')
      sent.add(id)
      toast('Invite sent!', 'good')
      changed()
    },
    async addFriend(id) {
      const r = await bloxity.addFriend(id)
      if (!r.success) return toast(r.error || "Couldn't send the request.", 'warn')
      sent.add(id)
      toast(r.status === 'accepted' ? "You're friends now!" : 'Friend request sent!', 'good')
      changed()
    },
  }
}
