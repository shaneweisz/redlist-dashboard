/**
 * Checklists in this browser's localStorage.
 *
 * Each checklist is two entries. The small one — title, place, sightings — is
 * rewritten on every tick. The expected list, which can be thousands of species
 * and half a megabyte, sits under a key of its own and is written once: so a
 * tick doesn't re-serialise it, and listing the checklists (or finding the one
 * for a place) never has to parse it.
 *
 * Where the browser has IndexedDB the long lists are kept there instead
 * (list-store.ts), and only the small entry is here; the long-list entries
 * below are then what an older checklist still holds, and the fallback.
 *
 * Takes the Storage it works on, so the tests can hand it a Map-backed one.
 */
import type { Checklist, ChecklistPlace, ChecklistSpecies } from "./checklist";
import { samePlace } from "./checklist";

const PREFIX = "checklist:v1:";
const EXPECTED = "checklist-expected:v1:";
/** The "also within 100 km" list, fetched when that section is first opened. */
const WIDER = "checklist-wider:v1:";

function readLight(storage: Storage, key: string): Checklist | null {
  try {
    const raw = storage.getItem(key);
    const list = raw ? (JSON.parse(raw) as Checklist) : null;
    return list && typeof list.id === "string" && list.place ? list : null;
  } catch {
    return null;
  }
}

/** The whole checklist, its expected list included. */
export function loadChecklist(storage: Storage, id: string): Checklist | null {
  const list = readLight(storage, PREFIX + id);
  if (!list) return null;
  // An entry from before the split carries its list inline.
  const wider = readList(storage, WIDER + id);
  if (list.expected) return { ...list, wider };
  return { ...list, expected: readList(storage, EXPECTED + id), wider };
}

function readList(storage: Storage, key: string): ChecklistSpecies[] | null {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as ChecklistSpecies[]) : null;
  } catch {
    return null;
  }
}

/** Every checklist here, most recently changed first — without their expected lists. */
export function listChecklists(storage: Storage): Checklist[] {
  const out: Checklist[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const list = readLight(storage, key);
    if (list) out.push({ ...list, expectedCount: list.expectedCount ?? list.expected?.length, expected: null, wider: null });
  }
  return out.sort((a, b) => b.updated - a.updated);
}

/** This place's checklist, if one was started here — so the map's button resumes it. */
export function findByPlace(storage: Storage, place: ChecklistPlace): Checklist | null {
  const found = listChecklists(storage).find((l) => samePlace(l.place, place));
  return found ? loadChecklist(storage, found.id) : null;
}

/**
 * Saves it, and says whether the sightings were kept. The expected list is
 * written only when it isn't stored yet; if storage is full it's left out —
 * it can be fetched again, a morning's ticks can't.
 *
 * `lists: "elsewhere"` saves the ticks only: the long lists are kept in
 * IndexedDB (list-store.ts) where the browser has it, and this entry just
 * carries how long they are, for the list of checklists to show.
 *
 * `rewrite` writes the long lists here whatever the entry says is stored: for
 * when IndexedDB was to have them and wouldn't, and the counts are of lists
 * that are nowhere.
 */
export function saveChecklist(
  storage: Storage,
  list: Checklist,
  opts: { lists?: "here" | "elsewhere"; rewrite?: boolean } = {},
): boolean {
  const { expected, wider, ...rest } = list;
  const stored = readLight(storage, PREFIX + list.id);
  if (opts.lists === "elsewhere") {
    const counts = {
      expectedCount: expected?.length ?? stored?.expectedCount ?? stored?.expected?.length,
      widerCount: wider?.length ?? stored?.widerCount,
    };
    const write = () => storage.setItem(PREFIX + list.id, JSON.stringify({ ...rest, expected: null, ...counts }));
    try {
      write();
    } catch {
      // Full: an older version's copy of this checklist's long lists goes, as it
      // would have then — the ticks matter more, and the page holds the lists.
      dropStoredLists(storage, list.id);
      try {
        write();
      } catch {
        return false;
      }
    }
    return true;
  }
  const counts = {
    // Not an older entry's inline list's length: the entry is rewritten without
    // it, so it's written on its own below.
    expectedCount: opts.rewrite ? undefined : stored?.expectedCount,
    widerCount: opts.rewrite ? undefined : stored?.widerCount,
  };
  const writeLight = () => {
    storage.setItem(PREFIX + list.id, JSON.stringify({ ...rest, expected: null, ...counts }));
  };
  // The ticks first, while there's room: the lists can be fetched again.
  try {
    writeLight();
  } catch {
    // Full: let this checklist's long lists go to make room, and try again.
    storage.removeItem(WIDER + list.id);
    storage.removeItem(EXPECTED + list.id);
    counts.expectedCount = counts.widerCount = undefined;
    try {
      writeLight();
    } catch {
      return false;
    }
    return true;
  }
  let changed = false;
  if (expected && counts.expectedCount !== expected.length) {
    changed = true;
    try {
      storage.setItem(EXPECTED + list.id, JSON.stringify(expected));
      counts.expectedCount = expected.length;
    } catch {
      storage.removeItem(EXPECTED + list.id);
      counts.expectedCount = undefined;
    }
  }
  if (wider && counts.widerCount !== wider.length) {
    changed = true;
    try {
      storage.setItem(WIDER + list.id, JSON.stringify(wider));
      counts.widerCount = wider.length;
    } catch {
      storage.removeItem(WIDER + list.id);
      counts.widerCount = undefined;
    }
  }
  // The counts say what's actually stored; the entry is small, so it fits where it did.
  if (changed) {
    try {
      writeLight();
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Lets go of the long lists kept here, once they're in IndexedDB instead: a
 * checklist made before they moved gives its megabyte of localStorage back.
 */
export function dropStoredLists(storage: Storage, id: string): void {
  storage.removeItem(EXPECTED + id);
  storage.removeItem(WIDER + id);
}

export function deleteChecklist(storage: Storage, id: string): void {
  storage.removeItem(PREFIX + id);
  storage.removeItem(EXPECTED + id);
  storage.removeItem(WIDER + id);
}

/** Short and URL-safe; only has to be unique within one browser. */
export function newChecklistId(random: () => number = Math.random): string {
  return Array.from({ length: 10 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[Math.floor(random() * 32)]).join("");
}
