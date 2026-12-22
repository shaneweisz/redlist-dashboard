"use client";

import { useState, useCallback } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { useLocate } from "@/hooks/mapping/useLocate";
import { type Place, type PinnedPlace } from "@/lib/mapping/geocode";
import type { RefObject } from "react";
import type { AssessorEdits } from "@/hooks/mapping/useAssessorEdits";

/**
 * Places on the map that are the assessor's own: the pins they drop and
 * rename, the place a search landed on, and where the browser says they are.
 */
export function usePlaces({
  commitEdits,
  pinnedPlaces,
  mapRef,
}: {
  commitEdits: (change: Partial<AssessorEdits>, label: string) => void;
  pinnedPlaces: PinnedPlace[];
  mapRef: RefObject<MapRef | null>;
}) {
  /**
   * Places pinned from the search, kept until each is dismissed by its own ×.
   *
   * They accumulate on purpose: a locality description names several places —
   * "Carretera Hollín-Loreto-Coca, near Volcán Sumaco" — and pinning them all
   * at once is how you see whether they agree with each other and with the
   * records, which is the judgement being made.
   *
   * Pins go through the same commit every other edit does.
   *
   * They were their own state with their own effect writing them to storage,
   * which meant the one edit undo couldn't reach was the one naming a place no
   * gazetteer knows. Deleting a pin was as unrecoverable as deleting a
   * georeference and had no way back.
   */
  const setPinnedPlaces = useCallback(
    (update: (prev: PinnedPlace[]) => PinnedPlace[], label: string) => {
      commitEdits({ pins: update(pinnedPlaces) }, label);
    },
    [commitEdits, pinnedPlaces]
  );

  /** The label being typed in the right-click panel, before the pin exists. */
  const [newPinLabel, setNewPinLabel] = useState("");

  /** Where the browser says the reader is, once they've asked — or why it won't. */
  const locator = useLocate();

  const locateMe = locator.locate;

  /** Where the browser last said the reader was, marked on the map. */
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(null);

  /**
   * Fly to where the reader is.
   *
   * The panel's question — what is around this point — has an obvious first
   * answer the map could not reach: where you are standing. The browser will
   * not give it without a prompt, so this is a button rather than anything
   * that happens on load.
   */
  const findMe = useCallback(async () => {
    const at = await locateMe();
    if (!at) return;
    // Takes you there and stops. Listing what is threatened around you is a
    // question you then ask of the spot, with the same right click as
    // anywhere else — doing it on arrival made one button do two things,
    // and the second was rarely the one being asked for.
    setMyLocation({ lat: at.lat, lng: at.lng });
    mapRef.current?.flyTo({ center: [at.lng, at.lat], zoom: 11, duration: 900 });
  }, [locateMe, mapRef]);

  /** A pin whose label is being renamed in place. */
  const [renamingPin, setRenamingPin] = useState<string | null>(null);

  /**
   * Drops a pin where you right-clicked.
   *
   * Somewhere worth remembering on a map rarely has a name a gazetteer knows —
   * "the ridge the 1987 collections came from", "where the road crosses the
   * river" — so the label is whatever you say it is, and blank falls back to
   * the coordinates rather than to nothing.
   */
  const addPin = useCallback((lng: number, lat: number, label: string) => {
    setPinnedPlaces((prev) => {
      // Numbered from what's already there rather than from a counter, so a
      // pin restored from the last session can't have its id taken by a new
      // one.
      const used = new Set(prev.map((place) => place.id));
      let n = prev.length + 1;
      while (used.has(`pin-${n}`)) n += 1;
      return [
        ...prev,
        {
          id: `pin-${n}`,
          name: label.trim() || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          context: "",
          lat,
          lng,
        },
      ];
    }, `Pin ${label.trim() || "a place"}`);
  }, [setPinnedPlaces]);

  /** The candidate under the pointer in the results list, marked but not flown
   *  to — you're deciding which one to commit to, and moving the camera for
   *  each one you glance at would lose the records you're comparing against. */
  const [previewPlace, setPreviewPlace] = useState<Place | null>(null);

  const goToPlace = useCallback((place: Place) => {
    setPinnedPlaces(
      (prev) => (prev.some((p) => p.id === place.id) ? prev : [...prev, place]),
      `Pin ${place.name}`
    );
    const map = mapRef.current;
    if (!map) return;
    // A named area gets its extent; a point gets a zoom close enough to read
    // the ground without losing the surroundings you're matching the label
    // against.
    if (place.bbox) {
      map.fitBounds([[place.bbox[0], place.bbox[1]], [place.bbox[2], place.bbox[3]]], {
        padding: 80,
        maxZoom: 14,
        duration: 900,
      });
    } else {
      map.flyTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 11), duration: 900 });
    }
  }, [mapRef, setPinnedPlaces]);

  /*
   * Fullscreen puts the list beside the map, always.
   *
   * It was a toggle in the list's footer, offering the list below the map
   * instead. Nobody needs both: the map and the table are read together, and
   * side by side is what makes that possible on a page this wide. A record has
   * sixteen columns and a screen is wider than it is tall, so beneath the map
   * the table showed four of them. The dashboard stacks them regardless,
   * because there the panel goes under the map and the photo grid, and the
   * divider is not drawn at all.
   */

  return {
    setPinnedPlaces,
    newPinLabel,
    setNewPinLabel,
    locator,
    myLocation,
    findMe,
    renamingPin,
    setRenamingPin,
    addPin,
    previewPlace,
    setPreviewPlace,
    goToPlace,
  };
}

export type PlacesState = ReturnType<typeof usePlaces>;
