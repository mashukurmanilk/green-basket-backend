import { OAuth2Client } from 'google-auth-library';
import admin from 'firebase-admin';
import ApiError from '../utils/ApiError.js';
import { env } from '../config/env.js';

let oauthClient = null;
let firebaseReady = false;

/** Lazily built Google OAuth client bound to our client ID (the token audience). */
function ensureOAuthClient() {
  if (!env.google.clientId) return null;
  if (!oauthClient) oauthClient = new OAuth2Client(env.google.clientId);
  return oauthClient;
}

function ensureFirebase() {
  if (firebaseReady) return true;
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
  firebaseReady = true;
  return true;
}

/**
 * Verifies a Google ID token and returns the basic profile.
 *
 * Primary path: `GOOGLE_CLIENT_ID` — official `google-auth-library`
 * verification (RS256 signature against Google's certs plus audience,
 * issuer and expiry checks).
 * Fallback: Firebase Admin when `FIREBASE_SERVICE_ACCOUNT_JSON` is set.
 * Neither configured → clear 503 (optional integrations degrade, never
 * hard-fail).
 */
export async function verifyGoogleIdToken(idToken) {
  const client = ensureOAuthClient();
  if (client) {
    let payload;
    try {
      const ticket = await client.verifyIdToken({ idToken, audience: env.google.clientId });
      payload = ticket.getPayload();
    } catch (error) {
      console.warn('[auth] Google token verification failed:', error.message);
      throw ApiError.unauthorized('Invalid or expired Google token');
    }
    if (payload.email && payload.email_verified === false) {
      throw ApiError.unauthorized('Your Google account email address is not verified');
    }
    return {
      uid: payload.sub || '',
      email: payload.email || '',
      name: payload.name || '',
      picture: payload.picture || '',
    };
  }

  if (ensureFirebase()) {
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

  throw ApiError.serviceUnavailable('Google sign-in is not configured on this server');
}
