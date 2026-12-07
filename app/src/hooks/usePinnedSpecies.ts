"use client";

import { useState, useEffect, useMemo, type DragEvent } from "react";
import { migratePinnedSpecies } from "@/lib/species-row-key";

/**
 * The starred species of one view (reassessments and new assessments each keep
 * their own list), kept in localStorage in the order the user dragged them into.
 */
export function usePinnedSpecies(isNewAssessments: boolean) {
  // Pinned species as ordered array (persisted to localStorage)
  const [pinnedSpecies, setPinnedSpecies] = useState<string[]>([]);
  const pinnedSet = useMemo(() => new Set(pinnedSpecies), [pinnedSpecies]); // For O(1) lookup

  // Drag state for reordering pinned species
  const [draggedSpecies, setDraggedSpecies] = useState<string | null>(null);
  const [dragOverSpecies, setDragOverSpecies] = useState<string | null>(null);

  const pinnedStorageKey = isNewAssessments ? "new-assessments-pinned-species" : "redlist-pinned-species";

  // Load pinned species from localStorage (re-load when viewMode changes)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(pinnedStorageKey);
      // Pins were stored as numbers before the key was namespaced; migrate in place so
      // existing pins survive (assessed ones exactly — see migratePinnedSpecies).
      setPinnedSpecies(migratePinnedSpecies(stored ? JSON.parse(stored) : []));
    } catch {
      setPinnedSpecies([]);
    }
  }, [pinnedStorageKey]);

  // Save pinned species to localStorage
  const savePinnedSpecies = (newPinned: string[]) => {
    setPinnedSpecies(newPinned);
    try {
      localStorage.setItem(pinnedStorageKey, JSON.stringify(newPinned));
    } catch {
      // Ignore localStorage errors
    }
  };

  // Toggle pin status
  const togglePinned = (speciesKey: string) => {
    if (pinnedSet.has(speciesKey)) {
      savePinnedSpecies(pinnedSpecies.filter(k => k !== speciesKey));
    } else {
      savePinnedSpecies([...pinnedSpecies, speciesKey]);
    }
  };

  // Drag handlers for reordering
  const handleDragStart = (e: DragEvent, speciesKey: string) => {
    if (!pinnedSet.has(speciesKey)) return;
    setDraggedSpecies(speciesKey);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent, speciesKey: string) => {
    e.preventDefault();
    if (!draggedSpecies || !pinnedSet.has(speciesKey)) return;
    setDragOverSpecies(speciesKey);
  };

  const handleDragLeave = () => {
    setDragOverSpecies(null);
  };

  const handleDrop = (e: DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedSpecies || draggedSpecies === targetId) {
      setDraggedSpecies(null);
      setDragOverSpecies(null);
      return;
    }

    const draggedIdx = pinnedSpecies.indexOf(draggedSpecies);
    const targetIdx = pinnedSpecies.indexOf(targetId);

    if (draggedIdx === -1 || targetIdx === -1) {
      setDraggedSpecies(null);
      setDragOverSpecies(null);
      return;
    }

    // Reorder the array
    const newPinned = [...pinnedSpecies];
    newPinned.splice(draggedIdx, 1);
    newPinned.splice(targetIdx, 0, draggedSpecies);
    savePinnedSpecies(newPinned);

    setDraggedSpecies(null);
    setDragOverSpecies(null);
  };

  const handleDragEnd = () => {
    setDraggedSpecies(null);
    setDragOverSpecies(null);
  };

  return {
    pinnedSpecies, pinnedSet, togglePinned,
    draggedSpecies, dragOverSpecies,
    handleDragStart, handleDragOver, handleDragLeave, handleDrop, handleDragEnd,
  };
}
