"use client";

/**
 * The client half of /checklist. A checklist lives in localStorage, which the
 * server can't see, so the view is rendered in the browser only — the same
 * arrangement /mapping uses to keep MapLibre off the server.
 */
import dynamic from "next/dynamic";

const ChecklistApp = dynamic(() => import("./ChecklistApp"), { ssr: false });

export default function ChecklistView({ params }: { params: Record<string, string> }) {
  return <ChecklistApp params={params} />;
}
