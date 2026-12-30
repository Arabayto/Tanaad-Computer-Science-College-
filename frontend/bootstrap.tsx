import { canonicalizeRoute } from './navigation'
import { getToken, tokenExpired, clearSession, api, getSession, saveSession } from './session'
import { showLoginPage } from './login'
import { initApp } from './store'
export { boot }

async function boot() {
  canonicalizeRoute()
  const token = getToken()
  if (!token || tokenExpired(token)) {
    // No session, malformed session, or locally-expired JWT: clean login,
    // shell never shown.
    clearSession()
    showLoginPage(token ? 'Your session has expired. Please sign in again.' : '')
    return
  }
  try {
    const me = await api('/api/auth/me')
    const session = getSession()
    saveSession({
      ...session,
      userId: me.id,
      username: me.username,
      fullName: me.fullName,
      role: me.role,
      branchId: me.branchId ?? null,
      branchName: me.branchName ?? null,
      isManager: me.isManager,
    })
    await initApp()
  } catch (err) {
    // 401 already cleared the session and showed login via api(); a network
    // failure keeps the token for the next refresh but still shows a clean,
    // usable login instead of a half-loaded dashboard.
    if (!document.getElementById('login-overlay')) {
      showLoginPage(
        err.message === 'Session expired.' ? '' : 'Could not verify your session. Please sign in again.',
      )
    }
  }
}
