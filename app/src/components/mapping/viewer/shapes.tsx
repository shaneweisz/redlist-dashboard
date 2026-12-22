"use client";

import {
  shapeSdf,
  shapeSvgPath,
  ALL_SHAPES,
  LEGEND_BOX,
  SHAPE_IMAGE_PREFIX,
  HOLLOW_IMAGE_PREFIX,
  type ContextTaxon,
  type Shape,
} from "@/lib/mapping/occurrence-taxa-groups";

/**
 * The marker shapes, as distance-field images MapLibre tints per feature. Added
 * on load and again whenever the style asks for one it lost (a basemap switch
 * replaces the style, and its images with it).
 */
export function registerShapeImages(map: {
  hasImage: (id: string) => boolean;
  addImage: (id: string, image: { width: number; height: number; data: Uint8Array }, options: { sdf: boolean }) => void;
  on: (type: "styleimagemissing", listener: (e: { id: string }) => void) => unknown;
}) {
  const add = () => {
    for (const shape of ALL_SHAPES) {
      const id = SHAPE_IMAGE_PREFIX + shape;
      if (!map.hasImage(id)) map.addImage(id, shapeSdf(shape), { sdf: true });
      const hollow = HOLLOW_IMAGE_PREFIX + shape;
      if (!map.hasImage(hollow)) map.addImage(hollow, shapeSdf(shape, true), { sdf: true });
    }
  };
  add();
  map.on("styleimagemissing", (e) => {
    if (String(e.id).startsWith(SHAPE_IMAGE_PREFIX)) add();
  });
}

/** A marker shape for the legend, in the colours it is drawn in. */
export function ShapeGlyph({ shape, fill, stroke, className = "" }: { shape: Shape; fill: string; stroke: string; className?: string }) {
  // fill "none" draws the hollow form the context layer uses.
  return (
    <svg className={`w-3.5 h-3.5 shrink-0 ${className}`} viewBox={`${-LEGEND_BOX} ${-LEGEND_BOX} ${2 * LEGEND_BOX} ${2 * LEGEND_BOX}`} aria-hidden>
      <path d={shapeSvgPath(shape)} fill={fill} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

/** The context row's label, before and after the records load. */
export function contextLabel(context: ContextTaxon[], restOf: string | null) {
  const splits = context.filter((c) => c.why === "split").length;
  const rest = context.some((c) => c.why === "rest");
  if (rest && !splits) return <>The rest of {restOf ? <span className="italic">{restOf}</span> : "its CoL species"}, not counted</>;
  if (splits && !rest) return <>{splits === 1 ? "A CoL species" : `${splits} CoL species`} split from it, not counted</>;
  return <>Related CoL species ({context.length}), not counted</>;
}
