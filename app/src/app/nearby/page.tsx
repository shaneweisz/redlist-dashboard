/**
 * /nearby was a page of its own: a map to pick a place on, with a list of the
 * species recorded there beside it. The place is now a filter of the dashboard
 * and the map its Place view (docs/specs/place.md, R13), so an old address is
 * sent there: with a point, to that view with the point as its place.
 * /near-me and /mapping, older names still, arrive here (next.config.ts).
 */
import { permanentRedirect } from "next/navigation";
import { dashboardHref } from "@/lib/filter-params";
import { nearbyAddressPlace } from "@/lib/place";

export default async function NearbyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const place = nearbyAddressPlace(one("lat"), one("lng"), one("r"));
  permanentRedirect(dashboardHref({ layoutMode: "place", place: place && { place, name: null } }));
}
