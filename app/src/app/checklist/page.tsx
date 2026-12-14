/**
 * /checklist — the species expected at a place, to tick off as they're seen.
 *
 * Opened from the map's results ("Checklist"), from a shared link, or bare to
 * list the checklists kept in this browser. Everything is in the browser —
 * the expected list from /api/nearby-species, the ticks in localStorage, the
 * address read there too — so this is one static shell around a client view,
 * the same for every checklist. That's what lets the service worker keep a
 * single copy of it to open any checklist offline.
 */
import type { Metadata } from "next";
import { BarTitle, PanesBar } from "@/components/dashboard/panes/PanesBar";
import { MoreTools } from "@/components/MoreTools";
import ChecklistView from "@/components/checklist/ChecklistView";

export const metadata: Metadata = {
  title: "Species Checklist",
  description: "The species recorded around a place, as a checklist to tick off as you see them — and share.",
  // Installable on its own, opening into the checklist (the page rewrites the link to say which).
  manifest: "/checklist/manifest",
  appleWebApp: { capable: true, title: "Checklist", statusBarStyle: "default" },
  icons: { apple: "/checklist-icon-180.png" },
};

export default function ChecklistPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white dark:bg-zinc-900">
      <PanesBar nav={<BarTitle>Checklists</BarTitle>} search={false} />
      <ChecklistView />
      <MoreTools current="/checklist" className="mt-auto py-6" />
    </div>
  );
}
