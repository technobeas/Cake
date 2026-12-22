import { getApp, getApps, initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
}

const missingKeys = Object.entries({
  VITE_FIREBASE_API_KEY: firebaseConfig.apiKey,
  VITE_FIREBASE_AUTH_DOMAIN: firebaseConfig.authDomain,
  VITE_FIREBASE_PROJECT_ID: firebaseConfig.projectId,
  VITE_FIREBASE_APP_ID: firebaseConfig.appId,
})
  .filter(([, value]) => !value)
  .map(([key]) => key)

export const firebaseConfigured = missingKeys.length === 0

let authInstance = null

function firebaseAuth() {
  if (!firebaseConfigured) {
    throw new Error(
      `Google sign-in is not configured yet. Add ${missingKeys.join(', ')} to your frontend environment.`,
    )
  }
  if (!authInstance) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
    authInstance = getAuth(app)
  }
  return authInstance
}

const AUTH_ERRORS = {
  'auth/popup-closed-by-user': 'Google sign-in was closed. Please try again.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled. Please try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in popup. Allow popups and try again.',
  'auth/unauthorized-domain':
    'This website is not authorized for Google sign-in in Firebase. Add this domain in Firebase Authentication settings.',
  'auth/operation-not-allowed':
    'Google sign-in is not enabled in Firebase. Enable the Google provider in Firebase Authentication.',
  'auth/configuration-not-found':
    'Google sign-in is not enabled in Firebase. Enable the Google provider in Firebase Authentication.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/internal-error': 'Google sign-in could not start. Check the Firebase web settings.',
}

export function isMobileBrowser() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)) return true
  return (navigator.maxTouchPoints || 0) > 1 && /Macintosh/i.test(ua)
}

export async function signInWithGoogle() {
  const auth = firebaseAuth()
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })

  if (isMobileBrowser()) {
    await signInWithRedirect(auth, provider)
    return null
  }

  try {
    const result = await signInWithPopup(auth, provider)
    const idToken = await result.user.getIdToken()
    if (!idToken) throw new Error('Google sign-in did not return a token. Please try again.')
    return { idToken, user: result.user }
  } catch (error) {
    const message = AUTH_ERRORS[error?.code] || error?.message || 'Google sign-in failed. Please try again.'
    throw new Error(message)
  }
}

export async function handleGoogleRedirectResult() {
  if (!firebaseConfigured) return null
  try {
    const result = await getRedirectResult(firebaseAuth())
    if (!result?.user) return null
    const idToken = await result.user.getIdToken()
    if (!idToken) return null
    return { idToken, user: result.user }
  } catch (error) {
    const message = AUTH_ERRORS[error?.code] || error?.message || 'Google sign-in failed. Please try again.'
    throw new Error(message)
  }
}

export async function signInWithGooglePopup() {
  const auth = firebaseAuth()
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })

  try {
    const result = await signInWithPopup(auth, provider)
    const idToken = await result.user.getIdToken()
    if (!idToken) throw new Error('Google sign-in did not return a token. Please try again.')
    return { idToken, user: result.user }
  } catch (error) {
    const message = AUTH_ERRORS[error?.code] || error?.message || 'Google sign-in failed. Please try again.'
    throw new Error(message)
  }
}


export function observeGoogleAuth(callback) {
  if (!firebaseConfigured) return () => {}
  return onAuthStateChanged(firebaseAuth(), callback)
}

export async function signOutGoogle() {
  if (!firebaseConfigured) return
  try {
    await signOut(firebaseAuth())
  } catch {
    // Local session cleanup still completes even if Firebase sign-out fails.
  }
}
