import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Standard initialization uses Firebase SDK's built-in auto-detect long-polling
// (HTTP/2 streaming by default, automatically falling back to long-polling behind
// buffering proxies) instead of forcing long-polling with a shortened timeout.
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if storage persistence is restricted by browser privacy mode
});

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

export function isFirestoreOfflineError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('code=unavailable') ||
    msg.includes('the service is currently unavailable') ||
    msg.includes('the operation could not be completed') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network-request-failed')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isOnlineAndVisible(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return false;
  }
  return true;
}

async function testConnection() {
  if (!isOnlineAndVisible()) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (!isFirestoreOfflineError(error)) {
      // Expected permission-denied/not-found confirms the backend is reachable
      return;
    }
    if (!isOnlineAndVisible()) {
      return;
    }
    // Retry once after a brief backoff to avoid false alarms on transient mobile/iframe hiccups
    await new Promise((resolve) => globalThis.setTimeout(resolve, 2500));
    if (!isOnlineAndVisible()) {
      return;
    }
    try {
      await enableNetwork(db).catch(() => {});
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (retryError) {
      if (
        isOnlineAndVisible() &&
        retryError instanceof Error &&
        retryError.message.includes('the client is offline')
      ) {
        console.error('Please check your Firebase configuration.');
      }
    }
  }
}

if (typeof window !== 'undefined') {
  const scheduleCheck = () => {
    window.setTimeout(() => {
      void testConnection();
    }, 1000);
  };
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVisible);
        scheduleCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
  } else {
    scheduleCheck();
  }

  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });
} else {
  void testConnection();
}
