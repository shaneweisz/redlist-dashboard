import type { Map as MapLibreMap } from "maplibre-gl";
import { haversineMetres } from "./geo-distance";
import { snapRadiusKm, type NearbyRadiusKm } from "./nearby-species";

/**
 * Drags a search radius by its ring: from now until the pointer comes up, the
 * radius is the distance from the centre to the pointer, snapped to the
 * distances the buttons offer.
 *
 * Call it from the map's mousedown once the caller knows the ring is under the
 * pointer (from its hover: MapLibre hit-tests move and click but hands
 * mousedown no features at all) and has prevented the event's default.
 */
export function beginRadiusDrag(
  map: MapLibreMap,
  centre: { lat: number; lng: number },
  onRadius: (km: NearbyRadiusKm) => void,
  onEnd: () => void
): void {
  // The map would otherwise pan under the drag, which is the one gesture this
  // takes over from it.
  map.dragPan.disable();
  // The rest of the drag runs off the window, not off the map's own mousemove:
  // that one is throttled per frame and coalesces a quick drag down to its
  // first inch, which left the radius stopping twenty pixels in.
  const rect = map.getCanvas().getBoundingClientRect();
  const onMove = (ev: PointerEvent) => {
    // Kept on the map. Unprojecting a point past the edge extrapolates, and it
    // extrapolates fast — a drag that wandered off the side jumped from 10 km
    // to 100.
    const x = Math.min(rect.width, Math.max(0, ev.clientX - rect.left));
    const y = Math.min(rect.height, Math.max(0, ev.clientY - rect.top));
    const at = map.unproject([x, y]);
    onRadius(snapRadiusKm(haversineMetres([centre.lng, centre.lat], [at.lng, at.lat]) / 1000));
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    map.dragPan.enable();
    onEnd();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
}
