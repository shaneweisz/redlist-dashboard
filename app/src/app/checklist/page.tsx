/**
 * /checklist — the species expected at a place, to tick off as they're seen.
 *
 * Opened from the map's results ("Checklist"), from a shared link, or bare to
 * list the checklists kept in this browser. Everything is in the browser —
 * the expected list from /api/nearby-species, the ticks in localStorage — so
 * this is a static shell around a client view.
 */
import type { Metadata } from "next";
import MapPageHeader from "@/components/mapping/MapPageHeader";
import ChecklistView from "@/components/checklist/ChecklistView";

export const metadata: Metadata = {
  title: "Species Checklist",
  description: "The species recorded around a place, as a checklist to tick off as you see them — and share.",
};

export default async function ChecklistPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const one = Array.isArray(v) ? v[0] : v;
    if (one != null) params[k] = one;
  }
  return (
    <div className="flex min-h-screen flex-col bg-white dark:bg-zinc-900">
      <MapPageHeader title="Checklist" />
      <ChecklistView params={params} />
    </div>
  );
}
