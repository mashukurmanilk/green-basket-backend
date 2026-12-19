import admin from 'firebase-admin';
import ApiError from '../utils/ApiError.js';
import { env } from '../config/env.js';

let ready = false;

function ensureFirebase() {
  if (ready) return true;
  const hasCredentials = Boolean(env.firebase.serviceAccountJson) || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  if (!hasCredentials) return false;

  if (!admin.apps.length) {
    try {
      if (env.firebase.serviceAccountJson) {
        admin.initializeApp({
          credential: admin.credential.cert(JSON.parse(env.firebase.serviceAccountJson)),
          projectId: env.firebase.projectId || undefined,
        });
      } else {
        admin.initializeApp();
      }
    } catch (error) {
      console.error('[auth] Firebase initialization failed:', error.message);
      return false;
    }
  }
  ready = true;
  return true;
}

/** Verifies a Google/Firebase ID token and returns the basic profile. */
export async function verifyGoogleIdToken(idToken) {
  if (!ensureFirebase()) {
    throw ApiError.serviceUnavailable('Google sign-in is not configured on this server');
  }
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email || '',
      name: decoded.name || '',
      picture: decoded.picture || '',
    };
  } catch (error) {
    console.warn('[auth] Google token verification failed:', error.message);
    throw ApiError.unauthorized('Invalid or expired Google token');
  }
}
