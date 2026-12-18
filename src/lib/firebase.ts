import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { getFriendlyFirebaseMessage, logSanitizedError } from './monitoring';

const app = initializeApp(firebaseConfig);

export type AppCheckMode = 'active' | 'unconfigured' | 'error';

export interface AppCheckDiagnostics {
  mode: AppCheckMode;
  provider: 'ReCaptchaV3Provider' | 'none';
  enforcedWarning: string;
}

let appCheckInstance: AppCheck | null = null;
let appCheckDiagnostics: AppCheckDiagnostics = {
  mode: 'unconfigured',
  provider: 'none',
  enforcedWarning:
    'App Check site key is not set yet. Legitimate requests remain unblocked until configured and monitored in Firebase Console.',
};

function setupAppCheck(): void {
  if (typeof window === 'undefined') return;

  const envSiteKey = (import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY as string | undefined)?.trim();
  const configSiteKey = (firebaseConfig as { recaptchaSiteKey?: string }).recaptchaSiteKey?.trim();
  const siteKey = envSiteKey || configSiteKey || '';

  if (!siteKey) {
    return;
  }

  try {
    const debugToken = (import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN as string | undefined)?.trim();
    if (debugToken && import.meta.env.DEV) {
      (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
        debugToken === 'true' ? true : debugToken;
    }

    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckDiagnostics = {
      mode: 'active',
      provider: 'ReCaptchaV3Provider',
      enforcedWarning:
        'App Check client token provider is active. Keep enforcement OFF in Firebase Console until request metrics confirm legitimate traffic.',
    };
  } catch (err) {
    logSanitizedError('firebase', err, 'APP_CHECK_INIT');
    appCheckDiagnostics = {
      mode: 'error',
      provider: 'ReCaptchaV3Provider',
      enforcedWarning:
        'App Check could not initialize for this domain; continuing safely without blocking students.',
    };
  }
}

setupAppCheck();

export function getAppCheckDiagnostics(): AppCheckDiagnostics {
  return appCheckDiagnostics;
}

export function getAppCheckInstance(): AppCheck | null {
  return appCheckInstance;
}

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const friendlyMessage = getFriendlyFirebaseMessage(error);
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : `FS_${operationType.toUpperCase()}`;

  logSanitizedError('firebase', error, rawCode);

  const errInfo: FirestoreErrorInfo = {
    error: friendlyMessage,
    authInfo: {
      emailVerified: auth.currentUser?.emailVerified ?? null,
    },
    operationType,
    path: path ? path.replace(/users\/[^/]+/, 'users/[owner]') : null,
  };

  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      logSanitizedError('network', 'Firestore client offline check triggered', 'FS_OFFLINE');
    }
  }
}

void testConnection();
