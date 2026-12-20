import { applicationDefault, cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { env } from '../config/env.js'
import { ApiError } from './apiError.js'

let app = null

function firebaseAuth() {
  if (!env.FIREBASE_PROJECT_ID) {
    throw new ApiError(
      503,
      'GOOGLE_LOGIN_NOT_CONFIGURED',
      'Google sign-in is not configured yet. Add the Firebase project details on the server.',
    )
  }

  if (!app) {
    let credential = applicationDefault()
    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      let serviceAccount
      try {
        serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)
      } catch {
        throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.')
      }
      credential = cert(serviceAccount)
    }
    app = initializeApp({ credential, projectId: env.FIREBASE_PROJECT_ID }, 'customer-auth')
  }

  return getAuth(app)
}

/**
 * Verifies a Firebase ID token from the browser Google popup and returns its
 * uid, email, display name and verification state.
 */
export async function verifyFirebaseIdToken(idToken) {
  const auth = firebaseAuth()
  try {
    return await auth.verifyIdToken(idToken)
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw ApiError.unauthorized('Your Google sign-in could not be verified. Please try again.')
  }
}
