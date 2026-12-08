/**
 * Checklists in this browser's localStorage: one entry per checklist, so a
 * five-thousand-species expected list isn't rewritten on every tick of
 * another, and nothing else in the app shares the keys.
 *
 * Takes the Storage it works on, so the tests can hand it a Map-backed one.
 */
import type { Checklist, ChecklistPlace } from "./checklist";
import { samePlace } from "./checklist";

const PREFIX = "checklist:v1:";

function read(storage: Storage, key: string): Checklist | null {
  try {
    const raw = storage.getItem(key);
    const list = raw ? (JSON.parse(raw) as Checklist) : null;
    return list && typeof list.id === "string" && list.place ? list : null;
  } catch {
    return null;
  }
}

export function loadChecklist(storage: Storage, id: string): Checklist | null {
  return read(storage, PREFIX + id);
}

/** Every checklist here, most recently ticked first. */
export function listChecklists(storage: Storage): Checklist[] {
  const out: Checklist[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const list = read(storage, key);
    if (list) out.push(list);
  }
  return out.sort((a, b) => b.updated - a.updated);
}

/** This place's checklist, if one was started here — so the map's button resumes it. */
export function findByPlace(storage: Storage, place: ChecklistPlace): Checklist | null {
  return listChecklists(storage).find((l) => samePlace(l.place, place)) ?? null;
}

/**
 * Saves it, and says whether that worked. A full quota drops the cached
 * expected list rather than the sightings: the list can be fetched again, a
 * morning's ticks can't.
 */
export function saveChecklist(storage: Storage, list: Checklist): boolean {
  try {
    storage.setItem(PREFIX + list.id, JSON.stringify(list));
    return true;
  } catch {
    try {
      storage.setItem(PREFIX + list.id, JSON.stringify({ ...list, expected: null }));
      return true;
    } catch {
      return false;
    }
  }
}

export function deleteChecklist(storage: Storage, id: string): void {
  storage.removeItem(PREFIX + id);
}

/** Short and URL-safe; only has to be unique within one browser. */
export function newChecklistId(random: () => number = Math.random): string {
  return Array.from({ length: 10 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[Math.floor(random() * 32)]).join("");
}
