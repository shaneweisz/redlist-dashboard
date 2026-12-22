"use client";

import dynamic from "next/dynamic";

// Client-only pieces, each loaded when first shown. The map's own (MapGL,
// Source, Layer and the rest) come from ../map-gl.
export const MapImageTooltip = dynamic(
  () => import("../MapImageTooltip"),
  { ssr: false }
);
export const MapOccurrenceTooltip = dynamic(
  () => import("../MapOccurrenceTooltip"),
  { ssr: false }
);
export const RangeMapLayer = dynamic(
  () => import("@/components/RangeMapLayer"),
  { ssr: false }
);
export const AohMapLayer = dynamic(
  () => import("@/components/AohMapLayer"),
  { ssr: false }
);
// The list (table) view of the same occurrences — only pulled in when the user
// actually switches to it.
export const PointFileTable = dynamic(() => import("../PointFileTable"), { ssr: false });
export const OccurrenceListTable = dynamic(
  () => import("../OccurrenceListTable"),
  { ssr: false }
);
export const ExclusionDialog = dynamic(
  () => import("../ExclusionDialog"),
  { ssr: false }
);
export const MapToolsMenu = dynamic(
  () => import("../MapToolsMenu"),
  { ssr: false }
);
// The context overlays, shared with /mapping. The two that draw on the map reach
// for MapLibre, so they load with it.
export const MapOverlayLayers = dynamic(() => import("../overlays/MapOverlayLayers"), { ssr: false });
export const MapOverlayCallout = dynamic(() => import("../overlays/MapOverlayCallout"), { ssr: false });
export const MapPlaceSearch = dynamic(
  () => import("../MapPlaceSearch"),
  { ssr: false }
);
export const PointFileDialog = dynamic(
  () => import("../PointFileDialog"),
  { ssr: false }
);
