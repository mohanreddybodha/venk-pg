/**
 * Lightweight IndexedDB store for caching compressed tenant draft images locally
 * so refreshing or reopening the form restores real image thumbnails (never base64 in localStorage).
 */
const DB_NAME = "venk_pg_drafts";
const STORE_NAME = "blobs";
const DB_VERSION = 1;

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function makeKey(inviteToken: string, docKind: string): string {
  return `${inviteToken}:${docKind}`;
}

export async function saveDraftBlob(
  inviteToken: string,
  docKind: string,
  blob: Blob,
): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(blob, makeKey(inviteToken, docKind));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully ignore if IndexedDB is blocked in private browsing
  }
}

export async function getDraftBlob(
  inviteToken: string,
  docKind: string,
): Promise<Blob | null> {
  try {
    const db = await openDraftDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(makeKey(inviteToken, docKind));
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearDraftBlobs(inviteToken: string): Promise<void> {
  const kinds = ["PHOTO", "ID_FRONT", "ID_BACK", "SIGNATURE"];
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const k of kinds) {
        store.delete(makeKey(inviteToken, k));
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
