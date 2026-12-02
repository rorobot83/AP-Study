// ============================================================
// AUTH: checks who is calling the server.
//
// With sign-in on (FIREBASE_PROJECT_ID set in .env), the app sends a
// Firebase ID token in the header:  Authorization: Bearer <token>
// We check that token with Firebase and use the account id inside it,
// so a student can never read or change someone else's progress.
//
// REQUIRE_LOGIN=false  -> requests without a token still work, using the
//                         studentId the app sends (handy while setting up)
// REQUIRE_LOGIN=true   -> every /api request must carry a valid token
// ============================================================

import { firebaseApp, projectId } from './firebase.js';

export const signInEnabled = () => projectId() !== '';
export const loginRequired = () => process.env.REQUIRE_LOGIN === 'true';

// verify(token) -> { uid, email, emailVerified }. Throws if the token is invalid or expired.
// Tests swap in a fake so they don't need a real Firebase project.
let verify = null;
export function setVerifier(fn) {
  verify = fn;
}

async function getVerifier() {
  if (verify) return verify;
  // Loaded only when sign-in is on, so the server runs fine without Firebase set up.
  const { getAuth } = await import('firebase-admin/auth');
  const auth = getAuth(await firebaseApp());
  verify = async (token) => {
    const decoded = await auth.verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email ?? null, emailVerified: decoded.email_verified === true };
  };
  return verify;
}

function bearerToken(req) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

const unauthorized = (res, error) => res.status(401).json({ error });

// Express middleware for every /api route. Sets:
//   req.studentId  -> who this request is for (or null if unknown)
//   req.signedIn   -> true only when a Firebase token was checked
//   req.email      -> the signed-in email, if any
//   req.emailVerified -> true only when the token says the email is verified
export async function identify(req, res, next) {
  req.signedIn = false;
  req.email = null;
  req.emailVerified = false;

  const token = bearerToken(req);

  if (token && signInEnabled()) {
    try {
      const user = await (await getVerifier())(token);
      req.studentId = user.uid; // trust the token, never the studentId the app sent
      req.email = user.email;
      req.emailVerified = user.emailVerified === true;
      req.signedIn = true;
      return next();
    } catch {
      return unauthorized(res, 'Your sign-in has expired. Please sign in again.');
    }
  }

  if (loginRequired()) {
    return unauthorized(res, 'Please sign in first.');
  }

  // Sign-in optional (or off): fall back to the studentId the app sends.
  const raw = req.body?.studentId ?? req.query?.studentId;
  req.studentId = raw === undefined || raw === null || raw === '' ? null : String(raw);
  next();
}

// One line for the startup log, e.g. "Sign-in: on (sign-in optional)".
export function describeSignIn() {
  if (!signInEnabled()) {
    return loginRequired()
      ? 'Sign-in: MISCONFIGURED (REQUIRE_LOGIN=true but FIREBASE_PROJECT_ID is empty, so every request will be refused)'
      : 'Sign-in: off (add FIREBASE_PROJECT_ID to .env to turn it on)';
  }
  return `Sign-in: on (${loginRequired() ? 'required' : 'sign-in optional'})`;
}

// ============================================================
// APP CHECK: proves a request came from the real app on a real iPhone.
// The app sends a token in the X-Firebase-AppCheck header.
// REQUIRE_APP_CHECK=true -> requests without a valid token are refused (401).
// Leave it false until App Check metrics look healthy in the Firebase console.
// ============================================================
export const appCheckRequired = () => process.env.REQUIRE_APP_CHECK === 'true';

let verifyAppCheck = null;
export function setAppCheckVerifier(fn) {
  verifyAppCheck = fn;
}
async function getAppCheckVerifier() {
  if (verifyAppCheck) return verifyAppCheck;
  const { getAppCheck } = await import('firebase-admin/app-check');
  const appCheck = getAppCheck(await firebaseApp());
  verifyAppCheck = (token) => appCheck.verifyToken(token);
  return verifyAppCheck;
}

export async function checkAppCheck(req, res, next) {
  if (!appCheckRequired()) return next();
  const token = req.get('x-firebase-appcheck');
  if (!token) return res.status(401).json({ error: 'Please update the app and try again.', reason: 'app_check' });
  try {
    await (await getAppCheckVerifier())(token);
    next();
  } catch {
    res.status(401).json({ error: 'Please update the app and try again.', reason: 'app_check' });
  }
}
