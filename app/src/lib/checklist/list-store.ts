/**
 * A checklist's long lists — the expected species, and the 100 km one — in
 * the browser's IndexedDB.
 *
 * They were in localStorage, beside the ticks (storage.ts). But localStorage
 * is about five megabytes for the whole site, and one checklist saved for
 * offline is around one: the fifth trip filled it, and the lists were let go
 * to keep the ticks. IndexedDB's allowance is a share of the disk instead —
 * hundreds of megabytes — and it's read without holding the page up.
 *
 * The ticks stay in localStorage: small, written on every tap, and read the
 * moment the page opens. Only what can be fetched again lives here, so a
 * browser where this fails (some private windows) loses nothing but room —
 * storage.ts keeps the lists where it always did.
 */
import type { ChecklistSpecies } from "./checklist";

const DB = "checklist";
const STORE = "lists";

export interface StoredLists {
  expected: ChecklistSpecies[] | null;
  wider: ChecklistSpecies[] | null;
}

/**
 * How long IndexedDB gets to open. Some browsers (WebKit in a few versions,
 * some in-app ones) leave the request unanswered for ever; the page waits on
 * this before it fetches anything, so past this it's taken as a no.
 */
const OPEN_TIMEOUT_MS = 2000;

let opened: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no IndexedDB"));
    const request = indexedDB.open(DB, 1);
    const giveUp = setTimeout(() => reject(new Error("IndexedDB didn't answer")), OPEN_TIMEOUT_MS);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      clearTimeout(giveUp);
      // Another tab upgrading, or the browser clearing storage: let go, and open again when next asked.
      request.result.onversionchange = request.result.onclose = () => {
        request.result.close();
        opened = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB wouldn't open"));
    request.onblocked = () => reject(new Error("IndexedDB is blocked"));
  }).catch((error) => {
    // Not remembered: asked again next time, in case it was a passing refusal.
    opened = null;
    throw error;
  });
  return opened;
}

/** One transaction over the lists, settled when it has committed. */
async function within<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => T): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write failed"));
  });
}

const key = (id: string, kind: keyof StoredLists) => `${id}:${kind}`;

/**
 * Which lists are already kept, and under which checklists: by the array
 * itself, so the page can ask "is this one saved?" on every tick for nothing,
 * and a list is written once however often it's asked about.
 */
const kept = new WeakMap<readonly ChecklistSpecies[], Set<string>>();
const markKept = (id: string, list: readonly ChecklistSpecies[] | null | undefined) => {
  if (list) kept.set(list, (kept.get(list) ?? new Set()).add(id));
};
/** Whether this very list is kept (or being kept) for this checklist. */
export const isKept = (id: string, list: readonly ChecklistSpecies[]) => kept.get(list)?.has(id) ?? false;

/** A checklist's lists; null for one not kept. Rejects where IndexedDB can't be used. */
export async function readLists(id: string): Promise<StoredLists> {
  const requests = await within("readonly", (store) => ({
    expected: store.get(key(id, "expected")) as IDBRequest<ChecklistSpecies[] | undefined>,
    wider: store.get(key(id, "wider")) as IDBRequest<ChecklistSpecies[] | undefined>,
  }));
  const lists = { expected: requests.expected.result ?? null, wider: requests.wider.result ?? null };
  markKept(id, lists.expected);
  markKept(id, lists.wider);
  return lists;
}

/** Keeps the lists given; one left out stays as it was. */
export function writeLists(id: string, lists: Partial<StoredLists>): Promise<void> {
  // Counted as kept from now, so a tick made while it's being written doesn't write it again.
  markKept(id, lists.expected);
  markKept(id, lists.wider);
  return within("readwrite", (store) => {
    if (lists.expected) store.put(lists.expected, key(id, "expected"));
    if (lists.wider) store.put(lists.wider, key(id, "wider"));
  }).catch((error) => {
    for (const list of [lists.expected, lists.wider]) if (list) kept.get(list)?.delete(id);
    throw error;
  });
}

export function deleteLists(id: string): Promise<void> {
  return within("readwrite", (store) => {
    store.delete(key(id, "expected"));
    store.delete(key(id, "wider"));
  });
}
