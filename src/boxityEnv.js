// The only place Boxity URLs come from (docs.bloxity.io "Environments"): the
// platform tells the page which environment it is in; prod only when told nothing.
const PROD = { env: 'prod', apiUrl: 'https://api.bloxity.io', playUrl: 'https://play.bloxity.io', portalUrl: 'https://bloxity.io', staticUrl: 'https://static.bloxity.io' }

export function boxityEnv() {
  try {
    const told = window.Legion?.SDK?.environment?.() ?? window.BLOXITY_ENV
    return told?.apiUrl ? { ...PROD, ...told } : PROD
  } catch {
    return PROD
  }
}
