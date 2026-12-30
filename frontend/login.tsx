import { setAuthState, apiJson, saveSession, clearSession } from './session'
import { display } from './runtime'
import { field, textInput } from './fields'
import { initApp, resetState } from './store'
import { closeModal } from './dialogs'
import { closeReceiptModal } from './payments'
import { useState, type FormEvent } from 'react'
export { showLoginPage, logout }

function showLoginPage(errorMsg = '') {
  setAuthState('login')
  document.getElementById('sidebar')?.classList.remove('mobile-open')
  document.getElementById('sidebar-backdrop')?.classList.add('hidden')
  if (!document.getElementById('login-overlay')) display('login', <Login initialError={errorMsg} />)
}
function Login({ initialError }: { initialError: string }) {
  const [errorMsg, setError] = useState(initialError)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const username = String(data.get('username')).trim(),
      password = data.get('password')
    setBusy(true)
    setError('')
    try {
      const data = await apiJson('/api/auth/login', 'POST', { username, password })
      saveSession({
        token: data.token,
        userId: data.userId ?? data.user?.id,
        username: data.username ?? data.user?.username,
        fullName: data.fullName ?? data.user?.fullName,
        role: data.role ?? data.user?.role,
        branchId: data.branchId ?? data.user?.branchId ?? null,
        branchName: data.branchName ?? data.user?.branchName ?? null,
        isManager: data.isManager ?? data.user?.isManager,
      })
      setAuthState('pending')
      await initApp()
      display('login', null)
    } catch (error) {
      setAuthState('login')
      setError(error.message)
      setBusy(false)
    }
  }
  return (
    <div id="login-overlay" className="login-overlay">
      <div className="login-card">
        <div className="login-head">
          <img src="/images/tanaad-logo.jpg" alt="Tanaad College" className="login-logo" />
          <h1 className="login-title">Sign in to Tanaad College</h1>
          <p className="login-subtitle">Center of Leading IT &amp; Technology</p>
        </div>
        <form id="login-form" className="login-form" noValidate onSubmit={signIn}>
          {field(
            'Username',
            <span className="login-input-wrap">
              <i className="fa-regular fa-user login-input-icon" aria-hidden="true"></i>
              {textInput(
                'username',
                '',
                {
                  autoFocus: true,
                  autoComplete: 'username',
                  required: true,
                  placeholder: 'Enter your username',
                },
                { id: 'login-username' },
              )}
            </span>,
          )}
          {field(
            'Password',
            <span className="login-input-wrap">
              <i className="fa-solid fa-lock login-input-icon" aria-hidden="true"></i>
              {textInput(
                'password',
                '',
                { autoComplete: 'current-password', required: true, placeholder: 'Enter your password' },
                { type: visible ? 'text' : 'password', id: 'login-password' },
              )}
              <button
                type="button"
                id="toggle-password"
                onClick={() => setVisible(!visible)}
                aria-pressed={visible}
                aria-label="Show or hide password"
                className="login-eye-btn"
              >
                <i
                  className={visible ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye'}
                  aria-hidden="true"
                ></i>
              </button>
            </span>,
          )}
          <p id="login-error-msg" role="alert" className={`login-error${errorMsg ? '' : ' hidden'}`}>
            {errorMsg}
          </p>
          <button disabled={busy} id="login-submit" type="submit" className="btn btn-primary login-submit">
            {busy ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
        <p className="login-footer">
          <i className="fa-solid fa-shield-halved" aria-hidden="true"></i> Authorised users only
        </p>
      </div>
    </div>
  )
}
async function logout() {
  try {
    await apiJson('/api/auth/logout', 'POST')
  } catch {
    /* token may already be invalid */
  }
  clearSession()
  resetState()
  closeModal()
  closeReceiptModal()
  showLoginPage()
}
