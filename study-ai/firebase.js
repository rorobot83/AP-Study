// ============================================================
// FIREBASE: one shared connection for sign-in checks, App Check and Firestore.
//
// FIREBASE_PROJECT_ID         -> needed for sign-in (checking ID tokens)
// FIREBASE_SERVICE_ACCOUNT    -> the whole service-account JSON (Firebase console,
//                                Project settings, Service accounts, Generate new
//                                private key). Needed for Firestore. Never commit it.
// ============================================================
let appPromise = null;

export const projectId = () => (process.env.FIREBASE_PROJECT_ID || '').trim();
export const hasServiceAccount = () => (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim() !== '';

export function firebaseApp() {
  appPromise ||= (async () => {
    const { initializeApp, getApps, cert } = await import('firebase-admin/app');
    if (getApps()[0]) return getApps()[0];
    if (hasServiceAccount()) {
      let key;
      try {
        key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
      } catch {
        throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file contents.');
      }
      return initializeApp({ credential: cert(key), projectId: projectId() || key.project_id });
    }
    // Checking ID tokens only needs the project id (no secret key file).
    return initializeApp({ projectId: projectId() });
  })();
  return appPromise;
}
