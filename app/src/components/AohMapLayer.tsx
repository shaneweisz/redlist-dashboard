"use client";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { slotId } from "@/components/mapping/overlays/layer-slots";

const Source = dynamic(
  () => import("react-map-gl/maplibre").then((mod) => mod.Source),
  { ssr: false }
);
const Layer = dynamic(
  () => import("react-map-gl/maplibre").then((mod) => mod.Layer),
  { ssr: false }
);


interface AohMetadata {
  id_no: string;
  scientific_name: string;
  aoh_total: number;
  range_total: number;
  prevalence: number;
  category: string;
  bounds: [number, number, number, number] | null; // [south, west, north, east]
  /**
   * Set when the source raster's bounding box extended slightly outside
   * the valid Mollweide projection ellipse (globe-spanning species like
   * wide-ranging seabirds). The upload script trimmed `x` % off the
   * left/right edges and `y` % off the top/bottom before reprojecting.
   * The trimmed edge pixels are guaranteed to be empty so no habitat
   * is lost — but we surface this so the user knows the displayed AOH
   * footprint is slightly smaller than the source raster's full bbox.
   */
  inset_clip?: { x: number; y: number };
}

interface AohMapLayerProps {
  sisTaxonId: number;
  taxonGroup: string;
  visible: boolean;
  panelId?: string;
  onLoadingChange?: (loading: boolean) => void;
}

function AohMapLayerInner({ sisTaxonId, taxonGroup, visible, panelId = "main", onLoadingChange }: AohMapLayerProps) {
  const [metadata, setMetadata] = useState<AohMetadata | null>(null);
  const [pngUrl, setPngUrl] = useState<string | null>(null);
  const [imageCoords, setImageCoords] = useState<[[number, number], [number, number], [number, number], [number, number]] | null>(null);
  const [loading, setLoading] = useState(false);
  const fetchedRef = useRef<number | null>(null);

  useEffect(() => {
    if (!visible || !sisTaxonId || fetchedRef.current === sisTaxonId) return;

    const controller = new AbortController();
    let settled = false;
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      setLoading(true);
      onLoadingChange?.(true);
    });

    fetch(`/api/species/${sisTaxonId}/aoh/metadata`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json();
      })
      .then((data: AohMetadata) => {
        if (controller.signal.aborted) return;
        setMetadata(data);
        fetchedRef.current = sisTaxonId;

        if (data.bounds) {
          const [south, west, north, east] = data.bounds;
          // MapLibre image source coordinates: [top-left, top-right, bottom-right, bottom-left]
          setImageCoords([
            [west, north],   // top-left
            [east, north],   // top-right
            [east, south],   // bottom-right
            [west, south],   // bottom-left
          ]);
          setPngUrl(`/api/species/${sisTaxonId}/aoh`);
        }
      })
      .catch(() => {
        // No AOH for this species, or not allowed to see it: the layer simply
        // doesn't draw.
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        settled = true;
        setLoading(false);
        onLoadingChange?.(false);
      });
    return () => {
      controller.abort();
      if (!settled) {
        setLoading(false);
        onLoadingChange?.(false);
      }
    };
  }, [visible, sisTaxonId, taxonGroup, onLoadingChange]);

  if (!visible || loading) return null;

  // Declared rather than added to the map by hand, so the layer belongs to
  // the map it is rendered inside. Added through a shared map ref it went to
  // whichever map held the ref: in split view both panels' rasters landed on
  // the "before" map. It sits in its own band of the layer stack, under the
  // range outline and the records.
  const raster =
    pngUrl && imageCoords ? (
      <Source id={`aoh-image-${panelId}`} type="image" url={pngUrl} coordinates={imageCoords}>
        <Layer
          id={`aoh-raster-${panelId}`}
          beforeId={slotId("aoh", panelId)}
          type="raster"
          paint={{ "raster-opacity": 0.7 }}
        />
      </Source>
    ) : null;

  if (metadata && metadata.bounds) {
    return (
      <>
      {raster}
      <div className="absolute bottom-8 right-2 z-[1000] bg-white dark:bg-zinc-800 px-2.5 py-2 rounded shadow text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
        <div className="font-medium text-zinc-800 dark:text-zinc-100">Area of Habitat</div>
        <div>AOH: {metadata.aoh_total.toLocaleString(undefined, { maximumFractionDigits: 0 })} km&sup2;</div>
        <div>Range: {metadata.range_total.toLocaleString(undefined, { maximumFractionDigits: 0 })} km&sup2;</div>
        <div>Prevalence: {(metadata.prevalence * 100).toFixed(1)}%</div>
        {metadata.inset_clip && (
          <div
            className="text-amber-600 dark:text-amber-400 flex items-center gap-1 cursor-help pt-0.5"
            title={`This species' range spans most of the globe, and the source raster's bounding-box corners fell just outside the valid Mollweide projection domain. The upload pipeline trimmed ${metadata.inset_clip.x}% off the left/right edges${metadata.inset_clip.y > 0 ? ` and ${metadata.inset_clip.y}% off the top/bottom` : ""} so the reprojection to Web Mercator could complete. The trimmed edge pixels are empty (no habitat), so the displayed AOH is unchanged.`}
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
            Edges trimmed {metadata.inset_clip.x}%
            {metadata.inset_clip.y > 0 ? `×${metadata.inset_clip.y}%` : ""}
          </div>
        )}
      </div>
      </>
    );
  }

  return null;
}

const AohMapLayer = dynamic(
  () => Promise.resolve(AohMapLayerInner),
  { ssr: false }
);

export default AohMapLayer;
export type { AohMetadata };
