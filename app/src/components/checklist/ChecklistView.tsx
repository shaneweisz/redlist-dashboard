"use client";

/**
 * The client half of /checklist. A checklist lives in localStorage, which the
 * server can't see, so the view is rendered in the browser only — the same
 * arrangement /mapping uses to keep MapLibre off the server.
 */
import dynamic from "next/dynamic";

const ChecklistApp = dynamic(() => import("./ChecklistApp"), { ssr: false });

export default function ChecklistView({ params }: { params: Record<string, string> }) {
  // Keyed on the address: a link from one checklist to another (or to the
  // list of them) is the same route, and without the key the view would keep
  // what it opened with.
  return <ChecklistApp key={new URLSearchParams(params).toString()} params={params} />;
}
