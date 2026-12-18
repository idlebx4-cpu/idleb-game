import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  providerId: string;
}

interface FirebaseAppletConfig {
  projectId?: string;
}

let cachedProjectId: string | null | undefined;
let cachedApp: App | null = null;

function readFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      cachedProjectId = null;
      return null;
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    const projectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!projectId || projectId === 'remixed-project-id') {
      cachedProjectId = null;
      return null;
    }
    cachedProjectId = projectId;
    return cachedProjectId;
  } catch {
    cachedProjectId = null;
    return null;
  }
}

function getFirebaseAdminApp(): App | null {
  if (cachedApp) return cachedApp;
  const projectId = readFirebaseProjectId();
  if (!projectId) return null;
  cachedApp = getApps().length ? getApp() : initializeApp({ projectId });
  return cachedApp;
}

export function isFirebaseAuthConfigured(): boolean {
  return Boolean(readFirebaseProjectId());
}

/**
 * Verifies a Firebase ID token using only the projectId (no IAM required, works on Starter Tier).
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  if (!token || token.split('.').length !== 3) return null;
  const app = getFirebaseAdminApp();
  if (!app) return null;

  try {
    const decoded = await getAuth(app).verifyIdToken(token);
    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!decoded.uid || !email) return null;

    const signInProvider =
      typeof decoded.firebase?.sign_in_provider === 'string'
        ? decoded.firebase.sign_in_provider
        : 'password';

    const displayName =
      typeof decoded.name === 'string' && decoded.name.trim().length > 0
        ? decoded.name.trim()
        : email.split('@')[0] || 'مستخدم';

    return {
      uid: decoded.uid,
      email,
      emailVerified: Boolean(decoded.email_verified),
      name: displayName,
      providerId: signInProvider,
    };
  } catch {
    return null;
  }
}
